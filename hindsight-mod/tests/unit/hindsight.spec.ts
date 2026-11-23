import { expect, test } from 'bun:test'
import { callHindsight } from '../../src/core/hindsight'
import type { ClockPort } from '../../src/ports/ports'

// Client Hindsight (spec/fondamenta/spec.md §8): l'URL che parte, con parametri di percorso e query.
const clock: ClockPort = {
  now: async () => 0,
  sleep: () => new Promise(() => {}),
  after: () => ({ cancel() {} }),
  every: () => ({ cancel() {} }),
}
const bankUrl = 'http://h/v1/default/banks/b'

async function urlOf(call: Parameters<typeof callHindsight>[2]) {
  const urls: string[] = []
  await callHindsight({ fetch: async u => (urls.push(u), { status: 200, ok: true, text: '{}' }) }, clock, call)
  return urls
}

test('parametri di percorso e query con la codifica dei nomi dei bank', async () => {
  expect(await urlOf({ bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 1, params: { mental_model_id: 'a b/c' }, query: { detail: 'content' } }))
    .toEqual(['http://h/v1/default/banks/b/mental-models/a%20b%2Fc?detail=content'])
})

test('un bank o un parametro di percorso . o .. non parte: esito invalid senza fetch (ICH-555)', async () => {
  for (const call of [
    { bankUrl: 'http://h/v1/default/banks/..', method: 'get', path: '/operations', timeoutMs: 1, query: { status: 'failed' } },
    { bankUrl: 'http://h/v1/default/banks/.', method: 'get', path: '/operations', timeoutMs: 1, query: { status: 'failed' } },
    { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 1, params: { mental_model_id: '..' }, query: { detail: 'content' } },
    { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 1, params: { mental_model_id: '.' }, query: { detail: 'content' } },
  ] as const) {
    let fetched = 0
    const r = await callHindsight({ fetch: async () => (fetched++, { status: 200, ok: true, text: '{}' }) }, clock, call)
    expect(r).toEqual({ ok: false, kind: 'invalid', ms: 0 })
    expect(fetched).toBe(0)
  }
})

test('un nome che solo comincia con un punto parte com\'è', async () => {
  expect(await urlOf({ bankUrl: 'http://h/v1/default/banks/...', method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 1, params: { mental_model_id: '.a' }, query: { detail: 'content' } }))
    .toEqual(['http://h/v1/default/banks/.../mental-models/.a?detail=content'])
})

test('una lista nella query parte come chiave ripetuta; null e assenti non partono', async () => {
  expect(await urlOf({ bankUrl, method: 'get', path: '/mental-models', timeoutMs: 1, query: { tags: ['claude-code', 'repo:x'], tags_match: undefined, limit: 5 } }))
    .toEqual(['http://h/v1/default/banks/b/mental-models?tags=claude-code&tags=repo%3Ax&limit=5'])
  expect(await urlOf({ bankUrl, method: 'get', path: '/operations', timeoutMs: 1, query: { status: null } }))
    .toEqual(['http://h/v1/default/banks/b/operations'])
})
