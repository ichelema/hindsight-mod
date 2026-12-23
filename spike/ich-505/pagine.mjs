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
import { randomUUID } from 'node:crypto'
import { CWD, HOME, ROOT, TRINITY, cp, log, memoria, sha } from '../ich-499/comune.mjs'

const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)'
const PROGETTI = `${HOME}/.claude/projects`
const LOGS = `${ROOT}/hindsight-mod/logs`
const INIETTA = ['startup', 'clear', 'compact']
const LENTA_MS = 5000
const dove = x => ({ ...CWD, qui: ROOT })[x] ?? x

const righe = path => readFileSync(path, 'utf8').split('\n').flatMap(l => {
  try {
    return [JSON.parse(l)]
  } catch {
    return []
  }
})

const legacyAcceso = () => JSON.parse(readFileSync(`${TRINITY}/hindsight.config.json`, 'utf8')).mental_models_inject_on_start
const modo = () => JSON.parse(readFileSync(`${HOME}/.claude/settings.json`, 'utf8')).pluginConfigs?.['hindsight-mod@inline']?.options?.knowledge_page_mode ?? 'off'
function stato() {
  const link = `${HOME}/.claude/mods/hindsight-mod`
  return { mod: existsSync(link) ? realpathSync(link) : null, knowledge_page_mode: modo(), legacy: legacyAcceso() }
}

const fileDi = session => readdirSync(PROGETTI).map(d => `${PROGETTI}/${d}/${session}.jsonl`).find(existsSync)
const eventi = session => (existsSync(LOGS) ? readdirSync(LOGS) : []).filter(f => f.includes(session.slice(0, 8))).sort()
  .flatMap(f => righe(`${LOGS}/${f}`)).filter(e => e.event === 'knowledge_page')

// Gli avvii di un transcript: l'origine viene da hookName (SessionStart:<source>), i blocchi dagli allegati fino all'avvio
// dopo. Un fork copia le righe della sessione madre: `da` (ms) tiene solo gli avvii nuovi, gli altri sono ereditati.
export function avvii(rows, da = 0) {
  const out = []
  for (const r of rows) {
    const a = r.attachment
    if (r.type !== 'attachment' || a?.hookEvent !== 'SessionStart') continue
    const t = Date.parse(r.timestamp)
    const source = /^SessionStart:(\w+)/.exec(a.hookName ?? '')?.[1]
    const ultimo = out.at(-1)
    // Righe dello stesso avvio: stessa origine (o senza origine) entro 60 s, il massimo di ensure-up con il server fermo.
    if (!ultimo || (source && ultimo.source && source !== ultimo.source) || t - ultimo.t > 60_000) out.push({ t, source, blocchi: [], errori: 0 })
    const k = out.at(-1)
    k.source ??= source
    if (/error|cancel/i.test(a.type)) k.errori++
    for (const testo of [a.content ?? ''].flat().map(String)) {
      const n = testo.split(HEADER).length - 1
      for (let i = 0; i < n; i++) k.blocchi.push({ chars: cp(testo), hash: sha(testo) })
    }
  }
  return out.filter(k => k.t >= da)
}

// Un avvio con l'evento della mod che lo riguarda: stessa origine, entro 60 s.
const conEvento = (session, lista) => {
  const ev = eventi(session)
  return lista.map(k => {
    const suoi = ev.filter(e => e.source === k.source && Math.abs(Date.parse(e.ts) - k.t) < 60_000)
    return { ...k, eventi: suoi.map(({ mode, outcome, reason, banks, ids, wait_ms, text }) => ({ mode, outcome, reason, banks, ids, wait_ms, hash: text ? sha(text) : null })) }
  })
}
const descrivi = k => `${new Date(k.t).toISOString().slice(11, 19)} ${k.source ?? '?'} blocchi=${k.blocchi.length} ${k.blocchi.map(b => `${b.chars}/${b.hash}`).join(',') || '-'} errori=${k.errori} mod=${k.eventi.map(e => `${e.mode}:${e.outcome}${e.reason ? `/${e.reason}` : ''}:${e.wait_ms}ms:${e.hash ?? '-'}`).join(',') || 'nessun evento'}`

// Chi ha dato il blocco: i due testi sono uguali, quindi decidono l'evento injected della mod e l'interruttore del legacy.
export const autore = (k, legacy) => (k.eventi.some(e => e.outcome === 'injected' && k.blocchi.some(b => b.hash === e.hash)) ? 'mod' : legacy && k.blocchi.length ? 'legacy' : 'nessuno')

const ambiente = { ...process.env, HS_CFG_FAILCHECK_ENABLED: 'false' }
const base = ['claude', '--strict-mcp-config', '--model', 'haiku', '--tools', '']
async function sessione(cwd, args) {
  memoria()
  const da = Date.now()
  const p = Bun.spawn([...base, '-p', '--output-format', 'stream-json', '--verbose', '--append-system-prompt', 'Reply with the single word "ok" and nothing else.', ...args],
    { cwd, env: ambiente, stdin: new TextEncoder().encode('Reply only: ok'), stdout: 'pipe', stderr: 'pipe' })
  const timer = setTimeout(() => p.kill(), 180_000)
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  const exit = await p.exited
  clearTimeout(timer)
  const init = out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l)).find(r => r.type === 'system' && r.subtype === 'init')
  const nomi = (init?.plugins ?? []).map(x => x.name)
  const session = init?.session_id
  const file = session && fileDi(session)
  const nuovi = file ? conEvento(session, avvii(righe(file), da)) : []
  return { session, exit, claude: init?.claude_code_version, mod: nomi.filter(n => n === 'hindsight-mod').length, trinity: nomi.includes('trinity'), nuovi, err: err.trim().slice(0, 300) }
}

const [comando, ...a] = process.argv.slice(2)
const esito = (ok, testo) => {
  log(`${ok ? 'PASS' : 'FAIL'} ${testo}`)
  process.exitCode = ok ? 0 : 1
}

if (comando === 'stato') {
  console.log(JSON.stringify(stato()))
} else if (comando === 'nuova') {
  const [atteso, cartella, n = '1'] = a
  const s = stato()
  log(`AVVIO nuova atteso=${atteso} ${JSON.stringify(s)}`)
  let buone = 0
  for (let i = 0; i < Number(n); i++) {
    const r = await sessione(dove(cartella), ['--session-id', randomUUID()])
    const k = r.nuovi[0]
    const ok = r.exit === 0 && r.trinity && r.nuovi.length === 1 && k.source === 'startup' && k.blocchi.length === 1 && k.errori === 0
      && autore(k, s.legacy) === atteso && (atteso === 'legacy' || (r.mod === 1 && !s.legacy))
    if (ok) buone++
    log(`${cartella} ${r.session} claude=${r.claude} mod=${r.mod} exit=${r.exit} ${r.nuovi.map(descrivi).join(' | ')}${r.err ? ` stderr=${r.err}` : ''}`)
  }
  esito(buone === Number(n), `nuova ${cartella}: ${buone}/${n} con un solo blocco, dato da ${atteso}`)
} else if (comando === 'ripresa') {
  const cwd = dove(a[0])
  const prima = await sessione(cwd, ['--session-id', randomUUID()])
  const resume = await sessione(cwd, ['--resume', prima.session])
  const fork = await sessione(cwd, ['--resume', prima.session, '--fork-session'])
  for (const [nome, r] of Object.entries({ prima, resume, fork })) log(`${nome} ${r.session} mod=${r.mod} exit=${r.exit} ${r.nuovi.map(descrivi).join(' | ') || 'nessun avvio nel transcript'}`)
  const zero = r => r.exit === 0 && r.mod === 1 && r.nuovi.every(k => k.blocchi.length === 0 && k.eventi.length === 0)
  esito(prima.nuovi[0]?.blocchi.length === 1 && zero(resume) && zero(fork) && fork.session !== prima.session, 'ripresa: nessun blocco nuovo con resume e fork')
} else if (comando === 'repl') {
  process.exit(await Bun.spawn([...base, '--session-id', a[1]], { cwd: dove(a[0]), env: ambiente, stdio: ['inherit', 'inherit', 'inherit'] }).exited)
} else if (comando === 'esamina') {
  const file = fileDi(a[0])
  if (!file) throw new Error(`nessun transcript per ${a[0]}`)
  for (const k of conEvento(a[0], avvii(righe(file), a[1] ? Date.parse(a[1]) : 0))) console.log(descrivi(k))
} else if (comando === 'osserva') {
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
      const rows = righe(path)
      // --setting-sources project,local toglie Trinity e le opzioni dell'utente: niente inject-core-behavior.sh, non conta.
      if (!rows.some(r => r.attachment?.command?.includes('inject-core-behavior.sh'))) continue
      const lista = conEvento(session, avvii(rows, da))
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
} else if (comando !== undefined) {
  console.error('uso: vedi la testata di pagine.mjs')
  process.exitCode = 2
}
