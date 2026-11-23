// Contratto di stato di policy-guard: i tipi dei valori che il plugin tiene in
// `$.state` (sessione, reattivo, sopravvive al hot reload) e la forma dei dati
// che persiste in `$.store` (ledger). E' l'unico posto in cui questi tipi sono
// scritti: il codice li importa con `import type ... from '../../types'`.
//
// Regole del contratto: file autonomo (nessun import), JSON puro (niente
// `undefined`, Date, Map: i valori attraversano il confine host/plugin).

export type PolicyGuardMode = 'enforce' | 'audit'

/** Esito della domanda all'utente (`$.ui.ask`) per una decisione `ask`. */
export type PolicyGuardAskOutcome =
  | 'allowed' // "consenti una volta"
  | 'allowed-session' // "consenti per la sessione": la regola non chiede piu'
  | 'denied' // l'utente ha scelto "nega" (o risposto altro)
  | 'timeout' // nessuna risposta entro askTimeoutSeconds
  | 'headless' // nessuno a cui chiedere (-p, SDK): deny per policy
  | 'headless-allowed' // nessuno a cui chiedere e headlessPolicy=allow: consentito, ma registrato
  | 'closed' // dialog chiuso/rifiutato (`$.ui.ask` ha rigettato)
  | 'aborted' // turno interrotto mentre si attendeva
  | 'unsupported' // chiamata `$` di un'altra mod: niente dialog, deny

/** Una riga del ledger di audit (ring buffer). Tutti i testi sono redatti. */
export type PolicyGuardLedgerEntry = {
  /** Prefisso (8 car.) dell'id di sessione: con `n` forma la chiave unica. */
  sid: string
  /** Numero progressivo nella sessione (1..). */
  n: number
  /** Epoch ms. */
  t: number
  /** Nome dello strumento (`Bash`, `mcp__x__y`) o dell'op (`fs.write`). */
  tool: string
  /** Plugin che ha originato una chiamata `$` (solo op), altrimenti null. */
  via: string | null
  /** Cio' che e' successo alla chiamata vista dal modello. */
  decision: 'allow' | 'deny'
  /** Cio' che la policy aveva deciso, prima di modalita' e risposta ask. */
  would: 'allow' | 'deny' | 'ask'
  ask: PolicyGuardAskOutcome | null
  /** Regola decisiva (null = default `unmatched`). */
  rule: string | null
  /** Tutte le regole scattate (anche log/rewrite). */
  matched: string[]
  /** Descrizione delle riscritture applicate (vuoto se nessuna). */
  rewrote: string[]
  mode: PolicyGuardMode
  /** Riassunto breve e redatto dell'input (mai il contenuto dei file). */
  summary: string
  reason: string
  /** Prova leggibile: classe di comando, percorso, argomento. */
  evidence: string
  /** Marcatori: `fail-closed`, `truncated`, `unplaceable`, `audit`. */
  flags: string[]
}

/** Il ledger com'e' in `$.state` e in `$.store` (chiave `ledger`). */
export type PolicyGuardLedger = {
  /** Versione dello schema di persistenza (vedi core/ledger.ts: migrazione). */
  schema: number
  /** Ultimo `n` assegnato nella sessione. */
  seq: number
  /** Dal piu' vecchio al piu' recente, al massimo `ledgerSize`. */
  entries: PolicyGuardLedgerEntry[]
}

export type PolicyGuardCounters = {
  total: number
  allowed: number
  denied: number
  asked: number
  askAllowed: number
  askDenied: number
  rewritten: number
  logged: number
  /** Audit: quanti deny/ask sarebbero scattati in enforce. */
  wouldDeny: number
  wouldAsk: number
  /** Chiamate decise dal `.catch` (guardia fallita) con lo snapshot mirror. */
  failClosed: number
  /** Errori interni assorbiti (bookkeeping, I/O). */
  errors: number
}

export type PolicyGuardSession = {
  sid: string
  startedAt: number
  isInteractive: boolean
  cwd: string
  home: string
  platform: 'win32' | 'posix'
  pluginRoot: string
  /** false finche' session.start non ha finito di inizializzare. */
  ready: boolean
}

/** Cosa regola il motore in questo momento (testo + metadati, non regex). */
export type PolicyGuardRulesInfo = {
  /** Cresce a ogni caricamento: il mirror ricompila quando cambia. */
  revision: number
  source: 'defaults' | 'file'
  path: string | null
  /** Testo JSON del file regole (null = solo default incorporate). */
  text: string | null
  ruleCount: number
  warnings: string[]
  /** Ultimo errore di caricamento (il set precedente resta attivo). */
  error: string | null
  loadedAt: number
}

declare module 'claude-code' {
  interface PluginState {
    'policy-guard': {
      counters: PolicyGuardCounters
      session: PolicyGuardSession
      /** `Shaped`: se la forma cambia, il codice nuovo rifiuta il vecchio valore. */
      ledger: Shaped<PolicyGuardLedger>
      /** Id delle regole `ask` approvate "per la sessione". */
      approvals: string[]
      rules: PolicyGuardRulesInfo
    }
  }
}
