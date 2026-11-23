// Adattatore sottile tra Claude Code e il core puro. È l'unico file che tocca `$`:
// il validatore statico segue `$` solo dentro funzioni top-level dello stesso file, quindi
// la logica sta in ./core (senza `$`) e qui restano le colle.
import type { EngineInterface, On, PluginOptions } from 'claude-code'

import { HELP_TEXT, parseVaultCommand, renderPurge, renderStats } from './core/command'
import type { CallerRow } from './core/command'
import { createVaultEngine } from './core/engine'
import { limitsFromOptions } from './core/limits'

// Chi chiama il noun in questa sessione. In memoria, per scelta: è diagnostica, non dato
// da conservare, e un hot reload la azzera insieme al modulo.
const callsByPlugin = new Map<string, Map<string, number>>()

function noteCall(plugin: string, event: string): void {
  const method = event.replace(/^vault\./, '')
  const methods = callsByPlugin.get(plugin) ?? new Map<string, number>()
  methods.set(method, (methods.get(method) ?? 0) + 1)
  callsByPlugin.set(plugin, methods)
}

function callerRows(): CallerRow[] {
  return [...callsByPlugin.entries()]
    .map(([plugin, methods]) => ({ plugin, calls: Object.fromEntries(methods) }))
    .sort((a, b) => a.plugin.localeCompare(b.plugin))
}

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error)

// Il comando passa dal noun (`$.vault`) e non dal motore interno: così una mod di policy che
// rifiuta `vault.purge` governa anche `/vault purge`, e la chiamata compare tra i chiamanti.
async function runVaultCommand($: EngineInterface, args: string): Promise<{ text: string }> {
  const command = parseVaultCommand(args)
  if (command.kind === 'help') return { text: HELP_TEXT }
  if (command.kind === 'error') return { text: `/vault: ${command.message}\n${HELP_TEXT}` }

  try {
    if (command.kind === 'stats') {
      const stats = await $.vault.stats(
        command.namespace === undefined ? {} : { namespace: command.namespace },
      )
      return { text: renderStats(stats, callerRows(), await $.clock.now()) }
    }

    if (command.scope === 'all' && !command.isConfirmed) {
      return { text: '/vault: purge all cancella dati senza ritorno, ripeti il comando con --yes.' }
    }
    const request =
      command.namespace === undefined
        ? { scope: command.scope }
        : { scope: command.scope, namespace: command.namespace }
    return { text: renderPurge(request, await $.vault.purge(request)) }
  } catch (error) {
    // Un rifiuto di una mod di policy arriva qui come rifiuto della promessa.
    return { text: `/vault: ${describeError(error)}` }
  }
}

export function register(on: On, options: PluginOptions) {
  // Passo `engine.create`: costruisce `$` una volta per caricamento. `$` qui è vuoto: si
  // riceve il `$` costruito finora da `next(e)` (post-order) e gli si aggiunge il noun.
  on('engine.create', async (_$, e, next) => {
    const beneath = await next(e)

    const created = createVaultEngine({
      limits: limitsFromOptions(options),
      // Le porte sono funzioni a una chiamata sola: `$.store.*` resta scritto per intero.
      store: {
        get: key => beneath.store.get(key),
        set: (key, value) => beneath.store.set(key, value),
        delete: key => beneath.store.delete(key),
        keys: () => beneath.store.keys(),
      },
      now: () => beneath.clock.now(),
      debug: text => beneath.ui.log(text, { to: 'debug' }),
    })

    // Il tipo è controllato contro il contratto: l'implementazione non può divergere da types/index.d.ts.
    const vault: EngineInterface['vault'] = created.noun
    return { ...beneath, vault }
  })

  // Ogni metodo del noun è un evento `vault.<metodo>` che QUALSIASI mod può agganciare. Questo
  // hook osserva soltanto, prima di `next`: non riscrive e non decide. Non guarda l'esito
  // di proposito: attendere `next` in un osservatore rischierebbe di ripetere la scrittura se
  // l'hook stesso fallisse dopo.
  on('vault.*', (_$, e, next) => {
    noteCall(next.origin.plugin, next.event)
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'vault',
      description: 'Stato e pulizia del vault: /vault stats, /vault purge',
      argumentHint: 'stats|purge [namespace]',
    })
    return next(e)
  })

  on('command.run', { command: 'vault' }, ($, e) => runVaultCommand($, e.args))
}
