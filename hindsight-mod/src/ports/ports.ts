// Porte del core (spec/fondamenta/spec.md §1). Hanno la forma di $.fs, $.clock, $.http e $.store: l'adapter è $.fs, $.clock,
// $.http o $.store stesso. SessionPort ha solo i metodi che il core usa, gli altri arrivano con i loro ticket.

export type HttpInit = { method?: string; headers?: Record<string, string>; body?: string }

// Senza scadenza, come $.http.fetch: la scadenza la mette fetchWithin (src/core/http.ts).
export type HttpPort = {
  fetch: (url: string, init?: HttpInit) => Promise<{ status: number; ok: boolean; text: string }>
}

export type FsPort = {
  read: (path: string) => Promise<string>
  write: (path: string, text: string) => Promise<void>
  stat: (path: string) => Promise<{ size: number; mtimeMs: number }>
  exists: (path: string) => Promise<boolean>
}

// Un solo file JSON per plugin, 4 MiB per tutte le sessioni (ADR 0011). Dove un altro processo può scrivere la stessa
// chiave fra una lettura e una scrittura, il core legge con getVersioned e scrive o cancella con setIf o deleteIf (ADR
// 0036): vero solo se la chiave era ancora a quella versione (0: assente). La versione è un gettone da restituire, mai da
// confrontare o salvare; può cambiare anche senza scritture. getVersioned può rifiutare come una scrittura.
export type StorePort = {
  get: (key: string) => Promise<unknown>
  set: (key: string, value: unknown) => Promise<void>
  delete: (key: string) => Promise<void>
  keys: () => Promise<string[]>
  getVersioned: (key: string) => Promise<{ value: unknown; version: number }>
  setIf: (key: string, value: unknown, version: number) => Promise<boolean>
  deleteIf: (key: string, version: number) => Promise<boolean>
}

export type Timer = { cancel: () => void }

export type ClockPort = {
  now: () => Promise<number>
  sleep: (ms: number) => Promise<void>
  after: (ms: number, fn: () => void) => Timer
  every: (ms: number, fn: () => void) => Timer
}

// Forma di $.session.repo(): root è la radice del working tree principale anche in un worktree; null fuori da git.
export type SessionRepo = { root: string; remote: string | null }

// Una riga di $.session.messages() (spec/retain/spec.md §4): il retain usa solo ruolo, testo e tool chiamati. Una riga
// di solo pensiero ha text vuoto; input viene dal modello e può non avere la forma attesa.
export type SessionRow = { role: string; text: string; toolUses: readonly { tool: string; input: unknown }[] }

// Branch e commit della cartella della sessione (spec/retain/spec.md §1): stringa vuota dove git non risponde.
export type GitInfo = { branch: string; commit: string }

// surfaces: dove la sessione disegna (terminal, desktop, mobile…); vuoto in claude -p e nell'SDK.
// cwd: la cartella in cui gira la sessione, che può non essere root. git non rifiuta mai.
export type SessionPort = {
  root: () => Promise<string>
  cwd: () => Promise<string>
  repo: () => Promise<SessionRepo | null>
  surfaces: () => Promise<readonly string[]>
  git: () => Promise<GitInfo>
}

// Memoria di una risposta valida del recall (spec/recall/spec.md §6): gli altri campi non contano.
export type RecallMemory = { text: string; type?: string | null; entities?: string[] | null }
export type ConsentAnswer = 'yes' | 'no' | 'timeout' | 'no_ui'

// Domanda del recall (spec/recall/spec.md §1, §12): riceve le memorie da chiedere; il core non conosce il pannello.
export type RecallConsentPort = {
  ask: (memories: readonly RecallMemory[]) => Promise<ConsentAnswer>
}

// Interfaccia del retain (spec/retain/spec.md §1): available() dice se la UI delle domande c'è (una superficie
// collegata, spec/ui/spec.md §1); log è una riga nella conversazione, fuori dal contesto ($.ui.log); changed() dopo ogni
// domanda aggiunta, tolta o rimessa, così la UI ridisegna.
export type RetainUiPort = {
  available: () => Promise<boolean>
  log: (line: string) => void
  changed: () => void
}
