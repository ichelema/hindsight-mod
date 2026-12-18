// Spike ICH-503, riusato da ICH-507: un processo `claude -p` per prompt, con hindsight-mod e il cronometro.
// Uso: bun spike/ich-503/corsa.mjs <gruppo> <cartella sotto ~/.claude/tmp/ich503/> [id,id,...]
//   gruppo reali  → i 60 prompt reali delle golden (gruppo reali-trinity), un bank: trinity-project
//   gruppo gold   → le 18 domande gold (gruppo gold-multibank), due bank: hindsight-mod,trinity-project con Voyage
//   gruppo veri   → i prompt di ICH503_PROMPT (file di prompt-veri.mjs), ognuno nella cartella del suo progetto, con
//                   la mod installata in ~/.claude/mods e i bank della config (auto,core). Ogni prompt lascia una
//                   sessione nella cronologia vera del progetto (`/resume`): gli id sono in mappa.jsonl
//   Con un elenco di id si fanno solo quelli. Un riscaldamento (il primo id con un prompt di almeno 24 caratteri,
//   ripetuto) precede la corsa e non conta.
// Ambiente: ICH503_MODO (live|shadow, default live), ICH503_OPZIONI in più (vedi lancia.sh), ICH503_RISCALDA=0 per
// saltare il riscaldamento, ICH503_SISTEMA per il system prompt aggiunto. Il prompt passa da stdin: niente shell né a
// capo persi.
// Scrive <cartella>/mappa.jsonl: id, session, riscaldamento, exit, durata del processo. Log esplicito su stdout.
import { appendFileSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

const [gruppo, dir, scelta] = process.argv.slice(2)
const GRUPPI = {
  reali: { esiti: 'reali-trinity', banks: 'trinity-project', chiavi: 'anthropic' },
  gold: { esiti: 'gold-multibank', banks: 'hindsight-mod,trinity-project', chiavi: 'anthropic,voyage' },
  veri: { banks: null, chiavi: 'anthropic,voyage' },
}
const g = GRUPPI[gruppo]
if (!g || !dir || (gruppo === 'veri' && !process.env.ICH503_PROMPT)) {
  console.error('uso: bun spike/ich-503/corsa.mjs reali|gold|veri <cartella> [id,id,...] (veri vuole ICH503_PROMPT)')
  process.exit(2)
}
const root = new URL('../../', import.meta.url).pathname
const lancia = `${root}spike/ich-503/lancia.sh`
const modo = process.env.ICH503_MODO ?? 'live'
const righe =
  gruppo === 'veri'
    ? readFileSync(process.env.ICH503_PROMPT, 'utf8').trim().split('\n').map(l => JSON.parse(l))
    : readFileSync(`${root}fixtures/hs-golden/esiti.jsonl`, 'utf8')
        .trim()
        .split('\n')
        .map(l => JSON.parse(l))
        .filter(r => r.group === g.esiti && r.file)
const testo = r => r.text ?? JSON.parse(readFileSync(`${root}fixtures/hs-golden/hindsight-recall/${r.file}`, 'utf8')).stdin.prompt
let ids = [...new Set(righe.map(r => r.id))]
if (scelta) ids = scelta.split(',').filter(id => ids.includes(id))
const opzioni = [`"recall_mode":"${modo}"`, g.banks && `"recall_banks":"${g.banks}"`, process.env.ICH503_OPZIONI].filter(Boolean).join(',')
// La risposta del modello arriva dopo l'hook e non entra nelle misure: una parola sola accorcia il processo.
// ICH503_SISTEMA la cambia, per esempio una risposta lunga che tiene aperta la sessione oltre un recall staccato.
const sistema = process.env.ICH503_SISTEMA ?? 'Reply with the single word "ok" and nothing else.'

// Il riscaldamento è il primo prompt che arriva al recall: sotto i 24 caratteri (recall_min_prompt_chars) la mod salta
// il recall e non scalda né il server né il filtro.
const scalda = ids.find(id => [...testo(righe.find(x => x.id === id)).trim()].length >= 24) ?? ids[0]
const lista = process.env.ICH503_RISCALDA === '0' ? ids.map(id => [id, false]) : [[scalda, true], ...ids.map(id => [id, false])]
console.log(`corsa: AVVIO gruppo=${gruppo} modo=${modo} bank=${g.banks} prompt=${ids.length} cartella=${dir}`)
let falliti = 0
for (const [i, [id, riscaldamento]] of lista.entries()) {
  const r = righe.find(x => x.id === id)
  const session = randomUUID()
  const t = Date.now()
  const p = Bun.spawn(['bash', lancia, dir, '-p', '--tools', '', '--session-id', session, '--output-format', 'json', '--append-system-prompt', sistema], {
    stdin: new TextEncoder().encode(testo(r)),
    stdout: 'pipe',
    stderr: 'pipe',
    env: { ...process.env, ICH503_OPZIONI: opzioni, ICH503_CHIAVI: g.chiavi, ...(gruppo === 'veri' ? { ICH503_MOD: 'installata', ICH503_CWD: r.cwd } : {}) },
  })
  const timer = setTimeout(() => p.kill(), 180_000)
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  const exit = await p.exited
  clearTimeout(timer)
  const ms = Date.now() - t
  let costo = null
  try {
    costo = JSON.parse(out).total_cost_usd ?? null
  } catch {}
  const dove = gruppo === 'veri' ? { progetto: r.progetto, strato: r.strato } : {}
  appendFileSync(`${dir}/mappa.jsonl`, `${JSON.stringify({ id, session, riscaldamento, modo, banks: g.banks, ...dove, exit, processo_ms: ms, costo_usd: costo })}\n`)
  if (exit !== 0) {
    falliti += 1
    console.log(`corsa: [${i + 1}/${lista.length}] ${id} ERRORE exit=${exit} ${err.trim().split('\n').slice(-3).join(' | ')}`)
  } else console.log(`corsa: [${i + 1}/${lista.length}] ${id}${riscaldamento ? ' (riscaldamento)' : ''} exit=0 ${ms} ms`)
}
console.log(`corsa: ${falliti === 0 ? 'PASS' : 'FAIL'} processi=${lista.length} falliti=${falliti}`)
process.exit(falliti === 0 ? 0 : 1)
