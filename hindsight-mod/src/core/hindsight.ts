import type { ClockPort, HttpPort } from '../ports/ports'
import { encodeBank } from './banks'
import { dotSegment } from './config'
import type { paths } from './hindsight-api-1.3.0'
import { fetchWithin } from './http'

// Client Hindsight (spec/fondamenta/spec.md §8): tipi solo dal contratto 1.3.0 generato, nessuna autenticazione.

type Bank = '/v1/default/banks/{bank_id}'
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

// Percorsi del contratto sotto il bank, senza il prefisso: il prefisso sta nell'URL del bank già risolto (§7).
export type BankPath = { [K in keyof paths]: K extends `${Bank}${infer R}` ? R : never }[keyof paths]
type Item<P extends BankPath> = `${Bank}${P}` extends keyof paths ? paths[`${Bank}${P}`] : never
export type MethodOf<P extends BankPath> = { [M in Method]: [Item<P>[M]] extends [undefined] ? never : M }[Method]
type Op<P extends BankPath, M extends MethodOf<P>> = NonNullable<Item<P>[M]>
// Distributiva su R: un requestBody?: never resta never, non unknown.
type JsonOf<R> = R extends { content: { 'application/json': infer B } } ? B : never
export type BodyOf<P extends BankPath, M extends MethodOf<P>> = Op<P, M> extends { requestBody?: infer R } ? JsonOf<R> : never
// Parametri di percorso oltre a bank_id, che sta già nell'URL del bank; query del contratto.
type ParamsOf<P extends BankPath, M extends MethodOf<P>> = Op<P, M> extends { parameters: { path: infer X } } ? Omit<X, 'bank_id'> : never
type QueryOf<P extends BankPath, M extends MethodOf<P>> = Op<P, M> extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never
type QueryRule<P extends BankPath, M extends MethodOf<P>> = Op<P, M> extends { parameters: { query: infer Q } }
  ? { query: Q }
  : [QueryOf<P, M>] extends [never] ? { query?: undefined } : { query?: QueryOf<P, M> }

// Il body segue il contratto: obbligatorio con requestBody, facoltativo con requestBody?, vietato senza.
// I parametri di percorso sono obbligatori se il percorso ne ha, vietati altrimenti; la query segue il contratto.
// Distributiva su P e su M: con un percorso o un metodo di tipo unione ognuno porta la sua regola.
export type HindsightCall<P extends BankPath, M extends MethodOf<P>> = P extends unknown ? (M extends MethodOf<P> ? Call<P, M> : never) : never
type Call<P extends BankPath, M extends MethodOf<P>> = {
  bankUrl: string
  method: M
  path: P
  timeoutMs: number
} & ([keyof ParamsOf<P, M>] extends [never] ? { params?: undefined } : { params: ParamsOf<P, M> })
  & QueryRule<P, M>
  & ([BodyOf<P, M>] extends [never]
  ? { body?: undefined }
  : Op<P, M> extends { requestBody: unknown }
    ? { body: BodyOf<P, M> }
    : { body?: BodyOf<P, M> })

// Il corpo 2xx resta unknown: può uscire dal contratto (ADR 0018), e ogni area lo controlla.
export type HindsightEsito =
  | { ok: true; status: number; data: unknown; ms: number }
  | { ok: false; kind: 'timeout' | 'network' | 'http' | 'json' | 'invalid'; status?: number; text?: string; ms: number }

export async function callHindsight<P extends BankPath, M extends MethodOf<P>>(
  http: HttpPort,
  clock: ClockPort,
  call: HindsightCall<P, M>,
): Promise<HindsightEsito> {
  const init =
    call.body === undefined
      ? { method: call.method.toUpperCase() }
      : {
          method: call.method.toUpperCase(),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(call.body),
        }
  // Parametri e query con la codifica dei nomi dei bank (§7); un valore null o assente della query non parte, una lista
  // parte come chiave ripetuta (la forma che il server legge come lista).
  // Qui bastano le forme a runtime: i tipi del contratto li ha già controllati la firma.
  const { params = {}, query = {} } = call as { params?: Readonly<Record<string, unknown>>; query?: Readonly<Record<string, unknown>> }
  // Un segmento . o .. sparisce nel parser URL e la richiesta va a un altro indirizzo: qualunque sia la fonte del nome,
  // nessuna richiesta (ADR 0029, ICH-555). encodeBank lascia il punto com'è, quindi basta il valore prima della codifica.
  let invalid = dotSegment(call.bankUrl.slice(call.bankUrl.lastIndexOf('/') + 1))
  const path = call.path.replace(/\{(\w+)\}/g, (_m, k: string) => {
    const v = String(params[k])
    invalid ||= dotSegment(v)
    return encodeBank(v)
  })
  if (invalid) return { ok: false, kind: 'invalid', ms: 0 }
  const search = Object.entries(query)
    .flatMap(([k, v]) => (Array.isArray(v) ? v : [v]).filter(x => x !== undefined && x !== null).map(x => `${encodeBank(k)}=${encodeBank(String(x))}`))
    .join('&')
  const r = await fetchWithin(http, clock, `${call.bankUrl}${path}${search ? `?${search}` : ''}`, init, call.timeoutMs)
  if (!r.ok) return r
  try {
    return { ok: true, status: r.status, data: JSON.parse(r.text), ms: r.ms }
  } catch {
    return { ok: false, kind: 'json', status: r.status, text: r.text, ms: r.ms }
  }
}
