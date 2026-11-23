// Glob minimale e prevedibile per i percorsi (nessuna dipendenza: un modulo
// hooks non puo' importare da npm). Supporta `*`, `**`, `?`, `[abc]`, `[!abc]`
// e `{a,b}` (senza annidamento). Il backslash NON e' un carattere di escape:
// nei glob si accettano entrambi i separatori e li si normalizza a `/`.
//
// Semantica (come .gitignore, in forma semplificata):
//   - senza `/`        : vale per qualunque segmento del percorso (`.env*`)
//   - con `/`          : suffisso del percorso (`.aws/credentials`, `src/**/*.gen.ts`)
//   - inizia con `~/`  : ancorato alla home (`~/.ssh/**`)
//   - assoluto         : ancorato (`/etc/**`, `*:/Windows/**`)
// Su percorsi Windows il confronto ignora le maiuscole.

import type { NormalizedPath } from './paths'

export type CompiledGlob = {
  source: string
  mode: 'segment' | 'suffix' | 'home' | 'absolute'
  /** Corpo senza ancore, per i confronti sensibili alle maiuscole. */
  cs: RegExp
  /** Variante insensibile alle maiuscole (percorsi Windows). */
  ci: RegExp
}

export type GlobError = { error: string }

const MAX_GLOB_CHARS = 300
const MAX_ALTERNATIVES = 24
const ABSOLUTE = /^(?:\/|[A-Za-z*]:\/)/

const REGEX_SPECIAL = /[\\^$.*+?()[\]{}|/]/g
const escapeRegex = (text: string): string => text.replace(REGEX_SPECIAL, '\\$&')

/** Traduce il corpo di un glob in sorgente di regex (senza ancore). */
function bodyToRegex(glob: string): string | GlobError {
  let out = ''
  let i = 0
  while (i < glob.length) {
    const ch = glob.charAt(i)
    if (ch === '*') {
      if (glob.charAt(i + 1) === '*') {
        // `**/` = zero o piu' directory; `/**` finale = tutto cio' che sta sotto (o la dir stessa).
        if (glob.charAt(i + 2) === '/') {
          out += '(?:[^/]*/)*'
          i += 3
          continue
        }
        if (i + 2 >= glob.length && out.endsWith('\\/')) {
          out = out.slice(0, -2) + '(?:/.*)?'
          i += 2
          continue
        }
        out += '.*'
        i += 2
        continue
      }
      out += '[^/]*'
      i += 1
      continue
    }
    if (ch === '?') {
      out += '[^/]'
      i += 1
      continue
    }
    if (ch === '[') {
      const close = glob.indexOf(']', i + 2)
      if (close === -1) {
        out += '\\['
        i += 1
        continue
      }
      let cls = glob.slice(i + 1, close)
      const negate = cls.startsWith('!') || cls.startsWith('^')
      if (negate) cls = cls.slice(1)
      out += '[' + (negate ? '^' : '') + cls.replace(/[\\\]^]/g, '\\$&') + ']'
      i = close + 1
      continue
    }
    if (ch === '{') {
      const close = glob.indexOf('}', i + 1)
      const inner = close === -1 ? null : glob.slice(i + 1, close)
      if (inner === null || inner.includes('{') || inner.includes('[')) {
        out += '\\{'
        i += 1
        continue
      }
      const alternatives = inner.split(',')
      if (alternatives.length > MAX_ALTERNATIVES) return { error: 'troppe alternative in {…}' }
      const translated: string[] = []
      for (const alt of alternatives) {
        const body = bodyToRegex(alt)
        if (typeof body !== 'string') return body
        translated.push(body)
      }
      out += '(?:' + translated.join('|') + ')'
      i = close + 1
      continue
    }
    out += escapeRegex(ch)
    i += 1
  }
  return out
}

export function compileGlob(raw: string): CompiledGlob | GlobError {
  if (typeof raw !== 'string' || raw.trim() === '') return { error: 'glob vuoto' }
  if (raw.length > MAX_GLOB_CHARS) return { error: `glob oltre ${MAX_GLOB_CHARS} caratteri` }
  let glob = raw.trim().replace(/\\/g, '/')
  let mode: CompiledGlob['mode']
  if (glob.startsWith('~/')) {
    mode = 'home'
    glob = glob.slice(2)
  } else if (ABSOLUTE.test(glob)) {
    mode = 'absolute'
  } else if (glob.includes('/')) {
    mode = 'suffix'
    glob = glob.replace(/^\.?\//, '')
  } else {
    mode = 'segment'
  }
  const body = bodyToRegex(glob)
  if (typeof body !== 'string') return body
  // Il suffisso ammette un prefisso qualsiasi di directory: `.aws/credentials`
  // vale per /home/u/.aws/credentials.
  const prefix = mode === 'suffix' ? '(?:.*/)?' : ''
  try {
    return {
      source: raw,
      mode,
      cs: new RegExp('^' + prefix + body + '$'),
      ci: new RegExp('^' + prefix + body + '$', 'i'),
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'glob non valido' }
  }
}

/**
 * `homeSegments`: segmenti (chiave di confronto) della home, o null se ignota.
 * Un glob `~/…` non scatta mai se la home e' ignota (meglio un mancato match
 * di un match sbagliato: la classe `unplaceable` copre il resto).
 */
export function matchGlob(glob: CompiledGlob, path: NormalizedPath, homeSegments: readonly string[] | null): boolean {
  if (!path.ok) return false
  const re = path.platform === 'win32' ? glob.ci : glob.cs
  switch (glob.mode) {
    case 'segment':
      return path.displaySegments.some(segment => re.test(segment))
    case 'suffix':
      return re.test(path.displaySegments.join('/'))
    case 'absolute':
      return re.test(path.abs.length > 1 ? path.abs.replace(/\/$/, '') : path.abs)
    case 'home': {
      if (homeSegments === null) return false
      if (homeSegments.length > path.segments.length) return false
      for (let i = 0; i < homeSegments.length; i += 1) if (path.segments[i] !== homeSegments[i]) return false
      return re.test(path.displaySegments.slice(homeSegments.length).join('/'))
    }
  }
}
