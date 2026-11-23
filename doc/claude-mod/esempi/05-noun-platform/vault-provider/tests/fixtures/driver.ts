// Una mod "chiamante" finta: espone `/drive <json>` che inoltra una chiamata a `$.vault.<metodo>`
// e restituisce l'esito come testo JSON. Serve perché il `$` del test non ha i noun aggiunti dai
// plugin: le chiamate a `$.vault` si fanno da dentro una mod, come farebbe un consumer vero.
//
// `register` è autosufficiente (non chiude su nulla del file di test): il kit lo carica come un modulo.
import type { Engine, Plugin } from 'claude-code/testing'

export const driver: Plugin = {
  name: 'driver',
  tier: 'user',
  register(on) {
    on('command.run', { command: 'drive' }, async ($, e) => {
      const call = JSON.parse(e.args) as { method: string; req: never }
      try {
        let ok: unknown
        if (call.method === 'info') ok = await $.vault.info()
        else if (call.method === 'configure') ok = await $.vault.configure(call.req)
        else if (call.method === 'get') ok = await $.vault.get(call.req)
        else if (call.method === 'set') ok = await $.vault.set(call.req)
        else if (call.method === 'delete') ok = await $.vault.delete(call.req)
        else if (call.method === 'keys') ok = await $.vault.keys(call.req)
        else if (call.method === 'purge') ok = await $.vault.purge(call.req)
        else if (call.method === 'stats') ok = await $.vault.stats(call.req)
        else throw new Error(`metodo sconosciuto ${call.method}`)
        return { text: JSON.stringify({ ok }) }
      } catch (error) {
        return { text: JSON.stringify({ error: error instanceof Error ? error.message : String(error) }) }
      }
    })
  },
}

export type Driven = { ok: unknown } | { error: string }

/** Chiama `$.vault.<method>` attraverso la mod `driver` e restituisce `{ ok }` oppure `{ error }`. */
export async function drive($: Engine, method: string, req?: unknown): Promise<Driven> {
  const out = await $.command.run({
    command: 'drive',
    args: JSON.stringify({ method, req }),
    origin: { kind: 'sdk' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  return JSON.parse(out.text ?? '{"error":"nessun testo"}') as Driven
}

/** Esegue un comando slash e restituisce il testo. */
export async function slash($: Engine, command: string, args = ''): Promise<string> {
  const out = await $.command.run({
    command,
    args,
    origin: { kind: 'sdk' },
    presentation: { isFullscreen: false, columns: 80 },
  })
  return out.text ?? ''
}
