import type { ClockPort, HttpPort } from '../../ports/ports'
import { type Config, resolveConfig } from '../config'
import { isObject } from '../recall-filter'
import { parseJson } from '../retain-gate'
import { type FiltroArgs, type GateArgs, parseArgs, type RapportoArgs, type RecallArgs } from './args'
import {
  BenchError,
  type Corsa,
  type CorsaBase,
  type DatasetFile,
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
import {
  chiama,
  type CorsaFiltro,
  type Domanda,
  type FiltroConfig,
  FILTRO_KEYS,
  filtroRow,
  parseCorsaFiltro,
  parseRigheFiltro,
  pickFiltro,
  readGold,
  type RiferimentoFiltro,
  riferimentoCorsaFiltro,
  riferimentoFiltroIch194,
  tagliati,
} from './filtro'
import { markdownFiltro, riepilogoFiltro } from './filtro-report'
import { gateRow, type Provider, semaphore } from './gate'
import {
  bankIds,
  type CorsaRecall,
  DEFAULT_BANKS,
  type DomandaRecall,
  kDi,
  parseCorsaRecall,
  parseRigheRecall,
  pickRecall,
  RECALL_KEYS,
  readGoldRecall,
  recallRow,
  type RiferimentoRecall,
  riferimentoCorsaRecall,
} from './recall'
import { markdownRecall, riepilogoRecall } from './recall-report'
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
  // Un file dei dataset di filtro, dalla radice del repo (fixtures/...), con lo sha256 dei suoi byte; rifiuta se non si legge.
  fixture: (rel: string) => Promise<DatasetFile>
  // Il riferimento di default di gate: gate.jsonl e riepilogo.json di ICH-194.
  riferimento: () => Promise<{ gate: string; riepilogo: string }>
  // Il riferimento di default di filtro: filtro.jsonl di ICH-194.
  riferimentoFiltro: () => Promise<string>
}

type Env = Readonly<Record<string, string | undefined>>

const GIRI = 3
// recall: un giro per default (§2).
const GIRI_RECALL = 1
const CONCORRENZA = 4
const DEFAULT_RIF = 'ICH-194 (doc/benchmark-modelli/gate.jsonl, righe di luna)'
const DEFAULT_RIF_FILTRO = 'ICH-194 (doc/benchmark-modelli/filtro.jsonl, righe di haikuapi)'
const FORNITORI: Record<Provider, string> = { openai: 'OpenAI', typesafe: 'TypeSafe', anthropic: 'Anthropic', hindsight: 'Hindsight', voyage: 'Voyage' }
const text = (b: Uint8Array) => new TextDecoder().decode(b)
const trim = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
const iso = (ms: number) => new Date(ms).toISOString()
const stamp = (ms: number) => iso(ms).slice(0, 19).replace(/-|:/g, '').replace('T', '-')

export async function main(argv: readonly string[], env: Env, deps: BenchDeps): Promise<number> {
  try {
    const a = parseArgs(argv)
    return a.cmd === 'gate' ? await gate(a, env, deps)
      : a.cmd === 'filtro' ? await filtro(a, env, deps)
      : a.cmd === 'recall' ? await recall(a, env, deps)
      : await rapporto(a, deps)
  } catch (e) {
    if (!(e instanceof BenchError)) throw e
    deps.err(`${e.message}\n`)
    return 2
  }
}

// Il riferimento leggibile o exit 2: un BenchError della conversione diventa «non valido», ogni altro errore
// «illeggibile».
async function leggiRif<T>(path: string | null, def: string, f: () => Promise<T>): Promise<T> {
  try {
    return await f()
  } catch (e) {
    if (e instanceof BenchError) throw new BenchError(`riferimento non valido: ${e.message}`)
    throw new BenchError(`riferimento illeggibile: ${path ?? def}`)
  }
}

const cartellaDi = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) || '/' : '.')

// gate: una cartella di una corsa (corsa.json e righe.jsonl) o gate.jsonl di ICH-194, con riepilogo.json accanto per la
// versione di Jev.
const riferimento = (path: string | null, deps: BenchDeps, finestre: Voce[]): Promise<Riferimento> =>
  leggiRif(path, DEFAULT_RIF, async () => {
    if (path === null) {
      const t = await deps.riferimento()
      return riferimentoIch194(DEFAULT_RIF, t.gate, t.riepilogo, finestre)
    }
    const p = trim(path)
    if ((await deps.files.list(p)) !== null) return riferimentoCorsa(p, text(await deps.files.read(`${p}/corsa.json`)), await deps.files.read(`${p}/righe.jsonl`))
    return riferimentoIch194(p, text(await deps.files.read(p)), text(await deps.files.read(`${cartellaDi(p)}/riepilogo.json`)), finestre)
  })

// filtro: una cartella di una corsa o filtro.jsonl di ICH-194 (righe di haikuapi), con il destino ricalcolato con la
// config della corsa.
const riferimentoF = (path: string | null, deps: BenchDeps, domande: string[], cfg: FiltroConfig): Promise<RiferimentoFiltro> =>
  leggiRif(path, DEFAULT_RIF_FILTRO, async () => {
    if (path === null) return riferimentoFiltroIch194(DEFAULT_RIF_FILTRO, await deps.riferimentoFiltro(), domande, 'haikuapi', cfg)
    const p = trim(path)
    if ((await deps.files.list(p)) !== null) return riferimentoCorsaFiltro(p, text(await deps.files.read(`${p}/corsa.json`)), await deps.files.read(`${p}/righe.jsonl`), cfg)
    return riferimentoFiltroIch194(p, text(await deps.files.read(p)), domande, 'haikuapi', cfg)
  })

// recall: solo la cartella di un'altra corsa recall; nessun riferimento di default (§8).
const riferimentoR = (path: string, deps: BenchDeps): Promise<RiferimentoRecall> =>
  leggiRif(path, path, async () => {
    const p = trim(path)
    if ((await deps.files.list(p)) === null) throw new BenchError('per recall il riferimento è la cartella di una corsa recall')
    return riferimentoCorsaRecall(p, text(await deps.files.read(`${p}/corsa.json`)), await deps.files.read(`${p}/righe.jsonl`))
  })

// Un file della corsa che c'è ma non si legge (permessi persi in una copia) ferma il comando con exit 2.
const leggi = (files: RunFiles, path: string) =>
  files.read(path).catch((): never => {
    throw new BenchError(`file della corsa illeggibile: ${path}`)
  })

// righe.jsonl di una cartella: vuoto se il file non c'è.
async function righeDi<R>(files: RunFiles, dir: string, parse: (bytes: Uint8Array) => { righe: R[] }): Promise<R[]> {
  const path = `${dir}/righe.jsonl`
  return (await files.exists(path)) ? parse(await leggi(files, path)).righe : []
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

// La cartella (§4): assente o vuota → corsa nuova; con corsa.json → ripresa; con altri file e senza corsa.json → exit 2.
// nuova: la cartella non c'è e va creata. Nessuna scrittura.
async function apri<C>(deps: BenchDeps, arg: string | null, cmd: 'gate' | 'filtro' | 'recall', now: number, parse: (text: string, name: string) => C) {
  const dir = trim(arg ?? `${deps.home}/.local/state/hindsight-mod/bench/${cmd}-${stamp(now)}`)
  const names = await deps.files.list(dir)
  if (names === null && (await deps.files.exists(dir))) throw new BenchError(`${dir} non è una cartella`)
  if (names === null || names.length === 0) return { dir, nuova: names === null, prima: null }
  if (!names.includes('corsa.json')) throw new BenchError(`${dir} non è vuota e non ha corsa.json: non la uso per una corsa nuova`)
  return { dir, nuova: false, prima: parse(text(await leggi(deps.files, `${dir}/corsa.json`)), `${dir}/corsa.json`) }
}

type Lancio = { config: Readonly<Record<string, unknown>>; keys: readonly string[]; dataset: Record<string, string>; ids: readonly string[]; giri: number }

// Ripresa (§4): stessa config nelle chiavi confrontate, stesso dataset, stessi id e giri che non calano. Il confronto
// è per contenuto: una lista riletta da corsa.json non è lo stesso oggetto di quella del lancio.
function ripresa(dir: string, prima: CorsaBase & { config: Readonly<Record<string, unknown>> }, idsPrima: readonly string[], cosa: string, l: Lancio): void {
  for (const k of l.keys)
    if (JSON.stringify(prima.config[k]) !== JSON.stringify(l.config[k])) throw new BenchError(`config diversa dalla corsa: ${k} è ${JSON.stringify(prima.config[k])} nella corsa e ${JSON.stringify(l.config[k])} nel lancio`)
  for (const [k, sha] of Object.entries(l.dataset))
    if (prima.dataset[k] !== sha) throw new BenchError(`dataset diverso dalla corsa: sha256 di ${k} è ${prima.dataset[k] ?? 'assente'} nella corsa e ${sha} ora`)
  // Stessi sha256 ma un elenco cambiato a mano: senza questo controllo gli id fuori dal dataset non partono mai.
  if (!stessi(new Set(idsPrima), new Set(l.ids))) throw new BenchError(`${dir}/corsa.json: l'elenco delle ${cosa} non ha gli id del dataset`)
  if (l.giri < prima.giri) throw new BenchError(`--giri può solo crescere: la corsa ha ${prima.giri} giri, il lancio ne chiede ${l.giri}`)
}

// Tutti i controlli sono passati: ora si scrive.
async function inizia(files: RunFiles, dir: string, nuova: boolean, corsa: Corsa | CorsaFiltro | CorsaRecall): Promise<void> {
  if (nuova) await files.mkdir(dir)
  await tronca(files, [`${dir}/righe.jsonl`, `${dir}/grezze.jsonl`])
  await files.write(`${dir}/corsa.json`, `${JSON.stringify(corsa, null, 2)}\n`)
}

// Scrittura di righe e risposte grezze e stop della corsa. Un fornitore può ripetere la chiave nella risposta (un
// diagnostico di un 4xx): ogni stringa di una riga perde le chiavi della corsa prima della serializzazione, nella forma
// nuda e in quella con l'escape di JSON (un corpo JSON salvato come testo). riepilogo.json e rapporto.md nascono dalle
// righe.
function esecuzione(files: RunFiles, dir: string, chiavi: readonly string[]) {
  const segreti = chiavi.filter(k => k !== '').flatMap(k => [k, JSON.stringify(k).slice(1, -1)])
  const pulisci = (v: unknown): unknown =>
    typeof v === 'string' ? segreti.reduce((s, k) => s.replaceAll(k, '[chiave]'), v)
    : Array.isArray(v) ? v.map(pulisci)
    : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, pulisci(x)]))
    : v
  const riga = (o: object) => `${JSON.stringify(pulisci(o))}\n`
  // Un oggetto e non un let: lo stop arriva dalle righe, dentro le chiamate.
  const stato: { fermata: string | null } = { fermata: null }
  return {
    stato,
    stopped: () => stato.fermata !== null,
    stop: (p: Provider, error: string) => {
      stato.fermata ??= `chiave rifiutata da ${FORNITORI[p]} (${error}): nessuna chiamata nuova`
    },
    riga: (r: object) => files.append(`${dir}/righe.jsonl`, riga(r)),
    grezza: (g: object) => files.append(`${dir}/grezze.jsonl`, riga(g), 0o600),
  }
}

type Scritto = { riepilogo: object; md: string; mancanti: number; rifiutate: number }

async function scrivi<R>(deps: BenchDeps, dir: string, parse: (bytes: Uint8Array) => { righe: R[] }, calcola: (righe: R[], data: string) => Scritto): Promise<Scritto> {
  const s = calcola(await righeDi(deps.files, dir, parse), iso(await deps.clock.now()))
  await deps.files.write(`${dir}/riepilogo.json`, `${JSON.stringify(s.riepilogo, null, 2)}\n`)
  await deps.files.write(`${dir}/rapporto.md`, s.md)
  deps.out(s.md)
  return s
}

const rapportoGate = (corsa: Corsa, rif: Riferimento) => (righe: Parameters<typeof riepilogo>[1], data: string): Scritto => {
  const r = riepilogo(corsa, righe, rif, data)
  return { riepilogo: r, md: markdown(r), mancanti: r.righe.mancanti, rifiutate: r.rifiutate }
}

const rapportoFiltro = (corsa: CorsaFiltro, rif: RiferimentoFiltro) => (righe: Parameters<typeof riepilogoFiltro>[1], data: string): Scritto => {
  const r = riepilogoFiltro(corsa, righe, rif, data)
  return { riepilogo: r, md: markdownFiltro(r), mancanti: r.righe.mancanti, rifiutate: r.errori.rifiutate }
}

const rapportoRecall = (corsa: CorsaRecall, rif: RiferimentoRecall | null) => (righe: Parameters<typeof riepilogoRecall>[1], data: string): Scritto => {
  const r = riepilogoRecall(corsa, righe, rif, data)
  return { riepilogo: r, md: markdownRecall(r), mancanti: r.righe.mancanti, rifiutate: r.errori.hindsight.rifiutate + r.errori.voyage.rifiutate }
}

const codice = (s: Scritto) => (s.mancanti > 0 || s.rifiutate > 0 ? 1 : 0)

// Dopo il riepilogo: la cartella di nuovo, poi exit 2 se una chiave è stata rifiutata.
function chiudi(deps: BenchDeps, dir: string, fermata: string | null, s: Scritto): number {
  deps.out(`\ncartella: ${dir}\n`)
  if (fermata !== null) {
    deps.err(`${fermata}\n`)
    return 2
  }
  return codice(s)
}

async function gate(a: GateArgs, env: Env, deps: BenchDeps): Promise<number> {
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
  const config = pickGate(cfg)

  const { dir, nuova, prima } = await apri(deps, a.dir, 'gate', now, parseCorsa)
  // retain_jev_threshold si applica nelle metriche e non entra nel confronto (§4).
  if (prima)
    ripresa(dir, prima, prima.finestre.map(f => f.id), 'finestre', {
      config,
      keys: GATE_KEYS.filter(k => k !== 'retain_jev_threshold'),
      dataset: jev2.sha256,
      ids: jev2.finestre.map(f => f.id),
      giri,
    })
  const finestre: Voce[] = prima?.finestre ?? jev2.finestre.map(f => ({ id: f.id, etichetta: f.etichetta, meta: f.meta }))
  const fatte = prima ? await righeDi(files, dir, parseRighe) : []
  const rif = await riferimento(a.riferimento, deps, finestre)

  const lancio = { data: iso(now), versione_mod: deps.version }
  const corsa: Corsa = prima
    ? { ...prima, giri, config: { ...prima.config, retain_jev_threshold: config.retain_jev_threshold }, lanci: [...prima.lanci, lancio] }
    : { sottocomando: 'gate', data: lancio.data, versione_mod: deps.version, lanci: [lancio], config, dataset: jev2.sha256, giri, finestre }
  await inizia(files, dir, nuova, corsa)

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

  const ex = esecuzione(files, dir, [cfg.openai_api_key, cfg.typesafe_api_key])
  const conc = a.concorrenza ?? CONCORRENZA
  const ctx = {
    cfg,
    http: { openai: deps.http('openai', cfg.retain_gate_timeout * 1000), typesafe: deps.http('typesafe', cfg.retain_jev_timeout * 1000) },
    clock: deps.clock,
    slots: { openai: semaphore(conc), typesafe: semaphore(conc) },
    stopped: ex.stopped,
    stop: ex.stop,
    riga: ex.riga,
    grezza: ex.grezza,
  }
  // Tutte le righe in fila: i posti dei fornitori le fanno partire nell'ordine della lista, giro per giro.
  await Promise.all(todo.map(t => gateRow(ctx, t.f, t.giro)))

  return chiudi(deps, dir, ex.stato.fermata, await scrivi(deps, dir, parseRighe, rapportoGate(corsa, rif)))
}

async function filtro(a: FiltroArgs, env: Env, deps: BenchDeps): Promise<number> {
  const { files } = deps
  // La chiave solo da HINDSIGHT_ANTHROPIC_API_KEY, mai ANTHROPIC_API_KEY (§3, ADR 0014); di soli spazi vale assente, come
  // in filterResults.
  const cfg: Config = { ...resolveConfig(a.set, undefined).config, anthropic_api_key: (env.HINDSIGHT_ANTHROPIC_API_KEY ?? '').trim() }
  if (cfg.recall_result_filter_enabled && cfg.anthropic_api_key === '')
    throw new BenchError('manca la chiave: HINDSIGHT_ANTHROPIC_API_KEY è vuota o assente (recall_result_filter_enabled è vero)')
  // Ogni errore del caricamento è un exit 2, mai un'eccezione non gestita.
  const gold = await readGold(deps.fixture).catch((e: unknown) => {
    throw e instanceof BenchError ? e : new BenchError('dataset non valido: fixtures/hs-golden e fixtures/benchmark/gold_questions.json')
  })
  const giri = a.giri ?? GIRI
  const now = await deps.clock.now()
  const config = pickFiltro(cfg)
  const ids = gold.domande.map(d => d.id)

  const { dir, nuova, prima } = await apri(deps, a.dir, 'filtro', now, parseCorsaFiltro)
  if (prima) ripresa(dir, prima, prima.domande, 'domande', { config, keys: FILTRO_KEYS, dataset: gold.sha256, ids, giri })
  const domande = prima?.domande ?? ids
  const fatte = prima ? await righeDi(files, dir, parseRigheFiltro) : []
  const rif = await riferimentoF(a.riferimento, deps, domande, config)

  const lancio = { data: iso(now), versione_mod: deps.version }
  const corsa: CorsaFiltro = prima
    ? { ...prima, giri, lanci: [...prima.lanci, lancio] }
    : { sottocomando: 'filtro', data: lancio.data, versione_mod: deps.version, lanci: [lancio], config, dataset: gold.sha256, giri, domande }
  await inizia(files, dir, nuova, corsa)

  const done = new Set(fatte.filter(r => r.completa).map(r => `${r.giro}\t${r.id}`))
  const perId = new Map(gold.domande.map(d => [d.id, d]))
  const todo: { d: Domanda; giro: number }[] = []
  for (let g = 1; g <= giri; g++)
    for (const id of domande) {
      const d = perId.get(id)
      if (d && !done.has(`${g}\t${id}`)) todo.push({ d, giro: g })
    }
  // Una chiamata per riga con un candidato dopo i bypass (§4).
  const chiamate = todo.filter(t => chiama(config, tagliati(t.d, config))).length
  deps.out(
    [
      `cartella: ${dir}`,
      `righe da fare: ${todo.length}`,
      `righe già fatte: ${giri * domande.length - todo.length}`,
      `chiamate previste: filtro ${chiamate}${config.recall_result_filter_enabled ? '' : ' (filtro spento)'}`,
      '',
    ].join('\n'),
  )

  const ex = esecuzione(files, dir, [cfg.anthropic_api_key])
  const ctx = {
    cfg,
    http: deps.http('anthropic', cfg.recall_result_filter_timeout * 1000),
    clock: deps.clock,
    slot: semaphore(a.concorrenza ?? CONCORRENZA),
    stopped: ex.stopped,
    stop: ex.stop,
    riga: ex.riga,
    grezza: ex.grezza,
  }
  await Promise.all(todo.map(t => filtroRow(ctx, t.d, t.giro)))

  return chiudi(deps, dir, ex.stato.fermata, await scrivi(deps, dir, parseRigheFiltro, rapportoFiltro(corsa, rif)))
}

async function recall(a: RecallArgs, env: Env, deps: BenchDeps): Promise<number> {
  const { files } = deps
  const banks = a.banks ?? DEFAULT_BANKS
  // VOYAGE_API_KEY solo con più bank (§3); di soli spazi vale assente, come in multiRecall.
  const cfg: Config = { ...resolveConfig(a.set, undefined).config, voyage_api_key: banks.length > 1 ? (env.VOYAGE_API_KEY ?? '').trim() : '' }
  if (banks.length > 1 && cfg.voyage_api_key === '') throw new BenchError('manca la chiave: VOYAGE_API_KEY è vuota o assente (più di un bank)')
  const gold = await readGoldRecall(deps.fixture).catch((e: unknown) => {
    throw e instanceof BenchError ? e : new BenchError('dataset non valido: fixtures/benchmark/gold_questions.json')
  })
  const giri = a.giri ?? GIRI_RECALL
  const now = await deps.clock.now()
  const config = pickRecall(cfg)
  const ids = gold.domande.map(d => d.id)

  const { dir, nuova, prima } = await apri(deps, a.dir, 'recall', now, parseCorsaRecall)
  // I bank sono config della corsa: stesso elenco nello stesso ordine.
  if (prima)
    ripresa(dir, { ...prima, config: { ...prima.config, banks: prima.banks } }, prima.domande, 'domande', {
      config: { ...config, banks },
      keys: [...RECALL_KEYS, 'banks'],
      dataset: gold.sha256,
      ids,
      giri,
    })
  const domande = prima?.domande ?? ids
  const fatte = prima ? await righeDi(files, dir, parseRigheRecall) : []
  const rif = a.riferimento === null ? null : await riferimentoR(a.riferimento, deps)

  const done = new Set(fatte.filter(r => r.completa).map(r => `${r.giro}\t${r.id}`))
  const perId = new Map(gold.domande.map(d => [d.id, d]))
  const todo: { d: DomandaRecall; giro: number }[] = []
  for (let g = 1; g <= giri; g++)
    for (const id of domande) {
      const d = perId.get(id)
      if (d && !done.has(`${g}\t${id}`)) todo.push({ d, giro: g })
    }

  const hindsight = deps.http('hindsight', cfg.recall_timeout * 1000)
  // Controllo dei bank prima della prima domanda e prima di ogni scrittura (§7); senza righe da fare nessuna chiamata
  // (decisione A6 su ICH-498).
  if (todo.length > 0) {
    const server = await bankIds(hindsight, deps.clock, cfg)
    const assenti = banks.filter(b => !server.has(b))
    if (assenti.length > 0) throw new BenchError(`bank assente sul server: ${assenti.join(', ')}`)
  }

  const lancio = { data: iso(now), versione_mod: deps.version }
  const corsa: CorsaRecall = prima
    ? { ...prima, giri, lanci: [...prima.lanci, lancio] }
    : { sottocomando: 'recall', data: lancio.data, versione_mod: deps.version, lanci: [lancio], api_base: cfg.api_base, config, banks, k: kDi(config, banks), dataset: gold.sha256, giri, domande }
  await inizia(files, dir, nuova, corsa)

  deps.out(
    [
      `cartella: ${dir}`,
      `righe da fare: ${todo.length}`,
      `righe già fatte: ${giri * domande.length - todo.length}`,
      `chiamate previste: recall ${todo.length * banks.length}, Voyage ${banks.length > 1 ? `al massimo ${todo.length}` : '0 (un bank)'}`,
      '',
    ].join('\n'),
  )

  const ex = esecuzione(files, dir, [cfg.voyage_api_key])
  const ctx = {
    cfg,
    banks,
    http: { hindsight, voyage: deps.http('voyage', cfg.recall_rerank_timeout * 1000) },
    clock: deps.clock,
    slot: semaphore(a.concorrenza ?? CONCORRENZA),
    stopped: ex.stopped,
    stop: ex.stop,
    riga: ex.riga,
    grezza: ex.grezza,
  }
  await Promise.all(todo.map(t => recallRow(ctx, t.d, t.giro)))

  return chiudi(deps, dir, ex.stato.fermata, await scrivi(deps, dir, parseRigheRecall, rapportoRecall(corsa, rif)))
}

// rapporto: ricalcola riepilogo e rapporto senza chiamate, gate, filtro o recall secondo corsa.json. --set
// retain_jev_threshold si scrive anche in corsa.json (decisione A5), dopo i controlli; filtro non la legge.
async function rapporto(a: RapportoArgs, deps: BenchDeps): Promise<number> {
  const dir = trim(a.dir)
  const path = `${dir}/corsa.json`
  const testo = text(await leggi(deps.files, path))
  const o = parseJson(testo)
  if (isObject(o) && o.sottocomando === 'filtro') {
    const corsa = parseCorsaFiltro(testo, path)
    if (a.soglia !== null) throw new BenchError('--set: il sottocomando filtro non legge retain_jev_threshold')
    await righeDi(deps.files, dir, parseRigheFiltro)
    const rif = await riferimentoF(a.riferimento, deps, corsa.domande, corsa.config)
    return codice(await scrivi(deps, dir, parseRigheFiltro, rapportoFiltro(corsa, rif)))
  }
  if (isObject(o) && o.sottocomando === 'recall') {
    const corsa = parseCorsaRecall(testo, path)
    if (a.soglia !== null) throw new BenchError('--set: il sottocomando recall non legge retain_jev_threshold')
    await righeDi(deps.files, dir, parseRigheRecall)
    const rif = a.riferimento === null ? null : await riferimentoR(a.riferimento, deps)
    return codice(await scrivi(deps, dir, parseRigheRecall, rapportoRecall(corsa, rif)))
  }
  const prima = parseCorsa(testo, path)
  await righeDi(deps.files, dir, parseRighe)
  const rif = await riferimento(a.riferimento, deps, prima.finestre)
  const corsa = a.soglia === null ? prima : { ...prima, config: { ...prima.config, retain_jev_threshold: a.soglia } }
  if (a.soglia !== null) await deps.files.write(path, `${JSON.stringify(corsa, null, 2)}\n`)
  return codice(await scrivi(deps, dir, parseRighe, rapportoGate(corsa, rif)))
}
