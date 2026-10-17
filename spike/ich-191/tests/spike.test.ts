import { expect, test } from 'claude-code/testing'

test('session.start scrive le chiavi della sessione e il contatore', async ($, on) => {
  const store = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: store.get(e.key) }) as never)
  on('store.set', (_, e) => (store.set(e.key, e.value), { value: undefined }) as never)
  on('session.id', () => ({ value: 'abcd1234ef' }) as never)
  on('clock.now', () => ({ value: 0 }) as never)
  on('clock.sleep', () => ({ value: undefined }) as never)
  on('session.start', () => ({ cwd: '/tmp' }) as never)

  await $.session.start({ cwd: '/tmp', surface: null, isInteractive: false } as never)

  expect([...store.keys()].filter(k => k.startsWith('w-abcd1234-')).length).toBe(40)
  expect(store.get('counter')).toBe(40)
  expect(store.get('start-abcd1234')).toEqual({ isInteractive: false, surface: null, t0: 0 })
})
