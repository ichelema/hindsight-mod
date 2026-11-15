---
status: accepted
date: 2026-11-14
---

# Benchmark: tre nella mod, embedding accanto al server, gli altri non passano

INTENTIONAL CHANGE.

**Oggi:** `hooks/hindsight/benchmark/` di Trinity ha sei script, tutti lanciati a mano salvo `embed-bench` (task `mise`):
gate del retain (con duplicati, costruzione del corpus e confronto dei contenuti con `dry-run-extract`), luna contro Jev
(con Jev sui singoli claim), costruzione del dataset `jev2`, filtro del recall, qualità del recall, embedding. L'ADR 0004
porta «i benchmark» nella mod come script sul core.

**Con la mod** (`spec/benchmark/spec.md`):

- **nella mod**, come script Bun sul core: `gate` (gate e Jev su `jev2`, scelta della soglia dell'ADR 0015), `filtro`
  (filtro Haiku via API sulle 18 domande gold registrate) e `recall` (qualità del recall della mod sul server locale, in
  sola lettura). Il bench di qualità del recall cambia oggetto: misura il recall della mod (più bank, rerank, soglie,
  taglio) e non più un bank grezzo;
- **accanto al server, in Trinity:** `hindsight_embed_bench.py`, i corpus `bench_corpus_rerank.json` e
  `bench_corpus_embed_hard.json` e il task `embed-bench`. Restano finché resta la config del server in Trinity;
- **non passano:** il controllo dei duplicati del gate, `--build-corpus`, `--compare-content`, Jev sui claim (`--claims`)
  e `retain_gate_jev_dataset.py`.

**Perché:** decisione dell'utente del 2026-11-14 (spec dei benchmark, domanda 1).

- L'embedding è una scelta del server, che l'ADR 0004 lascia fuori dalla mod. Il bench usa le classi del pacchetto
  Python `hindsight_api` del server; un cambio di embedding obbliga comunque a rifare gli embedding dell'intero bank.
- Il controllo dei duplicati richiede un bank popolato apposta, che si costruiva con uno script fuori da git.
- Confronto dei contenuti e Jev sui claim sono studi chiusi (ICH-149, ICH-162, ICH-164).
- `jev2` è già congelato e redatto in `fixtures/` (ICH-185); il costruttore ha percorsi del PC e passi manuali.
- Il bench del filtro del legacy non si può lanciare: il suo input veniva da un bench rimosso con ICH-97.

**Copertura minima della soglia di Jev.** L'ADR 0015 sceglie la soglia con la copertura di oggi, allora luna + Jev 0.47.
Oggi la soglia è 0.49: il benchmark `gate` prende la copertura minima dal riferimento con la soglia di default del
catalogo (0.49), mai dal valore provato con `--set`. Sulle righe di luna di ICH-194 la copertura su `selezione` è 47,1% sia
a 0.47 sia a 0.49, quindi la scelta di ICH-194 non cambia.

**Opzioni scartate:** riscrivere il bench degli embedding in TypeScript con chiamate dirette a Gemini, OpenAI e Voyage;
portare il controllo dei duplicati con un bank di misura creato e cancellato dalla mod.

**Rispetto al legacy:** in `doc/inventario-legacy.md`, sezione `benchmark/`, `hindsight_embed_bench.py` e i due corpus
passano da «nella mod dopo il retain» a «resta in Trinity accanto al server». Gli altri script si tolgono da Trinity
dopo la prima corsa completa dei benchmark della mod, con `test_hindsight_retain_gate_bench.py` (punto 5
dell'inventario). La rimozione finale del Python (ticket 45 e successivi) non tocca il bench degli embedding.

**Cambia:** l'ADR 0004 («i benchmark come script sul core della mod») e la riga G1 di `PLAYBOOK.md` §1 valgono con le
eccezioni di questa ADR; nell'ADR 0015, punto 3 del metodo, «la copertura di oggi» è quella del riferimento con la soglia
di default del catalogo (paragrafo «Copertura minima» qui sopra).
