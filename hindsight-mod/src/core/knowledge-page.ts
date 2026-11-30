import type { ClockPort, HttpPort, SessionPort } from '../ports/ports'
import { bankUrl, resolveBanks } from './banks'
import type { Config } from './config'
import { callHindsight, type HindsightEsito } from './hindsight'

// Knowledge page (spec/knowledge-page-failcheck/spec.md §3–§5): la logica di oggi (MM:36-150) su porte della mod.

const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)\n\n'
// Lo stesso trailer chiude il blocco del recall (spec/recall/spec.md §13).
export const TRAILER = '\n\nUse as consultative context. Verify mutable facts against the repo.'
const SEP = '\n\n'
const MARKER = '\n[...troncato: budget contesto]'

const FIRST_TIMEOUT_MS = 3000
const PAGE_TIMEOUT_MS = 2000
const PAUSE_MS = 1000
const WAIT_MS = 20_000
const MIN_BUDGET_MS = 2000

// ADR 0017: anche dopo /clear e dopo la compattazione; con resume e fork il transcript ha già il blocco.
export const injectsOn = (source: string) => ['startup', 'clear', 'compact'].includes(source)

// Lunghezze, tagli e trim come Python: code point Unicode e gli spazi di str.isspace (JS \s ha anche U+FEFF, non ha
// U+001C–U+001F e U+0085).
export const cp = (s: string) => Array.from(s)
export const PY_SPACE = '[\\t-\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]'
const STRIP = new RegExp(`^${PY_SPACE}+|${PY_SPACE}+$`, 'g')
const RSTRIP = new RegExp(`${PY_SPACE}+$`)
export const strip = (s: string) => s.replace(STRIP, '')
const SPACES = new RegExp(`${PY_SPACE}+`, 'g')
// In Python " ".join(s.split()).
export const squeeze = (s: string) => strip(s).replace(SPACES, ' ')
const rstrip = (s: string) => s.replace(RSTRIP, '')

// Taglio proporzionale del §4, punto 8, alla lettera. Il trailer non si taglia mai: il retain lo usa come ancora.
function block(pieces: string[], maxChars: number) {
  const n = pieces.length
  const budget = maxChars - cp(HEADER).length - cp(TRAILER).length - cp(SEP).length * (n - 1)
  const lens = pieces.map(p => cp(p).length)
  const total = lens.reduce((a, b) => a + b, 0)
  let truncated = false
  if (total > budget) {
    const ratio = (budget - cp(MARKER).length * n) / total
    pieces = pieces.map((p, i) => {
      const len = lens[i] ?? 0
      const target = Math.trunc(len * ratio)
      if (!(target > 0 && target < len)) return p
      let head = cp(p).slice(0, target).join('')
      if (head.includes('\n')) head = head.slice(0, head.lastIndexOf('\n'))
      truncated = true
      return rstrip(head) + MARKER
    })
  }
  return { text: HEADER + pieces.join(SEP) + TRAILER, truncated }
}

// Una pagina nel log: stato HTTP o tipo di errore, caratteri del content, usata oppure il motivo dello scarto.
export type PageLog = {
  id: string
  status?: number
  error?: 'timeout' | 'network' | 'invalid'
  chars: number
  used: boolean
  skipped?: 'status' | 'json' | 'not_object' | 'content'
}

// Pagina valida (§4, punti 5–6): 2xx, oggetto JSON, content stringa non vuota dopo il trim; titolo da name o dall'id.
function page(id: string, r: HindsightEsito): { piece?: string; log: PageLog } {
  if (!r.ok) {
    if (r.kind === 'timeout' || r.kind === 'network' || r.kind === 'invalid') return { log: { id, error: r.kind, chars: 0, used: false } }
    return { log: { id, status: r.status, chars: 0, used: false, skipped: r.kind === 'json' ? 'json' : 'status' } }
  }
  const d = r.data
  if (d === null || typeof d !== 'object' || Array.isArray(d))
    return { log: { id, status: r.status, chars: 0, used: false, skipped: 'not_object' } }
  const { content, name } = d as { content?: unknown; name?: unknown }
  const text = typeof content === 'string' ? strip(content) : ''
  if (text === '') return { log: { id, status: r.status, chars: 0, used: false, skipped: 'content' } }
  const title = typeof name === 'string' ? name : id
  return { piece: `### ${title}\n\n${text}`, log: { id, status: r.status, chars: cp(text).length, used: true } }
}

// Pronto: il server ha risposto con uno stato sotto 500, anche 404 o 422 (§4, punto 3). Un nome non valido non parte
// mai (ICH-555): aspettare non lo cambia, quindi la sonda smette come con una risposta.
const ready = (r: HindsightEsito) => r.ok || r.kind === 'invalid' || ((r.kind === 'http' || r.kind === 'json') && (r.status ?? 500) < 500)

export type Outcome = 'injected' | 'would_inject' | 'no_target' | 'not_ready' | 'empty'
export type KnowledgePageEvent = {
  mode: Config['knowledge_page_mode']
  source: string
  bank: string | null
  ids: string[]
  outcome: Outcome
  reason?: 'timeout' | 'budget'
  attempts: number
  wait_ms: number
  pages: PageLog[]
  chars: number
  truncated: boolean
  ms: number
  text: string
}

export type KnowledgePagePorts = { http: HttpPort; clock: ClockPort; session: SessionPort }

// Il blocco da aggiungere ad additionalContext (solo con live) e l'evento knowledge_page del log (§5).
// null quando la funzione non lavora: flag off, oppure resume e fork. remainingMs legge next.budget.remainingMs.
export async function knowledgePage(
  { http, clock, session }: KnowledgePagePorts,
  cfg: Config,
  source: string,
  remainingMs: () => number,
): Promise<{ text: string | null; event: KnowledgePageEvent } | null> {
  const mode = cfg.knowledge_page_mode
  if (mode === 'off' || !injectsOn(source)) return null
  const t0 = await clock.now()
  const ev: KnowledgePageEvent = {
    mode, source, bank: null, ids: [], outcome: 'no_target', attempts: 0, wait_ms: 0, pages: [], chars: 0, truncated: false, ms: 0, text: '',
  }
  const done = async (text: string | null) => ({ text, event: { ...ev, ms: (await clock.now()) - t0 } })

  // Bersaglio (§4, punti 1–2): solo il core definisce knowledge page; id nell'ordine, senza vuoti né doppioni.
  const ids = [...new Set(cfg.mental_models_inject_ids.filter(id => strip(id) !== ''))]
  if (ids.length === 0) return done(null)
  // Gli id nel log anche senza bersaglio: no_target per il bank si distingue da no_target per la lista vuota.
  ev.ids = ids
  const banks = await resolveBanks({ ...cfg, recall_banks: cfg.mental_model_inject_banks }, session)
  if (!banks.recall_banks.includes(cfg.core_bank)) return done(null)
  ev.bank = cfg.core_bank
  const base = bankUrl(cfg.api_base, cfg.core_bank)
  const get = (id: string, timeoutMs: number) =>
    callHindsight(http, clock, { bankUrl: base, method: 'get', path: '/mental-models/{mental_model_id}', params: { mental_model_id: id }, query: { detail: 'content' }, timeoutMs })

  // Attesa del server (§4, punto 3, e guardia del budget del §3): la prima pagina fa da sonda.
  const first = ids[0] as string
  // La sonda si ripete finché il server non è pronto: l'esito pronto vale come prima pagina, l'ultimo non pronto
  // dice nel log perché la mod si è fermata (stato 5xx, rete o scadenza).
  let probe: HindsightEsito
  const w0 = await clock.now()
  for (;;) {
    ev.attempts++
    probe = await get(first, FIRST_TIMEOUT_MS)
    if (ready(probe)) break
    if ((await clock.now()) - w0 >= WAIT_MS) {
      ev.reason = 'timeout'
      break
    }
    // Il tempo proprio dell'hook scende durante una pausa da sola: sotto 2 s la mod smette e non inietta niente.
    if (remainingMs() < MIN_BUDGET_MS) {
      ev.reason = 'budget'
      break
    }
    await clock.sleep(PAUSE_MS)
  }
  ev.wait_ms = (await clock.now()) - w0
  if (ev.reason) {
    ev.pages = [page(first, probe).log]
    ev.outcome = 'not_ready'
    return done(null)
  }

  // Altre pagine (§4, punto 4): una GET ciascuna, in parallelo, senza nuovi tentativi.
  const rest = await Promise.all(ids.slice(1).map(id => get(id, PAGE_TIMEOUT_MS)))
  const pages = [probe, ...rest].map((r, i) => page(ids[i] as string, r))
  ev.pages = pages.map(p => p.log)
  const pieces = pages.flatMap(p => (p.piece === undefined ? [] : [p.piece]))
  if (pieces.length === 0) {
    ev.outcome = 'empty'
    return done(null)
  }
  const b = block(pieces, cfg.mental_models_inject_max_chars)
  ev.outcome = mode === 'live' ? 'injected' : 'would_inject'
  ev.chars = cp(b.text).length
  ev.truncated = b.truncated
  ev.text = b.text
  return done(mode === 'live' ? b.text : null)
}
