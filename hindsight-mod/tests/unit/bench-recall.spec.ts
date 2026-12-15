import { describe, expect, test } from 'bun:test'
import { GOLD_FILE } from '../../src/core/bench/filtro'
import type { CorsaRecall, RigaRecall } from '../../src/core/bench/recall'
import type { RiepilogoRecall } from '../../src/core/bench/recall-report'
import {
  altreMems,
  bankOf,
  banksReply,
  DIR,
  DEFAULT,
  type FakeMem,
  fakeMems,
  isElenco,
  realFile,
  recallReply,
  type Reply,
  VOYAGE,
  voyageReply,
  world,
} from './bench-world'

// Spec benchmark «Decisioni sui test», recall (§7, §8) e decisioni A1–A9 di ICH-498: un bank, più bank con il rerank,
// rerank fallito, errori tecnici, controllo dei bank, K, nel_server, stop, chiavi, --set e --banks, ripresa, dataset
// vero, rapporto e riferimento. Porte finte, mai rete. Ogni test guarda tutte le richieste al server.

type Grezza = { giro: number; id: string; fornitore: string; bank?: string; richiesta: { url: string; metodo: string; corpo: string } | null; esito: string; latenza_ms: number | null }
const RIGHE = `${DIR}/righe.jsonl`
const GREZZE = `${DIR}/grezze.jsonl`
const RIEPILOGO = `${DIR}/riepilogo.json`
const RAPPORTO = `${DIR}/rapporto.md`
const CORSA = `${DIR}/corsa.json`
const BASE = 'http://127.0.0.1:8888/v1/default'
const ELENCO = `${BASE}/banks?limit=1000&offset=0`
const DUE = ['--banks', 'trinity-project,hindsight-mod']
type W = ReturnType<typeof world>
const hs = (w: W) => w.calls.filter(c => c.provider === 'hindsight')
const voy = (w: W) => w.calls.filter(c => c.provider === 'voyage')
const recalls = (w: W) => hs(w).filter(c => !isElenco(c.url))
const righe = (w: W) => w.jsonl<RigaRecall>(RIGHE)
const riga = (w: W, id: string) => righe(w).find(r => r.id === id)
const riepilogo = (w: W) => w.json<RiepilogoRecall>(RIEPILOGO)

// Al server vanno solo GET <api_base>/banks?limit&offset e POST <api_base>/banks/<nome>/memories/recall: mai altre
// richieste su banks/<nome>, che con PUT creano il bank (§7).
function soloLetture(w: W) {
  for (const c of hs(w)) {
    const ok =
      (c.init?.method === 'GET' && /^http:\/\/127\.0\.0\.1:8888\/v1\/default\/banks\?limit=1000&offset=\d+$/.test(c.url)) ||
      (c.init?.method === 'POST' && /^http:\/\/127\.0\.0\.1:8888\/v1\/default\/banks\/[^/]+\/memories\/recall$/.test(c.url))
    expect({ url: c.url, metodo: c.init?.method, ok }).toEqual({ url: c.url, metodo: c.init?.method, ok: true })
  }
}

// Server con i bank dati e le memorie per bank (default: fakeMems per trinity-project, altreMems per hindsight-mod).
const server = (banks: readonly string[], mems: (bank: string, id: string) => FakeMem[] = (b, id) => (b === 'hindsight-mod' ? altreMems(id) : fakeMems(id)), extra: { delay?: number } = {}) =>
  (id: string, _n: number, _init: unknown, url: string): Reply => (isElenco(url) ? banksReply(banks) : recallReply(mems(bankOf(url), id), extra))

describe('riga', () => {
  test('un bank: payload del §5, taglio a recall_max_results, nessuna chiamata a Voyage', async () => {
    const w = world()
    // Con un bank la chiave di Voyage non serve.
    expect(await w.run(['recall', DIR], {})).toBe(0)
    soloLetture(w)
    expect(hs(w)[0]?.url).toBe(ELENCO)
    expect(recalls(w)).toHaveLength(18)
    expect(voy(w)).toHaveLength(0)
    const c = recalls(w).find(x => x.id === 'q01')
    expect(c?.url).toBe(`${BASE}/banks/trinity-project/memories/recall`)
    expect(c?.timeoutMs).toBe(10000)
    expect(JSON.parse(c?.init?.body ?? '{}')).toEqual({
      query: 'query q01',
      budget: 'mid',
      max_tokens: 2048,
      tags: ['claude-code'],
      tags_match: 'any',
      query_timestamp: expect.any(String),
      types: ['observation', 'world', 'experience'],
      include: { entities: null },
      min_scores: { reranker: 0.45 },
    })
    // 5 memorie dal server, le prime 3 nella lista finale: pertinenti la prima e la terza.
    expect(riga(w, 'q01')).toEqual({
      giro: 1,
      id: 'q01',
      completa: true,
      banks: [{ bank: 'trinity-project', esito: 'valida', errore: null, risultati: 5, latenza_ms: 0 }],
      rerank: null,
      merge: null,
      rerank_error: null,
      finale: [true, false, true],
      nel_server: true,
      latenza_ms: 0,
    })
    const s = riepilogo(w)
    expect(s.metriche.qualita).toEqual({ domande: 18, mrr: 1, r1: 1, r3: 1, trovate_in_k: 18, trovate_nel_server: 18, risultati_medi: 3 })
    expect(s.corsa).toMatchObject({ api_base: BASE, banks: ['trinity-project'], k: 3, giri: 1 })
    expect(s.riferimento).toBeNull()
    expect(w.out()).toContain('chiamate previste: recall 18, Voyage 0 (un bank)\n')
    // Una risposta grezza per recall, con il bank.
    expect(w.jsonl<Grezza>(GREZZE).filter(g => g.id === 'q01')).toEqual([expect.objectContaining({ fornitore: 'hindsight', bank: 'trinity-project', esito: 'valida' })])
  })

  test('due bank: multiRecall con il rerank di Voyage, soglia, taglio a max_n, latenze', async () => {
    // Voyage mette prima una non pertinente, poi la pertinente del secondo bank; «cinque alfa» sotto la soglia 0,6.
    const score = (d: string) => (d.includes(' due') ? 0.99 : d.startsWith('hindsight-mod') && d.includes('beta') ? 0.95 : d.includes('cinque') ? 0.5 : 0.7)
    const w = world({
      hindsight: server(['trinity-project', 'hindsight-mod'], undefined, { delay: 40 }),
      voyage: (_id, _n, init) => voyageReply(init, score, { delay: 25 }),
    })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(0)
    soloLetture(w)
    expect(recalls(w)).toHaveLength(36)
    expect(voy(w)).toHaveLength(18)
    const v = voy(w).find(x => x.id === 'q01')
    expect(v?.url).toBe('https://api.voyageai.com/v1/rerank')
    expect(v?.timeoutMs).toBe(6000)
    expect(v?.init?.headers).toEqual({ 'Content-Type': 'application/json', Authorization: `Bearer ${VOYAGE.VOYAGE_API_KEY}` })
    expect(JSON.parse(v?.init?.body ?? '{}')).toEqual({
      model: 'rerank-2.5',
      query: 'query q01',
      documents: [...fakeMems('q01'), ...altreMems('q01')].map(m => m.text),
    })
    expect(riga(w, 'q01')).toEqual({
      giro: 1,
      id: 'q01',
      completa: true,
      banks: [
        { bank: 'trinity-project', esito: 'valida', errore: null, risultati: 5, latenza_ms: 40 },
        { bank: 'hindsight-mod', esito: 'valida', errore: null, risultati: 2, latenza_ms: 40 },
      ],
      rerank: { esito: 'valida', errore: null, latenza_ms: 25, token: 100 },
      merge: 'voyage',
      rerank_error: null,
      // due (no), hindsight-mod beta, Alfa uno, tre beta, quattro alfa: 5 su 6 sopra la soglia.
      finale: [false, true, true, true, true],
      nel_server: true,
      latenza_ms: 65,
    })
    const s = riepilogo(w)
    expect(s.metriche.qualita).toEqual({ domande: 18, mrr: 0.5, r1: 0, r3: 1, trovate_in_k: 18, trovate_nel_server: 18, risultati_medi: 5 })
    expect(s.corsa.k).toBe(5)
    expect(s.token.voyage).toBe(1800)
    expect(s.metriche.latenze.recall).toEqual({ p50: 65, p95: 65, n: 18 })
    expect(w.out()).toContain('chiamate previste: recall 36, Voyage al massimo 18\n')
    // La chiave di Voyage non finisce in nessun file della corsa: le grezze non hanno gli header.
    for (const [p, b] of w.data) expect({ p, chiave: new TextDecoder().decode(b).includes(VOYAGE.VOYAGE_API_KEY) }).toEqual({ p, chiave: false })
    expect(w.jsonl<Grezza>(GREZZE).filter(g => g.id === 'q01').map(g => g.fornitore)).toEqual(['hindsight', 'hindsight', 'voyage'])
  })

  test('rerank fallito con la soglia: lista vuota, rango assente, riga completa', async () => {
    const w = world({ voyage: () => ({ status: 200, text: 'non json' }) })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(0)
    expect(riga(w, 'q01')).toMatchObject({ completa: true, merge: 'rerank-failed-min-score', rerank_error: 'json', rerank: { esito: 'non_valida' }, finale: [], nel_server: true })
    const s = riepilogo(w)
    expect(s.metriche.qualita).toEqual({ domande: 18, mrr: 0, r1: 0, r3: 0, trovate_in_k: 0, trovate_nel_server: 18, risultati_medi: 0 })
    expect(s.errori.voyage.non_valide).toBe(18)
  })

  test('Voyage con http 500: riga mancante ed exit 1; la ripresa rifà solo quella', async () => {
    let rotto = true
    const w = world({ voyage: (id, n, init, url) => (rotto && id === 'q01' ? { status: 500, text: 'giù' } : DEFAULT.voyage(id, n, init, url)) })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(1)
    expect(riga(w, 'q01')).toMatchObject({ completa: false, rerank: { esito: 'tecnico', errore: 'http 500' } })
    expect(riepilogo(w).righe).toEqual({ attese: 18, complete: 17, mancanti: 1 })
    expect(w.text(RAPPORTO)).toContain('misura incompleta: 1 righe mancanti')
    rotto = false
    const prima = w.calls.length
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(0)
    // Elenco dei bank, i due recall e il rerank di q01.
    expect(w.calls.slice(prima).map(c => `${c.provider} ${c.id}`)).toEqual(['hindsight ', 'hindsight q01', 'hindsight q01', 'voyage q01'])
    expect(riepilogo(w).righe.mancanti).toBe(0)
  })

  test('errore tecnico in una ricerca: riga mancante, niente Voyage', async () => {
    const w = world({ hindsight: (id, n, init, url) => (bankOf(url) === 'hindsight-mod' && id === 'q01' ? 'network' : DEFAULT.hindsight(id, n, init, url)) })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(1)
    expect(riga(w, 'q01')).toMatchObject({ completa: false, rerank: null, banks: [{ esito: 'valida' }, { esito: 'tecnico', errore: 'network', risultati: null }] })
    expect(voy(w).map(c => c.id)).not.toContain('q01')
  })

  test('bank che risponde 404: esito di produzione contato, riga completa con il solo altro bank, exit 1', async () => {
    const w = world({ hindsight: (id, n, init, url) => (bankOf(url) === 'hindsight-mod' ? { status: 404, text: 'no' } : DEFAULT.hindsight(id, n, init, url)) })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(1)
    // Un bank solo con risultati e la soglia attiva: il rerank parte comunque (§7 punto 4).
    expect(riga(w, 'q01')).toMatchObject({ completa: true, merge: 'voyage', banks: [{ esito: 'valida' }, { esito: 'rifiutata', errore: 'http 404' }] })
    expect(riepilogo(w).errori.hindsight.rifiutate).toBe(18)
    expect(w.text(RAPPORTO)).toContain('18 risposte rifiutate dal fornitore')
  })

  test('trovate nel server: il pertinente oltre recall_per_bank_candidates', async () => {
    const mems = (b: string, id: string): FakeMem[] =>
      b === 'hindsight-mod' ? [{ text: `hm ${id} niente` }] : Array.from({ length: 8 }, (_, i) => ({ text: i === 7 ? `memoria ${id} alfa` : `memoria ${id} numero ${i}` }))
    const w = world({ hindsight: server(['trinity-project', 'hindsight-mod'], mems) })
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(0)
    // La lista del bank è intera (8), il rerank vede i primi 6 più quello dell'altro bank.
    expect(riga(w, 'q01')).toMatchObject({ banks: [{ risultati: 8 }, { risultati: 1 }], finale: [false, false, false, false, false], nel_server: true })
    expect(JSON.parse(voy(w)[0]?.init?.body ?? '{}').documents).toHaveLength(7)
    expect(riepilogo(w).metriche.qualita).toMatchObject({ trovate_in_k: 0, trovate_nel_server: 18, mrr: 0 })
  })

  test('R@3 assente con K = 1', async () => {
    const w = world()
    expect(await w.run(['recall', DIR, '--set', 'recall_max_results=1'], {})).toBe(0)
    expect(riepilogo(w).metriche.qualita).toMatchObject({ r1: 1, r3: null, risultati_medi: 1 })
    expect(riepilogo(w).corsa.k).toBe(1)
    expect(w.text(RAPPORTO)).toContain('| r3 | — |')
  })
})

describe('controllo dei bank', () => {
  // Il server dà al massimo 100 bank per pagina, anche se il benchmark ne chiede 1000.
  const paginato = (id: string, n: number, init: unknown, url: string): Reply => {
    if (!isElenco(url)) return DEFAULT.hindsight(id, n, init as undefined, url)
    const offset = Number(/offset=(\d+)/.exec(url)?.[1])
    const tutti = Array.from({ length: 150 }, (_, i) => `b${String(i).padStart(3, '0')}`)
    return banksReply(tutti.slice(offset, offset + 100), 150)
  }

  test('elenco su due pagine (total 150): un bank della seconda pagina passa', async () => {
    const w = world({ hindsight: paginato })
    expect(await w.run(['recall', DIR, '--banks', 'b120'], {})).toBe(0)
    expect(hs(w).filter(c => isElenco(c.url)).map(c => c.url)).toEqual([ELENCO, `${BASE}/banks?limit=1000&offset=100`])
    expect(recalls(w)[0]?.url).toBe(`${BASE}/banks/b120/memories/recall`)
    soloLetture(w)
  })

  test('bank assente: exit 2 senza recall e senza cartella', async () => {
    const w = world({ hindsight: paginato })
    expect(await w.run(['recall', DIR, '--banks', 'b120,b150'], VOYAGE)).toBe(2)
    expect(w.err()).toContain('bank assente sul server: b150')
    expect(recalls(w)).toHaveLength(0)
    expect(voy(w)).toHaveLength(0)
    expect(w.ops).toEqual([])
    expect(w.dirs.has(DIR)).toBe(false)
  })

  test('server che non risponde o risposta fuori formato: exit 2 senza recall', async () => {
    for (const r of ['network', { status: 500, text: 'x' }, { status: 200, text: JSON.stringify({ banks: [{ name: 'senza id' }], total: 1 }) }] as const) {
      const w = world({ hindsight: () => r })
      expect(await w.run(['recall', DIR], {})).toBe(2)
      expect(w.err()).toContain('elenco dei bank')
      expect(hs(w)).toHaveLength(1)
      expect(w.ops).toEqual([])
    }
  })
})

describe('stop', () => {
  test('Voyage 401: stop; la riga con le ricerche fatte non chiama Voyage e resta incompleta (non_partito)', async () => {
    // q01 riceve il 401 subito; le ricerche di q02 tornano dopo, quando lo stop c'è già. Il 401 ripete la chiave.
    const w = world({
      hindsight: (id, n, init, url) => (id === 'q02' ? server(['trinity-project', 'hindsight-mod'], undefined, { delay: 100 })(id, n, init, url) : DEFAULT.hindsight(id, n, init, url)),
      voyage: () => ({ status: 401, text: `chiave ${VOYAGE.VOYAGE_API_KEY} rifiutata` }),
    })
    expect(await w.run(['recall', DIR, ...DUE, '--concorrenza', '2'], VOYAGE)).toBe(2)
    expect(w.err()).toContain('chiave rifiutata da Voyage (http 401)')
    expect(voy(w).map(c => c.id)).toEqual(['q01'])
    expect(righe(w).map(r => r.id)).toEqual(['q01', 'q02'])
    expect(riga(w, 'q01')).toMatchObject({ completa: false, rerank: { esito: 'chiave', errore: 'http 401' } })
    expect(riga(w, 'q02')).toMatchObject({ completa: false, rerank: { esito: 'non_partito', errore: null, latenza_ms: null, token: null }, merge: null, rerank_error: null, finale: [] })
    const g = w.jsonl<Grezza>(GREZZE)
    expect(g.filter(x => x.fornitore === 'voyage').map(x => x.id)).toEqual(['q01'])
    expect(w.text(GREZZE)).toContain('[chiave]')
    expect(w.text(GREZZE)).not.toContain(VOYAGE.VOYAGE_API_KEY)
    // Riepilogo e rapporto scritti lo stesso.
    expect(riepilogo(w).righe.mancanti).toBe(18)
  })
})

describe('argomenti e chiavi', () => {
  test('VOYAGE_API_KEY assente o di soli spazi con più bank: exit 2 senza chiamate', async () => {
    for (const env of [{}, { VOYAGE_API_KEY: '  ' }]) {
      const w = world()
      expect(await w.run(['recall', DIR, ...DUE], env)).toBe(2)
      expect(w.err()).toContain('VOYAGE_API_KEY')
      expect(w.calls).toHaveLength(0)
    }
  })

  test('--set: recall_banks, recall_min_prompt_chars e api_base non letti; voyage_api_key segreta; un valore valido passa', async () => {
    for (const [set, msg] of [
      ['recall_banks=["a"]', 'il sottocomando non legge recall_banks'],
      ['recall_min_prompt_chars=3', 'il sottocomando non legge recall_min_prompt_chars'],
      ['api_base=http://x', 'il sottocomando non legge api_base'],
      ['recall_result_filter_enabled=false', 'il sottocomando non legge recall_result_filter_enabled'],
      ['voyage_api_key=pa-xyz', 'voyage_api_key è una chiave segreta'],
      ['recall_per_bank_candidates=0', 'valore non valido per recall_per_bank_candidates'],
    ] as const) {
      const w = world()
      expect(await w.run(['recall', DIR, '--set', set], {})).toBe(2)
      expect(w.err()).toContain(msg)
      expect(w.err()).not.toContain('pa-xyz')
      expect(w.calls).toHaveLength(0)
    }
  })

  test('--banks: vuoto, ., .., doppioni o ripetuto sono errori d\'uso; niente auto/core', async () => {
    for (const args of [['--banks', 'a,,b'], ['--banks', '.'], ['--banks', 'a,..'], ['--banks', 'a,a'], ['--banks', 'a', '--banks', 'b'], ['--banks', '']]) {
      const w = world()
      expect(await w.run(['recall', DIR, ...args], VOYAGE)).toBe(2)
      expect(w.err()).toContain('--banks')
      expect(w.calls).toHaveLength(0)
    }
    // core è un nome come un altro: il server non lo ha.
    const w = world()
    expect(await w.run(['recall', DIR, '--banks', 'core'], {})).toBe(2)
    expect(w.err()).toContain('bank assente sul server: core')
  })

  test('--banks solo per recall', async () => {
    const w = world()
    expect(await w.run(['filtro', DIR, '--banks', 'a'], {})).toBe(2)
    expect(w.err()).toContain('argomento sconosciuto: --banks')
  })
})

describe('corsa', () => {
  test('dataset vero: 18 domande e lo sha256 di gold_questions.json in corsa.json', async () => {
    const w = world({}, { fixture: async rel => realFile(rel) })
    expect(await w.run(['recall', DIR], {})).toBe(0)
    const c = w.json<CorsaRecall>(CORSA)
    expect(c.domande).toEqual(Array.from({ length: 18 }, (_, i) => `q${String(i + 1).padStart(2, '0')}`))
    expect(c.dataset).toEqual({ 'gold_questions.json': realFile(GOLD_FILE).sha256 })
    expect(recalls(w)).toHaveLength(18)
    // La query è la domanda com'è, senza spazi ai bordi.
    const domande = JSON.parse(realFile(GOLD_FILE).text).queries as { id: string; query: string }[]
    expect(recalls(w).map(x => JSON.parse(x.init?.body ?? '{}').query).sort()).toEqual(domande.map(d => d.query.trim()).sort())
  })

  test('ripresa con la config di default (liste, soglie vuote): nessuna config diversa, nessuna chiamata', async () => {
    const w = world()
    expect(await w.run(['recall', DIR, '--set', 'recall_min_rerank_score='], {})).toBe(0)
    expect(w.json<CorsaRecall>(CORSA).config).toMatchObject({ recall_min_rerank_score: null, recall_min_semantic: null, recall_tags: ['claude-code'] })
    const prima = w.calls.length
    // Corsa completa rilanciata: nessuna riga da fare, nemmeno l'elenco dei bank (decisione A6).
    expect(await w.run(['recall', DIR, '--set', 'recall_min_rerank_score='], {})).toBe(0)
    expect(w.calls.length).toBe(prima)
    // Un flag omesso vale il default (decisione A4): la soglia della corsa è vuota.
    expect(await w.run(['recall', DIR], {})).toBe(2)
    expect(w.err()).toContain('config diversa dalla corsa: recall_min_rerank_score è null nella corsa e 0.6 nel lancio')
  })

  test('ripresa con bank diversi o in un altro ordine: exit 2', async () => {
    const w = world()
    expect(await w.run(['recall', DIR, ...DUE], VOYAGE)).toBe(0)
    for (const banks of ['trinity-project', 'hindsight-mod,trinity-project']) {
      expect(await w.run(['recall', DIR, '--banks', banks], VOYAGE)).toBe(2)
      expect(w.err()).toContain('config diversa dalla corsa: banks')
    }
  })

  test('corsa.json con un k che config e bank non danno: exit 2', async () => {
    const w = world()
    expect(await w.run(['recall', DIR], {})).toBe(0)
    w.put(CORSA, JSON.stringify({ ...w.json<CorsaRecall>(CORSA), k: 5 }))
    expect(await w.run(['rapporto', DIR], {})).toBe(2)
    expect(w.err()).toContain('k non è quello che config e bank danno (3)')
  })
})

describe('rapporto', () => {
  test('confronto con un\'altra corsa: avviso con bank e K diversi, il riferimento usa il suo K', async () => {
    const w = world()
    expect(await w.run(['recall', '/runs/a', '--set', 'recall_max_results=1'], {})).toBe(0)
    expect(await w.run(['recall', DIR, ...DUE, '--riferimento', '/runs/a'], VOYAGE)).toBe(0)
    const s = riepilogo(w)
    expect(s.avvisi).toContain('bank del riferimento (trinity-project) diversi da quelli della corsa (trinity-project, hindsight-mod)')
    expect(s.avvisi).toContain('K del riferimento (1) diverso da quello della corsa (5)')
    expect(s.confronto.find(c => c.metrica === 'qualita.r3')).toEqual({ metrica: 'qualita.r3', corsa: 1, riferimento: null, differenza: null, unita: 'decimali' })
    expect(s.confronto.find(c => c.metrica === 'qualita.risultati_medi')).toEqual({ metrica: 'qualita.risultati_medi', corsa: 5, riferimento: 1, differenza: 4, unita: 'decimali' })
    const md = w.text(RAPPORTO)
    expect(md).toContain('| mrr | 1,000 | 1,000 | 0,000 |')
    expect(md).toContain('| risultati_medi | 5,000 | 1,000 | +4,000 |')
  })

  test('senza riferimento solo i numeri della corsa, con le note su q02, q01 e q14', async () => {
    const w = world()
    expect(await w.run(['recall', DIR], {})).toBe(0)
    const md = w.text(RAPPORTO)
    expect(md).toContain('| Metrica | Corsa |\n|---|---|\n| domande | 18 |\n| mrr | 1,000 |')
    expect(md).not.toContain('| Riferimento |')
    expect(md).toContain('`q02` chiede l\'embedder «ora in produzione» e si aspetta ZeroEntropy, spento il 2026-09-04')
    expect(md).toContain('`q01` e `q14` chiedono fatti storici')
    expect(md).toContain(`Server: \`${BASE}\``)
  })

  test('rapporto <dir>: ricalcola senza chiamate; --set retain_jev_threshold e un file come riferimento danno exit 2', async () => {
    const w = world()
    expect(await w.run(['recall', '/runs/a', '--set', 'recall_min_rerank_score='], {})).toBe(0)
    expect(await w.run(['recall', DIR], {})).toBe(0)
    const prima = w.calls.length
    // Il riferimento ha una soglia vuota: si rilegge com'è.
    expect(await w.run(['rapporto', DIR, '--riferimento', '/runs/a'], {})).toBe(0)
    expect(w.calls.length).toBe(prima)
    expect(riepilogo(w).riferimento).toMatchObject({ nome: '/runs/a', k: 3 })
    expect(await w.run(['rapporto', DIR, '--set', 'retain_jev_threshold=0.5'], {})).toBe(2)
    expect(w.err()).toContain('il sottocomando recall non legge retain_jev_threshold')
    expect(await w.run(['rapporto', DIR, '--riferimento', '/runs/a/corsa.json'], {})).toBe(2)
    expect(w.err()).toContain('per recall il riferimento è la cartella di una corsa recall')
    expect(await w.run(['recall', '/runs/b', '--riferimento', '/runs/nessuna'], {})).toBe(2)
  })
})
