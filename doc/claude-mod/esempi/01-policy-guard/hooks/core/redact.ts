// Redazione dei segreti e riassunti brevi delle chiamate.
//
// Il ledger e i messaggi non devono mai diventare una seconda copia dei segreti
// che la policy dovrebbe proteggere. Due difese: (1) di una chiamata si tiene un
// riassunto brevissimo, mai il contenuto dei file ne' i campi sconosciuti;
// (2) ogni testo che finisce nel ledger passa da `redact`. La redazione e'
// euristica (pattern noti): riduce il rischio, non lo azzera, ed e' scritto nel README.

import type { CallInput } from './types'

const MASK = '***'

type Rule = { re: RegExp; to: string }

const RULES: readonly Rule[] = [
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, to: `[chiave privata ${MASK}]` },
  { re: /\b(authorization\s*[:=]\s*(?:bearer|basic|token)\s+)[^\s'"]+/gi, to: `$1${MASK}` },
  { re: /\b(bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, to: `$1${MASK}` },
  { re: /(:\/\/[^\s:/@]+:)[^\s@/]+(@)/g, to: `$1${MASK}$2` },
  { re: /(--?(?:password|passwd|pwd|pass|token|secret|api[-_]?key|apikey|auth|access[-_]?key|client[-_]?secret)(?:=|\s+))[^\s'"]+/gi, to: `$1${MASK}` },
  { re: /(\s-u\s+[^\s:'"]+:)[^\s'"]+/g, to: `$1${MASK}` },
  { re: /\b([A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|CREDENTIAL|PRIVATE)[A-Za-z0-9_]*\s*=\s*)(?:"[^"]*"|'[^']*'|[^\s;&|]+)/gi, to: `$1${MASK}` },
  { re: /([?&](?:token|access_token|api_key|apikey|key|secret|password|sig|signature|auth)=)[^&\s#]+/gi, to: `$1${MASK}` },
  { re: /\bsk-[A-Za-z0-9_-]{16,}/g, to: `sk-${MASK}` },
  { re: /\b(gh[pousr]_)[A-Za-z0-9]{20,}/g, to: `$1${MASK}` },
  { re: /\bgithub_pat_[A-Za-z0-9_]{20,}/g, to: `github_pat_${MASK}` },
  { re: /\b(xox[abprs]-)[A-Za-z0-9-]{10,}/g, to: `$1${MASK}` },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, to: `AKIA${MASK}` },
  { re: /\bAIza[0-9A-Za-z_-]{30,}/g, to: `AIza${MASK}` },
  { re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, to: `[jwt ${MASK}]` },
]

/** Sostituisce i segreti riconoscibili con `***`. Mai un'eccezione: nel dubbio ritorna il testo troncato. */
export function redact(text: string): string {
  if (typeof text !== 'string') return ''
  // Un testo enorme non si passa a dieci regex: il ledger tiene comunque solo l'inizio.
  let out = text.length > 20_000 ? text.slice(0, 20_000) : text
  try {
    for (const rule of RULES) out = out.replace(rule.re, rule.to)
  } catch {
    return out.slice(0, 40)
  }
  return out
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text
  return text.slice(0, Math.max(0, max - 1)) + '…'
}

/** Una riga sola: a-capo e tabulazioni diventano simboli visibili, il resto dei controlli sparisce. */
export function oneLine(text: string): string {
  return text.replace(/\r?\n/g, ' ↵ ').replace(/\t/g, ' ').replace(/[\u0000-\u001f\u007f]/g, '')
}

/** Riassunto breve, su una riga e redatto, di cio' che la chiamata fa. */
export function summarizeCall(call: CallInput, max = 200): string {
  const input = call.input
  let raw = ''
  if (typeof input.command === 'string' && (call.tool === 'Bash' || call.tool === 'PowerShell' || call.tool === 'Monitor')) {
    raw = input.command
  } else if (Array.isArray(input.argv)) {
    raw = (input.argv as unknown[]).filter((v): v is string => typeof v === 'string').join(' ')
  } else if (typeof input.file_path === 'string') {
    raw = input.file_path
  } else if (typeof input.notebook_path === 'string') {
    raw = input.notebook_path
  } else if (typeof input.path === 'string') {
    raw = input.path
  } else if (typeof input.url === 'string') {
    raw = input.url
  } else {
    // Strumento sconosciuto: solo i NOMI dei campi, mai i valori.
    const keys = Object.keys(input).filter(k => k !== 'tool' && k !== 'tool_use_id' && k !== 'agentId')
    raw = keys.length === 0 ? '' : `{${keys.slice(0, 8).join(', ')}${keys.length > 8 ? ', …' : ''}}`
  }
  return clip(oneLine(redact(raw)), max)
}
