// Spike ICH-505: chi dà le knowledge page, e quante volte, con la configurazione vera (/config e Trinity). Sola lettura:
// nessuna opzione della mod da --settings. Uso: bun spike/ich-505/pagine.mjs <comando>
//   stato                                 link della mod, opzione in settings.json, interruttore del legacy
//   nuova <mod|legacy> <trinity|qui|fuori|cartella> [n]   n sessioni claude -p nuove; PASS se ognuna ha un solo blocco,
//                                         dato da chi è atteso
//   ripresa <cartella>                    startup, resume e fork: nessun blocco nuovo negli ultimi due
//   repl <cartella> <session>             sessione interattiva (da tmux)
//   esamina <session> [ISO]               avvii di una sessione, con i blocchi di ognuno
//   osserva <ISO>                         sessioni vere dopo quel momento: PASS se nessuna anomalia
// I testi delle pagine non si stampano mai: solo numero, lunghezza e hash.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { CWD, HOME, ROOT, TRINITY, comando, eventi, jsonl, log, sessione, transcript } from '../ich-499/comune.mjs'
import { autore, avvii, conEventi } from './avvii.mjs'

const PROGETTI = `${HOME}/.claude/projects`
const LOGS = `${ROOT}/hindsight-mod/logs`
const INIETTA = ['startup', 'clear', 'compact']
const LENTA_MS = 5000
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

const pagineLog = session => eventi(session, LOGS).filter(e => e.event === 'knowledge_page')
const descrivi = k => `${new Date(k.t).toISOString().slice(11, 19)} ${k.source ?? '?'} blocchi=${k.blocchi.length} ${k.blocchi.map(b => `${b.chars}/${b.hash}`).join(',') || '-'} errori=${k.errori} mod=${k.eventi.map(e => `${e.mode}:${e.outcome}${e.reason ? `/${e.reason}` : ''}:${e.wait_ms}ms:${e.hash ?? '-'}`).join(',') || 'nessun evento'}`

// Una sessione claude -p con le opzioni di /config: righe, avvii ed eventi nati dopo il suo lancio.
async function prova(cwd, args = []) {
  const r = await sessione({ cwd, args, vera: true })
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
  const { argv, env } = comando({ session: a[1], vera: true })
  process.exit(await Bun.spawn(argv, { cwd: dove(a[0]), env, stdio: ['inherit', 'inherit', 'inherit'] }).exited)
} else if (cosa === 'esamina') {
  const rows = transcript(a[0])
  if (rows.length === 0) throw new Error(`nessun transcript per ${a[0]}`)
  for (const k of conEventi(avvii(rows, { da: a[1] ? Date.parse(a[1]) : 0 }), pagineLog(a[0]))) console.log(descrivi(k))
} else if (cosa === 'osserva') {
  const da = Date.parse(a[0])
  if (Number.isNaN(da)) throw new Error('osserva: serve un momento ISO')
  log(`AVVIO osserva da ${new Date(da).toISOString()} ${JSON.stringify(stato())}`)
  const conta = { sessioni: 0, avvii: 0 }
  const anomalie = []
  for (const d of readdirSync(PROGETTI)) {
    // Le sessioni di prova girano in cartelle temporanee: qui contano solo quelle vere.
    if (/claude-tmp/.test(d)) continue
    for (const f of readdirSync(`${PROGETTI}/${d}`).filter(x => x.endsWith('.jsonl'))) {
      const path = `${PROGETTI}/${d}/${f}`
      if (statSync(path).mtimeMs < da) continue
      const session = f.slice(0, -6)
      const rows = jsonl(path)
      // --setting-sources project,local toglie Trinity e le opzioni dell'utente: niente inject-core-behavior.sh, non conta.
      if (!rows.some(r => r.attachment?.command?.includes('inject-core-behavior.sh'))) continue
      const lista = conEventi(avvii(rows, { da }), pagineLog(session))
      if (lista.some(k => k.source === 'startup')) conta.sessioni++
      for (const k of lista) {
        conta.avvii++
        const e = k.eventi.at(-1)
        const perche = []
        if (k.blocchi.length > 1) perche.push('due blocchi')
        if (k.errori) perche.push('errore di un hook')
        if (INIETTA.includes(k.source)) {
          if (k.eventi.length !== 1) perche.push(`${k.eventi.length} eventi della mod`)
          if (k.blocchi.length === 0) perche.push(e?.outcome === 'empty' ? 'nessuna pagina nel bank del progetto (atteso se il progetto non ne ha)' : 'nessun blocco')
          if (e?.wait_ms > LENTA_MS) perche.push(`attesa ${e.wait_ms} ms`)
        } else if (k.blocchi.length) perche.push('blocco con resume o fork')
        if (perche.length) anomalie.push(`${d} ${session.slice(0, 8)} ${descrivi(k)} -> ${perche.join('; ')}`)
      }
    }
  }
  for (const x of anomalie) console.log(x)
  esito(anomalie.length === 0, `osserva: ${conta.sessioni} sessioni nuove, ${conta.avvii} avvii, ${anomalie.length} da guardare`)
} else {
  console.error('uso: vedi la testata di pagine.mjs')
  process.exitCode = 2
}
