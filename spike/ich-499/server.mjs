// Spike ICH-499: misure con hindsight.service riavviato o fermo. LO LANCIA L'UTENTE: ferma il server di produzione.
// Uso: bun spike/ich-499/server.mjs controlli|freddo|giu
//   controlli  solo i controlli, senza toccare il servizio
//   freddo     8 riavvii: 3 sessioni avviate durante l'avvio del server, 5 appena /health risponde 200
//   giu        servizio fermo: 2 sessioni con Trinity, 3 senza, una sessione interattiva con due domande
// Il server torna attivo anche se lo script muore: `restart` lo finisce systemd, e prima di `stop` un timer di systemd
// è armato per riaccenderlo dopo 15 minuti.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { CWD, ROOT, SERVER, comando, esamina, eventi, log, memoria, misura, pagine, pulisciSettings, scrivi, transcript } from './comune.mjs'

const UNIT = 'hindsight.service'
const TIMER = 'ich499-riaccende'
const run = (...a) => spawnSync(a[0], a.slice(1), { encoding: 'utf8' })
const systemctl = (...a) => run('systemctl', '--user', ...a)
const salute = () => fetch(`${SERVER}/health`, { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false)
const json = path => fetch(`${SERVER}/v1/default${path}`, { signal: AbortSignal.timeout(5000) }).then(r => r.json())

async function pronto(da, limite = 180_000) {
  while (Date.now() - da < limite) {
    if (await salute()) return Date.now() - da
    await Bun.sleep(100)
  }
  throw new Error(`il server non risponde dopo ${limite / 1000} s`)
}

async function controlli() {
  // Il backup (pg_dump) vuole il server attivo: mai durante, né se parte entro mezz'ora.
  if (systemctl('is-active', 'hindsight-backup.service').stdout.trim() !== 'inactive') throw new Error('backup in corso o fallito: riprova quando ha finito')
  const prossimo = Number(/=@(\d+)/.exec(systemctl('show', 'hindsight-backup.timer', '--timestamp=unix', '-p', 'NextElapseUSecRealtime').stdout)?.[1]) * 1000
  if (!(prossimo - Date.now() > 30 * 60_000)) throw new Error(`backup alle ${prossimo ? new Date(prossimo).toLocaleTimeString('it-IT') : '?'}: riprova quando ha finito`)
  if (!existsSync(`${ROOT}/loop/STOP`)) throw new Error('loop/STOP manca: il loop non è in pausa')
  memoria()
  if (!(await salute())) throw new Error('il server non è attivo')
  for (const { bank_id } of (await json('/banks')).banks)
    for (const stato of ['pending', 'processing']) {
      const { total } = await json(`/banks/${encodeURIComponent(bank_id)}/operations?status=${stato}&limit=1`)
      if (total > 0) throw new Error(`${bank_id}: ${total} operazioni ${stato}: riprova più tardi`)
    }
}

async function freddo() {
  for (const [i, tipo] of ['avvio', 'pronto', 'pronto', 'avvio', 'pronto', 'pronto', 'avvio', 'pronto'].entries()) {
    await controlli()
    const prima = await pagine()
    log(`riavvio ${i + 1}/8 (${tipo})`)
    const r = systemctl('restart', UNIT)
    if (r.status !== 0) throw new Error(`restart fallito: ${r.stderr.trim()}`)
    const t0 = Date.now()
    const attesa = pronto(t0)
    if (tipo === 'pronto') await attesa
    // Durante l'avvio le pagine non si possono leggere: il confronto prima e dopo il riavvio sta nella riga -server.
    const s = await misura(`freddo-${tipo}`, { cwd: CWD.trinity }, { conPagine: tipo === 'pronto' })
    const ms = await attesa
    const stabile = JSON.stringify(prima) === JSON.stringify(await pagine())
    scrivi({ gruppo: `freddo-${tipo}-server`, session: s.session, server_pronto_ms: ms, sessione_partita_ms: s.inizio - t0, pagine_stabili: stabile })
    log(`server pronto dopo ${ms} ms, sessione partita a ${s.inizio - t0} ms${stabile ? '' : ', PAGINE CAMBIATE'}`)
  }
}

async function interattiva() {
  const session = crypto.randomUUID()
  const tmux = (...a) => run('tmux', '-L', 'hsverify', ...a)
  const risposte = () => transcript(session).filter(r => r.type === 'assistant' && r.message?.content?.some(c => c.type === 'text')).length
  const finche = async (cosa, limite) => {
    const da = Date.now()
    while (Date.now() - da < limite) {
      if (cosa()) return Date.now() - da
      await Bun.sleep(500)
    }
    return null
  }
  const inizio = Date.now()
  tmux('new-session', '-d', '-s', 'v', '-x', '200', '-y', '50', `bun ${import.meta.dirname}/corsa.mjs repl trinity ${session}`)
  const evento = await finche(() => eventi(session).some(e => e.event === 'knowledge_page'), 90_000)
  const turni = []
  for (const [i, parola] of ['uno', 'due'].entries()) {
    tmux('send-keys', '-t', 'v', '-l', `Reply only: ${parola}`)
    await Bun.sleep(500)
    tmux('send-keys', '-t', 'v', 'Enter')
    turni.push(await finche(() => risposte() > i, 90_000))
  }
  tmux('kill-server')
  await Bun.sleep(1500)
  const r = { gruppo: 'giu-interattiva', session, inizio, evento_dopo_ms: evento, risposta_dopo_ms: turni, ...esamina(session) }
  scrivi(r)
  log(`interattiva: evento dopo ${evento} ms, risposte dopo ${turni.join(' e ')} ms, ${r.kp.map(k => `${k.outcome}/${k.reason} wait=${k.wait_ms}`).join()}`)
}

async function giu() {
  await controlli()
  const t = run('systemd-run', '--user', `--unit=${TIMER}`, '--on-active=15min', 'systemctl', '--user', 'start', UNIT)
  if (t.status !== 0) throw new Error(`timer di riaccensione non armato, non fermo il server: ${t.stderr.trim()}`)
  const riaccendi = () => systemctl('start', UNIT)
  process.on('exit', riaccendi)
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(130))
  log('timer armato (15 min), fermo il server')
  const da = Date.now()
  try {
    const r = systemctl('stop', UNIT)
    if (r.status !== 0 || (await salute())) throw new Error(`il server risponde ancora: ${r.stderr.trim()}`)
    for (let i = 0; i < 2; i++) await misura('giu-trinity', { cwd: CWD.trinity }, { conPagine: false })
    for (let i = 0; i < 3; i++) await misura('giu-solo', { cwd: CWD.fuori, trinity: false }, { conPagine: false })
    await interattiva()
  } finally {
    riaccendi()
    const ms = await pronto(Date.now())
    systemctl('stop', `${TIMER}.timer`)
    log(`server riacceso, /health 200 dopo ${ms} ms; fermo in tutto ${Math.round((Date.now() - da) / 1000)} s`)
  }
}

const lavoro = { controlli, freddo, giu }[process.argv[2]]
if (!lavoro) {
  console.error('uso: bun spike/ich-499/server.mjs controlli|freddo|giu')
  process.exit(2)
}
process.on('exit', pulisciSettings)
comando({}) // il file dei settings si può scrivere: meglio saperlo prima di toccare il servizio
try {
  await lavoro()
  log(`PASS ${process.argv[2]}`)
} catch (e) {
  log(`FAIL ${process.argv[2]}: ${e.message}`)
  process.exitCode = 1
}
