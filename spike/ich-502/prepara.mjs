// Spike ICH-502: copia la mod di questo checkout in ~/.claude/tmp/ich502/mod con un altro nome.
// Perché: il file di $.store e la voce di pluginPanes.asked dipendono dal nome del plugin. Con lo stesso nome la mod
// installata, che gira nelle sessioni vere, raccoglierebbe gli avvisi delle domande perse delle prove.
// Uso: bun spike/ich-502/prepara.mjs (mai con sessioni di prova aperte: --plugin-dir ricarica la mod al salvataggio)
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { basename, resolve } from 'node:path'

export const NOME = 'hindsight-mod-prova'
const SRC = resolve(import.meta.dirname, '../../hindsight-mod')
const DST = `${process.env.HOME}/.claude/tmp/ich502/mod`
const FUORI = ['logs', 'types', 'tests']

if (existsSync(DST)) {
  console.error(`prepara: ${DST} esiste già; toglila a mano prima di rifare la copia`)
  process.exit(2)
}
mkdirSync(DST, { recursive: true, mode: 0o700 })
cpSync(SRC, DST, { recursive: true, filter: p => !FUORI.includes(basename(p)) })
const manifest = `${DST}/.claude-plugin/plugin.json`
writeFileSync(manifest, readFileSync(manifest, 'utf8').replace('"name": "hindsight-mod"', `"name": "${NOME}"`))

const diff = spawnSync('diff', ['-r', ...FUORI.flatMap(x => ['-x', x]), SRC, DST], { encoding: 'utf8' }).stdout
console.log(diff)
const righe = diff.split('\n').filter(l => /^[<>]/.test(l) || l.startsWith('Only in') || l.startsWith('Solo in'))
const ok = righe.length === 2 && righe.every(l => l.includes('"name"')) && JSON.parse(readFileSync(manifest, 'utf8')).name === NOME
console.log(ok ? `PASS: ${DST} differisce solo nel nome` : 'FAIL: la copia non differisce solo nel nome')
process.exit(ok ? 0 : 1)
