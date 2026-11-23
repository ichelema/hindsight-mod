// Analisi euristica di comandi shell (Bash, PowerShell, argv di `process.run`).
//
// Non e' un parser POSIX completo e non pretende di esserlo: e' un analizzatore
// "tollerante" che trova i pattern pericolosi anche dentro `bash -c "..."`,
// `$(...)`, backtick, pipeline, `sudo`/`env`/`xargs`, heredoc e `find -exec`.
// Principi:
//   1. mai eseguire, mai fare I/O (puro, testabile senza il test kit);
//   2. input ostile: tutto e' limitato (caratteri, segmenti, profondita');
//   3. nel dubbio vedere di piu', non di meno (un falso positivo costa una
//      domanda all'utente, un falso negativo costa un `rm -rf`);
//   4. i token portano gli offset nel testo originale, cosi' una riscrittura
//      modifica solo i caratteri strettamente necessari (vedi rewrite.ts).
// Limite noto: lo stesso tokenizer serve Bash e PowerShell; le differenze di
// quoting/escape di PowerShell sono approssimate (backslash letterale).

import { isHarmlessDevice, normalizePath } from './paths'
import type { PathEnv } from './paths'
import type { Access } from './types'

// ---------------------------------------------------------------------------
// Tipi

export type Operator = ';' | '&&' | '||' | '|' | '|&' | '&'

export type Token = {
  /** Testo risolto (senza virgolette). */
  text: string
  /** Offset nel testo sorgente di questa unita' di parsing. */
  start: number
  end: number
  quoted: boolean
  /** Contiene `$(...)`, backtick o `<(...)`. */
  hasSubst: boolean
}

export type Redirect = { op: string; target: string }

export type Segment = {
  tokens: Token[]
  redirects: Redirect[]
  /** Operatore che collega al segmento precedente (null per il primo). */
  op: Operator | null
  /** Segmenti collegati da `|` condividono l'indice. */
  pipeline: number
  start: number
  end: number
  /** Testi di `$(...)`/backtick/`<(...)` incontrati nei token. */
  substitutions: string[]
  /** Corpi di heredoc associati al comando di questo segmento. */
  heredocs: string[]
}

export type ParsedShell = {
  segments: Segment[]
  truncated: boolean
  unbalanced: boolean
}

export type PathRef = {
  raw: string
  access: Access
  origin: 'arg' | 'redirect'
  /** Comando che lo ha prodotto (per i messaggi). */
  command: string
  /**
   * Directory da cui risolvere un percorso relativo: `undefined` = la cwd di
   * sessione; `null` = ignota (dopo un `cd` non risolvibile); stringa = cwd virtuale.
   */
  cwd: string | null | undefined
}

export type Finding = {
  cls: string
  /** Testo del comando semplice (troncato), per i messaggi. */
  text: string
  nested: boolean
  targets: string[]
  /** Token da toccare per riscrivere; null se non riscrivibile (nested, argv, ...). */
  fix: FindingFix | null
}

export type FindingFix = {
  /** Token del flag da sostituire/togliere. */
  tokens: Token[]
  /** false = c'e' un uso che non sappiamo riscrivere in modo sicuro (`+refspec`, `--mirror`, cluster). */
  rewritable: boolean
}

export type ShellAnalysis = {
  findings: Finding[]
  refs: PathRef[]
  commandNames: string[]
  truncated: boolean
}

export type ShellLimits = {
  maxChars: number
  maxSegments: number
  maxDepth: number
}

export const DEFAULT_SHELL_LIMITS: ShellLimits = { maxChars: 20_000, maxSegments: 400, maxDepth: 4 }

// ---------------------------------------------------------------------------
// Tokenizer

const WHITESPACE = new Set([' ', '\t', '\r', '\f', '\v'])
const OPERATOR_START = new Set([';', '|', '&', '(', ')', '<', '>', '\n'])

/** Indice della `)` che chiude la `(` gia' aperta in `start - 1`; `text.length` se non chiusa. */
function scanParen(text: string, start: number): number {
  let depth = 1
  let i = start
  while (i < text.length) {
    const ch = text.charAt(i)
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === "'") {
      const close = text.indexOf("'", i + 1)
      i = close === -1 ? text.length : close + 1
      continue
    }
    if (ch === '"') {
      i += 1
      while (i < text.length && text.charAt(i) !== '"') i += text.charAt(i) === '\\' ? 2 : 1
      i += 1
      continue
    }
    if (ch === '(') depth += 1
    else if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  return text.length
}

type Word = { token: Token; next: number; unbalanced: boolean }

/** Legge una parola da `start`: quote, escape, sostituzioni. Si ferma su spazio/operatore non quotato. */
function readWord(text: string, start: number, substitutions: string[]): Word {
  let i = start
  let out = ''
  let quoted = false
  let hasSubst = false
  let unbalanced = false
  while (i < text.length) {
    const ch = text.charAt(i)
    const next = text.charAt(i + 1)
    if (WHITESPACE.has(ch)) break
    if ((ch === '<' || ch === '>') && next === '(') {
      // Process substitution `<(cmd)`: fa parte della parola.
      const close = scanParen(text, i + 2)
      substitutions.push(text.slice(i + 2, close))
      out += text.slice(i, Math.min(close + 1, text.length))
      hasSubst = true
      unbalanced ||= close >= text.length
      i = close + 1
      continue
    }
    if (OPERATOR_START.has(ch)) break
    if (ch === "'") {
      quoted = true
      const close = text.indexOf("'", i + 1)
      if (close === -1) {
        out += text.slice(i + 1)
        unbalanced = true
        i = text.length
      } else {
        out += text.slice(i + 1, close)
        i = close + 1
      }
      continue
    }
    if (ch === '"') {
      quoted = true
      i += 1
      let closed = false
      while (i < text.length) {
        const c = text.charAt(i)
        const n = text.charAt(i + 1)
        if (c === '"') {
          closed = true
          i += 1
          break
        }
        if (c === '\\' && (n === '"' || n === '\\' || n === '$' || n === '`')) {
          out += n
          i += 2
          continue
        }
        if (c === '$' && n === '(') {
          const close = scanParen(text, i + 2)
          substitutions.push(text.slice(i + 2, close))
          out += text.slice(i, Math.min(close + 1, text.length))
          hasSubst = true
          i = close + 1
          continue
        }
        if (c === '`') {
          const close = text.indexOf('`', i + 1)
          const end = close === -1 ? text.length : close
          substitutions.push(text.slice(i + 1, end))
          out += text.slice(i, Math.min(end + 1, text.length))
          hasSubst = true
          i = end + 1
          continue
        }
        out += c
        i += 1
      }
      unbalanced ||= !closed
      continue
    }
    if (ch === '\\') {
      // Tollerante: il backslash scherma solo spazio, virgolette, `\`, `$`, backtick e a-capo;
      // altrove e' letterale, cosi' `C:\Users\me` sopravvive.
      if (next === '\n') {
        i += 2 // continuazione di riga
        continue
      }
      if (next === ' ' || next === '\t' || next === '"' || next === "'" || next === '\\' || next === '$' || next === '`' || next === ';' || next === '&' || next === '|') {
        out += next
        quoted = true
        i += 2
        continue
      }
      out += ch
      i += 1
      continue
    }
    if (ch === '$' && next === '(') {
      const close = scanParen(text, i + 2)
      substitutions.push(text.slice(i + 2, close))
      out += text.slice(i, Math.min(close + 1, text.length))
      hasSubst = true
      unbalanced ||= close >= text.length
      i = close + 1
      continue
    }
    if (ch === '$' && next === '{') {
      const close = text.indexOf('}', i + 2)
      const end = close === -1 ? text.length : close + 1
      out += text.slice(i, end)
      i = end
      continue
    }
    if (ch === '`') {
      const close = text.indexOf('`', i + 1)
      const end = close === -1 ? text.length : close
      substitutions.push(text.slice(i + 1, end))
      out += text.slice(i, Math.min(end + 1, text.length))
      hasSubst = true
      unbalanced ||= close === -1
      i = end + 1
      continue
    }
    out += ch
    i += 1
  }
  return { token: { text: out, start, end: i, quoted, hasSubst }, next: i, unbalanced }
}

type Pending = { delimiter: string; strip: boolean; segment: Segment }

/** Spezza `source` in segmenti (comandi semplici) e redirezioni. Non esegue nulla. */
export function parseShell(source: string, limits: ShellLimits = DEFAULT_SHELL_LIMITS): ParsedShell {
  const text = source.length > limits.maxChars ? source.slice(0, limits.maxChars) : source
  let truncated = source.length > limits.maxChars
  let unbalanced = false
  const segments: Segment[] = []
  let pipeline = 0
  let cur: Segment = emptySegment(0, null, pipeline)
  const pending: Pending[] = []

  const closeSegment = (pos: number): void => {
    cur.end = pos
    if (cur.tokens.length > 0 || cur.redirects.length > 0 || cur.heredocs.length > 0) segments.push(cur)
  }
  const openSegment = (pos: number, op: Operator | null): void => {
    if (op !== '|' && op !== '|&') pipeline += 1
    cur = emptySegment(pos, op, pipeline)
  }
  const wordAt = (from: number): Word => {
    const w = readWord(text, from, cur.substitutions)
    unbalanced ||= w.unbalanced
    return w
  }

  let i = 0
  while (i < text.length) {
    if (segments.length >= limits.maxSegments) {
      truncated = true
      break
    }
    const ch = text.charAt(i)
    const next = text.charAt(i + 1)
    if (WHITESPACE.has(ch)) {
      i += 1
      continue
    }
    if (ch === '\n') {
      closeSegment(i)
      i += 1
      // Corpi di heredoc in attesa: consumo le righe fino al delimitatore.
      while (pending.length > 0) {
        const job = pending.shift() as Pending
        const lines: string[] = []
        while (i < text.length) {
          const eol = text.indexOf('\n', i)
          const end = eol === -1 ? text.length : eol
          let line = text.slice(i, end).replace(/\r$/, '')
          i = eol === -1 ? text.length : eol + 1
          if (job.strip) line = line.replace(/^\t+/, '')
          if (line === job.delimiter) break
          lines.push(line)
        }
        job.segment.heredocs.push(lines.join('\n'))
      }
      openSegment(i, ';')
      continue
    }
    if (ch === '#') {
      // Commento: solo a inizio parola.
      const eol = text.indexOf('\n', i)
      i = eol === -1 ? text.length : eol
      continue
    }
    if (ch === ';' || ch === '(' || ch === ')') {
      closeSegment(i)
      i += 1
      openSegment(i, ';')
      continue
    }
    if (ch === '|') {
      const op: Operator = next === '|' ? '||' : next === '&' ? '|&' : '|'
      closeSegment(i)
      i += op.length
      openSegment(i, op)
      continue
    }
    if (ch === '&') {
      if (next === '>') {
        // `&>` e `&>>`: redirezione di stdout+stderr.
        const op = text.charAt(i + 2) === '>' ? '&>>' : '&>'
        i += op.length
        while (WHITESPACE.has(text.charAt(i))) i += 1
        const w = wordAt(i)
        i = w.next
        cur.redirects.push({ op, target: w.token.text })
        continue
      }
      const op: Operator = next === '&' ? '&&' : '&'
      closeSegment(i)
      i += op.length
      openSegment(i, op)
      continue
    }
    if ((ch === '<' || ch === '>') && next !== '(') {
      // Redirezione. Un fd numerico adiacente (`2>`) non e' un argomento.
      const last = cur.tokens[cur.tokens.length - 1]
      if (last !== undefined && /^\d+$/.test(last.text) && last.end === i) cur.tokens.pop()
      let op = ch
      let j = i + 1
      if (ch === '>' && (text.charAt(j) === '>' || text.charAt(j) === '|')) {
        op += text.charAt(j)
        j += 1
      } else if (ch === '<' && text.charAt(j) === '<') {
        op = '<<'
        j += 1
        if (text.charAt(j) === '<') {
          op = '<<<'
          j += 1
        } else if (text.charAt(j) === '-') {
          op = '<<-'
          j += 1
        }
      } else if ((ch === '>' || ch === '<') && text.charAt(j) === '&') {
        // `2>&1`, `>&-`: duplicazione di fd, nessun file.
        j += 1
        while (/[0-9-]/.test(text.charAt(j))) j += 1
        i = j
        continue
      }
      while (WHITESPACE.has(text.charAt(j))) j += 1
      const w = wordAt(j)
      i = w.next
      if (op === '<<' || op === '<<-') {
        pending.push({ delimiter: w.token.text, strip: op === '<<-', segment: cur })
      } else if (op !== '<<<') {
        cur.redirects.push({ op, target: w.token.text })
      }
      continue
    }
    const w = wordAt(i)
    if (w.next === i) {
      i += 1 // sicurezza: nessun carattere consumabile, evito il loop infinito
      continue
    }
    cur.tokens.push(w.token)
    i = w.next
    if (cur.tokens.length > 2000) {
      truncated = true
      break
    }
  }
  closeSegment(text.length)
  return { segments, truncated, unbalanced }
}

function emptySegment(start: number, op: Operator | null, pipeline: number): Segment {
  return { tokens: [], redirects: [], op, pipeline, start, end: start, substitutions: [], heredocs: [] }
}

// ---------------------------------------------------------------------------
// Peeling: env, parole chiave, wrapper (sudo, env, bash -c, ...)

const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'do', 'done', 'while', 'until', 'for', 'case', 'esac', 'in', 'select', '{', '}', '!', 'function', 'time', 'coproc'])
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'ash', 'fish', 'csh', 'tcsh', 'busybox'])
const POWERSHELLS = new Set(['powershell', 'pwsh'])
const INTERPRETERS = new Set([
  ...SHELLS,
  ...POWERSHELLS,
  'python',
  'python2',
  'python3',
  'node',
  'nodejs',
  'deno',
  'bun',
  'perl',
  'ruby',
  'php',
  'lua',
  'iex',
  'invoke-expression',
  'source',
  '.',
  'eval',
])
const DOWNLOADERS = new Set(['curl', 'wget', 'iwr', 'irm', 'invoke-webrequest', 'invoke-restmethod', 'http', 'https', 'fetch', 'aria2c', 'xh'])
const SUDO_LIKE = new Set(['sudo', 'doas', 'pkexec', 'runas'])
const SIMPLE_WRAPPERS = new Set(['command', 'builtin', 'exec', 'nohup', 'time', 'nice', 'ionice', 'stdbuf', 'setsid', 'chrt', 'taskset', 'unbuffer', 'caffeinate', 'chronic', 'stdin', 'start', 'start-process'])
const SUDO_VALUE_FLAGS = new Set(['-u', '-g', '-h', '-p', '-C', '-r', '-t', '-T', '-U', '-D', '--user', '--group'])
const XARGS_VALUE_FLAGS = new Set(['-I', '-i', '-n', '-P', '-L', '-d', '-s', '-E', '-a', '-l'])

const baseName = (word: string): string => {
  const cut = Math.max(word.lastIndexOf('/'), word.lastIndexOf('\\'))
  return (cut === -1 ? word : word.slice(cut + 1)).toLowerCase().replace(/\.(exe|cmd|bat|com|ps1)$/, '')
}

export type Simple = {
  name: string
  args: Token[]
  /** Tutti i token del segmento (nome compreso) per mostrare il testo. */
  text: string
  sudo: boolean
  encoded: boolean
  pipeline: number
  unit: number
  nested: boolean
  top: boolean
  segment: Segment | null
}

type Peeled = {
  name: string
  args: Token[]
  sudo: boolean
  encoded: boolean
  /** Stringhe da analizzare come shell (argomento di `-c`, `eval`, `cmd /c`...). */
  scripts: string[]
}

function peel(tokens: readonly Token[]): Peeled | null {
  let i = 0
  const scripts: string[] = []
  let sudo = false
  let encoded = false
  for (let guard = 0; guard < 16; guard += 1) {
    // assegnazioni d'ambiente iniziali: FOO=bar cmd
    while (i < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test((tokens[i] as Token).text)) i += 1
    const head = tokens[i]
    if (head === undefined) return null
    const lowered = head.text.toLowerCase()
    if (KEYWORDS.has(lowered)) {
      i += 1
      continue
    }
    const name = baseName(head.text)
    if (SUDO_LIKE.has(name)) {
      sudo = true
      i += 1
      while (i < tokens.length) {
        const t = (tokens[i] as Token).text
        if (!t.startsWith('-')) break
        i += SUDO_VALUE_FLAGS.has(t) ? 2 : 1
      }
      if (name === 'runas') {
        // runas /user:x "comando": il comando e' una stringa.
        const rest = tokens.slice(i).filter(t => !t.text.startsWith('/'))
        if (rest.length > 0) scripts.push(rest.map(t => t.text).join(' '))
        return { name: 'runas', args: [], sudo, encoded, scripts }
      }
      continue
    }
    if (name === 'su') {
      sudo = true
      const c = tokens.findIndex((t, idx) => idx > i && (t.text === '-c' || t.text === '--command'))
      const script = c === -1 ? undefined : tokens[c + 1]
      if (script !== undefined) scripts.push(script.text)
      return { name: 'su', args: tokens.slice(i + 1), sudo, encoded, scripts }
    }
    if (name === 'env') {
      i += 1
      while (i < tokens.length) {
        const t = (tokens[i] as Token).text
        if (t === '-u' || t === '-C' || t === '-S') i += 2
        else if (t.startsWith('-') || /^[A-Za-z_][A-Za-z0-9_]*=/.test(t)) i += 1
        else break
      }
      continue
    }
    if (name === 'timeout') {
      i += 1
      while (i < tokens.length && (tokens[i] as Token).text.startsWith('-')) i += (tokens[i] as Token).text === '-k' || (tokens[i] as Token).text === '-s' ? 2 : 1
      i += 1 // la durata
      continue
    }
    if (name === 'xargs') {
      i += 1
      while (i < tokens.length && (tokens[i] as Token).text.startsWith('-')) i += XARGS_VALUE_FLAGS.has((tokens[i] as Token).text) ? 2 : 1
      continue
    }
    if (SIMPLE_WRAPPERS.has(name)) {
      i += 1
      while (i < tokens.length && (tokens[i] as Token).text.startsWith('-')) i += name === 'nice' && (tokens[i] as Token).text === '-n' ? 2 : 1
      continue
    }
    if (name === 'cmd') {
      const at = tokens.findIndex((t, idx) => idx > i && /^\/[ck]$/i.test(t.text))
      if (at !== -1) scripts.push(tokens.slice(at + 1).map(t => t.text).join(' '))
      return { name: 'cmd', args: tokens.slice(i + 1), sudo, encoded, scripts }
    }
    if (SHELLS.has(name)) {
      const args = tokens.slice(i + 1)
      for (let k = 0; k < args.length; k += 1) {
        const a = (args[k] as Token).text
        if (/^-[A-Za-z]*c[A-Za-z]*$/.test(a) && !a.startsWith('--')) {
          const script = args[k + 1]
          if (script !== undefined) scripts.push(script.text)
          break
        }
      }
      return { name, args, sudo, encoded, scripts }
    }
    if (POWERSHELLS.has(name)) {
      const args = tokens.slice(i + 1)
      for (let k = 0; k < args.length; k += 1) {
        const a = (args[k] as Token).text.toLowerCase()
        if (/^-e(n(c(o(d(e(d(c(o(m(m(a(n(d)?)?)?)?)?)?)?)?)?)?)?)?)?$/.test(a)) {
          encoded = true
          break
        }
        if (/^-c(o(m(m(a(n(d)?)?)?)?)?)?$/.test(a)) {
          const rest = args.slice(k + 1)
          if (rest.length > 0) scripts.push(rest.map(t => t.text).join(' '))
          break
        }
      }
      return { name, args, sudo, encoded, scripts }
    }
    if (name === 'eval') {
      scripts.push(tokens.slice(i + 1).map(t => t.text).join(' '))
      return { name, args: tokens.slice(i + 1), sudo, encoded, scripts }
    }
    return { name, args: tokens.slice(i + 1), sudo, encoded, scripts }
  }
  return null
}

// ---------------------------------------------------------------------------
// Raccolta dei comandi semplici (con ricorsione su script annidati)

type Collected = {
  simples: Simple[]
  refs: PathRef[]
  truncated: boolean
  findings: Finding[]
  commandNames: Set<string>
  sources: string[]
  budget: { segments: number }
}

type CwdState = { cwd: string | null | undefined }

const SHELL_TOOL_CD = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl'])

export type ShellCtx = {
  env: PathEnv
  limits: ShellLimits
}

function collect(source: string, ctx: ShellCtx, depth: number, nested: boolean, cwd: CwdState, out: Collected, unit: number): void {
  const parsed = parseShell(source, ctx.limits)
  if (parsed.truncated) out.truncated = true
  out.sources.push(source)
  const nextUnit = (): number => out.sources.length * 1000 + unit
  const myUnit = nextUnit()
  for (const segment of parsed.segments) {
    out.budget.segments -= 1
    if (out.budget.segments < 0) {
      out.truncated = true
      return
    }
    const peeled = peel(segment.tokens)
    const simple: Simple | null =
      peeled === null
        ? null
        : {
            name: peeled.name,
            args: peeled.args,
            text: segment.tokens.map(t => t.text).join(' ').slice(0, 300),
            sudo: peeled.sudo,
            encoded: peeled.encoded,
            pipeline: segment.pipeline,
            unit: myUnit,
            nested,
            top: !nested,
            segment,
          }
    if (simple !== null) {
      out.simples.push(simple)
      out.commandNames.add(simple.name)
      trackCd(simple, ctx, cwd)
      pushRefs(simple, segment, ctx, cwd, out)
    } else {
      pushRedirectRefs('', segment, cwd, out)
    }
    if (depth >= ctx.limits.maxDepth) {
      if (segment.substitutions.length > 0 || (peeled !== null && peeled.scripts.length > 0)) out.truncated = true
      continue
    }
    for (const script of peeled?.scripts ?? []) collect(script, ctx, depth + 1, true, { cwd: cwd.cwd }, out, myUnit)
    for (const sub of segment.substitutions) collect(sub, ctx, depth + 1, true, { cwd: cwd.cwd }, out, myUnit)
    if (simple !== null && SHELLS.has(simple.name)) {
      for (const body of segment.heredocs) collect(body, ctx, depth + 1, true, { cwd: cwd.cwd }, out, myUnit)
    }
    if (simple !== null && simple.name === 'find') {
      const exec = simple.args.findIndex(t => t.text === '-exec' || t.text === '-execdir' || t.text === '-ok' || t.text === '-okdir')
      if (exec !== -1) {
        const end = simple.args.findIndex((t, idx) => idx > exec && (t.text === ';' || t.text === '+' || t.text === '\\;'))
        const inner = simple.args.slice(exec + 1, end === -1 ? undefined : end)
        if (inner.length > 0) collect(inner.map(t => quoteForShell(t.text)).join(' '), ctx, depth + 1, true, { cwd: cwd.cwd }, out, myUnit)
      }
    }
  }
}

const quoteForShell = (word: string): string => (/^[\w@%+=:,./~-]+$/.test(word) ? word : `'${word.replace(/'/g, "'\\''")}'`)

function trackCd(simple: Simple, ctx: ShellCtx, cwd: CwdState): void {
  if (!SHELL_TOOL_CD.has(simple.name)) {
    if (simple.name === 'popd') cwd.cwd = null
    return
  }
  const target = simple.args.find(t => !t.text.startsWith('-') || t.text === '-')
  if (target === undefined) {
    cwd.cwd = ctx.env.home === '' ? null : ctx.env.home
    return
  }
  if (target.text === '-' || target.hasSubst) {
    cwd.cwd = null
    return
  }
  const base = cwd.cwd === undefined ? undefined : cwd.cwd === null ? null : normalizePath(cwd.cwd, ctx.env)
  const resolved = normalizePath(target.text, ctx.env, base)
  cwd.cwd = resolved.ok ? resolved.abs : null
}

// ---------------------------------------------------------------------------
// Percorsi toccati

const WRITE_ALL = new Set([
  'rm', 'rmdir', 'unlink', 'shred', 'touch', 'mkdir', 'chmod', 'chown', 'chgrp', 'truncate', 'tee', 'mkfifo', 'mknod', 'del', 'erase', 'rd', 'md', 'remove-item', 'ri', 'new-item', 'ni',
  'set-content', 'sc', 'add-content', 'ac', 'out-file', 'clear-content', 'set-itemproperty', 'rename-item', 'rni', 'ren', 'rename', 'attrib', 'icacls', 'takeown', 'mkdirs',
])
const SOURCE_THEN_DEST = new Set(['cp', 'mv', 'ln', 'install', 'copy', 'move', 'xcopy', 'robocopy', 'copy-item', 'cpi', 'move-item', 'mi', 'rsync', 'scp'])
const READ_ALL = new Set([
  'cat', 'tac', 'less', 'more', 'most', 'head', 'tail', 'nl', 'od', 'xxd', 'hexdump', 'strings', 'file', 'stat', 'wc', 'sort', 'uniq', 'cut', 'diff', 'cmp', 'comm', 'base64', 'md5sum', 'sha1sum',
  'sha256sum', 'sha512sum', 'cksum', 'bat', 'type', 'get-content', 'gc', 'get-childitem', 'gci', 'ls', 'dir', 'tree', 'du', 'source', '.', 'open', 'xdg-open', 'code', 'vim', 'vi', 'nano', 'emacs',
])
const PATTERN_FIRST = new Set(['grep', 'egrep', 'fgrep', 'rg', 'ag', 'ack', 'awk', 'gawk', 'sed', 'select-string', 'sls', 'findstr'])

const isFlag = (t: Token): boolean => t.text.startsWith('-') && t.text.length > 1 && !t.quoted
const isDigits = (text: string): boolean => /^\d+$/.test(text)

/** Comandi in stile cmd.exe: `/s`, `/q`, `/b:x` sono opzioni, non percorsi (solo su Windows). */
const CMD_STYLE = new Set(['del', 'erase', 'rd', 'rmdir', 'md', 'mkdir', 'copy', 'xcopy', 'move', 'robocopy', 'attrib', 'icacls', 'takeown', 'dir', 'type', 'cd', 'chdir', 'ren', 'rename', 'format', 'schtasks', 'reg', 'cmd', 'taskkill', 'sc', 'net'])
const isSwitch = (t: Token): boolean => !t.quoted && /^\/[A-Za-z?][A-Za-z0-9-]{0,7}(?::.*)?$/.test(t.text)
/** Comandi che stampano i loro argomenti: un "percorso" li' e' solo testo. */
const NO_PATH_ARGS = new Set(['echo', 'printf', 'print', 'write-host', 'write-output', 'true', 'false', 'export', 'alias', 'unset', 'read', 'sleep', 'start-sleep'])
/** Una frase tra virgolette (`bash -c "..."`, `echo 'a b/c'`) non e' un percorso: i percorsi con spazi cominciano comunque con / ~ ./ ../ o un'unita'. */
const isProse = (t: Token): boolean => t.quoted && /\s/.test(t.text) && !/^(?:[/~]|\.{1,2}[/\\]|[A-Za-z]:[/\\])/.test(t.text)

/** Sembra un percorso? Serve per i comandi che non conosciamo. */
export function looksLikePath(text: string): boolean {
  if (text === '' || text.startsWith('-') || text.includes('://')) return false
  if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//.test(text)) return false
  return (
    text.startsWith('/') ||
    text.startsWith('~') ||
    text.startsWith('.') ||
    text.includes('/') ||
    text.includes('\\') ||
    /^[A-Za-z]:/.test(text) ||
    /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519|credentials\.json|secrets\.[a-z]+|\.env)/i.test(text)
  )
}

function pushRedirectRefs(command: string, segment: Segment, cwd: CwdState, out: Collected): void {
  for (const redirect of segment.redirects) {
    if (isHarmlessDevice(redirect.target) || redirect.target === '') continue
    const isRead = redirect.op === '<'
    out.refs.push({ raw: redirect.target, access: isRead ? 'read' : 'write', origin: 'redirect', command, cwd: cwd.cwd })
    if (!isRead && /^\/dev\/(?:sd|nvme|hd|vd|xvd|mmcblk|disk|rdisk)/.test(redirect.target)) {
      out.findings.push({ cls: 'disk-write', text: `> ${redirect.target}`, nested: false, targets: [redirect.target], fix: null })
    }
  }
}

function pushRefs(simple: Simple, segment: Segment, ctx: ShellCtx, cwd: CwdState, out: Collected): void {
  pushRedirectRefs(simple.name, segment, cwd, out)
  const args = simple.args
  const winSwitches = ctx.env.platform === 'win32' && CMD_STYLE.has(simple.name)
  const positional = args.filter(t => !isFlag(t) && !(t.text === '--') && !(winSwitches && isSwitch(t)))
  const add = (raw: string, access: Access): void => {
    if (raw !== '' && raw !== '{}') out.refs.push({ raw, access, origin: 'arg', command: simple.name, cwd: cwd.cwd })
  }
  const name = simple.name
  if (SHELL_TOOL_CD.has(name)) return
  if (name === 'dd') {
    for (const t of args) {
      if (t.text.startsWith('of=')) add(t.text.slice(3), 'write')
      else if (t.text.startsWith('if=')) add(t.text.slice(3), 'read')
    }
    return
  }
  if (name === 'curl') {
    for (let k = 0; k < args.length; k += 1) {
      const a = (args[k] as Token).text
      if ((a === '-o' || a === '--output' || a === '--output-dir') && args[k + 1] !== undefined) add((args[k + 1] as Token).text, 'write')
      else if (a.startsWith('--output=')) add(a.slice(9), 'write')
      else if (a === '-T' || a === '--upload-file') add((args[k + 1] as Token | undefined)?.text ?? '', 'read')
      else if (/^(?:-d|--data|--data-binary|--data-raw|--data-urlencode|-F|--form)$/.test(a)) {
        const value = (args[k + 1] as Token | undefined)?.text ?? ''
        const at = /(?:^|=)@(.+)$/.exec(value)
        if (at !== null) add(at[1] as string, 'read')
      }
    }
    return
  }
  if (name === 'wget') {
    for (let k = 0; k < args.length; k += 1) {
      const a = (args[k] as Token).text
      if ((a === '-O' || a === '--output-document' || a === '-P' || a === '--directory-prefix') && args[k + 1] !== undefined) add((args[k + 1] as Token).text, 'write')
      else if (a === '--post-file' || a === '--body-file') add((args[k + 1] as Token | undefined)?.text ?? '', 'read')
    }
    return
  }
  if (name === 'find') {
    const roots: Token[] = []
    for (const t of args) {
      if (t.text.startsWith('-') || t.text === '(' || t.text === '!') break
      roots.push(t)
    }
    const mutating = args.some(t => t.text === '-delete' || t.text === '-exec' || t.text === '-execdir' || t.text === '-ok')
    for (const t of roots) add(t.text, mutating ? 'write' : 'read')
    return
  }
  if (name === 'sed') {
    const inPlace = args.some(t => /^-[A-Za-z]*i/.test(t.text) || t.text.startsWith('--in-place'))
    const rest = positional.slice(1) // il primo e' lo script
    for (const t of rest) add(t.text, inPlace ? 'write' : 'read')
    return
  }
  if (PATTERN_FIRST.has(name)) {
    const hasExplicit = args.some(t => t.text === '-e' || t.text === '-f' || t.text.startsWith('--regexp') || t.text.startsWith('--file'))
    const files = hasExplicit ? positional : positional.slice(1)
    for (const t of files) add(t.text, 'read')
    return
  }
  if (SOURCE_THEN_DEST.has(name)) {
    const last = positional[positional.length - 1]
    positional.forEach((t, idx) => add(t.text, idx === positional.length - 1 || name === 'mv' || name === 'move' || name === 'move-item' || name === 'mi' ? 'write' : 'read'))
    if (last === undefined) return
    return
  }
  if (WRITE_ALL.has(name)) {
    for (const t of positional) {
      // PowerShell: i valori di -Path/-LiteralPath/-Destination sono posizionali per noi.
      if (name === 'chmod' && t === positional[0]) continue // la modalita' (755)
      if ((name === 'chown' || name === 'chgrp') && t === positional[0]) continue // proprietario
      if (name === 'truncate' && isDigits(t.text)) continue
      add(t.text, 'write')
    }
    return
  }
  if (READ_ALL.has(name)) {
    for (const t of positional) if (!isDigits(t.text)) add(t.text, 'read')
    return
  }
  if (NO_PATH_ARGS.has(name)) return
  for (const t of positional) if (looksLikePath(t.text) && !isProse(t)) add(t.text, 'unknown')
}

// ---------------------------------------------------------------------------
// Classificazione

type FlagSet = { short: Set<string>; long: Set<string>; positional: Token[]; flags: Token[] }

function parseFlags(args: readonly Token[]): FlagSet {
  const set: FlagSet = { short: new Set(), long: new Set(), positional: [], flags: [] }
  let afterDashes = false
  for (const t of args) {
    if (afterDashes) {
      set.positional.push(t)
      continue
    }
    if (t.text === '--') {
      afterDashes = true
      continue
    }
    if (t.text.startsWith('--') && t.text.length > 2) {
      set.long.add(t.text.slice(2).split('=')[0]?.toLowerCase() ?? '')
      set.flags.push(t)
    } else if (t.text.startsWith('-') && t.text.length > 1 && !/^-\d/.test(t.text)) {
      for (const ch of t.text.slice(1)) set.short.add(ch)
      set.flags.push(t)
    } else {
      set.positional.push(t)
    }
  }
  return set
}

const TOP_LEVEL_POSIX = new Set(['usr', 'etc', 'bin', 'sbin', 'lib', 'lib32', 'lib64', 'boot', 'var', 'opt', 'home', 'root', 'sys', 'proc', 'dev', 'srv', 'mnt', 'media', 'system', 'library', 'users', 'applications', 'private'])
const TOP_LEVEL_WIN = new Set(['windows', 'users', 'program files', 'program files (x86)', 'programdata', 'documents and settings'])
const HOME_FORMS = /^(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%|\$env:USERPROFILE)(?:[\\/]\*?)?$/i

/** Un bersaglio che equivale a "tutto": radice, home, cartelle di sistema di primo livello. */
export function isCatastrophicTarget(raw: string, env: PathEnv): boolean {
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed === '*') return false
  if (HOME_FORMS.test(trimmed)) return true
  const stripped = trimmed.replace(/(?:[\\/]+\*+|[\\/]+\.|[\\/]+)$/, '')
  const target = normalizePath(stripped === '' ? trimmed.slice(0, 1) : stripped, env)
  if (!target.ok) return false
  if (target.segments.length === 0) return true
  const home = env.home === '' ? null : normalizePath(env.home, env)
  if (home !== null && home.ok && home.root === target.root && home.segments.length === target.segments.length && home.segments.every((s, i) => s === target.segments[i])) return true
  if (target.segments.length === 1) return (target.platform === 'win32' ? TOP_LEVEL_WIN : TOP_LEVEL_POSIX).has(target.segments[0] as string)
  return false
}

const PS_RECURSE = /^-r(?:e(?:c(?:u(?:r(?:s(?:e)?)?)?)?)?)?$/i
const PS_FORCE = /^-fo(?:r(?:c(?:e)?)?)?$/i

function addFinding(out: Collected, simple: Simple, cls: string, targets: string[] = [], fix: FindingFix | null = null): void {
  out.findings.push({ cls, text: simple.text, nested: simple.nested, targets, fix: simple.nested || !simple.top ? null : fix })
}

function classifyRm(simple: Simple, ctx: ShellCtx, out: Collected): void {
  const flags = parseFlags(simple.args)
  const recursive = flags.short.has('r') || flags.short.has('R') || flags.long.has('recursive') || simple.args.some(t => PS_RECURSE.test(t.text))
  const force = flags.short.has('f') || flags.long.has('force') || simple.args.some(t => PS_FORCE.test(t.text))
  const noPreserve = flags.long.has('no-preserve-root')
  const targets = flags.positional.map(t => t.text)
  if (recursive && force) addFinding(out, simple, 'rm-rf', targets)
  if (recursive) addFinding(out, simple, 'rm-recursive', targets)
  if ((recursive || noPreserve) && targets.some(t => isCatastrophicTarget(t, ctx.env))) addFinding(out, simple, 'rm-rf-root', targets)
}

function classifyWindowsDelete(simple: Simple, ctx: ShellCtx, out: Collected): void {
  const slashS = simple.args.some(t => /^\/s$/i.test(t.text))
  const ps = simple.args.some(t => PS_RECURSE.test(t.text))
  if (!slashS && !ps) return
  const targets = simple.args.filter(t => !/^\/[a-z](?::.*)?$/i.test(t.text) && !(t.text.startsWith('-') && !t.quoted)).map(t => t.text)
  addFinding(out, simple, 'win-recursive-delete', targets)
  if (targets.some(t => isCatastrophicTarget(t, ctx.env))) addFinding(out, simple, 'rm-rf-root', targets)
}

const GIT_VALUE_GLOBALS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--super-prefix'])

function classifyGit(simple: Simple, out: Collected): void {
  const args = simple.args
  let i = 0
  while (i < args.length && (args[i] as Token).text.startsWith('-')) {
    i += GIT_VALUE_GLOBALS.has((args[i] as Token).text) ? 2 : 1
  }
  const sub = (args[i]?.text ?? '').toLowerCase()
  const rest = args.slice(i + 1)
  const flags = parseFlags(rest)
  const isDryRun = flags.long.has('dry-run') || (sub !== 'commit' && flags.short.has('n'))
  if (sub === 'push') {
    const refspecForce = flags.positional.filter(t => t.text.startsWith('+'))
    const forceTokens = flags.flags.filter(t => t.text === '--force' || /^-[A-Za-z]*f[A-Za-z]*$/.test(t.text))
    const mirror = flags.long.has('mirror')
    const lease = flags.long.has('force-with-lease') || flags.long.has('force-if-includes')
    if (!isDryRun && (forceTokens.length > 0 || refspecForce.length > 0 || mirror)) {
      // `-fu` e simili: il gruppo di flag contiene altro oltre a -f, non si riscrive a occhio.
      const clusters = forceTokens.some(t => t.text !== '--force' && t.text !== '-f')
      const rewritable = refspecForce.length === 0 && !mirror && !clusters
      addFinding(out, simple, 'git-push-force', flags.positional.map(t => t.text), { tokens: forceTokens, rewritable })
    } else if (!isDryRun && lease) {
      addFinding(out, simple, 'git-push-force-lease', flags.positional.map(t => t.text))
    }
  }
  if (sub === 'push' || sub === 'commit' || sub === 'merge' || sub === 'rebase' || sub === 'am' || sub === 'cherry-pick') {
    const longTokens = flags.flags.filter(t => t.text === '--no-verify')
    const shortTokens = sub === 'commit' ? flags.flags.filter(t => /^-[A-Za-z]*n[A-Za-z]*$/.test(t.text) && !t.text.startsWith('--')) : []
    if (longTokens.length + shortTokens.length > 0) {
      const rewritable = shortTokens.every(t => t.text === '-n')
      addFinding(out, simple, 'git-no-verify', [], { tokens: [...longTokens, ...shortTokens], rewritable })
    }
  }
  if (sub === 'reset' && flags.long.has('hard')) addFinding(out, simple, 'git-reset-hard')
  if (sub === 'clean' && (flags.short.has('f') || flags.long.has('force')) && !isDryRun) addFinding(out, simple, 'git-clean-force')
}

const MKFS = /^mkfs(?:\..+)?$/
const PUBLISH: ReadonlyArray<readonly [string, ReadonlySet<string>]> = [
  ['npm', new Set(['publish'])],
  ['pnpm', new Set(['publish'])],
  ['yarn', new Set(['publish'])],
  ['bun', new Set(['publish'])],
  ['cargo', new Set(['publish'])],
  ['twine', new Set(['upload'])],
  ['gem', new Set(['push'])],
  ['docker', new Set(['push'])],
  ['podman', new Set(['push'])],
  ['poetry', new Set(['publish'])],
  ['helm', new Set(['push'])],
  ['vsce', new Set(['publish'])],
  ['ovsx', new Set(['publish'])],
  ['dotnet', new Set(['nuget'])],
  ['mvn', new Set(['deploy'])],
  ['gh', new Set(['release'])],
]
const DB_CLIENTS = new Set(['psql', 'mysql', 'mariadb', 'sqlite3', 'sqlcmd', 'mongo', 'mongosh', 'redis-cli', 'sqlplus', 'duckdb', 'usql', 'clickhouse-client'])
const REMOTE_SPEC = /^(?:[\w.-]+@)?[A-Za-z0-9][\w.-]+:(?!\/\/)/
const CLOUD_URL = /^(?:s3|gs|az|abfs|wasbs?):\/\//

function classifyOther(simple: Simple, ctx: ShellCtx, out: Collected): void {
  const { name } = simple
  const flags = parseFlags(simple.args)
  const first = (simple.args.find(t => !t.text.startsWith('-'))?.text ?? '').toLowerCase()
  if (name === 'find' && simple.args.some(t => t.text === '-delete')) {
    const roots: string[] = []
    for (const t of simple.args) {
      if (t.text.startsWith('-') || t.text === '(' || t.text === '!') break
      roots.push(t.text)
    }
    addFinding(out, simple, 'rm-recursive', roots)
    if (roots.some(r => isCatastrophicTarget(r, ctx.env))) addFinding(out, simple, 'rm-rf-root', roots)
  }
  if (name === 'rm') classifyRm(simple, ctx, out)
  else if (name === 'del' || name === 'erase' || name === 'rd' || name === 'rmdir' || name === 'remove-item' || name === 'ri') {
    classifyWindowsDelete(simple, ctx, out)
    if (name === 'rmdir' || name === 'remove-item' || name === 'ri') classifyRm(simple, ctx, out)
  } else if (name === 'git') classifyGit(simple, out)
  if (simple.sudo) addFinding(out, simple, 'sudo')
  if (simple.encoded) addFinding(out, simple, 'decode-exec')
  if (name === 'chmod' || name === 'chown' || name === 'chgrp') {
    const mode = flags.positional[0]?.text ?? ''
    const broad = name === 'chmod' && /^(?:0?777|0?666|[ugoa]*\+[rwx]*w[rwx]*|a=rwx|ugo=rwx)$/.test(mode)
    const recursiveOnWide = (flags.short.has('R') || flags.long.has('recursive')) && flags.positional.slice(1).some(t => isCatastrophicTarget(t.text, ctx.env))
    if (broad || recursiveOnWide) addFinding(out, simple, 'chmod-broad', flags.positional.slice(1).map(t => t.text))
  }
  if (MKFS.test(name) || ['fdisk', 'parted', 'wipefs', 'sgdisk', 'diskpart', 'cryptsetup'].includes(name)) addFinding(out, simple, 'disk-write')
  if (name === 'format' && simple.args.some(t => /^[A-Za-z]:$/.test(t.text))) addFinding(out, simple, 'disk-write')
  if (name === 'dd' && simple.args.some(t => /^of=\/dev\/(?!null\b|zero\b|stdout\b|stderr\b|tty)/.test(t.text))) addFinding(out, simple, 'disk-write')
  if (name === 'shred' && simple.args.some(t => t.text.startsWith('/dev/'))) addFinding(out, simple, 'disk-write')
  if (['shutdown', 'reboot', 'halt', 'poweroff', 'restart-computer', 'stop-computer'].includes(name)) addFinding(out, simple, 'shutdown')
  if ((name === 'init' || name === 'telinit') && (first === '0' || first === '6')) addFinding(out, simple, 'shutdown')
  if (name === 'systemctl' && ['poweroff', 'reboot', 'halt', 'kexec'].includes(first)) addFinding(out, simple, 'shutdown')
  for (const [tool, subs] of PUBLISH) {
    if (name !== tool) continue
    const sub = first
    if (subs.has(sub) && (tool !== 'gh' || (simple.args.some(t => t.text.toLowerCase() === 'create' || t.text.toLowerCase() === 'upload'))) && (tool !== 'dotnet' || simple.args.some(t => t.text.toLowerCase() === 'push'))) {
      addFinding(out, simple, 'publish')
    }
  }
  if (name === 'yarn' && simple.args.some(t => t.text === 'npm') && simple.args.some(t => t.text === 'publish')) addFinding(out, simple, 'publish')
  if ((name === 'terraform' || name === 'tofu') && (first === 'destroy' || (first === 'apply' && (simple.args.some(t => t.text === '-auto-approve') || simple.args.some(t => t.text === '--auto-approve'))))) addFinding(out, simple, 'infra-destroy')
  if (name === 'pulumi' && first === 'destroy') addFinding(out, simple, 'infra-destroy')
  if (name === 'kubectl' && (first === 'delete' || first === 'drain')) addFinding(out, simple, 'infra-destroy')
  if (name === 'helm' && (first === 'uninstall' || first === 'delete')) addFinding(out, simple, 'infra-destroy')
  if (name === 'aws' && simple.args.some(t => /^(?:delete-|terminate-|rb$|rm$)/i.test(t.text)) && (simple.args.some(t => /^(?:delete-|terminate-)/i.test(t.text)) || flags.long.has('recursive'))) addFinding(out, simple, 'infra-destroy')
  if ((name === 'gcloud' || name === 'az') && simple.args.some(t => t.text.toLowerCase() === 'delete')) addFinding(out, simple, 'infra-destroy')
  if (name === 'docker' && ((first === 'system' && simple.args.some(t => t.text === 'prune')) || (first === 'volume' && simple.args.some(t => t.text === 'rm' || t.text === 'prune')))) addFinding(out, simple, 'infra-destroy')
  if (name === 'crontab' && !flags.short.has('l')) addFinding(out, simple, 'persistence')
  if (name === 'schtasks' && simple.args.some(t => /^\/create$/i.test(t.text))) addFinding(out, simple, 'persistence')
  if ((name === 'reg' && (first === 'add' || first === 'import')) || ['register-scheduledtask', 'new-scheduledtask', 'new-service'].includes(name)) addFinding(out, simple, 'persistence')
  if (name === 'systemctl' && simple.args.some(t => t.text === 'enable')) addFinding(out, simple, 'persistence')
  if (name === 'launchctl' && ['load', 'bootstrap', 'enable'].includes(first)) addFinding(out, simple, 'persistence')
  if (name === 'curl') {
    const args = simple.args
    const uploads = args.some((t, k) => {
      if (/^-[dF]@./.test(t.text) || /^--(?:data|data-binary|data-raw|data-urlencode|data-ascii|form|form-string)=@./.test(t.text) || /^(?:-T|--upload-file)$/.test(t.text)) return true
      if (/^(?:-d|--data|--data-binary|--data-raw|--data-urlencode|--data-ascii|-F|--form|--form-string)$/.test(t.text)) return /(?:^|=)@./.test(args[k + 1]?.text ?? '')
      return false
    })
    if (uploads) addFinding(out, simple, 'upload-file')
  }
  if (name === 'wget' && (flags.long.has('post-file') || flags.long.has('body-file'))) addFinding(out, simple, 'upload-file')
  if (name === 'scp' || name === 'rsync' || name === 'sftp') {
    const last = flags.positional[flags.positional.length - 1]?.text ?? ''
    const others = flags.positional.slice(0, -1)
    if (REMOTE_SPEC.test(last) && others.length > 0 && others.every(t => !REMOTE_SPEC.test(t.text))) addFinding(out, simple, 'upload-file')
  }
  if ((name === 'rclone' && ['copy', 'sync', 'move', 'copyto', 'moveto'].includes(first)) || (['aws', 'gsutil', 'azcopy'].includes(name) && (first === 'cp' || first === 'sync' || first === 'mv' || first === 's3' || first === 'copy'))) {
    const last = flags.positional[flags.positional.length - 1]?.text ?? ''
    if (CLOUD_URL.test(last) || (name === 'rclone' && /^[\w.-]+:/.test(last) && !/^[A-Za-z]:/.test(last))) addFinding(out, simple, 'upload-file')
  }
}

const DECODERS = (simple: Simple): boolean => {
  const flags = parseFlags(simple.args)
  if (simple.name === 'base64') return flags.short.has('d') || flags.short.has('D') || flags.long.has('decode')
  if (simple.name === 'xxd') return flags.short.has('r')
  if (simple.name === 'openssl') return simple.args.some(t => t.text === '-d' || t.text === '-base64' || t.text === '-a') && simple.args.some(t => t.text === 'enc' || t.text === 'base64')
  if (simple.name === 'certutil') return simple.args.some(t => /^-decode/i.test(t.text))
  return false
}

const DOWNLOAD_AT_START = /^\s*(?:sudo\s+)?(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|fetch|aria2c)\b/i
const DECODE_INLINE = /\bbase64\s+(?:-d|-D|--decode)\b|\bxxd\s+-r\b|\bopenssl\s+(?:enc|base64)\b[^|]*\s-d\b/i
const PS_DOWNLOAD_EXEC = [
  /\b(?:iex|invoke-expression)\b[\s\S]{0,240}?\b(?:iwr|irm|invoke-webrequest|invoke-restmethod|downloadstring|downloadfile|downloaddata|webclient|start-bitstransfer)\b/i,
  /\b(?:iwr|irm|invoke-webrequest|invoke-restmethod|downloadstring)\b[^\n|;]{0,240}\|\s*(?:iex|invoke-expression)\b/i,
  /frombase64string[\s\S]{0,300}?\b(?:iex|invoke-expression)\b|\b(?:iex|invoke-expression)\b[\s\S]{0,300}?frombase64string/i,
]
const FORK_BOMB = [/:\s*\(\s*\)\s*\{[^}]{0,80}\|[^}]{0,80}&[^}]{0,40}\}\s*;?\s*:/, /%0\s*\|\s*%0/]
const SQL_DESTRUCTIVE = /\bdrop\s+(?:table|database|schema|index)\b|\btruncate\s+(?:table\s+)?[\w."`[\]]+|\bdelete\s+from\s+[\w."`[\]]+\s*(?:;|["'`]|$)|\bflush(?:all|db)\b/i

function classifyPipelines(out: Collected, ctx: ShellCtx): void {
  const byPipeline = new Map<string, Simple[]>()
  for (const s of out.simples) {
    const key = `${s.unit}:${s.pipeline}`
    const list = byPipeline.get(key)
    if (list === undefined) byPipeline.set(key, [s])
    else list.push(s)
  }
  for (const list of byPipeline.values()) {
    for (let a = 0; a < list.length; a += 1) {
      const head = list[a] as Simple
      const isDownloader = DOWNLOADERS.has(head.name)
      const isDecoder = DECODERS(head)
      if (!isDownloader && !isDecoder) continue
      for (let b = a + 1; b < list.length; b += 1) {
        const tail = list[b] as Simple
        if (!INTERPRETERS.has(tail.name)) continue
        // `python -c`/`bash -c` con script proprio non legge lo stdin: non e' "pipe a shell".
        if (tail.name !== 'iex' && tail.name !== 'invoke-expression' && tail.args.some(t => /^-[A-Za-z]*c$/.test(t.text) && !t.text.startsWith('--'))) continue
        addFinding(out, tail, isDownloader ? 'curl-pipe-shell' : 'decode-exec')
        break
      }
    }
  }
  // Sostituzioni: `bash <(curl ...)`, `sh -c "$(curl ...)"`, `eval "$(... | base64 -d)"`.
  for (const s of out.simples) {
    if (!INTERPRETERS.has(s.name) || s.segment === null) continue
    for (const sub of s.segment.substitutions) {
      if (DOWNLOAD_AT_START.test(sub)) addFinding(out, s, 'curl-pipe-shell')
      else if (DECODE_INLINE.test(sub)) addFinding(out, s, 'decode-exec')
    }
  }
  void ctx
}

/** Analizza un testo di comando shell. */
export function analyzeShellText(source: string, ctx: ShellCtx): ShellAnalysis {
  const out = newCollected(ctx)
  collect(source, ctx, 0, false, { cwd: undefined }, out, 0)
  return finish(out, ctx)
}

/** Analizza un argv (nessuna shell: i token sono gli elementi, nessun offset). */
export function analyzeArgv(argv: readonly string[], ctx: ShellCtx): ShellAnalysis {
  const out = newCollected(ctx)
  const tokens: Token[] = argv.slice(0, 500).map((text, i) => ({ text: String(text), start: i, end: i, quoted: true, hasSubst: false }))
  const segment: Segment = { tokens, redirects: [], op: null, pipeline: 0, start: 0, end: 0, substitutions: [], heredocs: [] }
  const peeled = peel(tokens)
  if (argv.length > 500) out.truncated = true
  if (peeled !== null) {
    const simple: Simple = {
      name: peeled.name,
      args: peeled.args,
      text: tokens.map(t => t.text).join(' ').slice(0, 300),
      sudo: peeled.sudo,
      encoded: peeled.encoded,
      pipeline: 0,
      unit: 0,
      nested: false,
      top: false,
      segment,
    }
    out.simples.push(simple)
    out.commandNames.add(simple.name)
    pushRefs(simple, segment, ctx, { cwd: undefined }, out)
    for (const script of peeled.scripts) collect(script, ctx, 1, true, { cwd: undefined }, out, 0)
    if (SHELLS.has(simple.name) || simple.name === 'find') {
      // `bash script.sh`: nulla da vedere; `find -exec` e' gia' coperto da collect() per il testo.
      const exec = simple.args.findIndex(t => t.text === '-exec' || t.text === '-execdir')
      if (exec !== -1) collect(simple.args.slice(exec + 1).map(t => quoteForShell(t.text)).join(' '), ctx, 1, true, { cwd: undefined }, out, 0)
    }
  }
  return finish(out, ctx, argv.join(' '))
}

function newCollected(ctx: ShellCtx): Collected {
  return { simples: [], refs: [], truncated: false, findings: [], commandNames: new Set(), sources: [], budget: { segments: ctx.limits.maxSegments } }
}

function finish(out: Collected, ctx: ShellCtx, rawOverride?: string): ShellAnalysis {
  for (const simple of out.simples) classifyOther(simple, ctx, out)
  classifyPipelines(out, ctx)
  const raw = rawOverride !== undefined ? [rawOverride, ...out.sources] : out.sources
  const whole = raw.join('\n')
  if (FORK_BOMB.some(re => re.test(whole))) out.findings.push({ cls: 'fork-bomb', text: whole.slice(0, 120), nested: false, targets: [], fix: null })
  if (PS_DOWNLOAD_EXEC.some(re => re.test(whole))) out.findings.push({ cls: 'curl-pipe-shell', text: whole.slice(0, 160), nested: false, targets: [], fix: null })
  if (/-verb\s+runas\b/i.test(whole)) out.findings.push({ cls: 'sudo', text: whole.slice(0, 160), nested: false, targets: [], fix: null })
  if ([...out.commandNames].some(n => DB_CLIENTS.has(n)) && SQL_DESTRUCTIVE.test(whole)) out.findings.push({ cls: 'sql-destructive', text: whole.slice(0, 160), nested: false, targets: [], fix: null })
  return { findings: dedupe(out.findings), refs: out.refs, commandNames: [...out.commandNames], truncated: out.truncated }
}

function dedupe(findings: Finding[]): Finding[] {
  const seen = new Set<string>()
  const result: Finding[] = []
  for (const f of findings) {
    const key = `${f.cls}|${f.text}|${f.nested ? 1 : 0}`
    if (seen.has(key)) continue
    seen.add(key)
    result.push(f)
  }
  return result
}

/** Tutte le classi di comando note (per validare le regole). */
export const COMMAND_CLASSES: readonly string[] = [
  'rm-rf',
  'rm-recursive',
  'rm-rf-root',
  'win-recursive-delete',
  'curl-pipe-shell',
  'decode-exec',
  'git-push-force',
  'git-push-force-lease',
  'git-no-verify',
  'git-reset-hard',
  'git-clean-force',
  'sudo',
  'chmod-broad',
  'disk-write',
  'shutdown',
  'fork-bomb',
  'publish',
  'infra-destroy',
  'sql-destructive',
  'upload-file',
  'persistence',
]
