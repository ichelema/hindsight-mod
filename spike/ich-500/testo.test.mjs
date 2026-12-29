import { expect, test } from 'bun:test'
import { TITOLO, attese, avvisiLegacy, differenze, percentile } from './testo.mjs'

const riga = (hookName, content, type = 'hook_additional_context') => ({ type: 'attachment', timestamp: '2026-12-29T10:00:00Z', attachment: { type, hookName, content } })
const niente = () => {
  throw new Error('nessun file da leggere')
}

test('avvisiLegacy prende solo l\'hook del legacy', () => {
  const righe = [riga('prompt.submit', [`cita ${TITOLO}`]), riga('UserPromptSubmit', ['altro contesto']), riga('UserPromptSubmit', [`${TITOLO}\n\n- x`]), { type: 'user' }]
  expect(avvisiLegacy(righe, niente)).toEqual([{ t: Date.parse('2026-12-29T10:00:00Z'), intero: true, testo: `${TITOLO}\n\n- x` }])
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

test('percentile nearest-rank', () => {
  expect(percentile([], 50)).toBeNull()
  expect(percentile([7], 95)).toBe(7)
  expect(percentile([4, 1, 3, 2], 50)).toBe(2)
  expect(percentile([4, 1, 3, 2], 95)).toBe(4)
})

test('differenze conta le righe ripetute', () => {
  expect(differenze('a\na\nb', 'a\nb')).toEqual({ soloMod: [{ riga: 'a', volte: 1 }], soloLegacy: [] })
  expect(differenze('a', 'a\nc')).toEqual({ soloMod: [], soloLegacy: [{ riga: 'c', volte: 1 }] })
})
