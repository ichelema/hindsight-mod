import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { cp } from '../../src/core/knowledge-page'
import { retainWindow, type WindowConfig } from '../../src/core/retain-window'
import type { SessionRow } from '../../src/ports/ports'

// Spec retain §4 e «Decisioni sui test», finestra: i 26 casi del vettore `finestra`, il token vicino al taglio di
// testa_coda, le tool call fuori forma e il tetto del contenuto.

type Esito = {
  skip: string | null
  turns?: [string, string][]
  outcomes?: string[]
  files_modified?: string[]
  bash_cmds?: string[]
  content?: string
  punti_di_codice?: number
}
type Caso = { nome: string; config: WindowConfig; righe: SessionRow[]; esito: Esito; esito_mod?: Esito }

const FILE = new URL('../../../fixtures/retain/vettori-legacy.json', import.meta.url)
const CASI: Caso[] = JSON.parse(readFileSync(FILE, 'utf8')).finestra.casi
const DEFAULTS: WindowConfig = {
  retain_every_n_turns: 3,
  retain_overlap_turns: 1,
  retain_window_max_chars: 10000,
  retain_tool_calls: false,
  retain_max_files: 15,
  retain_max_cmds: 10,
}

// ADR 0031: la mod non ha esiti. Dove il legacy li ha, il valore atteso è il suo esito senza outcomes e senza la sezione
// in testa al contenuto, dalla riga «## Command outcomes» alla riga vuota prima di «## Conversation» compresa.
const OUTCOMES = /^## Command outcomes\n[\s\S]*?\n\n(?=## Conversation)/
function withoutOutcomes(e: Esito): Esito {
  if (!e.outcomes?.length || e.content === undefined) return e
  const content = e.content.replace(OUTCOMES, '')
  return { ...e, outcomes: [], content, punti_di_codice: cp(content).length }
}

const SENZA_ESITI = [
  'esiti_comandi',
  'esiti_tetto_2000',
  'assistant_testo_e_tool_stessa_voce',
  'comando_con_segreto',
  'lista_troncata',
  'sezioni_e_budget_800',
  'sezioni_e_budget_1500',
  'sezioni_e_budget_3000',
]

test('il vettore ha 26 casi, 8 con esiti', () => {
  expect(CASI).toHaveLength(26)
  expect(CASI.filter(c => c.esito.outcomes?.length).map(c => c.nome).sort()).toEqual([...SENZA_ESITI].sort())
})

describe('vettore finestra', () => {
  for (const caso of CASI) {
    test(caso.nome, () => {
      const atteso = withoutOutcomes(caso.esito_mod ?? caso.esito)
      const w = retainWindow(caso.righe, caso.config)
      if (atteso.skip) {
        expect(w).toEqual({ skip: atteso.skip as 'no_content' })
        return
      }
      if (w.skip) throw new Error(`skip inatteso: ${w.skip}`)
      expect(w.content).toBe(atteso.content ?? '')
      expect(w.turns).toEqual(atteso.turns ?? [])
      expect(w.files).toEqual(atteso.files_modified ?? [])
      expect(w.cmds).toEqual(atteso.bash_cmds ?? [])
      expect(cp(w.content).length).toBe(atteso.punti_di_codice ?? -1)
    })
  }
})

describe('token vicino al taglio di testa_coda', () => {
  // Con B = 300 il budget è 270 (300 meno l'intestazione). Un user corto («[user] q\n», costo 10) e un assistant lungo:
  // l'assistant ha costo 260, quindi testa_coda(riga, 259) tiene i primi 101 code point e gli ultimi 153 della riga
  // redatta. Le posizioni sotto mettono il token in chiaro a cavallo del taglio.
  const B = 300
  const HEAD = 101
  const TAIL = 153
  const TOKEN = `ghp_${'A1b2C3d4E5f6G7h8J9k0'}${'LmNoPqRsTuVwXyZ9'}`
  const PREFIX = '[assistant] '
  const pieces = Array.from({ length: TOKEN.length - 5 }, (_, i) => TOKEN.slice(i, i + 6))
  const cfg = { ...DEFAULTS, retain_window_max_chars: B }
  const LEN = 1000
  // Testo con il token che comincia al code point `at` della riga e finisce a `fromEnd` code point dalla fine della riga
  // (che chiude con «\n»).
  const window = (at: number) => {
    const before = 'x'.repeat(at - PREFIX.length - 1)
    const after = 'y'.repeat(LEN - before.length - TOKEN.length - 2)
    const rows: SessionRow[] = [
      { role: 'user', text: 'q', toolUses: [] },
      { role: 'assistant', text: `${before} ${TOKEN} ${after}`, toolUses: [] },
    ]
    const w = retainWindow(rows, cfg)
    if (w.skip) throw new Error(w.skip)
    return w.content
  }
  const leaks = (content: string) => pieces.filter(p => content.includes(p))

  test('il taglio della testa e della coda sono dove dice il commento', () => {
    const c = window(500)
    const line = c.slice(c.indexOf(PREFIX))
    expect(cp(line.slice(0, line.indexOf('\n[…]\n'))).length).toBe(HEAD)
    expect(cp(line.slice(line.indexOf('\n[…]\n') + 5)).length).toBe(TAIL - 1) // il «\n» finale cade con lo strip
  })

  test('token a cavallo del taglio della testa: redatto e il segnaposto resta', () => {
    for (let at = HEAD - TOKEN.length + 1; at <= HEAD - 10; at++) {
      const c = window(at)
      expect(leaks(c)).toEqual([])
      expect(c).toContain('[REDACTED]')
    }
  })

  test('token a cavallo del taglio della coda: redatto e il segnaposto resta', () => {
    // Nella riga redatta il segnaposto finisce dove finiva il token: i caratteri dopo non cambiano.
    for (let fromEnd = TAIL - TOKEN.length + 1; fromEnd <= TAIL - 10; fromEnd++) {
      const at = PREFIX.length + LEN + 1 - fromEnd - TOKEN.length
      const c = window(at)
      expect(leaks(c)).toEqual([])
      expect(c).toContain('[REDACTED]')
    }
  })

  test('nessuna posizione lascia un pezzo del token in chiaro', () => {
    for (let at = PREFIX.length + 1; at <= PREFIX.length + LEN - TOKEN.length - 1; at++) expect(leaks(window(at))).toEqual([])
  })
})

test('tool call fuori forma: niente file né comandi', () => {
  const uses = [
    { tool: 'Edit', input: 'file_path' },
    { tool: 'Write', input: null },
    { tool: 'MultiEdit', input: ['/repo/a.py'] },
    { tool: 'Edit', input: { file_path: 42 } },
    { tool: 'Write', input: { file_path: '' } },
    { tool: 'Edit', input: {} },
    { tool: 'Bash', input: 'git status' },
    { tool: 'Bash', input: { command: ['git status'] } },
    { tool: 'Bash', input: { command: null } },
    { tool: 'Bash', input: {} },
  ]
  const rows: SessionRow[] = [
    { role: 'user', text: 'fai', toolUses: [] },
    { role: 'assistant', text: '', toolUses: uses },
    { role: 'assistant', text: 'Fatto.', toolUses: [] },
  ]
  expect(retainWindow(rows, { ...DEFAULTS, retain_tool_calls: true })).toEqual({
    content: '## Conversation (recent turns)\n[user] fai\n\n[assistant] Fatto.',
    turns: [['user', 'fai'], ['assistant', 'Fatto.']],
    files: [],
    cmds: [],
  })
})

test('il contenuto non supera mai retain_window_max_chars', () => {
  // Generatore deterministico: turni di lunghezze diverse, con file e comandi, per molti budget.
  let seed = 7
  const rnd = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31
    return seed % n
  }
  let checked = 0
  for (let round = 0; round < 300; round++) {
    const rows: SessionRow[] = []
    for (let t = 0, turns = 1 + rnd(6); t < turns; t++) {
      rows.push({ role: 'user', text: `domanda ${'u'.repeat(rnd(400))}🙂`, toolUses: [] })
      rows.push({ role: 'assistant', text: '', toolUses: [{ tool: 'Edit', input: { file_path: `/repo/f${rnd(50)}.ts` } }] })
      rows.push({ role: 'assistant', text: '', toolUses: [{ tool: 'Bash', input: { command: `git log -n ${rnd(50)}` } }] })
      rows.push({ role: 'assistant', text: `risposta ${'a'.repeat(rnd(600))}`, toolUses: [] })
    }
    for (const max of [30, 31, 32, 33, 40, 64, 100, 150, 257, 500, 1000, 3000]) {
      const w = retainWindow(rows, { ...DEFAULTS, retain_tool_calls: true, retain_window_max_chars: max })
      if (w.skip) throw new Error(w.skip)
      expect(cp(w.content).length).toBeLessThanOrEqual(max)
      checked++
    }
  }
  expect(checked).toBe(3600)
})
