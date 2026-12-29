// Spike ICH-505: chi dà le knowledge page, e quante volte, con la configurazione vera (/config e Trinity): nessuna opzione
// della mod da --settings. Uso: bun spike/ich-505/pagine.mjs <comando>
// stato, esamina e osserva leggono soltanto. nuova, ripresa e repl aprono sessioni claude vere, con Trinity e il server
// vero: un agente chiede prima il consenso dell'utente.
//   stato                                 link della mod, opzione in settings.json, interruttore del legacy
//   nuova <mod|legacy> <trinity|qui|fuori|cartella> [n]   n sessioni claude -p nuove; PASS se ognuna ha un solo blocco,
//                                         dato da chi è atteso
//   ripresa <cartella>                    startup, resume e fork: nessun blocco nuovo negli ultimi due
//   repl <cartella> <session>             sessione interattiva (da tmux); l'id finisce con 5a5a05050505, come ogni prova
//   esamina <session> [ISO]               avvii di una sessione e dei suoi subagenti, con i blocchi di ognuno
//   osserva <ISO>                         sessioni vere dopo quel momento: FAIL (exit 1) con un'anomalia, IN CORSO (exit 3)
//                                         prima di 48 ore e 10 sessioni nuove, poi PASS
// I testi delle pagine non si stampano mai: solo numero, lunghezza e hash.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { dirname } from 'node:path'
import { CWD, HOME, ROOT, TRINITY, comando, log, sessione, transcript } from '../ich-499/comune.mjs'
import { eventi, jsonl } from '../ich-499/testo.mjs'
import { ORE, PROVA, SESSIONI, anomalie, autore, avvii, avviiSessione, conEventi, idProva, verdetto } from './avvii.mjs'

const PROGETTI = `${HOME}/.claude/projects`
const LOGS = `${ROOT}/hindsight-mod/logs`
const dove = x => ({ ...CWD, qui: ROOT })[x] ?? x

const leggi = path => JSON.parse(readFileSync(path, 'utf8'))
function stato() {
  const link = `${HOME}/.claude/mods/hindsight-mod`
  return {
    mod: existsSync(link) ? realpathSync(link) : null,
    knowledge_page_mode: leggi(`${HOME}/.claude/settings.json`).pluginConfigs?.['hindsight-mod@inline']?.options?.knowledge_page_mode ?? 'off',
    legacy: leggi(`${TRINITY}/hindsight.config.json`).mental_models_inject_on_start,
  }
}

// I transcript dei subagenti di una sessione.
function subagenti(session) {
  const d = readdirSync(PROGETTI).find(x => existsSync(`${PROGETTI}/${x}/${session}/subagents`))
  const dir = `${PROGETTI}/${d}/${session}/subagents`
  return d ? readdirSync(dir, { recursive: true }).filter(f => /(^|\/)agent-[^/]*\.jsonl$/.test(f)).map(f => jsonl(`${dir}/${f}`)) : []
}

// Una prova lascia anche sessioni senza il suo id: il fork di ripresa e quelle dopo /clear in repl. Si risale la catena.
const madri = (rows, ...via) => rows.filter(r => r.type === 'derived-from').flatMap(r => r.sessions).filter(x => via.includes(x.via)).map(x => x.id)
const nataDaProva = (rows, viste = new Set()) => madri(rows, 'fork', 'clear').some(id =>
  id.endsWith(PROVA) || (!viste.has(id) && nataDaProva(transcript(id), viste.add(id))))

const pagineLog = session => eventi(session, LOGS).filter(e => e.event === 'knowledge_page')
const descrivi = k => `${new Date(k.t).toISOString().slice(11, 19)} ${k.source ?? '?'} blocchi=${k.blocchi.length} ${k.blocchi.map(b => `${b.chars}/${b.hash}`).join(',') || '-'} errori=${k.errori} mod=${k.eventi.map(e => `${e.mode}:${e.outcome}${e.reason ? `/${e.reason}` : ''}:${e.wait_ms}ms:${e.hash ?? '-'}`).join(',') || 'nessun evento'}`

// Una sessione claude -p con le opzioni di /config: righe, avvii ed eventi nati dopo il suo lancio.
async function prova(cwd, args = []) {
  const r = await sessione({ cwd, args, vera: true, session: idProva() })
  const dopo = ts => Date.parse(ts) >= r.inizio
  const kp = pagineLog(r.session).filter(e => dopo(e.ts))
  const rows = transcript(r.session)
  return { ...r, letta: rows.some(x => dopo(x.timestamp)), kp, nuovi: conEventi(avvii(rows, { da: r.inizio }), kp) }
}

const [cosa, ...a] = process.argv.slice(2)
const esito = (ok, testo) => {
  log(`${ok ? 'PASS' : 'FAIL'} ${testo}`)
  process.exitCode = ok ? 0 : 1
}

if (cosa === 'stato') {
  console.log(JSON.stringify(stato()))
} else if (cosa === 'nuova') {
  const [atteso, cartella, n = '1'] = a
  if (!Number.isSafeInteger(Number(n)) || Number(n) < 1) {
    console.error(`nuova: n deve essere un intero maggiore di 0, non «${n}»`)
    process.exit(2)
  }
  const s = stato()
  log(`AVVIO nuova atteso=${atteso} ${JSON.stringify(s)}`)
  let buone = 0
  for (let i = 0; i < Number(n); i++) {
    const r = await prova(dove(cartella))
    const k = r.nuovi[0]
    const ok = r.exit === 0 && r.trinity && r.nuovi.length === 1 && k.source === 'startup' && k.blocchi.length === 1 && k.errori === 0
      && autore(k, s.legacy) === atteso && (atteso === 'legacy' || (r.mod === 1 && !s.legacy))
    if (ok) buone++
    log(`${cartella} ${r.session} claude=${r.claude} mod=${r.mod} exit=${r.exit} ${r.nuovi.map(descrivi).join(' | ')}${r.errore ? ` errore=${r.errore}` : ''}`)
  }
  esito(buone === Number(n), `nuova ${cartella}: ${buone}/${n} con un solo blocco, dato da ${atteso}`)
} else if (cosa === 'ripresa') {
  const cwd = dove(a[0])
  const prima = await prova(cwd)
  const resume = await prova(cwd, ['--resume', prima.session])
  const fork = await prova(cwd, ['--resume', prima.session, '--fork-session'])
  for (const [nome, r] of Object.entries({ prima, resume, fork })) log(`${nome} ${r.session} mod=${r.mod} exit=${r.exit} ${r.nuovi.map(descrivi).join(' | ') || 'nessun avvio nel transcript'}`)
  // letta: senza righe nuove nel transcript «nessun blocco» non proverebbe niente.
  const zero = r => r.exit === 0 && r.mod === 1 && r.letta && r.kp.length === 0 && r.nuovi.every(k => k.blocchi.length === 0 && k.errori === 0)
  esito(prima.nuovi[0]?.blocchi.length === 1 && resume.session === prima.session && zero(resume) && fork.session !== prima.session && zero(fork), 'ripresa: nessun blocco nuovo con resume e fork')
} else if (cosa === 'repl') {
  if (!a[1]?.endsWith(PROVA)) throw new Error(`repl: l'id deve finire con ${PROVA}`)
  const { argv, env } = comando({ session: a[1], vera: true })
  process.exit(await Bun.spawn(argv, { cwd: dove(a[0]), env, stdio: ['inherit', 'inherit', 'inherit'] }).exited)
} else if (cosa === 'esamina') {
  const rows = transcript(a[0])
  if (rows.length === 0) throw new Error(`nessun transcript per ${a[0]}`)
  for (const k of avviiSessione(rows, subagenti(a[0]), pagineLog(a[0]), { da: a[1] ? Date.parse(a[1]) : 0 })) console.log(descrivi(k))
} else if (cosa === 'osserva') {
  const da = Date.parse(a[0])
  if (Number.isNaN(da)) throw new Error('osserva: serve un momento ISO')
  log(`AVVIO osserva da ${new Date(da).toISOString()} ${JSON.stringify(stato())}`)
  let [sessioni, contati] = [0, 0]
  const righe = []
  for (const d of readdirSync(PROGETTI)) {
    // Le prove in cartelle temporanee e quelle con l'id di prova non sono uso normale.
    if (/claude-tmp/.test(d)) continue
    for (const f of readdirSync(`${PROGETTI}/${d}`).filter(x => x.endsWith('.jsonl') && !x.endsWith(`${PROVA}.jsonl`))) {
      const path = `${PROGETTI}/${d}/${f}`
      if (statSync(path).mtimeMs < da) continue
      const session = f.slice(0, -6)
      const rows = jsonl(path)
      // --setting-sources project,local toglie Trinity e le opzioni dell'utente: niente inject-core-behavior.sh, non conta.
      if (!rows.some(r => r.attachment?.command?.includes('inject-core-behavior.sh'))) continue
      if (nataDaProva(rows)) continue
      // Un fork copia le righe della madre con lo stesso uuid; gli eventi stanno nel log della madre, che si guarda da sé.
      const ereditate = new Set(madri(rows, 'fork').flatMap(id => transcript(id).map(r => r.uuid)))
      const suoLog = eventi(session, LOGS)
      const lista = avviiSessione(rows, subagenti(session), suoLog.filter(e => e.event === 'knowledge_page'), { da, ereditate })
      // claude -p non è uso normale: si guarda ma non conta per il minimo di sessioni.
      if (lista.some(k => k.source === 'startup') && rows.find(r => r.entrypoint)?.entrypoint !== 'sdk-cli') sessioni++
      // Il progetto ha pagine sue se ha uno dei due file; in Trinity e fuori da git valgono quelle del core.
      const file = suoLog.findLast(e => e.event === 'config')?.file
      const suoi = file?.status === 'read' || (file?.path && existsSync(`${dirname(file.path)}/hindsight.config.json`))
      for (const k of lista) {
        contati++
        const perche = anomalie(k, suoi || k.eventi.some(e => e.banks.includes('trinity-project')))
        if (perche.length) righe.push(`${d} ${session.slice(0, 8)} ${descrivi(k)} -> ${perche.join('; ')}`)
      }
    }
  }
  for (const x of righe) console.log(x)
  const ore = (Date.now() - da) / 3_600_000
  const v = verdetto({ anomalie: righe.length, sessioni, ore })
  log(`${v} osserva: ${sessioni}/${SESSIONI} sessioni nuove, ${ore.toFixed(1)}/${ORE} ore, ${contati} avvii, ${righe.length} da guardare`)
  process.exitCode = { PASS: 0, FAIL: 1, 'IN CORSO': 3 }[v]
} else {
  console.error('uso: vedi la testata di pagine.mjs')
  process.exitCode = 2
}
