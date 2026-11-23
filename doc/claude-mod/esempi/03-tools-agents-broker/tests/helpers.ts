// Utilita dei test: uno Storage in memoria che si comporta come `$.store` (i valori fanno un
// giro per JSON), una configurazione di base e porte finte per provare il core senza il motore.

import type { BrokerGrants, BrokerTurn } from '../types/index'
import type { AuditEntry } from '../hooks/core/audit'
import { DEFAULT_CONFIG } from '../hooks/core/config'
import type { BrokerConfig } from '../hooks/core/config'
import type { Ports } from '../hooks/core/handler'
import type { Note } from '../hooks/core/notes'
import type { Access } from '../hooks/core/specs'
import type { Storage } from '../hooks/core/storage'
import { bumpTurn } from '../hooks/core/policy'

export type MemoryStorage = Storage & { dump: () => Record<string, unknown> }

/** Come `$.store`: JSON in e JSON out, `undefined` se manca, chiavi in ordine di inserimento. */
export function memoryStorage(initial: Record<string, unknown> = {}): MemoryStorage {
  const map = new Map<string, string>(Object.entries(initial).map(([key, value]) => [key, JSON.stringify(value)]))
  return {
    get: async key => {
      const raw = map.get(key)
      return raw === undefined ? undefined : (JSON.parse(raw) as unknown)
    },
    set: async (key, value) => {
      map.set(key, JSON.stringify(value))
    },
    delete: async key => {
      map.delete(key)
    },
    keys: async () => [...map.keys()],
    dump: () => Object.fromEntries([...map.entries()].map(([key, raw]) => [key, JSON.parse(raw) as unknown])),
  }
}

/** Configurazione di prova; il tetto di scritture e derivato dal tetto di chiamate, come in parseConfig. */
export function config(overrides: Partial<BrokerConfig> = {}): BrokerConfig {
  const merged = { ...DEFAULT_CONFIG, ...overrides }
  if (overrides.maxCallsPerTurn !== undefined && overrides.maxWritesPerTurn === undefined) merged.maxWritesPerTurn = Math.max(1, Math.floor(merged.maxCallsPerTurn / 3))
  return merged
}

export type FakeWorld = {
  ports: Ports
  storage: MemoryStorage
  audit: AuditEntry[]
  asked: { question: string; options: string[] }[]
  saved: Note[]
  state: { turn: BrokerTurn; grants: BrokerGrants }
}

/** Porte finte: `answers` e la coda delle risposte del dialogo; `null` simula "nessuno a cui chiedere". */
export function fakeWorld(options: { answers?: (string | null)[]; now?: number; storage?: MemoryStorage } = {}): FakeWorld {
  const storage = options.storage ?? memoryStorage()
  const answers = [...(options.answers ?? [])]
  const world: FakeWorld = {
    storage,
    audit: [],
    asked: [],
    saved: [],
    state: { turn: { id: 't1', calls: 0, writes: 0 }, grants: { writes: false } },
    ports: undefined as unknown as Ports,
  }
  world.ports = {
    storage,
    now: () => options.now ?? 1_760_000_000_000,
    bump: async (access: Access) => (world.state.turn = bumpTurn(world.state.turn, access)),
    grants: async () => world.state.grants,
    grantWrites: async () => {
      world.state.grants = { writes: true }
    },
    ask: async (question, choices) => {
      world.asked.push({ question, options: choices })
      const next = answers.shift()
      if (next === undefined || next === null) throw new Error('no one to ask')
      return next
    },
    audit: async entry => {
      world.audit.push(entry)
    },
    afterSave: note => {
      world.saved.push(note)
    },
  }
  return world
}

// --- Per i test attraverso il motore ------------------------------------------------------------

import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'

export type Registered = {
  logs: string[]
  tools: { name: string; isDeferred: unknown; description: string; schema: Record<string, unknown> }[]
  agents: { name: string; tools: readonly string[] | undefined; model: string | undefined }[]
  commands: string[]
  toasts: string[]
}

/** Interruttori che un test gira DOPO la prima chiamata su `$` (le registrazioni con `on` vanno fatte prima). */
export type EngineControl = { toolRegisterFailures: number; clockDown: boolean }

/**
 * Prepara cio che sta SOTTO i plugin (il motore finto): le registrazioni vengono annotate, store e
 * orologio sono in memoria. Va chiamata prima della prima chiamata su `$`. Con `flakyClock` l'orologio non
 * e simulato ma risponde finche `control.clockDown` e falso, poi rifiuta (serve a provare il fail-closed).
 */
export function stubEngine(
  on: On,
  options: { store?: Record<string, unknown>; now?: number; flakyClock?: boolean } = {},
): { registered: Registered; clock: ReturnType<typeof mock.clock>; control: EngineControl } {
  const registered: Registered = { logs: [], tools: [], agents: [], commands: [], toasts: [] }
  const control: EngineControl = { toolRegisterFailures: 0, clockDown: false }
  const now = options.now ?? 1_760_000_000_000
  let clock = {} as ReturnType<typeof mock.clock>
  if (options.flakyClock === true) on('clock.now', () => (control.clockDown ? { deny: 'clock is down' } : { value: now }))
  else clock = mock.clock(on, { now })
  mock.store(on, options.store ?? {})
  on('session.start', () => ({ cwd: '/work' }))
  on('tool.register', (_$, e) => {
    if (control.toolRegisterFailures > 0) {
      control.toolRegisterFailures -= 1
      return { deny: 'engine not ready' }
    }
    registered.tools.push({ name: e.name, isDeferred: e.isDeferred, description: e.description, schema: e.inputSchema })
    return { value: { tool: e.name } }
  })
  on('agent.register', (_$, e) => {
    registered.agents.push({ name: e.name, tools: e.tools, model: e.model })
    return { value: { agent: `tools-agents-broker:${e.name}` } }
  })
  on('command.register', (_$, e) => {
    registered.commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.log', (_$, e) => {
    registered.logs.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', (_$, e) => {
    registered.toasts.push(e.text)
    return { value: undefined }
  })
  return { registered, clock, control }
}

import type { Engine } from 'claude-code/testing'

/** `/broker <args>` come lo lancerebbe l'SDK: restituisce il testo stampato. */
export async function broker($: Engine, args: string): Promise<string> {
  const out = await $.command.run({ command: 'broker', args, origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } })
  return out.text ?? ''
}

export const TOOL = 'mcp__tools-agents-broker__' as const

/** Avvia la sessione come farebbe il motore. */
export async function startSession($: Engine, isInteractive = true): Promise<void> {
  await $.session.start({ cwd: '/work', surface: isInteractive ? 'terminal' : null, isInteractive })
}

/** Il dialogo `$.ui.ask` e una chiamata al tool AskUserQuestion: il test risponde al suo posto. */
export function answerDialogs(on: On, answers: (string | null)[]): { asked: string[] } {
  const asked: string[] = []
  on('tool.call', { tool: 'AskUserQuestion' }, (_$, e) => {
    const question = e.questions[0]?.question ?? ''
    asked.push(question)
    const next = answers.shift()
    if (next === undefined || next === null) return { deny: 'nobody is there to answer' }
    return { result: { questions: e.questions, answers: { [question]: next } } }
  })
  return { asked }
}

/** Il bottom del motore per i turni: i test li raccolgono con `$.turn.start` e `$.turn.complete`. */
export function stubTurns(on: On): void {
  on('turn.start', (_$, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_$, e) => ({ text: e.answer }))
}

/** Estrae l'id `[xxxx]` dal testo di un risultato di tool. */
export function idIn(result: unknown): string {
  const text = typeof result === 'object' && result !== null && 'result' in result ? String((result as { result: unknown }).result) : ''
  const id = /\[([0-9a-z]{4,13})\]/.exec(text)?.[1]
  if (id === undefined) throw new Error(`no note id in: ${JSON.stringify(result)}`)
  return id
}

export type AgentRow = { id: string; description: string; type: string; status: 'pending' | 'running' | 'waiting' | 'completed'; spawnedBy?: string }

/** agent.list finto: i test aggiungono (o cambiano) le righe che il motore vero mostrerebbe. */
export function stubAgentList(on: On): AgentRow[] {
  const rows: AgentRow[] = []
  on('agent.list', () => ({ value: rows }))
  return rows
}

/** Una riga di agent.list per un reviewer avviato da questo plugin. */
export const ours = (id: string): AgentRow => ({ id, description: 'broker review', type: 'tools-agents-broker:reviewer', status: 'completed', spawnedBy: 'tools-agents-broker' })
