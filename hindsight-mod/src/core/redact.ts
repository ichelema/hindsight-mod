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
const REDACT = [
  new RegExp(`${S1.source}[\\s\\S]*?(?:-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|$)`, 'g'),
  ...[S2, S3, S4, S5].map(re => new RegExp(re.source, `${re.flags}g`)),
]

const pass = (text: string) => REDACT.reduce((t, re) => t.replace(re, PLACEHOLDER), text)

// Una sostituzione può lasciare un nuovo tratto da redigere (`pwd: pwd: abcdefgh` → `pwd: [REDACTED]`):
// le passate si ripetono finché il testo non cambia. Ogni sostituzione accorcia il testo, quindi il ciclo finisce.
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
