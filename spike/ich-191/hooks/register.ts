import type { Register } from 'claude-code'

// Spike ICH-191, usa-e-getta: scrive solo nel proprio $.store, mai su Hindsight.
// Domanda 1: ogni sessione scrive WRITES chiavi sue e incrementa un contatore condiviso.
// Domanda 5: session.end salva una coda finta di TAIL_BYTES e poi un marcatore.
// Domanda 6: registra isInteractive, surface e agentId di ogni turno.
const WRITES = 40
const TAIL_BYTES = 60_000

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const sid = (await $.session.id()).slice(0, 8)
    const t0 = await $.clock.now()
    await $.store.set(`start-${sid}`, { isInteractive: e.isInteractive, surface: e.surface, t0 })
    for (let i = 0; i < WRITES; i++) {
      await $.store.set(`w-${sid}-${i}`, i)
      const n = Number((await $.store.get('counter')) ?? 0)
      await $.clock.sleep(5)
      await $.store.set('counter', n + 1)
    }
    await $.store.set(`writes-done-${sid}`, (await $.clock.now()) - t0)
    return next(e)
  })

  // Domanda 4, solo con il prompt "SPIKE-RACE <porta che non risponde> <porta chiusa>":
  // Promise.race tra $.http.fetch e $.clock.sleep, senza toccare Hindsight.
  on('prompt.submit', async ($, e, next) => {
    // "SPIKE-GATE <porta che non risponde>" arma il gate della domanda 2, "SPIKE-GATE off" lo spegne.
    if (e.text.startsWith('SPIKE-GATE ')) {
      const arg = e.text.split(' ')[1]
      await $.store.set('gate-armed', arg !== 'off')
      if (arg !== 'off') await $.store.set('gate-hang-port', Number(arg))
      return next(e)
    }
    if (!e.text.startsWith('SPIKE-RACE ')) return next(e)
    const sid = (await $.session.id()).slice(0, 8)
    const [hang, closed] = e.text.split(' ').slice(1)
    const results: { target: string; winner: string; ms: number }[] = []
    for (const [target, port] of [['hang', hang], ['closed', closed]]) {
      const t0 = await $.clock.now()
      const winner = await Promise.race([
        $.http.fetch(`http://127.0.0.1:${port}/`).then(r => `fetch ${r.status}`, (err: unknown) => `error ${String(err).slice(0, 160)}`),
        $.clock.sleep(800).then(() => 'timeout 800'),
      ])
      results.push({ target, winner, ms: (await $.clock.now()) - t0 })
    }
    await $.store.set(`race-${sid}`, { budgetMs: next.budget.ms, remainingMs: next.budget.remainingMs, results })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const sid = (await $.session.id()).slice(0, 8)
    const agentId = 'agentId' in e ? e.agentId : undefined
    const surfaces = await $.session.surfaces()
    await $.store.set(`turn-${sid}-${agentId ?? 'main'}`, { surfaces, reason: e.reason, at: await $.clock.now() })
    // Domanda 2: gate lanciato senza await; la chiave gate-<sid>-<at> registra come finisce.
    if (!agentId && (await $.store.get('gate-armed')) === true) {
      const at = await $.clock.now()
      void Promise.allSettled([
        $.model.complete({ model: 'haiku', prompt: 'Count from 1 to 300, one number per line.', maxTokens: 3000 }),
        $.http.fetch(`http://127.0.0.1:${String((await $.store.get('gate-hang-port')) ?? 18897)}/`),
      ]).then(async ([model, http]) => {
        await $.store.set(`gate-${sid}-${at}`, {
          ms: (await $.clock.now()) - at,
          model: model.status === 'fulfilled' ? { isAnswered: model.value.isAnswered, chars: model.value.isAnswered ? model.value.text.length : 0 } : String(model.reason).slice(0, 160),
          http: http.status === 'fulfilled' ? http.value.status : String(http.reason).slice(0, 160),
        })
      })
    }
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    const sid = (await $.session.id()).slice(0, 8)
    const t0 = await $.clock.now()
    const budgetMs = next.budget.ms
    const before = next.budget.remainingMs
    await $.store.set(`tail-${sid}`, { turns: ['x'.repeat(TAIL_BYTES / 3), 'y'.repeat(TAIL_BYTES / 3), 'z'.repeat(TAIL_BYTES / 3)] })
    const savedMs = (await $.clock.now()) - t0
    await $.store.set(`end-${sid}`, { reason: e.reason, at: t0, budgetMs, before, savedMs, after: next.budget.remainingMs })
    return next(e)
  })
}
