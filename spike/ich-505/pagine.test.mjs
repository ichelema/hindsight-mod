// bun test spike/ich-505 — la riga di comando di pagine.mjs, con una HOME finta. Nessuna sessione claude.
import { afterAll, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { HEADER } from '../ich-499/testo.mjs'
import { idProva } from './avvii.mjs'

const HOME = mkdtempSync(`${tmpdir()}/ich505-`)
afterAll(() => rmSync(HOME, { recursive: true, force: true }))
mkdirSync(`${HOME}/.claude/skills/trinity`, { recursive: true })
writeFileSync(`${HOME}/.claude/settings.json`, '{}')
writeFileSync(`${HOME}/.claude/skills/trinity/hindsight.config.json`, '{"mental_models_inject_on_start":false}')

const lancia = (...args) => {
  const p = Bun.spawnSync(['bun', `${import.meta.dirname}/pagine.mjs`, ...args], { env: { ...process.env, HOME } })
  return { exit: p.exitCode, out: `${p.stdout}${p.stderr}` }
}

const DA = '2026-12-24T10:00:00.000Z'
const riga = (type, hookName, altro) => ({ type: 'attachment', uuid: randomUUID(), timestamp: DA, attachment: { hookEvent: 'SessionStart', type, hookName, ...altro } })
// Un avvio con un blocco e nessun evento della mod: un'anomalia, se la sessione conta.
const avvio = () => [
  riga('hook_success', 'SessionStart:startup', { command: 'inject-core-behavior.sh', content: 'regole' }),
  riga('hook_additional_context', 'SessionStart', { content: [`${HEADER}\n\ntesto`] }),
]
const nata = (id, via) => ({ type: 'derived-from', sessions: [{ id, via }] })
const osserva = sessioni => {
  const dir = `${HOME}/.claude/projects/p`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  for (const [id, rows] of Object.entries(sessioni)) writeFileSync(`${dir}/${id}.jsonl`, rows.map(r => JSON.stringify(r)).join('\n'))
  return lancia('osserva', DA)
}

test('nuova: n non intero o minore di 1 esce con 2, senza PASS', () => {
  for (const n of ['0', '-1', '1.5', 'x', '']) {
    const r = lancia('nuova', 'mod', 'fuori', n)
    expect([n, r.exit, /PASS/.test(r.out)]).toEqual([n, 2, false])
  }
})

test('osserva: una sessione vera con un avvio senza evento dà FAIL', () => {
  const r = osserva({ [randomUUID()]: avvio() })
  expect(r.exit).toBe(1)
  expect(r.out).toContain('0 eventi della mod')
})

test('osserva: le sessioni nate da una prova non contano, anche se la madre non c’è più', () => {
  const [prova, dopoClear] = [idProva(), randomUUID()]
  const r = osserva({
    [randomUUID()]: [nata(prova, 'fork'), ...avvio()],
    [dopoClear]: [nata(prova, 'clear'), ...avvio()],
    [randomUUID()]: [nata(dopoClear, 'clear'), ...avvio()],
  })
  expect(r.out).toContain('0 avvii, 0 da guardare')
})

test('osserva: il fork di una sessione vera conta', () => {
  const r = osserva({ [randomUUID()]: [nata(randomUUID(), 'fork'), ...avvio()] })
  expect(r.out).toContain('1 avvii, 1 da guardare')
})
