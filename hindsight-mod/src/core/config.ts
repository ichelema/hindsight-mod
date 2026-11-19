import type { FsPort, SessionPort } from '../ports/ports'

// Config effettiva (spec/fondamenta/spec.md §3–§6, ADR 0005): default del catalogo → /config → file del progetto.
// Niente hindsight.config.json di Trinity, niente variabili d'ambiente, niente api_url.

type Value = string | number | boolean | readonly string[] | null
type Kind = 'string' | 'number' | 'boolean' | 'list'
// free: il file del progetto la cambia; blocked: il file non la tocca (§4); down: flag che il file può solo abbassare (D1).
type Rule = 'free' | 'blocked' | 'down'
// valid riceve un valore che ha già il tipo di kind.
type Entry<T extends Value> = { kind: Kind; def: T; valid: (v: never) => boolean; project: Rule; sensitive: boolean }

const any = () => true
const entry = <T extends Value>(kind: Kind, def: T, more: Partial<Entry<T>> = {}): Entry<T> =>
  ({ kind, def, valid: any, project: 'free', sensitive: false, ...more })

const str = (def: string, more: Partial<Entry<string>> = {}) => entry('string', def, more)
const num = (def: number | null, valid: (v: number) => boolean = any) => entry<number | null>('number', def, { valid })
const bool = (def: boolean) => entry('boolean', def)
const list = (def: readonly string[], more: Partial<Entry<readonly string[]>> = {}) => entry('list', def, more)
const oneOf = <T extends string>(def: T, values: readonly T[], project: Rule = 'free') =>
  entry<T>('string', def, { valid: (v: string) => (values as readonly string[]).includes(v), project })

const MODES = ['off', 'shadow', 'live'] as const
export type Mode = (typeof MODES)[number]
const flag = () => oneOf<Mode>('off', MODES, 'down')
const filled = (v: string) => v.trim() !== ''
const positive = (v: number) => v > 0
const unit = (v: number) => v >= 0 && v <= 1
const blocked = { project: 'blocked' } as const
const secret = () => str('', { project: 'blocked', sensitive: true })

// Catalogo del §5: default = valore effettivo di oggi, salvo ADR 0014 (modello del filtro) e ADR 0015 (soglia di Jev).
// I campi nel manifest li aggiunge la issue di ogni area; null = «vuoto», cioè disattivo.
export const CATALOG = {
  knowledge_page_mode: flag(),
  failcheck_mode: flag(),
  recall_mode: flag(),
  retain_mode: flag(),
  api_base: str('http://127.0.0.1:8888/v1/default', { valid: filled, ...blocked }),
  core_bank: str('trinity-project', { valid: filled, ...blocked }),
  retain_bank: str('auto', blocked),
  recall_banks: list(['auto', 'core'], blocked),
  core_repo: str('github.com/ichelema/trinity', blocked),
  debug_log_enabled: bool(true),
  debug_log_dir: str('', blocked),
  openai_api_key: secret(),
  typesafe_api_key: secret(),
  anthropic_api_key: secret(),
  voyage_api_key: secret(),
  mental_models_inject_ids: list(['user-profile', 'project-conventions']),
  mental_models_inject_max_chars: num(9500),
  mental_model_inject_banks: list(['auto', 'core'], blocked),
  failcheck_window_hours: num(24),
  failcheck_timeout: num(3),
  failcheck_page_limit: num(100),
  recall_budget: oneOf('mid', ['low', 'mid', 'high']),
  recall_max_tokens: num(2048),
  recall_max_results: num(3),
  recall_max_results_multibank: num(5),
  recall_per_bank_candidates: num(6),
  recall_min_rerank_score: num(0.6),
  recall_min_semantic: num(null),
  recall_min_keyword: num(null),
  recall_min_reranker: num(0.45),
  recall_min_final: num(null),
  recall_types: list(['observation', 'world', 'experience'], {
    valid: (v: readonly string[]) => v.every(t => ['world', 'experience', 'observation'].includes(t)),
  }),
  recall_include_entities: bool(false),
  recall_min_prompt_chars: num(24),
  recall_max_prompt_chars: num(1500),
  recall_tags: list(['claude-code']),
  recall_tags_match: oneOf('any', ['any', 'all', 'any_strict', 'all_strict', 'exact']),
  recall_result_filter_enabled: bool(true),
  recall_result_filter_model: str('claude-haiku-5-5', { valid: filled }),
  recall_result_filter_timeout: num(10, positive),
  recall_result_filter_threshold: num(0.8, unit),
  recall_timeout: num(10, positive),
  recall_rerank_timeout: num(6, positive),
  retain_overlap_turns: num(1),
  retain_tool_calls: bool(false),
  retain_every_n_turns: num(3),
  retain_max_files: num(15),
  retain_max_cmds: num(10),
  retain_window_max_chars: num(10000, v => Number.isInteger(v) && v > 0),
  retain_gate_model: str('gpt-5.6-luna', { valid: filled }),
  retain_gate_timeout: num(20, positive),
  retain_jev_enabled: bool(true),
  retain_jev_threshold: num(0.49, unit),
  retain_jev_timeout: num(5, positive),
  consent_recall_high: oneOf('use', ['use', 'ask']),
  consent_recall_medium: oneOf('ask', ['ask', 'use', 'drop']),
  consent_retain_sure: oneOf('save', ['save', 'ask']),
  consent_retain_uncertain: oneOf('ask', ['ask', 'drop']),
  consent_invalidate_contradicted: oneOf('ask', ['ask', 'keep']),
}

type Catalog = typeof CATALOG
export type ConfigKey = keyof Catalog
export type Config = { readonly [K in ConfigKey]: Catalog[K]['def'] }

export const FLAGS = ['knowledge_page_mode', 'failcheck_mode', 'recall_mode', 'retain_mode'] as const

export type Source = 'config' | 'project'
export type Reason = 'unknown' | 'blocked' | 'invalid' | 'raise_not_allowed'
export type Ignored = { source: Source; key: string; reason: Reason }
export type Resolved = { config: Config; applied: Record<Source, Record<string, Value>>; ignored: Ignored[] }

const hasKind = (kind: Kind, v: unknown) =>
  kind === 'number' ? typeof v === 'number' && Number.isFinite(v)
  : kind === 'list' ? Array.isArray(v) && v.every(x => typeof x === 'string')
  : typeof v === kind

// /config non mostra i campi multiple (prova di ICH-235): una lista arriva come stringa con valori separati da virgola.
const splitList = (v: string) => v.split(',').map(x => x.trim()).filter(x => x !== '')

// Precedenza del §3: ogni fonte parte dal valore sotto. Un null lascia il valore sotto senza finire tra le ignorate.
export function resolveConfig(options: Readonly<Record<string, unknown>>, project: Readonly<Record<string, unknown>> | undefined): Resolved {
  const config: Record<string, Value> = Object.fromEntries(Object.entries(CATALOG).map(([k, e]) => [k, e.def]))
  const applied: Resolved['applied'] = { config: {}, project: {} }
  const ignored: Ignored[] = []
  const take = (source: Source, values: Readonly<Record<string, unknown>>) => {
    for (const [key, raw] of Object.entries(values)) {
      if (raw === null || raw === undefined) continue
      if (!Object.hasOwn(CATALOG, key)) {
        ignored.push({ source, key, reason: 'unknown' })
        continue
      }
      const e: Entry<Value> = CATALOG[key as ConfigKey]
      const v = source === 'config' && e.kind === 'list' && typeof raw === 'string' ? splitList(raw) : raw
      const reason: Reason | undefined =
        source === 'project' && e.project === 'blocked' ? 'blocked'
        : !hasKind(e.kind, v) || !e.valid(v as never) ? 'invalid'
        : source === 'project' && e.project === 'down' && MODES.indexOf(v as Mode) > MODES.indexOf(config[key] as Mode) ? 'raise_not_allowed'
        : undefined
      if (reason) {
        ignored.push({ source, key, reason })
        continue
      }
      config[key] = v as Value
      applied[source][key] = v as Value
    }
  }
  take('config', options)
  if (project) take('project', project)
  return { config: config as Config, applied, ignored }
}

export const PROJECT_FILE = 'hindsight-mod.json'
export type FileStatus = 'read' | 'absent' | 'unreadable' | 'invalid_json' | 'not_object' | 'no_root'
export type ProjectFile = { path: string; status: FileStatus; values?: Record<string, unknown> }

// Lettore del file di progetto: con force legge sempre; senza, legge solo se la radice o mtimeMs e size di $.fs.stat
// sono cambiati, altrimenti restituisce undefined. Non lancia mai: un file che non si legge vale come assente.
export function projectFileReader() {
  let seen: string | undefined
  return async (fs: FsPort, session: SessionPort, force: boolean): Promise<ProjectFile | undefined> => {
    let dir: string
    try {
      // Radice git (in un worktree quella del working tree principale); fuori da git, o se repo() rifiuta, la radice della sessione.
      dir = (await session.repo().catch(() => null))?.root ?? (await session.root())
    } catch {
      if (!force && seen === '') return undefined
      seen = ''
      return { path: '', status: 'no_root' }
    }
    const path = `${dir.replace(/[\\/]+$/, '')}/${PROJECT_FILE}`
    const stat = await fs.stat(path).catch(() => undefined)
    const key = `${path}\n${stat ? `${stat.mtimeMs}:${stat.size}` : 'absent'}`
    if (!force && key === seen) return undefined
    seen = key
    if (!stat) return { path, status: 'absent' }
    let text: string
    try {
      text = await fs.read(path)
    } catch {
      return { path, status: 'unreadable' }
    }
    let values: unknown
    try {
      values = JSON.parse(text)
    } catch {
      return { path, status: 'invalid_json' }
    }
    if (values === null || typeof values !== 'object' || Array.isArray(values)) return { path, status: 'not_object' }
    return { path, status: 'read', values: values as Record<string, unknown> }
  }
}

// Campi dell'evento config (§10): le chiavi sensitive compaiono solo come set o unset, le ignorate senza valore.
export function configEvent(r: Resolved, file: ProjectFile) {
  const shown = (values: Record<string, Value>) =>
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, CATALOG[k as ConfigKey].sensitive ? (v === '' ? 'unset' : 'set') : v]))
  const secrets = (Object.keys(CATALOG) as ConfigKey[]).filter(k => CATALOG[k].sensitive).map(k => [k, r.config[k]] as const)
  return {
    file: { path: file.path, status: file.status },
    applied: { config: shown(r.applied.config), project: shown(r.applied.project) },
    ignored: r.ignored,
    flags: Object.fromEntries(FLAGS.map(k => [k, r.config[k]])),
    secrets: shown(Object.fromEntries(secrets)),
  }
}
