// Normalizzazione lessicale dei percorsi, Windows e POSIX, senza I/O.
//
// Perche' lessicale: il core e' puro e non puo' chiamare `$.fs.stat`. L'adapter
// puo' aggiungere un secondo candidato (il `realPath` risolto dall'host) e il
// motore valuta entrambi; qui si chiude tutto cio' che si puo' chiudere solo
// guardando la stringa: separatori, lettere di unita', UNC, prefissi `\\?\`,
// MSYS (`/c/Users`), maiuscole/minuscole, `..`, `~`, variabili note, flussi NTFS
// (`file::$DATA`), punti e spazi finali, nomi 8.3 e nomi di dispositivo.
// Quello che non si puo' collocare con certezza viene marcato `ok: false`
// ("unplaceable"): il motore lo tratta come "fuori dal progetto", mai come "dentro".

import { compileGlob, matchGlob } from './glob'
import type { CompiledGlob } from './glob'
import type { PathClassId, Platform } from './types'

export type PathProblem =
  | 'empty'
  | 'control-chars'
  | 'too-long'
  | 'unknown-home'
  | 'unexpanded-variable'
  | 'drive-relative'
  | 'device-path'
  | 'device-name'
  | 'short-name'
  | 'no-base'

export type NormalizedPath = {
  raw: string
  platform: Platform
  ok: boolean
  problem: PathProblem | null
  /** Percorso assoluto con `/`, maiuscole originali (per i messaggi). */
  abs: string
  /** Radice per i messaggi, sempre con `/` finale: `/`, `C:/`, `//server/share/`. */
  rootDisplay: string
  /** Radice come chiave di confronto: `/`, `c:/`, `//server/share/`. */
  root: string
  /** Segmenti come chiave di confronto (minuscoli su Windows). */
  segments: string[]
  /** Segmenti con le maiuscole originali. */
  displaySegments: string[]
  /** Flusso NTFS rimosso (`$DATA`), se c'era. */
  stream: string | null
}

export type PathEnv = {
  platform: Platform
  /** Directory di lavoro assoluta. */
  cwd: string
  /** Home dell'utente ('' = ignota). */
  home: string
}

const MAX_PATH_CHARS = 4096

export const PROBLEM_TEXT: Readonly<Record<PathProblem, string>> = {
  empty: 'percorso vuoto',
  'control-chars': 'caratteri di controllo nel percorso',
  'too-long': 'percorso troppo lungo',
  'unknown-home': 'home sconosciuta (~)',
  'unexpanded-variable': 'variabile non risolvibile nel percorso',
  'drive-relative': "percorso relativo a un'unita' (C:file)",
  'device-path': 'percorso di dispositivo (\\\\.\\ o \\\\server)',
  'device-name': 'nome di dispositivo riservato (CON, NUL, ...)',
  'short-name': 'nome breve 8.3 non risolvibile (PROGRA~1)',
  'no-base': 'directory di lavoro non assoluta',
}

/** Windows se la cwd ha una lettera di unita' o e' UNC; altrimenti POSIX. */
export function detectPlatform(cwd: string): Platform {
  return /^[A-Za-z]:[\\/]/.test(cwd) || /^\\\\[^\\]/.test(cwd) ? 'win32' : 'posix'
}

const failed = (raw: string, platform: Platform, problem: PathProblem): NormalizedPath => ({
  raw,
  platform,
  ok: false,
  problem,
  abs: '',
  rootDisplay: '',
  root: '',
  segments: [],
  displaySegments: [],
  stream: null,
})

const VARIABLES = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}|\$env:([A-Za-z_][A-Za-z0-9_]*)|\$([A-Za-z_][A-Za-z0-9_]*)|%([A-Za-z_][A-Za-z0-9_]*)%/gi
const TILDE_USER = /^~[A-Za-z_][\w.-]*(?=[\\/]|$)/

/** Espande `~`, HOME/USERPROFILE/PWD; qualunque altra variabile e' non risolvibile. */
function expand(raw: string, env: PathEnv): string | PathProblem {
  // `$(pwd)/x`, `` `cmd`/x ``, `<(cmd)`: il percorso dipende dall'esecuzione, non lo
  // possiamo collocare. Meglio "non collocabile" (= fuori) che "relativo, quindi dentro".
  if (raw.includes('$(') || raw.includes('`') || /[<>]\(/.test(raw)) return 'unexpanded-variable'
  // `file::$DATA` e' un flusso NTFS, non la variabile $DATA: lo proteggo durante l'espansione.
  const STREAM_MARK = '\u0001'
  let text = env.platform === 'win32' ? raw.replace(/:(\$(?:DATA|INDEX_ALLOCATION|BITMAP))\b/gi, (_m, name: string) => ':' + STREAM_MARK + name.slice(1)) : raw
  if (text === '~' || text.startsWith('~/') || (env.platform === 'win32' && text.startsWith('~\\'))) {
    if (env.home === '') return 'unknown-home'
    text = env.home + text.slice(1)
  } else if (TILDE_USER.test(text)) {
    return 'unknown-home' // ~utente: non sappiamo risolverlo
  }
  const found = { problem: null as PathProblem | null }
  const replaced = text.replace(VARIABLES, (_all: string, braced?: string, psenv?: string, plain?: string, percent?: string) => {
    const name = (braced ?? psenv ?? plain ?? percent ?? '').toUpperCase()
    if ((name === 'HOME' || name === 'USERPROFILE') && env.home !== '') return env.home
    if (name === 'PWD' && env.cwd !== '') return env.cwd
    found.problem = name === 'HOME' || name === 'USERPROFILE' ? 'unknown-home' : 'unexpanded-variable'
    return ''
  })
  return found.problem ?? replaced.replaceAll(STREAM_MARK, '$')
}

type Split = { root: string; rootDisplay: string; rest: string } | PathProblem

/** Separa radice e resto; `base` serve ai percorsi relativi o "rooted" senza unita'. */
function splitRoot(text: string, env: PathEnv, base: NormalizedPath | null): Split {
  const relativeTo = (rest: string): Split => {
    if (base === null || !base.ok) return 'no-base'
    return { root: base.root, rootDisplay: base.rootDisplay, rest: base.displaySegments.join('/') + '/' + rest }
  }
  if (env.platform === 'posix') {
    if (text.startsWith('/')) return { root: '/', rootDisplay: '/', rest: text }
    return relativeTo(text)
  }
  // Windows: tutto con `/`, poi riconosco le forme (drive, UNC, MSYS, \\?\).
  let t = text.replace(/\\/g, '/')
  if (/^\/\/\.\//.test(t)) return 'device-path'
  t = t.replace(/^\/\/\?\/UNC\//i, '//').replace(/^\/\/\?\//, '')
  t = t.replace(/^\/(?:cygdrive|mnt)\/([A-Za-z])(?=\/|$)/, '$1:').replace(/^\/([A-Za-z])(?=\/|$)/, '$1:')
  const drive = /^([A-Za-z]):(\/|$)/.exec(t)
  if (drive !== null) {
    const letter = (drive[1] ?? '').toUpperCase()
    return { root: letter.toLowerCase() + ':/', rootDisplay: letter + ':/', rest: t.slice(2) }
  }
  if (/^[A-Za-z]:/.test(t)) return 'drive-relative'
  const unc = /^\/\/([^/]+)\/([^/]+)(?=\/|$)/.exec(t)
  if (unc !== null) {
    const server = unc[1] ?? ''
    const share = unc[2] ?? ''
    return {
      root: `//${server.toLowerCase()}/${share.toLowerCase()}/`,
      rootDisplay: `//${server}/${share}/`,
      rest: t.slice(unc[0].length),
    }
  }
  if (t.startsWith('//')) return 'device-path' // //server senza share
  if (t.startsWith('/')) {
    // "rooted" senza unita': la radice dell'unita' della cwd.
    if (base === null || !base.ok) return 'no-base'
    return { root: base.root, rootDisplay: base.rootDisplay, rest: t }
  }
  return relativeTo(t)
}

const SHORT_NAME = /^[^~]{1,6}~\d+(\.[^.]*)?$/
const DEVICE_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i

function normalizeWith(raw: string, env: PathEnv, base: NormalizedPath | null): NormalizedPath {
  const { platform } = env
  if (typeof raw !== 'string' || raw.trim() === '') return failed('', platform, 'empty')
  if (raw.length > MAX_PATH_CHARS) return failed(raw.slice(0, 80), platform, 'too-long')
  if (/[\u0000-\u001f]/.test(raw)) return failed(raw.replace(/[\u0000-\u001f]/g, '?'), platform, 'control-chars')

  const expanded = expand(raw, env)
  if (expanded === 'unknown-home' || expanded === 'unexpanded-variable') return failed(raw, platform, expanded)
  const split = splitRoot(expanded, env, base)
  if (typeof split === 'string') return failed(raw, platform, split)

  const isWin = platform === 'win32'
  const names: string[] = []
  const shown: string[] = []
  let stream: string | null = null
  for (const part of split.rest.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      names.pop() // sopra la radice si resta alla radice
      shown.pop()
      continue
    }
    let name = part
    if (isWin) {
      const colon = name.indexOf(':')
      if (colon !== -1) {
        stream = name.slice(colon + 1)
        name = name.slice(0, colon)
      }
      name = name.replace(/[. ]+$/, '') // Windows ignora punti e spazi finali
      if (name === '') continue
      if (SHORT_NAME.test(name)) return failed(raw, platform, 'short-name')
      if (DEVICE_NAME.test(name)) return failed(raw, platform, 'device-name')
    }
    shown.push(name)
    names.push(isWin ? name.toLowerCase() : name)
  }
  return {
    raw,
    platform,
    ok: true,
    problem: null,
    abs: split.rootDisplay + shown.join('/'),
    rootDisplay: split.rootDisplay,
    root: split.root,
    segments: names,
    displaySegments: shown,
    stream,
  }
}

/** La cwd come percorso normalizzato (base dei percorsi relativi); null se non assoluta. */
export function cwdBase(env: PathEnv): NormalizedPath | null {
  const base = normalizeWith(env.cwd, env, null)
  return base.ok ? base : null
}

/**
 * Normalizza `raw` in un percorso assoluto confrontabile.
 * `base`: directory da cui risolvere i percorsi relativi (default: la cwd);
 * serve al tracciamento di `cd` dentro un comando.
 */
export function normalizePath(raw: string, env: PathEnv, base?: NormalizedPath | null): NormalizedPath {
  return normalizeWith(raw, env, base === undefined ? cwdBase(env) : base)
}

/** `inner` sta dentro `outer` (o coincide)? Confronto per segmenti interi, mai per prefisso di stringa. */
export function isInside(inner: NormalizedPath, outer: NormalizedPath): boolean {
  if (!inner.ok || !outer.ok) return false
  if (inner.root !== outer.root) return false
  if (outer.segments.length > inner.segments.length) return false
  for (let i = 0; i < outer.segments.length; i += 1) if (inner.segments[i] !== outer.segments[i]) return false
  return true
}

/** Stessa posizione (stessa radice e segmenti)? */
export function samePath(a: NormalizedPath, b: NormalizedPath): boolean {
  return a.ok && b.ok && a.root === b.root && a.segments.length === b.segments.length && isInside(a, b)
}

// ---------------------------------------------------------------------------
// Classi di percorso

type ClassGlobs = Record<Exclude<PathClassId, 'policy-self'>, readonly string[]>

/** Segreti: credenziali, chiavi, token. Si valutano per segmento o per suffisso. */
export const PATH_CLASS_GLOBS: ClassGlobs = {
  secret: [
    '.env',
    '.env.*',
    '*.env',
    '*.pem',
    '*.key',
    '*.p12',
    '*.pfx',
    '*.jks',
    '*.keystore',
    '*.ppk',
    '*.kdbx',
    'id_rsa',
    'id_dsa',
    'id_ecdsa',
    'id_ed25519',
    '.ssh/**',
    '.gnupg/**',
    '.aws/credentials',
    '.aws/config',
    '.azure/**',
    '.config/gcloud/**',
    '.config/gh/hosts.yml',
    '.docker/config.json',
    '.kube/config',
    '.netrc',
    '_netrc',
    '.npmrc',
    '.pypirc',
    '.pgpass',
    '.my.cnf',
    '.git-credentials',
    '.htpasswd',
    '.vault-token',
    '.credentials.json',
    'credentials.json',
    'secrets.json',
    'secrets.yml',
    'secrets.yaml',
    'service-account*.json',
    'terraform.tfstate',
    '*.tfvars',
    'ntuser.dat*',
    'system32/config/*',
    'Library/Keychains/**',
    'AppData/Local/Google/Chrome/User Data/**',
    'AppData/Roaming/Mozilla/Firefox/Profiles/**',
  ],
  'dotfile-home': [
    '~/.*',
    '~/.*/**',
    '~/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/Startup/**',
    '~/Documents/WindowsPowerShell/**',
    '~/Documents/PowerShell/**',
  ],
  'claude-config': ['~/.claude/**', '~/.claude.json', '.claude/settings.json', '.claude/settings.local.json', '.claude/hooks/**', '.claude/plugins/**', '.mcp.json'],
  'git-internal': ['.git/hooks/**', '.git/config', '.git/info/**'],
  system: [
    '/etc/**',
    '/usr/**',
    '/bin/**',
    '/sbin/**',
    '/lib/**',
    '/lib32/**',
    '/lib64/**',
    '/boot/**',
    '/sys/**',
    '/proc/**',
    '/dev/**',
    '/System/**',
    '/Library/**',
    '/private/etc/**',
    '/var/lib/**',
    '*:/Windows/**',
    '*:/Program Files/**',
    '*:/Program Files (x86)/**',
    '*:/ProgramData/**',
    '*:/Recovery/**',
    '*:/System Volume Information/**',
  ],
}

/** File "modello" che contengono nomi da segreto ma non segreti: `.env.example`. */
export const SECRET_EXCEPTIONS: readonly string[] = ['*.example', '*.sample', '*.template', '*.dist', '*.defaults', 'example.env', '*.pub']

export const PATH_CLASS_IDS: readonly PathClassId[] = ['secret', 'dotfile-home', 'claude-config', 'git-internal', 'system', 'policy-self']

type CompiledClasses = Record<Exclude<PathClassId, 'policy-self'>, CompiledGlob[]>

let compiledClasses: CompiledClasses | null = null
let compiledExceptions: CompiledGlob[] | null = null

function compileList(globs: readonly string[]): CompiledGlob[] {
  const out: CompiledGlob[] = []
  for (const glob of globs) {
    const compiled = compileGlob(glob)
    if (!('error' in compiled)) out.push(compiled)
  }
  return out
}

function classes(): CompiledClasses {
  if (compiledClasses === null) {
    compiledClasses = {
      secret: compileList(PATH_CLASS_GLOBS.secret),
      'dotfile-home': compileList(PATH_CLASS_GLOBS['dotfile-home']),
      'claude-config': compileList(PATH_CLASS_GLOBS['claude-config']),
      'git-internal': compileList(PATH_CLASS_GLOBS['git-internal']),
      system: compileList(PATH_CLASS_GLOBS.system),
    }
    compiledExceptions = compileList(SECRET_EXCEPTIONS)
  }
  return compiledClasses
}

/** Dispositivi nulli/standard: non sono "scritture di sistema" da segnalare. */
export function isHarmlessDevice(text: string): boolean {
  return /^(?:\/dev\/(?:null|zero|full|stdin|stdout|stderr|tty|urandom|random|fd\/\d+)|nul|\$null|con)$/i.test(text.trim())
}

export type ClassifyEnv = {
  /** Home normalizzata, se nota. */
  home: NormalizedPath | null
  /** Percorsi protetti (file regole, cartella del plugin), normalizzati. */
  self: readonly NormalizedPath[]
}

/** Tag di classe per un percorso normalizzato. Un percorso non collocabile non ha tag. */
export function classifyPath(path: NormalizedPath, env: ClassifyEnv): PathClassId[] {
  if (!path.ok) return []
  const compiled = classes()
  const homeSegments = env.home !== null && env.home.ok ? env.home.segments : null
  const tags: PathClassId[] = []
  for (const id of Object.keys(compiled) as Array<keyof CompiledClasses>) {
    const globs = compiled[id]
    if (!globs.some(glob => matchGlob(glob, path, homeSegments))) continue
    if (id === 'secret') {
      const last = path.displaySegments[path.displaySegments.length - 1] ?? ''
      const probe: NormalizedPath = { ...path, displaySegments: [last], segments: [last.toLowerCase()] }
      const isException = (compiledExceptions ?? []).some(glob => matchGlob(glob, probe, null))
      if (isException) continue
    }
    tags.push(id)
  }
  if (env.self.some(self => isInside(path, self))) tags.push('policy-self')
  return tags
}

/**
 * Classificazione "per nome" di un percorso che non si sa collocare (variabile
 * non risolta, `~utente`...): le classi che dipendono solo dai nomi dei
 * segmenti (segreti, config di Claude, interni di git) valgono anche li'.
 * `$HOME/.ssh/id_rsa` con HOME ignota resta un segreto.
 */
export function classifyLoose(raw: string, platform: Platform): PathClassId[] {
  const parts = raw.replace(/\\/g, '/').split('/').filter(part => part !== '' && part !== '.' && part !== '..')
  if (parts.length === 0) return []
  const loose: NormalizedPath = {
    raw,
    platform,
    ok: true,
    problem: null,
    abs: '/' + parts.join('/'),
    rootDisplay: '/',
    root: '/',
    segments: parts.map(part => (platform === 'win32' ? part.toLowerCase() : part)),
    displaySegments: parts,
    stream: null,
  }
  return classifyPath(loose, { home: null, self: [] }).filter(tag => tag === 'secret' || tag === 'claude-config' || tag === 'git-internal')
}
