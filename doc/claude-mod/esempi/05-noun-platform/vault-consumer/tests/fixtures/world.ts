// Il mondo sotto le mod del consumer: orologio finto, directory di lavoro e un "core" degli strumenti.
// Le hook registrate dal test con `on(...)` stanno SOTTO tutte le mod: `useCore` è quindi il fondo della
// catena `tool.call` (dove nel programma vero c'è il core: permessi, esecuzione), e conta quante volte
// uno strumento è stato davvero eseguito: è il modo di vedere una hit (lo strumento NON gira).
import { mock } from 'claude-code/testing'
import type { Engine, Plugin } from 'claude-code/testing'
import type { On } from 'claude-code'

export const T0 = 1_700_000_000_000
export const CWD = '/work/project'

export type Run = { tool: string; input: Record<string, unknown> }

/** Come risponde il core a uno strumento. `isReadOnly` imita la dichiarazione del core (solo Grep, Glob, WebFetch, Read...). */
export type CoreAnswer =
  | { result: unknown; isReadOnly?: true }
  | { deny: string }
  | { result: unknown; isError: true }

const READ_ONLY = new Set(['Grep', 'Glob', 'WebFetch', 'Read'])

export function useWorld(on: On, options: { cwd?: string } = {}) {
  const clock = mock.clock(on, { now: T0 })
  const registered: string[] = []
  // Le righe che le mod scrivono con `$.ui.log`: senza un fondo il kit le segnala come "dropped".
  const logs: { text: string; to: string }[] = []
  on('ui.log', (_$, e) => {
    logs.push({ text: e.text, to: e.to })
    return { value: undefined }
  })
  on('session.cwd', () => ({ value: options.cwd ?? CWD }))
  // Il fondo di `session.start` e di `command.register`: il programma vero registra i comandi, qui li annotiamo.
  on('session.start', () => ({ cwd: options.cwd ?? CWD }))
  on('command.register', (_$, e) => {
    registered.push(e.name)
    return { value: { command: e.name } }
  })
  return { clock, registered, logs }
}

/**
 * Il fondo della catena. `answer` decide la risposta di ogni esecuzione; per default restituisce un risultato
 * che porta il numero d'ordine dell'esecuzione, così due esecuzioni producono risultati DIVERSI (utile per
 * distinguere "servito dalla cache" da "rieseguito" e per misurare la cache stantia in modalità observe).
 */
export function useCore(on: On, answer?: (run: Run, index: number) => CoreAnswer) {
  const runs: Run[] = []
  on('tool.call', (_$, e) => {
    const { tool, tool_use_id: _id, ...input } = e as { tool: string; tool_use_id: string } & Record<string, unknown>
    const run: Run = { tool, input }
    runs.push(run)
    const given = answer?.(run, runs.length)
    if (given !== undefined) {
      if ('deny' in given) return { deny: given.deny }
      if ('isError' in given) return { isError: true, result: given.result, text: 'errore dello strumento' }
      return given.isReadOnly === true
        ? { result: given.result, text: JSON.stringify(given.result), isReadOnly: true }
        : { result: given.result, text: JSON.stringify(given.result) }
    }
    const result = { tool, n: runs.length }
    return READ_ONLY.has(tool)
      ? { result, text: JSON.stringify(result), isReadOnly: true as const }
      : { result, text: JSON.stringify(result) }
  })
  return { runs, count: (tool?: string) => runs.filter(run => tool === undefined || run.tool === tool).length }
}

export const grep = ($: Engine, pattern: string, path?: string) =>
  $.tool.call(path === undefined ? { tool: 'Grep', pattern } : { tool: 'Grep', pattern, path })

export const glob = ($: Engine, pattern: string) => $.tool.call({ tool: 'Glob', pattern })

export const edit = ($: Engine, file_path = 'a.ts') =>
  $.tool.call({ tool: 'Edit', file_path, old_string: 'a', new_string: 'b' })

/** Esegue un comando slash e ne restituisce il testo. */
export async function slash($: Engine, command: string, args = ''): Promise<string> {
  const out = await $.command.run({
    command,
    args,
    origin: { kind: 'sdk' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  return out.text ?? ''
}

export type Peek = {
  rows: Record<string, { version: number; value: { tool: string; input: string; result: unknown; storedAt: number } }>
  configured: Record<string, Record<string, unknown>>
}

/** Cosa c'è nel vault finto (solo con `fakeProvider` caricato). */
export async function peek($: Engine): Promise<Peek> {
  return JSON.parse(await slash($, 'peek')) as Peek
}

/** Avvia la sessione come fa il programma: registra il comando e fa partire la verifica del provider. */
export async function startSession($: Engine): Promise<void> {
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: CWD })
}

/**
 * Una mod che legge `$.state` del consumer, come farebbe una barra di stato: il `$` del test non ha `state`,
 * quindi si legge da dentro una mod. `plugin` e `key` sono letterali, come richiede il validatore.
 */
export const stateReader: Plugin = {
  name: 'state-reader',
  tier: 'user',
  register(on) {
    on('command.run', { command: 'read-stats' }, async $ => {
      const held = await $.state.get({ plugin: 'vault-consumer', key: 'stats' })
      return { text: JSON.stringify(held) }
    })
  },
}

/** I contatori pubblicati dal consumer, come li vede un altro plugin (richiede `stateReader` tra i plugin). */
export async function readStats($: Engine): Promise<{ value?: Record<string, number>; version: number }> {
  return JSON.parse(await slash($, 'read-stats')) as { value?: Record<string, number>; version: number }
}
