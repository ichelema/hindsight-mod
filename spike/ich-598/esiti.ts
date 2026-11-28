// ICH-598: gate di luna + Jev con e senza la sezione «## Command outcomes» (bozza dell'ADR 0031).
// Uso dalla radice del repo: bun spike/ich-598/esiti.ts <comando> ...
//   prepara <dir> [giri] [n]  lavori gate-luna-{con,senza,nudo}-gN-pM e jev-{con,senza}-gN-pM in <dir>/lavori
//                             (default 3 giri; con [n] solo le prime n finestre con gli esiti, per la prova)
// Varianti: con = finestra com'è; senza = finestra senza la sezione; nudo = finestra senza la sezione e
// prompt del gate senza il paragrafo che la descrive. Jev non riceve il prompt: nudo usa il Jev di senza.
//   analizza <dir>            metriche; con tutte le 200 finestre scrive doc/benchmark-esiti/ (solo id,
//                             numeri ed etichette)
// I lavori girano nella mod di ICH-194: bun spike/ich-194/bench.ts esegui <dir>
// <dir> sta fuori dal repo (es. ~/.claude/tmp/ich598/giro): le risposte grezze contengono testo.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { conJev, mediana, medianaGiri, metricheGate, percentile, type Azione, type Etichetta, type MetricheGate, type RigaGate } from '../ich-194/analisi'
import { contenutoOpenAI, httpGateLuna, httpJev, valutaGate, valutaJev, type Http } from '../ich-194/core'
import * as T from '../ich-194/testi'

const RADICE = new URL('../../', import.meta.url).pathname
const JEV2 = `${RADICE}fixtures/jev2`
const DOC = `${RADICE}doc/benchmark-esiti`
const CONCORRENZA = 4 // come ICH-194
const BLOCCO = 50 // $.fs.read legge al massimo 4 MiB
const SOGLIA_MOD = 0.49 // ADR 0014
const VARIANTI = ['con', 'senza', 'nudo'] as const
type Variante = (typeof VARIANTI)[number]
const jevDi = (v: Variante) => (v === 'nudo' ? 'senza' : v)

// La sezione sta sempre in testa e finisce con la riga vuota prima del titolo dopo (controllato sulle 55).
const ESITI = /^## Command outcomes\n[\s\S]*?\n\n(?=## )/
export const senzaEsiti = (s: string) => s.replace(ESITI, '')
export const conEsiti = (s: string) => ESITI.test(s)

// Il paragrafo di GATE_PROMPT che descrive la sezione è una riga sola tra due righe vuote.
const PARAGRAFO = /\n\nThe window may open with a "## Command outcomes" section:[^\n]*(?=\n\n)/
export function senzaParagrafo(h: Http): Http {
  const corpo = JSON.parse(h.body) as { messages: { role: string; content: string }[] }
  const sistema = corpo.messages[0]!
  const nuovo = sistema.content.replace(PARAGRAFO, '')
  if (sistema.role !== 'system' || nuovo === sistema.content || nuovo.includes('Command outcomes')) throw new Error('paragrafo degli esiti non trovato nel prompt del gate')
  sistema.content = nuovo
  return { ...h, body: JSON.stringify(corpo) }
}

type Finestra = { id: string; content: string }
type Lavoro = { nome: string; out: string; concorrenza: number; compiti: { chiave: string; http: Http }[] }
type Grezzo = { latenza_ms: number; status?: number; text?: string; errore?: string }

const jsonl = <X>(p: string): X[] => readFileSync(p, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as X)
const leggi = <X>(p: string): X => JSON.parse(readFileSync(p, 'utf8')) as X
const blocchi = <X>(xs: X[]) => Array.from({ length: Math.ceil(xs.length / BLOCCO) }, (_, i) => xs.slice(i * BLOCCO, (i + 1) * BLOCCO))
const rete = (e: string) => (e.startsWith('fetch') ? 'rete' : e)

const comandi: Record<string, (args: string[]) => void> = {
  prepara([dir, giri = '3', n]) {
    if (!dir) throw new Error('uso: prepara <dir> [giri] [n]')
    mkdirSync(`${dir}/lavori`, { recursive: true })
    const tutte = jsonl<Finestra>(`${JEV2}/windows.jsonl`)
    const finestre = n ? tutte.filter(w => conEsiti(w.content)).slice(0, Number(n)) : tutte
    let lavori = 0
    for (let g = 1; g <= Number(giri); g++) for (const v of VARIANTI) {
      const testo = (w: Finestra) => (v === 'con' ? w.content : senzaEsiti(w.content))
      const gate = (s: string) => (v === 'nudo' ? senzaParagrafo(httpGateLuna(s)) : httpGateLuna(s))
      const tipi: [string, (s: string) => Http][] = [['gate-luna', gate], ...(v === 'nudo' ? [] : [['jev', httpJev] as [string, (s: string) => Http]])]
      blocchi(finestre).forEach((b, p) => {
        for (const [tipo, http] of tipi) {
          const nome = `${tipo}-${v}-g${g}-p${p + 1}`
          const l: Lavoro = { nome, out: `${dir}/risultati/${tipo}-${v}-g${g}`, concorrenza: CONCORRENZA, compiti: b.map(w => ({ chiave: w.id, http: http(testo(w)) })) }
          writeFileSync(`${dir}/lavori/${nome}.json`, JSON.stringify(l))
          lavori++
        }
      })
    }
    const conE = finestre.filter(w => conEsiti(w.content)).length
    console.log(`[prepara] ${lavori} lavori in ${dir}/lavori: ${finestre.length} finestre (${conE} con gli esiti), ${giri} giri, varianti ${VARIANTI.join(' e ')}`)
  },

  analizza([dir]) {
    if (!dir) throw new Error('uso: analizza <dir>')
    const R = `${dir}/risultati`
    const finestre = jsonl<Finestra>(`${JEV2}/windows.jsonl`)
    const conE = new Set(finestre.filter(w => conEsiti(w.content)).map(w => w.id))
    const giri = readdirSync(R).filter(d => /^gate-luna-con-g\d+$/.test(d)).map(d => Number(d.slice('gate-luna-con-g'.length))).sort((a, b) => a - b)
    if (!giri.length) throw new Error(`nessun risultato in ${R}`)
    // Con la prova girano solo alcune finestre: si misurano quelle con un risultato in tutte le cartelle.
    const etichette = jsonl<Etichetta>(`${JEV2}/retain_labels.jsonl`).filter(({ id }) =>
      giri.every(g => VARIANTI.every(v => existsSync(`${R}/gate-luna-${v}-g${g}/${id}.json`) && existsSync(`${R}/jev-${jevDi(v)}-g${g}/${id}.json`))))
    const attese = new Map<string, Azione>(etichette.map(e => [e.id, e.expected_action]))
    const grezzo = (gruppo: string, id: string) => leggi<Grezzo>(`${R}/${gruppo}/${id}.json`)

    const versioni: Record<string, Record<string, number>> = {}
    const versione = (k: string, x: Grezzo) => {
      let m = 'illeggibile'
      try {
        m = String((JSON.parse(x.text ?? '') as { model?: unknown }).model)
      } catch {}
      versioni[k] = { ...versioni[k], [m]: (versioni[k]?.[m] ?? 0) + 1 }
    }

    // Stessa lettura di bench.ts (ICH-194) per luna: timeout del legacy applicato a posteriori.
    const righe = (v: Variante, g: number): RigaGate[] => etichette.map(({ id }) => {
      const xj = grezzo(`jev-${jevDi(v)}-g${g}`, id)
      if (v !== 'nudo') versione(`jev ${v}`, xj)
      const vj = xj.errore ? { errore: rete(xj.errore) } : valutaJev(xj.status ?? 0, xj.text ?? '')
      const jev = 'errore' in vj ? { latenza_ms: xj.latenza_ms, errore: vj.errore } : { latenza_ms: xj.latenza_ms, f1: vj.f1 }
      const x = grezzo(`gate-luna-${v}-g${g}`, id)
      const base = { id, latenza_ms: x.latenza_ms, jev }
      if (x.errore) return { ...base, verdetto: 'skip', motivo: 'gate_error', errore: rete(x.errore) }
      if (x.latenza_ms > T.GATE_TIMEOUT_S * 1000) return { ...base, verdetto: 'skip', motivo: 'gate_error', errore: 'timeout' }
      versione(`luna ${v}`, x)
      const c = contenutoOpenAI(x.status ?? 0, x.text ?? '')
      if ('errore' in c) return { ...base, verdetto: 'skip', motivo: 'gate_error', errore: c.errore }
      const e = valutaGate(c.contenuto)
      if (e.error) return { ...base, verdetto: 'skip', motivo: 'gate_error', errore: 'non_valida', non_valida: true }
      return { ...base, verdetto: e.action, motivo: e.reason }
    })
    const perGiro = Object.fromEntries(VARIANTI.map(v => [v, giri.map(g => righe(v, g))])) as Record<Variante, RigaGate[][]>
    const regola = (soglia: number) => ({ soglia, timeout_ms: T.JEV_TIMEOUT_S * 1000 })
    const applica = (gs: RigaGate[][], soglia: number | null) => (soglia === null ? gs : gs.map(r => r.map(x => conJev(x, regola(soglia)))))

    // Mediana dei giri e intervallo min–max: dice se una differenza sta dentro la variabilità tra i giri.
    const intervallo = (m: MetricheGate[], k: keyof MetricheGate) => {
      const xs = m.map(x => x[k]).filter((x): x is number => typeof x === 'number')
      return xs.length ? [Math.min(...xs), Math.max(...xs)] : null
    }
    const misura = (gs: RigaGate[][], ids: Set<string>) => {
      const m = gs.map(r => metricheGate(r.filter(x => ids.has(x.id)), attese))
      return {
        mediana: medianaGiri(m),
        per_giro: m.map(({ tp, falsi_retain, precisione, copertura }) => ({ tp, falsi_retain, precisione, copertura })),
        intervallo: { tp: intervallo(m, 'tp'), falsi_retain: intervallo(m, 'falsi_retain'), copertura: intervallo(m, 'copertura') },
      }
    }
    const insiemi = { tutte: new Set(etichette.map(e => e.id)), con_esiti: new Set(etichette.map(e => e.id).filter(id => conE.has(id))) }
    const configurazioni: [string, number | null][] = [['luna da solo', null], ['luna + Jev 0.47', 0.47], [`luna + Jev ${SOGLIA_MOD}`, SOGLIA_MOD]]
    const gate = Object.fromEntries(configurazioni.map(([nome, s]) => [nome, Object.fromEntries(VARIANTI.map(v => [v,
      Object.fromEntries(Object.entries(insiemi).map(([k, ids]) => [k, misura(applica(perGiro[v], s), ids)])),
    ]))]))

    // Curva soglia → mediana di tp e falsi su tutte le finestre, poi il confronto a parità di falsi retain:
    // per ogni numero di falsi della curva «con», le memorie corrette migliori di ciascuna variante entro quei falsi.
    const griglia = Array.from({ length: 41 }, (_, i) => Math.round((0.3 + i / 100) * 100) / 100)
    const curva = Object.fromEntries(VARIANTI.map(v => [v, griglia.map(soglia => {
      const m = applica(perGiro[v], soglia).map(r => metricheGate(r, attese))
      return { soglia, tp: mediana(m.map(x => x.tp))!, falsi_retain: mediana(m.map(x => x.falsi_retain))! }
    })])) as Record<Variante, { soglia: number; tp: number; falsi_retain: number }[]>
    const migliore = (v: Variante, k: number) => {
      const ok = curva[v].filter(p => p.falsi_retain <= k)
      return ok.length ? ok.reduce((a, b) => (b.tp > a.tp ? b : a)) : null
    }
    const parita = [...new Set(curva.con.map(p => p.falsi_retain))].sort((a, b) => a - b).map(k => ({
      falsi_massimi: k, ...Object.fromEntries(VARIANTI.map(v => [v, migliore(v, k)])),
    }))

    // Verdetto di maggioranza nei giri, per finestra: quali finestre cambiano rispetto a «con».
    const maggioranza = (gs: RigaGate[][], id: string) => {
      const n = gs.filter(r => r.find(x => x.id === id)!.verdetto === 'retain').length
      return n * 2 > gs.length ? 'retain' : 'skip'
    }
    const cambiano = (s: number | null, altra: Variante) => {
      const [c, n] = [applica(perGiro.con, s), applica(perGiro[altra], s)]
      return etichette.filter(({ id }) => maggioranza(c, id) !== maggioranza(n, id))
        .map(({ id, expected_action }) => ({ id, attesa: expected_action, esiti: conE.has(id), con: maggioranza(c, id), [altra]: maggioranza(n, id) }))
    }
    const cambianoTutte = (s: number | null) => ({ senza: cambiano(s, 'senza'), nudo: cambiano(s, 'nudo') })

    // Jev sulle finestre con gli esiti: quanto cambia il punteggio senza la sezione.
    const f1 = (v: Variante, id: string) => mediana(perGiro[v].map(r => r.find(x => x.id === id)!.jev?.f1 ?? null))
    const delta = [...insiemi.con_esiti].map(id => {
      const [a, b] = [f1('con', id), f1('senza', id)]
      return a === null || b === null ? null : b - a
    }).filter((x): x is number => x !== null)
    const lat = (v: Variante) => {
      const xs = perGiro[v].flat().map(r => r.latenza_ms)
      return { p50_ms: percentile(xs, 50), p95_ms: percentile(xs, 95) }
    }
    const stabili = (v: Variante) => etichette.filter(({ id }) => new Set(perGiro[v].map(r => r.find(x => x.id === id)!.verdetto)).size === 1).length
    const errori = (v: Variante) => perGiro[v].flat().filter(r => r.errore || r.jev?.errore).length

    const riepilogo = {
      giri: giri.length,
      finestre: etichette.length,
      finestre_con_esiti: insiemi.con_esiti.size,
      gate,
      parita_di_falsi: parita,
      finestre_che_cambiano_rispetto_a_con: { 'luna da solo': cambianoTutte(null), [`luna + Jev ${SOGLIA_MOD}`]: cambianoTutte(SOGLIA_MOD) },
      jev_sulle_finestre_con_esiti: {
        delta_f1_mediana: mediana(delta), delta_f1_min: delta.length ? Math.min(...delta) : null, delta_f1_max: delta.length ? Math.max(...delta) : null,
        attraversano_la_soglia: [...insiemi.con_esiti].filter(id => {
          const [a, b] = [f1('con', id), f1('senza', id)]
          return a !== null && b !== null && (a >= SOGLIA_MOD) !== (b >= SOGLIA_MOD)
        }).length,
      },
      latenza_gate: Object.fromEntries(VARIANTI.map(v => [v, lat(v)])),
      stesso_verdetto_nei_giri: Object.fromEntries(VARIANTI.map(v => [v, stabili(v)])),
      errori: Object.fromEntries(VARIANTI.map(v => [v, errori(v)])),
      versioni,
      curva,
    }
    console.log(JSON.stringify(riepilogo, null, 1))
    if (etichette.length !== finestre.length) {
      console.log(`[analizza] PASS (prova: ${etichette.length} finestre su ${finestre.length}, doc/ non cambia)`)
      return
    }
    mkdirSync(DOC, { recursive: true })
    const righeDoc = VARIANTI.flatMap(v => perGiro[v].flatMap((r, i) => r.map(x => ({
      giro: giri[i], variante: v, id: x.id, verdetto: x.verdetto, motivo: x.motivo, latenza_ms: x.latenza_ms,
      ...(x.errore ? { errore: x.errore } : {}), jev_f1: x.jev?.f1 ?? null, ...(x.jev?.errore ? { jev_errore: x.jev.errore } : {}),
    }))))
    writeFileSync(`${DOC}/gate.jsonl`, righeDoc.map(r => JSON.stringify(r)).join('\n') + '\n')
    writeFileSync(`${DOC}/riepilogo.json`, JSON.stringify(riepilogo, null, 1) + '\n')
    console.log(`[analizza] PASS → doc/benchmark-esiti/ (gate.jsonl ${righeDoc.length} righe)`)
  },
}

if (import.meta.main) {
  const [nome, ...args] = process.argv.slice(2)
  const comando = nome ? comandi[nome] : undefined
  if (!comando) {
    console.error(`uso: bun spike/ich-598/esiti.ts <${Object.keys(comandi).join('|')}>`)
    process.exit(2)
  }
  comando(args)
}
