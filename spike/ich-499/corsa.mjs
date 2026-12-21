// Spike ICH-499: sessioni di prova con il server attivo. Uso: bun spike/ich-499/corsa.mjs <gruppo> [n]
//   base      n sessioni in Trinity prima di installare la mod (contesto di confronto)
//   trinity | fuori | progetto   n sessioni startup nel repo di Trinity, fuori da git, in questo repo
//   ripresa   attraverso proxy.mjs: startup di controllo, resume, fork, startup di controllo
//   repl <trinity|fuori> <session> [solo]   sessione interattiva (da tmux); `solo` = senza il plugin Trinity
//   esamina <session> [ms]       esame di una sessione interattiva dal suo id
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { CWD, DIR, PROXY, comando, esamina, log, misura, pulisciSettings, scrivi } from './comune.mjs'

const [gruppo, a, b, c] = process.argv.slice(2)
process.on('exit', () => gruppo !== 'esamina' && pulisciSettings())
const richieste = da => (existsSync(`${DIR}/proxy.jsonl`) ? readFileSync(`${DIR}/proxy.jsonl`, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [])
  .filter(r => Date.parse(r.ts) >= da).length

if (gruppo === 'repl') {
  const { argv, env } = comando({ session: b, trinity: c !== 'solo' })
  process.exit(await Bun.spawn(argv, { cwd: CWD[a], env, stdio: ['inherit', 'inherit', 'inherit'] }).exited)
} else if (gruppo === 'esamina') {
  console.log(JSON.stringify(esamina(a, Number(b ?? 0)), null, 1))
} else if (gruppo === 'ripresa') {
  const passo = async (nome, args, extra = {}) => {
    const da = Date.now()
    const r = await misura(nome, { cwd: CWD.trinity, api: PROXY, args, ...extra })
    const n = richieste(da)
    scrivi({ gruppo: `${nome}-richieste`, session: r.session, richieste: n })
    log(`${nome}: richieste al proxy ${n}, session_start nella finestra ${r.session_start}, eventi knowledge_page ${r.kp.length}`)
    return r
  }
  const prima = await passo('controllo', [], { session: randomUUID() })
  await passo('resume', ['--resume', prima.session])
  await passo('fork', ['--resume', prima.session, '--fork-session'])
  await passo('controllo', [], { session: randomUUID() })
} else if (['base', 'trinity', 'fuori', 'progetto'].includes(gruppo)) {
  const n = Number(a ?? 1)
  log(`AVVIO ${gruppo} n=${n}`)
  let falliti = 0
  for (let i = 0; i < n; i++) {
    const r = await misura(gruppo, { cwd: CWD[gruppo] ?? CWD.trinity })
    const attesa = gruppo === 'base' ? r.mod === 0 : r.mod === 1 && r.shadow === 'shadow' && r.kp.length === 1
    if (!(r.exit === 0 && r.stabile && r.trinity && attesa)) falliti++
  }
  log(`${falliti === 0 ? 'PASS' : 'FAIL'} ${gruppo}: sessioni ${n}, non valide ${falliti}`)
  process.exitCode = falliti === 0 ? 0 : 1
} else {
  console.error('uso: vedi la testata di corsa.mjs')
  process.exitCode = 2
}
