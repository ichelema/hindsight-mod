// Supporto ai test (non e' un *.test.ts: il runner lo ignora come test, ma i file di
// test lo importano). Contiene un file system in memoria che risponde agli eventi
// `fs.*` di `$.fs`, e le risposte minime di tutto cio' che l'adapter chiama.
//
// Il kit di test non ha un `mock.fs`: ogni chiamata di `$` e' un evento, e il test
// ci si appoggia con `on('fs.stat', ...)`. Gli hook del test stanno SOTTO tutti i
// plugin, quindi il plugin in prova li raggiunge come raggiungerebbe il motore.

import type { On, PromptAutocompleteInput, PromptAutocompleteResult } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { fnv1a } from '../hooks/core/text'

export type Node =
  | { kind: 'dir' }
  | { kind: 'file'; text: string; mtimeMs: number }
  | { kind: 'link'; to: string }

export type Tree = Record<string, string | Node>

export type Harness = {
  root: string
  /** Percorsi passati a fs.read / fs.list / fs.stat, in ordine. */
  reads: string[]
  lists: string[]
  stats: string[]
  logs: string[]
  toasts: string[]
  registered: string[]
  fills: { text: string; mode: string }[]
  /** Cio' che e' arrivato in fondo alla catena di prompt.submit. */
  delivered: { text: string; context: readonly string[] | undefined }[]
  /** Scrive (o riscrive) un file, con un mtime nuovo. */
  put: (rel: string, text: string) => void
  remove: (rel: string) => void
  /** `$.store` in memoria (valori passati per JSON, come fa il motore). */
  store: Map<string, unknown>
  /** Sposta l'orologio finto. */
  advance: (ms: number) => void
}

export type HarnessOptions = {
  /**
   * Radice come la dichiara la sessione. Default: /work/proj. Deve essere assoluta per il sistema
   * che esegue i test: gli eventi `fs.*` arrivano al test gia' risolti rispetto alla cartella di
   * lavoro, quindi qui non si puo' simulare `C:\\...` (lo coprono i test puri di paths.ts).
   */
  root?: string
  fill?: { isFilled: boolean; refusal?: 'no_composer' | 'dialog' }
  store?: Record<string, unknown>
  /** Fa fallire `clock.now` (per provare i percorsi d'errore). */
  clockFails?: boolean
  /** Fa fallire `session.root`. */
  rootFails?: boolean
  /** Rifiuta `$.command.register` (nome gia' preso, sessione senza comandi...). */
  registerFails?: boolean
  now?: number
  /** Righe di completamento che il "motore" mette per prime a prompt.autocomplete. */
  engineSuggestions?: { text: string }[]
  /** Sezioni che il "motore" restituisce a prompt.compose. */
  engineSections?: { id: string; text: string; scope: 'shared' | 'session' }[]
}

const fwd = (p: string): string => p.replace(/\\/g, '/')

/** Appiattisce `a/../b` e `a/./b`. */
function fold(p: string): string {
  const out: string[] = []
  for (const s of fwd(p).split('/')) {
    if (s === '' || s === '.') continue
    if (s === '..') out.pop()
    else out.push(s)
  }
  return '/' + out.join('/')
}

export const DEFAULT_ENGINE_SECTIONS = [
  { id: 'intro', text: 'You are an assistant.', scope: 'shared' as const },
  { id: 'tone', text: 'Be concise.', scope: 'shared' as const },
  { id: 'env_info_simple', text: 'cwd: /work/proj', scope: 'session' as const },
]

export function mountWorld(on: On, tree: Tree, options: HarnessOptions = {}): Harness {
  const root = options.root ?? '/work/proj'
  const rootNorm = fold(root)
  const nodes = new Map<string, Node>()
  let clockTick = 1_000
  const h: Harness = {
    root, reads: [], lists: [], stats: [], logs: [], toasts: [], registered: [], fills: [], delivered: [],
    put: () => undefined, remove: () => undefined,
    store: new Map(Object.entries(options.store ?? {})),
    advance: () => undefined,
  }
  let now = options.now ?? 1_700_000_000_000
  h.advance = ms => { now += ms }

  const abs = (rel: string): string => fold(`${rootNorm}/${rel}`)
  /** Le cartelle intermedie esistono implicitamente, come quando si crea un file con mkdir -p. */
  const ensureDirs = (p: string): void => {
    const parts = p.split('/').filter(Boolean)
    for (let i = 1; i < parts.length; i++) {
      const dir = '/' + parts.slice(0, i).join('/')
      if (!nodes.has(dir)) nodes.set(dir, { kind: 'dir' })
    }
  }
  const set = (rel: string, v: string | Node): void => {
    ensureDirs(abs(rel))
    if (typeof v === 'string') {
      clockTick += 1
      nodes.set(abs(rel), { kind: 'file', text: v, mtimeMs: clockTick })
    } else if (v.kind === 'link') nodes.set(abs(rel), { kind: 'link', to: fold(v.to.startsWith('/') ? v.to : `${rootNorm}/${v.to}`) })
    else nodes.set(abs(rel), v)
  }
  nodes.set(rootNorm, { kind: 'dir' })
  for (const [rel, v] of Object.entries(tree)) set(rel, v)
  h.put = (rel, text) => set(rel, text)
  h.remove = rel => { nodes.delete(abs(rel)) }

  const realOf = (p: string): string => {
    let cur = p
    for (let i = 0; i < 8; i++) {
      const n = nodes.get(cur)
      if (n?.kind !== 'link') return cur
      cur = n.to
    }
    return cur
  }
  const out = (p: string): string => p
  const lookup = (path: string): string => fold(path.startsWith('/') ? path : `${rootNorm}/${path}`)

  on('session.root', () => (options.rootFails === true ? { deny: 'no root' } : { value: root }))
  on('clock.now', () => (options.clockFails === true ? { deny: 'no clock' } : { value: now }))
  on('store.get', (_$, e) => ({ value: h.store.get(e.key) }))
  on('store.set', (_$, e) => { h.store.set(e.key, JSON.parse(JSON.stringify(e.value))); return { value: undefined } })
  on('store.delete', (_$, e) => { h.store.delete(e.key); return { value: undefined } })
  on('store.keys', () => ({ value: [...h.store.keys()] }))
  on('fs.stat', (_$, e) => {
    h.stats.push(e.path)
    const p = lookup(e.path)
    const node = nodes.get(p)
    if (node === undefined) return { deny: 'ENOENT' }
    const real = realOf(p)
    const target = nodes.get(real)
    const isLink = node.kind === 'link'
    if (target === undefined) return { value: { kind: 'other' as const, size: 0, mtimeMs: 0, isLink } }
    const base =
      target.kind === 'file'
        ? { kind: 'file' as const, size: target.text.length, mtimeMs: target.mtimeMs, isLink }
        : { kind: target.kind === 'dir' ? ('dir' as const) : ('other' as const), size: 0, mtimeMs: 0, isLink }
    return { value: e.resolve ? { ...base, realPath: out(real) } : base }
  })
  on('fs.list', (_$, e) => {
    h.lists.push(e.path)
    const dir = realOf(lookup(e.path))
    if (nodes.get(dir)?.kind !== 'dir') return { deny: 'ENOTDIR' }
    const entries = []
    for (const [p, n] of nodes) {
      if (p === dir || !p.startsWith(dir === '/' ? '/' : `${dir}/`)) continue
      const rest = p.slice(dir === '/' ? 1 : dir.length + 1)
      if (rest.includes('/')) continue
      entries.push(
        n.kind === 'file'
          ? { name: rest, kind: 'file' as const, size: n.text.length, mtimeMs: n.mtimeMs, isLink: false }
          : n.kind === 'dir'
            ? { name: rest, kind: 'dir' as const, size: 0, mtimeMs: 0, isLink: false }
            : { name: rest, kind: 'other' as const, size: 0, mtimeMs: 0, isLink: true },
      )
    }
    return { value: entries }
  })
  on('fs.read', (_$, e) => {
    h.reads.push(e.path)
    const node = nodes.get(realOf(lookup(e.path)))
    return node?.kind === 'file' ? { value: node.text } : { deny: 'ENOENT' }
  })

  on('ui.log', (_$, e) => { h.logs.push(e.text); return { value: undefined } })
  on('ui.toast', (_$, e) => { h.toasts.push(e.text); return { value: undefined } })
  on('command.register', (_$, e) => {
    if (options.registerFails === true) return { deny: 'nome gia\' preso' }
    h.registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('prompt.fill', (_$, e) => {
    h.fills.push({ text: e.text, mode: e.mode })
    return options.fill ?? { isFilled: true }
  })

  // Il "motore" in fondo alle catene.
  const engine = options.engineSections ?? DEFAULT_ENGINE_SECTIONS
  on('prompt.compose', () => ({ sections: engine }))
  on('prompt.submit', (_$, e) => {
    h.delivered.push({ text: e.text, context: e.context })
    return e.context === undefined ? { text: e.text } : { text: e.text, context: e.context }
  })
  on('prompt.autocomplete', () => ({ suggestions: options.engineSuggestions ?? [] }))
  on('prompt.mention', () => ({ type: 'file' as const }))
  on('session.start', (_$, e) => ({ cwd: e.cwd }))
  on('classic.SessionStart', () => ({}))
  on('classic.PreCompact', () => ({}))
  return h
}

/** Il fatto di sistema con cui il motore chiama `prompt.compose`. */
export function composeInput(traits: ('bare' | 'lean' | 'sdk-preset')[] = []) {
  return {
    model: 'claude-test',
    promptModel: 'claude-test',
    surfaces: ['terminal' as const],
    tools: ['Read', 'Bash'],
    outputStyle: null,
    traits,
  }
}

/** `prompt.submit` come lo solleva il motore per il tasto Invio della persona. */
export function submitInput(text: string, originKind: 'composer' | 'peer' | 'sdk' | 'task-notification' = 'composer') {
  return { text, wait: false, origin: { kind: originKind } as never }
}

/** `command.run` come lo solleva il motore per `/macro <args>`. */
export function macroCall(args: string, command = 'macro') {
  return { command, args, origin: { kind: 'composer' } as never, presentation: { isFullscreen: false, columns: 80 } }
}

/** Il file delle convenzioni in forma di albero di prova. */
export const CONV = 'CONVENTIONS.md'

/** Cartella macro tipica per i test. */
export const MACROS: Tree = {
  '.claude/macros/review.md': '<!-- desc: Revisione rapida -->\nLeggi il diff e commenta.',
  '.claude/macros/fix.md': 'Correggi il bug. Poi !review',
  '.claude/macros/snippets.txt': 'todo: lista delle cose da fare\nsig: Grazie,\\nMarco',
}

/** La chiave di $.store per lo snapshot del progetto (stessa regola di register.ts). */
export function snapshotKeyFor(root: string): string {
  return `snapshot:${fnv1a(root.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase())}`
}

type AutocompleteCall = (e: PromptAutocompleteInput) => Promise<PromptAutocompleteResult>

/**
 * Solleva `prompt.autocomplete` come farebbe il motore mentre si digita. Il tipo `Engine` del
 * kit NON elenca questo evento tra le chiamate di `$.prompt` (solo submit, fill, suggest, compose,
 * mention...), ma a runtime (2.1.296) l'evento arriva alla catena come gli altri: lo si chiama
 * con un cast esplicito invece di nascondere il fatto. Se una versione futura lo togliesse, i
 * test di autocompletamento fallirebbero qui, con questo commento sotto gli occhi.
 */
export function autocomplete($: Engine, token: string): Promise<PromptAutocompleteResult> {
  const call = ($.prompt as unknown as { autocomplete: AutocompleteCall }).autocomplete
  return call({ text: token, cursor: token.length, token, start: 0 })
}
