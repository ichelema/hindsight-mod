import { describe, expect, test } from 'bun:test'
import manifest from '../../.claude-plugin/plugin.json'
import { CATALOG } from '../../src/core/config'
import { type SettingRow, settingsView, tabKey } from '../../src/core/ui-settings'

type Field = { type: string; title: string; description: string; default: string | number | boolean; options?: string[]; sensitive?: boolean }
const FIELDS = manifest.userConfig as Record<string, Field>
const kindOf = (f: Field) => (f.type === 'string' ? (f.options ? 'choice' : 'text') : f.type)
const row = (key: string, value: unknown = FIELDS[key]?.default, more: Partial<SettingRow> = {}): SettingRow => {
  const f = FIELDS[key]
  return { key: `hindsight-mod.${key}`, label: f?.title ?? key, description: f?.description, kind: f ? kindOf(f) : 'text', value, isLocked: false, ...more }
}
// Le righe come le dà Claude Code: nell'ordine del manifest, senza i campi sensitive, tra quelle degli altri.
const ENGINE: SettingRow = { key: 'autoCompact', label: 'Auto-compact', kind: 'boolean', value: true, isLocked: false }
const ROWS = [ENGINE, ...Object.keys(FIELDS).filter(k => !FIELDS[k]?.sensitive).map(k => row(k)), row('x', 'altra mod', { key: 'altra-mod.recall_mode' })]
const KEYS = Object.keys(CATALOG).filter(k => k !== 'mental_models')
const TABS = ['Funzioni', 'Consenso', 'Recall', 'Retain', 'Knowledge page e failcheck', 'Server e bank', 'Log e debug', 'Chiavi API']

type Options = Partial<Omit<Parameters<typeof settingsView>[0], 'rows'>>
const view = (rows: SettingRow[], o: Options = {}) => settingsView({ rows, options: {}, project: undefined, tab: undefined, mobile: false, ...o })
// I blocchi della scheda, uno per chiave: le righe di testo dalla label in giù.
const blocks = (v: ReturnType<typeof settingsView>) => {
  const out: string[][] = []
  for (const line of v.lines) {
    if (line.parts.length === 0) out.push([])
    else out.at(-1)?.push(line.parts.map(p => p.text).join(''))
  }
  return out
}
// Il blocco di una sola chiave: il valore e le note, senza label e description.
const tabOf = (key: string) => TABS.find(tab => blocks(view(ROWS, { tab })).some(b => b[0] === FIELDS[key]?.title))
const shown = (key: string, value: unknown, o: Options = {}, more: Partial<SettingRow> = {}) => {
  const f = FIELDS[key] as Field
  const block = blocks(view([row(key, value, more)], { tab: tabOf(key), ...o })).find(b => b[0] === f.title) ?? []
  expect(block[2]).toBe(f.description)
  return [block[1], ...block.slice(3)]
}

describe('schede (§13)', () => {
  // Le regole della tabella della spec, scritte sui nomi.
  const RULES: Record<string, (k: string) => boolean> = {
    Funzioni: k => ['knowledge_page_mode', 'failcheck_mode', 'recall_mode', 'retain_mode'].includes(k),
    Consenso: k => k.startsWith('consent_'),
    Recall: k => k.startsWith('recall_') && k !== 'recall_mode' && k !== 'recall_banks',
    Retain: k => k.startsWith('retain_') && k !== 'retain_mode' && k !== 'retain_bank',
    'Knowledge page e failcheck': k => k !== 'failcheck_mode' && /^(mental_model|failcheck_)/.test(k),
    'Server e bank': k => ['api_base', 'core_bank', 'retain_bank', 'recall_banks', 'core_repo'].includes(k),
    'Log e debug': k => k.startsWith('debug_'),
    'Chiavi API': k => k.endsWith('_api_key'),
  }

  test('ogni chiave del catalogo con un campo in /config sta in una sola scheda, nell ordine del catalogo, e Altre non c è', () => {
    expect(KEYS.length).toBe(60)
    expect(new Set(KEYS.map(k => FIELDS[k]?.title)).size).toBe(60)
    const all: (string | undefined)[] = []
    for (const tab of TABS) {
      const v = view(ROWS, { tab })
      expect(v.tabs).toEqual(TABS)
      expect(v.tab).toBe(tab)
      const labels = blocks(v).map(b => b[0])
      expect(labels).toEqual(KEYS.filter(k => RULES[tab]?.(k)).map(k => FIELDS[k]?.title))
      all.push(...labels)
    }
    expect(all.length).toBe(60)
  })

  test('una riga della mod che il catalogo non conosce va in Altre; mental_models, senza una scheda, anche; le righe degli altri no', () => {
    const rows = [...ROWS, row('nuova', 'valore', { description: undefined }), row('mental_models', 'x')]
    expect(view(rows).tabs).toEqual([...TABS, 'Altre'])
    expect(blocks(view(rows, { tab: 'Altre' }))).toEqual([['nuova', 'valore'], ['mental_models', 'x']])
    for (const tab of TABS) expect(blocks(view(rows, { tab }))).toEqual(blocks(view(ROWS, { tab })))
  })

  test('una riga sconosciuta con il nome di una proprietà ereditata da ogni oggetto va in Altre come le altre', () => {
    const names = ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']
    expect(blocks(view(names.map(k => row(k, 'valore', { label: k, description: undefined })), { tab: 'Altre', project: { constructor: 'x' } }))).toEqual(names.map(k => [k, 'valore']))
  })

  test('senza una scheda salvata, con un valore sconosciuto e con Altre rimasta vuota si apre Funzioni', () => {
    for (const tab of [undefined, null, 3, 'Sconosciuta', 'Altre', ['Recall']]) expect(view(ROWS, { tab }).tab).toBe('Funzioni')
  })

  test('una chiave che Claude Code non elenca non ha una riga', () => {
    expect(blocks(view([], { tab: 'Recall' }))).toEqual([])
  })

  test('la chiave dello store è della sessione', () => {
    expect(tabKey('abc')).toBe('s:abc:ui:tab')
  })
})

describe('righe (§13)', () => {
  test('label in grassetto, valore, description in dim tagliata a una riga', () => {
    const lines = view([row('recall_mode', 'shadow')]).lines
    expect(lines).toEqual([
      { parts: [] },
      { parts: [{ text: 'Recall', bold: true }] },
      { parts: [{ text: 'shadow' }] },
      { parts: [{ text: FIELDS.recall_mode?.description ?? '', dim: true }], cut: true },
    ])
  })

  for (const [key, value, text] of [
    ['recall_types', 'observation,world , experience', 'observation, world, experience'],
    ['recall_types', ['observation', 'world'], 'observation, world'],
    ['recall_result_filter_enabled', true, 'sì'],
    ['retain_tool_calls', false, 'no'],
    ['retain_every_n_turns', 3, '3'],
    ['recall_min_reranker', '0.45', '0.45'],
    ['recall_min_semantic', '', 'nessun valore'],
    ['debug_log_dir', '  ', 'nessun valore'],
    ['recall_tags', '', 'nessun valore'],
    // Una virgola in un testo che non è una lista resta com'è.
    ['debug_log_dir', '/a,b', '/a,b'],
  ] as const)
    test(`${key} con ${JSON.stringify(value)} si legge «${text}», senza note`, () => {
      expect(shown(key, value)).toEqual([text])
    })

  test('un carattere di controllo o un a capo diventa uno spazio, e un testo oltre 300 caratteri si taglia: valore, label, description e nota', () => {
    const odd = 'a\x00b\x1b\x07c\nd\x7f\x9be'
    const v = view([row('debug_log_dir', odd, { label: odd, description: odd }), row('recall_tags', 'x')], { tab: 'Log e debug' })
    expect(blocks(v)).toEqual([['a b c d e', 'a b c d e', 'a b c d e']])
    expect(shown('recall_tags', 'x', { project: { recall_tags: [odd, 'f'] } })).toEqual(['x', 'Il file del progetto la porta a a b c d e, f.'])
    expect(shown('debug_log_dir', 'y'.repeat(301))).toEqual([`${'y'.repeat(299)}…`])
    expect(shown('recall_tags', 'x', { project: { recall_tags: ['y'.repeat(301)] } })[1]).toBe(`Il file del progetto la porta a ${'y'.repeat(299)}….`)
  })

  test('riga bloccata: la sua nota, anche su mobile e con quella del file del progetto', () => {
    const locked = { isLocked: true }
    const note = 'Bloccata dalle impostazioni gestite.'
    expect(shown('retain_every_n_turns', 3, {}, locked)).toEqual(['3', note])
    expect(shown('retain_every_n_turns', 3, { mobile: true, project: { retain_every_n_turns: 5 } }, locked)).toEqual(['3', 'Il file del progetto la porta a 5.', note])
  })

  test('mobile: number e text dicono dove cambiarle, boolean e choice no', () => {
    const note = 'Cambiala dal terminale o in /config.'
    const mobile = { mobile: true }
    expect(shown('retain_every_n_turns', 3, mobile)).toEqual(['3', note])
    expect(shown('recall_tags', 'a,b', mobile)).toEqual(['a, b', note])
    expect(shown('retain_jev_enabled', true, mobile)).toEqual(['sì'])
    expect(shown('recall_mode', 'off', mobile)).toEqual(['off'])
  })
})

describe('chiavi sensitive (§13)', () => {
  const HINT = 'Cambiala dal terminale: claude plugin configure hindsight-mod@inline --values-stdin'
  const SECRETS = Object.keys(FIELDS).filter(k => FIELDS[k]?.sensitive)

  test('label e description uguali al manifest, impostata o vuota dalle options; soli spazi vale vuota', () => {
    expect(SECRETS.length).toBe(4)
    const v = view(ROWS, { tab: 'Chiavi API', options: { openai_api_key: 'sk-vera', voyage_api_key: '  ' }, mobile: true })
    const state: Record<string, string> = { openai_api_key: 'impostata' }
    expect(blocks(v)).toEqual(SECRETS.map(k => [FIELDS[k]?.title ?? '', state[k] ?? 'vuota', FIELDS[k]?.description ?? '', HINT]))
  })

  test('il valore non entra mai nella vista: né dalle options, né da una riga text di $.config.list(), né dal file del progetto', () => {
    const rows = [...ROWS, ...SECRETS.map(k => row(k, `riga-${k}`, { label: `etichetta-${k}` }))]
    const options = Object.fromEntries(SECRETS.map(k => [k, `opzione-${k}`]))
    const project = Object.fromEntries(SECRETS.map(k => [k, `file-${k}`]))
    for (const mobile of [false, true])
      for (const tab of [...TABS, 'Altre']) {
        const v = view(rows, { tab, options, project, mobile })
        expect(v.tabs).toEqual(TABS)
        expect(JSON.stringify(v)).not.toMatch(/riga-|opzione-|file-|etichetta-/)
      }
    // Con il valore solo nella riga lo stato resta quello che vede la mod.
    expect(blocks(view(rows, { tab: 'Chiavi API' })).map(b => b[1])).toEqual(['vuota', 'vuota', 'vuota', 'vuota'])
  })
})

describe('nota del file del progetto e valore non valido (§13; fondamenta §3, §4)', () => {
  const porta = (v: string) => `Il file del progetto la porta a ${v}.`

  test('con i default e senza file, o con un file che ripete i valori, nessuna nota in nessuna scheda', () => {
    const same = { recall_tags: ['claude-code'], recall_types: ['observation', 'world', 'experience'], recall_min_reranker: '0.450', retain_every_n_turns: 3, recall_mode: 'off', recall_budget: null }
    for (const project of [undefined, {}, same])
      for (const tab of TABS) for (const b of blocks(view(ROWS, { tab, project }))) expect(b.slice(3).filter(n => !n.startsWith('Cambiala dal terminale:'))).toEqual([])
  })

  for (const [key, value, file, note] of [
    ['retain_every_n_turns', 3, 5, '5'],
    ['recall_tags', 'a', ['a', 'b'], 'a, b'],
    ['retain_jev_enabled', true, false, 'no'],
    ['recall_min_reranker', '0.45', '', 'nessun valore'],
    ['recall_min_semantic', '', 0.3, '0.3'],
    ['mental_models_inject_ids', 'x', [], 'nessun valore'],
    // Un flag scende.
    ['recall_mode', 'live', 'off', 'off'],
  ] as const)
    test(`${key}: ${JSON.stringify(value)} in /config e ${JSON.stringify(file)} nel file danno «${porta(note)}»`, () => {
      expect(shown(key, value, { project: { [key]: file } }).slice(1)).toEqual([porta(note)])
    })

  test('nessuna nota quando il file non cambia il valore: flag che sale, chiave bloccata, valore non valido nel file', () => {
    for (const [key, value, file] of [
      ['recall_mode', 'shadow', 'live'],
      ['api_base', 'http://a', 'http://b'],
      ['recall_banks', 'auto', ['core']],
      ['debug_log_dir', '/a', '/b'],
      ['retain_every_n_turns', 3, 0],
    ] as const)
      expect(shown(key, value, { project: { [key]: file } }).slice(1)).toEqual([])
  })

  test('le definizioni di mental_models nel file cambiano le knowledge page da iniettare (ADR 0040)', () => {
    expect(shown('mental_models_inject_ids', 'x', { project: { mental_models: [{ id: 'uno' }, { id: 'due' }] } }).slice(1)).toEqual([porta('uno, due')])
  })

  for (const [key, value, used] of [
    ['recall_min_reranker', '0,5', '0.45'],
    ['retain_every_n_turns', 0, '3'],
    ['failcheck_page_limit', 500, '100'],
    ['recall_types', 'world,foo', 'observation, world, experience'],
  ] as const)
    test(`${key} con ${JSON.stringify(value)} in /config: la nota dice che la mod usa ${used}`, () => {
      expect(shown(key, value).slice(1)).toEqual([`Valore non valido: la mod usa ${used}.`])
    })

  test('valore non valido in /config e valido nel file: tutte e due le note, con il valore che la mod usa', () => {
    expect(shown('retain_every_n_turns', 0, { project: { retain_every_n_turns: 5 } }).slice(1)).toEqual([porta('5'), 'Valore non valido: la mod usa 5.'])
    // Il file ripete il default: il valore usato non cambia.
    expect(shown('retain_every_n_turns', 0, { project: { retain_every_n_turns: 3 } }).slice(1)).toEqual(['Valore non valido: la mod usa 3.'])
  })
})
