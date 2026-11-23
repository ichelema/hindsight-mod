// Contratto di persistenza del core. Il core non conosce `$`: riceve questo oggetto
// e l'adapter (register.ts) lo costruisce sopra `$.store`. Cosi la logica di
// memoria, checklist e audit si prova con un Map in memoria, senza il motore.
//
// Layout del `$.store` (4 MiB in tutto, JSON, NON atomico, condiviso da tutte le
// sessioni e i processi del plugin). Regola: una chiave per elemento, cosi due
// processi che scrivono cose diverse non si pestano; mai un contatore o un
// indice condiviso da leggere-modificare-riscrivere.
//
//   meta        { v, createdAt, migratedAt? }   versione dello schema
//   n:<id>      una nota (id = hash del testo: stesso testo, stessa chiave)
//   c:<lista>   una checklist (le sue voci stanno insieme: lista = unita di scrittura)
//   a:<tempo>   una voce di audit (ordinabile per chiave, mai riscritta)
//   notes       SOLO schema v0 (un array unico), letto dalla migrazione e poi cancellato

export interface Storage {
  get(key: string): Promise<unknown>
  set(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  keys(): Promise<string[]>
}

export const KEY = {
  meta: 'meta',
  legacyNotes: 'notes',
  notePrefix: 'n:',
  listPrefix: 'c:',
  auditPrefix: 'a:',
  note: (id: string): string => `n:${id}`,
  list: (name: string): string => `c:${name}`,
} as const

/** Le chiavi con un certo prefisso, nell'ordine in cui `$.store.keys()` le da. */
export async function keysWith(storage: Storage, prefix: string): Promise<string[]> {
  return (await storage.keys()).filter(key => key.startsWith(prefix))
}

/** Confronto di valori JSON per forma: serve a capire se un'altra scrittura ci ha sovrascritto. */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

/**
 * Legge-modifica-scrive una chiave con verifica a posteriori. Non e atomico (lo
 * store non offre CAS): dopo la scrittura rilegge e, se un altro processo ha
 * scritto nel frattempo, rifa il giro. Riduce la finestra di corsa, non la chiude:
 * lo dice anche il README.
 */
export async function mutateKey<T>(
  storage: Storage,
  key: string,
  change: (current: unknown) => { next: unknown; value: T },
  attempts = 3,
): Promise<T> {
  let last: T | undefined
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const { next, value } = change(await storage.get(key))
    // `next` indefinito = niente da scrivere (lo store non accetta `undefined` come valore).
    if (next === undefined) return value
    await storage.set(key, next)
    last = value
    if (sameJson(await storage.get(key), next)) return value
  }
  // Tutti i tentativi hanno perso la corsa: l'ultimo valore calcolato e comunque il piu recente.
  return last as T
}
