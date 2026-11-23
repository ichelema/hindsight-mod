// Attraverso il motore: i mestieri "con modello" (reviewer, riassunti, etichette). Il modello vero non
// c'e: sotto i plugin rispondono gli stub di questi test, con ritardi pilotati dall'orologio finto.

import { expect, test } from 'claude-code/testing'
import type { On } from 'claude-code'
import { broker, idIn, ours, startSession, stubAgentList, stubEngine, stubTurns, TOOL } from './helpers'

const NOW = 1_760_000_000_000
const usage = { input_tokens: 120, output_tokens: 40, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 }
const REVIEWER = 'tools-agents-broker:reviewer'
const fakeKey = `sk-ant-${'Pq7Rs2'.repeat(6)}`
const turnEnd = (agentId: string, answer: string, reason: 'answer' | 'error' = 'answer') => ({ answer, durationMs: 1200, isAborted: false, turnId: `sub-${agentId}`, reason, agentId }) as const

type SpawnLog = { prompt: string; subagentType: string; description: string }

/**
 * agent.spawn finto. Il kit consegna lo spawn di un plugin con l'ortografia del tool Agent
 * (`subagent_type`) e NON restituisce l'agentId al plugin: quel dato lo da solo il motore vero.
 * Per questo il broker associa la risposta al lavoro per adozione, verificata con agent.list.
 */
function stubSpawn(on: On, options: { deny?: string } = {}): SpawnLog[] {
  const log: SpawnLog[] = []
  on('agent.spawn', (_$, e) => {
    const input = e as unknown as Record<string, unknown>
    log.push({ prompt: e.prompt, subagentType: String(input.subagent_type ?? e.subagentType), description: e.description })
    return options.deny !== undefined ? { deny: options.deny } : { model: 'sonnet' }
  })
  return log
}

test('/broker spawn starts the reviewer in the background; its turn.complete becomes a review note and a toast', async ($, on) => {
  const { registered } = stubEngine(on)
  stubTurns(on)
  const spawns = stubSpawn(on)
  const agents = stubAgentList(on)
  await startSession($)
  const started = await broker($, `spawn check the uncommitted changes in src/, the deploy key is ${fakeKey}`)
  expect(started).toContain('Reviewer avviato in background')
  expect(spawns).toHaveLength(1)
  expect(spawns[0]).toMatchObject({ subagentType: REVIEWER, description: 'broker review' })
  expect(spawns[0]?.prompt).toContain('check the uncommitted changes in src/')
  expect(spawns[0]?.prompt).not.toContain(fakeKey) // il compito che parte e redatto
  expect(await broker($, 'status')).toMatch(/\w+ starting\s+check the uncommitted changes/)

  agents.push(ours('ag-1'))
  await $.turn.complete(turnEnd('ag-1', 'Verdict: two issues.\nhigh | src/a.ts:10 | missing await | add await'))
  expect(registered.toasts).toEqual([expect.stringMatching(/^Reviewer \w+ finito: nota \[\w+\]$/)])
  const found = await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'missing await', kind: 'review' })
  expect(found).toEqual({ result: expect.stringContaining('missing await') })
  expect(await broker($, 'status')).toMatch(/\w+ done\s+check the uncommitted changes/)
  // un secondo turn.complete dello stesso agente (un nuovo turno del suo ciclo) non rifa nulla
  await $.turn.complete(turnEnd('ag-1', 'Verdict: two issues, again, in another turn'))
  expect(registered.toasts).toHaveLength(1)
})

test('turn.complete of agents the broker did not start is ignored, and so is the main thread', async ($, on) => {
  const { registered } = stubEngine(on)
  stubTurns(on)
  stubSpawn(on)
  const agents = stubAgentList(on)
  agents.push({ id: 'someone-else', description: 'model task', type: 'general-purpose', status: 'completed' })
  await startSession($)
  await broker($, 'spawn review the build scripts please')
  await $.turn.complete(turnEnd('someone-else', 'I am another subagent with an unrelated answer'))
  await $.turn.complete({ answer: 'main thread answer', durationMs: 5, isAborted: false, turnId: 'main-1', reason: 'answer' })
  expect(registered.toasts).toHaveLength(0)
  expect(await $.tool.call({ tool: `${TOOL}project_memory_search`, query: 'unrelated answer' })).toEqual({ result: expect.stringContaining('memory is empty') })
  expect(await broker($, 'status')).toMatch(/\w+ starting\s+review the build scripts/) // il lavoro resta in attesa del SUO subagent
})

test('a reviewer that ends without an answer fails its job and saves nothing', async ($, on) => {
  const { registered } = stubEngine(on)
  stubTurns(on)
  stubSpawn(on)
  stubAgentList(on).push(ours('ag-1'))
  await startSession($)
  await broker($, 'spawn review the migration scripts')
  await $.turn.complete(turnEnd('ag-1', '', 'error'))
  expect(registered.toasts).toEqual([expect.stringContaining('terminato senza risposta (error)')])
  expect(await broker($, 'status')).toMatch(/\w+ failed\s+review the migration scripts/)
  expect(await $.tool.call({ tool: `${TOOL}project_memory_list` })).toEqual({ result: expect.stringContaining('No notes to show') })
})

test('a spawn refused by another plugin fails the job cleanly and says who said no', async ($, on) => {
  stubEngine(on)
  stubSpawn(on, { deny: 'policy-guard: subagents are disabled here' })
  await startSession($)
  const out = await broker($, 'spawn review the whole repository')
  expect(out).toContain('Avvio rifiutato da un altro plugin: policy-guard: subagents are disabled here')
  expect(await broker($, 'status')).toMatch(/\w+ failed\s+review the whole repository/)
  expect(await broker($, 'spawn no')).toContain('Uso: /broker spawn')
})

test('maxReviewers caps concurrent jobs; finishing one frees the slot; the offer to the model follows the same cap', { options: { maxReviewers: 1, reviewerOffer: 'model' } }, async ($, on) => {
  stubEngine(on)
  stubTurns(on)
  stubSpawn(on)
  const agents = stubAgentList(on)
  await startSession($)
  const offer = { agent: REVIEWER, description: 'x', source: 'plugin', provider: { plugin: 'tools-agents-broker', tier: 'user' } } as const
  expect(await $.agent.offer(offer)).toEqual({ isOffered: true })
  await broker($, 'spawn first review request')
  expect(await broker($, 'spawn second review request')).toContain('Ci sono gia 1 reviewer attivi (massimo 1)')
  expect(await $.agent.offer(offer)).toEqual({ isOffered: false })
  agents.push(ours('ag-1'))
  await $.turn.complete(turnEnd('ag-1', 'Verdict: nothing found. Checked src/ and tests/.'))
  expect(await $.agent.offer(offer)).toEqual({ isOffered: true })
  expect(await broker($, 'spawn second review request')).toContain('Reviewer avviato')
})

test('the cap also counts reviewers the model started, which only the engine can see', { options: { maxReviewers: 1, reviewerOffer: 'model' } }, async ($, on) => {
  stubEngine(on)
  stubSpawn(on)
  const agents = stubAgentList(on)
  await startSession($)
  const offer = { agent: REVIEWER, description: 'x', source: 'plugin', provider: { plugin: 'tools-agents-broker', tier: 'user' } } as const
  expect(await $.agent.offer(offer)).toEqual({ isOffered: true })
  agents.push({ id: 'ag-by-model', description: 'review', type: REVIEWER, status: 'running' })
  expect(await $.agent.offer(offer)).toEqual({ isOffered: false })
  expect(await broker($, 'spawn one more review')).toContain('Ci sono gia 1 reviewer attivi (massimo 1)')
  agents[0] = { id: 'ag-by-model', description: 'review', type: REVIEWER, status: 'completed' }
  expect(await $.agent.offer(offer)).toEqual({ isOffered: true })
})

test('a completion that beats the spawn answer is adopted too, and the late answer does not reopen the job', async ($, on) => {
  const { registered, clock } = stubEngine(on)
  stubTurns(on)
  on('agent.spawn', async () => {
    await clock.sleep(1000) // spawn risolve tardi: nel frattempo il subagent ha gia finito
    return { model: 'sonnet' }
  })
  stubAgentList(on).push(ours('ag-fast'))
  await startSession($)
  const pending = broker($, 'spawn a very quick review')
  await clock.settle()
  await $.turn.complete(turnEnd('ag-fast', 'Verdict: clean. Looked at the whole diff.'))
  await clock.advance(1000)
  expect(await pending).toContain('Reviewer avviato')
  expect(registered.toasts).toEqual([expect.stringContaining('finito: nota')])
  expect(await broker($, 'status')).toMatch(/\w+ done\s+a very quick review/)
})

test('adoption is refused when the engine says the agent was not started by this plugin as a reviewer', async ($, on) => {
  const { registered } = stubEngine(on)
  stubTurns(on)
  stubSpawn(on)
  const agents = stubAgentList(on)
  // stesso tipo ma lanciato dal modello (nessun spawnedBy), e un altro tipo lanciato da un altro plugin
  agents.push({ id: 'ag-model', description: 'x', type: REVIEWER, status: 'completed' })
  agents.push({ id: 'ag-other', description: 'x', type: 'general-purpose', status: 'completed', spawnedBy: 'other-plugin' })
  await startSession($)
  await broker($, 'spawn review while strangers finish')
  await $.turn.complete(turnEnd('ag-model', 'Not ours: the model started this one'))
  await $.turn.complete(turnEnd('ag-other', 'Not ours either'))
  await $.turn.complete(turnEnd('ag-ghost', 'Not even listed'))
  expect(registered.toasts).toHaveLength(0)
  expect(await broker($, 'status')).toMatch(/\w+ starting\s+review while strangers finish/)
})

test('summarize uses the model when it answers, counts the tokens, and falls back to a deterministic summary otherwise', { options: { autoLabel: false } }, async ($, on) => {
  stubEngine(on)
  const calls: { model: string; prompt: string; maxTokens: number | undefined; timeoutMs: number | undefined }[] = []
  let mode: 'answer' | 'error' = 'answer'
  on('model.complete', (_$, e) => {
    calls.push({ model: e.model, prompt: e.prompt, maxTokens: e.maxTokens, timeoutMs: e.timeoutMs })
    return mode === 'answer'
      ? { value: { isAnswered: true as const, text: '- Convenzioni: pnpm al posto di npm.\n- Test: il pagamento e instabile.', usage } }
      : { value: { isAnswered: false as const, reason: 'api-error' as const, status: 529, error: 'overloaded' as const, usage } }
  })
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: `Use pnpm, not npm. Mail ops@example.com, key ${fakeKey}`, tags: ['tooling'] })
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'The payment test is flaky', kind: 'fact' })

  const answered = await broker($, 'summarize')
  expect(answered).toContain('Riassunto di 2 note (modello)')
  expect(answered).toContain('pnpm al posto di npm')
  expect(calls).toHaveLength(1)
  expect(calls[0]).toMatchObject({ model: 'haiku', maxTokens: 400, timeoutMs: 8000 })
  expect(calls[0]?.prompt).not.toContain(fakeKey)
  expect(calls[0]?.prompt).not.toContain('ops@example.com')
  expect(await broker($, 'status')).toContain('Modello: 1/20 chiamate (0 senza risposta)')

  mode = 'error'
  const degraded = await broker($, 'summarize 5')
  expect(degraded).toContain('2 note. Per tipo:')
  expect(degraded).toContain('riassunto deterministico: il modello non ha risposto: api-error')
  expect(await broker($, 'status')).toContain('Modello: 2/20 chiamate (1 senza risposta)')
})

test('summarize gives up at the deadline instead of hanging the command', { options: { autoLabel: false } }, async ($, on) => {
  const { clock } = stubEngine(on)
  on('model.complete', async () => {
    await clock.sleep(60_000) // il modello "non risponde mai" entro la scadenza di 8 s
    return { value: { isAnswered: true as const, text: 'too late', usage } }
  })
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'A note that needs summarizing' })
  const pending = broker($, 'summarize')
  await clock.settle()
  await clock.advance(8000)
  const text = await pending
  expect(text).toContain('il modello non ha risposto entro 8 s')
  expect(text).not.toContain('too late')
  expect(await broker($, 'status')).toContain('Modello: 1/20 chiamate (1 senza risposta)')
})

test('summarize never calls the model when headless or with nothing to summarize', { options: { autoLabel: false } }, async ($, on) => {
  stubEngine(on)
  let calls = 0
  on('model.complete', () => {
    calls += 1
    return { value: { isAnswered: true as const, text: 'should not be asked', usage } }
  })
  await startSession($, false)
  expect(await broker($, 'summarize')).toBe('Nessuna nota da riassumere.')
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'One note so there is something to say' })
  expect(await broker($, 'summarize')).toContain('sessione senza interfaccia')
  expect(calls).toBe(0)
})

test('summarize with modelBudget=0 is deterministic even in an interactive session', { options: { modelBudget: 0 } }, async ($, on) => {
  stubEngine(on)
  let calls = 0
  on('model.complete', () => {
    calls += 1
    return { value: { isAnswered: true as const, text: 'no', usage } }
  })
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'Some note worth a plain summary' })
  expect(await broker($, 'summarize')).toContain('budget del modello esaurito o spento')
  expect(calls).toBe(0)
})

test('autoLabel: a new note is classified in the background, the topic is stored once, and the tool did not wait for it', async ($, on) => {
  const { clock } = stubEngine(on)
  const asked: { text: string; labels: readonly string[] }[] = []
  on('model.classify', (_$, e) => {
    asked.push({ text: e.text, labels: e.labels })
    return { value: 'tooling' }
  })
  await startSession($)
  const saved = await $.tool.call({ tool: `${TOOL}project_memory_save`, text: `Run pnpm install before the tests, ci uses ${fakeKey}` })
  expect(asked).toHaveLength(0) // il risultato e gia tornato al modello, l'etichetta non e ancora partita
  await clock.advance(100)
  expect(asked).toHaveLength(1)
  expect(asked[0]?.labels).toContain('testing')
  expect(asked[0]?.text).not.toContain(fakeKey)
  const id = idIn(saved)
  expect(await $.tool.call({ tool: `${TOOL}project_memory_list` })).toEqual({ result: expect.stringContaining(`[${id}] note`) })
  expect(await $.tool.call({ tool: `${TOOL}project_memory_list` })).toEqual({ result: expect.stringContaining('topic: tooling') })
  // salvare di nuovo lo stesso testo non e una nota nuova: nessuna seconda chiamata
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: `Run pnpm install before the tests, ci uses ${fakeKey}` })
  await clock.advance(100)
  expect(asked).toHaveLength(1)
})

test('autoLabel degrades quietly: an off-list answer, a rejection and a missed deadline leave the note unlabelled', async ($, on) => {
  const { clock } = stubEngine(on)
  let behaviour: 'weird' | 'reject' | 'hang' = 'weird'
  on('model.classify', async () => {
    if (behaviour === 'reject') return { deny: 'model not allowed' }
    if (behaviour === 'hang') await clock.sleep(120_000)
    return { value: behaviour === 'weird' ? 'banana' : 'docs' }
  })
  await startSession($)
  for (const [mode, text] of [['weird', 'first note about fruit'], ['reject', 'second note about rules'], ['hang', 'third note about waiting']] as const) {
    behaviour = mode
    await $.tool.call({ tool: `${TOOL}project_memory_save`, text })
    await clock.advance(100)
    if (mode === 'hang') await clock.advance(8000)
  }
  const list = await $.tool.call({ tool: `${TOOL}project_memory_list` })
  expect(JSON.stringify(list)).not.toContain('topic:')
  expect(await broker($, 'status')).toContain('Modello: 3/20 chiamate (2 senza risposta)') // la risposta "banana" non e un errore del modello
})

test('autoLabel stays silent when switched off, when headless, or out of budget', async ($, on) => {
  const { clock } = stubEngine(on)
  let asked = 0
  on('model.classify', () => {
    asked += 1
    return { value: 'docs' }
  })
  await startSession($, false)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'headless sessions never label notes' })
  await clock.advance(1000)
  expect(asked).toBe(0)
})

test('autoLabel=false never schedules anything', { options: { autoLabel: false } }, async ($, on) => {
  const { clock } = stubEngine(on)
  let asked = 0
  on('model.classify', () => {
    asked += 1
    return { value: 'docs' }
  })
  await startSession($)
  await $.tool.call({ tool: `${TOOL}project_memory_save`, text: 'labels are switched off in this project' })
  await clock.advance(1000)
  expect(asked).toBe(0)
})

test('the model budget is shared by labels and summaries and stops both when spent', { options: { modelBudget: 2 } }, async ($, on) => {
  const { clock } = stubEngine(on)
  let classifies = 0
  on('model.classify', () => {
    classifies += 1
    return { value: 'process' }
  })
  await startSession($)
  for (const text of ['budget note one here', 'budget note two here', 'budget note three here']) {
    await $.tool.call({ tool: `${TOOL}project_memory_save`, text })
    await clock.advance(100)
  }
  expect(classifies).toBe(2)
  expect(await broker($, 'status')).toContain('Modello: 2/2 chiamate')
})
