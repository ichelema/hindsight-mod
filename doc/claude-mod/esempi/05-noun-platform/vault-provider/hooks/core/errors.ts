// Errori del provider. Le classi servono a distinguere un errore di programmazione
// del chiamante (VaultInputError) da un problema transitorio (VaultBusyError).

/** Argomento non valido: nome, TTL o valore che il chiamante non avrebbe dovuto passare. */
export class VaultInputError extends Error {
  constructor(message: string) {
    super(`vault: ${message}`)
    this.name = 'VaultInputError'
  }
}

/** Troppi scrittori concorrenti sullo stesso documento: il chiamante può riprovare. */
export class VaultBusyError extends Error {
  constructor(namespace: string) {
    super(`vault: namespace "${namespace}" modificato di continuo da altri processi, riprova`)
    this.name = 'VaultBusyError'
  }
}
