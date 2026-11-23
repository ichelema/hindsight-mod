// Scheletro minimo di una mod: tre pezzi, ciascuno commentato.
// Punto di partenza: copia la cartella, cambia "name" in plugin.json e nel contratto.
import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Stato condiviso: ogni atom e' identificato da { plugin, key } e tipizzato dal
// contratto in types/index.d.ts. Il valore iniziale e' il terzo argomento.
const bashCalls = atom({ plugin: 'scheletro-minimo', key: 'bashCalls' } as const, 0)
const denied = atom({ plugin: 'scheletro-minimo', key: 'denied' } as const, 0)

export const register: Register = (on, options) => {
  // 1) Comando slash: va registrato in session.start, poi gestito con command.run.
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'scheletro', description: 'Mostra i contatori dello scheletro' })
    return next(e) // la catena continua sempre, salvo decisione contraria
  })

  on('command.run', { command: 'scheletro' }, async ($) => {
    const total = await read($, bashCalls)
    const blocked = await read($, denied)
    return { text: `Bash: ${total} chiamate, ${blocked} negate (max ${String(options.maxBash)})` }
  })

  // 2) Guardia su tool.call, limitata a Bash dal matcher.
  //    Restituire { deny } blocca la chiamata; next(e) la lascia passare.
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const total = await update($, bashCalls, n => n + 1)
    if (total > Number(options.maxBash) || /rm\s+-rf\s+\//.test(e.command)) {
      await update($, denied, n => n + 1)
      return { deny: 'scheletro-minimo: chiamata Bash negata' }
    }
    return next(e)
  })
    // 3) Fail-closed: se la guardia lancia, e non ha ancora chiamato next, si NEGA.
    //    Se next e' gia' stato chiamato, si prosegue col suo esito.
    .catch(($, e, next) => (next.called ? next(e) : { deny: 'scheletro-minimo: guardia fallita, chiamata negata' }))
}
