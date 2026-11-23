// Pura: il modello e un chiamante non fidato, quindi ogni campo si controlla.

import { expect, test } from 'claude-code/testing'
import { LIMITS } from '../hooks/core/config'
import { TOOLS, toolIdOf } from '../hooks/core/specs'
import { argumentsOf, parseArgs, previewOf } from '../hooks/core/validate'

test('save: defaults, normalization and de-duplicated tags', () => {
  const out = parseArgs('project_memory_save', { text: '  Use pnpm​,\r\nnot npm.  ', tags: ['tooling', 'tooling', 'ci'] })
  expect(out).toEqual({ ok: true, parsed: { tool: 'project_memory_save', args: { text: 'Use pnpm,\nnot npm.', kind: 'note', tags: ['tooling', 'ci'], pinned: false } } })
})

test('unknown fields, wrong types and bad enums are refused with a message the model can act on', () => {
  const errors = [
    parseArgs('project_memory_save', { text: 'valid text', extra: 1 }),
    parseArgs('project_memory_save', { text: 42 }),
    parseArgs('project_memory_save', { text: 'valid text', kind: 'secret-plan' }),
    parseArgs('project_memory_save', { text: 'valid text', pinned: 'yes' }),
    parseArgs('project_memory_save', { text: 'valid text', tags: ['Bad Tag'] }),
    parseArgs('project_memory_save', { text: 'valid text', tags: Array.from({ length: 7 }, (_, i) => `t${i}`) }),
    parseArgs('project_memory_save', { text: 'ab' }),
    parseArgs('project_memory_save', null),
    parseArgs('project_memory_save', ['text']),
  ]
  for (const error of errors) expect(error.ok).toBe(false)
  expect(errors[0]).toEqual({ ok: false, error: expect.stringContaining("unexpected field 'extra'") })
  expect(errors[2]).toEqual({ ok: false, error: expect.stringContaining('one of: fact, decision') })
})

test('numeric ranges are strict integers, ids and tags cannot carry path or control characters', () => {
  expect(parseArgs('project_memory_search', { query: 'x', limit: 11 }).ok).toBe(false)
  expect(parseArgs('project_memory_search', { query: 'x', limit: 2.5 }).ok).toBe(false)
  expect(parseArgs('project_memory_search', { query: 'x', limit: '3' }).ok).toBe(false)
  expect(parseArgs('project_memory_search', { query: 'x', limit: 3 })).toMatchObject({ ok: true })
  expect(parseArgs('project_memory_forget', { id: '../etc' }).ok).toBe(false)
  expect(parseArgs('project_memory_forget', { id: 'ab' }).ok).toBe(false)
  expect(parseArgs('project_memory_forget', { id: '0t7tfbw' })).toMatchObject({ ok: true })
  expect(parseArgs('checklist_check', { id: 'abcd1', list: 'a/b' }).ok).toBe(false)
  expect(parseArgs('project_memory_list', { offset: -1 }).ok).toBe(false)
})

test('size limits: characters, encoded bytes and total payload', () => {
  expect(parseArgs('project_memory_save', { text: 'a'.repeat(LIMITS.noteChars + 1) }).ok).toBe(false)
  expect(parseArgs('project_memory_save', { text: 'a'.repeat(LIMITS.noteChars) }).ok).toBe(true)
  // 2000 virgolette stanno nei caratteri ma pesano 4000 byte da JSON: rifiutate per peso
  const heavy = parseArgs('project_memory_save', { text: '"'.repeat(LIMITS.noteChars) })
  expect(heavy).toEqual({ ok: false, error: expect.stringContaining('too heavy once encoded') })
  expect(parseArgs('checklist_add', { items: Array.from({ length: 11 }, (_, i) => `item ${i}`) }).ok).toBe(false)
  const wide = parseArgs('project_memory_save', { text: 'valid text', tags: [], pinned: false, ...Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`f${i}`, 'x'.repeat(60)])) })
  expect(wide.ok).toBe(false)
})

test('a cyclic or non-JSON input is refused instead of crashing the hook', () => {
  const loop: Record<string, unknown> = { text: 'valid text' }
  loop.self = loop
  expect(parseArgs('project_memory_save', loop)).toEqual({ ok: false, error: 'the input is not plain JSON data' })
})

test('argumentsOf drops the fields the engine adds, and every tool has a matching schema property set', () => {
  expect(argumentsOf({ tool: 'mcp__x__y', tool_use_id: 't1', agentId: 'a1', requestMeta: {}, query: 'q', limit: 2 })).toEqual({ query: 'q', limit: 2 })
  // `consent` e un campo riservato del motore (ToolCallReserved): non e un argomento del modello e non deve far rifiutare la chiamata.
  expect(argumentsOf({ tool: 'mcp__x__y', consent: 'ok', query: 'q' })).toEqual({ query: 'q' })
  // Lo schema promesso al modello e il parser dicono le stesse proprieta.
  for (const tool of TOOLS) {
    const properties = Object.keys((tool.inputSchema.properties ?? {}) as Record<string, unknown>)
    const probe = Object.fromEntries(properties.map(name => [name, null]))
    const out = parseArgs(tool.id, { ...probe, __unknown__: 1 })
    if (out.ok) throw new Error('an unknown field must be refused')
    const allowed = /allowed: (.*)$/.exec(out.error)?.[1]?.split(', ').sort()
    expect(allowed).toEqual([...properties].sort())
  }
  expect(toolIdOf('mcp__tools-agents-broker__checklist_add')).toBe('checklist_add')
  expect(toolIdOf('mcp__other__checklist_add')).toBeUndefined()
})

test('previewOf gives one short line and never the whole content', () => {
  const parsed = parseArgs('project_memory_save', { text: `${'long '.repeat(80)}tail` })
  if (!parsed.ok) throw new Error('should parse')
  const preview = previewOf(parsed.parsed)
  expect(preview.length).toBeLessThanOrEqual(80)
  expect(preview).not.toContain('\n')
})
