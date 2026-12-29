// Spike ICH-500: avvia Claude Code per un caso, con Trinity acceso e la mod installata in ~/.claude/mods.
//   REPL, da tmux:  bun spike/ich-500/sessione.mjs <caso> ["primo prompt"]
//   claude -p:      bun spike/ich-500/sessione.mjs <caso> -p
// L'id finisce con PROVA: osserva.mjs salta queste sessioni.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { idProva } from '../ich-505/avvii.mjs'
import { HOME, VERO, caso, leggiJson } from './casi.mjs'

const [nome, primo] = process.argv.slice(2)
const c = caso(nome)
const libera = Number(/MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024
if (libera < 2048) throw new Error(`memoria libera ${Math.round(libera)} MB, sotto 2048: mi fermo`)

// Copia di prova del progetto: stesso remote e stesso file di config del legacy. Il repo vero non si tocca.
if (!existsSync(`${c.cwd}/.git`)) {
  const git = (dir, ...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).stdout.trim()
  mkdirSync(c.cwd, { recursive: true, mode: 0o700 })
  git(c.cwd, 'init', '-q')
  git(c.cwd, 'remote', 'add', 'origin', c.radice ? git(c.radice, 'remote', 'get-url', 'origin') : `https://github.com/ichelema/${c.progetto}.git`)
  if (c.radice && c.progetto !== 'Trinity') copyFileSync(`${c.radice}/hindsight.config.json`, `${c.cwd}/hindsight.config.json`)
}
// Un caso ripetuto riparte da zero.
rmSync(c.dir, { recursive: true, force: true })
for (const d of [c.dir, c.logs, c.cache]) {
  mkdirSync(d, { recursive: true, mode: 0o700 })
  chmodSync(d, 0o700)
}
const options = {
  knowledge_page_mode: 'off', recall_mode: 'off', retain_mode: 'off', failcheck_mode: 'shadow',
  failcheck_window_hours: c.ore, api_base: c.api, debug_log_dir: c.logs, ...c.opzioni,
}
writeFileSync(`${c.dir}/settings.json`, JSON.stringify({ pluginConfigs: { 'hindsight-mod@inline': { options } } }), { mode: 0o600 })

// L'indirizzo del server del legacy sta nel blocco bank, senza una variabile sua: per il server finto gli si dà una copia
// della sua config con il solo api_base cambiato. HS_CONFIG_FILE sostituisce anche il file del progetto.
let configLegacy = {}
if (c.apiLegacy !== VERO) {
  const cfg = leggiJson(realpathSync(`${HOME}/.claude/skills/trinity/hindsight.config.json`))
  writeFileSync(`${c.dir}/legacy.config.json`, JSON.stringify({ ...cfg, bank: { ...cfg.bank, api_base: c.apiLegacy } }), { mode: 0o600 })
  configLegacy = { HS_CONFIG_FILE: `${c.dir}/legacy.config.json` }
}

const session = idProva()
writeFileSync(`${c.dir}/sessione.json`, JSON.stringify({ caso: nome, session, inizio: Date.now(), p: primo === '-p' }))
// Senza tool e senza MCP: l'avviso del legacy chiede di «ri-sottomettere» i retain, e il modello scriverebbe nel bank vero.
const argv = ['claude', ...(primo === '-p' ? ['-p'] : primo ? [primo] : []), '--session-id', session, '--strict-mcp-config', '--settings', `${c.dir}/settings.json`,
  '--model', 'haiku', '--append-system-prompt', 'Unless the user asks for the Agent tool, reply with the single word "ok" and nothing else.', '--tools', c.tools ?? '']
const env = {
  ...process.env, CLAUDE_CODE_PLUGIN_DIRS: `${HOME}/.claude/mods`, XDG_CACHE_HOME: c.cache,
  HS_CFG_FAILCHECK_ENABLED: 'true', HS_CFG_FAILCHECK_WINDOW_HOURS: String(c.ore), ...configLegacy,
}
const stdin = primo === '-p' ? new TextEncoder().encode('Reply only: ok') : 'inherit'
process.exit(await Bun.spawn(argv, { cwd: c.cwd, env, stdin, stdout: 'inherit', stderr: 'inherit' }).exited)
