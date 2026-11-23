// Quali strumenti si mettono in cache e quali chiamate invalidano cosa. Funzioni pure sui nomi.
import { NETWORK_TOOLS, NEUTRAL_TOOLS } from './constants'

/** Dove vive il risultato di uno strumento: decide quali scritture lo rendono stantio. */
export type CacheScope = 'fs' | 'net' | 'mcp'

/** Elenco separato da virgole: spazi ignorati, voci vuote scartate, duplicati tolti. */
export function parseToolList(text: string): string[] {
  const names = text
    .split(',')
    .map(name => name.trim())
    .filter(name => name.length > 0)
  return [...new Set(names)]
}

/** Nome esatto, oppure prefisso con asterisco finale (`mcp__docs__*`). Un solo `*` da solo non vale: sarebbe "tutto". */
export function matchesTool(patterns: readonly string[], tool: string): boolean {
  return patterns.some(pattern =>
    pattern.endsWith('*') && pattern.length > 1 ? tool.startsWith(pattern.slice(0, -1)) : pattern === tool,
  )
}

export function scopeOf(tool: string): CacheScope {
  if (tool.startsWith('mcp__')) return 'mcp'
  return (NETWORK_TOOLS as readonly string[]).includes(tool) ? 'net' : 'fs'
}

/** Ciò che serve sapere dell'esito di una chiamata per decidere se ha modificato qualcosa. */
export type CallOutcome = {
  /** Impostato dal CORE solo se lo strumento ha eseguito l'input in sola lettura. */
  isReadOnly?: true
}

/**
 * Quali scope vanno invalidati dopo una chiamata che NON è una lettura in cache.
 *
 * Si sbaglia sempre per eccesso: svuotare una cache la fa solo ripopolare, lasciarla stantia fa
 * leggere al modello un file che non c'è più. Per questo vale la dichiarazione del core
 * (`isReadOnly`) e non il nome dello strumento: una Bash `ls` è di sola lettura, una Bash `rm` no.
 */
export function invalidationScopes(tool: string, outcome: CallOutcome): CacheScope[] {
  if (outcome.isReadOnly === true) return []
  if ((NEUTRAL_TOOLS as readonly string[]).includes(tool)) return []
  // Un server MCP può modificare file in modi che non conosciamo: invalida anche il disco.
  if (scopeOf(tool) === 'mcp') return ['fs', 'mcp']
  // Una scrittura locale (o una shell) non rende stantio ciò che arriva dalla rete: quello scade per TTL.
  return scopeOf(tool) === 'net' ? [] : ['fs']
}
