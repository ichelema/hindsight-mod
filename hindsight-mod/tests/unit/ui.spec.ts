import { describe, expect, test } from 'bun:test'
import type { LogRow } from '../../src/core/debug-log'
import type { InvalidateQuestion, OpenQuestion, SaveQuestion } from '../../src/core/retain-questions'
import { DEAD_MS, type StoreResult } from '../../src/core/session-state'
import { addDebug, bandView, collectLost, CONTEXT_LABEL, DEBUG_CLOSED, DEBUG_EMPTY, DEBUG_OPENED, DEBUG_TITLE, debugClosedKey, debugView, EXIT, exitKey, exitReply, exitStop, FIELD_LABEL, fieldContext, LOST_OPEN, lostAtEnd, lostKey, lostRows, lostText, NO_SURFACE, opensDebug, PANE_TITLE, QUESTIONS_FOOTER, QUESTIONS_UNREAD, questionsReply, questionView, recordLost, redrawsDebug, restoreLost, statusLine } from '../../src/core/ui'
import type { StorePort } from '../../src/ports/ports'
import { versions } from './versions'

// Testi del pannello delle domande e del comando (spec/ui/spec.md §3, §5, «Decisioni sui test», punto secondario).

const AT = '2026-12-03T10:00:00.000Z'
const save = (more: Partial<SaveQuestion> = {}): SaveQuestion => ({
  kind: 'save',
  createdAt: AT,
  why: 'uncertain',
  preview: 'Il recall usa due bank: core e progetto.',
  context: 'architettura del recall Hindsight',
  contextSource: 'gate',
  bank: 'b',
  bankUrl: 'http://h/v1/default/banks/b',
  item: { content: 'x', context: '', tags: [], observation_scopes: [], timestamp: AT, metadata: {}, document_id: 'd' },
  ...more,
})
const memory = (n: number, text = `memoria ${n}`) => ({ id: `m${n}`, text, bank: `bank-${n}`, bankUrl: `http://h/v1/default/banks/bank-${n}` })
const retire = (memories: InvalidateQuestion['memories'], reason = 'la sessione usa due bank'): InvalidateQuestion => ({ kind: 'invalidate', createdAt: AT, reason, memories })
const open = (...questions: (SaveQuestion | InvalidateQuestion)[]): OpenQuestion[] => questions.map((question, i) => ({ id: `q${i + 1}`, question }))

describe('costanti della UI', () => {
  test('titolo e testi fissi', () => {
    expect([PANE_TITLE, NO_SURFACE, QUESTIONS_FOOTER]).toEqual(['Hindsight', 'nessuna interfaccia in questa sessione.', 'Le domande senza risposta si scartano a fine sessione.'])
  })
})

describe('risposta di /hindsight-domande', () => {
  test('nessuna, una, più domande', () => {
    expect([0, 1, 2, 12].map(questionsReply)).toEqual(['nessuna domanda aperta.', '1 domanda aperta.', '2 domande aperte.', '12 domande aperte.'])
  })

  test('lettura dello store rifiutata', () => {
    expect(QUESTIONS_UNREAD).toBe('domande non lette: riprova.')
  })
})

describe('riga di stato', () => {
  test('nessuna riga a 0, poi una o più domande', () => {
    expect([0, 1, 2, 12].map(statusLine)).toEqual([undefined, 'Hindsight: 1 domanda aperta', 'Hindsight: 2 domande aperte', 'Hindsight: 12 domande aperte'])
  })
})

// Guardia di /exit (§11, ADR 0007).
describe('guardia di /exit', () => {

  test('testo al singolare e al plurale', () => {
    expect([1, 2, 12].map(exitReply)).toEqual([
      '1 domanda aperta. Se esci, viene scartata: rispondi nel pannello, oppure ripeti /exit per uscire.',
      '2 domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.',
      '12 domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.',
    ])
  })

  test('chiave dell avviso nello stato della sessione', () => {
    expect([EXIT, exitKey('abc')]).toEqual(['ui:exit', 's:abc:ui:exit'])
  })

  test('senza domande l uscita passa, con o senza avviso', () => {
    expect([exitStop([], undefined), exitStop([], ['q1'])]).toEqual([undefined, undefined])
  })

  test('nessun avviso: l uscita si ferma e salva gli id delle domande aperte, in fila', () => {
    expect(exitStop(open(save(), save(), retire([memory(1)])), undefined)).toEqual(['q1', 'q2', 'q3'])
  })

  test('avviso senza una delle domande aperte: l uscita si ferma di nuovo e salva tutti gli id', () => {
    expect(exitStop(open(save(), save()), ['q1'])).toEqual(['q1', 'q2'])
  })

  // Review di ICH-263, #2: il ritiro dello stesso turno ha il createdAt del salvataggio.
  test('una domanda nuova con lo stesso createdAt di una già avvisata ferma di nuovo', () => {
    expect(exitStop(open(save(), retire([memory(1)])), ['q1'])).toEqual(['q1', 'q2'])
  })

  test('avviso che copre tutte le domande: l uscita passa, anche con id di domande già risposte', () => {
    expect(exitStop(open(save(), save()), ['q1', 'q2'])).toBeUndefined()
    expect(exitStop(open(save()), ['q0', 'q1', 'q2'])).toBeUndefined()
  })

  test('un avviso che non è un elenco vale come nessun avviso', () => {
    expect([42, 'q1', null, { q1: true }, AT].map(warned => exitStop(open(save()), warned))).toEqual([['q1'], ['q1'], ['q1'], ['q1'], ['q1']])
  })
})

describe('vista del pannello delle domande', () => {
  test('senza domande niente da disegnare', () => {
    expect(questionView([])).toBeUndefined()
  })

  test('salvataggio con il context del gate: domanda in grassetto, preview intera, context dim, nessuna etichetta', () => {
    expect(questionView(open(save()))).toEqual({
      id: 'q1',
      rows: [
        [{ text: 'Vuoi che salvi questa memoria?', bold: true }],
        [{ text: 'Il recall usa due bank: core e progetto.' }],
        [],
        [{ text: 'Context: architettura del recall Hindsight', dim: true, field: true }],
        [],
      ],
      context: 'architettura del recall Hindsight',
    })
  })

  for (const [source, label] of [
    ['explicit', 'indicato da te'],
    ['proposal', 'proposto dal modello'],
    ['fallback', 'ricavato da repo/branch'],
  ] as const)
    test(`salvataggio con il context ${source}: etichetta «${label}» in dim sotto il context`, () => {
      expect(questionView(open(save({ contextSource: source })))?.rows.slice(3)).toEqual([
        [{ text: 'Context: architettura del recall Hindsight', dim: true, field: true }],
        [{ text: label, dim: true }],
        [],
      ])
    })

  test('la preview resta intera, anche lunga e su più righe', () => {
    const preview = `${'a'.repeat(400)}\nseconda riga`
    expect(questionView(open(save({ preview })))?.rows[1]).toEqual([{ text: preview }])
  })

  test('il context sta su una riga: ogni sequenza di a capo diventa uno spazio, nella riga e nel valore del campo', () => {
    const view = questionView(open(save({ context: 'prima\nseconda\r\n\nterza' })))
    expect(view?.rows[3]).toEqual([{ text: 'Context: prima seconda terza', dim: true, field: true }])
    expect(view?.context).toBe('prima seconda terza')
  })

  test('con più domande disegna la prima e « (1 di N)» in dim accanto alla domanda', () => {
    const view = questionView(open(save({ preview: 'la prima' }), save({ preview: 'la seconda' }), retire([memory(1)])))
    expect(view?.id).toBe('q1')
    expect(view?.rows.slice(0, 2)).toEqual([
      [
        { text: 'Vuoi che salvi questa memoria?', bold: true },
        { text: ' (1 di 3)', dim: true },
      ],
      [{ text: 'la prima' }],
    ])
  })

  test('ritiro di una memoria: domanda al singolare, riga della memoria con il bank, motivo in dim', () => {
    expect(questionView(open(retire([memory(1, 'Il recall usa un solo bank')])))).toEqual({
      id: 'q1',
      rows: [[{ text: 'Ritiro la memoria contraddetta?', bold: true }], [{ text: '«Il recall usa un solo bank» (bank bank-1)' }], [{ text: 'Motivo: la sessione usa due bank', dim: true }], []],
    })
  })

  test('ritiro di tre memorie: domanda al plurale, una riga per memoria nell ordine, « (1 di N)» con altre domande', () => {
    expect(questionView(open(retire([memory(1), memory(2), memory(3)]), save()))?.rows).toEqual([
      [
        { text: 'Ritiro le memorie contraddette?', bold: true },
        { text: ' (1 di 2)', dim: true },
      ],
      [{ text: '«memoria 1» (bank bank-1)' }],
      [{ text: '«memoria 2» (bank bank-2)' }],
      [{ text: '«memoria 3» (bank bank-3)' }],
      [{ text: 'Motivo: la sessione usa due bank', dim: true }],
      [],
    ])
  })

  test('il testo di una memoria ritirata si taglia a 300 code point: i primi 299 più «…»', () => {
    const exact = '𝒜'.repeat(300)
    const long = '𝒜'.repeat(301)
    const rows = questionView(open(retire([memory(1, exact), memory(2, long)])))?.rows
    expect(rows?.[1]).toEqual([{ text: `«${exact}» (bank bank-1)` }])
    expect(rows?.[2]).toEqual([{ text: `«${'𝒜'.repeat(299)}…» (bank bank-2)` }])
  })
})

// Il context che Sì manda dal campo (§6, decisione dell'utente del 2026-12-04 su ICH-261).
describe('context di Sì dal campo', () => {
  // Sul terminale Claude Code aggiunge «: » dopo la label del campo (ICH-662): il campo si legge «Context: …» come la
  // riga di testo.
  test('etichetta del campo', () => {
    expect(FIELD_LABEL).toBe('Context')
    expect(CONTEXT_LABEL).toBe('Context: ')
  })

  test('senza bozza niente: Sì salva come senza campo', () => {
    expect(fieldContext(undefined, 'dominio del progetto')).toBeUndefined()
  })

  test('bozza uguale al context, anche dopo un giro di modifiche: niente', () => {
    expect(fieldContext('dominio del progetto', 'dominio del progetto')).toBeUndefined()
  })

  test('bozza che su una riga è il context della vista, già su una riga: niente', () => {
    const context = questionView(open(save({ context: 'prima\nseconda' })))?.context ?? ''
    expect(fieldContext('prima\r\nseconda', context)).toBeUndefined()
    expect(fieldContext('prima seconda', context)).toBeUndefined()
  })

  test('bozza cambiata: il testo della persona, con ogni sequenza di a capo diventata uno spazio', () => {
    expect(fieldContext('mio\ncontext\r\n\rnuovo', 'dominio del progetto')).toBe('mio context nuovo')
  })

  test('spazi ai bordi: il campo resta non cambiato, anche con un context su più righe (review, #2)', () => {
    expect(fieldContext('  dominio del progetto ', 'dominio del progetto')).toBeUndefined()
    const context = questionView(open(save({ context: 'dominio\ndel progetto' })))?.context ?? ''
    expect(fieldContext('dominio del progetto ', context)).toBeUndefined()
  })

  test('testo cambiato con spazi ai bordi e campo vuoto passano così come sono: li toglie e li giudica il retain (spec del retain §13)', () => {
    expect(fieldContext(' mio context ', 'dominio del progetto')).toBe(' mio context ')
    expect(fieldContext('', 'dominio del progetto')).toBe('')
  })
})

// La domanda nella fascia sotto la soglia del pannello (§7, §8).
describe('vista della fascia', () => {
  test('il blocco della domanda c è solo con domande e con il pannello non in vista', () => {
    expect(bandView([], false)).toBeUndefined()
    expect(bandView(open(save()), true)).toBeUndefined()
    expect(bandView(open(save()), false)?.id).toBe('q1')
  })

  test('una domanda di salvataggio con il context del gate: «Hindsight» in grassetto senza «1 di N», preview, context in dim senza etichetta', () => {
    expect(bandView(open(save()), false)).toEqual({
      id: 'q1',
      rows: [
        [
          { text: 'Hindsight', bold: true },
          { text: ' — Vuoi che salvi questa memoria?' },
        ],
        [{ text: 'Il recall usa due bank: core e progetto.' }],
        [{ text: 'Context: architettura del recall Hindsight', dim: true }],
      ],
    })
  })

  for (const [source, label] of [
    ['explicit', 'indicato da te'],
    ['proposal', 'proposto dal modello'],
    ['fallback', 'ricavato da repo/branch'],
  ] as const)
    test(`context ${source}: l etichetta «${label}» tra parentesi sulla riga del context`, () => {
      expect(bandView(open(save({ contextSource: source })), false)?.rows[2]).toEqual([{ text: `Context: architettura del recall Hindsight (${label})`, dim: true }])
    })

  test('il context sta su una riga, come nel pannello', () => {
    expect(bandView(open(save({ context: 'prima\nseconda\r\n\nterza' })), false)?.rows[2]).toEqual([{ text: 'Context: prima seconda terza', dim: true }])
  })

  test('anche la preview e il testo della memoria ritirata stanno su una riga: la fascia non supera le sue righe (review #2)', () => {
    expect(bandView(open(save({ preview: 'prima\nseconda\r\nterza' })), false)?.rows[1]).toEqual([{ text: 'prima seconda terza' }])
    expect(bandView(open(retire([memory(1, 'un fatto\nsu due righe')])), false)?.rows[1]).toEqual([{ text: '«un fatto su due righe» (bank bank-1)' }])
  })

  test('con più domande la prima, con « · 1 di N» dopo «Hindsight»', () => {
    const view = bandView(open(save({ preview: 'la prima' }), save({ preview: 'la seconda' }), retire([memory(1)])), false)
    expect(view?.id).toBe('q1')
    expect(view?.rows.slice(0, 2)).toEqual([
      [
        { text: 'Hindsight', bold: true },
        { text: ' · 1 di 3 — Vuoi che salvi questa memoria?' },
      ],
      [{ text: 'la prima' }],
    ])
  })

  test('ritiro di una memoria: domanda al singolare, la memoria con il bank, motivo in dim', () => {
    expect(bandView(open(retire([memory(1, 'Il recall usa un solo bank')])), false)?.rows).toEqual([
      [
        { text: 'Hindsight', bold: true },
        { text: ' — Ritiro la memoria contraddetta?' },
      ],
      [{ text: '«Il recall usa un solo bank» (bank bank-1)' }],
      [{ text: 'Motivo: la sessione usa due bank', dim: true }],
    ])
  })

  test('ritiro di tre memorie: domanda al plurale e solo la prima memoria, tagliata a 300 code point', () => {
    const long = '𝒜'.repeat(301)
    expect(bandView(open(retire([memory(1, long), memory(2), memory(3)]), save()), false)?.rows).toEqual([
      [
        { text: 'Hindsight', bold: true },
        { text: ' · 1 di 2 — Ritiro le memorie contraddette?' },
      ],
      [{ text: `«${'𝒜'.repeat(299)}…» (bank bank-1)` }],
      [{ text: 'Motivo: la sessione usa due bank', dim: true }],
    ])
  })
})

// Domande perse (spec/ui/spec.md §11, §14, «Decisioni sui test», punto secondario): conteggio a session.end, somma delle
// chiavi ui:lost: e testo dell'avviso.
describe('domande perse', () => {
  const ONE = 'Hindsight: 1 domanda senza risposta scartata: la sua sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).'
  const many = (n: number) => `Hindsight: ${n} domande senza risposta scartate: la loro sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).`

  // Store in memoria: ops riceve "<op> <chiave>" nell'ordine; refuse dice le chiamate che rifiutano. Le chiamate
  // versionate (getVersioned, setIf, deleteIf) passano da ops e da refuse con lo stesso nome delle normali. refuse gira
  // prima della chiamata: un test ci scrive nella Map per fare l'altro processo che arriva in mezzo. bump: una versione
  // nuova senza scritture.
  function memStore(entries: [string, unknown][] = [], refuse: (op: string) => boolean = () => false) {
    const m = new Map<string, unknown>(entries)
    const ops: string[] = []
    const call = (op: string) => {
      ops.push(op)
      if (refuse(op)) throw new Error('store fermo')
    }
    const ver = versions(m)
    const port: StorePort = {
      get: async k => (call(`get ${k}`), m.get(k)),
      set: async (k, v) => (call(`set ${k}`), void m.set(k, v)),
      delete: async k => (call(`delete ${k}`), void m.delete(k)),
      keys: async () => (call('keys'), [...m.keys()]),
      getVersioned: async k => (call(`get ${k}`), ver.port.getVersioned(k)),
      setIf: async (k, v, version) => (call(`set ${k}`), ver.port.setIf(k, v, version)),
      deleteIf: async (k, version) => (call(`delete ${k}`), ver.port.deleteIf(k, version)),
    }
    return { m, ops, port, bump: ver.bump }
  }
  const delivered = (texts: string[]) => async (text: string): Promise<StoreResult> => (texts.push(text), { ok: true })
  // L'esito del conteggio a session.end senza rifiuti dello store.
  const SAVED = { errors: [], unsaved: false }
  // L'esito di una raccolta con la sessione finita, senza rifiuti dello store.
  const GONE = { sessions: 0, n: 0, errors: [], unrestored: [] }
  // Una scheda valida della sessione abc, con seenAt 7, e la chiave ui:lost: della sua vita (ICH-650).
  const CARD: [string, unknown] = ['s:abc:meta', { startedAt: 1, seenAt: 7, root: '/w' }]
  const LIFE_KEY = 'ui:lost:abc:7'

  // Una chiave per morte (ICH-650): il seenAt della scheda dopo l'id; senza scheda (sessione orfana) il solo id.
  test('nomi delle chiavi: ui:lost: senza il prefisso della sessione, con la vita se c è, ui:open nel suo stato', () => {
    expect([lostKey('abc', 7), lostKey('abc'), LOST_OPEN]).toEqual(['ui:lost:abc:7', 'ui:lost:abc', 'ui:open'])
  })

  test('testo dell avviso al singolare e al plurale', () => {
    expect([lostText(1), lostText(2), lostText(12)]).toEqual([ONE, many(2), many(12)])
  })

  test('righe della fascia: solo «Hindsight» in grassetto, una riga vuota fra due avvisi', () => {
    expect(lostRows([])).toEqual([])
    expect(lostRows([ONE, 'altro testo'])).toEqual([[{ text: 'Hindsight', bold: true }, { text: ONE.slice('Hindsight'.length) }], [], [{ text: 'altro testo' }]])
  })

  test('recordLostQuestions: con n maggiore di 0 scrive { n }, con 0 niente', async () => {
    const s = memStore()
    expect(await recordLost(s.port, 'morta', 0)).toBeUndefined()
    expect(s.ops).toEqual([])
    expect(await recordLost(s.port, 'morta', 3)).toBeUndefined()
    expect([...s.m.entries()]).toEqual([['ui:lost:morta', { n: 3 }]])
  })

  test('recordLostQuestions: con la vita della sessione morta scrive sotto la chiave di quella morte', async () => {
    const s = memStore()
    expect(await recordLost(s.port, 'morta', 3, 7)).toBeUndefined()
    expect([...s.m.entries()]).toEqual([['ui:lost:morta:7', { n: 3 }]])
    expect(s.ops).toEqual(['get ui:lost:morta:7', 'set ui:lost:morta:7'])
  })

  test('recordLostQuestions: una set che rifiuta torna come errore', async () => {
    const s = memStore([], op => op.startsWith('set'))
    expect(await recordLost(s.port, 'morta', 2)).toEqual({ op: 'set', key: 'ui:lost:morta', error: 'store fermo' })
  })

  // Terza review di ICH-264, #2: una pulizia a metà ha salvato il totale, e un altro processo conta meno domande.
  test('recordLostQuestions: non scrive sotto un conteggio già presente; uno più grande lo sostituisce', async () => {
    const s = memStore([['ui:lost:morta', { n: 3 }]])
    expect(await recordLost(s.port, 'morta', 1)).toBeUndefined()
    expect(await recordLost(s.port, 'morta', 3)).toBeUndefined()
    expect(s.ops).toEqual(['get ui:lost:morta', 'get ui:lost:morta'])
    expect(await recordLost(s.port, 'morta', 4)).toBeUndefined()
    expect(s.m.get('ui:lost:morta')).toEqual({ n: 4 })
  })

  test('recordLostQuestions: una lettura che rifiuta torna come errore, senza scrivere', async () => {
    const s = memStore([['ui:lost:morta', { n: 3 }]], op => op.startsWith('get'))
    expect(await recordLost(s.port, 'morta', 1)).toEqual({ op: 'get', key: 'ui:lost:morta', error: 'store fermo' })
    expect(s.ops).toEqual(['get ui:lost:morta'])
  })

  test('session.end senza domande: nessuna lettura dell avviso e nessuna scrittura', async () => {
    const s = memStore([['s:abc:meta', {}], ['s:altra:q:1', 'x']])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.ops).toEqual(['keys'])
  })

  test('session.end senza avviso di /exit: ui:lost: della vita della scheda con tutte le domande aperte', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b'], ['s:altra:q:q9', 'x']])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.m.get(LIFE_KEY)).toEqual({ n: 2 })
    expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta', `get ${LIFE_KEY}`, `set ${LIFE_KEY}`])
  })

  // Una scheda di un'altra forma vale come assente: la sessione è orfana, e la chiave è quella della ricerca delle
  // sessioni morte per un'orfana (ICH-650).
  test('session.end con la scheda di un altra forma o assente: ui:lost: con il solo id', async () => {
    for (const card of [[['s:abc:meta', {}]], []] as [string, unknown][][]) {
      const s = memStore([...card, ['s:abc:q:q1', 'a']])
      expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
      expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta', 'get ui:lost:abc', 'set ui:lost:abc'])
      expect(s.m.get('ui:lost:abc')).toEqual({ n: 1 })
    }
  })

  test('session.end dopo un avviso di /exit che ha mostrato tutte le domande: niente', async () => {
    const s = memStore([['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b'], ['s:abc:ui:exit', ['q1', 'q2', 'q0']]])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.m.has('ui:lost:abc')).toBe(false)
  })

  test('session.end con una domanda arrivata dopo l avviso di /exit: n conta tutte le domande aperte', async () => {
    const s = memStore([['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b'], ['s:abc:q:q3', 'c'], ['s:abc:ui:exit', ['q1', 'q2']]])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.m.get('ui:lost:abc')).toEqual({ n: 3 })
  })

  test('session.end con l avviso di /exit che non si legge: vale come nessun avviso, e l errore torna', async () => {
    const s = memStore([['s:abc:q:q1', 'a'], ['s:abc:ui:exit', ['q1']]], op => op === 'get s:abc:ui:exit')
    expect(await lostAtEnd(s.port, 'abc')).toEqual({ errors: [{ op: 'get', key: 's:abc:ui:exit', error: 'store fermo' }], unsaved: false })
    expect(s.m.get('ui:lost:abc')).toEqual({ n: 1 })
  })

  // Review di ICH-264, #1: senza conteggio nello store chi chiama non deve cancellare le domande.
  test('session.end con keys o set che rifiutano: l errore torna, niente scritto, e le domande restano senza conteggio (unsaved)', async () => {
    const noKeys = memStore([['s:abc:q:q1', 'a']], op => op === 'keys')
    expect(await lostAtEnd(noKeys.port, 'abc')).toEqual({ errors: [{ op: 'keys', key: 's:abc:q:*', error: 'store fermo' }], unsaved: true })
    const noSet = memStore([['s:abc:q:q1', 'a']], op => op.startsWith('set'))
    expect(await lostAtEnd(noSet.port, 'abc')).toEqual({ errors: [{ op: 'set', key: 'ui:lost:abc', error: 'store fermo' }], unsaved: true })
    expect([noKeys.m.has('ui:lost:abc'), noSet.m.has('ui:lost:abc')]).toEqual([false, false])
  })

  // La chiave è di una morte (ICH-650): un conteggio già sotto la stessa chiave è della stessa vita, contato prima da
  // una pulizia rimasta a metà; resta il più grande, mai la somma.
  test('session.end con un conteggio già sotto la chiave della stessa vita: resta il più grande', async () => {
    const bigger = memStore([CARD, ['s:abc:q:q1', 'a'], [LIFE_KEY, { n: 3 }]])
    expect(await lostAtEnd(bigger.port, 'abc')).toEqual(SAVED)
    expect(bigger.m.get(LIFE_KEY)).toEqual({ n: 3 })
    expect(bigger.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta', `get ${LIFE_KEY}`])
    const smaller = memStore([CARD, ['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b'], [LIFE_KEY, { n: 1 }]])
    expect(await lostAtEnd(smaller.port, 'abc')).toEqual(SAVED)
    expect(smaller.m.get(LIFE_KEY)).toEqual({ n: 2 })
  })

  // Review di ICH-264, #2: una vita di prima dello stesso id (claude --resume) che nessuna fascia ha raccolto. Le due
  // morti hanno due chiavi (ICH-650), e la raccolta le somma.
  test('session.end con un conteggio non raccolto di un altra vita dello stesso id: due chiavi, e la raccolta consegna la somma', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a'], ['ui:lost:abc:3', { n: 3 }]])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect([...s.m.entries()].filter(([k]) => k.startsWith('ui:lost:'))).toEqual([['ui:lost:abc:3', { n: 3 }], [LIFE_KEY, { n: 1 }]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 2, n: 4, errors: [] })
    expect(texts).toEqual([many(4)])
  })

  test('session.end con il conteggio di prima di un altra forma: vale 0, e il conteggio nuovo si scrive', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a'], [LIFE_KEY, 'x']])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.m.get(LIFE_KEY)).toEqual({ n: 1 })
  })

  // Una scrittura alla cieca può mettere un numero più piccolo sopra uno più grande (ICH-650): senza la lettura le
  // domande restano senza conteggio.
  test('session.end con il conteggio di prima che non si legge: l errore torna, nessuna scrittura, unsaved', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a'], [LIFE_KEY, { n: 3 }]], op => op === `get ${LIFE_KEY}`)
    expect(await lostAtEnd(s.port, 'abc')).toEqual({ errors: [{ op: 'get', key: LIFE_KEY, error: 'store fermo' }], unsaved: true })
    expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta', `get ${LIFE_KEY}`])
    expect(s.m.get(LIFE_KEY)).toEqual({ n: 3 })
  })

  test('session.end con la scheda che non si legge: l errore torna, nessuna scrittura, unsaved', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a']], op => op === 'get s:abc:meta')
    expect(await lostAtEnd(s.port, 'abc')).toEqual({ errors: [{ op: 'get', key: 's:abc:meta', error: 'store fermo' }], unsaved: true })
    expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta'])
    expect([...s.m.keys()].some(k => k.startsWith('ui:lost:'))).toBe(false)
  })

  test('session.end con l avviso di /exit che ha mostrato tutto: il conteggio di prima resta com è', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a'], ['s:abc:ui:exit', ['q1']], [LIFE_KEY, { n: 3 }]])
    expect(await lostAtEnd(s.port, 'abc')).toEqual(SAVED)
    expect(s.m.get(LIFE_KEY)).toEqual({ n: 3 })
  })

  // Review di ICH-264, #3: dopo la scadenza il conteggio non avvia altre chiamate allo store. Con 4 chiamate la
  // scadenza arriva fra la lettura e la scrittura della chiave.
  for (const done of [0, 1, 2, 3, 4])
    test(`session.end fermato dalla scadenza dopo ${done} chiamate allo store: nessuna chiamata nuova e niente scritto`, async () => {
      const s = memStore([CARD, ['s:abc:q:q1', 'a']])
      // stop può leggere un orologio (seconda review, #4): il conteggio lo aspetta prima di ogni chiamata.
      expect(await lostAtEnd(s.port, 'abc', async () => s.ops.length >= done)).toEqual(SAVED)
      expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta', `get ${LIFE_KEY}`].slice(0, done))
      expect(s.m.has(LIFE_KEY)).toBe(false)
    })

  // ICH-653 (decisione dell'utente del 2026-12-07): senza conteggio nello store la scheda si segna morta, con un seenAt
  // più vecchio di 10 minuti, così un claude --resume conta le domande della vita finita invece di riusarle.
  const END = 7 + 60_000
  const MARKED = { startedAt: 1, seenAt: 7 - DEAD_MS - 1, root: '/w' }
  test('session.end con keys, lettura o scrittura di ui:lost: rifiutate e l ora della fine: la scheda si segna morta, le domande restano', async () => {
    for (const refused of ['keys', `get ${LIFE_KEY}`, `set ${LIFE_KEY}`]) {
      const s = memStore([CARD, ['s:abc:q:q1', 'a']], op => op === refused)
      expect(await lostAtEnd(s.port, 'abc', () => false, END)).toMatchObject({ unsaved: true })
      expect(s.ops.slice(-2)).toEqual(['get s:abc:meta', 'set s:abc:meta'])
      expect([s.m.get('s:abc:meta'), s.m.has('s:abc:q:q1')]).toEqual([MARKED, true])
    }
    // Un battito arrivato dopo l'ora della fine non sposta il segno: vale la più piccola delle due.
    const s = memStore([['s:abc:meta', { startedAt: 1, seenAt: END + 5, root: '/w' }], ['s:abc:q:q1', 'a']], op => op === 'keys')
    await lostAtEnd(s.port, 'abc', () => false, END)
    expect(s.m.get('s:abc:meta')).toEqual({ ...MARKED, seenAt: END - DEAD_MS - 1 })
  })

  test('session.end senza conteggio non segna la scheda senza l ora, con la scheda già morta, assente o di un altra forma, o con la scadenza', async () => {
    const q: [string, unknown] = ['s:abc:q:q1', 'a']
    const noLost = (op: string) => op.startsWith('set ui:lost:')
    const none = memStore([CARD, q], noLost)
    await lostAtEnd(none.port, 'abc')
    // Una pulizia della nascita rimasta a metà lascia la scheda morta, con il conteggio sotto il suo seenAt.
    const dead = memStore([CARD, q], noLost)
    await lostAtEnd(dead.port, 'abc', () => false, 7 + DEAD_MS + 1)
    const other = memStore([['s:abc:meta', {}], q], noLost)
    await lostAtEnd(other.port, 'abc', () => false, END)
    const absent = memStore([q], noLost)
    await lostAtEnd(absent.port, 'abc', () => false, END)
    const late = memStore([CARD, q], noLost)
    await lostAtEnd(late.port, 'abc', async () => late.ops.includes(`set ${LIFE_KEY}`), END)
    const lateSet = memStore([CARD, q], noLost)
    await lostAtEnd(lateSet.port, 'abc', async () => lateSet.ops.filter(op => op === 'get s:abc:meta').length > 1, END)
    for (const s of [none, dead, other, absent, late, lateSet]) expect(s.ops.filter(op => op.startsWith('set s:'))).toEqual([])
    expect(late.ops.at(-1)).toBe(`set ${LIFE_KEY}`)
  })

  // La lettura della scheda ha già rifiutato: il segno la rifarebbe.
  test('session.end con la scheda che non si legge e l ora della fine: nessuna chiamata in più', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a']], op => op === 'get s:abc:meta')
    expect(await lostAtEnd(s.port, 'abc', () => false, END)).toEqual({ errors: [{ op: 'get', key: 's:abc:meta', error: 'store fermo' }], unsaved: true })
    expect(s.ops).toEqual(['keys', 'get s:abc:ui:exit', 'get s:abc:meta'])
  })

  test('session.end con il segno della scheda che rifiuta: anche quel rifiuto torna, e la scheda resta viva', async () => {
    const s = memStore([CARD, ['s:abc:q:q1', 'a']], op => op.startsWith('set'))
    expect(await lostAtEnd(s.port, 'abc', () => false, END)).toEqual({
      errors: [
        { op: 'set', key: LIFE_KEY, error: 'store fermo' },
        { op: 'set', key: 's:abc:meta', error: 'store fermo' },
      ],
      unsaved: true,
    })
    expect(s.m.get('s:abc:meta')).toEqual(CARD[1])
  })

  test('raccolta: somma le chiavi, consegna un solo testo e solo dopo cancella le chiavi', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['s:viva:meta', {}], ['ui:lost:b', { n: 1 }], ['fc:seen:x', 1]])
    const texts: string[] = []
    const deliver = async (text: string): Promise<StoreResult> => (s.ops.push('deliver'), delivered(texts)(text))
    expect(await collectLost(s.port, deliver)).toEqual({ sessions: 2, n: 3, errors: [] })
    expect(texts).toEqual([many(3)])
    // Prima di ogni delete la raccolta rilegge la chiave (seconda review di ICH-264, #1).
    expect(s.ops).toEqual(['keys', 'get ui:lost:a', 'get ui:lost:b', 'deliver', 'get ui:lost:a', 'delete ui:lost:a', 'get ui:lost:b', 'delete ui:lost:b'])
    expect([...s.m.keys()]).toEqual(['s:viva:meta', 'fc:seen:x'])
  })

  // Una chiave scritta prima di ICH-650 ha il solo id, come quella di una sessione orfana: la raccolta la tratta come le
  // altre.
  test('raccolta: una chiave nella forma vecchia e una con la vita dello stesso id si consegnano e si cancellano tutte e due', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:a:5', { n: 1 }]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 2, n: 3, errors: [] })
    expect(texts).toEqual([many(3)])
    expect(s.m.size).toBe(0)
  })

  test('raccolta di una sola domanda: testo al singolare', async () => {
    const s = memStore([['ui:lost:a', { n: 1 }]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toMatchObject({ sessions: 1, n: 1 })
    expect(texts).toEqual([ONE])
  })

  test('raccolta senza chiavi: nessuna consegna', async () => {
    const s = memStore([['s:viva:meta', {}]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 0, n: 0, errors: [] })
    expect([texts, s.ops]).toEqual([[], ['keys']])
  })

  test('raccolta con la consegna rifiutata: le chiavi restano per la raccolta dopo', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }]])
    const r = await collectLost(s.port, async () => ({ ok: false, op: 'set', key: 's:id:ui:open', error: 'session closed' }))
    expect(r).toEqual({ sessions: 0, n: 0, errors: [{ op: 'set', key: 's:id:ui:open', error: 'session closed' }] })
    expect(s.m.get('ui:lost:a')).toEqual({ n: 2 })
  })

  // Review di ICH-264, #4: la lista della sessione che raccoglie va via con le sue chiavi, forse prima di un disegno.
  test('raccolta con la sessione finita subito dopo la consegna: nessuna chiave cancellata, niente contato', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts), () => false)).toEqual(GONE)
    expect(texts).toEqual([lostText(2)])
    expect(s.ops).toEqual(['keys', 'get ui:lost:a'])
    expect(s.m.get('ui:lost:a')).toEqual({ n: 2 })
  })

  // Terza review di ICH-264, #3: la sessione finisce mentre la raccolta rilegge la chiave.
  test('raccolta con la sessione finita durante la rilettura: nessuna delete e nessun ripristino', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }]])
    const alive = () => s.ops.filter(op => op === 'get ui:lost:a').length < 2
    expect(await collectLost(s.port, delivered([]), alive)).toEqual(GONE)
    expect(s.ops).toEqual(['keys', 'get ui:lost:a', 'get ui:lost:a'])
    expect(s.m.get('ui:lost:a')).toEqual({ n: 2 })
  })

  test('raccolta con la sessione finita durante la cancellazione: le chiavi con un conteggio tornano nello store', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:rotta', 'x'], ['ui:lost:b', { n: 1 }]])
    const texts: string[] = []
    // La sessione finisce quando parte l'ultima delete.
    const alive = () => !s.ops.includes('delete ui:lost:b')
    expect(await collectLost(s.port, delivered(texts), alive)).toEqual(GONE)
    expect([...s.m.entries()]).toEqual([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]])
  })

  // Seconda review di ICH-264, #1: la stessa morte, contata di nuovo con più domande, cambia il conteggio durante la
  // raccolta.
  test('raccolta: un conteggio cambiato dopo la lettura resta nello store, e la raccolta dopo lo consegna intero', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]])
    const texts: string[] = []
    const deliver = async (text: string): Promise<StoreResult> => (s.m.set('ui:lost:a', { n: 3 }), delivered(texts)(text))
    expect(await collectLost(s.port, deliver)).toEqual({ sessions: 2, n: 3, errors: [] })
    expect([...s.m.entries()]).toEqual([['ui:lost:a', { n: 3 }]])
    expect(s.ops).not.toContain('delete ui:lost:a')
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 1, n: 3, errors: [] })
    expect([texts, s.m.size]).toEqual([[lostText(3), lostText(3)], 0])
  })

  test('raccolta: una rilettura che rifiuta prima della delete lascia la chiave, e l errore torna', async () => {
    let reads = 0
    const s = memStore([['ui:lost:a', { n: 2 }]], op => op === 'get ui:lost:a' && reads++ === 1)
    expect(await collectLost(s.port, delivered([]))).toEqual({ sessions: 1, n: 2, errors: [{ op: 'get', key: 'ui:lost:a', error: 'store fermo' }] })
    expect(s.m.get('ui:lost:a')).toEqual({ n: 2 })
  })

  // Seconda review di ICH-264, #2: finita la sessione, nessuna delete nuova; tornano solo le chiavi cancellate.
  test('raccolta con la sessione finita alla prima delete: la seconda chiave non si tocca, nemmeno se il ripristino rifiuta', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]], op => op === 'set ui:lost:a')
    const alive = () => !s.ops.includes('delete ui:lost:a')
    // Il conteggio che il ripristino non ha rimesso torna a chi chiama (terza review di ICH-264, #1).
    const unrestored = [{ key: 'ui:lost:a', n: 2 }]
    expect(await collectLost(s.port, delivered([]), alive)).toEqual({ sessions: 0, n: 0, errors: [{ op: 'set', key: 'ui:lost:a', error: 'store fermo' }], unrestored })
    expect([...s.m.entries()]).toEqual([['ui:lost:b', { n: 1 }]])
    expect(s.ops.filter(op => op.endsWith('ui:lost:b'))).toEqual(['get ui:lost:b'])
  })

  // Terza review di ICH-264, #1: un rifiuto del ripristino non perde il conteggio, chi chiama riprova.
  test('ripristino: una set che rifiuta lascia il conteggio a chi chiama; il tentativo dopo lo rimette', async () => {
    let refuse = true
    const s = memStore([], op => refuse && op === 'set ui:lost:a')
    const counts = [{ key: 'ui:lost:a', n: 2 }, { key: 'ui:lost:b:5', n: 3 }]
    expect(await restoreLost(s.port, counts)).toEqual({ left: [{ key: 'ui:lost:a', n: 2 }], errors: [{ op: 'set', key: 'ui:lost:a', error: 'store fermo' }] })
    expect([...s.m.entries()]).toEqual([['ui:lost:b:5', { n: 3 }]])
    refuse = false
    expect(await restoreLost(s.port, [{ key: 'ui:lost:a', n: 2 }])).toEqual({ left: [], errors: [] })
    expect(s.m.get('ui:lost:a')).toEqual({ n: 2 })
  })

  // Un conteggio scritto nel frattempo sotto la stessa chiave è della stessa morte (ICH-650): resta il più grande.
  test('ripristino: regola del più grande sulla chiave intera, senza somma', async () => {
    const s = memStore([['ui:lost:a:5', { n: 4 }], ['ui:lost:b:5', { n: 1 }]])
    const counts = [{ key: 'ui:lost:a:5', n: 2 }, { key: 'ui:lost:b:5', n: 3 }, { key: 'ui:lost:c', n: 1 }]
    expect(await restoreLost(s.port, counts)).toEqual({ left: [], errors: [] })
    expect([...s.m.entries()]).toEqual([['ui:lost:a:5', { n: 4 }], ['ui:lost:b:5', { n: 3 }], ['ui:lost:c', { n: 1 }]])
    expect(s.ops).toEqual(['get ui:lost:a:5', 'get ui:lost:b:5', 'set ui:lost:b:5', 'get ui:lost:c', 'set ui:lost:c'])
  })

  // Senza la lettura la scrittura può mettere un numero più piccolo sopra uno più grande: il conteggio resta a chi chiama.
  test('ripristino: una get che rifiuta lascia il conteggio a chi chiama, senza scrivere', async () => {
    const s = memStore([['ui:lost:a:5', { n: 4 }]], op => op === 'get ui:lost:a:5')
    const counts = [{ key: 'ui:lost:a:5', n: 2 }, { key: 'ui:lost:b', n: 1 }]
    expect(await restoreLost(s.port, counts)).toEqual({ left: [{ key: 'ui:lost:a:5', n: 2 }], errors: [{ op: 'get', key: 'ui:lost:a:5', error: 'store fermo' }] })
    expect([...s.m.entries()]).toEqual([['ui:lost:a:5', { n: 4 }], ['ui:lost:b', { n: 1 }]])
    expect(s.ops).toEqual(['get ui:lost:a:5', 'get ui:lost:b', 'set ui:lost:b'])
  })

  // Review della PR #59, #3: una chiave di un'altra forma, cancellata dalla raccolta, torna al ripristino con n 0.
  test('ripristino: un conteggio 0 non chiama lo store e non resta a chi chiama', async () => {
    const s = memStore([], () => true)
    expect(await restoreLost(s.port, [{ key: 'ui:lost:x', n: 0 }])).toEqual({ left: [], errors: [] })
    expect(s.ops).toEqual([])
  })

  // Seconda review di ICH-264, #1: il ripristino non scrive sopra un conteggio arrivato nel frattempo.
  for (const [written, kept] of [[1, 2], [5, 5]] as const)
    test(`raccolta con la sessione finita: il ripristino tiene il più grande fra il suo conteggio e uno scritto dopo la delete (${written})`, async () => {
      const s = memStore([['ui:lost:a', { n: 2 }]])
      // La sessione finisce durante la delete, e un altro processo conta di nuovo la stessa morte subito dopo.
      const alive = () => {
        if (!s.ops.includes('delete ui:lost:a')) return true
        if (!s.ops.includes('set ui:lost:a') && !s.m.has('ui:lost:a')) s.m.set('ui:lost:a', { n: written })
        return false
      }
      expect(await collectLost(s.port, delivered([]), alive)).toEqual(GONE)
      expect(s.m.get('ui:lost:a')).toEqual({ n: kept })
    })

  test('raccolta di sole chiavi di un altra forma con la sessione finita: si cancellano lo stesso', async () => {
    const s = memStore([['ui:lost:a', 0]])
    expect(await collectLost(s.port, delivered([]), () => false)).toEqual({ sessions: 0, n: 0, errors: [] })
    expect(s.m.size).toBe(0)
  })

  test('raccolta con una delete che rifiuta: l avviso è consegnato, la chiave resta e l errore torna', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]], op => op === 'delete ui:lost:a')
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 2, n: 3, errors: [{ op: 'delete', key: 'ui:lost:a', error: 'store fermo' }] })
    expect(texts).toEqual([many(3)])
    expect([...s.m.keys()]).toEqual(['ui:lost:a'])
  })

  test('raccolta con una chiave che non si legge: conta le altre e lascia quella', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 4 }]], op => op === 'get ui:lost:a')
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 1, n: 4, errors: [{ op: 'get', key: 'ui:lost:a', error: 'store fermo' }] })
    expect([...s.m.keys()]).toEqual(['ui:lost:a'])
  })

  test('raccolta con keys che rifiuta: errore, niente consegnato', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }]], op => op === 'keys')
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 0, n: 0, errors: [{ op: 'keys', key: 'ui:lost:*', error: 'store fermo' }] })
    expect(texts).toEqual([])
  })

  test('raccolta: un valore di un altra forma conta 0 e la chiave si cancella con le altre', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:b', 'x'], ['ui:lost:c', { n: -1 }], ['ui:lost:d', { n: 1.5 }], ['ui:lost:e', null], ['ui:lost:f', { n: '3' }]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 1, n: 2, errors: [] })
    expect(texts).toEqual([many(2)])
    expect(s.m.size).toBe(0)
  })

  test('raccolta di sole chiavi di un altra forma: nessun avviso, chiavi cancellate', async () => {
    const s = memStore([['ui:lost:a', 0]])
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 0, n: 0, errors: [] })
    expect([texts, s.m.size]).toEqual([[], 0])
  })

  // ADR 0036, ICH-677: le due finestre fra processi delle domande perse. racing è memStore con un altro processo che
  // agisce subito prima della chiamata op, per le prime times volte.
  type Mem = ReturnType<typeof memStore>
  function racing(entries: [string, unknown][], op: string, other: (s: Mem) => void, times = 1) {
    let left = times
    const s: Mem = memStore(entries, o => (o === op && left-- > 0 && other(s), false))
    return s
  }
  const K = 'ui:lost:morta'

  // Prima di ICH-677 la set normale metteva 2 sopra il 5 dell'altro processo.
  test('raiseLost: un conteggio più grande scritto da un altro processo fra la lettura e la scrittura resta', async () => {
    const s = racing([], `set ${K}`, s => s.m.set(K, { n: 5 }))
    expect(await recordLost(s.port, 'morta', 2)).toBeUndefined()
    expect(s.m.get(K)).toEqual({ n: 5 })
    expect(s.ops).toEqual([`get ${K}`, `set ${K}`, `get ${K}`])
  })

  test('raiseLost: un conflitto con un conteggio più piccolo si recupera al secondo giro', async () => {
    const s = racing([], `set ${K}`, s => s.m.set(K, { n: 1 }))
    expect(await recordLost(s.port, 'morta', 2)).toBeUndefined()
    expect(s.m.get(K)).toEqual({ n: 2 })
    expect(s.ops).toEqual([`get ${K}`, `set ${K}`, `get ${K}`, `set ${K}`])
  })

  // Il falso conflitto che i tipi ammettono: vale come una scrittura di un altro, e il giro dopo scrive.
  test('raiseLost: una versione cambiata senza cambio di valore fa un altro giro, che scrive', async () => {
    const s = racing([[K, { n: 1 }]], `set ${K}`, s => s.bump(K))
    expect(await recordLost(s.port, 'morta', 2)).toBeUndefined()
    expect(s.m.get(K)).toEqual({ n: 2 })
    expect(s.ops).toEqual([`get ${K}`, `set ${K}`, `get ${K}`, `set ${K}`])
  })

  test('raiseLost: tre conflitti di seguito valgono come un rifiuto, senza un quarto giro', async () => {
    const s = racing([], `set ${K}`, s => s.m.set(K, { n: 1 }), 9)
    expect(await recordLost(s.port, 'morta', 2)).toEqual({ op: 'set', key: K, error: 'chiave cambiata 3 volte' })
    expect(s.m.get(K)).toEqual({ n: 1 })
    expect(s.ops).toEqual([`get ${K}`, `set ${K}`, `get ${K}`, `set ${K}`, `get ${K}`, `set ${K}`])
    // Il ripristino della raccolta lascia il conteggio a chi chiama, come per ogni rifiuto.
    const back = racing([], 'set ui:lost:a', s => s.m.set('ui:lost:a', { n: 1 }), 9)
    const refused = { op: 'set', key: 'ui:lost:a', error: 'chiave cambiata 3 volte' }
    expect(await restoreLost(back.port, [{ key: 'ui:lost:a', n: 2 }])).toEqual({ left: [{ key: 'ui:lost:a', n: 2 }], errors: [refused] })
  })

  test('raiseLost: un rifiuto dello store sulla scrittura o sulla rilettura ferma subito i giri', async () => {
    const noSet = memStore([], op => op.startsWith('set'))
    expect(await recordLost(noSet.port, 'morta', 2)).toEqual({ op: 'set', key: K, error: 'store fermo' })
    expect(noSet.ops).toEqual([`get ${K}`, `set ${K}`])
    // Un conflitto, poi la rilettura rifiuta.
    let reads = 0
    const s: Mem = memStore([], op => (op === `set ${K}` && s.m.set(K, { n: 1 }), op === `get ${K}` && reads++ === 1))
    expect(await recordLost(s.port, 'morta', 2)).toEqual({ op: 'get', key: K, error: 'store fermo' })
    expect(s.ops).toEqual([`get ${K}`, `set ${K}`, `get ${K}`])
  })

  test('una lettura versionata senza versione numerica vale come lettura rifiutata, in raiseLost e nella raccolta', async () => {
    const s = memStore([[K, { n: 1 }]])
    const bare: StorePort = { ...s.port, getVersioned: async k => s.m.get(k) as never }
    const refused = { op: 'get', key: K, error: '$.store senza versioni' }
    expect(await recordLost(bare, 'morta', 2)).toEqual(refused)
    expect(await collectLost(bare, delivered([]))).toEqual({ sessions: 1, n: 1, errors: [refused] })
    expect([s.m.get(K), s.ops]).toEqual([{ n: 1 }, ['keys', `get ${K}`]])
  })

  test('session.end con tre conflitti sulla chiave ui:lost:: unsaved, e con l ora della fine la scheda si segna morta', async () => {
    const s = racing([CARD, ['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b']], `set ${LIFE_KEY}`, s => s.m.set(LIFE_KEY, { n: 1 }), 9)
    expect(await lostAtEnd(s.port, 'abc', () => false, END)).toEqual({ errors: [{ op: 'set', key: LIFE_KEY, error: 'chiave cambiata 3 volte' }], unsaved: true })
    expect(s.ops.slice(-2)).toEqual(['get s:abc:meta', 'set s:abc:meta'])
    expect(s.m.get('s:abc:meta')).toEqual(MARKED)
  })

  // La scadenza ferma l'avvio delle chiamate anche nei giri ripetuti: una lettura o una set partita prima e finita dopo
  // non avvia una scrittura, una rilettura o un altro giro, e la scadenza da sola non è un rifiuto. Con 9 chiamate i tre
  // conflitti ci sono tutti, ed è un rifiuto.
  const TURNS = ['keys', 'get s:abc:ui:exit', 'get s:abc:meta', `get ${LIFE_KEY}`, `set ${LIFE_KEY}`, `get ${LIFE_KEY}`, `set ${LIFE_KEY}`, `get ${LIFE_KEY}`, `set ${LIFE_KEY}`]
  for (const done of [5, 6, 7, 8, 9])
    test(`session.end con conflitti sulla chiave ui:lost: e la scadenza dopo ${done} chiamate allo store: nessuna chiamata nuova`, async () => {
      const s = racing([CARD, ['s:abc:q:q1', 'a'], ['s:abc:q:q2', 'b']], `set ${LIFE_KEY}`, s => s.m.set(LIFE_KEY, { n: 1 }), 9)
      const r = await lostAtEnd(s.port, 'abc', async () => s.ops.length >= done, END)
      expect(r).toEqual(done < 9 ? SAVED : { errors: [{ op: 'set', key: LIFE_KEY, error: 'chiave cambiata 3 volte' }], unsaved: true })
      expect(s.ops).toEqual(TURNS.slice(0, done))
    })

  // Prima di ICH-677 la delete normale cancellava il conteggio dell'altro processo, e le sue domande in più sparivano.
  test('raccolta: un conteggio scritto da un altro processo fra la rilettura e la delete resta, senza errore', async () => {
    const s = racing([['ui:lost:a', { n: 2 }], ['ui:lost:b', { n: 1 }]], 'delete ui:lost:a', s => s.m.set('ui:lost:a', { n: 3 }))
    const texts: string[] = []
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 2, n: 3, errors: [] })
    expect([...s.m.entries()]).toEqual([['ui:lost:a', { n: 3 }]])
    expect(await collectLost(s.port, delivered(texts))).toEqual({ sessions: 1, n: 3, errors: [] })
    expect([texts, s.m.size]).toEqual([[lostText(3), lostText(3)], 0])
  })

  test('raccolta: una versione cambiata senza cambio di valore lascia la chiave alla raccolta dopo', async () => {
    const s = racing([['ui:lost:a', { n: 2 }], ['ui:lost:rotta', 'x']], 'delete ui:lost:a', s => s.bump('ui:lost:a'))
    expect(await collectLost(s.port, delivered([]))).toEqual({ sessions: 1, n: 2, errors: [] })
    expect([...s.m.entries()]).toEqual([['ui:lost:a', { n: 2 }]])
    // Anche una chiave di un'altra forma si cancella con la condizione.
    const odd = racing([['ui:lost:rotta', 'x']], 'delete ui:lost:rotta', s => s.m.set('ui:lost:rotta', 'y'))
    expect(await collectLost(odd.port, delivered([]))).toEqual({ sessions: 0, n: 0, errors: [] })
    expect(odd.m.get('ui:lost:rotta')).toBe('y')
  })

  // Regola 3 dell'ADR 0036: con la versione 0 la delete risponde vero anche senza chiave.
  test('raccolta: una chiave che la rilettura trova assente non si cancella e non entra nel ripristino', async () => {
    const s = memStore([['ui:lost:a', { n: 2 }], ['ui:lost:rotta', 'x'], ['ui:lost:b', { n: 1 }]])
    const deliver = async (): Promise<StoreResult> => (s.m.delete('ui:lost:a'), s.m.delete('ui:lost:rotta'), { ok: true })
    // La sessione finisce quando parte l'ultima delete: il ripristino rimette solo b.
    expect(await collectLost(s.port, deliver, () => !s.ops.includes('delete ui:lost:b'))).toEqual(GONE)
    expect(s.ops.filter(op => op.startsWith('delete') || op.startsWith('set'))).toEqual(['delete ui:lost:b', 'set ui:lost:b'])
    expect([...s.m.entries()]).toEqual([['ui:lost:b', { n: 1 }]])
  })

  test('raccolta con la sessione finita mentre la delete non passa: nessun ripristino di quella chiave', async () => {
    const s = racing([['ui:lost:a', { n: 2 }]], 'delete ui:lost:a', s => s.m.set('ui:lost:a', { n: 3 }))
    expect(await collectLost(s.port, delivered([]), () => !s.ops.includes('delete ui:lost:a'))).toEqual(GONE)
    expect(s.ops).toEqual(['keys', 'get ui:lost:a', 'get ui:lost:a', 'delete ui:lost:a'])
    expect(s.m.get('ui:lost:a')).toEqual({ n: 3 })
  })

  test('la regola di /exit vale anche con i soli id delle domande', () => {
    expect([exitStop([{ id: 'q1' }], ['q1']), exitStop([{ id: 'q1' }, { id: 'q2' }], ['q1'])]).toEqual([undefined, ['q1', 'q2']])
  })
})

describe('Inspector (§12)', () => {
  const row = (n: number, more: Record<string, unknown> = {}): LogRow => ({ ts: new Date(Date.UTC(2026, 11, 29, 14, 36, n % 60)).toISOString(), event: `e${n}`, ...more })

  test('testi fissi e chiave della chiusura', () => {
    expect([DEBUG_TITLE, DEBUG_OPENED, DEBUG_EMPTY]).toEqual(['Hindsight · debug', 'debug aperto.', 'Nessun evento in questa sessione.'])
    expect(debugClosedKey('abc')).toBe('s:abc:ui:debug-closed')
    expect(DEBUG_CLOSED).toBe('ui:debug-closed')
  })

  test('la lista va dal più recente e tiene gli ultimi 100 eventi', () => {
    const rows: LogRow[] = []
    for (let n = 1; n <= 100; n++) addDebug(rows, row(n))
    expect([rows.length, rows[0]?.event, rows.at(-1)?.event]).toEqual([100, 'e100', 'e1'])
    addDebug(rows, row(101))
    expect([rows.length, rows[0]?.event, rows.at(-1)?.event]).toEqual([100, 'e101', 'e2'])
  })

  test('un evento: ora UTC e nome nel titolo, gli altri campi come JSON indentato di 2 spazi', () => {
    expect(debugView({ ts: '2026-12-29T23:05:09.123Z', event: 'recall', mode: 'shadow', banks: ['core'] })).toEqual({
      title: '23:05:09 recall',
      source: '{\n  "mode": "shadow",\n  "banks": [\n    "core"\n  ]\n}',
    })
    expect(debugView({ ts: '2026-12-29T23:05:09.123Z', event: 'x' }).source).toBe('{}')
  })

  // Un carattere di controllo fa rifiutare a Claude Code l'intero disegno.
  test('nessun carattere di controllo nel JSON oltre agli a capo, e il JSON resta lo stesso valore', () => {
    const text = `${Array.from({ length: 0xa1 }, (_, i) => String.fromCharCode(i)).join('')}città 日本 🙂`
    const { source } = debugView(row(1, { text }))
    expect([...source].filter(c => c !== '\n' && (c < ' ' || (c >= '\x7f' && c <= '\x9f')))).toEqual([])
    expect(source).toContain('\\u007f\\u0080')
    expect(source).toContain('città 日本 🙂')
    expect(JSON.parse(source)).toEqual({ text })
  })

  test('auto si apre per gli eventi di recall, retain, knowledge page e failcheck, non per gli altri', () => {
    const yes = ['recall', 'recall_skip', 'recall_error', 'recall_consent', 'retain_skip', 'retain_gate', 'retain', 'retain_result', 'invalidate_question', 'knowledge_page', 'failcheck']
    const no = ['config', 'bank', 'session_start', 'session_end', 'store_sweep', 'store_error', 'ui_error', 'ui_exit', 'ui_lost', 'recaller', 'failchecks']
    expect(yes.filter(e => !opensDebug(e))).toEqual([])
    expect(no.filter(opensDebug)).toEqual([])
  })

  test('gli errori scritti da un disegno non chiedono un altro disegno, gli altri eventi sì', () => {
    expect([row(1, { event: 'ui_error', where: 'render' }), row(1, { event: 'retain_error', where: 'questions' })].map(redrawsDebug)).toEqual([false, false])
    expect([row(1), row(1, { event: 'ui_error', where: 'open' }), row(1, { event: 'retain_error', where: 'gate' }), row(1, { where: 'render' })].map(redrawsDebug)).toEqual([true, true, true, true])
  })
})
