// CLI dei benchmark della mod (spec/benchmark/spec.md §1): fuori dalla mod, non entra nel manifest e non registra hook.
// Costruisce porte, file e dati veri e chiama il core. Lancio: mise run bench -- gate [...] | filtro [...] | recall [...] | rapporto <dir> [...]
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, truncateSync, writeFileSync, writeSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { main, type RunFiles } from '../hindsight-mod/src/core/bench/run'
import type { ClockPort, HttpPort } from '../hindsight-mod/src/ports/ports'

const ROOT = join(import.meta.dir, '..')

// HttpPort su fetch di Bun. Il segnale scade un secondo dopo il timeout della chiamata: fetchWithin vince sempre la
// gara e dà timeout; l'abort libera solo la richiesta rimasta in volo. Nessun redirect seguito: un 3xx arriva com'è e
// il core lo conta come errore tecnico (decisione A8).
export const bunHttp = (timeoutMs: number): HttpPort => ({
  fetch: async (url, init) => {
    const r = await fetch(url, { method: init?.method, headers: init?.headers, body: init?.body, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs + 1000) })
    return { status: r.status, ok: r.ok, text: await r.text() }
  },
})

export const clock: ClockPort = {
  now: async () => Date.now(),
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  after: (ms, fn) => {
    const t = setTimeout(fn, ms)
    return { cancel: () => clearTimeout(t) }
  },
  every: (ms, fn) => {
    const t = setInterval(fn, ms)
    return { cancel: () => clearInterval(t) }
  },
}

// Scritture sincrone: una riga aggiunta è intera anche con molte righe in volo.
const files: RunFiles = {
  list: async path => (existsSync(path) && statSync(path).isDirectory() ? readdirSync(path) : null),
  exists: async path => existsSync(path),
  mkdir: async dir => {
    mkdirSync(dirname(dir), { recursive: true })
    mkdirSync(dir, { mode: 0o700 })
  },
  read: async path => new Uint8Array(readFileSync(path)),
  write: async (path, text) => {
    const tmp = `${path}.tmp-${process.pid}`
    writeFileSync(tmp, text)
    renameSync(tmp, path)
  },
  append: async (path, text, mode) => appendFileSync(path, text, mode === undefined ? undefined : { mode }),
  truncate: async (path, bytes) => truncateSync(path, bytes),
}

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const dataFile = (rel: string) => {
  const bytes = readFileSync(join(ROOT, rel))
  return { text: bytes.toString('utf8'), sha256: sha(bytes) }
}

if (import.meta.main) {
  // Ctrl+C: le righe già scritte restano, nessun riepilogo (§4).
  process.on('SIGINT', () => process.exit(130))
  const version: string = JSON.parse(readFileSync(join(ROOT, 'hindsight-mod/.claude-plugin/plugin.json'), 'utf8')).version
  const code = await main(process.argv.slice(2), process.env, {
    http: (_provider, timeoutMs) => bunHttp(timeoutMs),
    clock,
    // Scritture sincrone: process.exit qui sotto non tronca il rapporto su una pipe.
    out: t => void writeSync(1, t),
    err: t => void writeSync(2, t),
    files,
    home: homedir(),
    version,
    dataset: async () => ({
      'windows.jsonl': dataFile('fixtures/jev2/windows.jsonl'),
      'retain_labels.jsonl': dataFile('fixtures/jev2/retain_labels.jsonl'),
      'split.json': dataFile('fixtures/jev2/split.json'),
    }),
    fixture: async rel => dataFile(rel),
    riferimento: async () => ({
      gate: readFileSync(join(ROOT, 'doc/benchmark-modelli/gate.jsonl'), 'utf8'),
      riepilogo: readFileSync(join(ROOT, 'doc/benchmark-modelli/riepilogo.json'), 'utf8'),
    }),
    riferimentoFiltro: async () => readFileSync(join(ROOT, 'doc/benchmark-modelli/filtro.jsonl'), 'utf8'),
  })
  // Gli sleep dei timeout già vinti dalle risposte restano in coda fino a 20 s: l'uscita non li aspetta.
  process.exit(code)
}
