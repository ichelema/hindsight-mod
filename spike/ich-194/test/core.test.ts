// Confronto di core.ts con il legacy: vettori catturati da estrai-legacy.py e registrazioni di hs-golden.
import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import {
  ADDENDUM_HAIKU, ANCORA_REGOLA_3, GATE_SYSTEM_HAIKU, contenutoAnthropic, contenutoOpenAI, schemaPerAnthropic, corpoGateLuna, corpoJev, erroreSchema, f1,
  messaggioGate, pertinente, preparaFiltro, promptDelRecall, senzaRecinto, valutaFiltro, valutaFiltroHaiku, valutaGate,
  valutaGateHaiku, valutaJev,
  type Classificazione, type Probabilita,
} from '../core'
import { GATE_PROMPT, GATE_SCHEMA, JEV_THRESHOLD } from '../testi'

const RADICE = new URL('../../../', import.meta.url).pathname
const V = JSON.parse(readFileSync(new URL('./vettori-legacy.json', import.meta.url), 'utf8'))
const finestre = new Map<string, string>(
  readFileSync(`${RADICE}fixtures/jev2/windows.jsonl`, 'utf8').split('\n').filter(Boolean)
    .map(l => JSON.parse(l) as { id: string; content: string }).map(w => [w.id, w.content]),
)

describe('gate: richiesta a luna', () => {
  for (const v of V.gate.finestre) {
    test(`${v.id} (${v.caratteri_finestra} caratteri)`, () => {
      expect(corpoGateLuna(finestre.get(v.id)!)).toEqual(v.richiesta.body)
      // Anche l'ordine delle chiavi.
      expect(JSON.stringify(corpoGateLuna(finestre.get(v.id)!))).toBe(JSON.stringify(v.richiesta.body))
    })
  }
  test('la finestra oltre il budget perde la testa, non la coda', () => {
    const w = finestre.get('hf4fdab980cb212e')!
    expect(messaggioGate(w)).toContain(w.slice(-10000))
    expect(messaggioGate(w)).not.toContain(w.slice(0, 200))
  })
})

describe('gate: prompt di Haiku', () => {
  test("l'addendum segue la frase della regola 3, una volta sola", () => {
    expect(V.frase_regola_3.testo).toBe(ANCORA_REGOLA_3)
    expect(V.frase_regola_3.occorrenze_in_GATE_PROMPT).toBe(1)
    expect(GATE_SYSTEM_HAIKU.startsWith(GATE_PROMPT.replace(ANCORA_REGOLA_3, ANCORA_REGOLA_3 + ADDENDUM_HAIKU))).toBe(true)
  })
  test("l'addendum è quello di spec/spec.md §5.2", () => {
    expect(readFileSync(`${RADICE}spec/spec.md`, 'utf8')).toContain('`' + ADDENDUM_HAIKU + '`')
  })
})

describe('gate: validazione e verdetto come il legacy', () => {
  for (const c of V.gate_validazione.casi) {
    test(c.nome, () => {
      const e = c.nome === 'http_500' ? (() => { const r = contenutoOpenAI(500, ''); return 'errore' in r ? r : null })() : valutaGate(c.risposta_modello, c.candidati_finti?.length ?? 0)
      if (c.esito.error) {
        expect(e && ('errore' in e || (e.action === 'skip' && e.reason === 'gate_error' && e.error))).toBeTruthy()
        return
      }
      const { error, jev_score, jev_probs, ...atteso } = c.esito
      const { error: mio, ...resto } = e as ReturnType<typeof valutaGate>
      expect(mio).toBeNull()
      expect(resto).toEqual(atteso)
    })
  }
})

describe('schema scritto nel prompt di Haiku', () => {
  const valido: string = V.gate_validazione.casi.find((c: { nome: string }) => c.nome === 'retain_valido').risposta_modello
  const con = (f: (o: Record<string, unknown>) => void) => {
    const o = JSON.parse(valido) as Record<string, unknown>
    f(o)
    return JSON.stringify(o)
  }
  const respinta = (testo: string) => expect(valutaGateHaiku(testo)).toMatchObject({ action: 'skip', reason: 'gate_error' })

  test('la risposta valida passa schema e regole', () => {
    expect(erroreSchema(JSON.parse(valido), GATE_SCHEMA)).toBeNull()
    expect(valutaGateHaiku(valido).error).toBeNull()
  })
  test('maxItems: 5 claims passano, 6 no', () => {
    expect(valutaGateHaiku(con(o => (o.durable_claims = Array(5).fill('x')))).error).toBeNull()
    respinta(con(o => (o.durable_claims = Array(6).fill('x'))))
  })
  test('chiave in più, campo mancante, indice non intero, valore fuori enum', () => {
    respinta(con(o => (o.extra = 1)))
    respinta(con(o => (o.constructor = 'campo in più con il nome di una proprietà del prototipo')))
    respinta(con(o => delete o.contradicted)) // il legacy lo accetterebbe; lo schema di Haiku lo vuole
    respinta(con(o => (o.covered_by = [1.5])))
    respinta(con(o => (o.action = 'maybe')))
  })
  test('filtro: lo schema vale anche lì', () => {
    const q01 = V.filtro.casi[0] as { risposta_finta: string }
    expect(valutaFiltroHaiku(q01.risposta_finta, [0, 1, 2])).toBeInstanceOf(Map)
    const extra = JSON.parse(q01.risposta_finta) as { classifications: Record<string, unknown>[] }
    extra.classifications[0]!.nota = 'x'
    expect(valutaFiltroHaiku(JSON.stringify(extra), [0, 1, 2])).toMatchObject({ errore: expect.stringContaining('schema') })
    const proto = JSON.parse(q01.risposta_finta) as Record<string, unknown>
    proto.toString = 'x'
    expect(valutaFiltroHaiku(JSON.stringify(proto), [0, 1, 2])).toMatchObject({ errore: expect.stringContaining('schema') })
  })
})

describe('variante Haiku via API', () => {
  test('lo schema inviato perde maxItems e tiene il resto', () => {
    const inviato = JSON.stringify(schemaPerAnthropic(GATE_SCHEMA))
    expect(inviato).not.toContain('maxItems')
    expect(inviato).toBe(JSON.stringify(GATE_SCHEMA).replace(',"maxItems":5', ''))
  })
  test('risposta: blocco text, rifiuto, errore HTTP', () => {
    const ok = { stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: '{"a":1}' }], usage: { output_tokens: 7 } }
    expect(contenutoAnthropic(200, JSON.stringify(ok))).toEqual({ contenuto: '{"a":1}', out: 7 })
    expect(contenutoAnthropic(200, JSON.stringify({ ...ok, stop_reason: 'refusal' }))).toEqual({ errore: 'rifiuto' })
    expect(contenutoAnthropic(529, '')).toEqual({ errore: 'http_529' })
  })
})

describe('contenuto della risposta OpenAI', () => {
  test('choices[0].message.content', () => {
    expect(contenutoOpenAI(200, JSON.stringify({ choices: [{ message: { content: '{"a":1}' } }] }))).toEqual({ contenuto: '{"a":1}' })
    expect(contenutoOpenAI(429, 'x')).toEqual({ errore: 'http_429' })
    expect(contenutoOpenAI(200, '{"choices":[{"message":{"content":null}}]}')).toEqual({ errore: 'risposta_senza_contenuto' })
  })
  test('recinto di Haiku', () => {
    expect(senzaRecinto('```json\n{"a":1}\n```')).toEqual({ testo: '{"a":1}', recinto: true })
    expect(senzaRecinto('{"a":1}')).toEqual({ testo: '{"a":1}', recinto: false })
    expect(senzaRecinto('ecco: ```json\n{}\n```').recinto).toBe(false)
  })
})

describe('Jev come il legacy', () => {
  for (const v of V.jev.richieste) {
    test(`richiesta ${v.id}: finestra intera, stesso corpo`, () => {
      expect(JSON.stringify(corpoJev(finestre.get(v.id)!))).toBe(JSON.stringify(v.richiesta.body))
    })
  }
  const speciali: Record<string, [number, string]> = {
    non_json: [200, 'non json'],
    http_500: [500, ''],
  }
  for (const c of V.jev.casi.filter((c: { jev_chiamato: boolean; nome: string }) => c.jev_chiamato && c.nome !== 'chiave_typesafe_assente')) {
    test(c.nome, () => {
      const [status, text] = speciali[c.nome] ?? [200, JSON.stringify(c.risposta_jev)]
      const r = valutaJev(status, text)
      if (c.esito.error) return expect('errore' in r).toBe(true)
      if ('errore' in r) throw new Error(r.errore)
      expect(r.f1).toBe(c.esito.jev_score)
      expect(r.f1 < JEV_THRESHOLD ? 'jev_rejected' : c.esito.reason).toBe(c.esito.reason)
    })
  }
  test('F1 dei vettori della finestra', () => {
    const p = V.gate.finestre[0].risposta_finta_jev as Probabilita
    expect(f1(p)).toBe(0.9 * (1 - 0.1) * (1 - 0.1))
  })
})

type CasoFiltro = {
  nome: string
  prompt?: string
  risultati: unknown[]
  richiesta: { body: { messages: { role: string; content: string }[] } } | null
  risposta_finta: string | null
  esito: { automatic: { id: string; route: string }[]; optional: { id: string }[]; discarded: { id: string }[] }
  esito_hook: { iniettate: string[]; domanda_di_consenso: string[]; cadute: string[] }
}
// Senza chiamata al filtro (tutti bypass) il prompt non conta.
const promptDa = (c: CasoFiltro) =>
  c.prompt ??
  (c.richiesta ? /^## Prompt corrente\n([\s\S]*?)\n\n## Memorie da classificare/.exec(c.richiesta.body.messages[1]!.content)![1]! : 'qualsiasi')

describe('filtro come il legacy', () => {
  for (const c of V.filtro.casi as CasoFiltro[]) {
    test(c.nome, () => {
      const f = preparaFiltro(promptDa(c), c.risultati)
      expect(f.corpo).toEqual(c.richiesta?.body ?? null)
      const v = c.risposta_finta === null || c.nome.startsWith('http_500') ? (c.risposta_finta === null ? new Map<number, Classificazione>() : { errore: 'http_500' }) : valutaFiltro(c.risposta_finta, f.candidati)
      const id = (i: number) => f.validi[i]!.id!
      if (!(v instanceof Map)) {
        expect(c.esito.automatic.every(a => a.route === 'fail_open')).toBe(true)
        expect(c.esito.automatic.map(a => a.id)).toEqual(f.validi.map(r => r.id!))
        return
      }
      const per = (k: string) => f.candidati.filter(i => v.get(i)?.confidence === k).map(id)
      expect(c.esito.automatic.map(a => a.id)).toEqual([...f.bypass.map(id), ...per('high')])
      expect(c.esito.optional.map(a => a.id)).toEqual(per('medium'))
      expect(c.esito.discarded.map(a => a.id)).toEqual(per('low'))
    })
  }
})

describe('registrazioni gold: stessa richiesta al filtro', () => {
  for (const r of V.registrazioni as { id: string; file: string }[]) {
    test(r.id, () => {
      const rec = JSON.parse(readFileSync(`${RADICE}fixtures/hs-golden/hindsight-recall/${r.file}`, 'utf8'))
      const f = preparaFiltro(promptDelRecall(rec.stdin.prompt), rec.http[0].response_body.results)
      expect(f.corpo).toEqual(rec.http[1].request_body)
    })
  }
})

describe('pertinenza delle domande gold', () => {
  for (const c of V.pertinenza.casi as { testo: string | null; pattern: string[]; min_hits?: number; pertinente: boolean }[]) {
    test(`${JSON.stringify(c.pattern)} min_hits=${c.min_hits} su ${JSON.stringify(c.testo)?.slice(0, 40)}`, () => {
      expect(pertinente(c.testo, c.pattern, c.min_hits ?? 1)).toBe(c.pertinente)
    })
  }
})
