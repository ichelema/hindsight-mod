// Ledger (ring buffer, schema, migrazione, unione, JSONL), contatori, esiti ask,
// comandi e opzioni. Test puri (nessun `$`).

import { expect, test } from 'claude-code/testing'
import { parseCommand, splitArgs } from '../hooks/core/commands'
import { appendEntry, bumpCounters, emptyCounters, emptyLedger, filterEntries, LEDGER_SCHEMA, mergeEntries, migrateLedger, toJsonl } from '../hooks/core/ledger'
import type { EntryDraft } from '../hooks/core/ledger'
import { parseOptions } from '../hooks/core/options'
import { askRoute, parseAskAnswer, settle } from '../hooks/core/outcome'
import type { Decision } from '../hooks/core/engine'

const draft = (over: Partial<EntryDraft> = {}): EntryDraft => ({
  t: 1000, tool: 'Bash', via: null, decision: 'deny', would: 'deny', ask: null, rule: 'r1', matched: ['r1'], rewrote: [], mode: 'enforce',
  summary: 'rm -rf x', reason: 'no', evidence: 'ev', flags: [], ...over,
})

const decisionOf = (effect: 'allow' | 'deny' | 'ask'): Decision => ({
  effect, rule: 'r', ruleOrigin: 'builtin', ruleDescription: '', ruleReason: null, locked: false, matched: ['r'], evidence: '', changes: {}, rewrites: [], wouldRewrite: false, approved: false, flags: [], summary: '',
})

test('ledger: buffer circolare — tiene le ultime N voci, numera in modo continuo, minimo 20', () => {
  let ledger = emptyLedger()
  for (let i = 0; i < 30; i++) ledger = appendEntry(ledger, 'sessione-lunga', draft({ t: i }), 20).ledger
  expect(ledger.entries).toHaveLength(20)
  expect(ledger.seq).toBe(30)
  expect(ledger.entries[0]?.n).toBe(11)
  expect(ledger.entries[19]?.n).toBe(30)
  expect(ledger.entries[0]?.sid).toBe('sessione')
  // Un tetto piu' basso del minimo viene alzato a 20; uno alto e' rispettato.
  let small = emptyLedger()
  for (let i = 0; i < 25; i++) small = appendEntry(small, 's', draft(), 3).ledger
  expect(small.entries).toHaveLength(20)
  let big = emptyLedger()
  for (let i = 0; i < 40; i++) big = appendEntry(big, 's', draft(), 100).ledger
  expect(big.entries).toHaveLength(40)
  expect(big.schema).toBe(LEDGER_SCHEMA)
})

test('ledger: ogni testo e\' redatto e tagliato prima di entrare nel registro', () => {
  const { entry } = appendEntry(emptyLedger(), 'abcdefgh1234', draft({ summary: 'curl -u bob:hunter2 http://x', reason: 'a'.repeat(2000), evidence: 'x\ny', matched: Array.from({ length: 50 }, (_, i) => `r${i}`), flags: Array.from({ length: 20 }, () => 'f') }), 200)
  expect(entry.summary).toBe('curl -u bob:*** http://x')
  expect(entry.reason.length).toBeLessThanOrEqual(400)
  expect(entry.evidence).toBe('x ↵ y')
  expect(entry.matched).toHaveLength(12)
  expect(entry.flags).toHaveLength(8)
  expect(entry.sid).toBe('abcdefgh')
})

test('ledger: migrazione — schema 1, elenco nudo, schema corrente, piu\' nuovo, spazzatura', () => {
  // Schema 1 (record con t/tool/decision/rule/summary).
  const v1 = migrateLedger({ schema: 1, entries: [{ t: 5, tool: 'Bash', decision: 'deny', rule: 'old', summary: 'x' }, { t: 'rotto' }, 7] })
  expect(v1.from).toBe(1)
  expect(v1.dropped).toBe(2)
  expect(v1.ledger.schema).toBe(LEDGER_SCHEMA)
  expect(v1.ledger.entries).toHaveLength(1)
  expect(v1.ledger.entries[0]).toMatchObject({ sid: 'legacy', n: 1, rule: 'old', matched: ['old'], would: 'deny', mode: 'enforce', flags: ['migrated'] })
  // Elenco nudo (versione 0).
  const bare = migrateLedger([{ t: 1, tool: 'Write', decision: 'allow', summary: 'a' }])
  expect(bare.from).toBe(0)
  expect(bare.ledger.entries[0]?.decision).toBe('allow')
  // Corrente: nessuna migrazione, seq ricostruito dal massimo.
  const now = appendEntry(emptyLedger(), 'sid', draft(), 50).ledger
  const same = migrateLedger(JSON.parse(JSON.stringify(now)))
  expect(same.from).toBeNull()
  expect(same.ledger.entries).toHaveLength(1)
  expect(same.ledger.seq).toBe(1)
  // Piu' nuovo: non lo tocchiamo e lo diciamo.
  const future = migrateLedger({ schema: 99, entries: [{}] })
  expect(future.tooNew).toBe(true)
  expect(future.ledger.entries).toHaveLength(0)
  // Vuoto e spazzatura: mai eccezioni.
  expect(migrateLedger(undefined).ledger.entries).toEqual([])
  expect(migrateLedger(null).dropped).toBe(0)
  for (const junk of ['testo', 42, true, { schema: 'x' }, { schema: 2 }, { schema: 2, entries: 'no' }]) {
    const r = migrateLedger(junk)
    expect(r.ledger.entries).toEqual([])
    expect(r.dropped).toBe(1)
  }
  // Righe di schema 2 con campi sbagliati: la riga e' recuperata o scartata, mai fatale.
  const mixed = migrateLedger({ schema: 2, seq: 4, entries: [{ t: 1, tool: 'Bash', decision: 'deny', ask: 'boh', would: 'sempre', matched: [1, 'a'], flags: 'no' }, { t: 2, tool: 'X', decision: 'forse' }, null] })
  expect(mixed.ledger.entries).toHaveLength(1)
  expect(mixed.ledger.entries[0]).toMatchObject({ ask: null, would: 'deny', matched: ['a'], flags: [] })
  expect(mixed.dropped).toBe(2)
  expect(mixed.ledger.seq).toBe(4)
})

test('ledger: unione tra sessioni senza duplicati, in ordine di tempo, tenendo le piu\' recenti', () => {
  const mk = (sid: string, n: number, t: number) => appendEntry({ ...emptyLedger(), seq: n - 1 }, sid, draft({ t }), 200).entry
  const a = [mk('aaaa', 1, 10), mk('aaaa', 2, 30)]
  const b = [mk('bbbb', 1, 20), mk('aaaa', 2, 30)]
  const merged = mergeEntries(a, b, 200)
  expect(merged.map(e => `${e.sid}:${e.n}`)).toEqual(['aaaa:1', 'bbbb:1', 'aaaa:2'])
  const many = Array.from({ length: 60 }, (_, i) => mk('cccc', i + 1, i))
  expect(mergeEntries(many, [], 20)).toHaveLength(20)
  expect(mergeEntries(many, [], 20)[0]?.n).toBe(41)
})

test('ledger: filtri (deny/allow/ask/would/rewrite, tool, regola) ed esportazione JSON Lines', () => {
  const entries = [
    appendEntry(emptyLedger(), 's', draft({ tool: 'Bash', rule: 'a' }), 50).entry,
    appendEntry(emptyLedger(), 's', draft({ tool: 'Write', decision: 'allow', would: 'ask', ask: 'allowed', rule: 'b', matched: ['b'] }), 50).entry,
    appendEntry(emptyLedger(), 's', draft({ tool: 'Bash', decision: 'allow', would: 'deny', mode: 'audit', rule: 'c', matched: ['c'] }), 50).entry,
    appendEntry(emptyLedger(), 's', draft({ tool: 'Bash', decision: 'allow', would: 'allow', rule: null, matched: ['git-force-to-lease'], rewrote: ['x'] }), 50).entry,
  ]
  expect(filterEntries(entries, { kind: 'deny' })).toHaveLength(1)
  expect(filterEntries(entries, { kind: 'allow' })).toHaveLength(3)
  expect(filterEntries(entries, { kind: 'ask' })).toHaveLength(1)
  expect(filterEntries(entries, { kind: 'would' })).toHaveLength(1)
  expect(filterEntries(entries, { kind: 'rewrite' })).toHaveLength(1)
  expect(filterEntries(entries, { tool: 'bash' })).toHaveLength(3)
  expect(filterEntries(entries, { rule: 'git-force-to-lease' })).toHaveLength(1)
  expect(filterEntries(entries, { rule: 'a', tool: 'Write' })).toHaveLength(0)
  const jsonl = toJsonl(entries)
  const lines = jsonl.trimEnd().split('\n')
  expect(lines).toHaveLength(4)
  expect(jsonl.endsWith('\n')).toBe(true)
  for (const line of lines) expect(JSON.parse(line).schema === undefined && typeof JSON.parse(line).tool === 'string').toBe(true)
  // Round trip: cio' che si esporta si rilegge con la migrazione.
  expect(migrateLedger({ schema: 2, entries: lines.map(l => JSON.parse(l)) }).ledger.entries).toHaveLength(4)
  expect(toJsonl([])).toBe('')
})

test('contatori: contratto — ogni chiamata incrementa total e una sola tra allowed/denied', () => {
  let c = emptyCounters()
  c = bumpCounters(c, { final: 'allow', would: 'allow', ask: null, rewritten: false, logged: false, failClosed: false, mode: 'enforce' })
  c = bumpCounters(c, { final: 'deny', would: 'deny', ask: null, rewritten: false, logged: true, failClosed: false, mode: 'enforce' })
  c = bumpCounters(c, { final: 'allow', would: 'ask', ask: 'allowed', rewritten: true, logged: false, failClosed: false, mode: 'enforce' })
  c = bumpCounters(c, { final: 'deny', would: 'ask', ask: 'timeout', rewritten: false, logged: false, failClosed: false, mode: 'enforce' })
  c = bumpCounters(c, { final: 'deny', would: 'deny', ask: null, rewritten: false, logged: false, failClosed: true, mode: 'enforce' })
  c = bumpCounters(c, { final: 'allow', would: 'deny', ask: null, rewritten: false, logged: false, failClosed: false, mode: 'audit' })
  c = bumpCounters(c, { final: 'allow', would: 'ask', ask: null, rewritten: false, logged: false, failClosed: false, mode: 'audit' })
  expect(c).toEqual({ total: 7, allowed: 4, denied: 3, asked: 2, askAllowed: 1, askDenied: 1, rewritten: 1, logged: 1, wouldDeny: 1, wouldAsk: 1, failClosed: 1, errors: 0 })
  expect(c.allowed + c.denied).toBe(c.total)
})

test('outcome: ask senza un si esplicito e\' un deny (timeout, chiuso, abort, headless, altra mod, "Altro")', () => {
  expect(parseAskAnswer('Consenti una volta')).toBe('allowed')
  expect(parseAskAnswer('Consenti per la sessione')).toBe('allowed-session')
  for (const other of ['Nega', 'consenti una volta', 'Consenti una volta, grazie', 'si', '', undefined, null, 1, ['Consenti una volta']]) expect(parseAskAnswer(other)).toBe('denied')
  const ask = decisionOf('ask')
  for (const ask_ of ['denied', 'timeout', 'closed', 'aborted', 'headless', 'unsupported'] as const) {
    const s = settle({ decision: ask, mode: 'enforce', ask: ask_ })
    expect(s.final).toBe('deny')
    expect(s.applyChanges).toBe(false)
  }
  expect(settle({ decision: ask, mode: 'enforce', ask: null }).final).toBe('deny') // nessuna risposta registrata
  const once = settle({ decision: ask, mode: 'enforce', ask: 'allowed' })
  expect(once).toMatchObject({ final: 'allow', rememberApproval: false, applyChanges: true })
  expect(settle({ decision: ask, mode: 'enforce', ask: 'allowed-session' }).rememberApproval).toBe(true)
  expect(settle({ decision: ask, mode: 'enforce', ask: 'headless-allowed' }).final).toBe('allow')
})

test('outcome: audit non blocca mai e non riscrive; deny resta deny; allow resta allow', () => {
  for (const effect of ['allow', 'deny', 'ask'] as const) {
    const s = settle({ decision: decisionOf(effect), mode: 'audit', ask: null })
    expect(s).toMatchObject({ final: 'allow', would: effect, ask: null, applyChanges: false })
  }
  expect(settle({ decision: decisionOf('deny'), mode: 'enforce', ask: null }).final).toBe('deny')
  expect(settle({ decision: decisionOf('allow'), mode: 'enforce', ask: null })).toMatchObject({ final: 'allow', applyChanges: true })
  expect(askRoute({ source: 'tool', isInteractive: true, headlessPolicy: 'deny' })).toBe('dialog')
  expect(askRoute({ source: 'tool', isInteractive: false, headlessPolicy: 'deny' })).toBe('headless')
  expect(askRoute({ source: 'tool', isInteractive: false, headlessPolicy: 'allow' })).toBe('headless-allowed')
  expect(askRoute({ source: 'op', isInteractive: true, headlessPolicy: 'allow' })).toBe('unsupported')
})

test('comandi /policy: sottocomandi, alias italiani, filtri, virgolette Windows, errori', () => {
  expect(parseCommand('')).toEqual({ kind: 'status' })
  expect(parseCommand('STATO')).toEqual({ kind: 'status' })
  expect(parseCommand('rules sudo-ask')).toEqual({ kind: 'rules', filter: 'sudo-ask' })
  expect(parseCommand('why')).toEqual({ kind: 'why', n: null })
  expect(parseCommand('why #12')).toEqual({ kind: 'why', n: 12 })
  expect(parseCommand('why zero')).toMatchObject({ kind: 'help' })
  expect(parseCommand('why 0')).toMatchObject({ kind: 'help' })
  expect(parseCommand('audit 500 deny tool=Bash rule=x')).toEqual({ kind: 'audit', limit: 100, filter: { kind: 'deny', tool: 'Bash', rule: 'x' } })
  expect(parseCommand('audit')).toMatchObject({ kind: 'audit', limit: 15 })
  expect(parseCommand('audit boh')).toMatchObject({ kind: 'help' })
  expect(parseCommand('export "C:\\Mie cartelle\\audit.jsonl"')).toEqual({ kind: 'export', path: 'C:\\Mie cartelle\\audit.jsonl' })
  expect(parseCommand('export')).toEqual({ kind: 'export', path: null })
  expect(parseCommand('ricarica')).toEqual({ kind: 'reload' })
  expect(parseCommand('?')).toEqual({ kind: 'help', error: null })
  const bad = parseCommand('distruggi tutto')
  expect(bad).toMatchObject({ kind: 'help' })
  expect(parseCommand(undefined as unknown as string)).toEqual({ kind: 'status' })
  expect(parseCommand('why ' + '9'.repeat(5000))).toMatchObject({ kind: 'help' })
  expect(splitArgs(`a "b c" 'd e' f`)).toEqual(['a', 'b c', 'd e', 'f'])
})

test('opzioni: valori fuori campo diventano il lato prudente, con un avviso', () => {
  const d = parseOptions({})
  expect(d.config).toMatchObject({ mode: 'enforce', askTimeoutSeconds: 60, ledgerSize: 200, headlessPolicy: 'deny', statusLine: true, toasts: true, rulesFile: null, extraRoots: [] })
  expect(d.warnings).toEqual([])
  const odd = parseOptions({ mode: 'distruggi', askTimeoutSeconds: 1, ledgerSize: 99999, headlessPolicy: 'si', rulesFile: '  ', extraRoots: 'C:\\a; D:\\b', statusLine: false })
  expect(odd.config).toMatchObject({ mode: 'enforce', askTimeoutSeconds: 5, ledgerSize: 2000, headlessPolicy: 'deny', rulesFile: null, extraRoots: ['C:\\a', 'D:\\b'], statusLine: false })
  expect(odd.warnings.length).toBe(3)
  expect(parseOptions({ mode: 'audit', headlessPolicy: 'allow', askTimeoutSeconds: 'abc' }).config).toMatchObject({ mode: 'audit', headlessPolicy: 'allow', askTimeoutSeconds: 60 })
  expect(parseOptions({ extraRoots: Array.from({ length: 40 }, (_, i) => `/r${i}`) }).config.extraRoots).toHaveLength(16)
})
