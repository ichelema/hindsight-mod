import type { EngineInterface, Register } from 'claude-code'

// Spike ICH-677, usa-e-getta: le due prove dal vivo della riga ICH-654 di memory/project_prove-dal-vivo.md. Scrive solo
// nel proprio $.store. Ogni prova risponde a un prompt "SPIKE-<NOME> …" con { drop }, quindi senza chiamate al modello,
// e scrive il suo esito sotto res:<nome> nello store.
//
// SPIKE-RESET            svuota lo store
// SPIKE-PLAIN            prova 1: scrive p1 e p2 con una set normale, e basta (un processo)
// SPIKE-ZERO             prova 1: set con ifVersion 0 su p1 e delete con ifVersion 0 su p2, mai lette con la versione
//                        (un altro processo); poi lo stesso su s1 e s2, scritte qui con una set normale
// SPIKE-FILL <liberi>    prova 2: una pad che porta lo store al limite dei 4 MiB meno <liberi> caratteri
// SPIKE-TIME <n> <tag>   prova 2: n giri della catena del conteggio di session.end sulla chiave ui:lost:, con i tempi
// Lancio: bash .claude/skills/verify/avvia.sh spike/ich-677 ~/.claude/tmp/ich677 -p "SPIKE-…" (report in
// doc/spike-ich677.md). Il gestore ha 10 s di budget: n va scelto perché SPIKE-TIME ci stia.

type Vread = { value: unknown; version: number }
const err = (e: unknown) => (e instanceof Error ? e.message : String(e))
async function attempt<T>(f: () => Promise<T>): Promise<{ ok: T } | { error: string }> {
  try {
    return { ok: await f() }
  } catch (e) {
    return { error: err(e) }
  }
}
const vget = ($: EngineInterface, key: string) => $.store.get(key, { isVersioned: true }) as Promise<Vread>

async function reset($: EngineInterface) {
  for (const k of await $.store.keys()) await $.store.delete(k)
}

// Prova 1. Le chiavi sono presenti, scritte con una set normale e mai lette con la versione prima della chiamata.
async function zero($: EngineInterface) {
  const out: Record<string, unknown> = {}
  const pair = async (name: string, a: string, b: string) => {
    out[`${name}:set`] = await attempt(() => $.store.set(a, { n: 9 }, { ifVersion: 0 }))
    out[`${name}:delete`] = await attempt(() => $.store.delete(b, { ifVersion: 0 }))
    out[`${name}:values`] = [await $.store.get(a), await $.store.get(b)]
  }
  // p1 e p2: scritte da un altro processo (SPIKE-PLAIN).
  out['other:before'] = (await $.store.keys()).filter(k => k === 'p1' || k === 'p2')
  await pair('other', 'p1', 'p2')
  // s1 e s2: scritte adesso, nello stesso processo.
  await $.store.set('s1', { n: 1 })
  await $.store.set('s2', { n: 1 })
  await pair('same', 's1', 's2')
  await $.store.set('res:zero', out)
  return out
}

// Prova 2. La pad più lunga che lo store accetta, a 16 caratteri di precisione, meno i caratteri liberi chiesti: le
// chiavi della prova e il suo esito devono starci.
async function fill($: EngineInterface, free: number) {
  await reset($)
  let lo = 0
  let hi = 4 * 1024 * 1024
  while (hi - lo > 16) {
    const mid = Math.floor((lo + hi) / 2)
    try {
      await $.store.set('pad', 'x'.repeat(mid))
      lo = mid
    } catch {
      hi = mid
    }
  }
  await $.store.set('pad', 'x'.repeat(lo - free))
  return { maxPad: lo, pad: lo - free, free }
}

// I tempi di una chiamata, in ms, con l'orologio della mod: lo stesso che il conteggio legge prima di ogni chiamata.
async function timed<T>($: EngineInterface, f: () => Promise<T>): Promise<{ ms: number; r: T }> {
  const t = await $.clock.now()
  const r = await f()
  return { ms: (await $.clock.now()) - t, r }
}
const stats = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  return { min: s[0], median: s[Math.floor(s.length / 2)], max: s[s.length - 1] }
}

// Le chiamate del conteggio di session.end (lostAtEnd): keys, la get dell'avviso di /exit, la get della scheda, poi
// raiseLost sulla chiave ui:lost:. Tre casi di raiseLost:
// - absent: chiave assente, lettura versionata e set con ifVersion 0 (un giro);
// - plain: chiave presente con un conteggio più piccolo, scritta con una set normale (la lettura versionata riscrive il
//   file), poi set con ifVersion (un giro);
// - three: tre giri, il caso peggiore: prima di ogni set condizionale un altro scrive la chiave con una set normale
//   (fuori dai tempi), così la set non passa e la lettura dopo riscrive il file.
// chain: prefisso più three, la catena più lunga, da confrontare con la scadenza di 1 s di session.end.
async function time($: EngineInterface, n: number, tag: string) {
  const K = 'ui:lost:spike:1765000000000'
  await $.store.set('s:spike:meta', { startedAt: 1765000000000, seenAt: 1765000000000, root: '/w' })
  await $.store.set('s:spike:q:1', { kind: 'save', preview: 'x'.repeat(200) })
  const absent: number[] = []
  const plain: number[] = []
  const three: number[] = []
  const prefix: number[] = []
  const chain: number[] = []
  const calls: number[] = []
  const answers: unknown[] = []
  const t0 = await $.clock.now()
  // Un rifiuto dello store (per esempio il lock non preso in tempo, con più processi) si conta per messaggio e il giro
  // va avanti: il tempo della chiamata rifiutata conta lo stesso. La preparazione fuori dai tempi riprova.
  const refused: Record<string, number> = {}
  const call = async <T>(f: () => Promise<T>) => {
    const x = await timed($, () => attempt(f))
    calls.push(x.ms)
    if ('error' in x.r) refused[x.r.error] = (refused[x.r.error] ?? 0) + 1
    return { ms: x.ms, r: 'ok' in x.r ? x.r.ok : undefined }
  }
  const prepare = async (f: () => Promise<unknown>) => {
    for (let i = 0; i < 20; i++) if ('ok' in (await attempt(f))) return
  }
  for (let i = 0; i < n; i++) {
    // Prefisso.
    const p = (await call(() => $.store.keys())).ms + (await call(() => $.store.get('s:spike:ui:exit'))).ms + (await call(() => $.store.get('s:spike:meta'))).ms
    prefix.push(p)
    // absent.
    await prepare(() => $.store.delete(K))
    const a1 = await call(() => vget($, K))
    const a2 = await call(() => $.store.set(K, { n: 2 }, { ifVersion: a1.r?.version ?? 0 }))
    absent.push(a1.ms + a2.ms)
    // plain.
    await prepare(() => $.store.set(K, { n: 1 }))
    const b1 = await call(() => vget($, K))
    const b2 = await call(() => $.store.set(K, { n: 2 }, { ifVersion: b1.r?.version ?? 0 }))
    plain.push(b1.ms + b2.ms)
    // three.
    await prepare(() => $.store.set(K, { n: 1 }))
    let sum = 0
    const turns: unknown[] = []
    for (let turn = 0; turn < 3; turn++) {
      const r = await call(() => vget($, K))
      await prepare(() => $.store.set(K, { n: 1 }))
      const w = await call(() => $.store.set(K, { n: 2 }, { ifVersion: r.r?.version ?? 0 }))
      sum += r.ms + w.ms
      turns.push(w.r?.isSet)
    }
    three.push(sum)
    chain.push(p + sum)
    if (i === 0) answers.push({ absent: a2.r?.isSet, plain: b2.r?.isSet, three: turns })
  }
  // L'esito torna nel testo scartato e non va nello store: vicino al limite non ci starebbe.
  const over = (a: number[], ms: number) => a.filter(x => x >= ms).length
  return { tag, n, totalMs: (await $.clock.now()) - t0, prefix: stats(prefix), absent: stats(absent), plain: stats(plain), three: stats(three), chain: stats(chain), calls: calls.length, slowestCall: Math.max(...calls), callsOver100: over(calls, 100), chainsOver500: over(chain, 500), chainsOver1000: over(chain, 1000), refused, answers }
}

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const m = /^\s*SPIKE-([A-Z]+)((?: \S+)*)\s*$/.exec(e.text)
    if (!m) return next(e)
    const [, name, rest = ''] = m
    const a = rest.trim().split(/\s+/).filter(Boolean)
    let r: unknown
    try {
      if (name === 'RESET') r = await reset($)
      else if (name === 'PLAIN') {
        await $.store.set('p1', { n: 1 })
        await $.store.set('p2', { n: 1 })
        r = { written: ['p1', 'p2'] }
      } else if (name === 'ZERO') r = await zero($)
      else if (name === 'FILL') r = await fill($, Number(a[0] ?? 4000))
      else if (name === 'TIME') r = await time($, Number(a[0] ?? 10), a[1] ?? 'x')
      else return next(e)
    } catch (x) {
      return { drop: `spike ICH-677 ${name} errore: ${err(x)}` }
    }
    return { drop: `spike ICH-677 ${name}: ${JSON.stringify(r ?? null)}` }
  })
}
