// Parser dei token di espansione. Puro e senza stato: testo -> lista di token.
//
// Sintassi riconosciuta (solo a "inizio parola", mai nel mezzo di un URL o di
// un identificatore):
//   !nome                macro   (cartella macro, un file nome.md)
//   #nome                snippet (riga di snippets.txt; deve iniziare con una lettera,
//                        cosi' "#123" e "#L10" restano testo)
//   @file:percorso       allegato; "percorso con spazi" tra virgolette; suffisso
//                        opzionale #L10 o #L10-20 per un intervallo di righe
//   \!nome  \#nome  \@file:x   escape: resta testo, senza la barra
//
// Restano inerti (copiati cosi' come sono) i blocchi di codice recintati (``` o ~~~)
// e il codice in linea (`...`): chi incolla codice non deve vedere "#include" o
// "!important" trasformati.
//
// Robustezza: un solo passaggio sul testo, nessuna regex con backtracking
// potenzialmente esponenziale, ricerche "senza chiusura" memorizzate (altrimenti
// una pioggia di backtick spaiati renderebbe il parser quadratico).

export type LineRange = { from: number; to: number }

export type Token =
  | { kind: 'text'; text: string }
  | { kind: 'macro'; name: string; raw: string }
  | { kind: 'snippet'; name: string; raw: string }
  | { kind: 'file'; path: string; range?: LineRange; raw: string }

export type Tokenized = {
  tokens: Token[]
  /** Quanti token non testuali sono stati riconosciuti. */
  count: number
  /** Vero se si e' raggiunto `maxTokens` e il resto e' rimasto testo. */
  isCapped: boolean
}

const NAME_RE = /^[A-Za-z][A-Za-z0-9_-]{0,63}/
/** Dopo il nome puo' seguire solo fine testo, spazio o punteggiatura "di frase". */
const TERMINATOR = /^(?:$|[\s.,;:!?)\]}"'])/
/** Prima del segno puo' stare solo inizio testo, spazio o un'apertura. */
const OPENER_BEFORE = /^[\s([{"']$/
const TRAILING_PUNCT = /[.,;:!?)\]}"']+$/
/** Un percorso tra virgolette piu' lungo di questo non e' un percorso. */
const MAX_QUOTED = 450

function isBoundary(input: string, i: number): boolean {
  return i === 0 || OPENER_BEFORE.test(input[i - 1] ?? '')
}

type Fence = { ch: string; len: number }

/** Se in `i` inizia (a inizio riga, con al piu' 3 spazi) una recinzione ``` o ~~~, la descrive. */
function fenceAt(input: string, i: number): Fence | undefined {
  if (!(i === 0 || input[i - 1] === '\n')) return undefined
  let j = i
  let spaces = 0
  while (input[j] === ' ' && spaces < 3) (j++, spaces++)
  const ch = input[j]
  if (ch !== '`' && ch !== '~') return undefined
  let len = 0
  while (input[j + len] === ch) len++
  return len >= 3 ? { ch, len } : undefined
}

/** Fine (esclusa) del blocco recintato aperto in `i`; fino a fine testo se non si chiude. */
function fenceEnd(input: string, i: number, fence: Fence): number {
  let nl = input.indexOf('\n', i)
  while (nl !== -1) {
    const next = nl + 1
    const closing = fenceAt(input, next)
    if (closing && closing.ch === fence.ch && closing.len >= fence.len) {
      const eol = input.indexOf('\n', next)
      return eol === -1 ? input.length : eol
    }
    nl = input.indexOf('\n', next)
  }
  return input.length
}

/**
 * Fine del codice in linea aperto in `i` da una serie di `n` backtick, cioe' la
 * prossima serie di ESATTAMENTE `n` backtick. `noCloser` ricorda le lunghezze per
 * cui non esiste una chiusura piu' avanti: ricercarla da un punto successivo
 * fallirebbe di sicuro, e rifare la scansione renderebbe il parser quadratico.
 */
function inlineCodeEnd(input: string, i: number, n: number, noCloser: Set<number>): number | undefined {
  if (noCloser.has(n)) return undefined
  let from = i + n
  for (;;) {
    const at = input.indexOf('`', from)
    if (at === -1) break
    let m = 0
    while (input[at + m] === '`') m++
    if (m === n) return at + m
    from = at + m
  }
  noCloser.add(n)
  return undefined
}

type Parsed = { token: Token; end: number }

function parseNamed(input: string, i: number, kind: 'macro' | 'snippet'): Parsed | undefined {
  const m = NAME_RE.exec(input.slice(i + 1, i + 66))
  if (!m) return undefined
  // "#L10" e "#L10-20" sono riferimenti a righe (come su GitHub), non snippet.
  if (kind === 'snippet' && /^[Ll]\d+(?:-\d+)?$/.test(m[0])) return undefined
  const end = i + 1 + m[0].length
  if (!TERMINATOR.test(input.slice(end, end + 1))) return undefined
  return { token: { kind, name: m[0].toLowerCase(), raw: input.slice(i, end) }, end }
}

/** `#L10` o `#L10-20` all'inizio di `s`; `len` e' quanto testo occupa. */
function parseRange(s: string): { range: LineRange; len: number } | undefined {
  const m = /^#L(\d{1,7})(?:-(\d{1,7}))?(?![\w-])/.exec(s)
  if (!m) return undefined
  const from = Number(m[1])
  const to = m[2] === undefined ? from : Number(m[2])
  if (from < 1 || to < from) return undefined
  return { range: { from, to }, len: m[0].length }
}

function fileToken(path: string, range: LineRange | undefined, raw: string): Token {
  return range ? { kind: 'file', path, range, raw } : { kind: 'file', path, raw }
}

function parseFile(input: string, i: number): Parsed | undefined {
  const PREFIX = '@file:'
  if (!input.startsWith(PREFIX, i)) return undefined
  const start = i + PREFIX.length

  if (input[start] === '"') {
    const close = input.slice(start + 1, start + 1 + MAX_QUOTED).indexOf('"')
    if (close === -1) return undefined
    const path = input.slice(start + 1, start + 1 + close)
    if (path === '') return undefined
    let end = start + close + 2
    const r = parseRange(input.slice(end, end + 20))
    let range: LineRange | undefined
    if (r) {
      range = r.range
      end += r.len
    }
    return { token: fileToken(path, range, input.slice(i, end)), end }
  }

  let j = start
  while (j < input.length && !/\s/.test(input[j] ?? '')) j++
  // Prima la punteggiatura di frase ("vedi @file:a.ts."), poi l'eventuale intervallo.
  const stripped = input.slice(start, j).replace(TRAILING_PUNCT, '')
  const end = start + stripped.length
  let path = stripped
  let range: LineRange | undefined
  const hash = stripped.lastIndexOf('#')
  if (hash >= 0) {
    const r = parseRange(stripped.slice(hash))
    if (r && r.len === stripped.length - hash) {
      path = stripped.slice(0, hash)
      range = r.range
    }
  }
  if (path === '') return undefined
  return { token: fileToken(path, range, input.slice(i, end)), end }
}

/**
 * Scompone `input`. Complessita' lineare nella lunghezza del testo; `maxTokens`
 * limita quanti token vengono riconosciuti (oltre, il resto resta testo).
 */
export function tokenize(input: string, maxTokens = 200): Tokenized {
  const tokens: Token[] = []
  const noCloser = new Set<number>()
  let buf = ''
  let count = 0
  let isCapped = false
  let i = 0
  const flush = () => {
    if (buf !== '') tokens.push({ kind: 'text', text: buf })
    buf = ''
  }

  while (i < input.length) {
    const ch = input[i] ?? ''

    const fence = fenceAt(input, i)
    if (fence) {
      const end = fenceEnd(input, i, fence)
      buf += input.slice(i, end)
      i = end
      continue
    }

    if (ch === '`') {
      let n = 0
      while (input[i + n] === '`') n++
      const end = inlineCodeEnd(input, i, n, noCloser)
      const stop = end ?? i + n // senza chiusura i backtick sono letterali
      buf += input.slice(i, stop)
      i = stop
      continue
    }

    if (ch === '\\' && isBoundary(input, i)) {
      const next = input[i + 1]
      if ((next === '!' || next === '#') && NAME_RE.test(input.slice(i + 2, i + 3))) {
        buf += next // \!nome -> !nome, letterale e non espanso
        i += 2
        continue
      }
      if (next === '@' && input.startsWith('@file:', i + 1)) {
        buf += '@'
        i += 2
        continue
      }
    }

    if ((ch === '!' || ch === '#' || ch === '@') && !isCapped && isBoundary(input, i)) {
      const parsed = ch === '!' ? parseNamed(input, i, 'macro') : ch === '#' ? parseNamed(input, i, 'snippet') : parseFile(input, i)
      if (parsed) {
        if (count >= maxTokens) {
          isCapped = true
        } else {
          flush()
          tokens.push(parsed.token)
          count++
          i = parsed.end
          continue
        }
      }
    }

    buf += ch
    i++
  }
  flush()
  return { tokens, count, isCapped }
}
