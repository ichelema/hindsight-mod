// Spike ICH-503, riusato da ICH-507: estrae un campione a strati dei prompt digitati dall'utente nei transcript di
// Claude Code di Trinity e di hindsight-mod, per lo shadow con prompt veri.
// Uso: bun spike/ich-503/prompt-veri.mjs <file .jsonl sotto ~/.claude/tmp/> [per progetto, default 20] [seed, default 503]
// Il file d'uscita contiene i testi dei prompt dell'utente: nasce 0600 e non va nel repo. Su stdout solo conteggi.
// Prompt digitati: voci `user` con contenuto testo, non di subagenti (`isSidechain`), non meta, non comandi né
// wrapper (testo che comincia con `<`), non interruzioni. Strati: corto (< 24 caratteri: il recall salta), lungo
// (> 1500: il recall tronca), multiriga, normale.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const [out, perArg, seedArg] = process.argv.slice(2)
if (!out || !out.startsWith(`${process.env.HOME}/.claude/tmp/`)) {
  console.error('uso: bun spike/ich-503/prompt-veri.mjs <file sotto ~/.claude/tmp/> [per progetto] [seed]')
  process.exit(2)
}
const per = Number(perArg ?? 20)
let seed = Number(seedArg ?? 503)
const rnd = () => {
  // mulberry32: stesso seed, stesso campione
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const PROGETTI = [
  { progetto: 'trinity', sigla: 'T', cwd: '/mnt/data/AI/Claude/Trinity', dir: '-mnt-data-AI-Claude-Trinity' },
  { progetto: 'hindsight-mod', sigla: 'H', cwd: '/mnt/data/AI/Claude/hindsight-mod', dir: '-mnt-data-AI-Claude-hindsight-mod' },
]
const QUOTE = { corto: 2, lungo: 2, multiriga: 3 }
const cp = s => [...s].length
const strato = t => (cp(t) < 24 ? 'corto' : cp(t) > 1500 ? 'lungo' : t.includes('\n') ? 'multiriga' : 'normale')

const righe = []
for (const p of PROGETTI) {
  const dir = `${process.env.HOME}/.claude/projects/${p.dir}`
  const visti = new Set()
  const file = readdirSync(dir).filter(f => f.endsWith('.jsonl')).sort()
  for (const f of file)
    for (const l of readFileSync(`${dir}/${f}`, 'utf8').split('\n')) {
      if (!l) continue
      let e
      try {
        e = JSON.parse(l)
      } catch {
        continue
      }
      if (e.type !== 'user' || e.isSidechain || e.isMeta || typeof e.message?.content !== 'string') continue
      const t = e.message.content
      const s = t.trim()
      if (!s || s.startsWith('<') || s.startsWith('[Request interrupted') || s.startsWith('Caveat:') || visti.has(s)) continue
      visti.add(s)
    }
  const per_strato = { corto: [], lungo: [], multiriga: [], normale: [] }
  for (const s of [...visti].sort()) per_strato[strato(s)].push(s)
  const pesca = (xs, n) => {
    const a = [...xs]
    const scelti = []
    while (scelti.length < n && a.length > 0) scelti.push(a.splice(Math.floor(rnd() * a.length), 1)[0])
    return scelti
  }
  const scelti = []
  for (const [s, n] of Object.entries(QUOTE)) for (const t of pesca(per_strato[s], n)) scelti.push([s, t])
  for (const t of pesca(per_strato.normale, per - scelti.length)) scelti.push(['normale', t])
  console.log(
    `prompt-veri: ${p.progetto} sessioni=${file.length} distinti=${visti.size} strati=${Object.entries(per_strato)
      .map(([k, v]) => `${k}:${v.length}`)
      .join(',')} scelti=${scelti.length}`,
  )
  scelti.forEach(([s, t], i) =>
    righe.push({ id: `${p.sigla}${String(i + 1).padStart(2, '0')}`, progetto: p.progetto, cwd: p.cwd, strato: s, caratteri: cp(t), righe: t.split('\n').length, text: t }),
  )
}
writeFileSync(out, righe.map(r => JSON.stringify(r)).join('\n') + '\n', { mode: 0o600 })
console.log(`prompt-veri: scritti ${righe.length} prompt in ${out}`)
