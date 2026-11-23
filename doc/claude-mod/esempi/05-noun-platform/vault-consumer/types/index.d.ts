/**
 * Contratto di `$.state` del consumer: i valori di sessione che questa mod pubblica.
 *
 * Qualunque altra mod può leggerli con `$.state.get({ plugin: 'vault-consumer', key: 'stats' })`
 * (e una `ui.render` che li legge si ridisegna da sola); solo il consumer li scrive.
 * Il tipo del noun `$.vault` NON sta qui: arriva dal provider, in
 * `.claude-plugin/types/vault-provider/index.d.ts`, perché `plugin.json` lo elenca sotto `dependencies`.
 */

/** Contatori di sessione della cache dei risultati. */
export type ToolCacheStats = {
  /** Risultati serviti dalla cache al posto dell'esecuzione dello strumento. */
  hits: number
  /** Ricerche andate a vuoto (lo strumento è stato eseguito). */
  misses: number
  /** In modalità `observe`: ricerche che sarebbero state una hit. */
  wouldHit: number
  /** In modalità `observe`: hit simulate il cui risultato fresco era diverso (cache stantia). */
  stale: number
  /** Risultati scritti nel vault. */
  stores: number
  /** Risultati non memorizzati (troppo grandi, non di sola lettura, in errore, quota, policy). */
  skipped: number
  /** Invalidazioni eseguite dopo una scrittura. */
  invalidations: number
  /** Chiamate al vault fallite. */
  errors: number
}

declare module 'claude-code' {
  interface PluginState {
    'vault-consumer': { stats: ToolCacheStats }
  }
}
