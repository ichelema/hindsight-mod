import type { ClockPort, HttpPort } from '../../ports/ports'
import { resolveConfig } from '../config'
import { isObject } from '../recall-filter'
import { type GateArgs, parseArgs, type RapportoArgs } from './args'
import {
  BenchError,
  type Corsa,
  type Finestra,
  GATE_KEYS,
  type Jev2Files,
  parseCorsa,
  parseRighe,
  pickGate,
  readJev2,
  type Riferimento,
  riferimentoCorsa,
  riferimentoIch194,
  stessi,
  type Voce,
} from './dataset'
import { gateRow, type Provider, semaphore } from './gate'
import { markdown, riepilogo } from './report'

// Esecuzione del benchmark (spec/benchmark/spec.md §2–§4, §9): argomenti, controlli, cartella della corsa, ripresa,
// chiamate, riepilogo e rapporto. Il core non tocca né file né rete: li passa chi chiama.

// I file della corsa. list: i nomi in una cartella, null se il percorso non è una cartella o non c'è. mkdir crea la
// cartella con 0700 e rifiuta se c'è già. write scrive con un file temporaneo e una rinomina. append crea il file con
// mode, se dato. truncate porta il file a una lunghezza in byte.
export type RunFiles = {
  list: (path: string) => Promise<string[] | null>
  exists: (path: string) => Promise<boolean>
  mkdir: (dir: string) => Promise<void>
  read: (path: string) => Promise<Uint8Array>
  write: (path: string, text: string) => Promise<void>
  append: (path: string, text: string, mode?: number) => Promise<void>
  truncate: (path: string, bytes: number) => Promise<void>
}

export type BenchDeps = {
  // Porta HTTP per fornitore; timeoutMs è il timeout della chiamata, che la porta può usare per liberare la richiesta.
  http: (provider: Provider, timeoutMs: number) => HttpPort
  clock: ClockPort
  out: (text: string) => void
  err: (text: string) => void
  files: RunFiles
  home: string
  // Versione della mod dal manifest.
  version: string
  // I tre file di jev2 con lo sha256 dei loro byte; rifiuta se un file non si legge.
  dataset: () => Promise<Jev2Files>
  // Il riferimento di default: gate.jsonl e riepilogo.json di ICH-194.
  riferimento: () => Promise<{ gate: string; riepilogo: string }>
}

const GIRI = 3
const CONCORRENZA = 4
const DEFAULT_RIF = 'ICH-194 (doc/benchmark-modelli/gate.jsonl, righe di luna)'
const text = (b: Uint8Array) => new TextDecoder().decode(b)
const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
const iso = (ms: number) => new Date(ms).toISOString()
const stamp = (ms: number) => iso(ms).slice(0, 19).replace(/-|:/g, '').replace('T', '-')

export async function main(argv: readonly string[], env: Readonly<Record<string, string | undefined>>, deps: BenchDeps): Promise<number> {
  try {
    const a = parseArgs(argv)
    return a.cmd === 'gate' ? await gate(a, env, deps) : await rapporto(a, deps)
  } catch (e) {
    if (!(e instanceof BenchError)) throw e
    deps.err(`${e.message}\n`)
    return 2
  }
}

// Il riferimento leggibile o exit 2: una cartella di una corsa (corsa.json e righe.jsonl) o gate.jsonl di ICH-194, con
// riepilogo.json accanto per la versione di Jev.
async function riferimento(path: string | null, deps: BenchDeps, finestre: Voce[]): Promise<Riferimento> {
  try {
    if (path === null) {
      const t = await deps.riferimento()
      return riferimentoIch194(DEFAULT_RIF, t.gate, t.riepilogo, finestre)
    }
    const p = trim(path)
    if ((await deps.files.list(p)) !== null) return riferimentoCorsa(p, text(await deps.files.read(`${p}/corsa.json`)), await deps.files.read(`${p}/righe.jsonl`))
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) || '/' : '.'
    return riferimentoIch194(p, text(await deps.files.read(p)), text(await deps.files.read(`${dir}/riepilogo.json`)), finestre)
  } catch (e) {
    if (e instanceof BenchError) throw new BenchError(`riferimento non valido: ${e.message}`)
    throw new BenchError(`riferimento illeggibile: ${path ?? DEFAULT_RIF}`)
  }
}

// Un file della corsa che c'è ma non si legge (permessi persi in una copia) ferma il comando con exit 2.
const leggi = (files: RunFiles, path: string) =>
  files.read(path).catch((): never => {
    throw new BenchError(`file della corsa illeggibile: ${path}`)
  })

// righe.jsonl di una cartella: vuoto se il file non c'è.
async function righeDi(files: RunFiles, dir: string) {
  const path = `${dir}/righe.jsonl`
  return (await files.exists(path)) ? parseRighe(await leggi(files, path)) : { righe: [], valid: 0 }
}

// La ripresa tronca la coda scritta a metà, mai il resto. Legge tutti i file prima di troncare il primo: un file
// illeggibile ferma il comando (exit 2) senza aver toccato gli altri.
async function tronca(files: RunFiles, paths: readonly string[]): Promise<void> {
  const letti: { path: string; bytes: Uint8Array }[] = []
  for (const path of paths) if (await files.exists(path)) letti.push({ path, bytes: await leggi(files, path) })
  for (const { path, bytes } of letti) {
    const valid = bytes.lastIndexOf(10) + 1
    if (valid < bytes.length) await files.truncate(path, valid)
  }
}

async function scrivi(deps: BenchDeps, dir: string, corsa: Corsa, rif: Riferimento): Promise<{ mancanti: number; rifiutate: number }> {
  const { righe } = await righeDi(deps.files, dir)
  const r = riepilogo(corsa, righe, rif, iso(await deps.clock.now()))
  const md = markdown(r)
  await deps.files.write(`${dir}/riepilogo.json`, `${JSON.stringify(r, null, 2)}\n`)
  await deps.files.write(`${dir}/rapporto.md`, md)
  deps.out(md)
  return { mancanti: r.righe.mancanti, rifiutate: r.rifiutate }
}

async function gate(a: GateArgs, env: Readonly<Record<string, string | undefined>>, deps: BenchDeps): Promise<number> {
  const { files } = deps
  // Chiavi solo dall'ambiente, mai ANTHROPIC_API_KEY (§3); una chiave di soli spazi vale assente, come in askGate.
  const cfg = { ...resolveConfig(a.set, undefined).config, openai_api_key: (env.OPENAI_API_KEY ?? '').trim(), typesafe_api_key: (env.TYPESAFE_API_KEY ?? '').trim() }
  if (cfg.openai_api_key === '') throw new BenchError('manca la chiave: OPENAI_API_KEY è vuota o assente')
  if (cfg.retain_jev_enabled && cfg.typesafe_api_key === '') throw new BenchError('manca la chiave: TYPESAFE_API_KEY è vuota o assente (retain_jev_enabled è vero)')
  const files3 = await deps.dataset().catch(() => {
    throw new BenchError('dataset illeggibile: fixtures/jev2')
  })
  const jev2 = readJev2(files3)
  const giri = a.giri ?? GIRI
  const now = await deps.clock.now()
  const dir = trim(a.dir ?? `${deps.home}/.local/state/hindsight-mod/bench/gate-${stamp(now)}`)
  const config = pickGate(cfg)

  // La cartella: assente o vuota → corsa nuova; con corsa.json → ripresa; con altri file e senza corsa.json → exit 2.
  const names = await files.list(dir)
  if (names === null && (await files.exists(dir))) throw new BenchError(`${dir} non è una cartella`)
  let prima: Corsa | null = null
  if (names !== null && names.length > 0) {
    if (!names.includes('corsa.json')) throw new BenchError(`${dir} non è vuota e non ha corsa.json: non la uso per una corsa nuova`)
    prima = parseCorsa(text(await leggi(files, `${dir}/corsa.json`)), `${dir}/corsa.json`)
    for (const k of GATE_KEYS)
      if (k !== 'retain_jev_threshold' && prima.config[k] !== config[k])
        throw new BenchError(`config diversa dalla corsa: ${k} è ${JSON.stringify(prima.config[k])} nella corsa e ${JSON.stringify(config[k])} nel lancio`)
    for (const [k, sha] of Object.entries(jev2.sha256))
      if (prima.dataset[k] !== sha) throw new BenchError(`dataset diverso dalla corsa: sha256 di ${k} è ${prima.dataset[k] ?? 'assente'} nella corsa e ${sha} ora`)
    // Stessi sha256 ma un elenco cambiato a mano: senza questo controllo le finestre fuori dal dataset non partono mai.
    if (!stessi(new Set(prima.finestre.map(f => f.id)), new Set(jev2.finestre.map(f => f.id)))) throw new BenchError(`${dir}/corsa.json: l'elenco delle finestre non ha gli id del dataset`)
    if (giri < prima.giri) throw new BenchError(`--giri può solo crescere: la corsa ha ${prima.giri} giri, il lancio ne chiede ${giri}`)
  }
  const finestre: Voce[] = prima?.finestre ?? jev2.finestre.map(f => ({ id: f.id, etichetta: f.etichetta, meta: f.meta }))
  const fatte = names !== null && names.length > 0 ? (await righeDi(files, dir)).righe : []
  const rif = await riferimento(a.riferimento, deps, finestre)

  // Tutti i controlli sono passati: ora si scrive.
  if (names === null) await files.mkdir(dir)
  await tronca(files, [`${dir}/righe.jsonl`, `${dir}/grezze.jsonl`])
  const lancio = { data: iso(now), versione_mod: deps.version }
  const corsa: Corsa = prima
    ? { ...prima, giri, config: { ...prima.config, retain_jev_threshold: config.retain_jev_threshold }, lanci: [...prima.lanci, lancio] }
    : { sottocomando: 'gate', data: lancio.data, versione_mod: deps.version, lanci: [lancio], config, dataset: jev2.sha256, giri, finestre }
  await files.write(`${dir}/corsa.json`, `${JSON.stringify(corsa, null, 2)}\n`)

  const done = new Set(fatte.filter(r => r.completa).map(r => `${r.giro}\t${r.id}`))
  const content = new Map(jev2.finestre.map(f => [f.id, f]))
  const todo: { f: Finestra; giro: number }[] = []
  for (let g = 1; g <= giri; g++)
    for (const v of finestre) {
      const f = content.get(v.id)
      if (f && !done.has(`${g}\t${v.id}`)) todo.push({ f, giro: g })
    }
  const totali = giri * finestre.length
  deps.out(
    [
      `cartella: ${dir}`,
      `righe da fare: ${todo.length}`,
      `righe già fatte: ${totali - todo.length}`,
      // Jev parte solo sui retain: la stima è il numero di righe da fare (§4).
      `chiamate previste: gate ${todo.length}, Jev ${config.retain_jev_enabled ? todo.length : '0 (Jev spento)'}`,
      '',
    ].join('\n'),
  )

  // Un fornitore può ripetere la chiave nella risposta (un diagnostico di un 4xx): ogni stringa di una riga perde le
  // chiavi della corsa prima della serializzazione, nella forma nuda e in quella con l'escape di JSON (un corpo JSON
  // salvato come testo). riepilogo.json e rapporto.md nascono dalle righe.
  const chiavi = [cfg.openai_api_key, cfg.typesafe_api_key].filter(k => k !== '').flatMap(k => [k, JSON.stringify(k).slice(1, -1)])
  const pulisci = (v: unknown): unknown =>
    typeof v === 'string' ? chiavi.reduce((s, k) => s.replaceAll(k, '[chiave]'), v)
    : Array.isArray(v) ? v.map(pulisci)
    : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pulisci(x)]))
    : v
  const riga = (o: object) => `${JSON.stringify(pulisci(o))}\n`
  const conc = a.concorrenza ?? CONCORRENZA
  // Un oggetto e non un let: lo stop arriva dalle righe, dentro le chiamate.
  const stato: { fermata: string | null } = { fermata: null }
  const ctx = {
    cfg,
    http: { openai: deps.http('openai', cfg.retain_gate_timeout * 1000), typesafe: deps.http('typesafe', cfg.retain_jev_timeout * 1000) },
    clock: deps.clock,
    slots: { openai: semaphore(conc), typesafe: semaphore(conc) },
    stopped: () => stato.fermata !== null,
    stop: (p: Provider, error: string) => {
      stato.fermata ??= `chiave rifiutata da ${p === 'openai' ? 'OpenAI' : 'TypeSafe'} (${error}): nessuna chiamata nuova`
    },
    riga: (r: object) => files.append(`${dir}/righe.jsonl`, riga(r)),
    grezza: (g: object) => files.append(`${dir}/grezze.jsonl`, riga(g), 0o600),
  }
  // Tutte le righe in fila: i posti dei fornitori le fanno partire nell'ordine della lista, giro per giro.
  await Promise.all(todo.map(t => gateRow(ctx, t.f, t.giro)))

  const esito = await scrivi(deps, dir, corsa, rif)
  deps.out(`\ncartella: ${dir}\n`)
  if (stato.fermata !== null) {
    deps.err(`${stato.fermata}\n`)
    return 2
  }
  return esito.mancanti > 0 || esito.rifiutate > 0 ? 1 : 0
}

// rapporto: ricalcola riepilogo e rapporto senza chiamate. --set retain_jev_threshold si scrive anche in corsa.json
// (decisione A5), dopo i controlli.
async function rapporto(a: RapportoArgs, deps: BenchDeps): Promise<number> {
  const dir = trim(a.dir)
  const path = `${dir}/corsa.json`
  const prima = parseCorsa(text(await leggi(deps.files, path)), path)
  await righeDi(deps.files, dir)
  const rif = await riferimento(a.riferimento, deps, prima.finestre)
  const corsa = a.soglia === null ? prima : { ...prima, config: { ...prima.config, retain_jev_threshold: a.soglia } }
  if (a.soglia !== null) await deps.files.write(path, `${JSON.stringify(corsa, null, 2)}\n`)
  const esito = await scrivi(deps, dir, corsa, rif)
  return esito.mancanti > 0 || esito.rifiutate > 0 ? 1 : 0
}
