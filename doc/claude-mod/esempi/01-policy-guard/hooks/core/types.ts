// Tipi condivisi dal "core puro". Nessun modulo in hooks/core/ importa
// 'claude-code' a runtime e nessuno tocca `$`: il validatore statico del
// motore segue `$` solo dentro funzioni dichiarate nello stesso file, quindi
// tutta la logica che si vuole testare senza il test kit sta qui, e l'adapter
// (hooks/register.ts) e' l'unico file che parla con l'host.

export type {
  PolicyGuardAskOutcome as AskOutcome,
  PolicyGuardCounters as Counters,
  PolicyGuardLedger as Ledger,
  PolicyGuardLedgerEntry as LedgerEntry,
  PolicyGuardMode as Mode,
  PolicyGuardRulesInfo as RulesInfo,
  PolicyGuardSession as SessionInfo,
} from '../../types'

export type Platform = 'win32' | 'posix'

/** Effetti ammessi in una regola. `log` e `rewrite` non chiudono la valutazione. */
export type Effect = 'allow' | 'deny' | 'ask' | 'log' | 'rewrite'
/** Effetti finali di una decisione. */
export type FinalEffect = 'allow' | 'deny' | 'ask'

/** Da dove viene la chiamata: uno strumento del modello o una chiamata `$` di un'altra mod. */
export type CallSource = 'tool' | 'op'

/** Classi di percorso predefinite (vedi paths.ts). */
export type PathClassId = 'secret' | 'dotfile-home' | 'claude-config' | 'git-internal' | 'system' | 'policy-self'

/** Come un comando tocca un percorso. `unknown` = non sappiamo se legge o scrive. */
export type Access = 'read' | 'write' | 'unknown'
/** Filtro di accesso in una regola. */
export type RuleAccess = 'read' | 'write' | 'any'

/** La chiamata da valutare, normalizzata dall'adapter. */
export type CallInput = {
  tool: string
  source: CallSource
  /** Argomenti dello strumento (senza i campi riservati dell'envelope). */
  input: Readonly<Record<string, unknown>>
  /** Plugin che ha originato una chiamata `$` (solo `source: 'op'`). */
  via?: string
}

/** Contesto di valutazione: tutto cio' che il core deve sapere dell'ambiente. */
export type EvalContext = {
  /** Radice del progetto (`$.session.root()`); '' = ignota (tutto e' "fuori"). */
  root: string
  cwd: string
  /** '' = ignota: `~` e `$HOME` diventano non risolvibili. */
  home: string
  platform: Platform
  extraRoots: readonly string[]
  /** Percorsi da proteggere come classe `policy-self` (file regole, cartella plugin). */
  selfPaths: readonly string[]
  /** Oltre questa lunghezza un argomento stringa viene troncato prima dei test. */
  maxArgChars: number
}

export const DEFAULT_MAX_ARG_CHARS = 20_000
