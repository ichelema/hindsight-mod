import type { On } from 'claude-code'
import { expect, test } from 'claude-code/testing'

// $ finto: file in memoria, nessun fs, rete o store veri.
function fakeFs(on: On, files: Map<string, string>, failWrite = false) {
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }) as never)
  on('fs.stat', (_, e) => ({ value: { kind: 'file', size: (files.get(e.path) ?? '').length, mtimeMs: 0, isLink: false } }) as never)
  on('fs.read', (_, e) => ({ value: files.get(e.path) ?? '' }) as never)
  // Il timer di 1 s scatta subito: il buffer va nel file a ogni evento.
  on('clock.after', () => ({ value: undefined }) as never)
  on('fs.write', (_, e) => {
    if (failWrite) throw new Error('EACCES')
    files.set(e.path, e.text)
    return { value: undefined } as never
  })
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
  expect(events).toEqual(['session_start', 'session_end'])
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
  await $.session.end({ sessionId: 'abcdef1234567890', reason: 'exit' } as never)

  const byFile = Object.fromEntries([...files].map(([p, t]) => [p.slice(-14), t.split('\n').filter(Boolean).map(l => JSON.parse(l).event)]))
  expect(byFile).toEqual({ 'aaaaaaaa.jsonl': ['session_start'], 'bbbbbbbb.jsonl': ['session_start', 'session_end'] })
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
  expect(byFile).toEqual({ 'aaaaaaaa.jsonl': ['session_start'], 'bbbbbbbb.jsonl': ['session_start', 'session_end'] })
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

test('con debug_log_enabled a false nessuna chiamata a fs', { options: { debug_log_enabled: false } }, async ($, on) => {
  const calls: string[] = []
  for (const ev of ['fs.exists', 'fs.stat', 'fs.read', 'fs.write'] as const) on(ev, () => (calls.push(ev), { value: undefined }) as never)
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
  expect(events).toEqual(['session_start', 'session_end'])
})
