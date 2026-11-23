// prompt-orchestrator: l'ADAPTER. Unico file che tocca `$`.
//
// Architettura (vedi README): la logica sta in hooks/core/*.ts come funzioni PURE
// (parser, espansore, sicurezza dei percorsi, politica delle sezioni, statistiche)
// che non conoscono `$` e si provano con valori letterali. Qui dentro si
//   1. raccolgono i dati dal mondo (`$.fs`, `$.session`, `$.state`, `$.store`),
//   2. li si passa al nucleo, 3. si applica il risultato.
//
// Perche' cosi': il validatore statico del motore vuole che `$` sia passato SOLO a
// funzioni di primo livello dichiarate in questo stesso file (niente `const x = $.ui`,
// niente `$` consegnato a un modulo importato). Quindi i moduli del nucleo ricevono
// "porte" (funzioni) e dati, mai `$`. Il confine "nucleo puro / adapter sottile" e'
// quindi imposto dagli strumenti, e rende il nucleo testabile senza il motore.
//
// Nessuno stato nel modulo: tutto cio' che deve sopravvivere vive in `$.state`
// (hot reload) o in `$.store` (tra le sessioni). Le variabili qui sotto sono solo
// costanti e atomi (descrizioni pure di uno stato dichiarato in types/index.d.ts).

import { atom, read, update } from 'claude-code'
import type { EngineInterface, FsEntry, FsStat, PromptComposeSection, Register } from 'claude-code'

import type {
  PromptOrchestratorBodyEntry,
  PromptOrchestratorCache,
  PromptOrchestratorIndexEntry,
  PromptOrchestratorSections,
  PromptOrchestratorSnippetsEntry,
  PromptOrchestratorUsage,
} from '../types'

import {
  CACHE_SHAPE, EMPTY_CACHE, cleanDirty, describeCache, findBody, isDirty, isIndexFresh, mergeDirty, putBody,
} from './core/cache'
import type { Dirty } from './core/cache'
import {
  MAX_MACRO_FILE_BYTES, SNIPPETS_FILE, buildIndex, parseFileQuery, parseMacroFile, parseSnippets,
  suggestFilePrefix, suggestFiles, suggestNamed,
} from './core/catalog'
import type { Suggestion } from './core/catalog'
import {
  HELP, finish, formatList, formatPreview, formatShow, formatStats, insertionText, parseSubcommand, parseTarget,
} from './core/commands'
import type { ListView, Target } from './core/commands'
import { applyMode, buildSection, isCacheFresh, isEligible } from './core/conventions'
import { expandPrompt } from './core/expander'
import type { ExpandResult, FileLookup, FileRequest, Limits, LookupPort, MacroLookup, SkipReason, SnippetLookup } from './core/expander'
import { isInsideRoot, relativeUnder, resolveProjectPath, sensitiveReason } from './core/paths'
import { conventionsKey, limitsOf, readSettings } from './core/settings'
import type { Settings } from './core/settings'
import { EMPTY_USAGE, parseSnapshot, recordUsage, toSnapshot } from './core/stats'
import { shouldExpand, summarize } from './core/submit'
import { clampText, fnv1a, firstLine, formatBytes, normalizeNewlines, sliceLines } from './core/text'

// --- stato dichiarato (types/index.d.ts) -------------------------------------
// I letterali `{ plugin, key }` devono comparire cosi' nel sorgente: il validatore
// li confronta con il contratto e li elenca ("state reads/writes").

const usageAtom = atom({ plugin: 'prompt-orchestrator', key: 'usage' } as const, EMPTY_USAGE)
const sectionsAtom = atom({ plugin: 'prompt-orchestrator', key: 'sections' } as const, null)
// `shape`: se una versione futura cambia la struttura della cache, cambia il tag e
// il valore conservato dall'hot reload si legge come assente invece di rompere il codice.
const cacheAtom = atom({ plugin: 'prompt-orchestrator', key: 'cache' } as const, EMPTY_CACHE, { shape: CACHE_SHAPE })

/** Un file allegato con @file: non si legge oltre questa dimensione (il tetto in caratteri viene dopo). */
const MAX_FILE_BYTES = 2 * 1024 * 1024
const TRUNCATION_MARK = '\n[truncated]'
/** Quante macro /macro list descrive leggendole (le altre sono solo contate). */
const MAX_LISTED_MACROS = 40
const MAX_SNAPSHOTS = 30
const SNAPSHOT_PREFIX = 'snapshot:'

// --- il "mondo" di un hook ---------------------------------------------------
// Si apre una volta per hook: una lettura della cache, un'occhiata alla radice.
// Le macro e i file letti dopo aggiornano la copia locale e segnano un campo
// "sporco"; `commitWorld` riporta in `$.state` solo quello (una scrittura sola).

type DirOutcome =
  | { ok: true; index: PromptOrchestratorIndexEntry }
  | { ok: false; state: 'missing' | 'outside' | 'bad-path' | 'error' }

type World = {
  settings: Settings
  /** La radice come la dichiara la sessione (puo' avere `\`, maiuscole, link). */
  rootPath: string
  /** La stessa radice con i link risolti: contro questa si confrontano i percorsi reali. */
  rootReal: string
  now: number
  cache: PromptOrchestratorCache
  dirty: Dirty
  /** Esito della cartella macro, ricordato per la durata dell'hook. */
  dir: DirOutcome | undefined
}

async function statOf($: EngineInterface, path: string, resolve: boolean): Promise<FsStat | undefined> {
  try {
    return await $.fs.stat(path, { resolve })
  } catch {
    return undefined // assente, o negato da un hook: per noi e' lo stesso
  }
}

async function openWorld($: EngineInterface, settings: Settings): Promise<World | undefined> {
  let rootPath: string
  try {
    rootPath = await $.session.root()
  } catch {
    return undefined
  }
  if (rootPath === '') return undefined

  const cache = await read($, cacheAtom)
  const now = await $.clock.now()
  const dirty = cleanDirty()
  let current = cache
  let rootReal: string | undefined
  if (cache.rootReal !== null && cache.rootReal.root === rootPath) {
    rootReal = cache.rootReal.real
  } else {
    const st = await statOf($, rootPath, true)
    rootReal = st !== undefined && st.kind === 'dir' ? st.realPath : undefined
    if (rootReal === undefined) return undefined // senza radice verificabile non si legge nulla
    current = { ...cache, rootReal: { root: rootPath, real: rootReal } }
    dirty.rootReal = true
  }
  return { settings, rootPath, rootReal, now, cache: current, dirty, dir: undefined }
}

async function commitWorld($: EngineInterface, world: World): Promise<void> {
  if (!isDirty(world.dirty)) return
  const mine = world.cache
  const dirty = world.dirty
  world.dirty = cleanDirty()
  try {
    await update($, cacheAtom, latest => mergeDirty(latest, mine, dirty))
  } catch {
    // la cache e' un'ottimizzazione: se non si scrive, la prossima volta si rilegge
  }
}

// --- percorsi: dal testo scritto dall'utente a un file verificato --------------

type Located =
  | { ok: true; rel: string; real: string; st: FsStat }
  | { ok: false; reason: SkipReason; detail?: string }

/**
 * Due livelli, come consiglia il d.ts di `$.fs.stat`: (1) analisi lessicale pura
 * (`resolveProjectPath`: UNC, `..`, drive relativi...), (2) `stat` con
 * `resolve: true` e confronto del percorso REALE con la radice reale. Il secondo
 * e' quello che regge ai link simbolici; il primo toglie le ortografie ambigue
 * prima di toccare il disco.
 */
async function locate($: EngineInterface, world: World, input: string, want: 'file' | 'dir'): Promise<Located> {
  const v = resolveProjectPath(world.rootPath, input)
  if (!v.ok) return { ok: false, reason: v.reason === 'outside' ? 'outside-project' : 'bad-path', detail: v.detail ?? v.reason }
  const before = sensitiveReason(v.rel)
  if (before !== undefined) return { ok: false, reason: 'sensitive', detail: before }

  const st = await statOf($, v.abs, true)
  if (st === undefined) return { ok: false, reason: 'not-found' }
  // Senza `realPath` non si puo' dire dove atterra: si nega (e' la regola del d.ts).
  const rel = st.realPath === undefined ? undefined : relativeUnder(world.rootReal, st.realPath)
  if (st.realPath === undefined || rel === undefined) return { ok: false, reason: 'outside-project', detail: 'il percorso reale esce dal progetto' }
  const after = sensitiveReason(rel) // un link a .env dentro il progetto atterra su .env
  if (after !== undefined) return { ok: false, reason: 'sensitive', detail: after }
  if (st.kind !== want) return { ok: false, reason: 'not-a-file', detail: want === 'file' ? "non e' un file" : "non e' una cartella" }
  return { ok: true, rel, real: st.realPath, st }
}

// --- porte dell'espansore ------------------------------------------------------

async function resolveDir($: EngineInterface, world: World, force: boolean): Promise<DirOutcome> {
  if (world.dir !== undefined && !force) return world.dir
  const out = await computeDir($, world, force)
  world.dir = out
  return out
}

async function computeDir($: EngineInterface, world: World, force: boolean): Promise<DirOutcome> {
  const v = resolveProjectPath(world.rootPath, world.settings.macrosDir)
  if (!v.ok) return { ok: false, state: v.reason === 'outside' ? 'outside' : 'bad-path' }
  const known = world.cache.index
  if (!force && isIndexFresh(known, v.abs, world.now)) return { ok: true, index: known }

  const st = await statOf($, v.abs, true)
  if (st === undefined || st.kind !== 'dir') return { ok: false, state: 'missing' }
  const real = st.realPath
  if (real === undefined || !isInsideRoot(world.rootReal, real)) return { ok: false, state: 'outside' }
  let entries: FsEntry[]
  try {
    entries = await $.fs.list(real)
  } catch {
    return { ok: false, state: 'error' }
  }
  const built = buildIndex(entries)
  const snip = entries.find(e => e.kind === 'file' && !e.isLink && e.name.toLowerCase() === SNIPPETS_FILE)
  const index: PromptOrchestratorIndexEntry = {
    dir: v.abs,
    real,
    at: world.now,
    items: built.items,
    snippets: snip === undefined ? null : { file: snip.name, size: snip.size, mtimeMs: snip.mtimeMs },
    isCapped: built.isCapped,
  }
  world.cache = { ...world.cache, index }
  world.dirty.index = true
  return { ok: true, index }
}

type MacroLoad =
  | { ok: true; entry: PromptOrchestratorBodyEntry }
  | { ok: false; reason: 'too-large' | 'read-error' }

async function loadMacro(
  $: EngineInterface,
  world: World,
  index: PromptOrchestratorIndexEntry,
  item: PromptOrchestratorIndexEntry['items'][number],
): Promise<MacroLoad> {
  if (item.size > MAX_MACRO_FILE_BYTES) return { ok: false, reason: 'too-large' }
  // Cache valida finche' mtime e dimensione (dall'elenco) coincidono: nessuna lettura se il file non e' cambiato.
  const hit = findBody(world.cache.bodies, index.real, item.name, item.mtimeMs, item.size)
  if (hit !== undefined) return { ok: true, entry: hit }
  let raw: string
  try {
    // Il nome del file viene dall'elenco della cartella (e passa `macroNameOf`), mai dal testo del prompt.
    raw = await $.fs.read(`${index.real}/${item.file}`)
  } catch {
    return { ok: false, reason: 'read-error' }
  }
  if (raw.includes('\u0000')) return { ok: false, reason: 'read-error' }
  const parsed = parseMacroFile(raw)
  const entry: PromptOrchestratorBodyEntry = {
    real: index.real, name: item.name, mtimeMs: item.mtimeMs, size: item.size,
    body: parsed.body, description: parsed.description,
  }
  world.cache = { ...world.cache, bodies: putBody(world.cache.bodies, entry) }
  world.dirty.bodies.push({ real: index.real, name: item.name })
  return { ok: true, entry }
}

async function loadSnippets(
  $: EngineInterface,
  world: World,
  index: PromptOrchestratorIndexEntry,
): Promise<PromptOrchestratorSnippetsEntry | undefined> {
  const s = index.snippets
  if (s === null) return undefined
  const known = world.cache.snippets
  if (known !== null && known.real === index.real && known.mtimeMs === s.mtimeMs && known.size === s.size) return known
  let entry: PromptOrchestratorSnippetsEntry
  if (s.size > MAX_MACRO_FILE_BYTES) {
    entry = { real: index.real, mtimeMs: s.mtimeMs, size: s.size, items: [], errors: ['file troppo grande, ignorato'] }
  } else {
    let raw: string
    try {
      raw = await $.fs.read(`${index.real}/${s.file}`)
    } catch {
      return undefined
    }
    const parsed = parseSnippets(raw)
    entry = { real: index.real, mtimeMs: s.mtimeMs, size: s.size, items: parsed.items, errors: parsed.errors.slice(0, 20) }
  }
  world.cache = { ...world.cache, snippets: entry }
  world.dirty.snippets = true
  return entry
}

async function lookupMacro($: EngineInterface, world: World, name: string): Promise<MacroLookup> {
  const dir = await resolveDir($, world, false)
  if (!dir.ok) return { found: false }
  const item = dir.index.items.find(i => i.name === name)
  if (item === undefined) return { found: false }
  const r = await loadMacro($, world, dir.index, item)
  if (!r.ok) return { found: false, reason: r.reason }
  return r.entry.body === '' ? { found: false } : { found: true, body: r.entry.body, description: r.entry.description }
}

async function lookupSnippet($: EngineInterface, world: World, name: string): Promise<SnippetLookup> {
  const dir = await resolveDir($, world, false)
  if (!dir.ok) return { found: false }
  const snippets = await loadSnippets($, world, dir.index)
  const hit = snippets?.items.find(([n]) => n === name)
  return hit === undefined ? { found: false } : { found: true, text: hit[1] }
}

async function lookupFile($: EngineInterface, world: World, req: FileRequest): Promise<FileLookup> {
  const loc = await locate($, world, req.path, 'file')
  if (!loc.ok) return loc.detail === undefined ? { ok: false, reason: loc.reason } : { ok: false, reason: loc.reason, detail: loc.detail }
  if (loc.st.size > MAX_FILE_BYTES) return { ok: false, reason: 'too-large', detail: formatBytes(loc.st.size) }
  let raw: string
  try {
    raw = await $.fs.read(loc.real) // si legge il percorso REALE verificato, non quello scritto
  } catch {
    return { ok: false, reason: 'read-error' }
  }
  if (raw.includes('\u0000')) return { ok: false, reason: 'binary' }
  const normalized = normalizeNewlines(raw)
  const body = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized
  const sliced = sliceLines(body, req.range?.from ?? 1, req.range?.to ?? Number.MAX_SAFE_INTEGER)
  const clamped = clampText(sliced.text, req.maxChars, TRUNCATION_MARK)
  const kept = clamped.isTruncated ? clamped.text.slice(0, clamped.text.length - TRUNCATION_MARK.length) : clamped.text
  const lastLine = clamped.isTruncated ? sliced.first + (kept.match(/\n/g)?.length ?? 0) : sliced.last
  return {
    ok: true,
    rel: loc.rel,
    content: clamped.text,
    firstLine: sliced.first,
    lastLine,
    totalLines: sliced.total,
    isTruncated: clamped.isTruncated,
  }
}

function makePort($: EngineInterface, world: World): LookupPort {
  return {
    macro: name => lookupMacro($, world, name),
    snippet: name => lookupSnippet($, world, name),
    file: req => lookupFile($, world, req),
  }
}

// --- convenzioni di progetto (prompt.compose) ---------------------------------

type ConventionsLoad =
  | { ok: true; entry: NonNullable<PromptOrchestratorCache['conventions']> }
  | { ok: false; note: string }

async function loadConventions($: EngineInterface, world: World): Promise<ConventionsLoad> {
  const s = world.settings
  const loc = await locate($, world, s.conventionsFile, 'file')
  if (!loc.ok) return { ok: false, note: `${loc.reason}${loc.detail === undefined ? '' : ` (${loc.detail})`}` }

  const key = conventionsKey(s)
  const probe = { realPath: loc.real, mtimeMs: loc.st.mtimeMs, size: loc.st.size }
  const known = world.cache.conventions
  if (known !== null && isCacheFresh(known, probe, key)) return { ok: true, entry: known }

  if (loc.st.size > MAX_FILE_BYTES) return { ok: false, note: `troppo grande (${formatBytes(loc.st.size)})` }
  let raw: string
  try {
    raw = await $.fs.read(loc.real)
  } catch {
    return { ok: false, note: 'read-error' }
  }
  if (raw.includes('\u0000')) return { ok: false, note: 'binary' }
  const text = normalizeNewlines(raw).trim()
  if (text === '') return { ok: false, note: 'file vuoto' }
  const clamped = clampText(text, s.conventionsMaxChars, TRUNCATION_MARK)
  const entry = {
    settingsKey: key, rel: loc.rel, realPath: loc.real, mtimeMs: loc.st.mtimeMs, size: loc.st.size,
    text: clamped.text, isTruncated: clamped.isTruncated,
  }
  world.cache = { ...world.cache, conventions: entry }
  world.dirty.conventions = true
  return { ok: true, entry }
}

type SectionsRecord = Omit<PromptOrchestratorSections, 'at'>

function sameSections(a: PromptOrchestratorSections, b: SectionsRecord): boolean {
  return (
    a.mode === b.mode && a.action === b.action && a.source === b.source && a.chars === b.chars &&
    a.isTruncated === b.isTruncated && a.note === b.note && a.ids.join('\u0000') === b.ids.join('\u0000')
  )
}

/** Scrive l'esito dell'ultima composizione solo se cambia (prompt.compose gira a ogni richiesta). */
async function recordSections($: EngineInterface, rec: SectionsRecord): Promise<void> {
  const now = await $.clock.now()
  let isChanged = false
  await update($, sectionsAtom, prev => {
    isChanged = prev === null || !sameSections(prev, rec)
    return isChanged ? { ...rec, at: now } : prev
  })
  if (isChanged) await persist($)
}

async function composeConventions(
  $: EngineInterface,
  base: readonly PromptComposeSection[],
  settings: Settings,
): Promise<{ sections: readonly PromptComposeSection[] }> {
  try {
    let mine: PromptComposeSection | undefined
    let source = ''
    let note = ''
    let chars = 0
    let isTruncated = false
    if (settings.mode === 'append' || settings.mode === 'replace') {
      const world = await openWorld($, settings)
      if (world === undefined) {
        note = 'radice del progetto non disponibile'
      } else {
        const r = await loadConventions($, world)
        if (r.ok) {
          mine = buildSection(r.entry.rel, r.entry.text, r.entry.isTruncated)
          source = r.entry.rel
          chars = mine.text.length
          isTruncated = r.entry.isTruncated
        } else {
          note = r.note
        }
        await commitWorld($, world)
      }
    }
    const applied = applyMode(base, mine, settings.mode)
    const isWanted = settings.mode === 'append' || settings.mode === 'replace'
    await recordSections($, {
      mode: settings.mode,
      ids: applied.sections.map(s => s.id),
      action: isWanted && mine === undefined ? 'unavailable' : applied.action,
      source,
      chars,
      isTruncated,
      note,
    })
    return { sections: applied.sections }
  } catch {
    // Fail-open: un errore nostro non deve mai alterare il system prompt che il motore ha composto.
    return { sections: base }
  }
}

// --- stato: statistiche e ripristino -------------------------------------------

function snapshotKey(root: string): string {
  return `${SNAPSHOT_PREFIX}${fnv1a(root.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase())}`
}

/**
 * `$.state` si azzera su /clear, /resume e /branch: una copia di `usage` e
 * `sections` va anche in `$.store` (JSON su disco, per progetto) e si rilegge
 * in `classic.SessionStart`. La scrittura e' "ultima vince": due sessioni sullo
 * stesso progetto si sovrascrivono a vicenda, accettabile per delle statistiche.
 */
async function persist($: EngineInterface): Promise<void> {
  try {
    const root = await $.session.root()
    const usage = await read($, usageAtom)
    const sections = await read($, sectionsAtom)
    const now = await $.clock.now()
    await $.store.set(snapshotKey(root), toSnapshot(usage, sections, now))
    const keys = (await $.store.keys()).filter(k => k.startsWith(SNAPSHOT_PREFIX))
    for (const old of keys.slice(0, Math.max(0, keys.length - MAX_SNAPSHOTS))) await $.store.delete(old)
  } catch {
    // $.store e' una comodita': senza, le statistiche restano valide per la sessione
  }
}

type RestoreSource = Exclude<PromptOrchestratorUsage['restoredFrom'], 'none'>

/** `if-empty`: non sovrascrive uno stato gia' vivo (compattazione, o un secondo avvio dopo un hot reload). */
async function restoreState($: EngineInterface, source: RestoreSource, policy: 'always' | 'if-empty'): Promise<boolean> {
  try {
    const root = await $.session.root()
    const snap = parseSnapshot(await $.store.get(snapshotKey(root)))
    if (snap === undefined) return false
    if (policy === 'if-empty') {
      const live = await read($, usageAtom)
      if (live.prompts > 0 || live.entries.length > 0 || live.restoredFrom !== 'none') return false
    }
    const now = await $.clock.now()
    await update($, usageAtom, () => ({ ...snap.usage, restoredFrom: source, restoredAt: now }))
    await update($, sectionsAtom, () => snap.sections)
    return true
  } catch {
    return false
  }
}

async function recordRun($: EngineInterface, run: Pick<ExpandResult, 'used' | 'skipped'>): Promise<void> {
  const now = await $.clock.now()
  await update($, usageAtom, u => recordUsage(u, run, now))
  await persist($)
}

/** Statistiche e riepilogo dopo un prompt. Non lancia mai: e' contorno, il prompt e' gia' deciso. */
async function noteRun($: EngineInterface, result: ExpandResult, showSummary: boolean): Promise<void> {
  try {
    if (result.used.length > 0 || result.skipped.some(s => s.reason !== 'unknown')) await recordRun($, result)
    if (!showSummary) return
    const s = summarize(result)
    // Un rifiuto resta nel transcript (si deve poter rileggere); un'espansione riuscita e' un avviso che passa.
    if (s.level === 'warn') $.ui.log(s.text)
    else if (s.level === 'ok') $.ui.toast(s.text)
  } catch {
    // niente
  }
}

async function expandSubmit($: EngineInterface, text: string, settings: Settings, limits: Limits): Promise<ExpandResult | undefined> {
  const world = await openWorld($, settings)
  if (world === undefined) return undefined
  const result = await expandPrompt(text, makePort($, world), limits)
  await commitWorld($, world)
  return result
}

// --- prompt.mention: cintura e bretelle sui file sensibili ---------------------

/** Se la menzione `@percorso` del motore punta a materiale sensibile, il motivo; altrimenti undefined. */
async function mentionVerdict($: EngineInterface, path: string): Promise<string | undefined> {
  let root: string | undefined
  try {
    root = await $.session.root()
  } catch {
    root = undefined
  }
  const lexical = sensitiveReason((root === undefined ? undefined : relativeUnder(root, path)) ?? path)
  if (lexical !== undefined) return lexical
  // Un link che sembra innocuo ma atterra su una chiave: si guarda dove arriva davvero.
  const st = await statOf($, path, true)
  if (st?.realPath === undefined) return undefined
  const rootSt = root === undefined ? undefined : await statOf($, root, true)
  const rel = rootSt?.realPath === undefined ? undefined : relativeUnder(rootSt.realPath, st.realPath)
  return sensitiveReason(rel ?? st.realPath)
}

// --- prompt.autocomplete ---------------------------------------------------------

const MAX_TOKEN_CHARS = 300

async function suggestFor($: EngineInterface, token: string, settings: Settings): Promise<Suggestion[]> {
  try {
    if (token.length > MAX_TOKEN_CHARS) return []
    const sigil = token[0]
    // "@fi" -> "@file:" non richiede il disco.
    if (sigil === '@' && parseFileQuery(token) === undefined) return suggestFilePrefix(token)

    const world = await openWorld($, settings)
    if (world === undefined) return []
    let rows: Suggestion[] = []
    if (sigil === '@') {
      const q = parseFileQuery(token)
      if (q !== undefined) {
        const dir = q.dir === '' ? { ok: true as const, real: world.rootReal } : await locate($, world, q.dir.replace(/\/+$/, ''), 'dir')
        if (dir.ok) rows = suggestFiles(q, await $.fs.list(dir.real))
      }
    } else {
      const outcome = await resolveDir($, world, false)
      if (outcome.ok && sigil === '!') {
        const named = suggestNamed(token, outcome.index.items.map(i => ({ name: i.name, description: '' })))
        // La descrizione sta dentro il file: la si legge (o prende dalla cache) solo per le righe mostrate.
        for (const row of named) {
          const item = outcome.index.items.find(i => i.name === row.label.slice(1))
          const loaded = item === undefined ? undefined : await loadMacro($, world, outcome.index, item)
          rows.push(loaded?.ok === true ? { ...row, description: loaded.entry.description } : { ...row, description: item === undefined ? '' : formatBytes(item.size) })
        }
      } else if (outcome.ok && sigil === '#') {
        const snippets = await loadSnippets($, world, outcome.index)
        rows = suggestNamed(token, (snippets?.items ?? []).map(([name, text]) => ({ name, description: firstLine(text, 60) })))
      }
    }
    await commitWorld($, world)
    return rows
  } catch {
    return [] // un suggerimento mancato non e' mai un errore
  }
}

// --- /macro ---------------------------------------------------------------------

type Ctx = { settings: Settings; limits: Limits; issues: readonly string[] }

function describeLimits(l: Limits): string {
  return `profondita' ${l.maxDepth}, ${l.maxExpansions} espansioni, ${l.maxOutputChars} caratteri, ${l.maxFiles} file da ${l.maxFileChars}`
}

async function registerCommand($: EngineInterface): Promise<void> {
  try {
    await $.command.register({
      name: 'macro',
      description: 'Macro (!nome), snippet (#nome) e convenzioni di progetto',
      argumentHint: '[list|show|insert|preview|reload|stats]',
    })
  } catch {
    // Un nome gia' preso o una sessione senza comandi: il plugin funziona lo stesso, senza /macro.
  }
}

async function cmdList($: EngineInterface, ctx: Ctx): Promise<string> {
  const base = { dirLabel: ctx.settings.macrosDir, macros: [], hiddenMacros: 0, snippets: [], snippetErrors: [], isCapped: false }
  const world = await openWorld($, ctx.settings)
  if (world === undefined) return formatList({ ...base, state: 'no-root' })
  const dir = await resolveDir($, world, false)
  if (!dir.ok) return formatList({ ...base, state: dir.state })

  const macros: ListView['macros'] = []
  for (const item of dir.index.items.slice(0, MAX_LISTED_MACROS)) {
    const r = await loadMacro($, world, dir.index, item)
    macros.push({ name: item.name, description: r.ok ? r.entry.description : `(${r.reason})`, size: item.size })
  }
  const snippets = await loadSnippets($, world, dir.index)
  await commitWorld($, world)
  return formatList({
    ...base,
    state: 'ok',
    macros,
    hiddenMacros: Math.max(0, dir.index.items.length - MAX_LISTED_MACROS),
    snippets: snippets?.items ?? [],
    snippetErrors: snippets?.errors ?? [],
    isCapped: dir.index.isCapped,
  })
}

async function cmdShow($: EngineInterface, ctx: Ctx, target: Target | undefined): Promise<string> {
  if (target === undefined) return 'Uso: /macro show <nome | #snippet>'
  if (target.kind === 'file') return 'Per un file usa /macro preview @file:percorso'
  const world = await openWorld($, ctx.settings)
  if (world === undefined) return 'Radice del progetto non disponibile.'
  const dir = await resolveDir($, world, false)
  if (!dir.ok) return `Cartella macro non utilizzabile (${dir.state}). Vedi /macro list.`
  let out: string
  if (target.kind === 'macro') {
    const item = dir.index.items.find(i => i.name === target.name)
    const r = item === undefined ? undefined : await loadMacro($, world, dir.index, item)
    if (item === undefined) out = `Nessuna macro "!${target.name}". Vedi /macro list.`
    else if (r === undefined || !r.ok) out = `La macro "!${target.name}" non si puo' leggere (${r?.reason ?? 'errore'}).`
    else out = formatShow(`!${target.name}`, r.entry.description, r.entry.body)
  } else {
    const hit = (await loadSnippets($, world, dir.index))?.items.find(([n]) => n === target.name)
    out = hit === undefined ? `Nessuno snippet "#${target.name}". Vedi /macro list.` : formatShow(`#${target.name}`, '', hit[1])
  }
  await commitWorld($, world)
  return finish(out)
}

async function cmdInsert($: EngineInterface, ctx: Ctx, target: Target | undefined): Promise<string> {
  if (target === undefined) return 'Uso: /macro insert <nome | #snippet | @percorso>'
  if (target.kind !== 'file') {
    const world = await openWorld($, ctx.settings)
    const dir = world === undefined ? undefined : await resolveDir($, world, false)
    const exists =
      world === undefined || dir === undefined || !dir.ok
        ? false
        : target.kind === 'macro'
          ? dir.index.items.some(i => i.name === target.name)
          : ((await loadSnippets($, world, dir.index))?.items.some(([n]) => n === target.name) ?? false)
    if (!exists) return `${target.kind === 'macro' ? `Nessuna macro "!${target.name}"` : `Nessuno snippet "#${target.name}"`}. Vedi /macro list.`
  }
  const text = insertionText(target)
  try {
    // `insert`: il testo entra nel prompt alla posizione del cursore e NON viene inviato; la persona lo completa.
    const filled = await $.prompt.fill({ text, mode: 'insert' })
    if (filled.isFilled) return `Scritto nel prompt: ${text.trim()} (non inviato: completa e premi Invio).`
    const why = filled.refusal === 'dialog' ? "un dialogo e' aperto" : filled.refusal === 'no_composer' ? "qui non c'e' un prompt" : "un altro plugin l'ha impedito"
    return finish(`Non posso scrivere nel prompt (${why}). Copia questo testo: ${text.trim()}`)
  } catch {
    return finish(`Non posso scrivere nel prompt. Copia questo testo: ${text.trim()}`)
  }
}

async function cmdPreview($: EngineInterface, ctx: Ctx, text: string): Promise<string> {
  if (text === '') return 'Uso: /macro preview <testo con !macro, #snippet, @file:percorso>'
  const world = await openWorld($, ctx.settings)
  if (world === undefined) return 'Radice del progetto non disponibile.'
  const result = await expandPrompt(text, makePort($, world), ctx.limits)
  await commitWorld($, world)
  return formatPreview(result) // anteprima: non conta nelle statistiche
}

async function cmdReload($: EngineInterface, ctx: Ctx): Promise<string> {
  // Si butta tutto tranne la radice; la prossima lettura ricostruisce.
  await update($, cacheAtom, c => ({ ...EMPTY_CACHE, rootReal: c.rootReal }))
  const world = await openWorld($, ctx.settings)
  if (world === undefined) return 'Cache svuotata. Radice del progetto non disponibile.'
  const dir = await resolveDir($, world, true)
  const lines = ['Cache svuotata.']
  if (dir.ok) {
    const snippets = await loadSnippets($, world, dir.index)
    lines.push(`Macro: ${dir.index.items.length}${dir.index.isCapped ? ' (elenco limitato)' : ''}; snippet: ${snippets?.items.length ?? 0}.`)
  } else {
    lines.push(`Cartella macro non utilizzabile (${dir.state}).`)
  }
  if (ctx.settings.mode === 'append' || ctx.settings.mode === 'replace') {
    const c = await loadConventions($, world)
    lines.push(c.ok ? `Convenzioni: ${c.entry.rel}, ${c.entry.text.length} caratteri${c.entry.isTruncated ? ' (troncati)' : ''}.` : `Convenzioni non disponibili: ${c.note}.`)
    lines.push('Il system prompt le rilegge alla prossima composizione.')
  } else {
    lines.push(`Convenzioni: modalita' ${ctx.settings.mode}, nessuna lettura.`)
  }
  await commitWorld($, world)
  return finish(lines.join('\n'))
}

async function cmdStats($: EngineInterface, ctx: Ctx): Promise<string> {
  const usage = await read($, usageAtom)
  const sections = await read($, sectionsAtom)
  const cache = await read($, cacheAtom)
  const now = await $.clock.now()
  return formatStats({
    now,
    mode: ctx.settings.mode,
    conventionsFile: ctx.settings.conventionsFile,
    macrosDir: ctx.settings.macrosDir,
    expandPrompts: ctx.settings.expandPrompts,
    limits: describeLimits(ctx.limits),
    issues: ctx.issues,
    usage,
    sections,
    cache: describeCache(cache),
  })
}

async function runMacro($: EngineInterface, args: string, ctx: Ctx): Promise<{ text: string }> {
  const sub = parseSubcommand(args)
  switch (sub.name) {
    case 'help': return { text: HELP }
    case 'list': return { text: await cmdList($, ctx) }
    case 'reload': return { text: await cmdReload($, ctx) }
    case 'stats': return { text: await cmdStats($, ctx) }
    case 'show': return { text: await cmdShow($, ctx, parseTarget(sub.rest)) }
    case 'insert': return { text: await cmdInsert($, ctx, parseTarget(sub.rest)) }
    case 'preview': return { text: await cmdPreview($, ctx, sub.rest) }
    case 'unknown': return { text: `Sottocomando sconosciuto: "${sub.input}".\n${HELP}` }
  }
}

// --- registrazione -------------------------------------------------------------

export const register: Register = (on, options) => {
  // `options` e' fisso per questa attivazione: un cambio da /config ricarica il modulo e
  // `register` rigira con quello nuovo. Quindi si valida una volta e gli hook chiudono su `settings`.
  const { settings, issues } = readSettings(options)
  const limits = limitsOf(settings)
  const ctx: Ctx = { settings, limits, issues }

  on('session.start', async ($, e, next) => {
    await registerCommand($)
    // Un avvio a sessione gia' viva (plugin ricaricato) non deve sovrascrivere lo stato: `if-empty`.
    await restoreState($, 'startup', 'if-empty')
    if (issues.length > 0) {
      try {
        $.ui.log(`prompt-orchestrator: configurazione corretta d'ufficio. ${issues.slice(0, 3).join('; ')}`)
      } catch {
        // il log e' un di piu'
      }
    }
    return next(e)
  })

  // Evento "classico" (gli hook dei settings): arriva anche dopo /clear, /resume e fork,
  // quando `$.state` e' stato azzerato mentre `session.start` NON rigira. Convive con gli
  // hook di settings.json: la catena e' [settings gestiti, moduli, altri settings].
  on('classic.SessionStart', async ($, e, next) => {
    await restoreState($, e.source, e.source === 'compact' ? 'if-empty' : 'always')
    return next(e)
  }).catch((_$, e, next) => next(e)) // fail-open: un ripristino mancato non deve fermare l'avvio

  // Prima di compattare si salva lo snapshot: la compattazione riscrive il contesto e
  // `classic.SessionStart` con source `compact` lo rilegge solo se lo stato e' vuoto.
  on('classic.PreCompact', async ($, e, next) => {
    await persist($)
    return next(e)
  }).catch((_$, e, next) => next(e)) // fail-open: salvare e' una cortesia, la compattazione procede

  // `off` = hook assente (nemmeno una lettura). `strip` serve per togliere sezioni nostre aggiunte altrove.
  if (settings.mode !== 'off') {
    on('prompt.compose', async ($, e, next) => {
      const base = await next(e)
      if (!isEligible(e.traits)) return base
      return composeConventions($, base.sections, settings)
    })
  }

  if (settings.expandPrompts) {
    on('prompt.submit', async ($, e, next) => {
      if (!shouldExpand(e.origin.kind, e.text, limits.maxTokens)) return next(e)
      const result = await expandSubmit($, e.text, settings, limits).catch(() => undefined)
      if (result === undefined) return next(e)
      // Statistiche e riepilogo PRIMA di `next`: `next` si risolve quando il turno e' partito.
      await noteRun($, result, settings.showSummary)
      if (!result.changed) return next(e)
      return next({
        ...e,
        text: result.text,
        // Il contenuto dei file va nel contesto del modello (blocchi separati), non nel testo che la persona vede.
        ...(result.context.length > 0 ? { context: [...(e.context ?? []), ...result.context] } : {}),
      })
    }).catch(($, e, next) => {
      // Fail-open DELIBERATO: questo hook e' una comodita', non un controllo di sicurezza. Se si rompe, il
      // prompt passa com'e' (con `next.called`, `next(e)` ripete l'esito gia' ottenuto, senza rieseguire).
      try {
        $.ui.log(`prompt-orchestrator: espansione non riuscita (${next.error.kind}); il prompt passa invariato.`)
      } catch {
        // niente
      }
      return next(e)
    })
  }

  if (settings.guardMentions) {
    on('prompt.mention', async ($, e, next) => {
      const reason = await mentionVerdict($, e.path)
      return reason === undefined ? next(e) : { deny: `prompt-orchestrator: la menzione punta a un file sensibile (${reason})` }
    }).catch(($, e, next) =>
      // Fail-CLOSED: questo e' un controllo. Se non riesce a decidere, non si allega il file
      // (a meno che la decisione sia gia' stata presa: `next.called` -> si ripete l'esito).
      next.called ? next(e) : { deny: 'prompt-orchestrator: controllo della menzione non riuscito' },
    )
  }

  if (settings.autocomplete) {
    // Non bloccante: il motore non aspetta questo hook e le sue righe si accodano alle proprie.
    on('prompt.autocomplete', { token: /^[!#@]/ }, async ($, e, next) => {
      const base = await next(e)
      const rows = await suggestFor($, e.token, settings)
      return rows.length === 0 ? base : { suggestions: [...base.suggestions, ...rows] }
    })
  }

  on('command.run', { command: 'macro' }, async ($, e) => runMacro($, e.args, ctx)).catch(($, e, next) => ({
    text: finish(`/macro: errore interno (${next.error.kind}${next.error.message === undefined ? '' : `: ${next.error.message}`}). Il resto del plugin non ne risente.`),
  }))
}
