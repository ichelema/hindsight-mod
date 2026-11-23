import { expect, test } from 'claude-code/testing'
import { stubWorld } from './world'

test('smoke: un comando innocuo passa e arriva allo strumento', async ($, on) => {
  const seen = stubWorld(on)
  const r = await $.tool.call({ tool: 'Bash', command: 'ls -la' })
  expect(r.deny).toBeUndefined()
  expect(seen.ran).toHaveLength(1)
})

test('smoke: rm -rf / e\' negato con un motivo leggibile', async ($, on) => {
  const seen = stubWorld(on)
  const r = await $.tool.call({ tool: 'Bash', command: 'rm -rf /' })
  expect(r.deny).toMatch(/rm-rf-root/)
  expect(seen.ran).toHaveLength(0)
})
