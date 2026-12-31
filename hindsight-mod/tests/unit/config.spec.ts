import { describe, expect, test } from 'bun:test'
import { CATALOG, configEvent, projectFileReader, resolveConfig } from '../../src/core/config'
import type { FsPort, SessionPort, SessionRepo } from '../../src/ports/ports'
import manifest from '../../.claude-plugin/plugin.json'

const project = (values: Record<string, unknown>) => resolveConfig({}, values)

describe('catalogo e precedenza', () => {
  test('senza fonti valgono i default del §5, con i quattro flag a off', () => {
    const { config, applied, ignored } = resolveConfig({}, undefined)
    expect(Object.keys(config).length).toBe(61)
    expect(config).toMatchObject({
      knowledge_page_mode: 'off', failcheck_mode: 'off', recall_mode: 'off', retain_mode: 'off',
      api_base: 'http://127.0.0.1:8888/v1/default', recall_banks: ['auto', 'core'], mental_model_inject_banks: ['auto'], mental_models: [], debug_log_enabled: true, debug_panel: 'command',
      recall_result_filter_model: 'claude-haiku-5-5', retain_jev_threshold: 0.49, recall_min_semantic: null,
      retain_window_max_chars: 10000, consent_recall_medium: 'ask',
    })
    expect(applied).toEqual({ config: {}, project: {} })
    expect(ignored).toEqual([])
  })

  test('i default del manifest sono quelli del catalogo, le liste come stringhe con virgole, le soglie come testo', () => {
    for (const [key, field] of Object.entries(manifest.userConfig)) {
      const e = CATALOG[key as keyof typeof CATALOG]
      const def = e.def
      const want = Array.isArray(def) ? def.join(',') : 'text' in e ? (def === null ? '' : String(def)) : def
      expect([key, field.default]).toEqual([key, want])
    }
  })

  test('il file del progetto vince su /config, che vince sul default', () => {
    const { config, applied } = resolveConfig({ recall_budget: 'high', recall_timeout: 4 }, { recall_timeout: 7 })
    expect(config.recall_budget).toBe('high')
    expect(config.recall_timeout).toBe(7)
    expect(applied).toEqual({ config: { recall_budget: 'high', recall_timeout: 4 }, project: { recall_timeout: 7 } })
  })

  test('null lascia il valore sotto, senza finire tra le ignorate', () => {
    const { config, ignored } = resolveConfig({ recall_timeout: 4 }, { recall_timeout: null })
    expect(config.recall_timeout).toBe(4)
    expect(ignored).toEqual([])
  })

  test('null su una chiave sconosciuta o bloccata resta tra le ignorate', () => {
    const { config, ignored } = project({ pippo: null, api_base: null, recall_timeout: null })
    expect(ignored).toEqual([
      { source: 'project', key: 'pippo', reason: 'unknown' },
      { source: 'project', key: 'api_base', reason: 'blocked' },
    ])
    expect(config.api_base).toBe('http://127.0.0.1:8888/v1/default')
  })

  test('una chiave sconosciuta si ignora, anche quelle del legacy e i nomi di Object', () => {
    const { ignored } = project({ api_url: 'x', recall_enabled: true, toString: 1 })
    expect(ignored.map(i => [i.key, i.reason])).toEqual([
      ['api_url', 'unknown'], ['recall_enabled', 'unknown'], ['toString', 'unknown'],
    ])
    expect(JSON.parse('{"__proto__": 1}')).toHaveProperty('__proto__')
    expect(project(JSON.parse('{"__proto__": 1}')).ignored).toEqual([{ source: 'project', key: '__proto__', reason: 'unknown' }])
  })
})

// ADR 0040: gli id da iniettare di un progetto che definisce i suoi mental model.
describe('mental_models del progetto', () => {
  const DEF = ['user-profile', 'project-conventions']
  const ids = (values: Record<string, unknown>, options = {}) => resolveConfig(options, values).config.mental_models_inject_ids
  const models = [{ id: 'b', source_query: 'q' }, { id: 'a', name: 'A', source_query: 'q' }]

  test('senza mental_models_inject_ids valgono tutti gli id definiti, nell ordine, anche sopra /config', () => {
    expect(ids({ mental_models: models })).toEqual(['b', 'a'])
    expect(ids({ mental_models: models }, { mental_models_inject_ids: 'x,y' })).toEqual(['b', 'a'])
    expect(ids({ mental_models: [] })).toEqual([])
  })

  test('l elenco del progetto vince, anche vuoto; null o non valido vale come assente', () => {
    expect(ids({ mental_models: models, mental_models_inject_ids: ['a'] })).toEqual(['a'])
    expect(ids({ mental_models: models, mental_models_inject_ids: [] })).toEqual([])
    for (const bad of [null, 'a', ['..'], [1]]) expect(ids({ mental_models: models, mental_models_inject_ids: bad })).toEqual(['b', 'a'])
  })

  test('voci malformate: restano nella lista per il seed, non danno id e non lanciano', () => {
    const bad = [null, 'x', 3, [], {}, { id: 7 }, { id: 'a' }]
    const r = project({ mental_models: bad })
    expect(r.config.mental_models_inject_ids).toEqual(['a'])
    expect(r.config.mental_models).toEqual(bad)
    expect(r.ignored).toEqual([])
  })

  test('un id . o .. (ADR 0029) si salta come una voce malformata, le altre restano e il log non la segnala', () => {
    const dots = [{ id: '..' }, { id: 'a' }, { id: '.' }, { id: '.b' }]
    const r = project({ mental_models: dots })
    expect(r.config.mental_models_inject_ids).toEqual(['a', '.b'])
    expect(r.config.mental_models).toEqual(dots)
    expect(r.ignored).toEqual([])
    expect(ids({ mental_models: [{ id: '..' }] })).toEqual([])
  })

  test('una chiave che non è una lista è invalid e lascia gli id sotto', () => {
    for (const bad of [{ id: 'a' }, 'a', 1]) {
      const r = project({ mental_models: bad })
      expect(r.ignored).toEqual([{ source: 'project', key: 'mental_models', reason: 'invalid' }])
      expect(r.config.mental_models_inject_ids).toEqual(DEF)
    }
  })

  test('da /config si ignora con blocked', () => {
    const r = resolveConfig({ mental_models: models }, undefined)
    expect(r.ignored).toEqual([{ source: 'config', key: 'mental_models', reason: 'blocked' }])
    expect(r.config).toMatchObject({ mental_models: [], mental_models_inject_ids: DEF })
  })
})

describe('chiavi bloccate e flag', () => {
  const BLOCKED = ['api_base', 'core_bank', 'retain_bank', 'recall_banks', 'core_repo', 'debug_log_dir',
    'mental_model_inject_banks', 'openai_api_key', 'typesafe_api_key', 'anthropic_api_key', 'voyage_api_key']

  test('le chiavi bloccate del §4 si ignorano nel file con blocked, anche con un valore valido', () => {
    const values = Object.fromEntries(BLOCKED.map(k => [k, CATALOG[k as keyof typeof CATALOG].kind === 'list' ? ['x'] : 'x']))
    const { config, ignored } = project(values)
    expect(ignored).toEqual(BLOCKED.map(key => ({ source: 'project', key, reason: 'blocked' })))
    expect(config.api_base).toBe('http://127.0.0.1:8888/v1/default')
  })

  test('le chiavi bloccate valgono da /config', () => {
    const { config } = resolveConfig({ core_bank: 'altro', anthropic_api_key: 'k' }, undefined)
    expect(config.core_bank).toBe('altro')
    expect(config.anthropic_api_key).toBe('k')
  })

  test('un flag nel file scende e non sale', () => {
    const opts = { recall_mode: 'shadow', retain_mode: 'shadow', failcheck_mode: 'live' }
    const { config, ignored } = resolveConfig(opts, { recall_mode: 'off', retain_mode: 'live', failcheck_mode: 'shadow', knowledge_page_mode: 'shadow' })
    expect([config.recall_mode, config.retain_mode, config.failcheck_mode, config.knowledge_page_mode]).toEqual(['off', 'shadow', 'shadow', 'off'])
    expect(ignored).toEqual([
      { source: 'project', key: 'retain_mode', reason: 'raise_not_allowed' },
      { source: 'project', key: 'knowledge_page_mode', reason: 'raise_not_allowed' },
    ])
  })

  test('un flag uguale a quello sotto si applica', () => {
    expect(resolveConfig({ recall_mode: 'live' }, { recall_mode: 'live' }).ignored).toEqual([])
  })

  test('un flag non valido nel file vale invalid, non raise_not_allowed', () => {
    expect(project({ recall_mode: 'acceso' }).ignored).toEqual([{ source: 'project', key: 'recall_mode', reason: 'invalid' }])
  })
})

describe('validità del §5', () => {
  const invalid = (values: Record<string, unknown>) => project(values).ignored.filter(i => i.reason === 'invalid').map(i => i.key)

  test('timeout: numero finito, non booleano, maggiore di 0', () => {
    expect(invalid({ recall_timeout: 0 })).toEqual(['recall_timeout'])
    expect(invalid({ recall_timeout: -1 })).toEqual(['recall_timeout'])
    expect(invalid({ recall_timeout: true })).toEqual(['recall_timeout'])
    expect(invalid({ recall_timeout: '5' })).toEqual(['recall_timeout'])
    expect(resolveConfig({ recall_timeout: Number.POSITIVE_INFINITY }, undefined).ignored.map(i => i.reason)).toEqual(['invalid'])
    expect(project({ recall_timeout: 0.5 }).config.recall_timeout).toBe(0.5)
    expect(invalid({ failcheck_timeout: 0, retain_gate_timeout: -1 })).toEqual(['failcheck_timeout', 'retain_gate_timeout'])
  })

  test('failcheck (spec knowledge page e failcheck §2): finestra e timeout maggiori di 0, pagina con ogni numero finito', () => {
    expect(invalid({ failcheck_window_hours: 0, failcheck_timeout: true })).toEqual(['failcheck_window_hours', 'failcheck_timeout'])
    expect(invalid({ failcheck_window_hours: -2, failcheck_page_limit: '10' })).toEqual(['failcheck_window_hours', 'failcheck_page_limit'])
    expect(project({ failcheck_window_hours: 0.5, failcheck_page_limit: 0 }).config).toMatchObject({ failcheck_window_hours: 0.5, failcheck_page_limit: 0 })
    expect(project({ failcheck_window_hours: 0 }).config.failcheck_window_hours).toBe(24)
    // ADR 0030: la parte intera al massimo 100.
    expect(invalid({ failcheck_page_limit: 101 })).toEqual(['failcheck_page_limit'])
    expect(project({ failcheck_page_limit: 150 }).config.failcheck_page_limit).toBe(100)
    expect(project({ failcheck_page_limit: 100.9 }).config.failcheck_page_limit).toBe(100.9)
  })

  test('retain_window_max_chars: intero maggiore o uguale a 30 (ADR 0032)', () => {
    expect(invalid({ retain_window_max_chars: 10.5 })).toEqual(['retain_window_max_chars'])
    expect(invalid({ retain_window_max_chars: 0 })).toEqual(['retain_window_max_chars'])
    expect(invalid({ retain_window_max_chars: 29 })).toEqual(['retain_window_max_chars'])
    expect(project({ retain_window_max_chars: 29 }).config.retain_window_max_chars).toBe(10000)
    expect(project({ retain_window_max_chars: 30 }).config.retain_window_max_chars).toBe(30)
    expect(project({ retain_window_max_chars: 5000 }).config.retain_window_max_chars).toBe(5000)
  })

  test('soglie tra 0 e 1, estremi compresi', () => {
    expect(invalid({ retain_jev_threshold: 1.01, recall_result_filter_threshold: -0.1 })).toEqual(['retain_jev_threshold', 'recall_result_filter_threshold'])
    expect(project({ retain_jev_threshold: 0, recall_result_filter_threshold: 1 }).ignored).toEqual([])
  })

  test('modelli: stringa non vuota dopo il trim', () => {
    expect(invalid({ retain_gate_model: '   ', recall_result_filter_model: '' })).toEqual(['retain_gate_model', 'recall_result_filter_model'])
  })

  test('valori elencati tra quelli della colonna', () => {
    expect(invalid({ recall_budget: 'max', recall_tags_match: 'some', consent_retain_uncertain: 'save' }))
      .toEqual(['recall_budget', 'recall_tags_match', 'consent_retain_uncertain'])
    expect(invalid({ recall_types: ['world', 'fact'] })).toEqual(['recall_types'])
    expect(project({ recall_types: ['world'] }).config.recall_types).toEqual(['world'])
  })

  test('consenso del recall (spec recall §2): consent_recall_high accetta use e ask, consent_recall_medium ask, use e drop', () => {
    for (const high of ['use', 'ask']) expect(project({ consent_recall_high: high }).config.consent_recall_high).toBe(high)
    for (const medium of ['ask', 'use', 'drop']) expect(project({ consent_recall_medium: medium }).config.consent_recall_medium).toBe(medium)
    // Un altro valore lascia il valore sotto: quello di /config, non il default.
    for (const bad of ['drop', 'yes', 'USE', '', true, 1]) {
      const { config, ignored } = resolveConfig({ consent_recall_high: 'ask' }, { consent_recall_high: bad })
      expect([bad, config.consent_recall_high]).toEqual([bad, 'ask'])
      expect(ignored).toEqual([{ source: 'project', key: 'consent_recall_high', reason: 'invalid' }])
    }
    for (const bad of ['keep', 'no', 'ASK', '', false, 0]) {
      const { config, ignored } = resolveConfig({ consent_recall_medium: 'drop' }, { consent_recall_medium: bad })
      expect([bad, config.consent_recall_medium]).toEqual([bad, 'drop'])
      expect(ignored).toEqual([{ source: 'project', key: 'consent_recall_medium', reason: 'invalid' }])
    }
    expect(resolveConfig({ consent_recall_high: 'drop', consent_recall_medium: 'save' }, undefined).ignored).toEqual([
      { source: 'config', key: 'consent_recall_high', reason: 'invalid' },
      { source: 'config', key: 'consent_recall_medium', reason: 'invalid' },
    ])
  })

  test('ADR 0029: . e .. non sono nomi di bank né id di pagina', () => {
    const keys = ['core_bank', 'retain_bank', 'recall_banks', 'mental_model_inject_banks', 'mental_models_inject_ids']
    const { config, ignored } = resolveConfig(
      { core_bank: '..', retain_bank: ' . ', recall_banks: 'auto, ..', mental_model_inject_banks: '.', mental_models_inject_ids: 'user-profile,..' },
      undefined,
    )
    expect(ignored).toEqual(keys.map(key => ({ source: 'config', key, reason: 'invalid' })))
    expect(config).toEqual(resolveConfig({}, undefined).config)
    expect(invalid({ mental_models_inject_ids: ['.'] })).toEqual(['mental_models_inject_ids'])
    // Vale il nome come va nell'URL: core_bank e gli id alla lettera, gli altri dopo il trim.
    expect(resolveConfig({ core_bank: ' .. ', retain_bank: '.a', recall_banks: '..., a..', mental_models_inject_ids: '.x' }, { mental_models_inject_ids: [' . '] }).ignored).toEqual([])
    // Resta il valore sotto, non il default: una lista del file con .. non tocca gli id scelti in /config.
    const under = resolveConfig({ mental_models_inject_ids: 'pagina-a' }, { mental_models_inject_ids: ['pagina-b', '..'] })
    expect(under.config.mental_models_inject_ids).toEqual(['pagina-a'])
    expect(under.ignored).toEqual([{ source: 'project', key: 'mental_models_inject_ids', reason: 'invalid' }])
  })

  test('ogni valore del file ha il tipo del default', () => {
    expect(invalid({ debug_log_enabled: 'false', recall_tags: 'claude-code', mental_models_inject_ids: ['a', 1], recall_max_results: '3' }))
      .toEqual(['debug_log_enabled', 'recall_tags', 'mental_models_inject_ids', 'recall_max_results'])
  })

  test('un campo «numero o vuoto» accetta un numero', () => {
    expect(project({ recall_min_semantic: 0.3 }).config.recall_min_semantic).toBe(0.3)
  })
})

describe('conteggi (ADR 0018)', () => {
  const COUNTS = [
    ['recall_min_prompt_chars', 24, 0],
    ['recall_max_prompt_chars', 1500, 1],
    ['recall_max_results', 3, 1],
    ['recall_per_bank_candidates', 6, 1],
    ['retain_every_n_turns', 3, 1],
    ['retain_overlap_turns', 1, 0],
    ['retain_max_files', 15, 1],
    ['retain_max_cmds', 10, 1],
  ] as const
  const via = {
    config: (key: string, v: unknown) => resolveConfig({ [key]: v }, undefined),
    project: (key: string, v: unknown) => resolveConfig({}, { [key]: v }),
  }

  for (const [key, def, min] of COUNTS)
    for (const source of ['config', 'project'] as const) {
      test(`${key} da ${source}: negativo, decimali e booleano lasciano il valore sotto`, () => {
        for (const bad of [-1, 1.5, 0.5, true, false]) {
          const { config, ignored } = via[source](key, bad)
          expect([bad, config[key]]).toEqual([bad, def])
          expect(ignored).toEqual([{ source, key, reason: 'invalid' }])
        }
      })

      test(`${key} da ${source}: ${min === 0 ? '0 vale' : '0 non vale'}`, () => {
        const { config, ignored } = via[source](key, 0)
        if (min === 0) {
          expect(config[key]).toBe(0)
          expect(ignored).toEqual([])
        } else {
          expect(config[key]).toBe(def)
          expect(ignored).toEqual([{ source, key, reason: 'invalid' }])
        }
      })

      test(`${key} da ${source}: un intero valido vale`, () => {
        const { config, ignored } = via[source](key, 7)
        expect(config[key]).toBe(7)
        expect(ignored).toEqual([])
      })
    }

  test('un valore non valido nel file lascia quello di /config, non il default', () => {
    const { config, ignored } = resolveConfig({ recall_max_results: 5, recall_min_prompt_chars: 10 }, { recall_max_results: 2.5, recall_min_prompt_chars: -3 })
    expect([config.recall_max_results, config.recall_min_prompt_chars]).toEqual([5, 10])
    expect(ignored).toEqual([
      { source: 'project', key: 'recall_max_results', reason: 'invalid' },
      { source: 'project', key: 'recall_min_prompt_chars', reason: 'invalid' },
    ])
  })

  test('un testo numerico non vale: questi campi non sono soglie', () => {
    expect(resolveConfig({ recall_max_results: '3' }, undefined).ignored).toEqual([{ source: 'config', key: 'recall_max_results', reason: 'invalid' }])
  })
})

describe('soglie del recall: numero o testo', () => {
  const KEYS = ['recall_min_semantic', 'recall_min_keyword', 'recall_min_reranker', 'recall_min_final'] as const

  test('da /config il testo vuoto vale null e si applica, per tutte e quattro', () => {
    for (const key of KEYS) {
      const { config, applied, ignored } = resolveConfig({ [key]: '' }, undefined)
      expect(config[key]).toBeNull()
      expect(applied.config).toEqual({ [key]: null })
      expect(ignored).toEqual([])
    }
  })

  test('da /config un testo di soli spazi vale come vuoto', () => {
    const { config, ignored } = resolveConfig({ recall_min_reranker: '   ' }, undefined)
    expect(config.recall_min_reranker).toBeNull()
    expect(ignored).toEqual([])
  })

  test('da /config un testo numerico vale il numero, anche con spazi', () => {
    const { config, ignored } = resolveConfig({ recall_min_semantic: ' 0.3 ', recall_min_keyword: '1', recall_min_final: '.5', recall_min_reranker: '0' }, undefined)
    expect([config.recall_min_semantic, config.recall_min_keyword, config.recall_min_final, config.recall_min_reranker]).toEqual([0.3, 1, 0.5, 0])
    expect(ignored).toEqual([])
  })

  test('da /config un testo non numerico è invalid e resta il default', () => {
    const { config, ignored } = resolveConfig({ recall_min_reranker: 'abc', recall_min_semantic: '0.3x', recall_min_final: '0,3' }, undefined)
    expect([config.recall_min_reranker, config.recall_min_semantic, config.recall_min_final]).toEqual([0.45, null, null])
    expect(ignored).toEqual([
      { source: 'config', key: 'recall_min_reranker', reason: 'invalid' },
      { source: 'config', key: 'recall_min_semantic', reason: 'invalid' },
      { source: 'config', key: 'recall_min_final', reason: 'invalid' },
    ])
  })

  test('da /config un numero vale come numero', () => {
    expect(resolveConfig({ recall_min_final: 0.2 }, undefined).config.recall_min_final).toBe(0.2)
  })

  test('dal file il testo vuoto spegne una soglia accesa in /config', () => {
    const { config, applied, ignored } = resolveConfig({ recall_min_reranker: '0.3' }, { recall_min_reranker: '' })
    expect(config.recall_min_reranker).toBeNull()
    expect(applied).toEqual({ config: { recall_min_reranker: 0.3 }, project: { recall_min_reranker: null } })
    expect(ignored).toEqual([])
  })

  test('dal file il testo vuoto spegne anche la soglia di default', () => {
    expect(project({ recall_min_reranker: '' }).config.recall_min_reranker).toBeNull()
  })

  test('dal file un numero vale', () => {
    const { config, ignored } = resolveConfig({ recall_min_reranker: '0.3' }, { recall_min_reranker: 0.3, recall_min_final: 0.7 })
    expect([config.recall_min_reranker, config.recall_min_final]).toEqual([0.3, 0.7])
    expect(ignored).toEqual([])
  })

  test('dal file null lascia il valore sotto, senza finire tra le ignorate', () => {
    const { config, applied, ignored } = resolveConfig({ recall_min_final: '0.2' }, { recall_min_final: null, recall_min_reranker: null })
    expect([config.recall_min_final, config.recall_min_reranker]).toEqual([0.2, 0.45])
    expect(applied.project).toEqual({})
    expect(ignored).toEqual([])
  })

  test('dal file un testo non numerico o un booleano è invalid e resta il valore sotto', () => {
    const { config, ignored } = resolveConfig({ recall_min_reranker: '0.3' }, { recall_min_reranker: 'abc', recall_min_final: true })
    expect([config.recall_min_reranker, config.recall_min_final]).toEqual([0.3, null])
    expect(ignored).toEqual([
      { source: 'project', key: 'recall_min_reranker', reason: 'invalid' },
      { source: 'project', key: 'recall_min_final', reason: 'invalid' },
    ])
  })
})

describe('più bank del recall (spec recall §2): numero o vuoto', () => {
  const via = {
    config: (key: string, v: unknown) => resolveConfig({ [key]: v }, undefined),
    project: (key: string, v: unknown) => resolveConfig({}, { [key]: v }),
  }

  for (const source of ['config', 'project'] as const) {
    test(`recall_max_results_multibank da ${source}: negativo, decimali, booleano e 0 lasciano il valore sotto, anche come testo`, () => {
      for (const bad of [-1, 1.5, true, false, 0, '-1', '1.5', '0', 'abc']) {
        const { config, ignored } = via[source]('recall_max_results_multibank', bad)
        expect([bad, config.recall_max_results_multibank]).toEqual([bad, 5])
        expect(ignored).toEqual([{ source, key: 'recall_max_results_multibank', reason: 'invalid' }])
      }
    })

    test(`recall_max_results_multibank da ${source}: vuoto vale null, "7" e 7 valgono 7`, () => {
      expect(via[source]('recall_max_results_multibank', '').config.recall_max_results_multibank).toBeNull()
      for (const v of ['7', 7]) {
        const { config, ignored } = via[source]('recall_max_results_multibank', v)
        expect(config.recall_max_results_multibank).toBe(7)
        expect(ignored).toEqual([])
      }
    })

    test(`recall_min_rerank_score da ${source}: vuoto vale null, un numero vale, un testo non numerico no`, () => {
      expect(via[source]('recall_min_rerank_score', '').config.recall_min_rerank_score).toBeNull()
      expect(via[source]('recall_min_rerank_score', '0.3').config.recall_min_rerank_score).toBe(0.3)
      expect(via[source]('recall_min_rerank_score', 0).config.recall_min_rerank_score).toBe(0)
      expect(via[source]('recall_min_rerank_score', 'abc').ignored).toEqual([{ source, key: 'recall_min_rerank_score', reason: 'invalid' }])
    })
  }

  test('recall_rerank_timeout: numero maggiore di 0, come recall_timeout', () => {
    expect(resolveConfig({}, { recall_rerank_timeout: 0 }).config.recall_rerank_timeout).toBe(6)
    expect(resolveConfig({}, { recall_rerank_timeout: true }).config.recall_rerank_timeout).toBe(6)
    expect(resolveConfig({}, { recall_rerank_timeout: 2.5 }).config.recall_rerank_timeout).toBe(2.5)
  })
})

describe('valori di /config', () => {
  test('un valore non valido lascia il default', () => {
    const { config, ignored } = resolveConfig({ recall_mode: 'sbagliato', debug_log_enabled: 'no', api_base: '' }, undefined)
    expect([config.recall_mode, config.debug_log_enabled, config.api_base]).toEqual(['off', true, 'http://127.0.0.1:8888/v1/default'])
    expect(ignored.map(i => [i.source, i.key, i.reason])).toEqual([
      ['config', 'recall_mode', 'invalid'], ['config', 'debug_log_enabled', 'invalid'], ['config', 'api_base', 'invalid'],
    ])
  })

  test('una lista arriva come stringa con valori separati da virgola', () => {
    expect(resolveConfig({ recall_banks: ' auto, mio-bank ,,core ' }, undefined).config.recall_banks).toEqual(['auto', 'mio-bank', 'core'])
    expect(resolveConfig({ recall_banks: '' }, undefined).config.recall_banks).toEqual([])
    expect(resolveConfig({ recall_banks: ['core'] }, undefined).config.recall_banks).toEqual(['core'])
  })

  test('nel file una lista come stringa non vale', () => {
    expect(project({ recall_tags: 'a,b' }).ignored).toEqual([{ source: 'project', key: 'recall_tags', reason: 'invalid' }])
  })
})

describe('file del progetto', () => {
  function fakes(repo: SessionRepo | null | Error = { root: '/repo', remote: null }) {
    const files = new Map<string, { text: string; mtimeMs: number }>()
    const unreadable = new Set<string>()
    let root = '/sessione'
    const fs: FsPort = {
      read: async p => {
        if (unreadable.has(p) || !files.has(p)) throw new Error('EACCES')
        return files.get(p)?.text ?? ''
      },
      write: async () => undefined,
      stat: async p => {
        const f = files.get(p)
        if (!f) throw new Error('ENOENT')
        return { size: f.text.length, mtimeMs: f.mtimeMs }
      },
      exists: async p => files.has(p),
    }
    const session: SessionPort = {
      root: async () => root,
      cwd: async () => root,
      surfaces: async () => [],
      git: async () => ({ branch: '', commit: '' }),
      repo: async () => {
        if (repo instanceof Error) throw repo
        return repo
      },
    }
    return {
      fs, session, files, unreadable,
      setRepo: (r: SessionRepo | null | Error) => (repo = r),
      setRoot: (r: string) => (root = r),
    }
  }

  test('sta nella radice di $.session.repo(); fuori da git in $.session.root()', async () => {
    const f = fakes()
    expect((await projectFileReader()(f.fs, f.session, true))?.path).toBe('/repo/hindsight-mod.json')
    f.setRepo(null)
    expect((await projectFileReader()(f.fs, f.session, true))?.path).toBe('/sessione/hindsight-mod.json')
    f.session.repo = async () => undefined as never
    expect((await projectFileReader()(f.fs, f.session, true))?.path).toBe('/sessione/hindsight-mod.json')
  })

  test('se repo() rifiuta all avvio la radice non si sa: no_root, mai la radice della sessione', async () => {
    const f = fakes(new Error('git muto'))
    f.files.set('/sessione/hindsight-mod.json', { text: '{"debug_log_enabled":false}', mtimeMs: 1 })
    expect(await projectFileReader()(f.fs, f.session, true)).toEqual({ path: '', status: 'no_root' })
  })

  test('se repo() rifiuta a metà sessione vale l ultima radice nota, e il suo file si controlla ancora', async () => {
    const f = fakes()
    const read = projectFileReader()
    f.files.set('/repo/hindsight-mod.json', { text: '{"recall_mode":"off"}', mtimeMs: 1 })
    expect((await read(f.fs, f.session, true))?.path).toBe('/repo/hindsight-mod.json')
    f.setRepo(new Error('git muto'))
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    f.files.set('/repo/hindsight-mod.json', { text: '{"retain_mode":"off"}', mtimeMs: 2 })
    expect(await read(f.fs, f.session, false)).toEqual({ path: '/repo/hindsight-mod.json', status: 'read', values: { retain_mode: 'off' } })
    expect((await read(f.fs, f.session, true))?.path).toBe('/repo/hindsight-mod.json')
  })

  test('fuori da git, se root() rifiuta vale l ultima radice nota', async () => {
    const f = fakes(null)
    const read = projectFileReader()
    f.files.set('/sessione/hindsight-mod.json', { text: '{"retain_mode":"off"}', mtimeMs: 1 })
    expect((await read(f.fs, f.session, true))?.status).toBe('read')
    f.session.root = async () => {
      throw new Error('no')
    }
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    expect((await read(f.fs, f.session, true))?.path).toBe('/sessione/hindsight-mod.json')
  })

  test('il codice dell errore viene dal campo code o dalla testa del messaggio, non dal percorso', async () => {
    const f = fakes({ root: '/work/ENOENT-note', remote: null })
    const fail = (e: unknown) => {
      f.fs.stat = async () => {
        throw e
      }
      return projectFileReader()(f.fs, f.session, true)
    }
    expect((await fail(new Error("EACCES: permission denied, stat '/work/ENOENT-note/hindsight-mod.json'")))?.status).toBe('unreadable')
    expect((await fail(Object.assign(new Error('negato /work/ENOENT-note'), { code: 'EPERM' })))?.status).toBe('unreadable')
    expect((await fail(new Error("ENOENT: no such file or directory, stat '/work/EACCES/hindsight-mod.json'")))?.status).toBe('absent')
  })

  test('un cambio tra illeggibile e assente si vede senza force', async () => {
    const f = fakes()
    const read = projectFileReader()
    let code = 'EACCES'
    f.fs.stat = async () => {
      throw new Error(code)
    }
    expect((await read(f.fs, f.session, true))?.status).toBe('unreadable')
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    code = 'ENOENT'
    expect((await read(f.fs, f.session, false))?.status).toBe('absent')
    expect(await read(f.fs, f.session, false)).toBeUndefined()
  })

  test('una stat rifiutata senza ENOENT vale unreadable, anche se exists non vede il file', async () => {
    const f = fakes()
    f.files.set('/repo/hindsight-mod.json', { text: '{}', mtimeMs: 1 })
    f.fs.stat = async () => {
      throw new Error('EACCES')
    }
    expect(await projectFileReader()(f.fs, f.session, true)).toEqual({ path: '/repo/hindsight-mod.json', status: 'unreadable' })
    f.files.clear()
    expect((await projectFileReader()(f.fs, f.session, true))?.status).toBe('unreadable')
  })

  test('il separatore finale si toglie: / ovunque, \\ solo fuori da POSIX', async () => {
    const path = async (root: string) => (await projectFileReader()(fakes({ root, remote: null }).fs, fakes({ root, remote: null }).session, true))?.path
    expect(await path('/repo/')).toBe('/repo/hindsight-mod.json')
    expect(await path('/strano\\')).toBe('/strano\\/hindsight-mod.json')
    expect(await path('C:\\')).toBe('C:/hindsight-mod.json')
    expect(await path('D:\\progetti\\repo')).toBe('D:\\progetti\\repo/hindsight-mod.json')
  })

  test('letto, assente, illeggibile, JSON non valido, radice non oggetto', async () => {
    const f = fakes()
    const read = () => projectFileReader()(f.fs, f.session, true)
    expect(await read()).toEqual({ path: '/repo/hindsight-mod.json', status: 'absent' })
    f.files.set('/repo/hindsight-mod.json', { text: '{"recall_mode":"off"}', mtimeMs: 1 })
    expect(await read()).toEqual({ path: '/repo/hindsight-mod.json', status: 'read', values: { recall_mode: 'off' } })
    f.unreadable.add('/repo/hindsight-mod.json')
    expect((await read())?.status).toBe('unreadable')
    f.unreadable.clear()
    for (const [text, status] of [['{rotto', 'invalid_json'], ['[1]', 'not_object'], ['null', 'not_object'], ['"x"', 'not_object']]) {
      f.files.set('/repo/hindsight-mod.json', { text: text as string, mtimeMs: 1 })
      expect(await read()).toEqual({ path: '/repo/hindsight-mod.json', status: status as never })
    }
  })

  test('senza radice vale no_root', async () => {
    const f = fakes(null)
    f.session.root = async () => {
      throw new Error('no')
    }
    const read = projectFileReader()
    expect(await read(f.fs, f.session, true)).toEqual({ path: '', status: 'no_root' })
    expect(await read(f.fs, f.session, false)).toBeUndefined()
  })

  test('si rilegge solo se cambiano mtimeMs, size o radice', async () => {
    const f = fakes()
    const read = projectFileReader()
    f.files.set('/repo/hindsight-mod.json', { text: '{"recall_mode":"off"}', mtimeMs: 1 })
    expect((await read(f.fs, f.session, true))?.status).toBe('read')
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    f.files.set('/repo/hindsight-mod.json', { text: '{"recall_mode":"off"}', mtimeMs: 2 })
    expect((await read(f.fs, f.session, false))?.status).toBe('read')
    f.files.set('/repo/hindsight-mod.json', { text: '{"recall_mode":"shadow"}', mtimeMs: 2 })
    expect((await read(f.fs, f.session, false))?.values).toEqual({ recall_mode: 'shadow' })
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    f.files.delete('/repo/hindsight-mod.json')
    expect((await read(f.fs, f.session, false))?.status).toBe('absent')
    expect(await read(f.fs, f.session, false)).toBeUndefined()
    f.setRepo({ root: '/altro', remote: null })
    expect((await read(f.fs, f.session, false))?.path).toBe('/altro/hindsight-mod.json')
    expect(await read(f.fs, f.session, true)).toEqual({ path: '/altro/hindsight-mod.json', status: 'absent' })
  })
})

describe('evento config', () => {
  test('dice file, chiavi applicate, ignorate con il motivo e flag effettivi', () => {
    const r = resolveConfig({ recall_mode: 'shadow' }, { recall_mode: 'off', api_base: 'x', foo: 1 })
    expect(configEvent(r, { path: '/repo/hindsight-mod.json', status: 'read' })).toEqual({
      file: { path: '/repo/hindsight-mod.json', status: 'read' },
      applied: { config: ['recall_mode'], project: ['recall_mode'] },
      ignored: [
        { source: 'project', key: 'api_base', reason: 'blocked' },
        { source: 'project', key: 'foo', reason: 'unknown' },
      ],
      flags: { knowledge_page_mode: 'off', failcheck_mode: 'off', recall_mode: 'off', retain_mode: 'off' },
      secrets: { openai_api_key: 'unset', typesafe_api_key: 'unset', anthropic_api_key: 'unset', voyage_api_key: 'unset' },
    })
  })

  test('le chiavi sensitive compaiono solo come set o unset', () => {
    const r = resolveConfig({ anthropic_api_key: 'sk-ant-segreto-lungo-abcdefghijklmnop', openai_api_key: '', typesafe_api_key: '   ' }, { voyage_api_key: 'pa-segreto' })
    const event = configEvent(r, { path: '/repo/hindsight-mod.json', status: 'read' })
    expect(event.applied.config).toEqual(['anthropic_api_key', 'openai_api_key', 'typesafe_api_key'])
    expect(event.secrets).toEqual({ openai_api_key: 'unset', typesafe_api_key: 'unset', anthropic_api_key: 'set', voyage_api_key: 'unset' })
    expect(JSON.stringify(event)).not.toContain('segreto')
  })

  test('i valori applicati non entrano: niente credenziali di api_base', () => {
    const r = resolveConfig({ api_base: 'http://utente:passwordlunga@host:8888/v1/default' }, undefined)
    const event = configEvent(r, { path: '/repo/hindsight-mod.json', status: 'read' })
    expect(event.applied.config).toEqual(['api_base'])
    expect(JSON.stringify(event)).not.toContain('passwordlunga')
  })
})

describe('debug_panel (spec/ui/spec.md §12)', () => {
  test('auto vale da /config e dal file del progetto; un altro valore lascia command', () => {
    expect(resolveConfig({ debug_panel: 'auto' }, undefined).config.debug_panel).toBe('auto')
    expect(project({ debug_panel: 'auto' }).config.debug_panel).toBe('auto')
    expect(resolveConfig({ debug_panel: 'auto' }, { debug_panel: 'command' }).config.debug_panel).toBe('command')
    const wrong = project({ debug_panel: 'sempre' })
    expect([wrong.config.debug_panel, wrong.ignored]).toEqual(['command', [{ source: 'project', key: 'debug_panel', reason: 'invalid' }]])
  })

  test('il manifest ha il campo con gli stessi valori', () => {
    expect(manifest.userConfig.debug_panel).toMatchObject({ type: 'string', options: ['command', 'auto'], default: 'command' })
  })
})
