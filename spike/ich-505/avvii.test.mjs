// bun test spike/ich-505
import { expect, test } from 'bun:test'
import { HEADER, cp } from '../ich-499/testo.mjs'
import { anomalie, autore, avvii, avviiSessione, conEventi, idProva, verdetto } from './avvii.mjs'

const T0 = Date.parse('2026-12-24T10:00:00Z')
const TESTO = `${HEADER}\n\n### Pagina\n\ntesto`
const ora = s => new Date(T0 + s * 1000).toISOString()
let n = 0
const riga = (s, type, hookName, content) => ({ type: 'attachment', uuid: `u${n++}`, timestamp: ora(s), attachment: { hookEvent: 'SessionStart', type, hookName, content } })
const hook = (s, source) => riga(s, 'hook_success', `SessionStart:${source}`, 'regole')
const blocco = s => riga(s, 'hook_additional_context', 'SessionStart', [TESTO])
const evento = (s, source, altro = {}) => ({ ts: ora(s), event: 'knowledge_page', mode: 'live', source, outcome: 'injected', wait_ms: 6, ms: 9, chars: cp(TESTO), text: TESTO, ...altro })
const sintesi = l => l.map(k => [k.source, k.blocchi.length, k.eventi.length])

test('un avvio: righe degli hook e blocco insieme', () => {
  expect(sintesi(conEventi(avvii([hook(0, 'startup'), hook(0, 'startup'), blocco(0)]), [evento(0, 'startup')]))).toEqual([['startup', 1, 1]])
})

test('un blocco arrivato 3 s dopo, al resume, è un avvio nuovo', () => {
  const rows = [hook(0, 'startup'), blocco(0), blocco(3)]
  expect(avvii(rows).map(k => k.blocchi.length)).toEqual([1, 1])
  expect(avvii(rows, { da: T0 + 2000 }).map(k => k.blocchi.length)).toEqual([1])
})

test('le righe ereditate da un fork non contano', () => {
  const madre = [hook(0, 'startup'), blocco(0)]
  const ereditate = new Set(madre.map(r => r.uuid))
  expect(avvii(madre, { ereditate })).toEqual([])
  expect(sintesi(avvii([...madre, blocco(2)], { ereditate }))).toEqual([[undefined, 1, 0]])
})

test('due compattazioni a 30 s restano due avvii, ognuno con il suo evento', () => {
  const lista = avvii([hook(0, 'compact'), blocco(0), hook(30, 'compact'), blocco(30)])
  expect(sintesi(conEventi(lista, [evento(0, 'compact'), evento(29, 'compact')]))).toEqual([['compact', 1, 1], ['compact', 1, 1]])
})

test('un subagente compattato 40 s dopo la sessione tiene il suo evento', () => {
  const [sessione, subagente] = [[hook(0, 'compact'), blocco(0)], [hook(40, 'compact'), blocco(40)]]
  const [suo, altro] = [evento(0, 'compact'), evento(40, 'compact')]
  expect(sintesi(avviiSessione(sessione, [subagente], [suo, altro]))).toEqual([['compact', 1, 1], ['compact', 1, 1]])
  // L'evento mancante della sessione non è coperto da quello del subagente, e due eventi veri si vedono ancora.
  expect(avviiSessione(sessione, [subagente], [altro]).map(k => anomalie(k, true))).toEqual([['0 eventi della mod', 'blocco non dato dalla mod'], []])
  expect(avviiSessione(sessione, [subagente], [suo, suo, altro]).map(k => anomalie(k, true))).toEqual([['2 eventi della mod'], []])
})

test('due avvii a 100 ms tengono un evento ciascuno, un evento doppio si vede ancora', () => {
  const compatta = s => [hook(s, 'compact'), blocco(s)]
  // L'evento arriva circa 57 ms prima della riga dell'avvio: il secondo è più vicino al primo avvio.
  const eventi = s => evento(s - 0.057, 'compact')
  expect(sintesi(avviiSessione([], [compatta(1), compatta(1.1)], [eventi(1), eventi(1.1)]))).toEqual([['compact', 1, 1], ['compact', 1, 1]])
  expect(sintesi(avviiSessione(compatta(1), [compatta(1.1), compatta(1.2)], [eventi(1), eventi(1.1), eventi(1.2)])).map(x => x[2])).toEqual([1, 1, 1])
  expect(sintesi(avviiSessione(compatta(1), [compatta(3)], [eventi(3), eventi(3)])).map(x => x[2])).toEqual([0, 2])
  expect(sintesi(avviiSessione(compatta(1), [compatta(1.1)], [eventi(1), eventi(1.1), eventi(1.1)])).map(x => x[2]).sort()).toEqual([1, 2])
})

test('avvii insieme: conta la distanza tra gli avvii, e ogni evento va al blocco lungo uguale', () => {
  const compatta = (s, testo = TESTO) => [hook(s, 'compact'), riga(s, 'hook_additional_context', 'SessionStart', [testo])]
  const eventi = (s, testo = TESTO) => evento(s, 'compact', { text: testo, chars: cp(testo) })
  const quanti = (a, b, ...ev) => avviiSessione(a, [b], ev).map(k => k.eventi.length)
  const problemi = (a, b, ...ev) => avviiSessione(a, [b], ev).flatMap(k => anomalie(k, true))
  // Eventi 1,5 s prima dei loro avvii.
  expect(quanti(compatta(1.5), compatta(1.6), eventi(0), eventi(0.1))).toEqual([1, 1])
  // Blocchi diversi ed eventi in ordine inverso; poi un avvio senza pagine accanto a uno con il blocco.
  const lungo = `${TESTO} più lungo`
  expect(problemi(compatta(1), compatta(1.1, lungo), eventi(0.9, lungo), eventi(0.95))).toEqual([])
  const vuoto = evento(0.9, 'compact', { outcome: 'no_target', chars: 0, text: '' })
  expect(problemi(compatta(1), [hook(1.1, 'compact')], vuoto, eventi(0.95))).toEqual([])
  // Un evento doppio accanto a un avvio che ha perso il suo: passa sotto 1 s tra i due avvii, da 1 s in poi si vede.
  expect(quanti(compatta(1), compatta(1.999), eventi(1), eventi(1))).toEqual([1, 1])
  expect(quanti(compatta(1), compatta(2), eventi(1), eventi(1))).toEqual([2, 0])
  // Avvii a più di 1 s: l'avvio libero vale anche se è a meno di 1 s dall'evento.
  expect(quanti(compatta(0), compatta(1.2), eventi(-0.65), eventi(0.55))).toEqual([1, 1])
  // Un avvio libero va bene anche se il suo blocco non è lungo come l'evento.
  expect(quanti(compatta(1), [hook(1.1, 'compact')], eventi(0.943), eventi(1.043))).toEqual([1, 1])
})

test('limiti accettati di conEventi', () => {
  const compatta = s => [hook(s, 'compact'), blocco(s)]
  const quanti = (avvii, ...ev) => avviiSessione([], avvii.map(compatta), ev.map(s => evento(s, 'compact'))).map(k => k.eventi.length)
  // Eventi in anticipo di 1,5 s e avvii a 1,2 s: un FAIL falso.
  expect(quanti([0, 1.2], -1.5, -0.3)).toEqual([2, 0])
  // Avvii in catena: il doppio del primo copre l'evento perso dal terzo.
  expect(quanti([0, 0.9, 1.8], -0.05, -0.05, 0.85)).toEqual([1, 1, 1])
})

test('due blocchi nello stesso contesto si vedono', () => {
  const [k] = avvii([hook(0, 'startup'), riga(0, 'hook_additional_context', 'SessionStart', [TESTO, TESTO])])
  expect(k.blocchi.length).toBe(2)
})

test('autore: la mod solo con un evento injected lungo come il blocco', () => {
  const con = (...ev) => conEventi(avvii([hook(0, 'startup'), blocco(0)]), ev)[0]
  expect(autore(con(evento(0, 'startup')), false)).toBe('mod')
  expect(autore(con(evento(0, 'startup', { text: '[REDACTED]' })), false)).toBe('mod')
  expect(autore(con(evento(0, 'startup', { mode: 'shadow', outcome: 'would_inject' })), true)).toBe('legacy')
  expect(autore(con(evento(0, 'startup', { outcome: 'not_ready', chars: 0, text: '' })), true)).toBe('legacy')
  expect(autore(con(), false)).toBe('nessuno')
})

test('anomalie: solo un blocco della mod va bene dove servono le pagine', () => {
  const di = (rows, ev, attese = true) => anomalie(conEventi(avvii(rows), ev)[0], attese)
  const uno = [hook(0, 'startup'), blocco(0)]
  expect(di(uno, [evento(0, 'startup')])).toEqual([])
  expect(di(uno, [evento(0, 'startup', { mode: 'shadow', outcome: 'would_inject' })])).toEqual(['blocco non dato dalla mod'])
  expect(di(uno, [evento(0, 'startup', { outcome: 'not_ready', chars: 0, text: '' })])).toEqual(['blocco non dato dalla mod'])
  expect(di(uno, [])).toEqual(['0 eventi della mod', 'blocco non dato dalla mod'])
  const vuoto = evento(0, 'startup', { outcome: 'empty', chars: 0, text: '' })
  expect(di([hook(0, 'startup')], [vuoto], true)).toEqual(['nessun blocco'])
  expect(di([hook(0, 'startup')], [vuoto], false)).toEqual([])
  expect(di([hook(0, 'startup')], [evento(0, 'startup', { outcome: 'not_ready', chars: 0, text: '' })], false)).toEqual(['nessun blocco'])
  expect(di([hook(0, 'startup')], [evento(0, 'startup', { outcome: 'no_target', chars: 0, text: '' })], true)).toEqual([])
  expect(di([hook(0, 'resume')], [])).toEqual([])
  expect(di([hook(0, 'resume'), blocco(0)], [])).toEqual(['pagine con resume o fork'])
  expect(di([riga(0, 'hook_non_blocking_error', 'SessionStart:startup', ''), blocco(0)], [evento(0, 'startup')])).toEqual(['errore di un hook'])
})

test('verdetto: PASS solo con 48 ore e 10 sessioni senza anomalie', () => {
  expect(verdetto({ anomalie: 0, sessioni: 10, ore: 48 })).toBe('PASS')
  expect(verdetto({ anomalie: 0, sessioni: 9, ore: 60 })).toBe('IN CORSO')
  expect(verdetto({ anomalie: 0, sessioni: 30, ore: 47.9 })).toBe('IN CORSO')
  expect(verdetto({ anomalie: 1, sessioni: 30, ore: 60 })).toBe('FAIL')
})

test('due prove hanno log diversi (primi 8 caratteri) e restano riconoscibili', () => {
  const [a, b] = [idProva(), idProva()]
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-5a5a05050505$/)
  expect(a.slice(0, 8)).not.toBe(b.slice(0, 8))
})
