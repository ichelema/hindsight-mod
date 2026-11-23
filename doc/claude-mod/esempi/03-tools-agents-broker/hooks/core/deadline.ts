// Gara tra un lavoro e una scadenza. Il timer non lo possiede il core: arriva dall'adapter
// (`$.clock.after`), cosi la scadenza segue l'orologio del motore, che i test pilotano.
// Il lavoro NON viene interrotto da qui: se perde la gara, resta in volo e il suo
// esito (anche un rifiuto) viene ignorato senza lasciare promesse rifiutate non gestite.

export type Raced<T> = { kind: 'done'; value: T } | { kind: 'late' } | { kind: 'failed'; error: unknown }

/** Arma la scadenza: richiama `fire` quando e trascorsa, e restituisce il modo di disarmarla. */
export type Arm = (fire: () => void) => { cancel: () => void }

export function raceDeadline<T>(work: Promise<T>, arm: Arm): Promise<Raced<T>> {
  return new Promise<Raced<T>>(resolve => {
    let isSettled = false
    let timer: { cancel: () => void } | undefined
    const settle = (outcome: Raced<T>): void => {
      if (isSettled) return
      isSettled = true
      timer?.cancel()
      resolve(outcome)
    }
    timer = arm(() => settle({ kind: 'late' }))
    // Una scadenza gia scattata dentro `arm` ha chiuso la gara prima che `timer` esistesse.
    if (isSettled) timer.cancel()
    work.then(
      value => settle({ kind: 'done', value }),
      (error: unknown) => settle({ kind: 'failed', error }),
    )
  })
}
