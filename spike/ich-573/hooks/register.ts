import type { EngineInterface, Register } from 'claude-code'

// Spike ICH-573, usa-e-getta. Scrive solo nel proprio $.store, chiave "events": una riga per evento con l'id
// dell'evento, $.session.id(), $.session.usage().startedAt, l'ora di $.clock.now() e la durata della chiamata usage().
// Il reload si riconosce da "loaded": cambia a ogni caricamento del modulo.
const loaded = Date.now()

async function record($: EngineInterface, ev: string, extra: Record<string, unknown>) {
  const now = await $.clock.now()
  let id: string | null = null
  try {
    id = await $.session.id()
  } catch (e) {
    id = `rifiuta: ${String(e)}`
  }
  const t0 = await $.clock.now()
  let startedAt: number | string
  try {
    startedAt = (await $.session.usage()).startedAt
  } catch (e) {
    startedAt = `rifiuta: ${String(e)}`
  }
  const usageMs = (await $.clock.now()) - t0
  const row = {
    ev,
    ...extra,
    id,
    now: new Date(now).toISOString(),
    startedAt: typeof startedAt === 'number' ? new Date(startedAt).toISOString() : startedAt,
    usageMs,
    loaded: new Date(loaded).toISOString(),
  }
  const events = ((await $.store.get('events')) as unknown[] | undefined) ?? []
  await $.store.set('events', [...events, row])
}

export const register: Register = on => {
  on('classic.SessionStart', async ($, e, next) => {
    await record($, 'classic.SessionStart', { source: e.source, eventId: e.session_id })
    return next(e)
  })
  on('session.start', async ($, e, next) => {
    await record($, 'session.start', {})
    return next(e)
  })
  on('prompt.submit', async ($, e, next) => {
    await record($, 'prompt.submit', {})
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    await record($, 'turn.complete', { agentId: e.agentId ?? null })
    return next(e)
  })
  on('session.end', async ($, e, next) => {
    await record($, 'session.end', { eventId: e.sessionId })
    return next(e)
  })
}
