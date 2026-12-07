import { describe, expect, test } from 'bun:test'
import { redact } from '../../src/core/redact'

// Valori finti, costruiti a pezzi: nessun segreto vero e niente che uno scanner di segreti scambi per vero.
const R = '[REDACTED]'
const GH = `gh${'p_'}${'Ab1_'.repeat(9)}`
const ANT = `sk-${'ant-'}${'Ab12'.repeat(6)}`
const SLACK = `xo${'xb-'}${'12ab'.repeat(6)}`
const JWT = `ey${'J'}hbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4`
const BEGIN = '-----BEGIN RSA PRIVATE KEY-----'
const END = '-----END RSA PRIVATE KEY-----'
const BODY = 'MIIEowIBAAKCAQEAfinto\nQUJDREVGR0hJSktMfinto'
const SHA = '0123456789abcdef0123456789abcdef01234567'

describe('redact: insieme stretto', () => {
  test.each([
    ['S2 Bearer', 'Authorization: Bearer abc.def', R],
    ['S2 Basic, maiuscole diverse', 'header authorization:basic dXNlcjpwYXNz fine', `header ${R} fine`],
    ['S3 password', 'password=hunter2hunter2 ok', `${R} ok`],
    ['S3 api_key con virgolette', 'API_KEY: "abcdefgh12"', R],
    ['S3 pwd di 8 caratteri esatti', 'pwd=12345678', R],
    ['S3 virgoletta contata negli 8 caratteri', 'pwd:"1234567', R],
    ['S3 valore che finisce a un a capo', 'password=hunter22\nresto', `${R}\nresto`],
    ['S3 valore che finisce a un tab', 'password=hunter22\tresto', `${R}\tresto`],
    ['S4 GitHub', `token ${GH} fine`, `token ${R} fine`],
    ['S4 Anthropic', `chiave ${ANT}`, `chiave ${R}`],
    ['S4 Slack', `${SLACK} fine`, `${R} fine`],
    ['S5 JWT', `jwt ${JWT} fine`, `jwt ${R} fine`],
  ])('%s: redige', (_: string, input: string, out: string) => expect(redact(input)).toBe(out))

  test.each([
    ['S1 chiave pubblica', '-----BEGIN PUBLIC KEY-----\nMIIBfinto\n-----END PUBLIC KEY-----'],
    ['S2 schema Digest', 'Authorization: Digest username=x'],
    ['S3 valore di 7 caratteri', 'password=1234567'],
    ['S3 virgoletta e 6 caratteri', "pwd:'123456"],
    ['S3 valore corto prima di un a capo', 'pwd=abc\nparola-lunga-qualsiasi'],
    ['S3 valore corto prima di un tab', 'pwd=abc\tparola-lunga-qualsiasi'],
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
  'pwd:abcdefgh-pwd: 12345678 api_key = "password: abcdefgh"',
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

// ADR 0035 (ICH-599): ogni chiave di S3 prende il suo valore prima della chiave alla sua sinistra.
describe('redact: chiavi di S3 da destra a sinistra', () => {
  test.each([
    ['chiave dentro il valore di un\'altra', 'password: password: hunter22', R],
    ['chiave attaccata al valore di un\'altra', 'pwd:abcdefgh-pwd: 12345678', R],
    ['chiave dentro le virgolette di un\'altra', 'api_key = "password: abcdefgh"', R],
    ['il valore a destra resta di una sola chiave', 'pwd: abc password: hunter22 x', `pwd: abc ${R} x`],
    ['la chiave a destra senza valore non cambia quella a sinistra', 'pwd:x-pwd: 1234567', 'pwd:x-pwd: 1234567'],
    ['la chiave a destra senza valore dentro un valore lungo', 'pwd:abcdefgh-pwd: 1234567', `${R} 1234567`],
  ])('%s', (_: string, input: string, out: string) => expect(redact(input)).toBe(out))
})

describe('redact: catene e tempo lineare', () => {
  test.each([
    ['due catene separate', 'pwd: pwd: abcdefgh x pwd: pwd: abcdefgh', `${R} x ${R}`],
    ['la catena si ferma a una chiave senza valore', 'pwd: x pwd: abcdefgh', `pwd: x ${R}`],
    ['valore attaccato alla chiave dopo', 'pwd:x-pwd: 12345678', R],
    // S3 prende `pwd: pwd: abcdefgh` prima di S4, che poi trova il token fino al `-` (ADR 0035).
    ['chiave in coda a un token S4', `sk-${'ant-'}${'a'.repeat(23)}-pwd: pwd: abcdefgh`, `${R}-${R}`],
    // Un token S4 che arriva al minimo solo con il nome della chiave attaccata resta in chiaro, con una chiave sola
    // come con una catena: S3 prende la chiave prima di S4 (ADR 0035, decisione dell'utente del 2026-12-07).
    ['token S4 corto con una chiave attaccata', `sk-${'ant-'}${'a'.repeat(16)}-pwd: abcdefgh`, `sk-${'ant-'}${'a'.repeat(16)}-${R}`],
    ['token S4 corto con una catena attaccata', `sk-${'ant-'}${'a'.repeat(16)}-pwd: pwd: abcdefgh`, `sk-${'ant-'}${'a'.repeat(16)}-${R}`],
    ['S5 dopo un gruppo di eyJ senza punto', `eyJ-eyJ-eyJ-x ${JWT}`, `eyJ-eyJ-eyJ-x ${R}`],
  ])('%s', (_: string, input: string, out: string) => expect(redact(input)).toBe(out))

  const timed = (input: string) => {
    const start = performance.now()
    const out = redact(input)
    return { out, ms: performance.now() - start }
  }

  test.each([
    ['catena di 40.000 chiavi che finisce con un valore', `${'pwd: '.repeat(40000)}abcdefgh`, R],
    ['40.000 chiavi senza spazi', `${'pwd:'.repeat(40000)} 12345678`, R],
    ['40.000 chiavi senza spazi, l\'ultima senza valore', `${'pwd:'.repeat(40000)} abc`, `${R} abc`],
  ])('%s: sotto 200 ms', (_: string, input: string, expected: string) => {
    const { out, ms } = timed(input)
    expect(out).toBe(expected)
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
