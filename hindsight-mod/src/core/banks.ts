import type { SessionPort, SessionRepo } from '../ports/ports'
import { type Config, dotSegment } from './config'

// Risoluzione dei bank (spec/fondamenta/spec.md §7): logica del legacy, repo letto da $.session.repo() a ogni
// risoluzione. Niente git lanciato dalla mod e niente cache dello slug.

// Identità di un remote: host/percorso in minuscolo, senza utente, porta e .git (§7, sei passi).
export function remoteIdentity(remote: string): string {
  const s = remote.trim().replace(/\/+$/, '').replace(/\.git$/, '')
  const m = /^[^@/]+@([^:/]+):(.+)$/.exec(s) ?? /^(?:https?|ssh|git):\/\/(?:[^@/]+@)?([^/]+)\/(.+)$/.exec(s)
  if (!m) return s.toLowerCase()
  return `${(m[1] ?? '').replace(/:\d+$/, '').toLowerCase()}/${(m[2] ?? '').toLowerCase()}`
}

// ADR 0029: un pezzo . o .. vale come un pezzo vuoto, nel remote e nel nome della cartella (radice non canonica).
const named = (piece = '') => (dotSegment(piece) ? '' : piece)

// Slug: l'ultimo pezzo di remote, diviso su / e :, senza .git; vuoto → nome della cartella root.
// Su Windows la radice usa anche \; su POSIX \ è un carattere del nome (come il lettore del file del progetto).
export function slugOf(repo: SessionRepo): string {
  const slug = named((repo.remote ?? '').replace(/\/+$/, '').split(/[/:]/).pop()?.replace(/\.git$/, ''))
  if (slug !== '') return slug
  // Una radice UNC comincia con due separatori, anche nella forma //server/share che git usa su Windows.
  const unc = /^[\\/]{2}[^\\/]/.test(repo.root)
  if (repo.root.startsWith('/') && !unc) return named(repo.root.split('/').filter(Boolean).pop())
  // La radice di un volume (C:\, \\server\share, \\?\C:\, \\?\UNC\server\share) non ha un nome di cartella:
  // slug vuoto, come per / su POSIX.
  const parts = repo.root.split(/[\\/]+/).filter(Boolean)
  const volume = !unc ? (/^[A-Za-z]:$/.test(parts[0] ?? '') ? 1 : 0)
    : /^[?.]$/.test(parts[0] ?? '') && parts[1]?.toUpperCase() === 'UNC' ? 4
    : 2
  return parts.length > volume ? named(parts.pop()) : ''
}

// Come urllib.parse.quote(nome, safe=""): restano solo A-Z a-z 0-9 - . _ ~, ogni altro byte UTF-8 diventa %XX.
// Non è encodeURIComponent, che lascia ! ' ( ) * e lancia su un surrogato isolato.
export const encodeBank = (name: string) =>
  Array.from(new TextEncoder().encode(name), b => {
    const c = String.fromCharCode(b)
    return /[A-Za-z0-9\-._~]/.test(c) ? c : `%${b.toString(16).toUpperCase().padStart(2, '0')}`
  }).join('')

export const bankUrl = (apiBase: string, bank: string) => `${apiBase.replace(/\/+$/, '')}/banks/${encodeBank(bank)}`

export type BankConfig = Pick<Config, 'core_bank' | 'core_repo' | 'retain_bank' | 'recall_banks'>
// repo: git (dentro un repo), none (fuori da git), error (repo() ha rifiutato: il core vale solo per questa risoluzione).
export type Banks = {
  retain_bank: string
  recall_banks: string[]
  slug: string | null
  identity: string | null
  repo: 'git' | 'none' | 'error'
}

// Bank di scrittura e di lettura con un solo repo() per risoluzione. Non lancia mai.
export async function resolveBanks(cfg: BankConfig, session: SessionPort): Promise<Banks> {
  const found = await session.repo().then(repo => ({ repo }), () => undefined)
  const repo = found?.repo ?? null
  const slug = repo ? slugOf(repo) : null
  const identity = repo ? remoteIdentity(repo.remote ?? '') : null
  const core = remoteIdentity(cfg.core_repo)
  // Senza repo, o con il repo del core, auto vale il core. Con slug e cartella vuoti (repo nella radice del disco) anche.
  const auto = !slug || (core !== '' && identity === core) ? cfg.core_bank : slug
  const resolve = (name: string) => {
    const n = name.trim()
    return n === '' || n === 'core' ? cfg.core_bank : n === 'auto' ? auto : n
  }
  const recall = [...new Set((cfg.recall_banks.length ? cfg.recall_banks : ['core']).map(resolve).filter(Boolean))]
  return {
    retain_bank: resolve(cfg.retain_bank),
    recall_banks: recall.length ? recall : [cfg.core_bank],
    slug,
    identity,
    repo: !found ? 'error' : repo ? 'git' : 'none',
  }
}

// Campi dell'evento bank (§10). Slug e identità vengono dal remote, che può portare credenziali dove le espressioni
// del §7 non le tolgono (schema non riconosciuto, password con / o @, token in query, frammento o parametri) e redact
// non le riconosce. L'identità conserva tutto il remote tranne utente e porta degli URL riconosciuti: se contiene
// ancora @, ?, # o ;, slug, identità e i nomi uguali allo slug vanno nel log come segnaposto. I nomi della config
// restano letterali.
export const REDACTED = '[REDACTED]'
export function bankEvent(b: Banks): Banks {
  if (!/[@?#;]/.test(b.identity ?? '')) return b
  const hide = (name: string) => (name === b.slug ? REDACTED : name)
  return { ...b, retain_bank: hide(b.retain_bank), recall_banks: b.recall_banks.map(hide), slug: REDACTED, identity: REDACTED }
}

const literal = (s: string) => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')
// Toglie da un testo che va nel log gli slug (non vuoti) che bankEvent nasconde: la forma vera e quella codificata
// dell'URL del bank. La ricerca non distingue maiuscole e minuscole, così valgono anche gli escape scritti con le
// cifre esadecimali minuscole; nel log togliere qualcosa in più non costa. Una sola passata per tutte le forme: il
// segnaposto appena scritto non si rilegge, altrimenti uno slug come «red» lo romperebbe.
export const hideSlug = (text: string, ...slugs: string[]) =>
  text.replace(new RegExp(slugs.flatMap(s => [s, encodeBank(s)]).map(literal).join('|'), 'gi'), REDACTED)
