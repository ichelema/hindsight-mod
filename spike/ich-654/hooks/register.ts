import type { EngineInterface, Register } from 'claude-code'

// Spike ICH-654, usa-e-getta. Scrive solo nel proprio $.store. Ogni prova risponde a un prompt "SPIKE-<NOME> …"
// con { drop }, quindi senza chiamate al modello, e scrive il suo esito sotto res:<nome> nello store: le sessioni
// in parallelo non si contendono una chiave sola.
//
// SPIKE-RESET                      svuota lo store
// SPIKE-API                        E1: forma delle risposte, set normale e versione, ABA, ifVersion 0, costo
// SPIKE-PLAIN [chiave] / SPIKE-VREAD <tag> / SPIKE-VPEEK [chiave]
//                                  E1: una set normale, poi una lettura versionata (anche da un altro processo);
//                                  VPEEK legge senza scrivere niente
// SPIKE-SEED <k>                   E2: contatori a 0, chiavi q0…q<k-1> e l0…l<k-1>
// SPIKE-CAS <at> <n> <tag>         E2: n incrementi con set condizionale e ritentativi, e n incrementi normali
// SPIKE-TAKE <at> <k> <tag>        E2: ogni chiave q<i> consumata con get versionata e delete condizionale
// SPIKE-RACE <at> <k> <ruolo>      E2: reader legge l<i>, aspetta e cancella con ifVersion; writer riscrive le pari
// SPIKE-FULL                       E3: store vicino ai 4 MiB, poi le chiamate versionate e la set di pari dimensione
// <at>: l'ora di partenza in ms (Date.now() della shell), così le sessioni in parallelo partono insieme. Il gestore ha
// 10 s di budget: con <at> oltre, Claude Code lo salta e manda il prompt al modello. 7 s dal lancio bastano.
// Lancio: bash .claude/skills/verify/avvia.sh spike/ich-654 ~/.claude/tmp/ich654 -p "SPIKE-…" (report in
// doc/spike-ich654.md).

type Vread = { value: unknown; version: number }
const err = (e: unknown) => (e instanceof Error ? e.message : String(e))
async function attempt<T>(f: () => Promise<T>): Promise<{ ok: T } | { error: string }> {
  try {
    return { ok: await f() }
  } catch (e) {
    return { error: err(e) }
  }
}
async function sleepUntil($: EngineInterface, at: number) {
  const now = await $.clock.now()
  if (at > now) await $.clock.sleep(at - now)
}
const vget = ($: EngineInterface, key: string) => $.store.get(key, { isVersioned: true }) as Promise<Vread>

async function reset($: EngineInterface) {
  for (const k of await $.store.keys()) await $.store.delete(k)
}

async function api($: EngineInterface) {
  const out: Record<string, unknown> = {}
  await $.store.delete('a')
  out.unset = await vget($, 'a')
  await $.store.set('a', 1)
  const r1 = await vget($, 'a')
  out.afterSet1 = r1
  await $.store.set('a', 2)
  const r2 = await vget($, 'a')
  out.afterSet2 = r2
  out.deleteStale = await $.store.delete('a', { ifVersion: r1.version })
  out.valueAfterDeleteStale = await $.store.get('a')
  out.setStale = await $.store.set('a', 3, { ifVersion: r1.version })
  out.valueAfterSetStale = await $.store.get('a')
  const ok = await $.store.set('a', 3, { ifVersion: r2.version })
  out.setOk = ok
  out.readAfterSetOk = await vget($, 'a')
  out.deleteOk = await $.store.delete('a', { ifVersion: ok.version })
  out.valueAfterDeleteOk = await $.store.get('a')
  // ABA: dopo delete e una set normale dello stesso valore, la versione vecchia vale ancora?
  await $.store.set('a', 3)
  out.abaRead = await vget($, 'a')
  out.abaDeleteOld = await $.store.delete('a', { ifVersion: ok.version })
  out.abaValue = await $.store.get('a')
  // ifVersion 0: solo con la chiave assente.
  await $.store.delete('b')
  out.claim1 = await $.store.set('b', 'x', { ifVersion: 0 })
  out.claim2 = await $.store.set('b', 'y', { ifVersion: 0 })
  out.bValue = await $.store.get('b')
  out.deleteUnset = await $.store.delete('zz', { ifVersion: 0 })
  // Stabilità della versione senza scritture, anche dopo una get normale.
  out.read1 = await vget($, 'b')
  out.read2 = await vget($, 'b')
  await $.store.get('b')
  out.read3 = await vget($, 'b')
  out.keys = await $.store.keys()
  // Costo: 200 get e delete normali contro 200 get versionate e delete condizionali, store piccolo.
  const N = 200
  for (let i = 0; i < N; i++) await $.store.set(`t${i}`, i)
  let t = await $.clock.now()
  for (let i = 0; i < N; i++) {
    await $.store.get(`t${i}`)
    await $.store.delete(`t${i}`)
  }
  const plainMs = (await $.clock.now()) - t
  for (let i = 0; i < N; i++) await $.store.set(`t${i}`, i)
  t = await $.clock.now()
  let notDeleted = 0
  for (let i = 0; i < N; i++) {
    const r = await vget($, `t${i}`)
    if (!(await $.store.delete(`t${i}`, { ifVersion: r.version })).isDeleted) notDeleted++
  }
  const condMs = (await $.clock.now()) - t
  out.cost = { n: N, plainMs, condMs, notDeleted }
  await $.store.set('res:api', out)
  return out
}

async function cas($: EngineInterface, at: number, n: number, tag: string) {
  const entered = await $.clock.now()
  await sleepUntil($, at)
  const t0 = await $.clock.now()
  let retries = 0
  for (let i = 0; i < n; i++) {
    for (;;) {
      const r = await vget($, 'count')
      await $.clock.sleep(5)
      if ((await $.store.set('count', Number(r.value ?? 0) + 1, { ifVersion: r.version })).isSet) break
      retries++
    }
    // Lo stesso incremento senza condizione, come lo spike ICH-191 §1: perde scritture.
    const p = Number((await $.store.get('plain')) ?? 0)
    await $.clock.sleep(5)
    await $.store.set('plain', p + 1)
  }
  const r = { tag, n, retries, entered, t0, ms: (await $.clock.now()) - t0 }
  await $.store.set(`res:cas-${tag}`, r)
  return r
}

async function take($: EngineInterface, at: number, k: number, tag: string) {
  const entered = await $.clock.now()
  await sleepUntil($, at)
  const t0 = await $.clock.now()
  // Ogni sessione parte da una chiave diversa: la somma dei codici del tag, modulo k. Con i tag s1…s4 e k = 30 le
  // partenze sono 14, 15, 16 e 17, vicine: le sessioni vanno quasi in fila (doc/spike-ich654.md, E2).
  const shift = [...tag].reduce((h, c) => h + c.charCodeAt(0), 0) % k
  const won: number[] = []
  const missed: number[] = []
  const absent: number[] = []
  for (let j = 0; j < k; j++) {
    const i = (j + shift) % k
    const r = await vget($, `q${i}`)
    if (r.value === undefined) {
      absent.push(i)
      continue
    }
    await $.clock.sleep(2)
    ;((await $.store.delete(`q${i}`, { ifVersion: r.version })).isDeleted ? won : missed).push(i)
  }
  const r = { tag, entered, t0, end: await $.clock.now(), won, missed, absent }
  await $.store.set(`res:take-${tag}`, r)
  return r
}

// La finestra di ICH-264: reader legge tutte le l<i> all'ora at e le cancella con ifVersion all'ora at + 400 ms;
// writer, all'ora at + 150 ms, riscrive con una set normale le l<i> pari. Atteso: le pari restano con { n: 2 }.
async function race($: EngineInterface, at: number, k: number, role: string) {
  if (role === 'writer') {
    await sleepUntil($, at + 150)
    for (let i = 0; i < k; i += 2) await $.store.set(`l${i}`, { n: 2 })
    const r = { role, wrote: Math.ceil(k / 2), at: await $.clock.now() }
    await $.store.set('res:race-writer', r)
    return r
  }
  await sleepUntil($, at)
  const read: Vread[] = []
  for (let i = 0; i < k; i++) read.push(await vget($, `l${i}`))
  const readAt = await $.clock.now()
  await sleepUntil($, at + 400)
  const deleted: number[] = []
  const refused: number[] = []
  for (const [i, r] of read.entries()) ((await $.store.delete(`l${i}`, { ifVersion: r.version })).isDeleted ? deleted : refused).push(i)
  const left: Record<string, unknown> = {}
  for (const key of await $.store.keys()) if (key.startsWith('l')) left[key] = await $.store.get(key)
  const r = { role, readAt, deleteAt: await $.clock.now(), deleted, refused, left }
  await $.store.set('res:race-reader', r)
  return r
}

async function full($: EngineInterface) {
  await reset($)
  const meta = { startedAt: 1765000000000, seenAt: 1765000000000, root: '/w' }
  // meta: scritta solo con set normali; vk: già letta con la versione prima di riempire lo store.
  await $.store.set('meta', meta)
  await $.store.set('vk', 'v')
  const vk = await vget($, 'vk')
  // La pad più lunga che lo store accetta, a 16 caratteri di precisione.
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
  await $.store.set('pad', 'x'.repeat(lo))
  const out: Record<string, unknown> = { padLen: lo, vkBefore: vk }
  out.newKey = await attempt(() => $.store.set('probe', 'y'.repeat(64)))
  out.vreadNeverVersioned = await attempt(() => vget($, 'meta'))
  // R8, prova (1) di ICH-653: la scheda riscritta con un seenAt di pari cifre.
  out.sameSizeMeta = await attempt(() => $.store.set('meta', { ...meta, seenAt: meta.seenAt + 1 }))
  const vreadVk = await attempt(() => vget($, 'vk'))
  out.vreadVk = vreadVk
  const now = 'ok' in vreadVk ? vreadVk.ok.version : vk.version
  out.setIfVk = await attempt(() => $.store.set('vk', 'w', { ifVersion: now }))
  const cur = await attempt(() => vget($, 'vk'))
  out.deleteIfVk = await attempt(() => $.store.delete('vk', { ifVersion: 'ok' in cur ? cur.ok.version : now }))
  out.newKeyAfterDelete = await attempt(() => $.store.set('probe', 'y'.repeat(64)))
  await $.store.delete('pad')
  await $.store.set('res:full', out)
  return out
}

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const m = /^\s*SPIKE-([A-Z]+)((?: \S+)*)\s*$/.exec(e.text)
    if (!m) return next(e)
    const [, name, rest = ''] = m
    const a = rest.trim().split(/\s+/).filter(Boolean)
    const at = Number(a[0])
    const tag = a[2] ?? ''
    let r: unknown
    // Un errore torna nel testo scartato: nel kit un gestore che lancia viene saltato senza dire perché.
    try {
      if (name === 'RESET') r = await reset($)
      else if (name === 'API') r = await api($)
      else if (name === 'PLAIN') r = await $.store.set(a[0] ?? 'c', { x: 1 })
      // Solo la lettura versionata, senza scritture: dice se la lettura da sola riscrive il file.
      else if (name === 'VPEEK') r = await vget($, a[0] ?? 'c')
      else if (name === 'VREAD') {
        r = { tag: a[0], read: await vget($, 'c'), at: await $.clock.now() }
        await $.store.set(`res:vread-${a[0]}`, r)
      } else if (name === 'SEED') {
        await reset($)
        const k = Number(a[0])
        await $.store.set('count', 0)
        await $.store.set('plain', 0)
        for (let i = 0; i < k; i++) await $.store.set(`q${i}`, { i })
        for (let i = 0; i < k; i++) await $.store.set(`l${i}`, { n: 1 })
        r = { seeded: k }
      } else if (name === 'CAS') r = await cas($, at, Number(a[1]), tag)
      else if (name === 'TAKE') r = await take($, at, Number(a[1]), tag)
      else if (name === 'RACE') r = await race($, at, Number(a[1]), tag)
      else if (name === 'FULL') r = await full($)
      else return next(e)
    } catch (x) {
      return { drop: `spike ICH-654 ${name} errore: ${err(x)}` }
    }
    return { drop: `spike ICH-654 ${name}: ${JSON.stringify(r ?? null)}` }
  })
}
