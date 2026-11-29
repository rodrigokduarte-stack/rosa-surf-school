'use client'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { formatarValor, parseProfessores } from '@/lib/dateUtils'
import { useLanguage } from '@/contexts/LanguageContext'
import { Lightbulb, Building, Flame, PieChart, Users, Package, GraduationCap, ChevronDown } from 'lucide-react'

function limparNome(nomeRaw: string): string {
  if (!nomeRaw) return ''
  return nomeRaw.replace(/["\[\]]/g, '').trim()
}

function capitalizarNome(nome: string): string {
  return nome
    .split(/\s+/)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(' ')
}

function limparFormaPagamento(forma?: string | null): string {
  if (!forma) return ''
  return forma.includes('| Desc:') ? forma.split('| Desc:')[0].trim() : forma.trim()
}

interface RegistroProfRanking {
  nome: string
  ano: string
}

export default function InsightsTab() {
  const { t, language } = useLanguage()
  const [loading, setLoading] = useState(true)

  const [cnpjData, setCnpjData] = useState({ bancarizado: 0, especie: 0 })
  const [modalidadeData, setModalidadeData] = useState({ particular: 0, grupo: 0 })
  const [pacotesData, setPacotesData] = useState({ avulso: 0, pacote: 0 })
  const [topMeses, setTopMeses] = useState<{ mes: string; total: number }[]>([])
  const [topClientes, setTopClientes] = useState<{ nome: string; total: number }[]>([])

  // Dados e filtro de ano exclusivos do Ranking de Professores
  const [registrosProfs, setRegistrosProfs] = useState<RegistroProfRanking[]>([])
  const [anosDisponiveis, setAnosDisponiveis] = useState<string[]>([])
  const [anoRanking, setAnoRanking] = useState<string>('todos')

  const textosRanking = { pt: 'Ranking de Professores', en: 'Instructors Ranking', es: 'Ranking de Profesores' }
  const labelRankingProfs = textosRanking[language as keyof typeof textosRanking] || 'Ranking de Professores'
  
  const textosTopVol = { pt: 'Top 5 (Volume de Aulas)', en: 'Top 5 (Class Volume)', es: 'Top 5 (Volumen de Clases)' }
  const labelTopVol = textosTopVol[language as keyof typeof textosTopVol] || 'Top 5'

  const textosAulas = { pt: 'aulas', en: 'classes', es: 'clases' }
  const labelAulas = textosAulas[language as keyof typeof textosAulas] || 'aulas'

  const textosTodosAnos = { pt: 'Todos os anos', en: 'All years', es: 'Todos los años' }
  const labelTodosAnos = textosTodosAnos[language as keyof typeof textosTodosAnos] || 'Todos os anos'

  const textosGeral = { pt: 'Geral', en: 'All time', es: 'General' }
  const labelGeral = textosGeral[language as keyof typeof textosGeral] || 'Geral'

  const textosVazioRanking = {
    pt: 'Nenhuma aula registrada neste ano.',
    en: 'No classes recorded in this year.',
    es: 'No hay clases registradas en este año.'
  }
  const labelVazioRanking = textosVazioRanking[language as keyof typeof textosVazioRanking] || textosVazioRanking.pt

  useEffect(() => {
    async function fetchInsights() {
      setLoading(true)

      const [{ data: aulas }, { data: pacotes }, { data: profsCadastro }] = await Promise.all([
        supabase.from('registro_aulas').select('*').eq('excluido', false),
        supabase.from('pacotes').select('*').eq('excluido', false),
        supabase.from('professores').select('nome')
      ])

      const nomeOficialExato: Record<string, string> = {}
      const nomesCompletosPorPrimeiro: Record<string, Set<string>> = {}

      const registrarNomeCompleto = (nomeFormatado: string) => {
        if (!nomeFormatado.includes(' ')) return
        const primeiroNome = nomeFormatado.split(/\s+/)[0].toLowerCase()
        if (!nomesCompletosPorPrimeiro[primeiroNome]) {
          nomesCompletosPorPrimeiro[primeiroNome] = new Set()
        }
        nomesCompletosPorPrimeiro[primeiroNome].add(nomeFormatado)
      }

      ;(profsCadastro ?? []).forEach(prof => {
        const oficial = capitalizarNome(limparNome(prof.nome))
        if (!oficial) return
        nomeOficialExato[oficial.toLowerCase()] = oficial
        registrarNomeCompleto(oficial)
      })

      ;(aulas ?? []).forEach(a => {
        const arrayProfs = parseProfessores(a.nome_professor)
        arrayProfs?.forEach((profNome: string) => {
          const limpo = limparNome(profNome)
          const lower = limpo.toLowerCase()
          if (!limpo || lower === 'sem professor') return
          if (limpo.includes(' ')) {
            const oficial = nomeOficialExato[lower] || capitalizarNome(limpo)
            registrarNomeCompleto(oficial)
          }
        })
      })

      const resolverNomeProfessor = (nomeRaw: string): string => {
        const limpo = limparNome(nomeRaw)
        const lower = limpo.toLowerCase()
        if (!limpo || lower === 'sem professor') return ''

        if (!lower.includes(' ')) {
          const candidatos = nomesCompletosPorPrimeiro[lower]
          if (candidatos && candidatos.size === 1) {
            return Array.from(candidatos)[0]
          }
        }

        if (nomeOficialExato[lower]) return nomeOficialExato[lower]
        return capitalizarNome(limpo)
      }

      let banc = 0, esp = 0
      let part = 0, grp = 0
      let avulso = 0, pct = 0
      const meses: Record<string, number> = {}
      const clientes: Record<string, number> = {}
      const listaRegistrosProfs: RegistroProfRanking[] = []
      const anosSet = new Set<string>([String(new Date().getFullYear())])

      const somarMes = (dataStr: string, valor: number) => {
        if (!dataStr) return
        const mesAno = dataStr.substring(0, 7)
        meses[mesAno] = (meses[mesAno] || 0) + valor
      }

      const somarCliente = (nome: string, valor: number) => {
        if (!nome) return
        clientes[nome] = (clientes[nome] || 0) + valor
      }

      aulas?.forEach(a => {
        const valorPago = a.status_pagamento === 'Pago' ? Number(a.valor_aula) : (a.status_pagamento === 'Parcial' ? Number(a.valor_pago || 0) : 0)
        const formaLimpa = limparFormaPagamento(a.forma_pagamento)
        
        if (['Pix', 'Cartão de Crédito'].includes(formaLimpa)) banc += valorPago
        else if (['Dinheiro', 'Depix'].includes(formaLimpa)) esp += valorPago

        if (a.modalidade === 'Aula Particular') part += valorPago
        else if (a.modalidade === 'Aula Grupo') grp += valorPago

        if (!a.pacote_id) avulso += valorPago

        const anoAula = typeof a.data_aula === 'string' ? a.data_aula.substring(0, 4) : ''
        if (/^\d{4}$/.test(anoAula)) {
          anosSet.add(anoAula)
        }

        const arrayProfs = parseProfessores(a.nome_professor)
        if (arrayProfs && arrayProfs.length > 0) {
          arrayProfs.forEach((profNome: string) => {
            const nomeUnificado = resolverNomeProfessor(profNome)
            if (nomeUnificado) {
              listaRegistrosProfs.push({ nome: nomeUnificado, ano: anoAula })
            }
          })
        }

        somarMes(a.data_aula, valorPago)
        somarCliente(a.nome_cliente, valorPago)
      })

      pacotes?.forEach(p => {
        const valorPago = Number(p.valor_pago || 0)
        const formaLimpa = limparFormaPagamento(p.forma_pagamento)

        if (['Pix', 'Cartão de Crédito'].includes(formaLimpa)) banc += valorPago
        else if (['Dinheiro', 'Depix'].includes(formaLimpa)) esp += valorPago

        pct += valorPago

        somarMes(p.created_at, valorPago)
        somarCliente(p.nome_cliente, valorPago)
      })

      setCnpjData({ bancarizado: banc, especie: esp })
      setModalidadeData({ particular: part, grupo: grp })
      setPacotesData({ avulso, pacote: pct })

      const mesesArray = Object.entries(meses)
        .map(([mes, total]) => ({ mes: mes.split('-').reverse().join('/'), total }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 3)
      setTopMeses(mesesArray)

      const clientesArray = Object.entries(clientes)
        .map(([nome, total]) => ({ nome, total }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 5)
      setTopClientes(clientesArray)

      setRegistrosProfs(listaRegistrosProfs)
      setAnosDisponiveis(Array.from(anosSet).sort((a, b) => Number(b) - Number(a)))

      setLoading(false)
    }
    fetchInsights()
  }, [])

  // Calcula o Top 5 de professores dinamicamente conforme o ano selecionado
  const topProfessores = useMemo(() => {
    const profs: Record<string, number> = {}
    registrosProfs.forEach(reg => {
      if (anoRanking === 'todos' || reg.ano === anoRanking) {
        profs[reg.nome] = (profs[reg.nome] || 0) + 1
      }
    })

    return Object.entries(profs)
      .map(([nome, total]) => ({ nome, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
  }, [registrosProfs, anoRanking])

  const totalCnpj = cnpjData.bancarizado + cnpjData.especie
  const pctBancarizado = totalCnpj > 0 ? Math.round((cnpjData.bancarizado / totalCnpj) * 100) : 0
  const pctEspecie = totalCnpj > 0 ? Math.round((cnpjData.especie / totalCnpj) * 100) : 0

  const totalMod = modalidadeData.particular + modalidadeData.grupo
  const pctPart = totalMod > 0 ? Math.round((modalidadeData.particular / totalMod) * 100) : 0
  const pctGrp = totalMod > 0 ? Math.round((modalidadeData.grupo / totalMod) * 100) : 0

  const totalPkg = pacotesData.avulso + pacotesData.pacote
  const pctAvulso = totalPkg > 0 ? Math.round((pacotesData.avulso / totalPkg) * 100) : 0
  const pctPct = totalPkg > 0 ? Math.round((pacotesData.pacote / totalPkg) * 100) : 0

  return (
    <div className="px-4 py-2 flex flex-col gap-6 pb-24 animate-in fade-in duration-500 min-h-[80vh]">
      
      <div className="flex items-center gap-3 -mt-2">
        <div className="w-12 h-12 bg-gradient-to-br from-amber-400 to-orange-500 rounded-2xl flex items-center justify-center shadow-lg shadow-orange-500/30">
          <Lightbulb size={24} className="text-white" />
        </div>
        <div>
          <h2 className="text-xl font-black text-slate-800 tracking-tight leading-none mb-1">
            {t.insightsTab.titulo}
          </h2>
          <p className="text-xs font-medium text-slate-500">
            {t.insightsTab.subtitulo}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-20"><div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" /></div>
      ) : (
        <div className="flex flex-col gap-5">

          <div className="bg-white rounded-[24px] shadow-sm border border-slate-100 p-5">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Building size={16} className="text-indigo-500" /> {t.insightsTab.radarCnpj}
            </h3>
            <div className="flex justify-between items-end mb-2">
              <div>
                <span className="text-[10px] font-black uppercase text-indigo-500 tracking-widest block">{t.insightsTab.bancarizado}</span>
                <span className="text-lg font-black text-slate-800">{formatarValor(cnpjData.bancarizado)}</span>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-black uppercase text-emerald-500 tracking-widest block">{t.insightsTab.especie}</span>
                <span className="text-lg font-black text-slate-800">{formatarValor(cnpjData.especie)}</span>
              </div>
            </div>
            <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden flex">
              <div style={{ width: `${pctBancarizado}%` }} className="bg-indigo-500 h-full transition-all" />
              <div style={{ width: `${pctEspecie}%` }} className="bg-emerald-500 h-full transition-all" />
            </div>
            <div className="flex justify-between mt-1 text-[10px] font-bold text-slate-400">
              <span>{pctBancarizado}% Oficial</span>
              <span>{pctEspecie}% Por Fora</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="bg-white rounded-[24px] shadow-sm border border-slate-100 p-5 flex flex-col justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
                <PieChart size={16} className="text-rose-500" /> {t.insightsTab.raioX}
              </h3>
              <div className="flex flex-col gap-3">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-0.5">{t.insightsTab.particular} ({pctPart}%)</span>
                  <span className="text-sm font-black text-slate-800">{formatarValor(modalidadeData.particular)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-0.5">{t.insightsTab.grupo} ({pctGrp}%)</span>
                  <span className="text-sm font-black text-slate-800">{formatarValor(modalidadeData.grupo)}</span>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-[24px] shadow-sm border border-slate-100 p-5 flex flex-col justify-between">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
                <Package size={16} className="text-sky-500" /> {t.insightsTab.pesoPacotes}
              </h3>
              <div className="flex flex-col gap-3">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-0.5">{t.insightsTab.avulsas} ({pctAvulso}%)</span>
                  <span className="text-sm font-black text-slate-800">{formatarValor(pacotesData.avulso)}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block mb-0.5">{t.insightsTab.pacotes} ({pctPct}%)</span>
                  <span className="text-sm font-black text-slate-800">{formatarValor(pacotesData.pacote)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-slate-900 rounded-[24px] shadow-sm p-5">
            <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-4">
              <Flame size={16} className="text-orange-500" /> {t.insightsTab.termometro}
            </h3>
            <div className="flex flex-col gap-3">
              {topMeses.map((m, i) => (
                <div key={m.mes} className="flex justify-between items-center bg-slate-800/50 p-3 rounded-xl border border-slate-700">
                  <div className="flex items-center gap-3">
                    <span className="text-orange-500 font-black text-sm">#{i + 1}</span>
                    <span className="text-sm font-bold text-slate-200">{m.mes}</span>
                  </div>
                  <span className="text-sm font-black text-white">{formatarValor(m.total)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Ranking de Professores com Filtro de Ano */}
          <div className="bg-white rounded-[24px] shadow-sm border border-slate-100 p-5">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <GraduationCap size={16} className="text-violet-500 shrink-0" /> {labelRankingProfs}
              </h3>

              <div className="relative shrink-0">
                <select
                  value={anoRanking}
                  onChange={e => setAnoRanking(e.target.value)}
                  className="appearance-none bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200/70 rounded-xl pl-3 pr-7 py-1.5 text-[11px] font-bold uppercase tracking-wider cursor-pointer outline-none transition-colors"
                >
                  <option value="todos">{labelTodosAnos}</option>
                  {anosDisponiveis.map(ano => (
                    <option key={ano} value={ano}>
                      {ano}
                    </option>
                  ))}
                </select>
                <ChevronDown size={13} className="text-violet-500 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest block mb-3">
              {labelTopVol} • {anoRanking === 'todos' ? labelGeral : anoRanking}
            </span>

            {topProfessores.length === 0 ? (
              <p className="text-xs font-medium text-slate-400 text-center py-4">
                {labelVazioRanking}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {topProfessores.map((p, i) => (
                  <div key={p.nome} className="flex justify-between items-center py-2 border-b border-slate-50 last:border-0 gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-[10px] font-black text-slate-300 w-4 shrink-0">{i + 1}º</span>
                      <span className="text-xs font-bold text-slate-700 truncate">{p.nome}</span>
                    </div>
                    <span className="text-xs font-black text-slate-800 shrink-0 whitespace-nowrap">
                      {p.total} <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{labelAulas}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-[24px] shadow-sm border border-slate-100 p-5">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2 mb-4">
              <Users size={16} className="text-pink-500" /> {t.insightsTab.fidelidade}
            </h3>
            <span className="text-[10px] font-black uppercase text-slate-400 tracking-widest block mb-3">{t.insightsTab.topAlunos}</span>
            <div className="flex flex-col gap-2">
              {topClientes.map((c, i) => (
                <div key={c.nome} className="flex justify-between items-center py-2 border-b border-slate-50 last:border-0 gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-black text-slate-300 w-4 shrink-0">{i + 1}º</span>
                    <span className="text-xs font-bold text-slate-700 truncate">{c.nome}</span>
                  </div>
                  <span className="text-xs font-black text-slate-800 shrink-0 whitespace-nowrap">{formatarValor(c.total)}</span>
                </div>
              ))}
            </div>
          </div>

        </div>
      )}
    </div>
  )
}