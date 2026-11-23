// Sicurezza dei percorsi, tutta in funzioni pure.
//
// Strategia a due livelli (la stessa che consiglia il d.ts per `$.fs.stat`):
//   1. QUI: analisi lessicale. Scarta tutto cio' che e' ambiguo o pericoloso per
//      sola ortografia (UNC, `..`, drive relativi, stream NTFS, nomi riservati...)
//      e calcola un percorso assoluto normalizzato dentro la radice.
//   2. In register.ts: `$.fs.stat(path, { resolve: true })` risolve i link
//      simbolici e `isInsideRoot` confronta i percorsi reali (lista di consenso
//      sul percorso reale: l'unica forma robusta; le liste di rifiuto sulle
//      ortografie sono solo "best effort").
//
// L'analisi vale in modo identico su Linux e Windows: si trattano SEMPRE entrambi
// i separatori come separatori, perche' l'utente puo' incollare un percorso di
// una piattaforma sull'altra.

import { hasHiddenChars } from './text'

export type PathReason =
  | 'empty' | 'too-long' | 'control-char' | 'unc' | 'drive-relative' | 'tilde'
  | 'colon' | 'invalid-char' | 'trailing-dot-space' | 'reserved-name'
  | 'outside' | 'bad-root'

export type PathVerdict =
  | { ok: true; abs: string; rel: string }
  | { ok: false; reason: PathReason; detail?: string }

const MAX_PATH_CHARS = 400
const MAX_SEGMENT_CHARS = 255

type RootInfo = {
  /** Parte iniziale nella grafia originale: `C:`, `//server/share` o vuota. */
  prefix: string
  segments: string[]
  /** Windows (lettera di unita' o UNC): i confronti ignorano le maiuscole. */
  isWin: boolean
}

/** `\\?\C:\x`, `\\?\UNC\srv\sh\x` e `\\.\` tornano alla forma ordinaria. */
function stripDevicePrefix(p: string): string {
  const m = /^\/\/[?.]\/(UNC\/)?/i.exec(p)
  if (!m) return p
  return m[1] ? '//' + p.slice(m[0].length) : p.slice(m[0].length)
}

function parseRoot(root: string): RootInfo | undefined {
  const p = stripDevicePrefix(root.replace(/\\/g, '/'))
  const drive = /^([A-Za-z]:)(?:\/|$)/.exec(p)
  if (drive?.[1]) {
    return { prefix: drive[1], segments: p.slice(3).split('/').filter(Boolean), isWin: true }
  }
  if (p.startsWith('//')) {
    const parts = p.split('/').filter(Boolean)
    if (parts.length < 2) return undefined
    return { prefix: `//${parts[0]}/${parts[1]}`, segments: parts.slice(2), isWin: true }
  }
  if (p.startsWith('/')) return { prefix: '', segments: p.split('/').filter(Boolean), isWin: false }
  return undefined // una radice relativa non ha senso: e' un errore di chi chiama
}

const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|com[1-9\u00b9\u00b2\u00b3]|lpt[1-9\u00b9\u00b2\u00b3])$/i

/** Controlli per segmento, validi su QUALSIASI piattaforma (si protegge anche l'utente Windows). */
function segmentProblem(seg: string): PathReason | undefined {
  if (seg.length > MAX_SEGMENT_CHARS) return 'too-long'
  if (seg.includes(':')) return 'colon' // stream NTFS (file.txt:flusso), schemi URL (file:///...)
  if (/[<>"|?*]/.test(seg)) return 'invalid-char'
  if (/[. ]$/.test(seg)) return 'trailing-dot-space' // Win32 li elimina: `foo.` e `foo ` sono `foo`
  const base = (seg.split('.')[0] ?? '').replace(/ +$/, '')
  if (RESERVED.test(base)) return 'reserved-name' // CON, NUL, COM1, "nul.txt"...
  return undefined
}

function sameSegment(a: string, b: string, ci: boolean): boolean {
  return ci ? a.toLowerCase() === b.toLowerCase() : a === b
}

/** Applica `.` e `..` lessicalmente; `undefined` se si esce sopra la base. */
function foldDots(segs: string[]): string[] | undefined {
  const out: string[] = []
  for (const s of segs) {
    if (s === '.' || s === '') continue
    if (s === '..') {
      if (out.length === 0) return undefined
      out.pop()
    } else out.push(s)
  }
  return out
}

/**
 * Risolve `input` (relativo o assoluto, con `/` o `\`) dentro la radice `root`.
 * Non tocca il file system: restituisce `abs` (da passare a `$.fs.*`) e `rel`
 * (per mostrarlo e per i controlli sui nomi sensibili).
 */
export function resolveProjectPath(root: string, input: string): PathVerdict {
  const info = parseRoot(root)
  if (!info) return { ok: false, reason: 'bad-root' }
  if (input === '' || input.trim() === '') return { ok: false, reason: 'empty' }
  if (input.length > MAX_PATH_CHARS) return { ok: false, reason: 'too-long' }
  if (hasHiddenChars(input)) return { ok: false, reason: 'control-char' }

  const p = input.replace(/\\/g, '/')
  if (p.startsWith('//')) return { ok: false, reason: 'unc' } // include \\srv\sh, \\?\, \\.\ e `//x`
  if (p.startsWith('~')) return { ok: false, reason: 'tilde' } // la tilde non si espande: meglio dirlo

  let relSegs: string[]
  const driveMatch = /^([A-Za-z]):(.*)$/.exec(p)
  if (driveMatch) {
    // `C:foo` (relativo al "cwd di C:") e' ambiguo per definizione.
    if (!(driveMatch[2] ?? '').startsWith('/')) return { ok: false, reason: 'drive-relative' }
    if (!info.isWin || info.prefix.toLowerCase() !== `${driveMatch[1]}:`.toLowerCase()) {
      return { ok: false, reason: 'outside' }
    }
    const folded = foldDots((driveMatch[2] ?? '').split('/'))
    if (!folded) return { ok: false, reason: 'outside' }
    const rest = stripRoot(folded, info)
    if (!rest) return { ok: false, reason: 'outside' }
    relSegs = rest
  } else if (p.startsWith('/')) {
    // Radice senza unita': su Windows non si sa a quale disco si riferisca.
    if (info.isWin) return { ok: false, reason: 'outside' }
    const folded = foldDots(p.split('/'))
    if (!folded) return { ok: false, reason: 'outside' }
    const rest = stripRoot(folded, info)
    if (!rest) return { ok: false, reason: 'outside' }
    relSegs = rest
  } else {
    const folded = foldDots(p.split('/'))
    if (!folded) return { ok: false, reason: 'outside' } // `..` sopra la radice del progetto
    relSegs = folded
  }

  if (relSegs.length === 0) return { ok: false, reason: 'empty', detail: 'e\u0027 la radice stessa' }
  for (const seg of relSegs) {
    const problem = segmentProblem(seg)
    if (problem) return { ok: false, reason: problem, detail: seg }
  }
  const rel = relSegs.join('/')
  const abs = `${info.prefix}/${[...info.segments, ...relSegs].join('/')}`
  return { ok: true, abs, rel }
}

/** Toglie i segmenti della radice dalla testa di un percorso assoluto; `undefined` se non la prefissa. */
function stripRoot(segs: string[], info: RootInfo): string[] | undefined {
  if (segs.length < info.segments.length) return undefined
  for (let i = 0; i < info.segments.length; i++) {
    if (!sameSegment(segs[i] ?? '', info.segments[i] ?? '', info.isWin)) return undefined
  }
  return segs.slice(info.segments.length)
}

/** Forma canonica per confrontare percorsi REALI (quelli restituiti da `fs.stat`). */
function canon(p: string): { segs: string[]; isWin: boolean } {
  const q = stripDevicePrefix(p.replace(/\\/g, '/'))
  const isWin = /^[A-Za-z]:/.test(q) || q.startsWith('//')
  return { segs: q.split('/').filter(Boolean), isWin }
}

/**
 * Se `real` e' la radice o sta sotto di essa restituisce la parte relativa
 * (`''` per la radice stessa, altrimenti `a/b/c` con le maiuscole di `real`),
 * altrimenti `undefined`. Si confrontano SEGMENTI interi, non prefissi di
 * stringa: `/proj-evil` non e' dentro `/proj`. Su percorsi Windows (lettera di
 * unita' o UNC) le maiuscole non contano.
 */
export function relativeUnder(rootReal: string, real: string): string | undefined {
  const r = canon(rootReal)
  const c = canon(real)
  if (r.isWin !== c.isWin || c.segs.length < r.segs.length) return undefined
  // Un percorso reale ha gia' `.` e `..` risolti: se ne contiene, qualcosa non torna e si rifiuta.
  if (c.segs.some(s => s === '..' || s === '.') || r.segs.some(s => s === '..' || s === '.')) return undefined
  for (let i = 0; i < r.segs.length; i++) {
    if (!sameSegment(c.segs[i] ?? '', r.segs[i] ?? '', r.isWin)) return undefined
  }
  return c.segs.slice(r.segs.length).join('/')
}

/** `real` e' la radice o sta sotto di essa? */
export function isInsideRoot(rootReal: string, real: string): boolean {
  return relativeUnder(rootReal, real) !== undefined
}

// --- file sensibili ---------------------------------------------------------

const SENSITIVE_DIRS = new Set(['.ssh', '.aws', '.gnupg', '.kube', '.git', '.docker'])
const SENSITIVE_NAMES = new Set([
  '.npmrc', '.pypirc', '.netrc', '.git-credentials', '.htpasswd', 'credentials',
  'credentials.json', 'secrets.json', 'secrets.yaml', 'secrets.yml', 'secrets.toml',
  'terraform.tfstate', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519',
])
const SENSITIVE_EXT = /\.(pem|key|p12|pfx|jks|keystore|kdbx|tfvars)$/i
// `.env` e `.env.local` si, `.env.example` no: sono modelli senza segreti.
const ENV_FILE = /^\.env(\..+)?$/i
const ENV_TEMPLATE = /\.(example|sample|template|dist)$/i

/**
 * Se il percorso (anche reale, dopo i link) indica materiale sensibile restituisce
 * un'etichetta da mostrare, altrimenti `undefined`. Lista di rifiuto: e' un secondo
 * livello di cintura e bretelle, non sostituisce le regole di permesso del motore.
 */
export function sensitiveReason(path: string): string | undefined {
  const segs = path.replace(/\\/g, '/').split('/').filter(Boolean)
  const name = (segs[segs.length - 1] ?? '').toLowerCase()
  for (const seg of segs.slice(0, -1)) {
    if (SENSITIVE_DIRS.has(seg.toLowerCase())) return `cartella ${seg}`
  }
  if (ENV_FILE.test(name) && !ENV_TEMPLATE.test(name)) return `file ${name}`
  if (SENSITIVE_NAMES.has(name)) return `file ${name}`
  if (SENSITIVE_EXT.test(name)) return `file ${name}`
  return undefined
}
