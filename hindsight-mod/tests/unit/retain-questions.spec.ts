import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import type { Banks } from '../../src/core/banks'
import { type Config, resolveConfig } from '../../src/core/config'
import { type GatePorts, type RetainEvent, type RetainGate, retainGate } from '../../src/core/retain'
import { JEV_QUESTIONS, type Judged } from '../../src/core/retain-jev'
import { redact } from '../../src/core/redact'
import { answerQuestion, askToSave, fallbackContext, type InvalidateQuestion, openQuestions, PROPOSE_PROMPT, PROPOSE_SCHEMA, type SaveQuestion } from '../../src/core/retain-questions'
import { openSession } from '../../src/core/session-state'
import type { GitInfo, HttpInit, SessionRepo, StorePort } from '../../src/ports/ports'
import { versions } from './versions'

// Domande di salvataggio e di ritiro (spec/retain/spec.md §10, §12, §13, §14, §16, «Decisioni sui test», domande e
// context): scrittura con lo stato della sessione su uno store finto, context iniziale, proposta del modello,
// openQuestions, risposte. Niente rete.

type Pending = { api_url: string; preview: string; payload: { items: Record<string, unknown>[] } }
type Memory = { id: string; text: string; document_id?: string }
type VectorMemory = Memory & { bank_url: string }
type PostCase = {
  nome: string
  session_id: string
  git: { repo: string; branch: string; commit: string }
  bank_di_scrittura: string
  risposta_gate: Record<string, unknown> & { contradicted: number[] }
  pending_del_legacy: { retain?: Pending[]; ritiro?: (VectorMemory & { reason: string })[] }
  finestra_grezza?: string
}
type Ritiro = {
  nome: string
  memorie: VectorMemory[]
  motivo: string
  richieste: { method: string; url: string; timeout_s: number; headers: Record<string, string>; body: Record<string, string> }[]
  esito: { action: string; memories: VectorMemory[]; invalidated?: VectorMemory[]; restored?: boolean }
  tornate_in_attesa: VectorMemory[] | null
}
const ROOT = new URL('../../../', import.meta.url)
const VETTORI = JSON.parse(readFileSync(new URL('fixtures/retain/vettori-legacy.json', ROOT), 'utf8'))
const POST: PostCase[] = VETTORI.post.casi
const RIPIEGO: { metadata: Record<string, string>; context: string }[] = VETTORI.context_di_ripiego
const RITIRI: Ritiro[] = VETTORI.ritiri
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
  setFails?: boolean | string
  noState?: boolean
  // Al posto del contatore; riceve le chiavi delle domande che lo store ha in quel momento.
  changed?: (open: string[]) => void
  // Risposte di POST /memories, una per richiesta nell'ordine; finite quelle, 200.
  post?: (Reply | Promise<Reply>)[]
  // Risposte delle PATCH del ritiro, una per richiesta nell'ordine; finite quelle, 200.
  patch?: Reply[]
  // Risposte del GET di una memoria prima del ritiro, per id e nell'ordine; finite quelle, 200 con il testo del recall e
  // state valid.
  read?: Record<string, Reply[]>
  // Candidati del recall per bank (un bank che manca non ne ha); senza, ogni bank dà la stessa memoria.
  recall?: Record<string, Memory[]>
  // I fatti di /memories/list per document_id, per il completamento per documento; senza, la lista risponde 404.
  list?: Record<string, Memory[]>
  // Gli id delle domande, nell'ordine; finiti quelli, q1, q2, …
  ids?: string[]
  uiLog?: (line: string) => void
}

// Store finto in memoria con lo stato vero della sessione sopra. OpenAI dà `o.gate` al gate e `o.propose` alla proposta
// (di default una proposta valida); lo sleep scade solo dopo la richiesta della proposta con `o.propose` timeout, o dopo
// una PATCH o un GET di una memoria con la risposta timeout.
async function world(o: Options = {}) {
  const data = new Map<string, unknown>()
  // set: la scrittura di una domanda rifiuta (con una stringa, solo la chiave che finisce così); hold: la scrittura di
  // una domanda aspetta questa promessa.
  const fails: { set: boolean | string; hold?: Promise<void> } = { set: o.setFails ?? false }
  const ver = versions(data)
  const store: StorePort = {
    get: async k => data.get(k),
    set: async (k, v) => {
      if (k.includes(':q:') && (typeof fails.set === 'string' ? k.endsWith(fails.set) : fails.set)) throw new Error('store pieno')
      if (k.includes(':q:')) await fails.hold
      data.set(k, v)
    },
    delete: async k => void data.delete(k),
    keys: async () => [...data.keys()],
    ...ver.port,
  }
  const opened = await openSession(store, ID, { startedAt: 0, seenAt: 0, root: null })
  const events: RetainEvent[] = []
  const calls: { url: string; init: HttpInit | undefined }[] = []
  const proposalSleeps: number[] = []
  const patchSleeps: number[] = []
  const readSleeps: number[] = []
  let proposing = false
  // patching, reading: l'ultima richiesta è una PATCH o il GET di una memoria; expired: la sua risposta è timeout.
  let patching = false
  let reading = false
  let expired = false
  // Il testo di ogni memoria del recall, per la risposta di default del GET di una memoria.
  const recalled = o.recall ? Object.values(o.recall).flat() : [{ id: 'mem-c', text: 'Fatto vecchio' }]
  const texts = new Map([...recalled, ...Object.values(o.list ?? {}).flat()].map(m => [m.id, m.text] as const))
  const reads = new Map(Object.entries(o.read ?? {}).map(([k, v]) => [k, [...v]]))
  let changed = 0
  let n = 0
  let notArrived = 0
  const lines: string[] = []
  const posts = [...(o.post ?? [])]
  const patches = [...(o.patch ?? [])]
  const ids = [...(o.ids ?? [])]
  const isProposal = (init: HttpInit | undefined) => JSON.parse(init?.body ?? '{}').response_format?.json_schema?.name === 'retain_context_proposal'
  // La risposta finta di una richiesta: network lancia, timeout non risponde mai.
  const respond = async (p: Reply) => {
    if (p === 'network') throw new Error('rete giù')
    if (p === 'timeout') return new Promise<never>(() => {})
    return { ...p, ok: p.status >= 200 && p.status < 300 }
  }
  const ports: GatePorts = {
    http: {
      fetch: async (url, init) => {
        calls.push({ url, init })
        proposing = url === OPENAI && isProposal(init)
        patching = init?.method === 'PATCH'
        // GET <bankUrl>/memories/<id codificato>, senza query: la lettura prima del ritiro (la lista ha sempre la query).
        const memory = init?.method === 'GET' ? /\/memories\/([^/?]+)$/.exec(url)?.[1] : undefined
        reading = memory !== undefined
        if (patching) {
          const p = patches.shift() ?? { status: 200, text: '{"success":true}' }
          expired = p === 'timeout'
          return respond(p)
        }
        if (memory !== undefined) {
          const id = decodeURIComponent(memory)
          const p = reads.get(id)?.shift() ?? { status: 200, text: JSON.stringify({ id, text: texts.get(id) ?? '', state: 'valid' }) }
          expired = p === 'timeout'
          return respond(p)
        }
        if (proposing) return respond(o.propose ?? reply({ context: 'dominio proposto' }))
        if (url === OPENAI) return { ...reply(o.gate ?? UNCERTAIN), ok: true }
        if (url === TYPESAFE) return { status: 200, ok: true, text: PASS }
        if (url.endsWith('/memories/recall')) {
          const bank = decodeURIComponent(url.split('/').at(-3) ?? '')
          return { status: 200, ok: true, text: JSON.stringify({ results: o.recall ? (o.recall[bank] ?? []) : [{ id: 'mem-c', text: 'Fatto vecchio' }] }) }
        }
        if (url.endsWith('/memories')) return respond((await posts.shift()) ?? { status: 200, text: '{"success":true}' })
        if (o.list && url.includes('/memories/list?')) {
          const items = o.list[new URL(url).searchParams.get('document_id') ?? ''] ?? []
          return { status: 200, ok: true, text: JSON.stringify({ items, total: items.length }) }
        }
        return { status: 404, ok: false, text: '' }
      },
    },
    clock: {
      now: o.now ?? (async () => NOW),
      sleep: ms => {
        if (patching || reading) {
          if (patching) patchSleeps.push(ms)
          else readSleeps.push(ms)
          return expired ? Promise.resolve() : new Promise(() => {})
        }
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
    ui: { available: async () => o.available ?? true, log: o.uiLog ?? (line => void lines.push(line)), changed: () => (o.changed ? o.changed(questions()) : void changed++) },
    log: ev => void events.push(ev),
    notArrived: () => void notArrived++,
    id: () => ids.shift() ?? `q${++n}`,
  }
  const run = (c: Config = cfg()) => retainGate(ports, c, ID, WINDOW)
  // La risposta della persona alla domanda `id`, con lo stato vero della sessione.
  const answer = (id: string, a: 'yes' | 'no', context?: string, c: Pick<Config, 'retain_mode'> = cfg()) =>
    answerQuestion({ ...ports, state: o.noState ? undefined : opened.state }, c, ID, id, a, context)
  const memories = () => calls.filter(c => c.url.endsWith('/memories'))
  const patched = () => calls.filter(c => c.init?.method === 'PATCH')
  // Le letture e le PATCH del ritiro, nell'ordine, come «GET <url>» e «PATCH <url>».
  const retireCalls = () => calls.filter(c => c.init?.method === 'PATCH' || (c.init?.method === 'GET' && /\/memories\/[^/?]+$/.test(c.url))).map(c => `${c.init?.method} ${c.url}`)
  const openai = () => calls.filter(c => c.url === OPENAI)
  const proposals = () => openai().filter(c => isProposal(c.init))
  // La domanda come sta nello store, con l'ordine delle chiavi.
  const stored = (id = 'q1') => JSON.parse(JSON.stringify(data.get(`s:${ID}:q:${id}`) ?? null))
  const questions = () => [...data.keys()].filter(k => k.includes(':q:'))
  return {
    ports,
    store,
    data,
    ver,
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
    patched,
    patchSleeps,
    retireCalls,
    readSleeps,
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
      // Con una contraddizione la domanda di ritiro sta dopo, con la sua chiave.
      expect(w.questions()).toEqual([`s:${c.session_id}:q:q1`, ...(c.pending_del_legacy.ritiro ? [`s:${c.session_id}:q:q2`] : [])])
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
    const { open } = await openQuestions({ store: w.store, log: () => {} }, cfg(), ID)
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

// Uno skip del gate che smentisce il candidato 0, e un uncertain che lo smentisce: domanda di salvataggio e di ritiro.
const CONTRADICTED = caseOf('skip_con_contraddizione').risposta_gate
const BOTH = caseOf('uncertain_con_contraddizione').risposta_gate
const CORE_URL = 'http://127.0.0.1:9/v1/default/banks/trinity-project'
// Il nome del bank di un URL del vettore: l'ultimo segmento.
const bankOf = (url: string) => decodeURIComponent(url.slice(url.lastIndexOf('/') + 1))
const names = (events: RetainEvent[]) => events.map(e => e.name)

describe('domanda di ritiro, vettori post', () => {
  const cases = [
    ['retain_con_contraddizione', 'q1', ['retain_gate', 'retain', 'retain_result', 'invalidate_question']],
    ['skip_con_contraddizione', 'q1', ['retain_gate', 'retain_skip', 'invalidate_question']],
    ['uncertain_con_contraddizione', 'q2', ['retain_gate', 'retain_question', 'invalidate_question']],
  ] as const

  test('i casi con una contraddizione sono 3', () => {
    expect(POST.filter(c => c.pending_del_legacy.ritiro).map(c => c.nome)).toEqual(cases.map(c => c[0]))
  })

  for (const [nome, id, events] of cases)
    test(`${nome}: memorie da ritirare e motivo del legacy, nella forma del §12 con le chiavi in ordine`, async () => {
      const c = caseOf(nome)
      const want = c.pending_del_legacy.ritiro ?? []
      const reason = want[0]?.reason
      const bank = bankOf(want[0]?.bank_url ?? '')
      // Il vettore non registra la risposta del recall: agli indici di contradicted stanno le sue memorie.
      const at = c.risposta_gate.contradicted
      const candidates = Array.from({ length: Math.max(...at) + 1 }, (_, i) => {
        const m = want[at.indexOf(i)]
        return m ? { id: m.id, text: m.text } : { id: `altra-${i}`, text: `Un altro fatto ${i}` }
      })
      const w = await world({ gate: c.risposta_gate, git: { branch: c.git.branch, commit: c.git.commit }, recall: { [bank]: candidates } })
      await w.run(cfg({ retain_bank: c.bank_di_scrittura }))
      expect(names(w.events)).toEqual([...events])
      expect(w.events[0]?.fields.invalidate).toBe('ask')
      expect(w.questions().at(-1)).toBe(`s:${c.session_id}:q:${id}`)
      const q = w.stored(id)
      expect([Object.keys(q), q.memories.map(Object.keys)]).toEqual([['kind', 'createdAt', 'reason', 'memories'], want.map(() => ['id', 'text', 'bank', 'bankUrl'])])
      expect(q).toEqual({ kind: 'invalidate', createdAt: AT, reason, memories: want.map(m => ({ id: m.id, text: m.text, bank, bankUrl: m.bank_url })) })
      expect(last(w.events)).toEqual({ name: 'invalidate_question', fields: { session: SHORT, mode: 'live', id, ids: want.map(m => m.id), reason } })
    })
})

describe('domanda di ritiro', () => {
  const skipOf = (error: string): RetainEvent => ({ name: 'invalidate_skip', fields: { session: SHORT, mode: 'live', reason: 'no_pending', error } })

  test('evento invalidate_question con i campi esatti, reason ai primi 300 code point; changed() una volta; nessuna PATCH e nessuna riga', async () => {
    const reason = '😀'.repeat(400)
    const w = await world({ gate: { ...CONTRADICTED, contradiction_reason: reason } })
    await w.run()
    expect(names(w.events)).toEqual(['retain_gate', 'retain_skip', 'invalidate_question'])
    expect(last(w.events)).toEqual({ name: 'invalidate_question', fields: { session: SHORT, mode: 'live', id: 'q1', ids: ['mem-c'], reason: '😀'.repeat(300) } })
    expect(w.stored()).toEqual({ kind: 'invalidate', createdAt: AT, reason, memories: [{ id: 'mem-c', text: 'Fatto vecchio', bank: 'hindsight-mod', bankUrl: BANK_URL }] })
    expect([w.changed(), w.patched(), w.lines]).toEqual([1, [], []])
  })

  test('un segreto a cavallo dei 300 code point del motivo: il motivo nasce redatto, prima del taglio nel log', async () => {
    // Tagliato a 300 resta ghp_ con 10 caratteri, che la redazione del log non riconosce più.
    const reason = `${'a'.repeat(285)} ghp_${'A'.repeat(30)}`
    const w = await world({ gate: { ...CONTRADICTED, contradiction_reason: reason } })
    await w.run()
    expect(last(w.events)?.fields.reason).toBe(`${'a'.repeat(285)} [REDACTED]`)
    expect(w.stored().reason).toBe(`${'a'.repeat(285)} [REDACTED]`)
  })

  test('bank e URL veri di ogni candidato, nell ordine della lista contradicted del gate', async () => {
    const recall = { 'hindsight-mod': [{ id: 'a', text: 'Uno' }], 'trinity-project': [{ id: 'b', text: 'Due' }] }
    const w = await world({ gate: { ...CONTRADICTED, contradicted: [1, 0] }, recall })
    await w.run()
    expect(w.stored().memories).toEqual([
      { id: 'b', text: 'Due', bank: 'trinity-project', bankUrl: CORE_URL },
      { id: 'a', text: 'Uno', bank: 'hindsight-mod', bankUrl: BANK_URL },
    ])
    expect(last(w.events)?.fields.ids).toEqual(['b', 'a'])
  })

  test('un changed() che lancia non ferma il lavoro: la domanda resta e invalidate_question esce', async () => {
    const w = await world({
      gate: CONTRADICTED,
      changed: () => {
        throw new Error('ui rotta')
      },
    })
    expect(await w.run()).toBeUndefined()
    expect(w.questions()).toHaveLength(1)
    expect(last(w.events)?.name).toBe('invalidate_question')
  })

  for (const [label, o, error] of [
    ['store che rifiuta', { setFails: true }, `set s:${ID}:q:q1: store pieno`],
    ['senza stato della sessione', { noState: true }, `set s:${ID}:q:q1: no session state`],
    ['un orologio che rifiuta', { now: () => Promise.reject(new Error('orologio fermo')) }, 'orologio fermo'],
  ] as const)
    test(`scrittura fallita (${label}): invalidate_skip no_pending con l errore, nessuna domanda, changed() mai`, async () => {
      const w = await world({ ...o, gate: CONTRADICTED })
      await w.run()
      expect(names(w.events)).toEqual(['retain_gate', 'retain_skip', 'invalidate_skip'])
      expect(last(w.events)).toEqual(skipOf(error))
      expect([w.questions(), w.changed()]).toEqual([[], 0])
    })

  // L'orologio lancia prima di dare la promessa, e solo dopo il gate: armed parte da available(), l'ultima porta
  // chiamata prima delle domande. once: lancia una volta sola, poi torna a funzionare.
  const brokenClock = (once: boolean) => {
    let armed = false
    const now = () => {
      if (!armed) return Promise.resolve(NOW)
      armed = !once
      throw new Error('orologio rotto')
    }
    return { now, arm: (w: Awaited<ReturnType<typeof world>>) => void (w.ports.ui.available = async () => (armed = true)) }
  }

  test('un orologio che lancia in modo sincrono alla domanda di ritiro: invalidate_skip no_pending, non un errore del gate', async () => {
    const clock = brokenClock(false)
    const w = await world({ gate: CONTRADICTED, now: clock.now })
    clock.arm(w)
    await w.run()
    expect(names(w.events)).toEqual(['retain_gate', 'retain_skip', 'invalidate_skip'])
    expect(last(w.events)).toEqual(skipOf('orologio rotto'))
    expect([w.questions(), w.changed()]).toEqual([[], 0])
  })

  test('un orologio che lancia in modo sincrono solo alla domanda di salvataggio: retain_skip no_pending, poi la domanda di ritiro si scrive', async () => {
    const clock = brokenClock(true)
    const w = await world({ gate: BOTH, now: clock.now })
    clock.arm(w)
    await w.run()
    expect(w.events.map(e => [e.name, e.fields.reason, e.fields.error])).toEqual([
      ['retain_gate', 'borderline', null],
      ['retain_skip', 'no_pending', 'orologio rotto'],
      ['invalidate_question', 'Motivo', undefined],
    ])
    expect(w.questions().map(k => w.data.get(k))).toEqual([expect.objectContaining({ kind: 'invalidate' })])
  })

  test('sessione chiusa (/clear, session.end, reload): invalidate_skip no_pending con session closed', async () => {
    const w = await world({ gate: CONTRADICTED })
    await w.state?.seal()
    await w.run()
    expect(last(w.events)).toEqual(skipOf(`set s:${ID}:q:q1: session closed`))
    expect([w.questions(), w.changed()]).toEqual([[], 0])
  })

  test('stesso turno: la domanda di salvataggio prima e quella di ritiro dopo, anche con lo stesso orario e un id che viene prima', async () => {
    const w = await world({ gate: BOTH, ids: ['z', 'a'] })
    await w.run()
    expect(w.events.map(e => [e.name, e.fields.id])).toEqual([['retain_gate', undefined], ['retain_question', 'z'], ['invalidate_question', 'a']])
    const { open } = await openQuestions({ store: w.store, log: () => {} }, cfg(), ID)
    expect(open.map(q => [q.id, q.question.kind, q.question.createdAt])).toEqual([['z', 'save', AT], ['a', 'invalidate', AT]])
    expect(w.changed()).toBe(2)
  })

  test('stesso turno con un orologio che torna indietro a ogni lettura: il ritiro prende il createdAt del salvataggio e resta dopo', async () => {
    let t = NOW
    const w = await world({ gate: BOTH, ids: ['z', 'a'], now: async () => t-- })
    await w.run()
    const { open } = await openQuestions({ store: w.store, log: () => {} }, cfg(), ID)
    expect(open.map(q => [q.id, q.question.kind])).toEqual([['z', 'save'], ['a', 'invalidate']])
    expect(open[1]?.question.createdAt).toBe(open[0]?.question.createdAt)
  })

  // Decisione dell'utente su ICH-259: il ritiro si chiede anche quando il salvataggio salta.
  for (const [reason, o, more, id] of [
    ['no_pending', { setFails: ':q:q1' }, {}, 'q2'],
    ['consent_drop', {}, { consent_retain_uncertain: 'drop' }, 'q1'],
  ] as const)
    test(`salvataggio saltato per ${reason}: la domanda di ritiro si scrive lo stesso`, async () => {
      const w = await world({ ...o, gate: BOTH })
      await w.run(cfg(more))
      expect(w.events.map(e => [e.name, e.name === 'retain_skip' ? e.fields.reason : e.fields.id])).toEqual([['retain_gate', undefined], ['retain_skip', reason], ['invalidate_question', id]])
      expect([w.questions(), w.stored(id).kind, w.changed()]).toEqual([[qk(id)], 'invalidate', 1])
    })

  test('in shadow nessuna domanda di ritiro: retain_gate dice invalidate ask e nient altro', async () => {
    const w = await world({ gate: CONTRADICTED })
    await w.run(cfg({ retain_mode: 'shadow' }))
    expect(w.events.map(e => [e.name, e.fields.mode, e.fields.invalidate])).toEqual([['retain_gate', 'shadow', 'ask'], ['retain_skip', 'shadow', undefined]])
    expect([w.questions(), w.changed(), w.patched(), w.lines]).toEqual([[], 0, [], []])
  })

  test('remote con credenziali, slug ripetuto dal gate nel motivo: nel log di invalidate_question il segnaposto, nello store il motivo vero', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const reason = 'ora il bank è repo?token=abc123secretvalue'
    const w = await world({ gate: { ...CONTRADICTED, contradiction_reason: reason }, repo: { root: '/w/repo', remote } })
    await w.run()
    expect(w.stored().reason).toBe(reason)
    expect(last(w.events)).toEqual({ name: 'invalidate_question', fields: { session: SHORT, mode: 'live', id: 'q1', ids: ['mem-c'], reason: 'ora il bank è [REDACTED]' } })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  // Lo slug nascosto finisce con il nome di una chiave: il motivo nasce redatto (ADR 0034) e redact toglie, con il
  // valore, anche la fine dello slug. Il frammento dello slug che resta è il limite accettato nell'ADR 0034.
  test('slug nascosto che fa da chiave di un segreto nel motivo: nato redatto, nel log e nello store né valore né slug intero', async () => {
    const remote = 'https://git.example.com/org/repo?password'
    const reason = 'ora vale repo?password=abcdefgh1234 e non altro'
    const w = await world({ gate: { ...CONTRADICTED, contradiction_reason: reason }, repo: { root: '/w/repo', remote } })
    await w.run()
    expect(w.stored().reason).toBe('ora vale repo?[REDACTED] e non altro')
    expect(last(w.events)).toEqual({ name: 'invalidate_question', fields: { session: SHORT, mode: 'live', id: 'q1', ids: ['mem-c'], reason: 'ora vale repo?[REDACTED] e non altro' } })
    const logged = JSON.stringify(w.events)
    expect([logged.includes('abcdefgh1234'), logged.includes('repo?password')]).toEqual([false, false])
  })

  // Il gate comprime gli spazi del motivo, lo slug li tiene: la maschera deve trovare lo slug anche così.
  test('slug nascosto con due spazi di fila, ripetuto dal gate con uno solo: nel log il segnaposto, nello store il motivo del gate', async () => {
    const remote = 'https://git.example.com/org/my  repo?token=abc123secretvalue'
    const w = await world({ gate: { ...CONTRADICTED, contradiction_reason: 'ora il bank è my  repo?token=abc123secretvalue' }, repo: { root: '/w/repo', remote } })
    await w.run()
    expect(w.stored().reason).toBe('ora il bank è my repo?token=abc123secretvalue')
    expect(last(w.events)?.fields.reason).toBe('ora il bank è [REDACTED]')
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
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
// Una domanda di ritiro valida con createdAt `at`.
const MEMORY = { id: 'm1', text: 't', bank: 'b', bankUrl: 'http://h/v1/default/banks/b' }
const invalidation = (at: string, more: Record<string, unknown> = {}): InvalidateQuestion & Record<string, unknown> => ({ kind: 'invalidate', createdAt: at, reason: 'r', memories: [MEMORY], ...more })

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
    ...versions(data).port,
  }
  const events: RetainEvent[] = []
  const read = () => openQuestions({ store, log: ev => void events.push(ev) }, cfg(), ID)
  const list = async () => (await read()).open
  return { data, store, events, list, read }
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
    ['kind', { ...question(AT), kind: 'altro' }],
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

  test('keys che rifiuta: lista vuota ma non completa, e retain_error', async () => {
    const s = storeOf({ [qk('a')]: question(AT) }, { keys: 'boom' })
    expect(await s.read()).toEqual({ open: [], complete: false })
    expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', error: `keys s:${ID}:q:*: boom`, where: 'questions' } }])
  })

  test('get che rifiuta: la chiave resta nello store e non entra nella lista, le altre sì; la lista non è completa', async () => {
    const s = storeOf({ [qk('a')]: question(AT), [qk('rotta')]: question(AT) }, { get: ':q:rotta' })
    const r = await s.read()
    expect(r.open.map(q => q.id)).toEqual(['a'])
    expect(r.complete).toBe(false)
    expect(s.data.has(qk('rotta'))).toBe(true)
    expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', id: 'rotta', error: `get ${qk('rotta')}: lettura rotta`, where: 'questions' } }])
  })

  test('delete che rifiuta: due retain_error (forma e cancellazione), la chiave resta; la lista è completa', async () => {
    const s = storeOf({ [qk('bad')]: { kind: 'save' } }, { delete: ':q:bad' })
    expect(await s.read()).toEqual({ open: [], complete: true })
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
    const r = await openQuestions({ store, log: ev => void events.push(ev) }, cfg(), ID)
    expect([r.open.map(q => q.id), r.complete]).toEqual([['a'], true])
    expect(events).toEqual([])
  })

  test('un log che lancia non fa rifiutare openQuestions', async () => {
    const s = storeOf({ [qk('bad')]: 1 })
    const log = () => {
      throw new Error('log rotto')
    }
    expect(await openQuestions({ store: s.store, log }, cfg(), ID)).toEqual({ open: [], complete: true })
    expect(s.data.size).toBe(0)
  })

  test('slugHidden vero resta nella domanda', async () => {
    const s = storeOf({ [qk('a')]: question(AT, { slugHidden: true }) })
    expect(await s.list()).toEqual([{ id: 'a', question: question(AT, { slugHidden: true }) }])
    expect(s.events).toEqual([])
  })

  test('le due forme nella stessa fila: createdAt, a parità il salvataggio prima del ritiro, poi l id', async () => {
    const s = storeOf({
      [qk('a')]: invalidation('2026-12-01T10:00:01.000Z'),
      [qk('z')]: question('2026-12-01T10:00:01.000Z'),
      [qk('b')]: invalidation('2026-12-01T10:00:01.000Z'),
      [qk('y')]: question('2026-12-01T10:00:01.000Z'),
      [qk('c')]: invalidation('2026-12-01T10:00:00.000Z'),
    })
    const open = await s.list()
    expect(open.map(q => q.id)).toEqual(['c', 'y', 'z', 'a', 'b'])
    expect(open[0]).toEqual({ id: 'c', question: invalidation('2026-12-01T10:00:00.000Z') })
    expect(s.events).toEqual([])
  })

  test('chiavi in più tollerate nella domanda di ritiro e nelle sue memorie: restano fuori', async () => {
    const s = storeOf({ [qk('a')]: invalidation(AT, { futura: 1, memories: [{ ...MEMORY, futura: 2 }, { ...MEMORY, id: 'm2' }] }) })
    expect(await s.list()).toEqual([{ id: 'a', question: invalidation(AT, { memories: [MEMORY, { ...MEMORY, id: 'm2' }] }) }])
    expect(s.events).toEqual([])
  })

  for (const [field, label, value] of [
    ['kind', 'kind sconosciuto', { ...invalidation(AT), kind: 'altro' }],
    ['createdAt', 'non una data', { ...invalidation(AT), createdAt: 'ieri' }],
    ['createdAt', 'non stringa, prima di reason', { ...invalidation(AT), createdAt: 5, reason: 5 }],
    ['reason', 'non stringa', { ...invalidation(AT), reason: null }],
    ['reason', 'assente, prima di memories', { kind: 'invalidate', createdAt: AT }],
    ['memories', 'non lista', { ...invalidation(AT), memories: 'm1' }],
    ['memories', 'lista vuota', { ...invalidation(AT), memories: [] }],
    ['memories', 'elemento non oggetto', { ...invalidation(AT), memories: [MEMORY, 'm2'] }],
    ['memories.id', 'non stringa', { ...invalidation(AT), memories: [{ ...MEMORY, id: 7 }] }],
    ['memories.id', 'vuoto, nella seconda memoria', { ...invalidation(AT), memories: [MEMORY, { ...MEMORY, id: '' }] }],
    ['memories.id', 'assente, prima di text', { ...invalidation(AT), memories: [{ bank: 'b' }] }],
    ['memories.text', 'non stringa', { ...invalidation(AT), memories: [{ ...MEMORY, text: 1 }] }],
    ['memories.bank', 'null', { ...invalidation(AT), memories: [{ ...MEMORY, bank: null }] }],
    ['memories.bankUrl', 'assente', { ...invalidation(AT), memories: [{ id: 'm1', text: 't', bank: 'b' }] }],
  ] as const)
    test(`domanda di ritiro con forma non valida (${field}, ${label}): fuori dalla lista, cancellata, retain_error`, async () => {
      const s = storeOf({ [qk('a')]: invalidation(AT), [qk('bad')]: value })
      expect((await s.list()).map(q => q.id)).toEqual(['a'])
      expect([...s.data.keys()]).toEqual([qk('a')])
      expect(s.events).toEqual([{ name: 'retain_error', fields: { session: SHORT, mode: 'live', id: 'bad', error: `format: ${field}`, where: 'questions' } }])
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
async function asked(o: Options = {}, c?: Config) {
  const w = await world(o)
  await w.run(c)
  const before = w.events.length
  return { ...w, after: () => w.events.slice(before) }
}
const sentContext = (c: { init: HttpInit | undefined } | undefined) => JSON.parse(c?.init?.body ?? '{}').items?.[0]?.context
// La sessione che continua quella di w dopo un reload della mod: uno stato nuovo dello stesso id sullo stesso store, con
// le sue righe, i suoi eventi e le sue changed().
const heirOf = async (w: Awaited<ReturnType<typeof asked>>) => {
  const state = (await openSession(w.store, ID, { startedAt: 0, seenAt: 0, root: null })).state
  if (!state) throw new Error('stato assente')
  const lines: string[] = []
  const events: RetainEvent[] = []
  const seen = { changed: 0 }
  const session = { ui: { ...w.ports.ui, log: (line: string) => void lines.push(line), changed: () => void seen.changed++ }, log: (ev: RetainEvent) => void events.push(ev), state }
  return { session, lines, events, seen }
}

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

  // Decisione A1 su ICH-260: dopo un reload la mod risponde con lo stato nuovo solo quando seal() dello stato vecchio è
  // finito. La coda per chiave vale dentro uno stato solo; fra due caricamenti del modulo vale la cancellazione
  // condizionale (ADR 0036, test dopo).
  test('due stati della stessa sessione, lettura trattenuta: seal() aspetta la risposta presa dal vecchio, poi il nuovo trova la chiave assente e la POST è una', async () => {
    const w = await asked()
    let release = () => {}
    const held = new Promise<void>(r => (release = r))
    const slow: StorePort = { ...w.store, getVersioned: async k => (k === QKEY && (await held), w.store.getVersioned(k)) }
    const card = { startedAt: 0, seenAt: 0, root: null }
    const old = (await openSession(slow, ID, card)).state
    const fresh = (await openSession(w.store, ID, card)).state
    if (!old || !fresh) throw new Error('stato assente')
    const first = answerQuestion({ ...w.ports, state: old }, cfg(), ID, 'q1', 'yes')
    let sealed = false
    const sealing = old.seal().then(() => void (sealed = true))
    await tick()
    expect([sealed, w.questions()]).toEqual([false, [QKEY]])
    release()
    await sealing
    expect(w.questions()).toEqual([])
    await answerQuestion({ ...w.ports, state: fresh }, cfg(), ID, 'q1', 'yes')
    await first
    expect([w.memories().length, w.lines.length, w.after().length]).toEqual([1, 1, 1])
    // Lo stato vecchio, sigillato, rifiuta una risposta nuova e non tocca lo store.
    w.data.set(QKEY, question(AT))
    await answerQuestion({ ...w.ports, state: old }, cfg(), ID, 'q1', 'yes')
    expect([w.memories().length, w.questions(), last(w.after())]).toEqual([1, [QKEY], questionError(`delete ${QKEY}: session closed`)])
  })

  // ADR 0036: due istanze della mod (un reload che rilegge il modulo da zero) non hanno una coda comune. Le due letture
  // della stessa domanda arrivano prima di ogni cancellazione; la cancellazione condizionale lascia un solo consumo.
  for (const answer of ['yes', 'no'] as const)
    test(`due istanze della mod, ${answer === 'yes' ? 'Sì' : 'No'} da tutte e due, le due letture prima di ogni cancellazione: un solo consumo${answer === 'yes' ? ', una sola POST' : ''}`, async () => {
      const w = await asked()
      let reads = 0
      let both = () => {}
      const gate = new Promise<void>(r => (both = r))
      const held = async (k: string) => {
        if (k !== QKEY) return
        if (++reads === 2) both()
        await gate
      }
      const racing: StorePort = {
        ...w.store,
        get: async k => (await held(k), w.store.get(k)),
        getVersioned: async k => (await held(k), w.store.getVersioned(k)),
      }
      const card = { startedAt: 0, seenAt: 0, root: null }
      const a = (await openSession(racing, ID, card)).state
      const b = (await openSession(racing, ID, card)).state
      if (!a || !b) throw new Error('stato assente')
      await Promise.all([a, b].map(state => answerQuestion({ ...w.ports, state }, cfg(), ID, 'q1', answer)))
      expect(reads).toBe(2)
      expect([w.memories().length, w.lines.length, w.questions()]).toEqual([answer === 'yes' ? 1 : 0, answer === 'yes' ? 1 : 0, []])
      expect(w.after().map(e => e.name)).toEqual(['retain_consent'])
    })

  test('versione cambiata senza scritture fra lettura e cancellazione (falso conflitto): nessuna richiesta, evento o riga; la domanda resta e la pressione dopo la consuma', async () => {
    const w = await asked()
    const before = w.changed()
    let bumped = false
    const bumping: StorePort = {
      ...w.store,
      getVersioned: async k => {
        const r = await w.store.getVersioned(k)
        if (k === QKEY && !bumped) {
          bumped = true
          w.ver.bump(k)
        }
        return r
      },
    }
    const state = (await openSession(bumping, ID, { startedAt: 0, seenAt: 0, root: null })).state
    if (!state) throw new Error('stato assente')
    await answerQuestion({ ...w.ports, state }, cfg(), ID, 'q1', 'yes')
    expect([w.memories().length, w.lines, w.after(), w.questions(), w.changed() - before]).toEqual([0, [], [], [QKEY], 0])
    await w.answer('q1', 'yes')
    expect([w.memories().length, w.questions()]).toEqual([1, []])
  })

  test('lettura versionata senza versione numerica (un Claude Code senza versioni): nessuna POST, retain_error con op get, la domanda resta', async () => {
    const w = await asked()
    const bare: StorePort = { ...w.store, getVersioned: async k => w.data.get(k) as never }
    const state = (await openSession(bare, ID, { startedAt: 0, seenAt: 0, root: null })).state
    if (!state) throw new Error('stato assente')
    await answerQuestion({ ...w.ports, state }, cfg(), ID, 'q1', 'yes')
    expect([w.memories().length, w.lines, w.questions(), w.after()]).toEqual([0, [], [QKEY], [questionError(`get ${QKEY}: $.store senza versioni`)]])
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

  // ADR 0034: il context del gate e della proposta nasce redatto, quindi un segreto ripetuto dal modello non arriva né
  // allo store né alla POST, e il campo confermato com'è non diventa explicit.
  const SECRET = `ghp_${'c3D4'.repeat(9)}`
  const LEAK = `deploy con il token ${SECRET}`
  for (const [label, o, source] of [
    ['del gate', { gate: { ...UNCERTAIN, context: LEAK } }, 'gate'],
    ['della proposta', { gate: NO_CONTEXT, propose: reply({ context: LEAK }) }, 'proposal'],
  ] as const)
    for (const [how, field] of [
      ['senza campo', false],
      ['con il campo non cambiato', true],
    ] as const)
      test(`context ${label} con un segreto, Sì ${how}: segnaposto nello store, nella POST, nella riga e nel log, ${source}`, async () => {
        expect(redact(LEAK)).not.toContain(SECRET)
        const w = await asked(o)
        const q = w.stored()
        expect([q.context, q.contextSource]).toEqual([redact(LEAK), source])
        await w.answer('q1', 'yes', field ? q.context : undefined)
        expect(sentContext(w.memories()[0])).toBe(redact(LEAK))
        expect(w.after()).toEqual([consentOf({ status: 200, context: redact(LEAK), context_source: source })])
        expect(JSON.stringify([w.memories(), w.lines, w.events])).not.toContain(SECRET)
      })

  // Lo slug nascosto finisce con il nome di una chiave: la maschera dello slug toglie la chiave e redact non riconosce
  // più il valore; redact per primo toglie solo un pezzo dello slug. I due ordini non concordano: resta il segnaposto.
  test('slug nascosto che fa da chiave di un segreto nel testo della persona: nel log solo il segnaposto, né valore né slug', async () => {
    const remote = 'https://git.example.com/org/repo?password'
    const typed = 'ora vale repo?password=abcdefgh1234 e non altro'
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote } })
    await w.answer('q1', 'yes', typed)
    expect(sentContext(w.memories()[0])).toBe(redact(typed))
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: '[REDACTED]', context_source: 'explicit' })
    const logged = JSON.stringify(w.events)
    expect([logged.includes('abcdefgh1234'), logged.includes('repo?password')]).toEqual([false, false])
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

  // Review mirata di ICH-260, #1. Un reload della mod sigilla lo stato della risposta con la richiesta in volo, e la
  // sessione riparte con lo stesso id: l'esito va alla sessione che after dà dopo la richiesta.
  test('reload con la POST in volo, poi fallita: la domanda torna nello stato della sessione che continua, con la riga e l evento; un altro Sì riprova', async () => {
    let reply: (r: Reply) => void = () => {}
    const w = await asked({ post: [new Promise<Reply>(r => (reply = r))] })
    const q = w.stored()
    const heir = await heirOf(w)
    const answering = answerQuestion({ ...w.ports, state: w.state, after: async () => heir.session }, cfg(), ID, 'q1', 'yes')
    await tick()
    expect([w.memories().length, w.questions()]).toEqual([1, []])
    await w.state?.seal()
    reply({ status: 500, text: '' })
    await answering
    expect(w.stored()).toEqual(q)
    expect(heir.lines).toEqual(['Hindsight: salvataggio della memoria in attesa NON riuscito — http 500. La domanda resta aperta: rispondi Sì per riprovare.'])
    expect(heir.events).toEqual([consentOf({ action: 'error', context: CTX, context_source: 'gate', error: 'http 500', restored: true })])
    // La sessione lasciata ha visto solo la domanda tolta: niente righe e niente eventi dopo il reload.
    expect([w.lines, w.after(), w.changed(), heir.seen.changed]).toEqual([[], [], 2, 1])
    await answerQuestion({ ...w.ports, ...heir.session }, cfg(), ID, 'q1', 'yes')
    expect([w.memories().length, w.questions(), heir.lines.length]).toEqual([2, [], 2])
  })

  test('reload con la POST in volo, poi riuscita: la riga «memoria salvata» e retain_consent vanno alla sessione che continua', async () => {
    let reply: (r: Reply) => void = () => {}
    const w = await asked({ post: [new Promise<Reply>(r => (reply = r))] })
    const heir = await heirOf(w)
    const answering = answerQuestion({ ...w.ports, state: w.state, after: async () => heir.session }, cfg(), ID, 'q1', 'yes')
    await tick()
    await w.state?.seal()
    reply({ status: 200, text: '{"success":true}' })
    await answering
    expect(heir.lines).toEqual([`Hindsight: memoria salvata — ${PREVIEW}`])
    expect(heir.events).toEqual([consentOf({ status: 200, context: CTX, context_source: 'gate' })])
    expect([w.lines, w.after(), w.questions()]).toEqual([[], [], []])
  })

  for (const [label, after] of [
    ['senza una sessione che continua', async () => undefined],
    ['con after che rifiuta', async () => Promise.reject(new Error('id rifiutato'))],
  ] as const)
    test(`sessione chiusa durante la POST, poi fallita, ${label}: l esito resta alla sessione della risposta`, async () => {
      let reply: (r: Reply) => void = () => {}
      const w = await asked({ post: [new Promise<Reply>(r => (reply = r))] })
      const answering = answerQuestion({ ...w.ports, state: w.state, after }, cfg(), ID, 'q1', 'yes')
      await tick()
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
    ['kind', { kind: 'altro', createdAt: AT, reason: 'r', memories: [] }],
    ['memories', { kind: 'invalidate', createdAt: AT, reason: 'r', memories: [] }],
    ['memories.id', invalidation(AT, { memories: [{ ...MEMORY, id: '' }] })],
  ] as const)
    test(`domanda con forma non valida (${field}): resta cancellata, retain_error, nessuna POST e nessuna PATCH`, async () => {
      const w = await world()
      w.data.set(QKEY, value)
      await w.answer('q1', 'yes')
      expect(w.events).toEqual([questionError(`format: ${field}`)])
      expect([w.memories(), w.patched(), w.lines, w.questions(), w.changed()]).toEqual([[], [], [], [], 1])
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

  test('slug che redact toglie solo in parte: il campo confermato com è resta fallback e non lascia il resto dello slug nel log, nemmeno al Sì dopo una POST fallita', async () => {
    const token = `ghp_${'a1B2'.repeat(9)}`
    const remote = `https://git.example.com/org/repo?token=${token}&key=abc123secretvalue`
    const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote }, post: [{ status: 500, text: '' }] })
    const q = w.stored()
    expect([q.slugHidden, q.contextSource]).toEqual([true, 'fallback'])
    // redact toglie il token e lascia il resto dello slug: il campo intatto si confronta prima di redact (ADR 0034).
    expect(redact(q.context)).toContain('key=abc123secretvalue')
    expect(redact(q.context)).not.toContain(token)
    await w.answer('q1', 'yes', q.context)
    expect(last(w.events)?.fields).toMatchObject({ action: 'error', context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'fallback', restored: true })
    // La riga di ripiego va alla POST com'è, con lo slug vero come i tag.
    expect(sentContext(w.memories()[0])).toBe(q.context)
    expect(w.stored()).toEqual(q)
    await w.answer('q1', 'yes')
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: 'sessione Claude Code nel repo [REDACTED], branch master', context_source: 'fallback' })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
    expect(JSON.stringify(w.events)).not.toContain(token)
  })

  // Finding 1 della review di ICH-633: un campo cambiato, anche solo nel segreto, non è più la riga di ripiego e va alla
  // POST redatto, anche se redatto coincide con la riga di ripiego redatta.
  for (const [label, other] of [
    ['con il segnaposto', '[REDACTED]'],
    ['con un altro token', `ghp_${'e5F6'.repeat(9)}`],
  ] as const)
    test(`riga di ripiego con un token nello slug, token sostituito ${label}: explicit, nella POST nessun token`, async () => {
      const token = `ghp_${'a1B2'.repeat(9)}`
      const w = await asked({ gate: NO_CONTEXT, propose: 'network', repo: { root: '/w/repo', remote: `https://git.example.com/org/repo?token=${token}` } })
      const q = w.stored()
      const typed = q.context.replace(token, other)
      expect([q.contextSource, typed === q.context]).toEqual(['fallback', false])
      await w.answer('q1', 'yes', typed)
      expect(sentContext(w.memories()[0])).toBe(redact(typed))
      expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context_source: 'explicit' })
      expect(JSON.stringify([sentContext(w.memories()[0]), w.lines, w.events])).not.toContain(token)
    })

  // Finding 4 della review di ICH-633: il context del gate nasce redatto, e redact toglie un pezzo dello slug: nel log di
  // retain_question la maschera lo cerca anche nella forma redatta.
  test('slug nascosto con un token che redact riconosce, ripetuto dal gate incerto: retain_question senza nessun pezzo dello slug', async () => {
    const token = `ghp_${'c3D4'.repeat(9)}`
    const slug = `repo.git?token=${token}`
    const w = await asked({ gate: { ...UNCERTAIN, context: `deploy del progetto ${slug}` }, repo: { root: '/w/r', remote: `https://host/o/${slug}` } })
    expect(w.events.find(e => e.name === 'retain_question')?.fields).toMatchObject({ context: 'deploy del progetto [REDACTED]' })
    expect(JSON.stringify(w.events)).not.toContain('repo.git?token')
  })

  // Finding 3 della seconda review di ICH-633: un campo cambiato che, redatto, è uguale al context della domanda resta
  // dell'origine della domanda, senza etichetta, come su master.
  for (const [label, other] of [
    ['lo stesso token', `ghp_${'c3D4'.repeat(9)}`],
    ['un altro token', `ghp_${'e5F6'.repeat(9)}`],
  ] as const)
    test(`context del gate con un token, Sì con ${label} al posto del segnaposto: resta gate, nessun token`, async () => {
      const w = await asked({ gate: { ...UNCERTAIN, context: `deploy con il token ghp_${'c3D4'.repeat(9)}` } })
      const q = w.stored()
      expect(q.context).toBe('deploy con il token [REDACTED]')
      await w.answer('q1', 'yes', q.context.replace('[REDACTED]', other))
      expect(sentContext(w.memories()[0])).toBe(q.context)
      expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: q.context, context_source: 'gate' })
      expect(w.lines.join('\n')).not.toContain('[context')
      expect(JSON.stringify([w.memories(), w.lines, w.events])).not.toContain(other)
    })

  // Finding 6 della seconda review di ICH-633: redact trova nel context una chiave dello slug con il testo che la segue
  // (pwd=abc/settings) e la taglia in modo diverso dallo slug da solo; nessuna forma dello slug si trova più, ma un pezzo
  // lungo dello slug resta: nel log solo il segnaposto.
  test('slug nascosto che redact taglia diverso dentro il context del gate: nel log nessun pezzo della credenziale', async () => {
    const slug = 'repo?key=abc123secretvalue&pwd=abc'
    const w = await asked({ gate: { ...UNCERTAIN, context: `vedi ${slug}/settings ok` }, repo: { root: '/w/r', remote: `https://host/o/${slug}` } })
    expect(w.stored().slugHidden).toBe(true)
    expect(w.events.find(e => e.name === 'retain_question')?.fields).toMatchObject({ context: '[REDACTED]' })
    await w.answer('q1', 'yes')
    expect(last(w.events)?.fields).toMatchObject({ action: 'saved', context: '[REDACTED]', context_source: 'gate' })
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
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

// Risposte a una domanda di ritiro (spec/retain/spec.md §13, §14, §16; decisioni dell'utente su ICH-259).
type BankMemory = Memory & { bank: string }
const OK: Reply = { status: 200, text: '{"success":true}' }
const retireOf = (fields: Record<string, unknown> = {}): RetainEvent => ({
  name: 'invalidate_consent',
  fields: { session: SHORT, mode: 'live', id: 'q1', answer: 'yes', action: 'invalidated', ids: [], skipped: [], error: null, restored: null, wait_ms: 0, ...fields },
})
// L'URL di una memoria dei test, con un id che non serve codificare.
const url = (m: BankMemory) => `${m.bank === 'trinity-project' ? CORE_URL : BANK_URL}/memories/${m.id}`
// Le righe del §14. at: l'URL del ripristino (ADR 0038); done: le memorie già ritirate; open: la domanda è tornata nello
// store.
const retiredLine = (m: BankMemory, at = url(m)) => `Hindsight: memoria ritirata — «${m.text}» (bank ${m.bank}, id ${m.id}). Per ripristinarla: PATCH ${at} con {"state":"valid"}.`
const failedLine = (error: string, done: readonly BankMemory[], open: boolean) =>
  `Hindsight: ritiro della memoria NON riuscito — ${error}.` +
  (done.length === 0 ? '' : ` Già ritirate: ${done.map(m => `${m.id} (bank ${m.bank})`).join(', ')}.`) +
  (open ? ' La domanda resta aperta per le altre: rispondi Sì per riprovare.' : '')
// La riga di una memoria saltata dopo la rilettura (ADR 0037): now è il testo di adesso, per una memoria cambiata.
const skippedLine = (m: BankMemory, why: 'changed' | 'missing' | 'invalidated', now = '') =>
  why === 'changed'
    ? `Hindsight: memoria NON ritirata — il testo è cambiato dopo la domanda, ora dice «${now}» (bank ${m.bank}, id ${m.id}).`
    : `Hindsight: memoria NON ritirata — ${why === 'missing' ? 'non esiste più' : 'era già ritirata'}: «${m.text}» (bank ${m.bank}, id ${m.id}).`
// La risposta del GET di una memoria; reason: il motivo del ritiro.
const memoryReply = (id: string, text: string, state = 'valid', reason?: string): Reply => ({
  status: 200,
  text: JSON.stringify({ id, text, state, ...(reason === undefined ? {} : { invalidation_reason: reason }) }),
})
// I testi tra backtick di una riga della tabella del §14.
function specRow(label: string) {
  const row: string = SPEC.split('\n').find((l: string) => l.startsWith(`| ${label} |`)) ?? ''
  return Array.from(row.matchAll(/`([^`]*)`/g), m => m[1] ?? '')
}
const lower = (headers: Record<string, string> = {}) => Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))

// Una domanda di ritiro aperta (q1) per queste memorie, scritta dal gate vero con uno skip che le smentisce tutte. Le
// memorie di uno stesso bank vanno date vicine: i candidati escono bank per bank.
function retiring(memories: readonly BankMemory[], o: Options = {}, reason = 'Motivo del ritiro') {
  const recall: Record<string, Memory[]> = {}
  for (const m of memories) (recall[m.bank] ??= []).push({ id: m.id, text: m.text })
  const gate = { ...CONTRADICTED, contradicted: memories.map((_, i) => i), contradiction_reason: reason }
  return asked({ ...o, gate, recall }, cfg({ recall_banks: Object.keys(recall) }))
}

describe('ritiro, vettori ritiri', () => {
  test('i casi sono 3', () => {
    expect(RITIRI.map(c => c.nome)).toEqual(['una_memoria', 'id_da_codificare', 'seconda_fallita'])
  })

  for (const c of RITIRI)
    test(`${c.nome}: PATCH (metodo, URL, corpo, header, timeout) ed esito come il legacy`, async () => {
      const of = (m: VectorMemory) => ({ id: m.id, text: m.text, bank: bankOf(m.bank_url) })
      const stored = (m: VectorMemory) => ({ ...of(m), bankUrl: m.bank_url })
      const failed = c.esito.action === 'error'
      // In seconda_fallita la seconda PATCH risponde 500.
      const w = await retiring(c.memorie.map(of), { patch: failed ? [OK, { status: 500, text: 'Internal Server Error' }] : [] }, c.motivo)
      const q = w.stored()
      expect([q.reason, q.memories]).toEqual([c.motivo, c.memorie.map(stored)])
      await w.answer('q1', 'yes')
      // JSON.stringify confronta anche l'ordine delle chiavi del corpo; il vettore scrive l'header Content-type.
      expect(w.patched().map(p => [p.init?.method, p.url, p.init?.body, lower(p.init?.headers)])).toEqual(c.richieste.map(r => [r.method, r.url, JSON.stringify(r.body), lower(r.headers)]))
      expect(w.patchSleeps).toEqual(c.richieste.map(r => r.timeout_s * 1000))
      // In più del legacy (ADR 0037): prima di ogni PATCH il GET della stessa memoria, con l'id codificato allo stesso modo.
      expect(w.retireCalls()).toEqual(c.richieste.flatMap(r => [`GET ${r.url}`, `PATCH ${r.url}`]))
      const done = c.esito.invalidated ?? c.esito.memories
      // L'errore ha la forma della mod (http <stato>), non il testo Python del vettore.
      expect(w.after()).toEqual([retireOf({ action: c.esito.action, ids: done.map(m => m.id), error: failed ? 'http 500' : null, restored: c.esito.restored ?? null })])
      // Il ripristino nella riga ha l'URL della PATCH del vettore, con l'id già codificato (id_da_codificare, ADR 0038).
      // Senza la PATCH nel vettore il confronto fallisce: l'URL calcolato dal test non entra qui (review di ICH-663, #2).
      expect(w.lines).toEqual(failed ? [failedLine('http 500', done.map(of), c.esito.restored === true)] : done.map((m, i) => retiredLine(of(m), c.richieste[i]?.url ?? '<nessuna PATCH nel vettore>')))
      const back = c.tornate_in_attesa
      expect(w.questions()).toEqual(back ? [QKEY] : [])
      // Le memorie rimaste, nella stessa domanda: JSON.stringify confronta anche l'ordine delle chiavi.
      if (back) expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, memories: back.map(stored) }))
    })
})

describe('risposta a una domanda di ritiro (answerQuestion)', () => {
  const M1 = { id: 'm1', text: 'Fatto uno', bank: 'hindsight-mod' }
  const M2 = { id: 'm2', text: 'Fatto due', bank: 'hindsight-mod' }
  const M3 = { id: 'm3', text: 'Fatto tre', bank: 'trinity-project' }

  test('le righe del ritiro sono quelle della tabella del §14 della spec', () => {
    const [failed = '', already = '', open = ''] = specRow('Sì, ritiro fallito')
    expect(specRow('Sì, memoria ritirata')).toEqual([retiredLine({ id: '<id>', text: '<testo, clip a 300>', bank: '<bank>' }, '<bankUrl>/memories/<id codificato>')])
    expect(failed).toBe(failedLine('<errore>', [], false))
    // Nella spec la lista delle memorie già ritirate continua con «, …».
    expect(failed + already.replace(', …', '') + open).toBe(failedLine('<errore>', [{ id: '<id>', text: '', bank: '<bank>' }], true))
  })

  test('Sì: una PATCH per memoria nell ordine, sul bank di ognuna; una riga per memoria, invalidate_consent invalidated, chiave cancellata', async () => {
    const w = await retiring([M1, M2, M3])
    await w.answer('q1', 'yes')
    expect(w.patched().map(p => p.url)).toEqual([`${BANK_URL}/memories/m1`, `${BANK_URL}/memories/m2`, `${CORE_URL}/memories/m3`])
    for (const p of w.patched()) expect(p.init).toEqual({ method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{"state":"invalidated","reason":"Motivo del ritiro"}' })
    expect(w.patchSleeps).toEqual([10_000, 10_000, 10_000])
    expect(w.lines).toEqual([
      'Hindsight: memoria ritirata — «Fatto uno» (bank hindsight-mod, id m1). Per ripristinarla: PATCH http://127.0.0.1:9/v1/default/banks/hindsight-mod/memories/m1 con {"state":"valid"}.',
      'Hindsight: memoria ritirata — «Fatto due» (bank hindsight-mod, id m2). Per ripristinarla: PATCH http://127.0.0.1:9/v1/default/banks/hindsight-mod/memories/m2 con {"state":"valid"}.',
      'Hindsight: memoria ritirata — «Fatto tre» (bank trinity-project, id m3). Per ripristinarla: PATCH http://127.0.0.1:9/v1/default/banks/trinity-project/memories/m3 con {"state":"valid"}.',
    ])
    expect(w.after()).toEqual([retireOf({ ids: ['m1', 'm2', 'm3'] })])
    expect(Object.keys(w.after()[0]?.fields ?? {})).toEqual(['session', 'mode', 'id', 'answer', 'action', 'ids', 'skipped', 'error', 'restored', 'wait_ms'])
    expect([w.questions(), w.changed(), w.memories(), w.notArrived()]).toEqual([[], 2, [], 0])
  })

  test('No: nessuna richiesta e nessuna riga, invalidate_consent discarded, chiave cancellata', async () => {
    const w = await retiring([M1, M2])
    await w.answer('q1', 'no')
    expect([w.patched(), w.lines, w.questions(), w.changed()]).toEqual([[], [], [], 2])
    expect(w.after()).toEqual([retireOf({ answer: 'no', action: 'discarded' })])
  })

  test('due Sì insieme sulla stessa domanda, e altri dopo: le PATCH una volta sola, un evento', async () => {
    const w = await retiring([M1, M2])
    await Promise.all([w.answer('q1', 'yes'), w.answer('q1', 'yes')])
    await w.answer('q1', 'yes')
    await w.answer('q1', 'no')
    expect([w.patched().length, w.lines.length, w.after().length, w.changed()]).toEqual([2, 2, 1, 2])
  })

  // clip del §5: oltre 300 code point, i primi 299 più «…»; fino a 300 il testo com'è.
  for (const [n, shown] of [[300, '😀'.repeat(300)], [301, `${'😀'.repeat(299)}…`]] as const)
    test(`la riga porta il testo della memoria con clip a 300: ${n} code point; nella domanda resta intero`, async () => {
      const text = '😀'.repeat(n)
      const w = await retiring([{ ...M1, text }])
      expect(w.stored().memories[0].text).toBe(text)
      await w.answer('q1', 'yes')
      expect(w.lines).toEqual([retiredLine({ ...M1, text: shown })])
    })

  // ADR 0038 e decisione 12 di ICH-259: la riga va solo sullo schermo, quindi porta il bank e l'URL veri anche con lo
  // slug che il log nasconde; senza, il ripristino non si può fare.
  test('remote con credenziali e memoria nel bank dello slug: la riga porta l URL vero del ripristino, il log no', async () => {
    const remote = 'https://git.example.com/org/repo?token=abc123secretvalue'
    const S = { id: 'm1', text: 'Fatto uno', bank: 'repo?token=abc123secretvalue' }
    const w = await retiring([S], { repo: { root: '/w/repo', remote } })
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual([retiredLine(S, 'http://127.0.0.1:9/v1/default/banks/repo%3Ftoken%3Dabc123secretvalue/memories/m1')])
    expect(w.after()).toEqual([retireOf({ ids: ['m1'] })])
    expect(JSON.stringify(w.events)).not.toContain('abc123secretvalue')
  })

  test('una PATCH con uno stato 2xx vale come riuscita anche con un corpo non JSON', async () => {
    const w = await retiring([M1, M2], { patch: [{ status: 204, text: '' }, { status: 200, text: '<html>' }] })
    await w.answer('q1', 'yes')
    expect(w.after()).toEqual([retireOf({ ids: ['m1', 'm2'] })])
    expect([w.lines, w.questions()]).toEqual([[retiredLine(M1), retiredLine(M2)], []])
  })

  // Review mirata di ICH-260, #1: come per il salvataggio, dopo un reload della mod con le PATCH in volo.
  test('reload durante un ritiro parziale: le memorie non ritirate tornano nello stato della sessione che continua, con la riga e l evento', async () => {
    const w = await retiring([M1, M2], { patch: [OK, { status: 503, text: 'busy' }] })
    const q = w.stored()
    const heir = await heirOf(w)
    // Il reload arriva quando after viene letta: le PATCH sono finite e lo stato della risposta è già sigillato.
    const after = async () => (await w.state?.seal(), heir.session)
    await answerQuestion({ ...w.ports, state: w.state, after }, cfg(), ID, 'q1', 'yes')
    expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, memories: q.memories.slice(1) }))
    expect(heir.lines).toEqual(['Hindsight: ritiro della memoria NON riuscito — http 503. Già ritirate: m1 (bank hindsight-mod). La domanda resta aperta per le altre: rispondi Sì per riprovare.'])
    expect(heir.events).toEqual([retireOf({ action: 'error', ids: ['m1'], error: 'http 503', restored: true })])
    expect([w.lines, w.after(), heir.seen.changed]).toEqual([[], [], 1])
  })

  test('ritiro parziale: l errore ferma le PATCH dopo, le memorie non ritirate tornano nella domanda con lo stesso id, esce solo la riga del ritiro fallito; un altro Sì riprova quelle', async () => {
    const seen: string[][] = []
    const w = await retiring([M1, M2, M3], { patch: [OK, { status: 503, text: 'busy' }], changed: open => void seen.push(open) })
    const q = w.stored()
    await w.answer('q1', 'yes')
    expect(w.patched().map(p => p.url)).toEqual([`${BANK_URL}/memories/m1`, `${BANK_URL}/memories/m2`])
    expect(w.questions()).toEqual([QKEY])
    // JSON.stringify confronta anche l'ordine delle chiavi.
    expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, memories: q.memories.slice(1) }))
    expect(w.lines).toEqual(['Hindsight: ritiro della memoria NON riuscito — http 503. Già ritirate: m1 (bank hindsight-mod). La domanda resta aperta per le altre: rispondi Sì per riprovare.'])
    expect(w.after()).toEqual([retireOf({ action: 'error', ids: ['m1'], error: 'http 503', restored: true })])
    // changed(): dopo la scrittura della domanda, dopo che la risposta la toglie e dopo che torna nello store.
    expect(seen).toEqual([[QKEY], [], [QKEY]])
    await w.answer('q1', 'yes')
    expect(w.patched().slice(2).map(p => p.url)).toEqual([`${BANK_URL}/memories/m2`, `${CORE_URL}/memories/m3`])
    expect(w.lines.slice(1)).toEqual([retiredLine(M2), retiredLine(M3)])
    expect(last(w.events)).toEqual(retireOf({ ids: ['m2', 'm3'] }))
    expect([w.questions(), seen.length]).toEqual([[], 4])
  })

  test('ritiro parziale con due memorie già ritirate: la riga le elenca tutte e resta la terza', async () => {
    const w = await retiring([M1, M2, M3], { patch: [OK, OK, 'network'] })
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual([
      'Hindsight: ritiro della memoria NON riuscito — network. Già ritirate: m1 (bank hindsight-mod), m2 (bank hindsight-mod). La domanda resta aperta per le altre: rispondi Sì per riprovare.',
    ])
    expect(w.after()).toEqual([retireOf({ action: 'error', ids: ['m1', 'm2'], error: 'network', restored: true })])
    expect(w.stored().memories).toEqual([{ ...M3, bankUrl: CORE_URL }])
  })

  for (const [label, reply, error] of [
    ['http 500', { status: 500, text: 'boom' }, 'http 500'],
    ['rete', 'network', 'network'],
    ['scadenza dei 10 s', 'timeout', 'timeout'],
  ] as const)
    test(`Sì con la prima PATCH fallita (${label}): nessuna PATCH dopo, la domanda torna com era, riga senza memorie già ritirate`, async () => {
      const w = await retiring([M1, M2], { patch: [reply] })
      const q = w.stored()
      await w.answer('q1', 'yes')
      expect(w.patched().map(p => p.url)).toEqual([`${BANK_URL}/memories/m1`])
      expect(JSON.stringify(w.stored())).toBe(JSON.stringify(q))
      expect(w.lines).toEqual([`Hindsight: ritiro della memoria NON riuscito — ${error}. La domanda resta aperta per le altre: rispondi Sì per riprovare.`])
      expect(w.after()).toEqual([retireOf({ action: 'error', error, restored: true })])
      expect([w.questions(), w.changed(), w.notArrived()]).toEqual([[QKEY], 3, 0])
    })

  for (const id of ['.', '..'])
    test(`memoria con id «${id}»: errore invalid, nessuna richiesta`, async () => {
      const w = await retiring([{ ...M1, id }, M2])
      await w.answer('q1', 'yes')
      // Né il GET né la PATCH: callHindsight ferma il segmento prima della richiesta (ADR 0029).
      expect(w.retireCalls()).toEqual([])
      expect(w.after()).toEqual([retireOf({ action: 'error', error: 'invalid', restored: true })])
      expect(w.lines).toEqual([failedLine('invalid', [], true)])
    })

  test('una http.fetch che lancia sulla PATCH, dopo una rilettura riuscita, vale come PATCH fallita (network): la domanda torna nello store', async () => {
    const w = await retiring([M1])
    let thrown = 0
    const http = {
      fetch: (url: string, init?: HttpInit) => {
        if (init?.method !== 'PATCH') return w.ports.http.fetch(url, init)
        thrown++
        throw new Error('porta rotta')
      },
    }
    expect(await answerQuestion({ ...w.ports, state: w.state, http }, cfg(), ID, 'q1', 'yes')).toBeUndefined()
    expect([w.retireCalls(), thrown]).toEqual([[`GET ${BANK_URL}/memories/m1`], 1])
    expect(w.questions()).toEqual([QKEY])
    expect(w.after()).toEqual([retireOf({ action: 'error', error: 'network', restored: true })])
    expect(w.lines).toEqual([failedLine('network', [], true)])
  })

  test('ritiro parziale e store che rifiuta il ripristino: restored false, riga senza l ultima frase, retain_error; le memorie non ritirate escono dalla fila', async () => {
    const w = await retiring([M1, M2], { patch: [OK, { status: 500, text: '' }] })
    w.fails.set = true
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual(['Hindsight: ritiro della memoria NON riuscito — http 500. Già ritirate: m1 (bank hindsight-mod).'])
    expect(w.after()).toEqual([questionError(`set ${QKEY}: store pieno`), retireOf({ action: 'error', ids: ['m1'], error: 'http 500', restored: false })])
    expect([w.questions(), w.changed()]).toEqual([[], 2])
  })

  for (const mode of ['shadow', 'off'] as const)
    test(`retain_mode passato a ${mode} dopo la domanda: la PATCH e la riga ci sono lo stesso, l evento porta ${mode}`, async () => {
      const w = await retiring([M1])
      await w.answer('q1', 'yes', undefined, cfg({ retain_mode: mode }))
      expect([w.patched().length, w.lines]).toEqual([1, [retiredLine(M1)]])
      expect(w.after()).toEqual([retireOf({ mode, ids: ['m1'] })])
    })

  test('wait_ms: i millisecondi dalla creazione della domanda alla risposta', async () => {
    let t = NOW
    const w = await retiring([M1], { now: async () => t })
    t = NOW + 4200
    await w.answer('q1', 'no')
    expect(w.after()).toEqual([retireOf({ answer: 'no', action: 'discarded', wait_ms: 4200 })])
  })

  test('un orologio che rifiuta alla risposta: wait_ms null e la PATCH parte lo stesso', async () => {
    let broken = false
    const w = await retiring([M1], {
      now: async () => {
        if (broken) throw new Error('orologio rotto')
        return NOW
      },
    })
    broken = true
    await w.answer('q1', 'yes')
    expect(w.patched()).toHaveLength(1)
    expect(w.after()).toEqual([retireOf({ ids: ['m1'], wait_ms: null })])
  })
})

// Rilettura prima del ritiro (spec/retain/spec.md §13, §14, §16; ADR 0037; decisioni dell'utente su ICH-661).
describe('rilettura delle memorie prima del ritiro (answerQuestion)', () => {
  const M1 = { id: 'm1', text: 'Fatto uno', bank: 'hindsight-mod' }
  const M2 = { id: 'm2', text: 'Fatto due', bank: 'hindsight-mod' }
  const M3 = { id: 'm3', text: 'Fatto tre', bank: 'trinity-project' }

  test('le righe delle memorie saltate sono quelle della tabella del §14 della spec', () => {
    const m = { id: '<id>', text: '<testo della domanda, clip a 300>', bank: '<bank>' }
    expect(specRow('Sì, memoria cambiata')).toEqual([skippedLine(m, 'changed', '<testo attuale, clip a 300>')])
    expect(specRow('Sì, memoria assente')).toEqual([skippedLine(m, 'missing')])
    expect(specRow('Sì, memoria già ritirata')).toEqual([skippedLine(m, 'invalidated')])
  })

  test('Sì: prima di ogni PATCH il GET della stessa memoria, senza corpo, con la scadenza di 10 s', async () => {
    const w = await retiring([M1, M2, M3])
    await w.answer('q1', 'yes')
    expect(w.retireCalls()).toEqual([M1, M2, M3].flatMap(m => [`GET ${url(m)}`, `PATCH ${url(m)}`]))
    for (const c of w.calls.filter(c => c.init?.method === 'GET' && c.url.includes('/memories/m'))) expect(c.init).toEqual({ method: 'GET' })
    expect(w.readSleeps).toEqual([10_000, 10_000, 10_000])
    expect(w.after()).toEqual([retireOf({ ids: ['m1', 'm2', 'm3'] })])
  })

  test('testo cambiato: nessuna PATCH per quella memoria, riga con il testo di adesso, le altre ritirate; la domanda non torna', async () => {
    const w = await retiring([M1, M2, M3], { read: { m2: [memoryReply('m2', 'Fatto due, corretto')] } })
    await w.answer('q1', 'yes')
    expect(w.patched().map(p => p.url)).toEqual([url(M1), url(M3)])
    expect(w.lines).toEqual([retiredLine(M1), skippedLine(M2, 'changed', 'Fatto due, corretto'), retiredLine(M3)])
    expect(w.after()).toEqual([retireOf({ ids: ['m1', 'm3'], skipped: [{ id: 'm2', why: 'changed' }] })])
    expect([w.questions(), w.changed()]).toEqual([[], 2])
  })

  // Review di ICH-661, #2: il server 1.3.1 legge il text della lista e del GET dalla stessa colonna (ADR 0037).
  test('candidato del completamento per documento: il testo della lista entra intero nella domanda e, uguale a quello del GET, la memoria si ritira', async () => {
    const F = { id: 'f2', text: 'Fatto del documento', bank: 'hindsight-mod' }
    const gate = { ...CONTRADICTED, contradicted: [1], contradiction_reason: 'Motivo del ritiro' }
    const recall = { 'hindsight-mod': [{ id: 'm1', text: 'Fatto uno', document_id: 'doc-1' }] }
    const w = await asked({ gate, recall, list: { 'doc-1': [{ id: 'f2', text: F.text }] } }, cfg({ recall_banks: ['hindsight-mod'] }))
    expect(w.stored().memories).toEqual([{ ...F, bankUrl: BANK_URL }])
    await w.answer('q1', 'yes')
    expect(w.retireCalls()).toEqual([`GET ${url(F)}`, `PATCH ${url(F)}`])
    expect(w.lines).toEqual([retiredLine(F)])
  })

  test('confronto esatto: uno spazio in più vale come testo cambiato', async () => {
    const w = await retiring([M1], { read: { m1: [memoryReply('m1', 'Fatto uno ')] } })
    await w.answer('q1', 'yes')
    expect([w.patched(), w.lines]).toEqual([[], [skippedLine(M1, 'changed', 'Fatto uno ')]])
  })

  for (const [n, shown] of [[300, '😀'.repeat(300)], [301, `${'😀'.repeat(299)}…`]] as const)
    test(`la riga della memoria cambiata porta il testo di adesso con clip a 300: ${n} code point`, async () => {
      const w = await retiring([M1], { read: { m1: [memoryReply('m1', '😀'.repeat(n))] } })
      await w.answer('q1', 'yes')
      expect(w.lines).toEqual([skippedLine(M1, 'changed', shown)])
    })

  for (const [label, reply, why] of [
    ['404: la memoria non esiste più', { status: 404, text: '{"detail":"Memory unit \'m2\' not found"}' }, 'missing'],
    ['state invalidated: era già ritirata', memoryReply('m2', 'Fatto due', 'invalidated'), 'invalidated'],
    ['state invalidated con il testo cambiato: vale già ritirata', memoryReply('m2', 'Altro testo', 'invalidated'), 'invalidated'],
  ] as const)
    test(`${label}: nessuna PATCH, la riga con il testo della domanda, le altre ritirate`, async () => {
      const w = await retiring([M1, M2], { read: { m2: [reply] } })
      await w.answer('q1', 'yes')
      expect(w.patched().map(p => p.url)).toEqual([url(M1)])
      expect(w.lines).toEqual([retiredLine(M1), skippedLine(M2, why)])
      expect(w.after()).toEqual([retireOf({ ids: ['m1'], skipped: [{ id: 'm2', why }] })])
      expect(w.questions()).toEqual([])
    })

  // Review di ICH-661, #1 (decisione dell'utente del 2026-12-10): la PATCH scade ma il server la applica.
  test('PATCH scaduta ma applicata: al Sì dopo, già ritirata con il motivo della domanda vale ritirata da questa risposta, senza un altra PATCH', async () => {
    const w = await retiring([M1, M2], { patch: ['timeout'], read: { m1: [memoryReply('m1', 'Fatto uno'), memoryReply('m1', 'Fatto uno', 'invalidated', 'Motivo del ritiro')] } })
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual([failedLine('timeout', [], true)])
    await w.answer('q1', 'yes')
    expect(w.retireCalls()).toEqual([`GET ${url(M1)}`, `PATCH ${url(M1)}`, `GET ${url(M1)}`, `GET ${url(M2)}`, `PATCH ${url(M2)}`])
    expect(w.lines.slice(1)).toEqual([retiredLine(M1), retiredLine(M2)])
    expect(last(w.events)).toEqual(retireOf({ ids: ['m1', 'm2'] }))
    expect(w.questions()).toEqual([])
  })

  test('già ritirata con un altro motivo: resta «era già ritirata», senza PATCH', async () => {
    const w = await retiring([M1], { read: { m1: [memoryReply('m1', 'Fatto uno', 'invalidated', 'Un altro motivo')] } })
    await w.answer('q1', 'yes')
    expect([w.patched(), w.lines]).toEqual([[], [skippedLine(M1, 'invalidated')]])
    expect(w.after()).toEqual([retireOf({ skipped: [{ id: 'm1', why: 'invalidated' }] })])
  })

  test('tutte saltate: nessuna PATCH, action invalidated con ids vuoto, chiave cancellata', async () => {
    const w = await retiring([M1, M2], { read: { m1: [{ status: 404, text: '' }], m2: [memoryReply('m2', 'Nuovo')] } })
    await w.answer('q1', 'yes')
    expect(w.patched()).toEqual([])
    expect(w.lines).toEqual([skippedLine(M1, 'missing'), skippedLine(M2, 'changed', 'Nuovo')])
    expect(w.after()).toEqual([retireOf({ skipped: [{ id: 'm1', why: 'missing' }, { id: 'm2', why: 'changed' }] })])
    expect(w.questions()).toEqual([])
  })

  for (const [label, reply, error] of [
    ['http 500', { status: 500, text: 'boom' }, 'http 500'],
    ['http 422', { status: 422, text: '{}' }, 'http 422'],
    ['rete', 'network', 'network'],
    ['scadenza dei 10 s', 'timeout', 'timeout'],
    ['corpo non JSON', { status: 200, text: '<html>' }, 'json'],
    ['corpo senza text', { status: 200, text: '{"id":"m1","state":"valid"}' }, 'format: text'],
    ['text non stringa', { status: 200, text: '{"id":"m1","text":7,"state":"valid"}' }, 'format: text'],
    ['corpo che non è un oggetto', { status: 200, text: '["Fatto uno"]' }, 'format: text'],
    ['corpo senza state', { status: 200, text: '{"id":"m1","text":"Fatto uno"}' }, 'format: state'],
    ['state sconosciuto', memoryReply('m1', 'Fatto uno', 'archived'), 'format: state'],
  ] as const)
    test(`lettura fallita (${label}): nessuna PATCH, la domanda torna com era, riga del ritiro fallito`, async () => {
      const w = await retiring([M1, M2], { read: { m1: [reply] } })
      const q = w.stored()
      await w.answer('q1', 'yes')
      expect(w.retireCalls()).toEqual([`GET ${url(M1)}`])
      expect(JSON.stringify(w.stored())).toBe(JSON.stringify(q))
      expect(w.lines).toEqual([failedLine(error, [], true)])
      expect(w.after()).toEqual([retireOf({ action: 'error', error, restored: true })])
      expect([w.questions(), w.changed(), w.notArrived()]).toEqual([[QKEY], 3, 0])
    })

  test('lettura scaduta: la scadenza è di 10 s', async () => {
    const w = await retiring([M1], { read: { m1: ['timeout'] } })
    await w.answer('q1', 'yes')
    expect(w.readSleeps).toEqual([10_000])
  })

  test('una ritirata, una saltata, poi una lettura fallita: riga della saltata, poi quella del ritiro fallito; torna solo la terza; un altro Sì la ritira', async () => {
    const w = await retiring([M1, M2, M3], { read: { m2: [memoryReply('m2', 'Fatto due, corretto')], m3: ['network'] } })
    const q = w.stored()
    await w.answer('q1', 'yes')
    expect(w.retireCalls()).toEqual([`GET ${url(M1)}`, `PATCH ${url(M1)}`, `GET ${url(M2)}`, `GET ${url(M3)}`])
    expect(w.lines).toEqual([skippedLine(M2, 'changed', 'Fatto due, corretto'), failedLine('network', [M1], true)])
    expect(w.after()).toEqual([retireOf({ action: 'error', ids: ['m1'], skipped: [{ id: 'm2', why: 'changed' }], error: 'network', restored: true })])
    // JSON.stringify confronta anche l'ordine delle chiavi.
    expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, memories: q.memories.slice(2) }))
    await w.answer('q1', 'yes')
    expect(w.retireCalls().slice(4)).toEqual([`GET ${url(M3)}`, `PATCH ${url(M3)}`])
    expect(w.lines.slice(2)).toEqual([retiredLine(M3)])
    expect(last(w.events)).toEqual(retireOf({ ids: ['m3'] }))
    expect(w.questions()).toEqual([])
  })

  test('una saltata, poi una PATCH fallita: la saltata non torna nella domanda, quella fallita sì', async () => {
    const w = await retiring([M1, M2], { read: { m1: [{ status: 404, text: '' }] }, patch: [{ status: 503, text: 'busy' }] })
    const q = w.stored()
    await w.answer('q1', 'yes')
    expect(w.retireCalls()).toEqual([`GET ${url(M1)}`, `GET ${url(M2)}`, `PATCH ${url(M2)}`])
    expect(w.lines).toEqual([skippedLine(M1, 'missing'), failedLine('http 503', [], true)])
    expect(w.after()).toEqual([retireOf({ action: 'error', skipped: [{ id: 'm1', why: 'missing' }], error: 'http 503', restored: true })])
    expect(JSON.stringify(w.stored())).toBe(JSON.stringify({ ...q, memories: q.memories.slice(1) }))
  })

  test('lettura fallita e store che rifiuta il ripristino: restored false, righe senza l ultima frase, retain_error', async () => {
    const w = await retiring([M1, M2], { read: { m1: [memoryReply('m1', 'Nuovo')], m2: [{ status: 500, text: '' }] } })
    w.fails.set = true
    await w.answer('q1', 'yes')
    expect(w.lines).toEqual([skippedLine(M1, 'changed', 'Nuovo'), 'Hindsight: ritiro della memoria NON riuscito — http 500.'])
    expect(w.after()).toEqual([questionError(`set ${QKEY}: store pieno`), retireOf({ action: 'error', skipped: [{ id: 'm1', why: 'changed' }], error: 'http 500', restored: false })])
    expect(w.questions()).toEqual([])
  })

  test('una porta che lancia durante la lettura vale come lettura fallita: la domanda torna nello store', async () => {
    const w = await retiring([M1])
    const http = {
      fetch: async (u: string, init?: HttpInit) => {
        if (init?.method === 'GET') throw new Error('porta rotta')
        return w.ports.http.fetch(u, init)
      },
    }
    await answerQuestion({ ...w.ports, state: w.state, http }, cfg(), ID, 'q1', 'yes')
    expect([w.patched(), w.questions()]).toEqual([[], [QKEY]])
    expect(w.after()).toEqual([retireOf({ action: 'error', error: 'network', restored: true })])
  })

  test('No: nessuna lettura', async () => {
    const w = await retiring([M1])
    await w.answer('q1', 'no')
    expect(w.retireCalls()).toEqual([])
  })
})
