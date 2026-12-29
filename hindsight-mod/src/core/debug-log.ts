import type { ClockPort, FsPort, Timer } from '../ports/ports'
import { redact } from './redact'

// spec/fondamenta/spec.md §10: oltre 3 MiB il file continua nel successivo, e nessuna scrittura lo porta oltre i 4 MiB
// di $.fs.read e $.fs.write (ICH-546).
const MAX_BYTES = 3 * 1024 * 1024
const FS_MAX_BYTES = 4 * 1024 * 1024
const bytesOf = (text: string) => new TextEncoder().encode(text).length
const FLUSH_MS = 1000

export type DebugLogConfig = { enabled: boolean; dir: string }

// Un oggetto si ricrea solo se un nome di campo cambia: così JSON.stringify riconosce ancora un ciclo e rinuncia subito.
// ponytail: due nomi redatti uguali tengono solo l'ultimo campo, e un ciclo che passa da un oggetto ricreato ricorre
// fino allo stack overflow (errore ignorato dopo ~650 ms); oggi i nomi dei campi li scrive il codice, upgrade se diventano dati.
const redactJson = (_key: string, v: unknown): unknown => {
  if (typeof v === 'string') return redact(v)
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return v
  if (Object.keys(v).every(k => redact(k) === k)) return v
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [redact(k), x]))
}

// Redazione centrale (§10): ogni stringa di una riga, anche annidata e anche nei nomi dei campi, passa da redact.
const rowOf = (event: Record<string, unknown>) => `${JSON.stringify(event, redactJson)}\n`

export type DebugLog = ReturnType<typeof createDebugLog>

// Un evento come sta nella riga del file, già redatto: quello che riceve l'ascoltatore.
export type LogRow = { ts: string; event: string } & Record<string, unknown>

// Una riga del log come evento: un oggetto JSON con event stringa; altrimenti undefined.
const parseEvent = (line: string): Record<string, unknown> | undefined => {
  try {
    const v: unknown = JSON.parse(line)
    return typeof v === 'object' && v !== null && typeof (v as { event?: unknown }).event === 'string' ? (v as Record<string, unknown>) : undefined
  } catch {
    return undefined
  }
}

// Log di debug JSONL di una sessione: un file per sessione, buffer scritto al più tardi dopo 1 s.
// Non lancia mai: ogni errore del log si ignora.
// listen (spec/ui/spec.md §1): riceve ogni evento, anche con il log spento e senza toccare fs, riletto dalla riga del
// file: così ha la stessa redazione e, per un evento troppo grande, la stessa riga breve.
export function createDebugLog(fs: FsPort, clock: ClockPort, cfg: DebugLogConfig, sessionId: string, startedAtMs: number, listen?: (row: LogRow) => void) {
  const base = `${cfg.dir}/hindsight-mod-${new Date(startedAtMs).toISOString().slice(0, 10)}-${sessionId.slice(0, 8)}`
  const pathOf = (n: number) => (n === 1 ? `${base}.jsonl` : `${base}-${n}.jsonl`)
  let part = 1
  // Le righe in attesa, a gruppi consecutivi: un gruppo sta in una scrittura di $.fs e va tutto nello stesso file.
  let groups: { text: string; bytes: number }[] = []
  let timer: Timer | undefined
  let chain: Promise<void> = Promise.resolve()

  // Il file della prossima scrittura, e se c'è già. Con una continuazione già presente (part riparte da 1 a ogni reload)
  // il file non riceve più righe, anche se ha spazio: l'ordine dei file resta quello degli eventi.
  const target = async (bytes: number) => {
    for (;; part++) {
      const path = pathOf(part)
      if (!(await fs.exists(path))) return { path, exists: false }
      if (await fs.exists(pathOf(part + 1))) continue
      const { size } = await fs.stat(path)
      if (size <= MAX_BYTES && size + bytes <= FS_MAX_BYTES) return { path, exists: true }
    }
  }

  // $.fs non ha append: legge il file, aggiunge le righe e lo riscrive.
  const append = async ({ text, bytes }: { text: string; bytes: number }) => {
    const { path, exists } = await target(bytes)
    return fs.write(path, (exists ? await fs.read(path) : '') + text)
  }

  // Gli eventi dell'ultimo file della sessione, dal più recente (ICH-587). undefined con il log spento, che non legge
  // niente, senza file, con un errore di fs o con un'ultima riga che non è un evento; le altre righe che non sono
  // eventi si saltano. Non lancia mai.
  const lastEvents = async (): Promise<Record<string, unknown>[] | undefined> => {
    if (!cfg.enabled) return undefined
    try {
      const { path, exists } = await target(0)
      if (!exists && part === 1) return undefined
      // Un file pieno senza il successivo è l'ultimo.
      const events = (await fs.read(exists ? path : pathOf(part - 1))).trimEnd().split('\n').reverse().map(parseEvent)
      if (!events[0]) return undefined
      return events.filter((e): e is Record<string, unknown> => e !== undefined)
    } catch {
      return undefined
    }
  }

  // Le scritture vanno in serie: due letture e riscritture insieme perderebbero righe.
  const flush = (): Promise<void> => {
    timer?.cancel()
    timer = undefined
    // Ogni gruppo ignora il suo errore: una scrittura rifiutata non ferma i gruppi dopo.
    for (const group of groups) chain = chain.then(() => append(group)).catch(() => undefined)
    groups = []
    return chain
  }

  const event = async (name: string, fields: Record<string, unknown> = {}): Promise<void> => {
    const { enabled } = cfg
    if (!enabled && !listen) return
    try {
      const head = { ts: new Date(await clock.now()).toISOString(), event: name }
      let text = rowOf({ ...head, ...fields })
      let bytes = bytesOf(text)
      // Una riga che da sola supera il limite di $.fs non entra in nessun file: al suo posto una breve con i suoi byte.
      if (bytes > FS_MAX_BYTES) {
        text = rowOf({ ...head, too_large: bytes })
        bytes = bytesOf(text)
      }
      if (enabled) {
        const last = groups.at(-1)
        if (last && last.bytes + bytes <= FS_MAX_BYTES) {
          last.text += text
          last.bytes += bytes
        } else groups.push({ text, bytes })
        timer ??= clock.after(FLUSH_MS, () => void flush())
      }
      // Dopo il buffer: un ascoltatore che lancia non toglie la riga al file.
      listen?.(JSON.parse(text))
    } catch {
      // il log non rompe mai un hook
    }
  }

  return { event, flush, lastEvents }
}
