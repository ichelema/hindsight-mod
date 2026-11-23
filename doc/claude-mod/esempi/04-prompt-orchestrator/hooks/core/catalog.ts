// Catalogo: come si riconoscono macro e snippet su disco e come si suggeriscono.
// Funzioni pure sui DATI che l'adapter ottiene da `$.fs` (elenchi, testi).
//
// Layout della cartella macro:
//   review.md        -> macro  !review   (prima riga facoltativa: <!-- desc: testo -->)
//   snippets.txt     -> snippet  #nome   (una riga "nome: testo" per snippet; // = commento)

import { firstLine, normalizeNewlines, sanitizeForDisplay } from './text'
import { sensitiveReason } from './paths'

export const SNIPPETS_FILE = 'snippets.txt'
/** Oltre questa dimensione un file macro e' rifiutato senza leggerlo. */
export const MAX_MACRO_FILE_BYTES = 64 * 1024
export const MAX_INDEX_ITEMS = 200
export const MAX_SNIPPETS = 200
const MAX_SNIPPET_CHARS = 2000
export const MAX_SUGGESTIONS = 8

const MACRO_NAME = /^[a-z][a-z0-9_-]{0,63}$/

export type IndexItem = { name: string; file: string; size: number; mtimeMs: number }

export type FsEntryLite = { name: string; kind: 'file' | 'dir' | 'other'; size: number; mtimeMs: number; isLink: boolean }

/** `Review.MD` -> `review`; qualsiasi altra cosa (non .md, nome invalido) -> undefined. */
export function macroNameOf(fileName: string): string | undefined {
  if (!/\.md$/i.test(fileName)) return undefined
  const name = fileName.slice(0, -3).toLowerCase()
  return MACRO_NAME.test(name) ? name : undefined
}

/**
 * Trasforma l'elenco di una cartella nell'indice delle macro. Solo file regolari
 * (un link simbolico per `$.fs.list` e' `other`: cosi' una macro non puo' puntare
 * fuori dalla cartella), nomi validi, niente doppioni di maiuscole (Windows), tetto
 * al numero di voci contro cartelle enormi.
 */
export function buildIndex(entries: readonly FsEntryLite[]): { items: IndexItem[]; isCapped: boolean } {
  const byName = new Map<string, IndexItem>()
  for (const e of entries) {
    if (e.kind !== 'file' || e.isLink) continue
    const name = macroNameOf(e.name)
    if (name === undefined) continue
    const prev = byName.get(name)
    if (prev === undefined || e.name < prev.file) byName.set(name, { name, file: e.name, size: e.size, mtimeMs: e.mtimeMs })
  }
  const items = [...byName.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  return items.length > MAX_INDEX_ITEMS
    ? { items: items.slice(0, MAX_INDEX_ITEMS), isCapped: true }
    : { items, isCapped: false }
}

/** Corpo e descrizione di un file macro. Il corpo non finisce mai con a-capo: si usa anche in mezzo a una frase. */
export function parseMacroFile(text: string): { body: string; description: string } {
  let src = normalizeNewlines(text)
  let description = ''
  const m = /^<!--\s*desc:\s*(.*?)\s*-->[ \t]*\n?/.exec(src)
  if (m) {
    description = sanitizeForDisplay(m[1] ?? '').slice(0, 120)
    src = src.slice(m[0].length)
  }
  const body = src.replace(/^\n+/, '').replace(/\s+$/, '')
  return { body, description: description || firstLine(body) }
}

export type SnippetsParsed = { items: [string, string][]; errors: string[] }

/** Legge snippets.txt. Mai eccezioni: le righe sbagliate diventano messaggi, le altre restano valide. */
export function parseSnippets(text: string): SnippetsParsed {
  const items = new Map<string, string>()
  const errors: string[] = []
  const lines = normalizeNewlines(text).split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? '').trim()
    if (line === '' || line.startsWith('//')) continue
    const m = /^([A-Za-z][A-Za-z0-9_-]{0,63})\s*[:=]\s*(.*)$/.exec(line)
    if (!m) {
      errors.push(`riga ${i + 1}: attesa la forma "nome: testo"`)
      continue
    }
    const name = (m[1] ?? '').toLowerCase()
    const value = (m[2] ?? '').trim()
    if (value === '') {
      errors.push(`riga ${i + 1}: lo snippet "${name}" e' vuoto`)
      continue
    }
    if (items.size >= MAX_SNIPPETS && !items.has(name)) {
      errors.push(`riga ${i + 1}: oltre ${MAX_SNIPPETS} snippet, ignorato`)
      continue
    }
    if (items.has(name)) errors.push(`riga ${i + 1}: lo snippet "${name}" ridefinisce uno precedente`)
    items.set(name, value.length > MAX_SNIPPET_CHARS ? value.slice(0, MAX_SNIPPET_CHARS) : value)
  }
  return { items: [...items.entries()], errors }
}

// --- suggerimenti (prompt.autocomplete) -------------------------------------

export type Suggestion = { text: string; label: string; description: string }

/** `!rev` / `#td`: suggerisce i nomi che iniziano per il prefisso (o contengono, come ripiego). */
export function suggestNamed(
  token: string,
  items: readonly { name: string; description: string }[],
): Suggestion[] {
  const sigil = token[0]
  if (sigil !== '!' && sigil !== '#') return []
  const prefix = token.slice(1).toLowerCase()
  if (!/^[a-z0-9_-]{0,64}$/.test(prefix)) return []
  const starts = items.filter(i => i.name.startsWith(prefix))
  const contains = prefix === '' ? [] : items.filter(i => !i.name.startsWith(prefix) && i.name.includes(prefix))
  return [...starts, ...contains].slice(0, MAX_SUGGESTIONS).map(i => ({
    text: `${sigil}${i.name} `,
    label: `${sigil}${i.name}`,
    description: i.description,
  }))
}

/** Se il token e' l'inizio di "@file:" lo completa, cosi' si scopre la sintassi digitando "@". */
export function suggestFilePrefix(token: string): Suggestion[] {
  const prefix = '@file:'
  if (token.length >= 1 && prefix.startsWith(token) && token !== prefix) {
    return [{ text: prefix, label: prefix, description: 'allega un file del progetto' }]
  }
  return []
}

export type FileQuery = { dir: string; prefix: string }

/**
 * `@file:src/co` -> { dir: "src/", prefix: "co" }. Rifiuta tutto cio' che non e' un
 * percorso relativo semplice (`..`, `\`, `:`, controlli, assoluti, tilde): per un
 * suggerimento basta il caso comune, e il rifiuto e' sempre la risposta sicura.
 */
export function parseFileQuery(token: string): FileQuery | undefined {
  if (!token.startsWith('@file:')) return undefined
  const raw = token.slice('@file:'.length)
  if (raw.length > 300) return undefined
  if (/[\u0000-\u001f\u007f\\:"<>|?*~]/.test(raw) || raw.startsWith('/')) return undefined
  const cut = raw.lastIndexOf('/')
  const dir = cut === -1 ? '' : raw.slice(0, cut + 1)
  const prefix = cut === -1 ? raw : raw.slice(cut + 1)
  if (dir.split('/').some(s => s === '..' || s === '.')) return undefined
  return { dir, prefix }
}

/** Righe di directory -> suggerimenti. Cartelle prima, nascosti solo se il prefisso inizia per "."; sensibili mai. */
export function suggestFiles(q: FileQuery, entries: readonly FsEntryLite[]): Suggestion[] {
  const showHidden = q.prefix.startsWith('.')
  const wanted = entries.filter(e => {
    if (e.kind === 'other' || e.isLink) return false
    if (e.name.startsWith('.') && !showHidden) return false
    if (!e.name.toLowerCase().startsWith(q.prefix.toLowerCase())) return false
    if (/[\u0000-\u001f\u007f\\:"<>|?*]/.test(e.name)) return false
    return sensitiveReason(q.dir + e.name + (e.kind === 'dir' ? '/x' : '')) === undefined
  })
  wanted.sort((a, b) => (a.kind === b.kind ? (a.name < b.name ? -1 : 1) : a.kind === 'dir' ? -1 : 1))
  return wanted.slice(0, MAX_SUGGESTIONS).map(e => ({
    text: `@file:${q.dir}${e.name}${e.kind === 'dir' ? '/' : ''}`,
    label: `${q.dir}${e.name}${e.kind === 'dir' ? '/' : ''}`,
    description: e.kind === 'dir' ? 'cartella' : `${e.size} B`,
  }))
}
