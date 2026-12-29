// Spike ICH-499: proxy in sola lettura per contare le richieste della mod con resume e fork.
// Uso: bun spike/ich-499/proxy.mjs   (in background; registro in ~/.claude/tmp/ich499/proxy.jsonl)
// Inoltra a 127.0.0.1:8888 solo GET /v1/default/banks/trinity-project/mental-models/<id>; il resto riceve 403. Ogni
// richiesta ricevuta va nel registro, anche quelle rifiutate.
import { appendFileSync } from 'node:fs'
import { DIR, SERVER, prepara } from './comune.mjs'

prepara()
Bun.serve({
  hostname: '127.0.0.1',
  port: 18899,
  async fetch(req) {
    const url = new URL(req.url)
    const ok = req.method === 'GET' && /^\/v1\/default\/banks\/trinity-project\/mental-models\/[a-z-]+$/.test(url.pathname)
    appendFileSync(`${DIR}/proxy.jsonl`, `${JSON.stringify({ ts: new Date().toISOString(), method: req.method, path: url.pathname, ok })}\n`, { mode: 0o600 })
    if (!ok) return new Response('{"detail":"percorso non ammesso"}', { status: 403 })
    const r = await fetch(`${SERVER}${url.pathname}${url.search}`, { redirect: 'manual' }).catch(() => null)
    return r ? new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } }) : new Response('', { status: 502 })
  },
})
console.log('proxy: in ascolto su 127.0.0.1:18899')
