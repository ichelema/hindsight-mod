import { describe, expect, test } from 'bun:test'
import {
  conJev, dividi, instrada, mediana, metricheFiltro, metricheGate, percentile, scegliSoglia,
  type Azione, type Candidato, type Etichetta, type RigaGate,
} from '../analisi'

const riga = (id: string, verdetto: RigaGate['verdetto'], extra: Partial<RigaGate> = {}): RigaGate => ({
  id, verdetto, motivo: verdetto, latenza_ms: 1000, ...extra,
})

describe('percentile e mediana', () => {
  test('rango più vicino come la baseline', () => {
    const xs = [10, 1, 9, 2, 8, 3, 7, 4, 6, 5]
    expect(percentile(xs, 50)).toBe(5)
    expect(percentile(xs, 95)).toBe(10)
    expect(percentile([], 50)).toBeNull()
    expect(mediana([3, null, 1, 2])).toBe(2)
  })
})

describe('dividi', () => {
  const etichette: Etichetta[] = [
    ...Array.from({ length: 67 }, (_, i) => ({ id: `r${i}`, expected_action: 'retain' as const })),
    ...Array.from({ length: 133 }, (_, i) => ({ id: `s${i}`, expected_action: 'skip' as const })),
  ]
  const { selezione, controllo } = dividi(etichette)
  const classe = new Map(etichette.map(e => [e.id, e.expected_action]))
  const conta = (ids: string[], c: Azione) => ids.filter(id => classe.get(id) === c).length

  test('due metà da 100, bilanciate tra retain e skip', () => {
    expect([selezione.length, controllo.length]).toEqual([100, 100])
    expect([conta(selezione, 'retain'), conta(selezione, 'skip')]).toEqual([34, 66])
    expect([conta(controllo, 'retain'), conta(controllo, 'skip')]).toEqual([33, 67])
    expect(new Set([...selezione, ...controllo]).size).toBe(200)
  })

  test("stabile: non dipende dall'ordine dell'input", () => {
    expect(dividi([...etichette].reverse())).toEqual({ selezione, controllo })
  })
})

describe('conJev', () => {
  const regola = { soglia: 0.47, timeout_ms: 5000 }
  const conF1 = (f1: number, latenza_ms = 800) => riga('a', 'retain', { jev: { f1, latenza_ms } })

  test('solo sui retain', () => {
    const u = riga('a', 'uncertain')
    expect(conJev(u, regola)).toBe(u)
  })
  test('sopra o uguale alla soglia resta retain, sotto diventa jev_rejected', () => {
    expect(conJev(conF1(0.5), regola).verdetto).toBe('retain')
    expect(conJev(conF1(0.47), regola).verdetto).toBe('retain')
    expect(conJev(conF1(0.46), regola)).toMatchObject({ verdetto: 'skip', motivo: 'jev_rejected' })
  })
  test('errore, timeout o Jev assente → gate_error', () => {
    expect(conJev(riga('a', 'retain', { jev: { latenza_ms: 10, errore: 'http_500' } }), regola)).toMatchObject({ verdetto: 'skip', motivo: 'gate_error', errore: 'http_500' })
    expect(conJev(conF1(0.9, 5001), regola)).toMatchObject({ verdetto: 'skip', motivo: 'gate_error', errore: 'jev_timeout' })
    expect(conJev(riga('a', 'retain'), regola)).toMatchObject({ verdetto: 'skip', motivo: 'gate_error', errore: 'jev_assente' })
  })
})

describe('metricheGate', () => {
  const attese = new Map<string, Azione>([['a', 'retain'], ['b', 'skip'], ['c', 'retain'], ['d', 'skip'], ['e', 'retain']])
  const righe = [
    riga('a', 'retain', { latenza_ms: 100 }),
    riga('b', 'retain', { latenza_ms: 200 }),
    riga('c', 'uncertain', { latenza_ms: 300 }),
    riga('d', 'skip', { motivo: 'gate_error', errore: 'non_valida', non_valida: true, latenza_ms: 400 }),
    riga('e', 'skip', { motivo: 'gate_error', errore: 'timeout', latenza_ms: 20500 }),
  ]
  test('precisione, copertura, uncertain, non valide ed errori', () => {
    expect(metricheGate(righe, attese)).toEqual({
      finestre: 5, precisione: 50, copertura: 33.3, tp: 1, retain: 2, falsi_retain: 1, uncertain: 1,
      non_valide: 1, errori: 1, jev_respinte: 0, p50_ms: 300, p95_ms: 20500,
    })
  })
  test('nessun retain: precisione nulla', () => {
    expect(metricheGate([riga('b', 'skip')], attese).precisione).toBeNull()
  })
})

describe('scegliSoglia', () => {
  // Tutte retain per il gate; due da salvare (f1 0.9 e 0.6) e due da scartare (0.7 e 0.3).
  const attese = new Map<string, Azione>([['p', 'retain'], ['q', 'retain'], ['x', 'skip'], ['y', 'skip']])
  const f1 = { p: 0.9, q: 0.6, x: 0.7, y: 0.3 }
  const giro = Object.entries(f1).map(([id, v]) => riga(id, 'retain', { jev: { f1: v, latenza_ms: 500 } }))
  const ids = new Set(Object.keys(f1))

  test('copertura minima 100: la soglia più bassa che toglie solo y', () => {
    const s = scegliSoglia([giro, giro, giro], ids, attese, 1, 5000)
    expect(s.soglia).toBe(0.31)
    expect(s.curva.find(p => p.soglia === 0.31)).toEqual({ soglia: 0.31, precisione: 66.7, copertura: 100, retain: 3 })
  })
  test('copertura minima 50: precisione 100 con la sola p', () => {
    expect(scegliSoglia([giro], ids, attese, 0.5, 5000).soglia).toBe(0.71)
  })
  test('copertura minima irraggiungibile: nessuna soglia', () => {
    expect(scegliSoglia([giro], new Set(['x', 'y']), attese, 0.1, 5000).soglia).toBeNull()
  })
  test('sceglie sul rapporto esatto, non sul valore arrotondato', () => {
    // A 0.1: 29/36 = 80,56%, copertura 100%. A 0.2: 25/31 = 80,65%, copertura 86%. Arrotondate sono
    // entrambe 80,6%: con gli arrotondamenti vincerebbe 0.1 per la copertura più alta.
    const att = new Map<string, Azione>()
    const g: RigaGate[] = []
    const aggiungi = (pref: string, n: number, attesa: Azione, f1: number) => {
      for (let i = 0; i < n; i++) {
        att.set(`${pref}${i}`, attesa)
        g.push(riga(`${pref}${i}`, 'retain', { jev: { f1, latenza_ms: 1 } }))
      }
    }
    aggiungi('a', 25, 'retain', 0.5)
    aggiungi('b', 4, 'retain', 0.15)
    aggiungi('c', 6, 'skip', 0.5)
    aggiungi('d', 1, 'skip', 0.15)
    const s = scegliSoglia([g], new Set(att.keys()), att, 0.5, 5000, [0.1, 0.2])
    expect(s.curva.map(p => p.precisione)).toEqual([80.6, 80.6])
    expect(s.soglia).toBe(0.2)
  })
  test('mediana dei giri', () => {
    // Nel secondo giro p diventa uncertain: la copertura mediana resta 100 solo se 2 giri su 3 la salvano.
    const giro2 = giro.map(r => (r.id === 'p' ? riga('p', 'uncertain') : r))
    const s = scegliSoglia([giro, giro2, giro], ids, attese, 1, 5000)
    expect(s.soglia).toBe(0.31)
  })
})

describe('filtro', () => {
  const c = (id: string, extra: Partial<Candidato>): Candidato => ({ id, pertinente: false, bypass: false, ...extra })

  test('bypass e high entrano, i medium cadono senza domanda', () => {
    const e = instrada([c('a', { bypass: true, pertinente: true }), c('b', { classe: 'medium', pertinente: true }), c('d', { classe: 'low' })], false)
    expect(e.iniettate.map(x => x.id)).toEqual(['a'])
    expect(e.proposte).toEqual([])
    expect(e.cadute.map(x => x.id)).toEqual(['b', 'd'])
  })
  test('solo medium: domanda di consenso', () => {
    const e = instrada([c('b', { classe: 'medium' }), c('d', { classe: 'low', pertinente: true })], false)
    expect(e.proposte.map(x => x.id)).toEqual(['b'])
    expect(e.cadute.map(x => x.id)).toEqual(['d'])
  })
  test('filtro fallito: entra tutto', () => {
    expect(instrada([c('a', { classe: 'low' }), c('b', {})], true).iniettate.length).toBe(2)
  })
  test('metriche', () => {
    const m = metricheFiltro([
      { candidati: [c('a', { classe: 'high', pertinente: true }), c('b', { classe: 'low', pertinente: true })], fallito: false },
      { candidati: [c('d', { classe: 'medium', pertinente: true }), c('e', { classe: 'medium' })], fallito: false },
      { candidati: [c('f', { classe: 'low' })], fallito: true },
    ])
    expect(m).toEqual({
      domande: 3, iniettate: 2, iniettate_pertinenti: 1, pertinenti_perse: 1, domande_di_consenso: 1,
      medium_proposte: 2, proposte_pertinenti: 1, domande_senza_pertinenti_iniettate: 2, fail_open: 1,
    })
  })
})
