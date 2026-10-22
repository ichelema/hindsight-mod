import { expect, test } from 'claude-code/testing'

const BAND = { hasSurvey: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} }

test('session.start registra cwd e radici; con q1-armed scrive le chiavi e il contatore', async ($, on) => {
  const store = new Map<string, unknown>([['q1-armed', true], ['tail-vecchia', 1]])
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...store.keys()] }) as never)
  on('store.delete', (_, e) => (store.delete(e.key), { value: undefined }) as never)
  on('session.id', () => ({ value: 'abcd1234ef' }) as never)
  on('session.root', () => ({ value: '/w' }) as never)
  on('session.cwd', () => ({ value: '/w/sub' }) as never)
  on('session.repo', () => ({ value: null }) as never)
  on('env.get', () => ({ value: undefined }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('clock.sleep', () => ({ value: undefined }) as never)
  on('command.register', () => ({ value: { command: 'spike-panel' } }) as never)
  on('session.start', () => ({ cwd: '/w/sub' }) as never)

  await $.session.start({ cwd: '/w/sub', surface: null, isInteractive: false } as never)

  expect([...store.keys()].filter(k => k.startsWith('w-abcd1234-')).length).toBe(40)
  expect(store.get('counter')).toBe(40)
  expect(store.has('tail-vecchia')).toBe(false)
  expect(store.get('start-abcd1234')).toEqual({
    isInteractive: false,
    surface: null,
    t0: 0,
    cwd: '/w/sub',
    root: '/w',
    sessionCwd: '/w/sub',
    repoRoot: null,
    projectDirEnv: null,
    pwdEnv: null,
  })
})

test('SPIKE-ASK: senza pannello collocato la domanda va nella fascia, e il Sì la chiude', async ($, on) => {
  const store = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  on('session.id', () => ({ value: 'abcd1234ef' }) as never)
  on('session.surfaces', () => ({ value: ['terminal'] }) as never)
  on('clock.now', () => ({ value: 1000 }) as never)
  on('ui.open', () => ({ value: { isPlaced: false, reason: 'stretto' } }) as never)
  on('ui.close', () => ({ value: undefined }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('turn.complete', () => ({ text: 'ok', reason: 'answer' }) as never)
  // Sta per il disegno del motore, sotto la fascia dello spike.
  on('ui.render', () => h('Text', null, 'motore') as never)

  await $.prompt.submit({ text: 'SPIKE-ASK solo', wait: false, origin: { kind: 'composer' } } as never)
  await $.turn.complete({ answer: 'ok', reason: 'answer', durationMs: 1, isAborted: false, turnId: 't1' } as never)
  expect(store.get('ask-abcd1234-1000')).toEqual({ mode: 'solo', isPlaced: false, reason: 'stretto' })

  const band = await $.ui.mount({ plugin: 'ich191-spike', surface: 'terminal', component: 'AbovePrompt', props: BAND as never })
  expect(await band.find({ key: 'si' })).toBeDefined()
  expect(store.get('drawn-abcd1234-1000')).toMatchObject({ component: 'AbovePrompt', mode: 'solo', below: null })
  await band.press({ key: 'si' })
  await band.redraw()
  expect(await band.find({ key: 'si' })).toBeUndefined()
})
