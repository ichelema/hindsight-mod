import { describe, expect, test } from 'bun:test'
import type { Riga } from '../../src/core/bench/dataset'
import type { Riepilogo } from '../../src/core/bench/report'
import { GATE_PROMPT, GATE_SCHEMA } from '../../src/core/retain-gate'
import { content, DIR, gateReply, IDS, idx, jevReply, world } from './bench-world'

// Spec benchmark «Decisioni sui test», gate: richiesta del §8 del retain, Jev solo sui retain, soglia, esiti di
// produzione e tecnici, stop su 401, model di Jev, curva; invarianti 1, 2, 5 e 7 del piano di ICH-496. Porte finte.

type Grezza = { giro: number; id: string; fornitore: string; richiesta: { url: string; metodo: string; corpo: string } | null; stato: number | null; corpo: string | null; latenza_ms: number | null; esito: string; errore: string | null }
const RIGHE = `${DIR}/righe.jsonl`
const GREZZE = `${DIR}/grezze.jsonl`
const RIEPILOGO = `${DIR}/riepilogo.json`

describe('richieste', () => {
  test('gate: richiesta del §8 con MEMORIE (none); Jev con la finestra intera', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    const g = w.calls.find(c => c.provider === 'openai' && c.id === 'w000')
    expect(g?.url).toBe('https://api.openai.com/v1/chat/completions')
    expect(g?.timeoutMs).toBe(20000)
    expect(g?.init?.headers).toEqual({ Authorization: 'Bearer sk-openai-segreta-123', 'Content-Type': 'application/json' })
    expect(g?.init?.body).toBe(
      JSON.stringify({
        model: 'gpt-5.6-luna',
        messages: [
          { role: 'system', content: GATE_PROMPT },
          { role: 'user', content: `## Session window to evaluate\n${content('w000')}\n\n## Existing memories (duplicate check)\n(none)` },
        ],
        response_format: { type: 'json_schema', json_schema: { name: 'retain_gate_decision', schema: GATE_SCHEMA, strict: true } },
      }),
    )
    const j = w.calls.find(c => c.provider === 'typesafe' && c.id === 'w000')
    expect(j?.url).toBe('https://api.typesafe.ai/v1/systemone')
    expect(j?.timeoutMs).toBe(5000)
    expect(JSON.parse(j?.init?.body ?? '{}').state.window).toBe(content('w000'))
  })

  test('Jev solo sui retain del gate', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const retain = w.jsonl(RIGHE).filter(r => r.gate.azione === 'retain').map(r => r.id).sort()
    expect(retain.length).toBeGreaterThan(0)
    expect(w.calls.filter(c => c.provider === 'typesafe').map(c => c.id).sort()).toEqual(retain)
    expect(w.jsonl(RIGHE).filter(r => r.gate.azione !== 'retain').every(r => r.jev === null)).toBe(true)
  })

  test('retain_jev_enabled falso: mai Jev, nessuna chiave TypeSafe richiesta', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_jev_enabled=false'], { OPENAI_API_KEY: 'sk-x' })).toBe(0)
    expect(w.calls.filter(c => c.provider === 'typesafe')).toEqual([])
    expect(w.out()).toContain('Jev 0 (Jev spento)')
  })
})

describe('soglia ed esiti di Jev', () => {
  test('F1 uguale alla soglia resta retain, appena sotto diventa jev_rejected', async () => {
    const w = world({ openai: () => gateReply('retain'), typesafe: id => jevReply(id === 'w000' ? 0.49 : id === 'w001' ? 0.4899 : 0.9) })
    await w.run(['gate', DIR, '--giri', '1'])
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect(r.metriche.con_jev).toMatchObject({ retain: 199, jev_rejected: 1 })
  })

  test('errore e timeout di Jev → gate_error; righe complete', async () => {
    const w = world({
      openai: () => gateReply('retain'),
      typesafe: id => (id === 'w000' ? { status: 400, text: 'no' } : id === 'w001' ? 'hang' : id === 'w002' ? { status: 200, text: 'non json' } : jevReply(0.9)),
    })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(1)
    const righe = w.jsonl(RIGHE)
    const of = (id: string) => righe.find(r => r.id === id)
    expect(of('w000')?.jev).toMatchObject({ esito: 'rifiutata', errore: 'http 400' })
    expect(of('w001')?.jev).toMatchObject({ esito: 'timeout', errore: 'timeout', latenza_ms: 5000 })
    expect(of('w002')?.jev).toMatchObject({ esito: 'non_valida', errore: 'json' })
    expect(righe.every(r => r.completa)).toBe(true)
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect(r.metriche.con_jev).toMatchObject({ retain: 197, errori: 1, timeout: 1, non_valide: 1, jev_rejected: 0 })
    // Senza Jev gli errori di Jev non contano.
    expect(r.metriche.senza_jev).toMatchObject({ retain: 200, errori: 0, timeout: 0, non_valide: 0 })
  })

  test('model di Jev registrato nella riga e nel rapporto', async () => {
    const w = world({ openai: () => gateReply('retain'), typesafe: id => jevReply(0.9, { model: idx(id) < 3 ? 'jev-1.15.0' : 'jev-1.14.0' }) })
    await w.run(['gate', DIR, '--giri', '1'])
    expect(w.jsonl(RIGHE).find(r => r.id === 'w000')?.jev).toMatchObject({ model: 'jev-1.15.0', usage: { ingresso: 454, uscita: 197 }, f1: 0.9 })
    expect(w.json<Riepilogo>(RIEPILOGO).versioni_jev).toEqual({ 'jev-1.15.0': 3, 'jev-1.14.0': 197 })
    expect(w.text(`${DIR}/rapporto.md`)).toContain('`jev-1.15.0` (3 chiamate)')
  })

  test('curva con le soglie i/100 da 0 a 1', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const curva = w.json<Riepilogo>(RIEPILOGO).metriche.curva ?? []
    expect(curva.map(p => p.soglia)).toEqual(Array.from({ length: 101 }, (_, i) => i / 100))
  })
})

describe('esiti del gate', () => {
  test('risposta non valida → gate_error, riga completa', async () => {
    const w = world({ openai: id => (id === 'w000' ? { status: 200, text: '{"choices": []}' } : gateReply('skip')) })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    const r0 = w.jsonl(RIGHE).find(r => r.id === 'w000')
    expect(r0).toMatchObject({ completa: true, gate: { esito: 'non_valida', errore: 'json', azione: 'skip', motivo: 'gate_error' }, jev: null })
    expect(w.json<Riepilogo>(RIEPILOGO).metriche.senza_jev.non_valide).toBe(1)
  })

  test('http 400 → esito di produzione contato, riga completa, exit 1 e avviso', async () => {
    const w = world({ openai: id => (id === 'w000' ? { status: 400, text: 'bad' } : gateReply('skip')) })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(1)
    expect(w.jsonl(RIGHE).find(r => r.id === 'w000')).toMatchObject({ completa: true, gate: { esito: 'rifiutata', motivo: 'gate_error' } })
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect(r.righe.mancanti).toBe(0)
    expect(r.metriche.senza_jev.errori).toBe(1)
    expect(r.avvisi).toContain('1 risposte rifiutate dal fornitore')
    expect(w.out()).toContain('**Avviso:** 1 risposte rifiutate dal fornitore')
  })

  test('network, http 429 e http 500 → righe mancanti, exit 1; nessuna latenza', async () => {
    const bad: Record<string, 'network' | { status: number; text: string }> = { w000: 'network', w001: { status: 429, text: '' }, w002: { status: 500, text: '' } }
    const w = world({ openai: id => bad[id] ?? gateReply('skip') })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(1)
    const righe = w.jsonl(RIGHE)
    expect(righe.filter(r => !r.completa).map(r => [r.id, r.gate.esito, r.gate.errore])).toEqual([
      ['w000', 'tecnico', 'network'],
      ['w001', 'tecnico', 'http 429'],
      ['w002', 'tecnico', 'http 500'],
    ])
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect(r.righe).toEqual({ attese: 200, complete: 197, mancanti: 3 })
    expect(r.avvisi).toContain('misura incompleta: 3 righe mancanti')
    expect(r.metriche.latenze.gate.n).toBe(197)
    // Giro incompleto: nessuna metrica di qualità.
    expect(r.metriche.senza_jev.precisione).toBeNull()
  })

  test('errori sconosciuti (http 3xx, stringhe inattese) → errore tecnico', async () => {
    const w = world({ openai: id => (id === 'w000' ? { status: 302, text: '' } : gateReply('skip')) })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(1)
    expect(w.jsonl(RIGHE).find(r => r.id === 'w000')).toMatchObject({ completa: false, gate: { esito: 'tecnico', errore: 'http 302' } })
  })

  test('http 401 del gate → stop, exit 2, riepilogo scritto', async () => {
    const w = world({ openai: () => ({ status: 401, text: 'bad key' }) })
    expect(await w.run(['gate', DIR, '--giri', '1', '--concorrenza', '1'])).toBe(2)
    expect(w.calls).toHaveLength(1)
    expect(w.jsonl(RIGHE)).toMatchObject([{ id: 'w000', completa: false, gate: { esito: 'chiave', errore: 'http 401' } }])
    expect(w.err()).toContain('chiave rifiutata da OpenAI (http 401)')
    expect(w.json<Riepilogo>(RIEPILOGO).righe.mancanti).toBe(200)
  })
})

describe('invarianti', () => {
  test('1: il tempo in coda non diventa timeout né latenza', async () => {
    // Ogni gate risponde in 15 s con un timeout di 20 s: con un solo posto la seconda riga aspetta 15 s in coda.
    const w = world({ openai: () => gateReply('skip', { delay: 15000 }) })
    expect(await w.run(['gate', DIR, '--giri', '1', '--concorrenza', '1'])).toBe(0)
    const righe = w.jsonl(RIGHE)
    expect(righe).toHaveLength(200)
    expect(righe.every(r => r.gate.esito === 'valida' && r.gate.latenza_ms === 15000)).toBe(true)
    expect(w.calls.find(c => c.id === 'w001')?.t).toBe(15000)
  })

  test('2: dopo un 401 di Jev nessuna chiamata nuova; riepilogo scritto, exit 2', async () => {
    // Il gate dura 10 ms: quando Jev della prima riga risponde 401, il gate della seconda è già in volo.
    const w = world({ openai: () => gateReply('retain', { delay: 10 }), typesafe: () => ({ status: 401, text: 'no' }) })
    expect(await w.run(['gate', DIR, '--giri', '1', '--concorrenza', '1'])).toBe(2)
    const stop = w.calls.find(c => c.provider === 'typesafe')
    expect(stop).toBeDefined()
    expect(w.calls.filter(c => c.t > (stop?.t ?? 0))).toEqual([])
    expect(w.calls.map(c => [c.provider, c.id])).toEqual([
      ['openai', 'w000'],
      ['openai', 'w001'],
      ['typesafe', 'w000'],
    ])
    const righe = w.jsonl(RIGHE)
    expect(righe.map(r => [r.id, r.completa, r.jev?.esito])).toEqual([
      ['w000', false, 'chiave'],
      ['w001', false, 'non_partito'],
    ])
    // Jev non partito non è una latenza.
    expect(w.json<Riepilogo>(RIEPILOGO).metriche.latenze.jev.n).toBe(0)
    expect(w.data.has(`${DIR}/rapporto.md`)).toBe(true)
    expect(w.err()).toContain('chiave rifiutata da TypeSafe (http 401)')
  })

  test('5: gate in timeout → riga grezza con timeout e senza corpo, anche se la risposta arriva dopo', async () => {
    const w = world({ openai: id => (id === 'w000' ? gateReply('retain', { delay: 25000 }) : gateReply('skip')) })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    const grezze = w.jsonl<Grezza>(GREZZE)
    expect(grezze.find(g => g.id === 'w000')).toMatchObject({ giro: 1, fornitore: 'openai', esito: 'timeout', errore: 'timeout', stato: null, corpo: null, latenza_ms: 20000 })
    expect(w.jsonl(RIGHE).find(r => r.id === 'w000')).toMatchObject({ completa: true, gate: { esito: 'timeout', usage: null, latenza_ms: 20000 } })
    // Una riga grezza normale: richiesta senza header, corpo della risposta; usage solo in righe.jsonl.
    const g1 = grezze.find(g => g.id === 'w001')
    expect(Object.keys(g1?.richiesta ?? {})).toEqual(['url', 'metodo', 'corpo'])
    expect(g1).toMatchObject({ stato: 200, esito: 'valida' })
    expect(w.jsonl(RIGHE).find(r => r.id === 'w001')?.gate.usage).toEqual({ ingresso: 100, uscita: 10 })
  })

  test('7: le righe partono giro per giro', async () => {
    const w = world({ openai: () => gateReply('skip') })
    await w.run(['gate', DIR, '--giri', '2', '--concorrenza', '1'])
    const ids = w.calls.map(c => c.id)
    expect(ids).toEqual([...IDS, ...IDS])
    const righe: Riga[] = w.jsonl(RIGHE)
    expect(righe.slice(0, 200).every(r => r.giro === 1)).toBe(true)
  })
})
