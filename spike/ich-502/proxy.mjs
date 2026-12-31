// Spike ICH-502: proxy fra la mod di prova e il server Hindsight vero, per il solo bank usa-e-getta.
// Uso: bun spike/ich-502/proxy.mjs <cartella sotto ~/.claude/tmp/ich502/>
// - Ascolta su 127.0.0.1:18897 e inoltra a 127.0.0.1:8888 solo /v1/default/banks/hsmod-prova-ich502/…; 403 al resto.
//   Nessun redirect seguito.
// - Registro in <cartella>/proxy.jsonl (append, 0600): istante, metodo, percorso, stato, ms, corpi. Il bank contiene
//   solo dati di prova.
// - Con il file <cartella>/ritardo (millisecondi) ogni recall aspetta prima dell'inoltro: il gate resta in volo più a
//   lungo, perché i candidati vengono prima.
// - Fermare il proxy = server spento.
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs'

const PORT = 18897
const UPSTREAM = 'http://127.0.0.1:8888'
const BANK = '/v1/default/banks/hsmod-prova-ich502/'

const dir = process.argv[2]
if (!dir?.startsWith(`${process.env.HOME}/.claude/tmp/ich502/`)) {
  console.error('proxy: la cartella deve stare sotto ~/.claude/tmp/ich502/')
  process.exit(2)
}
mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)
const registra = riga => appendFileSync(`${dir}/proxy.jsonl`, `${JSON.stringify(riga)}\n`, { mode: 0o600 })
const leggibile = testo => {
  try {
    return JSON.parse(testo)
  } catch {
    return testo
  }
}

Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  idleTimeout: 0,
  async fetch(req) {
    const t = Date.now()
    const { pathname, search } = new URL(req.url)
    const base = { ts: new Date(t).toISOString(), method: req.method, path: pathname + search }
    if (!pathname.startsWith(BANK)) {
      registra({ ...base, status: 403, blocked: true })
      return new Response('{"detail":"ich502 proxy: percorso non ammesso"}', { status: 403 })
    }
    const body = await req.text()
    if (pathname.endsWith('/memories/recall') && existsSync(`${dir}/ritardo`)) await Bun.sleep(Number(readFileSync(`${dir}/ritardo`, 'utf8')) || 0)
    try {
      const res = await fetch(`${UPSTREAM}${pathname}${search}`, {
        method: req.method,
        headers: { 'content-type': req.headers.get('content-type') ?? 'application/json' },
        body: body === '' ? undefined : body,
        redirect: 'manual',
      })
      const text = await res.text()
      registra({ ...base, status: res.status, ms: Date.now() - t, request: leggibile(body), response: leggibile(text) })
      return new Response(text, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json' } })
    } catch (err) {
      registra({ ...base, status: 502, ms: Date.now() - t, error: String(err) })
      return new Response('', { status: 502 })
    }
  },
})
console.log(`proxy: 127.0.0.1:${PORT} → ${UPSTREAM}${BANK}…, registro in ${dir}/proxy.jsonl`)
