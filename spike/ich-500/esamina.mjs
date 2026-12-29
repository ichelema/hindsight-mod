// Spike ICH-500: esame di un caso. Uso: bun spike/ich-500/esamina.mjs <caso>
// Va lanciato con la REPL ancora aperta: a fine sessione la chiave s:<id>:fc:open sparirebbe comunque. La schermata di
// tmux di una REPL si salva prima in <caso>/schermo.txt: senza, l'esame dà FAIL. Il testo degli avvisi non si stampa: solo
// conteggi, hash e righe diverse.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { HOME, transcript } from '../ich-499/comune.mjs'
import { eventi, sha } from '../ich-499/testo.mjs'
import { caso, coppieLegacy, falliti, leggiJson } from './casi.mjs'
import { attese, avvisiLegacy, differenze } from './testo.mjs'

const nome = process.argv[2]
const c = caso(nome)
const { session, inizio, p } = leggiJson(`${c.dir}/sessione.json`)
const controlli = []
const controlla = (cosa, ok, dettaglio = '') => controlli.push({ cosa, ok: Boolean(ok), dettaglio })

const ev = eventi(session, c.logs)
const fc = ev.filter(e => e.event === 'failcheck')
const righe = transcript(session)
const legacy = avvisiLegacy(righe, f => readFileSync(f, 'utf8'))
const visti = coppieLegacy(c.seen)

controlla('mod attiva in shadow', ev.some(e => e.event === 'config' && e.flags?.failcheck_mode === 'shadow'))
const n = p ? 0 : c.eventi ?? 2
controlla(`eventi failcheck: ${n}`, fc.length === n, `${fc.length}`)
// L'hook del legacy crea il file del suo stderr a ogni lancio: senza, «nessun avviso» non direbbe niente.
const stderr = `${c.cache}/trinity/hs-failcheck-stderr.log`
controlla('hook del legacy partito, senza errori', existsSync(stderr) && statSync(stderr).size === 0)

// Le coppie attese, dal server del legacy, con il limite preso al primo controllo.
const perBank = Object.fromEntries(await Promise.all(c.bank.map(async b => [b, await falliti(c.apiLegacy, b)])))
const att = attese(perBank, (fc[0] ? Date.parse(fc[0].ts) : inizio) - c.ore * 3_600_000)

if (!c.errori && fc.length) {
  const testo = fc[0].text ?? ''
  const suo = legacy[0]?.testo ?? ''
  const d = differenze(testo, suo)
  if (c.adr0018) controlla('solo il legacy ha i record senza data (ADR 0018), il resto è uguale',
    d.soloMod.length === 0 && JSON.stringify(d.soloLegacy.map(x => x.riga)) === JSON.stringify(c.adr0018.righe) && fc[0].malformed === c.adr0018.righe.length, JSON.stringify(d))
  else controlla('testo uguale a quello del legacy', testo === suo, testo === suo ? `${testo.length} caratteri, ${sha(testo)}` : JSON.stringify(d))
  controlla('conteggi uguali alle coppie attese', fc[0].fresh === att.coppie.length && fc[0].crit === att.gravi && fc[0].maint === att.manutenzione,
    `mod ${fc[0].fresh}/${fc[0].crit}/${fc[0].maint}, attese ${att.coppie.length}/${att.gravi}/${att.manutenzione}`)
  const suoi = [...att.coppie, ...(c.adr0018?.coppie ?? [])].sort()
  controlla('coppie segnate dal legacy uguali a quelle attese', JSON.stringify(visti) === JSON.stringify(suoi), `${visti.length} contro ${suoi.length}`)
  controlla('il legacy avvisa al massimo una volta, la mod a ogni prompt', legacy.length === (att.coppie.length ? 1 : 0) && fc.every(e => e.text === fc[0].text && e.fresh === fc[0].fresh), `avvisi legacy ${legacy.length}`)
}
if (c.errori) {
  // Un bank con un errore non dà record: le coppie attese vengono dagli altri.
  const sane = att.coppie.filter(k => !c.errori[k.split('|')[0]])
  controlla('i bank sani danno le coppie attese', fc.every(e => e.fresh === sane.length), `attese ${sane.length}`)
  controlla('errore solo sui bank irraggiungibili', fc.length > 0 && fc.every(e => e.banks.every(b => b.error === c.errori[b.bank]) && Object.keys(c.errori).every(k => e.banks.some(b => b.bank === k))))
}
controlla('esito dell\'evento', fc.every(e => e.outcome === (e.fresh ? 'would_show' : 'none')), fc.map(e => e.outcome).join(' '))

// Senza tracce: le chiavi del failcheck nello store. Le altre chiavi della sessione provano che il file è quello giusto.
const store = readdirSync(`${HOME}/.claude/plugins/store`).filter(f => f.startsWith('hindsight-mod_inline-'))
  .flatMap(f => Object.keys(leggiJson(`${HOME}/.claude/plugins/store/${f}`)))
const mie = store.filter(k => k.startsWith(`s:${session}:`))
if (!p) controlla('chiavi della sessione nello store, nessuna del failcheck', mie.length > 0 && !store.some(k => k.startsWith('fc:') || k.endsWith(':fc:open')), `${mie.length} chiavi`)
const schermo = `${c.dir}/schermo.txt`
const vista = existsSync(schermo)
if (!p) controlla('nessun avviso sullo schermo', vista && !readFileSync(schermo, 'utf8').includes('anomalie rilevate'), vista ? '' : 'manca schermo.txt')

// Tempi di ogni prompt: la risposta del modello contro la fine del controllo.
const persona = righe.filter(r => r.type === 'user' && !r.isMeta && !r.isSidechain && !r.toolUseResult && !r.sourceToolAssistantUUID)
const tempi = persona.map((r, i) => {
  const t = Date.parse(r.timestamp)
  const fine = Date.parse(persona[i + 1]?.timestamp ?? '9999-01-01')
  const risposta = righe.find(x => x.type === 'assistant' && !x.isSidechain && Date.parse(x.timestamp) >= t && Date.parse(x.timestamp) < fine)
  // Per inizio (ts - ms), non per fine: un controllo lento finisce dopo il prompt seguente.
  const nato = x => Date.parse(x.ts) - x.ms
  const e = fc.find(x => nato(x) >= t - 1000 && nato(x) < fine)
  return { origine: r.origin?.kind ?? null, risposta_ms: risposta ? Date.parse(risposta.timestamp) - t : null, evento_ms: e ? Date.parse(e.ts) - t : null }
})

if (c.lento) controlla('il modello risponde prima della fine del controllo', tempi[0].risposta_ms !== null && tempi[0].risposta_ms < tempi[0].evento_ms, `${tempi[0].risposta_ms} contro ${tempi[0].evento_ms} ms`)

const riga = {
  caso: nome, session, claude: righe.find(r => r.version)?.version, inizio: new Date(inizio).toISOString(), ore: c.ore,
  controlli, tempi, legacy: legacy.map(l => ({ intero_nel_transcript: l.intero, caratteri: l.testo.length })), senza_data: att.senzaData,
  eventi: fc.map(({ text, ...e }) => ({ ...e, caratteri: text?.length ?? 0 })),
}
writeFileSync(`${c.dir}/esame.json`, JSON.stringify(riga, null, 1))
for (const x of controlli) console.log(`${x.ok ? 'ok  ' : 'NO  '} ${x.cosa}${x.dettaglio ? ` — ${x.dettaglio}` : ''}`)
for (const e of riga.eventi) console.log(`     ms=${e.ms} raw=${e.raw} malformed=${e.malformed} fresh=${e.fresh} crit=${e.crit} maint=${e.maint} banks=${e.banks.map(b => `${b.bank}:${b.pages}p/${b.ops}${b.error ? `/${b.error}${b.status ?? ''}` : ''}`).join(',')}`)
console.log(`     tempi ${JSON.stringify(tempi)}`)
const passa = controlli.every(x => x.ok)
console.log(`${passa ? 'PASS' : 'FAIL'} ${nome} ${session}`)
process.exitCode = passa ? 0 : 1
