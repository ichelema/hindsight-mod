// Normalizzazione del percorso di esportazione (userConfig `exportPath`).
//
// Il valore lo scrive una persona, spesso su Windows: `C:\dati\fd.json`, un
// percorso con virgolette incollate da Esplora file, un nome riservato (`NUL`),
// `..` per uscire dalla cartella di lavoro. Le regole:
//  - si lavora SEMPRE con barre dritte: Windows le accetta in ogni API del file
//    system e lo stesso valore funziona su macOS e Linux;
//  - mai percorsi di rete (`\\server\share`, `\\?\...`): scrivere fuori dalla
//    macchina non è quello che la persona ha chiesto di fare con "snapshot";
//  - un percorso relativo non può risalire con `..`;
//  - i nomi riservati di Windows (CON, PRN, AUX, NUL, COM1-9, LPT1-9) e i
//    segmenti che finiscono con punto o spazio sono rifiutati su ogni sistema,
//    così uno snapshot esportato su Linux si può copiare su Windows.
// Il risultato è un valore ok/errore: chi chiama decide come dirlo alla persona.

export type ExportPath = { ok: true; path: string } | { ok: false; reason: string }

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i
const BAD_CHARS = /[<>:"|?*]/
const MAX_LENGTH = 240

const fail = (reason: string): ExportPath => ({ ok: false, reason })

export function normalizeExportPath(raw: string, stamp: string): ExportPath {
  let text = raw.trim()
  // Esplora file copia i percorsi tra virgolette doppie.
  if (text.length >= 2 && (text[0] === '"' || text[0] === "'") && text.at(-1) === text[0]) text = text.slice(1, -1).trim()
  if (text === '') return fail('il percorso è vuoto')
  if (/[\u0000-\u001f\u007f]/.test(text)) return fail('il percorso contiene caratteri di controllo')

  text = text.replaceAll('{stamp}', stamp).replaceAll('\\', '/')
  if (text.startsWith('//')) return fail('i percorsi di rete (UNC, \\\\?\\) non sono ammessi')
  if (text.startsWith('~')) return fail('la tilde non viene espansa: scrivi il percorso completo')

  let prefix = ''
  const drive = /^([A-Za-z]):(\/?)/.exec(text)
  if (drive !== null) {
    if (drive[2] !== '/') return fail('"C:nome" è relativo all\'unità corrente: scrivi "C:/nome"')
    prefix = `${drive[1]?.toUpperCase() ?? ''}:/`
    text = text.slice(3)
  } else if (text.startsWith('/')) {
    prefix = '/'
  }

  const endsWithSlash = text.endsWith('/')
  const segments = text.split('/').filter(part => part !== '' && part !== '.')
  if (segments.includes('..')) return fail('"..": il percorso non può risalire di cartella')

  for (const segment of segments) {
    if (BAD_CHARS.test(segment)) return fail(`il segmento "${segment}" contiene caratteri non validi su Windows`)
    if (/[. ]$/.test(segment)) return fail(`il segmento "${segment}" finisce con punto o spazio`)
    if (RESERVED.test(segment.split('.')[0] ?? '')) return fail(`"${segment}" è un nome riservato di Windows`)
  }

  // Una cartella (percorso che finisce con barra, o nessun nome di file) prende
  // un nome predefinito; un nome senza .json lo riceve.
  if (endsWithSlash || segments.length === 0) segments.push(`flightdeck-${stamp}.json`)
  const last = segments.at(-1) ?? ''
  if (!/\.json$/i.test(last)) segments[segments.length - 1] = `${last}.json`

  const path = prefix + segments.join('/')
  if (path.length > MAX_LENGTH) return fail(`il percorso supera ${MAX_LENGTH} caratteri`)
  return { ok: true, path }
}
