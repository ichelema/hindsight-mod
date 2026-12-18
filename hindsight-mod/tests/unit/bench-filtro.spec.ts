import { describe, expect, test } from 'bun:test'
import { BenchError } from '../../src/core/bench/dataset'
import { type CorsaFiltro, ESITI_FILE, type FiltroConfig, GOLD_FILE, pickFiltro, readGold, REGISTRAZIONI, riferimentoFiltroIch194, type RigaFiltro } from '../../src/core/bench/filtro'
import { misuraFiltro, type RiepilogoFiltro } from '../../src/core/bench/filtro-report'
import { CATALOG, resolveConfig } from '../../src/core/config'
import { candidati, DIR, fakeGold, fakeMems, filtroReply, fixtures, KEYS, prompt, QIDS, realFile, realText, type Reply, world } from './bench-world'

// Spec benchmark «Decisioni sui test», filtro (§6, §8): taglio, bypass, scelta, fail-open, pertinenza, stop su 401,
// chiavi, --set, rapporto, riferimento, ripresa, dataset veri e vettori di ICH-194. Porte finte, mai rete. Ogni test
// controlla numero di chiamate ed esiti: un fornitore senza risposta diventa network e non deve passare in silenzio.

type Grezza = { giro: number; id: string; fornitore: string; richiesta: { url: string; metodo: string; corpo: string } | null; stato: number | null; esito: string; errore: string | null; latenza_ms: number | null }
const RIGHE = `${DIR}/righe.jsonl`
const GREZZE = `${DIR}/grezze.jsonl`
const RIEPILOGO = `${DIR}/riepilogo.json`
const CORSA = `${DIR}/corsa.json`
const DEF: FiltroConfig = pickFiltro(resolveConfig({}, undefined).config)
const anth = (w: ReturnType<typeof world>) => w.calls.filter(c => c.provider === 'anthropic')
const righe = (w: ReturnType<typeof world>) => w.jsonl<RigaFiltro>(RIGHE)
const riga = (w: ReturnType<typeof world>, id: string) => righe(w).find(r => r.id === id)
const ANT = { HINDSIGHT_ANTHROPIC_API_KEY: KEYS.HINDSIGHT_ANTHROPIC_API_KEY }

// Per domanda: classe di ogni indice (default high).
const per = (t: Record<string, (i: number) => 'high' | 'medium' | 'low'>) => (id: string, _n: number, init: Parameters<typeof filtroReply>[0]): Reply =>
  filtroReply(init, t[id] ?? (() => 'high'))

describe('riga', () => {
  test('richiesta del §10 con la query del §4 e i 3 risultati tagliati da 5', async () => {
    const w = world()
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    expect(anth(w)).toHaveLength(18)
    const c = anth(w).find(x => x.id === 'q01')
    expect(c?.url).toBe('https://api.anthropic.com/v1/messages')
    expect(c?.timeoutMs).toBe(10000)
    expect(c?.init?.headers).toEqual({ 'Content-Type': 'application/json', 'anthropic-version': '2023-06-01', 'x-api-key': KEYS.HINDSIGHT_ANTHROPIC_API_KEY })
    const body = JSON.parse(c?.init?.body ?? '{}')
    expect(body.model).toBe(CATALOG.recall_result_filter_model.def)
    // La query è il prompt senza spazi ai bordi; i candidati sono i primi 3 risultati.
    expect(body.messages[0].content).toBe(
      `## Prompt corrente\n${prompt('q01').trim()}\n\n## Memorie da classificare\n[0] (world) Alfa: memoria q01 uno\n[1] (observation) memoria q01 due\n[2] (?) memoria q01 tre con beta`,
    )
    const r = riga(w, 'q01')
    expect(r).toMatchObject({ giro: 1, completa: true, filtro: { esito: 'valida', errore: null, usage: { ingresso: 1000, uscita: 50 } } })
    expect(r?.risultati).toEqual([
      { indice: 0, pertinente: true, bypass: false, classe: 'high', destino: 'iniettata' },
      { indice: 1, pertinente: false, bypass: false, classe: 'high', destino: 'iniettata' },
      { indice: 2, pertinente: true, bypass: false, classe: 'high', destino: 'iniettata' },
    ])
    const s = w.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.metriche.qualita).toMatchObject({ domande: 18, iniettate: 54, iniettate_pertinenti: 36, percentuale_pertinenti: 66.7, pertinenti_perse: 0, proposte: 0 })
    expect(s.token.anthropic).toEqual({ ingresso: 18000, uscita: 900 })
  })

  test('query redatta e tagliata a recall_max_prompt_chars', async () => {
    const segreto = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789'
    const g = fakeGold()
    const reg = `${REGISTRAZIONI}/2026-q01.json`
    g.set(reg, (g.get(reg) ?? '').replace('dove sta la config', `chiave ${segreto} dove`))
    const w2 = world({}, { fixture: fixtures(g) })
    expect(await w2.run(['filtro', DIR, '--giri', '1', '--set', 'recall_max_prompt_chars=30'], ANT)).toBe(0)
    const user: string = JSON.parse(anth(w2).find(x => x.id === 'q01')?.init?.body ?? '{}').messages[0].content
    const query = user.slice('## Prompt corrente\n'.length, user.indexOf('\n\n## Memorie'))
    expect(query).toHaveLength(30)
    expect(query.startsWith('domanda q01: chiave ')).toBe(true)
    expect(user).not.toContain('sk-ant-api03')
  })

  test('bypass a 0,8 esatto senza chiamata; appena sotto è un candidato', async () => {
    const mems = (id: string) =>
      fakeMems(id).map((m, i) => (id === 'q01' ? { ...m, scores: { reranker: 0.8 } } : id === 'q02' && i === 0 ? { ...m, scores: { reranker: 0.7999 } } : m))
    const w = world({}, { fixture: fixtures(fakeGold({ mems })) })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    expect(w.out()).toContain('chiamate previste: filtro 17\n')
    expect(anth(w).map(c => c.id)).not.toContain('q01')
    expect(anth(w)).toHaveLength(17)
    expect(riga(w, 'q01')).toEqual({
      giro: 1,
      id: 'q01',
      completa: true,
      filtro: null,
      risultati: [0, 1, 2].map(indice => ({ indice, pertinente: indice !== 1, bypass: true, classe: null, destino: 'iniettata' })),
    })
    expect(riga(w, 'q02')?.risultati[0]).toMatchObject({ bypass: false, classe: 'high' })
    expect(w.jsonl<Grezza>(GREZZE).map(g => g.id)).not.toContain('q01')
  })

  test('un bypass e due candidati: solo i candidati nella richiesta, il bypass entra senza classe', async () => {
    const mems = (id: string) => fakeMems(id).map((m, i) => (i === 1 ? { ...m, scores: { reranker: 0.95 } } : m))
    const w = world({ anthropic: per({ q01: () => 'low' }) }, { fixture: fixtures(fakeGold({ mems })) })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    expect(anth(w)).toHaveLength(18)
    const user: string = JSON.parse(anth(w).find(x => x.id === 'q01')?.init?.body ?? '{}').messages[0].content
    // Etichette 0..n-1 dei candidati, non la posizione nei risultati (ADR 0039).
    expect(user).toContain('\n[0] (world) ')
    expect(user).toContain('\n[1] (?) ')
    expect(user).not.toContain('\n[2] ')
    expect(riga(w, 'q01')?.risultati.map(r => [r.bypass, r.classe, r.destino])).toEqual([
      [false, 'low', 'caduta'],
      [true, null, 'iniettata'],
      [false, 'low', 'caduta'],
    ])
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.qualita).toMatchObject({ pertinenti_perse: 2 })
  })
})

describe('scelta del §11', () => {
  // q01: high, medium, low; q02: tutte medium; q03: tutte low; le altre high.
  const tabella = { q01: (i: number) => (['high', 'medium', 'low'] as const)[i] ?? 'low', q02: () => 'medium' as const, q03: () => 'low' as const }

  test('default: high entra, le medium solo se non entra niente, le low cadono', async () => {
    const w = world({ anthropic: per(tabella) })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    expect(anth(w)).toHaveLength(18)
    expect(riga(w, 'q01')?.risultati.map(r => [r.classe, r.destino])).toEqual([
      ['high', 'iniettata'],
      ['medium', 'caduta'],
      ['low', 'caduta'],
    ])
    expect(riga(w, 'q02')?.risultati.map(r => r.destino)).toEqual(['proposta', 'proposta', 'proposta'])
    expect(riga(w, 'q03')?.risultati.map(r => r.destino)).toEqual(['caduta', 'caduta', 'caduta'])
    // 15 domande con 3 iniettate (2 pertinenti) + q01 con una (pertinente); q02 propone 3 (2 pertinenti).
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.qualita).toEqual({
      domande: 18,
      iniettate: 46,
      iniettate_pertinenti: 31,
      percentuale_pertinenti: 67.4,
      pertinenti_perse: 3,
      domande_di_consenso: 1,
      proposte: 3,
      proposte_pertinenti: 2,
      domande_senza_pertinenti_iniettate: 2,
      fail_open: 0,
    })
  })

  test('consent_recall_medium=drop: le medium cadono', async () => {
    const w = world({ anthropic: per(tabella) })
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'consent_recall_medium=drop'], ANT)).toBe(0)
    expect(riga(w, 'q02')?.risultati.map(r => r.destino)).toEqual(['caduta', 'caduta', 'caduta'])
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.qualita).toMatchObject({ proposte: 0, domande_di_consenso: 0, pertinenti_perse: 5 })
  })

  test('consent_recall_high=ask: gli automatici diventano proposte; iniettate + proposte + cadute = risultati', async () => {
    const mems = (id: string) => fakeMems(id).map((m, i) => (id === 'q04' && i === 0 ? { ...m, scores: { reranker: 0.9 } } : m))
    const w = world({ anthropic: per(tabella) }, { fixture: fixtures(fakeGold({ mems })) })
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'consent_recall_high=ask'], ANT)).toBe(0)
    expect(riga(w, 'q01')?.risultati.map(r => r.destino)).toEqual(['proposta', 'caduta', 'caduta'])
    expect(riga(w, 'q04')?.risultati.map(r => [r.bypass, r.destino])).toEqual([
      [true, 'proposta'],
      [false, 'proposta'],
      [false, 'proposta'],
    ])
    const q = w.json<RiepilogoFiltro>(RIEPILOGO).metriche.qualita
    expect(q).toMatchObject({ iniettate: 0, iniettate_pertinenti: 0, percentuale_pertinenti: null, proposte: 49, domande_di_consenso: 17 })
    for (const r of righe(w)) expect(r.risultati).toHaveLength(3)
  })
})

describe('fail-open ed esiti', () => {
  test('http 400, timeout, risposta non valida e refusal → fail-open: tutte iniettate e contate, righe complete', async () => {
    const replies: Record<string, Reply> = {
      q01: { status: 400, text: 'bad' },
      q02: 'hang',
      q03: { status: 200, text: 'non json' },
      q04: { status: 200, text: JSON.stringify({ stop_reason: 'refusal', content: [] }) },
    }
    const w = world({ anthropic: (id, n, init) => replies[id] ?? filtroReply(init, () => 'low') })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(1)
    expect(anth(w)).toHaveLength(18)
    const esiti = ['q01', 'q02', 'q03', 'q04'].map(id => riga(w, id))
    expect(esiti.map(r => [r?.completa, r?.filtro?.esito, r?.filtro?.errore])).toEqual([
      [true, 'rifiutata', 'http 400'],
      [true, 'timeout', 'timeout'],
      [true, 'non_valida', 'json'],
      [true, 'non_valida', 'refusal'],
    ])
    for (const r of esiti) expect(r?.risultati.map(x => [x.classe, x.destino])).toEqual(Array(3).fill([null, 'iniettata']))
    expect(riga(w, 'q02')?.filtro?.latenza_ms).toBe(10000)
    const s = w.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.metriche.qualita).toMatchObject({ fail_open: 4, iniettate: 12, iniettate_pertinenti: 8 })
    expect(s.errori).toEqual({ non_valide: 2, timeout: 1, rifiutate: 1, tecnici: 0, chiave: 0 })
    expect(s.avvisi).toContain('1 risposte rifiutate dal fornitore')
    expect(s.metriche.latenze.filtro.n).toBe(18)
    expect(w.jsonl<Grezza>(GREZZE).find(g => g.id === 'q02')).toMatchObject({ esito: 'timeout', stato: null, fornitore: 'anthropic' })
  })

  test('network, http 429 e http 500 → righe mancanti, exit 1, nessuna latenza', async () => {
    const bad: Record<string, Reply> = { q01: 'network', q02: { status: 429, text: '' }, q03: { status: 500, text: '' } }
    const w = world({ anthropic: (id, n, init) => bad[id] ?? filtroReply(init, () => 'high') })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(1)
    expect(righe(w).filter(r => !r.completa).map(r => [r.id, r.filtro?.esito, r.filtro?.errore])).toEqual([
      ['q01', 'tecnico', 'network'],
      ['q02', 'tecnico', 'http 429'],
      ['q03', 'tecnico', 'http 500'],
    ])
    const s = w.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.righe).toEqual({ attese: 18, complete: 15, mancanti: 3 })
    expect(s.metriche.latenze.filtro.n).toBe(15)
    expect(s.metriche.qualita.iniettate).toBeNull()
    expect(s.metriche.senza_filtro).toBeNull()
  })

  test('http 401 con --concorrenza 1 → una chiamata, exit 2, stderr con Anthropic', async () => {
    const w = world({ anthropic: () => ({ status: 401, text: 'bad key' }) })
    expect(await w.run(['filtro', DIR, '--giri', '1', '--concorrenza', '1'], ANT)).toBe(2)
    expect(anth(w)).toHaveLength(1)
    expect(righe(w)).toMatchObject([{ id: 'q01', completa: false, filtro: { esito: 'chiave', errore: 'http 401' } }])
    expect(w.err()).toContain('chiave rifiutata da Anthropic (http 401)')
    const s = w.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.righe.mancanti).toBe(18)
    expect(s.errori.chiave).toBe(1)
    expect(w.data.has(`${DIR}/rapporto.md`)).toBe(true)
  })
})

describe('pertinenza', () => {
  test('min_hits 1 e 2, maiuscole nel testo e nel pattern; min_hits 0 vale 1', async () => {
    const mems = (id: string) => [
      { text: `ALFA e Beta per ${id}`, type: 'world' },
      { text: `solo alfa per ${id}`, type: 'world' },
      { text: `niente per ${id}`, type: 'world' },
    ]
    const gold = (id: string) => ({ expected: ['Alfa', 'BETA'], min_hits: id === 'q01' ? 2 : id === 'q02' ? 0 : 1 })
    const g = await readGold(fixtures(fakeGold({ mems, gold })))
    const p = (id: string) => g.domande.find(d => d.id === id)?.risultati.map(r => r.pertinente)
    expect(p('q01')).toEqual([true, false, false])
    expect(p('q02')).toEqual([true, true, false])
    expect(p('q03')).toEqual([true, true, false])
  })
})

describe('chiavi e --set', () => {
  const cases: [string, Record<string, string>][] = [
    ['assente', {}],
    ['di soli spazi', { HINDSIGHT_ANTHROPIC_API_KEY: ' \t ' }],
    ['ANTHROPIC_API_KEY non vale', { ANTHROPIC_API_KEY: 'sk-ant' }],
  ]
  for (const [nome, env] of cases)
    test(`chiave ${nome} → exit 2 senza chiamate né cartella`, async () => {
      const w = world()
      expect(await w.run(['filtro', DIR], env)).toBe(2)
      expect(w.err()).toContain('HINDSIGHT_ANTHROPIC_API_KEY')
      expect([w.calls, w.ops]).toEqual([[], []])
    })

  test('filtro spento: nessuna chiave, nessuna chiamata, tutte iniettate', async () => {
    const w = world()
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'recall_result_filter_enabled=false'], {})).toBe(0)
    expect(w.calls).toEqual([])
    expect(w.out()).toContain('chiamate previste: filtro 0 (filtro spento)\n')
    expect(w.data.has(GREZZE)).toBe(false)
    expect(righe(w).every(r => r.completa && r.filtro === null && r.risultati.every(x => x.destino === 'iniettata' && x.classe === null))).toBe(true)
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.qualita).toMatchObject({ iniettate: 54, iniettate_pertinenti: 36, fail_open: 0 })
  })

  const errori: [string, string][] = [
    ['retain_jev_threshold=0.5', 'il sottocomando non legge retain_jev_threshold'],
    ['recall_min_prompt_chars=10', 'il sottocomando non legge recall_min_prompt_chars'],
    ['recall_banks=["a"]', 'il sottocomando non legge recall_banks'],
    ['recall_max_results=0', 'valore non valido per recall_max_results'],
    ['consent_recall_high=drop', 'valore non valido per consent_recall_high'],
    ['anthropic_api_key=sk-da-non-ripetere', 'anthropic_api_key è una chiave segreta'],
  ]
  for (const [arg, msg] of errori)
    test(`--set ${arg.split('=')[0]} → exit 2`, async () => {
      const w = world()
      expect(await w.run(['filtro', DIR, '--set', arg], ANT)).toBe(2)
      expect(w.err()).toContain(msg)
      expect(w.err()).not.toContain('sk-da-non-ripetere')
      expect([w.calls, w.ops]).toEqual([[], []])
    })

  test('--set recall_max_results=2: due risultati per riga, config in corsa.json', async () => {
    const w = world()
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'recall_max_results=2', '--set', 'recall_result_filter_model=claude-altro'], ANT)).toBe(0)
    expect(righe(w).every(r => r.risultati.length === 2)).toBe(true)
    expect(w.json<CorsaFiltro>(CORSA).config).toEqual({ ...DEF, recall_max_results: 2, recall_result_filter_model: 'claude-altro' })
    expect(JSON.parse(anth(w)[0]?.init?.body ?? '{}').model).toBe('claude-altro')
    // Il riferimento di ICH-194 ha 3 risultati per riga.
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).avvisi).toContain('recall_max_results del riferimento (3) diverso da quello della corsa (2)')
  })

  test('nessuna chiave nei file della corsa, anche se il fornitore la ripete', async () => {
    const k = KEYS.HINDSIGHT_ANTHROPIC_API_KEY
    const w = world({ anthropic: (id, n, init) => (id === 'q01' ? { status: 400, text: `{"error":"chiave non valida: ${k}"}` } : filtroReply(init, () => 'high')) })
    await w.run(['filtro', DIR, '--giri', '1'], ANT)
    await w.run(['rapporto', DIR])
    for (const n of ['corsa.json', 'righe.jsonl', 'grezze.jsonl', 'riepilogo.json', 'rapporto.md']) expect(w.text(`${DIR}/${n}`)).not.toContain(k)
    expect(w.text(GREZZE)).toContain('chiave non valida: [chiave]')
    const g = w.jsonl<Grezza>(GREZZE).find(x => x.id === 'q02')
    expect(Object.keys(g?.richiesta ?? {})).toEqual(['url', 'metodo', 'corpo'])
    expect(w.modes.get(GREZZE)).toBe(0o600)
  })
})

describe('rapporto e riferimento', () => {
  test('rapporto di una corsa filtro: stesso riepilogo, nessuna chiamata; --set retain_jev_threshold → exit 2 senza scritture', async () => {
    const w = world()
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    const prima = w.json<RiepilogoFiltro>(RIEPILOGO)
    const calls = w.calls.length
    expect(await w.run(['rapporto', DIR])).toBe(0)
    expect(w.calls).toHaveLength(calls)
    expect({ ...w.json<RiepilogoFiltro>(RIEPILOGO), data: '' }).toEqual({ ...prima, data: '' })
    const ops = w.ops.length
    expect(await w.run(['rapporto', DIR, '--set', 'retain_jev_threshold=0.5'])).toBe(2)
    expect(w.err()).toContain('il sottocomando filtro non legge retain_jev_threshold')
    expect(w.ops).toHaveLength(ops)
  })

  test('testa e tabelle del rapporto', async () => {
    const w = world()
    await w.run(['filtro', DIR, '--giri', '1'], ANT)
    const md = w.text(`${DIR}/rapporto.md`)
    for (const s of [
      '# Benchmark filtro',
      '- Sottocomando: `filtro`',
      '`recall_result_filter_threshold` = `0.8`',
      '`esiti.jsonl` sha256 `',
      '`hindsight-recall/2026-q01.json` sha256 `',
      '- Giri: 1 (completi: 1); righe complete 18, mancanti 0',
      '- Token: Anthropic ingresso 18000, uscita 900',
      '- Riferimento: ICH-194 (doc/benchmark-modelli/filtro.jsonl, righe di haikuapi)',
      '| percentuale_pertinenti | 66,7% | 81,8% | -15,1 punti |',
      '| iniettate | 54 | 33 | +21 |',
      '## Senza filtro',
      '| iniettate | 54 |',
    ])
      expect(md).toContain(s)
    expect(md).not.toContain('api_key')
    expect(w.out().startsWith(`cartella: ${DIR}\nrighe da fare: 18\nrighe già fatte: 0\nchiamate previste: filtro 18\n`)).toBe(true)
    // Il dataset finto ha gli id di ICH-194 ma non i suoi sha256.
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).avvisi).toContain('riferimento senza sha256 del dataset (righe di ICH-194): il confronto vale solo se gli id coincidono')
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).avvisi.some(a => a.startsWith('dataset del riferimento diverso'))).toBe(false)
  })

  test('riferimento: una corsa con il filtro spento ricalcolata con la config della corsa → 54 iniettate', async () => {
    const w = world()
    expect(await w.run(['filtro', '/a', '--giri', '1', '--set', 'recall_result_filter_enabled=false'], {})).toBe(0)
    expect(await w.run(['filtro', DIR, '--giri', '1', '--riferimento', '/a'], ANT)).toBe(0)
    const s = w.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.metriche_riferimento.qualita).toMatchObject({ iniettate: 54, iniettate_pertinenti: 36 })
    expect(s.avvisi).toEqual([])
    // Con consent_recall_high=ask anche le righe del riferimento senza chiamata diventano proposte.
    expect(await w.run(['filtro', '/b', '--giri', '1', '--set', 'consent_recall_high=ask', '--riferimento', '/a'], ANT)).toBe(0)
    expect(w.json<RiepilogoFiltro>('/b/riepilogo.json').metriche_riferimento.qualita).toMatchObject({ iniettate: 0, proposte: 54 })
  })

  test('--riferimento gate.jsonl, una corsa gate o un file mancante → exit 2 senza chiamate né cartella', async () => {
    const w = world()
    w.put('/rif/gate.jsonl', realText('doc/benchmark-modelli/gate.jsonl'))
    expect(await w.run(['filtro', DIR, '--riferimento', '/rif/gate.jsonl'], ANT)).toBe(2)
    expect(w.err()).toContain('riferimento non valido')
    w.mkdir('/g')
    w.put('/g/corsa.json', JSON.stringify({ sottocomando: 'gate' }))
    w.put('/g/righe.jsonl', '')
    expect(await w.run(['filtro', DIR, '--riferimento', '/g'], ANT)).toBe(2)
    expect(w.err()).toContain('non di filtro')
    expect(await w.run(['filtro', DIR, '--riferimento', '/non/esiste.jsonl'], ANT)).toBe(2)
    expect(w.err()).toContain('riferimento illeggibile')
    expect([w.calls, w.ops, w.dirs.has(DIR)]).toEqual([[], [], false])
  })

  test('una corsa filtro come riferimento di gate → exit 2', async () => {
    const w = world()
    await w.run(['filtro', '/f', '--giri', '1'], ANT)
    const calls = w.calls.length
    expect(await w.run(['gate', DIR, '--riferimento', '/f'])).toBe(2)
    expect(w.err()).toContain('non di gate')
    expect(w.calls).toHaveLength(calls)
  })
})

describe('corsa', () => {
  test('ripresa che rifà solo le righe mancanti', async () => {
    const w = world({ anthropic: (id, n, init) => (['q01', 'q02', 'q03'].includes(id) ? 'network' : filtroReply(init, () => 'high')) })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(1)
    const w2 = world()
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    expect(await w2.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    expect(anth(w2).map(c => c.id)).toEqual(['q01', 'q02', 'q03'])
    expect(w2.out()).toContain('righe da fare: 3\nrighe già fatte: 15\nchiamate previste: filtro 3\n')
    const s = w2.json<RiepilogoFiltro>(RIEPILOGO)
    expect(s.righe).toEqual({ attese: 18, complete: 18, mancanti: 0 })
    expect(s.errori.tecnici).toBe(3)
    expect(w2.json<CorsaFiltro>(CORSA).lanci).toHaveLength(2)
  })

  test('config diversa alla ripresa → exit 2; --giri cresciuto → ammesso', async () => {
    const w = world()
    await w.run(['filtro', DIR, '--giri', '1'], ANT)
    const calls = w.calls.length
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'consent_recall_medium=drop'], ANT)).toBe(2)
    expect(w.err()).toContain('consent_recall_medium è "ask" nella corsa e "drop" nel lancio')
    expect(w.calls).toHaveLength(calls)
    expect(await w.run(['filtro', DIR, '--giri', '2'], ANT)).toBe(0)
    expect(w.calls).toHaveLength(calls + 18)
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.giri_completi).toEqual([1, 2])
  })

  test('elenco delle domande di corsa.json non valido → exit 2 senza chiamate né scritture', async () => {
    const w = world()
    await w.run(['filtro', DIR, '--giri', '1'], ANT)
    const c = w.json<CorsaFiltro>(CORSA)
    for (const domande of [c.domande.slice(1), [...c.domande.slice(1), 'q02'], [...c.domande.slice(1), 'q99']]) {
      w.put(CORSA, JSON.stringify({ ...c, domande }))
      w.calls.length = 0
      w.ops.length = 0
      expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(2)
      expect([w.calls, w.ops]).toEqual([[], []])
    }
  })

  const rotti: [string, (g: Map<string, string>) => void][] = [
    ['17 domande', g => g.set(ESITI_FILE, (g.get(ESITI_FILE) ?? '').replace(/^.*"q18".*\n/m, ''))],
    ['domanda senza gold', g => g.set(GOLD_FILE, (g.get(GOLD_FILE) ?? '').replace('"id":"q05"', '"id":"q99"'))],
    ['pattern che non compila', g => g.set(GOLD_FILE, (g.get(GOLD_FILE) ?? '').replace('"ALFA"', '"(alfa"'))],
    ['registrazione mancante', g => g.delete(`${REGISTRAZIONI}/2026-q07.json`)],
    ['registrazione non JSON', g => g.set(`${REGISTRAZIONI}/2026-q07.json`, 'non json')],
    ['file con /', g => g.set(ESITI_FILE, (g.get(ESITI_FILE) ?? '').replace('2026-q03.json', '../2026-q03.json'))],
    ['senza voce di recall', g => g.set(`${REGISTRAZIONI}/2026-q02.json`, JSON.stringify({ stdin: { prompt: 'x' }, http: [] }))],
    ['memoria con text vuoto', g => g.set(`${REGISTRAZIONI}/2026-q02.json`, (g.get(`${REGISTRAZIONI}/2026-q02.json`) ?? '').replace('memoria q02 due', ' \\t '))],
    ['memoria con text non stringa', g => g.set(`${REGISTRAZIONI}/2026-q02.json`, (g.get(`${REGISTRAZIONI}/2026-q02.json`) ?? '').replace('"memoria q02 due"', '42'))],
    ['gold_questions.json illeggibile', g => g.delete(GOLD_FILE)],
  ]
  for (const [nome, rompi] of rotti)
    test(`dataset: ${nome} → exit 2 senza chiamate né cartella`, async () => {
      const g = fakeGold()
      rompi(g)
      const w = world({}, { fixture: fixtures(g) })
      expect(await w.run(['filtro', DIR], ANT)).toBe(2)
      expect(w.err()).toContain('dataset')
      expect([w.calls, w.ops, w.dirs.has(DIR)]).toEqual([[], [], false])
    })
})

describe('dataset veri', () => {
  const vero = (rel: string) => Promise.resolve(realFile(rel))

  test('18 domande, 54 risultati tagliati, 32 pertinenti, nessun testo vuoto; sha256 in corsa.json', async () => {
    const g = await readGold(vero)
    expect(g.domande.map(d => d.id)).toEqual(QIDS)
    const tagliati = g.domande.flatMap(d => d.risultati.slice(0, 3))
    expect(tagliati).toHaveLength(54)
    expect(tagliati.filter(r => r.pertinente)).toHaveLength(32)
    expect(Object.keys(g.sha256)).toHaveLength(20)
    const w = world({}, { fixture: vero })
    expect(await w.run(['filtro', DIR, '--giri', '1', '--set', 'recall_result_filter_enabled=false'], {})).toBe(0)
    const c = w.json<CorsaFiltro>(CORSA)
    expect(c.dataset).toEqual(g.sha256)
    expect(c.dataset['esiti.jsonl']).toBe(realFile(ESITI_FILE).sha256)
    expect(c.dataset['gold_questions.json']).toBe(realFile(GOLD_FILE).sha256)
    expect(c.dataset['hindsight-recall/20261021T202415856427Z-11658.json']).toBe(realFile(`${REGISTRAZIONI}/20261021T202415856427Z-11658.json`).sha256)
    // La riga «senza filtro» coincide con quella di riepilogo.json di ICH-194.
    const atteso = JSON.parse(realText('doc/benchmark-modelli/riepilogo.json')).filtro.senza_filtro
    const { medium_proposte, ...resto } = atteso
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).metriche.senza_filtro).toEqual({ ...resto, proposte: medium_proposte, percentuale_pertinenti: 59.3 })
    // Con i dati veri gli id dei giri di ICH-194 coincidono con quelli della corsa.
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).avvisi).toEqual(['riferimento senza sha256 del dataset (righe di ICH-194): il confronto vale solo se gli id coincidono'])
  })

  test('6 risultati in bypass: non vanno al filtro, ogni altro risultato sì', async () => {
    const w = world({}, { fixture: vero })
    expect(await w.run(['filtro', DIR, '--giri', '1'], ANT)).toBe(0)
    const r = righe(w)
    expect(r.flatMap(x => x.risultati).filter(x => x.bypass)).toHaveLength(6)
    const chiamate = r.filter(x => x.filtro !== null)
    expect(anth(w)).toHaveLength(chiamate.length)
    expect(w.out()).toContain(`chiamate previste: filtro ${chiamate.length}\n`)
    expect(chiamate.every(x => x.filtro?.esito === 'valida')).toBe(true)
    expect(anth(w).flatMap(c => candidati(c.init))).toHaveLength(54 - 6)
    expect(r.filter(x => x.filtro === null).every(x => x.risultati.every(y => y.bypass))).toBe(true)
  })
})

describe('vettori di contratto: filtro.jsonl di ICH-194', () => {
  const ids = QIDS
  const testo = () => realText('doc/benchmark-modelli/filtro.jsonl')
  const riepilogo = () => JSON.parse(realText('doc/benchmark-modelli/riepilogo.json')).filtro
  const vettori: [string, { iniettate: number; pertinenti: number; perse: number; p50: number; p95: number }][] = [
    ['luna', { iniettate: 41, pertinenti: 28, perse: 4, p50: 1950, p95: 3389 }],
    ['haikuapi', { iniettate: 33, pertinenti: 27, perse: 5, p50: 1528, p95: 3489 }],
  ]
  for (const [modello, v] of vettori)
    test(`${modello}: mediane ${v.iniettate} / ${v.pertinenti} / ${v.perse}, latenze ${v.p50} / ${v.p95} su 54 chiamate`, () => {
      const rif = riferimentoFiltroIch194('ICH-194', testo(), ids, modello, DEF)
      expect([rif.righe.length, rif.giri, rif.dataset, rif.max_results]).toEqual([54, 3, null, 3])
      const m = misuraFiltro(rif.domande, rif.giri, rif.righe)
      expect(m.giri_completi).toEqual([1, 2, 3])
      expect(m.qualita).toMatchObject({ iniettate: v.iniettate, iniettate_pertinenti: v.pertinenti, pertinenti_perse: v.perse })
      expect(m.latenze.filtro).toEqual({ p50: v.p50, p95: v.p95, n: 54 })
      // Tutte le colonne della mediana di riepilogo.json; medium_proposte è «proposte» con i default.
      const { medium_proposte, ...resto } = riepilogo()[modello].mediana
      expect(m.qualita).toMatchObject({ ...resto, proposte: medium_proposte })
    })

  const riga = (o: object) => JSON.stringify({ giro: 1, modello: 'haikuapi', domanda: 'q01', latenza_ms: 100, fallito: false, candidati: [], ...o })
  test('conversione: fallito → esito errore, fail-open con tutti i risultati iniettati, la latenza conta', () => {
    const candidati = [
      { indice: 0, pertinente: true, bypass: true, classe: null },
      { indice: 1, pertinente: false, bypass: false, classe: 'low' },
      { indice: 2, pertinente: true, bypass: false, classe: 'medium' },
    ]
    const testo = [
      riga({ domanda: 'q01', fallito: true, candidati, latenza_ms: 700 }),
      riga({ domanda: 'q02', candidati }),
      riga({ domanda: 'q03', candidati: candidati.map(c => ({ ...c, bypass: false, classe: 'medium' })) }),
      riga({ modello: 'luna', domanda: 'q04' }),
    ].join('\n')
    const rif = riferimentoFiltroIch194('rif', testo, ids, 'haikuapi', DEF)
    expect(rif.righe).toHaveLength(3)
    const of = (id: string) => rif.righe.find(r => r.id === id)
    expect(of('q01')).toEqual({
      giro: 1,
      id: 'q01',
      completa: true,
      filtro: { esito: 'errore', errore: 'fallito', latenza_ms: 700, usage: null },
      risultati: candidati.map(c => ({ ...c, destino: 'iniettata' })),
    })
    expect(of('q02')?.risultati.map(r => r.destino)).toEqual(['iniettata', 'caduta', 'caduta'])
    expect(of('q03')?.risultati.map(r => r.destino)).toEqual(['proposta', 'proposta', 'proposta'])
    // Con la config della corsa: medium drop.
    const drop = riferimentoFiltroIch194('rif', testo, ids, 'haikuapi', { ...DEF, consent_recall_medium: 'drop' })
    expect(drop.righe.find(r => r.id === 'q03')?.risultati.map(r => r.destino)).toEqual(['caduta', 'caduta', 'caduta'])
    const m = misuraFiltro(['q01', 'q02', 'q03'], 1, rif.righe)
    expect(m.qualita).toMatchObject({ fail_open: 1, iniettate: 4 })
    expect(m.latenze.filtro).toEqual({ p50: 100, p95: 700, n: 3 })
  })

  test('controllo di forma: una riga senza candidati validi o senza righe del modello → BenchError', () => {
    expect(() => riferimentoFiltroIch194('rif', riga({ candidati: [{ indice: 0 }] }), ids, 'haikuapi', DEF)).toThrow(BenchError)
    expect(() => riferimentoFiltroIch194('rif', riga({ fallito: 'no' }), ids, 'haikuapi', DEF)).toThrow(BenchError)
    expect(() => riferimentoFiltroIch194('rif', riga({ modello: 'luna' }), ids, 'haikuapi', DEF)).toThrow('nessuna riga di haikuapi')
  })

  test('confronto della percentuale in punti', async () => {
    const w = world()
    await w.run(['filtro', DIR, '--giri', '1'], ANT)
    expect(w.json<RiepilogoFiltro>(RIEPILOGO).confronto.find(c => c.metrica === 'qualita.percentuale_pertinenti')).toEqual({
      metrica: 'qualita.percentuale_pertinenti',
      corsa: 66.7,
      riferimento: 81.8,
      differenza: -15.1,
      unita: 'punti',
    })
  })
})
