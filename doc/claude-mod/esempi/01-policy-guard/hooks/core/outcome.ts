// Dalla decisione della policy all'esito vero: modalita' (enforce/audit) e
// risposta alla domanda all'utente. Una funzione pura e piccola, perche' e'
// qui che si decide se una chiamata passa: merita test propri.
//
// Regola fail-closed: una decisione `ask` senza una risposta affermativa
// esplicita e' un deny. Timeout, dialog chiuso, turno interrotto, assenza di un
// utente (-p) e risposte libere ("Altro") NON sono mai un si.

import type { Decision } from './engine'
import type { AskOutcome, Mode } from './types'

export const ASK_ONCE = 'Consenti una volta'
export const ASK_SESSION = 'Consenti per la sessione'
export const ASK_DENY = 'Nega'
export const ASK_LABELS: readonly string[] = [ASK_ONCE, ASK_SESSION, ASK_DENY]

const ALLOWING: ReadonlySet<AskOutcome> = new Set<AskOutcome>(['allowed', 'allowed-session', 'headless-allowed'])

/** Confronto ESATTO con le etichette: la risposta puo' essere testo libero ("Altro"). */
export function parseAskAnswer(answer: unknown): AskOutcome {
  if (answer === ASK_ONCE) return 'allowed'
  if (answer === ASK_SESSION) return 'allowed-session'
  return 'denied'
}

export type Settled = {
  /** Cio' che succede alla chiamata. */
  final: 'allow' | 'deny'
  /** Cio' che la policy aveva deciso. */
  would: 'allow' | 'deny' | 'ask'
  /** Esito della domanda; null se non c'e' stata (nemmeno in audit). */
  ask: AskOutcome | null
  /** Le riscritture pianificate vanno applicate? */
  applyChanges: boolean
  /** Ricordare l'approvazione per il resto della sessione? */
  rememberApproval: boolean
}

export function settle(input: { decision: Decision; mode: Mode; ask: AskOutcome | null }): Settled {
  const would = input.decision.effect
  if (input.mode === 'audit') return { final: 'allow', would, ask: null, applyChanges: false, rememberApproval: false }
  if (would === 'allow') return { final: 'allow', would, ask: null, applyChanges: true, rememberApproval: false }
  if (would === 'deny') return { final: 'deny', would, ask: null, applyChanges: false, rememberApproval: false }
  const outcome: AskOutcome = input.ask ?? 'closed'
  const allowed = ALLOWING.has(outcome)
  return { final: allowed ? 'allow' : 'deny', would, ask: outcome, applyChanges: allowed, rememberApproval: outcome === 'allowed-session' }
}

/** Chi deve rispondere? Le chiamate `$` di altre mod e le esecuzioni senza utente non possono aprire un dialog. */
export function askRoute(input: { source: 'tool' | 'op'; isInteractive: boolean; headlessPolicy: 'deny' | 'allow' }): 'dialog' | AskOutcome {
  if (input.source === 'op') return 'unsupported'
  if (!input.isInteractive) return input.headlessPolicy === 'allow' ? 'headless-allowed' : 'headless'
  return 'dialog'
}
