import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { type Config, resolveConfig } from '../../src/core/config'
import { counterOf, type GatePorts, type RetainEvent, type RetainGate, type RetainPorts, retainGate, retainTurn } from '../../src/core/retain'
import { JEV_QUESTIONS } from '../../src/core/retain-jev'
import { retainWindow } from '../../src/core/retain-window'
import type { StoreFailure } from '../../src/core/session-state'
import type { GitInfo, HttpInit, SessionRepo, SessionRow } from '../../src/ports/ports'

// Retain (spec/retain/spec.md §3, §6, §9, §10, §11, §14, §16, «Decisioni sui test», contatore, Jev, avvisi e log): parte
// veloce e lavoro staccato, con porte finte, niente store vero né rete.

const ID = 'abcdef1234567890'
const cfg = (more: Record<string, unknown> = {}): Config => resolveConfig({ retain_mode: 'shadow', ...more }, undefined).config
const row = (role: string, text: string): SessionRow => ({ role, text, toolUses: [] })
const DIALOG = [row('user', 'domanda'), row('assistant', 'risposta')]
// Una riga di comando non è un turno umano e una risposta di solo pensiero non entra: nessun turno.
const EMPTY = [row('user', '<command-name>/cost</command-name>'), row('assistant', '')]
const PENDING = [row('user', 'domanda'), { role: 'assistant', text: '', toolUses: [{ tool: 'Bash', input: { command: 'ls' } }] }]

// Stato finto con una chiave in memoria; fail: errori che update restituisce (la decisione usa lo stesso il valore).
// set (le domande, §12) tiene i valori in sets.
function world(opts: { rows?: readonly SessionRow[] | (() => Promise<readonly SessionRow[]>); stored?: unknown; fail?: StoreFailure[]; noState?: boolean } = {}) {
  const events: RetainEvent[] = []
  const sets = new Map<string, unknown>()
  let value = opts.stored
  let reads = 0
  let updates = 0
  const state: GatePorts['state'] = opts.noState
    ? undefined
    : {
        update: async <T>(_name: string, next: (prev: unknown) => T) => {
          updates++
          const v = next(value)
          if (!opts.fail) value = v
          return { value: v, errors: opts.fail ?? [] }
        },
        set: async (name: string, v: unknown) => (sets.set(name, v), { ok: true }),
      }
  const ports: RetainPorts = {
    messages: async () => (reads++, typeof opts.rows === 'function' ? opts.rows() : (opts.rows ?? DIALOG)),
    state,
    log: ev => void events.push(ev),
  }
  return { ports, state, sets, events, value: () => value, reads: () => reads, updates: () => updates }
}
const reasons = (events: RetainEvent[]) => events.map(e => (e.name === 'retain_skip' ? e.fields.reason : e.name))

describe('contatore', () => {
  test('con N = 3 i turni con contenuto 1 e 2 danno throttling, il 3 fa partire il gate', async () => {
    const w = world()
    const out = []
    for (let i = 0; i < 4; i++) out.push(await retainTurn(w.ports, cfg(), ID, { isAborted: false }))
    expect(out.map(o => o !== null)).toEqual([false, false, true, false])
    expect(reasons(w.events)).toEqual(['throttling', 'throttling', 'throttling'])
    expect(w.value()).toEqual({ count: 4, gateErrorNotified: false })
    expect(out[2]).toMatchObject({ content: '## Conversation (recent turns)\n[user] domanda\n\n[assistant] risposta', files: [], cmds: [] })
  })

  test('turni senza contenuto, incompleti o interrotti non contano', async () => {
    const w = world({ stored: { count: 2, gateErrorNotified: false } })
    let rows: readonly SessionRow[] = EMPTY
    const p = { ...w.ports, messages: async () => rows }
    expect(await retainTurn(p, cfg(), ID, { isAborted: false })).toBeNull()
    rows = PENDING
    expect(await retainTurn(p, cfg(), ID, { isAborted: false })).toBeNull()
    rows = [row('user', 'senza risposta')]
    expect(await retainTurn(p, cfg(), ID, { isAborted: false })).toBeNull()
    expect(await retainTurn(p, cfg(), ID, { isAborted: true })).toBeNull()
    expect(reasons(w.events)).toEqual(['no_content', 'turn_incomplete', 'no_transcript', 'turn_incomplete'])
    expect(w.updates()).toBe(0)
    rows = DIALOG
    expect(await retainTurn(p, cfg(), ID, { isAborted: false })).not.toBeNull()
  })

  test('isAborted: niente lettura delle righe e contatore invariato', async () => {
    const w = world({ stored: { count: 1, gateErrorNotified: true } })
    expect(await retainTurn(w.ports, cfg(), ID, { isAborted: true })).toBeNull()
    expect(w.reads()).toBe(0)
    expect(w.updates()).toBe(0)
    expect(w.events).toEqual([{ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'shadow', reason: 'turn_incomplete' } }])
  })

  test('con N = 1 il gate parte sempre e il contatore non si legge né si scrive', async () => {
    const w = world({ stored: { count: 7, gateErrorNotified: false } })
    for (let i = 0; i < 3; i++) expect(await retainTurn(w.ports, cfg({ retain_every_n_turns: 1 }), ID, { isAborted: false })).not.toBeNull()
    expect(w.updates()).toBe(0)
    expect(w.events).toEqual([])
  })

  for (const stored of [undefined, null, 'x', 3, [], {}, { count: -1 }, { count: 1.5 }, { count: '2' }, { count: true }])
    test(`un valore non valido nello store vale zero: ${JSON.stringify(stored)}`, async () => {
      const w = world({ stored })
      expect(await retainTurn(w.ports, cfg(), ID, { isAborted: false })).toBeNull()
      expect(w.value()).toEqual({ count: 1, gateErrorNotified: false })
    })

  test('gateErrorNotified resta com è; un valore non booleano vale falso', () => {
    expect(counterOf({ count: 2, gateErrorNotified: true })).toEqual({ count: 2, gateErrorNotified: true })
    expect(counterOf({ count: 2, gateErrorNotified: 'sì' })).toEqual({ count: 2, gateErrorNotified: false })
  })

  test('una scrittura che fallisce non cambia la decisione e scrive retain_error', async () => {
    const fail = [{ op: 'set' as const, key: `s:${ID}:retain`, error: 'store pieno' }]
    const w = world({ stored: { count: 2, gateErrorNotified: false }, fail })
    expect(await retainTurn(w.ports, cfg(), ID, { isAborted: false })).not.toBeNull()
    expect(w.events).toEqual([{ name: 'retain_error', fields: { session: 'abcdef12', mode: 'shadow', error: `set s:${ID}:retain: store pieno`, where: 'counter' } }])
  })

  test('senza stato della sessione il contatore parte da zero e lo dice', async () => {
    const w = world({ noState: true })
    expect(await retainTurn(w.ports, cfg(), ID, { isAborted: false })).toBeNull()
    expect(w.events.map(e => [e.name, e.fields.reason ?? e.fields.error])).toEqual([
      ['retain_error', `set s:${ID}:retain: no session state`],
      ['retain_skip', 'throttling'],
    ])
  })
})

describe('parte veloce', () => {
  test('con off niente: nessuna lettura, nessun contatore, nessun evento', async () => {
    const w = world()
    expect(await retainTurn(w.ports, cfg({ retain_mode: 'off' }), ID, { isAborted: true })).toBeNull()
    expect(await retainTurn(w.ports, cfg({ retain_mode: 'off' }), ID, { isAborted: false })).toBeNull()
    expect([w.reads(), w.updates(), w.events.length]).toEqual([0, 0, 0])
  })

  test('righe che rifiutano: retain_error con where turn, nessun contatore, non lancia', async () => {
    const w = world({ rows: async () => Promise.reject(new Error('boom')) })
    expect(await retainTurn(w.ports, cfg(), ID, { isAborted: false })).toBeNull()
    expect(w.updates()).toBe(0)
    expect(w.events).toEqual([{ name: 'retain_error', fields: { session: 'abcdef12', mode: 'shadow', error: 'boom', where: 'turn' } }])
  })

  test('ogni evento ha session (primi 8 caratteri) e mode', async () => {
    const w = world({ rows: EMPTY })
    await retainTurn(w.ports, cfg({ retain_mode: 'live' }), ID, { isAborted: false })
    expect(w.events).toEqual([{ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'live', reason: 'no_content' } }])
  })
})

const OPENAI = 'https://api.openai.com/v1/chat/completions'
const TYPESAFE = 'https://api.typesafe.ai/v1/systemone'
const RECALL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'
const WINDOW: RetainGate = {
  content: '## Conversation (recent turns)\n[user] domanda\n\n[assistant] risposta',
  turns: [
    ['user', 'domanda'],
    ['assistant', 'risposta'],
  ],
  files: [],
  cmds: [],
}
const MEMORIES = [
  { id: 'm1', text: 'Fatto uno' },
  { id: 'm2', text: 'Fatto due' },
]
const verdict = (o: Record<string, unknown>) =>
  JSON.stringify({
    choices: [
      {
        message: {
          content: JSON.stringify({ durable_claims: [], covered_by: [], contradicted: [], contradiction_reason: '', action: 'retain', reason: 'durable_decision', preview: 'p', context: 'c', ...o }),
        },
      },
    ],
  })
// Risposta di Jev con le 10 chiavi: 0.1 dove p non dà un valore (F1 = 0.1 × 0.9 × 0.9, sotto la soglia).
const jev = (p: Record<string, number> = {}) => JSON.stringify({ answers: Object.fromEntries(Object.keys(JEV_QUESTIONS).map(k => [k, { noul: p[k] ?? 0.1 }])) })
const PASS = jev({ root_cause_or_workaround: 0.9, ephemeral: 0, repo_recoverable: 0 })
const KEYS = { openai_api_key: 'sk', typesafe_api_key: 'ts' }
const NOTICE = (error: string) =>
  `Hindsight: retain automatico non eseguito — errore tecnico del gate (${error}). Nessuna memoria salvata per questa finestra; il prossimo turno riprova.`
const NO_JEV = { jev_score: null, jev_probs: {}, jev_latency_ms: null }

// Risposta finta della POST a /memories: stato e corpo, oppure un errore di rete o una richiesta che non torna mai.
type Post = { status: number; text: string } | 'network' | 'timeout'
type GateOptions = {
  jev?: string
  jevStatus?: number
  stored?: unknown
  fail?: StoreFailure[]
  noState?: boolean
  repo?: SessionRepo | null
  git?: GitInfo
  cwd?: string | Error
  post?: Post
  available?: boolean
  now?: () => Promise<number>
  memories?: readonly { id: string; text: string }[]
}

// Fuori dal repo (o.repo): i bank auto e core valgono tutti e due il core. Il recall dà `o.memories` (MEMORIES di
// default), OpenAI la risposta `gate`, TypeSafe la risposta `o.jev` (stato 200, o `o.jevStatus`), /memories `o.post`
// (200 di default). Lo sleep scade solo con i 10 s della POST, così la scadenza non tocca gate e Jev. Contatore come in
// world(); lines: le righe di RetainUiPort; notArrived: i messaggi della porta; session: le chiamate a cwd() e git();
// asked: le chiamate ad available(); patches: le PATCH; gli id delle domande sono q1, q2, …
function gateWorld(gate: string, o: GateOptions = {}, more: Partial<GatePorts> = {}) {
  const events: RetainEvent[] = []
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const lines: string[] = []
  const notArrived: string[] = []
  const sleeps: number[] = []
  const session: string[] = []
  const counter = world({ stored: o.stored, fail: o.fail, noState: o.noState })
  let changed = 0
  let asked = 0
  let n = 0
  const ports: GatePorts = {
    http: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        if (url === OPENAI) return { status: 200, ok: true, text: gate }
        if (url === TYPESAFE) return { status: o.jevStatus ?? 200, ok: (o.jevStatus ?? 200) === 200, text: o.jev ?? PASS }
        if (url.endsWith('/memories/recall')) return { status: 200, ok: true, text: JSON.stringify({ results: o.memories ?? MEMORIES }) }
        if (url.endsWith('/memories')) {
          const p = o.post ?? { status: 200, text: '{"success":true}' }
          if (p === 'network') throw new Error('connection refused')
          if (p === 'timeout') return new Promise(() => {})
          return { status: p.status, ok: p.status >= 200 && p.status < 300, text: p.text }
        }
        return { status: 404, ok: false, text: '' }
      },
    },
    clock: {
      now: o.now ?? (async () => 0),
      sleep: ms => (sleeps.push(ms), ms === 10_000 ? Promise.resolve() : new Promise(() => {})),
      after: () => ({ cancel() {} }),
      every: () => ({ cancel() {} }),
    },
    session: {
      root: async () => '/x',
      cwd: async () => {
        session.push('cwd')
        if (o.cwd instanceof Error) throw o.cwd
        return o.cwd ?? '/x'
      },
      repo: async () => o.repo ?? null,
      surfaces: async () => ['terminal'],
      git: async () => (session.push('git'), o.git ?? { branch: '', commit: '' }),
    },
    state: counter.state,
    ui: { available: async () => (asked++, o.available ?? false), log: line => void lines.push(line), changed: () => void changed++ },
    log: ev => void events.push(ev),
    notArrived: msg => void notArrived.push(msg),
    id: () => `q${++n}`,
    ...more,
  }
  const posts = () => calls.filter(c => c.url.endsWith('/memories'))
  const patches = () => calls.filter(c => c.init?.method === 'PATCH')
  return { ports, events, calls, lines, notArrived, sleeps, session, posts, patches, sets: counter.sets, changed: () => changed, asked: () => asked, value: counter.value, urls: () => calls.map(c => c.url) }
}

describe('lavoro staccato', () => {
  test('evento retain_gate con tutti i campi, Jev a 2 decimali, preview tagliata a 300 code point, in shadow nessuna POST a /memories', async () => {
    const w = gateWorld(verdict({ preview: '😀'.repeat(400) }), { jev: jev({ root_cause_or_workaround: 0.876, ephemeral: 0.123, repo_recoverable: 0.004 }) })
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
    expect(w.events[0]).toEqual(
      {
        name: 'retain_gate',
        fields: {
          session: 'abcdef12',
          mode: 'shadow',
          action: 'retain',
          reason: 'durable_decision',
          duplicates: 0,
          latency_ms: 0,
          jev_score: 0.77,
          jev_probs: { core: 0.1, durable_decision: 0.1, root_cause_or_workaround: 0.88, environment_constraint: 0.1, convention_or_preference: 0.1, discarded_approach: 0.1, ephemeral: 0.12, repo_recoverable: 0, open_question: 0.1, unverified: 0.1 },
          jev_latency_ms: 0,
          error: null,
          preview: '😀'.repeat(300),
          candidates: 2,
          decision: 'save',
        },
      },
    )
    expect(w.events.map(e => e.name)).toEqual(['retain_gate', 'retain'])
    expect(w.urls()).toEqual([RECALL, OPENAI, TYPESAFE])
    const user = JSON.parse(w.calls[1]?.init?.body ?? '').messages[1].content
    expect(user).toEndWith('## Existing memories (duplicate check)\n[0] Fatto uno\n[1] Fatto due')
    expect(JSON.parse(w.calls[2]?.init?.body ?? '').state.window).toBe(WINDOW.content)
    expect(w.value()).toBeUndefined()
  })

  test('skip del gate: duplicates conta duplicate_of, decision skip, retain_skip con gate_<reason>, Jev non parte', async () => {
    const w = gateWorld(verdict({ action: 'skip', reason: 'repo_recoverable', preview: '', covered_by: [1, 0] }))
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live' }), ID, WINDOW)
    expect(w.events[0]?.fields).toMatchObject({ mode: 'live', action: 'skip', reason: 'duplicate', duplicates: 2, error: null, decision: 'skip', ...NO_JEV })
    expect(w.events[1]).toEqual({ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'live', reason: 'gate_duplicate' } })
    expect(w.events).toHaveLength(2)
    expect(w.urls()).not.toContain(TYPESAFE)
    expect([w.value(), w.lines]).toEqual([undefined, []])
  })

  test('Jev sotto la soglia: skip jev_rejected, retain_skip gate_jev_rejected, contatore fermo', async () => {
    const w = gateWorld(verdict({}), { jev: jev() })
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
    expect(w.events[0]?.fields).toMatchObject({ action: 'skip', reason: 'jev_rejected', jev_score: 0.08, error: null, decision: 'skip', preview: 'p' })
    expect(w.events[1]?.fields).toEqual({ session: 'abcdef12', mode: 'shadow', reason: 'gate_jev_rejected' })
    expect(w.value()).toBeUndefined()
  })

  test('uncertain: Jev non parte; senza UI decision no_ui e retain_skip no_ui', async () => {
    const w = gateWorld(verdict({ action: 'uncertain', reason: 'borderline' }))
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
    expect(w.events).toHaveLength(2)
    expect(w.events[0]?.fields).toMatchObject({ action: 'uncertain', decision: 'no_ui', ...NO_JEV })
    expect(w.events[1]?.fields).toEqual({ session: 'abcdef12', mode: 'shadow', reason: 'no_ui' })
    expect(w.urls()).toEqual([RECALL, OPENAI])
  })

  test('chiave vuota: recall ai bank fatto, nessuna richiesta a OpenAI, missing_key come errore del gate', async () => {
    const w = gateWorld(verdict({}))
    await retainGate(w.ports, cfg(), ID, WINDOW)
    expect(w.urls()).toEqual([RECALL])
    expect(w.events).toEqual([
      {
        name: 'retain_gate',
        fields: { session: 'abcdef12', mode: 'shadow', action: 'skip', reason: 'gate_error', duplicates: 0, latency_ms: null, ...NO_JEV, error: 'missing_key', preview: '', candidates: 2, decision: 'error' },
      },
      { name: 'retain_skip', fields: { session: 'abcdef12', mode: 'shadow', reason: 'gate_error', error: 'missing_key', notified: true } },
    ])
  })

  test('con off niente: nessuna richiesta, nessun evento, nessun contatore', async () => {
    const w = gateWorld(verdict({}))
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'off' }), ID, WINDOW)
    expect([w.calls.length, w.events.length, w.value()]).toEqual([0, 0, undefined])
  })

  test('un log che lancia non fa rifiutare la promessa', async () => {
    const w = gateWorld('<html>', {}, {
      log: () => {
        throw new Error('log rotto')
      },
    })
    expect(await retainGate(w.ports, cfg(KEYS), ID, WINDOW)).toBeUndefined()
    // Il lavoro va avanti anche senza log: il contatore scende lo stesso.
    expect(w.value()).toEqual({ count: 0, gateErrorNotified: true })
  })

  test('un errore fuori dalle porte: retain_error con where gate, nessuna richiesta, nessun contatore', async () => {
    const w = gateWorld(verdict({}), {}, {
      session: {
        root: async () => '/x',
        cwd: async () => '/x',
        repo: () => {
          throw new Error('repo rotto')
        },
        surfaces: async () => [],
        git: async () => ({ branch: '', commit: '' }),
      },
    })
    expect(await retainGate(w.ports, cfg(KEYS), ID, WINDOW)).toBeUndefined()
    expect(w.calls).toEqual([])
    expect(w.events).toEqual([{ name: 'retain_error', fields: { session: 'abcdef12', mode: 'shadow', error: 'repo rotto', where: 'gate' } }])
    expect(w.value()).toBeUndefined()
  })
})

describe('errori del gate e di Jev', () => {
  test('live: il contatore torna indietro di uno e l avviso del §14 compare una volta per sessione', async () => {
    const w = gateWorld('<html>', { stored: { count: 3, gateErrorNotified: false } })
    const live = cfg({ ...KEYS, retain_mode: 'live' })
    await retainGate(w.ports, live, ID, WINDOW)
    expect(w.value()).toEqual({ count: 2, gateErrorNotified: true })
    expect(w.lines).toEqual([
      'Hindsight: retain automatico non eseguito — errore tecnico del gate (json). Nessuna memoria salvata per questa finestra; il prossimo turno riprova.',
    ])
    expect(w.events.slice(1)).toEqual([{ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'live', reason: 'gate_error', error: 'json', notified: true } }])
    await retainGate(w.ports, live, ID, WINDOW)
    expect(w.value()).toEqual({ count: 1, gateErrorNotified: true })
    expect(w.lines).toHaveLength(1)
    expect(w.events.at(-1)?.fields).toMatchObject({ reason: 'gate_error', error: 'json', notified: false })
    expect(w.urls()).not.toContain(TYPESAFE)
  })

  test('live: un errore di Jev passa dalla stessa strada, con jev: <tipo> nell avviso', async () => {
    const w = gateWorld(verdict({}), { jev: 'busy', jevStatus: 503, stored: { count: 6, gateErrorNotified: false } })
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live' }), ID, WINDOW)
    expect(w.events[0]?.fields).toMatchObject({ action: 'skip', reason: 'gate_error', error: 'jev: http 503', decision: 'error', preview: 'p', ...NO_JEV, jev_latency_ms: 0 })
    expect(w.value()).toEqual({ count: 5, gateErrorNotified: true })
    expect(w.lines).toEqual([NOTICE('jev: http 503')])
    expect(w.events[1]?.fields).toMatchObject({ reason: 'gate_error', error: 'jev: http 503', notified: true })
  })

  test('shadow: richiesta a TypeSafe come in live, stesse scritture del contatore, notified come in live, nessuna riga', async () => {
    const w = gateWorld(verdict({}), { jev: '<html>' })
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
    expect(w.urls()).toEqual([RECALL, OPENAI, TYPESAFE])
    expect(w.value()).toEqual({ count: 0, gateErrorNotified: true })
    expect(w.lines).toEqual([])
    expect(w.events[1]).toEqual({ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'shadow', reason: 'gate_error', error: 'jev: json', notified: true } })
  })

  test('dopo un errore del gate il turno con contenuto dopo fa ripartire il gate (N = 3)', async () => {
    const turn = world()
    const w = gateWorld('<html>', {}, { state: turn.state })
    const n3 = cfg(KEYS)
    const fired = []
    for (let i = 0; i < 3; i++) fired.push(await retainTurn(turn.ports, n3, ID, { isAborted: false }))
    const window = fired[2]
    if (!window) throw new Error('il terzo turno doveva far partire il gate')
    await retainGate(w.ports, n3, ID, window)
    expect(turn.value()).toEqual({ count: 2, gateErrorNotified: true })
    expect(await retainTurn(turn.ports, n3, ID, { isAborted: false })).not.toBeNull()
    expect(turn.value()).toEqual({ count: 3, gateErrorNotified: true })
  })

  test('il contatore non scende sotto zero; la chiave si scrive anche con N = 1', async () => {
    const w = gateWorld('<html>', { stored: { count: 0, gateErrorNotified: false } })
    await retainGate(w.ports, cfg({ ...KEYS, retain_every_n_turns: 1 }), ID, WINDOW)
    expect(w.value()).toEqual({ count: 0, gateErrorNotified: true })
  })

  test('decremento non scritto: retain_error con where counter, avviso deciso con il valore calcolato', async () => {
    const fail = [{ op: 'set' as const, key: `s:${ID}:retain`, error: 'store pieno' }]
    const w = gateWorld('<html>', { stored: { count: 2, gateErrorNotified: false }, fail })
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live' }), ID, WINDOW)
    expect(w.events.slice(1)).toEqual([
      { name: 'retain_error', fields: { session: 'abcdef12', mode: 'live', error: `set s:${ID}:retain: store pieno`, where: 'counter' } },
      { name: 'retain_skip', fields: { session: 'abcdef12', mode: 'live', reason: 'gate_error', error: 'json', notified: true } },
    ])
    expect(w.lines).toEqual([NOTICE('json')])
    expect(w.value()).toEqual({ count: 2, gateErrorNotified: false })
  })

  test('senza stato della sessione: retain_error no session state, avviso mostrato', async () => {
    const w = gateWorld('<html>', { noState: true })
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live' }), ID, WINDOW)
    expect(w.events.slice(1).map(e => [e.name, e.fields.error, e.fields.where ?? e.fields.notified])).toEqual([
      ['retain_error', `set s:${ID}:retain: no session state`, 'counter'],
      ['retain_skip', 'json', true],
    ])
    expect(w.lines).toEqual([NOTICE('json')])
  })

  test('una riga che lancia: retain_error con where notice, poi retain_skip', async () => {
    const w = gateWorld('<html>', {}, {
      ui: {
        available: async () => false,
        log: () => {
          throw new Error('ui rotta')
        },
        changed: () => {},
      },
    })
    expect(await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live' }), ID, WINDOW)).toBeUndefined()
    expect(w.events.slice(1)).toEqual([
      { name: 'retain_error', fields: { session: 'abcdef12', mode: 'live', error: 'ui rotta', where: 'notice' } },
      { name: 'retain_skip', fields: { session: 'abcdef12', mode: 'live', reason: 'gate_error', error: 'json', notified: true } },
    ])
    expect(w.value()).toEqual({ count: 0, gateErrorNotified: true })
  })
})

const LIVE = cfg({ ...KEYS, retain_mode: 'live' })
const sha12 = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12)
const names = (events: RetainEvent[]) => events.map(e => e.name)
// Il corpo della POST a /memories, l'unica attesa.
function postBody(w: ReturnType<typeof gateWorld>) {
  expect(w.posts()).toHaveLength(1)
  return JSON.parse(w.posts()[0]?.init?.body ?? '')
}

describe('decisione e consenso', () => {
  const OUTCOMES = {
    sicura: {},
    uncertain: { action: 'uncertain', reason: 'borderline' },
    'retain senza context': { context: '  ' },
    skip: { action: 'skip', reason: 'trivial_or_ephemeral', preview: '' },
  }
  const SURE = verdict(OUTCOMES.sicura)
  const UNCERTAIN = verdict(OUTCOMES.uncertain)
  const NO_CONTEXT = verdict(OUTCOMES['retain senza context'])
  // Il gate smentisce il secondo candidato del recall (MEMORIES).
  const CONTRADICTED = { contradicted: [1], contradiction_reason: 'ora vale il contrario' }
  const CORE = { bank: 'trinity-project', bankUrl: 'http://127.0.0.1:8888/v1/default/banks/trinity-project' }
  const label = (e: RetainEvent) => (e.name.endsWith('_skip') ? `${e.name} ${e.fields.reason}` : e.name)
  const consents = (['save', 'ask'] as const).flatMap(sure => (['ask', 'drop'] as const).flatMap(uncertain => (['ask', 'keep'] as const).map(invalidate => ({ sure, uncertain, invalidate }))))

  // Ogni combinazione dei tre consent_* con esito sicuro, incerto e skip, con e senza una contraddizione, con e senza
  // UI, in live e in shadow (§10): decision e invalidate di retain_gate, poi gli eventi del salvataggio e del ritiro.
  for (const mode of ['live', 'shadow'] as const)
    for (const available of [true, false])
      for (const { sure, uncertain, invalidate: consent } of consents)
        for (const [outcome, gate] of Object.entries(OUTCOMES))
          for (const contradiction of [false, true]) {
            const live = mode === 'live'
            const choice = outcome === 'skip' ? 'skip' : outcome === 'sicura' ? sure : uncertain
            const decision = choice === 'ask' && !available ? 'no_ui' : choice
            const invalidate = !contradiction ? undefined : consent === 'keep' ? 'keep' : available ? 'ask' : 'no_ui'
            const saving = {
              skip: ['retain_skip gate_trivial_or_ephemeral'],
              no_ui: ['retain_skip no_ui'],
              drop: ['retain_skip consent_drop'],
              save: live ? ['retain', 'retain_result'] : ['retain'],
              ask: live ? ['retain_question'] : [],
            }[decision]
            const retiring = invalidate === undefined ? [] : invalidate !== 'ask' ? [`invalidate_skip ${invalidate}`] : live ? ['invalidate_question'] : []
            // Le domande scritte, solo in live: il salvataggio prima del ritiro.
            const kinds = live ? [...(decision === 'ask' ? ['save'] : []), ...(invalidate === 'ask' ? ['invalidate'] : [])] : []
            test(`${mode}, UI ${available}, sure ${sure}, uncertain ${uncertain}, invalidate ${consent}, ${outcome}${contradiction ? ' con una contraddizione' : ''}: ${decision}, ritiro ${invalidate ?? 'assente'}`, async () => {
              const w = gateWorld(verdict({ ...gate, ...(contradiction ? CONTRADICTED : {}) }), { available })
              await retainGate(w.ports, cfg({ ...KEYS, retain_mode: mode, consent_retain_sure: sure, consent_retain_uncertain: uncertain, consent_invalidate_contradicted: consent }), ID, WINDOW)
              const fields = w.events[0]?.fields ?? {}
              expect([w.events[0]?.name, fields.decision, fields.invalidate]).toEqual(['retain_gate', decision, invalidate])
              expect('invalidate' in fields).toBe(contradiction)
              expect(w.events.slice(1).map(label)).toEqual([...saving, ...retiring])
              if (invalidate === 'keep' || invalidate === 'no_ui') expect(w.events.at(-1)).toEqual({ name: 'invalidate_skip', fields: { session: 'abcdef12', mode, reason: invalidate } })
              // La UI si chiede solo per una domanda, e una volta sola anche per due.
              expect(w.asked()).toBe(choice === 'ask' || (contradiction && consent === 'ask') ? 1 : 0)
              expect(w.posts()).toHaveLength(decision === 'save' && live ? 1 : 0)
              expect([...w.sets]).toEqual(kinds.map((kind, i) => [`q:q${i + 1}`, expect.objectContaining({ kind })]))
              expect([w.changed(), w.lines, w.patches()]).toEqual([kinds.length, [], []])
            })
          }

  // Errore del gate o di Jev (§10 punto 1): nessun ritiro, nemmeno con una contraddizione nel verdetto del gate.
  for (const [name, gate, o, error] of [
    ['errore del gate', '<html>', {}, 'json'],
    ['errore di Jev con una contraddizione', verdict(CONTRADICTED), { jev: 'busy', jevStatus: 503 }, 'jev: http 503'],
  ] as const)
    for (const { sure, uncertain, invalidate } of consents)
      test(`${name}, sure ${sure}, uncertain ${uncertain}, invalidate ${invalidate}: error poi gate_error, invalidate assente e nessun evento sul ritiro`, async () => {
        const w = gateWorld(gate, { ...o, available: true })
        await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', consent_retain_sure: sure, consent_retain_uncertain: uncertain, consent_invalidate_contradicted: invalidate }), ID, WINDOW)
        expect(w.events[0]?.fields).toMatchObject({ decision: 'error', error })
        expect(w.events[0]?.fields).not.toHaveProperty('invalidate')
        expect(w.events.slice(1).map(label)).toEqual(['retain_skip gate_error'])
        expect([w.asked(), w.posts(), [...w.sets], w.changed(), w.patches()]).toEqual([0, [], [], 0, []])
      })

  // Jev sotto la soglia toglie il salvataggio di un retain del gate, ma non le sue contraddizioni (§9; §10 punti 2 e 5):
  // al contrario di un errore di Jev, sopra, la mod chiede il ritiro come dopo uno skip del gate (ICH-652).
  test('Jev sotto la soglia con una contraddizione, invalidate ask: skip jev_rejected, retain_skip gate_jev_rejected, poi la domanda di ritiro', async () => {
    const w = gateWorld(verdict(CONTRADICTED), { jev: jev(), available: true })
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', consent_retain_sure: 'save', consent_retain_uncertain: 'ask', consent_invalidate_contradicted: 'ask' }), ID, WINDOW)
    expect(w.urls()).toContain(TYPESAFE)
    expect(w.events[0]).toMatchObject({ name: 'retain_gate', fields: { action: 'skip', reason: 'jev_rejected', jev_score: 0.08, error: null, decision: 'skip', invalidate: 'ask', preview: 'p' } })
    expect(w.events.slice(1).map(label)).toEqual(['retain_skip gate_jev_rejected', 'invalidate_question'])
    expect(w.events[2]).toEqual({ name: 'invalidate_question', fields: { session: 'abcdef12', mode: 'live', id: 'q1', ids: ['m2'], reason: 'ora vale il contrario' } })
    expect([...w.sets]).toEqual([['q:q1', expect.objectContaining({ kind: 'invalidate', reason: 'ora vale il contrario', memories: [expect.objectContaining({ id: 'm2', text: 'Fatto due' })] })]])
    expect([w.asked(), w.changed(), w.posts(), w.patches(), w.lines]).toEqual([1, 1, [], [], []])
  })

  // Dopo una POST diretta fallita la memoria nuova non c'è (§10 punto 5): retain_gate esce prima della POST e porta
  // invalidate, poi nessun evento sul ritiro, nemmeno invalidate_skip.
  for (const [name, o, posts] of [
    ['http 500', { post: { status: 500, text: 'boom' } }, 1],
    ['network', { post: 'network' }, 1],
    ['timeout', { post: 'timeout' }, 1],
    ['orologio che rifiuta prima della POST', { now: () => Promise.reject(new Error('orologio fermo')) }, 0],
  ] as const)
    for (const [consent, available, invalidate] of [['ask', true, 'ask'], ['ask', false, 'no_ui'], ['keep', true, 'keep']] as const)
      test(`POST diretta fallita (${name}), invalidate ${invalidate}: nessun evento sul ritiro e nessuna domanda`, async () => {
        const w = gateWorld(verdict(CONTRADICTED), { ...o, available })
        await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', consent_invalidate_contradicted: consent }), ID, WINDOW)
        expect(w.events[0]?.fields).toMatchObject({ decision: 'save', invalidate })
        expect(w.events.map(e => [e.name, e.fields.where])).toEqual([['retain_gate', undefined], ['retain', undefined], ['retain_error', 'post']])
        expect(w.posts()).toHaveLength(posts)
        expect([[...w.sets], w.changed(), w.lines, w.patches()]).toEqual([[], 0, [], []])
      })

  test('le memorie da ritirare stanno nell ordine della lista contradicted del gate, con bank e URL del candidato; un candidato senza id non entra', async () => {
    const memories = [{ id: 'm1', text: 'Fatto uno' }, { id: '', text: 'Fatto senza id' }, { id: 'm2', text: 'Fatto due' }]
    const w = gateWorld(verdict({ ...OUTCOMES.skip, contradicted: [2, 1, 0], contradiction_reason: 'ora vale il contrario' }), { memories, available: true })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(w.events.map(label)).toEqual(['retain_gate', 'retain_skip gate_trivial_or_ephemeral', 'invalidate_question'])
    expect(w.events[2]).toEqual({ name: 'invalidate_question', fields: { session: 'abcdef12', mode: 'live', id: 'q1', ids: ['m2', 'm1'], reason: 'ora vale il contrario' } })
    const memoriesInOrder = [{ id: 'm2', text: 'Fatto due', ...CORE }, { id: 'm1', text: 'Fatto uno', ...CORE }]
    expect([...w.sets]).toEqual([['q:q1', { kind: 'invalidate', createdAt: '1970-01-01T00:00:00.000Z', reason: 'ora vale il contrario', memories: memoriesInOrder }]])
  })

  for (const consent of ['ask', 'keep'])
    test(`nessun candidato smentito con un id, invalidate ${consent}: nessuna contraddizione, invalidate assente`, async () => {
      const w = gateWorld(verdict(CONTRADICTED), { memories: [{ id: 'm1', text: 'Fatto uno' }, { id: '', text: 'Fatto senza id' }], available: true })
      await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', consent_invalidate_contradicted: consent }), ID, WINDOW)
      expect(w.events[0]?.fields).not.toHaveProperty('invalidate')
      expect(w.events.map(label)).toEqual(['retain_gate', 'retain', 'retain_result'])
      expect([w.asked(), [...w.sets], w.changed()]).toEqual([0, [], 0])
    })

  // Una porta della UI rotta ferma la domanda di ritiro, non il salvataggio diretto già deciso.
  for (const [name, available] of [
    ['rifiuta', () => Promise.reject(new Error('ui rotta'))],
    ['lancia', (): Promise<boolean> => {
      throw new Error('ui rotta')
    }],
  ] as const) {
    test(`available() che ${name} con una contraddizione e una memoria sicura: la POST parte, il ritiro salta con no_ui`, async () => {
      const w = gateWorld(verdict(CONTRADICTED))
      const ports = { ...w.ports, ui: { ...w.ports.ui, available } }
      await retainGate(ports, LIVE, ID, WINDOW)
      expect(w.events[0]?.fields).toMatchObject({ decision: 'save', invalidate: 'no_ui' })
      expect(w.events.map(label)).toEqual(['retain_gate', 'retain', 'retain_result', 'invalidate_skip no_ui'])
      expect([w.posts().length, [...w.sets], w.patches()]).toEqual([1, [], []])
    })

    // Anche il salvataggio chiede la UI: la porta rotta vale UI assente per tutte e due le domande, e si chiede una volta.
    for (const consent of ['ask', 'keep'] as const)
      test(`available() che ${name} con il salvataggio ask e il ritiro ${consent}: no_ui per il salvataggio, il ritiro resta deciso, nessun errore del gate`, async () => {
        let asked = 0
        const w = gateWorld(verdict(CONTRADICTED))
        const ports = { ...w.ports, ui: { ...w.ports.ui, available: () => (asked++, available()) } }
        await retainGate(ports, cfg({ ...KEYS, retain_mode: 'live', consent_retain_sure: 'ask', consent_invalidate_contradicted: consent }), ID, WINDOW)
        const invalidate = consent === 'keep' ? 'keep' : 'no_ui'
        expect(w.events[0]?.fields).toMatchObject({ decision: 'no_ui', invalidate })
        expect(w.events.map(label)).toEqual(['retain_gate', 'retain_skip no_ui', `invalidate_skip ${invalidate}`])
        expect([asked, w.posts(), [...w.sets], w.patches()]).toEqual([1, [], [], []])
      })
  }

  test('con la UI in live una domanda dà decision ask, poi la domanda di salvataggio e nessuna POST', async () => {
    for (const [gate, more, why] of [[SURE, { consent_retain_sure: 'ask' }, 'ask'], [UNCERTAIN, {}, 'uncertain'], [NO_CONTEXT, {}, 'no_context']] as const) {
      const w = gateWorld(gate, { available: true })
      await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', ...more }), ID, WINDOW)
      expect(w.events.map(e => [e.name, e.fields.decision ?? e.fields.why])).toEqual([['retain_gate', 'ask'], ['retain_question', why]])
      expect([...w.sets.keys()]).toEqual(['q:q1'])
      expect([w.posts().length, w.session.sort(), w.notArrived, w.lines, w.changed()]).toEqual([0, ['cwd', 'git'], [], [], 1])
    }
  })

  test('con la UI in shadow una domanda dà solo retain_gate con decision ask: nessuna domanda, nessuna proposta', async () => {
    for (const [gate, more] of [[SURE, { consent_retain_sure: 'ask' }], [UNCERTAIN, {}], [NO_CONTEXT, {}]] as const) {
      const w = gateWorld(gate, { available: true })
      await retainGate(w.ports, cfg({ ...KEYS, ...more }), ID, WINDOW)
      expect(w.events.map(e => [e.name, e.fields.decision])).toEqual([['retain_gate', 'ask']])
      expect([w.sets.size, w.urls(), w.session, w.changed()]).toEqual([0, [RECALL, OPENAI, ...(gate === UNCERTAIN ? [] : [TYPESAFE])], [], 0])
    }
  })

  test('in shadow le stesse decisioni: no_ui e consent_drop come in live', async () => {
    const w = gateWorld(UNCERTAIN)
    await retainGate(w.ports, cfg({ ...KEYS, consent_retain_uncertain: 'drop' }), ID, WINDOW)
    expect(w.events[1]).toEqual({ name: 'retain_skip', fields: { session: 'abcdef12', mode: 'shadow', reason: 'consent_drop' } })
  })
})

type PostCase = {
  nome: string
  session_id: string
  git: { repo: string; branch: string; commit: string }
  bank_di_scrittura: string
  risposta_gate: Record<string, unknown>
  richieste: { method: string; url: string; timeout_s: number; body: { items?: { timestamp?: string; metadata: { cwd: string } }[]; async?: boolean } }[]
  finestra_grezza: string
  document_id_atteso: string
  pending_del_legacy: { ritiro?: unknown[] }
}
const VETTORI = JSON.parse(readFileSync(new URL('../../../fixtures/retain/vettori-legacy.json', import.meta.url), 'utf8'))
const POST_CASES = (VETTORI.post.casi as PostCase[]).filter(c => c.richieste.some(r => r.url.endsWith('/memories')))
const gateReply = (o: Record<string, unknown>) => JSON.stringify({ choices: [{ message: { content: JSON.stringify(o) } }] })

describe('POST del salvataggio, vettori post', () => {
  test('i casi con la POST sono 6', () => {
    expect(POST_CASES.map(c => c.nome)).toEqual([
      'retain_bank_progetto',
      'retain_bank_core',
      'retain_senza_claims',
      'retain_fuori_da_git',
      'retain_post_fallita',
      'retain_con_contraddizione',
    ])
  })

  for (const c of POST_CASES)
    test(`${c.nome}: item, URL, header, async e timeout come il legacy`, async () => {
      const want = c.richieste.find(r => r.url.endsWith('/memories'))
      const wantItem = want?.body.items?.[0]
      if (!want || !wantItem) throw new Error('vettore senza POST')
      const failed = c.nome === 'retain_post_fallita'
      const w = gateWorld(gateReply(c.risposta_gate), {
        repo: c.git.repo === '' ? null : { root: `/w/${c.git.repo}`, remote: null },
        git: { branch: c.git.branch, commit: c.git.commit },
        cwd: wantItem.metadata.cwd,
        post: failed ? { status: 500, text: 'Internal Server Error' } : undefined,
      })
      const window: RetainGate = { ...WINDOW, content: c.finestra_grezza }
      await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', api_base: 'http://127.0.0.1:9/v1/default', retain_bank: c.bank_di_scrittura }), c.session_id, window)

      const post = w.posts()[0]
      expect(post?.url).toBe(want.url)
      expect(post?.init?.method).toBe(want.method)
      expect(post?.init?.headers).toEqual({ 'Content-Type': 'application/json' })
      expect(w.sleeps).toContain(want.timeout_s * 1000)
      const body = postBody(w)
      expect(Object.keys(body)).toEqual(['items', 'async'])
      expect(body.async).toBe(true)
      expect(body.items).toHaveLength(1)
      // JSON.stringify confronta anche l'ordine delle chiavi; timestamp è adesso (ISO, Z e millisecondi).
      const { timestamp, ...item } = body.items[0]
      const { timestamp: _ignored, ...expected } = wantItem
      expect(JSON.stringify(item)).toBe(JSON.stringify(expected))
      expect(timestamp).toBe('1970-01-01T00:00:00.000Z')
      expect(item.document_id).toBe(c.document_id_atteso)

      const doc_id = c.document_id_atteso
      // Il ritiro del vettore: qui la UI non c'è, quindi salta con no_ui (la domanda sta in retain-questions.spec.ts).
      const contradicted = c.pending_del_legacy.ritiro !== undefined
      expect(names(w.events)).toEqual(['retain_gate', 'retain', failed ? 'retain_error' : 'retain_result', ...(contradicted ? ['invalidate_skip'] : [])])
      expect(w.events[0]?.fields.invalidate).toBe(contradicted ? 'no_ui' : undefined)
      if (contradicted) expect(w.events[3]?.fields).toEqual({ session: c.session_id.slice(0, 8), mode: 'live', reason: 'no_ui' })
      expect(w.events[2]?.fields).toMatchObject(failed ? { doc_id, error: 'http 500', where: 'post' } : { doc_id, status: 200, response: '{"success":true}' })
      expect(w.notArrived).toEqual(failed ? ['non arrivato al server — http 500'] : [])
      expect(w.lines).toEqual([])
    })
})

describe('POST del salvataggio', () => {
  test('document_id dallo sha256 del contenuto redatto della finestra, anche con testo non ASCII', async () => {
    const token = 'ghp_' + 'A'.repeat(36)
    const rows = [row('user', `Perché il push fallisce con ${token}? Città, naïve, 日本語 😀`), row('assistant', 'Il token è scaduto: rigeneralo.')]
    const window = retainWindow(rows, cfg())
    if (window.skip !== undefined) throw new Error('finestra vuota')
    expect(window.content).not.toContain(token)
    const w = gateWorld(verdict({}))
    await retainGate(w.ports, LIVE, ID, window)
    const id = postBody(w).items[0].document_id
    expect(id).toBe(`${ID}-${sha12(window.content)}`)
    expect(id).not.toBe(`${ID}-${sha12(window.content.replace('[REDACTED]', token))}`)
    expect(w.events[1]?.fields.doc_id).toBe(id)
  })

  for (const [post, error] of [
    ['timeout', 'timeout'],
    ['network', 'network'],
    [{ status: 503, text: 'busy' }, 'http 503'],
  ] as const)
    test(`POST fallita (${error}): retain_error con where post e notArrived`, async () => {
      const w = gateWorld(verdict({}), { post })
      await retainGate(w.ports, LIVE, ID, WINDOW)
      const doc_id = `${ID}-${sha12(WINDOW.content)}`
      expect(w.events.slice(1)).toEqual([
        expect.objectContaining({ name: 'retain' }),
        { name: 'retain_error', fields: { session: 'abcdef12', mode: 'live', doc_id, error, where: 'post' } },
      ])
      expect(w.notArrived).toEqual([`non arrivato al server — ${error}`])
      expect(w.lines).toEqual([])
      expect(w.value()).toBeUndefined()
    })

  test('2xx con un corpo non JSON vale come salvata: retain_result con i primi 300 code point del testo', async () => {
    const w = gateWorld(verdict({}), { post: { status: 202, text: 'accettato ' + '😀'.repeat(400) } })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(w.events[2]).toEqual({
      name: 'retain_result',
      fields: { session: 'abcdef12', mode: 'live', doc_id: `${ID}-${sha12(WINDOW.content)}`, status: 202, response: 'accettato ' + '😀'.repeat(290) },
    })
    expect([w.notArrived, w.lines]).toEqual([[], []])
  })

  test('un orologio che rifiuta al timestamp: retain_error con where post, nessuna POST, nessun notArrived', async () => {
    const w = gateWorld(verdict({}), { now: () => Promise.reject(new Error('orologio fermo')) })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(w.posts()).toEqual([])
    expect(w.events.at(-1)).toEqual({ name: 'retain_error', fields: { session: 'abcdef12', mode: 'live', doc_id: `${ID}-${sha12(WINDOW.content)}`, error: 'orologio fermo', where: 'post' } })
    expect(w.notArrived).toEqual([])
  })

  test('metadata parziali: repo senza commit, cwd che rifiuta; la POST parte', async () => {
    const w = gateWorld(verdict({}), { repo: { root: '/w/progetto', remote: null }, git: { branch: 'feature', commit: '' }, cwd: new Error('cwd perso') })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    const item = postBody(w).items[0]
    expect(item.metadata).toEqual({ source: 'claude-code-hook', session_id: ID, repo: 'progetto', branch: 'feature' })
    expect(Object.keys(item.metadata)).toEqual(['source', 'session_id', 'repo', 'branch'])
    expect(item.tags).toEqual(['claude-code', 'repo:progetto'])
    expect(item.observation_scopes).toEqual([['claude-code', 'repo:progetto']])
    expect(w.session.sort()).toEqual(['cwd', 'git'])
    expect(names(w.events).at(-1)).toBe('retain_result')
  })

  test('bank di scrittura uguale al core: observation_scopes [["claude-code"]] con il tag del repo', async () => {
    const w = gateWorld(verdict({}), { repo: { root: '/w/progetto', remote: null } })
    await retainGate(w.ports, cfg({ ...KEYS, retain_mode: 'live', retain_bank: 'core' }), ID, WINDOW)
    expect(w.posts()[0]?.url).toBe('http://127.0.0.1:8888/v1/default/banks/trinity-project/memories')
    const item = postBody(w).items[0]
    expect([item.tags, item.observation_scopes]).toEqual([['claude-code', 'repo:progetto'], [['claude-code']]])
  })

  test('slug nascosto da bankEvent: segnaposto nell evento retain e nella response, slug vero nella POST', async () => {
    const slug = 'repo.git?token=FAKE_DEMO_3619'
    const w = gateWorld(verdict({}), {
      repo: { root: '/w/r', remote: `https://host/o/${slug}` },
      post: { status: 200, text: JSON.stringify({ success: true, bank_id: slug, items_count: 1 }) },
    })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(w.posts()[0]?.url).toBe('http://127.0.0.1:8888/v1/default/banks/repo.git%3Ftoken%3DFAKE_DEMO_3619/memories')
    const item = postBody(w).items[0]
    expect([item.tags, item.metadata.repo]).toEqual([['claude-code', `repo:${slug}`], slug])
    expect(w.events[1]?.fields).toMatchObject({ bank: '[REDACTED]', tags: ['claude-code', 'repo:[REDACTED]'] })
    expect(w.events[2]?.fields.response).toBe('{"success":true,"bank_id":"[REDACTED]","items_count":1}')
    expect(JSON.stringify(w.events)).not.toContain('FAKE_DEMO_3619')
  })

  test('slug nascosto ripetuto dal gate nel context: segnaposto nell evento retain, context vero nella POST', async () => {
    const slug = 'repo.git?token=FAKE_DEMO_3619'
    const context = `deploy del progetto ${slug}`
    const w = gateWorld(verdict({ context }), { repo: { root: '/w/r', remote: `https://host/o/${slug}` } })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(postBody(w).items[0].context).toBe(context)
    expect(w.events[1]?.fields).toMatchObject({ context: 'deploy del progetto [REDACTED]' })
    expect(JSON.stringify(w.events)).not.toContain('FAKE_DEMO_3619')
  })

  // ADR 0034: il context del gate nasce redatto, anche per il salvataggio diretto.
  test('context del gate con un segreto: segnaposto nella POST e nell evento retain', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const w = gateWorld(verdict({ context: `deploy con il token ${token}` }))
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(postBody(w).items[0].context).toBe('deploy con il token [REDACTED]')
    expect(w.events[1]).toMatchObject({ name: 'retain', fields: { context: 'deploy con il token [REDACTED]' } })
    expect(JSON.stringify([w.calls, w.events])).not.toContain(token)
  })

  // ADR 0034: preview e claim del gate nascono redatti, e vanno in testa al content della POST.
  test('preview e claim del gate con un segreto: segnaposto nel content della POST', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const w = gateWorld(verdict({ preview: `il token è ${token}`, durable_claims: [`usa ${token}`] }))
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(postBody(w).items[0].content).toStartWith('il token è [REDACTED]\n\n- usa [REDACTED]\n\n')
    expect(JSON.stringify([w.calls, w.events])).not.toContain(token)
  })

  // Il context arriva redatto, e redact toglie un pezzo dello slug: la maschera lo cerca anche nella forma redatta.
  test('slug nascosto con un token che redact riconosce, ripetuto dal gate: nel log nessun pezzo dello slug', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const slug = `repo.git?token=${token}`
    const w = gateWorld(verdict({ context: `deploy del progetto ${slug}` }), { repo: { root: '/w/r', remote: `https://host/o/${slug}` } })
    await retainGate(w.ports, LIVE, ID, WINDOW)
    expect(postBody(w).items[0].context).not.toContain(token)
    expect(w.events[1]?.fields).toMatchObject({ context: 'deploy del progetto [REDACTED]' })
    expect(JSON.stringify(w.events)).not.toContain('repo.git?token')
  })

  // Finding 1 della review: l'escape JSON di " e \ cambiava la forma dello slug, e il corpo non JSON può avere lo slug
  // codificato come nell'URL.
  for (const [label, slug, text] of [
    ['con " nel token', 'repo?token=FAKE_DEMO_7341"X', (s: string) => JSON.stringify({ success: true, bank_id: s })],
    ['con \\ nel token', 'repo?token=FAKE_DEMO_7341\\X', (s: string) => JSON.stringify({ success: true, bank_id: s })],
    ['corpo non JSON con lo slug codificato', 'repo?token=FAKE_DEMO_7341', () => 'ok /banks/repo%3Ftoken%3DFAKE_DEMO_7341'],
  ] as const)
    test(`slug nascosto ${label}: nessuna traccia nel log`, async () => {
      const w = gateWorld(verdict({}), { repo: { root: '/w/r', remote: `https://host/o/${slug}` }, post: { status: 200, text: text(slug) } })
      await retainGate(w.ports, LIVE, ID, WINDOW)
      expect(names(w.events).at(-1)).toBe('retain_result')
      expect(w.events.at(-1)?.fields.response).toContain('[REDACTED]')
      expect(JSON.stringify(w.events)).not.toContain('FAKE_DEMO_7341')
    })
})

describe('evento retain', () => {
  const window: RetainGate = {
    content: 'finestra 😀',
    turns: [
      ['assistant', 'prima'],
      ['user', 'é'.repeat(400)],
      ['assistant', 'mezzo'],
      ['user', 'dopo'],
      ['assistant', '😀'.repeat(350)],
    ],
    files: ['src/a.ts'],
    cmds: ['git status'],
  }

  test('shadow con save: evento retain con i campi, nessuna POST, nessun git() o cwd(), nessun notArrived né riga', async () => {
    const w = gateWorld(verdict({ preview: 'p', durable_claims: ['uno', 'due'] }), { repo: { root: '/w/progetto', remote: null } })
    await retainGate(w.ports, cfg(KEYS), ID, window)
    expect(w.events[0]?.fields.decision).toBe('save')
    expect(w.events.slice(1)).toEqual([
      {
        name: 'retain',
        fields: {
          session: 'abcdef12',
          mode: 'shadow',
          doc_id: `${ID}-${sha12('finestra 😀')}`,
          bank: 'progetto',
          context: 'c',
          tags: ['claude-code', 'repo:progetto'],
          // 'p\n\n- uno\n- due\n\nfinestra 😀' in code point: l'emoji conta uno.
          content_chars: 26,
          n_turns: 5,
          prompt: 'é'.repeat(300),
          assistant: '😀'.repeat(300),
          files: ['src/a.ts'],
          cmds: ['git status'],
        },
      },
    ])
    expect([w.posts(), w.session, w.notArrived, w.lines]).toEqual([[], [], [], []])
  })

  test('live: la POST porta il contenuto con la guida; senza turni user o assistant prompt e assistant vuoti', async () => {
    const w = gateWorld(verdict({ preview: 'p', durable_claims: ['uno', 'due'] }))
    await retainGate(w.ports, LIVE, ID, window)
    expect(postBody(w).items[0].content).toBe('p\n\n- uno\n- due\n\nfinestra 😀')
    const empty = gateWorld(verdict({}))
    await retainGate(empty.ports, cfg(KEYS), ID, { ...window, turns: [] })
    expect(empty.events[1]?.fields).toMatchObject({ n_turns: 0, prompt: '', assistant: '' })
  })
})
