import type { On } from 'claude-code'
import { type Engine, expect, test } from 'claude-code/testing'
import { versions } from '../unit/versions'

// $.command.register finto: la registrazione dei comandi della mod riesce (senza, ogni primo evento lascia un ui_error
// nel log). commands riceve ogni richiesta.
const fakeCommands = (on: On, commands: unknown[] = []) => on('command.register', (_, e) => (commands.push(e), { value: { command: e.name } }) as never)

// $ finto: file in memoria, nessun fs, rete o store veri. refuseRead: la prima lettura di quel file rifiuta. commands
// riceve le richieste di $.command.register; con false il test mette il suo hook.
function fakeFs(on: On, files: Map<string, string>, failWrite = false, refuseRead?: string, commands: unknown[] | false = []) {
  if (commands) fakeCommands(on, commands)
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', (_, e) => {
    if (!files.has(e.path)) throw new Error('ENOENT')
    return { value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.read', (_, e) => {
    if (e.path === refuseRead) {
      refuseRead = undefined
      throw new Error('EACCES')
    }
    return { value: files.get(e.path) ?? '' } as never
  })
  // Il timer di 1 s scatta subito: il buffer va nel file a ogni evento.
  on('clock.after', () => ({ value: undefined }) as never)
  on('fs.write', (_, e) => {
    if (failWrite) throw new Error('EACCES')
    files.set(e.path, e.text)
    return { value: undefined } as never
  })
}

// Le risposte di uno store finto sopra una Map, per gli eventi store.get, store.set e store.delete. Il kit non ha uno
// store di fondo: il finto tiene le versioni e risponde { value, version } alla lettura versionata e
// { value: { isSet | isDeleted, version } } alle chiamate condizionali, senza next (ADR 0036, regola 6).
function answers(store: Map<string, unknown>) {
  const ver = versions(store)
  return {
    get: (e: { key: string; isVersioned?: boolean }) => (e.isVersioned ? ver.port.getVersioned(e.key) : { value: store.get(e.key) }) as never,
    set: async (e: { key: string; value: unknown; ifVersion?: number }) => {
      if (e.ifVersion !== undefined) return { value: { isSet: await ver.port.setIf(e.key, e.value, e.ifVersion), version: ver.version(e.key) } } as never
      store.set(e.key, e.value)
      return { value: undefined } as never
    },
    del: async (e: { key: string; ifVersion?: number }) => {
      if (e.ifVersion !== undefined) return { value: { isDeleted: await ver.port.deleteIf(e.key, e.ifVersion), version: ver.version(e.key) } } as never
      store.delete(e.key)
      return { value: undefined } as never
    },
  }
}

// Store finto in memoria; ops riceve "<op> <chiave>" per ogni chiamata, nell'ordine. refuse: le chiavi che set rifiuta.
// reading: prima di ogni lettura di una chiave; se lancia la get rifiuta, se dà una promessa la get la aspetta.
// deleting: prima di ogni cancellazione condizionale, dopo la lettura (un altro processo che scrive in mezzo).
function fakeStore(on: On, store: Map<string, unknown>, ops: string[] = [], refuse?: (key: string) => boolean, reading?: (key: string) => void | Promise<void>, deleting?: (key: string) => void) {
  const a = answers(store)
  on('store.get', (_, e) => {
    ops.push(`get ${e.key}`)
    const held = reading?.(e.key)
    return held ? held.then(() => a.get(e)) : a.get(e)
  })
  on('store.set', (_, e) => {
    ops.push(`set ${e.key}`)
    if (refuse?.(e.key)) throw new Error('store pieno')
    return a.set(e)
  })
  on('store.delete', (_, e) => {
    ops.push(`delete ${e.key}`)
    if (e.ifVersion !== undefined) deleting?.(e.key)
    return a.del(e)
  })
  on('store.keys', () => (ops.push('keys'), { value: [...store.keys()] }) as never)
}

// get e set di uno store finto con le versioni, per i test che scrivono da sé delete e keys: da ICH-677 le chiavi
// ui:lost: si leggono con la versione e si scrivono e si cancellano con ifVersion. Restituisce la delete, normale o
// condizionale, che il gestore store.delete del test chiama dopo il suo rifiuto.
function versionedGetSet(on: On, store: Map<string, unknown>) {
  const a = answers(store)
  on('store.get', (_, e) => a.get(e))
  on('store.set', (_, e) => a.set(e))
  return a.del
}

test('il log della sessione va nel suo file, con session_start e session_end', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 16, 8) }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const paths = [...files.keys()]
  expect(paths.length).toBe(1)
  expect(paths[0]).toMatch(/\/logs\/hindsight-mod-2026-11-16-abcdef12\.jsonl$/)
  const events = (files.get(paths[0] ?? '') ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l).event)
  expect(events).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('un id nuovo dopo /clear apre il file della sessione nuova al primo prompt.submit', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  let id = 'aaaaaaaa11111111'
  on('session.id', () => ({ value: id }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 16, 8) }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)
  await $.session.end({ sessionId: 'bbbbbbbb22222222', reason: 'exit' } as never)

  const byFile = Object.fromEntries([...files].map(([p, t]) => [p.slice(-14), t.split('\n').filter(Boolean).map(l => JSON.parse(l).event)]))
  expect(byFile).toEqual({ 'aaaaaaaa.jsonl': ['session_start', 'config', 'bank'], 'bbbbbbbb.jsonl': ['session_start', 'config', 'bank', 'session_end'] })
})

test('ogni gestore chiama next(e) con l evento invariato, anche quando il log fallisce', async ($, on) => {
  fakeFs(on, new Map(), true)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  const seen: unknown[] = []
  on('session.start', (_, e) => (seen.push(e), { cwd: 'dal-core' }) as never)
  on('prompt.submit', (_, e) => (seen.push(e), { text: 'dal-core' }) as never)
  on('turn.complete', (_, e) => (seen.push(e), { text: 'dal-core', reason: 'answer' }) as never)
  on('session.end', (_, e) => (seen.push(e), e) as never)

  const start = { cwd: '/w', surface: null, isInteractive: true }
  const submit = { text: 'ciao', wait: false, origin: { kind: 'composer' } }
  const turn = { answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' }
  const end = { sessionId: 'abcdef1234567890', reason: 'exit' }
  expect(await $.session.start(start as never)).toMatchObject({ cwd: 'dal-core' })
  expect(await $.prompt.submit(submit as never)).toMatchObject({ text: 'dal-core' })
  expect(await $.turn.complete(turn as never)).toMatchObject({ text: 'dal-core' })
  await $.session.end(end as never)
  expect(seen).toEqual([start, submit, turn, end])
})

test('un id nuovo arriva anche a turn.complete: apre il file della sessione nuova', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  let id = 'aaaaaaaa11111111'
  on('session.id', () => ({ value: id }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 16, 8) }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  id = 'bbbbbbbb22222222'
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await $.session.end({ sessionId: id, reason: 'exit' } as never)

  const byFile = Object.fromEntries([...files].map(([p, t]) => [p.slice(-14), t.split('\n').filter(Boolean).map(l => JSON.parse(l).event)]))
  expect(byFile).toEqual({ 'aaaaaaaa.jsonl': ['session_start', 'config', 'bank'], 'bbbbbbbb.jsonl': ['session_start', 'config', 'bank', 'session_end'] })
})

for (const failing of ['session.id', 'clock.now'] as const)
test(`next(e) arriva anche quando ${failing} rifiuta`, async ($, on) => {
  const calls: string[] = []
  on('fs.write', () => (calls.push('write'), { value: undefined }) as never)
  const fail = () => {
    throw new Error('no')
  }
  on('session.id', failing === 'session.id' ? fail : () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', failing === 'clock.now' ? fail : () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: 'dal-core' }) as never)
  on('prompt.submit', () => ({ text: 'dal-core' }) as never)
  on('session.end', (_, e) => e as never)

  expect(await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)).toMatchObject({ cwd: 'dal-core' })
  expect(await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)).toMatchObject({ text: 'dal-core' })
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(calls).toEqual([])
})

// La mod legge ancora il file del progetto, che può riaccendere il log: nessuna chiamata a fs fuori da quel file.
test('con debug_log_enabled a false nessuna chiamata a fs per il log', { options: { debug_log_enabled: false } }, async ($, on) => {
  const calls: string[] = []
  for (const ev of ['fs.exists', 'fs.stat', 'fs.read', 'fs.write'] as const)
    on(ev, ((_: unknown, e: { path: string }) => {
      if (e.path !== '/w/hindsight-mod.json') calls.push(ev)
      throw new Error('ENOENT')
    }) as never)
  on('session.repo', () => ({ value: { root: '/w', remote: null } }) as never)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(calls).toEqual([])
})

test('con debug_log_dir il log va in quella cartella', { options: { debug_log_dir: '/tmp/hs-log' } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 16, 8) }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect([...files.keys()]).toEqual(['/tmp/hs-log/hindsight-mod-2026-11-16-abcdef12.jsonl'])
})

test('un secondo session.end (/clear e poi /exit) non scrive nel file della sessione chiusa', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 16, 8) }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'clear' } as never)
  await $.session.end({ sessionId: 'bbbbbbbb22222222', reason: 'exit' } as never)

  const events = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l).event))
  expect(events).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

const events = (files: Map<string, string>) =>
  [...files].filter(([p]) => p.endsWith('.jsonl')).flatMap(([, t]) => t.split('\n').filter(Boolean).map(l => JSON.parse(l)))

test('session.start legge /config e il file del progetto e scrive l evento config', { options: { recall_mode: 'shadow', anthropic_api_key: 'sk-ant-abcdefghijklmnopqrstuvwxyz' } }, async ($, on) => {
  const files = new Map<string, string>([['/repo/hindsight-mod.json', '{"recall_mode":"off","retain_mode":"live","api_base":"http://altro","recall_timeout":4}']])
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: 'git@github.com:ichelema/x.git' } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/repo/sub' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/repo/sub', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const config = events(files).find(e => e.event === 'config')
  expect(config.file).toEqual({ path: '/repo/hindsight-mod.json', status: 'read' })
  expect(['recall_mode', 'anthropic_api_key', 'recall_banks'].filter(k => !config.applied.config.includes(k))).toEqual([])
  expect(config.applied.project).toEqual(['recall_mode', 'recall_timeout'])
  expect(config.secrets.anthropic_api_key).toBe('set')
  expect(config.ignored).toEqual([
    { source: 'project', key: 'retain_mode', reason: 'raise_not_allowed' },
    { source: 'project', key: 'api_base', reason: 'blocked' },
  ])
  expect(config.flags).toEqual({ knowledge_page_mode: 'off', failcheck_mode: 'off', recall_mode: 'off', retain_mode: 'off' })
  expect(JSON.stringify([...files.values()])).not.toContain('sk-ant-')
})

test('session.start scrive l evento bank con i bank risolti, slug e identità', { options: { recall_banks: 'auto, core, auto, altro' } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/w/mio-repo', remote: 'https://user:segreto@github.com/o/mio-repo.git' } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w/mio-repo' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w/mio-repo', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const bank = events(files).find(e => e.event === 'bank')
  expect(bank).toMatchObject({
    retain_bank: 'mio-repo',
    recall_banks: ['mio-repo', 'trinity-project', 'altro'],
    slug: 'mio-repo',
    identity: 'github.com/o/mio-repo',
    repo: 'git',
  })
  expect(JSON.stringify([...files.values()])).not.toContain('segreto')
})

for (const remote of [
  'ftp://deploy:segretoSEGRETO99@host/o/r.git',
  'https://deploy:pa/segretoSEGRETO99@host/o/r.git',
  'https://deploy:p@segretoSEGRETO99@host/o/r.git',
  'https://host/o/repo.git?token=segretoSEGRETO99',
])
test(`le credenziali del remote non entrano nel log: ${remote}`, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/w/r', remote } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w/r' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w/r', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  expect(events(files).map(e => e.event)).toContain('bank')
  expect(JSON.stringify([...files.values()]).toLowerCase()).not.toContain('segretosegreto99')
})

test('se repo() rifiuta, l evento bank dice error e i bank vanno nel core', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => {
    throw new Error('git muto')
  })
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  expect(events(files).find(e => e.event === 'bank')).toMatchObject({ retain_bank: 'trinity-project', recall_banks: ['trinity-project'], repo: 'error' })
})

test('un rifiuto di repo() a file invariato dà un evento bank nel core, e il prompt dopo risolve di nuovo', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  let calls = 0
  let fails = false
  on('session.repo', () => {
    calls++
    if (fails) throw new Error('git muto')
    return { value: { root: '/w/x', remote: 'https://github.com/o/x' } } as never
  })
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w/x' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)
  const submit = () => $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)

  await $.session.start({ cwd: '/w/x', surface: null, isInteractive: true } as never)
  await submit()
  fails = true
  await submit()
  await submit()
  fails = false
  await submit()
  await submit()
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  // Ogni rifiuto scrive il suo evento bank, anche se il risultato è uguale al precedente.
  expect(calls).toBe(6)
  expect(events(files).filter(e => e.event === 'bank').map(e => [e.retain_bank, e.repo])).toEqual([
    ['x', 'git'],
    ['trinity-project', 'error'],
    ['trinity-project', 'error'],
    ['x', 'git'],
  ])
})

test('a radice invariata un risultato nuovo dà un evento bank: git init, poi git remote add', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  let repo: { root: string; remote: string | null } | null = null
  on('session.repo', () => ({ value: repo }) as never)
  on('session.root', () => ({ value: '/w/x' }) as never)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w/x' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)
  const submit = () => $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)

  await $.session.start({ cwd: '/w/x', surface: null, isInteractive: true } as never)
  await submit()
  repo = { root: '/w/x', remote: null }
  await submit()
  await submit()
  repo = { root: '/w/x', remote: 'git@github.com:o/altro.git' }
  await submit()
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  expect(events(files).map(e => [e.event, e.retain_bank, e.repo])).toEqual([
    ['session_start', undefined, undefined],
    ['config', undefined, undefined],
    ['bank', 'trinity-project', 'none'],
    ['bank', 'x', 'git'],
    ['bank', 'altro', 'git'],
    ['session_end', undefined, undefined],
  ])
})

test('dopo /cd in un altro repo config e bank sono quelli del repo nuovo', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  let repo = { root: '/w/a', remote: 'https://github.com/o/a' }
  on('session.repo', () => ({ value: repo }) as never)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/w/a' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/w/a', surface: null, isInteractive: true } as never)
  repo = { root: '/w/b', remote: 'https://github.com/o/b' }
  await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const log = events(files).filter(e => e.event === 'config' || e.event === 'bank')
  expect(log.map(e => e.file?.path ?? e.retain_bank)).toEqual(['/w/a/hindsight-mod.json', 'a', '/w/b/hindsight-mod.json', 'b'])
})

test('con i flag off nessuna chiamata http.fetch', async ($, on) => {
  const fetched: string[] = []
  on('http.fetch', (_, e) => (fetched.push(e.url), { value: { status: 200, ok: true, text: '{}' } }) as never)
  fakeFs(on, new Map())
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/repo', surface: null, isInteractive: true } as never)
  await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched).toEqual([])
})

test('una modifica al file del progetto vale dal prompt successivo, e solo allora la mod scrive config e bank', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)
  const submit = () => $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)

  await $.session.start({ cwd: '/repo', surface: null, isInteractive: true } as never)
  await submit()
  files.set('/repo/hindsight-mod.json', '{"recall_timeout":4}')
  await submit()
  await submit()
  // Il file spegne il log: l'evento config che lo dice è l'ultima riga, senza bank e session_end.
  files.set('/repo/hindsight-mod.json', '{"debug_log_enabled":false}')
  await submit()
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const log = events(files)
  expect(log.map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'config', 'bank', 'config'])
  expect(log.map(e => e.file?.status)).toEqual([undefined, 'absent', undefined, 'read', undefined, 'read'])
  expect(log[3].applied.project).toEqual(['recall_timeout'])
  expect(log[5].applied.project).toEqual(['debug_log_enabled'])
})

test('session.start e prompt.submit insieme avviano la sessione una volta sola', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)

  await Promise.all([
    $.session.start({ cwd: '/repo', surface: null, isInteractive: true } as never),
    $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never),
  ])
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('il file che riaccende il log a metà sessione lascia nel log config, bank e session_end', { options: { debug_log_enabled: false } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('prompt.submit', () => ({ text: 'ciao' }) as never)
  on('session.end', (_, e) => e as never)

  await $.session.start({ cwd: '/repo', surface: null, isInteractive: true } as never)
  files.set('/repo/hindsight-mod.json', '{"debug_log_enabled":true}')
  await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(events(files).map(e => [e.event, e.applied?.project])).toEqual([['config', ['debug_log_enabled']], ['bank', undefined], ['session_end', undefined]])
})

// Knowledge page (spec/knowledge-page-failcheck/spec.md, «Decisioni sui test», punto di bordo).
// Il runtime dei test ha setTimeout, i tipi della mod no: serve solo per ordinare le risposte finte.
declare const setTimeout: (fn: () => void, ms: number) => unknown
const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms))
// Server finto: ogni pagina esiste, con name e content; fetched raccoglie gli URL chiamati.
function fakePages(on: On, fetched: string[], below = async () => ({ additionalContext: ['sotto'] })) {
  on('http.fetch', (_, e) => {
    fetched.push(e.url)
    const id = /mental-models\/([^?]+)/.exec(e.url)?.[1] ?? ''
    return { value: { status: 200, ok: true, text: JSON.stringify({ name: `Pagina ${id}`, content: `contenuto di ${id}` }) } } as never
  })
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 20, 8) }) as never)
  // Lo sleep della scadenza di fetchWithin risponde dopo la GET finta, così la gara la vince la risposta.
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  // Sotto la mod: l'hook di un altro plugin che lascia la sua voce.
  on('classic.SessionStart', below as never)
}
// Il repo finto è /repo senza remote: il bank del progetto è repo.
const PAGES = [
  'http://127.0.0.1:8888/v1/default/banks/repo/mental-models/user-profile?detail=content',
  'http://127.0.0.1:8888/v1/default/banks/repo/mental-models/project-conventions?detail=content',
]

for (const source of ['startup', 'clear', 'compact'] as const)
test(`con live e ${source} il blocco va in fondo ad additionalContext e la voce sotto resta`, { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map())
  fakePages(on, fetched)

  const r = await $.classic.SessionStart({ source } as never)
  expect(r.additionalContext).toEqual([
    'sotto',
    '## Hindsight knowledge pages (advisory, auto-maintained)\n\n### Pagina user-profile\n\ncontenuto di user-profile\n\n'
      + '### Pagina project-conventions\n\ncontenuto di project-conventions\n\nUse as consultative context. Verify mutable facts against the repo.',
  ])
  expect(fetched).toEqual(PAGES)
})

test('le pagine definite in mental_models del file del progetto vengono dal suo bank', { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map([['/repo/hindsight-mod.json', '{"mental_models":[{"id":"recurring-learnings","source_query":"q"}]}']]))
  fakePages(on, fetched)

  const r = await $.classic.SessionStart({ source: 'startup' } as never)
  expect(fetched).toEqual(['http://127.0.0.1:8888/v1/default/banks/repo/mental-models/recurring-learnings?detail=content'])
  expect(r.additionalContext?.[1]).toContain('### Pagina recurring-learnings\n\ncontenuto di recurring-learnings')
})

for (const source of ['resume', 'fork'] as const)
test(`con ${source} il risultato di next(e) resta com è, senza richieste al server`, { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map())
  fakePages(on, fetched)

  expect(await $.classic.SessionStart({ source } as never)).toEqual({ additionalContext: ['sotto'] })
  expect(fetched).toEqual([])
})

test('con shadow additionalContext resta com è e il log ha l evento knowledge_page', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakePages(on, fetched)
  on('session.end', (_, e) => e as never)

  expect(await $.classic.SessionStart({ source: 'startup' } as never)).toEqual({ additionalContext: ['sotto'] })
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched).toEqual(PAGES)
  const events = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l)))
  const kp = events.filter(e => e.event === 'knowledge_page')
  expect(kp.length).toBe(1)
  expect(kp[0]).toMatchObject({ mode: 'shadow', source: 'startup', banks: ['repo'], outcome: 'would_inject', attempts: 1 })
  expect(kp[0].text).toMatch(/^## Hindsight knowledge pages/)
})

test('con il flag off nessuna chiamata http.fetch, nessuna scrittura nello store, nessuna riga di log', async ($, on) => {
  const fetched: string[] = []
  const stored: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakePages(on, fetched)
  for (const ev of ['store.set', 'store.delete'] as const) on(ev, () => (stored.push(ev), { value: undefined }) as never)

  expect(await $.classic.SessionStart({ source: 'startup' } as never)).toEqual({ additionalContext: ['sotto'] })
  expect(fetched).toEqual([])
  expect(stored).toEqual([])
  expect([...files.keys()]).toEqual([])
})

test('next(e) parte per primo e la mod interroga il server senza aspettarne la fine', { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  const order: string[] = []
  fakeFs(on, new Map())
  // L'hook sotto finisce solo dopo la prima GET: un gestore che aspettasse next(e) non interrogherebbe mai il server.
  fakePages(on, fetched, async () => {
    order.push(`next:${fetched.length}`)
    while (fetched.length === 0) await wait(5)
    order.push('fine di next')
    return { additionalContext: ['sotto'] }
  })

  const r = await $.classic.SessionStart({ source: 'startup' } as never)
  expect(order).toEqual(['next:0', 'fine di next'])
  expect(r.additionalContext?.length).toBe(2)
})

// Dal vivo (2.1.328) classic.SessionStart arriva prima di session.start: la sessione si apre una volta sola.
test('classic.SessionStart e poi session.start con lo stesso id aprono la sessione una volta sola', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakePages(on, fetched)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('session.end', (_, e) => e as never)

  await $.classic.SessionStart({ source: 'startup' } as never)
  await $.session.start({ cwd: '/repo', surface: null, isInteractive: false } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  const events = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l).event))
  expect(events).toEqual(['session_start', 'config', 'bank', 'knowledge_page', 'session_end'])
})

test('se la sessione non si apre (session.id rifiuta) il gestore non usa la config di prima', { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map())
  let fail = false
  on('session.id', () => {
    if (fail) throw new Error('no')
    return { value: 'abcdef1234567890' } as never
  })
  on('http.fetch', (_, e) => (fetched.push(e.url), { value: { status: 200, ok: true, text: '{"content":"c"}' } }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  on('classic.SessionStart', () => ({ additionalContext: ['sotto'] }) as never)

  await $.classic.SessionStart({ source: 'startup' } as never)
  expect(fetched).toEqual(PAGES)
  fail = true
  expect(await $.classic.SessionStart({ source: 'compact' } as never)).toEqual({ additionalContext: ['sotto'] })
  expect(fetched).toEqual(PAGES)
})

test('una sessione chiusa durante l attesa del server non riceve righe dopo session_end', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  // Ogni lettura dell'orologio avanza di 4 s: l'attesa finisce dopo pochi tentativi.
  let t = 0
  on('clock.now', () => ({ value: (t += 4000) }) as never)
  on('clock.sleep', async () => (await wait(20), { value: undefined }) as never)
  on('http.fetch', async () => (await wait(5), { value: { status: 503, ok: false, text: '' } }) as never)
  on('classic.SessionStart', () => ({ additionalContext: ['sotto'] }) as never)
  on('session.end', (_, e) => e as never)

  const kp = $.classic.SessionStart({ source: 'startup' } as never)
  await wait(30)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  expect(await kp).toEqual({ additionalContext: ['sotto'] })
  await wait(50)
  const events = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l).event))
  expect(events).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('il blocco iniettato non si redige, la sua copia nel log sì', { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  on('http.fetch', () => ({ value: { status: 200, ok: true, text: '{"content":"password: supersegreto123"}' } }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('session.end', (_, e) => e as never)

  const r = await $.classic.SessionStart({ source: 'startup' } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  expect(r.additionalContext?.[0]).toContain('password: supersegreto123')
  const kp = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l))).find(e => e.event === 'knowledge_page')
  expect(kp.text).toContain('[REDACTED]')
  expect(kp.text).not.toContain('supersegreto123')
})

test('off nel file del progetto con shadow in /config: nessuna GET e nessun evento knowledge_page', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>([['/repo/hindsight-mod.json', '{"knowledge_page_mode":"off"}']])
  fakeFs(on, files)
  fakePages(on, fetched)
  on('session.end', (_, e) => e as never)

  expect(await $.classic.SessionStart({ source: 'startup' } as never)).toEqual({ additionalContext: ['sotto'] })
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  expect(fetched).toEqual([])
  const events = (files.get([...files.keys()].find(p => p.endsWith('.jsonl')) ?? '') ?? '').split('\n').filter(Boolean).map(l => JSON.parse(l).event)
  expect(events).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

// Corsa del round 2: log.event legge l'orologio prima di mettere la riga nel buffer. L'orologio si blocca proprio
// in quella lettura (la terza dopo la GET dell'unica pagina: fine della gara di fetchWithin, wait_ms, ms dell'evento,
// poi log.event) e session.end arriva lì: knowledge_page deve restare prima di session_end.
test('session.end che arriva mentre la mod scrive knowledge_page non la lascia dopo session_end', { options: { knowledge_page_mode: 'shadow', mental_models_inject_ids: 'user-profile' } }, async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  let armed = -1
  let calls = 0
  let blocked = false
  let release = () => {}
  const gate = new Promise<void>(r => (release = r))
  on('http.fetch', () => ((armed = calls), { value: { status: 200, ok: true, text: '{"content":"c"}' } }) as never)
  on('clock.now', async () => {
    calls++
    if (armed >= 0 && calls === armed + 4) {
      blocked = true
      await gate
    }
    return { value: 0 } as never
  })
  on('classic.SessionStart', () => ({}) as never)
  on('session.end', (_, e) => e as never)

  const kp = $.classic.SessionStart({ source: 'startup' } as never)
  while (!blocked) await wait(5)
  const end = $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  await wait(30)
  release()
  await Promise.all([kp, end])
  await wait(50)
  const events = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l).event))
  expect(events).toEqual(['session_start', 'config', 'bank', 'knowledge_page', 'session_end'])
})

test('dopo /clear la sessione nuova si apre una volta, con il suo knowledge_page', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  let id = 'aaaaaaaa11111111'
  on('session.id', () => ({ value: id }) as never)
  on('http.fetch', (_, e) => (fetched.push(e.url), { value: { status: 200, ok: true, text: '{"content":"c"}' } }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 20, 8) }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  on('classic.SessionStart', () => ({}) as never)
  on('session.start', () => ({ cwd: '/repo' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('session.end', (_, e) => e as never)

  await $.classic.SessionStart({ source: 'startup' } as never)
  await $.session.start({ cwd: '/repo', surface: null, isInteractive: true } as never)
  await $.session.end({ sessionId: id, reason: 'clear' } as never)
  id = 'bbbbbbbb22222222'
  await $.classic.SessionStart({ source: 'clear' } as never)
  await $.prompt.submit({ text: 'ciao', wait: false, origin: { kind: 'composer' } } as never)
  const byFile = Object.fromEntries([...files].map(([p, t]) => [p.slice(-14), t.split('\n').filter(Boolean).map(l => JSON.parse(l).event)]))
  expect(byFile).toEqual({
    'aaaaaaaa.jsonl': ['session_start', 'config', 'bank', 'knowledge_page', 'session_end'],
    'bbbbbbbb.jsonl': ['session_start', 'config', 'bank', 'knowledge_page'],
  })
})

test('compact dopo startup nella stessa sessione: un secondo knowledge_page nello stesso file', { options: { knowledge_page_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakePages(on, fetched)
  on('session.end', (_, e) => e as never)

  await $.classic.SessionStart({ source: 'startup' } as never)
  await $.classic.SessionStart({ source: 'compact' } as never)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  const all = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l)))
  expect(all.map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'knowledge_page', 'knowledge_page', 'session_end'])
  expect(all.filter(e => e.event === 'knowledge_page').map(e => e.source)).toEqual(['startup', 'compact'])
})

test('con live e nessuna pagina valida il risultato sotto resta intero e il log dice empty', { options: { knowledge_page_mode: 'live' } }, async ($, on) => {
  const files = new Map<string, string>()
  const below = { additionalContext: ['sotto'], sessionTitle: 'titolo', initialUserMessage: 'messaggio' }
  fakeFs(on, files)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  on('http.fetch', () => ({ value: { status: 404, ok: false, text: '{"detail":"Not found"}' } }) as never)
  on('classic.SessionStart', () => below as never)
  on('session.end', (_, e) => e as never)

  expect(await $.classic.SessionStart({ source: 'startup' } as never)).toEqual(below)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'other' } as never)
  const kp = [...files.values()].flatMap(t => t.split('\n').filter(Boolean).map(l => JSON.parse(l))).find(e => e.event === 'knowledge_page')
  expect(kp.outcome).toBe('empty')
})

// Failcheck (spec/knowledge-page-failcheck/spec.md §6 e «Decisioni sui test», punto di bordo).
const OPS = JSON.stringify({ operations: [{ created_at: '2026-11-20T07:00:00Z', task_type: 'consolidation', error_message: 'boom' }], total: 1 })
const composer = { text: 'ciao', wait: false, origin: { kind: 'composer' } }
// Server finto delle operazioni fallite; gate trattiene la risposta, sleepMs è la scadenza finta di fetchWithin.
// Con il terminale la sessione ha lo stato in $.store: store e storeOps sono lo store finto e le sue chiamate.
function fakeOps(on: On, fetched: string[], opts: { surfaces?: string[] | (() => string[] | Promise<string[]>); gate?: () => Promise<void>; sleepMs?: number; seen?: unknown[]; store?: Map<string, unknown>; storeOps?: string[] } = {}) {
  fakeStore(on, opts.store ?? new Map(), opts.storeOps)
  on('http.fetch', async (_, e) => {
    fetched.push(e.url)
    await opts.gate?.()
    return { value: { status: 200, ok: true, text: OPS } } as never
  })
  on('session.surfaces', async () => ({ value: typeof opts.surfaces === 'function' ? await opts.surfaces() : (opts.surfaces ?? ['terminal']) }) as never)
  on('session.id', () => ({ value: 'abcdef1234567890' }) as never)
  // Fuori da git: auto vale il core, un solo bank.
  on('session.repo', () => ({ value: null }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 20, 8) }) as never)
  on('clock.sleep', async () => (await wait(opts.sleepMs ?? 50), { value: undefined }) as never)
  on('prompt.submit', (_, e) => (opts.seen?.push(e), { text: 'dal-core' }) as never)
  on('session.end', (_, e) => e as never)
}
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) await wait(10)
}

test('prompt.submit composer con il terminale lancia il failcheck e il prompt non ne aspetta la fine', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const order: string[] = []
  const seen: unknown[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  // La risposta del server arriva solo dopo la fine di prompt.submit: un gestore che aspettasse il controllo
  // vedrebbe la scadenza finta (50 ms) e l'evento direbbe timeout.
  let submitted = false
  fakeOps(on, fetched, { seen, gate: async () => {
    while (!submitted) await wait(2)
    order.push('risposta del server')
  } })

  expect(await $.prompt.submit(composer as never)).toMatchObject({ text: 'dal-core' })
  order.push('fine di prompt.submit')
  submitted = true
  await until(() => events(files).some(e => e.event === 'failcheck') || order.length > 1)
  await until(() => events(files).some(e => e.event === 'failcheck'))
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  expect(seen).toEqual([composer])
  expect(order).toEqual(['fine di prompt.submit', 'risposta del server'])
  expect(fetched).toEqual(['http://127.0.0.1:8888/v1/default/banks/trinity-project/operations?status=failed&limit=100&offset=0'])
  const fc = events(files).filter(e => e.event === 'failcheck')
  expect(fc.length).toBe(1)
  expect(fc[0]).toMatchObject({ mode: 'shadow', banks: [{ bank: 'trinity-project', pages: 1, ops: 1 }], fresh: 1, maint: 1, outcome: 'would_show' })
  expect(fc[0].text).toMatch(/^## ⚠️ Hindsight — anomalie rilevate\n/)
})

for (const [name, submit] of [
  ['origin plugin', { ...composer, origin: { kind: 'plugin', name: 'altra' } }],
  ['origin scheduled-trigger', { ...composer, origin: { kind: 'scheduled-trigger' } }],
  ['isMeta', { ...composer, isMeta: true }],
] as const)
test(`con ${name} nessun controllo, anche con il terminale collegato`, { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched)

  await $.prompt.submit(submit as never)
  await wait(100)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched).toEqual([])
  expect(events(files).filter(e => e.event === 'failcheck')).toEqual([])
})

for (const surfaces of [[], ['mobile']])
test(`in una sessione con le superfici [${surfaces}] il failcheck non gira`, { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched, { surfaces })

  await $.prompt.submit(composer as never)
  await wait(100)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched).toEqual([])
  expect(events(files).filter(e => e.event === 'failcheck')).toEqual([])
})

test('il desktop collegato basta per il failcheck', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map())
  fakeOps(on, fetched, { surfaces: ['desktop'] })

  await $.prompt.submit(composer as never)
  await until(() => fetched.length > 0)
  expect(fetched.length).toBe(1)
})

// Nello store va solo la scheda della sessione (ICH-240), che session.end cancella: il failcheck non scrive niente.
const onlyMeta = ['set s:abcdef1234567890:meta', 'delete s:abcdef1234567890:meta']

test('failcheck off: nessuna chiamata http.fetch, nessuna scrittura del failcheck nello store, nessuna riga di log del failcheck', async ($, on) => {
  const fetched: string[] = []
  const store = new Map<string, unknown>()
  const storeOps: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched, { store, storeOps })

  await $.prompt.submit(composer as never)
  await wait(100)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched).toEqual([])
  expect(storeOps.filter(op => op.startsWith('set') || op.startsWith('delete'))).toEqual(onlyMeta)
  expect(store.size).toBe(0)
  expect(events(files).filter(e => e.event === 'failcheck')).toEqual([])
})

test('shadow: nessuna scrittura del failcheck nello store', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const store = new Map<string, unknown>()
  const storeOps: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched, { store, storeOps })

  await $.prompt.submit(composer as never)
  await until(() => events(files).some(e => e.event === 'failcheck'))
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(fetched.length).toBe(1)
  expect(storeOps.filter(op => op.startsWith('set') || op.startsWith('delete'))).toEqual(onlyMeta)
  expect(store.size).toBe(0)
})

test('un prompt che arriva prima della fine del controllo non ne avvia un altro; quello dopo sì', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  let release = false
  fakeOps(on, fetched, { sleepMs: 2000, gate: async () => {
    while (!release) await wait(2)
  } })

  await $.prompt.submit(composer as never)
  await until(() => fetched.length > 0)
  await $.prompt.submit(composer as never)
  await wait(50)
  expect(fetched.length).toBe(1)
  release = true
  await until(() => events(files).some(e => e.event === 'failcheck'))
  await $.prompt.submit(composer as never)
  await until(() => fetched.length > 1)
  expect(fetched.length).toBe(2)
})

test('session.end durante il controllo: nessuna riga failcheck dopo session_end', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  let release = false
  fakeOps(on, fetched, { sleepMs: 2000, gate: async () => {
    while (!release) await wait(2)
  } })

  await $.prompt.submit(composer as never)
  await until(() => fetched.length > 0)
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  release = true
  await wait(100)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('se surfaces() rifiuta il prompt passa e il prompt dopo fa il controllo', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  fakeFs(on, new Map())
  let fail = true
  fakeOps(on, fetched, { surfaces: () => {
    if (fail) throw new Error('no')
    return ['terminal']
  } })

  expect(await $.prompt.submit(composer as never)).toMatchObject({ text: 'dal-core' })
  await wait(50)
  expect(fetched).toEqual([])
  fail = false
  await $.prompt.submit(composer as never)
  await until(() => fetched.length > 0)
  expect(fetched.length).toBe(1)
})

// Failcheck live: avviso nella fascia (§8, §10).
const FC_ID = 'abcdef1234567890'
const FC_OPEN = `s:${FC_ID}:fc:open`
const FC_SEEN = 'fc:seen:trinity-project|2026-11-20T07:00:00Z'
const FC_HEAD = '⚠️ Hindsight — anomalie rilevate'
const BAND_PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 60, scroll: { offset: 0 }, view: 'main' }
const band = (props: Record<string, unknown> = {}) =>
  ({ plugin: 'hindsight-mod', surface: 'terminal', component: 'AbovePrompt', props: { ...BAND_PROPS, ...props } as never }) as const
// Il disegno delle mod sotto: next(e) della riga della mod.
const below = (on: On) => on('ui.render', () => ({ type: 'Text', children: ['sotto'] }) as never)

test('live: l avviso va nella fascia e non al modello; una chiave fc:seen: per il gruppo', { options: { failcheck_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  const seen: unknown[] = []
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched, { seen, store })
  let invalidated = 0
  on('ui.invalidate', () => (invalidated++, { value: undefined }) as never)

  expect(await $.prompt.submit(composer as never)).toMatchObject({ text: 'dal-core' })
  await until(() => events(files).some(e => e.event === 'failcheck'))
  expect(seen).toEqual([composer])
  expect(events(files).find(e => e.event === 'failcheck')).toMatchObject({ mode: 'live', fresh: 1, outcome: 'shown' })
  const open = store.get(FC_OPEN) as string[]
  expect(open.length).toBe(1)
  expect(open[0]).toMatch(/^## ⚠️ Hindsight — anomalie rilevate\n/)
  expect(store.get(FC_SEEN)).toBe(true)
  // Uno all'apertura della sessione, uno per l'avviso.
  expect(invalidated).toBe(2)

  // Il prompt dopo non mostra di nuovo la stessa anomalia.
  await $.prompt.submit(composer as never)
  await until(() => events(files).filter(e => e.event === 'failcheck').length > 1)
  expect(events(files).filter(e => e.event === 'failcheck')[1]).toMatchObject({ fresh: 0, outcome: 'none' })
  expect((store.get(FC_OPEN) as string[]).length).toBe(1)

  // A fine sessione l'avviso aperto va via, la chiave dei già mostrati resta.
  await $.session.end({ sessionId: FC_ID, reason: 'exit' } as never)
  expect(store.has(FC_OPEN)).toBe(false)
  expect(store.get(FC_SEEN)).toBe(true)
})

test('fascia: prima il disegno di next(e), poi l avviso e «Chiudi»; la pressione toglie l avviso', async ($, on) => {
  const store = new Map<string, unknown>([[FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n\n**Grave.** resto']]])
  const storeOps: string[] = []
  fakeStore(on, store, storeOps)
  on('session.id', () => ({ value: FC_ID }) as never)
  below(on)

  const ui = await $.ui.mount(band())
  // next(e) resta un nodo del motore, prima del Box dell'avviso.
  const drawn = JSON.stringify(await ui.drawn())
  expect(drawn.indexOf('"type":"engine"')).toBeGreaterThan(-1)
  expect(drawn.indexOf('"type":"engine"')).toBeLessThan(drawn.indexOf('"key":"fc"'))
  const bold = async (text: string) => (await ui.findAll({ type: 'Text', text })).some(t => t.props.bold === true)
  expect(await bold(FC_HEAD)).toBe(true)
  expect(await bold('Grave.')).toBe(true)
  expect(await bold(' resto')).toBe(false)
  expect((await ui.find({ key: 'fc-close' }))?.props).toMatchObject({ label: 'Chiudi', hotkey: 'c' })

  await ui.press({ key: 'fc-close' })
  expect(store.has(FC_OPEN)).toBe(false)
  expect(storeOps).toContain(`delete ${FC_OPEN}`)
  expect(await ui.find({ type: 'Text', text: FC_HEAD })).toBeUndefined()
  expect(await ui.find({ key: 'fc-close' })).toBeUndefined()
  await ui.unmount()
})

test('fascia: con un sondaggio di Claude Code il disegno è solo quello di next(e)', async ($, on) => {
  fakeStore(on, new Map<string, unknown>([[FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- a']]]))
  on('session.id', () => ({ value: FC_ID }) as never)
  below(on)

  const ui = await $.ui.mount(band({ hasSurvey: true }))
  expect(await ui.drawn()).toMatchObject({ type: 'Text', children: ['sotto'] })
  expect(await ui.find({ key: 'fc-close' })).toBeUndefined()
  await ui.unmount()
})

// Ogni test parte da un register nuovo: un avviso già nello store è quello rimasto da prima del reload.
test('dopo un reload l avviso aperto ricompare, e un avviso nuovo va sotto', { options: { failcheck_mode: 'live' } }, async ($, on) => {
  const fetched: string[] = []
  const store = new Map<string, unknown>([[FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- prima del reload']], [`s:${FC_ID}:meta`, { startedAt: 0, seenAt: Date.UTC(2026, 10, 20, 8), root: '/w' }]])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeOps(on, fetched, { store })
  on('ui.invalidate', () => ({ value: undefined }) as never)
  // Il battito della sessione nota: il periodo non scatta.
  on('clock.every', () => new Promise(() => {}) as never)
  below(on)

  const ui = await $.ui.mount(band())
  expect(await ui.find({ type: 'Text', text: '- prima del reload' })).toBeDefined()
  await $.prompt.submit(composer as never)
  await until(() => events(files).some(e => e.event === 'failcheck'))
  const open = store.get(FC_OPEN) as string[]
  expect(open.length).toBe(2)
  expect(open[0]).toContain('- prima del reload')
  expect(open[1]).toContain('- consolidation [bank: trinity-project, 07:00] — boom')
  await ui.unmount()
})

test('/clear con un avviso aperto: dopo session.end la fascia non lo mostra più (review, finding 4)', async ($, on) => {
  const store = new Map<string, unknown>([[FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- a']], [`s:${FC_ID}:meta`, { startedAt: 0, seenAt: Date.UTC(2026, 10, 20, 8), root: '/w' }]])
  fakeFs(on, new Map())
  fakeStore(on, store)
  let id = FC_ID
  on('session.id', () => ({ value: id }) as never)
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 20, 8) }) as never)
  on('clock.sleep', async () => (await wait(50), { value: undefined }) as never)
  on('clock.every', () => new Promise(() => {}) as never)
  on('prompt.submit', () => ({ text: 'dal-core' }) as never)
  on('session.end', (_, e) => e as never)
  below(on)

  await $.prompt.submit({ ...composer, isMeta: true } as never)
  const ui = await $.ui.mount(band())
  expect(await ui.find({ key: 'fc-close' })).toBeDefined()
  id = 'bbbbbbbb22222222'
  await $.session.end({ sessionId: FC_ID, reason: 'clear' } as never)
  expect(store.has(FC_OPEN)).toBe(false)
  expect(await ui.find({ key: 'fc-close' })).toBeUndefined()
  await ui.unmount()
})

// Decisione dell'utente del 2026-11-23 (review, finding 2): la riga della mod va in fondo alla fascia.
const LIST_PROPS = { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 60, scroll: { offset: 0 }, view: 'main' }
const row = (plugin: string, text: string) => ({ plugin, tree: { type: 'Text', children: [text] } })
const list = (rows: unknown[]) =>
  ({ plugin: 'hindsight-mod', surface: 'terminal', component: 'AbovePromptList', props: { ...LIST_PROPS, rows } as never }) as const
const order = (drawn: unknown) => [...JSON.stringify(drawn).matchAll(/"(riga [a-z-]+)"/g)].map(m => m[1])

test('fascia: la riga della mod va in fondo, le altre restano nel loro ordine', async $ => {
  const ui = await $.ui.mount(list([row('hindsight-mod', 'riga mod'), row('blast-radius', 'riga blast'), row('altra', 'riga altra')]))
  expect(order(await ui.drawn())).toEqual(['riga blast', 'riga altra', 'riga mod'])
  await ui.unmount()
})

test('fascia: senza la riga della mod l ordine non cambia', async $ => {
  const ui = await $.ui.mount(list([row('blast-radius', 'riga blast'), row('altra', 'riga altra')]))
  expect(order(await ui.drawn())).toEqual(['riga blast', 'riga altra'])
  await ui.unmount()
})

test('un avviso oltre il limite della fascia tiene «Chiudi» e dice quante righe restano (review, finding 3)', async ($, on) => {
  const lines = Array.from({ length: 484 }, (_, i) => `- retain [bank: trinity-project, 08:00] — ${'x'.repeat(160)} ${i}`)
  fakeStore(on, new Map<string, unknown>([[FC_OPEN, [`## ⚠️ Hindsight — anomalie rilevate\n\n**Retain falliti.** resto\n${lines.join('\n')}`]]]))
  on('session.id', () => ({ value: FC_ID }) as never)
  below(on)

  const ui = await $.ui.mount(band())
  expect(await ui.find({ key: 'fc-close' })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /^… altre \d+ righe$/ })).toBeDefined()
  await ui.unmount()
})

test('fascia senza avvisi aperti: solo il disegno di next(e)', async ($, on) => {
  fakeStore(on, new Map())
  on('session.id', () => ({ value: FC_ID }) as never)
  below(on)

  const ui = await $.ui.mount(band())
  expect(await ui.drawn()).toMatchObject({ type: 'Text', children: ['sotto'] })
  await ui.unmount()
})

test('un cambio di config durante il controllo non cambia la finestra del controllo già partito', { options: { failcheck_mode: 'shadow' } }, async ($, on) => {
  const fetched: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  let release = false
  // OPS ha un'operazione delle 07:00, adesso sono le 08:00: con la finestra di mezz'ora del file nuovo resterebbe fuori.
  // La prima lettura delle superfici è quella della nascita della sessione: il cancello ferma solo il failcheck.
  let reads = 0
  fakeOps(on, fetched, { surfaces: async () => {
    if (reads++ > 0) while (!release) await wait(2)
    return ['terminal']
  } })
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }) as never)

  await $.prompt.submit(composer as never)
  files.set('/w/hindsight-mod.json', '{"failcheck_window_hours":0.5}')
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  release = true
  await until(() => events(files).some(e => e.event === 'failcheck'))
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)
  expect(events(files).filter(e => e.event === 'config').length).toBe(2)
  expect(events(files).find(e => e.event === 'failcheck')).toMatchObject({ raw: 1, outcome: 'would_show' })
})

// Stato di sessione in $.store (spec/fondamenta/spec.md §9, ICH-240).
const ID = 'abcdef1234567890'
// L'ora di clock.now nei test, e il seenAt di una sessione viva: battito di un minuto prima (ICH-241).
const NOW = Date.UTC(2026, 10, 20, 8)
const ALIVE = NOW - 60_000
// now può restituire una promessa: la lettura dell'orologio resta in volo finché il test non la libera.
function fakeSessionState(on: On, opts: { id?: () => string; surfaces?: string[] | (() => string[]); now?: () => number | Promise<number> } = {}) {
  on('session.id', () => ({ value: opts.id?.() ?? ID }) as never)
  on('session.surfaces', () => ({ value: typeof opts.surfaces === 'function' ? opts.surfaces() : (opts.surfaces ?? ['terminal']) }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('clock.now', () => {
    const now = opts.now?.() ?? Date.UTC(2026, 10, 20, 8)
    return (typeof now === 'number' ? { value: now } : now.then(value => ({ value }))) as never
  })
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('prompt.submit', () => ({ text: 'dal-core' }) as never)
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }) as never)
  on('session.end', (_, e) => e as never)
}
const startTerminal = { cwd: '/w', surface: 'terminal', isInteractive: true }
const turnDone = { answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' }

test('le chiavi dello store hanno il prefisso della sessione e session.end le cancella', async ($, on) => {
  const store = new Map<string, unknown>([['s:altra-sessione:meta', { startedAt: 1, seenAt: ALIVE, root: '/x' }]])
  const ops: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store, ops)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  const now = Date.UTC(2026, 10, 20, 8)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: now, seenAt: now, root: '/w' })
  expect(ops.filter(op => op.startsWith('set'))).toEqual([`set s:${ID}:meta`])
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect([...store.keys()]).toEqual(['s:altra-sessione:meta'])
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

for (const surfaces of [[], ['mobile']])
test(`con le superfici [${surfaces}] lo stato ${surfaces.length ? 'nasce' : 'non nasce: nessuna chiamata allo store'}`, async ($, on) => {
  const ops: string[] = []
  fakeFs(on, new Map())
  fakeStore(on, new Map(), ops)
  fakeSessionState(on, { surfaces })

  await $.session.start({ cwd: '/w', surface: null, isInteractive: false } as never)
  await $.prompt.submit(composer as never)
  await $.session.end({ sessionId: ID, reason: 'other' } as never)
  if (surfaces.length === 0) expect(ops).toEqual([])
  else expect(ops.filter(op => op.startsWith('set'))).toEqual([`set s:${ID}:meta`])
})

test('il turno di un subagente con un id nuovo non crea lo stato; il prompt dopo sì', async ($, on) => {
  const store = new Map<string, unknown>()
  const ops: string[] = []
  fakeFs(on, new Map())
  fakeStore(on, store, ops)
  fakeSessionState(on)

  await $.turn.complete({ ...turnDone, agentId: 'agente-1' } as never)
  // Solo la lettura della scheda, per riconoscere una sessione già nota dopo un reload.
  expect(ops).toEqual([`get s:${ID}:meta`])
  await $.prompt.submit(composer as never)
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
})

test('dopo /clear session.end cancella le chiavi della sessione vecchia e il primo prompt crea quelle della nuova', async ($, on) => {
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  fakeStore(on, store)
  let id = 'aaaaaaaa11111111'
  fakeSessionState(on, { id: () => id })

  await $.session.start(startTerminal as never)
  expect([...store.keys()]).toEqual(['s:aaaaaaaa11111111:meta'])
  await $.session.end({ sessionId: 'aaaaaaaa11111111', reason: 'clear' } as never)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  expect([...store.keys()]).toEqual(['s:bbbbbbbb22222222:meta'])
})

// Dopo un reload register riparte da zero: il primo evento trova la scheda già nello store.
test('una sessione già nello store resta com è: stesso file del log, nessun secondo session_start, battito subito', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 19, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta]])
  const ops: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store, ops)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  // $.clock.every si è fermato con il reload: seenAt torna all'ora dell'evento senza aspettare il primo periodo.
  expect(store.get(`s:${ID}:meta`)).toEqual({ ...meta, seenAt: NOW })
  expect(ops.filter(op => op.startsWith('set'))).toEqual([`set s:${ID}:meta`])
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect([...files.keys()].length).toBe(1)
  expect([...files.keys()][0]).toMatch(/hindsight-mod-2026-11-19-abcdef12\.jsonl$/)
  expect(events(files).map(e => e.event)).toEqual(['config', 'bank', 'session_end'])
})

test('session.end senza sessione corrente (reload e subito /exit) cancella le chiavi dell id dell evento', async ($, on) => {
  const store = new Map<string, unknown>([
    [`s:${ID}:meta`, { startedAt: 0, seenAt: 0, root: '/w' }],
    [`s:${ID}:q:1`, { text: 'domanda' }],
    ['s:altra-sessione:meta', { startedAt: 0, seenAt: 0, root: '/x' }],
  ])
  const ops: string[] = []
  fakeStore(on, store, ops)
  on('session.end', (_, e) => e as never)

  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  // La domanda senza avviso di /exit è persa: la UI lo scrive in ui:lost: prima della pulizia (ICH-264), anche senza la
  // sessione aperta nella mod. La chiave è quella della vita della scheda, il suo seenAt (ICH-650).
  expect([...store.entries()]).toEqual([['s:altra-sessione:meta', { startedAt: 0, seenAt: 0, root: '/x' }], [`ui:lost:${ID}:0`, { n: 1 }]])
  // Prima il conteggio della UI, poi la pulizia, con la scheda per ultima: una cancellazione fallita non lascia una
  // chiave senza scheda.
  expect(ops).toEqual(['keys', `get s:${ID}:ui:exit`, `get s:${ID}:meta`, `get ui:lost:${ID}:0`, `set ui:lost:${ID}:0`, 'keys', `delete s:${ID}:q:1`, `delete s:${ID}:meta`])
})

// Errori della pulizia senza sessione corrente (ICH-570). La chiave che rifiuta porta un segreto nel nome: il messaggio
// d'errore di un hook finto che lancia non arriva alla mod, il nome della chiave sì.
const REFUSED = `s:${ID}:q:token=sk-ant-abcdefghijklmnopqrstuvwxyz`
function refusingStore(on: On, store: Map<string, unknown>) {
  const del = versionedGetSet(on, store)
  on('store.delete', (_, e) => {
    if (e.key === REFUSED) throw new Error('store over 4 MiB')
    return del(e)
  })
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
}
// Reload e subito /exit: niente session.start, solo session.end. sleeps riceve le attese di clock.sleep.
function leftSession(on: On, sleeps: number[] = []) {
  on('clock.now', () => ({ value: NOW }) as never)
  on('clock.sleep', async (_, e) => (sleeps.push(e.ms), await wait(20), { value: undefined }) as never)
  on('session.end', (_, e) => e as never)
}
const exitEvent = { sessionId: ID, reason: 'prompt_input_exit' }

test('session.end senza sessione corrente con una delete che rifiuta: store_error nel file della sessione, redatto (ICH-570)', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 19, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta], [REFUSED, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  refusingStore(on, store)
  leftSession(on)

  expect(await $.session.end(exitEvent as never)).toMatchObject(exitEvent)
  // Il file della data della scheda, che resta nello store con la chiave rifiutata.
  expect([...files.keys()].length).toBe(1)
  expect([...files.keys()][0]).toMatch(/hindsight-mod-2026-11-19-abcdef12\.jsonl$/)
  expect(events(files).map(e => [e.event, e.op])).toEqual([['store_error', 'delete']])
  expect(JSON.stringify([...files.values()])).not.toContain('sk-ant-')
  // Solo le chiavi della sessione: ui:lost: la scrive il conteggio della UI (ICH-264), che ha il suo test.
  expect([...store.keys()].filter(k => k.startsWith('s:'))).toEqual([`s:${ID}:meta`, REFUSED])
})

test('senza sessione corrente il file del progetto che spegne il log vale anche per gli errori della pulizia', async ($, on) => {
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: NOW, seenAt: ALIVE, root: '/repo' }], [REFUSED, 'domanda']])
  const files = new Map<string, string>([['/repo/hindsight-mod.json', '{"debug_log_enabled":false}']])
  fakeFs(on, files)
  refusingStore(on, store)
  on('session.repo', () => ({ value: { root: '/repo', remote: null } }) as never)
  leftSession(on)

  await $.session.end(exitEvent as never)
  expect([...files.keys()]).toEqual(['/repo/hindsight-mod.json'])
})

test('senza sessione corrente e senza scheda gli errori della pulizia vanno nel file della data dell evento', async ($, on) => {
  const store = new Map<string, unknown>([[REFUSED, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  refusingStore(on, store)
  leftSession(on)

  await $.session.end(exitEvent as never)
  expect([...files.keys()].length).toBe(1)
  expect([...files.keys()][0]).toMatch(/hindsight-mod-2026-11-20-abcdef12\.jsonl$/)
  expect(events(files).map(e => e.event)).toEqual(['store_error'])
})

// usage() dà l'inizio della sessione del processo: a session.end dopo /clear session.id() è ancora l'id che si chiude
// (provato dal vivo con 2.1.330), mentre un id diverso è un'altra sessione.
for (const own of [true, false])
test(`senza scheda e con ${own ? 'l id' : 'un id diverso da quello'} del processo gli errori della pulizia vanno nel file della data ${own ? 'di usage()' : 'dell evento'} (ICH-573)`, async ($, on) => {
  const store = new Map<string, unknown>([[REFUSED, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  refusingStore(on, store)
  leftSession(on)
  on('session.id', () => ({ value: own ? ID : 'bbbbbbbb22222222' }) as never)
  on('session.usage', () => ({ value: { startedAt: Date.UTC(2026, 10, 19, 23) } }) as never)

  await $.session.end(exitEvent as never)
  expect([...files.keys()].length).toBe(1)
  expect([...files.keys()][0]).toMatch(own ? /hindsight-mod-2026-11-19-abcdef12\.jsonl$/ : /hindsight-mod-2026-11-20-abcdef12\.jsonl$/)
  expect(events(files).map(e => e.event)).toEqual(['store_error'])
})

test('con la scheda nello store un usage() fermo non trattiene gli errori della pulizia (ICH-573)', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 18, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta], [REFUSED, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  refusingStore(on, store)
  leftSession(on)
  on('session.id', () => ({ value: ID }) as never)
  let released = false
  on('session.usage', async () => {
    while (!released) await wait(2)
    return { value: { startedAt: Date.UTC(2026, 10, 19, 23) } } as never
  })

  try {
    await $.session.end(exitEvent as never)
    expect(byDate(files)).toEqual(['2026-11-18-abcdef12.jsonl'])
    expect(events(files).map(e => e.event)).toEqual(['store_error'])
  } finally {
    released = true
  }
})

test('senza sessione corrente una scrittura del log ferma non trattiene session.end oltre 1,3 s dall inizio', async ($, on) => {
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: NOW, seenAt: ALIVE, root: '/w' }], [REFUSED, 'domanda']])
  const files = new Map<string, string>()
  const write = heldWriteFs(on, files)
  refusingStore(on, store)
  const sleeps: number[] = []
  leftSession(on, sleeps)

  try {
    expect(await $.session.end(exitEvent as never)).toMatchObject(exitEvent)
    // L'attesa della coda di endSoon, la scadenza del conteggio della UI (ICH-264), poi l'attesa del log: scadenza di
    // 1 s più 300 ms, con l'orologio fermo.
    expect(sleeps).toEqual([500, 1000, 1300])
    expect(files.size).toBe(0)
  } finally {
    write.release()
  }
  await until(() => files.size === 1)
  expect(events(files).map(e => e.event)).toEqual(['store_error'])
})

test('uno store che rifiuta non rompe gli hook: next(e) arriva e il log ha store_error', async ($, on) => {
  const files = new Map<string, string>()
  fakeFs(on, files)
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => {
    throw new Error('store over 4 MiB')
  })
  on('store.keys', () => ({ value: [] }) as never)
  fakeSessionState(on)

  expect(await $.session.start(startTerminal as never)).toMatchObject({ cwd: '/w' })
  expect(await $.prompt.submit(composer as never)).toMatchObject({ text: 'dal-core' })
  await wait(10)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  // La scheda non è mai entrata nello store: il prompt la riprova come battito (ICH-578), ma quel rifiuto non va nel log.
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'store_error', 'config', 'bank', 'session_end'])
  expect(events(files).find(e => e.event === 'store_error')).toMatchObject({ op: 'set', key: `s:${ID}:meta` })
})

test('un interfaccia che si collega dopo l avvio (desktop) fa nascere lo stato al prompt dopo', async ($, on) => {
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  fakeStore(on, store)
  let surfaces: string[] = []
  // Avvio alle 23:59 UTC, desktop e primo prompt il giorno dopo: la scheda ha l'inizio del log, seenAt l'ora del prompt.
  const t1 = Date.UTC(2026, 10, 20, 23, 59)
  const t2 = Date.UTC(2026, 10, 21, 0, 1)
  let now = t1
  fakeSessionState(on, { surfaces: () => surfaces, now: () => now })

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  expect(store.size).toBe(0)
  surfaces = ['desktop']
  now = t2
  await $.prompt.submit(composer as never)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: t1, seenAt: t2, root: '/w' })
})

test('reload con la prima lettura della scheda che rifiuta: dal prompt dopo il log torna nel file dell inizio', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 19, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta]])
  const files = new Map<string, string>()
  fakeFs(on, files)
  let gets = 0
  on('store.get', (_, e) => {
    if (gets++ === 0) throw new Error('store illeggibile')
    return { value: store.get(e.key) }
  })
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  on('store.delete', (_, e) => (store.delete(e.key), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  expect(store.get(`s:${ID}:meta`)).toEqual(meta)
  await $.prompt.submit(composer as never)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  const byFile = Object.fromEntries([...files].map(([p, t]) => [p.slice(-25), t.split('\n').filter(Boolean).map(l => JSON.parse(l).event)]))
  expect(byFile).toEqual({
    '2026-11-20-abcdef12.jsonl': ['session_start', 'store_error', 'config', 'bank'],
    '2026-11-19-abcdef12.jsonl': ['session_end'],
  })
  expect(store.size).toBe(0)
})

// Inizio della sessione da $.session.usage() (ICH-573): senza hook finto la chiamata rifiuta e vale l'ora dell'evento.
const byDate = (files: Map<string, string>) => [...files.keys()].map(p => p.slice(-25)).sort()

// Nascita senza scheda (ICH-587): il file del log della sessione nata il 19 alle 23 UTC, con debug_log_dir /l.
const STARTED = Date.UTC(2026, 10, 19, 23)
const OPEN_LOG = '/l/hindsight-mod-2026-11-19-abcdef12.jsonl'
// La riga che la mod scrive quando lo store rifiuta la scheda, alla nascita e a ogni battito.
const CARD_REFUSED = { event: 'store_error', ok: false, op: 'set', key: `s:${ID}:meta`, error: 'store over 4 MiB' }
const logLines = (...lines: (string | Record<string, unknown>)[]) =>
  lines.map(l => `${JSON.stringify({ ts: 't', ...(typeof l === 'string' ? { event: l } : l) })}\n`).join('')
// Gli eventi che la mod ha aggiunto al file dopo il testo before.
const added = (files: Map<string, string>, before: string) =>
  (files.get(OPEN_LOG) ?? '').slice(before.length).split('\n').filter(Boolean).map(l => JSON.parse(l).event)

test('/clear alle 23:59 UTC e primo prompt alle 00:01: la sessione nuova ha la data del /clear (ICH-573)', async ($, on) => {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  const cleared = Date.UTC(2026, 10, 20, 23, 59)
  const prompted = Date.UTC(2026, 10, 21, 0, 1)
  let id = ID
  let now = NOW
  let startedAt = NOW
  fakeSessionState(on, { id: () => id, now: () => now })
  on('session.usage', () => ({ value: { startedAt } }) as never)

  await $.session.start(startTerminal as never)
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  // Dopo /clear non arriva session.start: con la knowledge page spenta il primo evento della sessione nuova è il prompt.
  id = 'bbbbbbbb22222222'
  startedAt = cleared
  now = prompted
  await $.prompt.submit(composer as never)
  expect(store.get(`s:${id}:meta`)).toEqual({ startedAt: cleared, seenAt: prompted, root: '/w' })
  await $.session.end({ sessionId: id, reason: 'exit' } as never)
  expect(byDate(files)).toEqual(['2026-11-20-abcdef12.jsonl', '2026-11-20-bbbbbbbb.jsonl'])
})

// Scheda rifiutata alla nascita e reload il giorno dopo (scenario 2 della issue), in due metà: il kit non ricarica la
// mod dentro un test, quindi il giorno dopo è il register nuovo di un altro test.
test('scheda rifiutata alla nascita: il file e la scheda riscritta dal battito hanno l inizio di usage() (ICH-573)', async ($, on) => {
  const started = Date.UTC(2026, 10, 19, 23)
  const prompted = Date.UTC(2026, 10, 20, 0, 10)
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  let refused = false
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => {
    if (e.key === `s:${ID}:meta` && !refused) {
      refused = true
      throw new Error('store over 4 MiB')
    }
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('store.delete', (_, e) => (store.delete(e.key), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  let now = Date.UTC(2026, 10, 19, 23, 30)
  fakeSessionState(on, { now: () => now })
  on('session.usage', () => ({ value: { startedAt: started } }) as never)

  await $.session.start(startTerminal as never)
  expect(store.size).toBe(0)
  now = prompted
  await $.prompt.submit(composer as never)
  await wait(10)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: started, seenAt: prompted, root: '/w' })
  expect(byDate(files)).toEqual(['2026-11-19-abcdef12.jsonl'])
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'store_error', 'config', 'bank'])
})

test('il giorno dopo, nel register nuovo del reload senza la scheda: il log resta nel file dell inizio, senza un secondo session_start (ICH-573, ICH-587)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const store = new Map<string, unknown>()
  // Il file come lo lascia la prima metà: la sessione è ancora aperta, con la scheda rifiutata alla nascita.
  const files = new Map([[OPEN_LOG, logLines('session_start', CARD_REFUSED, 'config', 'bank')]])
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.prompt.submit(composer as never)
  await wait(10)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: STARTED, seenAt: NOW, root: '/w' })
  expect(byDate(files)).toEqual(['2026-11-19-abcdef12.jsonl'])
  // Senza scheda la sessione aperta la riconosce il log, con la scheda rifiutata dopo il session_start: config e bank, niente session_start.
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'store_error', 'config', 'bank', 'config', 'bank'])
})

test('reload con una scheda valida: vince la scheda anche se usage() dà un altro inizio (ICH-573)', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 18, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta]])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: Date.UTC(2026, 10, 19, 23) } }) as never)

  await $.prompt.submit(composer as never)
  await wait(10)
  // Il prompt vale come battito (ICH-578): cambia solo seenAt.
  expect(store.get(`s:${ID}:meta`)).toEqual({ ...meta, seenAt: NOW })
  expect(byDate(files)).toEqual(['2026-11-18-abcdef12.jsonl'])
  expect(events(files).map(e => e.event)).toEqual(['config', 'bank'])
})

// Valori fuori contratto: un rifiuto, una data fuori da Date, nessun oggetto (anche da un'altra mod che aggancia l'op).
const badUsage = { rifiuta: undefined, 'fuori da Date': { startedAt: 8.64e15 + 1 }, undefined: undefined, null: null }
for (const usage of Object.keys(badUsage) as (keyof typeof badUsage)[])
test(`un usage() che dà ${usage} lascia l ora dell evento (ICH-573)`, async ($, on) => {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)
  on('session.usage', () => {
    if (usage === 'rifiuta') throw new Error('no usage')
    return { value: badUsage[usage] } as never
  })

  await $.session.start(startTerminal as never)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: NOW, seenAt: NOW, root: '/w' })
  expect(byDate(files)).toEqual(['2026-11-20-abcdef12.jsonl'])
})

test('claude --resume dopo /exit senza scheda: il file finisce con session_end, session_start nello stesso file (ICH-587)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const before = logLines('session_start', 'config', 'bank', 'session_end')
  const files = new Map([[OPEN_LOG, before]])
  fakeFs(on, files)
  fakeStore(on, new Map())
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.session.start(startTerminal as never)
  await wait(10)
  expect(byDate(files)).toEqual(['2026-11-19-abcdef12.jsonl'])
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank'])
})

test('crash e claude --resume: con la scheda morta session_start anche se il file non finisce con session_end (ICH-587)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const before = logLines('session_start', 'config', 'bank')
  const files = new Map([[OPEN_LOG, before]])
  fakeFs(on, files)
  fakeStore(on, new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: STARTED, seenAt: DEAD, root: '/w' }]]))
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.session.start(startTerminal as never)
  await wait(10)
  expect(added(files, before)).toEqual(['session_start', 'store_sweep', 'config', 'bank'])
})

// Review di ICH-587, #1 e #2: una sessione finita senza session_end e senza scheda, poi ripresa. Il kit non ricarica la
// mod: il register del test è quello dopo il reload, e il --resume è l'evento dopo.
test('reload e poi /exit senza eventi, poi claude --resume: session_start come prima (ICH-587, review #1)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const before = logLines('session_start', 'config', 'bank')
  const files = new Map([[OPEN_LOG, before]])
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: STARTED, seenAt: ALIVE, root: '/w' }]])
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  // /exit senza eventi dopo il reload: la scheda va via e nel file non arriva session_end.
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(store.size).toBe(0)
  expect(added(files, before)).toEqual([])
  await $.session.start(startTerminal as never)
  await wait(10)
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank'])
})

test('crash, la ricerca di un altra sessione toglie la scheda morta, poi claude --resume: session_start (ICH-587, review #2)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const other = 'bbbbbbbb22222222'
  let id = other
  const before = logLines('session_start', 'config', 'bank')
  const files = new Map([[OPEN_LOG, before]])
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: STARTED, seenAt: DEAD, root: '/w' }]])
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on, { id: () => id })
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.session.start(startTerminal as never)
  await until(() => !store.has(`s:${ID}:meta`))
  expect(store.has(`s:${ID}:meta`)).toBe(false)
  await $.session.end({ sessionId: other, reason: 'exit' } as never)
  expect(added(files, before)).toEqual([])
  id = ID
  await $.session.start(startTerminal as never)
  await wait(10)
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank'])
})

test('/clear con il prompt della sessione nuova prima di session.end della vecchia, poi claude --resume della vecchia: session_start (ICH-587, review #1)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const fresh = 'bbbbbbbb22222222'
  let id = ID
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on, { id: () => id })
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.session.start(startTerminal as never)
  id = fresh
  await $.prompt.submit(composer as never)
  // session.end della vecchia senza la sua sessione corrente: la scheda va via e nel suo file non arriva session_end.
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  await wait(10)
  const before = files.get(OPEN_LOG) ?? ''
  expect(added(files, '')).toEqual(['session_start', 'config', 'bank'])
  await $.session.end({ sessionId: fresh, reason: 'exit' } as never)
  id = ID
  await $.session.start(startTerminal as never)
  await wait(10)
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank'])
})

for (const kind of ['assente', 'illeggibile', 'con l ultima riga non JSON'] as const)
test(`reload senza scheda con il file del log ${kind}: session_start come prima (ICH-587)`, { options: { debug_log_dir: '/l' } }, async ($, on) => {
  // Il file di una sessione aperta con la scheda rifiutata: session_start solo perché manca, non si legge o finisce rotto.
  const open = logLines('session_start', CARD_REFUSED, 'config', 'bank')
  const before = { assente: '', illeggibile: open, 'con l ultima riga non JSON': `${open}{"ts":"t","event":"ba\n` }[kind]
  const files = new Map<string, string>(kind === 'assente' ? [] : [[OPEN_LOG, before]])
  // Illeggibile alla nascita: la prima lettura del file è quella della nascita.
  fakeFs(on, files, false, kind === 'illeggibile' ? OPEN_LOG : undefined)
  fakeStore(on, new Map())
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.prompt.submit(composer as never)
  await wait(10)
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank'])
})

test('log spento: alla nascita senza scheda la mod non legge il file del log (ICH-587)', { options: { debug_log_enabled: false, debug_log_dir: '/l' } }, async ($, on) => {
  const calls: string[] = []
  for (const ev of ['fs.exists', 'fs.stat', 'fs.read', 'fs.write'] as const)
    on(ev, ((_: unknown, e: { path: string }) => {
      if (e.path.startsWith('/l/')) calls.push(`${ev} ${e.path}`)
      throw new Error('ENOENT')
    }) as never)
  const store = new Map<string, unknown>()
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  // Lo store letto non aveva la scheda: la nascita è quella senza scheda.
  expect(store.has(`s:${ID}:meta`)).toBe(true)
  expect(calls).toEqual([])
})

// fs finto senza clock.after (il buffer va nel file solo con un flush): reads registra le letture dei file del log.
function readsFs(on: On, files: Map<string, string>) {
  const reads: string[] = []
  fakeCommands(on)
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } }) as never)
  on('fs.read', (_, e) => {
    if (e.path.endsWith('.jsonl')) reads.push(e.path)
    return { value: files.get(e.path) ?? '' } as never
  })
  on('fs.write', (_, e) => (files.set(e.path, e.text), { value: undefined }) as never)
  return reads
}

for (const card of [false, true])
test(`${card ? 'con la scheda la mod non legge il file del log' : 'senza scheda la mod legge il file del log solo alla nascita'}, mai agli eventi dopo (ICH-587)`, { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const files = new Map([[OPEN_LOG, logLines('session_start', 'config', 'bank')]])
  const reads = readsFs(on, files)
  fakeStore(on, new Map<string, unknown>(card ? [[`s:${ID}:meta`, { startedAt: STARTED, seenAt: ALIVE, root: '/w' }]] : []))
  fakeSessionState(on)
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.prompt.submit(composer as never)
  expect(reads).toEqual(card ? [] : [OPEN_LOG])
  await $.prompt.submit(composer as never)
  await $.turn.complete(turnDone as never)
  await wait(10)
  expect(reads).toEqual(card ? [] : [OPEN_LOG])
})

// Il file di una sessione aperta con la scheda rifiutata: con la lettura del log non arriverebbe session_start.
test('senza interfaccia il primo evento di un subagente non legge il log: session_start come prima (ICH-587, review #3)', { options: { debug_log_dir: '/l' } }, async ($, on) => {
  const before = logLines('session_start', CARD_REFUSED, 'config', 'bank')
  const files = new Map([[OPEN_LOG, before]])
  const reads = readsFs(on, files)
  fakeStore(on, new Map())
  fakeSessionState(on, { surfaces: [] })
  on('session.usage', () => ({ value: { startedAt: STARTED } }) as never)

  await $.turn.complete({ ...turnDone, agentId: 'agente-1' } as never)
  expect(reads).toEqual([])
  await $.session.end({ sessionId: ID, reason: 'other' } as never)
  expect(added(files, before)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('un turno che finisce dopo session.end non ricrea la scheda né scrive nel log', async ($, on) => {
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await $.turn.complete({ ...turnDone, isAborted: true, reason: 'aborted' } as never)
  expect(store.size).toBe(0)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('session.end con un id diverso dalla sessione corrente cancella le chiavi di quell id e non chiude il log corrente', async ($, on) => {
  const store = new Map<string, unknown>([['s:vecchia:meta', { startedAt: 0, seenAt: ALIVE, root: '/w' }]])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)
  // Il pannello delle domande è della sessione corrente: la sua rilettura lo chiude, perché non ha domande (ICH-260).
  on('ui.close', () => ({ value: undefined }) as never)

  await $.session.start(startTerminal as never)
  await $.session.end({ sessionId: 'vecchia', reason: 'other' } as never)
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect(store.size).toBe(0)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('dopo un reload il primo evento di un subagente riconosce la sessione nota: stesso file, nessun session_start', async ($, on) => {
  const meta = { startedAt: Date.UTC(2026, 10, 19, 23), seenAt: ALIVE, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, meta], [`s:${ID}:q:1`, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.turn.complete({ ...turnDone, agentId: 'agente-1' } as never)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect([...files.keys()].length).toBe(1)
  expect([...files.keys()][0]).toMatch(/hindsight-mod-2026-11-19-abcdef12\.jsonl$/)
  expect(events(files).map(e => e.event)).toEqual(['config', 'bank', 'session_end'])
  // Le chiavi della sessione vanno via; la domanda senza risposta resta contata in ui:lost: (ICH-264), sotto la vita
  // della scheda (ICH-650).
  expect([...store.entries()]).toEqual([[`ui:lost:${ID}:${ALIVE}`, { n: 1 }]])
})

// fs finto senza clock.after (il buffer va nel file solo con un flush) e con ogni scrittura trattenuta fino a release.
function heldWriteFs(on: On, files: Map<string, string>) {
  let released = false
  fakeCommands(on)
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } }) as never)
  on('fs.read', (_, e) => ({ value: files.get(e.path) ?? '' }) as never)
  on('fs.write', async (_, e) => {
    while (!released) await wait(2)
    files.set(e.path, e.text)
    return { value: undefined }
  })
  return { release: () => void (released = true) }
}

test('a session.end una scrittura del log ferma non blocca la pulizia dello store', async ($, on) => {
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  const write = heldWriteFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
  const ending = $.session.end({ sessionId: ID, reason: 'exit' } as never)
  await wait(50)
  expect(store.size).toBe(0)
  write.release()
  await ending
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('a session.end il log va nel file anche con uno store fermo', async ($, on) => {
  const files = new Map<string, string>()
  // fs finto senza clock.after: il timer del log non parte, il buffer va nel file solo con un flush esplicito.
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } }) as never)
  on('fs.read', (_, e) => ({ value: files.get(e.path) ?? '' }) as never)
  on('fs.write', (_, e) => (files.set(e.path, e.text), { value: undefined }) as never)
  fakeCommands(on)
  let release = false
  on('store.get', () => ({ value: undefined }) as never)
  on('store.set', () => ({ value: undefined }) as never)
  on('store.keys', async () => {
    while (!release) await wait(2)
    return { value: [] }
  })
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  expect(files.size).toBe(0)
  const ending = $.session.end({ sessionId: ID, reason: 'exit' } as never)
  await wait(50)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank'])
  release = true
  await ending
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

// fs finto senza clock.after (il buffer va nel file solo con un flush). Dopo h.hold il lavoro di config di un turno si
// ferma su stat del file del progetto (h.held) fino a h.release.
function stallingFs(on: On, files: Map<string, string>) {
  const h = { hold: false, held: false, release: () => {} }
  const gate = new Promise<void>(r => (h.release = r))
  fakeCommands(on)
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', async (_, e) => {
    if (h.hold && e.path === '/w/hindsight-mod.json') {
      h.held = true
      await gate
    }
    if (!files.has(e.path)) throw new Error('ENOENT')
    return { value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } } as never
  })
  on('fs.read', (_, e) => ({ value: files.get(e.path) ?? '' }) as never)
  on('fs.write', (_, e) => (files.set(e.path, e.text), { value: undefined }) as never)
  return h
}

test('session.end dietro un turno fermo su una chiamata $: il log va nel file subito e lo sblocco non riapre la sessione (ICH-543)', async ($, on) => {
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  const h = stallingFs(on, files)
  const sleeps: number[] = []
  on('clock.sleep', async (_, e) => (sleeps.push(e.ms), await wait(20), { value: undefined }) as never)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  expect(files.size).toBe(0)
  h.hold = true
  const turn = $.turn.complete(turnDone as never)
  try {
    await until(() => h.held)
    await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
    // session.end è tornato con il turno ancora fermo: il log è nel file, end() aspetta in coda.
    expect(sleeps).toEqual([500])
    expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank'])
    expect([...store.keys()]).toEqual([`s:${ID}:meta`])
  } finally {
    h.release()
  }
  await turn
  await until(() => store.size === 0 && events(files).length === 4)
  await wait(30)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
  expect(store.size).toBe(0)
})

// Battito e sessioni morte (spec/fondamenta/spec.md §9, ICH-241).
const DEAD = NOW - 10 * 60_000 - 1
const deadMeta = { startedAt: 1, seenAt: DEAD, root: '/x' }
// L'avviso delle domande perse nella fascia (spec/ui/spec.md §11, ICH-264) e la sua lista nello stato della sessione.
const UI_OPEN = `s:${ID}:ui:open`
const lostNotice = (n: number) =>
  n === 1
    ? 'Hindsight: 1 domanda senza risposta scartata: la sua sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).'
    : `Hindsight: ${n} domande senza risposta scartate: la loro sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).`

test('session.start cancella le sessioni morte e le orfane, lascia fc: e le vive e scrive store_sweep', async ($, on) => {
  const store = new Map<string, unknown>([
    ['s:morta:meta', deadMeta],
    ['s:morta:q:1', 'a'],
    ['s:morta:q:2', 'b'],
    ['s:orfana:q:1', 'c'],
    ['s:viva:meta', { startedAt: 1, seenAt: ALIVE, root: '/x' }],
    ['fc:abc', 1],
  ])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  await until(() => events(files).some(e => e.event === 'store_sweep'))
  expect(events(files).find(e => e.event === 'store_sweep')).toMatchObject({ sessions: 2, keys: 4 })
  // Le tre domande delle due sessioni passano alla UI (recordLostQuestions): la sessione ha la fascia, quindi le
  // raccoglie subito in un solo avviso e cancella le chiavi ui:lost: (ICH-264).
  await until(() => events(files).some(e => e.event === 'ui_lost'))
  expect([...store.entries()]).toEqual([
    ['s:viva:meta', { startedAt: 1, seenAt: ALIVE, root: '/x' }],
    ['fc:abc', 1],
    [`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }],
    [UI_OPEN, [lostNotice(3)]],
  ])
  expect(events(files).find(e => e.event === 'ui_lost')).toMatchObject({ sessions: 2, n: 3 })
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
})

test('una seconda ricerca entro un minuto non parte; con un minuto in più al prompt sì', async ($, on) => {
  const store = new Map<string, unknown>()
  const ops: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store, ops)
  let now = NOW
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  // Tre keys a session.start: la ricerca, la lettura delle domande per la riga di stato (ICH-263) e la raccolta delle
  // domande perse, che segue ogni ricerca (ICH-264).
  const keys = () => ops.filter(op => op === 'keys').length
  await until(() => keys() === 3)
  store.set('s:morta:meta', deadMeta)
  now = NOW + 59_999
  await $.prompt.submit(composer as never)
  await wait(30)
  expect(store.has('s:morta:meta')).toBe(true)
  now = NOW + 60_000
  await $.prompt.submit(composer as never)
  await until(() => !store.has('s:morta:meta'))
  expect(store.has('s:morta:meta')).toBe(false)
  // Il prompt entro il minuto non ha fatto né ricerca né raccolta; quello dopo tutte e due.
  await until(() => keys() === 5)
  await wait(30)
  expect(keys()).toBe(5)
  // Una sessione morta senza domande non lascia ui:lost: (recordLostQuestions con n 0).
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
})

// Commento della review di ICH-240 su ICH-241: claude --resume dopo un crash riusa l'id.
test('session.start con la scheda dello stesso id senza battito: session_start, scheda nuova, q:1 cancellata e contata', async ($, on) => {
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: Date.UTC(2026, 10, 19, 23), seenAt: DEAD, root: '/w' }], [`s:${ID}:q:1`, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  // La domanda del processo morto passa alla UI, e la raccolta di session.start la mette nella fascia di questa
  // sessione (ICH-264).
  await until(() => store.has(UI_OPEN))
  expect([...store.entries()]).toEqual([[`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }], [UI_OPEN, [lostNotice(1)]]])
  await until(() => events(files).some(e => e.event === 'ui_lost'))
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect(store.size).toBe(0)
  expect([...files.keys()]).toHaveLength(1)
  expect([...files.keys()][0]).toMatch(/hindsight-mod-2026-11-20-abcdef12\.jsonl$/)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'store_sweep', 'config', 'bank', 'ui_lost', 'session_end'])
  expect(events(files).find(e => e.event === 'store_sweep')).toMatchObject({ sessions: 1, keys: 2 })
  expect(events(files).find(e => e.event === 'ui_lost')).toMatchObject({ sessions: 1, n: 1 })
})

test('il battito riscrive seenAt ogni 60 s; session.end lo ferma', async ($, on) => {
  const store = new Map<string, unknown>()
  const periods: number[] = []
  fakeFs(on, new Map())
  fakeStore(on, store)
  let now = NOW
  fakeSessionState(on, { now: () => now })
  // Un periodo risponde solo quando il test lo libera (open): ogni periodo liberato è un battito.
  let open = 0
  on('clock.every', async (_, e) => {
    periods.push(e.ms)
    while (open === 0) await wait(2)
    open--
    return { value: undefined }
  })

  await $.session.start(startTerminal as never)
  expect(periods).toEqual([60_000])
  now = NOW + 60_000
  open = 1
  await until(() => (store.get(`s:${ID}:meta`) as { seenAt: number } | undefined)?.seenAt === NOW + 60_000)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: NOW, seenAt: NOW + 60_000, root: '/w' })
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  now = NOW + 120_000
  open = 1
  await wait(30)
  expect(store.size).toBe(0)
  // Il timer fermato non chiede un altro periodo.
  expect(periods).toEqual([60_000, 60_000])
})

test('dopo /clear il battito della sessione vecchia si ferma anche se session.end arriva dopo la nuova', async ($, on) => {
  const store = new Map<string, unknown>()
  const periods: number[] = []
  fakeFs(on, new Map())
  fakeStore(on, store)
  let id = 'aaaaaaaa11111111'
  let now = NOW
  fakeSessionState(on, { id: () => id, now: () => now })
  let open = 0
  on('clock.every', async (_, e) => {
    periods.push(e.ms)
    while (open === 0) await wait(2)
    open--
    return { value: undefined }
  })

  await $.session.start(startTerminal as never)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  await $.session.end({ sessionId: 'aaaaaaaa11111111', reason: 'clear' } as never)
  now = NOW + 60_000
  open = 2
  await until(() => (store.get('s:bbbbbbbb22222222:meta') as { seenAt: number } | undefined)?.seenAt === NOW + 60_000)
  await wait(30)
  expect([...store.keys()]).toEqual(['s:bbbbbbbb22222222:meta'])
})

// Store finto per ICH-579: dopo armed la scrittura di key resta in volo finché il test chiama release.
function holdingStore(on: On, store: Map<string, unknown>, key: string) {
  const h = { armed: false, held: false, release: () => {} }
  const gate = new Promise<void>(r => (h.release = r))
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', async (_, e) => {
    if (h.armed && e.key === key) {
      h.held = true
      await gate
    }
    store.set(e.key, e.value)
    return { value: undefined } as never
  })
  on('store.delete', (_, e) => (store.delete(e.key), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  return h
}

test('dopo /clear un battito in volo della sessione vecchia non riscrive la sua scheda dopo session.end (ICH-579)', async ($, on) => {
  const A = 'aaaaaaaa11111111'
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  const h = holdingStore(on, store, `s:${A}:meta`)
  // L'attesa di session.end finisce prima della sua scadenza.
  on('clock.sleep', async () => (await wait(500), { value: undefined }) as never)
  let id = A
  let now = NOW
  fakeSessionState(on, { id: () => id, now: () => now })

  await $.session.start(startTerminal as never)
  // Un evento dopo più di 60 s vale come battito (ICH-578), senza await: la sua scrittura resta in volo.
  h.armed = true
  now = NOW + 61_000
  await $.prompt.submit(composer as never)
  await until(() => h.held)
  expect(h.held).toBe(true)
  // L'evento della sessione nuova arriva prima di session.end della vecchia.
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  const ending = $.session.end({ sessionId: A, reason: 'clear' } as never)
  await wait(30)
  h.release()
  await ending
  await wait(30)
  expect([...store.keys()]).toEqual(['s:bbbbbbbb22222222:meta'])
})

test('dopo /clear un battito del timer in volo della sessione vecchia non riscrive la sua scheda dopo session.end (ICH-579)', async ($, on) => {
  const A = 'aaaaaaaa11111111'
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  const h = holdingStore(on, store, `s:${A}:meta`)
  on('clock.sleep', async () => (await wait(500), { value: undefined }) as never)
  // Un periodo risponde solo quando il test lo libera (open): ogni periodo liberato è un battito.
  let open = 0
  on('clock.every', async () => {
    while (open === 0) await wait(2)
    open--
    return { value: undefined }
  })
  let id = A
  let now = NOW
  fakeSessionState(on, { id: () => id, now: () => now })

  await $.session.start(startTerminal as never)
  // Il periodo scatta prima di /clear e la scrittura del battito resta in volo.
  h.armed = true
  now = NOW + 60_000
  open = 1
  await until(() => h.held)
  expect(h.held).toBe(true)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  const ending = $.session.end({ sessionId: A, reason: 'clear' } as never)
  await wait(30)
  h.release()
  await ending
  await wait(30)
  expect([...store.keys()]).toEqual(['s:bbbbbbbb22222222:meta'])
})

test('dopo /clear una scrittura della sessione vecchia che non risponde ferma session.end solo fino alla scadenza (ICH-579)', async ($, on) => {
  const A = 'aaaaaaaa11111111'
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  const h = holdingStore(on, store, `s:${A}:meta`)
  const sleeps: number[] = []
  on('clock.sleep', async (_, e) => (sleeps.push(e.ms), await wait(20), { value: undefined }) as never)
  let id = A
  let now = NOW
  fakeSessionState(on, { id: () => id, now: () => now })

  await $.session.start(startTerminal as never)
  h.armed = true
  now = NOW + 61_000
  await $.prompt.submit(composer as never)
  await until(() => h.held)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  await $.session.end({ sessionId: A, reason: 'clear' } as never)
  // 500: l'attesa della coda di session.end (ICH-543); 1000: l'attesa delle scritture della sessione lasciata; 1000: la
  // scadenza del conteggio della UI (ICH-264), con l'orologio fermo.
  expect(sleeps).toEqual([500, 1000, 1000])
  expect([...store.keys()]).toEqual(['s:bbbbbbbb22222222:meta'])
  // La coda va avanti: l'evento dopo della sessione nuova arriva.
  await $.prompt.submit(composer as never)
  h.release()
  await wait(30)
})

// Scadenza condivisa di session.end (ICH-571): 1 s dall'inizio dell'evento per le attese e le delete.
test('session.end con molte chiavi e uno store lento: dopo 1 s nessuna delete, la scheda resta e session_end è nel log (ICH-571)', async ($, on) => {
  const files = new Map<string, string>()
  const keys = Array.from({ length: 160 }, (_, i): [string, unknown] => [`s:${ID}:k${i}`, i])
  // Le chiavi della sessione stanno già nello store; la scheda la scrive la nascita.
  const store = new Map<string, unknown>(keys)
  let now = NOW
  fakeFs(on, files)
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  // Ogni delete costa 10 ms dell'orologio della mod.
  on('store.delete', (_, e) => (store.delete(e.key), (now += 10), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  on('clock.sleep', async () => (await wait(20), { value: undefined }) as never)
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect(store.size).toBe(61)
  expect(store.has(`s:${ID}:meta`)).toBe(true)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'store_error', 'session_end'])
  expect(events(files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 61 keys left' })
})

test('dietro un gestore fermo la chiusura partita dopo la scadenza non cancella niente: la scheda resta alla ricerca (ICH-571)', async ($, on) => {
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  const h = stallingFs(on, files)
  on('clock.sleep', async () => (await wait(20), { value: undefined }) as never)
  fakeStore(on, store)
  let now = NOW
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  h.hold = true
  const turn = $.turn.complete(turnDone as never)
  try {
    await until(() => h.held)
    await $.session.end({ sessionId: ID, reason: 'clear' } as never)
    // Il gestore fermo finisce 2 s dopo l'inizio di session.end, oltre la scadenza.
    now = NOW + 2000
  } finally {
    h.release()
  }
  await turn
  await until(() => events(files).some(e => e.event === 'session_end'))
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'store_error', 'session_end'])
  expect(events(files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 1 keys left' })
})

test('session.end della sessione corrente con un battito in volo che non risponde finisce alla scadenza: la scheda resta e session_end è nel log (ICH-571)', async ($, on) => {
  const files = new Map<string, string>()
  const store = new Map<string, unknown>()
  fakeFs(on, files)
  const h = holdingStore(on, store, `s:${ID}:meta`)
  let now = NOW
  // Uno sleep sposta avanti l'orologio della mod.
  on('clock.sleep', async (_, e) => ((now += e.ms), await wait(20), { value: undefined }) as never)
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  // Un evento dopo più di 60 s vale come battito (ICH-578), senza await: la sua scrittura resta in volo.
  h.armed = true
  now = NOW + 61_000
  await $.prompt.submit(composer as never)
  await until(() => h.held)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect([...store.keys()]).toEqual([`s:${ID}:meta`])
  expect(events(files).map(e => e.event).slice(-2)).toEqual(['store_error', 'session_end'])
  expect(events(files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 1 keys left' })
  h.release()
  await wait(30)
})

test('dopo /clear l attesa delle scritture della sessione lasciata finisce alla scadenza di session.end (ICH-571)', async ($, on) => {
  const A = 'aaaaaaaa11111111'
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  const h = holdingStore(on, store, `s:${A}:meta`)
  const sleeps: number[] = []
  on('clock.sleep', async (_, e) => (sleeps.push(e.ms), await wait(20), { value: undefined }) as never)
  let id = A
  let now = NOW
  // Da step in poi ogni lettura dell'orologio vale 300 ms più della precedente.
  let step = 0
  fakeSessionState(on, { id: () => id, now: () => (now += step) - step })

  await $.session.start(startTerminal as never)
  h.armed = true
  now = NOW + 61_000
  await $.prompt.submit(composer as never)
  await until(() => h.held)
  id = 'bbbbbbbb22222222'
  await $.prompt.submit(composer as never)
  step = 300
  await $.session.end({ sessionId: A, reason: 'clear' } as never)
  // 500: l'attesa della coda; 700: quella delle scritture, fino alla scadenza (1000 meno i 300 ms già passati); 400: il
  // conteggio della UI (ICH-264), con quello che resta dopo un'altra lettura dell'orologio.
  expect(sleeps).toEqual([500, 700, 400])
  h.release()
  await wait(30)
})

test('nascita tardiva con la scheda di un processo morto: store_sweep e scheda nuova', async ($, on) => {
  const store = new Map<string, unknown>([[`s:${ID}:meta`, { startedAt: 1, seenAt: DEAD, root: '/w' }], [`s:${ID}:q:1`, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeStore(on, store)
  let surfaces: string[] = []
  fakeSessionState(on, { surfaces: () => surfaces })

  await $.session.start({ cwd: '/w', surface: null, isInteractive: true } as never)
  expect(store.size).toBe(2)
  surfaces = ['desktop']
  await $.prompt.submit(composer as never)
  // La domanda del processo morto va nella fascia del desktop con la raccolta della prima ricerca (ICH-264).
  await until(() => events(files).some(e => e.event === 'ui_lost'))
  expect([...store.entries()]).toEqual([[`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }], [UI_OPEN, [lostNotice(1)]]])
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'store_sweep', 'ui_lost', 'session_end'])
})

test('resume con una delete che rifiuta: niente stato e scheda vecchia; il prompt dopo finisce la pulizia', async ($, on) => {
  const old = { startedAt: 1, seenAt: DEAD, root: '/w' }
  const store = new Map<string, unknown>([[`s:${ID}:meta`, old], [`s:${ID}:q:1`, 'domanda']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  let refuse = true
  const del = versionedGetSet(on, store)
  on('store.delete', (_, e) => {
    if (refuse && e.key === `s:${ID}:q:1`) throw new Error('store bloccato')
    return del(e)
  })
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  expect(store.get(`s:${ID}:meta`)).toEqual(old)
  expect(store.has(`s:${ID}:q:1`)).toBe(true)
  // La domanda passa alla UI alla prima pulizia, anche se a metà: una volta sola (ICH-264), sotto la vita della scheda
  // morta (ICH-650).
  expect(store.get(`ui:lost:${ID}:${DEAD}`)).toEqual({ n: 1 })
  refuse = false
  await $.prompt.submit(composer as never)
  await until(() => events(files).some(e => e.event === 'ui_lost'))
  expect([...store.entries()]).toEqual([[`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }], [UI_OPEN, [lostNotice(1)]]])
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'store_error', 'config', 'bank', 'store_sweep', 'ui_lost', 'session_end'])
})

test('una ricerca in volo quando arriva session.end non scrive righe dopo session_end', async ($, on) => {
  const store = new Map<string, unknown>([['s:morta:meta', deadMeta]])
  const files = new Map<string, string>()
  fakeFs(on, files)
  let held = true
  let calls = 0
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  on('store.delete', (_, e) => (store.delete(e.key), { value: undefined }) as never)
  // La prima lettura delle chiavi è quella della ricerca: resta ferma fino a dopo session.end.
  on('store.keys', async () => {
    if (calls++ === 0) while (held) await wait(2)
    return { value: [...store.keys()] }
  })
  fakeSessionState(on)

  await $.session.start(startTerminal as never)
  await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  held = false
  await until(() => !store.has('s:morta:meta'))
  await wait(30)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

test('senza interfaccia nessun battito e nessuna ricerca', async ($, on) => {
  const store = new Map<string, unknown>([['s:morta:meta', deadMeta]])
  const ops: string[] = []
  const periods: number[] = []
  fakeFs(on, new Map())
  fakeStore(on, store, ops)
  fakeSessionState(on, { surfaces: [] })
  on('clock.every', (_, e) => (periods.push(e.ms), { value: undefined }) as never)

  await $.session.start({ cwd: '/w', surface: null, isInteractive: false } as never)
  await $.prompt.submit(composer as never)
  await wait(30)
  expect(periods).toEqual([])
  expect(ops).toEqual([])
  expect(store.has('s:morta:meta')).toBe(true)
})

test('una delete della pulizia che rifiuta non rompe l hook: store_error nel log, la scheda resta', async ($, on) => {
  const store = new Map<string, unknown>([['s:morta:meta', deadMeta], ['s:morta:q:1', 'a']])
  const files = new Map<string, string>()
  fakeFs(on, files)
  const del = versionedGetSet(on, store)
  on('store.delete', (_, e) => {
    if (e.key === 's:morta:q:1') throw new Error('store bloccato')
    return del(e)
  })
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  fakeSessionState(on)

  expect(await $.session.start(startTerminal as never)).toMatchObject({ cwd: '/w' })
  await until(() => events(files).some(e => e.event === 'store_error'))
  expect(events(files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: 's:morta:q:1' })
  // Niente cancellato e nessuna sessione pulita: nessuna riga store_sweep.
  expect(events(files).some(e => e.event === 'store_sweep')).toBe(false)
  expect(store.has('s:morta:meta')).toBe(true)
})

// Senza un hook clock.every il periodo viene rifiutato e l'intervallo finisce: è il timer fermo di ICH-578.
test('con il timer fermo un prompt dopo più di 60 s vale come battito; un turno dopo 30 s no', async ($, on) => {
  const store = new Map<string, unknown>()
  const ops: string[] = []
  fakeFs(on, new Map())
  fakeStore(on, store, ops)
  let now = NOW
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  now = NOW + 60_001
  await $.prompt.submit(composer as never)
  await wait(10)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: NOW, seenAt: NOW + 60_001, root: '/w' })
  now = NOW + 90_000
  await $.turn.complete(turnDone as never)
  await wait(10)
  expect(ops.filter(op => op === `set s:${ID}:meta`).length).toBe(2)
})

test('il turno di un subagente non vale come battito', async ($, on) => {
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  fakeStore(on, store)
  let now = NOW
  fakeSessionState(on, { now: () => now })

  await $.session.start(startTerminal as never)
  now = NOW + 120_000
  await $.turn.complete({ ...turnDone, agentId: 'agente-1' } as never)
  await wait(10)
  expect(store.get(`s:${ID}:meta`)).toEqual({ startedAt: NOW, seenAt: NOW, root: '/w' })
})

// Recall (spec/recall/spec.md §3, §12, §15 e «Decisioni sui test», punto di bordo).
const RECALL_ID = 'abcdef1234567890'
const RECALL_REPLY = JSON.stringify({ results: [{ text: 'una memoria', type: 'world' }] })
const CORE_RECALL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'
const recallPrompt = { ...composer, text: 'che cosa abbiamo deciso sul recall?', context: ['preesistente'] }
const recallLog = (files: Map<string, string>) => events(files).filter(e => e.event.startsWith('recall'))
type FakeReply = { status: number; text: string }
// Server finto del recall; gate trattiene la risposta, fail fa lanciare http.fetch, replies dà la risposta di un URL
// (le altre sono RECALL_REPLY). La scadenza finta di fetchWithin è di 2 s. Fuori da git il bank di lettura è uno solo
// (il core). opened e storeOps raccolgono ui.open e le chiamate allo store, closed ogni ui.close; placed è isPlaced
// di ui.open e atOpen gira quando ui.open arriva. run risponde a process.run (il sonno della domanda), now a clock.now.
function fakeRecall(on: On, fetched: { url: string; body: string }[], opts: { gate?: () => Promise<void>; fail?: boolean; replies?: Record<string, FakeReply>; seen?: unknown[]; opened?: unknown[]; closed?: unknown[]; placed?: boolean; atOpen?: () => void; run?: () => Promise<void>; exitCode?: number; now?: () => number; surfaces?: string[]; store?: Map<string, unknown>; storeOps?: string[] } = {}) {
  fakeStore(on, opts.store ?? new Map(), opts.storeOps)
  on('http.fetch', async (_, e) => {
    fetched.push({ url: e.url, body: typeof e.init?.body === 'string' ? e.init.body : '' })
    if (opts.fail) throw new Error('rete giù')
    await opts.gate?.()
    const r = opts.replies?.[e.url] ?? { status: 200, text: RECALL_REPLY }
    return { value: { status: r.status, ok: r.status >= 200 && r.status < 300, text: r.text } } as never
  })
  on('ui.open', (_, e) => {
    opts.opened?.push(e)
    opts.atOpen?.()
    return { value: opts.placed ? { isPlaced: true } : { isPlaced: false, reason: 'no' } } as never
  })
  on('ui.close', (_, e) => (opts.closed?.push(e), { value: undefined }) as never)
  on('process.run', async () => {
    await (opts.run ?? (() => wait(5)))()
    return { value: { exitCode: opts.exitCode ?? 0, stdout: '', stderr: '' } } as never
  })
  on('session.surfaces', () => ({ value: opts.surfaces ?? ['terminal'] }) as never)
  on('session.id', () => ({ value: RECALL_ID }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('clock.now', () => ({ value: opts.now?.() ?? Date.UTC(2026, 10, 24, 8) }) as never)
  on('clock.sleep', async () => (await wait(2000), { value: undefined }) as never)
  on('prompt.submit', (_, e) => (opts.seen?.push(e), { text: 'dal-core' }) as never)
  on('session.end', (_, e) => e as never)
}
const recallDone = (files: Map<string, string>) => until(() => recallLog(files).length > 0)

for (const [name, submit] of [
  ['isMeta', { ...recallPrompt, isMeta: true }],
  ['origin plugin', { ...recallPrompt, origin: { kind: 'plugin', name: 'altra' } }],
  ['origin scheduled-trigger', { ...recallPrompt, origin: { kind: 'scheduled-trigger' } }],
] as const)
test(`con ${name} il recall gira lo stesso`, { options: { recall_mode: 'shadow', recall_banks: 'core' } }, async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, fetched)

  await $.prompt.submit(submit as never)
  await recallDone(files)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(fetched.map(f => f.url)).toEqual(['http://127.0.0.1:8888/v1/default/banks/trinity-project/memories/recall'])
  expect(JSON.parse(fetched[0]?.body ?? '{}').query).toBe(recallPrompt.text)
  expect(recallLog(files).map(e => e.event)).toEqual(['recall'])
})

test('shadow: next riceve l evento invariato prima della risposta del server, nessun pannello, nessuna scrittura nello store', { options: { recall_mode: 'shadow', recall_banks: 'core', recall_result_filter_enabled: false } }, async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const order: string[] = []
  const seen: unknown[] = []
  const opened: unknown[] = []
  const storeOps: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  // La risposta arriva solo dopo la fine di prompt.submit: un gestore che aspettasse il recall vedrebbe la scadenza finta (2 s).
  let submitted = false
  fakeRecall(on, fetched, { seen, opened, storeOps, gate: async () => {
    while (!submitted) await wait(2)
    order.push('risposta del server')
  } })

  expect(await $.prompt.submit(recallPrompt as never)).toMatchObject({ text: 'dal-core' })
  order.push('fine di prompt.submit')
  submitted = true
  await recallDone(files)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)

  expect(order).toEqual(['fine di prompt.submit', 'risposta del server'])
  expect(seen).toEqual([recallPrompt])
  expect(opened).toEqual([])
  expect(storeOps.filter(op => op.startsWith('set') || op.startsWith('delete'))).toEqual([`set s:${RECALL_ID}:meta`, `delete s:${RECALL_ID}:meta`])
  const log = recallLog(files)
  expect(log.length).toBe(1)
  expect(log[0]).toMatchObject({ event: 'recall', mode: 'shadow', source: 'fresh', n_results: 1, outcome: 'would_inject', banks: ['trinity-project'] })
  expect(log[0].injected).toEqual([{ route: 'filter_disabled', type: 'world', text: 'una memoria' }])
})

test('http.fetch che lancia: recall_error nel log, nessun rifiuto e next chiamato', { options: { recall_mode: 'shadow', recall_banks: 'core' } }, async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const seen: unknown[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, fetched, { seen, fail: true })

  expect(await $.prompt.submit(recallPrompt as never)).toMatchObject({ text: 'dal-core' })
  await recallDone(files)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(seen).toEqual([recallPrompt])
  expect(fetched.length).toBe(1)
  const log = recallLog(files)
  expect(log.map(e => e.event)).toEqual(['recall_error'])
  expect(log[0]).toMatchObject({ query: recallPrompt.text, error: 'network' })
})

// Live (§3, §12, §13): il blocco della memoria di RECALL_REPLY, scritto qui alla lettera.
const RECALL_BLOCK = '## Hindsight persistent memory (advisory, source: fresh)\n\n- (world) una memoria\n\nUse as consultative context. Verify mutable facts against the repo.'
const RECALL_PANE = 'hindsight-recall'
const ANTHROPIC = 'https://api.anthropic.com/v1/messages'
// Anthropic finto che classifica medium l'unica memoria: con il filtro acceso resta solo la domanda.
const MEDIUM = {
  [ANTHROPIC]: {
    status: 200,
    text: JSON.stringify({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      content: [{ type: 'text', text: JSON.stringify({ classifications: [{ index: 0, confidence: 'medium', reason: 'plausible_but_uncertain' }] }) }],
      stop_reason: 'end_turn',
    }),
  },
}
const LIVE_MEDIUM = { recall_mode: 'live', recall_banks: 'core', recall_result_filter_enabled: true, anthropic_api_key: 'sk-ant-prova' }
const PANE_PROPS = { title: 'Hindsight', isFocused: true, bodyColumns: 60, placement: 'inline', scroll: { offset: 0, bodyRows: 20 }, view: {} }
const recallPane = { plugin: 'hindsight-mod', surface: 'terminal', component: 'Pane', requestId: RECALL_PANE, props: PANE_PROPS as never } as const
const consentOf = (files: Map<string, string>) => recallLog(files).filter(e => e.event === 'recall_consent')
// Le chiusure del pannello del recall, e quelle fatte dalla mod: a session.end la mod chiude anche hindsight-domande.
const recallCloses = (closed: unknown[]) => closed.filter(e => (e as { id: string }).id === RECALL_PANE)
const modCloses = (closed: unknown[]) => recallCloses(closed).filter(e => (e as { origin: { kind: string } }).origin.kind === 'plugin')
// Sole medium con il pannello collocato: il log in files, l'evento che arriva a next in seen, ui.open e ui.close in opened
// e closed. opts cambia le risposte finte di fakeRecall.
function mediumWorld(on: On, opts: Parameters<typeof fakeRecall>[2] = {}) {
  const w = { seen: [] as unknown[], opened: [] as unknown[], closed: [] as unknown[], files: new Map<string, string>() }
  fakeFs(on, w.files)
  fakeRecall(on, [], { seen: w.seen, opened: w.opened, closed: w.closed, placed: true, replies: MEDIUM, ...opts })
  return w
}

test('live con memorie high: next riceve il blocco in fondo a context, senza domanda', { options: { recall_mode: 'live', recall_banks: 'core', recall_result_filter_enabled: false } }, async ($, on) => {
  const seen: unknown[] = []
  const opened: unknown[] = []
  const files = new Map<string, string>()
  // fs senza clock.after: senza domanda il prompt non aspetta la scrittura del log, che va nel file a session.end.
  readsFs(on, files)
  fakeRecall(on, [], { seen, opened, placed: true })

  expect(await $.prompt.submit(recallPrompt as never)).toMatchObject({ text: 'dal-core' })
  expect(recallLog(files)).toEqual([])
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(seen).toEqual([{ ...recallPrompt, context: ['preesistente', RECALL_BLOCK] }])
  expect(opened).toEqual([])
  expect(recallLog(files)).toMatchObject([{ event: 'recall', mode: 'live', outcome: 'injected' }])
  expect(consentOf(files)).toEqual([])
})

test('live senza memorie: next riceve l evento invariato', { options: { recall_mode: 'live', recall_banks: 'core', recall_result_filter_enabled: false } }, async ($, on) => {
  const seen: unknown[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, [], { seen, replies: { [CORE_RECALL]: { status: 200, text: JSON.stringify({ results: [] }) } } })

  await $.prompt.submit(recallPrompt as never)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(seen).toEqual([recallPrompt])
  expect(recallLog(files)).toMatchObject([{ event: 'recall', mode: 'live', outcome: 'none', n_results: 0 }])
})

test('sole medium e «Sì»: pannello con le memorie, evento recall già nel file, blocco in fondo a context, pannello chiuso', { options: LIVE_MEDIUM }, async ($, on) => {
  const seen: unknown[] = []
  const opened: unknown[] = []
  const closed: unknown[] = []
  const files = new Map<string, string>()
  // fs senza clock.after: il buffer del log va nel file solo con un flush, come prima della domanda.
  readsFs(on, files)
  let atOpen: Record<string, unknown>[] = []
  fakeRecall(on, [], { seen, opened, closed, placed: true, replies: MEDIUM, atOpen: () => void (atOpen = recallLog(files)) })

  const submitted = $.prompt.submit(recallPrompt as never)
  await until(() => opened.length > 0)
  expect(opened).toEqual([{ id: RECALL_PANE, title: 'Hindsight', focus: true, closeOnEscape: true }])
  expect(atOpen).toMatchObject([{ event: 'recall', mode: 'live', outcome: 'asked', to_ask: [{ route: 'classifier_medium', text: 'una memoria' }] }])

  const ui = await $.ui.mount(recallPane)
  const text = async (t: string) => (await ui.find({ type: 'Text', text: t }))?.props
  expect(await text('Hindsight')).toMatchObject({ bold: true })
  expect(await text('Ho delle memorie che potrebbero essere utili, le vuoi usare?')).toBeDefined()
  expect(await text('- (world) una memoria')).toBeDefined()
  expect(await text('Senza risposta entro 60 s il prompt parte senza memorie.')).toBeDefined()
  expect((await ui.find({ key: 'recall-yes' }))?.props).toMatchObject({ label: 'Sì', hotkey: 's' })
  expect((await ui.find({ key: 'recall-no' }))?.props).toMatchObject({ label: 'No', hotkey: 'n' })
  await ui.press({ key: 'recall-yes' })
  await submitted
  await ui.unmount()
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)

  expect(seen).toEqual([{ ...recallPrompt, context: ['preesistente', RECALL_BLOCK] }])
  expect(modCloses(closed)).toEqual([{ id: RECALL_PANE, origin: { kind: 'plugin' } }])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer: 'yes' }])
})

// Le altre risposte della domanda: il pannello collocato si apre, la risposta arriva con act, il prompt parte senza blocco.
// La chiusura della persona (ui.close con origine person) qui manca: il $ del kit non solleva ui.close e gli hook del
// test non possono chiamare $.ui.close.
for (const [name, answer, act, opts] of [
  ['«No»', 'no', async ($: Engine) => {
    const ui = await $.ui.mount(recallPane)
    await ui.press({ key: 'recall-no' })
    await ui.unmount()
  }, {}],
  // Con l'orologio fermo, un sleep che esce subito senza essere preso come errore farebbe girare il ciclo per sempre.
  ['sleep che esce con 1', 'timeout', async () => {}, { exitCode: 1 }],
  ['process.run che rifiuta (reload)', 'timeout', async () => {}, { run: async () => {
    throw new Error('reload')
  } }],
] as const)
test(`sole medium e ${name}: nessun blocco, recall_consent ${answer}, pannello chiuso`, { options: LIVE_MEDIUM }, async ($, on) => {
  const { seen, opened, closed, files } = mediumWorld(on, opts)

  const submitted = $.prompt.submit(recallPrompt as never)
  await until(() => opened.length > 0)
  await act($)
  await submitted
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(opened.length).toBe(1)
  expect(seen).toEqual([recallPrompt])
  expect(modCloses(closed)).toEqual([{ id: RECALL_PANE, origin: { kind: 'plugin' } }])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer }])
})

test('sole medium e 60 s senza risposta sull orologio finto: nessun blocco, timeout, pannello chiuso', { options: LIVE_MEDIUM }, async ($, on) => {
  // Ogni sonno della domanda fa passare 15 s: la scadenza arriva al quinto controllo, senza aspettare davvero.
  let now = Date.UTC(2026, 10, 24, 8)
  const sleeps: number[] = []
  const { seen, opened, closed, files } = mediumWorld(on, { now: () => now, run: async () => {
    sleeps.push(now)
    now += 15_000
  } })

  await $.prompt.submit(recallPrompt as never)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(opened.length).toBe(1)
  expect(sleeps.length).toBe(4)
  expect(seen).toEqual([recallPrompt])
  expect(modCloses(closed)).toEqual([{ id: RECALL_PANE, origin: { kind: 'plugin' } }])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer: 'timeout', wait_ms: 60_000 }])
})

test('sole medium con un prompt che non viene dal composer: nessun pannello, nessun blocco, no_ui', { options: LIVE_MEDIUM }, async ($, on) => {
  const { seen, opened, closed, files } = mediumWorld(on)
  const submit = { ...recallPrompt, origin: { kind: 'plugin', name: 'altra' } }

  await $.prompt.submit(submit as never)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(opened).toEqual([])
  expect(recallCloses(closed)).toEqual([])
  expect(seen).toEqual([submit])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer: 'no_ui' }])
})

test('sole medium senza superfici (claude -p): nessun pannello, nessun blocco, no_ui', { options: LIVE_MEDIUM }, async ($, on) => {
  const { seen, opened, closed, files } = mediumWorld(on, { surfaces: [] })

  await $.prompt.submit(recallPrompt as never)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(opened).toEqual([])
  expect(recallCloses(closed)).toEqual([])
  expect(seen).toEqual([recallPrompt])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer: 'no_ui' }])
})

test('sole medium con il pannello non collocato: nessun blocco, no_ui, e la mod chiude il pannello', { options: LIVE_MEDIUM }, async ($, on) => {
  const { seen, opened, closed, files } = mediumWorld(on, { placed: false })

  await $.prompt.submit(recallPrompt as never)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(opened.length).toBe(1)
  expect(seen).toEqual([recallPrompt])
  expect(modCloses(closed)).toEqual([{ id: RECALL_PANE, origin: { kind: 'plugin' } }])
  expect(consentOf(files)).toMatchObject([{ n: 1, answer: 'no_ui' }])
})

// Reranker degradato (§8). Il prompt viene da un'altra mod: il failcheck non gira e non tocca le chiavi fc:rr:. Due bank
// con memorie diverse e punteggi del reranker: l'unico messaggio è quello di Voyage.
const RR_KEY = `fc:rr:${RECALL_ID}`
const fromPlugin = { ...recallPrompt, origin: { kind: 'plugin', name: 'altra' } }
const hits = (text: string) => ({ status: 200, text: JSON.stringify({ results: [{ text, type: 'world', scores: { reranker: 0.5 } }] }) })
const VOYAGE_500 = {
  [CORE_RECALL]: hits('una memoria'),
  'http://127.0.0.1:8888/v1/default/banks/altro/memories/recall': hits('un altra memoria'),
  'https://api.voyageai.com/v1/rerank': { status: 500, text: 'boom' },
}
const RR_OPTS = { recall_mode: 'live', failcheck_mode: 'live', recall_banks: 'core, altro', voyage_api_key: 'pa-prova', recall_result_filter_enabled: false }

test('reranker degradato in live: Voyage risponde 500 e lo store riceve fc:rr: della sessione', { options: RR_OPTS }, async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const store = new Map<string, unknown>()
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, fetched, { store, replies: VOYAGE_500 })

  await $.prompt.submit(fromPlugin as never)
  await until(() => store.has(RR_KEY))
  expect(fetched.map(f => f.url)).toContain('https://api.voyageai.com/v1/rerank')
  expect(store.get(RR_KEY)).toEqual({ ts: ['2026-11-24T08:00:00Z'], msg: 'rerank globale multi-bank fallito (http 500)' })
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(recallLog(files)).toMatchObject([{ event: 'recall', mode: 'live', merge: 'rerank-failed-min-score', rerank_error: 'http 500' }])
})

test('reranker degradato in live con un bank: risultati senza scores.reranker e fc:rr: della sessione', { options: { recall_mode: 'live', failcheck_mode: 'live', recall_banks: 'core', recall_result_filter_enabled: false } }, async ($, on) => {
  const store = new Map<string, unknown>()
  fakeFs(on, new Map())
  fakeRecall(on, [], { store })

  await $.prompt.submit(fromPlugin as never)
  await until(() => store.has(RR_KEY))
  expect(store.get(RR_KEY)).toEqual({ ts: ['2026-11-24T08:00:00Z'], msg: 'risultati senza scores.reranker: reranker del server in fallback RRF' })
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
})

test('reranker degradato in live senza superfici: nessuna scrittura fc:rr:', { options: RR_OPTS }, async ($, on) => {
  const storeOps: string[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, [], { storeOps, surfaces: [], replies: VOYAGE_500 })

  await $.prompt.submit(fromPlugin as never)
  await recallDone(files)
  await wait(50)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(recallLog(files)).toMatchObject([{ event: 'recall', rerank_error: 'http 500' }])
  expect(storeOps.filter(op => op.includes('fc:rr:'))).toEqual([])
})

test('live con http.fetch che lancia: recall_error e next chiamato', { options: { recall_mode: 'live', recall_banks: 'core' } }, async ($, on) => {
  const seen: unknown[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, [], { seen, fail: true })

  await $.prompt.submit(recallPrompt as never)
  await recallDone(files)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(seen).toEqual([recallPrompt])
  expect(recallLog(files).map(e => e.event)).toEqual(['recall_error'])
})

test('recall_mode off (il default): nessuna http.fetch e nessuna riga recall nel log', async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  fakeRecall(on, fetched)

  await $.prompt.submit(recallPrompt as never)
  await wait(100)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  expect(fetched).toEqual([])
  expect(recallLog(files)).toEqual([])
})

test('session.end durante il recall: nessuna riga recall dopo session_end', { options: { recall_mode: 'shadow', recall_banks: 'core' } }, async ($, on) => {
  const fetched: { url: string; body: string }[] = []
  const files = new Map<string, string>()
  fakeFs(on, files)
  let release = false
  fakeRecall(on, fetched, { gate: async () => {
    while (!release) await wait(2)
  } })

  await $.prompt.submit(recallPrompt as never)
  await until(() => fetched.length > 0)
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
  release = true
  await wait(100)
  expect(events(files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
})

// Retain a fine turno (spec/retain/spec.md §3 e «Decisioni sui test», punto di bordo; ICH-252).
const RETAIN_ID = 'abcdef1234567890'
const RETAIN_KEY = `s:${RETAIN_ID}:retain`
const TURN = { answer: 'risposta', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' }
const ROWS = [
  { role: 'user', text: 'domanda', toolUses: [] },
  { role: 'assistant', text: 'risposta', toolUses: [] },
]
// order: "messages" a ogni lettura delle righe, "next" quando il gestore sotto la mod riceve il turno, "fetch" a ogni
// richiesta. fetched: "<metodo> <url>". lines: le righe di $.ui.log. hang: http.fetch e clock.sleep non rispondono mai.
// hold: http.fetch risponde quando hold() finisce, e clock.sleep non risponde mai (nessun timeout prima).
// gate: il testo della risposta di OpenAI (senza, '{}': errore json del gate); TypeSafe dà sempre RETAIN_JEV. post: lo
// stato della POST a /memories (200 senza), posts i suoi corpi. runs: gli argv di process.run, inits le sue opzioni; run
// la sua risposta. refuse: le chiavi che lo store rifiuta. recall: il testo della risposta del recall dei candidati
// (senza, nessun candidato). opened e closed: gli argomenti di ui.open e ui.close, che riescono; refuseOpen e
// refuseClose li fanno rifiutare. commands: le richieste di command.register (false: il test mette il suo hook).
// id: l id della sessione (senza, RETAIN_ID); se lancia, $.session.id() rifiuta. patch: lo stato della PATCH del ritiro
// per URL (200 senza). placed false: ui.open risponde che il pannello non è collocato. opening: ui.open risponde quando finisce.
// reading: il gancio delle letture dello store di fakeStore. Il GET di una memoria prima del ritiro (ADR 0037) risponde
// con il testo che la memoria ha nelle domande di ritiro lette dalla mod, e state valid; edited: il testo di adesso sul
// server, per id.
function fakeRetain(on: On, o: { files: Map<string, string>; store: Map<string, unknown>; ops: string[]; order: string[]; fetched: string[]; lines: string[]; surfaces?: string[]; hang?: boolean; hold?: () => Promise<void>; gate?: string; post?: number; posts?: string[]; runs?: string[]; inits?: unknown[]; run?: (argv: readonly string[]) => { exitCode: number; stdout: string }; refuse?: (key: string) => boolean; recall?: string; opened?: unknown[]; closed?: unknown[]; refuseOpen?: boolean; refuseClose?: boolean; commands?: unknown[] | false; id?: () => string | Promise<string>; patch?: (url: string) => number; placed?: boolean; opening?: () => Promise<void>; reading?: (key: string) => void | Promise<void>; deleting?: (key: string) => void; edited?: Record<string, string> }) {
  fakeFs(on, o.files, false, undefined, o.commands)
  const texts = new Map<string, string>()
  const remember = (key: string) => {
    const q = o.store.get(key) as { kind?: unknown; memories?: { id?: unknown; text?: unknown }[] } | undefined
    if (q?.kind === 'invalidate') for (const m of q.memories ?? []) if (typeof m.id === 'string' && typeof m.text === 'string') texts.set(m.id, m.text)
  }
  fakeStore(on, o.store, o.ops, o.refuse, key => (remember(key), o.reading?.(key)), o.deleting)
  on('ui.log', (_, e) => (o.lines.push(e.text), { value: undefined }) as never)
  on('ui.open', async (_, e) => {
    o.opened?.push(e)
    if (o.refuseOpen) throw new Error('ui.open rifiutato')
    await o.opening?.()
    return { value: o.placed === false ? { isPlaced: false, reason: 'terminale stretto' } : { isPlaced: true } } as never
  })
  on('ui.close', (_, e) => {
    o.closed?.push(e)
    if (o.refuseClose) throw new Error('ui.close rifiutato')
    return { value: undefined } as never
  })
  const never = new Promise<never>(() => undefined)
  on('http.fetch', async (_, e) => {
    o.order.push('fetch')
    o.fetched.push(`${e.init?.method ?? 'GET'} ${e.url}`)
    if (o.hang) await never
    await o.hold?.()
    const reply = (status: number, text: string) => ({ value: { status, ok: status >= 200 && status < 300, text } }) as never
    if (e.url === OPENAI_URL && o.gate) return reply(200, o.gate)
    if (e.url === TYPESAFE_URL) return reply(200, RETAIN_JEV)
    if (e.url.endsWith('/memories/recall') && o.recall) return reply(200, o.recall)
    if (e.url.endsWith('/memories') && e.init?.method === 'POST') {
      o.posts?.push(typeof e.init.body === 'string' ? e.init.body : '')
      return reply(o.post ?? 200, '{"success":true}')
    }
    if (e.init?.method === 'PATCH') return reply(o.patch?.(e.url) ?? 200, '{}')
    const memory = e.init?.method === 'GET' ? /\/memories\/([^/?]+)$/.exec(e.url)?.[1] : undefined
    if (memory !== undefined) {
      const id = decodeURIComponent(memory)
      return reply(200, JSON.stringify({ id, text: o.edited?.[id] ?? texts.get(id) ?? '', state: 'valid' }))
    }
    return reply(200, '{}')
  })
  on('process.run', (_, e) => {
    o.runs?.push(e.argv.join(' '))
    o.inits?.push(e.init)
    return { value: { ...(o.run ?? gitOk)(e.argv), stderr: '' } } as never
  })
  on('session.surfaces', () => ({ value: o.surfaces ?? ['terminal'] }) as never)
  on('session.messages', () => (o.order.push('messages'), { value: ROWS }) as never)
  on('session.id', async () => ({ value: o.id ? await o.id() : RETAIN_ID }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('session.cwd', () => ({ value: '/w/progetto' }) as never)
  on('clock.now', () => ({ value: Date.UTC(2026, 10, 28, 8) }) as never)
  on('clock.sleep', async () => ((o.hang || o.hold) && (await never), { value: undefined }) as never)
  on('turn.complete', (_, e) => (o.order.push('next'), { text: e.answer, reason: 'answer' }) as never)
  on('session.end', (_, e) => e as never)
}
const retainWorld = (surfaces?: string[], hang?: boolean) => ({ files: new Map<string, string>(), store: new Map<string, unknown>(), ops: [] as string[], order: [] as string[], fetched: [] as string[], lines: [] as string[], posts: [] as string[], runs: [] as string[], inits: [] as unknown[], surfaces, hang })
const OPENAI_URL = 'https://api.openai.com/v1/chat/completions'
const TYPESAFE_URL = 'https://api.typesafe.ai/v1/systemone'
const GATE_URL = `POST ${OPENAI_URL}`
// Fuori da git il bank di scrittura auto vale il core.
const MEMORIES_URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project/memories'
const retainEvents = (files: Map<string, string>) => events(files).filter(e => String(e.event).startsWith('retain'))
const gitOk = (argv: readonly string[]) => ({ exitCode: 0, stdout: argv.includes('rev-parse') ? 'abc123def456\n' : 'main\n' })
// Risposta del gate: un retain sicuro (context non vuoto) con un claim; o cambia i campi.
const retainVerdict = (o: Record<string, unknown> = {}) =>
  JSON.stringify({ choices: [{ message: { content: JSON.stringify({ durable_claims: ['Un fatto'], covered_by: [], contradicted: [], contradiction_reason: '', action: 'retain', reason: 'durable_decision', preview: 'Anteprima', context: 'dominio', ...o }) } }] })
// Jev oltre la soglia: 0.9 × 1 × 1 sulle chiavi del punteggio, 0.1 sulle altre.
const JEV_KEYS = ['core', 'durable_decision', 'root_cause_or_workaround', 'environment_constraint', 'convention_or_preference', 'discarded_approach', 'ephemeral', 'repo_recoverable', 'open_question', 'unverified']
const JEV_P: Record<string, number> = { root_cause_or_workaround: 0.9, ephemeral: 0, repo_recoverable: 0 }
const RETAIN_JEV = JSON.stringify({ answers: Object.fromEntries(JEV_KEYS.map(k => [k, { noul: JEV_P[k] ?? 0.1 }])) })
const RETAIN_KEYS = { openai_api_key: 'sk-prova', typesafe_api_key: 'ts-prova', retain_every_n_turns: 1 }
const GATE_NOTICE = 'Hindsight: retain automatico non eseguito — errore tecnico del gate (json). Nessuna memoria salvata per questa finestra; il prossimo turno riprova.'

test('turn.complete in live: righe lette prima di next(e), contatore scritto, eventi in live, nessuna richiesta', { options: { retain_mode: 'live' } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, w)
  expect(await $.turn.complete(TURN as never)).toMatchObject({ text: 'risposta' })
  expect(w.order).toEqual(['messages', 'next'])
  expect(w.store.get(RETAIN_KEY)).toEqual({ count: 1, gateErrorNotified: false })
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  expect(retainEvents(w.files)).toEqual([expect.objectContaining({ event: 'retain_skip', session: 'abcdef12', mode: 'live', reason: 'throttling' })])
  expect(w.fetched).toEqual([])
})

test('turn.complete in live con una http.fetch che non risponde mai: next(e) risponde, il lavoro staccato parte dopo', { options: { retain_mode: 'live', retain_every_n_turns: 1, openai_api_key: 'sk-prova' } }, async ($, on) => {
  const w = retainWorld(undefined, true)
  fakeRetain(on, w)
  expect(await $.turn.complete(TURN as never)).toMatchObject({ text: 'risposta' })
  await until(() => w.fetched.length > 0)
  expect(w.order).toEqual(['messages', 'next', 'fetch'])
  // Il recall dei candidati sul primo bank non risponde: il gate resta in attesa.
  expect(w.fetched).toEqual([expect.stringMatching(/^POST .*\/banks\/[^/]+\/memories\/recall$/)])
  // Un turno dopo, con il primo gate ancora in volo: anche lui risponde.
  expect(await $.turn.complete(TURN as never)).toMatchObject({ text: 'risposta' })
})

// Errore del gate: in shadow nessuna riga, in live l'avviso del §14.
for (const [mode, lines] of [['shadow', []], ['live', [GATE_NOTICE]]] as const)
  test(`${mode}: contatore scritto, richiesta al gate fatta, nessuna POST a /memories; errore del gate: contatore indietro di uno, ${lines.length} righe`, { options: { retain_mode: mode, openai_api_key: 'sk-prova' } }, async ($, on) => {
    const w = retainWorld()
    fakeRetain(on, w)
    for (let i = 0; i < 3; i++) await $.turn.complete(TURN as never)
    await until(() => retainEvents(w.files).some(e => e.event === 'retain_skip' && e.reason === 'gate_error'))
    expect(w.store.get(RETAIN_KEY)).toEqual({ count: 2, gateErrorNotified: true })
    expect(w.lines).toEqual([...lines])
    expect(w.fetched).toContain(GATE_URL)
    expect(w.fetched.filter(f => f.startsWith('POST') && f.endsWith('/memories'))).toEqual([])
    expect(retainEvents(w.files).slice(-2)).toEqual([
      expect.objectContaining({ event: 'retain_gate', session: 'abcdef12', mode, action: 'skip', reason: 'gate_error', error: 'json', candidates: 0, decision: 'error', jev_score: null }),
      expect.objectContaining({ event: 'retain_skip', session: 'abcdef12', mode, reason: 'gate_error', error: 'json', notified: true }),
    ])
  })

test('live: due errori del gate nella stessa sessione danno una riga sola con $.ui.log', { options: { retain_mode: 'live', retain_every_n_turns: 1, openai_api_key: 'sk-prova' } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, w)
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_skip' && e.reason === 'gate_error'))
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).filter(e => e.event === 'retain_skip' && e.reason === 'gate_error').length === 2)
  expect(w.lines).toEqual([GATE_NOTICE])
  expect(retainEvents(w.files).filter(e => e.event === 'retain_skip' && e.reason === 'gate_error').map(e => e.notified)).toEqual([true, false])
})

// Finding 1 della review di ICH-255: con il gate in volo la sessione si chiude; l'errore del gate che arriva dopo non dà
// righe, come gli eventi del log (guardia current === cur nell'adapter di $.ui.log).
test('live: un errore del gate dopo session.end non scrive righe nella conversazione', { options: { retain_mode: 'live', retain_every_n_turns: 1, openai_api_key: 'sk-prova' } }, async ($, on) => {
  let release = false
  const w = {
    ...retainWorld(),
    hold: async () => {
      while (!release) await wait(2)
    },
  }
  fakeRetain(on, w)
  await $.turn.complete(TURN as never)
  await until(() => w.fetched.length > 0)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  release = true
  await until(() => w.fetched.includes(GATE_URL))
  await wait(50)
  expect(w.lines).toEqual([])
  expect(w.store.has(RETAIN_KEY)).toBe(false)
})

const postedItem = (posts: string[]) => JSON.parse(posts[0] ?? '{}').items?.[0] ?? {}

test('live: memoria sicura salvata con una POST a /memories, branch e commit da process.run, eventi retain_gate → retain → retain_result', { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, { ...w, gate: retainVerdict() })
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_result'))
  expect(w.fetched.filter(f => f.endsWith('/memories'))).toEqual([`POST ${MEMORIES_URL}`])
  expect(JSON.parse(w.posts[0] ?? '{}').async).toBe(true)
  const item = postedItem(w.posts)
  expect(Object.keys(item)).toEqual(['content', 'context', 'tags', 'observation_scopes', 'timestamp', 'metadata', 'document_id'])
  expect(item.content).toStartWith('Anteprima\n\n- Un fatto\n\n## Conversation (recent turns)\n')
  expect([item.context, item.tags, item.observation_scopes, item.timestamp]).toEqual(['dominio', ['claude-code'], [['claude-code']], '2026-11-28T08:00:00.000Z'])
  // Fuori da git niente repo; l'ordine delle chiavi conta.
  expect(JSON.stringify(item.metadata)).toBe(JSON.stringify({ source: 'claude-code-hook', cwd: '/w/progetto', session_id: RETAIN_ID, branch: 'main', commit: 'abc123def456' }))
  expect(item.document_id).toMatch(new RegExp(`^${RETAIN_ID}-[0-9a-f]{12}$`))
  expect([...w.runs].sort()).toEqual(['git branch --show-current', 'git rev-parse --short=12 HEAD'])
  // Timeout di 5 s e nessun cwd: i comandi partono dalla cartella della sessione (finding 2 della review).
  expect(w.inits).toEqual([{ timeoutMs: 5000 }, { timeoutMs: 5000 }])
  const evs = retainEvents(w.files)
  expect(evs.map(e => e.event)).toEqual(['retain_gate', 'retain', 'retain_result'])
  expect(evs[0]).toMatchObject({ mode: 'live', action: 'retain', decision: 'save' })
  expect(evs[1]).toMatchObject({ mode: 'live', doc_id: item.document_id, bank: 'trinity-project', context: 'dominio', tags: ['claude-code'] })
  expect(evs[2]).toMatchObject({ mode: 'live', doc_id: item.document_id, status: 200 })
  expect(w.lines).toEqual([])
})

for (const [name, run, metadata] of [
  ['process.run che rifiuta', () => {
    throw new Error('ENOENT')
  }, {}],
  ['repo senza commit (rev-parse esce con 128)', (argv: readonly string[]) => (argv.includes('rev-parse') ? { exitCode: 128, stdout: '' } : { exitCode: 0, stdout: 'main\n' }), { branch: 'main' }],
] as const)
  test(`git() con ${name}: la POST parte, metadata senza i campi vuoti`, { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
    const w = retainWorld()
    fakeRetain(on, { ...w, gate: retainVerdict(), run })
    await $.turn.complete(TURN as never)
    await until(() => retainEvents(w.files).some(e => e.event === 'retain_result'))
    expect(JSON.stringify(postedItem(w.posts).metadata)).toBe(JSON.stringify({ source: 'claude-code-hook', cwd: '/w/progetto', session_id: RETAIN_ID, ...metadata }))
  })

test('shadow: memoria sicura, evento retain senza POST, senza process.run e senza retain_result', { options: { retain_mode: 'shadow', ...RETAIN_KEYS } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, { ...w, gate: retainVerdict() })
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain'))
  await wait(50)
  expect(retainEvents(w.files).map(e => [e.event, e.mode, e.decision])).toEqual([
    ['retain_gate', 'shadow', 'save'],
    ['retain', 'shadow', undefined],
  ])
  expect([w.posts, w.runs, w.lines]).toEqual([[], [], []])
})

// ICH-260: con una superficie la UI delle domande c'è, quindi una memoria smentita dà la domanda di ritiro e il pannello.
test('live: il gate smentisce un candidato del recall: retain_gate con invalidate ask, poi invalidate_question, la domanda di ritiro nello store, il pannello aperto senza focus e nessuna PATCH', { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = { ...retainWorld(), opened: [] as unknown[] }
  const recall = JSON.stringify({ results: [{ id: 'mem-1', text: 'Un fatto vecchio' }] })
  fakeRetain(on, { ...w, recall, gate: retainVerdict({ contradicted: [0], contradiction_reason: 'Ora vale il contrario' }) })
  await $.turn.complete(TURN as never)
  await until(() => events(w.files).some(e => e.event === 'invalidate_question') && w.opened.length > 0)
  const evs = events(w.files).filter(e => /^(retain|invalidate)/.test(String(e.event)))
  expect(evs.map(e => e.event)).toEqual(['retain_gate', 'retain', 'retain_result', 'invalidate_question'])
  expect(evs[0]).toMatchObject({ mode: 'live', candidates: 1, decision: 'save', invalidate: 'ask' })
  expect(evs[3]).toMatchObject({ session: 'abcdef12', mode: 'live', ids: ['mem-1'], reason: 'Ora vale il contrario' })
  expect(w.fetched.filter(f => f.startsWith('PATCH'))).toEqual([])
  expect([...w.store].filter(([k]) => k.includes(':q:'))).toEqual([
    [`s:${RETAIN_ID}:q:${evs[3].id}`, { kind: 'invalidate', createdAt: '2026-11-28T08:00:00.000Z', reason: 'Ora vale il contrario', memories: [{ id: 'mem-1', text: 'Un fatto vecchio', bank: 'trinity-project', bankUrl: 'http://127.0.0.1:8888/v1/default/banks/trinity-project' }] }],
  ])
  expect(w.opened).toEqual([{ id: 'hindsight-domande', title: 'Hindsight' }])
  expect(w.lines).toEqual([])
})

test('live con failcheck live: POST 500 → retain_error con where post e chiave fc:local: con il testo esatto', { options: { retain_mode: 'live', failcheck_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, { ...w, gate: retainVerdict(), post: 500 })
  await $.turn.complete(TURN as never)
  await until(() => [...w.store.keys()].some(k => k.startsWith('fc:local:')))
  const markers = [...w.store].filter(([k]) => k.startsWith('fc:local:')).map(([, v]) => (v as { msg?: unknown }).msg)
  expect(markers).toEqual(['non arrivato al server — http 500'])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_error', mode: 'live', error: 'http 500', where: 'post', doc_id: postedItem(w.posts).document_id })
  expect(w.lines).toEqual([])
})

// Finding 3 della review: un marker che lo store rifiuta non resta silenzioso (logMarker → store_error).
test('live con failcheck live: marker fc:local: rifiutato dallo store → retain_error con where post, poi store_error', { options: { retain_mode: 'live', failcheck_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, { ...w, gate: retainVerdict(), post: 500, refuse: key => key.startsWith('fc:local:') })
  await $.turn.complete(TURN as never)
  await until(() => events(w.files).some(e => e.event === 'store_error'))
  expect(events(w.files).filter(e => e.event === 'retain_error' || e.event === 'store_error')).toEqual([
    expect.objectContaining({ event: 'retain_error', mode: 'live', error: 'http 500', where: 'post' }),
    expect.objectContaining({ event: 'store_error', op: 'set', key: expect.stringMatching(/^fc:local:/) }),
  ])
  expect([...w.store.keys()].filter(k => k.startsWith('fc:local:'))).toEqual([])
})

// Decisione dell'utente su ICH-256: la POST di un gate in volo parte anche a sessione chiusa; gli eventi non vanno nel
// log chiuso, il marker di una POST fallita si scrive lo stesso.
test('live: gate in volo e session.end, la POST parte lo stesso e il marker si scrive, nessun evento dopo session_end', { options: { retain_mode: 'live', failcheck_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  let release = false
  const w = {
    ...retainWorld(),
    gate: retainVerdict(),
    post: 503,
    hold: async () => {
      while (!release) await wait(2)
    },
  }
  fakeRetain(on, w)
  await $.turn.complete(TURN as never)
  await until(() => w.fetched.length > 0)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  release = true
  await until(() => [...w.store.keys()].some(k => k.startsWith('fc:local:')))
  expect(w.posts).toHaveLength(1)
  expect(events(w.files).at(-1)?.event).toBe('session_end')
  expect(retainEvents(w.files)).toEqual([])
})

// Gate sovrapposti (ADR 0010): un turno nuovo non ferma il gate in volo; le stesse righe danno lo stesso document_id,
// e il server fa un upsert.
test('live: due gate sovrapposti salvano tutti e due con lo stesso document_id', { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  let release = false
  const w = {
    ...retainWorld(),
    gate: retainVerdict(),
    hold: async () => {
      while (!release) await wait(2)
    },
  }
  fakeRetain(on, w)
  await $.turn.complete(TURN as never)
  await $.turn.complete(TURN as never)
  await until(() => w.fetched.length >= 2)
  release = true
  await until(() => retainEvents(w.files).filter(e => e.event === 'retain_result').length === 2)
  expect(w.posts).toHaveLength(2)
  const ids = w.posts.map(p => JSON.parse(p).items[0].document_id)
  expect(ids[0]).toBe(ids[1])
})

test('isAborted vero: nessuna lettura delle righe e contatore invariato', { options: { retain_mode: 'shadow' } }, async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, w)
  w.store.set(RETAIN_KEY, { count: 1, gateErrorNotified: false })
  await $.turn.complete({ ...TURN, isAborted: true, reason: 'aborted' } as never)
  expect(w.order).toEqual(['next'])
  expect(w.store.get(RETAIN_KEY)).toEqual({ count: 1, gateErrorNotified: false })
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  expect(retainEvents(w.files).map(e => e.reason)).toEqual(['turn_incomplete'])
})

for (const [name, surfaces, agentId] of [
  ['agentId presente', ['terminal'], 'agente-1'],
  ['surfaces() vuoto', [], undefined],
] as const)
  test(`${name}: niente righe, nessuna scrittura nello store né http.fetch`, { options: { retain_mode: 'shadow' } }, async ($, on) => {
    const w = retainWorld([...surfaces])
    fakeRetain(on, w)
    await $.turn.complete({ ...TURN, agentId } as never)
    expect(w.order).toEqual(['next'])
    expect(w.ops.filter(op => !op.startsWith('get') && op !== 'keys')).toEqual([])
    expect(w.fetched).toEqual([])
  })

test('off: nessuna lettura delle righe, nessuna http.fetch, nessuna chiave del retain, nessun evento del retain', async ($, on) => {
  const w = retainWorld()
  fakeRetain(on, w)
  await $.turn.complete(TURN as never)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  expect(w.order).toEqual(['next'])
  expect(w.fetched).toEqual([])
  expect(w.ops.filter(op => op.endsWith(RETAIN_KEY))).toEqual([])
  expect(retainEvents(w.files)).toEqual([])
})

for (const turns of [1, 2])
  test(`session.end con ${turns} turni dopo l ultima valutazione: nessuna http.fetch e nessuna scrittura del retain (ADR 0012)`, { options: { retain_mode: 'shadow' } }, async ($, on) => {
    const w = retainWorld()
    fakeRetain(on, w)
    for (let i = 0; i < turns; i++) await $.turn.complete(TURN as never)
    const before = w.ops.length
    await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
    expect(w.ops.slice(before).filter(op => op.startsWith('set') || op.startsWith('get'))).toEqual([])
    expect(w.ops.slice(before)).toContain(`delete ${RETAIN_KEY}`)
    expect(w.fetched).toEqual([])
    expect(retainEvents(w.files).map(e => e.reason)).toEqual(Array(turns).fill('throttling'))
  })

// Pannello e comando delle domande del retain (spec/ui/spec.md §3–§5, §9, §15; ICH-260).
const QUESTIONS_PANE = 'hindsight-domande'
// ui.open quando la mod apre da sola (senza focus) e ui.close quando chiude.
const QUESTIONS_OPEN = { id: QUESTIONS_PANE, title: 'Hindsight' }
const QUESTIONS_CLOSE = { id: QUESTIONS_PANE, origin: { kind: 'plugin' } }
const QUESTIONS_COMMAND = { name: 'hindsight-domande', description: 'Domande aperte della memoria Hindsight' }
const DEBUG_COMMAND = { name: 'hindsight-debug', description: 'Eventi di debug della memoria Hindsight' }
const SETTINGS_COMMAND = { name: 'hindsight-impostazioni', description: 'Impostazioni della memoria Hindsight' }
const QUESTIONS_FOOTER = 'Le domande senza risposta si scartano a fine sessione.'
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const questionsPane = (surface: (typeof SURFACES)[number] = 'terminal') => ({ plugin: 'hindsight-mod', surface, component: 'Pane', requestId: QUESTIONS_PANE, props: PANE_PROPS as never }) as const
const YES = { key: 'question-yes' }
const NO = { key: 'question-no' }
// L'ora di clock.now in fakeRetain.
const RETAIN_NOW = Date.UTC(2026, 10, 28, 8)
const BANK_URL = 'http://127.0.0.1:8888/v1/default/banks/trinity-project'
const qKey = (id: string) => `s:${RETAIN_ID}:q:${id}`
// Le domande come le scrive il retain (SaveQuestion e InvalidateQuestion); minute le mette in fila per createdAt.
const createdAt = (minute: number) => new Date(RETAIN_NOW - 3_600_000 + minute * 60_000).toISOString()
const QUESTION_ITEM = { content: 'Contenuto', context: '', tags: ['claude-code'], observation_scopes: [['claude-code']], timestamp: '2026-11-28T07:00:00.000Z', metadata: { source: 'claude-code-hook' }, document_id: `${RETAIN_ID}-0123456789ab` }
const saveQuestion = (o: Record<string, unknown> = {}, minute = 0) => ({ kind: 'save', createdAt: createdAt(minute), why: 'uncertain', preview: 'Anteprima', context: 'dominio del progetto', contextSource: 'gate', bank: 'trinity-project', bankUrl: BANK_URL, item: QUESTION_ITEM, ...o })
const memoryOf = (id: string, text: string, bank = 'trinity-project') => ({ id, text, bank, bankUrl: `http://127.0.0.1:8888/v1/default/banks/${bank}` })
const invalidateQuestion = (memories: unknown[], minute = 0) => ({ kind: 'invalidate', createdAt: createdAt(minute), reason: 'Ora vale il contrario', memories })
// n domande di salvataggio in fila, q0 la più vecchia.
const queue = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`q${i}`, saveQuestion({}, i)]))
const uiErrors = (files: Map<string, string>) => events(files).filter(e => e.event === 'ui_error')
const SAVED = 'Hindsight: memoria salvata — Anteprima'
const NOT_SAVED = 'Hindsight: salvataggio della memoria in attesa NON riuscito — http 500. La domanda resta aperta: rispondi Sì per riprovare.'

// Il mondo del retain con ui.open e ui.close raccolti in opened e closed, e sotto la mod il disegno «sotto». questions: le
// domande già nello store, per id, con la scheda viva della sessione come dopo un reload: senza la scheda la nascita
// della sessione le cancella. o cambia le risposte finte di fakeRetain; post si può cambiare anche a test avviato.
function questionsWorld(on: On, questions: Record<string, unknown> = {}, o: { surfaces?: string[]; gate?: string; post?: number; refuseOpen?: boolean; refuseClose?: boolean; commands?: unknown[] | false; id?: () => string | Promise<string>; patch?: (url: string) => number; placed?: boolean; opening?: () => Promise<void>; hold?: () => Promise<void>; reading?: (key: string) => void | Promise<void>; refuse?: (key: string) => boolean; deleting?: (key: string) => void; edited?: Record<string, string> } = {}) {
  const w = { ...retainWorld(), opened: [] as unknown[], closed: [] as unknown[], ...o }
  if (Object.keys(questions).length > 0) alive(w.store)
  for (const [id, q] of Object.entries(questions)) w.store.set(qKey(id), q)
  fakeRetain(on, w)
  below(on)
  on('session.start', () => ({ cwd: '/w' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  return w
}
// La sessione già nello store, come dopo un reload della mod.
const alive = (store: Map<string, unknown>) => void store.set(`s:${RETAIN_ID}:meta`, { startedAt: RETAIN_NOW - 3_600_000, seenAt: RETAIN_NOW - 60_000, root: '/w' })
const openKeys = (store: Map<string, unknown>) => [...store.keys()].filter(k => k.includes(':q:'))

// Le righe del pannello dall'alto, senza quelle vuote: il testo di ogni figlio del Box esterno, con un bottone scritto
// «[etichetta/tasto]» e un campo «etichetta: [valore]», come il terminale, che dopo la label aggiunge «: » (dal vivo,
// ICH-662). Il disegno di sotto dà la sola riga «sotto».
type Drawn = string | { type: string; props?: Record<string, unknown>; children?: Drawn[] }
const shown = (el: Drawn): string =>
  typeof el === 'string' ? el : el.type === 'Button' ? `[${el.props?.label}/${el.props?.hotkey}]` : el.type === 'Input' ? `${el.props?.label}: [${el.props?.value}]` : (el.children ?? []).map(shown).join('')
const paneRows = async (ui: { drawn: () => Promise<unknown> }) => (((await ui.drawn()) as Exclude<Drawn, string>).children ?? []).map(shown).filter(r => r.trim() !== '')
// La domanda e la riga dopo, sotto il titolo.
const head = async (ui: Parameters<typeof paneRows>[0]) => (await paneRows(ui)).slice(1, 3)
const BUTTONS = '[Sì/s][No/n]'
const buttonsOf = async (ui: { findAll: (q: { type: string }) => Promise<{ key: string | undefined; props: Record<string, unknown> }[]> }) =>
  (await ui.findAll({ type: 'Button' })).map(b => [b.key, b.props.label, b.props.hotkey])
const YES_NO = [['question-yes', 'Sì', 's'], ['question-no', 'No', 'n']]

// Un albero che la superficie non sa disegnare fa rifiutare $.ui.mount: ogni pannello si monta su tutte e quattro.
const LONG_PREVIEW = `Anteprima ${'molto lunga '.repeat(40)}fino in fondo`
for (const surface of SURFACES)
  test(`pannello di salvataggio su ${surface}: titolo, domanda senza «(1 di N)», preview intera, context su una riga (campo, su mobile testo) con la sua etichetta, Sì e No, riga finale`, async ($, on) => {
    const w = questionsWorld(on)
    const field = surface !== 'mobile'
    for (const [contextSource, label] of [['proposal', ['proposto dal modello']], ['fallback', ['ricavato da repo/branch']], ['gate', []]] as const) {
      w.store.set(qKey('a'), saveQuestion({ preview: LONG_PREVIEW, context: 'dominio\ndel progetto\r\nHindsight', contextSource }))
      const ui = await $.ui.mount(questionsPane(surface))
      const context = field ? 'Context: [dominio del progetto Hindsight]' : 'Context: dominio del progetto Hindsight'
      expect(await paneRows(ui)).toEqual(['Hindsight', 'Vuoi che salvi questa memoria?', LONG_PREVIEW, context, ...label, BUTTONS, QUESTIONS_FOOTER])
      expect((await ui.find({ type: 'Text', text: 'Hindsight' }))?.props).toMatchObject({ bold: true })
      // Il campo (§6): una riga, rows assente, con il context della domanda su una riga. Su mobile nessun campo.
      const inputs = await ui.findAll({ type: 'Input' })
      if (field) {
        expect(inputs.map(i => [i.key, i.props.label, i.props.value, i.props.rows])).toEqual([['context', 'Context', 'dominio del progetto Hindsight', undefined]])
      } else expect(inputs).toEqual([])
      // Il testo secondario (§3) è attenuato: il Text della riga, o quello annidato del pezzo.
      const texts = (await ui.findAll({ type: 'Text' })) as { props: Record<string, unknown>; children?: unknown[] }[]
      for (const text of [...(field ? [] : ['Context: dominio del progetto Hindsight']), ...label, QUESTIONS_FOOTER])
        expect(texts.some(t => t.props.dimColor === true && (t.children ?? []).join('') === text)).toBe(true)
      expect(await buttonsOf(ui)).toEqual(YES_NO)
      await ui.unmount()
    }
    // Il disegno non apre e non chiude niente.
    expect([w.opened, w.closed]).toEqual([[], []])
  })

// Code point fuori dal piano di base: il taglio conta i code point, non le unità UTF-16.
const WIDE = '𝒜'
for (const surface of SURFACES)
  test(`pannello di ritiro su ${surface}: una memoria e tre, una riga per memoria nell ordine, testo oltre 300 code point tagliato, motivo, Sì e No`, async ($, on) => {
    const w = questionsWorld(on, { a: invalidateQuestion([memoryOf('m1', 'Un fatto vecchio')]) })
    const one = await $.ui.mount(questionsPane(surface))
    expect(await paneRows(one)).toEqual(['Hindsight', 'Ritiro la memoria contraddetta?', '«Un fatto vecchio» (bank trinity-project)', 'Motivo: Ora vale il contrario', BUTTONS, QUESTIONS_FOOTER])
    await one.unmount()

    w.store.set(qKey('a'), invalidateQuestion([memoryOf('m1', 'Un fatto vecchio'), memoryOf('m2', WIDE.repeat(301), 'altro'), memoryOf('m3', WIDE.repeat(300))]))
    const three = await $.ui.mount(questionsPane(surface))
    expect(await paneRows(three)).toEqual([
      'Hindsight',
      'Ritiro le memorie contraddette?',
      '«Un fatto vecchio» (bank trinity-project)',
      `«${WIDE.repeat(299)}…» (bank altro)`,
      `«${WIDE.repeat(300)}» (bank trinity-project)`,
      'Motivo: Ora vale il contrario',
      BUTTONS,
      QUESTIONS_FOOTER,
    ])
    expect((await three.find({ type: 'Text', text: 'Hindsight' }))?.props).toMatchObject({ bold: true })
    expect(await buttonsOf(three)).toEqual(YES_NO)
    // Il ritiro non ha il campo del context (§6).
    expect(await three.findAll({ type: 'Input' })).toEqual([])
    await three.unmount()
  })

const ASK_SURE = { retain_mode: 'live', consent_retain_sure: 'ask', ...RETAIN_KEYS }

test('live: un turno che porta a una domanda di salvataggio apre il pannello da solo e senza focus, e così il turno dopo con una domanda nuova', { options: ASK_SURE }, async ($, on) => {
  const w = questionsWorld(on, {}, { gate: retainVerdict() })
  const asked = () => retainEvents(w.files).filter(e => e.event === 'retain_question')
  await $.turn.complete(TURN as never)
  await until(() => w.opened.length > 0 && asked().length > 0)
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(asked()[0]).toMatchObject({ mode: 'live', why: 'ask', context: 'dominio', context_source: 'gate', preview: 'Anteprima' })
  expect(w.store.get(qKey(asked()[0].id))).toMatchObject({ kind: 'save', preview: 'Anteprima', context: 'dominio', contextSource: 'gate', bankUrl: BANK_URL })
  expect(w.posts).toEqual([])
  const ui = await $.ui.mount(questionsPane())
  expect(await paneRows(ui)).toEqual(['Hindsight', 'Vuoi che salvi questa memoria?', 'Anteprima', 'Context: [dominio]', BUTTONS, QUESTIONS_FOOTER])
  await ui.unmount()

  await $.turn.complete(TURN as never)
  await until(() => w.opened.length > 1)
  expect(w.opened).toEqual([QUESTIONS_OPEN, QUESTIONS_OPEN])
  expect(openKeys(w.store).length).toBe(2)
  expect(w.closed).toEqual([])
})

for (const first of ['session.start', 'prompt.submit'] as const)
  test(`${first} registra /hindsight-domande, /hindsight-debug e /hindsight-impostazioni con nome e descrizione, una volta sola`, async ($, on) => {
    const commands: unknown[] = []
    questionsWorld(on, {}, { commands })
    if (first === 'session.start') await $.session.start(startTerminal as never)
    else await $.prompt.submit(composer as never)
    await until(() => commands.length > 2)
    await $.prompt.submit(composer as never)
    await wait(20)
    expect(commands).toEqual([QUESTIONS_COMMAND, DEBUG_COMMAND, SETTINGS_COMMAND])
  })

// Il comando come lo solleva Claude Code quando la persona scrive /hindsight-domande. La risposta è solo per la persona
// (isTextDisplayOnly): non entra nelle richieste al modello.
const runCommand = ($: Engine, command: string) => $.command.run({ command, args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } } as never)
const runQuestions = ($: Engine) => runCommand($, 'hindsight-domande')

for (const [n, text] of [[1, '1 domanda aperta.'], [3, '3 domande aperte.']] as const)
  test(`/hindsight-domande con ${n} domande nello store: apre il pannello con il focus e risponde «${text}»`, async ($, on) => {
    const w = questionsWorld(on, queue(n))
    expect(await runQuestions($)).toEqual({ text, isTextDisplayOnly: true })
    expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }])
    expect(openKeys(w.store).length).toBe(n)
  })

test('/hindsight-domande senza domande: «nessuna domanda aperta.» e nessun pannello', async ($, on) => {
  const w = questionsWorld(on)
  expect(await runQuestions($)).toEqual({ text: 'nessuna domanda aperta.', isTextDisplayOnly: true })
  expect(w.opened).toEqual([])
})

test('/hindsight-domande senza superfici: «nessuna interfaccia in questa sessione.», nessun pannello e nessuna scrittura nello store', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { surfaces: [] })
  expect(await runQuestions($)).toEqual({ text: 'nessuna interfaccia in questa sessione.', isTextDisplayOnly: true })
  expect(w.opened).toEqual([])
  expect(w.ops.filter(op => op.startsWith('set') || op.startsWith('delete'))).toEqual([])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
})

test('fila: tre domande, la più vecchia per prima con «(1 di 3)»; dopo Sì la seconda con «(1 di 2)»; dopo l ultima risposta la mod chiude il pannello', async ($, on) => {
  // Nello store in ordine sparso: la fila segue createdAt.
  const w = questionsWorld(on, {
    z: saveQuestion({ preview: 'la seconda' }, 2),
    m: saveQuestion({ preview: 'la prima' }, 1),
    a: invalidateQuestion([memoryOf('m1', 'Un fatto vecchio')], 3),
  })
  const ui = await $.ui.mount(questionsPane())
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria? (1 di 3)', 'la prima'])

  await ui.press(YES)
  await until(() => w.posts.length > 0)
  // Il pannello montato si ridisegna da solo; un disegno nuovo, su un'altra superficie, mostra la stessa domanda.
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria? (1 di 2)', 'la seconda'])
  const again = await $.ui.mount(questionsPane('desktop'))
  expect(await head(again)).toEqual(['Vuoi che salvi questa memoria? (1 di 2)', 'la seconda'])
  await again.unmount()

  await ui.press(NO)
  await until(() => !w.store.has(qKey('z')))
  expect(await head(ui)).toEqual(['Ritiro la memoria contraddetta?', '«Un fatto vecchio» (bank trinity-project)'])
  expect(w.closed).toEqual([])

  await ui.press(YES)
  await until(() => w.closed.length > 0)
  expect(w.closed).toEqual([QUESTIONS_CLOSE])
  expect(w.fetched).toEqual([`POST ${BANK_URL}/memories`, `GET ${BANK_URL}/memories/m1`, `PATCH ${BANK_URL}/memories/m1`])
  expect(openKeys(w.store)).toEqual([])
  // Senza domande il disegno è quello di next(e).
  expect(await paneRows(ui)).toEqual(['sotto'])
  await ui.unmount()
})

test('No: nessuna http.fetch, la domanda va via dallo store, nessuna riga, retain_consent discarded', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(NO)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_consent'))
  expect(openKeys(w.store)).toEqual([])
  expect(w.fetched).toEqual([])
  expect(w.lines).toEqual([])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', id: 'a', answer: 'no', action: 'discarded' })
  await ui.unmount()
})

test('Sì: una POST sul bank della domanda con il context della domanda, e la riga «memoria salvata»', async ($, on) => {
  // Il bank della domanda non è quello che la sessione risolve ora (trinity-project).
  const other = 'http://127.0.0.1:8888/v1/default/banks/altro'
  const w = questionsWorld(on, { a: saveQuestion({ bank: 'altro', bankUrl: other, contextSource: 'proposal' }) })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(YES)
  await until(() => w.lines.length > 0 && retainEvents(w.files).some(e => e.event === 'retain_consent'))
  expect(w.fetched).toEqual([`POST ${other}/memories`])
  expect(JSON.parse(w.posts[0] ?? '{}')).toEqual({ items: [{ ...QUESTION_ITEM, context: 'dominio del progetto' }], async: true })
  expect(w.lines).toEqual([`${SAVED} [context «dominio del progetto», proposto dal modello]`])
  expect(openKeys(w.store)).toEqual([])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', id: 'a', answer: 'yes', action: 'saved', status: 200, context: 'dominio del progetto', context_source: 'proposal' })
  await ui.unmount()
})

// ADR 0036: la risposta legge la domanda con la versione e la cancella con ifVersion. Un altro processo (un'altra
// istanza della mod dopo un reload) che riscrive la domanda fra le due chiamate fa fallire la cancellazione.
test('Sì con la domanda riscritta da un altro processo fra lettura e cancellazione: nessuna POST, nessuna riga e nessun evento; la domanda resta e il Sì dopo la salva', async ($, on) => {
  let other = true
  const w = questionsWorld(on, { a: saveQuestion() }, { deleting: key => void (other && key === qKey('a') && ((other = false), w.store.set(key, saveQuestion()))) })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(YES)
  await until(() => !other)
  await wait(20)
  expect([w.fetched, w.lines, retainEvents(w.files).filter(e => e.event === 'retain_consent' || e.event === 'retain_error'), openKeys(w.store)]).toEqual([[], [], [], [qKey('a')]])
  await ui.unmount()
  const again = await $.ui.mount(questionsPane())
  await again.press(YES)
  await until(() => w.lines.length > 0)
  expect([w.fetched.length, openKeys(w.store)]).toEqual([1, []])
  await again.unmount()
})

// Campo del context (spec/ui/spec.md §6; ICH-261). consented: la risposta è arrivata in fondo, con la riga e l'evento.
const consented = (w: { lines: string[]; files: Map<string, string> }, n = 1) => () => w.lines.length >= n && retainEvents(w.files).filter(e => e.event === 'retain_consent').length >= n
const postedContext = (w: { posts: string[] }, i = 0) => JSON.parse(w.posts[i] ?? '{}').items?.[0]?.context

for (const surface of ['terminal', 'desktop', 'vscode'] as const)
  test(`campo del context su ${surface}: Sì dopo una modifica manda il testo della persona su una riga, redatto dal retain, «indicato da te»`, async ($, on) => {
    const w = questionsWorld(on, { a: saveQuestion() })
    const ui = await $.ui.mount(questionsPane(surface))
    await ui.input({ key: 'context', text: 'mio context\r\ncon password: supersegreto123', kind: 'change' })
    await ui.press(YES)
    await until(consented(w))
    const typed = 'mio context con [REDACTED]'
    expect(JSON.parse(w.posts[0] ?? '{}')).toEqual({ items: [{ ...QUESTION_ITEM, context: typed }], async: true })
    expect(w.lines).toEqual([`${SAVED} [context «${typed}», indicato da te]`])
    expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', id: 'a', answer: 'yes', action: 'saved', context: typed, context_source: 'explicit' })
    expect(JSON.stringify([...w.files.values()])).not.toContain('supersegreto123')
    await ui.unmount()
  })

test('campo del context non cambiato (decisione dell utente del 2026-12-04): Sì salva come senza campo, con il context intero su più righe e la sua etichetta', async ($, on) => {
  const context = 'dominio\ndel progetto'
  const w = questionsWorld(on, { a: saveQuestion({ context, contextSource: 'proposal' }) })
  const ui = await $.ui.mount(questionsPane())
  expect((await ui.find({ type: 'Input' }))?.props.value).toBe('dominio del progetto')
  // Una modifica che torna al testo del campo vale come campo non cambiato, anche con uno spazio ai bordi (review, #2).
  await ui.input({ key: 'context', text: 'dominio del progetto!', kind: 'change' })
  await ui.input({ key: 'context', text: 'dominio del progetto ', kind: 'change' })
  await ui.press(YES)
  await until(consented(w))
  expect(JSON.parse(w.posts[0] ?? '{}')).toEqual({ items: [{ ...QUESTION_ITEM, context }], async: true })
  expect(w.lines).toEqual([`${SAVED} [context «${context}», proposto dal modello]`])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', action: 'saved', context, context_source: 'proposal' })
  await ui.unmount()
})

test('bozza scritta sul desktop: Sì dal terminale, che mostra ancora il context della domanda, salva con quel context (review, #3)', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  const terminal = await $.ui.mount(questionsPane())
  const desktop = await $.ui.mount(questionsPane('desktop'))
  await desktop.input({ key: 'context', text: 'scritto sul desktop', kind: 'change' })
  expect((await terminal.find({ type: 'Input' }))?.props.value).toBe('dominio del progetto')
  await terminal.press(YES)
  await until(consented(w))
  expect(postedContext(w)).toBe('dominio del progetto')
  expect(w.lines).toEqual([SAVED])
  await terminal.unmount()
  await desktop.unmount()
})

test('Sì su mobile, senza campo: nessun context nella risposta, anche con una bozza scritta sul terminale', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  const terminal = await $.ui.mount(questionsPane())
  await terminal.input({ key: 'context', text: 'scritto sul terminale', kind: 'change' })
  const mobile = await $.ui.mount(questionsPane('mobile'))
  await mobile.press(YES)
  await until(consented(w))
  expect(postedContext(w)).toBe('dominio del progetto')
  expect(w.lines).toEqual([SAVED])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', action: 'saved', context: 'dominio del progetto', context_source: 'gate' })
  await terminal.unmount()
  await mobile.unmount()
})

// Il kit (2.1.336) non ha un'implementazione di $.ui.focus chiamato da un plugin: la chiamata rifiuta con «no
// implementation for ui.focus» senza passare dagli hook ui.focus del test. Il test vede la chiamata dal suo rifiuto,
// che va in ui_error, ma non i suoi argomenti: requestId e key, e che il focus vada su Sì, si controllano solo dal vivo
// (ICH-261, «Prove da fare»; review #1).
test('Invio nel campo: nessuna POST, la mod chiama $.ui.focus (un rifiuto va in ui_error con where focus); un nuovo disegno tiene la bozza e Sì la manda', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(questionsPane())
  await ui.input({ key: 'context', text: 'scelto con Invio' })
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'focus', error: 'no implementation for ui.focus' }])
  expect(w.fetched).toEqual([])
  expect(openKeys(w.store)).toEqual([qKey('a')])
  await ui.unmount()
  const again = await $.ui.mount(questionsPane('desktop'))
  expect((await again.find({ type: 'Input' }))?.props.value).toBe('scelto con Invio')
  await again.press(YES)
  await until(consented(w))
  expect(postedContext(w)).toBe('scelto con Invio')
  expect(uiErrors(w.files).length).toBe(1)
  await again.unmount()
})

test('Sì con lo store che rifiuta la lettura della domanda: nessuna POST e la bozza resta nel campo', async ($, on) => {
  let broken = false
  const w = questionsWorld(on, { a: saveQuestion() }, {
    reading: key => {
      if (broken && key === qKey('a')) throw new Error('store rotto')
    },
  })
  const ui = await $.ui.mount(questionsPane())
  await ui.input({ key: 'context', text: 'il mio context', kind: 'change' })
  broken = true
  await ui.press(YES)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_error'))
  broken = false
  expect(w.fetched).toEqual([])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_error', id: 'a', where: 'questions' })
  await ui.unmount()
  const again = await $.ui.mount(questionsPane())
  expect((await again.find({ type: 'Input' }))?.props.value).toBe('il mio context')
  await again.unmount()
})

test('campo del context e POST che risponde 500: la domanda torna con il testo della persona nel campo e «indicato da te»; Sì senza toccarlo riprova con quel testo', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { post: 500 })
  const ui = await $.ui.mount(questionsPane())
  await ui.input({ key: 'context', text: 'il mio\ncontext', kind: 'change' })
  await ui.press(YES)
  await until(consented(w))
  expect(w.lines).toEqual([NOT_SAVED])
  expect(postedContext(w)).toBe('il mio context')
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', action: 'error', context: 'il mio context', context_source: 'explicit', restored: true })
  await ui.unmount()
  const again = await $.ui.mount(questionsPane())
  expect(await paneRows(again)).toEqual(['Hindsight', 'Vuoi che salvi questa memoria?', 'Anteprima', 'Context: [il mio context]', 'indicato da te', BUTTONS, QUESTIONS_FOOTER])
  w.post = 200
  await again.press(YES)
  await until(consented(w, 2))
  expect(postedContext(w, 1)).toBe('il mio context')
  expect(w.lines.at(-1)).toBe(`${SAVED} [context «il mio context», indicato da te]`)
  await again.unmount()
})

test('tre pressioni di Sì sulla stessa domanda, due dal terminale e una dal desktop: una sola POST e una sola riga', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  const ui = await $.ui.mount(questionsPane())
  const desktop = await $.ui.mount(questionsPane('desktop'))
  // Le pressioni partono insieme, prima di ogni nuovo disegno: tutte e tre arrivano al gestore della stessa domanda.
  expect(await Promise.all([ui.press(YES), ui.press(YES), desktop.press(YES)])).toEqual([{ element: 'question-yes' }, { element: 'question-yes' }, { element: 'question-yes' }])
  await until(() => w.lines.length > 0)
  await wait(30)
  expect(w.posts.length).toBe(1)
  expect(w.lines).toEqual([SAVED])
  expect(retainEvents(w.files).filter(e => e.event === 'retain_consent').length).toBe(1)
  await ui.unmount()
  await desktop.unmount()
})

test('Sì con la POST che risponde 500: la domanda torna nello store ed è di nuovo la prima, riga «NON riuscito», ogni apertura della mod senza focus', async ($, on) => {
  const first = saveQuestion({ preview: 'la prima', contextSource: 'fallback' }, 1)
  const w = questionsWorld(on, { b: saveQuestion({ preview: 'la seconda' }, 2), a: first }, { post: 500 })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(YES)
  await until(() => w.lines.length > 0 && w.opened.length > 0 && retainEvents(w.files).some(e => e.event === 'retain_consent'))
  expect(w.lines).toEqual([NOT_SAVED])
  expect(w.posts.length).toBe(1)
  expect(w.store.get(qKey('a'))).toEqual(first)
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', id: 'a', answer: 'yes', action: 'error', error: 'http 500', restored: true })
  await ui.unmount()
  const again = await $.ui.mount(questionsPane())
  expect(await head(again)).toEqual(['Vuoi che salvi questa memoria? (1 di 2)', 'la prima'])
  for (const opened of w.opened) expect(opened).toEqual(QUESTIONS_OPEN)
  expect(w.closed).toEqual([])
  await again.unmount()
})

test('POST che fallisce sull unica domanda: la mod chiude il pannello e lo riapre senza focus per la domanda rimessa; un secondo Sì riprova e salva', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { post: 500 })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(YES)
  await until(() => w.opened.length > 0)
  expect(w.closed).toEqual([QUESTIONS_CLOSE])
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(w.lines).toEqual([NOT_SAVED])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
  await ui.unmount()

  w.post = 200
  const retry = await $.ui.mount(questionsPane())
  expect(await head(retry)).toEqual(['Vuoi che salvi questa memoria?', 'Anteprima'])
  await retry.press(YES)
  await until(() => w.closed.length > 1)
  expect(w.posts.length).toBe(2)
  expect(w.lines).toEqual([NOT_SAVED, SAVED])
  expect(openKeys(w.store)).toEqual([])
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  await retry.unmount()
})

test('ui.open che rifiuta: ui_error con where open nel log, la domanda resta nello store e il pannello la disegna', { options: ASK_SURE }, async ($, on) => {
  const w = questionsWorld(on, {}, { gate: retainVerdict(), refuseOpen: true })
  await $.turn.complete(TURN as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'open' }])
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(openKeys(w.store).length).toBe(1)
  const ui = await $.ui.mount(questionsPane())
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria?', 'Anteprima'])
  await ui.unmount()
})

test('ui.close che rifiuta dopo l ultima risposta: ui_error con where close; a session.end il rifiuto non scrive niente', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { refuseClose: true })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(NO)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'close' }])
  expect(openKeys(w.store)).toEqual([])
  await ui.unmount()
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  await until(() => w.closed.length > 1)
  expect(w.closed).toEqual([QUESTIONS_CLOSE, QUESTIONS_CLOSE])
  expect(uiErrors(w.files).length).toBe(1)
  expect(events(w.files).at(-1)?.event).toBe('session_end')
})

test('command.register che rifiuta: ui_error con where command, e l evento dopo riprova una volta sola', async ($, on) => {
  const w = questionsWorld(on, {}, { commands: false })
  const asked: unknown[] = []
  on('command.register', (_, e) => {
    asked.push(e)
    if (asked.length === 1) throw new Error('rifiutato')
    return { value: { command: e.name } } as never
  })
  await $.session.start(startTerminal as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'command' }])
  await $.prompt.submit(composer as never)
  await until(() => asked.length > 3)
  await $.prompt.submit(composer as never)
  await wait(20)
  expect(asked).toEqual([QUESTIONS_COMMAND, QUESTIONS_COMMAND, DEBUG_COMMAND, SETTINGS_COMMAND])
  expect(uiErrors(w.files).length).toBe(1)
})

// Dopo un reload register riparte da zero e Claude Code può non avere più il pannello: la mod non lo riapre da sola.
test('reload: il pannello disegna la domanda dello store prima di ogni evento; session.start, prompt.submit e un turno senza domande nuove non lo aprono', { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { gate: retainVerdict() })
  on('ui.panes', () => ({ value: [] }) as never)
  const rows = ['Hindsight', 'Vuoi che salvi questa memoria?', 'Anteprima', 'Context: [dominio del progetto]', BUTTONS, QUESTIONS_FOOTER]
  const before = await $.ui.mount(questionsPane())
  expect(await paneRows(before)).toEqual(rows)
  await before.unmount()

  await $.session.start(startTerminal as never)
  await $.prompt.submit(composer as never)
  // Il gate salva da solo (memoria sicura): il turno non porta domande.
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_result'))
  await wait(30)
  expect([w.opened, w.closed]).toEqual([[], []])
  expect(uiErrors(w.files)).toEqual([])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
  const after = await $.ui.mount(questionsPane())
  expect(await paneRows(after)).toEqual(rows)
  await after.unmount()
})

for (const started of [true, false])
  test(`session.end chiude il pannello delle domande${started ? '' : ', anche senza una sessione aperta dalla mod (reload e subito /exit)'}`, async ($, on) => {
    const w = questionsWorld(on, { a: saveQuestion() })
    if (started) await $.session.start(startTerminal as never)
    await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
    await until(() => w.closed.length > 0)
    expect(w.closed).toEqual([QUESTIONS_CLOSE])
    expect(w.opened).toEqual([])
    expect(openKeys(w.store)).toEqual([])
  })

// Review di ICH-260, #4. La seconda pressione dello stesso disegno resta ferma su $.session.id() finché la prima POST è
// fallita e la domanda è tornata nello store: quando riparte non deve riprovare da sola.
test('due Sì dallo stesso disegno, il secondo elaborato dopo la POST fallita e la domanda rimessa: una sola POST; un Sì sul disegno nuovo riprova', async ($, on) => {
  // calls conta le letture dell'id dopo le pressioni: la prima è della prima pressione, la seconda della seconda.
  let calls = -1
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  const id = async () => {
    if (calls >= 0 && ++calls === 2) await held
    return RETAIN_ID
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { post: 500, id })
  const ui = await $.ui.mount(questionsPane())
  calls = 0
  const presses = Promise.all([ui.press(YES), ui.press(YES)])
  await until(() => w.lines.length > 0 && w.store.has(qKey('a')))
  release()
  await presses
  await wait(30)
  expect(w.posts.length).toBe(1)
  expect(w.lines).toEqual([NOT_SAVED])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())

  w.post = 200
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria?', 'Anteprima'])
  await ui.press(YES)
  await until(() => w.lines.length > 1)
  expect(w.posts.length).toBe(2)
  expect(w.lines).toEqual([NOT_SAVED, SAVED])
  expect(openKeys(w.store)).toEqual([])
  await ui.unmount()
})

// Review di ICH-260, #2. Dopo un reload la mod non ricorda le riletture di prima: le domande già nel pannello non
// valgono come nuove, quindi la prima risposta non riapre un pannello che la persona può aver chiuso.
test('reload con due domande in fila: la prima risposta mostra la seconda senza un apertura della mod', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion({ preview: 'la prima' }, 1), b: saveQuestion({ preview: 'la seconda' }, 2) })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(NO)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_consent'))
  await wait(30)
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria?', 'la seconda'])
  expect([w.opened, w.closed]).toEqual([[], []])
  await ui.unmount()
})

// Review di ICH-260, #7. L'id della sessione si legge al disegno e rifiuta alla pressione.
test('$.session.id() che rifiuta alla pressione: ui_error con where press, nessuna richiesta e la domanda resta', async ($, on) => {
  let broken = false
  const id = () => {
    if (broken) throw new Error('id rifiutato')
    return RETAIN_ID
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { id })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(questionsPane())
  broken = true
  await ui.press(YES)
  await until(() => uiErrors(w.files).length > 0)
  broken = false
  expect(uiErrors(w.files)).toMatchObject([{ where: 'press' }])
  expect(w.fetched).toEqual([])
  expect(w.lines).toEqual([])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
  await ui.unmount()
})

// Review di ICH-260, #12. L'apertura del comando resta in volo mentre l'ultima risposta toglie la domanda: la chiusura
// della mod aspetta quell'apertura, altrimenti l'apertura arriverebbe dopo e lascerebbe un pannello vuoto.
test('/hindsight-domande insieme all ultima risposta: la mod chiude il pannello dopo l apertura del comando', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  // Le chiusure già chieste quando l'apertura del comando finisce.
  let closedBefore = -1
  const closed: unknown[] = []
  const opening = async () => {
    await held
    closedBefore = closed.length
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { opening })
  w.closed = closed
  const ui = await $.ui.mount(questionsPane())
  const ran = runQuestions($)
  await until(() => w.opened.length > 0)
  await ui.press(NO)
  await until(() => !w.store.has(qKey('a')))
  await wait(30)
  expect(closed).toEqual([])
  release()
  expect(await ran).toMatchObject({ text: '1 domanda aperta.' })
  await until(() => closed.length > 0)
  expect(closedBefore).toBe(0)
  expect(closed).toEqual([QUESTIONS_CLOSE])
  expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }])
  await ui.unmount()
})

// Review di ICH-260, #3. Dopo /clear un evento della sessione nuova può arrivare prima del session.end della vecchia.
const NEW_ID = 'fedcba0987654321'
test('session.end della sessione vecchia dopo una domanda della nuova: il pannello della sessione nuova resta aperto', { options: ASK_SURE }, async ($, on) => {
  let id = RETAIN_ID
  const w = questionsWorld(on, {}, { gate: retainVerdict(), id: () => id })
  await $.session.start(startTerminal as never)
  id = NEW_ID
  await $.prompt.submit(composer as never)
  await $.turn.complete(TURN as never)
  await until(() => w.opened.length > 0)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
  await wait(30)
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(w.closed).toEqual([])
  expect([...w.store.keys()].filter(k => k.startsWith(`s:${NEW_ID}:q:`)).length).toBe(1)
})

test('session.end della sessione vecchia dopo un evento della nuova senza domande: la mod chiude il pannello rimasto', async ($, on) => {
  let id = RETAIN_ID
  const w = questionsWorld(on, { a: saveQuestion() }, { id: () => id })
  await $.session.start(startTerminal as never)
  id = NEW_ID
  await $.prompt.submit(composer as never)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
  await until(() => w.closed.length > 0)
  expect(w.closed).toEqual([QUESTIONS_CLOSE])
  expect(w.opened).toEqual([])
  expect(openKeys(w.store)).toEqual([])
})

// Review di ICH-260, #10 e #11. La risposta della POST e un'apertura chiesta dal comando restano in volo: il pannello
// montato mostra lo stesso la domanda dopo, perché il nuovo disegno non aspetta né la richiesta né la coda.
test('la fila avanza con la POST e un apertura ancora in volo: la domanda dopo compare prima dell esito', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  const w = questionsWorld(on, { a: saveQuestion({ preview: 'la prima' }, 1), b: saveQuestion({ preview: 'la seconda' }, 2) }, { opening: () => held, hold: () => held })
  const ui = await $.ui.mount(questionsPane())
  const ran = runQuestions($)
  await until(() => w.opened.length > 0)
  const pressed = ui.press(YES)
  await until(() => w.fetched.length > 0)
  await wait(30)
  expect(await head(ui)).toEqual(['Vuoi che salvi questa memoria?', 'la seconda'])
  expect(w.lines).toEqual([])
  release()
  await pressed
  await ran
  await until(() => w.lines.length > 0)
  expect(w.lines).toEqual(['Hindsight: memoria salvata — la prima'])
  expect(openKeys(w.store)).toEqual([qKey('b')])
  await ui.unmount()
})

// Review di ICH-260, #11. Il ritiro parziale passa dai bottoni del pannello: la domanda torna con le sole memorie non
// ritirate e la mod riapre il pannello.
test('Sì a un ritiro con la seconda PATCH che fallisce: la domanda torna con la sola memoria rimasta, riga «NON riuscito» e pannello riaperto', async ($, on) => {
  const memories = [memoryOf('m1', 'Primo fatto'), memoryOf('m2', 'Secondo fatto')]
  const w = questionsWorld(on, { a: invalidateQuestion(memories) }, { patch: url => (url.endsWith('/m2') ? 500 : 200) })
  const ui = await $.ui.mount(questionsPane())
  expect(await head(ui)).toEqual(['Ritiro le memorie contraddette?', '«Primo fatto» (bank trinity-project)'])
  await ui.press(YES)
  await until(() => w.lines.length > 0 && w.opened.length > 0)
  expect(w.fetched).toEqual(RETIRED_HALF)
  expect(w.lines).toEqual(['Hindsight: ritiro della memoria NON riuscito — http 500. Già ritirate: m1 (bank trinity-project). La domanda resta aperta per le altre: rispondi Sì per riprovare.'])
  expect(w.store.get(qKey('a'))).toEqual(invalidateQuestion([memoryOf('m2', 'Secondo fatto')]))
  expect([w.closed, w.opened]).toEqual([[QUESTIONS_CLOSE], [QUESTIONS_OPEN]])
  expect(await head(ui)).toEqual(['Ritiro la memoria contraddetta?', '«Secondo fatto» (bank trinity-project)'])
  await ui.unmount()
})

// ICH-661, ADR 0037: dal pannello, una memoria cambiata sul server dopo la domanda non si ritira e la domanda si chiude.
test('Sì a un ritiro con la prima memoria cambiata sul server: nessuna PATCH per quella, riga «NON ritirata» con il testo di adesso, la seconda ritirata e il pannello chiuso', async ($, on) => {
  const memories = [memoryOf('m1', 'Primo fatto'), memoryOf('m2', 'Secondo fatto')]
  const w = questionsWorld(on, { a: invalidateQuestion(memories) }, { edited: { m1: 'Primo fatto, corretto' } })
  const ui = await $.ui.mount(questionsPane())
  await ui.press(YES)
  await until(() => w.lines.length > 1 && w.closed.length > 0)
  expect(w.fetched).toEqual([`GET ${BANK_URL}/memories/m1`, `GET ${BANK_URL}/memories/m2`, `PATCH ${BANK_URL}/memories/m2`])
  expect(w.lines).toEqual([
    'Hindsight: memoria NON ritirata — il testo è cambiato dopo la domanda, ora dice «Primo fatto, corretto» (bank trinity-project, id m1).',
    `Hindsight: memoria ritirata — «Secondo fatto» (bank trinity-project, id m2). Per ripristinarla: PATCH ${BANK_URL}/memories/m2 con {"state":"valid"}.`,
  ])
  await until(() => events(w.files).some(e => e.event === 'invalidate_consent'))
  expect(events(w.files).find(e => e.event === 'invalidate_consent')).toMatchObject({ action: 'invalidated', ids: ['m2'], skipped: [{ id: 'm1', why: 'changed' }] })
  expect([openKeys(w.store), w.closed]).toEqual([[], [QUESTIONS_CLOSE]])
  await ui.unmount()
})

// Review di ICH-260, #11. Sotto la soglia di colonne Claude Code tiene il pannello aperto senza disegno: la domanda
// resta nello store e la mod non chiude il pannello, che compare quando il terminale si allarga (la fascia è di ICH-262).
test('ui.open che risponde isPlaced false: la domanda resta nello store, nessuna chiusura e nessun ui_error', { options: ASK_SURE }, async ($, on) => {
  const w = questionsWorld(on, {}, { gate: retainVerdict(), placed: false })
  await $.turn.complete(TURN as never)
  await until(() => w.opened.length > 0)
  await wait(30)
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(w.closed).toEqual([])
  expect(uiErrors(w.files)).toEqual([])
  expect(openKeys(w.store).length).toBe(1)
})

// Review mirata di ICH-260, #2. Il disegno del desktop legge il ritiro con due memorie e resta fermo sulla lettura della
// domanda dopo; intanto il Sì del terminale ritira la prima memoria e rimette la domanda con la sola seconda. Il disegno
// vecchio non risponde: la persona non ha visto la domanda com'è ora.
test('un disegno del ritiro letto prima del ritiro parziale non risponde: nessuna PATCH sulla memoria rimasta senza un disegno nuovo', async ($, on) => {
  const memories = [memoryOf('m1', 'Primo fatto'), memoryOf('m2', 'Secondo fatto')]
  // La lettura della seconda domanda della fila, dopo quella del ritiro, resta ferma una volta sola.
  let hold = false
  let holding = false
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  const reading = (key: string) => {
    if (!hold || key !== qKey('b')) return
    hold = false
    holding = true
    return held
  }
  const w = questionsWorld(on, { a: invalidateQuestion(memories, 1), b: saveQuestion({}, 2) }, { patch: url => (url.endsWith('/m2') ? 500 : 200), reading })
  const ui = await $.ui.mount(questionsPane())
  hold = true
  const mounting = $.ui.mount(questionsPane('desktop'))
  await until(() => holding)
  await ui.press(YES)
  await until(() => w.lines.length > 0)
  await wait(30)
  expect(w.fetched).toEqual(RETIRED_HALF)
  expect(w.store.get(qKey('a'))).toEqual(invalidateQuestion([memories[1]], 1))
  // Il primo disegno del desktop finisce ora, con il contenuto letto prima della risposta: nel kit resta l'ultimo
  // disegnato, e il test ne preme il bottone.
  release()
  const desktop = await mounting
  expect(await head(desktop)).toEqual(['Ritiro le memorie contraddette? (1 di 2)', '«Primo fatto» (bank trinity-project)'])
  await desktop.press(YES)
  await wait(30)
  expect(w.fetched).toEqual(RETIRED_HALF)
  expect(w.store.get(qKey('a'))).toEqual(invalidateQuestion([memories[1]], 1))
  await desktop.unmount()
  // Un disegno nuovo mostra la sola memoria rimasta, e il suo Sì riprova.
  const again = await $.ui.mount(questionsPane('desktop'))
  expect(await head(again)).toEqual(['Ritiro la memoria contraddetta? (1 di 2)', '«Secondo fatto» (bank trinity-project)'])
  await again.press(YES)
  await until(() => w.fetched.length > RETIRED_HALF.length + 1)
  expect(w.fetched).toEqual([...RETIRED_HALF, `GET ${BANK_URL}/memories/m2`, `PATCH ${BANK_URL}/memories/m2`])
  await again.unmount()
  await ui.unmount()
})
// Il ritiro parziale: ogni PATCH dopo il GET della stessa memoria (ADR 0037), la seconda fallisce.
const RETIRED_HALF = [`GET ${BANK_URL}/memories/m1`, `PATCH ${BANK_URL}/memories/m1`, `GET ${BANK_URL}/memories/m2`, `PATCH ${BANK_URL}/memories/m2`]

// La stessa regola per un disegno fatto dopo la pressione e prima che la risposta tolga la domanda: porta il numero di
// tentativo nuovo e il contenuto vecchio. La domanda rimessa conta come un altro tentativo, quindi il Sì di quel
// disegno, elaborato dopo il ritiro parziale, non risponde.
test('un Sì da un disegno fatto mentre la risposta toglie il ritiro, elaborato dopo il ritiro parziale: nessuna PATCH sulla memoria rimasta', async ($, on) => {
  const memories = [memoryOf('m1', 'Primo fatto'), memoryOf('m2', 'Secondo fatto')]
  // take: la lettura con cui la risposta toglie la domanda; late: la lettura dell'id della seconda pressione.
  const gate = () => {
    const g = { armed: false, held: false, release: () => {}, wait: Promise.resolve() }
    g.wait = new Promise<void>(r => (g.release = r))
    return g
  }
  const take = gate()
  const late = gate()
  const stop = (g: ReturnType<typeof gate>) => {
    if (!g.armed || g.held) return
    g.held = true
    return g.wait
  }
  const reading = (key: string) => (key === qKey('a') ? stop(take) : undefined)
  const id = async () => (await stop(late), RETAIN_ID)
  const w = questionsWorld(on, { a: invalidateQuestion(memories) }, { patch: url => (url.endsWith('/m2') ? 500 : 200), reading, id })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(questionsPane())
  take.armed = true
  const pressed = ui.press(YES)
  await until(() => take.held)
  const desktop = await $.ui.mount(questionsPane('desktop'))
  expect(await head(desktop)).toEqual(['Ritiro le memorie contraddette?', '«Primo fatto» (bank trinity-project)'])
  late.armed = true
  const second = desktop.press(YES)
  await until(() => late.held)
  take.release()
  await until(() => w.lines.length > 0 && w.store.has(qKey('a')))
  await wait(30)
  late.release()
  await second
  await pressed
  await wait(30)
  expect(w.fetched).toEqual(RETIRED_HALF)
  expect(w.store.get(qKey('a'))).toEqual(invalidateQuestion([memories[1]]))
  await ui.unmount()
  await desktop.unmount()
})

// Review mirata di ICH-260, #3. Un'apertura chiesta dal comando è ancora in volo quando arriva session.end: la chiusura
// della mod aspetta quell'apertura, altrimenti l'apertura arriverebbe dopo e il pannello resterebbe aperto e vuoto.
test('session.end con un apertura ancora in volo: la mod chiude il pannello dopo l apertura', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  // Le chiusure già chieste quando l'apertura del comando finisce.
  let closedBefore = -1
  const closed: unknown[] = []
  const opening = async () => {
    await held
    closedBefore = closed.length
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { opening })
  w.closed = closed
  await $.session.start(startTerminal as never)
  const ran = runQuestions($)
  await until(() => w.opened.length > 0)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
  await wait(30)
  expect(closed).toEqual([])
  release()
  await ran
  await until(() => closed.length > 0)
  expect(closedBefore).toBe(0)
  expect(closed).toEqual([QUESTIONS_CLOSE])
  expect(openKeys(w.store)).toEqual([])
})

// Review mirata di ICH-260, #4. Lo store rifiuta la lettura di una domanda: la lista letta non è completa e non vale
// come fila vuota.
const refusing = (key: string) => {
  const r = {
    broken: false,
    reading: (k: string) => {
      if (r.broken && k === key) throw new Error('lettura rifiutata')
    },
  }
  return r
}
test('store.get che rifiuta per la domanda rimasta dopo una risposta: la mod non chiude il pannello, ui_error con where changed, e la domanda torna al disegno dopo', async ($, on) => {
  const r = refusing(qKey('b'))
  const w = questionsWorld(on, { a: saveQuestion({ preview: 'la prima' }, 1), b: saveQuestion({ preview: 'la seconda' }, 2) }, { reading: r.reading })
  const ui = await $.ui.mount(questionsPane())
  r.broken = true
  await ui.press(NO)
  await until(() => uiErrors(w.files).some(e => e.where === 'changed'))
  r.broken = false
  // La pressione apre la sessione con la lettura già rifiutata: anche la riga di stato resta senza conteggio (ICH-263).
  expect(uiErrors(w.files)).toMatchObject([
    { where: 'status', error: 'lettura delle domande incompleta' },
    { where: 'changed', error: 'lettura delle domande incompleta' },
  ])
  expect([w.opened, w.closed]).toEqual([[], []])
  expect(openKeys(w.store)).toEqual([qKey('b')])
  await ui.unmount()
  const again = await $.ui.mount(questionsPane())
  expect(await head(again)).toEqual(['Vuoi che salvi questa memoria?', 'la seconda'])
  await again.unmount()
})

test('/hindsight-domande con una lettura dello store rifiutata: «domande non lette: riprova.» solo per la persona, ui_error con where command e nessun pannello', async ($, on) => {
  const r = refusing(qKey('a'))
  const w = questionsWorld(on, { a: saveQuestion() }, { reading: r.reading })
  await $.session.start(startTerminal as never)
  r.broken = true
  expect(await runQuestions($)).toMatchObject({ text: 'domande non lette: riprova.', isTextDisplayOnly: true })
  await until(() => uiErrors(w.files).some(e => e.where === 'command'))
  expect(uiErrors(w.files)).toMatchObject([{ where: 'command', error: 'lettura delle domande incompleta' }])
  expect(w.opened).toEqual([])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
})

// Review mirata di ICH-260, #5. Dopo un reload, prima di ogni evento, è la pressione ad aprire la sessione: se l'apertura
// rifiuta la mod non ha ancora un log, quindi nessun ui_error (spec della UI §15). La domanda resta alla pressione dopo.
test('$.session.id() che rifiuta alla prima pressione dopo un reload: nessuna richiesta e nessuna riga, la domanda resta e la pressione dopo risponde', async ($, on) => {
  let broken = false
  const id = () => {
    if (broken) throw new Error('id rifiutato')
    return RETAIN_ID
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { id })
  const ui = await $.ui.mount(questionsPane())
  broken = true
  await ui.press(YES)
  await wait(30)
  broken = false
  expect([w.fetched, w.lines]).toEqual([[], []])
  expect(uiErrors(w.files)).toEqual([])
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
  await ui.press(YES)
  await until(() => w.lines.length > 0)
  expect(w.lines).toEqual([SAVED])
  expect(uiErrors(w.files)).toEqual([])
  await ui.unmount()
})

// Review mirata di ICH-260, #6 (il #1 della prima review). Le riletture restano in coda dietro un'apertura in volo mentre
// la risposta toglie la domanda e la POST fallita la rimette: nessuna rilettura vede la domanda fuori dallo store. La mod
// riapre lo stesso il pannello, perché sa dalla risposta che la domanda è tornata.
test('domanda rimessa con le riletture in coda dietro un apertura in volo: la mod riapre il pannello senza focus', async ($, on) => {
  let release = () => {}
  const held = new Promise<void>(r => (release = r))
  // Solo la prima apertura, quella del comando, resta in volo.
  let first = true
  const opening = async () => {
    if (!first) return
    first = false
    await held
  }
  const w = questionsWorld(on, { a: saveQuestion() }, { post: 500, opening })
  const ui = await $.ui.mount(questionsPane())
  const ran = runQuestions($)
  await until(() => w.opened.length > 0)
  await ui.press(YES)
  await until(() => w.lines.length > 0 && w.store.has(qKey('a')))
  await wait(30)
  expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }])
  release()
  await ran
  await until(() => w.opened.length > 1)
  expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }, QUESTIONS_OPEN])
  expect(w.closed).toEqual([])
  expect(w.lines).toEqual([NOT_SAVED])
  await ui.unmount()
})

// Terza review di ICH-260, #1. Il Sì è della sessione vecchia, con la POST in volo; poi /clear, un prompt apre la
// sessione nuova e un altro /clear la chiude. La POST torna quando l'id di Claude Code è ancora quello della sessione
// nuova: l'esito della risposta non la riapre, e non lascia righe in una conversazione che non è la sua.
for (const post of [200, 500])
  test(`POST che torna con ${post} dopo due session.end: l esito non riapre la sessione chiusa e non scrive righe`, async ($, on) => {
    let id = RETAIN_ID
    // Solo la POST della risposta resta in volo.
    let holding = true
    let release = () => {}
    const held = new Promise<void>(r => (release = r))
    const w = questionsWorld(on, { a: saveQuestion() }, { post, hold: async () => void (holding && (await held)), id: () => id })
    await $.session.start(startTerminal as never)
    const ui = await $.ui.mount(questionsPane())
    const pressed = ui.press(YES)
    await until(() => w.fetched.length > 0)
    holding = false
    await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
    id = NEW_ID
    await $.prompt.submit(composer as never)
    await $.session.end({ sessionId: NEW_ID, reason: 'clear' } as never)
    const reopened = () => [events(w.files).filter(e => e.event === 'session_start' && e.session_id === NEW_ID).length, w.store.has(`s:${NEW_ID}:meta`)]
    expect(reopened()).toEqual([1, false])
    release()
    await pressed
    await wait(50)
    expect(reopened()).toEqual([1, false])
    expect(w.lines).toEqual([])
    expect(openKeys(w.store)).toEqual([])
    await ui.unmount()
  })

test('stile comune: il pannello del recall e quello delle domande hanno la stessa prima riga «Hindsight» in grassetto e gli stessi bottoni Sì/s e No/n', { options: LIVE_MEDIUM }, async ($, on) => {
  // La scheda viva e una domanda nella sessione del recall (l'orologio di fakeRecall).
  const now = Date.UTC(2026, 10, 24, 8)
  const store = new Map<string, unknown>([[`s:${RECALL_ID}:meta`, { startedAt: now - 3_600_000, seenAt: now - 60_000, root: '/w' }], [`s:${RECALL_ID}:q:a`, saveQuestion()]])
  const { opened } = mediumWorld(on, { store })
  const submitted = $.prompt.submit(recallPrompt as never)
  await until(() => opened.length > 0)
  const recall = await $.ui.mount(recallPane)
  const questions = await $.ui.mount(questionsPane())
  const style = async (ui: Parameters<typeof paneRows>[0] & Parameters<typeof buttonsOf>[0]) => ({
    title: ((await ui.drawn()) as Exclude<Drawn, string>).children?.[0],
    buttons: (await buttonsOf(ui)).map(([, label, hotkey]) => [label, hotkey]),
  })
  const common = { title: { type: 'Text', props: { bold: true }, children: ['Hindsight'] }, buttons: [['Sì', 's'], ['No', 'n']] }
  expect(await style(recall)).toEqual(common)
  expect(await style(questions)).toEqual(common)
  // Le righe di aiuto sono testo secondario (§3) in tutti e due i pannelli.
  expect((await recall.find({ type: 'Text', text: 'Senza risposta entro 60 s il prompt parte senza memorie.' }))?.props).toMatchObject({ dimColor: true })
  expect((await questions.find({ type: 'Text', text: QUESTIONS_FOOTER }))?.props).toMatchObject({ dimColor: true })
  await questions.unmount()
  await recall.press({ key: 'recall-no' })
  await submitted
  await recall.unmount()
  await $.session.end({ sessionId: RECALL_ID, reason: 'exit' } as never)
})

// Domanda nella fascia sotto la soglia del pannello (spec/ui/spec.md §7, §8, §9, §15; ICH-262). La fascia c'è solo su
// terminal e desktop (§2): $.ui.mount rifiuta un albero che la superficie non sa disegnare.
const BAND_SURFACES = ['terminal', 'desktop'] as const
const questionsBand = (surface: (typeof BAND_SURFACES)[number] = 'terminal', props: Record<string, unknown> = {}) => ({ ...band(props), surface }) as const
// C'è un Text con quella prop vera e quel testo: il Text della riga, o quello annidato del pezzo.
const styled = async (ui: { findAll: (q: { type: string }) => Promise<unknown[]> }, prop: 'bold' | 'dimColor', text: string) =>
  ((await ui.findAll({ type: 'Text' })) as { props: Record<string, unknown>; children?: unknown[] }[]).some(t => t.props[prop] === true && (t.children ?? []).join('') === text)
// $.ui.panes() finto: placed() dice se hindsight-domande è collocato, undefined se il pannello non c'è; shown falso è un
// pannello dietro un'altra scheda.
const fakePanes = (on: On, placed: () => boolean | undefined, shown = true) =>
  on('ui.panes', () => {
    const isPlaced = placed()
    return { value: isPlaced === undefined ? [] : [{ id: QUESTIONS_PANE, title: 'Hindsight', isShown: shown, isFocused: false, isPlaced }] } as never
  })
// Le righe del blocco della domanda nella fascia, dall'alto, con i bottoni «[etichetta/tasto]»; [] senza il blocco. Il
// kit impila le righe dei plugin, quindi il blocco non è un figlio diretto della radice.
const bandQuestionRows = async (ui: { find: (q: { key: string }) => Promise<unknown> }) =>
  (((await ui.find({ key: 'question' })) as { children?: Drawn[] } | undefined)?.children ?? []).map(shown)
const BAND_BUTTONS = '[Sì/s][No/n][Apri il pannello/p]'
const BAND_SAVE = ['Hindsight — Vuoi che salvi questa memoria?', 'Anteprima', 'Context: dominio del progetto', BAND_BUTTONS]
const BAND_YES = { key: 'band-yes' }
const BAND_NO = { key: 'band-no' }
const BAND_OPEN = { key: 'band-open' }
const QUESTIONS_ASKED = { ...QUESTIONS_OPEN, focus: true }

for (const surface of BAND_SURFACES)
  test(`fascia su ${surface}: con il pannello in attesa la domanda sta sotto il disegno di next(e), in righe tagliate in fondo dentro bodyColumns, con i tasti s, n e p`, async ($, on) => {
    const w = questionsWorld(on, { a: saveQuestion({ context: 'dominio\ndel progetto', contextSource: 'proposal' }), b: saveQuestion({}, 1) })
    fakePanes(on, () => false)
    const ui = await $.ui.mount(questionsBand(surface))
    const context = 'Context: dominio del progetto (proposto dal modello)'
    expect(await bandQuestionRows(ui)).toEqual(['Hindsight · 1 di 2 — Vuoi che salvi questa memoria?', 'Anteprima', context, BAND_BUTTONS])
    // next(e) resta un nodo del motore, sopra la domanda.
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.indexOf('"type":"engine"')).toBeGreaterThan(-1)
    expect(drawn.indexOf('"type":"engine"')).toBeLessThan(drawn.indexOf('"key":"question"'))
    expect((await ui.find({ key: 'question' }))?.props).toMatchObject({ width: BAND_PROPS.bodyColumns })
    // Ogni riga di testo è tagliata in fondo; «Hindsight» in grassetto, il context attenuato (§3, §8).
    expect((await ui.findAll({ type: 'Text' })).filter(t => t.props.wrap === 'truncate-end').length).toBe(3)
    expect(await styled(ui, 'bold', 'Hindsight')).toBe(true)
    expect(await styled(ui, 'dimColor', context)).toBe(true)
    expect(await buttonsOf(ui)).toEqual([
      ['band-yes', 'Sì', 's'],
      ['band-no', 'No', 'n'],
      ['band-open', 'Apri il pannello', 'p'],
    ])
    // Il disegno non apre e non chiude niente.
    expect([w.opened, w.closed]).toEqual([[], []])
    await ui.unmount()
  })

test('fascia: ritiro di tre memorie al plurale con la prima memoria e il motivo; di una memoria al singolare', async ($, on) => {
  const w = questionsWorld(on, { a: invalidateQuestion([memoryOf('m1', 'Un fatto vecchio'), memoryOf('m2', 'Un altro', 'altro'), memoryOf('m3', 'Il terzo')]) })
  fakePanes(on, () => undefined)
  const three = await $.ui.mount(questionsBand())
  expect(await bandQuestionRows(three)).toEqual(['Hindsight — Ritiro le memorie contraddette?', '«Un fatto vecchio» (bank trinity-project)', 'Motivo: Ora vale il contrario', BAND_BUTTONS])
  expect(await styled(three, 'dimColor', 'Motivo: Ora vale il contrario')).toBe(true)
  await three.unmount()
  w.store.set(qKey('a'), invalidateQuestion([memoryOf('m1', 'Un fatto vecchio')]))
  const one = await $.ui.mount(questionsBand())
  expect((await bandQuestionRows(one))[0]).toBe('Hindsight — Ritiro la memoria contraddetta?')
  await one.unmount()
})

test('fascia: con un sondaggio di Claude Code solo il disegno di next(e); con il pannello collocato, anche dietro un altra scheda, nessuna domanda', async ($, on) => {
  questionsWorld(on, { a: saveQuestion() })
  let placed = false
  fakePanes(on, () => placed, false)
  const survey = await $.ui.mount(questionsBand('terminal', { hasSurvey: true }))
  expect(await survey.drawn()).toMatchObject({ type: 'Text', children: ['sotto'] })
  await survey.unmount()
  placed = true
  const behind = await $.ui.mount(questionsBand())
  expect(await behind.drawn()).toMatchObject({ type: 'Text', children: ['sotto'] })
  expect(await behind.find(BAND_YES)).toBeUndefined()
  await behind.unmount()
})

test('fascia: sotto next(e) prima la domanda, poi gli avvisi del failcheck con un solo «Chiudi»; la vista della conversazione non cambia niente', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  w.store.set(FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- a'])
  fakePanes(on, () => false)
  for (const view of [{}, { agentId: 'agente-1', isScrolledBack: true }]) {
    const ui = await $.ui.mount(questionsBand('terminal', { view }))
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.indexOf('"type":"engine"')).toBeLessThan(drawn.indexOf('"key":"question"'))
    expect(drawn.indexOf('"key":"question"')).toBeLessThan(drawn.indexOf('"key":"fc"'))
    expect(await bandQuestionRows(ui)).toEqual(BAND_SAVE)
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.props.label === 'Chiudi').map(b => [b.key, b.props.hotkey])).toEqual([['fc-close', 'c']])
    await ui.unmount()
  }
})

test('fascia: Sì salva senza context, con il context intero della domanda e la sua etichetta, anche con una bozza nel pannello; dopo l ultima risposta il pannello in attesa si chiude', async ($, on) => {
  const context = 'dominio\ndel progetto'
  const w = questionsWorld(on, { a: saveQuestion({ context, contextSource: 'proposal' }) })
  fakePanes(on, () => false)
  // Una bozza scritta nel pannello non parte dalla fascia, che mostra il context della domanda (§6).
  const pane = await $.ui.mount(questionsPane())
  await pane.input({ key: 'context', text: 'bozza del pannello', kind: 'change' })
  await pane.unmount()
  const ui = await $.ui.mount(questionsBand())
  await ui.press(BAND_YES)
  await until(consented(w))
  expect(JSON.parse(w.posts[0] ?? '{}')).toEqual({ items: [{ ...QUESTION_ITEM, context }], async: true })
  expect(w.lines).toEqual([`${SAVED} [context «${context}», proposto dal modello]`])
  expect(retainEvents(w.files).at(-1)).toMatchObject({ event: 'retain_consent', id: 'a', answer: 'yes', action: 'saved', context_source: 'proposal' })
  await until(() => w.closed.length > 0)
  expect(w.closed).toEqual([QUESTIONS_CLOSE])
  expect(w.opened).toEqual([])
  await ui.unmount()
})

test('fascia: No non manda richieste e la fascia passa alla domanda dopo, senza aprire il pannello', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion({ preview: 'la prima' }), b: saveQuestion({ preview: 'la seconda' }, 1) })
  fakePanes(on, () => false)
  const ui = await $.ui.mount(questionsBand())
  await ui.press(BAND_NO)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_consent'))
  await wait(20)
  expect(w.posts).toEqual([])
  expect(openKeys(w.store)).toEqual([qKey('b')])
  await ui.unmount()
  const next = await $.ui.mount(questionsBand())
  expect((await bandQuestionRows(next)).slice(0, 2)).toEqual(['Hindsight — Vuoi che salvi questa memoria?', 'la seconda'])
  await next.unmount()
  expect([w.opened, w.closed]).toEqual([[], []])
})

for (const placed of [true, false])
  test(`fascia: «Apri il pannello» apre hindsight-domande con il focus${placed ? '' : '; se Claude Code non lo colloca, la mod lo chiude e lo riapre una volta'}`, async ($, on) => {
    const w = questionsWorld(on, { a: saveQuestion() }, { placed })
    fakePanes(on, () => false)
    const ui = await $.ui.mount(questionsBand())
    await ui.press(BAND_OPEN)
    await until(() => w.opened.length === (placed ? 1 : 2))
    expect(w.opened).toEqual(placed ? [QUESTIONS_ASKED] : [QUESTIONS_ASKED, QUESTIONS_ASKED])
    expect(w.closed).toEqual(placed ? [] : [QUESTIONS_CLOSE])
    expect(w.posts).toEqual([])
    await ui.unmount()
  })

test('fascia: «Apri il pannello» dopo che la fila si è svuotata non apre un pannello vuoto', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  fakePanes(on, () => false)
  const ui = await $.ui.mount(questionsBand())
  w.store.delete(qKey('a'))
  await ui.press(BAND_OPEN)
  await wait(20)
  expect(w.opened).toEqual([])
  await ui.unmount()
})

test('fascia: «Apri il pannello» con una lettura dello store rifiutata non apre il pannello e scrive ui_error con where press (review #3)', async ($, on) => {
  let refuse = false
  const w = questionsWorld(on, { a: saveQuestion() }, {
    reading: key => {
      if (refuse && key === qKey('a')) throw new Error('get rifiutata')
    },
  })
  fakePanes(on, () => false)
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(questionsBand())
  refuse = true
  await ui.press(BAND_OPEN)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files).map(e => e.where)).toEqual(['press'])
  expect(w.opened).toEqual([])
  await ui.unmount()
})

for (const port of ['open', 'close'] as const)
  test(`fascia: «Apri il pannello» con ui.${port} che rifiuta: ui_error con where ${port}, un ridisegno, la domanda resta nella fascia`, async ($, on) => {
    const w = questionsWorld(on, { a: saveQuestion() }, port === 'open' ? { refuseOpen: true } : { refuseClose: true, placed: false })
    fakePanes(on, () => (port === 'open' ? undefined : false))
    let invalidated = 0
    on('ui.invalidate', () => (invalidated++, { value: undefined }) as never)
    await $.session.start(startTerminal as never)
    const ui = await $.ui.mount(questionsBand())
    const before = invalidated
    await ui.press(BAND_OPEN)
    await until(() => uiErrors(w.files).length > 0)
    expect(uiErrors(w.files).map(e => e.where)).toEqual([port])
    expect(invalidated).toBeGreaterThan(before)
    expect(w.opened).toEqual([QUESTIONS_ASKED])
    await ui.unmount()
    const again = await $.ui.mount(questionsBand())
    expect(await bandQuestionRows(again)).toEqual(BAND_SAVE)
    await again.unmount()
  })

test('fascia: $.ui.panes() che rifiuta dà ui_error con where render; la fascia resta con next(e) e gli avvisi, senza la domanda', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  w.store.set(FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- a'])
  on('ui.panes', () => {
    throw new Error('panes rifiutato')
  })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(questionsBand())
  expect(await ui.find({ key: 'question' })).toBeUndefined()
  expect((await ui.find({ key: 'fc-close' }))?.props).toMatchObject({ label: 'Chiudi', hotkey: 'c' })
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)[0]).toMatchObject({ where: 'render' })
  await ui.unmount()
})

// Dopo una chiusura della persona o un reload senza il pannello, $.ui.panes() non lo elenca più. La chiusura della
// persona in sé (ui.close con origine person e il suo ridisegno) si prova solo dal vivo: il $ del kit 2.1.336 non ha
// ui.close, e un hook del test non può chiamare $.ui.close.
test('pannello non più aperto (reload, chiusura a mano): la domanda sta nella fascia prima di ogni evento e dopo, nessuna risposta, e la mod non riapre il pannello da sola', { options: { retain_mode: 'live', ...RETAIN_KEYS } }, async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() }, { gate: retainVerdict() })
  fakePanes(on, () => undefined)
  const before = await $.ui.mount(questionsBand())
  expect(await bandQuestionRows(before)).toEqual(BAND_SAVE)
  await before.unmount()
  await $.session.start(startTerminal as never)
  await $.prompt.submit(composer as never)
  // Il gate salva da solo (memoria sicura): il turno non porta domande.
  await $.turn.complete(TURN as never)
  await until(() => retainEvents(w.files).some(e => e.event === 'retain_result'))
  await wait(30)
  expect([w.opened, w.closed]).toEqual([[], []])
  // Nessuna risposta: la domanda resta nello store.
  expect(w.store.get(qKey('a'))).toEqual(saveQuestion())
  const after = await $.ui.mount(questionsBand())
  expect(await bandQuestionRows(after)).toEqual(BAND_SAVE)
  await after.unmount()
})

test('il pannello chiede un ridisegno della fascia solo al passaggio a collocato: al primo disegno e al primo dopo una chiusura', async ($, on) => {
  const w = questionsWorld(on, { a: saveQuestion() })
  let invalidated = 0
  on('ui.invalidate', () => (invalidated++, { value: undefined }) as never)
  const first = await $.ui.mount(questionsPane())
  expect(invalidated).toBe(1)
  const second = await $.ui.mount(questionsPane('desktop'))
  expect(invalidated).toBe(1)
  await second.unmount()
  // Dopo l ultima risposta la mod chiude il pannello: closePane lo segna non collocato. Il gestore di ui.close agisce
  // solo sulla chiusura della persona, che il kit non sa sollevare.
  await first.press(NO)
  await until(() => w.closed.length > 0)
  await first.unmount()
  w.store.set(qKey('b'), saveQuestion())
  const before = invalidated
  const third = await $.ui.mount(questionsPane('vscode'))
  expect(invalidated).toBe(before + 1)
  await third.unmount()
})

// Riga di stato e guardia di /exit (spec/ui/spec.md §10, §11; ICH-263). statuses: ogni testo passato a $.ui.status,
// nell'ordine. exits: i comandi arrivati sotto la mod, cioè i /exit che la guardia lascia passare con next(e): senza
// questo hook il kit rifiuta $.command.run quando la mod risponde next(e).
function statusWorld(on: On, questions: Record<string, unknown> = {}, o: Parameters<typeof questionsWorld>[2] = {}) {
  // Lo stesso oggetto di questionsWorld: un test cambia surfaces a test avviato.
  const w = Object.assign(questionsWorld(on, questions, o), { statuses: [] as (string | undefined)[], exits: [] as string[] })
  on('ui.status', (_, e) => (w.statuses.push(e.text), { value: undefined }) as never)
  on('command.run', (_, e) => (w.exits.push(e.command), {}) as never)
  return w
}
const runExit = ($: Engine) => runCommand($, 'exit')
const exitEvents = (files: Map<string, string>) => events(files).filter(e => e.event === 'ui_exit').map(e => ({ outcome: e.outcome, n: e.n }))
const EXIT_KEY = `s:${RETAIN_ID}:ui:exit`
const STATUS = ['', 'Hindsight: 1 domanda aperta', 'Hindsight: 2 domande aperte', 'Hindsight: 3 domande aperte']
const exitText = (n: number) =>
  n === 1 ? '1 domanda aperta. Se esci, viene scartata: rispondi nel pannello, oppure ripeti /exit per uscire.' : `${n} domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.`

for (const n of [1, 3])
  test(`riga di stato: a session.start con ${n === 1 ? 'una domanda' : `${n} domande`} già nello store (reload) «${STATUS[n]}», e il pannello non si apre da solo`, async ($, on) => {
    const w = statusWorld(on, queue(n))
    await $.session.start(startTerminal as never)
    await until(() => w.statuses.length > 0)
    await wait(20)
    expect(w.statuses).toEqual([STATUS[n]])
    expect(w.opened).toEqual([])
  })

test('riga di stato: senza domande $.ui.status(undefined), nessuna riga', async ($, on) => {
  const w = statusWorld(on)
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length > 0)
  await $.prompt.submit(composer as never)
  await wait(20)
  expect(w.statuses).toEqual([undefined])
})

test('riga di stato: dopo ogni risposta il conteggio scende, e dopo l ultima la riga sparisce', async ($, on) => {
  const w = statusWorld(on, queue(2))
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length === 1)
  const ui = await $.ui.mount(questionsPane())
  await ui.press(NO)
  await until(() => w.statuses.length === 2)
  await ui.press(NO)
  await until(() => w.statuses.length === 3)
  expect(w.statuses).toEqual([STATUS[2], STATUS[1], undefined])
  await ui.unmount()
})

test('riga di stato: un turno che porta a una domanda (changed) la conta', { options: ASK_SURE }, async ($, on) => {
  const w = statusWorld(on, {}, { gate: retainVerdict() })
  await $.turn.complete(TURN as never)
  await until(() => w.statuses.length === 2)
  expect(w.statuses).toEqual([undefined, STATUS[1]])
})

test('riga di stato: il primo evento di un id nuovo (dopo /clear) la riporta a 0', async ($, on) => {
  let id = RETAIN_ID
  const w = statusWorld(on, queue(1), { id: () => id })
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length === 1)
  id = NEW_ID
  await $.prompt.submit(composer as never)
  await until(() => w.statuses.length === 2)
  expect(w.statuses).toEqual([STATUS[1], undefined])
})

test('riga di stato: una superficie che si collega dopo l avvio (desktop) porta la riga al primo evento che fa nascere lo stato', async ($, on) => {
  const w = statusWorld(on, queue(1), { surfaces: [] })
  await $.session.start(startTerminal as never)
  await wait(20)
  expect(w.statuses).toEqual([])
  w.surfaces = ['desktop']
  await $.prompt.submit(composer as never)
  await until(() => w.statuses.length > 0)
  expect(w.statuses).toEqual([STATUS[1]])
})

test('riga di stato: a session.end la riga sparisce subito, insieme al pannello', async ($, on) => {
  const w = statusWorld(on, queue(1))
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length === 1)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
  await until(() => w.closed.length > 0)
  expect(w.statuses).toEqual([STATUS[1], undefined])
})

test('riga di stato: con una lettura dello store rifiutata la riga resta com è, ui_error con where status', async ($, on) => {
  const r = refusing(qKey('q0'))
  r.broken = true
  const w = statusWorld(on, queue(1), { reading: r.reading })
  await $.session.start(startTerminal as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'status', error: 'lettura delle domande incompleta' }])
  expect(w.statuses).toEqual([])
})

// Test mancanti della review di ICH-263 (ICH-652). until esce in silenzio dopo 2 s: dopo ogni attesa un expect.
// Una lettura incompleta dopo changed() lascia la riga com'è; la rilettura completa dopo la aggiorna. Con 3 domande il
// conteggio giusto dopo due risposte (1) non coincide né con quello di prima né con la riga tolta.
test('riga di stato: un changed() con la lettura incompleta la lascia com è, ui_error con where changed; la rilettura completa dopo la aggiorna', async ($, on) => {
  const r = refusing(qKey('q1'))
  const w = statusWorld(on, queue(3), { reading: r.reading })
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length > 0)
  expect(w.statuses).toEqual([STATUS[3]])
  const ui = await $.ui.mount(questionsPane())
  r.broken = true
  await ui.press(NO)
  await until(() => uiErrors(w.files).length > 0)
  await wait(20)
  r.broken = false
  expect(uiErrors(w.files)).toMatchObject([{ where: 'changed', error: 'lettura delle domande incompleta' }])
  expect(uiErrors(w.files)).toHaveLength(1)
  expect(w.statuses).toEqual([STATUS[3]])
  expect(w.closed).toEqual([])
  // Il disegno fatto con la lettura rotta mostra le domande lette (§15): q2, perché q1 non si legge. No risponde a q2.
  await ui.press(NO)
  await until(() => w.statuses.length > 1)
  expect(w.statuses).toEqual([STATUS[3], STATUS[1]])
  await ui.unmount()
})

// Il reload nel kit: la scheda viva e le domande già nello store (questionsWorld), e nessun session.start.
test('riga di stato: dopo un reload il primo evento è prompt.submit, la riga conta le domande dello store una volta e il pannello non si apre da solo', async ($, on) => {
  const w = statusWorld(on, queue(2))
  await $.prompt.submit(composer as never)
  await until(() => w.statuses.length > 0)
  await $.prompt.submit(composer as never)
  await wait(20)
  expect(w.statuses).toEqual([STATUS[2]])
  expect(w.opened).toEqual([])
  expect(openKeys(w.store).length).toBe(2)
  // La sessione è quella nota dalla scheda: il log continua, senza un secondo session_start.
  const logged = events(w.files).map(e => e.event)
  expect(logged).toContain('config')
  expect(logged).not.toContain('session_start')
})

// Dopo /clear un evento della sessione nuova può arrivare prima del session.end della vecchia (review di ICH-260, #3):
// la riga resta quella della nuova. A ha 2 domande e B una: togliere la riga lascerebbe undefined in coda, non
// rileggere lascerebbe tre voci.
test('riga di stato: session.end della sessione vecchia dopo una domanda della nuova lascia la riga della nuova', { options: ASK_SURE }, async ($, on) => {
  let id = RETAIN_ID
  const w = statusWorld(on, queue(2), { gate: retainVerdict(), id: () => id })
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length === 1)
  expect(w.statuses).toEqual([STATUS[2]])
  id = NEW_ID
  await $.prompt.submit(composer as never)
  await $.turn.complete(TURN as never)
  await until(() => w.statuses.length === 3)
  expect(w.statuses).toEqual([STATUS[2], undefined, STATUS[1]])
  await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
  await until(() => w.statuses.length === 4)
  await wait(20)
  expect(w.statuses).toEqual([STATUS[2], undefined, STATUS[1], STATUS[1]])
  expect(w.opened).toEqual([QUESTIONS_OPEN])
  expect(w.closed).toEqual([])
})

// Il turno di un subagente non fa nascere lo stato (ADR 0006): legge solo la scheda e non scrive la riga. Il prompt dopo,
// dal loop principale, la scrive una volta.
test('riga di stato: il turno di un subagente come primo evento legge solo la scheda e non scrive la riga; il prompt dopo la scrive', async ($, on) => {
  const w = statusWorld(on, queue(2))
  await $.turn.complete({ ...TURN, agentId: 'agente-1' } as never)
  expect(w.ops).toEqual([`get s:${RETAIN_ID}:meta`])
  await $.prompt.submit(composer as never)
  await until(() => w.statuses.length > 0)
  await wait(20)
  expect(w.statuses).toEqual([STATUS[2]])
  expect(w.opened).toEqual([])
})

// Un rifiuto di $.ui.status non si prova nel kit 2.1.336: la chiamata non dà una promessa, e il kit scarta l'errore di un
// hook finto («$.ui.status dropped») senza farlo arrivare alla mod.

test('senza superfici: nessuna riga di stato, nessuna lettura delle domande, e /exit passa senza scritture nello store', async ($, on) => {
  const w = statusWorld(on, queue(1), { surfaces: [] })
  await $.session.start(startTerminal as never)
  await $.prompt.submit(composer as never)
  await runExit($)
  await wait(30)
  expect(w.statuses).toEqual([])
  expect(w.exits).toEqual(['exit'])
  expect(w.opened).toEqual([])
  expect(w.ops.filter(op => op === 'keys' || op.startsWith('set') || op.startsWith('delete'))).toEqual([])
  expect(exitEvents(w.files)).toEqual([])
})

for (const n of [1, 3])
  test(`/exit con ${n === 1 ? 'una domanda aperta' : `${n} domande aperte`}: nessun next, il testo esatto, il pannello aperto con il focus e l avviso salvato; il secondo /exit passa`, async ($, on) => {
    // Senza eventi prima: come dopo un reload, la guardia apre la sessione.
    const w = statusWorld(on, queue(n))
    expect(await runExit($)).toEqual({ text: exitText(n), isTextDisplayOnly: true })
    expect(w.exits).toEqual([])
    expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }])
    expect(w.store.get(EXIT_KEY)).toEqual(Object.keys(queue(n)))
    expect(openKeys(w.store).length).toBe(n)

    await runExit($)
    expect(w.exits).toEqual(['exit'])
    expect(w.opened.length).toBe(1)
    await until(() => exitEvents(w.files).length === 2)
    expect(exitEvents(w.files)).toEqual([{ outcome: 'stopped', n }, { outcome: 'passed', n }])
  })

test('/exit: una domanda nuova dopo l avviso ferma di nuovo, con il conteggio nuovo; poi passa', async ($, on) => {
  const w = statusWorld(on, queue(1))
  expect(await runExit($)).toMatchObject({ text: exitText(1) })
  w.store.set(qKey('nuova'), saveQuestion({}, 5))
  expect(await runExit($)).toMatchObject({ text: exitText(2) })
  expect(w.store.get(EXIT_KEY)).toEqual(['q0', 'nuova'])
  expect(w.exits).toEqual([])
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  await until(() => exitEvents(w.files).length === 3)
  expect(exitEvents(w.files)).toEqual([{ outcome: 'stopped', n: 1 }, { outcome: 'stopped', n: 2 }, { outcome: 'passed', n: 2 }])
})

// Review di ICH-263, #2. Il ritiro dello stesso turno ha il createdAt del salvataggio: con l'avviso che salvava
// quell'ora, scritto dopo l'avviso non fermava il secondo /exit.
test('/exit: il ritiro dello stesso turno scritto dopo l avviso, con lo stesso createdAt del salvataggio, ferma di nuovo', async ($, on) => {
  const w = statusWorld(on, queue(1))
  expect(await runExit($)).toMatchObject({ text: exitText(1) })
  w.store.set(qKey('ritiro'), invalidateQuestion([memoryOf('m1', 'Un fatto vecchio')], 0))
  expect(await runExit($)).toMatchObject({ text: exitText(2) })
  expect(w.exits).toEqual([])
  expect(w.store.get(EXIT_KEY)).toEqual(['q0', 'ritiro'])
  await runExit($)
  expect(w.exits).toEqual(['exit'])
})

test('/exit senza domande passa: nessun pannello, nessun avviso nello store, ui_exit passed con n 0', async ($, on) => {
  const w = statusWorld(on)
  await $.session.start(startTerminal as never)
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  expect(w.opened).toEqual([])
  expect(w.store.has(EXIT_KEY)).toBe(false)
  await until(() => exitEvents(w.files).length > 0)
  expect(exitEvents(w.files)).toEqual([{ outcome: 'passed', n: 0 }])
})

test('/exit con una lettura dello store rifiutata: la guardia fa uscire, ui_error con where exit e nessun ui_exit', async ($, on) => {
  const r = refusing(qKey('q0'))
  const w = statusWorld(on, queue(1), { reading: r.reading })
  await $.session.start(startTerminal as never)
  await until(() => w.statuses.length > 0)
  r.broken = true
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'exit', error: 'lettura delle domande incompleta' }])
  expect([w.opened, w.store.has(EXIT_KEY), exitEvents(w.files)]).toEqual([[], false, []])
})

test('/exit con la scrittura dell avviso rifiutata: la guardia fa uscire, senza pannello', async ($, on) => {
  const w = statusWorld(on, queue(1), { refuse: key => key === EXIT_KEY })
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  await until(() => uiErrors(w.files).length > 0)
  // Il kit sostituisce il messaggio di un hook finto che lancia: conta la chiave rifiutata.
  expect(uiErrors(w.files).map(e => [e.where, String(e.error).startsWith(`set ${EXIT_KEY}: `)])).toEqual([['exit', true]])
  expect([w.opened, exitEvents(w.files)]).toEqual([[], []])
})

// ICH-652: il rifiuto è quello della lettura dell'avviso, non delle domande. Con la lettura di nuovo buona il /exit dopo
// si ferma: il primo non ha salvato l'avviso né scritto ui_exit, e non ha fermato la coda delle riletture.
test('/exit con la lettura dell avviso rifiutata: la guardia fa uscire senza avviso né pannello; con la lettura buona il /exit dopo si ferma', async ($, on) => {
  const r = refusing(EXIT_KEY)
  r.broken = true
  const w = statusWorld(on, queue(1), { reading: r.reading })
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  await until(() => uiErrors(w.files).length > 0)
  const errors = uiErrors(w.files)
  expect(errors.map(e => e.where)).toEqual(['exit'])
  expect(errors[0]?.error).not.toBe('lettura delle domande incompleta')
  expect(w.ops).toContain(`get ${EXIT_KEY}`)
  expect(w.ops).not.toContain(`set ${EXIT_KEY}`)
  expect([w.opened, w.store.has(EXIT_KEY), exitEvents(w.files)]).toEqual([[], false, []])

  r.broken = false
  expect(await runExit($)).toEqual({ text: exitText(1), isTextDisplayOnly: true })
  expect(w.exits).toEqual(['exit'])
  expect(w.opened).toEqual([{ ...QUESTIONS_OPEN, focus: true }])
  expect(w.store.get(EXIT_KEY)).toEqual(['q0'])
  await until(() => exitEvents(w.files).length > 0)
  await wait(20)
  expect(exitEvents(w.files)).toEqual([{ outcome: 'stopped', n: 1 }])
})

test('/exit con $.session.id() che rifiuta: la guardia fa uscire', async ($, on) => {
  const w = statusWorld(on, queue(1), {
    id: () => {
      throw new Error('id rifiutato')
    },
  })
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  expect([w.opened, w.store.has(EXIT_KEY)]).toEqual([[], false])
})

test('/exit con ui.open che rifiuta: ui_error con where open, e l uscita si ferma lo stesso con l avviso salvato', async ($, on) => {
  const w = statusWorld(on, queue(1), { refuseOpen: true })
  expect(await runExit($)).toEqual({ text: exitText(1), isTextDisplayOnly: true })
  expect(w.exits).toEqual([])
  expect(w.store.get(EXIT_KEY)).toEqual(['q0'])
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'open' }])
})

test('session.end cancella l avviso di /exit con le altre chiavi della sessione', async ($, on) => {
  const w = statusWorld(on, queue(1))
  await runExit($)
  expect(w.store.has(EXIT_KEY)).toBe(true)
  await $.session.end({ sessionId: RETAIN_ID, reason: 'prompt_input_exit' } as never)
  expect([...w.store.keys()].filter(k => k.startsWith(`s:${RETAIN_ID}:`))).toEqual([])
})

// Domande perse (spec/ui/spec.md §7, §11, §14, §15; ICH-264): store, log e sessione finti, con i gestori veri della
// fondamenta e della UI. Senza clock.sleep: uno sleep rifiutato vale come nessuna scadenza, così il conteggio di
// session.end non corre contro uno sleep finto che risponde subito. refuse: le chiamate allo store che rifiutano,
// scritte "<op> <chiave>"; come surfaces, si può cambiare a test avviato. exits: i /exit che la guardia lascia passare.
// hold: una chiamata allo store che aspetta la promessa data prima di agire sullo store (heldOp).
// Lo store tiene le versioni (ADR 0036, regola 6): le chiavi ui:lost: si leggono con la versione e si scrivono e si
// cancellano con ifVersion (ICH-677). other: un altro processo, subito prima che lo store decida una chiamata
// condizionale, quindi dopo la lettura versionata della mod.
function lostWorld(on: On, entries: [string, unknown][] = [], o: { surfaces?: string[]; id?: () => string; now?: () => number | Promise<number> } = {}) {
  const w = { store: new Map<string, unknown>(entries), ops: [] as string[], files: new Map<string, string>(), exits: [] as string[], surfaces: o.surfaces ?? ['terminal'], refuse: (_op: string): boolean => false, hold: (_op: string): Promise<void> | undefined => undefined, other: (_op: string): void => undefined }
  const a = answers(w.store)
  const call = (op: string, done: () => unknown) => {
    w.ops.push(op)
    if (w.refuse(op)) throw new Error('store fermo')
    const held = w.hold(op)
    return (held ? held.then(done) : done()) as never
  }
  fakeFs(on, w.files)
  const conditional = (op: string, e: { ifVersion?: number }) => {
    if (e.ifVersion !== undefined) w.other(op)
  }
  on('store.get', (_, e) => call(`get ${e.key}`, () => a.get(e)))
  on('store.set', (_, e) => call(`set ${e.key}`, () => (conditional(`set ${e.key}`, e), a.set(e))))
  on('store.delete', (_, e) => call(`delete ${e.key}`, () => (conditional(`delete ${e.key}`, e), a.del(e))))
  on('store.keys', () => call('keys', () => ({ value: [...w.store.keys()] })))
  fakeSessionState(on, { surfaces: () => w.surfaces, id: o.id, now: o.now })
  on('ui.status', () => ({ value: undefined }) as never)
  on('ui.open', () => ({ value: { isPlaced: true } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  on('command.run', (_, e) => (w.exits.push(e.command), {}) as never)
  below(on)
  return w
}
// La scheda viva della sessione, come dopo un reload: senza, la nascita cancella le chiavi già nello store.
const LIVE_META: [string, unknown] = [`s:${ID}:meta`, { startedAt: NOW - 3_600_000, seenAt: ALIVE, root: '/w' }]
// Il lavoro di session.start è finito: la ricerca delle sessioni morte, la riga di stato e, con la fascia, la raccolta
// leggono ognuna le chiavi una volta.
const settled = async (w: { ops: string[] }, keys = 3) => {
  await until(() => w.ops.filter(op => op === 'keys').length >= keys)
  await wait(20)
}
// Le righe del blocco degli avvisi nella fascia, dall'alto, con il bottone «[etichetta/tasto]»; [] senza il blocco.
const noticeRows = async (ui: { find: (q: { key: string }) => Promise<unknown> }) =>
  (((await ui.find({ key: 'fc' })) as { children?: Drawn[] } | undefined)?.children ?? []).map(shown)
const CLOSE = '[Chiudi/c]'
const lostErrorsOf = (files: Map<string, string>, start: string) => uiErrors(files).map(e => [e.where, String(e.error).startsWith(start)])
// Una promessa che il test libera (release) o fa rifiutare (refuse).
function gate() {
  let release = () => {}
  let refuse = () => {}
  const p = new Promise<void>((res, rej) => {
    release = res
    refuse = () => rej(new Error('store fermo'))
  })
  return { p, release: () => release(), refuse: () => refuse() }
}
// La prima chiamata op allo store di lostWorld resta in volo fino a release; held dice che è partita.
function heldOp(w: { hold: (op: string) => Promise<void> | undefined }, op: string) {
  const g = gate()
  const h = { held: false, release: g.release }
  w.hold = o => (o === op && !h.held ? ((h.held = true), g.p) : undefined)
  return h
}

for (const [reason, how] of [['prompt_input_exit', 'Ctrl+C'], ['clear', '/clear'], ['other', 'SIGTERM']] as const)
  test(`domande perse: session.end dopo ${how} con due domande senza avviso scrive ui:lost: prima che le chiavi della sessione spariscano`, async ($, on) => {
    const w = lostWorld(on)
    await $.session.start(startTerminal as never)
    await settled(w)
    w.store.set(qKey('a'), saveQuestion())
    w.store.set(qKey('b'), saveQuestion({}, 1))
    const before = w.ops.length
    await $.session.end({ sessionId: ID, reason } as never)
    expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${NOW}`, { n: 2 }]])
    const ops = w.ops.slice(before)
    const written = ops.indexOf(`set ui:lost:${ID}:${NOW}`)
    expect(written).toBeGreaterThan(-1)
    expect(written).toBeLessThan(ops.findIndex(op => op.startsWith('delete')))
    expect(events(w.files).map(e => e.event)).toEqual(['session_start', 'config', 'bank', 'session_end'])
  })

test('domande perse: dopo l avviso di /exit session.end non lascia ui:lost:', async ($, on) => {
  const w = lostWorld(on, [LIVE_META, [qKey('a'), saveQuestion()]])
  expect(await runExit($)).toMatchObject({ text: exitText(1) })
  await runExit($)
  expect(w.exits).toEqual(['exit'])
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(w.store.size).toBe(0)
})

test('domande perse: una domanda arrivata dopo l avviso di /exit lascia ui:lost: con tutte le domande aperte', async ($, on) => {
  const w = lostWorld(on, [LIVE_META, [qKey('a'), saveQuestion()]])
  expect(await runExit($)).toMatchObject({ text: exitText(1) })
  w.store.set(qKey('b'), saveQuestion({}, 1))
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${NOW}`, { n: 2 }]])
})

test('domande perse: anche una sessione senza fascia (vscode) scrive ui:lost: a session.end', async ($, on) => {
  const w = lostWorld(on, [], { surfaces: ['vscode'] })
  await $.session.start({ ...startTerminal, surface: 'vscode' } as never)
  await settled(w, 2)
  w.store.set(qKey('a'), saveQuestion())
  await $.session.end({ sessionId: ID, reason: 'other' } as never)
  expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${NOW}`, { n: 1 }]])
})

// ADR 0036, ICH-677: le chiavi ui:lost: passano dall'adattatore con la lettura versionata e ifVersion. Senza ifVersion
// nell'adattatore la set metterebbe 1 sopra il 5 dell'altro processo (review di ICH-676, #4).
test('domande perse: a session.end un conteggio più grande scritto da un altro processo fra la lettura e la scrittura di ui:lost: resta', async ($, on) => {
  const w = lostWorld(on)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  const key = `ui:lost:${ID}:${NOW}`
  let other = true
  w.other = op => void (other && op === `set ${key}` && ((other = false), w.store.set(key, { n: 5 })))
  const before = w.ops.length
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect([...w.store.entries()]).toEqual([[key, { n: 5 }]])
  expect(w.ops.slice(before).filter(op => op.includes('ui:lost:'))).toEqual([`get ${key}`, `set ${key}`, `get ${key}`])
  expect(uiErrors(w.files)).toEqual([])
})

test('domande perse: un conteggio scritto da un altro processo fra la rilettura e la delete della raccolta resta nello store, senza ui_error', async ($, on) => {
  const key = 'ui:lost:morta:1'
  const w = lostWorld(on, [[key, { n: 2 }]])
  let other = true
  w.other = op => void (other && op === `delete ${key}` && ((other = false), w.store.set(key, { n: 3 })))
  await $.session.start(startTerminal as never)
  await settled(w)
  expect(w.store.get(key)).toEqual({ n: 3 })
  expect(w.ops.filter(op => op.endsWith(key))).toEqual([`get ${key}`, `get ${key}`, `delete ${key}`])
  expect(uiErrors(w.files)).toEqual([])
})

// La scadenza limita l'avvio delle chiamate anche nei giri di raiseLost: una set partita prima della scadenza e finita
// dopo con un conflitto non avvia la rilettura, e la scadenza non diventa un rifiuto.
test('domande perse: se la scadenza di session.end passa mentre la set di ui:lost: è in volo, un conflitto non avvia un altro giro e non lascia ui_error', async ($, on) => {
  let late = false
  const w = lostWorld(on, [], { now: () => (late ? NOW + 5000 : NOW) })
  on('clock.sleep', async () => (await new Promise<never>(() => undefined)) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.store.set(qKey('b'), saveQuestion({}, 1))
  const key = `ui:lost:${ID}:${NOW}`
  w.other = op => void (op === `set ${key}` && w.store.set(key, { n: 1 }))
  const set = heldOp(w, `set ${key}`)
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => set.held)
  late = true
  set.release()
  await ending
  await wait(20)
  expect(w.ops.filter(op => op.includes('ui:lost:'))).toEqual([`get ${key}`, `set ${key}`])
  expect(w.store.get(key)).toEqual({ n: 1 })
  expect(uiErrors(w.files)).toEqual([])
})

test('domande perse: passata la scadenza di session.end la mod non conta, e domande e scheda restano alla ricerca delle sessioni morte', async ($, on) => {
  // Dalla seconda lettura dell'orologio dentro session.end sono passati 5 s: la prima fissa la scadenza a 1 s.
  let ending = false
  let reads = 0
  const w = lostWorld(on, [], { now: () => (ending && reads++ > 0 ? NOW + 5000 : NOW) })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  ending = true
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(uiErrors(w.files)).toEqual([])
  expect(events(w.files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 2 keys left' })
})

for (const surface of BAND_SURFACES)
  test(`domande perse: la sessione dopo, con ${surface}, somma le chiavi ui:lost:, mostra l avviso nella fascia e poi le cancella`, async ($, on) => {
    const w = lostWorld(on, [['ui:lost:prima', { n: 2 }], ['ui:lost:seconda', { n: 1 }]], { surfaces: [surface] })
    await $.session.start({ ...startTerminal, surface } as never)
    await until(() => events(w.files).some(e => e.event === 'ui_lost'))
    expect([...w.store.entries()]).toEqual([[`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }], [UI_OPEN, [lostNotice(3)]]])
    expect(events(w.files).find(e => e.event === 'ui_lost')).toMatchObject({ sessions: 2, n: 3 })
    // Prima la consegna, poi la cancellazione.
    expect(w.ops.indexOf(`set ${UI_OPEN}`)).toBeGreaterThan(-1)
    expect(w.ops.indexOf(`set ${UI_OPEN}`)).toBeLessThan(w.ops.indexOf('delete ui:lost:prima'))
    const ui = await $.ui.mount(questionsBand(surface))
    expect(await noticeRows(ui)).toEqual([lostNotice(3), CLOSE])
    // Solo «Hindsight» in grassetto (§3).
    expect([await styled(ui, 'bold', 'Hindsight'), await styled(ui, 'bold', lostNotice(3))]).toEqual([true, false])
    await ui.unmount()
    await $.session.end({ sessionId: ID, reason: 'exit' } as never)
  })

test('domande perse: dopo la consegna la mod chiede il nuovo disegno della fascia', async ($, on) => {
  const w = lostWorld(on, [['ui:lost:prima', { n: 1 }]])
  let invalidated = 0
  on('ui.invalidate', () => (invalidated++, { value: undefined }) as never)
  await $.session.start(startTerminal as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  // Uno all'apertura della sessione, uno per la consegna.
  expect(invalidated).toBe(2)
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(1)])
})

test('domande perse: una sessione senza fascia (vscode) lascia le chiavi ui:lost:; con il terminale collegato la ricerca dopo le raccoglie', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [['ui:lost:prima', { n: 2 }]], { surfaces: ['vscode'], now: () => now })
  await $.session.start({ ...startTerminal, surface: 'vscode' } as never)
  await settled(w, 2)
  expect([...w.store.keys()]).toEqual(['ui:lost:prima', `s:${ID}:meta`])
  expect(events(w.files).some(e => e.event === 'ui_lost')).toBe(false)
  w.surfaces = ['vscode', 'terminal']
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  expect([w.store.has('ui:lost:prima'), w.store.get(UI_OPEN)]).toEqual([false, [lostNotice(2)]])
})

test('domande perse: dopo /clear l avviso compare nella stessa finestra al primo prompt che fa la ricerca', async ($, on) => {
  const A = 'aaaaaaaa11111111'
  const B = 'bbbbbbbb22222222'
  let id = A
  let now = NOW
  const w = lostWorld(on, [], { id: () => id, now: () => now })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(`s:${A}:q:a`, saveQuestion())
  await $.session.end({ sessionId: A, reason: 'clear' } as never)
  expect([...w.store.entries()]).toEqual([[`ui:lost:${A}:${NOW}`, { n: 1 }]])
  id = B
  // Entro un minuto dalla ricerca di session.start il prompt non fa né ricerca né raccolta.
  await $.prompt.submit(composer as never)
  await wait(30)
  expect(w.store.has(`ui:lost:${A}:${NOW}`)).toBe(true)
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => !w.store.has(`ui:lost:${A}:${NOW}`))
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(1)])
})

for (const surface of BAND_SURFACES)
  test(`fascia su ${surface}: domanda, avvisi del failcheck, riga vuota, avviso delle domande perse; un solo «Chiudi» cancella fc:open e ui:open`, async ($, on) => {
    const w = lostWorld(on, [LIVE_META, [qKey('a'), saveQuestion()], [FC_OPEN, ['## ⚠️ Hindsight — anomalie rilevate\n- a']], [UI_OPEN, [lostNotice(2)]]], { surfaces: [surface] })
    fakePanes(on, () => false)
    const ui = await $.ui.mount(questionsBand(surface))
    const drawn = JSON.stringify(await ui.drawn())
    expect(drawn.indexOf('"type":"engine"')).toBeLessThan(drawn.indexOf('"key":"question"'))
    expect(drawn.indexOf('"key":"question"')).toBeLessThan(drawn.indexOf('"key":"fc"'))
    expect(await bandQuestionRows(ui)).toEqual(BAND_SAVE)
    expect(await noticeRows(ui)).toEqual([FC_HEAD, '- a', ' ', lostNotice(2), CLOSE])
    expect((await ui.findAll({ type: 'Button' })).filter(b => b.props.label === 'Chiudi').map(b => [b.key, b.props.hotkey])).toEqual([['fc-close', 'c']])

    await ui.press({ key: 'fc-close' })
    expect([w.store.has(FC_OPEN), w.store.has(UI_OPEN)]).toEqual([false, false])
    expect(w.ops).toContain(`delete ${FC_OPEN}`)
    expect(w.ops).toContain(`delete ${UI_OPEN}`)
    // Gli avvisi vanno via, la domanda resta.
    expect(await noticeRows(ui)).toEqual([])
    expect(await bandQuestionRows(ui)).toEqual(BAND_SAVE)
    await ui.unmount()
  })

test('domande perse: dopo un reload l avviso aperto ricompare, e una raccolta nuova mette il suo sotto', async ($, on) => {
  const w = lostWorld(on, [LIVE_META, [UI_OPEN, [lostNotice(2)]], ['ui:lost:altra', { n: 1 }]])
  // Prima di ogni evento, come dopo un reload: la fascia legge l'avviso dallo store.
  const before = await $.ui.mount(questionsBand())
  expect(await noticeRows(before)).toEqual([lostNotice(2), CLOSE])
  await before.unmount()
  await $.session.start(startTerminal as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(2), lostNotice(1)])
  const after = await $.ui.mount(questionsBand())
  expect(await noticeRows(after)).toEqual([lostNotice(2), ' ', lostNotice(1), CLOSE])
  await after.unmount()
})

// Review di ICH-264, #1: senza il conteggio nello store la pulizia non cancella le domande, che restano alla ricerca
// delle sessioni morte.
// Il limite dichiarato da ICH-653: se rifiuta anche il segno della scheda, la scheda resta viva e la ricerca di
// un'altra sessione conta le domande solo passati 10 minuti, come prima di ICH-653.
test('domande perse: a session.end una set di ui:lost: e il segno della scheda che rifiutano vanno in ui_error con where lost e le chiavi della sessione restano; la ricerca di un altra sessione le conta solo passati 10 minuti', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  let now = NOW
  const w = lostWorld(on, [], { id: () => id, now: () => now })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.refuse = op => op === `set ui:lost:${ID}:${NOW}` || op === `set s:${ID}:meta`
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(w.store.get(`s:${ID}:meta`)).toMatchObject({ seenAt: NOW })
  // Il kit sostituisce il messaggio di un hook finto che lancia: contano operazione e chiave.
  expect(uiErrors(w.files)).toHaveLength(2)
  expect(lostErrorsOf(w.files, `set ui:lost:${ID}:${NOW}: `)[0]).toEqual(['lost', true])
  expect(lostErrorsOf(w.files, `set s:${ID}:meta: `)[1]).toEqual(['lost', true])
  expect(events(w.files).map(e => e.event).slice(-2)).toEqual(['ui_error', 'session_end'])
  w.refuse = () => false
  id = B
  now += 60_000
  const keys = w.ops.filter(op => op === 'keys').length
  await $.prompt.submit(composer as never)
  await settled(w, keys + 3)
  expect([w.store.has(qKey('a')), w.store.has(`s:${B}:ui:open`)]).toEqual([true, false])
  now = NOW + 10 * 60_000 + 1
  await $.prompt.submit(composer as never)
  await until(() => w.store.has(`s:${B}:ui:open`))
  expect([...w.store.keys()]).toEqual([`s:${B}:meta`, `s:${B}:ui:open`])
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(1)])
})

test('domande perse: a session.end una keys che rifiuta una volta sola non fa cancellare le domande rimaste senza conteggio', async ($, on) => {
  const w = lostWorld(on)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  let refused = 0
  w.refuse = op => op === 'keys' && refused++ === 0
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(lostErrorsOf(w.files, `keys s:${ID}:q:*: `)).toEqual([['lost', true]])
})

// ICH-653 (decisione dell'utente del 2026-12-07): session.end senza conteggio segna la scheda morta (seenAt più vecchio
// di 10 minuti). Prima un claude --resume entro 10 minuti riusava lo stato: la domanda della vita finita tornava aperta,
// senza avviso, e la ricerca di un'altra sessione aspettava 10 minuti.
test('domande perse: a session.end una set di ui:lost: che rifiuta segna la scheda morta; claude --resume un minuto dopo conta la domanda, mostra l avviso e la cancella', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [], { now: () => now })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.refuse = op => op === `set ui:lost:${ID}:${NOW}`
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(w.store.get(`s:${ID}:meta`)).toMatchObject({ seenAt: DEAD })
  expect(w.store.has(qKey('a'))).toBe(true)
  w.refuse = () => false
  now += 60_000
  await $.session.start(startTerminal as never)
  await until(() => w.store.has(UI_OPEN))
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(1)])
  expect(w.store.has(qKey('a'))).toBe(false)
  expect(w.store.get(`s:${ID}:meta`)).toMatchObject({ seenAt: NOW + 60_000 })
  expect(events(w.files).filter(e => e.event === 'session_start')).toHaveLength(2)
})

test('domande perse: a session.end una set di ui:lost: che rifiuta segna la scheda morta; un altra sessione un minuto dopo conta la domanda e mostra l avviso', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  let now = NOW
  const w = lostWorld(on, [], { id: () => id, now: () => now })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.refuse = op => op === `set ui:lost:${ID}:${NOW}`
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  w.refuse = () => false
  id = B
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => w.store.has(`s:${B}:ui:open`))
  expect([...w.store.keys()]).toEqual([`s:${B}:meta`, `s:${B}:ui:open`])
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(1)])
})

test('domande perse: senza la sessione aperta nella mod (reload e subito /exit) una set di ui:lost: che rifiuta segna lo stesso la scheda morta', async ($, on) => {
  const w = lostWorld(on, [LIVE_META, [qKey('a'), saveQuestion()]])
  w.refuse = op => op === `set ui:lost:${ID}:${ALIVE}`
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(w.store.get(`s:${ID}:meta`)).toEqual({ startedAt: NOW - 3_600_000, seenAt: ALIVE - 10 * 60_000 - 1, root: '/w' })
  expect(w.store.has(qKey('a'))).toBe(true)
})

// ICH-653 (decisione dell'utente del 2026-12-07): alla nascita un conteggio rifiutato non ferma la pulizia. Prima la
// sessione ripresa restava senza stato, con un ui_error a ogni evento, e le chiavi del processo morto restavano.
test('domande perse: claude --resume di una sessione morta con la set di ui:lost: sempre rifiutata: la sessione ha lo stato, e l avviso compare quando lo store accetta', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [[`s:${ID}:meta`, deadMeta], [qKey('v1'), 'a'], [qKey('v2'), 'b']], { now: () => now })
  w.refuse = op => op.startsWith('set ui:lost:')
  await $.session.start(startTerminal as never)
  await settled(w)
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`])
  expect(w.store.get(`s:${ID}:meta`)).toMatchObject({ seenAt: NOW })
  // Il rifiuto prima delle delete, quello dopo e il ripristino della raccolta di session.start.
  await until(() => uiErrors(w.files).length >= 3)
  expect(lostErrorsOf(w.files, `set ui:lost:${ID}:${DEAD}: `)).toEqual([['lost', true], ['lost', true], ['lost', true]])
  w.refuse = () => false
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => w.store.has(UI_OPEN))
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(2)])
})

test('domande perse: con lo store pieno, session.end segna la scheda morta e claude --resume un minuto dopo, liberato lo spazio, mostra l avviso', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [], { now: () => now })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  // Lo store pieno rifiuta la chiave nuova finché la domanda occupa il suo spazio.
  w.refuse = op => op.startsWith('set ui:lost:') && w.store.has(qKey('a'))
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(w.store.has(qKey('a'))).toBe(true)
  now += 60_000
  await $.session.start(startTerminal as never)
  await until(() => w.store.has(UI_OPEN))
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(1)])
  expect(w.store.has(qKey('a'))).toBe(false)
})

// Review di ICH-264, #2: il conteggio del processo morto, non raccolto, non va via sotto quello della sessione ripresa.
// Una chiave per morte (ICH-650): le due vite hanno due chiavi, e la raccolta dopo le somma in un solo avviso.
test('domande perse: una sessione morta ripresa con lo stesso id senza fascia e poi chiusa con una domanda nuova: due chiavi, e l avviso dopo dice la somma', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  const w = lostWorld(on, [[`s:${ID}:meta`, { startedAt: NOW - 3_600_000, seenAt: DEAD, root: '/w' }], [qKey('v1'), 'a'], [qKey('v2'), 'b'], [qKey('v3'), 'c']], { surfaces: ['vscode'], id: () => id })
  await $.session.start({ ...startTerminal, surface: 'vscode' } as never)
  await settled(w)
  expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${DEAD}`, { n: 3 }], [`s:${ID}:meta`, { startedAt: NOW, seenAt: NOW, root: '/w' }]])
  w.store.set(qKey('nuova'), saveQuestion())
  await $.session.end({ sessionId: ID, reason: 'other' } as never)
  expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${DEAD}`, { n: 3 }], [`ui:lost:${ID}:${NOW}`, { n: 1 }]])
  id = B
  w.surfaces = ['terminal']
  await $.session.start(startTerminal as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  expect(events(w.files).find(e => e.event === 'ui_lost')).toMatchObject({ sessions: 2, n: 4 })
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(4)])
  const lost = () => [...w.store.keys()].filter(k => k.startsWith('ui:lost:'))
  await until(() => lost().length === 0)
  expect(lost()).toEqual([])
})

// Finding #3 della quarta review di ICH-264: claude --resume dopo un crash lascia a metà la pulizia della nascita, che
// ha già salvato il conteggio del processo morto, e session.end arriva subito. Il conteggio di session.end legge la
// stessa scheda morta e usa la stessa chiave (ICH-650): le domande rimaste non si contano due volte.
test('domande perse: resume dopo un crash con la pulizia della nascita a metà e subito session.end: stessa chiave, nessuna scrittura, il conteggio resta', async ($, on) => {
  const w = lostWorld(on, [[`s:${ID}:meta`, { startedAt: NOW - 3_600_000, seenAt: DEAD, root: '/w' }], [qKey('v1'), 'a'], [qKey('v2'), 'b'], [qKey('v3'), 'c']])
  w.refuse = op => op === `delete ${qKey('v3')}`
  await $.session.start(startTerminal as never)
  await until(() => w.store.has(`ui:lost:${ID}:${DEAD}`))
  await wait(20)
  // Niente stato: la scheda morta e la domanda che la delete non ha tolto restano.
  expect([...w.store.entries()]).toEqual([[`s:${ID}:meta`, { startedAt: NOW - 3_600_000, seenAt: DEAD, root: '/w' }], [qKey('v3'), 'c'], [`ui:lost:${ID}:${DEAD}`, { n: 3 }]])
  w.refuse = () => false
  const before = w.ops.length
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(w.ops.slice(before).filter(op => op.includes('ui:lost:'))).toEqual([`get ui:lost:${ID}:${DEAD}`])
  expect([...w.store.entries()]).toEqual([[`ui:lost:${ID}:${DEAD}`, { n: 3 }]])
})

// Senza la lettura della scheda il conteggio di session.end non ha la sua chiave (ICH-650): come per una scrittura
// rifiutata, le domande restano alla ricerca delle sessioni morte.
test('domande perse: a session.end una lettura della scheda che rifiuta va in ui_error con where lost, nessuna scrittura, e le chiavi della sessione restano', async ($, on) => {
  const w = lostWorld(on)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  const before = w.ops.length
  let refused = false
  // Solo la lettura della scheda del conteggio, che viene dopo quella dell'avviso di /exit.
  w.refuse = op => !refused && op === `get s:${ID}:meta` && w.ops.slice(before).includes(`get s:${ID}:ui:exit`) && (refused = true)
  await $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  expect(refused).toBe(true)
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(lostErrorsOf(w.files, `get s:${ID}:meta: `)).toEqual([['lost', true]])
  expect(w.ops.some(op => op.startsWith('set ui:lost:'))).toBe(false)
})

// Review di ICH-264, #3: la scadenza ferma l'attesa del gestore e anche le chiamate nuove del conteggio già partito.
test('domande perse: se la scadenza di session.end arriva con il conteggio in volo, il conteggio non avvia altre chiamate allo store', async ($, on) => {
  let late = false
  const w = lostWorld(on, [], { now: () => (late ? NOW + 5000 : NOW) })
  // Lo sleep della scadenza risponde quando il test lo libera; quello dell'attesa della coda (500 ms) mai.
  let expire = () => {}
  const expired = new Promise<void>(r => (expire = r))
  on('clock.sleep', async (_, e) => (await (e.ms === 500 ? new Promise<never>(() => undefined) : expired), { value: undefined }) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  const keys = heldOp(w, 'keys')
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => keys.held)
  late = true
  expire()
  await ending
  const before = w.ops.length
  keys.release()
  await wait(30)
  expect(w.ops.slice(before)).toEqual([])
  // Domande e scheda restano alla ricerca delle sessioni morte.
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(events(w.files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 2 keys left' })
})

// Review di ICH-264, #4: la lista della sessione che raccoglie va via con le sue chiavi prima di un disegno.
test('domande perse: se la sessione che raccoglie finisce durante la cancellazione di ui:lost:, la chiave torna nello store e la sessione dopo mostra l avviso', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  const w = lostWorld(on, [['ui:lost:prima', { n: 2 }]], { id: () => id })
  const removal = heldOp(w, 'delete ui:lost:prima')
  await $.session.start(startTerminal as never)
  await until(() => removal.held)
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(2)])
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  expect(w.store.has(UI_OPEN)).toBe(false)
  removal.release()
  await until(() => w.ops.includes('set ui:lost:prima'))
  await wait(20)
  expect([...w.store.entries()]).toEqual([['ui:lost:prima', { n: 2 }]])
  expect(events(w.files).some(e => e.event === 'ui_lost')).toBe(false)
  id = B
  await $.session.start(startTerminal as never)
  await until(() => w.store.has(`s:${B}:ui:open`))
  await until(() => !w.store.has('ui:lost:prima'))
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(2)])
})

test('domande perse: se la scrittura dell avviso rifiuta, le chiavi ui:lost: restano e la raccolta dopo riprova', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [['ui:lost:prima', { n: 2 }]], { now: () => now })
  w.refuse = op => op === `set ${UI_OPEN}`
  await $.session.start(startTerminal as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, `set ${UI_OPEN}: `)).toEqual([['lost', true]])
  expect(w.store.get('ui:lost:prima')).toEqual({ n: 2 })
  expect(events(w.files).some(e => e.event === 'ui_lost')).toBe(false)
  w.refuse = () => false
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  expect([w.store.has('ui:lost:prima'), w.store.get(UI_OPEN)]).toEqual([false, [lostNotice(2)]])
})

test('domande perse: una delete di ui:lost: che rifiuta lascia la chiave, con l avviso già consegnato: ui_error, e la raccolta dopo ripete l avviso', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [['ui:lost:prima', { n: 2 }]], { now: () => now })
  w.refuse = op => op === 'delete ui:lost:prima'
  await $.session.start(startTerminal as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, 'delete ui:lost:prima: ')).toEqual([['lost', true]])
  expect([w.store.get('ui:lost:prima'), w.store.get(UI_OPEN)]).toEqual([{ n: 2 }, [lostNotice(2)]])
  w.refuse = () => false
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => !w.store.has('ui:lost:prima'))
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(2), lostNotice(2)])
})

// Seconda review di ICH-264, #2: finita la sessione che raccoglie, nessuna delete nuova; i rifiuti sulle chiavi
// ui:lost:, che non sono di una sessione, vanno nel log della sessione aperta adesso.
test('domande perse: finita la sessione che raccoglie, la raccolta non cancella la seconda chiave; un ripristino rifiutato va in ui_error nella sessione aperta', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  const w = lostWorld(on, [['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]], { id: () => id })
  const removal = heldOp(w, 'delete ui:lost:a')
  await $.session.start(startTerminal as never)
  await until(() => removal.held)
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  id = B
  await $.prompt.submit(composer as never)
  w.refuse = op => op === 'set ui:lost:a'
  removal.release()
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, 'set ui:lost:a: ')).toEqual([['lost', true]])
  expect(w.ops.includes('delete ui:lost:b')).toBe(false)
  expect(w.store.get('ui:lost:b')).toEqual({ n: 1 })
})

// Terza review di ICH-264, #1: un solo rifiuto del ripristino non perde l'avviso.
test('domande perse: un ripristino rifiutato una volta resta in memoria; la raccolta dopo lo rimette nello store e la sessione aperta mostra l avviso', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  let now = NOW
  const w = lostWorld(on, [['ui:lost:a', { n: 2 }]], { id: () => id, now: () => now })
  const removal = heldOp(w, 'delete ui:lost:a')
  await $.session.start(startTerminal as never)
  await until(() => removal.held)
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  id = B
  await $.prompt.submit(composer as never)
  w.refuse = op => op === 'set ui:lost:a'
  removal.release()
  await until(() => uiErrors(w.files).length > 0)
  expect([...w.store.keys()]).toEqual([`s:${B}:meta`])
  w.refuse = () => false
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => w.store.has(`s:${B}:ui:open`) && !w.store.has('ui:lost:a'))
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(2)])
})

// Terza review di ICH-264, #6: il rifiuto della scrittura di ui:lost: arriva dopo un /clear.
test('domande perse: un rifiuto di recordLostQuestions arrivato dopo /clear va in ui_error nel log della sessione aperta', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  const w = lostWorld(on, [['s:morta:meta', deadMeta], ['s:morta:q:1', 'a']], { id: () => id })
  const write = gate()
  let held = false
  w.hold = op => (op === `set ui:lost:morta:${DEAD}` && !held ? ((held = true), write.p) : undefined)
  await $.session.start(startTerminal as never)
  await until(() => held)
  await $.session.end({ sessionId: ID, reason: 'clear' } as never)
  id = B
  await $.prompt.submit(composer as never)
  write.refuse()
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, `set ui:lost:morta:${DEAD}: `)).toEqual([['lost', true]])
  // Le chiavi della sessione morta restano alla ricerca dopo.
  expect([w.store.has('s:morta:q:1'), w.store.has(`ui:lost:morta:${DEAD}`)]).toEqual([true, false])
})

// Quarta review di ICH-264, #1: lo sleep della scadenza risponde dopo un conteggio già finito con un rifiuto.
test('domande perse: un rifiuto del conteggio arrivato prima della scadenza va in ui_error una volta sola, anche se la pulizia passa la scadenza', async ($, on) => {
  const w = lostWorld(on)
  // Lo sleep della scadenza risponde quando il test lo libera; quello dell'attesa della coda (500 ms) mai.
  const expired = gate()
  on('clock.sleep', async (_, e) => (await (e.ms === 500 ? new Promise<never>(() => undefined) : expired.p), { value: undefined }) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.refuse = op => op === `get s:${ID}:ui:exit`
  // La pulizia resta ferma sulla prima delete, oltre la scadenza.
  const removal = heldOp(w, `delete ${qKey('a')}`)
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => removal.held)
  expired.release()
  await wait(20)
  removal.release()
  await ending
  expect(lostErrorsOf(w.files, `get s:${ID}:ui:exit: `)).toEqual([['lost', true]])
  expect(w.store.get(`ui:lost:${ID}:${NOW}`)).toEqual({ n: 1 })
})

// Terza review di ICH-264, #5: lo sleep della scadenza risponde mentre il conteggio aspetta l'orologio.
test('domande perse: se la scadenza di session.end arriva mentre il conteggio aspetta l orologio, il conteggio non avvia altre chiamate allo store', async ($, on) => {
  let late = false
  // La lettura dell'orologio subito dopo la keys del conteggio resta in volo, con un'ora di prima della scadenza.
  const sample = gate()
  let watch = false
  let armed = false
  let reading = false
  const w = lostWorld(on, [], {
    now: () => {
      if (!armed) return late ? NOW + 5000 : NOW
      armed = false
      reading = true
      return sample.p.then(() => NOW)
    },
  })
  // Lo sleep della scadenza risponde quando il test lo libera; quello dell'attesa della coda (500 ms) mai.
  const expired = gate()
  on('clock.sleep', async (_, e) => (await (e.ms === 500 ? new Promise<never>(() => undefined) : expired.p), { value: undefined }) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  w.hold = op => {
    if (watch && op === 'keys') {
      watch = false
      armed = true
    }
    return undefined
  }
  watch = true
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => reading)
  late = true
  expired.release()
  await ending
  const before = w.ops.length
  sample.release()
  await wait(30)
  expect(w.ops.slice(before)).toEqual([])
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
})

// Seconda review di ICH-264, #4: una risposta dello store arrivata dopo la scadenza, ma prima di quella dello sleep.
test('domande perse: passata la scadenza di session.end, il conteggio non avvia altre chiamate anche se lo sleep non ha ancora risposto', async ($, on) => {
  let late = false
  const w = lostWorld(on, [], { now: () => (late ? NOW + 5000 : NOW) })
  on('clock.sleep', async () => (await new Promise<never>(() => undefined)) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  const keys = heldOp(w, 'keys')
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => keys.held)
  late = true
  keys.release()
  await ending
  await wait(20)
  expect(w.ops.filter(op => op.includes('ui:exit') || op.includes('ui:lost'))).toEqual([])
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, qKey('a')])
  expect(events(w.files).find(e => e.event === 'store_error')).toMatchObject({ op: 'delete', key: `s:${ID}:*`, error: 'deadline: 2 keys left' })
})

// Seconda review di ICH-264, #6: il rifiuto di una chiamata del conteggio finita dopo la scadenza.
test('domande perse: un rifiuto del conteggio arrivato dopo la scadenza, a pulizia ancora in corso, va in ui_error prima di session_end', async ($, on) => {
  let late = false
  const w = lostWorld(on, [], { now: () => (late ? NOW + 5000 : NOW) })
  // Lo sleep della scadenza risponde quando il test lo libera; quello dell'attesa della coda (500 ms) mai.
  const expired = gate()
  on('clock.sleep', async (_, e) => (await (e.ms === 500 ? new Promise<never>(() => undefined) : expired.p), { value: undefined }) as never)
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set(qKey('a'), saveQuestion())
  // La keys del conteggio e quella della pulizia restano in volo.
  const held = [gate(), gate()]
  let reads = 0
  w.hold = op => (op === 'keys' ? held[reads++]?.p : undefined)
  const ending = $.session.end({ sessionId: ID, reason: 'prompt_input_exit' } as never)
  await until(() => reads === 1)
  late = true
  expired.release()
  await until(() => reads === 2)
  held[0]?.refuse()
  await wait(20)
  held[1]?.release()
  await ending
  expect(lostErrorsOf(w.files, `keys s:${ID}:q:*: `)).toEqual([['lost', true]])
  expect(events(w.files).map(e => e.event).slice(-3)).toEqual(['store_error', 'ui_error', 'session_end'])
})

// Seconda review di ICH-264, #5: la raccolta di session.start non salta insieme alla ricerca.
test('domande perse: a session.start la raccolta parte anche se l orologio della ricerca rifiuta', async ($, on) => {
  let broken = false
  const w = lostWorld(on, [], {
    now: () => {
      if (broken) throw new Error('orologio fermo')
      return NOW
    },
  })
  await $.session.start(startTerminal as never)
  await settled(w)
  w.store.set('ui:lost:prima', { n: 2 })
  broken = true
  await $.session.start(startTerminal as never)
  await until(() => w.store.has(UI_OPEN) && !w.store.has('ui:lost:prima'))
  broken = false
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(2)])
})

test('domande perse: session.start con la ricerca di un altra sessione ancora in volo raccoglie quando quella finisce', async ($, on) => {
  const B = 'bbbbbbbb22222222'
  let id = ID
  const w = lostWorld(on, [['s:morta:meta', deadMeta], ['s:morta:q:1', 'a']], { id: () => id })
  const removal = heldOp(w, 'delete s:morta:q:1')
  await $.session.start(startTerminal as never)
  await until(() => removal.held)
  id = B
  await $.session.start(startTerminal as never)
  removal.release()
  await until(() => w.store.has(`s:${B}:ui:open`))
  expect(w.store.get(`s:${B}:ui:open`)).toEqual([lostNotice(1)])
  expect(w.store.has(`ui:lost:morta:${DEAD}`)).toBe(false)
})

// Review di ICH-264, #1: la pulizia scrive il conteggio prima di cancellare le chiavi della sessione morta.
test('domande perse: recordLostQuestions con la set che rifiuta va in ui_error con where lost e lascia le chiavi della sessione morta; la ricerca dopo riprova e l avviso compare', async ($, on) => {
  let now = NOW
  const w = lostWorld(on, [['s:morta:meta', deadMeta], ['s:morta:q:1', 'a']], { now: () => now })
  w.refuse = op => op === `set ui:lost:morta:${DEAD}`
  await $.session.start(startTerminal as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, `set ui:lost:morta:${DEAD}: `)).toEqual([['lost', true]])
  expect([...w.store.keys()]).toEqual(['s:morta:meta', 's:morta:q:1', `s:${ID}:meta`])
  expect(w.ops.some(op => op.startsWith('delete s:morta'))).toBe(false)
  w.refuse = () => false
  now += 60_000
  await $.prompt.submit(composer as never)
  await until(() => events(w.files).some(e => e.event === 'ui_lost'))
  expect([...w.store.keys()]).toEqual([`s:${ID}:meta`, UI_OPEN])
  expect(w.store.get(UI_OPEN)).toEqual([lostNotice(1)])
  // Prima la scrittura del conteggio, poi le delete della sessione morta.
  expect(w.ops.lastIndexOf(`set ui:lost:morta:${DEAD}`)).toBeLessThan(w.ops.indexOf('delete s:morta:q:1'))
})

test('fascia: «Chiudi» con la delete di ui:open che rifiuta svuota lo stesso la fascia e scrive ui_error con where lost', async ($, on) => {
  const w = lostWorld(on, [LIVE_META, [UI_OPEN, [lostNotice(1)]]])
  await $.session.start(startTerminal as never)
  await settled(w)
  w.refuse = op => op === `delete ${UI_OPEN}`
  const ui = await $.ui.mount(questionsBand())
  expect(await noticeRows(ui)).toEqual([lostNotice(1), CLOSE])
  await ui.press({ key: 'fc-close' })
  await until(() => uiErrors(w.files).length > 0)
  expect(lostErrorsOf(w.files, `delete ${UI_OPEN}: `)).toEqual([['lost', true]])
  expect(events(w.files).some(e => e.event === 'store_error')).toBe(false)
  expect(await noticeRows(ui)).toEqual([])
  await ui.unmount()
})

// Inspector (spec/ui/spec.md §12): il pannello hindsight-debug con gli eventi del log della sessione.
const DEBUG_PANE = 'hindsight-debug'
// ui.open dell'Inspector: mai focus né closeOnEscape, dal comando e da sola.
const DEBUG_OPEN = { id: DEBUG_PANE, title: 'Hindsight · debug' }
const DEBUG_CLOSED_KEY = `s:${RETAIN_ID}:ui:debug-closed`
const debugPane = (surface: (typeof SURFACES)[number] = 'terminal') => ({ plugin: 'hindsight-mod', surface, component: 'Pane', requestId: DEBUG_PANE, props: PANE_PROPS as never }) as const
const runDebug = ($: Engine) => runCommand($, 'hindsight-debug')
const NO_EVENTS = ['Hindsight', 'Nessun evento in questa sessione.']
type Ui = { drawn: () => Promise<unknown> }
const drawnOf = async (ui: Ui) => ((await ui.drawn()) as Exclude<Drawn, string>).children ?? []
// Le righe dall'alto: il testo dei Text, e per un Code il suo source.
const debugRows = async (ui: Ui) => (await drawnOf(ui)).map(el => (typeof el !== 'string' && el.type === 'Code' ? String(el.props?.source) : shown(el)))
// I soli nomi degli eventi, dal più recente.
const debugNames = async (ui: Ui) => (await debugRows(ui)).slice(1).filter(r => /^\d\d:\d\d:\d\d /.test(r)).map(r => r.slice(9))
// questionsWorld senza domande e senza pannelli aperti: niente ferma l'apertura da sola.
function debugWorld(on: On, o: Parameters<typeof questionsWorld>[2] = {}) {
  fakePanes(on, () => undefined)
  return questionsWorld(on, {}, o)
}
// Un prompt sotto recall_min_prompt_chars: l'evento recall_skip, senza rete.
const SHORT = { recall_mode: 'shadow', recall_banks: 'core' }
const LONG_PROMPT = { ...composer, text: 'come funziona il recall? password: abcdefgh \x7f\x9b fine' }

for (const surface of SURFACES)
  test(`/hindsight-debug su ${surface}: apre il pannello senza focus; un evento shadow nuovo compare in cima, redatto, con i campi in un Code json`, { options: { ...SHORT, ...RETAIN_KEYS, anthropic_api_key: 'sk-ant-prova-segreta' } }, async ($, on) => {
    const w = questionsWorld(on, {}, { surfaces: [surface] })
    expect(await runDebug($)).toEqual({ text: 'debug aperto.', isTextDisplayOnly: true })
    expect(w.opened).toEqual([DEBUG_OPEN])
    const ui = await $.ui.mount(debugPane(surface))
    expect(await debugRows(ui)).toEqual(NO_EVENTS)

    await $.prompt.submit(composer as never)
    await until(() => recallLog(w.files).length > 0)
    expect(await debugNames(ui)).toEqual(['recall_skip', 'bank', 'config', 'session_start'])
    expect((await debugRows(ui)).slice(0, 3)).toEqual(['Hindsight', '08:00:00 recall_skip', '{\n  "reason": "prompt_too_short",\n  "prompt_len": 4\n}'])
    const [title, first, code] = (await drawnOf(ui)) as { type: string; props?: Record<string, unknown> }[]
    expect([title?.props?.bold, first?.props?.bold, code?.type, code?.props?.language]).toEqual([true, true, 'Code', 'json'])

    // I caratteri di controllo del prompt non fanno rifiutare il disegno.
    await $.prompt.submit(LONG_PROMPT as never)
    await until(() => recallLog(w.files).length > 1)
    const [, name, source] = await debugRows(ui)
    expect(name).toBe('08:00:00 recall_error')
    expect(source).toContain('[REDACTED]')
    expect(source).toContain('\\u007f\\u009b fine')
    const all = JSON.stringify(await ui.drawn())
    for (const secret of ['abcdefgh', 'sk-prova', 'ts-prova', 'sk-ant-prova-segreta']) expect(all.includes(secret)).toBe(false)
    expect((await debugRows(ui)).some(r => r.includes('"openai_api_key": "set"'))).toBe(true)
    expect(w.opened).toEqual([DEBUG_OPEN])
    await ui.unmount()
  })

test('Inspector con debug_log_enabled a false: gli eventi compaiono nel pannello e nessun file del log', { options: { ...SHORT, debug_log_enabled: false } }, async ($, on) => {
  const w = questionsWorld(on)
  const ui = await $.ui.mount(debugPane())
  await $.prompt.submit(composer as never)
  for (let i = 0; i < 50 && (await debugNames(ui)).length < 4; i++) await wait(10)
  expect(await debugNames(ui)).toEqual(['recall_skip', 'bank', 'config', 'session_start'])
  expect([...w.files.keys()]).toEqual([])
  await ui.unmount()
})

test('Inspector dopo /clear: vuoto appena cambia l id, poi solo gli eventi della sessione nuova', { options: SHORT }, async ($, on) => {
  let id = RETAIN_ID
  const w = questionsWorld(on, {}, { id: () => id })
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 0)
  id = 'bbbbbbbb22222222'
  const ui = await $.ui.mount(debugPane())
  expect(await debugRows(ui)).toEqual(NO_EVENTS)
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 1)
  expect(await debugNames(ui)).toEqual(['recall_skip', 'bank', 'config', 'session_start'])
  expect((await debugRows(ui)).some(r => r.includes(RETAIN_ID))).toBe(false)
  await $.session.end({ sessionId: id, reason: 'clear' } as never)
  expect(await debugRows(ui)).toEqual(NO_EVENTS)
  await ui.unmount()
})

test('/hindsight-debug senza superfici: nessun pannello; con debug_panel auto la mod non apre e non scrive nello store', { options: { ...SHORT, debug_panel: 'auto' } }, async ($, on) => {
  const w = debugWorld(on, { surfaces: [] })
  expect(await runDebug($)).toEqual({ text: 'nessuna interfaccia in questa sessione.', isTextDisplayOnly: true })
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 0)
  await wait(30)
  expect(w.opened).toEqual([])
  expect([...w.store.keys()]).toEqual([])
  expect(uiErrors(w.files)).toEqual([])
})

test('/hindsight-debug con ui.open che rifiuta: ui_error con where open, e il comando passa sotto', async ($, on) => {
  const w = questionsWorld(on, {}, { refuseOpen: true })
  on('command.run', () => ({ text: 'sotto' }) as never)
  await $.session.start(startTerminal as never)
  expect(await runDebug($)).toEqual({ text: 'sotto' })
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'open' }])
})

test('Inspector con un disegno che fallisce: il disegno di sotto e ui_error con where render', async ($, on) => {
  let broken = false
  const w = questionsWorld(on, {}, { id: () => {
    if (broken) throw new Error('id rifiutato')
    return RETAIN_ID
  } })
  await $.session.start(startTerminal as never)
  broken = true
  const ui = await $.ui.mount(debugPane())
  expect(JSON.stringify(await ui.drawn())).toContain('sotto')
  await until(() => uiErrors(w.files).length > 0)
  await wait(50)
  // Un solo errore: l'evento dell'errore non chiede un altro disegno.
  expect(uiErrors(w.files)).toMatchObject([{ where: 'render' }])
  await ui.unmount()
})

// Con lo store che rifiuta ogni disegno della fascia e delle domande scrive un errore: con l'Inspector aperto l'errore non
// deve chiedere un altro disegno. Il kit fa il ridisegno chiesto alla lettura dopo, quindi le letture sono i giri.
test('Inspector aperto e store che rifiuta le domande: gli errori dei disegni non girano all infinito', { options: SHORT }, async ($, on) => {
  const r = refusing(qKey('a'))
  const w = questionsWorld(on, { a: saveQuestion() }, { reading: r.reading })
  fakePanes(on, () => undefined)
  await $.session.start(startTerminal as never)
  const mounted = [await $.ui.mount(debugPane()), await $.ui.mount(questionsPane()), await $.ui.mount(questionsBand())]
  const turns = async () => {
    for (let i = 0; i < 10; i++) {
      for (const ui of mounted) await ui.drawn()
      await wait(5)
    }
    return retainEvents(w.files).length
  }
  r.broken = true
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 0)
  const errors = await turns()
  expect(errors).toBeGreaterThan(0)
  expect(await turns()).toBe(errors)
  for (const ui of mounted) await ui.unmount()
})

const AUTO = { ...SHORT, debug_panel: 'auto' }
for (const [name, options, act] of [
  ['recall', AUTO, ($: Engine) => $.prompt.submit(composer as never)],
  ['retain', { debug_panel: 'auto', retain_mode: 'shadow', ...RETAIN_KEYS }, ($: Engine) => $.turn.complete(TURN as never)],
  ['failcheck', { debug_panel: 'auto', failcheck_mode: 'shadow' }, ($: Engine) => $.prompt.submit(composer as never)],
] as const)
  test(`debug_panel auto: il primo evento di ${name} apre l Inspector una volta, senza focus; session_start, config e bank no`, { options }, async ($, on) => {
    const w = debugWorld(on)
    await $.session.start(startTerminal as never)
    await wait(30)
    expect(events(w.files).map(e => e.event)).toEqual(['session_start', 'config', 'bank'])
    expect(w.opened).toEqual([])
    await act($)
    await until(() => w.opened.length > 0)
    expect(w.opened).toEqual([DEBUG_OPEN])
    await act($)
    await wait(50)
    expect(w.opened).toEqual([DEBUG_OPEN])
    expect(uiErrors(w.files)).toEqual([])
  })

test('debug_panel auto dal file del progetto; con command (default) la mod non apre l Inspector da sola', { options: SHORT }, async ($, on) => {
  const w = debugWorld(on)
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 0)
  await wait(30)
  expect(w.opened).toEqual([])
  w.files.set('/w/hindsight-mod.json', '{"debug_panel":"auto"}')
  await $.prompt.submit(composer as never)
  await until(() => w.opened.length > 0)
  expect(w.opened).toEqual([DEBUG_OPEN])
})

test('debug_panel auto con hindsight-domande aperto, anche non collocato: l Inspector non si apre; si apre all evento dopo la sua chiusura; il comando lo apre lo stesso', { options: AUTO }, async ($, on) => {
  const w = questionsWorld(on)
  let questions: boolean | undefined = true
  fakePanes(on, () => questions)
  for (const placed of [true, false]) {
    questions = placed
    await $.prompt.submit(composer as never)
    await wait(40)
    expect(w.opened).toEqual([])
  }
  expect(await runDebug($)).toEqual({ text: 'debug aperto.', isTextDisplayOnly: true })
  expect(w.opened).toEqual([DEBUG_OPEN])
  questions = undefined
  await $.prompt.submit(composer as never)
  await until(() => w.opened.length > 1)
  expect(w.opened).toEqual([DEBUG_OPEN, DEBUG_OPEN])
  expect(uiErrors(w.files)).toEqual([])
})

// La chiusura della persona scrive la chiave: il $ del kit non ha ui.close, quindi qui la chiave c'è già, come dopo un
// reload. La scrittura si prova dal vivo.
test('debug_panel auto dopo una chiusura della persona: la mod non apre l Inspector, il comando sì, e a fine sessione la chiave sparisce', { options: AUTO }, async ($, on) => {
  const w = debugWorld(on)
  alive(w.store)
  w.store.set(DEBUG_CLOSED_KEY, true)
  await $.prompt.submit(composer as never)
  await until(() => w.ops.includes(`get ${DEBUG_CLOSED_KEY}`))
  await $.prompt.submit(composer as never)
  await wait(40)
  expect(w.opened).toEqual([])
  expect(await runDebug($)).toEqual({ text: 'debug aperto.', isTextDisplayOnly: true })
  expect(w.opened).toEqual([DEBUG_OPEN])
  await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  expect([...w.store.keys()]).toEqual([])
})

test('debug_panel auto con l Inspector già disegnato (aperto dal comando, o rimasto dopo un reload): la mod non lo apre di nuovo', { options: AUTO }, async ($, on) => {
  const w = debugWorld(on)
  const ui = await $.ui.mount(debugPane())
  await $.prompt.submit(composer as never)
  await until(() => recallLog(w.files).length > 0)
  await wait(40)
  expect(w.opened).toEqual([])
  await ui.unmount()
})

test('debug_panel auto con ui.open che rifiuta: ui_error con where open, e l evento dopo riprova', { options: AUTO }, async ($, on) => {
  const w = debugWorld(on, { refuseOpen: true })
  await $.prompt.submit(composer as never)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'open' }])
  w.refuseOpen = false
  await $.prompt.submit(composer as never)
  await until(() => w.opened.length > 1)
  expect(w.opened).toEqual([DEBUG_OPEN, DEBUG_OPEN])
  await wait(20)
  expect(uiErrors(w.files).length).toBe(1)
})

// Un'apertura durante prompt.submit vale come chiesta dalla persona, e lì vive la domanda del recall.
test('debug_panel auto con la domanda del recall: l Inspector si apre solo dopo la risposta e la fine del prompt', { options: { ...LIVE_MEDIUM, debug_panel: 'auto' } }, async ($, on) => {
  // Quanti prompt sono arrivati a next(e), a ogni ui.open.
  const passed: number[] = []
  const w: ReturnType<typeof mediumWorld> = mediumWorld(on, { atOpen: () => void passed.push(w.seen.length) })
  fakePanes(on, () => undefined)
  const submitted = $.prompt.submit(recallPrompt as never)
  await until(() => w.opened.length > 0)
  await wait(60)
  expect(w.opened.map(e => (e as { id: string }).id)).toEqual([RECALL_PANE])
  const ui = await $.ui.mount(recallPane)
  await ui.press({ key: 'recall-yes' })
  await submitted
  await ui.unmount()
  await until(() => w.opened.length > 1)
  expect(w.opened.slice(1)).toEqual([DEBUG_OPEN])
  expect(passed).toEqual([0, 1])
  expect(w.seen).toEqual([{ ...recallPrompt, context: ['preesistente', RECALL_BLOCK] }])
})

test('debug_panel auto con un prompt nuovo che parte durante i controlli: l Inspector aspetta la fine anche di quello', { options: { recall_mode: 'live', recall_banks: 'core', recall_result_filter_enabled: false, debug_panel: 'auto' } }, async ($, on) => {
  const panes = gate()
  const server = gate()
  const w = questionsWorld(on, {}, { hold: () => server.p })
  let asked = 0
  on('ui.panes', async () => {
    asked++
    await panes.p
    return { value: [] } as never
  })
  await $.prompt.submit(composer as never)
  await until(() => asked > 0)
  const second = $.prompt.submit(LONG_PROMPT as never)
  await until(() => w.fetched.length > 0)
  panes.release()
  await wait(40)
  expect(w.opened).toEqual([])
  server.release()
  await second
  await until(() => w.opened.length > 0)
  expect(w.opened).toEqual([DEBUG_OPEN])
})

// La riga dell'errore passa dalla coda degli eventi, qui ferma su un prompt che aspetta l'id della sessione, quindi arriva
// dopo la fine della risposta. Il kit fa il ridisegno chiesto alla lettura dopo: quella prima di line.release consuma i
// ridisegni già chiesti.
test('Inspector aperto e store che rifiuta la risposta: il suo errore compare senza aspettare un altro evento', async ($, on) => {
  // take: la lettura con cui la risposta toglie la domanda; line: la lettura dell'id del prompt. Solo la prima, da armed.
  const held = () => ({ ...gate(), armed: false, held: false })
  const take = held()
  const line = held()
  const stop = (g: ReturnType<typeof held>) => {
    if (!g.armed || g.held) return
    g.held = true
    return g.p
  }
  const w = questionsWorld(on, { a: saveQuestion() }, {
    reading: key => (key === qKey('a') ? stop(take) : undefined),
    id: async () => (await stop(line), RETAIN_ID),
    deleting: () => {
      throw new Error('delete rifiutata')
    },
  })
  fakePanes(on, () => undefined)
  await $.session.start(startTerminal as never)
  const debug = await $.ui.mount(debugPane())
  const ui = await $.ui.mount(questionsPane())
  take.armed = true
  const pressed = ui.press(YES)
  await until(() => take.held)
  line.armed = true
  const submitted = $.prompt.submit(composer as never)
  await until(() => line.held)
  take.release()
  await until(() => w.ops.includes(`delete ${qKey('a')}`))
  await wait(30)
  expect(await debugNames(debug)).toEqual(['bank', 'config'])
  line.release()
  await Promise.all([pressed, submitted])
  await until(() => retainEvents(w.files).length > 0)
  await wait(30)
  expect(await debugNames(debug)).toEqual(['retain_error', 'bank', 'config'])
  await ui.unmount()
  await debug.unmount()
})

// Pannello delle impostazioni (spec/ui/spec.md §13; ICH-266). $.config.list() finto: le righe che dà rows a ogni chiamata.
const SETTINGS_PANE = 'hindsight-impostazioni'
const SETTINGS_OPEN = { id: SETTINGS_PANE, title: 'Hindsight · impostazioni', focus: true }
const TAB_KEY = `s:${RETAIN_ID}:ui:tab`
const settingsPane = (surface: (typeof SURFACES)[number] = 'terminal') => ({ plugin: 'hindsight-mod', surface, component: 'Pane', requestId: SETTINGS_PANE, props: PANE_PROPS as never }) as const
const configRow = (key: string, kind: string, value: unknown, more: Record<string, unknown> = {}) => ({ key: `hindsight-mod.${key}`, label: `Label di ${key}`, description: `Descrizione di ${key}.`, kind, value, provider: { plugin: 'hindsight-mod@inline', tier: 'user' }, isLocked: false, ...more })
const CONFIG_ROWS = [
  { ...configRow('', 'boolean', true), key: 'autoCompact' },
  configRow('recall_mode', 'choice', 'shadow'),
  configRow('retain_mode', 'choice', 'live'),
  configRow('recall_types', 'text', 'observation,world'),
  configRow('recall_max_results', 'number', 3),
  configRow('recall_include_entities', 'boolean', false),
]
const fakeConfig = (on: On, rows: () => unknown = () => CONFIG_ROWS) => on('config.list', async () => ({ value: await rows() }) as never)
const settingsWorld = (on: On, o: Parameters<typeof questionsWorld>[2] = {}, rows?: () => unknown) => {
  fakeConfig(on, rows)
  return questionsWorld(on, {}, o)
}
const TAB_LABELS = ['Funzioni', 'Consenso', 'Recall', 'Retain', 'Knowledge page e failcheck', 'Server e bank', 'Log e debug', 'Chiavi API']
const tabKeyOf = (tab: string) => ({ key: `tab-${tab}` })
const tabsOf = async (ui: Parameters<typeof buttonsOf>[0]) => (await buttonsOf(ui)).map(([, label]) => label)
const marked = (tab: string, labels = TAB_LABELS) => labels.map(t => (t === tab ? `▸ ${t}` : t))
// Le righe sotto le schede.
const settingRows = async (ui: Ui) => (await paneRows(ui)).slice(2)
const FUNZIONI = ['Label di recall_mode', 'shadow', 'Descrizione di recall_mode.', 'Label di retain_mode', 'live', 'Descrizione di retain_mode.']

for (const surface of SURFACES)
  test(`/hindsight-impostazioni su ${surface}: apre il pannello con il focus su Funzioni; un clic mostra la scheda e la salva in ui:tab`, async ($, on) => {
    const w = settingsWorld(on, { surfaces: [surface] })
    await $.session.start(startTerminal as never)
    expect(await runCommand($, 'hindsight-impostazioni')).toEqual({ text: 'impostazioni aperte.', isTextDisplayOnly: true })
    expect(w.opened).toEqual([SETTINGS_OPEN])
    const ui = await $.ui.mount(settingsPane(surface))
    expect(await tabsOf(ui)).toEqual(marked('Funzioni'))
    expect(await settingRows(ui)).toEqual(FUNZIONI)
    const [title, bar] = (await drawnOf(ui)) as { type: string; props?: Record<string, unknown> }[]
    expect(title).toMatchObject({ type: 'Text', props: { bold: true }, children: ['Hindsight'] })
    expect(bar).toMatchObject({ type: 'Box', props: { flexDirection: 'row', flexWrap: 'wrap', width: PANE_PROPS.bodyColumns } })
    expect(await ui.find(tabKeyOf('Funzioni'))).toMatchObject({ children: [{ type: 'Text', props: { bold: true }, children: ['▸ Funzioni'] }] })

    await ui.press(tabKeyOf('Recall'))
    expect(await tabsOf(ui)).toEqual(marked('Recall'))
    const hint = surface === 'mobile' ? ['Cambiala dal terminale o in /config.'] : []
    expect(await settingRows(ui)).toEqual([
      'Label di recall_max_results', '3', 'Descrizione di recall_max_results.', ...hint,
      'Label di recall_types', 'observation, world', 'Descrizione di recall_types.', ...hint,
      'Label di recall_include_entities', 'no', 'Descrizione di recall_include_entities.',
    ])
    const texts = (await ui.findAll({ type: 'Text' })) as { props: Record<string, unknown>; children?: unknown[] }[]
    const propsOf = (text: string) => texts.filter(t => (t.children ?? []).join('') === text).map(t => t.props)
    expect(propsOf('Label di recall_types').some(p => p.bold === true)).toBe(true)
    expect(propsOf('Descrizione di recall_types.').some(p => p.dimColor === true)).toBe(true)
    // La description si taglia a una riga, il valore va a capo.
    const wrapOf = async (text: string) => ((await drawnOf(ui)) as { props?: Record<string, unknown> }[]).find(el => shown(el as Drawn) === text)?.props?.wrap
    expect([await wrapOf('Descrizione di recall_types.'), await wrapOf('observation, world')]).toEqual(['truncate-end', 'wrap'])
    await until(() => w.store.has(TAB_KEY))
    expect(w.store.get(TAB_KEY)).toBe('Recall')
    expect(uiErrors(w.files)).toEqual([])

    await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
    expect([...w.store.keys()]).toEqual([])
    await ui.unmount()
  })

const SECRET_KEYS = { openai_api_key: 'sk-vera-1', typesafe_api_key: '', anthropic_api_key: 'sk-vera-2', voyage_api_key: '  ' }
for (const surface of SURFACES)
  test(`chiavi segrete su ${surface}: impostata o vuota, nessun campo, e il valore non sta né nel pannello né nel log, anche se $.config.list() le dà come righe text`, { options: SECRET_KEYS }, async ($, on) => {
    const secrets = Object.keys(SECRET_KEYS).map(k => configRow(k, 'text', `sk-riga-${k}`))
    const w = settingsWorld(on, { surfaces: [surface] }, () => [...CONFIG_ROWS, ...secrets])
    w.files.set('/w/hindsight-mod.json', '{"openai_api_key":"sk-file"}')
    alive(w.store)
    w.store.set(TAB_KEY, 'Chiavi API')
    await $.session.start(startTerminal as never)
    const ui = await $.ui.mount(settingsPane(surface))
    const rows = await settingRows(ui)
    expect(rows.filter((_, i) => i % 4 === 0)).toEqual(['Chiave API di OpenAI', 'Chiave API di TypeSafe', 'Chiave API di Anthropic', 'Chiave API di Voyage'])
    expect(rows.filter((_, i) => i % 4 === 1)).toEqual(['impostata', 'vuota', 'impostata', 'vuota'])
    expect(rows.filter((_, i) => i % 4 === 3)).toEqual(Array(4).fill('Cambiala dal terminale: claude plugin configure hindsight-mod@inline --values-stdin'))
    expect(await ui.findAll({ type: 'Input' })).toEqual([])
    let all = ''
    for (const tab of TAB_LABELS) {
      await ui.press(tabKeyOf(tab))
      all += JSON.stringify(await ui.drawn())
    }
    await until(() => w.store.get(TAB_KEY) === 'Chiavi API')
    await $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
    for (const text of [all, ...[...w.files].filter(([p]) => p.endsWith('.jsonl')).map(([, t]) => t)]) expect(text).not.toMatch(/sk-(vera|riga|file)/)
    await ui.unmount()
  })

test('dopo un reload, prima di ogni evento, il pannello è sulla scheda salvata con la nota del file del progetto; il primo clic apre la sessione e salva', async ($, on) => {
  const w = settingsWorld(on)
  alive(w.store)
  w.store.set(TAB_KEY, 'Recall')
  w.files.set('/w/hindsight-mod.json', '{"recall_max_results":7,"retain_mode":"shadow","recall_mode":"live"}')
  const ui = await $.ui.mount(settingsPane())
  expect(await tabsOf(ui)).toEqual(marked('Recall'))
  expect((await settingRows(ui)).slice(0, 4)).toEqual(['Label di recall_max_results', '3', 'Descrizione di recall_max_results.', 'Il file del progetto la porta a 7.'])
  await ui.press(tabKeyOf('Funzioni'))
  // recall_mode non sale: solo retain_mode cambia.
  expect(await settingRows(ui)).toEqual([...FUNZIONI, 'Il file del progetto la porta a shadow.'])
  await until(() => w.store.get(TAB_KEY) === 'Funzioni')
  expect(events(w.files).map(e => e.event)).not.toContain('session_start')
  await ui.unmount()
})

test('il file del progetto cambia a pannello aperto: la nota compare al prompt dopo, senza un clic', async ($, on) => {
  const w = settingsWorld(on)
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(settingsPane())
  expect(await settingRows(ui)).toEqual(FUNZIONI)
  w.files.set('/w/hindsight-mod.json', '{"retain_mode":"off"}')
  // Finché la mod non rilegge il file il valore usato è quello di prima.
  expect(await settingRows(ui)).toEqual(FUNZIONI)
  await $.prompt.submit(composer as never)
  expect(await settingRows(ui)).toEqual([...FUNZIONI, 'Il file del progetto la porta a off.'])
  await ui.unmount()
})

// Lo stesso cambio quando l'evento dopo apre la sessione nella mod (start) invece di trovarla aperta (ensure).
for (const [when, before, event] of [
  ['un reload e il primo prompt', async (_: Engine, store: Map<string, unknown>) => alive(store), ($: Engine) => $.prompt.submit(composer as never)],
  ['l avvio e session.start', async () => {}, ($: Engine) => $.session.start(startTerminal as never)],
  ['/clear e il primo prompt', async ($: Engine) => {
    await $.session.start(startTerminal as never)
    await $.session.end({ sessionId: RETAIN_ID, reason: 'clear' } as never)
    return 'bbbbbbbb22222222'
  }, ($: Engine) => $.prompt.submit(composer as never)],
] as const)
  test(`il file del progetto cambia a pannello aperto fra ${when}: la nota compare senza un clic`, async ($, on) => {
    let id = RETAIN_ID
    const w = settingsWorld(on, { id: () => id })
    id = (await before($, w.store)) ?? id
    const ui = await $.ui.mount(settingsPane())
    expect(await settingRows(ui)).toEqual(FUNZIONI)
    w.files.set('/w/hindsight-mod.json', '{"retain_mode":"off"}')
    await event($)
    expect(await settingRows(ui)).toEqual([...FUNZIONI, 'Il file del progetto la porta a off.'])
    await ui.unmount()
  })

test('riga bloccata, valore non valido, riga sconosciuta in Altre e caratteri di controllo da /config e dal file del progetto: il pannello si disegna', async ($, on) => {
  const w = settingsWorld(on, {}, () => [
    configRow('retain_mode', 'choice', 'live', { isLocked: true }),
    configRow('recall_max_results', 'number', 0),
    configRow('recall_tags', 'text', 'a\x00\x1b[2Jb'),
    configRow('nuova', 'text', 'x\x9by'),
  ])
  w.files.set('/w/hindsight-mod.json', JSON.stringify({ recall_tags: ['c\x1b\x07d', 'e\x85f'] }))
  const ui = await $.ui.mount(settingsPane())
  expect(await tabsOf(ui)).toEqual(marked('Funzioni', [...TAB_LABELS, 'Altre']))
  expect(await settingRows(ui)).toEqual(['Label di retain_mode', 'live', 'Descrizione di retain_mode.', 'Bloccata dalle impostazioni gestite.'])
  await ui.press(tabKeyOf('Recall'))
  expect(await settingRows(ui)).toEqual([
    'Label di recall_max_results', '0', 'Descrizione di recall_max_results.', 'Valore non valido: la mod usa 3.',
    'Label di recall_tags', 'a [2Jb', 'Descrizione di recall_tags.', 'Il file del progetto la porta a c d, e f.',
  ])
  await ui.press(tabKeyOf('Altre'))
  expect(await settingRows(ui)).toEqual(['Label di nuova', 'x y', 'Descrizione di nuova.'])
  await until(() => w.store.get(TAB_KEY) === 'Altre')
  await ui.unmount()
})

test('/hindsight-impostazioni senza superfici: nessun pannello e niente nello store', async ($, on) => {
  const w = settingsWorld(on, { surfaces: [] })
  expect(await runCommand($, 'hindsight-impostazioni')).toEqual({ text: 'nessuna interfaccia in questa sessione.', isTextDisplayOnly: true })
  expect(w.opened).toEqual([])
  expect([...w.store.keys()]).toEqual([])
})

test('/hindsight-impostazioni con ui.open che rifiuta: ui_error con where open, e il comando passa sotto', async ($, on) => {
  const w = settingsWorld(on, { refuseOpen: true })
  on('command.run', () => ({ text: 'sotto' }) as never)
  await $.session.start(startTerminal as never)
  expect(await runCommand($, 'hindsight-impostazioni')).toEqual({ text: 'sotto' })
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'open' }])
})

test('$.config.list() che rifiuta: il disegno di sotto e ui_error con where render, senza un giro infinito con l Inspector aperto', async ($, on) => {
  const w = settingsWorld(on, {}, () => {
    throw new Error('rifiutato')
  })
  await $.session.start(startTerminal as never)
  const debug = await $.ui.mount(debugPane())
  const ui = await $.ui.mount(settingsPane())
  const turns = async () => {
    for (let i = 0; i < 10; i++) {
      expect(JSON.stringify(await ui.drawn())).toContain('sotto')
      await debug.drawn()
      await wait(5)
    }
    return uiErrors(w.files)
  }
  const first = await turns()
  expect(first.length).toBeGreaterThan(0)
  expect(first.every(e => e.where === 'render')).toBe(true)
  expect((await turns()).length).toBe(first.length)
  await ui.unmount()
  await debug.unmount()
})

test('lo store rifiuta la scheda: in lettura si apre Funzioni con ui_error render; in scrittura il clic vale lo stesso, con ui_error press', async ($, on) => {
  const r = refusing(TAB_KEY)
  const w = settingsWorld(on, { reading: r.reading, refuse: key => key === TAB_KEY })
  await $.session.start(startTerminal as never)
  r.broken = true
  const ui = await $.ui.mount(settingsPane())
  expect(await settingRows(ui)).toEqual(FUNZIONI)
  await until(() => uiErrors(w.files).length > 0)
  expect(uiErrors(w.files)).toMatchObject([{ where: 'render' }])
  await ui.press(tabKeyOf('Consenso'))
  await until(() => uiErrors(w.files).some(e => e.where === 'press'))
  expect(uiErrors(w.files).filter(e => e.where === 'press')).toMatchObject([{ error: expect.stringContaining(`set ${TAB_KEY}: `) }])
  expect(await tabsOf(ui)).toEqual(marked('Consenso'))
  expect(w.store.has(TAB_KEY)).toBe(false)
  await ui.unmount()
})

test('un disegno partito prima di un clic e finito dopo mostra la scheda del clic', async ($, on) => {
  const slow = gate()
  let calls = 0
  settingsWorld(on, {}, async () => {
    if (++calls === 1) await slow.p
    return CONFIG_ROWS
  })
  await $.session.start(startTerminal as never)
  const late = $.ui.mount(settingsPane('desktop'))
  await until(() => calls === 1)
  const ui = await $.ui.mount(settingsPane())
  await ui.press(tabKeyOf('Recall'))
  slow.release()
  const old = await late
  expect(await tabsOf(old)).toEqual(marked('Recall'))
  await ui.unmount()
  await old.unmount()
})

test('un clic su un disegno della sessione lasciata da /clear non scrive nella sessione nuova, che parte da Funzioni', async ($, on) => {
  let id = RETAIN_ID
  const w = settingsWorld(on, { id: () => id })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(settingsPane())
  await ui.press(tabKeyOf('Recall'))
  await until(() => w.store.has(TAB_KEY))
  id = 'bbbbbbbb22222222'
  await ui.press(tabKeyOf('Retain'))
  await wait(40)
  expect([...w.store.entries()].filter(([k]) => k.endsWith(':ui:tab'))).toEqual([[TAB_KEY, 'Recall']])
  expect(await tabsOf(ui)).toEqual(marked('Funzioni'))
  await ui.unmount()
})

// Il prompt aspetta l'id della sessione e tiene ferma la coda: session.end non la aspetta, e il clic arriva prima che la mod
// abbia chiuso la sessione.
test('un clic arrivato dietro un session.end fermo in coda non riapre la sessione chiusa e non lascia chiavi', async ($, on) => {
  const line = gate()
  let armed = false
  const w = settingsWorld(on, { id: async () => {
    if (armed) {
      armed = false
      await line.p
    }
    return RETAIN_ID
  } })
  await $.session.start(startTerminal as never)
  const ui = await $.ui.mount(settingsPane())
  armed = true
  const submitted = $.prompt.submit(composer as never)
  await until(() => !armed)
  const ended = $.session.end({ sessionId: RETAIN_ID, reason: 'exit' } as never)
  await wait(20)
  await ui.press(tabKeyOf('Recall'))
  line.release()
  await Promise.all([submitted, ended])
  await wait(60)
  expect([...w.store.keys()]).toEqual([])
  expect(events(w.files).map(e => e.event).filter(e => e === 'session_start').length).toBe(1)
  await ui.unmount()
})
