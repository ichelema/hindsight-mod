// Valori e funzioni puri, senza effetti all'import: li usano anche i test, che girano senza Trinity installata.
import { createHash } from 'node:crypto'

export const HEADER = '## Hindsight knowledge pages (advisory, auto-maintained)'
export const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16)
export const cp = s => Array.from(s).length
