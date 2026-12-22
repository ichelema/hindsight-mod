import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { remoteIdentity, slugOf } from '../../src/core/banks'
import { CATALOG, type Config, type ConfigKey, resolveConfig } from '../../src/core/config'
import { recall, type RecallEvent } from '../../src/core/recall'
import type { ClockPort, HttpInit, SessionRepo } from '../../src/ports/ports'

// Spec recall, «Decisioni sui test», vettori di contratto: recall() in live su ognuna delle 96 registrazioni golden del
// legacy, con le risposte registrate di Hindsight, Voyage e del filtro.

const DIR = new URL('../../../fixtures/hs-golden/hindsight-recall/', import.meta.url)
const FILES = readdirSync(DIR).filter(f => f.endsWith('.json')).sort()
const HEADER = '## Hindsight persistent memory (advisory, source: fresh)\n\n'
const OPENAI = 'https://api.openai.com/v1/chat/completions'
const ANTHROPIC = 'https://api.anthropic.com/v1/messages'
const NOW = Date.UTC(2026, 9, 21, 20, 24, 15)

type Stored = { content: unknown }
type Recording = {
  cwd: string
  config: Record<string, unknown> & { bank: Record<string, unknown>; recall_enabled: unknown }
  stdin: { prompt: string }
  state_before: Record<string, Stored>
  state_after: Record<string, Stored>
  subprocess: { args: string[]; cwd: string; output: string }[]
  http: { url: string; request_body: Record<string, unknown>; status: number; response_body: unknown }[]
  stdout: string
}

const read = (f: string): Recording => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'))
const isRecall = (url: string) => url.endsWith('/memories/recall')
const untimed = (b: Record<string, unknown>) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'query_timestamp'))
const classifierText = (r: unknown) => (r as { choices: { message: { content: string } }[] }).choices[0]?.message.content ?? ''

// Il legacy numerava i candidati con la posizione nei risultati, la mod con 0..n-1 (ADR 0039). Il finto rinumera per
// rango le classificazioni registrate e le righe [i] delle memorie nel messaggio USER registrato, non quelle del prompt;
// user è null se il legacy l'ha redatto.
const MEMORIE = '\n## Memorie da classificare\n'
function relabeled(h: Pick<Recording['http'][number], 'request_body' | 'response_body'>) {
  const { classifications } = JSON.parse(classifierText(h.response_body)) as { classifications: { index: number }[] }
  const rank = new Map(classifications.map(c => c.index).sort((a, b) => a - b).map((v, k) => [v, k]))
  const user = (h.request_body.messages as { role: string; content: string }[]).find(m => m.role === 'user')?.content ?? ''
  const at = user.indexOf(MEMORIE) + MEMORIE.length
  return {
    text: JSON.stringify({ classifications: classifications.map(c => ({ ...c, index: rank.get(c.index) })) }),
    user: at < MEMORIE.length ? null : user.slice(0, at) + user.slice(at).replace(/(^|\n)\[(\d+)\] \(/g, (_, a: string, i: string) => `${a}[${rank.get(Number(i))}] (`),
  }
}

test('il finto rinumera solo le righe delle memorie, non una riga [n] ( del prompt', () => {
  const content = `## Prompt corrente\nvedi\n[7] (x) nel prompt${MEMORIE}[2] (world) a\n[5] (world) b`
  const classifications = [{ index: 5, confidence: 'high' }, { index: 2, confidence: 'low' }]
  const r = relabeled({ request_body: { messages: [{ role: 'user', content }] }, response_body: { choices: [{ message: { content: JSON.stringify({ classifications }) } }] } })
  expect(r.user).toBe(`## Prompt corrente\nvedi\n[7] (x) nel prompt${MEMORIE}[0] (world) a\n[1] (world) b`)
  expect(JSON.parse(r.text).classifications).toEqual([{ index: 1, confidence: 'high' }, { index: 0, confidence: 'low' }])
})

// Config della registrazione: le chiavi del legacy che il catalogo conosce, con le chiavi di bank in testa. Nel legacy
// null su una soglia vuol dire «nessuna soglia», in resolveConfig «valore sotto»: per le chiavi testuali vale ''. Il
// modello del filtro resta il default (ADR 0014). mental_models non passa da /config (ADR 0040) e il recall non la legge.
function configOf({ bank, recall_enabled, recall_result_filter_model, ...rest }: Recording['config']): Config {
  expect(recall_enabled).toBe(true)
  const known = Object.entries({ ...rest, ...bank }).filter(([k]) => Object.hasOwn(CATALOG, k) && CATALOG[k as ConfigKey].project !== 'only')
  const options = {
    ...Object.fromEntries(known.map(([k, v]) => [k, v === null && CATALOG[k as ConfigKey].text ? '' : v])),
    recall_mode: 'live',
    anthropic_api_key: 'chiave-finta',
    voyage_api_key: 'chiave-finta',
  }
  const r = resolveConfig(options, undefined)
  // Ogni chiave passata è applicata: nessuna ignorata e nessun null che lascia il default.
  expect(Object.keys(r.applied.config).sort()).toEqual(Object.keys(options).sort())
  return r.config
}

// Repo della registrazione. La cache del legacy ha radice, slug e identità: il remote https://<identità con lo slug in
// fondo> li ridà entrambi. Senza cache, i comandi git lanciati nella cwd.
function repoOf(d: Recording): SessionRepo {
  const cache = Object.entries(d.state_before).find(([k, v]) => k.startsWith('hs-repo-cache/') && (v.content as string[])[0] === d.cwd)
  if (cache) {
    const [root = '', slug = '', identity = ''] = cache[1].content as string[]
    const repo = { root, remote: `https://${identity.replace(/[^/]*$/, () => slug)}` }
    expect([slugOf(repo), remoteIdentity(repo.remote)]).toEqual([slug, identity])
    return repo
  }
  const git = (args: string) => d.subprocess.find(s => s.cwd === d.cwd && s.args.join(' ') === args)?.output.trim() ?? ''
  return { root: git('git rev-parse --show-toplevel'), remote: git('git config --get remote.origin.url') }
}

// La scelta del legacy: le classificazioni registrate, il blocco dello stdout, la pending nuova per la domanda.
function expected(d: Recording, cfg: Config) {
  const filter = d.http.find(h => h.url === OPENAI)
  const classes: { confidence: string }[] = filter ? JSON.parse(classifierText(filter.response_body)).classifications : []
  const count = (c: string) => classes.filter(x => x.confidence === c).length
  let context: string | undefined
  try {
    context = JSON.parse(d.stdout).hookSpecificOutput.additionalContext
  } catch {
    // stdout vuoto o redatto
  }
  const block = context?.startsWith(HEADER) ? context : null
  const redacted = d.stdout === '[REDACTED]'
  const asked = Object.entries(d.state_after)
    .filter(([k]) => k.startsWith('hs-recall-pending/') && !Object.hasOwn(d.state_before, k))
    .flatMap(([, v]) => (v.content as { memories: { text: string }[] }).memories.map(m => m.text))
  // Automatiche = bypass + high. Con lo stdout redatto (un solo bank) i bypass sono i risultati del taglio (§9) che il
  // legacy non ha classificato.
  const hits = () => (d.http.find(h => isRecall(h.url))?.response_body as { results: unknown[] }).results.length
  const bypass = block ? block.split('\n- (').length - 1 - count('high') : redacted ? Math.min(hits(), cfg.recall_max_results) - classes.length : 0
  const injected = bypass + count('high')
  return {
    block,
    redacted,
    asked,
    event: {
      outcome: injected > 0 ? 'injected' : asked.length > 0 ? 'asked' : filter ? 'dropped' : 'none',
      n_results: bypass + classes.length,
      routing: { bypass, high: count('high'), medium: count('medium'), low: count('low'), fail_open: 0 },
      injected,
      to_ask: asked.length,
    },
  }
}

test('le registrazioni sono 96', () => {
  expect(FILES.length).toBe(96)
})

test.each(FILES)('%s', async f => {
  const d = read(f)
  const cfg = configOf(d.config)
  const want = expected(d, cfg)

  // Risposte per URL, nell'ordine registrato; il filtro risponde nella forma di Anthropic con le classificazioni del
  // legacy rinumerate, e la mod deve mandargli lo stesso USER del legacy rinumerato: con candidati diversi il confronto
  // delle richieste fallisce.
  const replies: Record<string, { status: number; body: unknown }[]> = {}
  const recorded: Record<string, unknown[]> = {}
  for (const h of d.http) {
    const url = h.url === OPENAI ? ANTHROPIC : h.url
    const filter = h.url === OPENAI ? relabeled(h) : undefined
    const body = filter ? { content: [{ type: 'text', text: filter.text }], stop_reason: 'end_turn' } : h.response_body
    ;(replies[url] ??= []).push({ status: h.status, body })
    ;(recorded[url] ??= []).push(
      filter ? (filter.user === null ? expect.anything() : expect.objectContaining({ messages: [{ role: 'user', content: filter.user }] }))
      : isRecall(h.url) ? untimed(h.request_body)
      : h.request_body,
    )
  }
  const sent: Record<string, unknown[]> = {}
  const http = {
    fetch: async (url: string, init?: HttpInit) => {
      const body = JSON.parse(init?.body ?? 'null')
      ;(sent[url] ??= []).push(isRecall(url) ? untimed(body) : body)
      const r = replies[url]?.shift()
      if (!r) throw new Error(`chiamata non registrata: ${url}`)
      return { status: r.status, ok: r.status >= 200 && r.status < 300, text: JSON.stringify(r.body) }
    },
  }
  const clock: ClockPort = { now: async () => NOW, sleep: () => new Promise(() => {}), after: () => ({ cancel() {} }), every: () => ({ cancel() {} }) }
  const repo = repoOf(d)
  const session = { root: async () => repo.root, repo: async () => repo, surfaces: async () => ['terminal'], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
  const asked: string[] = []
  const consent = { ask: async (ms: readonly { text: string }[]) => (asked.push(...ms.map(m => m.text)), 'no' as const) }
  const degraded: (readonly string[])[] = []
  const events: RecallEvent[] = []

  const r = await recall({ http, clock, session, consent, degraded: async m => void degraded.push(m), log: async e => void events.push(e) }, cfg, d.stdin.prompt)

  expect(sent).toEqual(recorded)
  expect(degraded).toEqual([])
  expect(asked).toEqual(want.asked)
  if (!want.redacted) expect(r?.block).toBe(want.block)
  if (d.http.length === 0) {
    expect(events.map(e => e.name)).toEqual(['recall_skip'])
    return
  }
  const { outcome, n_results, routing, injected, to_ask } = events.find(e => e.name === 'recall')?.fields ?? {}
  expect({ outcome, n_results, routing, injected: (injected as unknown[]).length, to_ask: (to_ask as unknown[]).length }).toEqual(want.event)
})
