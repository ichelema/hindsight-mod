import type { Register } from 'claude-code'

// Spike ICH-503, riusato da ICH-507: misura in prompt.submit, senza cambiare hindsight-mod, due tempi per prompt.
// - hs.ms: il tempo dell'hook di hindsight-mod, dalla voce di next.trace (il suo tempo senza i next() in volo).
// - wait_ms: l'attesa del prompt da questo hook in giù, da prima di next(e) a quando il turno è partito.
// La misura vale solo se la catena sotto questo hook contiene hindsight-mod, non saltata (`valid`): un cronometro
// caricato sotto la mod non la vede. `added_context` è ciò che hindsight-mod ha aggiunto a `context` (il blocco del
// recall in live): contiene testi di memorie, quindi la cartella delle misure va tenuta privata e fuori dal repo.
// Un file JSON per prompt in `out_dir` (opzione della mod di prova); senza `out_dir` il cronometro non misura.

const MOD = 'hindsight-mod'

export const register: Register = (on, opts) => {
  const dir = typeof opts.out_dir === 'string' ? opts.out_dir.replace(/\/+$/, '') : ''
  let n = 0
  on('prompt.submit', async ($, e, next) => {
    if (dir === '') return next(e)
    const t0 = await $.clock.now()
    const r = await next(e)
    const t1 = await $.clock.now()
    n += 1
    try {
      const trace = next.trace.map(x => ({ index: x.index, plugin: x.plugin, tier: x.tier, outcome: x.outcome, reason: x.reason ?? null, ms: x.ms }))
      const i = next.trace.findIndex(x => x.plugin === MOD)
      const hs = i >= 0 ? next.trace[i] : undefined
      const below = i >= 0 ? next.trace[i + 1] : undefined
      const ctxHs = hs?.received.context ?? []
      const ctxBelow = below?.received.context ?? []
      const prefix = ctxHs.every((c, k) => ctxBelow[k] === c)
      const session = await $.session.id()
      const record = {
        v: 1,
        session,
        n,
        t0,
        t1,
        wait_ms: t1 - t0,
        origin: e.origin.kind,
        command: e.command === undefined ? null : JSON.stringify(e.command),
        text_chars: [...e.text].length,
        result: 'drop' in r ? 'drop' : 'entered',
        valid: hs !== undefined && hs.outcome !== 'skipped',
        hs: hs === undefined ? null : { ms: hs.ms, outcome: hs.outcome },
        added_context: below === undefined ? null : prefix ? ctxBelow.slice(ctxHs.length) : { not_prefix: true, below: ctxBelow },
        trace,
      }
      await $.fs.write(`${dir}/${t0}-${session.slice(0, 8)}-${n}.json`, `${JSON.stringify(record)}\n`)
    } catch (err) {
      await $.fs.write(`${dir}/${t0}-errore-${n}.json`, `${JSON.stringify({ v: 1, n, t0, error: String(err) })}\n`).catch(() => undefined)
    }
    return r
  })
}
