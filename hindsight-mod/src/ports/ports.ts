// Porte del core (spec/fondamenta/spec.md §1). Hanno la forma di $.fs, $.clock e $.http: l'adapter è $.fs, $.clock o $.http stesso.
// StorePort e SessionPort arrivano con i ticket che le usano (ICH-240, ICH-237).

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

export type Timer = { cancel: () => void }

export type ClockPort = {
  now: () => Promise<number>
  sleep: (ms: number) => Promise<void>
  after: (ms: number, fn: () => void) => Timer
  every: (ms: number, fn: () => void) => Timer
}
