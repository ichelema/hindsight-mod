// Spike ICH-499: sessioni di prova con il server attivo. Uso: bun spike/ich-499/corsa.mjs <gruppo> [n]
//   base      n sessioni in Trinity prima di installare la mod (contesto di confronto)
//   trinity | fuori   n sessioni startup nel repo di Trinity o fuori da git; PASS solo se ogni blocco è uguale a quello
//             del legacy
//   progetto [n] [radice...]   lo stesso in una copia di prova di ogni progetto (default: questo repo)
//   vuoto     lo stesso in un progetto il cui bank non esiste: PASS se né la mod né il legacy danno pagine
//   ripresa   attraverso proxy.mjs: startup di controllo, resume, fork, startup di controllo
//   repl <trinity|fuori> <session> [solo]   sessione interattiva (da tmux); `solo` = senza il plugin Trinity
//   esamina <session> [ms]       esame di una sessione interattiva dal suo id
import { CWD, PROXY, QUI, comando, copiaProgetto, esamina, leggi, log, misura, pulisciSettings, scrivi, valida } from './comune.mjs'

const [gruppo, a, b, c] = process.argv.slice(2)
const radici = process.argv.slice(4)
process.on('exit', () => gruppo !== 'esamina' && pulisciSettings())
const richieste = da => leggi('proxy').filter(r => Date.parse(r.ts) >= da).length

if (gruppo === 'repl') {
  const { argv, env } = comando({ session: b, trinity: c !== 'solo' })
  process.exit(await Bun.spawn(argv, { cwd: CWD[a], env, stdio: ['inherit', 'inherit', 'inherit'] }).exited)
} else if (gruppo === 'esamina') {
  console.log(JSON.stringify(esamina(a, Number(b ?? 0)), null, 1))
} else if (gruppo === 'ripresa') {
  const passo = async (nome, args) => {
    const da = Date.now()
    const r = await misura(nome, { cwd: CWD.trinity, api: PROXY, args })
    const n = richieste(da)
    scrivi({ gruppo: `${nome}-richieste`, session: r.session, richieste: n })
    log(`${nome}: richieste al proxy ${n}, session_start nella finestra ${r.session_start}, eventi knowledge_page ${r.kp.length}`)
    return r
  }
  const prima = await passo('controllo', [])
  await passo('resume', ['--resume', prima.session])
  await passo('fork', ['--resume', prima.session, '--fork-session'])
  await passo('controllo', [])
} else if (['base', 'trinity', 'fuori', 'progetto', 'vuoto'].includes(gruppo)) {
  const n = Number(a ?? 1)
  if (!Number.isSafeInteger(n) || n < 1) {
    console.error(`corsa: n deve essere un intero maggiore di 0, non «${a}»`)
    process.exit(2)
  }
  const dove = gruppo === 'progetto' ? (radici.length ? radici : [QUI]).map(copiaProgetto)
    : gruppo === 'vuoto' ? [copiaProgetto()]
    : [{ dir: CWD[gruppo] ?? CWD.trinity }]
  const totale = n * dove.length
  log(`AVVIO ${gruppo} n=${n}${dove[0].bank ? ` bank=${dove.map(d => d.bank)}` : ''}`)
  let [nonValide, uguali] = [0, 0]
  for (const d of dove) for (let i = 0; i < n; i++) {
    const r = await misura(d.bank ? `${gruppo}-${d.bank}` : gruppo, { cwd: d.dir }, { altre: d.pagine })
    if (gruppo === 'base' ? !(r.exit === 0 && r.stabile && r.trinity && r.mod === 0) : !valida(r)) nonValide++
    if (r.confronto?.uguali) uguali++
  }
  const pass = nonValide === 0 && (gruppo === 'base' || uguali === totale)
  log(`${pass ? 'PASS' : 'FAIL'} ${gruppo}: sessioni ${totale}, non valide ${nonValide}${gruppo === 'base' ? '' : `, blocchi uguali ${uguali}/${totale}`}`)
  process.exitCode = pass ? 0 : 1
} else {
  console.error('uso: vedi la testata di corsa.mjs')
  process.exitCode = 2
}
