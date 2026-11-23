// Pura: testo e redazione. Nessun motore coinvolto (il `$` del test non viene mai toccato).

import { expect, test } from 'claude-code/testing'
import { redactForLog, redactSecrets } from '../hooks/core/redact'
import { clip, fitJsonBytes, jsonBytes, oneLine, sanitizeText, tokenize, utf8Bytes } from '../hooks/core/text'

// I segreti finti si costruiscono a runtime: nel sorgente non c'e nulla che somigli a una chiave vera.
const anthropicKey = `sk-ant-${'a1B2'.repeat(8)}`
const githubToken = `ghp_${'Zx9'.repeat(12)}`
const awsKey = `AKIA${'ABCDEFGHIJKLMNOP'}`

test('sanitizeText removes controls, invisible and bidi characters and normalizes newlines', () => {
  const dirty = 'ok\u0000\u0007 va\u200Bl\u202Eue\r\n\r\n\r\n\r\nfine\u00A0 \t\n'
  expect(sanitizeText(dirty)).toBe('ok value\n\nfine')
  // NFC: e + accento combinante diventa il carattere unico
  expect(sanitizeText('cafe\u0301')).toBe('caf\u00E9')
})

test('clip never splits a surrogate pair and marks the cut', () => {
  const text = 'ab\u{1F600}cd'
  const cut = clip(text, 4)
  expect(cut.endsWith('…')).toBe(true)
  expect(cut).toBe('ab…')
  expect(clip('short', 10)).toBe('short')
  expect(oneLine('a\n\n  b\tc', 20)).toBe('a b c')
})

test('byte accounting counts what the store really keeps', () => {
  expect(utf8Bytes('abc')).toBe(3)
  expect(utf8Bytes('\u00E9')).toBe(2)
  expect(utf8Bytes('\u20AC')).toBe(3)
  expect(utf8Bytes('\u{1F600}')).toBe(4)
  // le virgolette si raddoppiano come JSON: "" + 3 virgolette escapate
  expect(jsonBytes('"""')).toBe(2 + 6)
  const fitted = fitJsonBytes('x'.repeat(500), 100)
  expect(jsonBytes(fitted)).toBeLessThanOrEqual(100)
  expect(fitted.length).toBeGreaterThan(50)
})

test('tokenize lowercases, splits on punctuation and drops one-letter words and duplicates', () => {
  expect(tokenize('Use PNPM, not npm! pnpm a b2')).toEqual(['use', 'pnpm', 'not', 'npm', 'b2'])
})

test('redactSecrets masks known key shapes, reports kinds and never the values', () => {
  const input = `key ${anthropicKey} and ${githubToken} and ${awsKey}; Authorization: Bearer ${'q'.repeat(30)}`
  const { text, hits } = redactSecrets(input)
  expect(text).not.toContain(anthropicKey)
  expect(text).not.toContain(githubToken)
  expect(text).not.toContain(awsKey)
  expect(text).toContain('[REDACTED:anthropic-key]')
  expect(hits).toEqual(expect.arrayContaining(['anthropic-key', 'github-token', 'aws-key']))
  expect(JSON.stringify(hits)).not.toContain(anthropicKey)
})

test('redactSecrets masks assignments and URL credentials but leaves ordinary prose alone', () => {
  const masked = redactSecrets('db at postgres://app:hunter22pw@db.internal/x and password=correct-horse and token: "abc123def"')
  expect(masked.text).toContain('postgres://app:[REDACTED:url-credentials]@db.internal/x')
  expect(masked.text).toContain('password=[REDACTED:secret]')
  expect(masked.text).toContain('token: [REDACTED:secret]')
  const plain = redactSecrets('The token: true flag and password required are config names. Use pnpm.')
  expect(plain.hits).toEqual([])
  expect(plain.text).toBe('The token: true flag and password required are config names. Use pnpm.')
})

test('redactForLog also masks emails and the user name in home paths', () => {
  const { text, hits } = redactForLog('mail mario.rossi@example.com, file C:\\Users\\mario\\proj\\a.ts and /home/luigi/x and /Users/anna/y')
  expect(text).not.toContain('mario.rossi')
  expect(text).toContain('[REDACTED:email]')
  expect(text).toContain('C:\\Users\\<user>\\proj\\a.ts')
  expect(text).toContain('/home/<user>/x')
  expect(text).toContain('/Users/<user>/y')
  expect(hits).toContain('pii')
})
