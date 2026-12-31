// Spike ICH-500: server finto su 127.0.0.1:18898, solo GET. Uso: bun spike/ich-500/server.mjs (in background).
//   /misto/…       retain e manutenzione insieme, anche nel core; un record nato prima della finestra e aggiornato dopo
//   /senzadata/…   due record senza una data leggibile accanto a due buoni
//   /inoltra/…     le GET di /operations vanno al server vero; il bank muto-500 non risponde mai
// Le date partono dall'avvio del server: la finestra è di 24 ore. Ogni richiesta finisce in richieste.jsonl.
import { appendFileSync, mkdirSync } from 'node:fs'
import { DIR, PORTA, VERO } from './casi.mjs'

const T0 = Date.now()
// La forma del server vero: microsecondi e +00:00.
const fa = (ore, micro = '123456') => `${new Date(T0 - ore * 3_600_000).toISOString().slice(0, 19)}.${micro}+00:00`
const op = (task_type, nato, error_message, updated_at = nato) => ({
  id: crypto.randomUUID(), task_type, items_count: 1, document_id: null, created_at: nato, updated_at, status: 'failed', error_message, retry_count: 3,
})
const [r1, r2, r3, c1] = [fa(2), fa(4), fa(6), fa(3)]

const SCENARI = {
  misto: {
    'prova-500': [
      op('retain', r1, 'RuntimeError: primo'), op('batch_retain', r1, 'RuntimeError: secondo'),
      op('consolidation', fa(3.5), '  boom con spazi intorno  '),
      op('batch_retain', r2, `Errore lungo 😀 ${'è🙂x'.repeat(80)}`), op('retain', r2, 'altro testo'),
      op('refresh_mental_model', r3, 'riga uno\nriga due'),
      op('graph_maintenance', fa(8), null, null),
      op('retain', fa(30), 'nato prima della finestra, aggiornato dopo', fa(1)),
      op('retain', fa(50), 'vecchio'),
    ],
    'trinity-project': [
      op('batch_retain', c1, 'RuntimeError: nel core'), op('retain', c1, 'RuntimeError: nel core'),
      op('consolidation', fa(5), 'manutenzione nel core'),
      // Stesso created di un record dell'altro bank: due coppie diverse.
      op('retain', r1, 'stessa data, altro bank'),
    ],
  },
  senzadata: {
    'prova-500': [
      op('retain', fa(1), 'buono uno'),
      { ...op('retain', fa(2), 'senza created_at'), created_at: undefined },
      { ...op('batch_retain', fa(2), 'created_at illeggibile'), created_at: 'ieri' },
      op('consolidation', fa(3), 'buono due'),
    ],
    'trinity-project': [],
  },
}

mkdirSync(DIR, { recursive: true, mode: 0o700 })
Bun.serve({
  hostname: '127.0.0.1', port: PORTA, idleTimeout: 120,
  async fetch(req) {
    const u = new URL(req.url)
    const [, scenario, bank, resto] = /^\/(\w+)\/v1\/default\/banks\/([^/]+)\/(.*)$/.exec(u.pathname) ?? []
    appendFileSync(`${DIR}/richieste.jsonl`, `${JSON.stringify({ ts: new Date().toISOString(), metodo: req.method, percorso: u.pathname + u.search, ua: req.headers.get('user-agent') })}\n`, { mode: 0o600 })
    if (req.method !== 'GET' || resto !== 'operations') return Response.json({ detail: 'fuori dalla prova' }, { status: 404 })
    if (scenario === 'inoltra') {
      if (bank === 'muto-500') return new Promise(() => {})
      const r = await fetch(`${VERO}/banks/${bank}/operations${u.search}`)
      return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } })
    }
    const tutte = SCENARI[scenario]?.[bank]
    if (!tutte) return Response.json({ detail: `Bank '${bank}' not found` }, { status: 404 })
    const [limit, offset] = [Number(u.searchParams.get('limit') ?? 20), Number(u.searchParams.get('offset') ?? 0)]
    // Ordine del server vero: created_at decrescente; i record senza data restano dov'erano.
    return Response.json({ bank_id: bank, total: tutte.length, limit, offset, operations: tutte.slice(offset, offset + limit) })
  },
})
console.log(`[pronto] server finto su 127.0.0.1:${PORTA}, date relative a ${new Date(T0).toISOString()}`)
