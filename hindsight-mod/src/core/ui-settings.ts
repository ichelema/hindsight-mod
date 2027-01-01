import { CATALOG, type ConfigKey, resolveConfig, secretStates, splitList } from './config'
import { ellipsize } from './retain-questions'
import { PANE_TITLE, type Part } from './ui'

// Pannello delle impostazioni (spec/ui/spec.md §13, D4): le chiavi della mod in schede, in sola lettura, senza $.
export const SETTINGS_TITLE = `${PANE_TITLE} · impostazioni`
export const SETTINGS_OPENED = 'impostazioni aperte.'
// La scheda scelta (§14): il nome per lo stato di sessione e la chiave nello store.
export const TAB = 'ui:tab'
export const tabKey = (id: string) => `s:${id}:${TAB}`

// La scheda di ogni chiave con un campo in /config: mental_models vive solo nel file del progetto (ADR 0040). Una chiave
// nuova del catalogo va anche qui (§13): senza, finisce in Altre. L'ordine delle righe è quello del catalogo.
const TABS: Readonly<Record<string, readonly ConfigKey[]>> = {
  Funzioni: ['knowledge_page_mode', 'failcheck_mode', 'recall_mode', 'retain_mode'],
  Consenso: ['consent_recall_high', 'consent_recall_medium', 'consent_retain_sure', 'consent_retain_uncertain', 'consent_invalidate_contradicted'],
  Recall: [
    'recall_budget', 'recall_max_tokens', 'recall_max_results', 'recall_max_results_multibank', 'recall_per_bank_candidates', 'recall_min_rerank_score',
    'recall_min_semantic', 'recall_min_keyword', 'recall_min_reranker', 'recall_min_final', 'recall_types', 'recall_include_entities',
    'recall_min_prompt_chars', 'recall_max_prompt_chars', 'recall_tags', 'recall_tags_match', 'recall_result_filter_enabled', 'recall_result_filter_model',
    'recall_result_filter_timeout', 'recall_result_filter_threshold', 'recall_timeout', 'recall_rerank_timeout',
  ],
  Retain: [
    'retain_overlap_turns', 'retain_tool_calls', 'retain_every_n_turns', 'retain_max_files', 'retain_max_cmds', 'retain_window_max_chars',
    'retain_gate_model', 'retain_gate_timeout', 'retain_jev_enabled', 'retain_jev_threshold', 'retain_jev_timeout',
  ],
  'Knowledge page e failcheck': [
    'mental_models_inject_ids', 'mental_models_inject_max_chars', 'mental_model_inject_banks', 'failcheck_window_hours', 'failcheck_timeout', 'failcheck_page_limit',
  ],
  'Server e bank': ['api_base', 'core_bank', 'retain_bank', 'recall_banks', 'core_repo'],
  'Log e debug': ['debug_log_enabled', 'debug_log_dir', 'debug_panel'],
  'Chiavi API': ['openai_api_key', 'typesafe_api_key', 'anthropic_api_key', 'voyage_api_key'],
}
const FIRST = 'Funzioni'
const OTHER = 'Altre'
const TAB_OF = new Map<string, string>(Object.entries(TABS).flatMap(([tab, keys]) => keys.map((k): [string, string] => [k, tab])))

// $.config.list() non dà le righe dei campi sensitive (provato dal vivo con 2.1.358): i loro testi stanno qui, uguali al
// manifest.
const SECRETS: Readonly<Record<string, { label: string; description: string }>> = {
  openai_api_key: { label: 'Chiave API di OpenAI', description: "Chiave del gate del retain. Vuota: ogni valutazione finisce con l'errore del gate." },
  typesafe_api_key: { label: 'Chiave API di TypeSafe', description: "Chiave di Jev. Vuota: ogni salvataggio deciso dal gate finisce con l'errore di Jev." },
  anthropic_api_key: { label: 'Chiave API di Anthropic', description: 'Chiave del filtro del recall. Vuota: le memorie trovate entrano senza filtro.' },
  voyage_api_key: {
    label: 'Chiave API di Voyage',
    description: 'Chiave del rerank del recall con più bank di lettura. Vuota: con la soglia del rerank il recall con più bank non dà risultati.',
  },
}

// Una riga di $.config.list(), con i soli campi che servono.
export type SettingRow = { key: string; label: string; description?: string; kind: string; value: unknown; isLocked: boolean }
// cut: la riga si taglia a una riga sullo schermo; le altre vanno a capo.
export type SettingLine = { parts: Part[]; cut?: true }
export type SettingsView = { tabs: string[]; tab: string; lines: SettingLine[] }

// Un testo di /config o del file del progetto su una riga sola: un carattere di controllo farebbe rifiutare a Claude
// Code l'intero disegno (provato nel kit 2.1.358).
const clean = (s: string) => ellipsize(s.replace(/[\x00-\x1f\x7f-\x9f]+/g, ' '))
function valueText(v: unknown): string {
  const text = clean(typeof v === 'boolean' ? (v ? 'sì' : 'no') : Array.isArray(v) ? v.join(', ') : String(v ?? ''))
  return text.trim() === '' ? 'nessun valore' : text
}

const PREFIX = 'hindsight-mod.'
const dim = (text: string): SettingLine => ({ parts: [{ text, dim: true }] })
const block = (label: string, value: string, description: string, notes: string[]): SettingLine[] => [
  { parts: [] },
  { parts: [{ text: clean(label), bold: true }] },
  { parts: [{ text: value }] },
  ...(description === '' ? [] : [{ ...dim(clean(description)), cut: true as const }]),
  ...notes.map(dim),
]

// La vista della scheda tab, il valore salvato: uno sconosciuto, o Altre rimasta vuota, vale Funzioni.
// rows: le righe di $.config.list(). options: i valori che la mod ha ricevuto, usati solo per lo stato delle chiavi
// sensitive. project: i valori del file del progetto. Una chiave sensitive la riconosce il catalogo, e una sua riga in rows
// non si legge: il suo valore non entra mai nella vista.
// Le note confrontano il valore di /config con quello che la mod usa (fondamenta §3, §4), con le stesse regole.
export function settingsView(
  { rows, options, project, tab, mobile }: { rows: readonly SettingRow[]; options: Readonly<Record<string, unknown>>; project: Readonly<Record<string, unknown>> | undefined; tab: unknown; mobile: boolean },
): SettingsView {
  const secrets = secretStates(resolveConfig(options, undefined).config)
  const own = new Map(rows.filter(r => r.key.startsWith(PREFIX)).map((r): [string, SettingRow] => [r.key.slice(PREFIX.length), r]))
  const others = [...own.keys()].filter(k => !TAB_OF.has(k))
  const tabs = [...Object.keys(TABS), ...(others.length > 0 ? [OTHER] : [])]
  const chosen = typeof tab === 'string' && tabs.includes(tab) ? tab : FIRST

  const values = Object.fromEntries([...own].map(([k, r]) => [k, r.value]))
  const base = resolveConfig(values, undefined)
  const configured: Readonly<Record<string, unknown>> = base.config
  const used: Readonly<Record<string, unknown>> = resolveConfig(values, project).config
  const invalid = new Set(base.ignored.filter(i => i.reason === 'invalid').map(i => i.key))

  const lines = (key: string): SettingLine[] => {
    const state = secrets[key]
    if (state) {
      const { label, description } = SECRETS[key] ?? { label: key, description: '' }
      return block(label, state === 'set' ? 'impostata' : 'vuota', description, ['Cambiala dal terminale: claude plugin configure hindsight-mod@inline --values-stdin'])
    }
    const row = own.get(key)
    if (!row) return []
    const list = key in CATALOG && CATALOG[key as ConfigKey].kind === 'list' && typeof row.value === 'string'
    return block(row.label, valueText(list ? splitList(row.value as string) : row.value), row.description ?? '', [
      ...(JSON.stringify(configured[key]) === JSON.stringify(used[key]) ? [] : [`Il file del progetto la porta a ${valueText(used[key])}.`]),
      ...(invalid.has(key) ? [`Valore non valido: la mod usa ${valueText(used[key])}.`] : []),
      ...(row.isLocked ? ['Bloccata dalle impostazioni gestite.'] : mobile && (row.kind === 'number' || row.kind === 'text') ? ['Cambiala dal terminale o in /config.'] : []),
    ])
  }
  const keys = chosen === OTHER ? others : Object.keys(CATALOG).filter(k => TAB_OF.get(k) === chosen)
  return { tabs, tab: chosen, lines: keys.flatMap(lines) }
}
