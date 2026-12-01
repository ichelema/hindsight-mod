import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import type { Banks } from '../../src/core/banks'
import { type Config, resolveConfig } from '../../src/core/config'
import { type GatePorts, type RetainEvent, type RetainGate, retainGate } from '../../src/core/retain'
import { JEV_QUESTIONS, type Judged } from '../../src/core/retain-jev'
import { askToSave, fallbackContext, openQuestions, PROPOSE_PROMPT, PROPOSE_SCHEMA, type SaveQuestion } from '../../src/core/retain-questions'
import { openSession } from '../../src/core/session-state'
import type { GitInfo, HttpInit, SessionRepo, StorePort } from '../../src/ports/ports'

// Domande di salvataggio (spec/retain/spec.md §10, §12, §16, «Decisioni sui test», domande e context): scrittura con lo
// stato della sessione su uno store finto, context iniziale, proposta del modello, openQuestions. Niente rete.

type Pending = { api_url: string; preview: string; payload: { items: Record<string, unknown>[] } }
type PostCase = {
  nome: string
  session_id: string
  git: { repo: string; branch: string; commit: string }
  bank_di_scrittura: string
  risposta_gate: Record<string, unknown>
  pending_del_legacy: { retain?: Pending[] }
  finestra_grezza?: string
}
const ROOT = new URL('../../../', import.meta.url)
const VETTORI = JSON.parse(readFileSync(new URL('fixtures/retain/vettori-legacy.json', ROOT), 'utf8'))
const POST: PostCase[] = VETTORI.post.casi
const RIPIEGO: { metadata: Record<string, string>; context: string }[] = VETTORI.context_di_ripiego
const SPEC = readFileSync(new URL('spec/retain/spec.md', ROOT), 'utf8')

const OPENAI = 'https://api.openai.com/v1/chat/completions'
const TYPESAFE = 'https://api.typesafe.ai/v1/systemone'
const ID = '5ba887b8-fc55-4471-a852-497080fd77b3'
const SHORT = ID.slice(0, 8)
const NOW = Date.UTC(2026, 11, 1, 10, 30)
const AT = '2026-12-01T10:30:00.000Z'
// I casi senza POST hanno la stessa finestra dei casi con la POST (stesso document_id).
const CONTENT = POST.find(c => c.finestra_grezza)?.finestra_grezza ?? ''
const WINDOW: RetainGate = {
  content: CONTENT,
  turns: [
    ['user', 'Perché LiteLLM non risponde dopo il riavvio?'],
    ['assistant', 'La unit `litellm` è `disabled`: dopo un riavvio va riaccesa con `systemctl --user start litellm`.'],
  ],
  files: [],
  cmds: [],
}
const caseOf = (nome: string) => {
  const c = POST.find(x => x.nome === nome)
  if (!c) throw new Error(`manca il caso ${nome}`)
  return c
}
const UNCERTAIN = caseOf('uncertain_con_context').risposta_gate
const NO_CONTEXT = caseOf('retain_senza_context').risposta_gate
const SURE = { ...NO_CONTEXT, context: 'ambiente della VPS infomaniak del progetto hindsight-mod' }
const DOC_ID = `${ID}-9a2d59219667`
const PASS = JSON.stringify({ answers: Object.fromEntries(Object.keys(JEV_QUESTIONS).map(k => [k, { noul: { root_cause_or_workaround: 0.9, ephemeral: 0, repo_recoverable: 0 }[k] ?? 0.1 }])) })

const cfg = (more: Record<string, unknown> = {}): Config =>
  resolveConfig({ retain_mode: 'live', openai_api_key: 'sk', typesafe_api_key: 'ts', api_base: 'http://127.0.0.1:9/v1/default', retain_bank: 'hindsight-mod', ...more }, undefined).config
const reply = (o: unknown) => ({ status: 200, text: JSON.stringify({ choices: [{ message: { content: JSON.stringify(o) } }] }) })

type Reply = { status: number; text: string } | 'network' | 'timeout'
type Options = {
  gate?: Record<string, unknown>
  propose?: Reply
  available?: boolean
  repo?: SessionRepo | null
  git?: GitInfo
  now?: () => Promise<number>
  setFails?: boolean
  noState?: boolean
  changed?: () => void
}

// Store finto in memoria con lo stato vero della sessione sopra. OpenAI dà `o.gate` al gate e `o.propose` alla proposta
// (di default una proposta valida); lo sleep scade solo dopo la richiesta della proposta con `o.propose` timeout.
async function world(o: Options = {}) {
  const data = new Map<string, unknown>()
  const store: StorePort = {
    get: async k => data.get(k),
    set: async (k, v) => {
      if (o.setFails && k.includes(':q:')) throw new Error('store pieno')
      data.set(k, v)
    },
    delete: async k => void data.delete(k),
    keys: async () => [...data.keys()],
  }
  const opened = await openSession(store, ID, { startedAt: 0, seenAt: 0, root: null })
  const events: RetainEvent[] = []
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const proposalSleeps: number[] = []
  let proposing = false
  let changed = 0
  let n = 0
  const isProposal = (init: HttpInit | undefined) => JSON.parse(init?.body ?? '{}').response_format?.json_schema?.name === 'retain_context_proposal'
  const ports: GatePorts = {
    http: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        proposing = url === OPENAI && isProposal(init)
        if (proposing) {
          const p = o.propose ?? reply({ context: 'dominio proposto' })
          if (p === 'network') throw new Error('rete giù')
          if (p === 'timeout') return new Promise(() => {})
          return { ...p, ok: p.status >= 200 && p.status < 300 }
        }
        if (url === OPENAI) return { ...reply(o.gate ?? UNCERTAIN), ok: true }
        if (url === TYPESAFE) return { status: 200, ok: true, text: PASS }
        if (url.endsWith('/memories/recall')) return { status: 200, ok: true, text: JSON.stringify({ results: [{ id: 'mem-c', text: 'Fatto vecchio' }] }) }
        if (url.endsWith('/memories')) return { status: 200, ok: true, text: '{"success":true}' }
        return { status: 404, ok: false, text: '' }
      },
    },
    clock: {
      now: o.now ?? (async () => NOW),
      sleep: ms => {
        if (!proposing) return new Promise(() => {})
        proposalSleeps.push(ms)
        return o.propose === 'timeout' ? Promise.resolve() : new Promise(() => {})
      },
      after: () => ({ cancel() {} }),
      every: () => ({ cancel() {} }),
    },
    session: {
      root: async () => '/w/hindsight-mod',
      cwd: async () => '/Dati/AI/Claude/hindsight-mod',
      repo: async () => (o.repo === undefined ? { root: '/w/hindsight-mod', remote: null } : o.repo),
      surfaces: async () => ['terminal'],
      git: async () => o.git ?? { branch: 'master', commit: '69cbc89a1b2c' },
    },
    state: o.noState ? undefined : opened.state,
    ui: { available: async () => o.available ?? true, log: () => {}, changed: o.changed ?? (() => void changed++) },
    log: ev => void events.push(ev),
    notArrived: () => {},
    id: () => `q${++n}`,
  }
  const run = (c: Config = cfg()) => retainGate(ports, c, ID, WINDOW)
  const openai = () => calls.filter(c => c.url === OPENAI)
  const proposals = () => openai().filter(c => isProposal(c.init))
  // La domanda come sta nello store, con l'ordine delle chiavi.
  const stored = (id = 'q1') => JSON.parse(JSON.stringify(data.get(`s:${ID}:q:${id}`) ?? null))
  const questions = () => [...data.keys()].filter(k => k.includes(':q:'))
  return { ports, store, data, state: opened.state, events, calls, openai, proposals, proposalSleeps, stored, questions, run, changed: () => changed }
}
const last = (events: RetainEvent[]) => events.at(-1)

describe('domanda di salvataggio, vettori post', () => {
  const cases: [string, string, string, string][] = [
    ['uncertain_con_context', 'uncertain', 'ambiente della VPS infomaniak del progetto hindsight-mod', 'gate'],
    ['retain_senza_context', 'no_context', 'dominio proposto', 'proposal'],
    ['uncertain_con_contraddizione', 'uncertain', 'ambiente della VPS infomaniak del progetto hindsight-mod', 'gate'],
  ]
  for (const [nome, why, context, source] of cases)
    test(`${nome}: item uguale alla POST pronta del legacy, con context vuoto e il timestamp del gate`, async () => {
      const c = caseOf(nome)
      const pending = c.pending_del_legacy.retain?.[0]
      if (!pending) throw new Error('vettore senza POST pronta')
      const w = await world({ gate: c.risposta_gate, git: { branch: c.git.branch, commit: c.git.commit } })
      await w.run(cfg({ retain_bank: c.bank_di_scrittura }))
      expect(w.questions()).toEqual([`s:${c.session_id}:q:q1`])
      const q = w.stored()
      expect(Object.keys(q)).toEqual(['kind', 'createdAt', 'why', 'preview', 'context', 'contextSource', 'bank', 'bankUrl', 'item'])
      expect([q.kind, q.createdAt, q.why, q.preview, q.context, q.contextSource, q.bank, q.bankUrl]).toEqual(['save', AT, why, pending.preview, context, source, c.bank_di_scrittura, pending.api_url])
      // JSON.stringify confronta anche l'ordine delle chiavi.
      const { timestamp, ...item } = q.item
      const { timestamp: _ignored, ...expected } = pending.payload.items[0] ?? {}
      expect(JSON.stringify(item)).toBe(JSON.stringify({ ...expected, context: '' }))
      expect(timestamp).toBe(AT)
    })
})

describe('domanda di salvataggio', () => {
  test('evento retain_question con i campi esatti; changed() una volta; nessuna POST', async () => {
    const w = await world({ gate: { ...UNCERTAIN, preview: '😀'.repeat(400) } })
    await w.run()
    expect(w.events.map(e => e.name)).toEqual(['retain_gate', 'retain_question'])
    expect(w.events[0]?.fields.decision).toBe('ask')
    expect(last(w.events)).toEqual({
      name: 'retain_question',
      fields: { session: SHORT, mode: 'live', id: 'q1', why: 'uncertain', doc_id: DOC_ID, context: UNCERTAIN.context, context_source: 'gate', preview: '😀'.repeat(300) },
    })
    expect(w.stored().preview).toBe('😀'.repeat(400))
    expect(w.changed()).toBe(1)
    expect(w.calls.filter(c => c.url.endsWith('/memories'))).toEqual([])
  })

  test('sicura con consent_retain_sure ask: why ask, context del gate', async () => {
    const w = await world({ gate: SURE })
    await w.run(cfg({ consent_retain_sure: 'ask' }))
    expect(last(w.events)?.fields).toMatchObject({ why: 'ask', context: SURE.context, context_source: 'gate' })
  })

  test('domande dello stesso turno in fila: una chiave per domanda, id diversi', async () => {
    const w = await world()
    await w.run()
    await w.run()
    expect(w.questions()).toEqual([`s:${ID}:q:q1`, `s:${ID}:q:q2`])
    const open = await openQuestions({ store: w.store, log: () => {} }, cfg(), ID)
    expect(open.map(q => q.id)).toEqual(['q1', 'q2'])
    expect(open[0]?.question).toEqual(w.stored('q1'))
  })

  test('un changed() che lancia non ferma il lavoro: la domanda resta e retain_question esce', async () => {
    const w = await world({
      changed: () => {
        throw new Error('ui rotta')
      },
    })
    expect(await w.run()).toBeUndefined()
    expect(w.questions()).toHaveLength(1)
    expect(last(w.events)?.name).toBe('retain_question')
  })

  for (const [label, o, error] of [
    ['store che rifiuta', { setFails: true }, `set s:${ID}:q:q1: store pieno`],
    ['senza stato della sessione', { noState: true }, `set s:${ID}:q:q1: no session state`],
  ] as const)
    test(`scrittura fallita (${label}): retain_skip no_pending con l errore, nessuna domanda, changed() mai`, async () => {
      const w = await world(o)
      await w.run()
      expect(last(w.events)).toEqual({ name: 'retain_skip', fields: { session: SHORT, mode: 'live', reason: 'no_pending', error } })
      expect([w.questions(), w.changed()]).toEqual([[], 0])
    })

  test('senza stato della sessione e senza context del gate: no_pending, nessuna richiesta di proposta', async () => {
    const w = await world({ gate: NO_CONTEXT, noState: true })
    await w.run()
    expect(last(w.events)?.fields).toEqual({ session: SHORT, mode: 'live', reason: 'no_pending', error: `set s:${ID}:q:q1: no session state` })
    expect([w.proposals(), w.questions(), w.changed()]).toEqual([[], [], 0])
  })

  test('sessione chiusa (/clear, session.end, reload): no_pending con session closed', async () => {
    const w = await world()
    await w.state?.seal()
    await w.run()
    expect(last(w.events)?.fields).toEqual({ session: SHORT, mode: 'live', reason: 'no_pending', error: `set s:${ID}:q:q1: session closed` })
    expect([w.questions(), w.changed()]).toEqual([[], 0])
  })

  test('un orologio che rifiuta: no_pending con l errore, nessuna proposta e nessuna domanda', async () => {
    const w = await world({ gate: NO_CONTEXT, now: () => Promise.reject(new Error('orologio fermo')) })
    await w.run()
    expect(last(w.events)?.fields).toEqual({ session: SHORT, mode: 'live', reason: 'no_pending', error: 'orologio fermo' })
    expect([w.proposals(), w.questions(), w.changed()]).toEqual([[], [], 0])
  })
})

describe('decisione e consenso con le domande', () => {
  const gates = [
    ['sicura', SURE],
    ['uncertain', UNCERTAIN],
    ['retain senza context', NO_CONTEXT],
  ] as const
  for (const mode of ['live', 'shadow'])
    for (const available of [true, false])
      for (const sure of ['save', 'ask'])
        for (const uncertain of ['ask', 'drop'])
          for (const [label, gate] of gates) {
            const choice = label === 'sicura' ? sure : uncertain
            const decision = choice === 'ask' && !available ? 'no_ui' : choice
            const asks = decision === 'ask' && mode === 'live'
            test(`${mode}, UI ${available}, sure ${sure}, uncertain ${uncertain}, ${label}: ${decision}${asks ? ' con la domanda' : ''}`, async () => {
              const w = await world({ gate, available })
              await w.run(cfg({ retain_mode: mode, consent_retain_sure: sure, consent_retain_uncertain: uncertain }))
              expect(w.events[0]?.fields.decision).toBe(decision)
              expect(w.questions()).toHaveLength(asks ? 1 : 0)
              expect(w.changed()).toBe(asks ? 1 : 0)
              if (decision === 'ask' && mode === 'shadow') expect(w.events).toHaveLength(1)
              if (asks) expect(last(w.events)?.name).toBe('retain_question')
              // La proposta solo per una domanda scritta davvero con il context del gate vuoto.
              expect(w.proposals()).toHaveLength(asks && gate === NO_CONTEXT ? 1 : 0)
            })
          }
})

// Il blocco text dopo «PROPOSE_PROMPT, nuovo» e lo schema tra backtick dopo «PROPOSE_SCHEMA, in JSON compatto».
const after = (marker: string) => SPEC.slice(SPEC.indexOf(marker))
const SPEC_PROMPT = /```text\n([\s\S]*?)\n\s*```/.exec(after('PROPOSE_PROMPT, nuovo'))?.[1]?.trim()
const SPEC_SCHEMA = /`(\{[^`]*\})`/.exec(after('PROPOSE_SCHEMA, in JSON compatto'))?.[1]

describe('context iniziale e proposta', () => {
  test('PROPOSE_PROMPT e PROPOSE_SCHEMA uguali carattere per carattere alla spec', () => {
    expect(SPEC_PROMPT).toBeDefined()
    expect(PROPOSE_PROMPT).toBe(SPEC_PROMPT ?? '')
    expect(JSON.stringify(PROPOSE_SCHEMA)).toBe(SPEC_SCHEMA ?? '')
    expect(SPEC_SCHEMA).toBe('{"type":"object","additionalProperties":false,"properties":{"context":{"type":"string"}},"required":["context"]}')
  })

  test('richiesta della proposta: URL, header, timeout e modello del gate; corpo con le chiavi in ordine', async () => {
    const w = await world({ gate: NO_CONTEXT })
    await w.run(cfg({ openai_api_key: ' sk-x ', retain_gate_model: 'modello-gate', retain_gate_timeout: 7 }))
    const [gate, p] = w.openai()
    expect(w.proposals()).toEqual([p].filter(x => x !== undefined))
    expect(p?.init?.method).toBe('POST')
    expect(p?.init?.headers).toEqual(gate?.init?.headers ?? {})
    expect(p?.init?.headers).toEqual({ Authorization: 'Bearer sk-x', 'Content-Type': 'application/json' })
    expect(w.proposalSleeps).toEqual([7000])
    expect(p?.init?.body).toBe(
      JSON.stringify({
        model: 'modello-gate',
        messages: [
          { role: 'system', content: SPEC_PROMPT },
          { role: 'user', content: CONTENT },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'retain_context_proposal', schema: JSON.parse(SPEC_SCHEMA ?? 'null'), strict: true } },
      }),
    )
    expect(last(w.events)?.fields).toMatchObject({ why: 'no_context', context: 'dominio proposto', context_source: 'proposal' })
    expect(last(w.events)?.fields).not.toHaveProperty('proposal_error')
  })

  test('con il context del gate nessuna richiesta di proposta', async () => {
    const w = await world({ gate: UNCERTAIN })
    await w.run()
    expect(w.openai()).toHaveLength(1)
    expect(w.stored().contextSource).toBe('gate')
  })

  test('proposta con spazi e a capo compressi in una riga', async () => {
    const w = await world({ gate: NO_CONTEXT, propose: reply({ context: '  ambiente\n della VPS\t\t infomaniak \r\n' }) })
    await w.run()
    expect([w.stored().context, w.stored().contextSource]).toEqual(['ambiente della VPS infomaniak', 'proposal'])
  })

  const FALLBACK = 'sessione Claude Code nel repo hindsight-mod, branch master'
  for (const [label, propose, error] of [
    ['http 500', { status: 500, text: 'boom' }, 'http 500'],
    ['timeout', 'timeout', 'timeout'],
    ['network', 'network', 'network'],
    ['corpo non JSON', { status: 200, text: '<html>' }, 'json'],
    ['busta senza choices', { status: 200, text: '{"id":"x"}' }, 'json'],
    ['content non oggetto', reply('dominio'), 'json'],
    ['context non stringa', reply({ context: 3 }), 'format: context'],
    ['context assente', reply({}), 'format: context'],
    ['proprietà in più', reply({ context: 'dominio', note: 'x' }), 'format: note'],
    ['proposta vuota', reply({ context: ' \n\t ' }), 'empty'],
  ] as const)
    test(`proposta fallita (${label}): riga di ripiego e proposal_error ${error}`, async () => {
      const w = await world({ gate: NO_CONTEXT, propose })
      await w.run()
      expect(w.proposals()).toHaveLength(1)
      expect([w.stored().context, w.stored().contextSource]).toEqual([FALLBACK, 'fallback'])
      expect(last(w.events)).toEqual({
        name: 'retain_question',
        fields: { session: SHORT, mode: 'live', id: 'q1', why: 'no_context', doc_id: DOC_ID, context: FALLBACK, context_source: 'fallback', proposal_error: error, preview: NO_CONTEXT.preview },
      })
    })

  test('i 4 casi di context_di_ripiego', () => {
    expect(RIPIEGO).toHaveLength(4)
    for (const c of RIPIEGO) expect(fallbackContext(c.metadata)).toBe(c.context)
  })

  // metadata → repo e git della sessione: repo è lo slug (null fuori da git), branch quello di git().
  for (const c of RIPIEGO)
    test(`ripiego dai metadata dell item: ${JSON.stringify(c.metadata)}`, async () => {
      const repo = c.metadata.repo ? { root: `/w/${c.metadata.repo}`, remote: null } : null
      const w = await world({ gate: NO_CONTEXT, propose: { status: 500, text: '' }, repo, git: { branch: c.metadata.branch ?? '', commit: '' } })
      await w.run()
      expect(w.stored().item.metadata).toMatchObject(c.metadata)
      expect([w.stored().context, w.stored().contextSource]).toEqual([c.context, 'fallback'])
    })

  test('remote con credenziali che redact non toglie: nel log la riga di ripiego ha lo slug nascosto, nello store quello vero', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const w = await world({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote } })
    await w.run()
    expect(w.stored().context).toBe('sessione Claude Code nel repo repo?token=abc123secretvalue, branch master')
    expect(last(w.events)?.fields).toMatchObject({ context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'fallback' })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  test('chiave OpenAI vuota dopo il trim: riga di ripiego senza richiesta, proposal_error missing_key', async () => {
    const w = await world()
    const events: RetainEvent[] = []
    const v: Judged = {
      action: 'retain',
      reason: 'environment_constraint',
      preview: 'p',
      context: '',
      durable_claims: [],
      covered_by: [],
      duplicate_of: [],
      contradicted: [],
      contradiction_reason: '',
      error: null,
      latency_ms: 0,
      jev_score: 0.8,
      jev_probs: {},
      jev_latency_ms: 0,
    }
    const banks: Banks = { retain_bank: 'hindsight-mod', recall_banks: ['trinity-project'], slug: 'hindsight-mod', identity: null, repo: 'git' }
    await askToSave(w.ports, cfg({ openai_api_key: '  ' }), ID, WINDOW, v, banks, (name, fields) => void events.push({ name, fields }))
    expect(w.calls).toEqual([])
    expect(events).toEqual([
      {
        name: 'retain_question',
        fields: { id: 'q1', why: 'no_context', doc_id: DOC_ID, context: 'sessione Claude Code nel repo hindsight-mod, branch master', context_source: 'fallback', proposal_error: 'missing_key', preview: 'p' },
      },
    ])
  })
})

// Una domanda valida con createdAt `at`.
const question = (at: string, more: Record<string, unknown> = {}): SaveQuestion & Record<string, unknown> => ({
  kind: 'save',
  createdAt: at,
  why: 'uncertain',
  preview: 'p',
  context: 'c',
  contextSource: 'gate',
  bank: 'b',
  bankUrl: 'http://h/v1/default/banks/b',
  item: { content: 'x', context: '', tags: ['claude-code'], observation_scopes: [['claude-code']], timestamp: at, metadata: { source: 'claude-code-hook' }, document_id: 'd' },
  ...more,
})

function storeOf(entries: Record<string, unknown>, fail: Partial<Record<'keys' | 'get' | 'delete', string>> = {}) {
  const data = new Map(Object.entries(entries))
  const store: StorePort = {
    get: async k => {
      if (fail.get && k.endsWith(fail.get)) throw new Error('lettura rotta')
      return data.get(k)
    },
    set: async (k, v) => void data.set(k, v),
    delete: async k => {
      if (fail.delete && k.endsWith(fail.delete)) throw new Error('cancellazione rotta')
      data.delete(k)
    },
    keys: async () => {
      if (fail.keys) throw new Error(fail.keys)
      return [...data.keys()]
    },
  }
  const events: RetainEvent[] = []
  const list = () => openQuestions({ store, log: ev => void events.push(ev) }, cfg(), ID)
  return { data, store, events, list }
}
const qk = (id: string, session = ID) => `s:${session}:q:${id}`

describe('openQuestions', () => {
  test('in fila per createdAt, a parità per id; solo le chiavi q: della sessione', async () => {
    const s = storeOf({
      [qk('b')]: question('2026-12-01T10:00:01.000Z'),
      [qk('a')]: question('2026-12-01T10:00:01.000Z'),
      [qk('c')]: question('2026-12-01T10:00:00.000Z'),
      [qk('z', 'altra-sessione')]: question('2026-12-01T09:00:00.000Z'),
      [`s:${ID}:retain`]: { count: 1 },
      [`s:${ID}:meta`]: { startedAt: 0, seenAt: 0, root: null },
    })
    const open = await s.list()
    expect(open.map(q => q.id)).toEqual(['c', 'a', 'b'])
    expect(open[0]).toEqual({ id: 'c', question: question('2026-12-01T10:00:00.000Z') })
    expect(s.events).toEqual([])
  })

  test('chiavi in più tollerate: la domanda entra nella lista, senza le chiavi in più', async () => {
    const s = storeOf({ [qk('a')]: question(AT, { futura: 1 }) })
    expect(await s.list()).toEqual([{ id: 'a', question: question(AT) }])
    expect(s.events).toEqual([])
  })

  const item = question(AT).item
  for (const [field, value] of [
    ['kind', null],
    ['kind', { ...question(AT), kind: 'invalidate' }],
    ['createdAt', { ...question(AT), createdAt: 'ieri' }],
    ['createdAt', { ...question(AT), createdAt: 5 }],
    ['why', { ...question(AT), why: 'boh' }],
    ['preview', { ...question(AT), preview: 1 }],
    ['context', { ...question(AT), context: undefined }],
    ['contextSource', { ...question(AT), contextSource: 'altro' }],
    ['bank', { ...question(AT), bank: null }],
    ['bankUrl', { ...question(AT), bankUrl: [] }],
    ['item', { ...question(AT), item: 'x' }],
    ['item.content', { ...question(AT), item: { ...item, content: 1 } }],
    ['item.context', { ...question(AT), item: { ...item, context: null } }],
    ['item.tags', { ...question(AT), item: { ...item, tags: ['a', 1] } }],
    ['item.observation_scopes', { ...question(AT), item: { ...item, observation_scopes: [['a', 2]] } }],
    ['item.timestamp', { ...question(AT), item: { ...item, timestamp: undefined } }],
    ['item.metadata', { ...question(AT), item: { ...item, metadata: { repo: 1 } } }],
    ['item.metadata', { ...question(AT), item: { ...item, metadata: ['x'] } }],
    ['item.document_id', { ...question(AT), item: { ...item, document_id: 9 } }],
  ] as const)
    test(`forma non valida (${field}: ${JSON.stringify(value)?.slice(0, 60)}): fuori dalla lista, cancellata, retain_error`, async () => {
      const s = storeOf({ [qk('a')]: question(AT), [qk('bad')]: value })
      expect((await s.list()).map(q => q.id)).toEqual(['a'])
      expect([...s.data.keys()]).toEqual([qk('a')])
      expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', id: 'bad', error: `format: ${field}`, where: 'questions' } }])
    })

  test('keys che rifiuta: lista vuota e retain_error', async () => {
    const s = storeOf({ [qk('a')]: question(AT) }, { keys: 'boom' })
    expect(await s.list()).toEqual([])
    expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', error: `keys s:${ID}:q:*: boom`, where: 'questions' } }])
  })

  test('get che rifiuta: la chiave resta nello store e non entra nella lista, le altre sì', async () => {
    const s = storeOf({ [qk('a')]: question(AT), [qk('rotta')]: question(AT) }, { get: ':q:rotta' })
    expect((await s.list()).map(q => q.id)).toEqual(['a'])
    expect(s.data.has(qk('rotta'))).toBe(true)
    expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', id: 'rotta', error: `get ${qk('rotta')}: lettura rotta`, where: 'questions' } }])
  })

  test('delete che rifiuta: due retain_error (forma e cancellazione), la chiave resta', async () => {
    const s = storeOf({ [qk('bad')]: { kind: 'save' } }, { delete: ':q:bad' })
    expect(await s.list()).toEqual([])
    expect(s.data.has(qk('bad'))).toBe(true)
    expect(s.events.map(e => e.fields)).toEqual([
      { session: SHORT, mode: 'live', id: 'bad', error: 'format: createdAt', where: 'questions' },
      { session: SHORT, mode: 'live', id: 'bad', error: `delete ${qk('bad')}: cancellazione rotta`, where: 'questions' },
    ])
  })

  test('una chiave tolta tra keys e get (risposta già data) non è un errore', async () => {
    const s = storeOf({ [qk('a')]: question(AT) })
    const store: StorePort = { ...s.store, keys: async () => [qk('a'), qk('andata')] }
    const events: RetainEvent[] = []
    expect((await openQuestions({ store, log: ev => void events.push(ev) }, cfg(), ID)).map(q => q.id)).toEqual(['a'])
    expect(events).toEqual([])
  })

  test('un log che lancia non fa rifiutare openQuestions', async () => {
    const s = storeOf({ [qk('bad')]: 1 })
    const log = () => {
      throw new Error('log rotto')
    }
    expect(await openQuestions({ store: s.store, log }, cfg(), ID)).toEqual([])
    expect(s.data.size).toBe(0)
  })
})
