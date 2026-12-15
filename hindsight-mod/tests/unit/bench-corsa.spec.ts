import { describe, expect, test } from 'bun:test'
import { type Corsa, readJev2 } from '../../src/core/bench/dataset'
import type { Riepilogo } from '../../src/core/bench/report'
import { DIR, fakeDataset, gateReply, HOME, IDS, jevReply, KEYS, realDataset, sha, world } from './bench-world'

// Spec benchmark «Decisioni sui test», corsa: ripresa, riga a metà, config diversa, soglia e giri alla ripresa, chiavi,
// --set, rapporto --set, stima su stdout, nessuna chiave nei file; invarianti 3, 4, 6 e 8 del piano di ICH-496; dataset
// veri. Porte finte, file in memoria in byte.

const CORSA = `${DIR}/corsa.json`
const RIGHE = `${DIR}/righe.jsonl`
const GREZZE = `${DIR}/grezze.jsonl`
const bad = (ids: string[]) => (id: string) => (ids.includes(id) ? ('network' as const) : gateReply(Number(id.slice(1)) % 3 === 2 ? 'skip' : 'retain'))

describe('ripresa', () => {
  test('rifà solo le righe mancanti; il rapporto conta ancora gli errori tecnici dei tentativi rifatti', async () => {
    const w = world({ openai: bad(['w000', 'w001', 'w002']) })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(1)
    const w2 = world({}, {})
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    expect(await w2.run(['gate', DIR, '--giri', '1'])).toBe(0)
    expect(w2.calls.filter(c => c.provider === 'openai').map(c => c.id)).toEqual(['w000', 'w001', 'w002'])
    expect(w2.out()).toContain('righe da fare: 3\nrighe già fatte: 197\n')
    expect(w2.jsonl(RIGHE)).toHaveLength(203)
    const r = w2.json<Riepilogo>(`${DIR}/riepilogo.json`)
    expect(r.righe).toEqual({ attese: 200, complete: 200, mancanti: 0 })
    // I 3 network del primo lancio restano contati, ma non sono latenze: 200 chiamate del gate con un esito di produzione.
    expect(r.tecnici).toBe(3)
    expect(r.metriche.latenze.gate.n).toBe(200)
    expect(w2.text(`${DIR}/rapporto.md`)).toContain('Errori tecnici in tutti i tentativi (righe rifatte o da rifare): 3')
  })

  test('3: una riga scritta a metà in fondo, con testo non ASCII, si tronca in byte e la riga nuova resta intatta', async () => {
    const w = world({ openai: bad(['w000']) })
    await w.run(['gate', DIR, '--giri', '1'])
    const half = '{"giro":1,"id":"w000","meta":"perché è già ✓ così'
    const lenRighe = w.data.get(RIGHE)?.length ?? 0
    const lenGrezze = w.data.get(GREZZE)?.length ?? 0
    const append = (p: string, s: string) => w.files.append(p, s)
    await append(RIGHE, half)
    await append(GREZZE, half)
    const w2 = world()
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    expect(await w2.run(['gate', DIR, '--giri', '1'])).toBe(0)
    expect(w2.ops).toContain(`truncate ${RIGHE} ${lenRighe}`)
    expect(w2.ops).toContain(`truncate ${GREZZE} ${lenGrezze}`)
    // Ogni riga si legge: la nuova non si è attaccata alla coda.
    const righe = w2.jsonl(RIGHE)
    expect(righe.at(-1)).toMatchObject({ id: 'w000', completa: true })
    expect(w2.jsonl(GREZZE).at(-1)).toMatchObject({ id: 'w000', esito: 'valida' })
  })

  test('la riga a metà non conta: rapporto la salta senza troncare', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    await w.files.append(RIGHE, '{"giro":1,"id":"w0')
    expect(await w.run(['rapporto', DIR])).toBe(0)
    expect(w.ops.filter(o => o.startsWith('truncate'))).toEqual([])
  })

  test('config diversa → exit 2 col valore che cambia, nessuna chiamata né scrittura', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const ops = w.ops.length
    const calls = w.calls.length
    expect(await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_gate_model=gpt-altro'])).toBe(2)
    expect(w.err()).toContain('retain_gate_model è "gpt-5.6-luna" nella corsa e "gpt-altro" nel lancio')
    expect([w.ops.length, w.calls.length]).toEqual([ops, calls])
  })

  test('un flag omesso vale il suo default', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_gate_timeout=30'])
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(2)
    expect(w.err()).toContain('retain_gate_timeout è 30 nella corsa e 20 nel lancio')
  })

  test('retain_jev_threshold diversa e --giri cresciuto: ripresa ammessa', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const before = w.calls.length
    expect(await w.run(['gate', DIR, '--giri', '2', '--set', 'retain_jev_threshold=0.6'])).toBe(0)
    expect(w.calls.slice(before).filter(c => c.provider === 'openai')).toHaveLength(200)
    const c = w.json<Corsa>(CORSA)
    expect([c.giri, c.config.retain_jev_threshold, c.lanci.length]).toEqual([2, 0.6, 2])
    expect(w.json<Riepilogo>(`${DIR}/riepilogo.json`).metriche.giri_completi).toEqual([1, 2])
  })

  test('--giri minore → exit 2', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '2'])
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(2)
    expect(w.err()).toContain('--giri può solo crescere')
  })

  test('dataset cambiato → exit 2', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const w2 = world({}, { dataset: async () => fakeDataset({ 'split.json': JSON.stringify({ controllo: IDS.filter((_, i) => i % 2 === 0), selezione: IDS.filter((_, i) => i % 2 === 1) }) }) })
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    expect(await w2.run(['gate', DIR, '--giri', '1'])).toBe(2)
    expect(w2.err()).toContain('sha256 di split.json')
  })
})

describe('chiavi', () => {
  const cases: [string, Record<string, string>, string][] = [
    ['OPENAI_API_KEY assente', { TYPESAFE_API_KEY: 'ts' }, 'OPENAI_API_KEY'],
    ['OPENAI_API_KEY di soli spazi', { OPENAI_API_KEY: '  \t', TYPESAFE_API_KEY: 'ts' }, 'OPENAI_API_KEY'],
    ['TYPESAFE_API_KEY assente con Jev acceso', { OPENAI_API_KEY: 'sk' }, 'TYPESAFE_API_KEY'],
    ['ANTHROPIC_API_KEY non vale per OpenAI', { ANTHROPIC_API_KEY: 'sk-ant', TYPESAFE_API_KEY: 'ts' }, 'OPENAI_API_KEY'],
  ]
  for (const [nome, env, msg] of cases)
    test(`${nome} → exit 2 senza chiamate né cartella`, async () => {
      const w = world()
      expect(await w.run(['gate', DIR], env)).toBe(2)
      expect(w.err()).toContain(msg)
      expect([w.calls, w.ops]).toEqual([[], []])
    })
})

describe('--set', () => {
  const errori: [string, string][] = [
    ['nope=1', 'chiave sconosciuta nope'],
    ['recall_banks=["a"]', 'il sottocomando non legge recall_banks'],
    ['retain_gate_timeout=0', 'valore non valido per retain_gate_timeout'],
    ['retain_jev_threshold=null', 'valore non valido per retain_jev_threshold'],
    // JSON null resta null anche per una chiave stringa: non diventa la stringa "null".
    ['retain_gate_model=null', 'valore non valido per retain_gate_model'],
    ['retain_gate_model=', 'valore non valido per retain_gate_model'],
    ['retain_jev_enabled=sì', 'valore non valido per retain_jev_enabled'],
  ]
  for (const [arg, msg] of errori)
    test(`${arg} → exit 2`, async () => {
      const w = world()
      expect(await w.run(['gate', DIR, '--set', arg])).toBe(2)
      expect(w.err()).toContain(msg)
      expect(w.err()).toContain('uso: ')
      expect([w.calls, w.ops]).toEqual([[], []])
    })

  test('chiave segreta → exit 2 senza ripetere il valore', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--set', 'openai_api_key=sk-da-non-ripetere'])).toBe(2)
    expect(w.err()).toContain('openai_api_key è una chiave segreta')
    expect(w.err()).not.toContain('sk-da-non-ripetere')
    expect(await w.run(['gate', DIR, '--set', 'sk-senza-uguale'])).toBe(2)
    expect(w.err()).not.toContain('sk-senza-uguale')
  })

  test('cartella vuota (una variabile non impostata) → uso ed exit 2, senza chiamate né scritture', async () => {
    for (const argv of [['gate', ''], ['rapporto', '']]) {
      const w = world()
      expect(await w.run(argv)).toBe(2)
      expect(w.err()).toContain('la cartella della corsa non può essere vuota')
      expect([w.calls, w.ops]).toEqual([[], []])
    }
  })

  test('nessun messaggio d\'uso ripete il testo di un argomento rifiutato, che può essere una chiave', async () => {
    const s = 'sk-da-non-ripetere'
    for (const argv of [
      ['gate', `--set=openai_api_key=${s}`],
      ['gate', `--openai_api_key=${s}`],
      ['gate', DIR, s],
      ['rapporto', DIR, s],
      [s],
      ['gate', '--set', `retain_gate_timeout=${s}`],
    ]) {
      const w = world()
      expect(await w.run(argv)).toBe(2)
      expect(w.err()).toContain('uso: ')
      expect(w.err()).not.toContain(s)
    }
  })

  test('valore JSON, stringa e numero arrivano nella config della corsa', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_jev_enabled=false', '--set', 'retain_gate_model=gpt-x', '--set', 'retain_gate_timeout=30'])).toBe(0)
    expect(w.json<Corsa>(CORSA).config).toMatchObject({ retain_jev_enabled: false, retain_gate_model: 'gpt-x', retain_gate_timeout: 30 })
    expect(w.calls[0]?.timeoutMs).toBe(30000)
    expect(JSON.parse(w.calls[0]?.init?.body ?? '{}').model).toBe('gpt-x')
  })

  test('la stringa JSON "null" è un valore stringa, diversa da null', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_gate_model="null"'])).toBe(0)
    expect(w.json<Corsa>(CORSA).config.retain_gate_model).toBe('null')
  })

  test('argomenti sbagliati → uso ed exit 2', async () => {
    // Cifre che non danno un intero sicuro: 400 nove diventano Infinity, 2^53 + 1 si arrotonda.
    const enorme = '9'.repeat(400)
    for (const argv of [[], ['nuovo'], ['gate', '--giri', 'tre'], ['gate', '--concorrenza', '0'], ['gate', '--giri', enorme], ['gate', '--concorrenza', enorme], ['gate', '--giri', '9007199254740993'], ['gate', 'a', 'b'], ['gate', '--boh'], ['rapporto'], ['rapporto', DIR, '--giri', '2'], ['rapporto', DIR, '--set', 'retain_gate_model=x']]) {
      const w = world()
      expect(await w.run(argv)).toBe(2)
      expect(w.err()).toContain('uso: ')
    }
  })
})

describe('rapporto', () => {
  test('rapporto --set retain_jev_threshold: nessuna chiamata, soglia scritta in corsa.json', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const calls = w.calls.length
    expect(await w.run(['rapporto', DIR, '--set', 'retain_jev_threshold=0.6'])).toBe(0)
    expect(w.calls).toHaveLength(calls)
    expect(w.json<Corsa>(CORSA).config.retain_jev_threshold).toBe(0.6)
    const r = w.json<Riepilogo>(`${DIR}/riepilogo.json`)
    expect(r.scelta?.soglia_config).toBe(0.6)
    expect(r.metriche.con_jev?.jev_rejected).toBe(w.jsonl(RIGHE).filter(x => x.jev?.f1 !== null && x.jev?.f1 !== undefined && x.jev.f1 < 0.6).length)
    expect(w.text(`${DIR}/rapporto.md`)).toContain('ICH-194 (doc/benchmark-modelli/gate.jsonl, righe di luna)')
  })

  test('rapporto di una cartella senza corsa → exit 2', async () => {
    const w = world()
    expect(await w.run(['rapporto', '/niente'])).toBe(2)
    expect(w.err()).toContain('corsa illeggibile')
  })
})

describe('stdout e file', () => {
  test('stima delle chiamate prima, cartella alla fine; rapporto uguale su stdout e in rapporto.md', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    expect(w.out().startsWith(`cartella: ${DIR}\nrighe da fare: 200\nrighe già fatte: 0\nchiamate previste: gate 200, Jev 200\n`)).toBe(true)
    expect(w.out()).toContain(w.text(`${DIR}/rapporto.md`))
    expect(w.out().endsWith(`\ncartella: ${DIR}\n`)).toBe(true)
  })

  test('cartella di default sotto ~/.local/state con la data UTC', async () => {
    const w = world()
    expect(await w.run(['gate', '--giri', '1', '--set', 'retain_jev_enabled=false'])).toBe(0)
    expect(w.ops[0]).toBe(`mkdir ${HOME}/.local/state/hindsight-mod/bench/gate-19700101-000000`)
  })

  test('8: nessuna chiave nei file della corsa, anche se il fornitore la ripete nella risposta', async () => {
    // I due fornitori ripetono la chiave intera nel corpo: un 400 diagnostico del gate e un campo in più di Jev.
    const w = world({
      openai: id => (id === 'w000' ? { status: 400, text: `{"error":"chiave non valida: ${KEYS.OPENAI_API_KEY}"}` } : gateReply('retain')),
      typesafe: () => {
        const r = jevReply(0.9)
        return r === 'network' || r === 'hang' ? r : { ...r, text: r.text.replace('{', `{"eco":"${KEYS.TYPESAFE_API_KEY}",`) }
      },
    })
    await w.run(['gate', DIR, '--giri', '1'])
    await w.run(['rapporto', DIR])
    const names = ['corsa.json', 'righe.jsonl', 'grezze.jsonl', 'riepilogo.json', 'rapporto.md']
    expect(names.every(n => w.data.has(`${DIR}/${n}`))).toBe(true)
    for (const n of names) for (const k of Object.values(KEYS)) expect(w.text(`${DIR}/${n}`)).not.toContain(k)
    expect(w.text(GREZZE)).toContain('chiave non valida: [chiave]')
    expect(w.text(GREZZE)).toContain('\\"eco\\":\\"[chiave]\\"')
    for (const k of Object.values(KEYS)) expect(w.out() + w.err()).not.toContain(k)
  })

  test('una chiave con caratteri che JSON deve escapare non resta in nessuna forma, nemmeno dentro un corpo JSON', async () => {
    const key = 'sk-a"b\\c'
    const esc = (s: string) => JSON.stringify(s).slice(1, -1)
    const w = world({ openai: id => (id === 'w000' ? { status: 400, text: JSON.stringify({ error: `chiave non valida: ${key}` }) } : gateReply('skip')) })
    await w.run(['gate', DIR, '--giri', '1'], { ...KEYS, OPENAI_API_KEY: key })
    for (const n of ['righe.jsonl', 'grezze.jsonl', 'riepilogo.json', 'rapporto.md'])
      for (const forma of [key, esc(key), esc(esc(key))]) expect(w.text(`${DIR}/${n}`)).not.toContain(forma)
    expect(w.text(GREZZE)).toContain('chiave non valida: [chiave]')
  })

  test('grezze.jsonl con 0600, cartella nuova con 0700', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    expect([w.modes.get(DIR), w.modes.get(GREZZE)]).toEqual([0o700, 0o600])
  })
})

describe('4: cartella della corsa', () => {
  test('righe senza corsa.json → exit 2, mai una corsa nuova', async () => {
    const w = world()
    w.mkdir(DIR)
    w.put(RIGHE, '{"giro":1}\n')
    expect(await w.run(['gate', DIR])).toBe(2)
    expect(w.err()).toContain('non ha corsa.json')
    expect([w.calls, w.ops]).toEqual([[], []])
  })

  test('righe con corsa.json non valido → exit 2', async () => {
    const w = world()
    w.mkdir(DIR)
    w.put(CORSA, '{"sottocomando":"gate"}')
    w.put(RIGHE, '{"giro":1}\n')
    expect(await w.run(['gate', DIR])).toBe(2)
    expect([w.calls, w.ops]).toEqual([[], []])
  })

  test('cartella esistente vuota → corsa nuova, senza mkdir né permessi cambiati', async () => {
    const w = world()
    w.mkdir(DIR)
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    expect(w.ops.some(o => o.startsWith('mkdir'))).toBe(false)
    expect(w.modes.has(DIR)).toBe(false)
    expect(w.json<Corsa>(CORSA).finestre).toHaveLength(200)
  })

  test('cartella con altri file e senza corsa.json → exit 2', async () => {
    const w = world()
    w.mkdir(DIR)
    w.put(`${DIR}/appunti.txt`, 'x')
    expect(await w.run(['gate', DIR])).toBe(2)
    expect([w.calls, w.ops]).toEqual([[], []])
  })

  test('un file al posto della cartella → exit 2', async () => {
    const w = world()
    w.put(DIR, 'x')
    expect(await w.run(['gate', DIR])).toBe(2)
    expect(w.err()).toContain('non è una cartella')
  })

  // L'elenco delle finestre di corsa.json decide righe attese e metriche: vuoto, con un doppione o con un id che il
  // dataset non ha → exit 2, mai una corsa da zero righe che esce con 0.
  const elenchi: [string, (f: Corsa['finestre']) => Corsa['finestre'], string[]][] = [
    ['vuoto', () => [], ['gate', 'rapporto']],
    ['con un doppione', f => [...f.slice(0, 199), f[0]!], ['gate', 'rapporto']],
    ['con un id fuori dal dataset', f => [...f.slice(0, 199), { ...f[199]!, id: 'zzz' }], ['gate']],
  ]
  for (const [nome, cambia, cmds] of elenchi)
    for (const cmd of cmds)
      test(`${cmd}: elenco delle finestre ${nome} → exit 2 senza chiamate né scritture`, async () => {
        const w = world()
        expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
        const c = w.json<Corsa>(CORSA)
        w.put(CORSA, JSON.stringify({ ...c, finestre: cambia(c.finestre) }))
        w.calls.length = 0
        w.ops.length = 0
        expect(await w.run([cmd, DIR])).toBe(2)
        expect([w.calls, w.ops]).toEqual([[], []])
      })

  test('gate: grezze.jsonl illeggibile alla ripresa → exit 2, righe.jsonl non troncato', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    await w.files.append(RIGHE, '{"giro":1,"id":"w0')
    const prima = w.data.get(RIGHE)?.length
    const read = w.files.read
    w.files.read = p => (p === GREZZE ? Promise.reject(new Error('EACCES')) : read(p))
    w.calls.length = 0
    w.ops.length = 0
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(2)
    expect(w.err()).toContain(`file della corsa illeggibile: ${GREZZE}`)
    expect([w.calls, w.ops, w.data.get(RIGHE)?.length]).toEqual([[], [], prima])
  })

  // La cartella elenca il file, ma la lettura rifiuta (permessi persi in una copia): exit 2, mai un'eccezione.
  for (const nome of ['corsa.json', 'righe.jsonl'])
    for (const cmd of ['gate', 'rapporto'])
      test(`${cmd}: ${nome} elencato ma illeggibile → exit 2 senza chiamate né scritture`, async () => {
        const w = world()
        expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
        const read = w.files.read
        w.files.read = p => (p === `${DIR}/${nome}` ? Promise.reject(new Error('EACCES')) : read(p))
        w.calls.length = 0
        w.ops.length = 0
        expect(await w.run([cmd, DIR])).toBe(2)
        expect(w.err()).toContain(`${DIR}/${nome}`)
        expect([w.calls, w.ops]).toEqual([[], []])
      })
})

describe('6: controlli prima di scrivere', () => {
  test('riferimento illeggibile → exit 2, cartella non creata, nessuna chiamata', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--riferimento', '/non/esiste/gate.jsonl'])).toBe(2)
    expect(w.err()).toContain('riferimento illeggibile')
    expect([w.calls, w.ops, w.dirs.has(DIR)]).toEqual([[], [], false])
  })

  test('riferimento di default illeggibile → exit 2', async () => {
    const w = world({}, { riferimento: () => Promise.reject(new Error('ENOENT')) })
    expect(await w.run(['gate', DIR])).toBe(2)
    expect([w.calls, w.ops]).toEqual([[], []])
  })

  test('riferimento di un altro sottocomando → exit 2', async () => {
    const w = world()
    w.mkdir('/rif')
    w.put('/rif/corsa.json', JSON.stringify({ sottocomando: 'filtro' }))
    w.put('/rif/righe.jsonl', '')
    expect(await w.run(['gate', DIR, '--riferimento', '/rif'])).toBe(2)
    expect(w.err()).toContain('non di gate')
    expect([w.calls, w.ops]).toEqual([[], []])
  })

  test('riferimento con la ripresa: tronca solo dopo i controlli', async () => {
    const w = world({ openai: bad(['w000']) })
    await w.run(['gate', DIR, '--giri', '1'])
    await w.files.append(RIGHE, '{"gi')
    const ops = w.ops.length
    expect(await w.run(['gate', DIR, '--giri', '1', '--riferimento', '/non/esiste'])).toBe(2)
    expect(w.ops.length).toBe(ops)
  })
})

describe('dataset', () => {
  test('dataset veri: 200 finestre, 67 retain e 133 skip, metà da 100, sha256 in corsa.json', async () => {
    const files = realDataset()
    const j = readJev2(files)
    expect(j.finestre).toHaveLength(200)
    expect([j.finestre.filter(f => f.etichetta === 'retain').length, j.finestre.filter(f => f.etichetta === 'skip').length]).toEqual([67, 133])
    expect([j.finestre.filter(f => f.meta === 'selezione').length, j.finestre.filter(f => f.meta === 'controllo').length]).toEqual([100, 100])
    const w = world({ openai: () => gateReply('skip') }, { dataset: async () => files })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    expect(w.json<Corsa>(CORSA).dataset).toEqual({
      'windows.jsonl': files['windows.jsonl'].sha256,
      'retain_labels.jsonl': files['retain_labels.jsonl'].sha256,
      'split.json': files['split.json'].sha256,
    })
    // Lo sha256 è quello dei byte del file, a capo CRLF compresi.
    expect(files['windows.jsonl'].sha256).toBe(sha(new TextEncoder().encode(files['windows.jsonl'].text)))
  })

  const rotti: [string, Parameters<typeof fakeDataset>[0]][] = [
    ['id doppio in windows.jsonl', { 'windows.jsonl': `${JSON.stringify({ id: 'w000', content: 'x' })}\n${fakeDataset()['windows.jsonl'].text}` }],
    ['id in più nelle etichette', { 'retain_labels.jsonl': `${fakeDataset()['retain_labels.jsonl'].text}${JSON.stringify({ id: 'w999', expected_action: 'skip' })}\n` }],
    ['id in tutte e due le metà', { 'split.json': JSON.stringify({ selezione: IDS, controllo: ['w000'] }) }],
    ['199 finestre', { 'windows.jsonl': fakeDataset()['windows.jsonl'].text.split('\r\n').slice(1).join('\r\n') }],
    ['riga non JSON', { 'retain_labels.jsonl': 'non json\n' }],
  ]
  for (const [nome, over] of rotti)
    test(`${nome} → exit 2 senza chiamate`, async () => {
      const w = world({}, { dataset: async () => fakeDataset(over) })
      expect(await w.run(['gate', DIR])).toBe(2)
      expect(w.err()).toContain('dataset: ')
      expect([w.calls, w.ops]).toEqual([[], []])
    })

  test('dataset illeggibile → exit 2', async () => {
    const w = world({}, { dataset: () => Promise.reject(new Error('ENOENT')) })
    expect(await w.run(['gate', DIR])).toBe(2)
    expect(w.err()).toContain('dataset illeggibile')
  })
})
