import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Jev2Files, Riga } from '../../src/core/bench/dataset'
import type { Provider } from '../../src/core/bench/gate'
import { type BenchDeps, main, type RunFiles } from '../../src/core/bench/run'
import { JEV_QUESTIONS } from '../../src/core/retain-jev'
import type { ClockPort, HttpInit } from '../../src/ports/ports'

// Mondo finto dei test del benchmark (spec/benchmark/spec.md, «Decisioni sui test»): orologio virtuale, file della corsa
// in memoria e in byte, porte HTTP finte per fornitore. Niente rete, niente attese vere.

export const ROOT = new URL('../../../', import.meta.url)
export const KEYS = { OPENAI_API_KEY: 'sk-openai-segreta-123', TYPESAFE_API_KEY: 'ts-typesafe-segreta-456' }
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

// L'id della finestra dalla richiesta: il messaggio user del gate o la finestra di Jev.
export function idOf(provider: Provider, init: HttpInit | undefined): string {
  const body = JSON.parse(init?.body ?? '{}')
  const text: string = provider === 'openai' ? body.messages[1].content : body.state.window
  return /finestra (w\d{3})/.exec(text)?.[1] ?? ''
}

export type Call = { provider: Provider; id: string; url: string; init: HttpInit | undefined; t: number; timeoutMs: number }
export type Handlers = { openai: (id: string, n: number) => Reply; typesafe: (id: string, n: number) => Reply }
// Di default: il gate dice retain su un id su tre e uncertain su uno su dieci, Jev dà F1 = (indice mod 10) / 10.
export const DEFAULT: Handlers = {
  openai: id => gateReply(idx(id) % 10 === 9 ? 'uncertain' : idx(id) % 3 === 2 ? 'skip' : 'retain'),
  typesafe: id => jevReply((idx(id) % 10) / 10),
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
      const r = handlers[provider](id, calls.filter(c => c.provider === provider).length)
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
    riferimento: async () => realRif(),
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
