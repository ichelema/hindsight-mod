// Valori, funzioni pure e letture di file, senza effetti all'import: i loro test girano senza Trinity installata.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

export const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)'
export const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16)
export const cp = s => Array.from(s).length

// Le righe JSON di un testo; le altre si saltano.
export const json = testo => testo.split('\n').flatMap(l => {
  try {
    return [JSON.parse(l)]
  } catch {
    return []
  }
})
export const jsonl = path => (existsSync(path) ? json(readFileSync(path, 'utf8')) : [])

// Gli eventi di una sessione in ordine di tempo: i nomi dei file non lo danno (`-2.jsonl` viene prima di `.jsonl`).
export function eventi(session, logs) {
  if (!logs) throw new Error('eventi: serve la cartella dei log')
  return (existsSync(logs) ? readdirSync(logs) : []).filter(f => f.includes(session.slice(0, 8)))
    .flatMap(f => jsonl(`${logs}/${f}`)).sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts))
}
