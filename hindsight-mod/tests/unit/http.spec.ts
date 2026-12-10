import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { callHindsight } from '../../src/core/hindsight'
import { fetchWithin } from '../../src/core/http'
import type { ClockPort, HttpInit, HttpPort } from '../../src/ports/ports'

// Orologio finto: now() avanza di 250 ms a ogni lettura; lo sleep non finisce mai, a meno che il test non lo chieda.
function fakeClock(sleep: ClockPort['sleep'] = () => new Promise(() => {})): ClockPort {
  let t = 1000
  const timer = { cancel: () => {} }
  return { now: async () => (t += 250) - 250, sleep, after: () => timer, every: () => timer }
}

// Porta finta: registra le chiamate e risponde con `answer`.
function fakeHttp(answer: (url: string, init?: HttpInit) => Promise<{ status: number; ok: boolean; text: string }>) {
  const calls: { url: string; init?: HttpInit }[] = []
  const http: HttpPort = {
    fetch: (url, init) => {
      calls.push({ url, init })
      return answer(url, init)
    },
  }
  return { http, calls }
}

const reply = (status: number, text: string) => async () => ({ status, ok: status >= 200 && status < 300, text })

describe('fetchWithin', () => {
  test('risposta 2xx: ok con stato, testo e durata', async () => {
    const { http } = fakeHttp(reply(200, '{"a":1}'))
    expect(await fetchWithin(http, fakeClock(), 'u', {}, 1000)).toEqual({ ok: true, status: 200, text: '{"a":1}', ms: 250 })
  })

  test('stato non 2xx: http con stato e testo', async () => {
    const { http } = fakeHttp(reply(503, 'giù'))
    expect(await fetchWithin(http, fakeClock(), 'u', {}, 1000)).toEqual({ ok: false, kind: 'http', status: 503, text: 'giù', ms: 250 })
  })

  test('fetch che rifiuta: network', async () => {
    const { http } = fakeHttp(() => Promise.reject(new Error('ECONNREFUSED')))
    expect(await fetchWithin(http, fakeClock(), 'u', {}, 1000)).toEqual({ ok: false, kind: 'network', ms: 250 })
  })

  test('fetch che lancia in modo sincrono: network, senza eccezioni', async () => {
    const http: HttpPort = {
      fetch: () => {
        throw new Error('rotto')
      },
    }
    expect(await fetchWithin(http, fakeClock(), 'u', {}, 1000)).toEqual({ ok: false, kind: 'network', ms: 0 })
  })

  test('timeout vinto dallo sleep, con il timeout chiesto', async () => {
    const asked: number[] = []
    const { http } = fakeHttp(() => new Promise(() => {}))
    const clock = fakeClock(async ms => void asked.push(ms))
    expect(await fetchWithin(http, clock, 'u', {}, 1234)).toEqual({ ok: false, kind: 'timeout', ms: 250 })
    expect(asked).toEqual([1234])
  })

  test('orologio che rifiuta: la risposta resta ok, con ms 0', async () => {
    const { http } = fakeHttp(reply(200, '{}'))
    const clock = fakeClock()
    clock.now = () => Promise.reject(new Error('rifiutato'))
    expect(await fetchWithin(http, clock, 'u', {}, 1000)).toEqual({ ok: true, status: 200, text: '{}', ms: 0 })
  })

  test('sleep rifiutato: timeout', async () => {
    const { http } = fakeHttp(() => new Promise(() => {}))
    const clock = fakeClock(() => Promise.reject(new Error('rifiutato')))
    expect(await fetchWithin(http, clock, 'u', {}, 1000)).toEqual({ ok: false, kind: 'timeout', ms: 250 })
  })
})

describe('callHindsight', () => {
  const bankUrl = 'http://127.0.0.1:8888/v1/default/banks/trinity-project'

  test('POST con body: JSON, Content-Type e nessuna autenticazione; 2xx con il JSON letto', async () => {
    const { http, calls } = fakeHttp(reply(200, '{"results":[]}'))
    const r = await callHindsight(http, fakeClock(), { bankUrl, method: 'post', path: '/memories/recall', timeoutMs: 10_000, body: { query: 'q' } })
    expect(r).toEqual({ ok: true, status: 200, data: { results: [] }, ms: 250 })
    expect(calls).toEqual([
      {
        url: `${bankUrl}/memories/recall`,
        init: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"query":"q"}' },
      },
    ])
  })

  test('GET senza body: niente Content-Type', async () => {
    const { http, calls } = fakeHttp(reply(200, '[]'))
    await callHindsight(http, fakeClock(), { bankUrl, method: 'get', path: '/operations', timeoutMs: 3000 })
    expect(calls[0]?.init).toEqual({ method: 'GET' })
  })

  test('corpo 2xx non JSON: json con stato e testo, senza eccezioni', async () => {
    const { http } = fakeHttp(reply(200, '<html>'))
    expect(await callHindsight(http, fakeClock(), { bankUrl, method: 'get', path: '/operations', timeoutMs: 3000 })).toEqual({
      ok: false,
      kind: 'json',
      status: 200,
      text: '<html>',
      ms: 250,
    })
  })

  test('errori della porta passano uguali', async () => {
    const { http } = fakeHttp(reply(500, 'boom'))
    expect(await callHindsight(http, fakeClock(), { bankUrl, method: 'get', path: '/operations', timeoutMs: 3000 })).toEqual({
      ok: false,
      kind: 'http',
      status: 500,
      text: 'boom',
      ms: 250,
    })
  })
})

test('i tipi Hindsight della mod sono la copia byte per byte di quelli del contratto nel repo', () => {
  const copy = readFileSync(new URL('../../src/core/hindsight-api-1.3.1.d.ts', import.meta.url))
  const contract = readFileSync(new URL('../../../doc/api/hindsight-api-1.3.1.d.ts', import.meta.url))
  expect(copy.equals(contract)).toBe(true)
})
