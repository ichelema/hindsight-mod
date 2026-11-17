import type { ClockPort, HttpPort } from '../ports/ports'
import type { paths } from './hindsight-api-1.2.1'
import { fetchWithin } from './http'

// Client Hindsight (spec/fondamenta/spec.md §8): tipi solo dal contratto 1.2.1 generato, nessuna autenticazione.

type Bank = '/v1/default/banks/{bank_id}'
type Method = 'get' | 'post' | 'put' | 'patch' | 'delete'

// Percorsi del contratto sotto il bank, senza il prefisso: il prefisso sta nell'URL del bank già risolto (§7).
// ponytail: niente parametri di percorso né query, quindi i percorsi con {…} non compilano; li aggiunge la prima area che li usa (ICH-242, ICH-243).
export type BankPath = {
  [K in keyof paths]: K extends `${Bank}${infer R}` ? (R extends `${string}{${string}` ? never : R) : never
}[keyof paths]
type Item<P extends BankPath> = `${Bank}${P}` extends keyof paths ? paths[`${Bank}${P}`] : never
export type MethodOf<P extends BankPath> = { [M in Method]: [Item<P>[M]] extends [undefined] ? never : M }[Method]
export type BodyOf<P extends BankPath, M extends MethodOf<P>> =
  NonNullable<Item<P>[M]> extends { requestBody: { content: { 'application/json': infer B } } } ? B : never

// Il body è obbligatorio dove il contratto ha requestBody, vietato altrove.
export type HindsightCall<P extends BankPath, M extends MethodOf<P>> = {
  bankUrl: string
  method: M
  path: P
  timeoutMs: number
} & ([BodyOf<P, M>] extends [never] ? { body?: undefined } : { body: BodyOf<P, M> })

// Il corpo 2xx resta unknown: può uscire dal contratto (ADR 0018), e ogni area lo controlla.
export type HindsightEsito =
  | { ok: true; status: number; data: unknown; ms: number }
  | { ok: false; kind: 'timeout' | 'network' | 'http' | 'json'; status?: number; text?: string; ms: number }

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
  const r = await fetchWithin(http, clock, `${call.bankUrl}${call.path}`, init, call.timeoutMs)
  if (!r.ok) return r
  try {
    return { ok: true, status: r.status, data: JSON.parse(r.text), ms: r.ms }
  } catch {
    return { ok: false, kind: 'json', status: r.status, text: r.text, ms: r.ms }
  }
}
