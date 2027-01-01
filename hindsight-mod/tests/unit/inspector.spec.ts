import { expect, test } from 'bun:test'
import { register } from '../../hooks/register'
import { versions } from './versions'

// La chiusura dell'Inspector (spec/ui/spec.md §12, §14). Il $ del kit non ha ui.close, quindi qui i gestori di register
// girano con un $ finto: il solo test di register.ts fuori dal kit.
const NOW = Date.UTC(2026, 11, 29, 8)
const PANE = { id: 'hindsight-debug' }
type Hook = ($: unknown, e: unknown, next: (e: unknown) => Promise<unknown>) => Promise<unknown>

function world(id: string, refuse?: string) {
  const store = new Map<string, unknown>()
  const ver = versions(store)
  const files = new Map<string, string>()
  const opened: unknown[] = []
  // Finché c'è, $.session.id() aspetta: un gestore fermo tiene ferma la coda degli eventi.
  let held: Promise<void> | undefined
  const read = async (path: string) => {
    const text = files.get(path)
    if (text === undefined) throw new Error('ENOENT')
    return text
  }
  const $ = {
    plugin: { root: '/plugin', name: 'hindsight-mod' },
    session: { id: async () => (await held, id), surfaces: async () => ['terminal'], repo: async () => null, root: async () => '/w', cwd: async () => '/w', usage: async () => ({}) },
    clock: {
      now: async () => NOW,
      sleep: async () => undefined,
      after: (_: number, fn: () => void) => {
        const timer = setTimeout(fn, 0)
        return { cancel: () => clearTimeout(timer) }
      },
      every: () => ({ cancel: () => undefined }),
    },
    fs: { read, stat: read, exists: async (path: string) => files.has(path), write: async (path: string, text: string) => void files.set(path, text) },
    store: {
      keys: async () => [...store.keys()],
      get: async (k: string, o?: { isVersioned?: boolean }) => (o?.isVersioned ? ver.port.getVersioned(k) : store.get(k)),
      set: async (k: string, v: unknown, o?: { ifVersion?: number }) => {
        if (k === refuse) throw new Error('store pieno')
        return { isSet: o?.ifVersion === undefined ? (store.set(k, v), true) : await ver.port.setIf(k, v, o.ifVersion) }
      },
      delete: async (k: string, o?: { ifVersion?: number }) => ({ isDeleted: o?.ifVersion === undefined ? store.delete(k) : await ver.port.deleteIf(k, o.ifVersion) }),
    },
    ui: {
      open: async (e: unknown) => (opened.push(e), { isPlaced: true }),
      panes: async () => [],
      invalidate: () => undefined,
      status: () => undefined,
      resolve: () => ({ Box: (p: unknown) => p, Text: (p: unknown) => p, Code: (p: unknown) => p }),
    },
    command: { register: async () => undefined },
  }
  const hooks: { event: string; match: Record<string, unknown>; hook: Hook }[] = []
  const on = (event: string, ...rest: unknown[]) => void hooks.push({ event, match: rest.length > 1 ? (rest[0] as Record<string, unknown>) : {}, hook: rest.at(-1) as Hook })
  register(on as never, { debug_panel: 'auto', recall_mode: 'shadow', recall_banks: 'core' } as never)
  const run = (event: string, match: Record<string, unknown>, e: unknown) => {
    const found = hooks.find(h => h.event === event && Object.entries(match).every(([k, v]) => h.match[k] === v))
    if (!found) throw new Error(`nessun gestore: ${event} ${JSON.stringify(match)}`)
    return found.hook($, e, async x => x)
  }
  const settle = () => new Promise(done => setTimeout(done, 20))
  return {
    store,
    opened,
    settle,
    hold: () => {
      let release = () => {}
      held = new Promise(done => (release = done))
      return () => ((held = undefined), release())
    },
    end: () => run('session.end', {}, { sessionId: id, reason: 'exit' }),
    names: () => [...files.values()].flatMap(t => t.trimEnd().split('\n').map(l => JSON.parse(l).event as string)),
    // Un prompt corto: l'evento recall_skip, che con debug_panel auto apre l'Inspector.
    prompt: async () => (await run('prompt.submit', {}, { text: 'ciao', origin: { kind: 'composer' } }), await settle()),
    draw: () => run('ui.render', { requestId: PANE.id }, { requestId: PANE.id }),
    close: async (kind: 'person' | 'plugin') => (await run('ui.close', PANE, { ...PANE, origin: { kind } }), await settle()),
    errors: () => [...files.values()].flatMap(t => t.trimEnd().split('\n').map(l => JSON.parse(l))).filter(e => e.event === 'ui_error'),
  }
}

test('la chiusura della persona scrive la chiave nello stato della sessione, e la mod non riapre l Inspector', async () => {
  const w = world('chiusa-a-mano')
  await w.prompt()
  expect(w.opened).toEqual([{ id: 'hindsight-debug', title: 'Hindsight · debug' }])
  await w.draw()
  await w.close('person')
  expect(w.store.get('s:chiusa-a-mano:ui:debug-closed')).toBe(true)
  await w.prompt()
  expect(w.opened.length).toBe(1)
  expect(w.errors()).toEqual([])
})

test('la chiusura della persona prima di ogni apertura della mod vale lo stesso', async () => {
  const w = world('chiusa-prima')
  await w.close('person')
  expect(w.store.get('s:chiusa-prima:ui:debug-closed')).toBe(true)
  await w.prompt()
  expect(w.opened).toEqual([])
})

test('una chiusura che non è della persona non scrive la chiave, e la mod può aprire di nuovo l Inspector', async () => {
  const w = world('chiusa-dalla-mod')
  await w.draw()
  await w.prompt()
  expect(w.opened).toEqual([])
  await w.close('plugin')
  expect([...w.store.keys()].filter(k => k.includes('ui:'))).toEqual([])
  await w.prompt()
  expect(w.opened.length).toBe(1)
})

test('una chiusura che lo store rifiuta vale in memoria: ui_error con where close, e la mod non riapre l Inspector', async () => {
  const key = 's:rifiutata:ui:debug-closed'
  const w = world('rifiutata', key)
  await w.close('person')
  await w.prompt()
  expect(w.opened).toEqual([])
  expect(w.store.has(key)).toBe(false)
  expect(w.errors()).toMatchObject([{ where: 'close', error: `set ${key}: store pieno` }])
})

// Il prompt aspetta l'id della sessione e tiene ferma la coda: la chiusura del pannello arriva prima che la mod abbia chiuso
// la sessione, e il controllo sulla sessione chiusa vale dopo (ICH-266).
test('una chiusura arrivata dietro un session.end fermo in coda non riapre la sessione chiusa', async () => {
  const w = world('chiusa-in-coda')
  await w.prompt()
  const release = w.hold()
  const prompt = w.prompt()
  const end = w.end()
  const close = w.close('person')
  release()
  await Promise.all([prompt, end, close])
  await w.settle()
  expect([...w.store.keys()]).toEqual([])
  expect(w.names().filter(e => e === 'session_start').length).toBe(1)
})
