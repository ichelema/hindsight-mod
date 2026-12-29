// Spike ICH-500: i casi delle prove e le cartelle. Ogni caso ha cartella, log della mod e cache del legacy suoi: i «già
// mostrati» del legacy partono vuoti e quelli veri dell'utente non cambiano.
import { existsSync, readFileSync } from 'node:fs'
import { HOME, ROOT, TRINITY } from '../ich-499/comune.mjs'

export const DIR = `${HOME}/.claude/tmp/ich500`
export const VERO = 'http://127.0.0.1:8888/v1/default'
export const PORTA = 18898
const finto = scenario => `http://127.0.0.1:${PORTA}/${scenario}/v1/default`
const CHIUSA = 'http://127.0.0.1:9/v1/default'
const CORE = 'trinity-project'

const P = '/mnt/data/Sviluppo/Progetti'
const RADICI = {
  'hindsight-mod': ROOT,
  ratacharm: `${P}/Personali/20260827_ratacharm`,
  wt: `${P}/Personali/20261212_wt`,
  notcursesruby: `${P}/Personali/20261027_notcursesruby`,
  termway: `${P}/Fork/20261207_termway`,
  'zj-radar': `${P}/Fork/20261104_zj_radar`,
  Ethereal: `${P}/Personali/20261120_ethereal`,
  Trinity: TRINITY,
}

// progetto: il repo da copiare (stesso remote); senza radice il remote è inventato e il bank non esiste.
// ore: la finestra della mod e del legacy. api: il server della mod. opzioni: options della mod in più.
const vero = (progetto, ore = 720) => ({ progetto, ore, api: VERO })
export const CASI = {
  // A. record veri, finestra di 720 ore
  ...Object.fromEntries(Object.keys(RADICI).map(p => [`a-${p}`, vero(p)])),
  // B. la finestra cade fra i record del 18 e quelli del 23 dicembre
  'b-notcursesruby': vero('notcursesruby', 192),
  // C. server finto, uguale per la mod e per il legacy
  'c-misto': { ...vero('prova-500', 24), api: finto('misto') },
  // adr0018: i record senza una data leggibile, che solo il legacy mostra
  'c-senzadata': {
    ...vero('prova-500', 24), api: finto('senzadata'),
    adr0018: { righe: ['- retain [bank: prova-500, ] — senza created_at', '- batch_retain [bank: prova-500, ieri] — created_at illeggibile'], coppie: ['prova-500|', 'prova-500|ieri'] },
  },
  // D. quando parte: finestra normale, l'unico tool è Agent. eventi: i controlli attesi, se non 2
  'd-repl': { ...vero('hindsight-mod', 24), tools: 'Agent', eventi: 3 },
  'd-p': vero('hindsight-mod'),
  // E. resilienza, solo della mod: il legacy legge il server vero. errori: il tipo di errore atteso di ogni bank; lento: la
  // risposta del modello deve arrivare prima della fine del controllo
  'e-inesistente': { ...vero('notcursesruby'), errori: { 'non-esiste-500': 'status' }, opzioni: { recall_banks: 'non-esiste-500,auto,core' } },
  'e-muto': { ...vero('notcursesruby'), lento: true, eventi: 1, errori: { 'muto-500': 'timeout' }, api: finto('inoltra'), opzioni: { recall_banks: 'muto-500,auto,core', failcheck_timeout: 20 } },
  'e-muto3': { ...vero('notcursesruby'), errori: { 'muto-500': 'timeout' }, api: finto('inoltra'), opzioni: { recall_banks: 'muto-500,auto,core' } },
  'e-chiusa': { ...vero('notcursesruby'), errori: { notcursesruby: 'network', [CORE]: 'network' }, api: CHIUSA },
}

export function caso(nome) {
  const c = CASI[nome]
  if (!c) throw new Error(`caso sconosciuto «${nome}»: ${Object.keys(CASI).join(' ')}`)
  const dir = `${DIR}/casi/${nome}`
  return {
    // Con errori attesi non c'è confronto, e il legacy legge il server vero; altrimenti lo stesso della mod.
    ...c, dir, apiLegacy: c.errori ? VERO : c.api, radice: RADICI[c.progetto], cwd: `${DIR}/progetti/${c.progetto}`,
    logs: `${dir}/logs`, cache: `${dir}/cache`, seen: `${dir}/cache/trinity/hs-failcheck-seen.json`,
    // Nel repo di Trinity il bank del progetto è il core.
    bank: c.progetto === 'Trinity' ? [CORE] : [c.progetto, CORE],
  }
}

export const leggiJson = f => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null)

// Le coppie bank|created di un file dei «già mostrati» del legacy.
export const coppieLegacy = f => (leggiJson(f) ?? []).map(([b, t]) => `${b}|${t}`).sort()

// Tutti i record falliti di un bank; un bank che non risponde 200 non ne ha.
export async function falliti(api, bank) {
  const out = []
  for (;;) {
    const r = await fetch(`${api}/banks/${bank}/operations?status=failed&limit=100&offset=${out.length}`)
    const j = r.ok ? await r.json() : {}
    if (!j.operations?.length) return out
    out.push(...j.operations)
    if (out.length >= j.total) return out
  }
}
