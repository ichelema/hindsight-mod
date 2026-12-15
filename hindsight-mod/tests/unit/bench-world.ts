import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { DatasetFile, Jev2Files, Riga } from '../../src/core/bench/dataset'
import { ESITI_FILE, GOLD_FILE, REGISTRAZIONI } from '../../src/core/bench/filtro'
import type { Provider } from '../../src/core/bench/gate'
import { type BenchDeps, main, type RunFiles } from '../../src/core/bench/run'
import { JEV_QUESTIONS } from '../../src/core/retain-jev'
import type { ClockPort, HttpInit } from '../../src/ports/ports'

// Mondo finto dei test del benchmark (spec/benchmark/spec.md, «Decisioni sui test»): orologio virtuale, file della corsa
// in memoria e in byte, porte HTTP finte per fornitore. Niente rete, niente attese vere.

export const ROOT = new URL('../../../', import.meta.url)
export const KEYS = { OPENAI_API_KEY: 'sk-openai-segreta-123', TYPESAFE_API_KEY: 'ts-typesafe-segreta-456', HINDSIGHT_ANTHROPIC_API_KEY: 'sk-ant-segreta-789' }
// Solo per recall con più bank: le altre chiavi non la contengono.
export const VOYAGE = { VOYAGE_API_KEY: 'pa-voyage-segreta-000' }
export const HOME = '/home/u'
export const DIR = '/runs/c1'

const enc = new TextEncoder()
export const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
export const file = (text: string) => ({ text, sha256: sha(text) })

// 200 finestre finte: w000…w066 da salvare (67), le altre da scartare; metà alternate. Il testo ha caratteri non ASCII,
// così una riga a metà in byte non coincide con una riga a metà in caratteri.
export const IDS = Array.from({ length: 200 }, (_, i) => `w${String(i).padStart(3, '0')}`)
export const idx = (id: string) => Number(id.slice(1))
export const content = (id: string) => `## Conversation\n[user] finestra ${id}: perché è già così? ✓ è così`
export function fakeDataset(over: Partial<Record<keyof Jev2Files, string>> = {}): Jev2Files {
  const windows = IDS.map(id => JSON.stringify({ id, content: content(id) })).join('\r\n') + '\r\n'
  const labels = IDS.map(id => JSON.stringify({ id, expected_action: idx(id) < 67 ? 'retain' : 'skip' })).join('\n') + '\n'
  const split = JSON.stringify({ selezione: IDS.filter(id => idx(id) % 2 === 0), controllo: IDS.filter(id => idx(id) % 2 === 1) })
  return {
    'windows.jsonl': file(over['windows.jsonl'] ?? windows),
    'retain_labels.jsonl': file(over['retain_labels.jsonl'] ?? labels),
    'split.json': file(over['split.json'] ?? split),
  }
}

export const realText = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8')
export const realFile = (rel: string) => {
  const b = readFileSync(new URL(rel, ROOT))
  return { text: b.toString('utf8'), sha256: sha(b) }
}
export const realDataset = (): Jev2Files => ({
  'windows.jsonl': realFile('fixtures/jev2/windows.jsonl'),
  'retain_labels.jsonl': realFile('fixtures/jev2/retain_labels.jsonl'),
  'split.json': realFile('fixtures/jev2/split.json'),
})
export const realRif = () => ({ gate: realText('doc/benchmark-modelli/gate.jsonl'), riepilogo: realText('doc/benchmark-modelli/riepilogo.json') })

// Dataset finto del filtro: 18 domande q01…q18 con 5 memorie registrate ciascuna, di cui il taglio tiene 3. Con i
// pattern di default (ALFA o beta, min_hits 1) sono pertinenti la prima e la terza: 36 su 54.
export const QIDS = Array.from({ length: 18 }, (_, i) => `q${String(i + 1).padStart(2, '0')}`)
export type FakeMem = { text?: unknown; type?: string | null; scores?: unknown }
export const fakeMems = (id: string): FakeMem[] => [
  { text: `Alfa: memoria ${id} uno`, type: 'world', scores: { reranker: 0.5 } },
  { text: `memoria ${id} due`, type: 'observation', scores: { reranker: 0.4 } },
  { text: `memoria ${id} tre con beta`, type: null, scores: { reranker: 0.3 } },
  { text: `memoria ${id} quattro alfa`, type: 'world', scores: { reranker: 0.2 } },
  { text: `memoria ${id} cinque alfa`, type: 'world' },
]
export const prompt = (id: string) => `  domanda ${id}: dove sta la config del recall?  `
type Gold = { expected: string[]; min_hits: number }
export function fakeGold(o: { mems?: (id: string) => FakeMem[]; gold?: (id: string) => Gold; ids?: string[] } = {}): Map<string, string> {
  const ids = o.ids ?? QIDS
  const fname = (id: string) => `2026-${id}.json`
  const m = new Map<string, string>()
  m.set(
    ESITI_FILE,
    [
      ...ids.map(id => ({ n: 1, id, group: 'gold-trinity', rec: true, file: fname(id) })),
      // Righe che il dataset non usa: un'altra registrazione senza recall e un altro gruppo.
      { n: 2, id: 'q01', group: 'gold-trinity', rec: false },
      { n: 3, id: 'x01', group: 'altro', rec: true, file: 'altro.json' },
    ]
      .map(x => JSON.stringify(x))
      .join('\n') + '\n',
  )
  m.set(GOLD_FILE, JSON.stringify({ meta: {}, queries: ids.map(id => ({ id, query: `query ${id}`, ...(o.gold?.(id) ?? { expected: ['ALFA', 'beta'], min_hits: 1 }) })) }))
  for (const id of ids)
    m.set(
      `${REGISTRAZIONI}/${fname(id)}`,
      JSON.stringify({
        stdin: { prompt: prompt(id) },
        http: [
          { url: 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall', response_body: { results: o.mems?.(id) ?? fakeMems(id) } },
          { url: 'https://api.openai.com/v1/chat/completions', response_body: {} },
        ],
      }),
    )
  return m
}
export const fixtures = (m: Map<string, string>) => async (rel: string): Promise<DatasetFile> => {
  const t = m.get(rel)
  if (t === undefined) throw new Error(`ENOENT ${rel}`)
  return file(t)
}

// Risposta valida del filtro: una classificazione per ogni candidato della richiesta (le righe [i] dopo l'intestazione
// delle memorie).
export type Conf = 'high' | 'medium' | 'low'
export const candidati = (init: HttpInit | undefined): number[] => {
  const user: string = JSON.parse(init?.body ?? '{}').messages[0].content
  return [...(user.split('## Memorie da classificare\n')[1] ?? '').matchAll(/^\[(\d+)\] /gm)].map(x => Number(x[1]))
}
export const filtroReply = (init: HttpInit | undefined, conf: (i: number) => Conf, extra: { delay?: number } = {}): Reply => ({
  status: 200,
  text: JSON.stringify({
    content: [{ type: 'text', text: JSON.stringify({ classifications: candidati(init).map(i => ({ index: i, confidence: conf(i), reason: 'specific_history' })) }) }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 1000, output_tokens: 50 },
  }),
  ...extra,
})

// Recall (§7): il bank dall'URL del recall; risposte finte dell'elenco dei bank, del recall e di Voyage.
export const bankOf = (url: string) => decodeURIComponent(/\/banks\/([^/?]+)\/memories\/recall$/.exec(url)?.[1] ?? '')
export const isElenco = (url: string) => /\/banks\?/.test(url)
export const banksReply = (ids: readonly string[], total = ids.length): Reply => ({
  status: 200,
  text: JSON.stringify({ banks: ids.map(bank_id => ({ bank_id, name: null, disposition: {} })), total, limit: 1000, offset: 0 }),
})
export const recallReply = (results: readonly FakeMem[], extra: { delay?: number } = {}): Reply => ({ status: 200, text: JSON.stringify({ results }), ...extra })
// Le memorie del secondo bank: la prima pertinente (beta), la seconda no.
export const altreMems = (id: string): FakeMem[] => [
  { text: `hindsight-mod ${id} beta`, type: 'world' },
  { text: `hindsight-mod ${id} niente`, type: 'observation' },
]
// Voyage: un punteggio per documento della richiesta, nell'ordine dei candidati.
export const voyageReply = (init: HttpInit | undefined, score: (doc: string, i: number) => number, extra: { delay?: number } = {}): Reply => {
  const docs: string[] = JSON.parse(init?.body ?? '{}').documents ?? []
  return {
    status: 200,
    text: JSON.stringify({ object: 'list', data: docs.map((d, index) => ({ index, relevance_score: score(d, index) })), model: 'rerank-2.5', usage: { total_tokens: 100 } }),
    ...extra,
  }
}

// Risposte finte: delay in ms virtuali; hang non risponde mai (il timeout lo dà lo sleep di fetchWithin).
export type Reply = { status: number; text: string; delay?: number } | 'network' | 'hang'
const REASON = { retain: 'environment_constraint', skip: 'trivial_or_ephemeral', uncertain: 'borderline' } as const
export const gateReply = (action: 'retain' | 'skip' | 'uncertain', extra: { delay?: number } = {}): Reply => ({
  status: 200,
  text: JSON.stringify({
    choices: [
      {
        message: {
          content: JSON.stringify({
            durable_claims: ['un fatto', 'un altro'],
            covered_by: [],
            contradicted: [],
            contradiction_reason: '',
            action,
            reason: REASON[action],
            preview: action === 'retain' ? 'anteprima' : '',
            context: 'contesto',
          }),
        },
      },
    ],
    usage: { prompt_tokens: 100, completion_tokens: 10 },
  }),
  ...extra,
})
// F1 = root_cause_or_workaround con ephemeral e repo_recoverable a 0.
export const jevReply = (f1: number, extra: { delay?: number; model?: string } = {}): Reply => ({
  status: 200,
  text: JSON.stringify({
    model: extra.model ?? 'jev-1.14.0',
    answers: Object.fromEntries(Object.keys(JEV_QUESTIONS).map(k => [k, { type: 'noul', noul: k === 'root_cause_or_workaround' ? f1 : k === 'ephemeral' || k === 'repo_recoverable' ? 0 : 0.1 }])),
    usage: { input_tokens: 454, output_tokens: 197 },
  }),
  delay: extra.delay,
})

// L'id della riga dalla richiesta: il messaggio user del gate, la finestra di Jev, il prompt del filtro (dataset finto).
export function idOf(provider: Provider, init: HttpInit | undefined): string {
  const body = JSON.parse(init?.body ?? '{}')
  // recall e Voyage: la query è «query qNN»; l'elenco dei bank non ha corpo.
  if (provider === 'hindsight' || provider === 'voyage') return /query (q\d{2})/.exec(body.query ?? '')?.[1] ?? ''
  if (provider === 'anthropic') return /domanda (q\d{2})/.exec(body.messages[0].content)?.[1] ?? ''
  const text: string = provider === 'openai' ? body.messages[1].content : body.state.window
  return /finestra (w\d{3})/.exec(text)?.[1] ?? ''
}

export type Call = { provider: Provider; id: string; url: string; init: HttpInit | undefined; t: number; timeoutMs: number }
export type Handler = (id: string, n: number, init: HttpInit | undefined, url: string) => Reply
export type Handlers = Record<Provider, Handler>
// Di default: il gate dice retain su un id su tre e uncertain su uno su dieci, Jev dà F1 = (indice mod 10) / 10, il
// filtro dice high su ogni candidato; il server ha trinity-project (fakeMems) e hindsight-mod (altreMems), Voyage dà
// punteggi da 0,9 in giù di 0,05 nell'ordine dei candidati.
export const DEFAULT: Handlers = {
  openai: id => gateReply(idx(id) % 10 === 9 ? 'uncertain' : idx(id) % 3 === 2 ? 'skip' : 'retain'),
  typesafe: id => jevReply((idx(id) % 10) / 10),
  anthropic: (_id, _n, init) => filtroReply(init, () => 'high'),
  hindsight: (id, _n, _init, url) => (isElenco(url) ? banksReply(['trinity-project', 'hindsight-mod']) : recallReply(bankOf(url) === 'hindsight-mod' ? altreMems(id) : fakeMems(id))),
  voyage: (_id, _n, init) => voyageReply(init, (_d, i) => 0.9 - i * 0.05),
}

export function world(h: Partial<Handlers> = {}, deps: Partial<Omit<BenchDeps, 'files' | 'clock' | 'http'>> = {}) {
  const handlers: Handlers = { ...DEFAULT, ...h }
  let t = 0
  let seq = 0
  type T = { at: number; seq: number; fn: () => void; dead: boolean }
  const timers: T[] = []
  const schedule = (ms: number, fn: () => void): T => {
    const x = { at: t + ms, seq: seq++, fn, dead: false }
    timers.push(x)
    return x
  }
  const clock: ClockPort = {
    now: async () => t,
    sleep: ms => new Promise<void>(r => void schedule(ms, r)),
    after: (ms, fn) => {
      const x = schedule(ms, fn)
      return { cancel: () => void (x.dead = true) }
    },
    every: () => ({ cancel() {} }),
  }

  // File in byte: le append aggiungono byte, truncate taglia in byte.
  const data = new Map<string, Uint8Array>()
  const dirs = new Set<string>()
  const modes = new Map<string, number>()
  const ops: string[] = []
  const files: RunFiles = {
    list: async p => (dirs.has(p) ? [...data.keys(), ...dirs].filter(k => k.startsWith(`${p}/`) && !k.slice(p.length + 1).includes('/')).map(k => k.slice(p.length + 1)) : null),
    exists: async p => dirs.has(p) || data.has(p),
    mkdir: async d => {
      if (dirs.has(d) || data.has(d)) throw new Error(`EEXIST ${d}`)
      dirs.add(d)
      modes.set(d, 0o700)
      ops.push(`mkdir ${d}`)
    },
    read: async p => {
      const b = data.get(p)
      if (!b) throw new Error(`ENOENT ${p}`)
      return b.slice()
    },
    write: async (p, text) => {
      data.set(p, enc.encode(text))
      ops.push(`write ${p}`)
    },
    append: async (p, text, mode) => {
      const old = data.get(p) ?? new Uint8Array()
      if (!data.has(p) && mode !== undefined) modes.set(p, mode)
      const add = enc.encode(text)
      const b = new Uint8Array(old.length + add.length)
      b.set(old)
      b.set(add, old.length)
      data.set(p, b)
    },
    truncate: async (p, n) => {
      data.set(p, (data.get(p) ?? new Uint8Array()).slice(0, n))
      ops.push(`truncate ${p} ${n}`)
    },
  }

  const calls: Call[] = []
  const http = (provider: Provider, timeoutMs: number) => ({
    fetch: (url: string, init?: HttpInit) => {
      const id = idOf(provider, init)
      calls.push({ provider, id, url, init, t, timeoutMs })
      const r = handlers[provider](id, calls.filter(c => c.provider === provider).length, init, url)
      if (r === 'network') return Promise.reject(new Error('rete giù'))
      if (r === 'hang') return new Promise<never>(() => {})
      const res = { status: r.status, ok: r.status >= 200 && r.status < 300, text: r.text }
      return r.delay ? new Promise<typeof res>(ok => void schedule(r.delay ?? 0, () => ok(res))) : Promise.resolve(res)
    },
  })

  let stdout = ''
  let stderr = ''
  const full: BenchDeps = {
    http,
    clock,
    out: s => void (stdout += s),
    err: s => void (stderr += s),
    files,
    home: HOME,
    version: '0.1.0',
    dataset: async () => fakeDataset(),
    fixture: fixtures(fakeGold()),
    riferimento: async () => realRif(),
    riferimentoFiltro: async () => realText('doc/benchmark-modelli/filtro.jsonl'),
    ...deps,
  }

  // Esegue main facendo avanzare l'orologio virtuale solo quando tutto il resto aspetta un timer.
  async function run(argv: string[], env: Record<string, string | undefined> = KEYS): Promise<number> {
    let code: number | undefined
    let failure: unknown
    const p = main(argv, env, full).then(
      c => void (code = c),
      e => void (failure = e),
    )
    for (let idle = 0; code === undefined && failure === undefined; ) {
      await new Promise(r => setImmediate(r))
      if (code !== undefined || failure !== undefined) break
      const live = timers.filter(x => !x.dead).sort((a, b) => a.at - b.at || a.seq - b.seq)
      const next = live[0]
      if (!next) {
        if (++idle > 20) throw new Error('main non finisce e non aspetta nessun timer')
        continue
      }
      idle = 0
      next.dead = true
      timers.splice(timers.indexOf(next), 1)
      t = Math.max(t, next.at)
      next.fn()
    }
    await p
    if (failure !== undefined) throw failure
    return code ?? -1
  }

  const text = (p: string) => new TextDecoder().decode(data.get(p) ?? new Uint8Array())
  // JSON.parse dà il tipo che chiede il test: i test leggono i file che il core ha scritto.
  const jsonl = <T = Riga>(p: string): T[] => text(p).split('\n').filter(l => l !== '').map((l): T => JSON.parse(l))
  return {
    run,
    calls,
    files,
    data,
    dirs,
    modes,
    ops,
    text,
    jsonl,
    json: <T>(p: string): T => JSON.parse(text(p)),
    out: () => stdout,
    err: () => stderr,
    now: () => t,
    // Una cartella già esistente, come la crea l'utente.
    mkdir: (d: string) => void dirs.add(d),
    put: (p: string, s: string | Uint8Array) => void data.set(p, typeof s === 'string' ? enc.encode(s) : s),
  }
}
