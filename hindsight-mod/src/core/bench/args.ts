import { CATALOG, type ConfigKey, resolveConfig } from '../config'
import { parseJson } from '../retain-gate'
import { BenchError, GATE_KEYS, type GateKey } from './dataset'
import { FILTRO_KEYS, type FiltroKey } from './filtro'
import { bankValidi, RECALL_KEYS, type RecallKey } from './recall'

// Argomenti del benchmark (spec/benchmark/spec.md §2). Ogni errore è un BenchError: messaggio d'uso su stderr, exit 2.

const USAGE = `uso: mise run bench -- gate [<dir>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella o file>]
     mise run bench -- filtro [<dir>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella o file>]
     mise run bench -- recall [<dir>] [--banks <nome>,<nome>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella>]
     mise run bench -- rapporto <dir> [--set retain_jev_threshold=<valore>] [--riferimento <cartella o file>]`

// giri e concorrenza null: il flag manca e vale il default (decisione A4).
export type GateArgs = {
  cmd: 'gate'
  dir: string | null
  giri: number | null
  concorrenza: number | null
  set: Partial<Record<GateKey, unknown>>
  riferimento: string | null
}
export type FiltroArgs = Omit<GateArgs, 'cmd' | 'set'> & { cmd: 'filtro'; set: Partial<Record<FiltroKey, unknown>> }
// banks null: il flag manca e vale il default (decisione A4 su ICH-496).
export type RecallArgs = Omit<GateArgs, 'cmd' | 'set'> & { cmd: 'recall'; set: Partial<Record<RecallKey, unknown>>; banks: string[] | null }
export type RapportoArgs = { cmd: 'rapporto'; dir: string; soglia: number | null; riferimento: string | null }

const usage = (msg: string): never => {
  throw new BenchError(`${msg}\n${USAGE}`)
}

const isKey = (k: string): k is ConfigKey => Object.hasOwn(CATALOG, k)

// --set: chiave segreta (senza ripetere il valore), chiave sconosciuta, chiave non letta dal sottocomando; poi il valore
// come JSON se è JSON valido, altrimenti come stringa, con la validità del catalogo. resolveConfig salta null senza
// metterlo tra le ignorate: vale solo una chiave che finisce tra le applicate.
function setValue<K extends ConfigKey>(arg: string, keys: readonly K[]): [K, unknown] {
  const eq = arg.indexOf('=')
  // Senza = l'argomento può essere un valore segreto scritto senza la chiave: il messaggio non lo ripete.
  if (eq < 1) return usage('--set vuole chiave=valore')
  const key = arg.slice(0, eq)
  const raw = arg.slice(eq + 1)
  if (isKey(key) && CATALOG[key].sensitive) return usage(`--set: ${key} è una chiave segreta, il benchmark la legge dall'ambiente`)
  if (!isKey(key)) return usage(`--set: chiave sconosciuta ${key}`)
  const k = keys.find(x => x === key)
  if (k === undefined) return usage(`--set: il sottocomando non legge ${key}`)
  // Solo un testo che non è JSON resta stringa: il JSON null resta null e la config lo rifiuta.
  const parsed = parseJson(raw)
  const value = parsed === undefined ? raw : parsed
  if (!Object.hasOwn(resolveConfig({ [k]: value }, undefined).applied.config, k)) return usage(`--set: valore non valido per ${k}`)
  return [k, value]
}

const count = (flag: string, v: string | undefined): number => {
  // Number.isSafeInteger: troppe cifre danno Infinity o un numero arrotondato.
  if (v === undefined || !/^\d+$/.test(v) || !Number.isSafeInteger(Number(v)) || Number(v) < 1) return usage(`${flag} vuole un intero maggiore di 0`)
  return Number(v)
}

export function parseArgs(argv: readonly string[]): GateArgs | FiltroArgs | RecallArgs | RapportoArgs {
  const [cmd, ...rest] = argv
  // I messaggi non ripetono il testo di un argomento rifiutato, che può essere una chiave scritta nel posto sbagliato:
  // di un flag sconosciuto solo il nome, prima di un eventuale =.
  if (cmd !== 'gate' && cmd !== 'filtro' && cmd !== 'recall' && cmd !== 'rapporto') return usage(cmd === undefined ? 'manca il sottocomando' : 'sottocomando sconosciuto')
  const keys: readonly (GateKey | FiltroKey | RecallKey)[] = cmd === 'gate' ? GATE_KEYS : cmd === 'filtro' ? FILTRO_KEYS : cmd === 'recall' ? RECALL_KEYS : ['retain_jev_threshold']
  const pos: string[] = []
  const set: Partial<Record<GateKey | FiltroKey | RecallKey, unknown>> = {}
  let giri: number | null = null
  let concorrenza: number | null = null
  let riferimento: string | null = null
  let banks: string[] | null = null
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i] ?? ''
    const next = () => rest[++i] ?? usage(`${a} vuole un valore`)
    if (a === '--set') {
      const [k, v] = setValue(next(), keys)
      set[k] = v
    } else if (a === '--riferimento') riferimento = next()
    else if (cmd === 'recall' && a === '--banks') {
      // Alla lettera, senza trim né auto/core (decisione A8 su ICH-498); il messaggio non ripete i nomi.
      if (banks !== null) usage('--banks si dà una volta sola')
      banks = next().split(',')
      if (!bankValidi(banks)) usage('--banks vuole nomi non vuoti, diversi da . e .., senza doppioni, separati da virgole')
    }
    else if (cmd !== 'rapporto' && a === '--giri') giri = count(a, rest[++i])
    else if (cmd !== 'rapporto' && a === '--concorrenza') concorrenza = count(a, rest[++i])
    else if (a.startsWith('-')) usage(`argomento sconosciuto: ${a.split('=')[0]}`)
    // Una cartella vuota arriva da una variabile non impostata ("$DIR"): non è la cartella di default.
    else if (a === '') usage('la cartella della corsa non può essere vuota')
    else pos.push(a)
  }
  if (cmd !== 'rapporto') {
    if (pos.length > 1) usage('un argomento in più dopo la cartella')
    const comuni = { dir: pos[0] ?? null, giri, concorrenza, riferimento }
    return cmd === 'recall' ? { cmd, ...comuni, set, banks } : { cmd, ...comuni, set }
  }
  if (pos.length !== 1) usage(pos.length === 0 ? 'rapporto vuole la cartella della corsa' : 'un argomento in più dopo la cartella')
  const soglia = set.retain_jev_threshold
  return { cmd, dir: pos[0] ?? '', soglia: typeof soglia === 'number' ? soglia : null, riferimento }
}
