import type { EngineInterface, Register } from 'claude-code'

// Spike ICH-571, usa-e-getta. Scrive solo nel proprio $.store.
// "SPIKE-STORE <kb> <n> [par]": svuota lo store, scrive una chiave pad di <kb> KiB e <n> chiavi s:spike:k<i>, poi
// misura keys() e le delete (in serie, o in parallelo con "par"). Fuori da session.end il tempo dei $ non pesa sul
// budget del hook, quindi è il costo puro dello store. Il risultato va nella chiave results e nel messaggio.
// "SPIKE-END <kb> <n>": prepara lo store allo stesso modo e arma session.end, che cancella le chiavi in serie come
// clearKeys della mod (la scheda per ultima) e scrive end-result. Con la catena tagliata end-result manca: le chiavi
// rimaste nel file dicono fin dove è arrivato.
const KEEP = new Set(['results'])
const PREFIX = 's:spike:'

async function prepare($: EngineInterface, kb: number, n: number) {
  for (const k of await $.store.keys()) if (!KEEP.has(k)) await $.store.delete(k)
  if (kb > 0) await $.store.set('pad', 'x'.repeat(kb * 1024))
  const t0 = await $.clock.now()
  for (let i = 0; i < n; i++) await $.store.set(`${PREFIX}k${i}`, { i, note: 'chiave di prova della sessione' })
  await $.store.set(`${PREFIX}meta`, { startedAt: t0, seenAt: t0, root: null })
  return (await $.clock.now()) - t0
}

async function measure($: EngineInterface, kb: number, n: number, par: boolean) {
  const setMs = await prepare($, kb, n)
  const t0 = await $.clock.now()
  const keys = await $.store.keys()
  const keysMs = (await $.clock.now()) - t0
  const own = keys.filter(k => k.startsWith(PREFIX))
  const per: number[] = []
  const t1 = await $.clock.now()
  if (par) await Promise.all(own.map(k => $.store.delete(k)))
  else
    for (const k of own) {
      const a = await $.clock.now()
      await $.store.delete(k)
      per.push((await $.clock.now()) - a)
    }
  const deleteMs = (await $.clock.now()) - t1
  const left = (await $.store.keys()).filter(k => k.startsWith(PREFIX)).length
  const sorted = [...per].sort((x, y) => x - y)
  const r = {
    kb,
    n,
    mode: par ? 'par' : 'seq',
    setMs,
    keysMs,
    deleteMs,
    perMax: sorted.at(-1) ?? null,
    perP50: sorted[Math.floor(sorted.length / 2)] ?? null,
    left,
  }
  const results = ((await $.store.get('results')) as unknown[] | undefined) ?? []
  await $.store.set('results', [...results, r])
  return r
}

async function endClear($: EngineInterface, budget: { readonly ms: number; readonly remainingMs: number }) {
  const budgetMs = budget.ms
  const remainingMs = budget.remainingMs
  const t0 = await $.clock.now()
  const keys = await $.store.keys()
  const keysMs = (await $.clock.now()) - t0
  let deleted = 0
  for (const k of keys) if (k.startsWith(PREFIX) && k !== `${PREFIX}meta`) await $.store.delete(k), deleted++
  await $.store.delete(`${PREFIX}meta`)
  const totalMs = (await $.clock.now()) - t0
  await $.store.set('end-result', { budgetMs, remainingMs, remainingAfterMs: budget.remainingMs, keysMs, deleted, totalMs })
}

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const m = /^\s*SPIKE-(STORE|END) (\d+) (\d+)(?: (par))?\s*$/.exec(e.text)
    if (!m) return next(e)
    const [, name, kb, n, par] = m
    if (name === 'STORE') {
      const r = await measure($, Number(kb), Number(n), par === 'par')
      return { drop: `spike ICH-571: ${JSON.stringify(r)}` }
    }
    const setMs = await prepare($, Number(kb), Number(n))
    await $.store.set('end-armed', true)
    return { drop: `spike ICH-571: session.end armato con ${n} chiavi e ${kb} KiB (scritte in ${setMs} ms)` }
  })

  on('session.end', async ($, e, next) => {
    if ((await $.store.get('end-armed')) === true) {
      await $.store.delete('end-armed')
      await endClear($, next.budget)
    }
    return next(e)
  })
}
