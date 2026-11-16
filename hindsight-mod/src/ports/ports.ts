// Porte del core (spec/fondamenta/spec.md §1). Hanno la forma di $.fs e $.clock: l'adapter è $.fs o $.clock stesso.
// HttpPort, StorePort e SessionPort arrivano con i ticket che le usano (ICH-239, ICH-240, ICH-237).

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
