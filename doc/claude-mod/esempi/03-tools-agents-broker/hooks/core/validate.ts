// Validazione rigorosa dell'input dei tool. Il modello e un chiamante non fidato:
// lo schema JSON che gli mostriamo e un suggerimento, non una garanzia (il motore
// non lo applica ai tool dei plugin). Qui ogni campo e controllato per tipo,
// intervallo e forma; i campi sconosciuti sono un errore; il testo e ripulito.

import { MODEL_NOTE_KINDS, NOTE_KINDS, ID_PATTERN, LIST_PATTERN, TAG_PATTERN } from './specs'
import type { ToolId } from './specs'
import { LIMITS } from './config'
import { jsonBytes, oneLine, sanitizeText } from './text'

export type NoteKind = (typeof NOTE_KINDS)[number]

export type SaveArgs = { text: string; kind: NoteKind; tags: string[]; pinned: boolean }
export type SearchArgs = { query: string; kind: NoteKind | undefined; tag: string | undefined; limit: number }
export type ListArgs = { kind: NoteKind | undefined; tag: string | undefined; limit: number; offset: number }
export type ForgetArgs = { id: string; reason: string }
export type ChecklistAddArgs = { list: string; items: string[] }
export type ChecklistCheckArgs = { list: string; id: string; done: boolean }
export type ChecklistListArgs = { list: string | undefined; includeDone: boolean }

export type Parsed =
  | { tool: 'project_memory_save'; args: SaveArgs }
  | { tool: 'project_memory_search'; args: SearchArgs }
  | { tool: 'project_memory_list'; args: ListArgs }
  | { tool: 'project_memory_forget'; args: ForgetArgs }
  | { tool: 'checklist_add'; args: ChecklistAddArgs }
  | { tool: 'checklist_check'; args: ChecklistCheckArgs }
  | { tool: 'checklist_list'; args: ChecklistListArgs }

export type ParseResult = { ok: true; parsed: Parsed } | { ok: false; error: string }

/** Campi che il motore aggiunge a `e` e che non sono argomenti del modello. */
export const RESERVED_FIELDS: readonly string[] = ['tool', 'tool_use_id', 'agentId', 'requestMeta', 'consent']

/** Quanto JSON accettiamo in ingresso, comunque: oltre, rifiuto prima di guardare i campi. */
const MAX_PAYLOAD_CHARS = 20_000

type Fields = Readonly<Record<string, unknown>>
class InputError extends Error {}
const reject = (message: string): never => {
  throw new InputError(message)
}

const ID = new RegExp(ID_PATTERN)
const LIST = new RegExp(LIST_PATTERN)
const TAG = new RegExp(TAG_PATTERN)

/** Estrae gli argomenti del modello da `e`: tutti i campi propri tranne quelli riservati del motore. */
export function argumentsOf(event: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of Object.keys(event)) {
    if (!RESERVED_FIELDS.includes(key)) out[key] = event[key]
  }
  return out
}

function own(fields: Fields, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined
}

function allowOnly(fields: Fields, allowed: readonly string[]): void {
  const extra = Object.keys(fields).filter(key => !allowed.includes(key))
  if (extra.length > 0) reject(`unexpected field ${extra.slice(0, 3).map(key => `'${oneLine(key, 24)}'`).join(', ')}; allowed: ${allowed.join(', ')}`)
}

function text(fields: Fields, key: string, options: { min: number; max: number; required: boolean; multiline: boolean; maxBytes?: number }): string | undefined {
  if (!own(fields, key)) return options.required ? reject(`'${key}' is required`) : undefined
  const raw = fields[key]
  if (typeof raw !== 'string') return reject(`'${key}' must be a string`)
  // Si controlla la lunghezza grezza prima di pulire: niente lavoro su stringhe enormi.
  if (raw.length > options.max * 4) return reject(`'${key}' is too long (max ${options.max} characters)`)
  const clean = options.multiline ? sanitizeText(raw) : oneLine(raw, options.max * 4)
  if (clean.length < options.min) return reject(`'${key}' must have at least ${options.min} characters`)
  if (clean.length > options.max) return reject(`'${key}' is too long (${clean.length} characters, max ${options.max})`)
  // Il peso reale nello store conta quanto i caratteri: accenti, CJK, emoji e virgolette pesano di piu.
  if (options.maxBytes !== undefined && jsonBytes(clean) > options.maxBytes) {
    return reject(`'${key}' is too heavy once encoded (max ${options.maxBytes} bytes; accented, CJK and emoji characters take more than one byte): shorten it`)
  }
  return clean
}

function patterned(fields: Fields, key: string, pattern: RegExp, required: boolean): string | undefined {
  if (!own(fields, key)) return required ? reject(`'${key}' is required`) : undefined
  const raw = fields[key]
  if (typeof raw !== 'string' || !pattern.test(raw)) return reject(`'${key}' has an invalid format`)
  return raw
}

function integer(fields: Fields, key: string, min: number, max: number, fallback: number): number {
  if (!own(fields, key)) return fallback
  const raw = fields[key]
  if (typeof raw !== 'number' || !Number.isInteger(raw)) return reject(`'${key}' must be an integer`)
  if (raw < min || raw > max) return reject(`'${key}' must be between ${min} and ${max}`)
  return raw
}

function flag(fields: Fields, key: string, fallback: boolean): boolean {
  if (!own(fields, key)) return fallback
  const raw = fields[key]
  return typeof raw === 'boolean' ? raw : reject(`'${key}' must be true or false`)
}

function choice<T extends string>(fields: Fields, key: string, values: readonly T[]): T | undefined {
  if (!own(fields, key)) return undefined
  const raw = fields[key]
  const found = values.find(value => value === raw)
  return found ?? reject(`'${key}' must be one of: ${values.join(', ')}`)
}

function tags(fields: Fields): string[] {
  if (!own(fields, 'tags')) return []
  const raw = fields.tags
  if (!Array.isArray(raw)) return reject("'tags' must be an array of strings")
  if (raw.length > 6) return reject("'tags' accepts at most 6 entries")
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string' || !TAG.test(entry)) return reject("each tag must be lowercase letters, digits, '_' or '-' (max 24 characters)")
    if (!out.includes(entry)) out.push(entry)
  }
  return out
}

function strings(fields: Fields, key: string, maxItems: number, maxChars: number): string[] {
  if (!own(fields, key)) return reject(`'${key}' is required`)
  const raw = fields[key]
  if (!Array.isArray(raw) || raw.length === 0) return reject(`'${key}' must be a non-empty array of strings`)
  if (raw.length > maxItems) return reject(`'${key}' accepts at most ${maxItems} entries`)
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string') return reject(`'${key}' must contain only strings`)
    if (entry.length > maxChars * 4) return reject(`an item is too long (max ${maxChars} characters)`)
    const clean = oneLine(entry, maxChars * 4)
    if (clean.length === 0) return reject('items cannot be empty')
    if (clean.length > maxChars) return reject(`an item is too long (max ${maxChars} characters)`)
    out.push(clean)
  }
  return out
}

/** Valida e normalizza gli argomenti di un tool. Non lancia mai: restituisce un messaggio leggibile dal modello. */
export function parseArgs(tool: ToolId, raw: unknown): ParseResult {
  try {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'the input must be a JSON object' }
    const fields = raw as Fields
    let size = 0
    try {
      size = JSON.stringify(fields).length
    } catch {
      return { ok: false, error: 'the input is not plain JSON data' }
    }
    if (size > MAX_PAYLOAD_CHARS) return { ok: false, error: 'the input is too large' }
    return { ok: true, parsed: parseFields(tool, fields) }
  } catch (error) {
    if (error instanceof InputError) return { ok: false, error: error.message }
    throw error
  }
}

function parseFields(tool: ToolId, fields: Fields): Parsed {
  switch (tool) {
    case 'project_memory_save': {
      allowOnly(fields, ['text', 'kind', 'tags', 'pinned'])
      const body = text(fields, 'text', { min: 3, max: LIMITS.noteChars, required: true, multiline: true, maxBytes: LIMITS.noteBytes }) ?? ''
      return {
        tool,
        args: { text: body, kind: choice(fields, 'kind', MODEL_NOTE_KINDS) ?? 'note', tags: tags(fields), pinned: flag(fields, 'pinned', false) },
      }
    }
    case 'project_memory_search': {
      allowOnly(fields, ['query', 'kind', 'tag', 'limit'])
      const query = text(fields, 'query', { min: 1, max: 200, required: true, multiline: false }) ?? ''
      return {
        tool,
        args: { query, kind: choice(fields, 'kind', NOTE_KINDS), tag: patterned(fields, 'tag', TAG, false), limit: integer(fields, 'limit', 1, 10, 5) },
      }
    }
    case 'project_memory_list': {
      allowOnly(fields, ['kind', 'tag', 'limit', 'offset'])
      return {
        tool,
        args: {
          kind: choice(fields, 'kind', NOTE_KINDS),
          tag: patterned(fields, 'tag', TAG, false),
          limit: integer(fields, 'limit', 1, 50, 20),
          offset: integer(fields, 'offset', 0, 1000, 0),
        },
      }
    }
    case 'project_memory_forget': {
      allowOnly(fields, ['id', 'reason'])
      return { tool, args: { id: patterned(fields, 'id', ID, true) ?? '', reason: text(fields, 'reason', { min: 0, max: 200, required: false, multiline: false }) ?? '' } }
    }
    case 'checklist_add': {
      allowOnly(fields, ['list', 'items'])
      return { tool, args: { list: patterned(fields, 'list', LIST, false) ?? 'default', items: strings(fields, 'items', 10, 200) } }
    }
    case 'checklist_check': {
      allowOnly(fields, ['list', 'id', 'done'])
      return { tool, args: { list: patterned(fields, 'list', LIST, false) ?? 'default', id: patterned(fields, 'id', ID, true) ?? '', done: flag(fields, 'done', true) } }
    }
    case 'checklist_list': {
      allowOnly(fields, ['list', 'includeDone'])
      return { tool, args: { list: patterned(fields, 'list', LIST, false), includeDone: flag(fields, 'includeDone', true) } }
    }
  }
}

/** Riga breve (gia ripulita) che descrive una chiamata: per audit e dialoghi. Mai il contenuto intero. */
export function previewOf(parsed: Parsed): string {
  switch (parsed.tool) {
    case 'project_memory_save':
      return oneLine(parsed.args.text, 80)
    case 'project_memory_search':
      return oneLine(parsed.args.query, 80)
    case 'project_memory_list':
      return `kind=${parsed.args.kind ?? '*'} tag=${parsed.args.tag ?? '*'} limit=${parsed.args.limit}`
    case 'project_memory_forget':
      return `id=${parsed.args.id}`
    case 'checklist_add':
      return `${parsed.args.list}: ${parsed.args.items.length} item`
    case 'checklist_check':
      return `${parsed.args.list}/${parsed.args.id}=${parsed.args.done ? 'done' : 'open'}`
    case 'checklist_list':
      return parsed.args.list ?? '(all lists)'
  }
}
