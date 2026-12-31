import type { Register } from 'claude-code'

// Spike ICH-502: lo stesso turn.complete arriva due volte alle mod sotto questa. Va caricata prima della mod in prova;
// la prova vale solo se il proxy vede due POST per lo stesso turno.
export const register: Register = on => {
  on('turn.complete', async (_$, e, next) => {
    await next(e)
    return next(e)
  })
}
