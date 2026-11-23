// Politica di accesso dei tool del broker. Pura: decide, non esegue.
//
// Perche serve una politica propria: un tool servito con `tool.call` che risponde
// `{ result }` NON passa dal motore dei permessi (nessun tool gira, quindi nessuna
// richiesta di permesso). Quello che il motore farebbe per un Write o un Bash qui
// lo dobbiamo fare noi: livello, tetti e conferma alla persona.

import type { BrokerGrants, BrokerTurn } from '../../types/index'
import type { BrokerConfig, Level } from './config'
import type { Access } from './specs'
import { oneLine } from './text'

/** Etichette dei dialoghi (italiano: le legge la persona). Il confronto con la risposta e esatto. */
export const ASK = {
  allow: 'Consenti',
  grant: 'Consenti per questa sessione',
  deny: 'Nega',
  erase: 'Elimina',
  keep: 'Annulla',
} as const

/** off: nessun tool. read: solo lettura. write: tutto. */
export function levelAllows(level: Level, access: Access): boolean {
  if (level === 'off') return false
  return level === 'write' || access === 'read'
}

export function levelProblem(level: Level, access: Access): string | undefined {
  if (levelAllows(level, access)) return undefined
  return level === 'off' ? 'the broker tools are switched off in this project' : `this tool needs write access, but the broker is set to '${level}'`
}

/** Conta una chiamata nel turno. Pura e rieseguibile: la usa `update()` di $.state, che puo ripetere il calcolo. */
export function bumpTurn(turn: BrokerTurn, access: Access): BrokerTurn {
  return { ...turn, calls: turn.calls + 1, writes: turn.writes + (access === 'read' ? 0 : 1) }
}

/** Il motivo per cui il turno ha esaurito i tetti, o undefined se la chiamata e ancora ammessa. */
export function capProblem(turn: BrokerTurn, config: BrokerConfig, access: Access): string | undefined {
  if (turn.calls > config.maxCallsPerTurn) {
    return `call limit reached (${config.maxCallsPerTurn} per turn). Stop calling tools and answer the user; the limit resets next turn.`
  }
  if (access !== 'read' && turn.writes > config.maxWritesPerTurn) {
    return `write limit reached (${config.maxWritesPerTurn} per turn). Keep the rest for the next turn.`
  }
  return undefined
}

export type Confirmation =
  | { needed: false }
  | { needed: true; question: string; options: string[]; erases: boolean }

/**
 * Serve una conferma alla persona?
 *  - read: mai.
 *  - write: solo con confirm='writes', a meno che la persona abbia gia detto "per questa sessione".
 *  - destructive: sempre, tranne confirm='never'. Il permesso di sessione NON copre le cancellazioni.
 * `what` e una descrizione gia ripulita del bersaglio (non il contenuto intero).
 */
export function confirmation(config: BrokerConfig, access: Access, grants: BrokerGrants, what: string, reason: string): Confirmation {
  if (access === 'read' || config.confirm === 'never') return { needed: false }
  const target = oneLine(what, 90)
  if (access === 'destructive') {
    const why = reason.length > 0 ? ` Motivo dato dal modello: ${oneLine(reason, 100)}.` : ''
    return { needed: true, erases: true, question: `Il modello vuole eliminare per sempre: ${target}.${why} Procedere?`, options: [ASK.erase, ASK.keep] }
  }
  if (config.confirm !== 'writes' || grants.writes) return { needed: false }
  return { needed: true, erases: false, question: `Il modello vuole scrivere nella memoria del progetto: ${target}. Consentire?`, options: [ASK.allow, ASK.grant, ASK.deny] }
}

export type Reply = 'yes' | 'grant' | 'no'

/** Legge la risposta del dialogo. Solo le etichette esatte valgono: un testo libero ("Other") e un no. */
export function readReply(answer: string, asked: Extract<Confirmation, { needed: true }>): Reply {
  if (asked.erases) return answer === ASK.erase ? 'yes' : 'no'
  if (answer === ASK.grant) return 'grant'
  return answer === ASK.allow ? 'yes' : 'no'
}

export type Verdict = { decision: 'allow' | 'ask' | 'deny'; reason: string }

/** Il verdetto "a secco" per `tool.check`: stessa politica, senza chiedere nulla. */
export function checkVerdict(config: BrokerConfig, access: Access, grants: BrokerGrants): Verdict {
  const blocked = levelProblem(config.level, access)
  if (blocked !== undefined) return { decision: 'deny', reason: blocked }
  const asked = confirmation(config, access, grants, 'a note', '')
  return asked.needed ? { decision: 'ask', reason: 'the user is asked to confirm this action' } : { decision: 'allow', reason: 'allowed by the broker policy' }
}
