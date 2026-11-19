import { expect, test } from 'claude-code/testing'
import { hasOutcomeSecret } from '../../src/core/redact'

// Prova di ICH-236: il lookbehind di W6 compila e dà gli esiti attesi anche nel motore della mod caricata.
test('W6 con il lookbehind nella mod caricata', async () => {
  const value = 'a'.repeat(20)
  expect(hasOutcomeSecret(`REDIS_CACHE_KEY=${value}`)).toBe(true)
  expect(hasOutcomeSecret(`COSMOS_PRIMARY_KEY=${value}`)).toBe(true)
  expect(hasOutcomeSecret(`Error: cache_key=${value}`)).toBe(false)
  expect(hasOutcomeSecret(`duplicate primary_key: ${value}`)).toBe(false)
  expect(hasOutcomeSecret(`unexpected token: ${value}`)).toBe(false)
})
