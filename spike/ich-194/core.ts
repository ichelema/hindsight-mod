// ICH-194: richieste e risposte del benchmark, scritte da LEGACY.md, testi.ts e test/vettori-legacy.json
// (clean room: niente Python). Solo funzioni pure; la mod fa le chiamate, bench.ts le usa.
import * as T from './testi'

export const HAIKU = 'claude-haiku-5-5'
export const HAIKU_EFFORT = 'low'
// Tetto alto: una risposta tagliata conterebbe come non valida per un limite nostro, non del modello.
export const HAIKU_MAX_TOKENS = 4096

// spec/spec.md §5.2: l'addendum di Haiku va subito dopo questa frase della regola 3 (una sola occorrenza).
export const ANCORA_REGOLA_3 = 'choose "skip" with reason "duplicate" instead of "uncertain".'
export const ADDENDUM_HAIKU =
  ' Unfinished work is NOT uncertain: a bug whose cause is still unknown, a fix not yet tested, an investigation still running or a plan awaiting approval is action "skip" with reason "intermediate_attempt". "uncertain" applies only when the window already states a concrete conclusion (e.g. "the cause is X") that only lacks confirmation.'

function conAddendum(prompt: string): string {
  const i = prompt.indexOf(ANCORA_REGOLA_3)
  if (i < 0 || prompt.indexOf(ANCORA_REGOLA_3, i + 1) >= 0) throw new Error('frase della regola 3 assente o ripetuta')
  const fine = i + ANCORA_REGOLA_3.length
  return prompt.slice(0, fine) + ADDENDUM_HAIKU + prompt.slice(fine)
}

// $.model.complete non accetta uno schema JSON (ADR 0014): lo schema va nel testo.
export const istruzioneSchema = (schema: object) =>
  '\n\nReply with one JSON object and nothing else: no text before or after it, no code fences. ' +
  'The object must match this JSON Schema exactly: every listed property present, in the order listed, ' +
  'no other properties, values within the enums.\n' +
  JSON.stringify(schema)

export const GATE_SYSTEM_HAIKU = conAddendum(T.GATE_PROMPT) + istruzioneSchema(T.GATE_SCHEMA)
export const FILTRO_SYSTEM_HAIKU = T.FILTER_PROMPT + istruzioneSchema(T.FILTER_SCHEMA)

// Python taglia e conta per code point; le stringhe JS contano unità UTF-16.
const codePoint = (s: string) => Array.from(s)
export const coda = (s: string, n: number) => (codePoint(s).length > n ? codePoint(s).slice(-n).join('') : s)
export const testa = (s: string, n: number) => (codePoint(s).length > n ? codePoint(s).slice(0, n).join('') : s)

const corpoOpenAI = (model: string, system: string, user: string, name: string, schema: object) => ({
  model,
  messages: [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ],
  response_format: { type: 'json_schema', json_schema: { name, schema, strict: T.OPENAI_STRICT } },
})

export type Http = {
  url: string
  headers: Record<string, string>
  body: string
  chiave: 'openai' | 'typesafe' | 'anthropic'
  header_chiave: 'Authorization' | 'x-api-key'
  prefisso_chiave: 'Bearer ' | ''
}
const http = (url: string, chiave: 'openai' | 'typesafe', corpo: object): Http => ({
  url, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), chiave,
  header_chiave: 'Authorization', prefisso_chiave: 'Bearer ',
})

export type RichiestaModello = {
  model: string
  system: string
  prompt: string
  effort: typeof HAIKU_EFFORT
  maxTokens: number
  timeoutMs: number
}

// Gate --------------------------------------------------------------------------------------------

// La sostituzione con una funzione evita che `$&` o `$1` nella finestra diventino pattern di replace.
export const messaggioGate = (finestra: string) =>
  T.GATE_USER_TEMPLATE_NO_MEMORIES.replace('{window}', () => coda(finestra, T.WINDOW_MAX_CHARS))

export const corpoGateLuna = (finestra: string) =>
  corpoOpenAI(T.GATE_MODEL, T.GATE_PROMPT, messaggioGate(finestra), T.GATE_SCHEMA_NAME, T.GATE_SCHEMA)
export const httpGateLuna = (finestra: string) => http(T.OPENAI_URL, 'openai', corpoGateLuna(finestra))
export const richiestaGateHaiku = (finestra: string): RichiestaModello => ({
  model: HAIKU, system: GATE_SYSTEM_HAIKU, prompt: messaggioGate(finestra), effort: HAIKU_EFFORT,
  maxTokens: HAIKU_MAX_TOKENS, timeoutMs: T.GATE_TIMEOUT_S * 1000,
})

export type Azione = 'retain' | 'skip' | 'uncertain'
export type EsitoGate = {
  action: Azione
  reason: string
  preview: string
  context: string
  durable_claims: string[]
  covered_by: number[]
  duplicate_of: number[]
  contradicted: number[]
  contradiction_reason: string
  error: string | null
}

export const erroreGate = (error: string): EsitoGate => ({
  action: 'skip', reason: 'gate_error', preview: '', context: '', durable_claims: [], covered_by: [],
  duplicate_of: [], contradicted: [], contradiction_reason: '', error,
})

const REASONS = new Set(Object.values(T.GATE_REASONS_BY_ACTION).flat())
const compatta = (s: string) => s.split(/\s+/).filter(Boolean).join(' ')
const oggetto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function indici(x: unknown, n: number, nome: string): number[] {
  if (!Array.isArray(x) || x.some(i => typeof i !== 'number' || !Number.isInteger(i))) throw new Error(`${nome} non valido`)
  if (new Set(x).size !== x.length || x.some(i => i < 0 || i >= n)) throw new Error(`indici ${nome} fuori range o duplicati`)
  return x as number[]
}

// Validazione e verdetto del gate (LEGACY.md «Validazione e verdetto»): ogni violazione → skip gate_error.
export function valutaGate(contenuto: string, nCandidati = 0): EsitoGate {
  try {
    const d: unknown = JSON.parse(contenuto)
    if (!oggetto(d)) throw new Error('risposta non oggetto')
    const { action, reason, preview, context } = d
    if (typeof action !== 'string' || !(T.GATE_ACTIONS as string[]).includes(action)) throw new Error('action non valida')
    if (typeof reason !== 'string' || !REASONS.has(reason)) throw new Error('reason non valida')
    if (typeof preview !== 'string') throw new Error('preview non valida')
    if (typeof context !== 'string') throw new Error('context non valido')
    if (action === 'retain' && !preview.trim()) throw new Error('preview vuota su action retain')
    const claims = d.durable_claims
    if (!Array.isArray(claims) || claims.some(c => typeof c !== 'string')) throw new Error('durable_claims non valide')
    const covered_by = indici(d.covered_by, nCandidati, 'covered_by')
    let contradicted = 'contradicted' in d ? indici(d.contradicted, nCandidati, 'contradicted') : []
    const motivo = 'contradiction_reason' in d ? d.contradiction_reason : ''
    if (typeof motivo !== 'string') throw new Error('contradiction_reason non valida')
    const contradiction_reason = compatta(motivo)
    contradicted = contradiction_reason ? contradicted.filter(i => !covered_by.includes(i)) : []
    let r = reason
    let duplicate_of: number[] = []
    if (action === 'skip' && covered_by.length) {
      r = 'duplicate'
      duplicate_of = covered_by
    } else if (action === 'skip' && reason === 'duplicate') r = 'no_durable_knowledge'
    return {
      action: action as Azione, reason: r, preview: preview.trim(), context: context.trim(),
      durable_claims: (claims as string[]).map(compatta).filter(Boolean), covered_by, duplicate_of,
      contradicted, contradiction_reason, error: null,
    }
  } catch (err) {
    return erroreGate(err instanceof Error ? err.message : String(err))
  }
}

// Esito HTTP di OpenAI → contenuto del messaggio, oppure l'errore tecnico.
export function contenutoOpenAI(status: number, text: string): { contenuto: string } | { errore: string } {
  if (status < 200 || status >= 300) return { errore: `http_${status}` }
  try {
    const c = (JSON.parse(text) as { choices?: { message?: { content?: unknown } }[] }).choices?.[0]?.message?.content
    return typeof c === 'string' ? { contenuto: c } : { errore: 'risposta_senza_contenuto' }
  } catch {
    return { errore: 'risposta_non_json' }
  }
}

// Haiku senza schema strict: si toglie al massimo un recinto ```json … ``` intorno all'oggetto.
export function senzaRecinto(testo: string): { testo: string; recinto: boolean } {
  const m = /^\s*```(?:json)?\s*\n([\s\S]*?)\n?```\s*$/.exec(testo)
  return m ? { testo: m[1]!, recinto: true } : { testo, recinto: false }
}

// Variante fuori dal vincolo di ICH-194, chiesta dall'utente il 2026-10-23: Haiku con l'API Anthropic e
// lo schema nativo (output_config.format). Stesso system e stesso messaggio della variante in abbonamento,
// così cambia solo l'applicazione dello schema. L'API rifiuta maxItems (errore 400): si toglie dallo
// schema inviato e si controlla nella risposta con erroreSchema, come fanno gli SDK.
export const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
export function schemaPerAnthropic(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(schemaPerAnthropic)
  if (!oggetto(schema)) return schema
  return Object.fromEntries(Object.entries(schema).filter(([k]) => k !== 'maxItems').map(([k, v]) => [k, k === 'enum' ? v : schemaPerAnthropic(v)]))
}
const httpAnthropic = (system: string, user: string, schema: object): Http => ({
  url: ANTHROPIC_URL,
  headers: { 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01' },
  body: JSON.stringify({
    model: HAIKU, max_tokens: HAIKU_MAX_TOKENS, system, messages: [{ role: 'user', content: user }],
    output_config: { effort: HAIKU_EFFORT, format: { type: 'json_schema', schema: schemaPerAnthropic(schema) } },
  }),
  chiave: 'anthropic', header_chiave: 'x-api-key', prefisso_chiave: '',
})
export const httpGateHaikuApi = (finestra: string) => httpAnthropic(GATE_SYSTEM_HAIKU, messaggioGate(finestra), T.GATE_SCHEMA)
export const httpFiltroHaikuApi = (user: string) => httpAnthropic(FILTRO_SYSTEM_HAIKU, user, T.FILTER_SCHEMA)

// Esito HTTP dell'API Anthropic → testo del blocco text, oppure l'errore tecnico. Una risposta tagliata
// da max_tokens resta testo e cade nella validazione come non valida.
export function contenutoAnthropic(status: number, text: string): { contenuto: string; out?: number } | { errore: string } {
  if (status < 200 || status >= 300) return { errore: `http_${status}` }
  try {
    const d = JSON.parse(text) as { stop_reason?: string; content?: { type?: string; text?: unknown }[]; usage?: { output_tokens?: number } }
    if (d.stop_reason === 'refusal') return { errore: 'rifiuto' }
    const t = d.content?.find(b => b.type === 'text')?.text
    return typeof t === 'string' ? { contenuto: t, out: d.usage?.output_tokens } : { errore: 'risposta_senza_testo' }
  } catch {
    return { errore: 'risposta_non_json' }
  }
}

// Per Haiku lo schema strict non lo applica il fornitore: lo controlla la mod (ADR 0014). Copre solo le
// parole chiave che usano GATE_SCHEMA e FILTER_SCHEMA. Restituisce il primo errore, o null.
type Schema = {
  type?: string
  properties?: Record<string, Schema>
  required?: string[]
  additionalProperties?: boolean
  items?: Schema
  maxItems?: number
  enum?: unknown[]
}
export function erroreSchema(v: unknown, s: Schema, via = '$'): string | null {
  if (s.enum && !s.enum.includes(v)) return `${via}: fuori enum`
  if (s.type === 'object') {
    if (!oggetto(v)) return `${via}: non oggetto`
    // Object.hasOwn: un campo come `constructor` non deve passare perché sta nel prototipo.
    for (const k of s.required ?? []) if (!Object.hasOwn(v, k)) return `${via}.${k}: mancante`
    if (s.additionalProperties === false) for (const k of Object.keys(v)) if (!Object.hasOwn(s.properties ?? {}, k)) return `${via}.${k}: non ammesso`
    for (const [k, p] of Object.entries(s.properties ?? {})) {
      const e = Object.hasOwn(v, k) ? erroreSchema(v[k], p, `${via}.${k}`) : null
      if (e) return e
    }
  } else if (s.type === 'array') {
    if (!Array.isArray(v)) return `${via}: non array`
    if (s.maxItems !== undefined && v.length > s.maxItems) return `${via}: più di ${s.maxItems} elementi`
    for (const [i, x] of v.entries()) {
      const e = s.items ? erroreSchema(x, s.items, `${via}[${i}]`) : null
      if (e) return e
    }
  } else if (s.type === 'string' && typeof v !== 'string') return `${via}: non stringa`
  else if (s.type === 'integer' && !Number.isInteger(v)) return `${via}: non intero`
  return null
}

const nelloSchema = (testo: string, schema: object): string | null => {
  try {
    return erroreSchema(JSON.parse(testo), schema as Schema)
  } catch {
    return 'risposta non JSON'
  }
}

// Gate di Haiku: prima lo schema scritto nel prompt, poi le regole del legacy.
export function valutaGateHaiku(testo: string): EsitoGate {
  const e = nelloSchema(testo, T.GATE_SCHEMA)
  return e ? erroreGate(`schema: ${e}`) : valutaGate(testo)
}

// Jev ---------------------------------------------------------------------------------------------

export const corpoJev = (finestra: string) => ({
  model: T.JEV_MODEL,
  state: { about: T.JEV_STATE_NOTE, window: finestra },
  questions: Object.fromEntries(
    Object.entries(T.JEV_QUESTIONS).map(([k, q]) => [k, { type: T.JEV_QUESTION_TYPE, instructions: q }]),
  ),
})
export const httpJev = (finestra: string) => http(T.JEV_URL, 'typesafe', corpoJev(finestra))

export type Probabilita = Record<keyof typeof T.JEV_QUESTIONS, number>
// Stesso ordine delle operazioni del legacy, per avere gli stessi double.
export const f1 = (p: Probabilita) =>
  Math.max(p.root_cause_or_workaround, p.discarded_approach, p.environment_constraint) * (1 - p.ephemeral) * (1 - p.repo_recoverable)

export function valutaJev(status: number, text: string): { f1: number; probs: Probabilita } | { errore: string } {
  if (status < 200 || status >= 300) return { errore: `http_${status}` }
  let d: unknown
  try {
    d = JSON.parse(text)
  } catch {
    return { errore: 'risposta_non_json' }
  }
  if (!oggetto(d)) return { errore: 'risposta_non_oggetto' }
  const answers = d.answers || {}
  if (!oggetto(answers)) return { errore: 'answers_non_valide' }
  const probs: Record<string, number> = {}
  for (const k of Object.keys(T.JEV_QUESTIONS)) {
    const a = answers[k] || {}
    const p = oggetto(a) ? a.noul : undefined
    if (typeof p !== 'number' || !(p >= 0 && p <= 1)) return { errore: `jev_non_valida_${k}` }
    probs[k] = p
  }
  return { f1: f1(probs as Probabilita), probs: probs as Probabilita }
}

// Filtro del recall -------------------------------------------------------------------------------

export type Risultato = { id?: string; type?: string | null; text?: string | null; scores?: { reranker?: unknown } | null }
export type Classificazione = { confidence: 'high' | 'medium' | 'low'; reason: string }

const reranker = (r: Risultato) => {
  const s = r.scores?.reranker
  return typeof s === 'number' && Number.isFinite(s) ? s : null
}

// Taglio ai primi 3 (un bank), solo oggetti; bypass con reranker >= 0.8; gli indici sono le posizioni
// nella lista tagliata, con i buchi dei bypass.
export function preparaFiltro(prompt: string, risultati: unknown[], max = T.RECALL_MAX_RESULTS) {
  const validi = risultati.slice(0, max).filter(oggetto) as Risultato[]
  const bypass: number[] = []
  const candidati: number[] = []
  validi.forEach((r, i) => {
    const s = reranker(r)
    ;(s !== null && s >= T.FILTER_BYPASS_THRESHOLD ? bypass : candidati).push(i)
  })
  const righe = candidati.map(i => `[${i}] (${validi[i]!.type || '?'}) ${testa(String(validi[i]!.text ?? ''), T.FILTER_MEMORY_TEXT_MAX_CHARS)}`)
  const user = `## Prompt corrente\n${testa(prompt, T.FILTER_PROMPT_MAX_CHARS)}\n\n## Memorie da classificare\n${righe.join('\n')}`
  return {
    validi, bypass, candidati, user,
    corpo: candidati.length ? corpoOpenAI(T.FILTER_MODEL, T.FILTER_PROMPT, user, T.FILTER_SCHEMA_NAME, T.FILTER_SCHEMA) : null,
  }
}
export const promptDelRecall = (prompt: string) => testa(prompt.trim(), T.RECALL_MAX_PROMPT_CHARS)
export const httpFiltroLuna = (corpo: object) => http(T.OPENAI_URL, 'openai', corpo)
export const richiestaFiltroHaiku = (user: string): RichiestaModello => ({
  model: HAIKU, system: FILTRO_SYSTEM_HAIKU, prompt: user, effort: HAIKU_EFFORT, maxTokens: HAIKU_MAX_TOKENS,
  timeoutMs: T.FILTER_TIMEOUT_S * 1000,
})

const CONFIDENZE = new Set(['high', 'medium', 'low'])
const MOTIVI_FILTRO = new Set(
  (T.FILTER_SCHEMA as { properties: { classifications: { items: { properties: { reason: { enum: string[] } } } } } })
    .properties.classifications.items.properties.reason.enum,
)

// Validazione del filtro: ogni violazione è un errore, che il legacy tratta come fail-open.
export function valutaFiltro(contenuto: string, attesi: number[]): Map<number, Classificazione> | { errore: string } {
  let d: unknown
  try {
    d = JSON.parse(contenuto)
  } catch {
    return { errore: 'risposta_non_json' }
  }
  const lista = oggetto(d) ? d.classifications : undefined
  if (!Array.isArray(lista)) return { errore: 'classifications_non_lista' }
  if (lista.length !== attesi.length || !lista.every(oggetto)) return { errore: 'numero_non_valido' }
  const out = new Map<number, Classificazione>()
  for (const c of lista as Record<string, unknown>[]) {
    if (typeof c.index !== 'number' || !attesi.includes(c.index) || out.has(c.index)) return { errore: 'indici_non_validi' }
    if (typeof c.confidence !== 'string' || !CONFIDENZE.has(c.confidence)) return { errore: 'confidence_non_valida' }
    if (typeof c.reason !== 'string' || !MOTIVI_FILTRO.has(c.reason)) return { errore: 'reason_non_valida' }
    out.set(c.index, { confidence: c.confidence as Classificazione['confidence'], reason: c.reason })
  }
  return out
}

// Filtro di Haiku: prima lo schema scritto nel prompt, poi le regole del legacy.
export function valutaFiltroHaiku(contenuto: string, attesi: number[]): Map<number, Classificazione> | { errore: string } {
  const e = nelloSchema(contenuto, T.FILTER_SCHEMA)
  return e ? { errore: `schema: ${e}` } : valutaFiltro(contenuto, attesi)
}

// Pertinenza delle domande gold (LEGACY.md): regex sul testo abbassato, almeno max(1, min_hits) pattern.
export function pertinente(testo: string | null | undefined, pattern: string[], min_hits = 1): boolean {
  const low = (testo ?? '').toLowerCase()
  return pattern.filter(p => new RegExp(p.toLowerCase()).test(low)).length >= Math.max(1, min_hits)
}
