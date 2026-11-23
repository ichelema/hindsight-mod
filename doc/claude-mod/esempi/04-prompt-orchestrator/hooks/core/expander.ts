// Il motore di espansione: testo -> testo + contesto, con limiti e protezione dai cicli.
//
// E' puro nel senso che qui dentro non esiste `$`: tutto cio' che richiede I/O
// (leggere una macro, un file) passa da una PORTA (`LookupPort`) che l'adapter
// implementa con `$.fs`. I test usano una porta in memoria. Questo e' il confine
// "core puro / adapter sottile" che il validatore statico del motore impone.
//
// Garanzie (verificate dai test, anche con input ostili):
//   - ogni macro/snippet/file e' una "espansione" e consuma da `maxExpansions`,
//     cosi' il lavoro e le letture di file sono limitati da una costante;
//   - la ricorsione e' limitata da `maxDepth` e un ciclo (a -> b -> a) viene
//     rilevato con la pila dei nomi, non con un contatore cieco;
//   - i caratteri aggiunti da macro e snippet non superano `maxOutputChars`, e una
//     macro che non ci sta si espande TUTTA o per niente: se il tetto si rompe a
//     meta', l'espansione si annulla (annullando anche cio' che aveva prodotto) e il
//     token resta letterale. Mai macro tagliate a meta' in silenzio;
//   - il contenuto dei file non viene mai ri-analizzato: un `!macro` dentro un file
//     resta dato, non diventa un comando (niente iniezione di espansioni);
//   - un token che non si puo' espandere resta LETTERALE nel testo e finisce in
//     `skipped` con il motivo: non si perde mai nulla in silenzio.

import { tokenize } from './parser'
import type { LineRange, Token } from './parser'

export type Limits = {
  maxDepth: number
  maxExpansions: number
  maxOutputChars: number
  maxFiles: number
  maxFileChars: number
  /** Oltre questa lunghezza il prompt passa senza analisi (incolli enormi). */
  maxInputChars: number
  maxTokens: number
}

export type SkipReason =
  | 'unknown' | 'cycle' | 'depth' | 'budget' | 'files-budget' | 'input-too-large'
  | 'bad-path' | 'outside-project' | 'sensitive' | 'not-found' | 'not-a-file'
  | 'too-large' | 'binary' | 'read-error'

export type MacroLookup =
  | { found: true; body: string; description?: string }
  /** `reason` distingue "non esiste" (assente) da "esiste ma non la uso" (troppo grande...). */
  | { found: false; reason?: 'too-large' | 'read-error' }
export type SnippetLookup = { found: true; text: string } | { found: false }
export type FileRequest = { path: string; range?: LineRange; maxChars: number }
export type FileLookup =
  | { ok: true; rel: string; content: string; firstLine: number; lastLine: number; totalLines: number; isTruncated: boolean }
  | { ok: false; reason: SkipReason; detail?: string }

/** Tutto cio' che l'espansore chiede al mondo esterno. */
export type LookupPort = {
  macro: (name: string) => Promise<MacroLookup>
  snippet: (name: string) => Promise<SnippetLookup>
  file: (req: FileRequest) => Promise<FileLookup>
}

export type ItemKind = 'macro' | 'snippet' | 'file'
export type UsedItem = { kind: ItemKind; name: string; chars: number; depth: number }
export type SkippedItem = { kind: ItemKind; name: string; reason: SkipReason; detail?: string }

export type ExpandResult = {
  text: string
  /** Blocchi che il modello legge accanto al prompt (contenuto dei file). */
  context: string[]
  used: UsedItem[]
  skipped: SkippedItem[]
  /** Vero se un tetto ha fermato l'espansione prima della fine. */
  isTruncated: boolean
  changed: boolean
}

type Run = {
  expansions: number
  expandedChars: number
  files: number
  /** Chiave (percorso+intervallo come scritti) -> segnaposto gia' emesso. */
  seenFiles: Map<string, string>
  context: string[]
  used: UsedItem[]
  skipped: SkippedItem[]
  isTruncated: boolean
}

const FILE_TAG = 'orchestrator-file'

/** Il contenuto di un file non deve poter chiudere il recinto che lo contiene. */
export function renderFileBlock(f: Extract<FileLookup, { ok: true }>): string {
  const safe = f.content.replace(/<\/(orchestrator-file)/gi, '<\\/$1')
  const attrs = `path="${f.rel.replace(/"/g, '')}" lines="${f.firstLine}-${f.lastLine}" of="${f.totalLines}"${f.isTruncated ? ' truncated="true"' : ''}`
  return `<${FILE_TAG} ${attrs}>\n${safe}\n</${FILE_TAG}>`
}

function rangeLabel(f: Extract<FileLookup, { ok: true }>, asked: LineRange | undefined): string {
  if (asked) return `#L${f.firstLine}-${f.lastLine}`
  return f.isTruncated ? `#L${f.firstLine}-${f.lastLine}` : ''
}

function charge(st: Run, limits: Limits, n: number): boolean {
  if (st.expandedChars + n > limits.maxOutputChars) {
    st.isTruncated = true
    return false
  }
  st.expandedChars += n
  return true
}

type Checkpoint = { chars: number; files: number; used: number; skipped: number; context: number; seen: number }

const checkpoint = (st: Run): Checkpoint => ({
  chars: st.expandedChars, files: st.files, used: st.used.length, skipped: st.skipped.length,
  context: st.context.length, seen: st.seenFiles.size,
})

/**
 * Annulla gli effetti visibili di un'espansione fallita. NON si rimborsa `expansions`:
 * quel contatore limita il LAVORO (letture), e il lavoro e' stato fatto.
 */
function rollback(st: Run, c: Checkpoint): void {
  st.expandedChars = c.chars
  st.files = c.files
  st.used.length = c.used
  st.skipped.length = c.skipped
  st.context.length = c.context
  const keys = [...st.seenFiles.keys()]
  for (const k of keys.slice(c.seen)) st.seenFiles.delete(k)
}

function skip(st: Run, item: SkippedItem): void {
  st.skipped.push(item)
  if (item.reason === 'budget' || item.reason === 'files-budget') st.isTruncated = true
}

/** `undefined` = il tetto dei caratteri si e' rotto dentro questo corpo (solo a depth > 0). */
async function expandText(
  src: string,
  stack: readonly string[],
  depth: number,
  st: Run,
  port: LookupPort,
  limits: Limits,
): Promise<string | undefined> {
  const { tokens } = tokenize(src, limits.maxTokens)
  let out = ''
  for (const t of tokens) {
    if (t.kind === 'text') {
      // Il testo scritto dall'utente (depth 0) non consuma il tetto: lo consuma quello portato dalle macro.
      if (depth > 0 && !charge(st, limits, t.text.length)) return undefined
      out += t.text
    } else if (t.kind === 'file') {
      out += await expandFile(t, depth, st, port, limits)
    } else {
      out += await expandNamed(t, stack, depth, st, port, limits)
    }
  }
  return out
}

async function expandNamed(
  t: Extract<Token, { kind: 'macro' | 'snippet' }>,
  stack: readonly string[],
  depth: number,
  st: Run,
  port: LookupPort,
  limits: Limits,
): Promise<string> {
  const key = (t.kind === 'macro' ? '!' : '#') + t.name
  if (stack.includes(key)) {
    skip(st, { kind: t.kind, name: t.name, reason: 'cycle', detail: [...stack, key].join(' -> ') })
    return t.raw
  }
  if (depth >= limits.maxDepth) {
    skip(st, { kind: t.kind, name: t.name, reason: 'depth', detail: `oltre ${limits.maxDepth} livelli` })
    return t.raw
  }
  if (st.expansions >= limits.maxExpansions || st.expandedChars >= limits.maxOutputChars) {
    skip(st, { kind: t.kind, name: t.name, reason: 'budget' })
    return t.raw
  }
  st.expansions++

  let body: string | undefined
  try {
    if (t.kind === 'macro') {
      const r = await port.macro(t.name)
      if (r.found) body = r.body
      else if (r.reason !== undefined) {
        skip(st, { kind: 'macro', name: t.name, reason: r.reason })
        return t.raw
      }
    } else {
      const r = await port.snippet(t.name)
      if (r.found) body = r.text
    }
  } catch {
    skip(st, { kind: t.kind, name: t.name, reason: 'read-error' })
    return t.raw
  }
  if (body === undefined) {
    skip(st, { kind: t.kind, name: t.name, reason: 'unknown' })
    return t.raw
  }
  const before = checkpoint(st)
  const expanded = await expandText(body, [...stack, key], depth + 1, st, port, limits)
  if (expanded === undefined) {
    rollback(st, before)
    skip(st, { kind: t.kind, name: t.name, reason: 'budget', detail: `oltre ${limits.maxOutputChars} caratteri` })
    return t.raw
  }
  st.used.push({ kind: t.kind, name: t.name, chars: expanded.length, depth })
  return expanded
}

async function expandFile(
  t: Extract<Token, { kind: 'file' }>,
  depth: number,
  st: Run,
  port: LookupPort,
  limits: Limits,
): Promise<string> {
  const dedupe = `${t.path}\u0000${t.range?.from ?? ''}-${t.range?.to ?? ''}`
  const seen = st.seenFiles.get(dedupe)
  if (seen !== undefined) return seen // stesso riferimento due volte: un solo blocco di contesto
  if (limits.maxFiles <= 0 || st.files >= limits.maxFiles) {
    skip(st, { kind: 'file', name: t.path, reason: 'files-budget' })
    return t.raw
  }
  if (st.expansions >= limits.maxExpansions) {
    skip(st, { kind: 'file', name: t.path, reason: 'budget' })
    return t.raw
  }
  st.expansions++

  let r: FileLookup
  try {
    r = await port.file(t.range ? { path: t.path, range: t.range, maxChars: limits.maxFileChars } : { path: t.path, maxChars: limits.maxFileChars })
  } catch {
    skip(st, { kind: 'file', name: t.path, reason: 'read-error' })
    return t.raw
  }
  if (!r.ok) {
    skip(st, r.detail === undefined ? { kind: 'file', name: t.path, reason: r.reason } : { kind: 'file', name: t.path, reason: r.reason, detail: r.detail })
    return t.raw
  }
  if (r.content.includes('\u0000')) {
    skip(st, { kind: 'file', name: r.rel, reason: 'binary' }) // difesa in profondita': la porta dovrebbe gia' averlo scartato
    return t.raw
  }
  const marker = `[file: ${r.rel}${rangeLabel(r, t.range)}]`
  if (!charge(st, limits, marker.length)) {
    skip(st, { kind: 'file', name: r.rel, reason: 'budget' })
    return t.raw
  }
  st.files++
  st.context.push(renderFileBlock(r))
  st.seenFiles.set(dedupe, marker)
  st.used.push({ kind: 'file', name: r.rel, chars: r.content.length, depth })
  return marker
}

/** Espande `input`. Non lancia mai per colpa della porta: ogni errore diventa un `skipped`. */
export async function expandPrompt(input: string, port: LookupPort, limits: Limits): Promise<ExpandResult> {
  const st: Run = {
    expansions: 0, expandedChars: 0, files: 0, seenFiles: new Map(),
    context: [], used: [], skipped: [], isTruncated: false,
  }
  if (input.length > limits.maxInputChars) {
    st.skipped.push({ kind: 'macro', name: '*', reason: 'input-too-large', detail: `${input.length} caratteri` })
    return { text: input, context: [], used: [], skipped: st.skipped, isTruncated: false, changed: false }
  }
  const text = (await expandText(input, [], 0, st, port, limits)) ?? input // a depth 0 non si rompe mai
  return {
    text,
    context: st.context,
    used: st.used,
    skipped: st.skipped,
    isTruncated: st.isTruncated,
    changed: text !== input || st.context.length > 0,
  }
}
