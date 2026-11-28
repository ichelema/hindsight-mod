import { describe, expect, test } from 'bun:test'
import { type Config, resolveConfig } from '../../src/core/config'
import { counterOf, type RetainEvent, type RetainPorts, retainTurn } from '../../src/core/retain'
import type { StoreFailure } from '../../src/core/session-state'
import type { SessionRow } from '../../src/ports/ports'

// Parte veloce del retain (spec/retain/spec.md §3, §6, §16, «Decisioni sui test», contatore): porte finte, niente store vero.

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
