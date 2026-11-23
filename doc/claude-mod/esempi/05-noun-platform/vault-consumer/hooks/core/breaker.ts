// Interruttore della cache: dopo troppi errori consecutivi del vault, o appena la cache non è più
// affidabile (invalidazione fallita, provider che rifiuta le scritture), la cache si spegne per il resto
// della sessione e gli strumenti girano come se la mod non ci fosse. Meglio nessuna cache che una stantia.
//
// Le serie di errori sono PER OPERAZIONE (lettura, scrittura, invalidazione): se solo le scritture falliscono,
// le letture che riescono non devono azzerare il conto, altrimenti l'interruttore non scatterebbe mai.
import { FAILURE_LIMIT } from './constants'

export type BreakerView = { isOpen: boolean; reason: string }

export type Breaker = {
  isOpen: () => boolean
  view: () => BreakerView
  recordSuccess: (kind: string) => void
  /** Registra un errore dell'operazione `kind`; ritorna `true` se questo errore ha aperto l'interruttore. */
  recordFailure: (kind: string, reason: string) => boolean
  /** Apre subito, senza aspettare il limite: per i guasti che non si risolvono da soli. */
  trip: (reason: string) => void
  reset: () => void
}

export function createBreaker(limit: number = FAILURE_LIMIT): Breaker {
  const failures = new Map<string, number>()
  let reason: string | undefined
  return {
    isOpen: () => reason !== undefined,
    view: () => ({ isOpen: reason !== undefined, reason: reason ?? '' }),
    recordSuccess(kind) {
      failures.set(kind, 0)
    },
    recordFailure(kind, why) {
      const count = (failures.get(kind) ?? 0) + 1
      failures.set(kind, count)
      if (reason === undefined && count >= limit) {
        reason = `${count} errori consecutivi in ${kind} (l'ultimo: ${why})`
        return true
      }
      return false
    },
    trip(why) {
      reason ??= why
    },
    reset() {
      failures.clear()
      reason = undefined
    },
  }
}
