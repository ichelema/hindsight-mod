import type { ClockPort, HttpInit, HttpPort } from '../ports/ports'

// Porta HTTP con scadenza (spec/fondamenta/spec.md §8). Non lancia mai eccezioni.
export type HttpEsito =
  | { ok: true; status: number; text: string; ms: number }
  | { ok: false; kind: 'timeout' | 'network' | 'http'; status?: number; text?: string; ms: number }

// ADR 0010: $.http.fetch non ha né timeout né signal. La gara con lo sleep ferma l'attesa, non la richiesta,
// che resta in volo fino al limite fisso di 30 s di $.http.fetch: la mod non prova ad annullarla.
export async function fetchWithin(
  http: HttpPort,
  clock: ClockPort,
  url: string,
  init: HttpInit,
  timeoutMs: number,
): Promise<HttpEsito> {
  // Un orologio che rifiuta dà ms 0 e non cambia l'esito della richiesta.
  const now = () => clock.now().catch(() => NaN)
  try {
    const start = await now()
    const r = await Promise.race([
      http.fetch(url, init).catch(() => 'network' as const),
      // Uno sleep rifiutato vale come scadenza: senza timer l'attesa non avrebbe più un limite.
      clock.sleep(timeoutMs).then(
        () => 'timeout' as const,
        () => 'timeout' as const,
      ),
    ])
    const ms = (await now()) - start || 0
    if (typeof r === 'string') return { ok: false, kind: r, ms }
    if (!r.ok) return { ok: false, kind: 'http', status: r.status, text: r.text, ms }
    return { ok: true, status: r.status, text: r.text, ms }
  } catch {
    // Solo una porta o un orologio che lanciano in modo sincrono arrivano qui.
    return { ok: false, kind: 'network', ms: 0 }
  }
}
