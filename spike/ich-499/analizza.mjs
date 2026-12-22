// Spike ICH-499: numeri del rapporto da ~/.claude/tmp/ich499/righe.jsonl. Uso: bun spike/ich-499/analizza.mjs
import { leggi } from './comune.mjs'

// p50 e p95 con il metodo nearest-rank, come in ICH-503.
const perc = (v, p) => [...v].sort((a, b) => a - b)[Math.max(0, Math.ceil((p / 100) * v.length) - 1)]
const pp = v => (v.length ? `${perc(v, 50)}/${perc(v, 95)}` : '-')
const conta = v => Object.entries(Object.groupBy(v, x => x)).map(([k, x]) => `${k}:${x.length}`).join(' ')

const righe = leggi()
for (const [gruppo, r] of Object.entries(Object.groupBy(righe, x => x.gruppo))) {
  if (gruppo.endsWith('-server')) {
    console.log(gruppo, 'server_pronto_ms', pp(r.map(x => x.server_pronto_ms)), 'pagine stabili', conta(r.map(x => x.pagine_stabili)))
    continue
  }
  if (gruppo.endsWith('-richieste')) {
    console.log(gruppo, r.map(x => x.richieste).join(' '))
    continue
  }
  const valide = r.filter(x => x.stabile !== false)
  const k = valide.flatMap(x => x.kp)
  console.log(
    `${gruppo}: sessioni ${r.length}, valide ${valide.length} | esiti ${conta(k.map(x => x.outcome + (x.reason ? `/${x.reason}` : '')))}`,
    `| attempts ${conta(k.map(x => x.attempts))} | wait_ms ${pp(k.map(x => x.wait_ms))} | ms ${pp(k.map(x => x.ms))}`,
    `| uguali ${conta(valide.map(x => x.confronto?.uguali ?? 'nessun confronto'))} | blocchi ${conta(valide.map(x => x.blocchi_nel_contesto))}`,
    `| contesti distinti ${new Set(valide.map(x => x.contesto.join())).size} | risposta ok ${conta(valide.map(x => x.risposta_ok ?? '-'))} | redatti ${k.filter(x => x.redatto).length}`,
  )
}
