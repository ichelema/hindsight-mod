// Un provider finto come plugin in linea: aggiunge `$.vault` in `engine.create` come fa vault-provider, ma con
// tutto in memoria. È ciò che permette di provare il consumer "attraverso la catena" senza il plugin vero:
// il consumer chiama `$.vault.get(...)`, l'evento `vault.get` percorre le mod in linea (le policy dei test)
// e arriva qui. `register` è autosufficiente, come richiede il kit: non chiude su nulla del file.
//
// Il tipo `EngineInterface['vault']` viene dal contratto del provider: se questo finto smette di rispettarlo,
// `tsc` lo dice. Non implementa quote né eviction: i test che le richiedono le simulano con una policy.
import type { EngineInterface } from 'claude-code'
import type { Plugin } from 'claude-code/testing'

export const fakeProvider: Plugin = {
  name: 'vault-provider',
  tier: 'user',
  register(on) {
    type Row = { value: unknown; version: number; expiresAt: number }
    const rows = new Map<string, Row>()
    const configured: Record<string, unknown> = {}
    let lastVersion = 0

    on('engine.create', async (_$, e, next) => {
      const beneath = await next(e)
      const slot = (namespace: string, key: string) => `${namespace}|${key}`
      const live = async (namespace: string, key: string): Promise<Row | undefined> => {
        const row = rows.get(slot(namespace, key))
        return row !== undefined && row.expiresAt > (await beneath.clock.now()) ? row : undefined
      }
      const limits = {
        maxNamespaces: 8, maxTtlSeconds: 86_400, maxEntries: 500, maxBytes: 262_144,
        maxValueBytes: 65_536, defaultTtlSeconds: 600, defaultOnFull: 'reject' as const,
      }
      const config = {
        maxEntries: 500, maxBytes: 262_144, maxValueBytes: 65_536, defaultTtlSeconds: 600, onFull: 'reject' as const,
      }

      const vault: EngineInterface['vault'] = {
        info: async () => ({ apiVersion: '1.0.0', schema: 2, now: await beneath.clock.now(), limits, namespaces: 1 }),
        configure: async req => {
          const isNew = configured[req.namespace] === undefined
          configured[req.namespace] = req
          return { isConfigured: true, created: isNew, config: { ...config, ...req }, clamped: [] }
        },
        get: async req => {
          const row = await live(req.namespace, req.key)
          return row === undefined
            ? { isFound: false, version: 0 }
            : { isFound: true, value: JSON.parse(JSON.stringify(row.value)), version: row.version, expiresAt: row.expiresAt }
        },
        set: async req => {
          const current = await live(req.namespace, req.key)
          const version = current?.version ?? 0
          if (req.ifVersion !== undefined && req.ifVersion !== version) {
            return { isSet: false, reason: 'conflict', version, message: `versione ${version}, attesa ${req.ifVersion}` }
          }
          lastVersion += 1
          const expiresAt = (await beneath.clock.now()) + (req.ttlSeconds ?? 600) * 1000
          rows.set(slot(req.namespace, req.key), { value: JSON.parse(JSON.stringify(req.value)), version: lastVersion, expiresAt })
          return { isSet: true, version: lastVersion, expiresAt, evicted: 0 }
        },
        delete: async req => {
          let removed = 0
          for (const name of [...rows.keys()]) {
            const [namespace = '', key = ''] = name.split('|')
            const isTarget = req.prefix === undefined ? key === req.key : key.startsWith(req.prefix)
            if (namespace === req.namespace && isTarget) {
              rows.delete(name)
              removed += 1
            }
          }
          return { removed }
        },
        keys: async req => {
          const keys = [...rows.keys()]
            .filter(name => name.startsWith(`${req.namespace}|`))
            .map(name => name.slice(req.namespace.length + 1))
            .filter(key => key.startsWith(req.prefix ?? ''))
          return { keys, isTruncated: false }
        },
        purge: async () => ({ removedEntries: 0, removedNamespaces: 0, freedBytes: 0 }),
        stats: async () => ({ apiVersion: '1.0.0', schema: 2, limits, namespaces: [], totals: { namespaces: 0, entries: rows.size, expired: 0, bytes: 0 } }),
      }
      return { ...beneath, vault }
    })

    // Ispezione per i test: cosa c'è nel vault e come è stato configurato il namespace.
    on('command.run', { command: 'peek' }, () => ({
      text: JSON.stringify({
        rows: Object.fromEntries([...rows].map(([name, row]) => [name, { version: row.version, value: row.value }])),
        configured,
      }),
    }))
  },
}
