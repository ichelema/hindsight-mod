// Typecheck come test (spec/fondamenta/spec.md, «Decisioni sui test»): lo controlla tsc in mise run test-mod, nessuno lo esegue.
import { callHindsight } from '../../src/core/hindsight'
import type { ClockPort, HttpPort } from '../../src/ports/ports'

declare const http: HttpPort
declare const clock: ClockPort
declare const either: 'get' | 'post'
declare const twoPaths: '/operations' | '/mental-models/{mental_model_id}'
const bankUrl = 'http://127.0.0.1:8888/v1/default/banks/b'

export const checks = [
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/memories/recall', timeoutMs: 10_000, body: { query: 'q' } }),
  // @ts-expect-error: `limit` non esiste nel body del recall del contratto 1.2.1.
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/memories/recall', timeoutMs: 10_000, body: { query: 'q', limit: 5 } }),
  // @ts-expect-error: il percorso non esiste nel contratto.
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/memories/recal', timeoutMs: 10_000 }),
  // @ts-expect-error: il recall non ha GET.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/memories/recall', timeoutMs: 10_000 }),
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/operations', timeoutMs: 3_000 }),
  // @ts-expect-error: il recall vuole il body.
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/memories/recall', timeoutMs: 10_000 }),
  // @ts-expect-error: un GET non ha body.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/operations', timeoutMs: 3_000, body: { query: 'q' } }),
  // requestBody? nel contratto: body facoltativo.
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/consolidate', timeoutMs: 1_000 }),
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/consolidate', timeoutMs: 1_000, body: {} }),
  // @ts-expect-error: anche il body facoltativo segue il contratto.
  () => callHindsight(http, clock, { bankUrl, method: 'post', path: '/consolidate', timeoutMs: 1_000, body: { nope: 1 } }),
  // @ts-expect-error: con un metodo di tipo unione il POST vuole comunque il body.
  () => callHindsight(http, clock, { bankUrl, method: either, path: '/mental-models', timeoutMs: 1_000 }),
  // @ts-expect-error: senza params il segnaposto partirebbe alla lettera.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 10_000 }),
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 3_000, params: { mental_model_id: 'p' }, query: { detail: 'content' } }),
  // @ts-expect-error: detail ha solo i valori del contratto.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 3_000, params: { mental_model_id: 'p' }, query: { detail: 'tutto' } }),
  // @ts-expect-error: bank_id sta già nell'URL del bank.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/mental-models/{mental_model_id}', timeoutMs: 3_000, params: { mental_model_id: 'p', bank_id: 'b' } }),
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/operations', timeoutMs: 3_000, query: { status: 'failed', limit: 100, offset: 0 } }),
  // @ts-expect-error: /operations non ha parametri di percorso.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/operations', timeoutMs: 3_000, params: { id: 'x' } }),
  // @ts-expect-error: con un percorso di tipo unione i params del percorso che li vuole restano obbligatori.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: twoPaths, timeoutMs: 3_000 }),
  // @ts-expect-error: q è obbligatoria nella query di /pages/search.
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/pages/search', timeoutMs: 3_000 }),
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/pages/search', timeoutMs: 3_000, query: { q: 'x' } }),
  () => callHindsight(http, clock, { bankUrl, method: 'get', path: '/mental-models', timeoutMs: 3_000, query: { tags: ['a', 'b'] } }),
]
