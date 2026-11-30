import { describe, expect, test } from 'bun:test'
import { type Config, resolveConfig } from '../../src/core/config'
import { counterOf, type GatePorts, type RetainEvent, type RetainGate, type RetainPorts, retainGate, retainTurn } from '../../src/core/retain'
import type { StoreFailure } from '../../src/core/session-state'
import type { HttpInit, SessionRow } from '../../src/ports/ports'

// Retain (spec/retain/spec.md §3, §6, §16, «Decisioni sui test», contatore e log): parte veloce e lavoro staccato, con
// porte finte, niente store vero né rete.

const ID = 'abcdef1234567890'
const cfg = (more: Record<string, unknown> = {}): Config => resolveConfig({ retain_mode: 'shadow', ...more }, undefined).config
const row = (role: string, text: string): SessionRow => ({ role, text, toolUses: [] })
const DIALOG = [row('user', 'domanda'), row('assistant', 'risposta')]
// Una riga di comando non è un turno umano e una risposta di solo pensiero non entra: nessun turno.
const EMPTY = [row('user', '<command-name>/cost</command-name>'), row('assistant', '')]
const PENDING = [row('user', 'domanda'), { role: 'assistant', text: '', toolUses: [{ tool: 'Bash', input: { command: 'ls' } }] }]

// Stato finto con una chiave in memoria; fail: errori che update restituisce (la decisione usa lo stesso il valore).
function world(opts: { rows?: readonly SessionRow[] | (() => Promise<readonly SessionRow[]>); stored?: unknown; fail?: StoreFailure[]; noState?: boolean } = {}) {
  const events: RetainEvent[] = []
  let value = opts.stored
  let reads = 0
  let updates = 0
  const ports: RetainPorts = {
    messages: async () => (reads++, typeof opts.rows === 'function' ? opts.rows() : (opts.rows ?? DIALOG)),
    state: opts.noState
      ? undefined
      : {
          update: async <T>(_name: string, next: (prev: unknown) => T) => {
            updates++
            const v = next(value)
            if (!opts.fail) value = v
            return { value: v, errors: opts.fail ?? [] }
          },
        },
    log: ev => void events.push(ev),
  }
  return { ports, events, value: () => value, reads: () => reads, updates: () => updates }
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

// Fuori dal repo: i bank auto e core valgono tutti e due il core. Il recall dà MEMORIES, OpenAI la risposta `gate`.
function gateWorld(gate: string, more: Partial<GatePorts> = {}) {
  const events: RetainEvent[] = []
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const ports: GatePorts = {
    http: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        if (url === OPENAI) return { status: 200, ok: true, text: gate }
        if (url.endsWith('/memories/recall')) return { status: 200, ok: true, text: JSON.stringify({ results: MEMORIES }) }
        return { status: 404, ok: false, text: '' }
      },
    },
    clock: { now: async () => 0, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) },
    session: { root: async () => '/x', repo: async () => null, surfaces: async () => ['terminal'] },
    log: ev => void events.push(ev),
    ...more,
  }
  return { ports, events, calls }
}

describe('lavoro staccato', () => {
  test('evento retain_gate con tutti i campi, preview tagliata a 300 code point, nessuna POST a /memories', async () => {
    const w = gateWorld(verdict({ preview: '😀'.repeat(400) }))
    await retainGate(w.ports, cfg({ openai_api_key: 'sk' }), ID, WINDOW)
    expect(w.events).toEqual([
      {
        name: 'retain_gate',
        fields: {
          session: 'abcdef12',
          mode: 'shadow',
          action: 'retain',
          reason: 'durable_decision',
          duplicates: 0,
          latency_ms: 0,
          error: null,
          preview: '😀'.repeat(300),
          candidates: 2,
        },
      },
    ])
    expect(w.calls.map(c => c.url)).toEqual(['http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall', OPENAI])
    const user = JSON.parse(w.calls[1]?.init?.body ?? '').messages[1].content
    expect(user).toEndWith('## Existing memories (duplicate check)\n[0] Fatto uno\n[1] Fatto due')
  })

  test('duplicates conta duplicate_of', async () => {
    const w = gateWorld(verdict({ action: 'skip', reason: 'repo_recoverable', preview: '', covered_by: [1, 0] }))
    await retainGate(w.ports, cfg({ openai_api_key: 'sk', retain_mode: 'live' }), ID, WINDOW)
    expect(w.events[0]?.fields).toMatchObject({ mode: 'live', action: 'skip', reason: 'duplicate', duplicates: 2, error: null })
  })

  test('chiave vuota: recall ai bank fatto, nessuna richiesta a OpenAI, missing_key', async () => {
    const w = gateWorld(verdict({}))
    await retainGate(w.ports, cfg(), ID, WINDOW)
    expect(w.calls.map(c => c.url)).toEqual(['http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'])
    expect(w.events).toEqual([
      {
        name: 'retain_gate',
        fields: { session: 'abcdef12', mode: 'shadow', action: 'skip', reason: 'gate_error', duplicates: 0, latency_ms: null, error: 'missing_key', preview: '', candidates: 2 },
      },
    ])
  })

  test('con off niente: nessuna richiesta, nessun evento', async () => {
    const w = gateWorld(verdict({}))
    await retainGate(w.ports, cfg({ openai_api_key: 'sk', retain_mode: 'off' }), ID, WINDOW)
    expect([w.calls.length, w.events.length]).toEqual([0, 0])
  })

  test('un log o una porta che lanciano non fanno rifiutare la promessa e non danno eventi', async () => {
    const throwing = gateWorld(verdict({}), {
      log: () => {
        throw new Error('log rotto')
      },
    })
    expect(await retainGate(throwing.ports, cfg({ openai_api_key: 'sk' }), ID, WINDOW)).toBeUndefined()
    const w = gateWorld(verdict({}), {
      session: {
        root: async () => '/x',
        repo: () => {
          throw new Error('repo rotto')
        },
        surfaces: async () => [],
      },
    })
    expect(await retainGate(w.ports, cfg({ openai_api_key: 'sk' }), ID, WINDOW)).toBeUndefined()
    expect([w.calls.length, w.events.length]).toEqual([0, 0])
  })
})
