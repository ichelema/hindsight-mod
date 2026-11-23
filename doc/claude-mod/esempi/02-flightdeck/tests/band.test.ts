// La banda sopra il prompt (AbovePrompt): una riga che si fa da parte.

import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import { BAND_PROPS, bash, measureTree, runTool, start, world } from './support'
import type { World } from './support'
import type { On, RenderSurface } from 'claude-code'

const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const

/** Colonne occupate da una riga: testo dei figli, un Button "plain" disegna `f: etichetta`, più la spaziatura. */
function widthOf(children: readonly unknown[], gap: number): number {
  const sizes = children.map(child => {
    if (typeof child === 'string') return [...child].length
    const one = child as { type: string; props: { label?: string }; children: unknown[] }
    if (one.type === 'Button') return 3 + [...(one.props.label ?? '')].length
    return widthOf(one.children ?? [], 0)
  })
  return sizes.reduce((sum, n) => sum + n, 0) + gap * Math.max(0, children.length - 1)
}

/** Quello che disegnerebbero gli altri plugin e il motore sotto di noi: un riferimento opaco. */
const engineBelow = (on: On): void => {
  on('ui.render', () => ({ type: 'engine', ref: 0 }) as never)
}

const mountBand = <S extends RenderSurface>($: Engine, surface: S, props: Record<string, unknown> = {}) =>
  $.ui.mount({ plugin: 'flightdeck', surface, component: 'AbovePrompt', props: { ...BAND_PROPS, ...props } as never })

async function someCalls($: Engine, w: World): Promise<void> {
  await runTool($, w, bash('git status'))
  await runTool($, w, bash('boom'))
}

test('banda: a inizio sessione, senza nulla da dire, non disegna niente di suo', async ($, on) => {
  engineBelow(on)
  world(on)
  await start($)
  const ui = await mountBand($, 'terminal')
  expect(await ui.find({ type: 'Button', key: 'band:toggle' })).toBeUndefined()
  // Resta quello che c'era sotto.
  expect(JSON.stringify(await ui.drawn())).toContain('engine')
})

test('banda: dopo qualche chiamata mostra sparkline, KPI e il bottone per aprire il pannello', async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  const ui = await mountBand($, 'terminal')
  await someCalls($, w)
  expect(await ui.find({ type: 'Text', text: /2 chiamate/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /1 errori 50%/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /[▁-█]/ })).toBeDefined()
  // La banda NON sostituisce quello che disegnano gli altri: `below` è tra i suoi figli.
  expect(JSON.stringify(await ui.drawn())).toContain('engine')

  await ui.press({ key: 'band:toggle' })
  expect(w.open.has('flightdeck')).toBe(true)
  await ui.press({ key: 'band:toggle' })
  expect(w.open.has('flightdeck')).toBe(false)
})

test('banda: davanti a un sondaggio (hasSurvey) cede il posto e restituisce solo quello che c\'e\' sotto', async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  await someCalls($, w)
  const ui = await mountBand($, 'terminal', { hasSurvey: true })
  expect(await ui.find({ type: 'Button', key: 'band:toggle' })).toBeUndefined()
  expect(JSON.stringify(await ui.drawn())).toContain('engine')
  // Finito il sondaggio la banda torna, senza stato da ripristinare.
  await ui.redraw({ ...BAND_PROPS, hasSurvey: false } as never)
  expect(await ui.find({ type: 'Button', key: 'band:toggle' })).toBeDefined()
})

test('banda: senza righe disponibili (maxRows 0) non disegna', async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  await someCalls($, w)
  const ui = await mountBand($, 'terminal', { maxRows: 0 })
  expect(await ui.find({ type: 'Button', key: 'band:toggle' })).toBeUndefined()
})

test('banda: con showBand=false non disegna mai', { options: { showBand: false } }, async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  await someCalls($, w)
  const ui = await mountBand($, 'terminal')
  expect(await ui.find({ type: 'Button', key: 'band:toggle' })).toBeUndefined()
})

test('banda: si dimensiona su bodyColumns, a qualunque larghezza e su ogni superficie', async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  await someCalls($, w)
  for (const surface of SURFACES) {
    for (const bodyColumns of [24, 30, 40, 60, 80, 160]) {
      const ui = await mountBand($, surface, { bodyColumns })
      // La riga è l'unico Box con `width`: la sua larghezza è la somma dei figli più le spaziature.
      const row = (await ui.findAll({ type: 'Box' })).find(one => one.props.width === bodyColumns)
      expect(row).toBeDefined()
      expect(widthOf(row?.children ?? [], 1)).toBeLessThanOrEqual(bodyColumns)
      expect(measureTree(await ui.drawn()).depth).toBeLessThanOrEqual(32)
      await ui.unmount()
    }
  }
})

test('banda: mentre il modello lavora, il pallino cambia', async ($, on) => {
  engineBelow(on)
  const w = world(on)
  await start($)
  await someCalls($, w)
  const idle = await mountBand($, 'terminal')
  expect(await idle.find({ type: 'Text', text: '○' })).toBeDefined()
  const busy = await mountBand($, 'terminal', { isWorking: true })
  expect(await busy.find({ type: 'Text', text: '●' })).toBeDefined()
})
