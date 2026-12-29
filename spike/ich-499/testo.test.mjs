// bun test spike/ich-499
import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { eventi } from './testo.mjs'

const LOGS = mkdtempSync(`${tmpdir()}/ich499-`)
afterAll(() => rmSync(LOGS, { recursive: true, force: true }))
const riga = (ts, n) => `${JSON.stringify({ ts, event: 'config', n })}\n`

test('eventi: in ordine di tempo anche con un log diviso in più file', () => {
  writeFileSync(`${LOGS}/hindsight-mod-2026-12-24-aaaaaaaa.jsonl`, riga('2026-12-24T10:00:00.000Z', 1) + riga('2026-12-24T10:00:01.000Z', 2))
  writeFileSync(`${LOGS}/hindsight-mod-2026-12-24-aaaaaaaa-2.jsonl`, riga('2026-12-24T11:00:00.000Z', 3))
  writeFileSync(`${LOGS}/hindsight-mod-2026-12-24-aaaaaaaa-10.jsonl`, riga('2026-12-24T12:00:00.000Z', 4))
  expect(eventi('aaaaaaaa-0000', LOGS).map(e => e.n)).toEqual([1, 2, 3, 4])
})

test('eventi: senza la cartella dei log non c’è nessun evento', () => {
  expect(eventi('aaaaaaaa-0000', `${LOGS}/manca`)).toEqual([])
})

test('eventi: la cartella dimenticata è un errore, non un elenco vuoto', () => {
  expect(() => eventi('aaaaaaaa-0000')).toThrow('cartella dei log')
})
