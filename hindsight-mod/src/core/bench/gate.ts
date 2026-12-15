import type { ClockPort, HttpPort } from '../../ports/ports'
import { isObject } from '../recall-filter'
import { askGate, type GateConfig, parseJson } from '../retain-gate'
import { askJev, type JevConfig, jevF1 } from '../retain-jev'
import { diProduzione, type Esito, type Finestra, type GateRiga, type JevRiga, type Riga, type Usage } from './dataset'

// Una riga del benchmark gate (spec/benchmark/spec.md §5): il gate con MEMORIE (none), poi Jev sui retain con
// retain_jev_enabled, come in produzione. La soglia di Jev non si applica qui ma nelle metriche.

export type Provider = 'openai' | 'typesafe' | 'anthropic' | 'hindsight' | 'voyage'
// I fornitori del gate: filtro e recall non entrano nelle sue righe né nei suoi token.
export type GateProvider = 'openai' | 'typesafe'

// Errore di askGate, di askJev o del filtro → esito (§4, decisione A8). Jev arriva senza il prefisso «jev: »; refusal
// viene solo dal filtro.
export function classify(error: string | null): Esito {
  if (error === null) return 'valida'
  if (error === 'json' || error === 'refusal' || error.startsWith('format: ')) return 'non_valida'
  if (error === 'timeout') return 'timeout'
  const http = /^http (\d+)$/.exec(error)
  const status = Number(http?.[1])
  if (status === 401 || status === 403) return 'chiave'
  if (status >= 400 && status < 500 && status !== 408 && status !== 429) return 'rifiutata'
  return 'tecnico'
}

// Posti in volo per fornitore, in ordine di arrivo: così le righe partono giro per giro.
export function semaphore(n: number) {
  let free = n
  const queue: (() => void)[] = []
  return {
    take: () => (free > 0 ? (free--, Promise.resolve()) : new Promise<void>(r => queue.push(r))),
    give: () => {
      const next = queue.shift()
      if (next) next()
      else free++
    },
  }
}
export type Semaphore = ReturnType<typeof semaphore>

// Porta che ricorda richiesta (senza header) e risposta di una sola chiamata, per le risposte grezze e per usage e
// model, che askGate, askJev e filterResults non restituiscono.
export function recording(port: HttpPort) {
  const seen: { richiesta: { url: string; metodo: string; corpo: string | null } | null; risposta: { stato: number; corpo: string } | null } = { richiesta: null, risposta: null }
  const http: HttpPort = {
    fetch: async (url, init) => {
      seen.richiesta = { url, metodo: init?.method ?? 'GET', corpo: init?.body ?? null }
      const r = await port.fetch(url, init)
      seen.risposta = { stato: r.status, corpo: r.text }
      return r
    },
  }
  return { http, seen }
}

export const tokens = (u: unknown, inKey: string, outKey: string): Usage | null =>
  isObject(u) && typeof u[inKey] === 'number' && typeof u[outKey] === 'number' ? { ingresso: u[inKey], uscita: u[outKey] } : null

export type RowContext = {
  cfg: GateConfig & JevConfig
  http: Record<GateProvider, HttpPort>
  clock: ClockPort
  slots: Record<GateProvider, Semaphore>
  stopped: () => boolean
  // Chiave rifiutata (401 o 403): nessuna chiamata nuova dopo questa.
  stop: (provider: Provider, error: string) => void
  riga: (r: Riga) => Promise<void>
  grezza: (g: object) => Promise<void>
}

const NON_PARTITO: JevRiga = { esito: 'non_partito', errore: null, f1: null, probs: null, latenza_ms: null, model: null, usage: null }

// Il posto del fornitore si prende prima della chiamata e si rende al suo ritorno: l'attesa in coda non entra mai nel
// timeout né nella latenza. Dopo il posto la riga ricontrolla lo stop. La riga grezza nasce al ritorno della chiamata,
// con l'esito di quel ritorno: in timeout nessun corpo, anche se la risposta arriva dopo.
async function call<T extends { error: string | null }>(
  ctx: RowContext,
  provider: GateProvider,
  f: Finestra,
  giro: number,
  ask: (http: HttpPort) => Promise<T & { ms: number | null }>,
): Promise<{ out: T & { ms: number | null }; esito: Esito; body: unknown } | null> {
  await ctx.slots[provider].take()
  if (ctx.stopped()) {
    ctx.slots[provider].give()
    return null
  }
  const rec = recording(ctx.http[provider])
  const out = await ask(rec.http)
  const esito = classify(out.error)
  const risposta = esito === 'timeout' ? null : rec.seen.risposta
  // Lo stop prima di rendere il posto: la riga che lo prende lo vede già.
  if (esito === 'chiave') ctx.stop(provider, out.error ?? '')
  ctx.slots[provider].give()
  await ctx.grezza({ giro, id: f.id, fornitore: provider, richiesta: rec.seen.richiesta, stato: risposta?.stato ?? null, corpo: risposta?.corpo ?? null, latenza_ms: out.ms, esito, errore: out.error })
  return { out, esito, body: risposta && risposta.stato >= 200 && risposta.stato < 300 ? parseJson(risposta.corpo) : undefined }
}

export async function gateRow(ctx: RowContext, f: Finestra, giro: number): Promise<void> {
  const g = await call(ctx, 'openai', f, giro, async http => {
    const o = await askGate({ http, clock: ctx.clock }, ctx.cfg, f.content, [])
    return { ...o, ms: o.latency_ms }
  })
  // Riga mai partita: nessun tentativo scritto.
  if (g === null) return
  const gate: GateRiga = {
    esito: g.esito,
    errore: g.out.error,
    azione: g.out.action,
    motivo: g.out.reason,
    claims: g.esito === 'valida' ? g.out.durable_claims.length : null,
    latenza_ms: g.out.ms,
    usage: tokens(isObject(g.body) ? g.body.usage : undefined, 'prompt_tokens', 'completion_tokens'),
  }
  let jev: JevRiga | null = null
  if (g.esito === 'valida' && g.out.action === 'retain' && ctx.cfg.retain_jev_enabled) {
    const j = await call(ctx, 'typesafe', f, giro, async http => {
      const o = await askJev({ http, clock: ctx.clock }, ctx.cfg, f.content)
      return { ...o, ms: o.latency_ms }
    })
    if (j === null) jev = NON_PARTITO
    else {
      const body = isObject(j.body) ? j.body : {}
      const probs = j.out.error === null ? j.out.probs : null
      jev = {
        esito: j.esito,
        errore: j.out.error,
        f1: probs ? jevF1(probs) : null,
        probs,
        latenza_ms: j.out.ms,
        model: typeof body.model === 'string' ? body.model : null,
        usage: tokens(body.usage, 'input_tokens', 'output_tokens'),
      }
    }
  }
  await ctx.riga({ giro, id: f.id, meta: f.meta, etichetta: f.etichetta, completa: diProduzione(gate.esito) && (jev === null || diProduzione(jev.esito)), gate, jev })
}
