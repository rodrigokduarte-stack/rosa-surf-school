'use client'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { Periodo, getRange, parseProfessores, formatarValor } from '@/lib/dateUtils'
import { ChevronDown, ChevronRight, Calendar, Receipt, Calculator } from 'lucide-react'

interface AcertoProfessoresProps {
  periodo: Periodo | string
}

interface AulaDetalhe {
  id: string
  data_aula: string
  nome_cliente: string
  valor_repasse: number
}

interface ResumoProfessor {
  nome: string
  total: number
  aulas: AulaDetalhe[]
}

function formatarDataCurta(dataStr: string) {
  if (!dataStr) return ''
  const apenasData = dataStr.split('T')[0]
  const partes = apenasData.split('-')
  if (partes.length !== 3) return apenasData
  return `${partes[2]}/${partes[1]}`
}

function limparNome(nomeRaw: string) {
  return nomeRaw.replace(/["\[\]]/g, '').trim()
}

function capitalizarNome(nome: string) {
  return nome
    .split(/\s+/)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(' ')
}

function getCustomRange(periodoStr: string) {
  const p = periodoStr.trim().toLowerCase()

  // Períodos padrão do FinanceiroTab ('hoje', 'semana', 'mes', 'tudo')
  if (['hoje', 'semana', 'mes', 'tudo'].includes(p)) {
    return getRange(p as Periodo)
  }

  // Formato "MM/YYYY" (Mês Específico)
  if (p.includes('/')) {
    const [mes, ano] = p.split('/')
    if (mes && ano) {
      const dataInicio = new Date(Number(ano), Number(mes) - 1, 1)
      const dataFim = new Date(Number(ano), Number(mes), 0)

      const formatIso = (d: Date) => {
        const y = d.getFullYear()
        const m = String(d.getMonth() + 1).padStart(2, '0')
        const dd = String(d.getDate()).padStart(2, '0')
        return `${y}-${m}-${dd}`
      }

      return { inicio: formatIso(dataInicio), fim: formatIso(dataFim) }
    }
  }

  // Ano atual
  if (p === 'ano') {
    const agora = new Date()
    const a = agora.getFullYear()
    const m = String(agora.getMonth() + 1).padStart(2, '0')
    const d = String(agora.getDate()).padStart(2, '0')
    return { inicio: `${a}-01-01`, fim: `${a}-${m}-${d}` }
  }

  // Ano específico (ex: "2026")
  if (/^\d{4}$/.test(p)) {
    return { inicio: `${p}-01-01`, fim: `${p}-12-31` }
  }

  return { inicio: null, fim: null }
}

export default function AcertoProfessores({ periodo }: AcertoProfessoresProps) {
  const [resumo, setResumo] = useState<ResumoProfessor[]>([])
  const [loading, setLoading] = useState(true)
  const [expandidoId, setExpandidoId] = useState<string | null>(null)

  const carregarDados = useCallback(async () => {
    setLoading(true)

    const { inicio, fim } = getCustomRange(String(periodo))

    let aulasQ = supabase
      .from('registro_aulas')
      .select('id, data_aula, nome_cliente, nome_professor')
      .eq('excluido', false)

    if (inicio) aulasQ = aulasQ.gte('data_aula', inicio)
    if (fim) aulasQ = aulasQ.lte('data_aula', fim)

    const profsQ = supabase.from('professores').select('nome, valor_aula')

    const [{ data: aulas }, { data: profs }] = await Promise.all([aulasQ, profsQ])

    const aulasList = aulas ?? []
    const profsList = profs ?? []

    // Mapas para unificar nomes antigos (ex: "Arthur") com o cadastro oficial ("Arthur Jobim")
    const profsValorMap: Record<string, number> = {}
    const nomeOficialExato: Record<string, string> = {}
    const contagemPrimeiroNome: Record<string, number> = {}
    const mapaPrimeiroNome: Record<string, string> = {}

    profsList.forEach(prof => {
      const oficial = limparNome(prof.nome)
      const lower = oficial.toLowerCase()
      const primeiroNome = lower.split(/\s+/)[0]

      profsValorMap[lower] = Number(prof.valor_aula) || 100
      nomeOficialExato[lower] = oficial

      contagemPrimeiroNome[primeiroNome] = (contagemPrimeiroNome[primeiroNome] || 0) + 1
      mapaPrimeiroNome[primeiroNome] = oficial
    })

    const resolverNomeProfessor = (nomeRaw: string): string => {
      const limpo = limparNome(nomeRaw)
      const lower = limpo.toLowerCase()
      if (!limpo || lower === 'sem professor') return ''

      // 1. Bate exatamente com o cadastro oficial
      if (nomeOficialExato[lower]) return nomeOficialExato[lower]

      // 2. Registro antigo com apenas o primeiro nome (unifica se for único no cadastro)
      if (!lower.includes(' ') && contagemPrimeiroNome[lower] === 1) {
        return mapaPrimeiroNome[lower]
      }

      return capitalizarNome(limpo)
    }

    const agrupamento: Record<string, ResumoProfessor> = {}

    aulasList.forEach(aula => {
      const nomesProfs = parseProfessores(aula.nome_professor)
      if (!nomesProfs || nomesProfs.length === 0) return

      nomesProfs.forEach(nomeRaw => {
        const nomeUnificado = resolverNomeProfessor(nomeRaw)
        if (!nomeUnificado) return

        const valorRepasse = profsValorMap[nomeUnificado.toLowerCase()] ?? 100

        if (!agrupamento[nomeUnificado]) {
          agrupamento[nomeUnificado] = { nome: nomeUnificado, total: 0, aulas: [] }
        }

        agrupamento[nomeUnificado].total += valorRepasse
        agrupamento[nomeUnificado].aulas.push({
          id: aula.id,
          data_aula: aula.data_aula,
          nome_cliente: aula.nome_cliente || 'Aluno não informado',
          valor_repasse: valorRepasse
        })
      })
    })

    const resultadoFinal = Object.values(agrupamento).sort((a, b) => b.total - a.total)

    resultadoFinal.forEach(prof => {
      prof.aulas.sort((a, b) => new Date(b.data_aula).getTime() - new Date(a.data_aula).getTime())
    })

    setResumo(resultadoFinal)
    setLoading(false)
  }, [periodo])

  useEffect(() => {
    carregarDados()
  }, [carregarDados])

  function toggleExpandir(nomeProf: string) {
    setExpandidoId(prev => (prev === nomeProf ? null : nomeProf))
  }

  const totalPeriodo = resumo.reduce((s, r) => s + r.total, 0)

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <div className="w-5 h-5 border-2 border-pink-500 border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  if (resumo.length === 0) {
    return (
      <div className="p-6 text-center text-slate-400 text-sm font-medium">
        Nenhuma aula para repasse neste período.
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      
      {totalPeriodo > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mx-2 mt-2 flex items-center justify-between">
          <div className="flex flex-col">
            <span className="text-xs text-slate-500 font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Calculator size={12} /> Total a Repassar
            </span>
          </div>
          <span className="font-black text-slate-800 text-lg">{formatarValor(totalPeriodo)}</span>
        </div>
      )}

      <div className="flex flex-col mt-1">
        {resumo.map((prof, index) => {
          const isExpanded = expandidoId === prof.nome
          const isUltimo = index === resumo.length - 1

          return (
            <div key={prof.nome} className={`flex flex-col ${!isUltimo ? 'border-b border-slate-100' : ''}`}>
              <button 
                onClick={() => toggleExpandir(prof.nome)}
                className="flex items-center justify-between p-4 hover:bg-slate-50 transition-colors active:bg-slate-100 w-full text-left"
              >
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold shrink-0 transition-colors ${isExpanded ? 'bg-pink-100 text-pink-600' : 'bg-slate-100 text-slate-500'}`}>
                     {prof.nome.substring(0,2).toUpperCase()}
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-800 leading-tight">{prof.nome}</h4>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 block">
                      {prof.aulas.length} aula{prof.aulas.length !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  <span className="text-base font-black text-slate-800 tracking-tight">
                    {formatarValor(prof.total)}
                  </span>
                  <div className="text-slate-300">
                    {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                  </div>
                </div>
              </button>

              {isExpanded && (
                <div className="bg-slate-50 border-t border-slate-100 px-4 py-3 flex flex-col gap-2 animate-in slide-in-from-top-2 duration-200">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Receipt size={12} className="text-slate-400" />
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Extrato de Aulas</span>
                  </div>
                  
                  {prof.aulas.map((aula, i) => (
                    <div key={aula.id + i} className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-slate-200/60 shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <div className="bg-slate-100 text-slate-500 text-[10px] font-bold px-2 py-1 rounded-md flex items-center gap-1">
                          <Calendar size={10} /> {formatarDataCurta(aula.data_aula)}
                        </div>
                        <span className="text-xs font-semibold text-slate-700 truncate max-w-[120px]">
                          {aula.nome_cliente}
                        </span>
                      </div>
                      <span className="text-xs font-black text-slate-600">
                        {formatarValor(aula.valor_repasse)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}