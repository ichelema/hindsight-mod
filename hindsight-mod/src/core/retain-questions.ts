import type { StorePort } from '../ports/ports'
import { type Banks, bankEvent, bankUrl } from './banks'
import type { Config } from './config'
import { squeeze } from './knowledge-page'
import { isObject, oneOf } from './recall-filter'
import type { GatePorts, Log, RetainEvent, RetainGate } from './retain'
import { askOpenAi } from './retain-gate'
import type { Judged } from './retain-jev'
import { clip, draftItem, metadataOf, type ReadyItem, readyItem } from './retain-post'

// Domande di salvataggio (spec/retain/spec.md §12, ADR 0007, 0011, 0020): una chiave s:<sessionId>:q:<id> per domanda,
// con l'item pronto della POST e il context iniziale; openQuestions le dà alla UI in fila.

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
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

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
  const line = squeeze(context)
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
// Un'eccezione delle porte la cattura retainGate.
export async function askToSave(ports: AskPorts, cfg: AskConfig, sessionId: string, window: RetainGate, v: Judged, banks: Banks, log: Log): Promise<void> {
  const [draft, metadata, at] = await Promise.all([
    draftItem(cfg, sessionId, window, v, banks),
    metadataOf(ports.session, sessionId, banks.slug),
    ports.clock
      .now()
      .then(t => ({ createdAt: new Date(t).toISOString() }))
      .catch((e: unknown) => ({ error: message(e) })),
  ])
  if ('error' in at) return log('retain_skip', { reason: 'no_pending', error: at.error })

  const item = readyItem(draft, '', at.createdAt, metadata)
  const why = v.action === 'uncertain' ? 'uncertain' : v.context === '' ? 'no_context' : 'ask'
  const id = ports.id()
  const name = `q:${id}`
  // Senza stato la domanda non si scriverà: nessuna proposta da pagare.
  const state = ports.state
  if (!state) return log('retain_skip', { reason: 'no_pending', error: `set s:${sessionId}:${name}: no session state` })
  const { context, contextSource, error } = await initialContext(ports, cfg, window.content, v, metadata)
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
  }
  const r = await state.set(name, question)
  if (!r.ok) return log('retain_skip', { reason: 'no_pending', error: `${r.op} ${r.key}: ${r.error}` })
  try {
    ports.ui.changed()
  } catch {
    // la domanda è già nello store: una UI che lancia non ferma il lavoro staccato
  }
  log('retain_question', {
    id,
    why,
    doc_id: item.document_id,
    // La riga di ripiego porta lo slug: nel log va quello di bankEvent, che nasconde un remote con credenziali (§16).
    context: contextSource === 'fallback' && metadata.repo ? fallbackContext({ ...metadata, repo: bankEvent(banks).slug ?? '' }) : context,
    context_source: contextSource,
    ...(error === undefined ? {} : { proposal_error: error }),
    preview: clip(v.preview),
  })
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

// Una domanda letta dallo store, o il primo campo sbagliato. Per ora solo kind save (il ritiro arriva con ICH-259);
// le chiavi in più restano fuori.
function questionOf(v: unknown): SaveQuestion | string {
  if (!isObject(v) || v.kind !== 'save') return 'kind'
  const { createdAt, why, preview, context, contextSource, bank } = v
  if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))) return 'createdAt'
  if (!oneOf(WHY, why)) return 'why'
  if (typeof preview !== 'string') return 'preview'
  if (typeof context !== 'string') return 'context'
  if (!oneOf(SOURCES, contextSource)) return 'contextSource'
  if (typeof bank !== 'string') return 'bank'
  if (typeof v.bankUrl !== 'string') return 'bankUrl'
  const item = itemOf(v.item)
  if (typeof item === 'string') return item
  return { kind: 'save', createdAt, why, preview, context, contextSource, bank, bankUrl: v.bankUrl, item }
}

export type OpenQuestion = { id: string; question: SaveQuestion }

// Le domande aperte della sessione (§12), in fila: createdAt, a parità l'id. Una domanda fuori forma non entra nella
// lista, dà retain_error con where questions e si cancella (ADR 0018); una keys, get o delete che rifiuta dà un altro
// retain_error, e una chiave che non si legge resta nello store. Non lancia mai, nemmeno con un log che lancia.
export async function openQuestions(
  ports: { store: StorePort; log: (ev: RetainEvent) => void },
  cfg: Pick<Config, 'retain_mode'>,
  sessionId: string,
): Promise<OpenQuestion[]> {
  const head = { session: sessionId.slice(0, 8), mode: cfg.retain_mode }
  const fail = (fields: Record<string, unknown>) => {
    try {
      ports.log({ name: 'retain_error', fields: { ...head, ...fields, where: 'questions' } })
    } catch {
      // un log rotto non toglie le domande alla UI
    }
  }
  const prefix = `s:${sessionId}:q:`
  let keys: string[]
  try {
    keys = (await ports.store.keys()).filter(k => k.startsWith(prefix))
  } catch (e) {
    fail({ error: `keys ${prefix}*: ${message(e)}` })
    return []
  }
  const out: OpenQuestion[] = []
  for (const key of keys) {
    const id = key.slice(prefix.length)
    let value: unknown
    try {
      value = await ports.store.get(key)
    } catch (e) {
      fail({ id, error: `get ${key}: ${message(e)}` })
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
  return out.sort((a, b) => Date.parse(a.question.createdAt) - Date.parse(b.question.createdAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}
