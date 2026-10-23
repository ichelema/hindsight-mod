import type { EngineInterface, ModelCompleteRequest, Register } from 'claude-code'

// ICH-194, usa-e-getta. Il prompt "ICH194 <file del lavoro>" esegue le chiamate del lavoro e viene
// scartato: il modello della sessione non lavora. Haiku passa da $.model.complete, luna e Jev da
// $.http.fetch. Le chiavi arrivano dall'ambiente della sessione e non finiscono mai nei file.
// Nessuna chiamata a Hindsight. La mod salva l'esito grezzo; verdetti e metriche li calcola
// spike/ich-194/bench.ts. Un compito con il risultato già scritto si salta (ripresa dopo un'interruzione).

type Http = {
  url: string
  headers: Record<string, string>
  body: string
  chiave: 'openai' | 'typesafe' | 'anthropic'
  header_chiave: string
  prefisso_chiave: string
}
type Compito = { chiave: string; http?: Http; modello?: ModelCompleteRequest }
type Lavoro = { nome: string; out: string; concorrenza: number; compiti: Compito[] }

// $.env.get vuole il nome come stringa letterale. La chiave Anthropic ha un nome suo: con
// ANTHROPIC_API_KEY Claude Code userebbe l'API al posto dell'abbonamento anche per la sessione.
const segreto = ($: EngineInterface, nome: Http['chiave']) =>
  nome === 'openai' ? $.env.get('OPENAI_API_KEY') : nome === 'typesafe' ? $.env.get('TYPESAFE_API_KEY') : $.env.get('ICH194_ANTHROPIC_API_KEY')

async function chiama($: EngineInterface, c: Compito): Promise<Record<string, unknown>> {
  if (c.modello) return { modello: await $.model.complete(c.modello) }
  if (!c.http) return { errore: 'compito_vuoto' }
  const k = await segreto($, c.http.chiave)
  if (!k) return { errore: 'chiave_assente' }
  const { url, headers, body, header_chiave, prefisso_chiave } = c.http
  try {
    const r = await $.http.fetch(url, { method: 'POST', headers: { ...headers, [header_chiave]: prefisso_chiave + k }, body })
    return { status: r.status, text: r.text }
  } catch (err) {
    return { errore: `fetch: ${String(err).slice(0, 300)}` }
  }
}

async function esegui($: EngineInterface, out: string, c: Compito) {
  const inizio = await $.clock.now()
  const t0 = performance.now()
  let esito: Record<string, unknown>
  try {
    esito = await chiama($, c)
  } catch (err) {
    esito = { errore: `eccezione: ${String(err).slice(0, 300)}` }
  }
  const latenza_ms = Math.round(performance.now() - t0)
  await $.fs.write(`${out}/${c.chiave}.json`, JSON.stringify({ chiave: c.chiave, inizio, latenza_ms, ...esito }) + '\n')
}

// $.fs.write non è atomica: un file scritto a metà da una sessione interrotta si rifà.
async function giàFatto($: EngineInterface, file: string) {
  try {
    JSON.parse(await $.fs.read(file))
    return true
  } catch {
    return false
  }
}

async function lavora($: EngineInterface, percorso: string) {
  const lavoro = JSON.parse(await $.fs.read(percorso)) as Lavoro
  const t0 = performance.now()
  const coda = [...lavoro.compiti]
  let fatti = 0
  let saltati = 0
  let falliti = 0
  const operaio = async () => {
    for (let c = coda.shift(); c; c = coda.shift()) {
      if (await giàFatto($, `${lavoro.out}/${c.chiave}.json`)) {
        saltati++
        continue
      }
      try {
        await esegui($, lavoro.out, c)
        fatti++
      } catch {
        falliti++
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, lavoro.concorrenza) }, operaio))
  const fine = { nome: lavoro.nome, compiti: lavoro.compiti.length, fatti, saltati, falliti, durata_ms: Math.round(performance.now() - t0) }
  await $.fs.write(`${lavoro.out}/_fine.json`, JSON.stringify(fine) + '\n')
  return fine
}

export const register: Register = on => {
  on('prompt.submit', async ($, e, next) => {
    const m = /^\s*ICH194 (\S+)\s*$/.exec(e.text)
    if (!m) return next(e)
    try {
      const fine = await lavora($, m[1]!)
      return { drop: `ich194: ${JSON.stringify(fine)}` }
    } catch (err) {
      return { drop: `ich194: errore ${String(err).slice(0, 300)}` }
    }
  })
}
