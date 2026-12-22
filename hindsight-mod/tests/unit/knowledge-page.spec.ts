import { describe, expect, test } from 'bun:test'
import { resolveConfig } from '../../src/core/config'
import { injectsOn, knowledgePage } from '../../src/core/knowledge-page'
import type { ClockPort, SessionRepo } from '../../src/ports/ports'

// Spec knowledge page e failcheck §3–§5 e «Decisioni sui test».

const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)\n\n'
const TRAILER = '\n\nUse as consultative context. Verify mutable facts against the repo.'
const CORE = 'trinity-project'
const url = (id: string, bank = CORE) => `http://127.0.0.1:8888/v1/default/banks/${bank}/mental-models/${id}?detail=content`
const cp = (s: string) => Array.from(s).length

// Una risposta del server finto: stato e corpo, oppure un errore di rete, oppure una richiesta che non risponde mai.
type Reply = { status: number; text: string } | 'network' | 'timeout'
const page = (content: unknown, name?: unknown): Reply => ({ status: 200, text: JSON.stringify({ content, ...(name === undefined ? {} : { name }) }) })
const raw = (status: number, text: string): Reply => ({ status, text })

// Mondo finto con tempo virtuale: now() legge `t`; una pausa (sleep da 1000 ms) avanza `t` e finisce subito.
// Lo sleep del timeout di fetchWithin finisce, avanzando `t`, solo se la richiesta è una 'timeout'; altrimenti non finisce
// mai e la gara la vince la risposta. replies: per «bank/id», o per id in ogni bank, una risposta o una sequenza (una per
// chiamata, l'ultima si ripete). Senza repo la sessione è fuori da git: auto vale il core.
function world(replies: Record<string, Reply | Reply[]>, repo: SessionRepo | null | 'rifiuta' = null) {
  const env = {
    t: 0,
    urls: [] as string[],
    ids: [] as string[],
    sleeps: [] as number[],
    remaining: Infinity,
    onFetch: undefined as undefined | ((n: number) => void),
  }
  const counts = new Map<string, number>()
  let expectTimeout = false
  const clock: ClockPort = {
    now: async () => env.t,
    sleep: ms => {
      env.sleeps.push(ms)
      if (ms === 1000 || expectTimeout) {
        expectTimeout = false
        env.t += ms
        return Promise.resolve()
      }
      return new Promise(() => {})
    },
    after: () => ({ cancel() {} }),
    every: () => ({ cancel() {} }),
  }
  const http = {
    fetch: (u: string) => {
      env.urls.push(u)
      const id = decodeURIComponent(u.slice(u.indexOf('/mental-models/') + '/mental-models/'.length, u.indexOf('?')))
      env.ids.push(id)
      const bank = /\/banks\/([^/]+)\//.exec(u)?.[1] ?? ''
      const n = counts.get(u) ?? 0
      counts.set(u, n + 1)
      env.onFetch?.(env.urls.length)
      const entry = replies[`${bank}/${id}`] ?? replies[id]
      const r: Reply = entry === undefined ? { status: 404, text: '{"detail":"Not found"}' } : Array.isArray(entry) ? (entry[Math.min(n, entry.length - 1)] as Reply) : entry
      if (r === 'network') return Promise.reject(new Error('ECONNREFUSED'))
      if (r === 'timeout') {
        expectTimeout = true
        return new Promise<never>(() => {})
      }
      return Promise.resolve({ status: r.status, ok: r.status >= 200 && r.status < 300, text: r.text })
    },
  }
  const session = { root: async () => '/w', repo: async () => (repo === 'rifiuta' ? Promise.reject(new Error('no')) : repo), surfaces: async () => [], cwd: async () => '/w', git: async () => ({ branch: '', commit: '' }) }
  const run = (cfg: ReturnType<typeof cfgOf>, source = 'startup') => knowledgePage({ http, clock, session }, cfg, source, () => env.remaining)
  return { env, run }
}
const PROJECT: SessionRepo = { root: '/w/progetto', remote: 'git@github.com:altri/progetto.git' }

const cfgOf = (extra: Record<string, unknown> = {}, project?: Record<string, unknown>) => resolveConfig({ knowledge_page_mode: 'live', ...extra }, project).config
const pauses = (env: { sleeps: number[] }) => env.sleeps.filter(ms => ms === 1000)

const twoPages = { 'user-profile': page('profilo', 'Profilo'), 'project-conventions': page('regole', 'Convenzioni') }

describe('comportamenti dei test del legacy', () => {
  test('pagine nell\'ordine della config, una GET ciascuna con detail=content', async () => {
    const { env, run } = world({ a: page('uno', 'A'), b: page('due', 'B'), c: page('tre', 'C') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['c', 'a', 'b'] }))
    expect(env.urls).toEqual([url('c'), url('a'), url('b')])
    expect(r?.text).toBe(`${HEADER}### C\n\ntre\n\n### A\n\nuno\n\n### B\n\ndue${TRAILER}`)
  })

  test('prima pagina assente (404): vale come server pronto e le altre arrivano', async () => {
    const { env, run } = world({ 'user-profile': raw(404, '{"detail":"Not found"}'), 'project-conventions': page('regole', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(env.urls).toEqual([url('user-profile'), url('project-conventions')])
    expect(pauses(env)).toEqual([])
    expect(r?.event.attempts).toBe(1)
    expect(r?.text).toBe(`${HEADER}### Convenzioni\n\nregole${TRAILER}`)
  })

  test('attesa del server: rete giù per tre tentativi, poi pronto', async () => {
    const { env, run } = world({ 'user-profile': ['network', 'network', 'network', page('profilo', 'Profilo')], 'project-conventions': page('regole', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(r?.event.attempts).toBe(4)
    expect(r?.event.wait_ms).toBe(3000)
    expect(pauses(env)).toEqual([1000, 1000, 1000])
    expect(env.ids).toEqual(['user-profile', 'user-profile', 'user-profile', 'user-profile', 'project-conventions'])
    expect(r?.event.outcome).toBe('injected')
    expect(r?.text).toContain('### Profilo\n\nprofilo')
    expect(r?.text).toContain('### Convenzioni\n\nregole')
  })

  test('flag off: nessuna richiesta e risultato null', async () => {
    const { env, run } = world(twoPages)
    expect(await run(cfgOf({ knowledge_page_mode: 'off' }))).toBeNull()
    expect(env.urls).toEqual([])
    expect(env.sleeps).toEqual([])
  })

  test('una sola GET per pagina: le pagine dopo la prima non si riprovano nemmeno se falliscono', async () => {
    const { env, run } = world({ 'user-profile': page('profilo', 'Profilo'), 'project-conventions': raw(500, 'boom'), terza: 'network', quarta: 'timeout' })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile', 'project-conventions', 'terza', 'quarta'] }))
    expect(env.ids).toEqual(['user-profile', 'project-conventions', 'terza', 'quarta'])
    expect(pauses(env)).toEqual([])
    expect(r?.event.pages.map(p => p.used)).toEqual([true, false, false, false])
  })
})

describe('attesa del server', () => {
  test.each([
    [500, false],
    [502, false],
    [404, true],
    [422, true],
    [400, true],
  ])('stato %i della prima pagina: pronto %p', async (status, isReady) => {
    const { env, run } = world({ 'user-profile': [raw(status, 'x'), page('profilo', 'Profilo')], 'project-conventions': page('regole', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(r?.event.attempts).toBe(isReady ? 1 : 2)
    expect(pauses(env)).toHaveLength(isReady ? 0 : 1)
  })

  test('attesa finita dopo 20 s con la rete giù: not_ready, motivo timeout, nessun testo', async () => {
    const { env, run } = world({ 'user-profile': 'network' })
    const r = await run(cfgOf())
    expect(r?.text).toBeNull()
    expect(r?.event.outcome).toBe('not_ready')
    expect(r?.event.reason).toBe('timeout')
    expect(r?.event.attempts).toBe(21)
    expect(r?.event.wait_ms).toBe(20_000)
    expect(pauses(env)).toHaveLength(20)
    expect(env.ids.every(id => id === 'user-profile')).toBe(true)
    expect(r?.event.text).toBe('')
  })

  test('attesa finita con richieste in timeout da 3 s: si ferma dopo il primo controllo oltre i 20 s', async () => {
    const { env, run } = world({ 'user-profile': 'timeout' })
    const r = await run(cfgOf())
    expect(r?.event.outcome).toBe('not_ready')
    expect(r?.event.reason).toBe('timeout')
    // 3000 + 1000 per tentativo: dopo il sesto tentativo sono passati 23 s.
    expect(r?.event.attempts).toBe(6)
    expect(r?.event.wait_ms).toBe(23_000)
    expect(env.sleeps.filter(ms => ms === 3000)).toHaveLength(6)
  })

  test('risposta pronta riusata come prima pagina: nessuna GET in più', async () => {
    const { env, run } = world(twoPages)
    const r = await run(cfgOf())
    expect(env.ids).toEqual(['user-profile', 'project-conventions'])
    expect(r?.event.pages[0]).toEqual({ bank: CORE, id: 'user-profile', status: 200, chars: 7, used: true })
  })

  test('dopo tentativi falliti la prima pagina riceve una sola GET riuscita', async () => {
    const { env, run } = world({ 'user-profile': [raw(500, 'x'), page('profilo', 'Profilo')], 'project-conventions': page('regole', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(env.ids).toEqual(['user-profile', 'user-profile', 'project-conventions'])
    expect(r?.event.pages[0]?.used).toBe(true)
  })
})

describe('guardia del budget', () => {
  test('sotto 2000 ms dopo il primo tentativo fallito: not_ready, motivo budget, nessuna pausa né altro tentativo', async () => {
    const { env, run } = world({ 'user-profile': 'network' })
    env.remaining = 1999
    const r = await run(cfgOf())
    expect(r?.text).toBeNull()
    expect(r?.event.outcome).toBe('not_ready')
    expect(r?.event.reason).toBe('budget')
    expect(r?.event.attempts).toBe(1)
    expect(env.urls).toHaveLength(1)
    expect(pauses(env)).toEqual([])
  })

  test('con 2000 ms o più continua ad aspettare', async () => {
    const { env, run } = world({ 'user-profile': ['network', page('profilo', 'Profilo')], 'project-conventions': page('regole', 'Convenzioni') })
    env.remaining = 2000
    const r = await run(cfgOf())
    expect(r?.event.outcome).toBe('injected')
    expect(r?.event.attempts).toBe(2)
    expect(pauses(env)).toEqual([1000])
  })

  test('il budget che scende durante l\'attesa ferma la mod alla pausa successiva', async () => {
    const { env, run } = world({ 'user-profile': 'network' })
    env.remaining = 5000
    env.onFetch = n => {
      if (n === 2) env.remaining = 1500
    }
    const r = await run(cfgOf())
    expect(r?.event.reason).toBe('budget')
    expect(r?.event.attempts).toBe(2)
    expect(pauses(env)).toEqual([1000])
  })

  test('con il server pronto al primo colpo il budget non conta', async () => {
    const { env, run } = world(twoPages)
    env.remaining = 0
    const r = await run(cfgOf())
    expect(r?.event.outcome).toBe('injected')
  })
})

describe('pagine non valide', () => {
  test.each<[string, Reply, string, number | undefined]>([
    ['content vuoto', page(''), 'content', 200],
    ['content di soli spazi', page('  \n\t '), 'content', 200],
    ['content nullo', page(null), 'content', 200],
    ['content numerico', page(42), 'content', 200],
    ['content assente', raw(200, '{"name":"X"}'), 'content', 200],
    ['corpo non JSON', raw(200, 'nope'), 'json', 200],
    ['JSON array', raw(200, '[]'), 'not_object', 200],
    ['JSON numero', raw(200, '42'), 'not_object', 200],
    ['JSON null', raw(200, 'null'), 'not_object', 200],
    ['stato 404', raw(404, '{"detail":"Not found"}'), 'status', 404],
    ['stato 422', raw(422, '{"detail":[]}'), 'status', 422],
  ])('seconda pagina con %s: saltata, la prima arriva', async (_nome, bad, skipped, status) => {
    const { run } = world({ 'user-profile': page('profilo', 'Profilo'), 'project-conventions': bad })
    const r = await run(cfgOf())
    expect(r?.text).toBe(`${HEADER}### Profilo\n\nprofilo${TRAILER}`)
    expect(r?.event.pages).toEqual([
      { bank: CORE, id: 'user-profile', status: 200, chars: 7, used: true },
      { bank: CORE, id: 'project-conventions', status, chars: 0, used: false, skipped },
    ])
  })

  test('prima pagina non valida (pronta ma senza content): si salta e le altre arrivano', async () => {
    const { run } = world({ 'user-profile': page(''), 'project-conventions': page('regole', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(r?.text).toBe(`${HEADER}### Convenzioni\n\nregole${TRAILER}`)
    expect(r?.event.pages[0]).toEqual({ bank: CORE, id: 'user-profile', status: 200, chars: 0, used: false, skipped: 'content' })
  })

  test('errori di rete e timeout delle pagine dopo la prima: error nel log, nessun skipped', async () => {
    const { run } = world({ 'user-profile': page('profilo', 'Profilo'), a: 'network', b: 'timeout' })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile', 'a', 'b'] }))
    expect(r?.event.pages).toEqual([
      { bank: CORE, id: 'user-profile', status: 200, chars: 7, used: true },
      { bank: CORE, id: 'a', error: 'network', chars: 0, used: false },
      { bank: CORE, id: 'b', error: 'timeout', chars: 0, used: false },
    ])
    expect(r?.event.outcome).toBe('injected')
  })

  test('name assente o non stringa: il titolo è l\'id', async () => {
    const { run } = world({ 'user-profile': page('profilo'), 'project-conventions': page('regole', 42) })
    const r = await run(cfgOf())
    expect(r?.text).toBe(`${HEADER}### user-profile\n\nprofilo\n\n### project-conventions\n\nregole${TRAILER}`)
  })

  test('nessuna pagina valida: outcome empty, nessun testo', async () => {
    const { run } = world({ 'user-profile': page(''), 'project-conventions': raw(200, 'nope') })
    const r = await run(cfgOf())
    expect(r?.text).toBeNull()
    expect(r?.event.outcome).toBe('empty')
    expect(r?.event.chars).toBe(0)
    expect(r?.event.text).toBe('')
    expect(r?.event.pages.every(p => !p.used)).toBe(true)
  })

  test('il content si taglia dagli spazi come Python (anche NBSP e U+3000); chars conta il content tagliato', async () => {
    const { run } = world({ 'user-profile': page('  \n  riga \n　', 'P') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile'] }))
    expect(r?.text).toBe(`${HEADER}### P\n\nriga${TRAILER}`)
    expect(r?.event.pages[0]?.chars).toBe(4)
  })
})

describe('bersaglio e id', () => {
  test('id doppi: vale il primo, una sola GET', async () => {
    const { env, run } = world({ a: page('uno', 'A'), b: page('due', 'B') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['a', 'b', 'a'] }))
    expect(env.urls).toEqual([url('a'), url('b')])
    expect(r?.event.ids).toEqual(['a', 'b'])
    expect(r?.text).toBe(`${HEADER}### A\n\nuno\n\n### B\n\ndue${TRAILER}`)
  })

  test('id vuoti o di soli spazi ignorati', async () => {
    const { env, run } = world({ a: page('uno', 'A') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['', 'a', '  '] }))
    expect(env.urls).toEqual([url('a')])
    expect(r?.event.ids).toEqual(['a'])
  })

  test.each([[[]], [['', '  ']]])('nessun id utile (%p): no_target e nessuna richiesta', async ids => {
    const { env, run } = world(twoPages)
    const r = await run(cfgOf({ mental_models_inject_ids: ids }))
    expect(env.urls).toEqual([])
    expect(r?.text).toBeNull()
    expect(r?.event.outcome).toBe('no_target')
    expect(r?.event.banks).toEqual([])
  })

  test('repo() che rifiuta: auto vale il core', async () => {
    const { env, run } = world(twoPages, 'rifiuta')
    const r = await run(cfgOf({ mental_model_inject_banks: 'auto' }))
    expect(env.urls).toEqual([url('user-profile'), url('project-conventions')])
    expect(r?.event.banks).toEqual([CORE])
  })

  test('id codificato come i nomi dei bank', async () => {
    const { env, run } = world({ 'a b/c': page('uno', 'A') })
    await run(cfgOf({ mental_models_inject_ids: ['a b/c'] }))
    expect(env.urls).toEqual([url('a%20b%2Fc')])
  })
})

// ADR 0040: le pagine vengono dai bank di mental_model_inject_banks, con il default dal solo bank del progetto.
describe('pagine del bank del progetto', () => {
  const defines = (...ids: string[]) => ({ mental_models: ids.map(id => ({ id, source_query: 'q' })) })

  test('un progetto con mental_models riceve le sue pagine, nell ordine del file, e il core non riceve richieste', async () => {
    const { env, run } = world({ 'progetto/b': page('due', 'B'), 'progetto/a': page('uno', 'A'), ...twoPages }, PROJECT)
    const r = await run(cfgOf({}, defines('b', 'a')))
    expect(env.urls).toEqual([url('b', 'progetto'), url('a', 'progetto')])
    expect(r?.text).toBe(`${HEADER}### B\n\ndue\n\n### A\n\nuno${TRAILER}`)
    expect(r?.event).toMatchObject({ banks: ['progetto'], ids: ['b', 'a'], outcome: 'injected' })
    expect(r?.event.pages.map(p => p.bank)).toEqual(['progetto', 'progetto'])
  })

  test('mental_models_inject_ids del progetto vince sulle definizioni', async () => {
    const { env, run } = world({ 'progetto/recurring-learnings': page('lezioni', 'Apprendimenti') }, PROJECT)
    const r = await run(cfgOf({}, { ...defines('altra', 'recurring-learnings'), mental_models_inject_ids: ['recurring-learnings'] }))
    expect(env.urls).toEqual([url('recurring-learnings', 'progetto')])
    expect(r?.text).toBe(`${HEADER}### Apprendimenti\n\nlezioni${TRAILER}`)
  })

  test('bank del progetto senza le pagine, o che non esiste (404): empty subito e nessuna pagina del core', async () => {
    const { env, run } = world({ 'trinity-project/user-profile': page('profilo'), 'trinity-project/project-conventions': page('regole') }, PROJECT)
    const r = await run(cfgOf())
    expect(env.urls).toEqual([url('user-profile', 'progetto'), url('project-conventions', 'progetto')])
    expect(pauses(env)).toEqual([])
    expect(r?.text).toBeNull()
    expect(r?.event).toMatchObject({ outcome: 'empty', attempts: 1, banks: ['progetto'] })
  })

  test('un progetto che definisce una lista vuota non riceve pagine: no_target senza richieste', async () => {
    const { env, run } = world(twoPages, PROJECT)
    const r = await run(cfgOf({}, { mental_models: [] }))
    expect(env.urls).toEqual([])
    expect(r?.event.outcome).toBe('no_target')
  })

  test('nel repo del core le due pagine del core, come fuori da git', async () => {
    const trinity = world(twoPages, { root: '/w/trinity', remote: 'git@github.com:ichelema/Trinity.git' })
    const outside = world(twoPages)
    const [t, o] = [await trinity.run(cfgOf()), await outside.run(cfgOf())]
    expect(trinity.env.urls).toEqual([url('user-profile'), url('project-conventions')])
    expect(outside.env.urls).toEqual(trinity.env.urls)
    expect(t?.text).toBe(`${HEADER}### Profilo\n\nprofilo\n\n### Convenzioni\n\nregole${TRAILER}`)
    expect(o?.text).toBe(t?.text as string)
    expect(t?.event.banks).toEqual([CORE])
  })

  test('server che si avvia: la sonda si ripete sulla prima pagina del bank del progetto', async () => {
    const { env, run } = world({ 'progetto/recurring-learnings': ['network', raw(503, 'x'), page('lezioni', 'Apprendimenti')] }, PROJECT)
    const r = await run(cfgOf({}, defines('recurring-learnings')))
    expect(env.urls).toEqual(Array(3).fill(url('recurring-learnings', 'progetto')))
    expect(r?.event).toMatchObject({ outcome: 'injected', attempts: 3 })
  })

  test('server che si avvia e prima voce con id ..: la sonda è la prima pagina valida e la mod aspetta', async () => {
    const { env, run } = world({ 'progetto/a': ['network', 'network', page('uno', 'A')] }, PROJECT)
    const r = await run(cfgOf({}, defines('..', 'a')))
    expect(env.urls).toEqual(Array(3).fill(url('a', 'progetto')))
    expect(r?.event).toMatchObject({ ids: ['a'], outcome: 'injected', attempts: 3 })
  })

  test('server fermo: solo la sonda, e gli altri bank non si interrogano', async () => {
    const { env, run } = world({ 'user-profile': 'network' }, PROJECT)
    const r = await run(cfgOf({ mental_model_inject_banks: 'auto,core' }))
    expect(env.urls).toEqual(Array(21).fill(url('user-profile', 'progetto')))
    expect(r?.event.outcome).toBe('not_ready')
  })

  test('lista dei bank vuota: vale il core (fondamenta §7)', async () => {
    const { run } = world(twoPages, PROJECT)
    expect((await run(cfgOf({ mental_model_inject_banks: '' })))?.event.banks).toEqual([CORE])
  })
})

describe('più bank', () => {
  const both = { mental_model_inject_banks: 'auto,core' }

  test('ogni id viene dal primo bank che ha il contenuto; al bank dopo vanno solo gli id mancanti', async () => {
    const { env, run } = world({
      'progetto/a': raw(404, '{}'), 'progetto/b': page('b del progetto', 'B'), 'progetto/c': page('  ', 'C'),
      'trinity-project/a': page('a del core', 'A'), 'trinity-project/b': page('b del core', 'B'), 'trinity-project/c': page('c del core', 'C'),
    }, PROJECT)
    const r = await run(cfgOf({ ...both, mental_models_inject_ids: 'a,b,c' }))
    expect(env.urls).toEqual([url('a', 'progetto'), url('b', 'progetto'), url('c', 'progetto'), url('a'), url('c')])
    // Ordine dei bank, poi degli id.
    expect(r?.text).toBe(`${HEADER}### B\n\nb del progetto\n\n### A\n\na del core\n\n### C\n\nc del core${TRAILER}`)
    expect(r?.event.pages.map(p => [p.bank, p.id, p.used])).toEqual([
      ['progetto', 'a', false], ['progetto', 'b', true], ['progetto', 'c', false], [CORE, 'a', true], [CORE, 'c', true],
    ])
  })

  test('con tutte le pagine nel primo bank il secondo non riceve richieste', async () => {
    const { env, run } = world(twoPages, PROJECT)
    await run(cfgOf(both))
    expect(env.urls).toEqual([url('user-profile', 'progetto'), url('project-conventions', 'progetto')])
  })

  test('un errore del primo bank dopo la sonda manda l id al bank dopo, con la scadenza di 2 s', async () => {
    const { env, run } = world({ 'progetto/a': page('uno', 'A'), 'progetto/b': 'timeout', 'trinity-project/b': 'timeout' }, PROJECT)
    const r = await run(cfgOf({ ...both, mental_models_inject_ids: 'a,b' }))
    expect(env.sleeps).toEqual([3000, 2000, 2000])
    expect(r?.event.pages.slice(1)).toEqual([
      { bank: 'progetto', id: 'b', error: 'timeout', chars: 0, used: false },
      { bank: CORE, id: 'b', error: 'timeout', chars: 0, used: false },
    ])
    expect(r?.event.outcome).toBe('injected')
  })
})

test.each<[string, Reply]>([['injected', page('c')], ['empty', raw(404, '{"detail":"Bank not found"}')], ['not_ready', 'network']])(
  'remote con credenziali, esito %s: slug nascosto in ogni campo del log, vero solo nell URL', async (outcome, reply) => {
    const { env, run } = world({ 'user-profile': reply }, { root: '/w', remote: 'https://utente:pa/ss@host/org/segreto.git' })
    const r = await run(cfgOf({ mental_models_inject_ids: 'user-profile' }))
    expect(env.urls[0]).toBe(url('user-profile', 'segreto'))
    expect(r?.event).toMatchObject({ outcome, banks: ['[REDACTED]'], pages: [{ bank: '[REDACTED]' }] })
    expect(JSON.stringify(r?.event)).not.toMatch(/segreto|pa\/ss|utente/)
  })

describe('testo e taglio', () => {
  test('senza taglio: HEADER, pezzi uniti con riga vuota, TRAILER', async () => {
    const { run } = world({ 'user-profile': page('  uno\ndue  ', 'Profilo'), 'project-conventions': page('\nregola\n', 'Convenzioni') })
    const r = await run(cfgOf())
    expect(r?.text).toBe(`${HEADER}### Profilo\n\nuno\ndue\n\n### Convenzioni\n\nregola${TRAILER}`)
    expect(r?.event.truncated).toBe(false)
  })

  test('V1: due pagine con tetto 300, 284 code point', async () => {
    const profilo = Array.from({ length: 8 }, (_, i) => `riga ${i + 1} del profilo`).join('\n')
    const regole = Array.from({ length: 12 }, (_, i) => `regola ${i + 1}`).join('\n')
    const { run } = world({ 'user-profile': page(profilo, 'Profilo'), 'project-conventions': page(regole, 'Convenzioni') })
    const r = await run(cfgOf({ mental_models_inject_max_chars: 300 }))
    const atteso =
      '## Hindsight knowledge pages (advisory, auto-maintained)\n\n### Profilo\n\nriga 1 del profilo\nriga 2 del profilo\n[...troncato: budget contesto]\n\n### Convenzioni\n\nregola 1\nregola 2\nregola 3\n[...troncato: budget contesto]\n\nUse as consultative context. Verify mutable facts against the repo.'
    expect(r?.text).toBe(atteso)
    expect(cp(atteso)).toBe(284)
    expect(r?.event.chars).toBe(284)
    expect(r?.event.truncated).toBe(true)
    expect(r?.text?.endsWith(TRAILER)).toBe(true)
  })

  test('V2: con le emoji il taglio conta i code point, non le unità UTF-16', async () => {
    const emoji = Array.from({ length: 10 }, (_, i) => `${i + 1} 😀😀😀😀`).join('\n')
    const { run } = world({ 'user-profile': page(emoji, 'Emoji') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile'], mental_models_inject_max_chars: 200 }))
    const atteso =
      '## Hindsight knowledge pages (advisory, auto-maintained)\n\n### Emoji\n\n1 😀😀😀😀\n2 😀😀😀😀\n3 😀😀😀😀\n4 😀😀😀😀\n[...troncato: budget contesto]\n\nUse as consultative context. Verify mutable facts against the repo.'
    expect(r?.text).toBe(atteso)
    expect(r?.event.chars).toBe(cp(atteso))
    expect(r?.event.truncated).toBe(true)
  })

  test('V3: tetto 1, target negativo: il pezzo resta intero e il blocco ha 234 caratteri', async () => {
    const { run } = world({ 'user-profile': page('x'.repeat(100), 'X') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile'], mental_models_inject_max_chars: 1 }))
    const atteso = `${HEADER}### X\n\n${'x'.repeat(100)}${TRAILER}`
    expect(r?.text).toBe(atteso)
    expect(cp(atteso)).toBe(234)
    expect(r?.event.chars).toBe(234)
    expect(r?.event.truncated).toBe(false)
  })

  test('il trailer chiude sempre il blocco, con o senza taglio', async () => {
    const lunga = Array.from({ length: 50 }, (_, i) => `riga ${i}`).join('\n')
    const { run } = world({ 'user-profile': page(lunga, 'L') })
    for (const max of [150, 300, 9500]) {
      const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile'], mental_models_inject_max_chars: max }))
      expect(r?.text?.endsWith(TRAILER)).toBe(true)
      expect(r?.text?.startsWith(HEADER)).toBe(true)
    }
  })
})

describe('tetto non valido', () => {
  test.each([0, -5, 1.5, '100', Number.NaN])('%p lascia 9500', value => {
    expect(resolveConfig({ mental_models_inject_max_chars: value }, undefined).config.mental_models_inject_max_chars).toBe(9500)
  })

  test('200 è valido', () => {
    expect(resolveConfig({ mental_models_inject_max_chars: 200 }, undefined).config.mental_models_inject_max_chars).toBe(200)
  })
})

describe('source', () => {
  test.each(['startup', 'clear', 'compact'])('%s: blocco iniettato', async source => {
    const { env, run } = world(twoPages)
    const r = await run(cfgOf(), source)
    expect(r?.text).toStartWith(HEADER)
    expect(r?.event.source).toBe(source)
    expect(env.urls).toHaveLength(2)
    expect(injectsOn(source)).toBe(true)
  })

  test.each(['resume', 'fork', '', 'altro'])('%p: null e nessuna richiesta', async source => {
    const { env, run } = world(twoPages)
    expect(await run(cfgOf(), source)).toBeNull()
    expect(env.urls).toEqual([])
    expect(env.sleeps).toEqual([])
    expect(injectsOn(source)).toBe(false)
  })
})

describe('shadow e live', () => {
  test('shadow: stesse richieste e stesso testo nell\'evento, would_inject, text restituito null', async () => {
    const live = world(twoPages)
    const shadow = world(twoPages)
    const l = await live.run(cfgOf({ knowledge_page_mode: 'live' }))
    const s = await shadow.run(cfgOf({ knowledge_page_mode: 'shadow' }))
    expect(shadow.env.urls).toEqual(live.env.urls)
    expect(s?.text).toBeNull()
    expect(s?.event.outcome).toBe('would_inject')
    expect(s?.event.mode).toBe('shadow')
    expect(s?.event.text).toBe(l?.text as string)
    expect(s?.event.chars).toBe(l?.event.chars as number)
  })

  test('live: outcome injected e text uguale a event.text', async () => {
    const { run } = world(twoPages)
    const r = await run(cfgOf())
    expect(r?.event.outcome).toBe('injected')
    expect(r?.event.mode).toBe('live')
    expect(r?.text).toBe(r?.event.text as string)
  })

  test('shadow con server non pronto: stessi tentativi, nessun testo', async () => {
    const { env, run } = world({ 'user-profile': 'network' })
    const r = await run(cfgOf({ knowledge_page_mode: 'shadow' }))
    expect(r?.text).toBeNull()
    expect(r?.event.outcome).toBe('not_ready')
    expect(env.urls).toHaveLength(21)
  })
})

describe('evento knowledge_page', () => {
  test('campi di un blocco iniettato', async () => {
    const { run } = world(twoPages)
    const r = await run(cfgOf(), 'clear')
    const text = `${HEADER}### Profilo\n\nprofilo\n\n### Convenzioni\n\nregole${TRAILER}`
    expect(r?.event).toEqual({
      mode: 'live',
      source: 'clear',
      banks: [CORE],
      ids: ['user-profile', 'project-conventions'],
      outcome: 'injected',
      attempts: 1,
      wait_ms: 0,
      pages: [
        { bank: CORE, id: 'user-profile', status: 200, chars: 7, used: true },
        { bank: CORE, id: 'project-conventions', status: 200, chars: 6, used: true },
      ],
      chars: cp(text),
      truncated: false,
      ms: 0,
      text,
    })
  })

  test('ms è il tempo totale dall\'orologio', async () => {
    const { run } = world({ 'user-profile': ['network', page('profilo', 'Profilo')] })
    const r = await run(cfgOf({ mental_models_inject_ids: ['user-profile'] }))
    expect(r?.event.ms).toBe(1000)
    expect(r?.event.wait_ms).toBe(1000)
  })

  test('no_target: evento senza bank, pagine né testo (lista di id vuota)', async () => {
    const { run } = world(twoPages)
    const r = await run(cfgOf({ mental_models_inject_ids: [] }))
    expect(r?.event).toMatchObject({ mode: 'live', source: 'startup', banks: [], outcome: 'no_target', attempts: 0, wait_ms: 0, pages: [], chars: 0, truncated: false, text: '' })
  })
})

describe('casi aggiunti dalla review', () => {
  test('not_ready: l evento porta l esito dell ultimo tentativo della sonda', async () => {
    for (const [reply, log] of [
      [raw(503, '{}'), { bank: CORE, id: 'user-profile', status: 503, chars: 0, used: false, skipped: 'status' }],
      ['network', { bank: CORE, id: 'user-profile', error: 'network', chars: 0, used: false }],
      ['timeout', { bank: CORE, id: 'user-profile', error: 'timeout', chars: 0, used: false }],
    ] as const) {
      const { run } = world({ 'user-profile': reply })
      const r = await run(cfgOf())
      expect(r?.event.outcome).toBe('not_ready')
      expect(r?.event.pages).toEqual([log])
    }
  })

  test('le pagine dopo la prima hanno una scadenza di 2 s', async () => {
    const { env, run } = world({ 'user-profile': page('profilo', 'Profilo'), 'project-conventions': 'timeout' })
    const r = await run(cfgOf())
    expect(env.sleeps).toEqual([3000, 2000])
    expect(r?.event.pages[1]).toEqual({ bank: CORE, id: 'project-conventions', error: 'timeout', chars: 0, used: false })
  })

  test('trim con gli spazi di Python: U+001C e U+0085 si tolgono, U+FEFF resta', async () => {
    const { run } = world({ a: page('\u001cuno\u0085', 'A'), b: page('due﻿', 'B') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['a', 'b'] }))
    expect(r?.text).toBe(`${HEADER}### A\n\nuno\n\n### B\n\ndue﻿${TRAILER}`)
    expect(r?.event.pages.map(p => p.chars)).toEqual([3, 4])
  })

  test('la testa tagliata perde gli spazi finali prima del marcatore', async () => {
    const { run } = world({ a: page(`aaa   \n${'b'.repeat(200)}`, 'T') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['a'], mental_models_inject_max_chars: 200 }))
    expect(r?.text).toBe(`${HEADER}### T\n\naaa\n[...troncato: budget contesto]${TRAILER}`)
  })

  test('target uguale a 0: il pezzo resta intero', async () => {
    // budget = 158 − 58 − 69 = 31 = len(MARKER): ratio e target valgono 0.
    const { run } = world({ a: page('x'.repeat(100), 'X') })
    const r = await run(cfgOf({ mental_models_inject_ids: ['a'], mental_models_inject_max_chars: 158 }))
    expect(r?.text).toBe(`${HEADER}### X\n\n${'x'.repeat(100)}${TRAILER}`)
    expect(r?.event.truncated).toBe(false)
  })
})

// La config rifiuta già l'id (ADR 0029): qui arriva solo scritto a mano dopo resolveConfig, per provare il client.
test('id .. come prima pagina: nessuna richiesta, nessuna attesa, error invalid nel log e le altre arrivano (ICH-555)', async () => {
  const { env, run } = world({ 'project-conventions': page('regole', 'Convenzioni') })
  const r = await run({ ...cfgOf(), mental_models_inject_ids: ['..', 'project-conventions'] })
  expect(env.ids).toEqual(['project-conventions'])
  expect(pauses(env)).toEqual([])
  expect(r?.event.attempts).toBe(1)
  expect(r?.event.pages[0]).toEqual({ bank: CORE, id: '..', error: 'invalid', chars: 0, used: false })
  expect(r?.text).toBe(`${HEADER}### Convenzioni\n\nregole${TRAILER}`)
})
