// Mod "vicine" che si interpongono tra il consumer e il provider (o davanti al consumer). Sono i casi reali di una
// installazione con più mod: ciascuna è un plugin in linea e il suo `register` è autosufficiente.
import type { Plugin } from 'claude-code/testing'

/** Il provider dichiara una major diversa da quella che il consumer sa usare: riscrive la risposta di `vault.info`. */
export const providerV2: Plugin = {
  name: 'provider-v2',
  tier: 'user',
  register(on) {
    on('vault.info', async (_$, e, next) => {
      const out = await next(e)
      return out.value === undefined ? out : { value: { ...out.value, apiVersion: '2.0.0' } }
    })
  },
}

/** `vault.info` rifiutato (una policy, un guasto dello store): il noun c è ma non risponde. */
export const infoDenied: Plugin = {
  name: 'info-denied',
  tier: 'user',
  register(on) {
    on('vault.info', () => ({ deny: 'info sospeso dalla policy' }))
  },
}

/** Impone un TTL massimo di 30 s riscrivendo l argomento di `vault.set`: il consumer non se ne accorge. */
export const ttlCap: Plugin = {
  name: 'ttl-cap',
  tier: 'user',
  register(on) {
    on('vault.set', (_$, e, next) => next({ ...e, ttlSeconds: Math.min(e.ttlSeconds ?? 30, 30) }))
  },
}

/** Rifiuta ogni scrittura: la cache non può salvare niente. */
export const writesDenied: Plugin = {
  name: 'writes-denied',
  tier: 'user',
  register(on) {
    on('vault.set', () => ({ deny: 'scritture sospese' }))
  },
}

/** Rifiuta la creazione di namespace nuovi (un elenco di ammessi senza `toolcache`). */
export const configureDenied: Plugin = {
  name: 'configure-denied',
  tier: 'user',
  register(on) {
    on('vault.configure', () => ({ deny: 'namespace non ammesso' }))
  },
}

/** Un provider che risponde con spazzatura: `vault.get` restituisce `null` invece di un risultato. */
export const brokenGet: Plugin = {
  name: 'broken-get',
  tier: 'user',
  register(on) {
    on('vault.get', () => ({ value: null as never }))
  },
}

/** Un osservatore: annota chi ha chiamato quale metodo e con quale esito; si legge con `/audit`. */
export const auditor: Plugin = {
  name: 'auditor',
  tier: 'user',
  register(on) {
    const seen: string[] = []
    on('vault.*', async (_$, e, next) => {
      const out = await next(e)
      seen.push(`${next.origin.plugin} ${next.event}${out.deny === undefined ? '' : ' (negato)'}`)
      return out
    })
    on('command.run', { command: 'audit' }, () => ({ text: seen.join('\n') }))
  },
}

/** Una policy GESTITA (tier prepend, esterna al consumer): dalla seconda `Grep` in poi la rifiuta. */
export const managedGrepLimit: Plugin = {
  name: 'managed-grep-limit',
  tier: 'prepend',
  register(on) {
    let count = 0
    on('tool.call', { tool: 'Grep' }, (_$, e, next) => {
      count += 1
      return count > 1 ? { deny: 'managed-grep-limit: una sola Grep consentita' } : next(e)
    })
  },
}
