// Stato di sessione ($.state) e snapshot persistente ($.store): ripristino dopo /clear,
// /resume, fork e compattazione tramite gli eventi classici.

import { describe, expect, test } from 'claude-code/testing'
import { toSnapshot } from '../hooks/core/stats'
import type { PromptOrchestratorSections, PromptOrchestratorUsage } from '../types'
import { MACROS, composeInput, macroCall, mountWorld, snapshotKeyFor, submitInput } from './support'

const ROOT = '/work/proj'
const KEY = snapshotKeyFor(ROOT)

const usage = (prompts: number, n: number): PromptOrchestratorUsage => ({
  entries: [{ key: 'macro:review', count: n, lastAt: 1_699_999_000_000 }],
  prompts,
  skipped: 1,
  restoredFrom: 'none',
  restoredAt: 0,
})

const sections: PromptOrchestratorSections = {
  at: 1_699_999_500_000, mode: 'append', ids: ['intro', 'prompt-orchestrator:conventions'], action: 'added',
  source: 'CONVENTIONS.md', chars: 321, isTruncated: false, note: '',
}

const seeded = (prompts = 7, n = 5) => ({ [KEY]: toSnapshot(usage(prompts, n), sections, 1_699_999_600_000) })

describe('ripristino con classic.SessionStart', () => {
  test('dopo /clear (stato vuoto) lo snapshot ritorna: uso e ultima composizione', async ($, on) => {
    mountWorld(on, MACROS, { store: seeded() })
    await $.classic.SessionStart({ source: 'clear' })
    const text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('Prompt con espansioni: 7')
    expect(text).toContain('!review  x5')
    expect(text).toContain('ripristinato da $.store dopo clear')
    expect(text).toContain('Ultima composizione')
    expect(text).toContain('added, 321 caratteri da CONVENTIONS.md')
  })

  test('resume e fork ripristinano come clear', async ($, on) => {
    mountWorld(on, MACROS, { store: seeded() })
    await $.classic.SessionStart({ source: 'resume' })
    expect((await $.command.run(macroCall('stats'))).text).toContain('dopo resume')
    await $.classic.SessionStart({ source: 'fork' })
    expect((await $.command.run(macroCall('stats'))).text).toContain('dopo fork')
  })

  test('compact con stato gia\' vivo NON lo sovrascrive; clear si', async ($, on) => {
    const h = mountWorld(on, MACROS)
    await $.prompt.submit(submitInput('!review'))
    h.store.set(KEY, toSnapshot(usage(99, 50), sections, 1))
    await $.classic.SessionStart({ source: 'compact' })
    let text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('Prompt con espansioni: 1')
    expect(text).not.toContain('ripristinato')
    await $.classic.SessionStart({ source: 'clear' })
    text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('Prompt con espansioni: 99')
  })

  test('snapshot rovinato o ostile: ignorato, nessuna eccezione, nessun ripristino', async ($, on) => {
    mountWorld(on, MACROS, { store: { [KEY]: { v: 1, usage: { entries: 'no' } } } })
    const r = await $.classic.SessionStart({ source: 'resume' })
    expect(r).toEqual({})
    expect((await $.command.run(macroCall('stats'))).text).toContain('nessun ripristino')
  })

  test('chiave __proto__ in uno snapshot: resta una riga di dati, non inquina nulla', async ($, on) => {
    const evil = JSON.parse('{"v":1,"usage":{"entries":[{"key":"macro:__proto__","count":3,"lastAt":1}],"prompts":1,"skipped":0,"restoredFrom":"none","restoredAt":0},"sections":null,"savedAt":1}')
    mountWorld(on, MACROS, { store: { [KEY]: evil } })
    await $.classic.SessionStart({ source: 'resume' })
    expect((await $.command.run(macroCall('stats'))).text).toContain('!__proto__  x3')
    expect(({} as Record<string, unknown>).count).toBeUndefined()
  })

  test('senza snapshot: stato pulito', async ($, on) => {
    mountWorld(on, MACROS)
    await $.classic.SessionStart({ source: 'startup' })
    const text = (await $.command.run(macroCall('stats'))).text ?? ''
    expect(text).toContain('Prompt con espansioni: 0')
    expect(text).toContain('nessun ripristino')
  })

  test('session.start ripristina "startup" se lo stato e\' vuoto, e non lo ripete se e\' gia\' stato ripristinato', async ($, on) => {
    const h = mountWorld(on, MACROS, { store: seeded(3, 2) })
    await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })
    expect((await $.command.run(macroCall('stats'))).text).toContain('dopo startup')
    h.store.set(KEY, toSnapshot(usage(50, 40), sections, 1)) // un'altra sessione ha scritto nel frattempo
    await $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true }) // secondo avvio (es. dopo un reload)
    expect((await $.command.run(macroCall('stats'))).text).toContain('Prompt con espansioni: 3')
  })
})

describe('scrittura dello snapshot', () => {
  test('classic.PreCompact salva anche se non c\'e\' stato nulla da dire', async ($, on) => {
    const h = mountWorld(on, MACROS)
    expect([...h.store.keys()]).toEqual([])
    const r = await $.classic.PreCompact({ trigger: 'manual', custom_instructions: null })
    expect(r).toEqual({})
    expect([...h.store.keys()]).toEqual([KEY])
  })

  test('ogni prompt espanso aggiorna lo snapshot, e quello di un altro progetto non si tocca', async ($, on) => {
    const other = snapshotKeyFor('/work/other')
    const h = mountWorld(on, MACROS, { store: { [other]: toSnapshot(usage(1, 1), null, 1), unrelated: 'keep me' } })
    await $.prompt.submit(submitInput('!review'))
    expect(h.store.get('unrelated')).toBe('keep me')
    expect(h.store.has(other)).toBe(true)
    expect(h.store.has(KEY)).toBe(true)
  })

  test('gli snapshot di progetti vecchi si potano oltre il tetto, senza toccare le altre chiavi', async ($, on) => {
    const store: Record<string, unknown> = { unrelated: 'keep me' }
    for (let i = 0; i < 40; i++) store[snapshotKeyFor(`/old/proj${i}`)] = toSnapshot(usage(1, 1), null, 1)
    const h = mountWorld(on, MACROS, { store })
    await $.prompt.submit(submitInput('!review'))
    const snaps = [...h.store.keys()].filter(k => k.startsWith('snapshot:'))
    expect(snaps).toHaveLength(30)
    expect(snaps).toContain(KEY)
    expect(h.store.get('unrelated')).toBe('keep me')
  })

  test('la composizione del system prompt entra nello snapshot solo quando cambia', async ($, on) => {
    const h = mountWorld(on, { ...MACROS, 'CONVENTIONS.md': 'regole' })
    await $.prompt.compose(composeInput())
    const first = JSON.stringify(h.store.get(KEY))
    h.advance(60_000)
    await $.prompt.compose(composeInput()) // identica: nessuna nuova scrittura (l'orario `savedAt` non cambia)
    expect(JSON.stringify(h.store.get(KEY))).toBe(first)
    h.put('CONVENTIONS.md', 'regole nuove, piu\' lunghe')
    await $.prompt.compose(composeInput())
    expect(JSON.stringify(h.store.get(KEY))).not.toBe(first)
  })
})
