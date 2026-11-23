// Le viste come funzioni pure: si chiamano con costruttori FINTI, senza motore.
// Serve a provare ciò che il kit non può mostrare: il ripiego quando un
// elemento manca dalla tabella della superficie (Raster, Svg).

import { expect, test } from 'claude-code/testing'
import { barsRaster } from '../hooks/core/chart'
import { layoutFor } from '../hooks/core/layout'
import { DEFAULT_VIEW, EMPTY_RING, type FlightEntry } from '../hooks/core/model'
import { aggregate } from '../hooks/core/stats'
import { bandBudget, bandView } from '../hooks/views/band'
import { desktopView, mobileView, terminalView, vscodeView } from '../hooks/views/pane'
import type { Actions, BandModel, PaneModel } from '../hooks/views/types'

type Fake = { type: string; props: Record<string, unknown>; children: unknown[] }

const fake = (type: string) => (props: Record<string, unknown>): Fake => {
  const { children, ...rest } = props
  return { type, props: rest, children: [children].flat(Infinity).filter(one => one !== undefined && one !== null && one !== false) }
}

const BASE = { Box: fake('Box'), Text: fake('Text'), Button: fake('Button'), Link: fake('Link'), Code: fake('Code'), Markdown: fake('Markdown') }
const RICH = { ...BASE, Input: fake('Input'), Select: fake('Select') }

const types = (node: unknown, found = new Set<string>()): Set<string> => {
  if (typeof node !== 'object' || node === null) return found
  const one = node as Fake
  found.add(one.type)
  for (const child of one.children ?? []) types(child, found)
  return found
}

const NOOP: Actions = {
  setKind: () => undefined,
  setOutcome: () => undefined,
  setText: () => undefined,
  cycleKind: () => undefined,
  cycleOutcome: () => undefined,
  cycleWindow: () => undefined,
  select: () => undefined,
  toggleFreeze: () => undefined,
  exportSnapshot: () => undefined,
  clear: () => undefined,
  close: () => undefined,
}

const NOW = 5_000_000
const items: FlightEntry[] = Array.from({ length: 6 }, (_, i) => ({
  id: i + 1,
  at: NOW - 60_000 + i * 9000,
  kind: 'tool',
  name: i % 2 === 0 ? 'Bash' : 'Read',
  ms: 120 + i * 40,
  outcome: i === 3 ? 'error' : 'ok',
  note: 'git',
  agent: '',
}))

const stats = aggregate(items, { now: NOW, windowMs: 5 * 60_000, buckets: 24, topN: 6 })

function paneModel(over: Partial<PaneModel> = {}, columns = 100, rows = 30): PaneModel {
  const layout = layoutFor({ columns, rows, hasSelection: false })
  return {
    view: DEFAULT_VIEW,
    stats,
    totals: { ...EMPTY_RING.totals, tools: 6, toolErrors: 1 },
    dropped: 0,
    rows: items,
    matching: items.length,
    buffered: items.length,
    selected: undefined,
    live: [],
    now: NOW,
    layout,
    isFrozen: false,
    isClearArmed: false,
    actions: NOOP,
    ...over,
  }
}

test('vista terminale: con Raster disegna il Raster; se la tabella non lo ha ripiega sulla sparkline di testo', () => {
  const withRaster = terminalView({ ...RICH, Raster: fake('Raster'), Image: fake('Image'), Client: fake('Client') } as never, paneModel())
  expect(types(withRaster).has('Raster')).toBe(true)
  const without = terminalView({ ...RICH } as never, paneModel())
  expect(types(without).has('Raster')).toBe(false)
  expect(JSON.stringify(without)).toMatch(/[▁-█]/)
})

test('vista desktop: con Svg disegna il vettoriale; senza ripiega sul testo; compatta non usa mai Svg', () => {
  const svg = fake('Svg')
  expect(types(desktopView({ ...RICH, Svg: svg, Client: fake('Client') } as never, paneModel())).has('Svg')).toBe(true)
  expect(types(desktopView({ ...RICH, Client: fake('Client') } as never, paneModel())).has('Svg')).toBe(false)
  const compact = paneModel({}, 40, 8)
  expect(compact.layout.compact).toBe(true)
  expect(types(desktopView({ ...RICH, Svg: svg, Client: fake('Client') } as never, compact)).has('Svg')).toBe(false)
})

test('viste vscode e mobile: mai grafici; mobile non usa Input né Select', () => {
  const vscode = types(vscodeView({ ...RICH, Svg: fake('Svg') } as never, paneModel()))
  expect(vscode.has('Svg')).toBe(false)
  expect(vscode.has('Select')).toBe(true)
  const mobile = types(mobileView({ ...BASE, Svg: fake('Svg') } as never, paneModel()))
  expect(mobile.has('Svg')).toBe(false)
  expect(mobile.has('Input')).toBe(false)
  expect(mobile.has('Select')).toBe(false)
})

test('viste: i Button hanno key uniche e sempre presenti (un Button senza onPress farebbe scartare l\'hook)', () => {
  const keys: string[] = []
  const collect = (node: unknown): void => {
    if (typeof node !== 'object' || node === null) return
    const one = node as Fake
    if (one.type === 'Button') {
      keys.push(String(one.props.key))
      expect(typeof one.props.onPress).toBe('function')
    }
    one.children.forEach(collect)
  }
  collect(terminalView({ ...RICH, Raster: fake('Raster') } as never, paneModel({ selected: items[2], view: { ...DEFAULT_VIEW, selectedId: 3 } })))
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys).toEqual(expect.arrayContaining(['act:freeze', 'act:window', 'act:export', 'act:clear', 'act:close', 'detail:close', 'row:1', 'row:6']))
})

test('viste: pannello vuoto, nessuna corrispondenza e voce selezionata uscita dal buffer', () => {
  const empty = JSON.stringify(terminalView(RICH as never, paneModel({ rows: [], matching: 0, buffered: 0 })))
  expect(empty).toContain('Nessuna attività')
  const none = JSON.stringify(terminalView(RICH as never, paneModel({ rows: [], matching: 0 })))
  expect(none).toContain('Nessuna voce corrisponde')
  const evicted = JSON.stringify(terminalView(RICH as never, paneModel({ view: { ...DEFAULT_VIEW, selectedId: 99 }, selected: undefined })))
  expect(evicted).toContain('uscita dal buffer')
})

test('viste: la conferma di "svuota" cambia l\'etichetta del bottone', () => {
  const idle = JSON.stringify(terminalView(RICH as never, paneModel({ isClearArmed: false })))
  const armed = JSON.stringify(terminalView(RICH as never, paneModel({ isClearArmed: true })))
  expect(idle).not.toContain('premi ancora')
  expect(armed).toContain('premi ancora')
})

test('banda: il budget di larghezza toglie prima la sparkline, poi i KPI, e non supera mai la larghezza', () => {
  for (const width of [10, 20, 24, 30, 40, 60, 80, 200]) {
    const budget = bandBudget(width)
    const buttonCols = 3 + budget.label.length
    const used = 2 + budget.sparkCells + (budget.sparkCells > 0 ? 1 : 0) + budget.kpiWidth + 1 + buttonCols
    if (width >= 20) expect(used).toBeLessThanOrEqual(width)
  }
  expect(bandBudget(24).sparkCells).toBeLessThan(bandBudget(80).sparkCells)
  expect(bandBudget(80).label).toBe('flightdeck')
  expect(bandBudget(40).label).toBe('fd')
})

test('banda: restituisce sempre `below` tra i figli, anche con tutti i KPI tolti', () => {
  const model: BandModel = { stats, totals: EMPTY_RING.totals, live: [], isWorking: false, width: 12, actions: { toggle: () => undefined } }
  const tree = bandView(BASE as never, model, 'SOTTO' as never)
  expect(JSON.stringify(tree)).toContain('SOTTO')
  expect(types(tree).has('Button')).toBe(true)
})

test('raster: il grafico del pannello è lo stesso che produce barsRaster per quella larghezza', () => {
  const model = paneModel()
  const tree = terminalView({ ...RICH, Raster: fake('Raster') } as never, model)
  const find = (node: unknown): Fake | undefined => {
    if (typeof node !== 'object' || node === null) return undefined
    const one = node as Fake
    if (one.type === 'Raster') return one
    for (const child of one.children) {
      const hit = find(child)
      if (hit !== undefined) return hit
    }
    return undefined
  }
  const raster = find(tree)
  expect(raster?.props.rows).toBe(model.layout.chartRows)
  expect(raster?.props.columns).toBeLessThanOrEqual(model.layout.width)
  expect(raster?.props.columns).toBe(barsRaster(stats.buckets, model.layout.chartRows, model.layout.barWidth).columns)
})
