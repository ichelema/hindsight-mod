import type { SessionRow } from '../ports/ports'
import type { Config } from './config'
import { cp, strip } from './knowledge-page'
import { isObject } from './recall-filter'
import { redact } from './redact'

// Finestra del retain (spec/retain/spec.md §4): dalle righe di $.session.messages() al contenuto per il gate, senza gli
// esiti dei comandi (ADR 0031).

export type WindowConfig = Pick<
  Config,
  'retain_every_n_turns' | 'retain_overlap_turns' | 'retain_window_max_chars' | 'retain_tool_calls' | 'retain_max_files' | 'retain_max_cmds'
>
export type Turn = readonly ['user' | 'assistant', string]
export type Window =
  | { skip: 'no_transcript' | 'turn_incomplete' | 'no_content' }
  | { skip?: undefined; content: string; turns: Turn[]; files: string[]; cmds: string[] }

const INTERRUPTED = ["The user doesn't want to proceed", '[Request interrupted by user']
const MEMORY_BLOCK =
  /<hindsight_memories>.*?<\/hindsight_memories>|## Hindsight (?:persistent memory|knowledge pages|recall debug|retain debug).*?Verify mutable facts against the repo\./gs
const FILE_TOOLS = ['Write', 'Edit', 'MultiEdit']
const PLAIN_CMDS = ['ls', 'cat', 'head', 'tail', 'echo', 'pwd', 'which', 'type ']
const NOTABLE = ['git ', 'npm ', 'pnpm ', 'ruby ', 'python ', 'mise ', 'curl ', 'pip ', 'gem ', 'cargo ', 'go ']
const HEADER = '## Conversation (recent turns)'

// Passi 3 e 4: bordi, blocchi di memoria, di nuovo bordi, poi redact prima di ogni conteggio.
const clean = (text: string) => redact(strip(strip(text).replace(MEMORY_BLOCK, '')))

const addOnce = (list: string[], v: string) => {
  if (!list.includes(v)) list.push(v)
}
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0)

export function retainWindow(rows: readonly SessionRow[], cfg: WindowConfig): Window {
  // Passi 1 e 2: il turno incompleto guarda anche le righe dopo l'ultima risposta.
  const last = rows.findLastIndex(r => r.role === 'assistant')
  const answer = rows[last]
  if (!answer) return { skip: 'no_transcript' }
  if (answer.toolUses.length > 0 || rows.slice(last + 1).some(r => INTERRUPTED.some(p => strip(r.text).startsWith(p))))
    return { skip: 'turn_incomplete' }
  const kept = rows.slice(0, last + 1)
  // Il testo pulito e redatto si calcola solo per le righe che la ricerca dei confini e la raccolta guardano: con 4096
  // righe la finestra ne usa poche in fondo.
  const texts: string[] = []
  const textOf = (i: number) => {
    const r = kept[i]
    return (texts[i] ??= r?.role === 'user' || r?.role === 'assistant' ? clean(r.text) : '')
  }
  const human = (i: number) => kept[i]?.role === 'user' && textOf(i) !== '' && !textOf(i).startsWith('<')

  // Passo 6: la finestra parte dal K-esimo turno umano contando dalla fine, o dalla prima riga.
  const k = cfg.retain_every_n_turns + cfg.retain_overlap_turns
  let start = 0
  for (let i = kept.length - 1, seen = 0; i >= 0; i--)
    if (human(i) && ++seen === k) {
      start = i
      break
    }

  // Passo 7: i controlli sul comando guardano la riga in chiaro, il doppione il valore redatto.
  const turns: Turn[] = []
  const files: string[] = []
  const cmds: string[] = []
  for (let i = start; i < kept.length; i++) {
    const row = kept[i]
    const text = textOf(i)
    if (human(i)) turns.push(['user', text])
    if (row?.role !== 'assistant') continue
    if (text !== '') turns.push(['assistant', text])
    if (!cfg.retain_tool_calls) continue
    for (const { tool, input } of row.toolUses) {
      if (!isObject(input)) continue
      if (FILE_TOOLS.includes(tool)) {
        if (typeof input.file_path === 'string' && input.file_path !== '') addOnce(files, redact(input.file_path))
      } else if (tool === 'Bash' && typeof input.command === 'string') {
        const line = cp(input.command.split('\n')[0] ?? '').slice(0, 200).join('')
        if (!PLAIN_CMDS.some(p => line.startsWith(p)) && NOTABLE.some(w => line.includes(w))) addOnce(cmds, redact(line))
      }
    }
  }

  // Passo 8.
  const lastFiles = files.slice(-cfg.retain_max_files)
  const lastCmds = cmds.slice(-cfg.retain_max_cmds)
  if (turns.length === 0 && lastFiles.length === 0) return { skip: 'no_content' }
  return { content: content(turns, lastFiles, lastCmds, cfg.retain_window_max_chars), turns, files: lastFiles, cmds: lastCmds }
}

// Passo 9 (build_content_chunk), alla lettera, con le lunghezze in code point.
function content(turns: readonly Turn[], files: readonly string[], cmds: readonly string[], max: number): string {
  let tail = [
    ...(files.length > 0 ? ['## Files modified', ...files.map(f => `- ${f}`), ''] : []),
    ...(cmds.length > 0 ? ['## Notable commands', ...cmds.map(c => `- ${c}`), ''] : []),
  ]
  const lines = turns.map(([role, text]) => `[${role}] ${text}\n`)
  const len = lines.map(l => cp(l).length)
  const lenOf = (i: number) => len[i] ?? 0
  const protectedIdx = [turns.findLastIndex(t => t[0] === 'user'), turns.findLastIndex(t => t[0] === 'assistant')]
    .filter(i => i >= 0)
    .sort((a, b) => a - b)
  const avail = () => max - cp([HEADER, ...tail].join('\n')).length
  if (avail() < sum(protectedIdx.map(j => Math.min(lenOf(j) + 1, Math.floor(max / 4))))) tail = []
  let budget = Math.max(0, avail())
  const cost = protectedIdx.map(j => lenOf(j) + 1)
  if (cost.length > 0 && sum(cost) > budget) {
    const short = cost.indexOf(Math.min(...cost))
    const shortCost = Math.min(cost[short] ?? 0, Math.floor(budget / cost.length))
    cost.forEach((_, x) => (cost[x] = x === short ? shortCost : budget - shortCost))
  }
  const kept: (string | undefined)[] = lines.map(() => undefined)
  protectedIdx.forEach((j, x) => (kept[j] = headTail(lines[j] ?? '', Math.max(0, (cost[x] ?? 0) - 1))))
  budget -= sum(protectedIdx.map(j => cp(kept[j] ?? '').length + 1))
  // La storia resta contigua: il primo turno che non entra ferma la raccolta.
  for (let i = lines.length - 1; i >= 0; i--) {
    if (protectedIdx.includes(i)) continue
    if (lenOf(i) + 1 > budget) break
    kept[i] = lines[i]
    budget -= lenOf(i) + 1
  }
  return strip([HEADER, ...kept.filter(l => l !== undefined), ...tail].join('\n'))
}

function headTail(t: string, m: number): string {
  const c = cp(t)
  if (c.length <= m) return t
  if (m <= 5) return m <= 0 ? '' : c.slice(-m).join('')
  const b = m - 5
  const h = Math.floor((b * 2) / 5)
  return `${c.slice(0, h).join('')}\n[…]\n${c.slice(c.length - (b - h)).join('')}`
}
