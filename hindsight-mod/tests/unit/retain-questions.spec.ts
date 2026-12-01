import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import type { Banks } from '../../src/core/banks'
import { type Config, resolveConfig } from '../../src/core/config'
import { type GatePorts, type RetainEvent, type RetainGate, retainGate } from '../../src/core/retain'
import { JEV_QUESTIONS, type Judged } from '../../src/core/retain-jev'
import { redact } from '../../src/core/redact'
import { answerQuestion, askToSave, fallbackContext, openQuestions, PROPOSE_PROMPT, PROPOSE_SCHEMA, type SaveQuestion } from '../../src/core/retain-questions'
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
  // Risposte di POST /memories, una per richiesta nell'ordine; finite quelle, 200.
  post?: (Reply | Promise<Reply>)[]
  uiLog?: (line: string) => void
}

// Store finto in memoria con lo stato vero della sessione sopra. OpenAI dà `o.gate` al gate e `o.propose` alla proposta
// (di default una proposta valida); lo sleep scade solo dopo la richiesta della proposta con `o.propose` timeout.
async function world(o: Options = {}) {
  const data = new Map<string, unknown>()
  // set: la scrittura di una domanda rifiuta; hold: la scrittura di una domanda aspetta questa promessa.
  const fails: { set: boolean; hold?: Promise<void> } = { set: o.setFails ?? false }
  const store: StorePort = {
    get: async k => data.get(k),
    set: async (k, v) => {
      if (fails.set && k.includes(':q:')) throw new Error('store pieno')
      if (k.includes(':q:')) await fails.hold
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
  let notArrived = 0
  const lines: string[] = []
  const posts = [...(o.post ?? [])]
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
        if (url.endsWith('/memories')) {
          const p = (await posts.shift()) ?? { status: 200, text: '{"success":true}' }
          if (p === 'network') throw new Error('rete giù')
          if (p === 'timeout') return new Promise(() => {})
          return { ...p, ok: p.status >= 200 && p.status < 300 }
        }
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
    ui: { available: async () => o.available ?? true, log: o.uiLog ?? (line => void lines.push(line)), changed: o.changed ?? (() => void changed++) },
    log: ev => void events.push(ev),
    notArrived: () => void notArrived++,
    id: () => `q${++n}`,
  }
  const run = (c: Config = cfg()) => retainGate(ports, c, ID, WINDOW)
  // La risposta della persona alla domanda `id`, con lo stato vero della sessione.
  const answer = (id: string, a: 'yes' | 'no', context?: string, c: Pick<Config, 'retain_mode'> = cfg()) =>
    answerQuestion({ ...ports, state: o.noState ? undefined : opened.state }, c, ID, id, a, context)
  const memories = () => calls.filter(c => c.url.endsWith('/memories'))
  const openai = () => calls.filter(c => c.url === OPENAI)
  const proposals = () => openai().filter(c => isProposal(c.init))
  // La domanda come sta nello store, con l'ordine delle chiavi.
  const stored = (id = 'q1') => JSON.parse(JSON.stringify(data.get(`s:${ID}:q:${id}`) ?? null))
  const questions = () => [...data.keys()].filter(k => k.includes(':q:'))
  return {
    ports,
    store,
    data,
    fails,
    state: opened.state,
    events,
    calls,
    openai,
    proposals,
    proposalSleeps,
    stored,
    questions,
    run,
    answer,
    memories,
    lines,
    changed: () => changed,
    notArrived: () => notArrived,
  }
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

  test('remote con credenziali, slug ripetuto dal gate nel context: nel log di retain_question il segnaposto, nello store il testo vero', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const context = 'lavoro sul bank repo?token=abc123secretvalue'
    const w = await world({ gate: { ...UNCERTAIN, context }, repo: { root: '/w/repo', remote } })
    await w.run()
    expect(w.stored().context).toBe(context)
    expect(last(w.events)?.fields).toMatchObject({ context: 'lavoro sul bank [REDACTED]', context_source: 'gate' })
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
    ['slugHidden', { ...question(AT), slugHidden: false }],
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

  test('slugHidden vero resta nella domanda', async () => {
    const s = storeOf({ [qk('a')]: question(AT, { slugHidden: true }) })
    expect(await s.list()).toEqual([{ id: 'a', question: question(AT, { slugHidden: true }) }])
    expect(s.events).toEqual([])
  })
})

// Risposte (spec/retain/spec.md §13, §14, §16): la domanda scritta dal gate vero, poi answerQuestion con lo stato vero
// della sessione.
const CTX = 'ambiente della VPS infomaniak del progetto hindsight-mod'
const PREVIEW = String(UNCERTAIN.preview)
const BANK_URL = 'http://127.0.0.1:9/v1/default/banks/hindsight-mod'
const QKEY = qk('q1')
const HAND = 'dominio scritto a mano'
const tick = () => new Promise<void>(r => setTimeout(r, 0))
const consentOf = (fields: Record<string, unknown> = {}): RetainEvent => ({
  name: 'retain_consent',
  fields: { session: SHORT, mode: 'live', id: 'q1', answer: 'yes', action: 'saved', status: null, context: null, context_source: null, error: null, restored: null, wait_ms: 0, ...fields },
})
const questionError = (error: string): RetainEvent => ({ name: 'retain_error', fields: { session: SHORT, mode: 'live', id: 'q1', error, where: 'questions' } })
// Una domanda aperta (q1) e gli eventi venuti dopo.
async function asked(o: Options = {}) {
  const w = await world(o)
  await w.run()
  const before = w.events.length
  return { ...w, after: () => w.events.slice(before) }
}
const sentContext = (c: { init: HttpInit | undefined } | undefined) => JSON.parse(c?.init?.body ?? '{}').items?.[0]?.context

describe('risposta a una domanda di salvataggio (answerQuestion)', () => {
  test('Sì: POST sul bank della domanda con il suo item e il context, riga, retain_consent saved, chiave cancellata', async () => {
    const w = await asked()
    const q = w.stored()
    expect([q.bankUrl, q.item.context, 'slugHidden' in q]).toEqual([BANK_URL, '', false])
    await w.answer('q1', 'yes')
    expect(w.memories()).toHaveLength(1)
    const post = w.memories()[0]
    expect(post?.url).toBe(`${BANK_URL}/memories`)
    expect(post?.init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } })
    // JSON.stringify confronta anche l'ordine delle chiavi dell'item.
    expect(post?.init?.body).toBe(JSON.stringify({ items: [{ ...q.item, context: CTX }], async: true }))
    expect(w.lines).toEqual([`Hindsight: memoria salvata — ${PREVIEW}`])
    expect(w.after()).toEqual([consentOf({ status: 200, context: CTX, context_source: 'gate' })])
    expect(Object.keys(w.after()[0]?.fields ?? {})).toEqual(['session', 'mode', 'id', 'answer', 'action', 'status', 'context', 'context_source', 'error', 'restored', 'wait_ms'])
    expect([w.questions(), w.changed(), w.notArrived()]).toEqual([[], 2, 0])
  })

  test('No: nessuna richiesta e nessuna riga, retain_consent discarded, chiave cancellata', async () => {
    const w = await asked()
    await w.answer('q1', 'no', 'un testo che non conta')
    expect([w.memories(), w.lines, w.questions(), w.changed()]).toEqual([[], [], [], 2])
    expect(w.after()).toEqual([consentOf({ answer: 'no', action: 'discarded' })])
  })

  test('due Sì insieme sulla stessa domanda, e altri dopo: una sola POST, una riga, un evento', async () => {
    const w = await asked()
    await Promise.all([w.answer('q1', 'yes'), w.answer('q1', 'yes')])
    await w.answer('q1', 'yes')
    await w.answer('q1', 'no')
    expect([w.memories().length, w.lines.length, w.after().length, w.changed()]).toEqual([1, 1, 1, 2])
  })

  test('chiave assente: nessuna azione, nessun evento, nessuna riga', async () => {
    const w = await world()
    await w.answer('mai-scritta', 'yes')
    expect([w.events, w.lines, w.memories(), w.changed()]).toEqual([[], [], [], 0])
  })

  for (const [label, typed, context, source, tail] of [
    ['cambiato, con spazi ai bordi', `  ${HAND} \n`, HAND, 'explicit', ` [context «${HAND}», indicato da te]`],
    ['uguale a quello della domanda', `  ${CTX} `, CTX, 'gate', ''],
    ['vuoto', '', CTX, 'gate', ''],
    ['di soli spazi', ' \t ', CTX, 'gate', ''],
    ['assente', undefined, CTX, 'gate', ''],
  ] as const)
    test(`Sì, context del campo ${label}: ${source}`, async () => {
      const w = await asked()
      await w.answer('q1', 'yes', typed)
      expect(sentContext(w.memories()[0])).toBe(context)
      expect(w.lines).toEqual([`Hindsight: memoria salvata — ${PREVIEW}${tail}`])
      expect(w.after()).toEqual([consentOf({ status: 200, context, context_source: source })])
    })

  test('Sì, context del campo con un segreto: redatto nella POST, nella riga e nel log', async () => {
    const secret = `ghp_${'a1B2'.repeat(9)}`
    const typed = `deploy con il token ${secret}`
    expect(redact(typed)).not.toContain(secret)
    const w = await asked()
    await w.answer('q1', 'yes', typed)
    expect(sentContext(w.memories()[0])).toBe(redact(typed))
    expect(w.after()).toEqual([consentOf({ status: 200, context: redact(typed), context_source: 'explicit' })])
    expect(JSON.stringify([w.memories(), w.lines, w.events])).not.toContain(secret)
  })

  for (const [label, o, source, etichetta] of [
    ['proposta del modello', { gate: NO_CONTEXT }, 'proposal', 'proposto dal modello'],
    ['riga di ripiego', { gate: NO_CONTEXT, propose: 'network' }, 'fallback', 'ricavato da repo/branch'],
  ] as const)
    test(`Sì con il context della domanda da ${label}: etichetta «${etichetta}»`, async () => {
      const w = await asked(o)
      const q = w.stored()
      expect(q.contextSource).toBe(source)
      await w.answer('q1', 'yes')
      expect(sentContext(w.memories()[0])).toBe(q.context)
      expect(w.lines).toEqual([`Hindsight: memoria salvata — ${q.preview} [context «${q.context}», ${etichetta}]`])
      expect(w.after()).toEqual([consentOf({ status: 200, context: q.context, context_source: source })])
    })

  test('la riga porta la preview intera', async () => {
    const preview = '😀'.repeat(400)
    const w = await asked({ gate: { ...UNCERTAIN, preview } })
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual([`Hindsight: memoria salvata — ${preview}`])
  })

  for (const [label, reply, error] of [
    ['http 500', { status: 500, text: 'boom' }, 'http 500'],
    ['rete', 'network', 'network'],
  ] as const)
    test(`Sì con la POST fallita (${label}): la domanda torna con lo stesso id e il context scelto, riga, retain_consent error`, async () => {
      const w = await asked({ post: [reply] })
      const q = w.stored()
      await w.answer('q1', 'yes', HAND)
      expect(w.questions()).toEqual([QKEY])
      expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, context: HAND, contextSource: 'explicit' }))
      expect(w.lines).toEqual([`Hindsight: salvataggio della memoria in attesa NON riuscito — ${error}. La domanda resta aperta: rispondi Sì per riprovare.`])
      expect(w.after()).toEqual([consentOf({ action: 'error', context: HAND, context_source: 'explicit', error, restored: true })])
      expect([w.changed(), w.notArrived()]).toEqual([3, 0])
    })

  test('dopo una POST fallita un altro Sì riprova: stesso context, ancora explicit, una POST riuscita', async () => {
    const w = await asked({ post: [{ status: 503, text: '' }] })
    await w.answer('q1', 'yes', HAND)
    // La UI rimanda il testo del campo, che ora è il context della domanda.
    await w.answer('q1', 'yes', HAND)
    expect(w.memories().map(sentContext)).toEqual([HAND, HAND])
    expect(w.lines[1]).toBe(`Hindsight: memoria salvata — ${PREVIEW} [context «${HAND}», indicato da te]`)
    expect(last(w.events)).toEqual(consentOf({ status: 200, context: HAND, context_source: 'explicit' }))
    expect([w.questions(), w.notArrived()]).toEqual([[], 0])
  })

  test('un Sì arrivato mentre la domanda sta tornando nello store non fa niente; un Sì dopo il ripristino riprova', async () => {
    const w = await asked({ post: [{ status: 503, text: '' }] })
    let release = () => {}
    w.fails.hold = new Promise<void>(r => (release = r))
    const first = w.answer('q1', 'yes')
    await tick()
    // La POST è fallita e la scrittura del ripristino è in sospeso: la domanda non è ancora tornata.
    expect([w.memories().length, w.questions()]).toEqual([1, []])
    const second = w.answer('q1', 'yes')
    await tick()
    release()
    await Promise.all([first, second])
    expect([w.memories().length, w.questions(), w.lines.length]).toEqual([1, [QKEY], 1])
    w.fails.hold = undefined
    await w.answer('q1', 'yes')
    expect([w.memories().length, w.questions()]).toEqual([2, []])
    expect(last(w.events)).toEqual(consentOf({ status: 200, context: CTX, context_source: 'gate' }))
  })

  test('POST fallita e store che rifiuta il ripristino: restored false, riga senza la seconda frase, retain_error', async () => {
    const w = await asked({ post: [{ status: 500, text: '' }] })
    w.fails.set = true
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual(['Hindsight: salvataggio della memoria in attesa NON riuscito — http 500.'])
    expect(w.after()).toEqual([questionError(`set ${QKEY}: store pieno`), consentOf({ action: 'error', context: CTX, context_source: 'gate', error: 'http 500', restored: false })])
    expect([w.questions(), w.changed(), w.notArrived()]).toEqual([[], 2, 0])
  })

  test('sessione chiusa durante la POST, poi fallita: la domanda non torna (session closed)', async () => {
    let reply: (r: Reply) => void = () => {}
    const w = await asked({ post: [new Promise<Reply>(r => (reply = r))] })
    const answering = w.answer('q1', 'yes')
    await tick()
    expect(w.memories()).toHaveLength(1)
    await w.state?.seal()
    reply({ status: 500, text: '' })
    await answering
    expect(w.after()).toEqual([questionError(`set ${QKEY}: session closed`), consentOf({ action: 'error', context: CTX, context_source: 'gate', error: 'http 500', restored: false })])
    expect(w.questions()).toEqual([])
  })

  test('sessione già chiusa (/clear, session.end): nessuna POST, la domanda resta, retain_error', async () => {
    const w = await asked()
    await w.state?.seal()
    await w.answer('q1', 'yes')
    expect(w.after()).toEqual([questionError(`delete ${QKEY}: session closed`)])
    expect([w.memories(), w.lines, w.questions()]).toEqual([[], [], [QKEY]])
  })

  test('senza stato della sessione: retain_error, nessuna POST', async () => {
    const w = await world({ noState: true })
    await w.answer('q1', 'yes')
    expect(w.events).toEqual([questionError(`get ${QKEY}: no session state`)])
    expect([w.memories(), w.lines]).toEqual([[], []])
  })

  for (const [field, value] of [
    ['createdAt', { kind: 'save' }],
    ['kind', { kind: 'invalidate', createdAt: AT, reason: 'r', memories: [] }],
  ] as const)
    test(`domanda con forma non valida (${field}): resta cancellata, retain_error, nessuna POST`, async () => {
      const w = await world()
      w.data.set(QKEY, value)
      await w.answer('q1', 'yes')
      expect(w.events).toEqual([questionError(`format: ${field}`)])
      expect([w.memories(), w.lines, w.questions(), w.changed()]).toEqual([[], [], [], 1])
    })

  for (const mode of ['shadow', 'off'] as const)
    test(`retain_mode passato a ${mode} dopo la domanda: la POST e la riga ci sono lo stesso, l evento porta ${mode}`, async () => {
      const w = await asked()
      await w.answer('q1', 'yes', undefined, cfg({ retain_mode: mode }))
      expect([w.memories().length, w.lines.length]).toEqual([1, 1])
      expect(w.after()).toEqual([consentOf({ mode, status: 200, context: CTX, context_source: 'gate' })])
    })

  test('wait_ms: i millisecondi dalla creazione della domanda alla risposta', async () => {
    let t = NOW
    const w = await asked({ now: async () => t })
    t = NOW + 4200
    await w.answer('q1', 'no')
    expect(w.after()).toEqual([consentOf({ answer: 'no', action: 'discarded', wait_ms: 4200 })])
  })

  test('wait_ms si ferma all arrivo della risposta: il tempo passato dopo, nello store, non conta', async () => {
    let t = NOW
    // changed() arriva dopo che la domanda è tolta dallo store: l'orologio avanza lì.
    const w = await asked({ now: async () => t, changed: () => void (t = NOW + 9000) })
    t = NOW + 4200
    await w.answer('q1', 'no')
    expect(w.after()).toEqual([consentOf({ answer: 'no', action: 'discarded', wait_ms: 4200 })])
  })

  // Con un orologio che lancia in modo sincrono il client HTTP dà network senza richiesta (fetchWithin): la risposta
  // non deve lanciare né perdere la domanda.
  test('un orologio che lancia prima di dare la promessa: wait_ms null, la risposta non lancia e la domanda torna nello store', async () => {
    let broken = false
    const w = await asked({
      now: () => {
        if (broken) throw new Error('orologio rotto')
        return Promise.resolve(NOW)
      },
    })
    broken = true
    expect(await w.answer('q1', 'yes')).toBeUndefined()
    expect(w.questions()).toEqual([QKEY])
    expect(w.after()).toEqual([consentOf({ action: 'error', context: CTX, context_source: 'gate', error: 'network', restored: true, wait_ms: null })])
    expect(await w.answer('q1', 'no')).toBeUndefined()
    expect(last(w.events)).toEqual(consentOf({ answer: 'no', action: 'discarded', wait_ms: null }))
  })

  test('un orologio che rifiuta alla risposta: wait_ms null e la POST parte lo stesso', async () => {
    let broken = false
    const w = await asked({
      now: async () => {
        if (broken) throw new Error('orologio rotto')
        return NOW
      },
    })
    broken = true
    await w.answer('q1', 'yes')
    expect(w.memories()).toHaveLength(1)
    expect(w.after()).toEqual([consentOf({ status: 200, context: CTX, context_source: 'gate', wait_ms: null })])
  })

  test('remote con credenziali: la domanda ricorda lo slug nascosto; nel log il context ha il segnaposto, nella POST e nella riga il testo vero', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const typed = 'lavoro su repo?token=abc123secretvalue oggi'
    expect(redact(typed)).toBe(typed)
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote }, post: [{ status: 500, text: '' }] })
    expect(w.stored().slugHidden).toBe(true)
    // Riga di ripiego con lo slug, POST fallita: la domanda torna e ricorda ancora lo slug nascosto.
    await w.answer('q1', 'yes')
    expect(last(w.events)?.fields).toMatchObject({ action: 'error', context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'fallback', restored: true })
    expect(w.stored().slugHidden).toBe(true)
    // Testo della persona con lo slug dentro.
    await w.answer('q1', 'yes', typed)
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: 'lavoro su [REDACTED] oggi', context_source: 'explicit' })
    expect(sentContext(w.memories()[1])).toBe(typed)
    expect(w.lines[1]).toContain(`«${typed}»`)
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  test('remote con credenziali, slug scritto nella forma codificata dell URL del bank: nel log il segnaposto, nella POST il testo vero', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const typed = 'bank repo%3Ftoken%3Dabc123secretvalue del progetto'
    expect(redact(typed)).toBe(typed)
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote } })
    await w.answer('q1', 'yes', typed)
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: 'bank [REDACTED] del progetto', context_source: 'explicit' })
    expect(sentContext(w.memories()[0])).toBe(typed)
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  test('remote con credenziali, escape dello slug con cifre esadecimali minuscole: nel log il segnaposto', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const typed = 'bank repo%3ftoken%3dabc123secretvalue del progetto'
    expect(redact(typed)).toBe(typed)
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote } })
    await w.answer('q1', 'yes', typed)
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: 'bank [REDACTED] del progetto', context_source: 'explicit' })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  test('slug che redact toglie solo in parte: il campo confermato com è non lascia il resto dello slug nel log, nemmeno al Sì dopo una POST fallita', async () => {
    const token = `ghp_${'a1B2'.repeat(9)}`
    const remote = `https://git.example.com/org/repo?token=${token}&key=abc123secretvalue`
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote }, post: [{ status: 500, text: '' }] })
    const q = w.stored()
    expect([q.slugHidden, q.contextSource]).toEqual([true, 'fallback'])
    // redact toglie il token e lascia il resto dello slug: il testo del campo non è più uguale al context della domanda.
    expect(redact(q.context)).toContain('key=abc123secretvalue')
    expect(redact(q.context)).not.toContain(token)
    await w.answer('q1', 'yes', q.context)
    expect(last(w.events)?.fields).toMatchObject({ action: 'error', context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'explicit', restored: true })
    expect(sentContext(w.memories()[0])).toBe(redact(q.context))
    // La domanda è tornata con il testo redatto, che non contiene più lo slug intero.
    await w.answer('q1', 'yes')
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'explicit' })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
    expect(JSON.stringify(w.events)).not.toContain(token)
  })

  test('una riga che lancia: retain_error con where notice, retain_consent esce lo stesso', async () => {
    const w = await asked({
      uiLog: () => {
        throw new Error('ui rotta')
      },
    })
    await w.answer('q1', 'yes')
    expect(w.after()).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', error: 'ui rotta', where: 'notice' } }, consentOf({ status: 200, context: CTX, context_source: 'gate' })])
  })

  test('changed() e log che lanciano non fanno rifiutare la risposta: la POST parte', async () => {
    const w = await asked({
      changed: () => {
        throw new Error('ui rotta')
      },
    })
    const log = () => {
      throw new Error('log rotto')
    }
    expect(await answerQuestion({ ...w.ports, state: w.state, log }, cfg(), ID, 'q1', 'yes')).toBeUndefined()
    expect([w.memories().length, w.questions()]).toEqual([1, []])
  })

  test('una porta che lancia durante la POST vale come POST fallita: la domanda torna nello store', async () => {
    const w = await asked()
    const ports = {
      ...w.ports,
      state: w.state,
      get http(): never {
        throw new Error('porta rotta')
      },
    }
    await answerQuestion(ports, cfg(), ID, 'q1', 'yes')
    expect(w.questions()).toEqual([QKEY])
    expect(w.after()).toEqual([consentOf({ action: 'error', context: CTX, context_source: 'gate', error: 'porta rotta', restored: true })])
    expect(w.lines).toEqual(['Hindsight: salvataggio della memoria in attesa NON riuscito — porta rotta. La domanda resta aperta: rispondi Sì per riprovare.'])
  })
})
