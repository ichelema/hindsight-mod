// Redazione dei segreti (spec/fondamenta/spec.md §11, ADR 0013): pattern del legacy copiati alla lettera.
// Un pattern trova sempre almeno 12 caratteri e il segnaposto ne ha 10: redact non allunga mai un testo.

const PLACEHOLDER = '[REDACTED]'

const S1 = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
const S2 = /\bAuthorization\s*:\s*(?:Bearer|Basic)\s+\S+/i
const S3 = /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|pwd)\s*[:=]\s*['"]?\S{8,}/i
const S4 = /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/
const S5 = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/

const W6 = /(?:api[_-]?key|(?<!: cache)(?<!duplicate primary)[_-]key|secret|passw(?:or)?d|(?<!unexpected )token)["']?\s*[:=]\s*["']?[^\s"']{12,}/i
const W7 = /[A-Za-z0-9_-](?:secret|passw(?:or)?d|token)["']?\s*[:=]\s*["']?[^\s"']{8,}/i
const W8 = /:\/\/[^\s/:@]*:[^\s/@]+@/
const W9 = /-passw(?:or)?d(?:\s+|=)\S/i
const W10 = /\bsk-[A-Za-z0-9_-]{20,}/
const W11 = /^(?=[A-Za-z0-9+/]*[G-Zg-z+/])[A-Za-z0-9+/]{40,}={0,2}$/

// Insieme largo (OUTCOME_SECRET_PATTERNS): S1–S5 più W6–W11.
const OUTCOME = [S1, S2, S3, S4, S5, W6, W7, W8, W9, W10, W11]

// Per S1 il tratto va dalla riga BEGIN alla riga END compresa, o alla fine del testo (D4, ADR 0013).
// S1 va per primo: S3 o S2 potrebbero consumare la riga BEGIN e lasciare il corpo della chiave in chiaro.
const PEM = new RegExp(`${S1.source}[\\s\\S]*?(?:-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|$)`, 'g')
const withG = (re: RegExp) => new RegExp(re.source, `${re.flags}g`)
const S2g = withG(S2)
const S3g = withG(S3)
const S4g = withG(S4)
const S5y = new RegExp(S5.source, 'y')
const JWT_START = /\beyJ/g
const JWT_RUN = /[A-Za-z0-9_-]*/y
const SPACE = /\s/

// Una sostituzione di S3 può dare il valore a una chiave a sinistra (`pwd: pwd: abcdefgh` → `pwd: [REDACTED]`):
// con una passata per anello una catena lunga costa il quadrato della lunghezza (ICH-526). Dopo la prima passata
// solo S3 trova tratti nuovi, e solo con un valore che arriva a un segnaposto appena scritto da S3. Un tratto di S3
// finisce prima di uno spazio, quindi due catene non si toccano: ogni segnaposto si allarga a sinistra finché una
// chiave lo raggiunge, con lo stesso esito delle passate ripetute.
function s3(text: string): string {
  const spans: [number, number][] = []
  let shrink = 0
  const t = text.replace(S3g, (m: string, at: number) => {
    spans.push([at - shrink, at - shrink + PLACEHOLDER.length])
    shrink += m.length - PLACEHOLDER.length
    return PLACEHOLDER
  })
  let lo = 0
  for (const span of spans) {
    for (let key: number; (key = keyBefore(t, span[0], lo)) >= 0; ) span[0] = key
    lo = span[1]
  }
  let out = ''
  let at = 0
  for (const [start, end] of spans) {
    out += t.slice(at, start) + PLACEHOLDER
    at = end
  }
  return out + t.slice(at)
}

// Inizio del tratto di S3 che finisce con un segnaposto messo in `end`, o -1. Una chiave che lo raggiunge sta al
// massimo tre gruppi di non-spazi più a sinistra: chiave, `\s*`, `[:=]`, `\s*`, virgoletta e valore senza spazi.
function keyBefore(t: string, end: number, lo: number): number {
  let i = end
  for (let k = 0; k < 5; k++) while (i > lo && SPACE.test(t.charAt(i - 1)) === (k % 2 === 1)) i--
  const from = i > 0 ? i - 1 : 0 // un carattere in più per il \b
  const s = t.slice(from, end) + PLACEHOLDER
  S3g.lastIndex = i - from
  for (let m; (m = S3g.exec(s)); ) if (m.index + m[0].length === s.length) return from + m.index
  return -1
}

// Con `replace` S5 è quadratico su `eyJ-eyJ-…`: da ogni `eyJ` legge tutto il gruppo di [A-Za-z0-9_-] prima di
// fallire. La prima parte di S5 non contiene il punto e finisce dove finisce il gruppo, quindi gli `eyJ` dello stesso
// gruppo hanno le stesse parti dopo il punto: se il primo fallisce falliscono tutti, e si salta alla fine del gruppo.
function s5(text: string): string {
  let out = ''
  let at = 0
  JWT_START.lastIndex = 0
  for (let m; (m = JWT_START.exec(text)); ) {
    S5y.lastIndex = m.index
    if (S5y.test(text)) {
      out += text.slice(at, m.index) + PLACEHOLDER
      at = JWT_START.lastIndex = S5y.lastIndex
    } else {
      JWT_RUN.lastIndex = m.index
      JWT_RUN.test(text)
      JWT_START.lastIndex = JWT_RUN.lastIndex
    }
  }
  return out + text.slice(at)
}

const pass = (text: string) => s5(s3(text.replace(PEM, PLACEHOLDER).replace(S2g, PLACEHOLDER)).replace(S4g, PLACEHOLDER))

// Il ciclo resta come rete: le passate si ripetono finché il testo non cambia, quindi redact è idempotente.
// Ogni sostituzione accorcia il testo, quindi il ciclo finisce.
export function redact(text: string): string {
  for (;;) {
    const next = pass(text)
    if (next === text) return text
    text = next
  }
}

// Semantica di re.search del legacy: vero se un pattern dell'insieme largo trova qualcosa in un punto qualsiasi della riga.
// Il `$` di Python vale anche prima di un `\n` finale: senza quel `\n` W11 dà lo stesso esito, gli altri pattern non cambiano.
export const hasOutcomeSecret = (line: string): boolean => {
  const text = line.endsWith('\n') ? line.slice(0, -1) : line
  return OUTCOME.some(re => re.test(text))
}
