// Registrazione degli eventi: tool.call, turni, agenti, passi del modello,
// opzioni, esportazione e comandi. Si osserva sempre dall'esterno: lo stato
// si legge dallo snapshot che `/flightdeck export` scrive.

import { expect, test } from 'claude-code/testing'
import { T0, bash, drain, runTool, snapshot, start, world } from './support'

test('tool.call: durata misurata col clock, esito ok e dettaglio ridotto al programma', async ($, on) => {
  const w = world(on, { toolMs: 250 })
  await start($)
  await runTool($, w, bash('git status --short'))
  const snap = await snapshot($, w)
  expect(snap.entries).toHaveLength(1)
  expect(snap.entries[0]).toMatchObject({ kind: 'tool', name: 'Bash', ms: 250, outcome: 'ok', note: 'git', id: 1, at: T0 })
  expect(snap.totals).toMatchObject({ tools: 1, toolErrors: 0, toolDenied: 0 })
  expect(snap.aggregate).toMatchObject({ count: 1, p50Ms: 250, p95Ms: 250 })
})

test('tool.call: errore dello strumento e chiamata negata hanno esiti distinti e nei contatori', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('boom'))
  await runTool($, w, bash('nope'))
  await runTool($, w, bash('ls'))
  const snap = await snapshot($, w)
  expect(snap.entries.map((one: { outcome: string }) => one.outcome)).toEqual(['error', 'denied', 'ok'])
  expect(snap.totals).toMatchObject({ tools: 3, toolErrors: 1, toolDenied: 1 })
  // Il tasso d'errore conta solo gli errori: una chiamata negata non è un guasto.
  expect(snap.aggregate.errors).toBe(1)
  expect(snap.aggregate.denied).toBe(1)
})

test('tool.call: se lo strumento sotto lancia, la voce si chiude con errore e l\'errore prosegue', async ($, on) => {
  const w = world(on)
  w.toolThrows.on = true
  await start($)
  await runTool($, w, bash('ls')).catch(() => undefined)
  const snap = await snapshot($, w)
  const last = snap.entries.at(-1)
  expect(last?.outcome).toBe('error')
  expect(snap.live).toHaveLength(0)
})

test('opzione detail: none non registra nulla, full tiene il comando troncato, summary solo il programma', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('FOO=1 sudo /usr/bin/curl https://user:pw@example.com/x?token=abc'))
  await runTool($, w, { tool: 'Read', file_path: 'C:\\progetti\\segreti\\chiavi.env' })
  const snap = await snapshot($, w)
  expect(snap.entries[0].note).toBe('curl')
  expect(snap.entries[1].note).toBe('chiavi.env')
  expect(JSON.stringify(snap)).not.toContain('token=abc')
})

test('opzione detail=none: la nota resta vuota', { options: { detail: 'none' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('git push'))
  expect((await snapshot($, w)).entries[0].note).toBe('')
})

test('opzione detail=full: argomenti troncati a 80 caratteri', { options: { detail: 'full' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash(`echo ${'x'.repeat(200)}`))
  const note: string = (await snapshot($, w)).entries[0].note
  expect(note.startsWith('echo xxxx')).toBe(true)
  expect([...note].length).toBe(80)
  expect(note.endsWith('…')).toBe(true)
})

test('anello: oltre la capacità le voci vecchie escono, i contatori complessivi no', { options: { ringSize: 50 } }, async ($, on) => {
  const w = world(on, { toolMs: 5 })
  await start($)
  for (let i = 0; i < 60; i += 1) await runTool($, w, bash(`echo ${i}`))
  const snap = await snapshot($, w)
  expect(snap.entries).toHaveLength(50)
  expect(snap.dropped).toBe(10)
  expect(snap.totals.tools).toBe(60)
  // Gli id sono monotoni e continuano oltre i primi scartati.
  expect(snap.entries[0].id).toBe(11)
  expect(snap.entries.at(-1).id).toBe(60)
})

test('turni: la riga in corso compare a turn.start e diventa una voce a turn.complete', async ($, on) => {
  const w = world(on)
  on('turn.start', () => ({ turnId: 't1' }))
  on('turn.complete', () => ({ text: 'fatto' }))
  await start($)
  await $.turn.start({ text: 'ciao', turnId: 't1' } as never)
  await w.clock.advance(4000)
  const during = await snapshot($, w)
  expect(during.live).toMatchObject([{ key: 't1', kind: 'turn' }])
  expect(during.entries).toHaveLength(0)

  await $.turn.complete({
    answer: 'fatto',
    durationMs: 4000,
    isAborted: false,
    reason: 'answer',
    turnId: 't1',
    usage: { input_tokens: 1000, output_tokens: 250, cache_read_input_tokens: 9000, cache_creation_input_tokens: 0, model: 'm' },
  } as never)
  const after = await snapshot($, w)
  expect(after.live).toHaveLength(0)
  expect(after.entries[0]).toMatchObject({ kind: 'turn', ms: 4000, outcome: 'ok', note: '10k↓ 250↑ tok' })
  expect(after.totals.turns).toBe(1)
})

test('turni: interruzione = aborted, errore e rifiuto = error', async ($, on) => {
  const w = world(on)
  on('turn.complete', () => ({ text: '' }))
  await start($)
  const base = { answer: '', durationMs: 10, isAborted: false }
  await $.turn.complete({ ...base, isAborted: true, reason: 'aborted', turnId: 'a' } as never)
  await $.turn.complete({ ...base, reason: 'error', turnId: 'b' } as never)
  await $.turn.complete({ ...base, reason: 'refusal', refusal: { category: null, explanation: null }, turnId: 'c' } as never)
  const snap = await snapshot($, w)
  expect(snap.entries.map((one: { outcome: string }) => one.outcome)).toEqual(['aborted', 'error', 'error'])
})

test('agent.spawn: voce di tipo agent con il tipo dell\'agente; un rifiuto è denied', async ($, on) => {
  const w = world(on)
  let refuse = false
  on('agent.spawn', () => (refuse ? ({ deny: 'niente agenti' } as never) : ({ model: 'm', agentId: 'ag-1' } as never)))
  await start($)
  const input = { tool_use_id: 'u1', prompt: 'p', description: 'Esplora il modulo di autenticazione', subagentType: 'Explore', provider: { plugin: 'engine', tier: 'core' }, parentModel: 'm' }
  await $.agent.spawn(input as never)
  refuse = true
  await $.agent.spawn(input as never)
  const snap = await snapshot($, w)
  expect(snap.entries[0]).toMatchObject({ kind: 'agent', name: 'Explore', outcome: 'ok', agent: 'ag-1' })
  expect(snap.entries[0].note).toBe('Esplora il modulo di autenticazione')
  expect(snap.entries[1]).toMatchObject({ kind: 'agent', outcome: 'denied' })
})

test('turn.step: osserva senza alterare il flusso e registra durata, token e arresto', async ($, on) => {
  const w = world(on)
  const response = {
    turnId: 't1',
    index: 0,
    answer: 'ciao',
    toolUses: [{ name: 'Bash', input: {} }],
    stopReason: 'tool_use',
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, model: 'm' },
  }
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'ci' } as never
    yield { kind: 'text', index: 0, text: 'ao' } as never
    await w.clock.sleep(700)
    return response as never
  })
  await start($)
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-x', messageCount: 3 } as never)
  const reading = drain(stream)
  await w.clock.advance(700)
  const { chunks, result } = await reading
  expect(chunks.map(one => (one as { text: string }).text)).toEqual(['ci', 'ao'])
  expect(result).toEqual(response)

  const snap = await snapshot($, w)
  expect(snap.entries[0]).toMatchObject({ kind: 'step', name: 'claude-x', ms: 700, outcome: 'ok' })
  expect(snap.entries[0].note).toBe('1 strumento · 100↓ 20↑ tok · tool_use')
})

test('turn.step: con trackSteps=false passa tutto e non registra', { options: { trackSteps: false } }, async ($, on) => {
  const w = world(on)
  on('turn.step', async function* () {
    yield { kind: 'text', index: 0, text: 'x' } as never
    return { turnId: 't', index: 0, answer: 'x', toolUses: [], stopReason: 'end_turn', usage: null } as never
  })
  await start($)
  const { chunks } = await drain($.turn.step({ turnId: 't', index: 0, model: 'm', messageCount: 1 } as never))
  expect(chunks).toHaveLength(1)
  expect((await snapshot($, w)).entries).toHaveLength(0)
})

test('turn.step senza risposta (stopReason null) è una voce interrotta', async ($, on) => {
  const w = world(on)
  on('turn.step', async function* () {
    return { turnId: 't', index: 1, answer: '', toolUses: [], stopReason: null, usage: null } as never
  })
  await start($)
  await drain($.turn.step({ turnId: 't', index: 1, model: 'm', messageCount: 1 } as never))
  expect((await snapshot($, w)).entries[0]).toMatchObject({ kind: 'step', outcome: 'aborted' })
})

test('esportazione: percorso di Windows normalizzato con barre dritte e contenuto con totali e percentili', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('ls'))
  const result = (await $.command.run({ command: 'flightdeck', args: 'export "C:\\Dati\\Miei Snapshot\\fd"' } as never)) as { text: string }
  const written = w.writes.at(-1)
  expect(written?.path.endsWith('C:/Dati/Miei Snapshot/fd.json')).toBe(true)
  expect(written?.path.includes('\\')).toBe(false)
  expect(result.text).toContain('snapshot di 1 voci')
})

test('esportazione: un percorso non valido non scrive nulla e dice perché', async ($, on) => {
  const w = world(on)
  await start($)
  for (const bad of ['\\\\server\\share\\x.json', '..\\fuori.json', 'NUL', 'a<b.json']) {
    const before = w.writes.length
    const result = (await $.command.run({ command: 'flightdeck', args: `export ${bad}` } as never)) as { text: string }
    expect(w.writes.length).toBe(before)
    expect(result.text).toContain('esportazione non riuscita')
  }
})

test('esportazione: usa exportPath di userConfig, con {stamp} sostituito', { options: { exportPath: 'out/fd-{stamp}.json' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await $.command.run({ command: 'flightdeck', args: 'export' } as never)
  // T0 = 2023-11-14T22:13:20Z
  expect(w.writes.at(-1)?.path.endsWith('out/fd-20231114-221320.json')).toBe(true)
})

test('esportazione: un errore del disco diventa un messaggio, non un crash', async ($, on) => {
  const w = world(on)
  await start($)
  w.failWrites.on = true
  const result = (await $.command.run({ command: 'flightdeck', args: 'export x.json' } as never)) as { text: string }
  expect(result.text).toContain('esportazione non riuscita')
  expect(result.text).toContain('disco pieno')
})

test('comandi: finestra, stato, aiuto e comando sconosciuto', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('ls'))
  const set = (await $.command.run({ command: 'flightdeck', args: 'window 15' } as never)) as { text: string }
  expect(set.text).toContain('15m')
  expect((await snapshot($, w)).window).toEqual({ minutes: 15, label: '15m' })
  const status = (await $.command.run({ command: 'flightdeck', args: 'status' } as never)) as { text: string }
  expect(status.text).toContain('1 chiamate')
  const bad = (await $.command.run({ command: 'flightdeck', args: 'window 7' } as never)) as { text: string }
  expect(bad.text).toContain('finestra non valida')
  const unknown = (await $.command.run({ command: 'flightdeck', args: 'vola' } as never)) as { text: string }
  expect(unknown.text).toContain('comando sconosciuto "vola"')
  expect(unknown.text).toContain('/flightdeck export')
})

test('comando clear: azzera buffer e contatori ma gli id non ripartono', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('ls'))
  await runTool($, w, bash('ls'))
  await $.command.run({ command: 'flightdeck', args: 'clear' } as never)
  await runTool($, w, bash('ls'))
  const snap = await snapshot($, w)
  expect(snap.totals.tools).toBe(1)
  expect(snap.entries).toHaveLength(1)
  expect(snap.entries[0].id).toBe(3)
})

test('preferenze: finestra e filtri si salvano in $.store', async ($, on) => {
  const w = world(on)
  await start($)
  await $.command.run({ command: 'flightdeck', args: 'window 60' } as never)
  expect(w.kv.get('prefs')).toEqual({ kind: 'all', outcome: 'all', text: '', windowMin: 60 })
})

test('preferenze: valori salvati danneggiati tornano ai predefiniti, senza eccezioni', async ($, on) => {
  const w = world(on, { store: { prefs: { kind: 'dragone', outcome: 7, text: 12, windowMin: 99, selectedId: 5 } } })
  await start($)
  const snap = await snapshot($, w)
  expect(snap.window.minutes).toBe(5)
})

test('preferenze: valori validi dello store diventano la vista iniziale', async ($, on) => {
  const w = world(on, { store: { prefs: { kind: 'tool', outcome: 'error', text: 'git', windowMin: 15 } } })
  await start($)
  expect((await snapshot($, w)).window.minutes).toBe(15)
})

test('session.start è idempotente: un secondo avvio (ricaricamento) non sposta l\'inizio', async ($, on) => {
  const w = world(on)
  await start($)
  await w.clock.advance(60_000)
  await start($)
  const snap = await snapshot($, w)
  expect(snap.startedAt).toBe(new Date(T0).toISOString())
  expect(snap.uptimeMs).toBe(60_000)
})

test('session.end con exportOnEnd scrive uno snapshot; senza l\'opzione no', { options: { exportOnEnd: true } }, async ($, on) => {
  const w = world(on)
  on('session.end', () => ({ sessionId: 's1' }) as never)
  await start($)
  await runTool($, w, bash('ls'))
  await $.session.end({} as never)
  expect(w.writes).toHaveLength(1)
  expect(JSON.parse(w.writes[0]?.text ?? '{}').totals.tools).toBe(1)
})

test('session.end senza exportOnEnd non scrive', async ($, on) => {
  const w = world(on)
  on('session.end', () => ({ sessionId: 's1' }) as never)
  await start($)
  await $.session.end({} as never)
  expect(w.writes).toHaveLength(0)
})

test('righe orfane: una chiamata mai conclusa sparisce dopo 10 minuti', { options: { refreshSeconds: 30 } }, async ($, on) => {
  const w = world(on, { toolMs: 20 * 60_000 })
  await start($)
  const pending = $.tool.call(bash('sleep 999') as never)
  await w.clock.advance(2000)
  expect((await snapshot($, w)).live).toHaveLength(1)
  await w.clock.advance(11 * 60_000)
  expect((await snapshot($, w)).live).toHaveLength(0)
  await w.clock.advance(20 * 60_000)
  await pending
})

test('esportazione: non sovrascrive un file altrui (package.json) né una cartella, ma rinnova il proprio snapshot', async ($, on) => {
  const w = world(on)
  w.files.set('package.json', '{ "name": "mio" }')
  w.files.set('vecchio.json', '{\n  "schema": "flightdeck/1",\n  "totals": {}\n}')
  w.files.set('cartella.json', null)
  await start($)
  const run = async (target: string) => ((await $.command.run({ command: 'flightdeck', args: `export ${target}` } as never)) as { text: string }).text

  expect(await run('package.json')).toContain('non lo sovrascrivo')
  expect(await run('cartella.json')).toContain('non è un file')
  expect(w.writes).toHaveLength(0)

  expect(await run('vecchio.json')).toContain('snapshot di 0 voci scritto')
  expect(w.writes).toHaveLength(1)
})

test('SessionStart dopo /clear, /resume o fork non tocca uno stato già in piedi (idempotente)', async ($, on) => {
  const w = world(on)
  on('classic.SessionStart', () => ({}) as never)
  await start($)
  await $.command.run({ command: 'flightdeck', args: 'window 60' } as never)
  await w.clock.advance(5000)
  for (const source of ['clear', 'resume', 'fork', 'startup', 'compact'] as const) await $.classic.SessionStart({ source } as never)
  const snap = await snapshot($, w)
  expect(snap.window.minutes).toBe(60)
  expect(snap.startedAt).toBe(new Date(T0).toISOString())
})
