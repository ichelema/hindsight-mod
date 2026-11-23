// Analisi degli argomenti di `/flightdeck`: pura, nessun effetto.
//
// Gli argomenti arrivano come una stringa (`e.args`), esattamente come li ha
// scritti la persona. Un comando sconosciuto non è un errore da lanciare: è
// un valore `help` con il motivo, e l'adattatore lo mostra.

import { WINDOWS_MIN } from './model'

export type Command =
  | { kind: 'toggle' }
  | { kind: 'open' }
  | { kind: 'close' }
  | { kind: 'export'; path: string | undefined }
  | { kind: 'clear' }
  | { kind: 'window'; minutes: number }
  | { kind: 'status' }
  | { kind: 'help'; reason: string | undefined }

export function parseCommand(args: string): Command {
  const text = args.trim()
  if (text === '') return { kind: 'toggle' }
  const [word = '', ...rest] = text.split(/\s+/)
  const tail = text.slice(word.length).trim()
  switch (word.toLowerCase()) {
    case 'toggle':
      return { kind: 'toggle' }
    case 'open':
      return { kind: 'open' }
    case 'close':
      return { kind: 'close' }
    case 'export':
      // Il resto della riga è il percorso, spazi compresi ("C:\\Documenti e file\\fd.json").
      return { kind: 'export', path: tail === '' ? undefined : tail }
    case 'clear':
      return { kind: 'clear' }
    case 'status':
      return { kind: 'status' }
    case 'help':
      return { kind: 'help', reason: undefined }
    case 'window': {
      const raw = (rest[0] ?? '').toLowerCase()
      const minutes = raw === 'all' || raw === 'tutto' ? 0 : Number(raw)
      return WINDOWS_MIN.includes(minutes) && raw !== ''
        ? { kind: 'window', minutes }
        : { kind: 'help', reason: `finestra non valida "${rest[0] ?? ''}": scegli ${WINDOWS_MIN.map(one => (one === 0 ? 'all' : String(one))).join(', ')}` }
    }
    default:
      return { kind: 'help', reason: `comando sconosciuto "${word}"` }
  }
}

export const HELP_TEXT = [
  '/flightdeck                 apre o chiude il pannello',
  '/flightdeck open | close',
  '/flightdeck export [file]   scrive lo snapshot JSON (percorso di userConfig se omesso)',
  '/flightdeck window <1|5|15|60|all>',
  '/flightdeck clear           svuota il buffer e i contatori',
  '/flightdeck status          riepilogo in una riga',
].join('\n')
