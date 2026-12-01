import { describe, expect, test } from 'bun:test'
import { type Config, resolveConfig } from '../../src/core/config'
import { counterOf, type GatePorts, type RetainEvent, type RetainGate, type RetainPorts, retainGate, retainTurn } from '../../src/core/retain'
import { JEV_QUESTIONS } from '../../src/core/retain-jev'
import type { StoreFailure } from '../../src/core/session-state'
import type { HttpInit, SessionRow } from '../../src/ports/ports'

// Retain (spec/retain/spec.md §3, §6, §9, §10, §14, §16, «Decisioni sui test», contatore, Jev, avvisi e log): parte
// veloce e lavoro staccato, con porte finte, niente store vero né rete.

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

// Fuori dal repo: i bank auto e core valgono tutti e due il core. Il recall dà MEMORIES, OpenAI la risposta `gate`,
// TypeSafe la risposta `o.jev` (stato 200, o `o.jevStatus`). Contatore come in world(); lines: le righe di RetainUiPort.
function gateWorld(gate: string, o: { jev?: string; jevStatus?: number; stored?: unknown; fail?: StoreFailure[]; noState?: boolean } = {}, more: Partial<GatePorts> = {}) {
  const events: RetainEvent[] = []
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const lines: string[] = []
  const counter = world({ stored: o.stored, fail: o.fail, noState: o.noState })
  const ports: GatePorts = {
    http: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        if (url === OPENAI) return { status: 200, ok: true, text: gate }
        if (url === TYPESAFE) return { status: o.jevStatus ?? 200, ok: (o.jevStatus ?? 200) === 200, text: o.jev ?? PASS }
        if (url.endsWith('/memories/recall')) return { status: 200, ok: true, text: JSON.stringify({ results: MEMORIES }) }
        return { status: 404, ok: false, text: '' }
      },
    },
    clock: { now: async () => 0, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) },
    session: { root: async () => '/x', repo: async () => null, surfaces: async () => ['terminal'] },
    state: counter.ports.state,
    ui: { log: line => void lines.push(line) },
    log: ev => void events.push(ev),
    ...more,
  }
  return { ports, events, calls, lines, value: counter.value, urls: () => calls.map(c => c.url) }
}

describe('lavoro staccato', () => {
  test('evento retain_gate con tutti i campi, Jev a 2 decimali, preview tagliata a 300 code point, nessuna POST a /memories', async () => {
    const w = gateWorld(verdict({ preview: '😀'.repeat(400) }), { jev: jev({ root_cause_or_workaround: 0.876, ephemeral: 0.123, repo_recoverable: 0.004 }) })
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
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
          jev_score: 0.77,
          jev_probs: { core: 0.1, durable_decision: 0.1, root_cause_or_workaround: 0.88, environment_constraint: 0.1, convention_or_preference: 0.1, discarded_approach: 0.1, ephemeral: 0.12, repo_recoverable: 0, open_question: 0.1, unverified: 0.1 },
          jev_latency_ms: 0,
          error: null,
          preview: '😀'.repeat(300),
          candidates: 2,
          decision: null,
        },
      },
    ])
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

  test('uncertain: Jev non parte, decision null, nessun retain_skip', async () => {
    const w = gateWorld(verdict({ action: 'uncertain', reason: 'borderline' }))
    await retainGate(w.ports, cfg(KEYS), ID, WINDOW)
    expect(w.events).toHaveLength(1)
    expect(w.events[0]?.fields).toMatchObject({ action: 'uncertain', decision: null, ...NO_JEV })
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
        repo: () => {
          throw new Error('repo rotto')
        },
        surfaces: async () => [],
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
    const w = gateWorld('<html>', {}, { state: turn.ports.state })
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
        log: () => {
          throw new Error('ui rotta')
        },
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
