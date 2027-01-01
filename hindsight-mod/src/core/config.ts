import type { FsPort, SessionPort } from '../ports/ports'

// Config effettiva (spec/fondamenta/spec.md §3–§6, ADR 0005): default del catalogo → /config → file del progetto.
// Niente hindsight.config.json di Trinity, niente variabili d'ambiente, niente api_url.

type Value = string | number | boolean | readonly unknown[] | null
// objects: lista di oggetti. Le voci non si controllano qui: una voce malformata resta nella lista (spec comandi §3).
type Kind = 'string' | 'number' | 'boolean' | 'list' | 'objects'
// free: il file del progetto la cambia; blocked: il file non la tocca (§4); down: flag che il file può solo abbassare (D1);
// only: vale solo nel file del progetto, perché /config non accetta oggetti (§3).
type Rule = 'free' | 'blocked' | 'down' | 'only'
// valid riceve un valore che ha già il tipo di kind. text: numero che arriva anche come testo, con il testo vuoto per null.
type Entry<T extends Value> = { kind: Kind; def: T; valid: (v: never) => boolean; project: Rule; sensitive: boolean; text?: boolean }

const any = () => true
const entry = <T extends Value>(kind: Kind, def: T, more: Partial<Entry<T>> = {}): Entry<T> =>
  ({ kind, def, valid: any, project: 'free', sensitive: false, ...more })

const str = (def: string, more: Partial<Entry<string>> = {}) => entry('string', def, more)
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
// ADR 0018: un conteggio che non è un intero almeno pari a min lascia il valore sotto.
const count = (def: number, min: number) => entry<number>('number', def, { valid: (v: number) => Number.isInteger(v) && v >= min })
// /config non svuota un campo numerico già impostato (provato dal vivo con 2.1.331, ICH-246): una soglia «numero o vuoto»
// ha un campo stringa, con la stringa vuota per «nessuna soglia» (fondamenta §3). La stessa regola vale nel file del
// progetto (decisione dell'utente del 2026-11-24).
const floor = (def: number | null, valid: (v: number) => boolean = any) => entry<number | null>('number', def, { text: true, valid })
const blocked = { project: 'blocked' } as const
const secret = () => str('', { project: 'blocked', sensitive: true })
// ADR 0029: un parser URL toglie i segmenti . e .., anche scritti %2E: quel nome non indirizza né un bank né una pagina.
// Vale il nome come va nell'URL: dopo il trim del §7 per i bank da risolvere, alla lettera per core_bank e per gli id.
export const dotSegment = (name: string) => name === '.' || name === '..'
const bankName = (v: string) => !dotSegment(v.trim())
const bankNames = (v: readonly string[]) => v.every(bankName)

// Catalogo del §5: default = valore effettivo di oggi, salvo ADR 0014 (modello del filtro) e ADR 0015 (soglia di Jev).
// I campi nel manifest li aggiunge la issue di ogni area; null = «vuoto», cioè disattivo.
export const CATALOG = {
  knowledge_page_mode: flag(),
  failcheck_mode: flag(),
  recall_mode: flag(),
  retain_mode: flag(),
  api_base: str('http://127.0.0.1:8888/v1/default', { valid: filled, ...blocked }),
  core_bank: str('trinity-project', { valid: (v: string) => filled(v) && !dotSegment(v), ...blocked }),
  retain_bank: str('auto', { valid: bankName, ...blocked }),
  recall_banks: list(['auto', 'core'], { valid: bankNames, ...blocked }),
  core_repo: str('github.com/ichelema/trinity', blocked),
  debug_log_enabled: bool(true),
  debug_log_dir: str('', blocked),
  // spec/ui/spec.md §12: auto apre l'Inspector anche da solo.
  debug_panel: oneOf('command', ['command', 'auto']),
  openai_api_key: secret(),
  typesafe_api_key: secret(),
  anthropic_api_key: secret(),
  voyage_api_key: secret(),
  mental_models_inject_ids: list(['user-profile', 'project-conventions'], { valid: (v: readonly string[]) => !v.some(dotSegment) }),
  // ADR 0018: un tetto che non è un intero maggiore di 0 lascia il valore sotto.
  mental_models_inject_max_chars: entry<number>('number', 9500, { valid: (v: number) => Number.isInteger(v) && v > 0 }),
  mental_model_inject_banks: list(['auto'], { valid: bankNames, ...blocked }),
  mental_models: entry<readonly unknown[]>('objects', [], { project: 'only' }),
  // Il failcheck fa i conti con questi tre valori: mai null.
  failcheck_window_hours: entry<number>('number', 24, { valid: positive }),
  failcheck_timeout: entry<number>('number', 3, { valid: positive }),
  // ADR 0030: /operations vuole limit al massimo 100; il failcheck usa max(1, parte intera).
  failcheck_page_limit: entry<number>('number', 100, { valid: (v: number) => Math.trunc(v) <= 100 }),
  recall_budget: oneOf('mid', ['low', 'mid', 'high']),
  // Il recall fa i conti con recall_max_tokens, recall_max_results, recall_per_bank_candidates, recall_min_prompt_chars,
  // recall_max_prompt_chars, recall_timeout e recall_rerank_timeout: mai null.
  recall_max_tokens: entry<number>('number', 2048),
  recall_max_results: count(3, 1),
  // Vuoto: vale recall_max_results (spec recall §7).
  recall_max_results_multibank: floor(5, v => Number.isInteger(v) && v > 0),
  recall_per_bank_candidates: count(6, 1),
  recall_min_rerank_score: floor(0.6),
  recall_min_semantic: floor(null),
  recall_min_keyword: floor(null),
  recall_min_reranker: floor(0.45),
  recall_min_final: floor(null),
  recall_types: list(['observation', 'world', 'experience'], {
    valid: (v: readonly string[]) => v.every(t => ['world', 'experience', 'observation'].includes(t)),
  }),
  recall_include_entities: bool(false),
  recall_min_prompt_chars: count(24, 0),
  recall_max_prompt_chars: count(1500, 1),
  recall_tags: list(['claude-code']),
  recall_tags_match: oneOf('any', ['any', 'all', 'any_strict', 'all_strict', 'exact']),
  recall_result_filter_enabled: bool(true),
  recall_result_filter_model: str('claude-haiku-5-5', { valid: filled }),
  // Il filtro fa i conti con timeout e soglia: mai null.
  recall_result_filter_timeout: entry<number>('number', 10, { valid: positive }),
  recall_result_filter_threshold: entry<number>('number', 0.8, { valid: unit }),
  recall_timeout: entry<number>('number', 10, { valid: positive }),
  recall_rerank_timeout: entry<number>('number', 6, { valid: positive }),
  retain_overlap_turns: count(1, 0),
  retain_tool_calls: bool(false),
  retain_every_n_turns: count(3, 1),
  retain_max_files: count(15, 1),
  retain_max_cmds: count(10, 1),
  // ADR 0032: sotto 30 l'intestazione del contenuto da sola supera il budget.
  retain_window_max_chars: count(10000, 30),
  retain_gate_model: str('gpt-5.6-luna', { valid: filled }),
  // I candidati del retain fanno i conti con retain_gate_timeout: mai null.
  retain_gate_timeout: entry<number>('number', 20, { valid: positive }),
  retain_jev_enabled: bool(true),
  // Jev fa i conti con la soglia e il timeout: mai null.
  retain_jev_threshold: entry<number>('number', 0.49, { valid: unit }),
  retain_jev_timeout: entry<number>('number', 5, { valid: positive }),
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
  : kind === 'objects' ? Array.isArray(v)
  : typeof v === kind

// /config non mostra i campi multiple (prova di ICH-235): una lista arriva come stringa con valori separati da virgola.
export const splitList = (v: string) => v.split(',').map(x => x.trim()).filter(x => x !== '')

// Testo di una soglia: vuoto → null (nessuna soglia), un numero decimale → il numero, altro testo resta e non è valido.
const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const fromText = (v: string) => {
  const t = v.trim()
  return t === '' ? null : NUMBER.test(t) ? Number(t) : v
}

// Precedenza del §3: ogni fonte parte dal valore sotto.
export function resolveConfig(options: Readonly<Record<string, unknown>>, project: Readonly<Record<string, unknown>> | undefined): Resolved {
  const config: Record<string, Value> = Object.fromEntries(Object.entries(CATALOG).map(([k, e]) => [k, e.def]))
  const applied: Resolved['applied'] = { config: {}, project: {} }
  const ignored: Ignored[] = []
  const take = (source: Source, values: Readonly<Record<string, unknown>>) => {
    for (const [key, raw] of Object.entries(values)) {
      if (!Object.hasOwn(CATALOG, key)) {
        ignored.push({ source, key, reason: 'unknown' })
        continue
      }
      const e: Entry<Value> = CATALOG[key as ConfigKey]
      // null lascia il valore sotto, ma una chiave sconosciuta o bloccata resta tra le ignorate.
      if ((raw === null || raw === undefined) && !(source === 'project' && e.project === 'blocked')) continue
      const v = source === 'config' && e.kind === 'list' && typeof raw === 'string' ? splitList(raw)
        : e.text && typeof raw === 'string' ? fromText(raw)
        : raw
      const reason: Reason | undefined =
        e.project === (source === 'project' ? 'blocked' : 'only') ? 'blocked'
        : !(e.text && v === null) && (!hasKind(e.kind, v) || !e.valid(v as never)) ? 'invalid'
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
  // ADR 0040: un progetto che definisce mental_models senza un elenco valido di id li inietta tutti, nel suo ordine.
  // Una voce con un id . o .. (ADR 0029) si salta come una malformata: non deve fare da sonda del server.
  if (applied.project.mental_models && !applied.project.mental_models_inject_ids)
    config.mental_models_inject_ids = (config.mental_models as ({ id?: unknown } | null)[]).map(m => m?.id)
      .filter(id => typeof id === 'string' && !dotSegment(id))
  return { config: config as Config, applied, ignored }
}

export const PROJECT_FILE = 'hindsight-mod.json'
export type FileStatus = 'read' | 'absent' | 'unreadable' | 'invalid_json' | 'not_object' | 'no_root'
export type ProjectFile = { path: string; status: FileStatus; values?: Record<string, unknown> }

// Lettore del file di progetto: con force legge sempre; senza, legge solo se la radice o mtimeMs e size di $.fs.stat
// sono cambiati, altrimenti restituisce undefined. Non lancia mai: un file che non si legge vale come assente.
// Codice di un errore di $.fs: il campo code, oppure il codice in testa al messaggio, mai un pezzo del percorso.
const errorCode = (e: unknown) => {
  const code = (e as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : (/^(?:\w*Error: )?(E[A-Z]+)\b/.exec(String(e))?.[1] ?? '')
}

export function projectFileReader() {
  let seen: string | undefined
  let lastDir: string | undefined
  return async (fs: FsPort, session: SessionPort, force: boolean): Promise<ProjectFile | undefined> => {
    // Radice git (in un worktree quella del working tree principale); fuori da git la radice della sessione.
    // Se repo() o root() rifiutano, la radice non si sa: vale l'ultima nota, mai la radice della sessione (ADR 0005).
    const found = await session.repo().then(repo => ({ repo }), () => undefined)
    const dir = found ? (found.repo?.root ?? (await session.root().catch(() => lastDir))) : lastDir
    if (dir === undefined) {
      if (!force && seen === '') return undefined
      seen = ''
      return { path: '', status: 'no_root' }
    }
    lastDir = dir
    // Su Windows la radice di un disco finisce con \ (C:\); su POSIX \ è un carattere del nome.
    const path = `${dir.replace(dir.startsWith('/') ? /\/+$/ : /[\\/]+$/, '')}/${PROJECT_FILE}`
    let code = ''
    const stat = await fs.stat(path).catch((e: unknown) => void (code = errorCode(e)))
    // stat rifiuta con ENOENT per un file assente. Con i permessi negati anche exists può non vedere il file;
    // un errore senza codice (per esempio da un hook di un'altra mod) si decide con exists.
    const failed: FileStatus | undefined = stat ? undefined
      : code === 'ENOENT' || (code !== 'EACCES' && code !== 'EPERM' && !(await fs.exists(path).catch(() => false))) ? 'absent'
      : 'unreadable'
    const key = `${path}\n${stat ? `${stat.mtimeMs}:${stat.size}` : failed}`
    if (!force && key === seen) return undefined
    seen = key
    if (failed) return { path, status: failed }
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

// Le chiavi sensitive con il loro stato, mai il valore: una stringa di soli spazi vale unset.
export const secretStates = (config: Config): Record<string, 'set' | 'unset'> =>
  Object.fromEntries((Object.keys(CATALOG) as ConfigKey[]).filter(k => CATALOG[k].sensitive).map(k => [k, String(config[k]).trim() === '' ? 'unset' : 'set']))

// Campi dell'evento config (§10): chiavi applicate e ignorate solo per nome, perché un valore può contenere
// un segreto che redact non riconosce (credenziali in api_base); le chiavi sensitive solo come set o unset.
export function configEvent(r: Resolved, file: ProjectFile) {
  return {
    file: { path: file.path, status: file.status },
    applied: { config: Object.keys(r.applied.config), project: Object.keys(r.applied.project) },
    ignored: r.ignored,
    flags: Object.fromEntries(FLAGS.map(k => [k, r.config[k]])),
    secrets: secretStates(r.config),
  }
}
