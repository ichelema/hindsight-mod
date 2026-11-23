// Memoria di progetto: note persistenti nel `$.store`. Pura rispetto al motore:
// parla solo con l'interfaccia `Storage`, quindi si prova con un Map in memoria.
//
// Idee chiave:
//  - id = hash del testo normalizzato. Salvare due volte la stessa nota e
//    idempotente (stessa chiave) e due processi che salvano lo stesso testo
//    scrivono lo stesso valore: nessun duplicato, nessuna corsa da risolvere.
//  - un tetto sul numero di note (maxNotes) con compattazione deterministica: il
//    peso massimo in byte e quindi limitato per costruzione (vedi WORST_CASE_BYTES).
//  - lo schema ha una versione e una migrazione; una versione piu nuova della
//    nostra blocca le scritture invece di rovinare dati che non capiamo.

import { NOTE_KINDS, TAG_PATTERN } from './specs'
import { KEY, keysWith } from './storage'
import type { Storage } from './storage'
import { base36, fnv1a, oneLine, tokenize } from './text'
import type { ListArgs, NoteKind, SaveArgs, SearchArgs } from './validate'

export const SCHEMA_VERSION = 1

export type NoteAuthor = 'model' | 'user' | 'broker'

export type Note = {
  id: string
  text: string
  kind: NoteKind
  tags: string[]
  pinned: boolean
  /** Argomento assegnato dal classificatore (autoLabel); null finche manca. */
  topic: string | null
  by: NoteAuthor
  createdAt: number
  updatedAt: number
  usedAt: number
  uses: number
}

type Meta = { v: number; createdAt: number; migratedAt?: number }

const TAG = new RegExp(TAG_PATTERN)

const asNumber = (value: unknown, fallback: number): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

/** Rilegge una nota da un valore qualunque: lo store e condiviso, quindi non si fida della forma. */
export function readNote(raw: unknown): Note | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  const r = raw as Record<string, unknown>
  const kind = NOTE_KINDS.find(candidate => candidate === r.kind)
  if (typeof r.id !== 'string' || typeof r.text !== 'string' || r.text.length === 0 || kind === undefined) return undefined
  const tags = Array.isArray(r.tags) ? r.tags.filter((tag): tag is string => typeof tag === 'string' && TAG.test(tag)).slice(0, 6) : []
  const by = r.by === 'user' || r.by === 'broker' ? r.by : 'model'
  const createdAt = asNumber(r.createdAt, 0)
  return {
    id: r.id,
    text: r.text,
    kind,
    tags,
    pinned: r.pinned === true,
    topic: typeof r.topic === 'string' && r.topic.length > 0 ? r.topic : null,
    by,
    createdAt,
    updatedAt: asNumber(r.updatedAt, createdAt),
    usedAt: asNumber(r.usedAt, 0),
    uses: Math.max(0, Math.floor(asNumber(r.uses, 0))),
  }
}

/** Minuscolo e spazi compressi: due testi che differiscono solo cosi sono la stessa nota. */
export function normalizeForId(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim()
}

/** Id breve e ordinabile della nota: hash del testo normalizzato, con un sale per le collisioni. */
export function noteId(normalized: string, salt = 0): string {
  return base36(fnv1a(salt === 0 ? normalized : `${normalized}#${salt}`), 7)
}

// --- Schema e migrazione ----------------------------------------------------

export type SchemaState = { ok: true; migrated: number } | { ok: false; reason: string }

function readMeta(raw: unknown): Meta | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const r = raw as Record<string, unknown>
  if (typeof r.v !== 'number' || !Number.isInteger(r.v)) return undefined
  return { v: r.v, createdAt: asNumber(r.createdAt, 0), ...(typeof r.migratedAt === 'number' ? { migratedAt: r.migratedAt } : {}) }
}

/** Voce dello schema v0: un array unico sotto la chiave `notes`, di stringhe o di { text, tags?, at? }. */
function legacyEntry(item: unknown): { text: string; tags: string[]; at: number } | undefined {
  if (typeof item === 'string') return item.trim().length >= 3 ? { text: item.trim().slice(0, 2000), tags: [], at: 0 } : undefined
  if (typeof item !== 'object' || item === null) return undefined
  const r = item as Record<string, unknown>
  if (typeof r.text !== 'string' || r.text.trim().length < 3) return undefined
  const tags = Array.isArray(r.tags) ? r.tags.filter((tag): tag is string => typeof tag === 'string' && TAG.test(tag)).slice(0, 6) : []
  return { text: r.text.trim().slice(0, 2000), tags, at: asNumber(r.at, 0) }
}

/**
 * Porta lo store alla versione corrente. Idempotente: si puo richiamare a ogni
 * chiamata (costa una `get`) e anche da due processi insieme, perche le note sono
 * indirizzate dal contenuto. Ordine pensato per i crash: prima le note, poi la
 * versione, per ultima la cancellazione del vecchio array.
 */
export async function ensureSchema(storage: Storage, now: number): Promise<SchemaState> {
  const meta = readMeta(await storage.get(KEY.meta))
  if (meta !== undefined && meta.v > SCHEMA_VERSION) {
    return { ok: false, reason: `the memory was written by a newer version of this plugin (schema v${meta.v}, this build knows v${SCHEMA_VERSION}); update the plugin before using it` }
  }
  if (meta?.v === SCHEMA_VERSION) return { ok: true, migrated: 0 }

  let migrated = 0
  const legacy = await storage.get(KEY.legacyNotes)
  if (Array.isArray(legacy)) {
    for (const item of legacy.slice(0, 1000)) {
      const entry = legacyEntry(item)
      if (entry === undefined) continue
      const slot = await allocateNoteId(storage, entry.text)
      if (slot === undefined || slot.existing !== undefined) continue
      const when = entry.at > 0 ? entry.at : now
      const note: Note = { id: slot.id, text: entry.text, kind: 'note', tags: entry.tags, pinned: false, topic: null, by: 'user', createdAt: when, updatedAt: when, usedAt: 0, uses: 0 }
      await storage.set(KEY.note(note.id), note)
      migrated += 1
    }
  }
  const next: Meta = { v: SCHEMA_VERSION, createdAt: meta?.createdAt ?? now, ...(migrated > 0 ? { migratedAt: now } : {}) }
  await storage.set(KEY.meta, next)
  if (legacy !== undefined) await storage.delete(KEY.legacyNotes)
  return { ok: true, migrated }
}

/** La versione dello schema come testo, per /broker status. */
export async function schemaLabel(storage: Storage): Promise<string> {
  const meta = readMeta(await storage.get(KEY.meta))
  return meta === undefined ? 'non inizializzato' : `v${meta.v}`
}

// --- Lettura -------------------------------------------------------------------

/** Legge tutte le note, a blocchi (non si lanciano centinaia di `get` insieme). Le chiavi rotte vengono restituite a parte. */
export async function loadNotes(storage: Storage): Promise<{ notes: Note[]; corruptKeys: string[] }> {
  const keys = await keysWith(storage, KEY.notePrefix)
  const notes: Note[] = []
  const corruptKeys: string[] = []
  for (let from = 0; from < keys.length; from += 25) {
    const chunk = keys.slice(from, from + 25)
    const values = await Promise.all(chunk.map(key => storage.get(key)))
    chunk.forEach((key, index) => {
      const note = readNote(values[index])
      if (note === undefined) corruptKeys.push(key)
      else notes.push(note)
    })
  }
  return { notes, corruptKeys }
}

export async function countNotes(storage: Storage): Promise<number> {
  return (await keysWith(storage, KEY.notePrefix)).length
}

async function allocateNoteId(storage: Storage, text: string): Promise<{ id: string; existing: Note | undefined } | undefined> {
  const normalized = normalizeForId(text)
  for (let salt = 0; salt < 6; salt += 1) {
    const id = noteId(normalized, salt)
    const existing = readNote(await storage.get(KEY.note(id)))
    if (existing === undefined || normalizeForId(existing.text) === normalized) return { id, existing }
  }
  return undefined
}

// --- Scrittura ---------------------------------------------------------------

export type SaveContext = { now: number; maxNotes: number; by: NoteAuthor }

export type SaveOutcome =
  | { kind: 'created' | 'refreshed'; note: Note; evicted: number; pinDowngraded: boolean }
  | { kind: 'full'; message: string }
  | { kind: 'error'; message: string }

/**
 * Chi eliminare per fare posto: prima le chiavi rotte, poi le note NON fissate
 * meno usate e piu vecchie. Le note fissate non si compattano mai.
 */
export function pickEvictions(notes: readonly Note[], corruptKeys: readonly string[], needed: number): string[] {
  const victims = corruptKeys.slice(0, needed)
  if (victims.length >= needed) return victims
  const candidates = notes
    .filter(note => !note.pinned)
    .sort((a, b) => a.uses - b.uses || Math.max(a.updatedAt, a.usedAt) - Math.max(b.updatedAt, b.usedAt) || (a.id < b.id ? -1 : 1))
  for (const note of candidates) {
    if (victims.length >= needed) break
    victims.push(KEY.note(note.id))
  }
  return victims
}

/** Salva o aggiorna una nota. Non lancia per i casi attesi (memoria piena): li restituisce. */
export async function saveNote(storage: Storage, args: SaveArgs, ctx: SaveContext): Promise<SaveOutcome> {
  const slot = await allocateNoteId(storage, args.text)
  if (slot === undefined) return { kind: 'error', message: 'could not allocate an id for the note' }

  // Le note fissate sono immuni dalla compattazione: se il modello fissasse tutto, la memoria
  // si riempirebbe di intoccabili. Tetto: meta' delle note. Oltre, la nota viene salvata non fissata.
  const maxPinned = Math.max(1, Math.floor(ctx.maxNotes / 2))
  let cache: { notes: Note[]; corruptKeys: string[] } | undefined
  const everything = async (): Promise<{ notes: Note[]; corruptKeys: string[] }> => (cache ??= await loadNotes(storage))

  let pinned = args.pinned
  let pinDowngraded = false
  if (pinned && slot.existing?.pinned !== true) {
    if ((await everything()).notes.filter(note => note.pinned).length >= maxPinned) {
      pinned = false
      pinDowngraded = true
    }
  }

  if (slot.existing !== undefined) {
    const old = slot.existing
    const refreshed: Note = {
      ...old,
      kind: args.kind !== 'note' ? args.kind : old.kind,
      tags: [...new Set([...old.tags, ...args.tags])].slice(0, 6),
      pinned: old.pinned || pinned,
      updatedAt: ctx.now,
    }
    await storage.set(KEY.note(old.id), refreshed)
    return { kind: 'refreshed', note: refreshed, evicted: 0, pinDowngraded }
  }

  let victims: string[] = []
  const count = await countNotes(storage)
  if (count >= ctx.maxNotes) {
    const needed = count - ctx.maxNotes + 1
    const all = await everything()
    victims = pickEvictions(all.notes, all.corruptKeys, needed)
    if (victims.length < needed) {
      return { kind: 'full', message: `memory is full: ${count} notes, the limit is ${ctx.maxNotes}, and the ones left are pinned. Ask the user to free space (/broker forget).` }
    }
  }

  const note: Note = {
    id: slot.id,
    text: args.text,
    kind: args.kind,
    tags: args.tags,
    pinned,
    topic: null,
    by: ctx.by,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    usedAt: 0,
    uses: 0,
  }
  // Prima si scrive la nuova nota, poi si cancella: se il processo muore in mezzo si sfora di una
  // nota (la prossima compattazione la rientra) invece di perdere dati.
  await storage.set(KEY.note(note.id), note)
  for (const key of victims) await storage.delete(key)
  return { kind: 'created', note, evicted: victims.length, pinDowngraded }
}

/** Cancella una nota per id. Restituisce la nota cancellata (per audit e messaggio) o undefined se non c'era. */
export async function forgetNote(storage: Storage, id: string): Promise<Note | undefined> {
  const note = readNote(await storage.get(KEY.note(id)))
  if (note === undefined) return undefined
  await storage.delete(KEY.note(id))
  return note
}

/** Cancella piu note (comando /broker forget). Restituisce quante ne ha tolte. */
export async function forgetWhere(storage: Storage, keep: (note: Note) => boolean): Promise<number> {
  const { notes, corruptKeys } = await loadNotes(storage)
  let removed = 0
  for (const key of corruptKeys) {
    await storage.delete(key)
    removed += 1
  }
  for (const note of notes) {
    if (keep(note)) continue
    await storage.delete(KEY.note(note.id))
    removed += 1
  }
  return removed
}

/** Registra l'uso di una nota (serve alla compattazione). Best effort: una corsa perde al piu un'unita. */
export async function touchNote(storage: Storage, id: string, now: number): Promise<void> {
  const note = readNote(await storage.get(KEY.note(id)))
  if (note === undefined) return
  await storage.set(KEY.note(id), { ...note, uses: note.uses + 1, usedAt: now })
}

/** Assegna l'argomento solo se la nota esiste ancora e non ne ha gia uno (l'etichetta arriva in ritardo). */
export async function setTopic(storage: Storage, id: string, topic: string): Promise<boolean> {
  const note = readNote(await storage.get(KEY.note(id)))
  if (note === undefined || note.topic !== null) return false
  await storage.set(KEY.note(id), { ...note, topic })
  return true
}

// --- Ricerca ---------------------------------------------------------------

export type ScoredNote = { note: Note; score: number }

/** Punteggio di pertinenza: parole intere pesano piu dei prefissi, i tag piu del testo, la frase intera premia. */
export function scoreNote(note: Note, query: { tokens: readonly string[]; phrase: string }): number {
  const words = tokenize(note.text)
  const wordSet = new Set(words)
  let score = 0
  for (const token of query.tokens) {
    if (wordSet.has(token)) score += 3
    else if (token.length >= 3 && words.some(word => word.startsWith(token))) score += 1.5
    if (note.tags.includes(token)) score += 4
    if (note.topic === token) score += 2
    if (note.kind === token) score += 1
  }
  if (query.phrase.length >= 4 && note.text.toLowerCase().includes(query.phrase)) score += 5
  // Gli spareggi contano solo per chi ha gia una corrispondenza: non fanno uscire note estranee.
  return score > 0 ? score + Math.min(note.uses, 10) * 0.1 + (note.pinned ? 0.5 : 0) : 0
}

const byRecent = (a: Note, b: Note): number => b.updatedAt - a.updatedAt || (a.id < b.id ? -1 : 1)

const matches = (note: Note, kind: NoteKind | undefined, tag: string | undefined): boolean => (kind === undefined || note.kind === kind) && (tag === undefined || note.tags.includes(tag))

export async function searchNotes(storage: Storage, args: SearchArgs): Promise<{ hits: ScoredNote[]; total: number; noteCount: number }> {
  const { notes } = await loadNotes(storage)
  const query = { tokens: tokenize(args.query), phrase: oneLine(args.query, 200).toLowerCase() }
  const scored = notes
    .filter(note => matches(note, args.kind, args.tag))
    .map(note => ({ note, score: scoreNote(note, query) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || byRecent(a.note, b.note))
  return { hits: scored.slice(0, args.limit), total: scored.length, noteCount: notes.length }
}

export async function listNotes(storage: Storage, args: ListArgs): Promise<{ items: Note[]; total: number }> {
  const { notes } = await loadNotes(storage)
  const filtered = notes.filter(note => matches(note, args.kind, args.tag)).sort(byRecent)
  return { items: filtered.slice(args.offset, args.offset + args.limit), total: filtered.length }
}
