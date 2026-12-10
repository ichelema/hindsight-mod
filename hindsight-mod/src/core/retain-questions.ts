import type { StorePort } from '../ports/ports'
import { type Banks, bankEvent, bankUrl, encodeBank } from './banks'
import type { Config } from './config'
import { cp, squeeze, strip } from './knowledge-page'
import { isObject, oneOf } from './recall-filter'
import { redact } from './redact'
import type { GatePorts, Log, RetainEvent, RetainGate } from './retain'
import { askOpenAi } from './retain-gate'
import type { Judged } from './retain-jev'
import type { Candidate } from './retain-candidates'
import { clip, draftItem, eventLog, hideInLog, invalidateMemory, metadataOf, postItem, type ReadyItem, readMemory, readyItem } from './retain-post'
import type { SessionState } from './session-state'

// Domande di salvataggio e di ritiro (spec/retain/spec.md §12, §13, ADR 0007, 0011, 0020): una chiave
// s:<sessionId>:q:<id> per domanda, con l'item pronto della POST e il context iniziale, oppure con le memorie da
// ritirare; openQuestions le dà alla UI in fila, answerQuestion le consuma una volta sola.

export const PROPOSE_PROMPT =
  'You read a window of a conversation between a developer and the Claude Code coding assistant. Propose ONE short descriptive line for the technical domain of this window (subject and project, e.g. "architettura del recall automatico Hindsight nel plugin Trinity"; never a bare category), in the language of the conversation. Put the line in the "context" field.'
export const PROPOSE_SCHEMA = { type: 'object', additionalProperties: false, properties: { context: { type: 'string' } }, required: ['context'] }

const WHY = ['uncertain', 'no_context', 'ask'] as const
const SOURCES = ['gate', 'proposal', 'fallback', 'explicit'] as const

export type SaveQuestion = {
  kind: 'save'
  createdAt: string
  why: (typeof WHY)[number]
  preview: string
  context: string
  contextSource: (typeof SOURCES)[number]
  bank: string
  bankUrl: string
  item: ReadyItem
  // Lo slug del repo (item.metadata.repo) è di un remote con credenziali che bankEvent nasconde: nel log della risposta
  // va il segnaposto (§16). Alla risposta l'identità del remote non c'è più, quindi lo ricorda la domanda.
  slugHidden?: true
}
export type InvalidateQuestion = {
  kind: 'invalidate'
  createdAt: string
  reason: string
  memories: { id: string; text: string; bank: string; bankUrl: string }[]
}
export type Question = SaveQuestion | InvalidateQuestion

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

// Lo slug di un remote con credenziali, che bankEvent nasconde (§16), altrimenti vuoto: il log non lo scrive.
const hiddenSlug = (banks: Banks) => (banks.slug !== null && bankEvent(banks).slug !== banks.slug ? banks.slug : '')

// L'ora di una domanda nuova, o l'errore di un orologio che rifiuta, anche se lancia prima di dare la promessa.
const createdNow = async (clock: GatePorts['clock']): Promise<{ createdAt: string } | { error: string }> => {
  try {
    return { createdAt: new Date(await clock.now()).toISOString() }
  } catch (e) {
    return { error: message(e) }
  }
}

// changed() dopo una domanda aggiunta, tolta o rimessa: lo store è già cambiato, una UI che lancia non ferma il lavoro.
const notify = (ui: GatePorts['ui']) => {
  try {
    ui.changed()
  } catch {
    // niente da fare: la UI ridisegna alla prossima occasione
  }
}

// clip(testo, 300) del §5, per la riga di una memoria ritirata, nella conversazione e nel pannello: oltre 300 code
// point, i primi 299 più «…».
export const ellipsize = (text: string) => {
  const c = cp(text)
  return c.length > 300 ? `${c.slice(0, 299).join('')}…` : text
}

// Una memoria della domanda di ritiro saltata dopo la rilettura (ADR 0037): testo cambiato, memoria assente o già
// ritirata con un altro motivo.
type Skipped = { id: string; why: 'changed' | 'missing' | 'invalidated' }

// La riga del §14 di una memoria saltata: con il testo cambiato mostra il testo di adesso, altrimenti quello della domanda.
function skipLine(m: InvalidateQuestion['memories'][number], why: Skipped['why'], text: string): string {
  const where = `(bank ${m.bank}, id ${m.id}).`
  if (why === 'changed') return `Hindsight: memoria NON ritirata — il testo è cambiato dopo la domanda, ora dice «${ellipsize(text)}» ${where}`
  return `Hindsight: memoria NON ritirata — ${why === 'missing' ? 'non esiste più' : 'era già ritirata'}: «${ellipsize(m.text)}» ${where}`
}

// La riga di ripiego da repo e branch dei metadata dell'item (vettore context_di_ripiego).
export function fallbackContext(metadata: Record<string, string>): string {
  const { repo, branch } = metadata
  if (repo && branch) return `sessione Claude Code nel repo ${repo}, branch ${branch}`
  if (repo) return `sessione Claude Code nel repo ${repo}`
  if (branch) return `sessione Claude Code sul branch ${branch}`
  return 'sessione Claude Code'
}

type ProposeConfig = Pick<Config, 'openai_api_key' | 'retain_gate_model' | 'retain_gate_timeout'>

// La proposta del modello sul contenuto del §4, validata come il gate (§8): context stringa e nessuna proprietà in più.
// Il tipo di errore va in proposal_error: quelli del client, format: <campo>, empty per una proposta vuota.
async function propose(ports: Pick<GatePorts, 'http' | 'clock'>, cfg: ProposeConfig, content: string): Promise<{ context: string } | { error: string }> {
  const r = await askOpenAi(ports, cfg, {
    model: cfg.retain_gate_model,
    messages: [
      { role: 'system', content: PROPOSE_PROMPT },
      { role: 'user', content },
    ],
    response_format: { type: 'json_schema', json_schema: { name: 'retain_context_proposal', schema: PROPOSE_SCHEMA, strict: true } },
  })
  if (!r.ok) return { error: r.error }
  const { context } = r.value
  if (typeof context !== 'string') return { error: 'format: context' }
  const extra = Object.keys(r.value).find(k => k !== 'context')
  if (extra !== undefined) return { error: `format: ${extra}` }
  // Redatta dopo la compressione, come il context del gate (ADR 0034): il testo che resta non cambia più con redact.
  const line = redact(squeeze(context))
  return line === '' ? { error: 'empty' } : { context: line }
}

type Initial = Pick<SaveQuestion, 'context' | 'contextSource'> & { error?: string }

// Context iniziale (§12, ADR 0020): il gate, altrimenti la proposta, altrimenti la riga di ripiego.
async function initialContext(ports: Pick<GatePorts, 'http' | 'clock'>, cfg: ProposeConfig, content: string, v: Judged, metadata: Record<string, string>): Promise<Initial> {
  if (v.context !== '') return { context: v.context, contextSource: 'gate' }
  const p = await propose(ports, cfg, content)
  return 'context' in p ? { context: p.context, contextSource: 'proposal' } : { context: fallbackContext(metadata), contextSource: 'fallback', error: p.error }
}

type AskPorts = Pick<GatePorts, 'http' | 'clock' | 'session' | 'state' | 'ui' | 'id'>
type AskConfig = ProposeConfig & Pick<Config, 'api_base' | 'core_bank'>

// Domanda di salvataggio, solo in live con la UI (§10, §12): item della POST con context vuoto e timestamp del gate,
// context iniziale, scrittura con lo stato della sessione, poi changed() e retain_question. Una scrittura rifiutata,
// lo stato assente o un orologio che rifiuta danno retain_skip no_pending con l'errore. banks: quelli del gate.
// Un'eccezione delle porte la cattura retainGate. Restituisce il createdAt della domanda scritta, altrimenti undefined.
export async function askToSave(ports: AskPorts, cfg: AskConfig, sessionId: string, window: RetainGate, v: Judged, banks: Banks, log: Log): Promise<string | undefined> {
  const [draft, metadata, at] = await Promise.all([
    draftItem(cfg, sessionId, window, v, banks),
    metadataOf(ports.session, sessionId, banks.slug),
    createdNow(ports.clock),
  ])
  if ('error' in at) return void log('retain_skip', { reason: 'no_pending', error: at.error })

  const item = readyItem(draft, '', at.createdAt, metadata)
  const why = v.action === 'uncertain' ? 'uncertain' : v.context === '' ? 'no_context' : 'ask'
  const id = ports.id()
  const name = `q:${id}`
  // Senza stato la domanda non si scriverà: nessuna proposta da pagare.
  const state = ports.state
  if (!state) return void log('retain_skip', { reason: 'no_pending', error: `set s:${sessionId}:${name}: no session state` })
  const { context, contextSource, error } = await initialContext(ports, cfg, window.content, v, metadata)
  // La domanda ricorda lo slug nascosto, perché alla risposta l'identità del remote non c'è più.
  const hidden = hiddenSlug(banks)
  const question: SaveQuestion = {
    kind: 'save',
    createdAt: at.createdAt,
    why,
    preview: v.preview,
    context,
    contextSource,
    bank: banks.retain_bank,
    bankUrl: bankUrl(cfg.api_base, banks.retain_bank),
    item,
    ...(hidden ? { slugHidden: true } : {}),
  }
  const r = await state.set(name, question)
  if (!r.ok) return void log('retain_skip', { reason: 'no_pending', error: `${r.op} ${r.key}: ${r.error}` })
  notify(ports.ui)
  log('retain_question', {
    id,
    why,
    doc_id: item.document_id,
    // Nel log il context non porta lo slug nascosto, qualunque sia l'origine: riga di ripiego, gate o proposta.
    context: hidden ? hideInLog(context, hidden) : context,
    context_source: contextSource,
    ...(error === undefined ? {} : { proposal_error: error }),
    preview: clip(v.preview),
  })
  return at.createdAt
}

// Domanda di ritiro delle memorie smentite, solo in live con la UI (§10 punto 5, §12): bank e URL di ogni candidato,
// scrittura con lo stato della sessione, poi changed() e invalidate_question. Una scrittura rifiutata, lo stato assente
// o un orologio che rifiuta danno invalidate_skip no_pending con l'errore. Un'eccezione delle porte la cattura
// retainGate.
export async function askToInvalidate(
  ports: Pick<GatePorts, 'clock' | 'state' | 'ui' | 'id'>,
  cfg: Pick<Config, 'api_base'>,
  sessionId: string,
  reason: string,
  contradicted: readonly Candidate[],
  banks: Banks,
  log: Log,
  savedAt: string | undefined,
): Promise<void> {
  const skip = (error: string) => log('invalidate_skip', { reason: 'no_pending', error })
  // Dopo una domanda di salvataggio dello stesso turno prende il suo createdAt: a parità la fila mette prima il
  // salvataggio, anche se tra le due letture l'orologio è tornato indietro.
  const at = savedAt === undefined ? await createdNow(ports.clock) : { createdAt: savedAt }
  if ('error' in at) return skip(at.error)
  const id = ports.id()
  const name = `q:${id}`
  if (!ports.state) return skip(`set s:${sessionId}:${name}: no session state`)
  const question: InvalidateQuestion = {
    kind: 'invalidate',
    createdAt: at.createdAt,
    reason,
    memories: contradicted.map(c => ({ id: c.id, text: c.text, bank: c.bank, bankUrl: bankUrl(cfg.api_base, c.bank) })),
  }
  const r = await ports.state.set(name, question)
  if (!r.ok) return skip(`${r.op} ${r.key}: ${r.error}`)
  notify(ports.ui)
  // Il motivo nasce redatto intero (ADR 0034), prima del taglio a 300 che può spezzare un segreto (§16). Può ripetere
  // lo slug nascosto.
  const hidden = hiddenSlug(banks)
  log('invalidate_question', { id, ids: question.memories.map(m => m.id), reason: clip(hidden ? hideInLog(reason, hidden) : reason) })
}

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string')

// L'item di una domanda letta dallo store, o il primo campo sbagliato.
function itemOf(v: unknown): ReadyItem | string {
  if (!isObject(v)) return 'item'
  const { content, context, tags, observation_scopes, timestamp, metadata, document_id } = v
  if (typeof content !== 'string') return 'item.content'
  if (typeof context !== 'string') return 'item.context'
  if (!isStrings(tags)) return 'item.tags'
  if (!Array.isArray(observation_scopes) || !observation_scopes.every(isStrings)) return 'item.observation_scopes'
  if (typeof timestamp !== 'string') return 'item.timestamp'
  const meta = isObject(metadata) ? Object.entries(metadata) : undefined
  if (!meta?.every((e): e is [string, string] => typeof e[1] === 'string')) return 'item.metadata'
  if (typeof document_id !== 'string') return 'item.document_id'
  return { content, context, tags, observation_scopes, timestamp, metadata: Object.fromEntries(meta), document_id }
}

const isDate = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))

// Una domanda di ritiro letta dallo store, o il primo campo sbagliato: almeno una memoria, ognuna con un id.
function invalidateOf(v: Record<string, unknown>): InvalidateQuestion | string {
  const { createdAt, reason, memories } = v
  if (!isDate(createdAt)) return 'createdAt'
  if (typeof reason !== 'string') return 'reason'
  if (!Array.isArray(memories) || memories.length === 0) return 'memories'
  const out: InvalidateQuestion['memories'] = []
  for (const m of memories) {
    if (!isObject(m)) return 'memories'
    const { id, text, bank, bankUrl } = m
    if (typeof id !== 'string' || id === '') return 'memories.id'
    if (typeof text !== 'string') return 'memories.text'
    if (typeof bank !== 'string') return 'memories.bank'
    if (typeof bankUrl !== 'string') return 'memories.bankUrl'
    out.push({ id, text, bank, bankUrl })
  }
  return { kind: 'invalidate', createdAt, reason, memories: out }
}

// Una domanda letta dallo store, di salvataggio o di ritiro, o il primo campo sbagliato; le chiavi in più restano fuori.
function questionOf(v: unknown): Question | string {
  if (isObject(v) && v.kind === 'invalidate') return invalidateOf(v)
  if (!isObject(v) || v.kind !== 'save') return 'kind'
  const { createdAt, why, preview, context, contextSource, bank } = v
  if (!isDate(createdAt)) return 'createdAt'
  if (!oneOf(WHY, why)) return 'why'
  if (typeof preview !== 'string') return 'preview'
  if (typeof context !== 'string') return 'context'
  if (!oneOf(SOURCES, contextSource)) return 'contextSource'
  if (typeof bank !== 'string') return 'bank'
  if (typeof v.bankUrl !== 'string') return 'bankUrl'
  const item = itemOf(v.item)
  if (typeof item === 'string') return item
  if (v.slugHidden !== undefined && v.slugHidden !== true) return 'slugHidden'
  return { kind: 'save', createdAt, why, preview, context, contextSource, bank, bankUrl: v.bankUrl, item, ...(v.slugHidden ? { slugHidden: true } : {}) }
}

export type OpenQuestion = { id: string; question: Question }

const rank = (q: Question) => (q.kind === 'save' ? 0 : 1)

// Le domande aperte della sessione (§12), in fila: createdAt, a parità il salvataggio prima del ritiro, poi l'id: così
// il ritiro sta dopo il salvataggio dello stesso turno anche con lo stesso orario. Una domanda fuori forma non entra nella
// lista, dà retain_error con where questions e si cancella (ADR 0018); una keys, get o delete che rifiuta dà un altro
// retain_error, e una chiave che non si legge resta nello store. complete è false se keys o una get hanno rifiutato: la
// lista può non avere tutte le domande, e chi la legge non la tratta come una fila vuota. Non lancia mai, nemmeno con
// un log che lancia.
export async function openQuestions(
  ports: { store: StorePort; log: (ev: RetainEvent) => void },
  cfg: Pick<Config, 'retain_mode'>,
  sessionId: string,
): Promise<{ open: OpenQuestion[]; complete: boolean }> {
  const log = eventLog(ports.log, sessionId, cfg.retain_mode)
  const fail = (fields: Record<string, unknown>) => log('retain_error', { ...fields, where: 'questions' })
  const prefix = `s:${sessionId}:q:`
  let keys: string[]
  try {
    keys = (await ports.store.keys()).filter(k => k.startsWith(prefix))
  } catch (e) {
    fail({ error: `keys ${prefix}*: ${message(e)}` })
    return { open: [], complete: false }
  }
  const out: OpenQuestion[] = []
  let complete = true
  for (const key of keys) {
    const id = key.slice(prefix.length)
    let value: unknown
    try {
      value = await ports.store.get(key)
    } catch (e) {
      fail({ id, error: `get ${key}: ${message(e)}` })
      complete = false
      continue
    }
    // Una risposta data tra keys e get ha già tolto la chiave: niente da dire.
    if (value === undefined) continue
    const question = questionOf(value)
    if (typeof question !== 'string') {
      out.push({ id, question })
      continue
    }
    fail({ id, error: `format: ${question}` })
    try {
      await ports.store.delete(key)
    } catch (e) {
      fail({ id, error: `delete ${key}: ${message(e)}` })
    }
  }
  out.sort(
    (a, b) => Date.parse(a.question.createdAt) - Date.parse(b.question.createdAt) || rank(a.question) - rank(b.question) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )
  return { open: out, complete }
}

export const LABELS = { explicit: 'indicato da te', proposal: 'proposto dal modello', fallback: 'ricavato da repo/branch' } as const

// Lo stato, la UI e il log di una sessione: dove va l'esito di una risposta.
type AnswerSession = Pick<GatePorts, 'ui' | 'log'> & { state: Pick<SessionState, 'take' | 'set'> | undefined }
// after: letta dopo la richiesta, la sessione aperta in quel momento con lo stesso id (decisione A1 su ICH-260). Dopo un
// reload della mod lo stato della risposta è sigillato e rifiuta la set che rimette la domanda: l'esito va alla
// sessione che la continua. undefined, un rifiuto o nessuna porta: l'esito resta alla sessione della risposta.
type AnswerPorts = Pick<GatePorts, 'http' | 'clock'> & AnswerSession & { after?: () => Promise<AnswerSession | undefined> }

// Risposta a una domanda (§13, §14, §16; ADR 0011): la domanda si legge e si cancella nella coda della sua chiave,
// quindi un secondo Sì trova la chiave assente e non fa niente. No scarta in silenzio. Sì a un salvataggio fa la POST
// del §11 sul bank della domanda con il context scelto; se la POST fallisce la domanda torna nello store con lo stesso
// id e il context scelto, senza marker del failcheck. Sì a un ritiro rilegge ogni memoria e fa una PATCH reversibile
// per quelle invariate (ADR 0037); dopo un errore le memorie non ritirate né saltate tornano nella domanda. Vale con
// qualunque retain_mode: la persona ha chiesto un'azione esplicita. Non lancia mai, nemmeno con un log che lancia.
export async function answerQuestion(ports: AnswerPorts, cfg: Pick<Config, 'retain_mode'>, sessionId: string, id: string, answer: 'yes' | 'no', context?: string): Promise<void> {
  // La sessione che riceve le righe, gli eventi e la domanda rimessa: quella della risposta, poi quella di after.
  let via: AnswerSession = ports
  const settle = async () => {
    if (ports.after) via = (await Promise.resolve().then(ports.after).catch(() => undefined)) ?? via
  }
  const log = (name: RetainEvent['name'], fields: Record<string, unknown>) => eventLog(via.log, sessionId, cfg.retain_mode)(name, fields)
  const fail = (error: string) => log('retain_error', { id, error, where: 'questions' })
  const changed = () => notify(via.ui)
  const say = (line: string) => {
    try {
      via.ui.log(line)
    } catch (e) {
      log('retain_error', { error: message(e), where: 'notice' })
    }
  }

  // L'ora di arrivo della risposta, letta subito: wait_ms non conta l'attesa nella coda dello store. Un orologio che
  // rifiuta, o che lancia prima di dare la promessa, vale null e la risposta prosegue.
  const arrived = (async () => ports.clock.now())().catch(() => null)

  const name = `q:${id}`
  const state = ports.state
  if (!state) return fail(`get s:${sessionId}:${name}: no session state`)
  const taken = await state.take(name)
  if (taken.error) return fail(`${taken.error.op} ${taken.error.key}: ${taken.error.error}`)
  if (taken.value === undefined) return
  changed()
  const q = questionOf(taken.value)
  if (typeof q === 'string') return fail(`format: ${q}`)

  const at = await arrived
  const wait_ms = at === null ? null : at - Date.parse(q.createdAt)

  if (q.kind === 'invalidate') {
    // ids: le memorie ritirate da questa risposta; skipped: quelle saltate dopo la rilettura, con il motivo.
    const consent = (action: 'invalidated' | 'error' | 'discarded', ids: string[], skipped: Skipped[], o: { error?: string; restored?: boolean } = {}) =>
      log('invalidate_consent', { id, answer, action, ids, skipped, error: o.error ?? null, restored: o.restored ?? null, wait_ms })
    if (answer === 'no') return consent('discarded', [], [])
    // Per memoria, nell'ordine, la rilettura e poi la PATCH (ADR 0037): la PATCH parte solo per una memoria valida con il
    // testo della domanda. Una memoria cambiata, assente o già ritirata con un altro motivo si salta con la sua riga; una
    // lettura o una PATCH fallita ferma le altre. Una porta che lancia vale come richiesta fallita.
    const retired: InvalidateQuestion['memories'] = []
    const skipped: Skipped[] = []
    // Le righe nell'ordine delle memorie: ritirate e saltate.
    const lines: { line: string; skip: boolean }[] = []
    let stop = q.memories.length
    let error: string | undefined
    for (const [i, m] of q.memories.entries()) {
      const read = await readMemory(ports, m.bankUrl, m.id).catch((e: unknown) => ({ error: message(e) }))
      if ('error' in read) {
        error = read.error
        stop = i
        break
      }
      // Già ritirata con il motivo della domanda: la PATCH di un Sì precedente, scaduta ma arrivata al server (review
      // di ICH-661, #1). Conta come ritirata da questa risposta, senza un'altra PATCH.
      const why = 'missing' in read ? 'missing' : read.state === 'valid' ? (read.text === m.text ? undefined : 'changed') : read.reason === q.reason ? undefined : 'invalidated'
      if (why !== undefined) {
        skipped.push({ id: m.id, why })
        lines.push({ line: skipLine(m, why, 'text' in read ? read.text : m.text), skip: true })
        continue
      }
      if ('state' in read && read.state === 'valid') {
        error = (await invalidateMemory(ports, m.bankUrl, m.id, q.reason).catch((e: unknown) => ({ error: message(e) }))).error
        if (error !== undefined) {
          stop = i
          break
        }
      }
      retired.push(m)
      // Il ripristino REST vale su ogni bank (ADR 0038): l'URL vero della PATCH, anche con lo slug che il log nasconde.
      lines.push({ line: `Hindsight: memoria ritirata — «${ellipsize(m.text)}» (bank ${m.bank}, id ${m.id}). Per ripristinarla: PATCH ${m.bankUrl}/memories/${encodeBank(m.id)} con {"state":"valid"}.`, skip: false })
    }
    await settle()
    const ids = retired.map(m => m.id)
    if (error === undefined) {
      for (const { line } of lines) say(line)
      return consent('invalidated', ids, skipped)
    }
    // Le memorie dalla prima non riuscita in poi tornano nella domanda, con lo stesso id; le saltate no.
    const back = await (via.state ?? state).set(name, { ...q, memories: q.memories.slice(stop) })
    if (back.ok) changed()
    else fail(`${back.op} ${back.key}: ${back.error}`)
    // Dopo un errore le ritirate stanno solo nella riga del ritiro fallito (decisione dell'utente su ICH-259).
    for (const { line } of lines.filter(l => l.skip)) say(line)
    const already = retired.length === 0 ? '' : ` Già ritirate: ${retired.map(m => `${m.id} (bank ${m.bank})`).join(', ')}.`
    say(`Hindsight: ritiro della memoria NON riuscito — ${error}.${already}${back.ok ? ' La domanda resta aperta per le altre: rispondi Sì per riprovare.' : ''}`)
    return consent('error', ids, skipped, { error, restored: back.ok })
  }

  type Outcome = { status?: number; context?: string; context_source?: string; error?: string; restored?: boolean }
  const consent = (action: 'saved' | 'error' | 'discarded', o: Outcome = {}) =>
    log('retain_consent', {
      id,
      answer,
      action,
      status: o.status ?? null,
      context: o.context ?? null,
      context_source: o.context_source ?? null,
      error: o.error ?? null,
      restored: o.restored ?? null,
      wait_ms,
    })
  if (answer === 'no') return consent('discarded')

  // Il testo della persona vince se, senza spazi ai bordi e redatto (ADR 0013), non è vuoto e cambia il context della
  // domanda. Il campo intatto si confronta prima di redact: la riga di ripiego non è redatta, e confermata com'è resta
  // fallback; cambiata, anche solo nel segreto, va alla POST redatta (ADR 0034).
  const stripped = context === undefined ? '' : strip(context)
  const typed = redact(stripped)
  const explicit = typed !== '' && stripped !== q.context && typed !== q.context
  const chosen: Pick<SaveQuestion, 'context' | 'contextSource'> = explicit ? { context: typed, contextSource: 'explicit' } : { context: q.context, contextSource: q.contextSource }
  // Nel log lo slug nascosto resta nascosto anche dentro il context; la POST, lo store e la riga hanno il testo vero.
  // Del testo della persona hideInLog guarda il testo prima di redact, perché i due ordini di redazione si disturbano.
  const slug = q.item.metadata.repo
  const shown = { context: q.slugHidden && slug ? hideInLog(explicit ? stripped : q.context, slug) : chosen.context, context_source: chosen.contextSource }

  // Una porta che lancia vale come POST fallita: la domanda, già tolta dallo store, deve poter tornare.
  const r = await postItem(ports, q.bankUrl, { ...q.item, context: chosen.context }).catch((e: unknown) => ({ error: message(e) }))
  await settle()
  if (!('error' in r)) {
    const source = chosen.contextSource
    say(`Hindsight: memoria salvata — ${q.preview}${source === 'gate' ? '' : ` [context «${chosen.context}», ${LABELS[source]}]`}`)
    return consent('saved', { ...shown, status: r.status })
  }
  const back = await (via.state ?? state).set(name, { ...q, ...chosen })
  if (back.ok) changed()
  else fail(`${back.op} ${back.key}: ${back.error}`)
  say(`Hindsight: salvataggio della memoria in attesa NON riuscito — ${r.error}.${back.ok ? ' La domanda resta aperta: rispondi Sì per riprovare.' : ''}`)
  consent('error', { ...shown, error: r.error, restored: back.ok })
}
