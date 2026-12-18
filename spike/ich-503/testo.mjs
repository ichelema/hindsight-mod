// Spike ICH-503, riusato da ICH-507: confronta il blocco che hindsight-mod ha passato sotto di sé (misure del
// cronometro) con il transcript della sessione, controlla la forma del §13 contro le risposte del recall registrate
// dal proxy, e misura caratteri, byte e crescita del transcript per turno.
// Uso: bun spike/ich-503/testo.mjs <cartella della corsa> <transcript .jsonl> [<corpi.jsonl del proxy>]
// Stampa solo numeri ed esiti, mai testi di memorie.
import { readdirSync, readFileSync } from 'node:fs'

const [dir, transcript, corpiFile] = process.argv.slice(2)
if (!dir || !transcript) {
  console.error('uso: bun spike/ich-503/testo.mjs <cartella> <transcript.jsonl> [<corpi.jsonl>]')
  process.exit(2)
}
const HEADER = '## Hindsight persistent memory (advisory, source: fresh)\n\n'
const TRAILER = '\n\nUse as consultative context. Verify mutable facts against the repo.'
const cp = s => [...s].length
const bytes = s => Buffer.byteLength(s)

const crono = readdirSync(`${dir}/crono`)
  .filter(f => f.endsWith('.json'))
  .map(f => JSON.parse(readFileSync(`${dir}/crono/${f}`, 'utf8')))
  .sort((a, b) => a.t0 - b.t0)
const righe = readFileSync(transcript, 'utf8').split('\n').filter(Boolean)
const voci = righe.map(l => JSON.parse(l))
// Le righe `(tipo) testo` di tutte le memorie delle risposte del recall registrate dal proxy: vuoto senza corpi.
const testi = new Set(
  (corpiFile ? readFileSync(corpiFile, 'utf8').trim().split('\n') : []).flatMap(l => {
    const c = JSON.parse(l)
    try {
      return (JSON.parse(c.body).results ?? []).map(m => `(${m.type ?? '?'}) ${String(m.text ?? '').trim()}`)
    } catch {
      return []
    }
  }),
)

// Turni del transcript: ogni voce `user` con ruolo user che non è un risultato di tool apre un turno. Anche i
// risultati di tool sono voci `user`: hanno blocchi `tool_result` nel contenuto.
const risultatoDiTool = v => Array.isArray(v.message?.content) && v.message.content.some(b => b?.type === 'tool_result')
const inizi = voci.map((v, i) => (v.type === 'user' && v.message?.role === 'user' && !risultatoDiTool(v) ? i : -1)).filter(i => i >= 0)
const turni = inizi.map((s, k) => {
  const fine = k + 1 < inizi.length ? inizi[k + 1] : voci.length
  return { voci: voci.slice(s, fine), byte: righe.slice(s, fine).reduce((a, l) => a + bytes(l) + 1, 0) }
})

let ok = 0
let portato = 0
const out = []
for (const [k, c] of crono.entries()) {
  const attesi = Array.isArray(c.added_context) ? c.added_context : []
  const blocco = attesi.find(s => s.startsWith(HEADER))
  const t = turni[k]
  const allegati = t ? t.voci.filter(v => v.type === 'attachment' && v.attachment?.type === 'hook_additional_context') : []
  const contenuti = allegati.flatMap(a => a.attachment.content ?? [])
  const richiesta = t ? t.voci.filter(v => v.type === 'api-request-blob' && v.message?.role === 'user').map(v => JSON.stringify(v.message.content)) : []
  const forma = blocco ? formaSec13(blocco) : null
  const riga = {
    turno: k + 1,
    blocco: blocco !== undefined,
    uguale_allegato: blocco ? contenuti.filter(s => s === blocco).length : null,
    nella_richiesta: blocco ? richiesta.some(r => r.includes(JSON.stringify(blocco).slice(1, -1))) : null,
    caratteri: blocco ? cp(blocco) : 0,
    byte_utf8: blocco ? bytes(blocco) : 0,
    righe_memoria: blocco ? blocco.slice(HEADER.length, -TRAILER.length).split('\n').length : 0,
    forma_sec13: forma,
    byte_turno_transcript: t?.byte ?? null,
    blocchi_precedenti_nel_contesto: portato,
  }
  if (blocco && riga.uguale_allegato === 1 && riga.nella_richiesta && forma?.ok) ok += 1
  if (blocco) portato += cp(blocco)
  out.push(riga)
}
for (const r of out) console.log(JSON.stringify(r))
const conBlocco = out.filter(r => r.blocco)
console.log(
  JSON.stringify({
    turni: out.length,
    con_blocco: conBlocco.length,
    uguali_e_in_forma: ok,
    caratteri_per_blocco: conBlocco.map(r => r.caratteri),
    transcript_byte: righe.reduce((a, l) => a + bytes(l) + 1, 0),
    byte_per_turno: out.map(r => r.byte_turno_transcript),
    esito: conBlocco.length > 0 && ok === conBlocco.length ? 'PASS' : 'FAIL',
  }),
)

// Forma del §13: intestazione, righe `- (tipo) testo`, chiusura; ogni testo uguale al `text` (senza spazi ai bordi) di
// una memoria di una risposta del recall registrata dal proxy. Senza corpi, solo la forma.
function formaSec13(blocco) {
  if (!blocco.startsWith(HEADER) || !blocco.endsWith(TRAILER)) return { ok: false, motivo: 'intestazione o chiusura' }
  const linee = blocco.slice(HEADER.length, -TRAILER.length).split('\n')
  const fuori = linee.filter(l => !/^- \([^)]*\) \S/.test(l) || (testi.size > 0 && !testi.has(l.slice(2).replace(/ {2}\[entities: .*\]$/, ''))))
  return { ok: fuori.length === 0, linee: linee.length, fuori_forma_o_corpo: fuori.length, corpi: testi.size > 0 }
}
