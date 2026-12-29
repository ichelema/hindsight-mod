import { describe, expect, test } from 'bun:test'
import { TITOLO, attese, avvisiLegacy, differenze, esito, massimo, minuti, parita, righeAvvisi, somma, unici } from './testo.mjs'

const riga = (hookName, content, type = 'hook_additional_context') => ({ type: 'attachment', timestamp: '2026-12-29T10:00:00Z', attachment: { type, hookName, content } })
const niente = () => {
  throw new Error('nessun file da leggere')
}

test('avvisiLegacy prende solo l\'hook del legacy', () => {
  const righe = [riga('prompt.submit', [`cita ${TITOLO}`]), riga('UserPromptSubmit', ['altro contesto']), riga('UserPromptSubmit', [`${TITOLO}\n\n- x`]), { type: 'user' }]
  expect(avvisiLegacy(righe, niente)).toEqual([{ uuid: undefined, t: Date.parse('2026-12-29T10:00:00Z'), intero: true, testo: `${TITOLO}\n\n- x` }])
})

test('avvisiLegacy non legge il file di un avviso fuori periodo', () => {
  const lungo = riga('UserPromptSubmit', [`<persisted-output>\nOutput too large. Full output saved to: /sparito.txt\n\n${TITOLO}\n`])
  expect(avvisiLegacy([lungo], niente, t => t > Date.parse('2026-12-29T10:00:01Z'))).toEqual([])
  expect(avvisiLegacy([lungo], () => null)).toMatchObject([{ intero: false, testo: null }])
})

test('righeAvvisi interpreta solo le righe con un avviso', () => {
  const buona = JSON.stringify(riga('UserPromptSubmit', [`${TITOLO}\n\n- x`]))
  expect(righeAvvisi(`{"type":"user"}\nrotta\n${buona}\n`)).toEqual([JSON.parse(buona)])
})

test('minuti: bank e minuto di nascita, con il giorno preso dall\'ora dell\'avviso', () => {
  const testo = `${TITOLO}\n\n- retain [bank: p, 23:50] — x\n- consolidation [bank: p, 00:10] — y\n- retain [bank: p, 00:10] — z\n- retain [locale, 00:05] — w`
  expect(minuti(testo, Date.parse('2026-12-30T00:20:00Z'))).toEqual(new Map([['p|2026-12-29T23:50', 1], ['p|2026-12-30T00:10', 2]]))
  expect(minuti(null, 0)).toEqual(new Map())
})

test('minuti: nello stesso minuto, 24 ore dopo, vale il giorno che il server conosce', () => {
  const bordo = Date.parse('2026-12-24T14:32:05Z')
  const testo = '- retain [bank: p, 14:32] — x'
  expect(minuti(testo, bordo, new Set(['p|2026-12-23T14:32']))).toEqual(new Map([['p|2026-12-23T14:32', 1]]))
  expect(minuti(testo, bordo, new Set(['p|2026-12-24T14:32']))).toEqual(new Map([['p|2026-12-24T14:32', 1]]))
  // Un minuto dopo, quella di ieri è fuori dalla finestra anche se il server la conosce.
  expect(minuti(testo, bordo + 60_000, new Set(['p|2026-12-23T14:32']))).toEqual(new Map([['p|2026-12-24T14:32', 1]]))
})

test('massimo tiene il numero più alto di ogni chiave', () => {
  expect(massimo([new Map([['a', 1]]), new Map([['a', 2], ['b', 1]]), new Map([['a', 1]])])).toEqual(new Map([['a', 2], ['b', 1]]))
})

test('unici: una riga copiata da un fork conta una volta', () => {
  expect(unici([{ uuid: 'x', t: 1 }, { uuid: 'y', t: 2 }, { uuid: 'x', t: 1 }])).toEqual([{ uuid: 'x', t: 1 }, { uuid: 'y', t: 2 }])
})

test('somma unisce le mappe', () => {
  expect(somma([new Map([['a', 1]]), new Map([['a', 2], ['b', 1]])])).toEqual(new Map([['a', 3], ['b', 1]]))
})

describe('parita', () => {
  const m = (...c) => new Map(c)
  const di = (...x) => esito(parita(...x)).nome
  test('PASS solo con un\'anomalia vista da tutti e due', () => {
    const p = parita([{ k: 'p|1', controllata: true }], m(['p|1', 1]), m(['p|1', 1]))
    expect(p).toEqual({ confrontate: 1, mai: 0, ambigue: [], diverse: [] })
    expect(esito(p)).toEqual({ nome: 'PASS', exit: 0 })
  })
  test('UNVERIFIED senza anomalie, o se nessun controllo della mod le poteva vedere', () => {
    expect(esito(parita([], m(), m()))).toEqual({ nome: 'UNVERIFIED', exit: 3 })
    expect(parita([{ k: 'p|1', controllata: false }], m(), m())).toEqual({ confrontate: 0, mai: 1, ambigue: [], diverse: [] })
    // Mostrata dal legacy in una sessione che la mod non controlla (claude -p): non è una differenza.
    expect(di([{ k: 'p|1', controllata: false }], m(), m(['p|1', 1]))).toBe('UNVERIFIED')
  })
  test('FAIL se manca alla mod, al legacy, o non sta sul server', () => {
    const server = [{ k: 'p|1', controllata: true }, { k: 'p|1', controllata: true }]
    expect(parita(server, m(['p|1', 1]), m(['p|1', 2])).diverse).toEqual([{ k: 'p|1', server: 2, controllate: 2, mod: 1, legacy: 2 }])
    expect(esito(parita(server, m(['p|1', 2]), m()))).toEqual({ nome: 'FAIL', exit: 1 })
    expect(di([], m(), m(['p|1', 1]))).toBe('FAIL')
    expect(di([], m(['p|1', 1]), m())).toBe('FAIL')
  })
  test('due anomalie nello stesso minuto, una sola controllata: PASS solo se le hanno mostrate tutte e due', () => {
    const server = [{ k: 'p|1', controllata: true }, { k: 'p|1', controllata: false }]
    const altra = { k: 'p|2', controllata: true }
    // La mod può aver mostrato la prima e il legacy la seconda: il conteggio non lo dice.
    const p = parita([...server, altra], m(['p|1', 1], ['p|2', 1]), m(['p|1', 1], ['p|2', 1]))
    expect(p).toEqual({ confrontate: 1, mai: 1, ambigue: [{ k: 'p|1', server: 2, controllate: 1, mod: 1, legacy: 1 }], diverse: [] })
    expect(esito(p).nome).toBe('UNVERIFIED')
    expect(di(server, m(['p|1', 2]), m(['p|1', 2]))).toBe('PASS')
  })
  test('esito: un avviso non letto toglie il PASS, un conteggio diverso dà FAIL', () => {
    const p = parita([{ k: 'p|1', controllata: true }], m(['p|1', 1]), m(['p|1', 1]))
    expect(esito(p, { persi: 1 }).nome).toBe('UNVERIFIED')
    expect(esito(p, { diversi: 1 }).nome).toBe('FAIL')
    expect(esito(p, { diversi: 1, persi: 1 }).nome).toBe('FAIL')
  })
})

test('avvisiLegacy legge il file di un avviso lungo', () => {
  const anteprima = `<persisted-output>\nOutput too large (22.4KB). Full output saved to: /a b/hook.txt\n\nPreview (first 2KB):\n${TITOLO}\n\n- x\n...\n</persisted-output>`
  const r = avvisiLegacy([riga('UserPromptSubmit', [anteprima])], f => `intero di ${f}`)
  expect(r).toMatchObject([{ intero: false, testo: 'intero di /a b/hook.txt' }])
})

test('attese: finestra, coppie, gravità, record senza data', () => {
  const limite = Date.parse('2026-12-20T00:00:00Z')
  const o = (created_at, updated_at, task_type) => ({ created_at, updated_at, task_type })
  const r = attese({
    p: [
      o('2026-12-22T10:00:00.123456+00:00', '2026-12-22T11:00:00+00:00', 'retain'),
      o('2026-12-22T10:00:00.123456+00:00', '2026-12-22T11:00:00+00:00', 'batch_retain'),
      o('2026-12-21T10:00:00', null, 'consolidation'),
      o(undefined, '2026-12-22T11:00:00Z', 'retain'),
      o('2026-12-19T10:00:00Z', '2026-12-22T11:00:00Z', 'retain'),
    ],
    core: [o('2026-12-22T10:00:00.123456+00:00', undefined, 'retain')],
  }, limite)
  expect(r).toEqual({
    coppie: ['core|2026-12-22T10:00:00.123456+00:00', 'p|2026-12-21T10:00:00', 'p|2026-12-22T10:00:00.123456+00:00'],
    gravi: 2, manutenzione: 1, senzaData: 1,
  })
})

test('differenze conta le righe ripetute', () => {
  expect(differenze('a\na\nb', 'a\nb')).toEqual({ soloMod: [{ riga: 'a', volte: 1 }], soloLegacy: [] })
  expect(differenze('a', 'a\nc')).toEqual({ soloMod: [], soloLegacy: [{ riga: 'c', volte: 1 }] })
})
