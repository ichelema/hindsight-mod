import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { askGate, GATE_PROMPT, GATE_SCHEMA, type GateConfig, gateUser } from '../../src/core/retain-gate'
import type { ClockPort, HttpInit } from '../../src/ports/ports'

// Spec retain §8 e «Decisioni sui test», gate: corpo della richiesta, gate_input, le 200 finestre di jev2, i 37 casi di
// gate_validazione, chiave vuota ed errori del trasporto. Porte finte, niente rete.

type Esito = Record<string, unknown> & { error: string | null }
type CasoValidazione = {
  nome: string
  risposta_modello?: string
  risposta_http?: unknown
  candidati_finti?: { id: string; text: string }[]
  esito: Esito
  esito_mod?: Record<string, unknown>
}

const ROOT = new URL('../../../fixtures/', import.meta.url)
const VETTORI = JSON.parse(readFileSync(new URL('retain/vettori-legacy.json', ROOT), 'utf8'))
const COSTANTI = VETTORI.costanti
const INPUT: { nome: string; finestra: string; candidati: string[]; limite?: number; messaggio_user: string }[] = VETTORI.gate_input
const JEV2: { limite: number; finestre: { id: string; sha256_messaggio_user_gate: string }[] } = VETTORI.jev2
const VALIDAZIONE: { finestra: string; casi: CasoValidazione[] } = VETTORI.gate_validazione

const CFG: GateConfig = { openai_api_key: ' sk-test ', retain_gate_model: 'gpt-test', retain_gate_timeout: 20, retain_window_max_chars: 10000 }

type Reply = { status: number; text: string } | 'network' | 'timeout'
// fetchWithin legge now() prima e dopo la richiesta: la fetch sposta l'orologio di `ms`, che diventa latency_ms. Lo sleep
// registra il timeout e finisce solo con 'timeout'.
function world(reply: Reply, ms = 0) {
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const sleeps: number[] = []
  let t = 0
  const clock: ClockPort = {
    now: async () => t,
    sleep: ms => {
      sleeps.push(ms)
      return reply === 'timeout' ? Promise.resolve() : new Promise(() => {})
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: (url: string, init?: HttpInit) => {
      calls.push({ url, init })
      t += ms
      if (reply === 'network') return Promise.reject(new Error('rete giù'))
      if (reply === 'timeout') return new Promise<never>(() => {})
      return Promise.resolve({ ...reply, ok: reply.status >= 200 && reply.status < 300 })
    },
  }
  const ask = (content: string, candidates: readonly string[] = [], cfg: GateConfig = CFG) => askGate({ http, clock }, cfg, content, candidates)
  return { ask, calls, sleeps }
}

const envelope = (content: unknown) => ({ status: 200, text: JSON.stringify({ choices: [{ message: { content } }] }) })
const model = (o: Record<string, unknown>) => envelope(JSON.stringify(o))
const VALID = {
  durable_claims: ['La unit litellm va riaccesa a mano'],
  covered_by: [],
  contradicted: [],
  contradiction_reason: '',
  action: 'retain',
  reason: 'environment_constraint',
  preview: 'La unit litellm va riaccesa dopo il riavvio',
  context: 'VPS del progetto',
}
const GATE_ERROR = {
  action: 'skip',
  reason: 'gate_error',
  preview: '',
  context: '',
  durable_claims: [],
  covered_by: [],
  duplicate_of: [],
  contradicted: [],
  contradiction_reason: '',
}

describe('costanti', () => {
  test('GATE_PROMPT uguale carattere per carattere', () => {
    expect(GATE_PROMPT).toBe(COSTANTI.GATE_PROMPT)
  })

  test('GATE_SCHEMA uguale, con l\'ordine delle chiavi', () => {
    expect(GATE_SCHEMA).toEqual(COSTANTI.GATE_SCHEMA)
    expect(JSON.stringify(GATE_SCHEMA)).toBe(JSON.stringify(COSTANTI.GATE_SCHEMA))
  })

  test('i motivi dello schema sono gli 11 di GATE_REASONS_BY_ACTION', () => {
    const all: string[] = Object.values<string[]>(COSTANTI.GATE_REASONS_BY_ACTION).flat()
    expect(all).toHaveLength(11)
    expect([...GATE_SCHEMA.properties.reason.enum].sort()).toEqual(all.sort())
    expect([...GATE_SCHEMA.properties.action.enum]).toEqual(COSTANTI.GATE_ACTIONS)
  })
})

describe('richiesta', () => {
  test('URL, header, modello, messaggi, response_format e timeout', async () => {
    const caso = INPUT.find(c => c.nome === 'con_candidati')
    if (!caso) throw new Error('manca con_candidati')
    const w = world(model(VALID))
    await w.ask(caso.finestra, caso.candidati, { ...CFG, retain_gate_timeout: 7 })
    expect(w.calls).toHaveLength(1)
    const [call] = w.calls
    expect(call?.url).toBe(COSTANTI.OPENAI_URL)
    expect(call?.init?.method).toBe('POST')
    expect(call?.init?.headers).toEqual({ Authorization: 'Bearer sk-test', 'Content-Type': 'application/json' })
    expect(JSON.parse(call?.init?.body ?? '')).toEqual({
      model: 'gpt-test',
      messages: [
        { role: 'system', content: COSTANTI.GATE_PROMPT },
        { role: 'user', content: caso.messaggio_user },
      ],
      response_format: { type: 'json_schema', json_schema: { name: COSTANTI.GATE_SCHEMA_NAME, schema: COSTANTI.GATE_SCHEMA, strict: true } },
    })
    expect(w.sleeps).toEqual([7000])
  })
})

describe('vettore gate_input', () => {
  test('3 casi', () => expect(INPUT).toHaveLength(3))
  for (const caso of INPUT)
    test(caso.nome, () => {
      expect(gateUser(caso.finestra, caso.limite ?? 10000, caso.candidati)).toBe(caso.messaggio_user)
    })
})

test('jev2: sha256 del messaggio user per le 200 finestre', () => {
  const lines: string[] = readFileSync(new URL('jev2/windows.jsonl', ROOT), 'utf8').split('\n').filter((l: string) => l.trim() !== '')
  const windows: { id: string; content: string }[] = lines.map(l => JSON.parse(l))
  const content = new Map(windows.map(w => [w.id, w.content]))
  expect(JEV2.finestre).toHaveLength(200)
  const wrong = JEV2.finestre.filter(f => {
    const c = content.get(f.id)
    return c === undefined || createHash('sha256').update(gateUser(c, JEV2.limite, []), 'utf8').digest('hex') !== f.sha256_messaggio_user_gate
  })
  expect(wrong.map(f => f.id)).toEqual([])
})

// Errore esatto della mod dove il legacy ne dava un altro testo (§8: format: <campo>, json, http <stato>).
const ERRORI: Record<string, string> = {
  retain_preview_vuota: 'format: preview',
  campo_mancante_context: 'format: context',
  action_fuori_enum: 'format: action',
  reason_fuori_enum: 'format: reason',
  preview_non_stringa: 'format: preview',
  durable_claims_non_lista: 'format: durable_claims',
  covered_by_booleano: 'format: covered_by',
  covered_by_fuori_intervallo_senza_candidati: 'format: covered_by',
  covered_by_duplicato: 'format: covered_by',
  contradicted_fuori_intervallo: 'format: contradicted',
  contradicted_negativo: 'format: contradicted',
  non_json: 'json',
  json_con_testo_dopo: 'json',
  json_non_oggetto: 'json',
  http_500: 'http 500',
  content_null: 'json',
  choices_vuoto: 'json',
}

describe('vettore gate_validazione', () => {
  test('37 casi', () => expect(VALIDAZIONE.casi).toHaveLength(37))
  for (const caso of VALIDAZIONE.casi)
    test(caso.nome, async () => {
      const reply =
        caso.risposta_http === 'HTTP 500' ? { status: 500, text: '' }
        : caso.risposta_http !== undefined ? { status: 200, text: JSON.stringify(caso.risposta_http) }
        : envelope(caso.risposta_modello)
      const out = await world(reply, 42).ask(VALIDAZIONE.finestra, (caso.candidati_finti ?? []).map(c => c.text))
      expect(out.latency_ms).toBe(42)
      if (caso.esito_mod) {
        expect(out).toMatchObject(caso.esito_mod)
        return
      }
      const { jev_score: _s, jev_probs: _p, error, ...atteso } = caso.esito
      const { latency_ms: _l, error: got, ...rest } = out
      expect(rest).toEqual(atteso)
      expect(got === null).toBe(error === null)
      const exact = ERRORI[caso.nome]
      if (exact !== undefined) expect(got).toBe(exact)
    })
})

describe('validazione', () => {
  test('1.0 in covered_by vale 1; un booleano no', async () => {
    const raw = JSON.stringify({ ...VALID, action: 'skip', reason: 'repo_recoverable', preview: '' }).replace('"covered_by":[]', '"covered_by":[1.0]')
    expect(raw).toContain('[1.0]')
    const out = await world(envelope(raw)).ask('finestra', ['a', 'b'])
    expect(out).toMatchObject({ error: null, covered_by: [1], duplicate_of: [1], reason: 'duplicate' })
    const bool = await world(model({ ...VALID, covered_by: [false] })).ask('finestra', ['a', 'b'])
    expect(bool.error).toBe('format: covered_by')
  })

  test('la prima regola che fallisce vince', async () => {
    const out = await world(model({ ...VALID, action: 'forse', reason: 'boh', extra: 1 })).ask('finestra')
    expect(out.error).toBe('format: action')
  })

  test('nessuna proprietà in più: il campo è il nome della prima', async () => {
    const out = await world(model({ ...VALID, uno: 1, due: 2 })).ask('finestra')
    expect(out.error).toBe('format: uno')
  })

  test('contradicted e contradiction_reason: null non vale come assente', async () => {
    expect((await world(model({ ...VALID, contradicted: null })).ask('f')).error).toBe('format: contradicted')
    expect((await world(model({ ...VALID, contradiction_reason: null })).ask('f')).error).toBe('format: contradiction_reason')
  })

  test('durable_claims con un elemento non stringa', async () => {
    expect((await world(model({ ...VALID, durable_claims: ['ok', 3] })).ask('f')).error).toBe('format: durable_claims')
  })

  test('spazi di Python: U+0085 e U+001F si comprimono, U+FEFF no', async () => {
    const out = await world(model({ ...VALID, durable_claims: ['a\u0085\u001fb', '﻿'], preview: '\u0085p\u001f' })).ask('f')
    expect(out).toMatchObject({ error: null, durable_claims: ['a b', '﻿'], preview: 'p' })
  })

  // ADR 0034: il context nasce redatto; non vuoto resta non vuoto, quindi la decisione sicura o incerta non cambia.
  test('context con un segreto: redatto, senza spazi ai bordi', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const out = await world(model({ ...VALID, context: `  deploy con il token ${token} ` })).ask('f')
    expect(out).toMatchObject({ error: null, context: 'deploy con il token [REDACTED]' })
    expect((await world(model({ ...VALID, context: token })).ask('f')).context).toBe('[REDACTED]')
  })

  // ADR 0034: anche preview, claim e motivo della contraddizione nascono redatti, dopo strip e squeeze.
  test('preview, claim e motivo con un segreto: redatti', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const gate = { ...VALID, preview: ` il token è ${token} `, durable_claims: [`usa  ${token}`, token], contradicted: [0], contradiction_reason: `ora  è ${token}` }
    const out = await world(model(gate)).ask('f', ['vecchio'])
    expect(out).toMatchObject({ error: null, preview: 'il token è [REDACTED]', durable_claims: ['usa [REDACTED]', '[REDACTED]'], contradiction_reason: 'ora è [REDACTED]' })
    expect(JSON.stringify(out)).not.toContain(token)
  })
})

describe('errori', () => {
  test('chiave vuota o di soli spazi: missing_key, nessuna richiesta, latency_ms null', async () => {
    for (const key of ['', '  \t']) {
      const w = world(model(VALID))
      const out = await w.ask('finestra', [], { ...CFG, openai_api_key: key })
      expect(out).toEqual({ ...GATE_ERROR, error: 'missing_key', latency_ms: null })
      expect(w.calls).toEqual([])
      expect(w.sleeps).toEqual([])
    }
  })

  const cases: [string, Reply, string][] = [
    ['timeout', 'timeout', 'timeout'],
    ['rete', 'network', 'network'],
    ['http 503', { status: 503, text: 'busy' }, 'http 503'],
    ['corpo non JSON', { status: 200, text: '<html>' }, 'json'],
    ['corpo non oggetto', { status: 200, text: '[]' }, 'json'],
    ['choices non lista', { status: 200, text: '{"choices":{}}' }, 'json'],
    ['choices[0] non oggetto', { status: 200, text: '{"choices":[1]}' }, 'json'],
    ['message non oggetto', { status: 200, text: '{"choices":[{"message":"x"}]}' }, 'json'],
    ['content numero', envelope(5), 'json'],
    ['content JSON non oggetto', envelope('"testo"'), 'json'],
  ]
  for (const [nome, reply, error] of cases)
    test(nome, async () => {
      const out = await world(reply, 9).ask('finestra')
      expect(out).toEqual({ ...GATE_ERROR, error, latency_ms: 9 })
    })
})
