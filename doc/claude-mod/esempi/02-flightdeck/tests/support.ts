// Attrezzatura comune dei test dell'adattatore.
//
// Sotto i plugin il kit non risponde a nulla: ogni chiamata di `$` che il
// plugin fa (store, fs, ui.panes, ...) deve trovare uno stub registrato con
// `on` PRIMA della prima chiamata. `world(on)` li registra tutti in un posto:
//  - clock in memoria (`mock.clock`): il tempo si muove solo con `advance`;
//  - uno store in memoria scritto a mano (così si può osservare cosa viene
//    salvato; `mock.store` non lo permette);
//  - fs.write catturato: è il canale con cui i test leggono lo stato (lo
//    snapshot JSON), perché `$.state` non è esposto sul `$` del test;
//  - ui.open/close/panes con un insieme di pannelli aperti, come il motore.

import { mock } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import type { On, RenderSurface } from 'claude-code'

export const T0 = 1_700_000_000_000

export type World = {
  clock: MockClock
  /** Ogni fs.write ricevuto, nell'ordine. */
  writes: { path: string; text: string }[]
  /** Ogni toast mostrato. */
  toasts: string[]
  /** Lo store del plugin. */
  kv: Map<string, unknown>
  /** Id dei pannelli aperti. */
  open: Set<string>
  /** Quante volte il plugin ha chiesto l'elenco dei pannelli: una volta per battito del timer. */
  panesCalls: { count: number }
  /** Quanto dura una chiamata di strumento simulata. */
  toolMs: number
  /** Fa fallire fs.write. */
  failWrites: { on: boolean }
  /** File che "esistono già" sul disco finto, per suffisso del percorso: contenuto di testo, o null = cartella. */
  files: Map<string, string | null>
  /** Fa lanciare il "motore" sotto i plugin quando esegue uno strumento. */
  toolThrows: { on: boolean }
}

export type WorldOptions = {
  now?: number
  store?: Record<string, unknown>
  surface?: RenderSurface
  toolMs?: number
}

export function world(on: On, options: WorldOptions = {}): World {
  const clock = mock.clock(on, { now: options.now ?? T0 })
  const w: World = {
    clock,
    writes: [],
    toasts: [],
    kv: new Map(Object.entries(options.store ?? {})),
    open: new Set(),
    panesCalls: { count: 0 },
    toolMs: options.toolMs ?? 100,
    failWrites: { on: false },
    toolThrows: { on: false },
    files: new Map(),
  }
  const surface = options.surface ?? 'terminal'

  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', () => ({ value: undefined }) as never)
  on('session.surface', () => ({ value: surface }) as never)
  on('session.cwd', () => ({ value: '/work' }) as never)
  on('store.get', (_$, e) => ({ value: w.kv.get(e.key) }) as never)
  on('store.set', (_$, e) => {
    w.kv.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('fs.write', (_$, e) => {
    if (w.failWrites.on) return { deny: 'disco pieno' } as never
    w.writes.push({ path: e.path, text: e.text })
    return { value: undefined } as never
  })
  const found = (path: string): [string, string | null] | undefined => [...w.files.entries()].find(([suffix]) => path.endsWith(suffix))
  on('fs.exists', (_$, e) => ({ value: found(e.path) !== undefined }) as never)
  on('fs.stat', (_$, e) => {
    const file = found(e.path)
    const size = file?.[1]?.length ?? 0
    return { value: { kind: file?.[1] === null ? 'dir' : 'file', size, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.read', (_$, e) => ({ value: found(e.path)?.[1] ?? '' }) as never)
  on('ui.toast', (_$, e) => {
    w.toasts.push(e.text)
    return { value: undefined } as never
  })
  on('ui.log', () => ({ value: undefined }) as never)
  on('ui.open', (_$, e) => {
    w.open.add(e.id)
    return { value: { isPlaced: true } } as never
  })
  on('ui.close', (_$, e) => {
    w.open.delete(e.id)
    return { value: undefined } as never
  })
  on('ui.panes', () => {
    w.panesCalls.count += 1
    const panes = [...w.open].map(id => ({ id, title: id, isShown: true, isFocused: false, isPlaced: true }))
    return { value: panes } as never
  })

  // Il "motore" sotto i plugin: ogni chiamata di strumento dura `toolMs` sul clock finto,
  // e il comando decide l'esito ('boom' = errore dello strumento, 'nope' = negata).
  on('tool.call', async (_$, e) => {
    if (w.toolThrows.on) throw new Error('crollo del motore')
    await clock.sleep(w.toolMs)
    const command = 'command' in e && typeof e.command === 'string' ? e.command : ''
    if (command.includes('boom')) return { result: 'failed', isError: true } as never
    if (command.includes('nope')) return { deny: 'bloccata dalla policy' } as never
    return { result: { stdout: 'ok' } } as never
  })
  return w
}

/** Avvia la sessione come il motore: interattiva, sul terminale. */
export async function start($: Engine, isInteractive = true): Promise<void> {
  await $.session.start({ cwd: '/work', surface: 'terminal', isInteractive } as never)
}

/** Una chiamata di strumento completa: parte, il tempo scorre, finisce. */
export async function runTool($: Engine, w: World, input: Record<string, unknown>): Promise<unknown> {
  // L'esito si aggancia subito: una promessa che rifiuta prima di essere attesa
  // verrebbe segnalata come "rifiuto non gestito".
  const settled = $.tool.call(input as never).then(
    value => ({ value }),
    (error: unknown) => ({ error }),
  )
  await w.clock.advance(w.toolMs)
  const outcome = await settled
  if ('error' in outcome) throw outcome.error
  return outcome.value
}

export const bash = (command: string): Record<string, unknown> => ({ tool: 'Bash', command })

/** Esporta lo snapshot via comando e lo restituisce già analizzato. */
export async function snapshot($: Engine, w: World, args = 'export snap.json'): Promise<Record<string, any>> {
  const before = w.writes.length
  await $.command.run({ command: 'flightdeck', args } as never)
  const written = w.writes[before]
  if (written === undefined) throw new Error('nessuno snapshot scritto')
  return JSON.parse(written.text) as Record<string, any>
}

export const PANE_PROPS = {
  title: 'flightdeck',
  isFocused: false,
  bodyColumns: 80,
  placement: 'inline',
  scroll: { offset: 0, bodyRows: 30 },
  view: {},
} as const

export const BAND_PROPS = {
  hasSurvey: false,
  isWorking: false,
  maxRows: 8,
  bodyColumns: 80,
  scroll: { offset: 0, bodyRows: 8 },
  view: {},
} as const

/** Percorre un albero disegnato e ne misura profondità e testo (i due limiti del motore). */
export function measureTree(node: unknown): { depth: number; chars: number } {
  if (typeof node === 'string') return { depth: 0, chars: node.length }
  if (Array.isArray(node)) return node.reduce((acc, one) => merge(acc, measureTree(one)), { depth: 0, chars: 0 })
  if (typeof node === 'object' && node !== null) {
    const children = (node as { children?: unknown }).children
    const inner = measureTree(children ?? [])
    // Il motore conta i testi nell'ordine scritto: figli, ma anche etichette dei Button, testi alternativi
    // e opzioni dei Select (Svg e Raster hanno limiti propri). Contarli qui evita di sottostimare le righe-bottone.
    return { depth: inner.depth + 1, chars: inner.chars + propChars((node as { props?: unknown }).props) }
  }
  return { depth: 0, chars: 0 }
}

const TEXT_PROPS = ['label', 'alt', 'text', 'placeholder', 'title'] as const

/** Caratteri di testo portati dalle proprietà (etichette, alt, opzioni), non dai figli. */
function propChars(props: unknown): number {
  if (typeof props !== 'object' || props === null) return 0
  const bag = props as Record<string, unknown>
  let total = 0
  for (const key of TEXT_PROPS) if (typeof bag[key] === 'string') total += (bag[key] as string).length
  if (Array.isArray(bag.options)) {
    for (const option of bag.options) {
      const label = (option as { label?: unknown } | null)?.label
      if (typeof label === 'string') total += label.length
    }
  }
  return total
}

const merge = (a: { depth: number; chars: number }, b: { depth: number; chars: number }) => ({
  depth: Math.max(a.depth, b.depth),
  chars: a.chars + b.chars,
})

/**
 * Consuma uno stream (turn.step) a mano e restituisce i pezzi e il valore di
 * ritorno. Si usa `next()` e non `stream.result`: nella 2.1.296 il kit lascia
 * `result` non valorizzato, mentre il valore di ritorno del generatore arriva
 * corretto in `done: true`.
 */
export async function drain(stream: AsyncGenerator<unknown, unknown>): Promise<{ chunks: unknown[]; result: unknown }> {
  const chunks: unknown[] = []
  for (;;) {
    const step = await stream.next()
    if (step.done === true) return { chunks, result: step.value }
    chunks.push(step.value)
  }
}
