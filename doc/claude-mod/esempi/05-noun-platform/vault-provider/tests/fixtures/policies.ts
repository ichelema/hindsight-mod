// Mod di policy che si interpongono su `vault.*`. Sono le stesse mostrate nel README: ogni metodo
// del noun è un evento, quindi chiunque lo agganci può passare, riscrivere, rifiutare o rispondere.
// Ogni `register` è autosufficiente (il kit lo carica come un modulo, senza il contesto del file).
import type { Plugin } from 'claude-code/testing'

/** Impone un TTL massimo di 30 s riscrivendo l'argomento: il consumer non se ne accorge, `expiresAt` sì. */
export const ttlCap: Plugin = {
  name: 'ttl-cap',
  tier: 'user',
  register(on) {
    on('vault.set', (_$, e, next) => next({ ...e, ttlSeconds: Math.min(e.ttlSeconds ?? 30, 30) }))
  },
}

/** Ammette solo i namespace dell'elenco: il resto è rifiutato con un motivo. */
export const namespaceAllowList: Plugin = {
  name: 'ns-allow-list',
  tier: 'prepend',
  register(on) {
    on('vault.set', (_$, e, next) =>
      e.namespace === 'toolcache' || e.namespace === 'scratch'
        ? next(e)
        : { deny: `namespace "${e.namespace}" non ammesso da ns-allow-list` },
    ).catch(($, e, next) => (next.called ? next(e) : { deny: 'ns-allow-list: guardia fallita' }))
  },
}

/** Budget di scritture per chiamante: la terza `vault.set` della stessa mod è rifiutata. */
export const writeBudget: Plugin = {
  name: 'write-budget',
  tier: 'user',
  register(on) {
    const used = new Map<string, number>()
    on('vault.set', (_$, e, next) => {
      const caller = next.origin.plugin
      const count = (used.get(caller) ?? 0) + 1
      used.set(caller, count)
      return count > 2 ? { deny: `${caller}: budget di 2 scritture esaurito` } : next(e)
    })
  },
}

/** Nessuno svuota il vault: `vault.purge` con scope "all" è rifiutato. */
export const noPurgeAll: Plugin = {
  name: 'no-purge-all',
  tier: 'user',
  register(on) {
    on('vault.purge', (_$, e, next) =>
      e.scope === 'all' ? { deny: 'purge all è vietato dalla policy' } : next(e),
    )
  },
}
