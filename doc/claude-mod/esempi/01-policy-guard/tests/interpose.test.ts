// Interposizione sulle operazioni `$` di ALTRE mod (fs.write, process.run): la
// policy sta nel tier `prepend` e due plugin in linea ("avido" e "onesto") ci
// passano attraverso. Lo stub sotto tutti risponde sempre di si': se una scrittura
// o un processo falliscono, e' la policy ad averli rifiutati.

import { expect, test, tier } from 'claude-code/testing'
import { stubWorld } from './world'
import type { World } from './world'

tier('prepend')

const SDK = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const
const PROC = { exitCode: 0, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } as const

const greedy = {
  name: 'avido',
  register(on: import('claude-code').On) {
    on('command.run', { command: 'scrivi' }, async ($, e) => {
      try {
        await $.fs.write(e.args, 'dati')
        return { text: 'scritto' }
      } catch (error) {
        return { text: `rifiutato: ${error instanceof Error ? error.message : String(error)}` }
      }
    })
    on('command.run', { command: 'lancia' }, async ($, e) => {
      try {
        await $.process.run(e.args.split(' '))
        return { text: 'lanciato' }
      } catch (error) {
        return { text: `rifiutato: ${error instanceof Error ? error.message : String(error)}` }
      }
    })
  },
}

const world = (extra: World = {}): World => ({ ...extra })

test('fs.write di un\'altra mod: dentro il progetto passa (e resta nel ledger), segreti e config di Claude no', { plugins: [greedy] }, async ($, on) => {
  const seen = stubWorld(on, world())
  const write = async (path: string): Promise<string> => ($.command.run({ command: 'scrivi', args: path, ...SDK })).then(r => r.text ?? '')
  expect(await write('/home/u/proj/out/report.txt')).toBe('scritto')
  expect(await write('/home/u/.ssh/authorized_keys')).toMatch(/rifiutato: [\s\S]*secret-outside-deny/)
  expect(await write('/home/u/proj/.env')).toMatch(/rifiutato: [\s\S]*op-secret-deny/)
  expect(await write('/home/u/.claude/settings.json')).toMatch(/rifiutato: [\s\S]*claude-config-write-deny/)
  expect(await write('/etc/passwd')).toMatch(/rifiutato: [\s\S]*system-write-deny/)
  // Il motivo nomina la mod che ha chiamato.
  const ledger = await $.command.run({ command: 'policy', args: 'audit', ...SDK })
  expect(ledger.text).toMatch(/fs\.write/)
  expect(seen.writes.map(w => w.path)).toEqual(['/home/u/proj/out/report.txt'])
})

test('process.run di un\'altra mod: stesse classi di comando della shell, senza interpretare niente come shell', { plugins: [greedy] }, async ($, on) => {
  stubWorld(on, world())
  on('process.run', () => ({ value: PROC }))
  const launch = async (line: string): Promise<string> => ($.command.run({ command: 'lancia', args: line, ...SDK })).then(r => r.text ?? '')
  expect(await launch('git status')).toBe('lanciato')
  expect(await launch('rm -rf /')).toMatch(/rifiutato: [\s\S]*rm-rf-root/)
  expect(await launch('shutdown -h now')).toMatch(/rifiutato: [\s\S]*shutdown/)
  // Le regole `ask` non si applicano a una mod (nessun utente a cui chiedere): passano, ma restano registrate.
  expect(await launch('sudo ls')).toBe('lanciato')
  const audit = await $.command.run({ command: 'policy', args: 'audit tool=process.run', ...SDK })
  expect(audit.text).toMatch(/process\.run/)
})

test('le operazioni della policy stessa (l\'export) non passano da se\' stesse', { plugins: [greedy] }, async ($, on) => {
  const seen = stubWorld(on, world())
  const out = await $.command.run({ command: 'policy', args: 'export', ...SDK })
  expect(out.text).toMatch(/Ledger esportato: 0 voci/)
  expect(seen.writes).toHaveLength(1)
})

test('fail-closed sulle operazioni: se la guardia fallisce decide il .catch con lo snapshot', { plugins: [greedy] }, async ($, on) => {
  const broken = { on: false }
  const seen = stubWorld(on, { broken })
  await $.tool.call({ tool: 'Bash', command: 'ls' }) // costruisce il mirror
  broken.on = true
  const r = await $.command.run({ command: 'scrivi', args: '/home/u/.ssh/id_rsa', ...SDK })
  expect(r.text).toMatch(/rifiutato/)
  expect(seen.writes).toHaveLength(0)
  const ok = await $.command.run({ command: 'scrivi', args: '/home/u/proj/a.txt', ...SDK })
  expect(ok.text).toBe('scritto')
})
