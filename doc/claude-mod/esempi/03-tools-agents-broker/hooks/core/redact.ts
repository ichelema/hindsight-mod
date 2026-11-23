// Redazione dei contenuti sensibili. Pura. Si applica in quattro punti: prima di
// salvare una nota, prima di scrivere una riga di audit, prima di mandare testo a
// `$.model.*` e prima di esportare. Le espressioni sono lineari (niente
// backtracking annidato) e l'input e sempre gia tagliato dal chiamante.

export type RedactResult = { text: string; hits: string[] }

type Rule = { kind: string; pattern: RegExp; replace?: (...match: string[]) => string }

const mask = (kind: string): string => `[REDACTED:${kind}]`

// Valori banali che seguono "token:" o "password=" e non sono segreti.
const NOT_SECRET = '(?!(?:true|false|null|none|undefined|yes|no|required|optional|string|number)\\b)'

// L'ordine conta: le regole piu specifiche (chiavi con prefisso noto) prima di quelle generiche.
const SECRET_RULES: readonly Rule[] = [
  { kind: 'private-key', pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z0-9 ]*PRIVATE KEY-----|$)/g },
  { kind: 'anthropic-key', pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/g },
  { kind: 'api-key', pattern: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'github-token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g },
  { kind: 'slack-token', pattern: /\bxox[abeprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'aws-key', pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: 'google-key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { kind: 'stripe-key', pattern: /\b[sr]k_(?:live|test)_[0-9A-Za-z]{16,}/g },
  { kind: 'npm-token', pattern: /\bnpm_[A-Za-z0-9]{36}\b/g },
  { kind: 'jwt', pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: 'bearer', pattern: /\b(Bearer)\s+[A-Za-z0-9._~+/=-]{16,}/gi, replace: (_m, word) => `${word} ${mask('bearer')}` },
  {
    // schema://utente:password@host -> si conserva tutto tranne la password
    kind: 'url-credentials',
    pattern: /\b([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s:@/]{1,64}):([^\s@/]{1,128})@/gi,
    replace: (_m, scheme, user) => `${scheme}${user}:${mask('url-credentials')}@`,
  },
  {
    // password=..., token: "...", "the password is ..." (nome, separatore, valore)
    kind: 'secret-assignment',
    pattern: new RegExp(
      `\\b(password|passwd|pwd|passphrase|secret|token|api[_-]?key|apikey|auth|authorization|credential|client[_-]?secret|access[_-]?key|private[_-]?key)\\b(\\s*[:=]\\s*|\\s+is\\s+)${NOT_SECRET}("[^"\\n]{3,200}"|'[^'\\n]{3,200}'|[^\\s"'\`,;]{4,200})`,
      'gi',
    ),
    replace: (_m, name, separator) => `${name}${separator}${mask('secret')}`,
  },
]

/** Rimpiazza i segreti con [REDACTED:tipo]. `hits` elenca i tipi trovati (mai i valori). */
export function redactSecrets(input: string): RedactResult {
  let text = input
  const hits: string[] = []
  for (const rule of SECRET_RULES) {
    let found = false
    text = text.replace(rule.pattern, (...args: unknown[]) => {
      found = true
      const strings = args.filter((arg): arg is string => typeof arg === 'string')
      return rule.replace ? rule.replace(...strings) : mask(rule.kind)
    })
    if (found && !hits.includes(rule.kind)) hits.push(rule.kind)
  }
  return { text, hits }
}

const EMAIL = /\b[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,255}\.[A-Za-z]{2,24}\b/g
// Nome utente nei percorsi di casa: C:\Users\mario, /home/mario, /Users/mario.
const HOME_WINDOWS = /\b([A-Za-z]:[\\/]Users[\\/])([^\\/\s"']+)/gi
const HOME_POSIX = /(^|[\s"'(=])(\/(?:home|Users)\/)([^/\s"']+)/g

/** Come redactSecrets, in piu maschera email e nomi utente nei percorsi: per audit ed export. */
export function redactForLog(input: string): RedactResult {
  const base = redactSecrets(input)
  let text = base.text
  const hits = [...base.hits]
  const before = text
  text = text
    .replace(EMAIL, mask('email'))
    .replace(HOME_WINDOWS, (_m, prefix) => `${String(prefix)}<user>`)
    .replace(HOME_POSIX, (_m, lead, prefix) => `${String(lead)}${String(prefix)}<user>`)
  if (text !== before) hits.push('pii')
  return { text, hits }
}
