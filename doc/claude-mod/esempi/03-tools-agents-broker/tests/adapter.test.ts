// Attraverso il motore: registrazione, hook dei tool, dialoghi, tetti, comandi. Il motore vero
// (catena degli hook, `$.state`, validazione di plugin.json) e quello di `claude plugin test`;
// sotto i plugin c'e solo il motore finto di stubEngine().

import { expect, test } from 'claude-code/testing'
import { ASK } from '../hooks/core/policy'
import { answerDialogs, broker, idIn, startSession, stubAgentList, stubEngine, stubTurns, TOOL } from './helpers'

const NOTE = { text: 'Temporary workaround for the flaky payment test' }

test('session.start registers the tools with the chosen deferral, the reviewer agent and /broker', async ($, on) => {
  const { registered } = stubEngine(on)
  await startSession($)
  expect(registered.tools.map(tool => tool.name)).toEqual(['project_memory_save', 'project_memory_search', 'project_memory_list', 'project_memory_forget', 'checklist_add', 'checklist_check', 'checklist_list'])
  expect(Object.fromEntries(registered.tools.map(tool => [tool.name, tool.isDeferred]))).toEqual({
    project_memory_save: false,
    project_memory_search: false,
    project_memory_list: true,
    project_memory_forget: true,
    checklist_add: true,
    checklist_check: true,
    checklist_list: true,
  })
  for (const tool of registered.tools) {
    expect(tool.description.length).toBeLessThan(4096)
    expect(tool.schema).toMatchObject({ type: 'object', additionalProperties: false })
  }
  expect(registered.agents).toEqual([{ name: 'reviewer', tools: ['Read', 'Grep', 'Glob', 'mcp__tools-agents-broker__project_memory_search'], model: 'sonnet' }])
  expect(registered.commands).toEqual(['broker'])
  expect(await broker($, 'status')).toContain('Tool registrati: 7/7')
})

test('level=read registers only the three reading tools', { options: { level: 'read' } }, async ($, on) => {
  const { registered } = stubEngine(on)
  await startSession($)
  expect(registered.tools.map(tool => tool.name)).toEqual(['project_memory_search', 'project_memory_list', 'checklist_list'])
  const refused = await $.tool.call({ tool: `${TOOL}project_memory_save`, ...NOTE })
  expect(refused).toEqual({ deny: expect.stringContaining("set to 'read'") })
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'anything' })).toEqual({ result: expect.stringContaining('memory is empty') })
  expect(await broker($, 'status')).toContain('Tool registrati: 3/3')
})

test('level=off registers no tool, still offers /broker, and refuses any call that slips through', { options: { level: 'off' } }, async ($, on) => {
  const { registered } = stubEngine(on)
  await startSession($)
  expect(registered.tools).toHaveLength(0)
  expect(registered.commands).toEqual(['broker'])
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'x' })).toEqual({ deny: expect.stringContaining('switched off') })
  expect(await broker($, 'status')).toContain('Tool registrati: 0/0')
})

test('re-registration is idempotent: a second session.start (what a hot reload triggers) leaves the same state', async ($, on) => {
  const { registered } = stubEngine(on)
  await startSession($)
  await startSession($)
  expect(registered.tools).toHaveLength(14) // ogni registrazione sostituisce la precedente: il motore tiene un tool per nome
  expect(new Set(registered.tools.map(tool => tool.name)).size).toBe(7)
  expect(await broker($, 'status')).toContain('Tool registrati: 7/7')
})

test('every tool name is served by the broker: none falls through to "no hook answered"', async ($, on) => {
  stubEngine(on)
  await startSession($)
  const probes: Record<string, Record<string, unknown>> = {
    project_memory_save: NOTE,
    project_memory_search: { query: 'flaky' },
    project_memory_list: {},
    project_memory_forget: { id: 'nonexist' },
    checklist_add: { items: ['one item'] },
    checklist_check: { id: 'nonexist' },
    checklist_list: {},
  }
  for (const [name, input] of Object.entries(probes)) {
    const answer = await $.tool.call({ tool: `${TOOL}${name}`, ...input })
    expect(answer).toHaveProperty('result')
  }
})

test('save, search, list and forget round trip, with the dialog on the deletion and an audit trail', async ($, on) => {
  stubEngine(on)
  const dialogs = answerDialogs(on, [ASK.erase])
  await startSession($)
  const saved = await $.tool.call({ tool: `${TOOL}project_memory_save`, ...NOTE, kind: 'decision', tags: ['payments'] })
  const id = idIn(saved)
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'payment flaky' })).toEqual({ result: expect.stringContaining(`[${id}] decision`) })
  expect(await $.tool.call({ tool: `${TOOL}project_memory_list`, tag: 'payments' })).toEqual({ result: expect.stringContaining('Notes 1-1 of 1') })
  expect(dialogs.asked).toHaveLength(0) // salvare e leggere non chiedono nulla con confirm=destructive
  expect(await $.tool.call({ tool: `${TOOL}project_memory_forget`, id, reason: 'fixed upstream' })).toEqual({ result: expect.stringContaining(`Deleted [${id}]`) })
  expect(dialogs.asked).toHaveLength(1)
  expect(dialogs.asked[0]).toContain('fixed upstream')
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'payment flaky' })).toEqual({ result: expect.stringContaining('memory is empty') })
  const status = await broker($, 'status')
  expect(status).toContain('Audit (ultime 5 di 5)')
  expect(status).toContain('project_memory_forget id=')
  expect(status).toContain('schema v1')
})

test('declining the dialog, or leaving no one to answer it, keeps the note', async ($, on) => {
  stubEngine(on)
  const dialogs = answerDialogs(on, [ASK.keep, null])
  await startSession($)
  const id = idIn(await $.tool.call({ tool: `${TOOL}project_memory_save`, ...NOTE }))
  expect(await $.tool.call({ tool: `${TOOL}project_memory_forget`, id })).toEqual({ deny: expect.stringContaining('the user declined') })
  expect(await $.tool.call({ tool: `${TOOL}project_memory_forget`, id })).toEqual({ deny: expect.stringContaining('no one is available to confirm') })
  expect(dialogs.asked).toHaveLength(2)
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'flaky' })).toEqual({ result: expect.stringContaining(id) })
})

test('confirm=writes: the first write asks, "for this session" silences the rest, the status says so', { options: { confirm: 'writes' } }, async ($, on) => {
  stubEngine(on)
  const dialogs = answerDialogs(on, [ASK.grant])
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'first fact worth keeping' })
  await $.tool.call({ tool: `${TOOL}checklist_add`, items: ['second thing'] })
  expect(dialogs.asked).toHaveLength(1)
  expect(await broker($, 'status')).toContain('Permesso di sessione per le scritture: concesso')
})

test('headless: nothing to ask means actions needing confirmation are refused, and the status says why', async ($, on) => {
  stubEngine(on)
  answerDialogs(on, [null])
  await startSession($, false)
  const id = idIn(await $.tool.call({ tool: `${TOOL}project_memory_save`, ...NOTE }))
  expect(await $.tool.call({ tool: `${TOOL}project_memory_forget`, id })).toEqual({ deny: expect.stringContaining('no one is available to confirm') })
  expect(await broker($, 'status')).toContain('Sessione senza interfaccia')
})

test('the per-turn cap stops a runaway loop and the next turn starts clean', { options: { maxCallsPerTurn: 3 } }, async ($, on) => {
  stubEngine(on)
  stubTurns(on)
  await startSession($)
  await $.turn.start({ text: 'go', turnId: 't1' })
  const search = { tool: `${TOOL}project_memory_search`, query: 'loop' } as const
  expect(await $.tool.call(search)).toHaveProperty('result')
  expect(await $.tool.call(search)).toHaveProperty('result')
  expect(await $.tool.call(search)).toHaveProperty('result')
  expect(await $.tool.call(search)).toEqual({ deny: expect.stringContaining('call limit reached (3 per turn)') })
  expect(await broker($, 'status')).toContain('turno corrente: 4 / 0')
  await $.turn.start({ text: 'again', turnId: 't2' })
  expect(await $.tool.call(search)).toHaveProperty('result')
  expect(await broker($, 'status')).toContain('turno corrente: 1 / 0')
  // chiudere il turno principale azzera lo stesso (cintura e bretelle se turn.start non arriva)
  await $.turn.complete({ answer: 'done', durationMs: 5, isAborted: false, turnId: 't2', reason: 'answer' })
  expect(await broker($, 'status')).toContain('turno corrente: 0 / 0')
})

test('a hook that fails refuses the call (fail closed) instead of letting it through', async ($, on) => {
  const { control } = stubEngine(on, { flakyClock: true })
  await startSession($)
  // da qui l'orologio del motore rifiuta: serve() lancia e scatta il .catch del tool.call
  control.clockDown = true
  const out = await $.tool.call({ tool: `${TOOL}project_memory_save`, ...NOTE })
  expect(out).toEqual({ deny: expect.stringContaining('internal error, the call was refused') })
})

test('tool.check gives the same verdicts the real calls meet, so other plugins can ask without running anything', async ($, on) => {
  stubEngine(on)
  await startSession($)
  expect(await $.tool.check({ tool: `${TOOL}project_memory_search`, input: {} })).toMatchObject({ decision: 'allow' })
  expect(await $.tool.check({ tool: `${TOOL}project_memory_save`, input: {} })).toMatchObject({ decision: 'allow' })
  expect(await $.tool.check({ tool: `${TOOL}project_memory_forget`, input: {} })).toMatchObject({ decision: 'ask' })
})

test('tool.check denies what the level excludes', { options: { level: 'read' } }, async ($, on) => {
  stubEngine(on)
  await startSession($)
  expect(await $.tool.check({ tool: `${TOOL}checklist_add`, input: {} })).toMatchObject({ decision: 'deny', reason: expect.stringContaining("'read'") })
})

test('the reviewer is hidden from the model by default', async ($, on) => {
  stubEngine(on)
  await startSession($)
  const offer = { agent: 'tools-agents-broker:reviewer', description: 'x', source: 'plugin', provider: { plugin: 'tools-agents-broker', tier: 'user' } } as const
  expect(await $.agent.offer(offer)).toEqual({ isOffered: false })
})

test('reviewerOffer=model offers the reviewer to the model', { options: { reviewerOffer: 'model' } }, async ($, on) => {
  stubEngine(on)
  stubAgentList(on)
  await startSession($)
  const offer = { agent: 'tools-agents-broker:reviewer', description: 'x', source: 'plugin', provider: { plugin: 'tools-agents-broker', tier: 'user' } } as const
  expect(await $.agent.offer(offer)).toEqual({ isOffered: true })
  expect(await broker($, 'status')).toContain('offerto al modello: si')
})

test('/broker: help for unknown words, status by default, forget by id and "all" only with --yes (pinned notes survive)', async ($, on) => {
  stubEngine(on)
  await startSession($)
  expect(await broker($, 'frobnicate')).toContain("Comando sconosciuto: 'frobnicate'")
  expect(await broker($, '')).toContain('Livello: write')
  const keep = idIn(await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'pinned house rule number one', pinned: true }))
  const drop = idIn(await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'loose remark that can go' }))
  expect(await broker($, 'forget')).toContain('Uso:')
  expect(await broker($, 'forget not-an-id!')).toContain('non e un id di nota')
  expect(await broker($, 'forget all')).toContain('--yes')
  expect(await broker($, `forget ${drop}`)).toContain(`Cancellata [${drop}]`)
  expect(await broker($, `forget ${drop}`)).toContain('Nessuna nota')
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'another loose remark to remove' })
  expect(await broker($, 'forget all --yes')).toContain('Cancellate 1 note (le fissate sono rimaste)')
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'house rule' })).toEqual({ result: expect.stringContaining(keep) })
})

test('/broker export redacts, writes only relative .md/.txt paths, and reports what it did', async ($, on) => {
  stubEngine(on)
  const writes: { path: string; text: string }[] = []
  on('fs.write', (_$, e) => {
    writes.push({ path: e.path, text: e.text })
    return { value: undefined }
  })
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'Escalate to ops@example.com using password=correct-horse-staple' })
  const screen = await broker($, 'export')
  expect(screen).toContain('# Memoria di progetto')
  expect(screen).toContain('[REDACTED:email]')
  expect(screen).not.toContain('correct-horse-staple')
  expect(await broker($, 'export ../escape.md')).toContain("Export rifiutato: il percorso non puo contenere '..'")
  expect(await broker($, 'export C:\\temp\\x.md')).toContain('Export rifiutato')
  expect(writes).toHaveLength(0)
  expect(await broker($, 'export out/memory.md')).toContain('Esportate 1 note e 0 checklist (redatte) in out/memory.md')
  expect(writes).toHaveLength(1)
  expect(writes[0]?.path.replace(/\\/g, '/').endsWith('/out/memory.md')).toBe(true) // il motore risolve il percorso relativo sulla cartella di lavoro
  expect(writes[0]?.text).toContain('[REDACTED:email]')
})

test('/broker tools tells what the engine really lists, not only what was registered', async ($, on) => {
  stubEngine(on)
  on('tool.list', () => ({ value: [{ name: `${TOOL}project_memory_save`, description: 'd', mcp: true }, { name: `${TOOL}project_memory_search`, description: 'd', mcp: true }] }))
  await startSession($)
  const report = await broker($, 'tools')
  expect(report).toMatch(/project_memory_save\s+write\s+nel prompt\s+registrato\s+visto dal motore: si/)
  expect(report).toMatch(/project_memory_forget\s+destructive\s+ToolSearch\s+registrato\s+visto dal motore: no/)
})

test('a failing registration is recorded, not thrown, and retried at the next turn start', async ($, on) => {
  const { clock, control } = stubEngine(on)
  stubTurns(on)
  control.toolRegisterFailures = 2
  await startSession($)
  expect(await broker($, 'status')).toContain('Tool registrati: 5/7 · falliti: project_memory_save, project_memory_search')
  await $.turn.start({ text: 'too soon', turnId: 't1' })
  expect(await broker($, 'status')).toContain('Tool registrati: 5/7') // meno di 30 s: non si martella il motore
  await clock.advance(31_000)
  await $.turn.start({ text: 'retry', turnId: 't2' })
  expect(await broker($, 'status')).toContain('Tool registrati: 7/7')
})
