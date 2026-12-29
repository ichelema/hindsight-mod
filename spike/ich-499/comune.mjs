// Spike ICH-499: sessioni di prova di Claude Code con Trinity (legacy) e la mod installata in ~/.claude/mods, e lettura
// di ciò che lasciano: evento knowledge_page nel log della mod, blocco del legacy nel transcript.
// I testi delle pagine non finiscono mai in righe.jsonl: solo lunghezze, posizioni e hash.
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { basename, resolve } from 'node:path'
import { HEADER, cp, sha } from './testo.mjs'

export const HOME = process.env.HOME
export const DIR = `${HOME}/.claude/tmp/ich499`
export const LOGS = `${DIR}/logs`
export const ROOT = spawnSync('git', ['-C', import.meta.dirname, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).stdout.trim().replace(/\/\.git$/, '')
export const TRINITY = realpathSync(`${HOME}/.claude/skills/trinity`)
export const SERVER = 'http://127.0.0.1:8888'
export const PROXY = 'http://127.0.0.1:18899'
export const CWD = { trinity: TRINITY, fuori: `${DIR}/fuori` }
// Il checkout dello spike, anche un worktree: lì sta hindsight-mod.json prima del merge.
export const QUI = resolve(import.meta.dirname, '../..')
const PAGINE = [['trinity-project', 'user-profile'], ['trinity-project', 'project-conventions']]

// Le cartelle delle prove: le crea chi lancia sessioni o il proxy, non chi legge soltanto.
export function prepara() {
  for (const d of [DIR, LOGS, CWD.fuori]) {
    mkdirSync(d, { recursive: true, mode: 0o700 })
    chmodSync(d, 0o700)
  }
}

export const log = s => console.log(`${new Date().toISOString().slice(11, 19)} ${s}`)

// Le righe JSON di un testo; le altre si saltano.
const json = testo => testo.split('\n').flatMap(l => {
  try {
    return [JSON.parse(l)]
  } catch {
    return []
  }
})
export const jsonl = path => (existsSync(path) ? json(readFileSync(path, 'utf8')) : [])

// Copia di prova di un progetto (ICH-798): cartella git con lo stesso remote, il hindsight.config.json del legacy e il
// hindsight-mod.json della mod, quello del progetto se c'è, altrimenti con le chiavi delle pagine del file del legacy
// (spec comandi §14). Il repo vero non si tocca. Senza radice: un progetto con un remote il cui bank non esiste.
export function copiaProgetto(radice) {
  const remote = radice ? git(radice, 'remote', 'get-url', 'origin') : 'https://github.com/ichelema/senza-bank-798.git'
  const bank = remote.split(/[/:]/).pop().replace(/\.git$/, '')
  const dir = `${DIR}/progetti/${radice ? basename(radice) : bank}`
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  spawnSync('git', ['init', '-q', dir])
  git(dir, 'remote', 'add', 'origin', remote)
  if (!radice) return { dir, bank, pagine: [] }
  const vecchio = JSON.parse(readFileSync(`${radice}/hindsight.config.json`, 'utf8'))
  copyFileSync(`${radice}/hindsight.config.json`, `${dir}/hindsight.config.json`)
  if (existsSync(`${radice}/hindsight-mod.json`)) copyFileSync(`${radice}/hindsight-mod.json`, `${dir}/hindsight-mod.json`)
  else {
    const { mental_models, mental_models_inject_ids } = vecchio
    writeFileSync(`${dir}/hindsight-mod.json`, JSON.stringify({ mental_models, mental_models_inject_ids }))
  }
  return { dir, bank, pagine: vecchio.mental_models.map(m => [bank, m.id]) }
}

// Hash di name + content di ogni pagina: last_refreshed_at non vede una PATCH a mano.
export async function pagine(altre = []) {
  return Object.fromEntries(await Promise.all([...PAGINE, ...altre].map(async ([bank, id]) => {
    const r = await fetch(`${SERVER}/v1/default/banks/${bank}/mental-models/${id}?detail=content`, { signal: AbortSignal.timeout(5000) }).catch(() => null)
    const j = r?.ok ? await r.json() : null
    return [`${bank}/${id}`, j ? sha(`${j.name}\0${j.content}`) : null]
  })))
}

const git = (dir, ...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).stdout.trim()
const stato = dir => `${git(dir, 'rev-parse', '--short', 'HEAD')}:${sha(git(dir, 'status', '--short', '--', '.'))}`
// Il legacy e la mod si caricano dai due working tree: un commit a metà corsa cambia ciò che si misura.
// La mod è quella del link in ~/.claude/mods, che può puntare a un worktree; senza link (gruppo base) il checkout principale.
const LINK = `${HOME}/.claude/mods/hindsight-mod`
const versioni = () => ({ trinity: stato(TRINITY), mod: stato(existsSync(LINK) ? realpathSync(LINK) : `${ROOT}/hindsight-mod`) })

export function memoria() {
  const libera = Number(/MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024
  if (libera < 2048) throw new Error(`memoria libera ${Math.round(libera)} MB, sotto 2048: mi fermo`)
}

// Un file solo: le sessioni girano una alla volta.
const SETTINGS = `${DIR}/settings.json`
const settings = api => {
  const options = {
    knowledge_page_mode: 'shadow', recall_mode: 'off', retain_mode: 'off', failcheck_mode: 'off',
    debug_log_dir: LOGS, api_base: `${api}/v1/default`,
  }
  writeFileSync(SETTINGS, JSON.stringify({ pluginConfigs: { 'hindsight-mod@inline': { options } } }), { mode: 0o600 })
  return SETTINGS
}
export const pulisciSettings = () => rmSync(SETTINGS, { force: true })

// trinity: false esclude Trinity (settings dell'utente non letti), quindi nessun hook lento sotto la mod.
// vera: true lascia alla mod le opzioni di /config (ICH-505).
export function comando({ session, api = SERVER, trinity = true, vera = false, args = [] }) {
  prepara()
  return {
    argv: ['claude', ...(trinity ? [] : ['--setting-sources', 'project,local']), '--strict-mcp-config', ...(vera ? [] : ['--settings', settings(api)]),
      '--model', 'haiku', '--tools', '', ...(session ? ['--session-id', session] : []), ...args],
    // CLAUDE_CODE_PLUGIN_DIRS sta nei settings dell'utente: senza, con trinity: false, la mod installata non si carica.
    env: { ...process.env, CLAUDE_CODE_PLUGIN_DIRS: `${HOME}/.claude/mods`, HS_CFG_FAILCHECK_ENABLED: 'false' },
  }
}

// Una sessione claude -p con una risposta di una parola. Restituisce init, risposta e tempi.
export async function sessione({ cwd, session = randomUUID(), args = [], ...resto }) {
  memoria()
  const { argv, env } = comando({ session: args.includes('--resume') ? undefined : session, args: ['-p', '--output-format', 'stream-json', '--verbose',
    '--append-system-prompt', 'Reply with the single word "ok" and nothing else.', ...args], ...resto })
  const inizio = Date.now()
  const p = Bun.spawn(argv, { cwd, env, stdin: new TextEncoder().encode('Reply only: ok'), stdout: 'pipe', stderr: 'pipe' })
  const timer = setTimeout(() => p.kill(), 180_000)
  const [out, err] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text()])
  const exit = await p.exited
  clearTimeout(timer)
  const righe = json(out)
  const init = righe.find(r => r.type === 'system' && r.subtype === 'init')
  const result = righe.find(r => r.type === 'result')
  const nomi = (init?.plugins ?? []).map(x => x.name)
  return {
    session: init?.session_id ?? session, inizio, processo_ms: Date.now() - inizio, exit,
    claude: init?.claude_code_version ?? null, mod: nomi.filter(n => n === 'hindsight-mod').length, trinity: nomi.includes('trinity'),
    mcp: (init?.mcp_servers ?? []).length, risposta_ok: result?.is_error === false && /ok/i.test(result?.result ?? ''),
    ...(exit === 0 ? {} : { errore: err.trim().split('\n').slice(-2).join(' | ').slice(0, 300) }),
  }
}

// Gli eventi di una sessione in ordine di tempo: i nomi dei file non lo danno (`-2.jsonl` viene prima di `.jsonl`).
export const eventi = (session, logs = LOGS) => (existsSync(logs) ? readdirSync(logs) : []).filter(f => f.includes(session.slice(0, 8)))
  .flatMap(f => jsonl(`${logs}/${f}`)).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))

export function transcript(session) {
  const base = `${HOME}/.claude/projects`
  const d = readdirSync(base).find(x => existsSync(`${base}/${x}/${session}.jsonl`))
  return d ? jsonl(`${base}/${d}/${session}.jsonl`) : []
}

// Contesto che gli hook di SessionStart mettono nella sessione, dal transcript: additionalContext e stdout di ogni hook.
export function contesto(session) {
  return transcript(session).filter(r => r.type === 'attachment' && r.attachment?.hookEvent === 'SessionStart').flatMap(({ attachment: a }) =>
    [a.content ?? ''].flat().filter(t => t !== '').map(t => ({ da: (a.command ?? a.type).split('/').pop().replace(/"/g, ''), t: String(t) })))
}

const titoli = t => [...t.matchAll(/^### /gm)].length

export function confronta(mod, legacy) {
  if (mod === legacy) return { uguali: true, code_point: cp(mod), hash: sha(mod) }
  const [a, b] = [Array.from(mod), Array.from(legacy)]
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return { uguali: false, prima_differenza: i, mod: { code_point: a.length, hash: sha(mod), titoli: titoli(mod) }, legacy: { code_point: b.length, hash: sha(legacy), titoli: titoli(legacy) } }
}

// Esame di una sessione: l'ultimo evento knowledge_page dopo `dopo` (ms) contro il blocco del legacy.
export function esamina(session, dopo = 0) {
  const ev = eventi(session).filter(e => Date.parse(e.ts) >= dopo)
  const kp = ev.filter(e => e.event === 'knowledge_page')
  const e = kp.at(-1)
  const ctx = contesto(session)
  const blocchi = ctx.filter(x => x.t.includes(HEADER))
  // Nessuna pagina per tutti e due è un esito uguale solo se la mod ha letto il server (empty), non se non era pronto.
  const nessuna = e?.outcome === 'empty' && blocchi.length === 0
  return {
    session_start: ev.filter(x => x.event === 'session_start').length,
    shadow: ev.filter(x => x.event === 'config').at(-1)?.flags?.knowledge_page_mode ?? null,
    kp: kp.map(({ text, ts, event, ...r }) => ({ ...r, redatto: cp(text) !== r.chars })),
    blocchi_nel_contesto: blocchi.length,
    contesto: ctx.map(x => `${x.da}:${sha(x.t)}`).sort(),
    confronto: nessuna ? { uguali: true, code_point: 0 } : e && e.text !== '' && blocchi.length > 0 ? confronta(e.text, blocchi[0].t) : null,
  }
}

export const scrivi = riga => appendFileSync(`${DIR}/righe.jsonl`, `${JSON.stringify(riga)}\n`, { mode: 0o600 })
export const leggi = (nome = 'righe') => jsonl(`${DIR}/${nome}.jsonl`)

// Una sessione che prova qualcosa: ha risposto, le pagine e il codice erano fermi, una sola mod in shadow, un evento.
export const valida = (r, { trinity = true } = {}) =>
  r.exit === 0 && r.risposta_ok && r.stabile && r.trinity === trinity && r.mod === 1 && r.shadow === 'shadow' && r.kp.length === 1

// Una misura completa: pagine e versioni prima e dopo; se cambiano, la coppia non vale e si rifà (una volta).
// unica: la misura dipende dal server appena riavviato o fermo. Leggere le pagine prima lo scalderebbe, e un secondo giro
// troverebbe un altro stato: qui si guardano solo le versioni, le pagine le controlla chi chiama.
export async function misura(gruppo, opzioni, { unica = false, altre = [] } = {}) {
  for (let giro = 1; ; giro++) {
    const prima = { v: versioni(), p: unica ? null : await pagine(altre) }
    const s = await sessione(opzioni)
    const dopo = { v: versioni(), p: unica ? null : await pagine(altre) }
    const stabile = JSON.stringify(prima) === JSON.stringify(dopo)
    const r = { gruppo, giro, stabile, ...s, ...esamina(s.session, s.inizio), pagine: dopo.p, versioni: dopo.v }
    scrivi(r)
    const k = r.kp.at(-1)
    log(`${gruppo} exit=${r.exit} ${k ? `${k.outcome}${k.reason ? `/${k.reason}` : ''} attempts=${k.attempts} wait=${k.wait_ms} ms=${k.ms}` : 'nessun evento'} banks=${k?.banks ?? '-'} chars=${k?.chars ?? '-'} uguali=${r.confronto?.uguali ?? '-'} blocchi=${r.blocchi_nel_contesto} contesto=${r.contesto.length}/${sha(r.contesto.join())} mod=${r.mod} ok=${r.risposta_ok}${stabile ? '' : ' INSTABILE'}`)
    if (stabile || unica || giro === 2) return r
  }
}
