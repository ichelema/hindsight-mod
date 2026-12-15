import { describe, expect, test } from 'bun:test'
import { readJev2, type Riga, riferimentoIch194, type Voce } from '../../src/core/bench/dataset'
import { esatte, giriCompleti, type Insieme, misura, percentile, scegliSoglia, conJev } from '../../src/core/bench/metrics'
import type { Riepilogo } from '../../src/core/bench/report'
import { DIR, gateReply, jevReply, realDataset, realRif, realText, world } from './bench-world'

// Spec benchmark «Decisioni sui test», rapporto e casi limite, più i vettori di contratto di ICH-194: le righe di luna
// di doc/benchmark-modelli/gate.jsonl convertite con la tabella del §8 danno i numeri di riepilogo.json.

const RIEPILOGO = `${DIR}/riepilogo.json`
const elenco = (): Voce[] => readJev2(realDataset()).finestre.map(f => ({ id: f.id, etichetta: f.etichetta, meta: f.meta }))
const ich194 = () => {
  const r = realRif()
  return riferimentoIch194('ICH-194', r.gate, r.riepilogo, elenco())
}
const luna = (): Insieme => {
  const r = ich194()
  return { finestre: r.finestre, giri: r.giri, jev: true, righe: r.righe }
}

describe('vettori di contratto: righe di luna di ICH-194', () => {
  test('600 righe in 3 giri, Jev solo sui 400 retain, model da riepilogo.json', () => {
    const r = ich194()
    expect([r.righe.length, r.giri, r.modello, r.dataset]).toEqual([600, 3, 'gpt-5.6-luna', null])
    expect(r.righe.filter(x => x.jev !== null)).toHaveLength(400)
    expect(r.righe.every(x => x.jev === null || x.jev.model === 'jev-1.14.0')).toBe(true)
  })

  test('Jev 0.47: 69,2% / 52,2% con 16 falsi retain; senza Jev 43,6% / 86,6%', () => {
    const m = misura(luna(), 0.47)
    expect(m.con_jev).toMatchObject({ precisione: 69.2, copertura: 52.2, falsi_retain: 16 })
    expect(m.senza_jev).toMatchObject({ precisione: 43.6, copertura: 86.6 })
  })

  test('scelta su selezione con la minima da 0.47 o da 0.49 (47,1%): 0.49, con i numeri delle due metà', () => {
    const ins = luna()
    for (const s of [0.47, 0.49]) {
      const minima = esatte(ins, s, 'selezione').copertura
      expect(Math.round((minima ?? 0) * 1000) / 10).toBe(47.1)
      expect(scegliSoglia(ins, minima)).toBe(0.49)
    }
    expect(conJev(ins, 0.49, 'selezione')).toMatchObject({ precisione: 70.8, copertura: 47.1 })
    expect(conJev(ins, 0.49, 'controllo')).toMatchObject({ precisione: 83.3, copertura: 51.5 })
  })

  test('i 22 punti di soglia_jev.luna.curva coincidono con la curva su selezione', () => {
    const attesa: { soglia: number; precisione: number; copertura: number; retain: number }[] = JSON.parse(realText('doc/benchmark-modelli/riepilogo.json')).soglia_jev.luna.curva
    expect(attesa).toHaveLength(22)
    const curva = misura(luna(), 0.49).curva ?? []
    for (const p of attesa) expect(curva.find(q => q.soglia === p.soglia)?.selezione).toEqual({ precisione: p.precisione, copertura: p.copertura, retain: p.retain })
  })

  test('tutto jev2 con Jev 0.49: 76,2% / 47,8% con 10 falsi', () => {
    expect(misura(luna(), 0.49).con_jev).toMatchObject({ precisione: 76.2, copertura: 47.8, falsi_retain: 10 })
  })

  test('latenze su tutte le chiamate: gate 5499 / 8386 ms (600), Jev 211 / 292 ms (400)', () => {
    expect(misura(luna(), 0.49).latenze).toEqual({ gate: { p50: 5499, p95: 8386, n: 600 }, jev: { p50: 211, p95: 292, n: 400 } })
  })
})

describe('conversione delle righe di ICH-194 (tabella del §8)', () => {
  const voci: Voce[] = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id, etichetta: 'retain', meta: 'selezione' }))
  const rows = [
    { giro: 1, modello: 'luna', id: 'a', latenza_ms: 10, jev: { latenza_ms: 1, f1: 0.5 }, verdetto: 'retain', motivo: 'root_cause_or_workaround' },
    { giro: 1, modello: 'luna', id: 'b', latenza_ms: 20, jev: { latenza_ms: 2, f1: 0.9 }, verdetto: 'retain', motivo: 'x', errore: 'non_valida', non_valida: true },
    { giro: 1, modello: 'luna', id: 'c', latenza_ms: 30, jev: { latenza_ms: 3, f1: 0.9 }, verdetto: 'retain', motivo: 'x', errore: 'timeout' },
    { giro: 1, modello: 'luna', id: 'd', latenza_ms: 40, jev: { latenza_ms: 4, f1: 0.9 }, verdetto: 'skip', motivo: 'repo_recoverable' },
    { giro: 1, modello: 'luna', id: 'e', latenza_ms: 50, jev: { latenza_ms: 5, errore: 'http_500' }, verdetto: 'retain', motivo: 'durable_decision' },
    { giro: 1, modello: 'haiku', id: 'a', latenza_ms: 60, verdetto: 'skip', motivo: 'x' },
  ]
  const r = riferimentoIch194('rif', rows.map(x => JSON.stringify(x)).join('\n'), JSON.stringify({ riproduzione_baseline: { versioni_jev: { 'jev-9': 5 } } }), voci)
  const of = (id: string) => r.righe.find(x => x.id === id)

  test('solo le righe di luna', () => expect(r.righe).toHaveLength(5))
  test('verdetto, motivo e latenza; Jev con F1, latenza e model', () => {
    expect(of('a')).toEqual({
      giro: 1, id: 'a', meta: 'selezione', etichetta: 'retain', completa: true,
      gate: { esito: 'valida', errore: null, azione: 'retain', motivo: 'root_cause_or_workaround', claims: null, latenza_ms: 10, usage: null },
      jev: { esito: 'valida', errore: null, f1: 0.5, probs: null, latenza_ms: 1, model: 'jev-9', usage: null },
    })
  })
  test('non_valida → esito non valida, skip gate_error, niente Jev', () => {
    expect(of('b')).toMatchObject({ gate: { esito: 'non_valida', azione: 'skip', motivo: 'gate_error', latenza_ms: 20 }, jev: null })
  })
  test('errore senza non_valida → errore di produzione, skip gate_error', () => {
    expect(of('c')).toMatchObject({ completa: true, gate: { esito: 'errore', errore: 'timeout', azione: 'skip', motivo: 'gate_error' }, jev: null })
  })
  test('Jev solo dove il verdetto è retain; un errore di Jev resta un esito di produzione', () => {
    expect(of('d')?.jev).toBeNull()
    expect(of('e')?.jev).toMatchObject({ esito: 'errore', errore: 'http_500', f1: null, latenza_ms: 5 })
  })
  test('più versioni di Jev in riepilogo.json: model assente', () => {
    const r2 = riferimentoIch194('rif', JSON.stringify(rows[0]), JSON.stringify({ riproduzione_baseline: { versioni_jev: { a: 1, b: 1 } } }), voci)
    expect(r2.righe[0]?.jev?.model).toBeNull()
  })
})

describe('percentile a rango più vicino', () => {
  test('1, 2 e 20 valori', () => {
    expect([percentile([5], 50), percentile([5], 95)]).toEqual([5, 5])
    expect([percentile([2, 1], 50), percentile([2, 1], 95)]).toEqual([1, 2])
    const xs = Array.from({ length: 20 }, (_, i) => 20 - i)
    expect([percentile(xs, 50), percentile(xs, 95)]).toEqual([10, 19])
    expect(percentile([], 50)).toBeNull()
  })
})

describe('rapporto e confronto', () => {
  test('confronto con differenze e segni; metrica assente da una parte → differenza assente', async () => {
    const w = world({ openai: () => gateReply('uncertain') })
    await w.run(['gate', '/a', '--giri', '1', '--set', 'retain_jev_enabled=false'])
    const w2 = world()
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir('/a')
    expect(await w2.run(['gate', DIR, '--giri', '1', '--set', 'retain_jev_enabled=false', '--riferimento', '/a'])).toBe(0)
    const c = w2.json<Riepilogo>(RIEPILOGO).confronto
    const of = (m: string) => c.find(x => x.metrica === m)
    // Default: 120 retain di cui 41 da salvare, 20 uncertain; il riferimento: 0 retain, 200 uncertain, precisione assente.
    expect(of('senza_jev.retain')).toEqual({ metrica: 'senza_jev.retain', corsa: 120, riferimento: 0, differenza: 120, unita: 'unità' })
    expect(of('senza_jev.uncertain')).toMatchObject({ corsa: 20, riferimento: 200, differenza: -180 })
    expect(of('senza_jev.precisione')).toMatchObject({ riferimento: null, differenza: null, unita: 'punti' })
    expect(of('senza_jev.copertura')).toMatchObject({ corsa: 61.2, riferimento: 0, differenza: 61.2 })
    expect(of('latenze.gate.p50')).toMatchObject({ unita: 'ms', differenza: 0 })
    const md = w2.text(`${DIR}/rapporto.md`)
    expect(md).toContain('| retain | 120 | 0 | +120 |')
    expect(md).toContain('| uncertain | 20 | 200 | -180 |')
    expect(md).toContain('| copertura | 61,2% | 0,0% | +61,2 punti |')
    expect(md).toContain('| precisione | 34,2% | — | — |')
    // Jev spento: né vista con Jev né curva nel confronto.
    expect(c.some(x => x.metrica.startsWith('con_jev.') || x.metrica.startsWith('curva.'))).toBe(false)
    // Al contrario la metrica assente è nella corsa.
    expect(await w2.run(['rapporto', '/a', '--riferimento', DIR])).toBe(0)
    expect(w2.json<Riepilogo>('/a/riepilogo.json').confronto.find(x => x.metrica === 'senza_jev.precisione')).toMatchObject({ corsa: null, differenza: null })
  })

  test('riferimento ricalcolato alla soglia della corsa', async () => {
    const w = world({}, { dataset: async () => realDataset() })
    await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_jev_threshold=0.47'])
    expect(w.json<Riepilogo>(RIEPILOGO).metriche_riferimento.con_jev).toMatchObject({ precisione: 69.2, copertura: 52.2, falsi_retain: 16 })
  })

  test('copertura minima dal riferimento alla soglia di default, anche con un altro modello e --set 0.55', async () => {
    const w = world({}, { dataset: async () => realDataset() })
    await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_gate_model=gpt-altro', '--set', 'retain_jev_threshold=0.55'])
    const s = w.json<Riepilogo>(RIEPILOGO).scelta
    expect(s).toMatchObject({ copertura_minima: 47.1, soglia_riferimento: 0.49, soglia_config: 0.55, riferimento_modello: 'gpt-5.6-luna' })
    expect(w.text(`${DIR}/rapporto.md`)).toContain('Copertura minima: 47,1%, dal riferimento (modello del gate `gpt-5.6-luna`) alla soglia 0,49')
  })

  test('alla soglia scelta ogni colonna ha il riferimento alla stessa soglia e la differenza', async () => {
    // Gate sempre retain, Jev 0.9: soglia scelta 0 (stessa precisione fino a 0.9, poi la soglia più bassa).
    const w = world({ openai: () => gateReply('retain'), typesafe: () => jevReply(0.9) }, { dataset: async () => realDataset() })
    await w.run(['gate', DIR, '--giri', '1'])
    const r = w.json<Riepilogo>(RIEPILOGO)
    const s = r.scelta?.soglia
    expect(s).toBe(0)
    for (const p of ['tutto', 'selezione', 'controllo'] as const) {
      const rif = conJev(luna(), 0, p)
      const corsa = r.scelta?.parti?.[p]
      for (const k of ['precisione', 'falsi_retain'] as const) {
        const c = r.confronto.find(x => x.metrica === `scelta.${p}.${k}`)
        expect(c).toMatchObject({ corsa: corsa?.[k], riferimento: rif[k] })
        expect(c?.differenza).not.toBeNull()
      }
    }
    expect(w.text(`${DIR}/rapporto.md`)).toContain('### Soglia scelta: controllo')
  })

  test('riferimento con un modello diverso dal default: avviso in testa', async () => {
    const w = world()
    await w.run(['gate', '/a', '--giri', '1', '--set', 'retain_gate_model=gpt-altro'])
    expect(await w.run(['rapporto', '/a', '--riferimento', '/a'])).toBe(0)
    expect(w.json<Riepilogo>('/a/riepilogo.json').avvisi.join('\n')).toContain('il modello del gate del riferimento (gpt-altro) è diverso dal default del catalogo (gpt-5.6-luna)')
  })

  test('dataset del riferimento diverso: sha256 di una corsa, id dei giri di ICH-194', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const avvisi = w.json<Riepilogo>(RIEPILOGO).avvisi
    expect(avvisi).toContain('riferimento senza sha256 del dataset (righe di ICH-194): il confronto vale solo se gli id coincidono')
    expect(avvisi).toContain('dataset del riferimento diverso: il giro 3 del riferimento non ha gli stessi 200 id della corsa')
    const w2 = world({}, { dataset: async () => realDataset() })
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    await w2.run(['gate', '/b', '--giri', '1', '--riferimento', DIR])
    expect(w2.json<Riepilogo>('/b/riepilogo.json').avvisi).toContain('dataset del riferimento diverso da quello della corsa (sha256)')
    // Con i dati veri gli id dei giri di ICH-194 coincidono.
    const w3 = world({}, { dataset: async () => realDataset() })
    await w3.run(['gate', DIR, '--giri', '1'])
    expect(w3.json<Riepilogo>(RIEPILOGO).avvisi.some(a => a.startsWith('dataset del riferimento diverso'))).toBe(false)
  })

  test('versione di Jev diversa segnalata; versioni della mod diverse fra i lanci', async () => {
    const w = world({ typesafe: () => jevReply(0.9, { model: 'jev-2.0.0' }) }, { dataset: async () => realDataset() })
    await w.run(['gate', DIR, '--giri', '1'])
    const w2 = world({}, { dataset: async () => realDataset(), version: '0.2.0' })
    for (const [k, v] of w.data) w2.put(k, v)
    w2.mkdir(DIR)
    await w2.run(['gate', DIR, '--giri', '2'])
    const avvisi = w2.json<Riepilogo>(RIEPILOGO).avvisi
    expect(avvisi).toContain('versione di Jev diversa: corsa jev-2.0.0, jev-1.14.0, riferimento jev-1.14.0')
    expect(avvisi).toContain('versioni della mod diverse fra i lanci della corsa: 0.1.0, 0.2.0')
    expect(w2.text(`${DIR}/rapporto.md`)).toContain('versione della mod 0.1.0')
  })

  test('testa del rapporto: config senza segreti, dataset, giri, righe, token, riferimento', async () => {
    const w = world()
    await w.run(['gate', DIR, '--giri', '1'])
    const md = w.text(`${DIR}/rapporto.md`)
    for (const s of ['- Sottocomando: `gate`', '`retain_gate_model` = `"gpt-5.6-luna"`', '`retain_jev_threshold` = `0.49`', '`windows.jsonl` sha256 `', '- Giri: 1 (completi: 1); righe complete 200, mancanti 0', '- Token: OpenAI ingresso 20000, uscita 2000; TypeSafe ingresso', '- Riferimento: ICH-194'])
      expect(md).toContain(s)
    expect(md).not.toContain('api_key')
  })
})

describe('casi limite', () => {
  const v: Voce[] = [
    { id: 'a', etichetta: 'retain', meta: 'selezione' },
    { id: 'b', etichetta: 'skip', meta: 'controllo' },
  ]
  const riga = (giro: number, id: string, azione: 'retain' | 'skip', completa = true): Riga => ({
    giro, id, meta: null, etichetta: null, completa,
    gate: { esito: completa ? 'valida' : 'tecnico', errore: null, azione, motivo: azione, claims: 1, latenza_ms: 100 * giro, usage: null },
    jev: azione === 'retain' ? { esito: 'valida', errore: null, f1: 0.9, probs: null, latenza_ms: 5, model: 'm', usage: null } : null,
  })

  test('un giro con una riga mancante e un giro senza righe: metriche solo dai giri completi', () => {
    const righe = [riga(1, 'a', 'retain'), riga(1, 'b', 'skip'), riga(2, 'a', 'skip'), riga(2, 'b', 'retain', false)]
    const ins: Insieme = { finestre: v, giri: 3, jev: true, righe }
    expect(giriCompleti(ins).map(g => g.giro)).toEqual([1])
    const m = misura(ins, 0.49)
    expect(m.giri_completi).toEqual([1])
    expect(m.senza_jev).toMatchObject({ finestre: 2, precisione: 100, copertura: 100, retain: 1 })
    // Le latenze usano anche i giri incompleti, mai gli errori tecnici.
    expect(m.latenze.gate.n).toBe(3)
  })

  test("l'ultimo tentativo completo vale per la coppia (giro, id)", () => {
    const ins: Insieme = { finestre: v, giri: 1, jev: false, righe: [riga(1, 'a', 'retain'), riga(1, 'b', 'skip'), riga(1, 'a', 'skip')] }
    expect(misura(ins, 0.49).senza_jev.retain).toBe(0)
  })

  test('nessun giro completo: metriche di qualità assenti', () => {
    const m = misura({ finestre: v, giri: 2, jev: true, righe: [riga(1, 'a', 'retain')] }, 0.49)
    expect([m.senza_jev.precisione, m.senza_jev.retain, m.con_jev?.copertura, m.curva?.[0]?.tutto.precisione]).toEqual([null, null, null, null])
  })

  test('tutte le finestre skip: precisione assente, soglia scelta assente', async () => {
    const w = world({ openai: () => gateReply('skip') }, { dataset: async () => realDataset() })
    expect(await w.run(['gate', DIR, '--giri', '1'])).toBe(0)
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect([r.metriche.senza_jev.precisione, r.metriche.con_jev?.precisione, r.scelta?.soglia, r.scelta?.copertura_minima]).toEqual([null, null, null, 47.1])
    expect(w.text(`${DIR}/rapporto.md`)).toContain('- Soglia scelta: —')
  })

  test('Jev spento: solo la vista senza Jev; curva, vista con Jev e scelta assenti', async () => {
    const w = world()
    expect(await w.run(['gate', DIR, '--giri', '1', '--set', 'retain_jev_enabled=false'])).toBe(0)
    const r = w.json<Riepilogo>(RIEPILOGO)
    expect([r.metriche.con_jev, r.metriche.curva, r.scelta, r.metriche_riferimento.con_jev]).toEqual([null, null, null, null])
    const md = w.text(`${DIR}/rapporto.md`)
    expect(md).not.toContain('## Curva')
    expect(md).not.toContain('## Gate con Jev')
  })
})
