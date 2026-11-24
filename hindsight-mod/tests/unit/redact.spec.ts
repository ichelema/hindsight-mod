import { describe, expect, test } from 'bun:test'
import { hasOutcomeSecret, redact } from '../../src/core/redact'

// Valori finti, costruiti a pezzi: nessun segreto vero e niente che uno scanner di segreti scambi per vero.
const R = '[REDACTED]'
const a20 = 'a'.repeat(20)
const GH = `gh${'p_'}${'Ab1_'.repeat(9)}`
const ANT = `sk-${'ant-'}${'Ab12'.repeat(6)}`
const SLACK = `xo${'xb-'}${'12ab'.repeat(6)}`
const JWT = `ey${'J'}hbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4`
const BEGIN = '-----BEGIN RSA PRIVATE KEY-----'
const END = '-----END RSA PRIVATE KEY-----'
const BODY = 'MIIEowIBAAKCAQEAfinto\nQUJDREVGR0hJSktMfinto'
const B64 = 'QUJDREVGR0hJSktMTU5PUFFSU1RVVldYWVphYmNkZWZnaGlqa2xt'
const SHA = '0123456789abcdef0123456789abcdef01234567'

describe('redact: insieme stretto', () => {
  test.each([
    ['S2 Bearer', 'Authorization: Bearer abc.def', R],
    ['S2 Basic, maiuscole diverse', 'header authorization:basic dXNlcjpwYXNz fine', `header ${R} fine`],
    ['S3 password', 'password=hunter2hunter2 ok', `${R} ok`],
    ['S3 api_key con virgolette', 'API_KEY: "abcdefgh12"', R],
    ['S3 pwd di 8 caratteri esatti', 'pwd=12345678', R],
    ['S4 GitHub', `token ${GH} fine`, `token ${R} fine`],
    ['S4 Anthropic', `chiave ${ANT}`, `chiave ${R}`],
    ['S4 Slack', `${SLACK} fine`, `${R} fine`],
    ['S5 JWT', `jwt ${JWT} fine`, `jwt ${R} fine`],
  ])('%s: redige', (_: string, input: string, out: string) => expect(redact(input)).toBe(out))

  test.each([
    ['S1 chiave pubblica', '-----BEGIN PUBLIC KEY-----\nMIIBfinto\n-----END PUBLIC KEY-----'],
    ['S2 schema Digest', 'Authorization: Digest username=x'],
    ['S3 valore di 7 caratteri', 'password=1234567'],
    ['S3 parola attaccata davanti', 'mypassword=hunter2hunter2'],
    ['S4 token corto', `gh${'p_'}abc123`],
    ['S4 lettera attaccata davanti', `x${GH}`],
    ['S5 parti corte', 'eyJabc.def.ghi'],
  ])('%s: passa', (_: string, input: string) => expect(redact(input)).toBe(input))

  test('S1 con la riga END: sparisce tutto il blocco, il testo intorno resta', () => {
    expect(redact(`prima\n${BEGIN}\n${BODY}\n${END}\ndopo`)).toBe(`prima\n${R}\ndopo`)
  })

  test('S1 senza la riga END: sparisce tutto fino alla fine del testo', () => {
    expect(redact(`prima\n${BEGIN}\n${BODY}\nresto`)).toBe(`prima\n${R}`)
  })

  test('S1 prima di S3: password seguita da un PEM non lascia il corpo della chiave', () => {
    expect(redact(`password=${BEGIN}\n${BODY}\n${END}`)).toBe(R)
  })

  test('S1: due chiavi, ognuna con la sua riga END', () => {
    const pem = `${BEGIN}\n${BODY}\n${END}`
    expect(redact(`${pem}\nin mezzo\n${pem.replaceAll('RSA ', 'OPENSSH ')}`)).toBe(`${R}\nin mezzo\n${R}`)
  })

  test('differenza nota del §11: davanti a una lettera accentata JavaScript redige', () => {
    expect(redact('èpassword=hunter2hunter2')).toBe(`è${R}`)
  })
})

const SAMPLES = [
  'pwd: pwd: abcdefgh',
  'password: password: password: abcdefgh',
  `password=${GH} ${JWT} Authorization: Bearer ${ANT}`,
  `${BEGIN}\n${BODY}`,
  `testo senza segreti, città e ${SHA}`,
  `${R} password=${R}`,
  '',
]

describe('redact: proprietà', () => {
  test.each(SAMPLES)('idempotente: %j', (input: string) => expect(redact(redact(input))).toBe(redact(input)))

  test.each(SAMPLES)('non allunga mai il testo: %j', (input: string) => expect(redact(input).length).toBeLessThanOrEqual(input.length))

  test('una sostituzione che lascia un nuovo segreto si redige nella stessa chiamata', () => {
    expect(redact('pwd: pwd: abcdefgh')).toBe(R)
  })
})

// Esiti uguali a quelli delle passate ripetute di prima (ICH-526).
describe('redact: catene e tempo lineare', () => {
  test.each([
    ['due catene separate', 'pwd: pwd: abcdefgh x pwd: pwd: abcdefgh', `${R} x ${R}`],
    ['la catena si ferma a una chiave senza valore', 'pwd: x pwd: abcdefgh', `pwd: x ${R}`],
    ['valore attaccato alla chiave dopo', 'pwd:x-pwd: 12345678', R],
    ['chiave in coda a un token S4: S4 la consuma prima della catena', `sk-${'ant-'}${'a'.repeat(23)}-pwd: pwd: abcdefgh`, `${R}: ${R}`],
    ['S5 dopo un gruppo di eyJ senza punto', `eyJ-eyJ-eyJ-x ${JWT}`, `eyJ-eyJ-eyJ-x ${R}`],
  ])('%s', (_: string, input: string, out: string) => expect(redact(input)).toBe(out))

  const timed = (input: string) => {
    const start = performance.now()
    const out = redact(input)
    return { out, ms: performance.now() - start }
  }

  test('catena di 40.000 chiavi che finisce con un valore: sotto 200 ms', () => {
    const { out, ms } = timed(`${'pwd: '.repeat(40000)}abcdefgh`)
    expect(out).toBe(R)
    expect(ms).toBeLessThan(200)
  })

  test.each([
    ['catena di 40.000 chiavi senza valore', `${'pwd: '.repeat(40000)}abc`],
    ['eyJ- ripetuto 50.000 volte', 'eyJ-'.repeat(50000)],
  ])('%s: invariato, sotto 200 ms', (_: string, input: string) => {
    const { out, ms } = timed(input)
    expect(out).toBe(input)
    expect(ms).toBeLessThan(200)
  })
})

describe('hasOutcomeSecret: insieme largo', () => {
  test.each([
    ['S1', BEGIN],
    ['S2', 'Authorization: Bearer x'],
    ['S3', 'pwd=12345678'],
    ['S4', GH],
    ['S5', JWT],
    ['W6 REDIS_CACHE_KEY', `REDIS_CACHE_KEY=${a20}`],
    ['W6 COSMOS_PRIMARY_KEY', `export COSMOS_PRIMARY_KEY="${a20}"`],
    ['W6 secret con valore lungo', `secret: ${a20}`],
    ['W7 parola attaccata e valore di 8 caratteri', 'mysecret=abcdefgh'],
    ['W7 in maiuscole', 'MYSECRET=abcdefgh'],
    ['W8 redis://:password@host', 'redis://:password@host:6379'],
    ['W9 -passwd=', 'cmd -passwd=x'],
    ['W9 -password e spazio', 'mysql -password hunter'],
    ['W9 in maiuscole', 'mysql -PASSWORD hunter'],
    ['W10 sk-', `chiave sk-${a20}`],
    ['W11 riga base64', B64],
    ['un punto qualsiasi della riga', `ok ok ok REDIS_CACHE_KEY=${a20} ok`],
  ])('%s: trovato', (_: string, line: string) => expect(hasOutcomeSecret(line)).toBe(true))

  test.each([
    ['W6 unexpected token', `unexpected token: ${a20}`],
    ['W6 cache_key dopo Error:', `Error: cache_key=${a20}`],
    ['W6 duplicate primary_key', `duplicate primary_key: ${a20}`],
    ['W6 valore di 11 caratteri', 'REDIS_CACHE_KEY=abcdefghijk'],
    ['W7 valore di 7 caratteri', 'mysecret=abcdefg'],
    ['W8 URL senza credenziali', 'https://example.com/path@x'],
    ['W9 --password-stdin', 'docker login --password-stdin'],
    ['W10 parola attaccata davanti', `task-${a20}`],
    ['W11 SHA git di 40 caratteri esadecimali', SHA],
    ['W11 base64 dentro una riga più lunga', `valore ${B64}`],
    ['TOKENIZERS_PARALLELISM', 'TOKENIZERS_PARALLELISM=false'],
    ['KeyError', "KeyError: 'name'"],
    ['--keyword', `--keyword=${a20}`],
  ])('%s: passa', (_: string, line: string) => expect(hasOutcomeSecret(line)).toBe(false))

  test('W11 con il \\n finale: trovato, come il $ di Python', () => {
    expect(hasOutcomeSecret(`${B64}\n`)).toBe(true)
    expect(hasOutcomeSecret(`${SHA}\n`)).toBe(false)
  })

  test('PEM intero trovato', () => expect(hasOutcomeSecret(`${BEGIN}\n${BODY}\n${END}`)).toBe(true))

  test('stesso risultato a chiamate ripetute (nessuno stato nelle espressioni)', () => {
    expect([hasOutcomeSecret(GH), hasOutcomeSecret(GH), hasOutcomeSecret('ok')]).toEqual([true, true, false])
  })
})
