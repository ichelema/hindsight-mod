// ICH-194: comandi del benchmark. Uso dalla radice del repo: bun spike/ich-194/bench.ts <comando> ...
//   dividi                 divisione stabile di jev2 in fixtures/jev2/split.json
//   prepara <dir> [giri]   file dei lavori in <dir>/lavori (default 3 giri)
//   esegui <dir> [regex]   lancia i lavori nella mod con claude -p: catene luna, haiku e jev in parallelo
//   analizza <dir> [base]  metriche; scrive doc/benchmark-modelli/ (solo id, numeri ed etichette); con
//                          [base] = out-gate della baseline ICH-186 rifà la controprova su Jev (§2)
// <dir> sta fuori dal repo (es. ~/.claude/tmp/ich194/giro): le risposte grezze contengono testo.
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import {
  conJev, dividi, medianaGiri, medianeEsatte, metricheFiltro, metricheGate, percentile, scegliSoglia,
  type Azione, type Candidato, type Etichetta, type MetricheGate, type RigaGate,
} from './analisi'
import {
  contenutoAnthropic, contenutoOpenAI, httpFiltroHaikuApi, httpFiltroLuna, httpGateHaikuApi, httpGateLuna, httpJev, pertinente, preparaFiltro, promptDelRecall, richiestaFiltroHaiku,
  richiestaGateHaiku, senzaRecinto, valutaFiltro, valutaFiltroHaiku, valutaGate, valutaGateHaiku, valutaJev,
  type Classificazione, type Http,
  type RichiestaModello,
} from './core'
import * as T from './testi'

const RADICE = new URL('../../', import.meta.url).pathname
const JEV2 = `${RADICE}fixtures/jev2`
const GOLDEN = `${RADICE}fixtures/hs-golden`
const DOC = `${RADICE}doc/benchmark-modelli`
const MOD = new URL('./mod', import.meta.url).pathname
// Cartella di lavoro delle sessioni claude -p, fuori dal repo.
const RUN = `${process.env.HOME}/.claude/tmp/ich194/run`
const CONCORRENZA = 4 // come --workers 4 della baseline ICH-186
const BLOCCO = 50 // $.fs.read legge al massimo 4 MiB: 200 finestre in un file solo non ci stanno
const JEV_REGOLA = { soglia: T.JEV_THRESHOLD, timeout_ms: T.JEV_TIMEOUT_S * 1000 }
// Variante Haiku via API (fuori dal vincolo di ICH-194, chiesta dall'utente): la chiave sta in un file 0600
// e passa solo alle sessioni dei lavori haikuapi, con un nome diverso da ANTHROPIC_API_KEY.
const CHIAVE_ANTHROPIC = `${process.env.HOME}/.config/ich194/anthropic.key`
type Modello = 'luna' | 'haiku' | 'haikuapi'
const NOMI: Record<Modello, string> = { luna: 'luna', haiku: 'Haiku', haikuapi: 'Haiku API' }

const jsonl = <T>(p: string): T[] => readFileSync(p, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l) as T)
const leggi = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T
// Un risultato scritto a metà (sessione interrotta durante $.fs.write) conta come mancante.
const completo = (p: string) => {
  try {
    leggi(p)
    return true
  } catch {
    return false
  }
}
const pct1 = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : null)

type Finestra = { id: string; content: string }
type Compito = { chiave: string; http?: Http; modello?: RichiestaModello }
type Lavoro = { nome: string; out: string; concorrenza: number; compiti: Compito[] }
type Gold = { id: string; expected: string[]; min_hits?: number }

// Le 18 domande gold con un bank e il recorder (ICH-186): prompt e risultati del recall registrati.
function casiGold() {
  const gold = new Map(leggi<{ queries: Gold[] }>(`${RADICE}fixtures/benchmark/gold_questions.json`).queries.map(q => [q.id, q]))
  return jsonl<{ id: string; group: string; rec: boolean; file: string }>(`${GOLDEN}/esiti.jsonl`)
    .filter(e => e.group === 'gold-trinity' && e.rec)
    .map(e => {
      const rec = leggi<{ stdin: { prompt: string }; http: { response_body: { results: unknown[] } }[] }>(`${GOLDEN}/hindsight-recall/${e.file}`)
      return { id: e.id, gold: gold.get(e.id)!, filtro: preparaFiltro(promptDelRecall(rec.stdin.prompt), rec.http[0]!.response_body.results) }
    })
}

const comandi: Record<string, (args: string[]) => Promise<void> | void> = {
  dividi() {
    const { selezione, controllo } = dividi(jsonl<Etichetta>(`${JEV2}/retain_labels.jsonl`))
    const out = {
      descrizione: 'ICH-194, ADR 0015: metà di jev2 per scegliere la soglia di Jev (selezione) e per controllarla (controllo).',
      metodo: "dentro ogni classe di expected_action gli id si ordinano per sha256('ich194:' + id) e si alternano; i retain partono dalla selezione, gli skip dal controllo (spike/ich-194/analisi.ts, dividi)",
      selezione,
      controllo,
    }
    writeFileSync(`${JEV2}/split.json`, JSON.stringify(out, null, 1) + '\n')
    console.log(`[dividi] selezione=${selezione.length} controllo=${controllo.length} → fixtures/jev2/split.json`)
  },

  prepara([dir, giri = '3']) {
    if (!dir) throw new Error('uso: prepara <dir> [giri]')
    mkdirSync(`${dir}/lavori`, { recursive: true })
    const finestre = jsonl<Finestra>(`${JEV2}/windows.jsonl`)
    const gold = casiGold().filter(c => c.filtro.corpo)
    const scrivi = (nome: string, gruppo: string, compiti: Compito[]) => {
      const l: Lavoro = { nome, out: `${dir}/risultati/${gruppo}`, concorrenza: CONCORRENZA, compiti }
      const testo = JSON.stringify(l)
      if (testo.length > 3_500_000) throw new Error(`${nome}: ${testo.length} byte, troppo per $.fs.read`)
      writeFileSync(`${dir}/lavori/${nome}.json`, testo)
    }
    const blocchi = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / BLOCCO) }, (_, i) => xs.slice(i * BLOCCO, (i + 1) * BLOCCO))
    let n = 0
    for (let g = 1; g <= Number(giri); g++) {
      blocchi(finestre).forEach((b, p) => {
        scrivi(`gate-luna-g${g}-p${p + 1}`, `gate-luna-g${g}`, b.map(w => ({ chiave: w.id, http: httpGateLuna(w.content) })))
        scrivi(`gate-haiku-g${g}-p${p + 1}`, `gate-haiku-g${g}`, b.map(w => ({ chiave: w.id, modello: richiestaGateHaiku(w.content) })))
        scrivi(`jev-g${g}-p${p + 1}`, `jev-g${g}`, b.map(w => ({ chiave: w.id, http: httpJev(w.content) })))
        scrivi(`gate-haikuapi-g${g}-p${p + 1}`, `gate-haikuapi-g${g}`, b.map(w => ({ chiave: w.id, http: httpGateHaikuApi(w.content) })))
        n += 4
      })
      scrivi(`filtro-luna-g${g}`, `filtro-luna-g${g}`, gold.map(c => ({
        chiave: c.id, http: httpFiltroLuna(c.filtro.corpo!),
      })))
      scrivi(`filtro-haiku-g${g}`, `filtro-haiku-g${g}`, gold.map(c => ({ chiave: c.id, modello: richiestaFiltroHaiku(c.filtro.user) })))
      scrivi(`filtro-haikuapi-g${g}`, `filtro-haikuapi-g${g}`, gold.map(c => ({ chiave: c.id, http: httpFiltroHaikuApi(c.filtro.user) })))
      n += 3
    }
    console.log(`[prepara] ${n} lavori in ${dir}/lavori: ${finestre.length} finestre, ${gold.length} domande gold, ${giri} giri`)
  },

  // Tre catene in parallelo, una per fornitore: luna (OpenAI), haiku (abbonamento), jev (TypeSafe).
  // Dentro una catena i lavori vanno in serie, giro per giro. Un lavoro con risultati mancanti si
  // rilancia fino a 2 volte: la mod salta i compiti già scritti.
  async esegui([dir, filtro = '.']) {
    if (!dir) throw new Error('uso: esegui <dir> [regex]')
    mkdirSync(`${dir}/log`, { recursive: true })
    mkdirSync(RUN, { recursive: true })
    const nomi = readdirSync(`${dir}/lavori`).map(f => f.replace(/\.json$/, '')).filter(n => new RegExp(filtro).test(n))
    const ordine = (n: string) => [Number(/-g(\d+)/.exec(n)?.[1]), n.startsWith('filtro') ? 1 : 0, Number(/-p(\d+)/.exec(n)?.[1] ?? 0)]
    nomi.sort((a, b) => { const [x, y] = [ordine(a), ordine(b)]; return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]! })
    // Percorso reale fissato all'avvio: un aggiornamento di Claude Code durante il giro non cambia versione.
    const claude = realpathSync(Bun.which('claude') ?? 'claude')
    console.log(`[esegui] ${claude}`)
    const catena = (n: string) => (n.includes('luna') ? 'luna' : n.includes('haikuapi') ? 'haikuapi' : n.includes('haiku') ? 'haiku' : 'jev')
    const chiave = existsSync(CHIAVE_ANTHROPIC) ? readFileSync(CHIAVE_ANTHROPIC, 'utf8').trim() : ''
    const uno = async (nome: string) => {
      const lavoro = leggi<Lavoro>(`${dir}/lavori/${nome}.json`)
      const mancanti = () => lavoro.compiti.filter(c => !completo(`${lavoro.out}/${c.chiave}.json`)).length
      for (let tentativo = 1; tentativo <= 3 && mancanti(); tentativo++) {
        const t0 = Date.now()
        let codice: number | string
        try {
          const env = catena(nome) === 'haikuapi' ? { ...process.env, ICH194_ANTHROPIC_API_KEY: chiave } : process.env
          const p = Bun.spawn([claude, '-p', '--plugin-dir', MOD, '--model', 'haiku', `ICH194 ${dir}/lavori/${nome}.json`], {
            cwd: RUN, env, stdout: Bun.file(`${dir}/log/${nome}.${tentativo}.log`), stderr: Bun.file(`${dir}/log/${nome}.${tentativo}.err`),
          })
          codice = await p.exited
        } catch (err) {
          codice = `avvio fallito: ${String(err).slice(0, 200)}`
        }
        console.log(`[${nome}] tentativo=${tentativo} exit=${codice} mancanti=${mancanti()}/${lavoro.compiti.length} durata=${Math.round((Date.now() - t0) / 1000)}s`)
      }
      if (mancanti()) console.log(`[${nome}] FAIL: ${mancanti()} risultati mancanti`)
      return !mancanti()
    }
    const catene = ['luna', 'haiku', 'jev', 'haikuapi'].filter(k => {
      const salta = k === 'haikuapi' && !chiave && nomi.some(n => catena(n) === k)
      if (salta) console.log(`[esegui] lavori haikuapi saltati: manca ${CHIAVE_ANTHROPIC}`)
      return !salta
    })
    const esiti = await Promise.all(catene.map(async k => {
      let ok = true
      for (const n of nomi.filter(n => catena(n) === k)) ok = (await uno(n)) && ok
      return ok
    }))
    console.log(esiti.every(Boolean) ? '[esegui] PASS' : '[esegui] FAIL')
    if (!esiti.every(Boolean)) process.exitCode = 1
  },

  analizza([dir, base]) {
    if (!dir) throw new Error('uso: analizza <dir> [out-gate della baseline]')
    const R = `${dir}/risultati`
    const etichette = jsonl<Etichetta>(`${JEV2}/retain_labels.jsonl`)
    const attese = new Map<string, Azione>(etichette.map(e => [e.id, e.expected_action]))
    const meta = leggi<{ selezione: string[]; controllo: string[] }>(`${JEV2}/split.json`)
    const giri = readdirSync(R).filter(d => /^gate-luna-g\d+$/.test(d)).map(d => Number(d.slice(11))).sort()
    const limiti: Record<string, number> = {}
    const conta = (k: string) => (limiti[k] = (limiti[k] ?? 0) + 1)

    type Grezzo = { latenza_ms: number; status?: number; text?: string; errore?: string; modello?: { isAnswered: boolean; text?: string; reason?: string; status?: number; error?: unknown; usage?: { output_tokens: number } } }
    const grezzo = (gruppo: string, id: string) => leggi<Grezzo>(`${R}/${gruppo}/${id}.json`)

    // Contenuto della risposta del modello, o l'errore tecnico. Timeout del legacy applicati a posteriori
    // per luna (il fetch della mod non ha timeout); Haiku ha timeoutMs nella richiesta.
    const contenuto = (g: Grezzo, timeout_ms: number, m: Modello): { contenuto: string; recinto?: boolean; out?: number } | { errore: string } => {
      if (m === 'haiku') {
        const m = g.modello
        if (!m) return { errore: g.errore ?? 'senza_esito' }
        if (!m.isAnswered) {
          const k = m.reason === 'api-error' ? `api-error_${m.status ?? '?'}` : m.reason === 'aborted' && g.latenza_ms >= timeout_ms - 50 ? 'timeout' : String(m.reason)
          conta(k)
          if (m.reason === 'api-error') console.log(`[haiku] rifiuto: status=${m.status} ${JSON.stringify(m.error).slice(0, 200)}`)
          return { errore: k }
        }
        const s = senzaRecinto(m.text ?? '')
        return { contenuto: s.testo, recinto: s.recinto, out: m.usage?.output_tokens }
      }
      if (g.errore) return { errore: g.errore.startsWith('fetch') ? 'rete' : g.errore }
      if (g.latenza_ms > timeout_ms) return { errore: 'timeout' }
      return (m === 'haikuapi' ? contenutoAnthropic : contenutoOpenAI)(g.status ?? 0, g.text ?? '')
    }

    const modelli: Modello[] = ['luna', 'haiku', ...(existsSync(`${R}/gate-haikuapi-g1`) ? ['haikuapi' as const] : [])]
    const righeGate: (RigaGate & { giro: number; modello: string; recinto?: boolean; token_uscita?: number })[] = []
    const perGiro: Record<string, RigaGate[][]> = Object.fromEntries(modelli.map(m => [m, []]))
    for (const g of giri) {
      const jev = new Map(etichette.map(({ id }) => {
        const x = grezzo(`jev-g${g}`, id)
        const v = x.errore ? { errore: x.errore.startsWith('fetch') ? 'rete' : x.errore } : valutaJev(x.status ?? 0, x.text ?? '')
        return [id, 'errore' in v ? { latenza_ms: x.latenza_ms, errore: v.errore } : { latenza_ms: x.latenza_ms, f1: v.f1 }] as const
      }))
      for (const modello of modelli) {
        const righe = etichette.map(({ id }): RigaGate & { recinto?: boolean; token_uscita?: number } => {
          const x = grezzo(`gate-${modello}-g${g}`, id)
          const c = contenuto(x, T.GATE_TIMEOUT_S * 1000, modello)
          const base = { id, latenza_ms: x.latenza_ms, jev: jev.get(id) }
          if ('errore' in c) return { ...base, verdetto: 'skip', motivo: 'gate_error', errore: c.errore }
          // Haiku: lo schema scritto nel prompt lo controlla la mod; luna ha lo schema strict del fornitore.
          const e = modello === 'luna' ? valutaGate(c.contenuto) : valutaGateHaiku(c.contenuto)
          const extra = { ...(c.recinto ? { recinto: true } : {}), ...(c.out !== undefined ? { token_uscita: c.out } : {}) }
          if (e.error) return { ...base, ...extra, verdetto: 'skip', motivo: 'gate_error', errore: 'non_valida', non_valida: true }
          return { ...base, ...extra, verdetto: e.action, motivo: e.reason }
        })
        perGiro[modello]!.push(righe)
        righeGate.push(...righe.map(r => ({ giro: g, modello, ...r })))
      }
    }

    const configurazioni = Object.fromEntries(modelli.flatMap(m => [
      [`${NOMI[m]} da solo`, perGiro[m]!],
      [`${NOMI[m]} + Jev 0.47`, perGiro[m]!.map(r => r.map(x => conJev(x, JEV_REGOLA)))],
    ]))
    const gate = Object.fromEntries(Object.entries(configurazioni).map(([k, gs]) => {
      const m = gs.map(r => metricheGate(r, attese))
      return [k, { per_giro: m, mediana: medianaGiri(m) }]
    })) as Record<string, { per_giro: MetricheGate[]; mediana: MetricheGate }>
    const latenzaJev = (() => {
      const xs = righeGate.filter(r => r.modello === 'luna' && r.jev).map(r => r.jev!.latenza_ms)
      return { p50_ms: percentile(xs, 50), p95_ms: percentile(xs, 95), errori: righeGate.filter(r => r.modello === 'luna' && r.jev?.errore).length }
    })()
    const stabilita = Object.fromEntries(modelli.map(m => [m, etichette.filter(({ id }) => new Set(perGiro[m]!.map(r => r.find(x => x.id === id)!.verdetto)).size === 1).length]))

    // Soglia di Jev (ADR 0015): scelta sulla selezione con la copertura minima di luna + Jev 0.47 sulla stessa metà.
    const metà = { selezione: new Set(meta.selezione), controllo: new Set(meta.controllo) }
    const suMetà = (gs: RigaGate[][], ids: Set<string>, soglia: number) =>
      medianaGiri(gs.map(r => metricheGate(r.filter(x => ids.has(x.id)).map(x => conJev(x, { ...JEV_REGOLA, soglia })), attese)))
    const rifSel = suMetà(perGiro.luna!, metà.selezione, T.JEV_THRESHOLD)
    const rifCtl = suMetà(perGiro.luna!, metà.controllo, T.JEV_THRESHOLD)
    const soglie = Object.fromEntries(modelli.map(m => {
      const minima = medianeEsatte(perGiro.luna!, metà.selezione, attese, JEV_REGOLA).copertura
      const s = scegliSoglia(perGiro[m]!, metà.selezione, attese, minima, JEV_REGOLA.timeout_ms)
      return [m, {
        soglia: s.soglia,
        selezione: s.soglia === null ? null : suMetà(perGiro[m]!, metà.selezione, s.soglia),
        controllo: s.soglia === null ? null : suMetà(perGiro[m]!, metà.controllo, s.soglia),
        a_047: { selezione: suMetà(perGiro[m]!, metà.selezione, T.JEV_THRESHOLD), controllo: suMetà(perGiro[m]!, metà.controllo, T.JEV_THRESHOLD) },
        curva: s.curva.filter(p => Math.round(p.soglia * 100) % 5 === 0 || p.soglia === s.soglia),
      }]
    }))

    // Filtro: candidati = primi 3 risultati registrati; bypass e pertinenza non dipendono dal modello.
    const gold = casiGold()
    const righeFiltro: Record<string, unknown>[] = []
    const filtro: Record<string, unknown> = {}
    const senzaFiltro = metricheFiltro(gold.map(c => ({ candidati: c.filtro.validi.map((r, i) => ({ id: String(i), pertinente: pertinente(r.text, c.gold.expected, c.gold.min_hits), bypass: true })), fallito: false })))
    for (const modello of modelli) {
      const giriFiltro = giri.map(g => gold.map(c => {
        const x = grezzo(`filtro-${modello}-g${g}`, c.id)
        const co = contenuto(x, T.FILTER_TIMEOUT_S * 1000, modello)
        const v = 'errore' in co ? co : (modello === 'luna' ? valutaFiltro : valutaFiltroHaiku)(co.contenuto, c.filtro.candidati)
        const fallito = !(v instanceof Map)
        const candidati: Candidato[] = c.filtro.validi.map((r, i) => ({
          id: String(i), pertinente: pertinente(r.text, c.gold.expected, c.gold.min_hits), bypass: c.filtro.bypass.includes(i),
          ...(v instanceof Map && v.has(i) ? { classe: (v.get(i) as Classificazione).confidence } : {}),
        }))
        righeFiltro.push({ giro: g, modello, domanda: c.id, latenza_ms: x.latenza_ms, fallito, ...(fallito ? { errore: (v as { errore: string }).errore } : {}), candidati: candidati.map(({ id, pertinente, bypass, classe }) => ({ indice: Number(id), pertinente, bypass, classe: classe ?? null })) })
        return { candidati, fallito }
      }))
      const m = giriFiltro.map(metricheFiltro)
      const lat = righeFiltro.filter(r => r.modello === modello).map(r => r.latenza_ms as number)
      filtro[modello] = { per_giro: m, mediana: Object.fromEntries(Object.keys(m[0]!).map(k => [k, m.map(x => x[k as keyof typeof x]).sort((a, b) => a - b)[Math.ceil(m.length / 2) - 1]])), p50_ms: percentile(lat, 50), p95_ms: percentile(lat, 95) }
    }

    // Controprova della §2: il Jev di oggi (stesso giro) sulle finestre che luna ha messo retain nella
    // baseline ICH-186, cioè dove la baseline ha chiamato Jev.
    const versioniJev: Record<string, number> = {}
    for (const g of giri) for (const { id } of etichette) {
      const x = grezzo(`jev-g${g}`, id)
      try {
        const v = String((JSON.parse(x.text ?? '') as { model?: unknown }).model)
        versioniJev[v] = (versioniJev[v] ?? 0) + 1
      } catch {}
    }
    const jevDiOggi = base ? giri.map(g => {
      const f1 = new Map(righeGate.filter(r => r.modello === 'luna' && r.giro === g).map(r => [r.id, r.jev?.f1]))
      const passa = (id: string) => (f1.get(id) ?? -1) >= T.JEV_THRESHOLD
      const chiamate = jsonl<{ id: string; predicted: string; reason: string }>(`${base}/risultati-${g}.jsonl`)
        .filter(r => r.predicted === 'retain' || r.reason === 'jev_rejected')
      const diverse = chiamate.filter(r => passa(r.id) !== (r.predicted === 'retain'))
      const oggiPassa = diverse.filter(r => passa(r.id))
      const salvate = chiamate.filter(r => passa(r.id))
      const tp = salvate.filter(r => attese.get(r.id) === 'retain').length
      return {
        giro: g, coppie: chiamate.length, decisioni_diverse: diverse.length, oggi_passa_allora_respinta: oggiPassa.length,
        di_cui_da_scartare: oggiPassa.filter(r => attese.get(r.id) === 'skip').length,
        oggi_respinge_allora_passava: diverse.length - oggiPassa.length,
        precisione: pct1(tp, salvate.length), copertura: pct1(tp, etichette.filter(e => e.expected_action === 'retain').length),
      }
    }) : null

    const riepilogo = {
      giri: giri.length,
      gate,
      jev: { ...latenzaJev, nota: 'Jev è calcolato una volta per finestra e per giro e si applica ai retain di entrambi i modelli' },
      riproduzione_baseline: {
        baseline: { precisione: 76.7, copertura: 49.3 },
        mod: { precisione: gate['luna + Jev 0.47']!.mediana.precisione, copertura: gate['luna + Jev 0.47']!.mediana.copertura },
        versioni_jev: versioniJev,
        jev_di_oggi_sui_verdetti_di_luna_della_baseline: jevDiOggi,
      },
      stabilita_stesso_verdetto_nei_giri: stabilita,
      soglia_jev: { riferimento_luna_047: { selezione: rifSel, controllo: rifCtl }, ...soglie },
      filtro: { senza_filtro: senzaFiltro, ...filtro },
      limiti_haiku: limiti,
    }
    mkdirSync(DOC, { recursive: true })
    writeFileSync(`${DOC}/gate.jsonl`, righeGate.map(r => JSON.stringify(r)).join('\n') + '\n')
    writeFileSync(`${DOC}/filtro.jsonl`, righeFiltro.map(r => JSON.stringify(r)).join('\n') + '\n')
    writeFileSync(`${DOC}/riepilogo.json`, JSON.stringify(riepilogo, null, 1) + '\n')
    console.log(JSON.stringify(riepilogo, null, 1))
    console.log(`[analizza] PASS → doc/benchmark-modelli/ (gate.jsonl ${righeGate.length} righe, filtro.jsonl ${righeFiltro.length} righe)`)
  },
}

const [nome, ...args] = process.argv.slice(2)
const comando = nome ? comandi[nome] : undefined
if (!comando) {
  console.error(`uso: bun spike/ich-194/bench.ts <${Object.keys(comandi).join('|')}>`)
  process.exit(2)
}
await comando(args)
