// Spike ICH-499: sessioni di prova di Claude Code con Trinity (legacy) e la mod installata in ~/.claude/mods, e lettura
// di ciò che lasciano: evento knowledge_page nel log della mod, blocco del legacy nel transcript.
// I testi delle pagine non finiscono mai in righe.jsonl: solo lunghezze, posizioni e hash.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'

export const HOME = process.env.HOME
export const DIR = `${HOME}/.claude/tmp/ich499`
export const LOGS = `${DIR}/logs`
export const ROOT = spawnSync('git', ['-C', import.meta.dirname, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).stdout.trim().replace(/\/\.git$/, '')
export const TRINITY = realpathSync(`${HOME}/.claude/skills/trinity`)
export const SERVER = 'http://127.0.0.1:8888'
export const PROXY = 'http://127.0.0.1:18899'
export const CWD = { trinity: TRINITY, fuori: `${DIR}/fuori`, progetto: ROOT }
const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)\n\n'
const PAGINE = [['trinity-project', 'user-profile'], ['trinity-project', 'project-conventions'], ['hindsight-mod', 'recurring-learnings']]

for (const d of [DIR, LOGS, CWD.fuori]) {
  mkdirSync(d, { recursive: true, mode: 0o700 })
  chmodSync(d, 0o700)
}

export const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16)
export const cp = s => Array.from(s).length
export const log = s => console.log(`${new Date().toISOString().slice(11, 19)} ${s}`)

const jsonl = path => readFileSync(path, 'utf8').split('\n').flatMap(l => {
  try {
    return [JSON.parse(l)]
  } catch {
    return []
  }
})

// Hash di name + content di ogni pagina: last_refreshed_at non vede una PATCH a mano.
export async function pagine() {
  const out = {}
  for (const [bank, id] of PAGINE) {
    const r = await fetch(`${SERVER}/v1/default/banks/${bank}/mental-models/${id}?detail=content`, { signal: AbortSignal.timeout(5000) }).catch(() => null)
    const j = r?.ok ? await r.json() : null
    out[id] = j ? sha(`${j.name}\0${j.content}`) : null
  }
  return out
}

const git = (dir, ...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).stdout.trim()
// Il legacy e la mod si caricano dai due working tree: un commit a metà corsa cambia ciò che si misura.
export const versioni = () => ({
  trinity: `${git(TRINITY, 'rev-parse', '--short', 'HEAD')}:${sha(git(TRINITY, 'status', '--short'))}`,
  mod: `${git(ROOT, 'rev-parse', '--short', 'HEAD')}:${sha(git(ROOT, 'status', '--short', '--', 'hindsight-mod'))}`,
})

export function memoria() {
  const libera = Number(/MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024
  if (libera < 2048) throw new Error(`memoria libera ${Math.round(libera)} MB, sotto 2048: mi fermo`)
}

const settings = api => {
  const path = `${DIR}/settings-${api === PROXY ? 'proxy' : 'diretto'}.json`
  const options = {
    knowledge_page_mode: 'shadow', recall_mode: 'off', retain_mode: 'off', failcheck_mode: 'off',
    debug_log_dir: LOGS, api_base: `${api}/v1/default`,
  }
  writeFileSync(path, JSON.stringify({ pluginConfigs: { 'hindsight-mod@inline': { options } } }), { mode: 0o600 })
  return path
}

// trinity: false esclude Trinity (settings dell'utente non letti), quindi nessun hook lento sotto la mod.
export function comando({ session, api = SERVER, trinity = true, args = [] }) {
  return {
    argv: ['claude', ...(trinity ? [] : ['--setting-sources', 'project,local']), '--strict-mcp-config', '--settings', settings(api),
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
  const righe = out.split('\n').flatMap(l => {
    try {
      return [JSON.parse(l)]
    } catch {
      return []
    }
  })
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

export const eventi = session => readdirSync(LOGS).filter(f => f.includes(session.slice(0, 8))).sort().flatMap(f => jsonl(`${LOGS}/${f}`))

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
  const blocchi = ctx.filter(x => x.t.includes(HEADER.trim()))
  return {
    session_start: ev.filter(x => x.event === 'session_start').length,
    shadow: ev.filter(x => x.event === 'config').at(-1)?.flags?.knowledge_page_mode ?? null,
    kp: kp.map(({ text, ts, event, ...r }) => ({ ...r, redatto: cp(text) !== r.chars })),
    blocchi_nel_contesto: blocchi.length,
    contesto: ctx.map(x => `${x.da}:${sha(x.t)}`).sort(),
    confronto: e && e.text !== '' && blocchi.length > 0 ? confronta(e.text, blocchi[0].t) : null,
  }
}

export const scrivi = riga => appendFileSync(`${DIR}/righe.jsonl`, `${JSON.stringify(riga)}\n`, { mode: 0o600 })
export const leggi = () => (existsSync(`${DIR}/righe.jsonl`) ? jsonl(`${DIR}/righe.jsonl`) : [])
export const pulisciSettings = () => {
  for (const f of ['settings-proxy.json', 'settings-diretto.json']) rmSync(`${DIR}/${f}`, { force: true })
}

// Una misura completa: pagine e versioni prima e dopo; se cambiano, la coppia non vale e si rifà (una volta).
export async function misura(gruppo, opzioni, { conPagine = true, extra = {} } = {}) {
  for (let giro = 1; ; giro++) {
    const prima = { v: versioni(), p: conPagine ? await pagine() : null }
    const s = await sessione(opzioni)
    const dopo = { v: versioni(), p: conPagine ? await pagine() : null }
    const stabile = JSON.stringify(prima) === JSON.stringify(dopo)
    const r = { gruppo, giro, stabile, ...s, ...esamina(s.session, s.inizio), pagine: dopo.p, versioni: dopo.v, ...extra }
    scrivi(r)
    const k = r.kp.at(-1)
    log(`${gruppo} exit=${r.exit} ${k ? `${k.outcome}${k.reason ? `/${k.reason}` : ''} attempts=${k.attempts} wait=${k.wait_ms} ms=${k.ms}` : 'nessun evento'} uguali=${r.confronto?.uguali ?? '-'} blocchi=${r.blocchi_nel_contesto} contesto=${r.contesto.length}/${sha(r.contesto.join())} mod=${r.mod} ok=${r.risposta_ok}${stabile ? '' : ' INSTABILE'}`)
    if (stabile || giro === 2) return r
  }
}
