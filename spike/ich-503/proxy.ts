// Spike ICH-503, riusato da ICH-507: proxy in sola lettura davanti al server Hindsight di produzione.
// Uso: bun spike/ich-503/proxy.ts <cartella privata sotto ~/.claude/tmp/>
// - Ascolta su 127.0.0.1:18897 e inoltra a 127.0.0.1:8888 solo POST /v1/default/banks/<bank>/memories/recall per i
//   bank di ALLOWED; tutto il resto riceve 403 e resta nel registro. Nessun redirect seguito (redirect: 'manual').
// - Registro dei metadati in <dir>/proxy.jsonl (append, 0600): istante, metodo, percorso, stato, ms a monte, byte.
// - Con ICH503_BODIES=1 salva anche i corpi delle risposte in <dir>/corpi.jsonl (0600): contengono testi di memorie,
//   quindi la cartella resta privata (0700) e si cancella a fine prova.
// - Con il file <dir>/muto il proxy non risponde (server muto) per MUTE_MS, poi chiude con 504.
// - Fermare il proxy = porta chiusa.
import { appendFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs'

const PORT = 18897
const UPSTREAM = 'http://127.0.0.1:8888'
const ALLOWED = new Set(['trinity-project', 'hindsight-mod'])
const MUTE_MS = 40_000

const dir = process.argv[2]
if (!dir || !dir.startsWith(`${process.env.HOME}/.claude/tmp/`)) {
  console.error('proxy: la cartella deve stare sotto ~/.claude/tmp/')
  process.exit(2)
}
mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)
const bodies = process.env.ICH503_BODIES === '1'

const append = (name: string, row: unknown) => appendFileSync(`${dir}/${name}`, `${JSON.stringify(row)}\n`, { mode: 0o600 })
const allowed = (method: string, path: string) => {
  const m = /^\/v1\/default\/banks\/([^/]+)\/memories\/recall$/.exec(path)
  return method === 'POST' && m !== null && ALLOWED.has(m[1])
}

Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  idleTimeout: 0,
  async fetch(req) {
    const t = Date.now()
    const url = new URL(req.url)
    const path = url.pathname
    const base = { ts: new Date(t).toISOString(), method: req.method, path, query: url.search !== '' }
    if (!allowed(req.method, path) || url.search !== '') {
      append('proxy.jsonl', { ...base, status: 403, ms: 0, blocked: true })
      return new Response('{"detail":"ich503 proxy: percorso non ammesso"}', { status: 403 })
    }
    if (existsSync(`${dir}/muto`)) {
      append('proxy.jsonl', { ...base, status: null, mute: true })
      await Bun.sleep(MUTE_MS)
      append('proxy.jsonl', { ts: new Date().toISOString(), method: req.method, path, status: 504, mute_end: true })
      return new Response('', { status: 504 })
    }
    const body = await req.arrayBuffer()
    try {
      const res = await fetch(`${UPSTREAM}${path}`, {
        method: 'POST',
        headers: { 'content-type': req.headers.get('content-type') ?? 'application/json' },
        body,
        redirect: 'manual',
      })
      const text = await res.text()
      const ms = Date.now() - t
      append('proxy.jsonl', { ...base, status: res.status, ms, bytes: Buffer.byteLength(text) })
      if (bodies) append('corpi.jsonl', { ts: base.ts, path, status: res.status, body: text })
      return new Response(text, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } })
    } catch (err) {
      append('proxy.jsonl', { ...base, status: 502, ms: Date.now() - t, error: String(err) })
      return new Response('', { status: 502 })
    }
  },
})
console.log(`proxy: in ascolto su 127.0.0.1:${PORT} → ${UPSTREAM}, registro in ${dir}/proxy.jsonl, corpi ${bodies ? 'sì' : 'no'}`)
