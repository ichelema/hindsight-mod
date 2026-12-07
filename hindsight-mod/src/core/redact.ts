// Redazione dei segreti (spec/fondamenta/spec.md §11, ADR 0013): pattern del legacy copiati alla lettera.
// Un pattern trova sempre almeno 12 caratteri e il segnaposto ne ha 10: redact non allunga mai un testo.

const PLACEHOLDER = '[REDACTED]'

const S1 = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
const S2 = /\bAuthorization\s*:\s*(?:Bearer|Basic)\s+\S+/i
const S3 = /\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd|pwd)\s*[:=]\s*['"]?\S{8,}/i
const S4 = /\b(?:gh[pousr]_[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|xox[baprs]-[A-Za-z0-9-]{20,})\b/
const S5 = /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/

// Per S1 il tratto va dalla riga BEGIN alla riga END compresa, o alla fine del testo (D4, ADR 0013).
// S1 va per primo: S3 o S2 potrebbero consumare la riga BEGIN e lasciare il corpo della chiave in chiaro.
const PEM = new RegExp(`${S1.source}[\\s\\S]*?(?:-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|$)`, 'g')
const withG = (re: RegExp) => new RegExp(re.source, `${re.flags}g`)
const S2g = withG(S2)
const S4g = withG(S4)
const S5y = new RegExp(S5.source, 'y')
const JWT_START = /\beyJ/g
const JWT_RUN = /[A-Za-z0-9_-]*/y
const SPACE = /\s/
// S3 fino al primo carattere del valore. Il valore è il gruppo di non-spazi che parte da lì: la virgoletta di S3 è
// facoltativa e non spazio, quindi S3 trova il tratto se il gruppo, virgoletta compresa, ha almeno 8 caratteri.
const S3_KEY = new RegExp(S3.source.slice(0, S3.source.indexOf(`['"]?`)), 'gi')

// S3 con le chiavi da destra a sinistra (ADR 0035): ogni chiave prende il suo valore prima della chiave alla sua
// sinistra, così una chiave dentro il valore di un'altra non lascia il suo valore in chiaro
// (`pwd:abcdefgh-pwd: 12345678` → `[REDACTED]`). Una chiave il cui gruppo di non-spazi arriva al tratto già redatto
// più vicino lo assorbe, perché il segnaposto non ha spazi e ne ha 10; altrimenti il suo valore finisce al primo
// spazio. Due chiavi non si sovrappongono, quindi una passata con una pila basta e il costo è lineare (ICH-526).
function s3(t: string): string {
  const keys: [number, number][] = [] // inizio della chiave, inizio del valore
  S3_KEY.lastIndex = 0
  for (let m; (m = S3_KEY.exec(t)); ) keys.push([m.index, S3_KEY.lastIndex])
  const spans: [number, number][] = [] // l'ultimo è il più a sinistra
  let scan = t.length
  let space = t.length // il primo spazio dopo l'inizio del valore della chiave corrente
  for (const [key, value] of keys.reverse()) {
    while (scan > value) if (SPACE.test(t.charAt(--scan))) space = scan
    const near = spans.at(-1)
    if (near && near[0] < space) near[0] = key
    else if (space - value >= 8) spans.push([key, space])
  }
  let out = ''
  let at = 0
  for (const [start, end] of spans.reverse()) {
    out += t.slice(at, start) + PLACEHOLDER
    at = end
  }
  return out + t.slice(at)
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

// Rete di sicurezza: le passate si ripetono finché il testo non cambia, quindi redact è idempotente.
// Ogni sostituzione accorcia il testo, quindi il ciclo finisce.
export function redact(text: string): string {
  for (;;) {
    const next = pass(text)
    if (next === text) return text
    text = next
  }
}
