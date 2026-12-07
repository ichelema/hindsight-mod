import { expect, test } from 'claude-code/testing'

// I tipi delle mod non hanno console; il runtime del kit sì.
declare const console: { log: (...args: unknown[]) => void }

// E4 dello spike ICH-654: che cosa fa il kit di claude plugin test con le chiamate versionate di $.store. I test non
// controllano un esito atteso: scrivono quello che succede, e il report dello spike lo riporta. Il gestore dello spike
// rimette nel testo scartato l'errore di una chiamata: nel kit un gestore che lancia viene saltato senza dire perché.
// Il fondo di prompt.submit serve solo se il gestore chiama next (un testo che non è SPIKE-…): con SPIKE-API non lo
// chiama, e il fondo resta perché un testo cambiato dia un esito invece di «no implementation for prompt.submit».
const composer = { text: 'SPIKE-API', wait: false, origin: { kind: 'composer' } }
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))

test('E4: senza finti dello store', async ($, on) => {
  on('clock.now', () => ({ value: 0 }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  const r = await $.prompt.submit(composer as never).catch(errText)
  console.log('E4 senza finti:', JSON.stringify(r).slice(0, 1500))
  expect(r).toBeDefined()
})

test('E4: finti dello store senza versione (come lostWorld)', async ($, on) => {
  on('clock.now', () => ({ value: 0 }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  const m = new Map<string, unknown>()
  on('store.get', (_, e) => ({ value: m.get(e.key) }) as never)
  on('store.set', (_, e) => (m.set(e.key, e.value), { value: undefined }) as never)
  on('store.delete', (_, e) => (m.delete(e.key), { value: undefined }) as never)
  on('store.keys', () => ({ value: [...m.keys()] }) as never)
  const r = await $.prompt.submit(composer as never).catch(errText)
  console.log('E4 finti senza versione:', JSON.stringify(r).slice(0, 1500))
  expect(r).toBeDefined()
})

// Un finto che tiene le versioni e risponde a get versionata, set e delete condizionali senza chiamare next.
test('E4: finti dello store con le versioni', async ($, on) => {
  on('clock.now', () => ({ value: 0 }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  const m = new Map<string, unknown>()
  const v = new Map<string, number>()
  let seq = 0
  on('store.get', (_, e) => ({ value: m.get(e.key), version: v.get(e.key) ?? 0 }) as never)
  on('store.set', (_, e) => {
    const cur = v.get(e.key) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== cur) return { value: { isSet: false, version: cur } } as never
    m.set(e.key, e.value)
    v.set(e.key, ++seq)
    return { value: e.ifVersion === undefined ? undefined : { isSet: true, version: seq } } as never
  })
  on('store.delete', (_, e) => {
    const cur = v.get(e.key) ?? 0
    if (e.ifVersion !== undefined && e.ifVersion !== cur) return { value: { isDeleted: false, version: cur } } as never
    m.delete(e.key)
    v.delete(e.key)
    return { value: e.ifVersion === undefined ? undefined : { isDeleted: true, version: 0 } } as never
  })
  on('store.keys', () => ({ value: [...m.keys()] }) as never)
  const r = await $.prompt.submit(composer as never).catch(errText)
  console.log('E4 finti con le versioni:', JSON.stringify(r).slice(0, 3000))
  expect(r).toBeDefined()
})
