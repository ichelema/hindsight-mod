// Il pannello su ogni superficie: cosa disegna, cosa risponde alle pressioni,
// come si comporta il timer. Il kit non mostra pixel: verifica la descrizione
// dell'albero che il motore consegnerebbe alla superficie (vedi README, limiti).

import { expect, test } from 'claude-code/testing'
import type { ElementQuery, Engine, FoundElement } from 'claude-code/testing'
import type { RenderSurface } from 'claude-code'
import { BAND_PROPS, PANE_PROPS, bash, measureTree, runTool, snapshot, start, world } from './support'
import type { World } from './support'

const SURFACES = ['terminal', 'desktop', 'vscode'] as const
const ALL_SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

// Generica sulla superficie: il tipo della maniglia dipende dalla tabella di elementi (niente
// `select` o `input` su mobile), e il compilatore lo fa rispettare.
const mountPane = <S extends RenderSurface>($: Engine, surface: S, props: Record<string, unknown> = {}) =>
  $.ui.mount({ plugin: 'flightdeck', surface, component: 'Pane', requestId: 'flightdeck', props: { ...PANE_PROPS, ...props } as never })

const rowKeys = async (ui: { findAll: (query: ElementQuery) => Promise<FoundElement[]> }): Promise<string[]> =>
  (await ui.findAll({ type: 'Button' })).map(one => one.key ?? '').filter(key => key.startsWith('row:'))

async function threeCalls($: Engine, w: World): Promise<void> {
  await runTool($, w, bash('git status'))
  await runTool($, w, bash('npm test'))
  await runTool($, w, bash('boom'))
}

test('pane: parte vuoto e si aggiorna da solo quando arrivano le chiamate (lettura reattiva)', async ($, on) => {
  const w = world(on)
  await start($)
  const ui = await mountPane($, 'terminal')
  expect(await ui.find({ type: 'Text', text: /Nessuna attività/ })).toBeDefined()
  await threeCalls($, w)
  // Nessun invalidate manuale: `read` ha iscritto il disegno ai cambiamenti di stato.
  expect(await ui.find({ type: 'Text', text: '3 chiamate' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 errori 33%/ })).toBeDefined()
  expect(await rowKeys(ui)).toEqual(['row:1', 'row:2', 'row:3'])
})

test('pane: il grafico dipende dalla superficie (Raster, Svg, solo testo) e i filtri dagli elementi che ha', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  for (const surface of ALL_SURFACES) {
    const ui = await mountPane($, surface)
    expect(await ui.find({ type: 'Raster' }) !== undefined).toBe(surface === 'terminal')
    expect(await ui.find({ type: 'Svg' }) !== undefined).toBe(surface === 'desktop')
    // Il testo vale ovunque.
    expect(await ui.find({ type: 'Text', text: '3 chiamate' })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'row:2' })).toBeDefined()
    // Select e Input non esistono su mobile: li sostituiscono due bottoni che fanno girare le opzioni.
    expect(await ui.find({ type: 'Select', key: 'filter:kind' }) !== undefined).toBe(surface !== 'mobile')
    expect(await ui.find({ type: 'Input', key: 'filter:text' }) !== undefined).toBe(surface !== 'mobile')
    expect(await ui.find({ type: 'Button', key: 'filter:kind' }) !== undefined).toBe(surface === 'mobile')
    await ui.unmount()
  }
})

test('pane terminale: il Raster rispetta il formato (triple u32 in base64) e i limiti', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'terminal')
  const raster = await ui.find({ type: 'Raster' })
  const { columns, rows, cells } = raster?.props as { columns: number; rows: number; cells: string }
  expect(columns).toBeGreaterThanOrEqual(1)
  expect(columns).toBeLessThanOrEqual(512)
  expect(rows).toBeGreaterThanOrEqual(1)
  expect(rows).toBeLessThanOrEqual(256)
  expect(cells.length).toBe(Math.ceil((columns * rows * 12) / 3) * 4)
  // Con un errore nella finestra, almeno una barra è rossa (0xF85149 little-endian: 49 51 F8 00).
  const bytes = Uint8Array.from(atob(cells), char => char.charCodeAt(0))
  const colors = new Set<number>()
  for (let i = 0; i < bytes.length; i += 12) colors.add(new DataView(bytes.buffer).getUint32(i + 4, true))
  expect(colors.has(0xf85149)).toBe(true)
})

test('pane desktop: Svg autonomo con testo alternativo e nessuno script', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'desktop')
  const svg = await ui.find({ type: 'Svg' })
  const props = svg?.props as { source: string; alt: string }
  expect(props.source.startsWith('<svg')).toBe(true)
  expect(props.source.length).toBeLessThan(131072)
  expect(props.source).not.toContain('<script')
  expect(props.source).not.toContain('href')
  expect(props.alt).toContain('3 in tutto')
})

test('pane compatto: con poco spazio il Raster cede il posto alla sparkline di testo, su ogni superficie', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  for (const surface of ALL_SURFACES) {
    const ui = await mountPane($, surface, { bodyColumns: 40, scroll: { offset: 0, bodyRows: 8 } })
    expect(await ui.find({ type: 'Raster' })).toBeUndefined()
    expect(await ui.find({ type: 'Svg' })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /[▁-█]/ })).toBeDefined()
    await ui.unmount()
  }
})

test('selezione: premere una riga apre il dettaglio, premerla ancora lo chiude; la riga resta al suo posto', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  for (const surface of SURFACES) {
    const ui = await mountPane($, surface)
    await ui.press({ key: 'row:2' })
    expect(await ui.find({ type: 'Text', text: /#2 Bash/ })).toBeDefined()
    expect(await ui.find({ type: 'Button', key: 'detail:close' })).toBeDefined()
    await ui.press({ key: 'row:2' })
    expect(await ui.find({ type: 'Button', key: 'detail:close' })).toBeUndefined()
    await ui.press({ key: 'row:3' })
    expect(await ui.find({ type: 'Text', text: /#3 Bash/ })).toBeDefined()
    await ui.press({ key: 'detail:close' })
    expect(await ui.find({ type: 'Text', text: /#3 Bash/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('l\'elenco cresce solo in coda: le righe già disegnate non cambiano posto e la selezione resta', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'terminal')
  await ui.press({ key: 'row:1' })
  const before = await rowKeys(ui)
  await runTool($, w, bash('ls'))
  await runTool($, w, bash('pwd'))
  const after = await rowKeys(ui)
  expect(after.slice(0, before.length)).toEqual(before)
  expect(after.length).toBe(before.length + 2)
  expect(await ui.find({ type: 'Text', text: /#1 Bash/ })).toBeDefined()
})

test('pausa: l\'elenco si ferma, i KPI no; alla ripresa compaiono le righe nuove', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'terminal')
  await ui.press({ key: 'act:freeze' })
  expect(await ui.find({ type: 'Text', text: 'IN PAUSA' })).toBeDefined()
  expect(await ui.find({ type: 'Button', key: 'act:freeze', text: 'riprendi' })).toBeDefined()
  await runTool($, w, bash('ls'))
  expect(await rowKeys(ui)).toEqual(['row:1', 'row:2', 'row:3'])
  expect(await ui.find({ type: 'Text', text: '4 chiamate' })).toBeDefined()
  await ui.press({ key: 'act:freeze' })
  expect(await rowKeys(ui)).toEqual(['row:1', 'row:2', 'row:3', 'row:4'])
})

test('filtri: Select per tipo ed esito, Input per il testo, e le scelte finiscono in $.store', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  for (const surface of SURFACES) {
    const ui = await mountPane($, surface)
    await ui.select({ key: 'filter:outcome', value: 'error' })
    expect(await rowKeys(ui)).toEqual(['row:3'])
    await ui.select({ key: 'filter:outcome', value: 'all' })
    await ui.input({ key: 'filter:text', text: 'GIT' })
    expect(await rowKeys(ui)).toEqual(['row:1'])
    await ui.input({ key: 'filter:text', text: '' })
    await ui.select({ key: 'filter:kind', value: 'turn' })
    expect(await ui.find({ type: 'Text', text: /Nessuna voce corrisponde/ })).toBeDefined()
    await ui.select({ key: 'filter:kind', value: 'all' })
    await ui.unmount()
  }
  expect(w.kv.get('prefs')).toMatchObject({ kind: 'all', outcome: 'all', text: '' })
})

test('filtri su mobile: i bottoni fanno girare tipo ed esito', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'mobile')
  expect(await ui.find({ type: 'Button', key: 'filter:outcome', text: /tutti gli esiti/ })).toBeDefined()
  await ui.press({ key: 'filter:outcome' })
  expect(await ui.find({ type: 'Button', key: 'filter:outcome', text: /ok/ })).toBeDefined()
  expect(await rowKeys(ui)).toEqual(['row:1', 'row:2'])
  await ui.press({ key: 'filter:kind' })
  expect(await ui.find({ type: 'Button', key: 'filter:kind', text: /strumenti/ })).toBeDefined()
})

test('finestra: il bottone la fa girare 5m, 15m, 1h, tutto, 1m e la ricorda', async ($, on) => {
  const w = world(on)
  await start($)
  await threeCalls($, w)
  const ui = await mountPane($, 'vscode')
  const seen: number[] = []
  for (let i = 0; i < 5; i += 1) {
    await ui.press({ key: 'act:window' })
    seen.push((w.kv.get('prefs') as { windowMin: number }).windowMin)
  }
  expect(seen).toEqual([15, 60, 0, 1, 5])
})

test('svuota: la prima pressione arma, la seconda conferma; la conferma scade dopo 5 secondi', async ($, on) => {
  const w = world(on)
  await start($)
  await $.command.run({ command: 'flightdeck', args: 'open' } as never)
  await threeCalls($, w)
  const ui = await mountPane($, 'terminal')

  await ui.press({ key: 'act:clear' })
  expect(await ui.find({ type: 'Button', key: 'act:clear', text: /premi ancora/ })).toBeDefined()
  expect(w.toasts.at(-1)).toContain('premi ancora')
  // Il timer (pannello aperto) fa scadere la conferma: nessuno la disarma "a mano".
  await w.clock.advance(7000)
  expect(await ui.find({ type: 'Button', key: 'act:clear', text: /premi ancora/ })).toBeUndefined()

  await ui.press({ key: 'act:clear' })
  await ui.press({ key: 'act:clear' })
  expect(await ui.find({ type: 'Text', text: /Nessuna attività/ })).toBeDefined()
  expect(w.toasts.at(-1)).toContain('azzerati')
  expect((await snapshot($, w)).totals.tools).toBe(0)
})

test('/flightdeck apre e chiude il pannello; q lo chiude dal pannello stesso', async ($, on) => {
  const w = world(on)
  await start($)
  expect(((await $.command.run({ command: 'flightdeck', args: '' } as never)) as { text: string }).text).toContain('aperto')
  expect(w.open.has('flightdeck')).toBe(true)
  expect(((await $.command.run({ command: 'flightdeck', args: '' } as never)) as { text: string }).text).toContain('chiuso')
  expect(w.open.has('flightdeck')).toBe(false)
  await $.command.run({ command: 'flightdeck', args: 'open' } as never)
  const ui = await mountPane($, 'terminal')
  await ui.press({ key: 'act:close' })
  expect(w.open.has('flightdeck')).toBe(false)
})

test('timer: a pannello aperto fa avanzare l\'orologio (le età cambiano); a pannello chiuso non scrive', async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('ls'))
  const ui = await mountPane($, 'terminal')
  await w.clock.advance(6000)
  // Pannello chiuso e niente in corso: il battito c'è (chiede i pannelli) ma non pubblica nulla.
  expect(w.panesCalls.count).toBe(3)
  expect(await ui.find({ type: 'Button', key: 'row:1', text: /\bora\b/ })).toBeDefined()

  await $.command.run({ command: 'flightdeck', args: 'open' } as never)
  await w.clock.advance(20_000)
  expect(await ui.find({ type: 'Button', key: 'row:1', text: /2\ds fa/ })).toBeDefined()
})

test('timer: un secondo session.start non lo raddoppia; senza interattivita\' non parte', { options: { refreshSeconds: 2 } }, async ($, on) => {
  const w = world(on)
  await start($)
  await start($)
  await w.clock.advance(4000)
  expect(w.panesCalls.count).toBe(2)
})

test('timer: nelle esecuzioni non interattive (-p, SDK) non parte', async ($, on) => {
  const w = world(on)
  await start($, false)
  await w.clock.advance(10_000)
  expect(w.panesCalls.count).toBe(0)
})

test('concorrenza: dieci chiamate che finiscono insieme non si cancellano a vicenda', async ($, on) => {
  const w = world(on, { toolMs: 50 })
  await start($)
  const calls = Array.from({ length: 10 }, (_, i) => $.tool.call(bash(`echo ${i}`) as never))
  await w.clock.advance(50)
  await Promise.all(calls)
  const snap = await snapshot($, w)
  expect(snap.entries).toHaveLength(10)
  expect(new Set(snap.entries.map((one: { id: number }) => one.id)).size).toBe(10)
  expect(snap.totals.tools).toBe(10)
})

test('voce selezionata uscita dal buffer: il pannello lo dice e il bottone toglie la selezione', { timeoutMs: 20_000, options: { ringSize: 50 } }, async ($, on) => {
  const w = world(on, { toolMs: 5 })
  await start($)
  await runTool($, w, bash('primo'))
  const ui = await mountPane($, 'terminal')
  await ui.press({ key: 'row:1' })
  for (let i = 0; i < 50; i += 1) await runTool($, w, bash(`echo ${i}`))
  expect(await ui.find({ type: 'Text', text: /uscita dal buffer/ })).toBeDefined()
  await ui.press({ key: 'detail:close' })
  expect(await ui.find({ type: 'Text', text: /uscita dal buffer/ })).toBeUndefined()
})

test('limiti del motore: con il buffer pieno e il pannello alto l\'albero resta sotto 100.000 caratteri e profondità 32', { timeoutMs: 20_000, options: { ringSize: 120 } }, async ($, on) => {
  const w = world(on, { toolMs: 2 })
  await start($)
  for (let i = 0; i < 130; i += 1) await runTool($, w, bash(`echo ${'x'.repeat(30)} ${i}`))
  for (const surface of ALL_SURFACES) {
    const ui = await mountPane($, surface, { bodyColumns: 200, scroll: { offset: 0, bodyRows: 200 } })
    await ui.press({ key: 'row:100' })
    const { depth, chars } = measureTree(await ui.drawn())
    expect(depth).toBeLessThanOrEqual(32)
    expect(chars).toBeLessThan(60_000)
    expect((await rowKeys(ui)).length).toBeGreaterThan(50)
    await ui.unmount()
  }
})

test('testo non fidato: i caratteri di controllo e ESC nel dettaglio non arrivano all\'albero', { options: { detail: 'full' } }, async ($, on) => {
  const w = world(on)
  await start($)
  await runTool($, w, bash('echo \u001b[31mrosso\u001b[0m\u0007 \r\n fine'))
  const ui = await mountPane($, 'terminal')
  const text = JSON.stringify(await ui.drawn())
  expect(text).not.toContain('\\u001b')
  expect(text).not.toContain('\\u0007')
  expect(await ui.find({ type: 'Button', key: 'row:1', text: /rosso/ })).toBeDefined()
})

test('disegno puro: montare e ridisegnare Pane e banda non scrive stato né fa I/O osservabile', async ($, on) => {
  // Un solo `on` per evento nel file di test: la spia sta su state.set (che world() non simula);
  // il resto si osserva dai registri di world() (scritture, toast, store, pannelli).
  let stateWrites = 0
  on('ui.render', () => ({ type: 'engine', ref: 0 }) as never)
  on('state.set', (_$, e, next) => {
    stateWrites += 1
    return next(e)
  })
  const w = world(on)
  await start($)
  await runTool($, w, bash('git status'))
  await runTool($, w, bash('boom'))
  const before = { writes: w.writes.length, toasts: w.toasts.length, kv: JSON.stringify([...w.kv]), panes: w.panesCalls.count, open: w.open.size }
  expect(stateWrites).toBeGreaterThan(0) // la spia vede davvero le scritture degli eventi
  stateWrites = 0
  for (const surface of ALL_SURFACES) {
    const ui = await mountPane($, surface)
    await ui.redraw({ ...PANE_PROPS, bodyColumns: 50, scroll: { offset: 0, bodyRows: 12 } } as never)
    await ui.redraw()
    await ui.unmount()
    const band = await $.ui.mount({ plugin: 'flightdeck', surface, component: 'AbovePrompt', props: { ...BAND_PROPS, isWorking: true } as never })
    await band.redraw()
    await band.unmount()
  }
  expect(stateWrites).toBe(0)
  expect({ writes: w.writes.length, toasts: w.toasts.length, kv: JSON.stringify([...w.kv]), panes: w.panesCalls.count, open: w.open.size }).toEqual(before)
})
