// Il "mondo" sotto il plugin nei test: tutto cio' che `$` chiederebbe all'host
// (id di sessione, cartelle, variabili d'ambiente, file, stat, dialog) risposto
// da stub registrati con `on`. Gli stub stanno SOTTO il plugin e vanno
// registrati prima della prima chiamata su `$`, che carica il plugin.

import type { On } from 'claude-code'
import { mock } from 'claude-code/testing'

export type World = {
  sid?: string
  cwd?: string
  root?: string
  /** Variabili d'ambiente visibili al plugin (HOME / USERPROFILE / TEMP...). */
  env?: Record<string, string>
  /** Contenuto iniziale di `$.store`. */
  store?: Record<string, unknown>
  /** File leggibili con `$.fs.read`. */
  files?: Record<string, string>
  /** Percorsi esistenti per `$.fs.exists`. */
  exists?: readonly string[]
  /** `$.fs.stat(path, { resolve: true })`: percorso -> realPath. Cio' che non c'e' rifiuta (ENOENT). */
  real?: Record<string, string>
  /** Nessuna superficie = esecuzione senza interfaccia (-p). */
  interactive?: boolean
  /**
   * Come risponde l'utente alle domande. `string` = etichetta scelta, 'reject' = dialog chiuso,
   * 'hang' = nessuna risposta (la promessa non si risolve mai).
   */
  /** Mentre `broken.on` e' true `session.id` rifiuta: la guardia fallisce e decide il `.catch`. */
  broken?: { on: boolean }
  answer?: (question: string, options: readonly string[]) => string | 'reject' | 'hang'
}

export type Seen = {
  /** Chiamate arrivate fino allo strumento (dopo il plugin). */
  ran: Array<Record<string, unknown>>
  asked: Array<{ question: string; options: readonly string[]; header: string | undefined }>
  status: Array<string | undefined>
  toasts: string[]
  logs: string[]
  writes: Array<{ path: string; text: string }>
  registered: string[]
  storeSets: string[]
  /** Contenuto di `$.store` (si legge e si controlla dal test). */
  store: Record<string, unknown>
  clock: ReturnType<typeof mock.clock>
}

export const POSIX = { cwd: '/home/u/proj', root: '/home/u/proj', env: { HOME: '/home/u', TMPDIR: '/tmp' } } as const
export const WINDOWS = { cwd: 'C:\\Users\\Me\\proj', root: 'C:\\Users\\Me\\proj', env: { USERPROFILE: 'C:\\Users\\Me', TEMP: 'C:\\Users\\Me\\AppData\\Local\\Temp' } } as const

export function stubWorld(on: On, world: World = {}): Seen {
  const seen: Seen = {
    ran: [],
    asked: [],
    status: [],
    toasts: [],
    logs: [],
    writes: [],
    registered: [],
    storeSets: [],
    store: {},
    clock: mock.clock(on, { now: Date.UTC(2026, 9, 10, 12, 0, 0) }),
  }
  const files = world.files ?? {}
  const real = world.real ?? {}
  const exists = world.exists ?? []
  mock.env(on, world.env ?? POSIX.env)
  const store = seen.store
  for (const [key, value] of Object.entries(world.store ?? {})) store[key] = value
  on('store.get', (_$, e) => ({ value: store[e.key] }))
  on('store.set', (_$, e) => {
    store[e.key] = JSON.parse(JSON.stringify(e.value))
    seen.storeSets.push(e.key)
    return { value: undefined }
  })
  on('store.delete', (_$, e) => {
    delete store[e.key]
    return { value: undefined }
  })
  on('store.keys', () => ({ value: Object.keys(store) }))
  on('session.id', () => {
    if (world.broken?.on === true) throw new Error('guasto simulato in session.id')
    return { value: world.sid ?? 'sess1234-aaaa' }
  })
  on('session.cwd', () => ({ value: world.cwd ?? POSIX.cwd }))
  on('session.root', () => ({ value: world.root ?? world.cwd ?? POSIX.root }))
  on('session.surfaces', () => ({ value: world.interactive === false ? [] : ['terminal' as const] }))
  on('command.register', (_$, e) => {
    seen.registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.status', (_$, e) => {
    seen.status.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', (_$, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.log', (_$, e) => {
    seen.logs.push(e.text)
    return { value: undefined }
  })
  on('fs.read', (_$, e) => {
    const text = files[e.path]
    return text === undefined ? { deny: `ENOENT: ${e.path}` } : { value: text }
  })
  on('fs.write', (_$, e) => {
    seen.writes.push({ path: e.path, text: e.text })
    return { value: undefined }
  })
  on('fs.exists', (_$, e) => ({ value: exists.includes(e.path) }))
  on('fs.stat', (_$, e) => {
    const landing = real[e.path]
    if (landing === undefined && !(e.path in files)) return { deny: `ENOENT: ${e.path}` }
    return { value: { kind: 'file' as const, size: 0, mtimeMs: 0, isLink: landing !== undefined, ...(e.resolve ? { realPath: landing ?? e.path } : {}) } }
  })
  on('tool.call', (_$, e) => {
    if (e.tool === 'AskUserQuestion') {
      const q = e.questions[0]
      const question = q === undefined ? '' : q.question
      const options = q === undefined ? [] : q.options.map(o => o.label)
      seen.asked.push({ question, options, header: q?.header })
      const reply = world.answer === undefined ? 'Nega' : world.answer(question, options)
      if (reply === 'hang') return new Promise<never>(() => undefined)
      if (reply === 'reject') return { deny: 'dialog chiuso' } as never
      return { result: { questions: e.questions, answers: { [question]: reply } } } as never
    }
    seen.ran.push({ ...e })
    return { result: 'eseguito' } as never
  })
  return seen
}
