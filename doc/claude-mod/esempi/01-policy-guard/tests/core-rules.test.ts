// Regole JSON: lettura, validazione "tutto o niente", regex sicure, wildcard degli
// strumenti MCP e composizione con le regole incorporate. Test puri (nessun `$`).

import { expect, test } from 'claude-code/testing'
import { buildContext, buildRuleSet, makeCall } from '../hooks/core/context'
import { evaluate } from '../hooks/core/engine'
import { compileRulesDoc, compileSafeRegex, parseRulesText, testSafeRegex } from '../hooks/core/rules'
import type { EvalContext } from '../hooks/core/types'
import { EXAMPLE_RULES_TEXT } from './example-rules'

const CTX: EvalContext = buildContext({ root: '/home/u/proj', cwd: '/home/u/proj', home: '/home/u', extraRoots: [], tempDirs: ['/tmp'], pluginRoot: '/plug', rulesFile: null })

const decide = (text: string | null, tool: string, input: Record<string, unknown>) => {
  const built = buildRuleSet(text)
  return { built, decision: evaluate(makeCall('tool', tool, input), CTX, built.set, { approvals: [], rewrite: true }) }
}

test('regole: parsing tollerante (BOM, CRLF) e mai un\'eccezione su file corrotti', () => {
  const ok = parseRulesText('﻿{\r\n "rules": []\r\n}\r\n')
  expect(ok.ok).toBe(true)
  for (const bad of ['', '   ', '{ "rules": [', 'non json', '[1,', '{"a":}']) {
    const r = parseRulesText(bad)
    expect(r.ok).toBe(false)
  }
  expect(parseRulesText('x'.repeat(1_000_001)).ok).toBe(false)
  expect(parseRulesText(42 as unknown as string).ok).toBe(false)
})

test('regole: file corrotto => restano le regole incorporate, con l\'errore nel risultato', () => {
  const built = buildRuleSet('{ "rules": [ {')
  expect(built.source).toBe('defaults')
  expect(built.errors[0]).toMatch(/JSON non valido/)
  // Le difese incorporate funzionano comunque.
  expect(decide('{ "rules": [ {', 'Bash', { command: 'rm -rf /' }).decision.effect).toBe('deny')
})

test('regole: un refuso in "when" rifiuta l\'intero file (non rende la regola valida per tutto)', () => {
  const typo = JSON.stringify({ rules: [{ id: 'x', effect: 'deny', when: { command: ['rm-rf'] } }] })
  const built = buildRuleSet(typo)
  expect(built.source).toBe('defaults')
  expect(built.errors.join(' ')).toMatch(/chiavi sconosciute "command"/)
  // E infatti `ls` continua a passare: la regola con il refuso NON e' attiva.
  expect(decide(typo, 'Bash', { command: 'ls' }).decision.effect).toBe('allow')
})

test('regole: errori di forma (effect, id, duplicati, id riservati, rewrite)', () => {
  const errs = (rules: unknown[], extra: Record<string, unknown> = {}): string => compileRulesDoc({ rules, ...extra }, 'file', new Set(['self-protect'])).problems.errors.join(' | ')
  expect(errs([{ id: 'a', effect: 'boh' }])).toMatch(/effect deve essere/)
  expect(errs([{ effect: 'deny' }])).toMatch(/id mancante/)
  expect(errs([{ id: 'a b', effect: 'deny' }])).toMatch(/id mancante o non valido/)
  expect(errs([{ id: 'a', effect: 'deny' }, { id: 'a', effect: 'allow' }])).toMatch(/id duplicato/)
  expect(errs([{ id: 'self-protect', effect: 'allow' }])).toMatch(/riservato/)
  expect(errs([{ id: 'r', effect: 'rewrite' }])).toMatch(/richiede il campo rewrite/)
  expect(errs([{ id: 'r', effect: 'deny', rewrite: { kind: 'clamp-arg' } }])).toMatch(/ammesso solo con effect/)
  expect(errs([{ id: 'r', effect: 'rewrite', rewrite: { kind: 'clamp-arg', field: 'timeout', max: -1 } }])).toMatch(/numero positivo/)
  expect(errs([{ id: 'r', effect: 'rewrite', rewrite: { kind: 'format-disco' } }])).toMatch(/kind/)
  expect(errs([{ id: 'a', effect: 'deny', when: { commands: ['non-esiste'] } }])).toMatch(/classi sconosciute/)
  expect(errs([{ id: 'a', effect: 'deny', when: { paths: { classes: ['segreto'] } } }])).toMatch(/classi sconosciute/)
  expect(errs([{ id: 'a', effect: 'deny', when: { paths: { scope: 'ovunque' } } }])).toMatch(/scope/)
  expect(errs([{ id: 'a', effect: 'deny', when: { args: { f: {} } } }])).toMatch(/almeno uno/)
  expect(errs([], { version: 2 })).toMatch(/version 2 non supportata/)
  expect(errs([], { unmatched: 'forse' })).toMatch(/unmatched/)
  expect(errs(['stringa', 7, null])).toMatch(/serve un oggetto/)
  expect(compileRulesDoc([], 'file').problems.errors[0]).toMatch(/radice/)
  expect(compileRulesDoc({ rules: 'no' }, 'file').problems.errors[0]).toMatch(/atteso un elenco/)
})

test('regole: regex invalide o pericolose sono rifiutate con un messaggio, mai eccezioni', () => {
  for (const [spec, expected] of [
    ['(', /non valida/],
    ['', /vuota/],
    ['(a+)+$', /annidati/],
    ['(.*)*x', /annidati/],
    ['(a)\\1', /indietro/],
    ['x'.repeat(301), /oltre 300/],
    [{ pattern: 'a', flags: 'g' }, /flag non ammessi/],
    [{ pattern: 5 }, /stringa/],
    [42, /stringa/],
  ] as const) {
    const r = compileSafeRegex(spec)
    expect(typeof r).toBe('string')
    expect(String(r)).toMatch(expected)
  }
  const good = compileSafeRegex({ pattern: 'Force', flags: 'i' })
  expect(typeof good).toBe('object')
  if (typeof good === 'object') expect(testSafeRegex(good, 'git push --FORCE')).toBe(true)
  // Una regex invalida dentro il file rifiuta il file e lo dice.
  const built = buildRuleSet(JSON.stringify({ rules: [{ id: 'r', effect: 'deny', when: { commandRegex: '(' } }] }))
  expect(built.source).toBe('defaults')
  expect(built.errors.join(' ')).toMatch(/commandRegex/)
})

test('regole: la regex vede solo i primi caratteri di un testo enorme (argine al ReDoS)', () => {
  const r = compileSafeRegex('FINE$')
  if (typeof r === 'string') throw new Error(r)
  expect(testSafeRegex(r, 'a'.repeat(100) + 'FINE')).toBe(true)
  expect(testSafeRegex(r, 'a'.repeat(50_000) + 'FINE')).toBe(false)
})

test('regole: wildcard sugli strumenti, anche MCP (ancorati, maiuscole significative)', () => {
  const file = JSON.stringify({
    rules: [
      { id: 'gh-write', effect: 'deny', reason: 'no scritture su GitHub', when: { tools: ['mcp__github__create_*', 'mcp__github__merge_*'] } },
      { id: 'any-mcp-log', effect: 'log', when: { tools: 'mcp__*' } },
      { id: 'one-char', effect: 'deny', when: { tools: 'Rea?' } },
    ],
  })
  expect(decide(file, 'mcp__github__create_issue', {}).decision.rule).toBe('gh-write')
  expect(decide(file, 'mcp__github__merge_pull_request', {}).decision.effect).toBe('deny')
  const read = decide(file, 'mcp__github__get_issue', {}).decision
  expect(read.effect).toBe('allow')
  expect(read.matched).toEqual(['any-mcp-log'])
  expect(decide(file, 'mcp__slack__post', {}).decision.matched).toEqual(['any-mcp-log'])
  // Ancorato: "Read" non e' coperto da "mcp__*" ne' "xmcp__x" da "mcp__*"; "?" e' un solo carattere.
  expect(decide(file, 'xmcp__x', {}).decision.matched).toEqual([])
  expect(decide(file, 'Read', {}).decision.effect).toBe('deny')
  expect(decide(file, 'Reader', {}).decision.effect).toBe('allow')
  expect(decide(file, 'read', {}).decision.effect).toBe('allow')
  // I caratteri speciali di regex nel nome sono letterali.
  const dot = JSON.stringify({ rules: [{ id: 'd', effect: 'deny', when: { tools: 'fs.write' } }] })
  expect(evaluate(makeCall('op', 'fs.write', {}), CTX, buildRuleSet(dot).set, { approvals: [], rewrite: true }).effect).toBe('deny')
  expect(evaluate(makeCall('op', 'fsXwrite', {}), CTX, buildRuleSet(dot).set, { approvals: [], rewrite: true }).effect).toBe('allow')
})

test('regole: composizione — le locked non si battono, "enabled:false" spegne, lo stesso id sostituisce, defaults:off', () => {
  // Un allow del file non scavalca una regola bloccata incorporata.
  const allowAll = JSON.stringify({ rules: [{ id: 'allow-all', effect: 'allow' }] })
  expect(decide(allowAll, 'Bash', { command: 'rm -rf /' }).decision.effect).toBe('deny')
  // ...ma batte una regola ordinaria (qui: sudo chiederebbe conferma).
  expect(decide(null, 'Bash', { command: 'sudo ls' }).decision.effect).toBe('ask')
  expect(decide(allowAll, 'Bash', { command: 'sudo ls' }).decision.effect).toBe('allow')
  // Stesso id di una incorporata non bloccata: la sostituisce.
  const replace = JSON.stringify({ rules: [{ id: 'sudo-ask', effect: 'deny', when: { commands: ['sudo'] } }] })
  expect(decide(replace, 'Bash', { command: 'sudo ls' }).decision.effect).toBe('deny')
  // enabled:false: la regola non esiste.
  const off = JSON.stringify({ rules: [{ id: 'nope', effect: 'deny', enabled: false, when: { tools: 'Bash' } }] })
  expect(decide(off, 'Bash', { command: 'ls' }).decision.effect).toBe('allow')
  // defaults:off lascia solo le bloccate.
  const bare = JSON.stringify({ defaults: 'off', rules: [] })
  expect(decide(bare, 'Bash', { command: 'sudo ls' }).decision.effect).toBe('allow')
  expect(decide(bare, 'Bash', { command: 'rm -rf /' }).decision.effect).toBe('deny')
  expect(buildRuleSet(bare).warnings.join(' ')).toMatch(/defaults "off"/)
  // locked con allow: avviso e ignorato.
  expect(compileRulesDoc({ rules: [{ id: 'l', effect: 'allow', locked: true, when: { tools: 'x' } }] }, 'file').problems.warnings.join(' ')).toMatch(/locked ha senso/)
  // Regola senza condizioni: avviso.
  expect(compileRulesDoc({ rules: [{ id: 'tutto', effect: 'deny' }] }, 'file').problems.warnings.join(' ')).toMatch(/nessuna condizione/)
})

test('regole: troppe regole, liste vuote o enormi sono errori', () => {
  const many = Array.from({ length: 501 }, (_, i) => ({ id: `r${i}`, effect: 'log', when: { tools: 'X' } }))
  expect(compileRulesDoc({ rules: many }, 'file').problems.errors[0]).toMatch(/oltre 500/)
  expect(compileRulesDoc({ rules: [{ id: 'a', effect: 'deny', when: { tools: [] } }] }, 'file').problems.errors.join()).toMatch(/da 1 a 200/)
  expect(compileRulesDoc({ rules: [{ id: 'a', effect: 'deny', when: { tools: [1] } }] }, 'file').problems.errors.join()).toMatch(/non validi/)
})

test('regole: rules/example.json e\' valido, senza avvisi, e fa quello che dice', () => {
  const text = EXAMPLE_RULES_TEXT
  const built = buildRuleSet(text)
  expect(built.errors).toEqual([])
  expect(built.source).toBe('file')
  expect(built.warnings).toEqual([])
  const ask = decide(text, 'mcp__github__create_issue', {}).decision
  expect(ask.effect).toBe('ask')
  expect(decide(text, 'mcp__other__x', {}).decision.rule).toBe('mcp-unknown-deny')
  expect(decide(text, 'Bash', { command: 'make deploy to production' }).decision.rule).toBe('no-prod-deploy')
  expect(decide(text, 'Edit', { file_path: '/home/u/proj/package-lock.json' }).decision.rule).toBe('edit-lockfile-ask')
  expect(decide(text, 'Read', { file_path: '/home/u/proj/.env.local' }).decision.matched).toContain('read-env-log')
  const clamp = decide(text, 'Bash', { command: 'ls', timeout: 900000 }).decision
  expect(clamp.changes).toEqual({ timeout: 120000 })
})
