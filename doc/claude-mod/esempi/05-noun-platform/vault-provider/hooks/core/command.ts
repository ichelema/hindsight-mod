// Il comando `/vault`: lettura degli argomenti e resa del testo. Funzioni pure sui dati;
// l'unico punto che chiama `$.vault` è register.ts.
import type { VaultNamespaceStats, VaultPurgeRequest, VaultPurgeResult, VaultStats } from '../../types'

export type VaultCommand =
  | { kind: 'help' }
  | { kind: 'stats'; namespace?: string }
  | { kind: 'purge'; scope: VaultPurgeRequest['scope']; namespace?: string; isConfirmed: boolean }
  | { kind: 'error'; message: string }

export const HELP_TEXT = [
  'Uso:',
  '  /vault stats [namespace]            stato dei namespace, quote e contatori',
  '  /vault purge [expired] [namespace]  toglie le voci scadute (default)',
  '  /vault purge all [namespace] --yes  svuota e rimuove i namespace (richiede --yes)',
].join('\n')

export function parseVaultCommand(args: string): VaultCommand {
  const tokens = args.trim().split(/\s+/).filter(token => token.length > 0)
  const [verb, ...rest] = tokens
  if (verb === undefined || verb === 'help') return { kind: 'help' }

  const flags = rest.filter(token => token.startsWith('--'))
  const positional = rest.filter(token => !token.startsWith('--'))
  const unknown = flags.find(flag => flag !== '--yes')
  if (unknown !== undefined) return { kind: 'error', message: `opzione sconosciuta ${unknown}` }

  if (verb === 'stats') {
    if (flags.length > 0 || positional.length > 1) {
      return { kind: 'error', message: 'stats accetta al massimo un namespace' }
    }
    const [namespace] = positional
    return namespace === undefined ? { kind: 'stats' } : { kind: 'stats', namespace }
  }

  if (verb === 'purge') {
    const [first, second, ...extra] = positional
    const hasScope = first === 'expired' || first === 'all'
    const scope: VaultPurgeRequest['scope'] = first === 'all' ? 'all' : 'expired'
    const namespace = hasScope ? second : first
    if (extra.length > 0 || (hasScope ? false : second !== undefined)) {
      return { kind: 'error', message: 'purge accetta uno scope e al massimo un namespace' }
    }
    const isConfirmed = flags.includes('--yes')
    return namespace === undefined
      ? { kind: 'purge', scope, isConfirmed }
      : { kind: 'purge', scope, namespace, isConfirmed }
  }

  return { kind: 'error', message: `sottocomando sconosciuto "${verb}"` }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

/** Durata breve e leggibile: 45 s, 3 min, 2 h. */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 90) return `${seconds} s`
  if (seconds < 90 * 60) return `${Math.round(seconds / 60)} min`
  return `${Math.round(seconds / 3600)} h`
}

/** Chi ha chiamato il noun in questa sessione, per metodo (osservato dall'hook `vault.*`). */
export type CallerRow = { plugin: string; calls: Readonly<Record<string, number>> }

function renderNamespace(row: VaultNamespaceStats, now: number): string[] {
  const { config, counters, session } = row
  const lines = [
    `${row.name}  [${row.health}]  ${row.entries}/${config.maxEntries} voci  ` +
      `${formatBytes(row.bytes)}/${formatBytes(config.maxBytes)}  ` +
      `ttl ${formatDuration(config.defaultTtlSeconds * 1000)}  onFull=${config.onFull}`,
    `    scritture ${counters.sets} · eliminazioni ${counters.deletes} · ` +
      `espulsioni ${counters.evictions} · scadenze ${counters.expirations}` +
      (row.nextExpiryAt === null
        ? ''
        : ` · prossima scadenza tra ${formatDuration(row.nextExpiryAt - now)}`),
  ]
  if (session.gets + session.conflicts + session.rejected > 0) {
    lines.push(
      `    sessione: get ${session.gets} (hit ${session.hits}, miss ${session.misses}) · ` +
        `conflitti ${session.conflicts} · rifiuti ${session.rejected}`,
    )
  }
  if (row.expired > 0) lines.push(`    ${row.expired} voci scadute in attesa di rimozione`)
  return lines
}

export function renderStats(stats: VaultStats, callers: readonly CallerRow[], now: number): string {
  const { limits, totals } = stats
  const lines = [
    `vault-provider · contratto ${stats.apiVersion} · schema ${stats.schema}`,
    `${totals.namespaces}/${limits.maxNamespaces} namespace · ${totals.entries} voci · ` +
      `${formatBytes(totals.bytes)} · TTL massimo ${formatDuration(limits.maxTtlSeconds * 1000)}`,
  ]
  if (stats.namespaces.length === 0) lines.push('(nessun namespace)')
  for (const row of stats.namespaces) lines.push('', ...renderNamespace(row, now))
  if (callers.length > 0) {
    lines.push('', 'Chiamanti in questa sessione:')
    for (const caller of callers) {
      const calls = Object.entries(caller.calls)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([method, count]) => `${method} ${count}`)
        .join(' · ')
      lines.push(`    ${caller.plugin}: ${calls}`)
    }
  }
  return lines.join('\n')
}

export function renderPurge(
  request: Pick<VaultPurgeRequest, 'scope' | 'namespace'>,
  result: VaultPurgeResult,
): string {
  const where = request.namespace === undefined ? 'tutti i namespace' : `namespace ${request.namespace}`
  const what =
    request.scope === 'all'
      ? `${result.removedNamespaces} namespace rimossi`
      : 'voci scadute rimosse'
  return `Purge ${request.scope} su ${where}: ${what}, ${result.removedEntries} voci, ${formatBytes(result.freedBytes)} liberati.`
}
