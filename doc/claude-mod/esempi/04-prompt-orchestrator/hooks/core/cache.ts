// Cache delle letture su disco: funzioni pure sui tipi del contratto di stato.
//
// La cache vive in `$.state` (sopravvive all'hot reload del modulo, si azzera su
// /clear). Il flusso e' sempre lo stesso, e serve a fare UNA lettura e UNA scrittura
// di stato per ogni hook invece di una per ogni macro:
//   1. l'adapter legge la cache una volta e lavora su una copia locale;
//   2. ogni cosa nuova letta dal disco aggiorna la copia e segna un campo "sporco";
//   3. a fine hook `mergeDirty` riporta SOLO i campi sporchi sull'ultimo valore
//      di `$.state` (un hook concorrente che ha scritto altro non viene cancellato).

import type {
  PromptOrchestratorBodyEntry,
  PromptOrchestratorCache,
  PromptOrchestratorIndexEntry,
} from '../../types'

export const EMPTY_CACHE: PromptOrchestratorCache = {
  rootReal: null,
  conventions: null,
  bodies: [],
  snippets: null,
  index: null,
}

/** Tag di forma dell'atomo `cache` (vedi types/index.d.ts, `Shaped`): da cambiare se cambia la struttura. */
export const CACHE_SHAPE = 'cache-v1'

/** L'elenco della cartella macro vale cosi' a lungo: tiene a bada le liste ripetute durante un prompt. */
export const INDEX_TTL_MS = 2000
/** Macro tenute in cache, e caratteri totali dei loro corpi (la cache e' stato che viaggia verso l'host). */
export const MAX_BODIES = 24
export const MAX_BODIES_CHARS = 160_000

export function isIndexFresh(index: PromptOrchestratorIndexEntry | null, dir: string, now: number): index is PromptOrchestratorIndexEntry {
  return index !== null && index.dir === dir && now >= index.at && now - index.at < INDEX_TTL_MS
}

export function findBody(
  bodies: readonly PromptOrchestratorBodyEntry[],
  real: string,
  name: string,
  mtimeMs: number,
  size: number,
): PromptOrchestratorBodyEntry | undefined {
  return bodies.find(b => b.name === name && b.real === real && b.mtimeMs === mtimeMs && b.size === size)
}

/** Inserisce (o rimpiazza) un corpo; il piu' recente sta in testa, e i tetti sfoltiscono la coda. */
export function putBody(
  bodies: readonly PromptOrchestratorBodyEntry[],
  entry: PromptOrchestratorBodyEntry,
): PromptOrchestratorBodyEntry[] {
  const out: PromptOrchestratorBodyEntry[] = [entry]
  let chars = entry.body.length
  for (const b of bodies) {
    if (b.name === entry.name && b.real === entry.real) continue
    if (out.length >= MAX_BODIES || chars + b.body.length > MAX_BODIES_CHARS) continue
    out.push(b)
    chars += b.body.length
  }
  return out
}

/** Quali campi della copia locale sono nuovi rispetto a `$.state`. */
export type Dirty = {
  rootReal: boolean
  conventions: boolean
  index: boolean
  snippets: boolean
  /** Nomi (con cartella) dei corpi aggiunti o aggiornati. */
  bodies: { real: string; name: string }[]
}

export const cleanDirty = (): Dirty => ({ rootReal: false, conventions: false, index: false, snippets: false, bodies: [] })

export function isDirty(d: Dirty): boolean {
  return d.rootReal || d.conventions || d.index || d.snippets || d.bodies.length > 0
}

/** Riporta sull'ultimo valore noto (`latest`) i soli campi sporchi di `mine`. */
export function mergeDirty(
  latest: PromptOrchestratorCache,
  mine: PromptOrchestratorCache,
  dirty: Dirty,
): PromptOrchestratorCache {
  let bodies = latest.bodies
  for (const d of dirty.bodies) {
    const entry = mine.bodies.find(b => b.name === d.name && b.real === d.real)
    if (entry) bodies = putBody(bodies, entry)
  }
  return {
    rootReal: dirty.rootReal ? mine.rootReal : latest.rootReal,
    conventions: dirty.conventions ? mine.conventions : latest.conventions,
    index: dirty.index ? mine.index : latest.index,
    snippets: dirty.snippets ? mine.snippets : latest.snippets,
    bodies,
  }
}

/** Numeri per /macro stats. */
export function describeCache(c: PromptOrchestratorCache): { bodies: number; bodyChars: number; hasConventions: boolean; hasSnippets: boolean; indexItems: number | null } {
  return {
    bodies: c.bodies.length,
    bodyChars: c.bodies.reduce((n, b) => n + b.body.length, 0),
    hasConventions: c.conventions !== null,
    hasSnippets: c.snippets !== null,
    indexItems: c.index === null ? null : c.index.items.length,
  }
}
