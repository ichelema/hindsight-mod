---
name: comandi
description: comandi verificati (unittest Python 252 test, check live, task mise di Trinity e della mod, benchmark del legacy)
metadata:
  type: reference
---

# Comandi

Python, check e server nel repo Trinity (`$TRINITY_PLUGIN_DIR`); i task della mod in questo repo
(G2). Percorsi delle due macchine in `CLAUDE.md`. Verificati sul PC il 2026-10-16.

## Test Python del legacy

```bash
cd "$TRINITY_PLUGIN_DIR/hooks/hindsight" && PYTHONUTF8=1 python -m unittest discover -s . -p 'test_*.py'
```

- Si lancia da `hooks/hindsight`: i test importano `lib.*`. `python` è lo shim mise → 3.13
  (`mise.toml` di Trinity). Nessun server né chiave: mock HTTP locali.
- 252 test: `test_hindsight_retain_gate.py` 153, `test_hindsight_check_migrated.py` 34,
  `test_hindsight_recall_hook.py` 20, `test_hindsight_retain_gate_bench.py` 20,
  `test_hindsight_recall_filter.py` 16, `test_hindsight_recorder.py` 9.
- Al tag `legacy-baseline` i test sono 271: i tre file nuovi (`test_hindsight_ensure_up.py`,
  `test_hindsight_mm_inject.py`, `test_inject_core_behavior.py`) aggiungono 19 metodi.
- Sulla VPS, dove girano sessioni vive, la suite va isolata (verificato il 2026-10-17, ICH-184):
  copia del tag con `git archive`, poi `unshare -rn` (namespace di rete senza uscita; dentro serve
  `ip link set lo up` per i mock), `env -i` senza chiavi, `HOME` e `XDG_CACHE_HOME` temporanei.
  Così i test non scrivono nella cache di Trinity e non raggiungono il server su `127.0.0.1:8888`.
  Script e config di `coverage` in `~/.claude/tmp/ich184/5b/`. Con `git archive` fallisce
  `test_plugin_identity_from_canonical_remote`, che vuole un clone git con `origin`.
- Un file o un test: `PYTHONUTF8=1 python -m unittest <file senza .py>[.<Classe>.<test>]`.
- Il test a tempo del recall può essere instabile sotto carico: se fallisce solo lui, rilanciarlo da
  solo prima di indagare.
- Check live del setup, dalla root di Trinity (sul PC con il tunnel attivo, sulla VPS direttamente):
  `bash hooks/hindsight/tools/hindsight-check.sh`.

## Task mise

Forma: `mise -C <repo> run <task>` (funziona da Bash).

| Task | Dove | Cosa fa |
|---|---|---|
| `install-hindsight` | Trinity, sulla VPS | installa il server Hindsight (`hindsight-api-slim[embedded-db]`) |
| `db-dump`, `db-restore` | Trinity, sulla VPS | dump e ripristino del DB Hindsight (timer giornaliero per il dump) |
| `control-plane` | Trinity, sulla VPS | Control Plane web su `localhost:9999` |
| `embed-bench` | Trinity | bench degli embedding |
| `install-memory-mod` | questo repo (`mise.toml`, ICH-193) | link `~/.claude/mods/hindsight-mod` (simbolico sulla VPS, junction sul PC); se il percorso esiste e non è quel link si ferma; da usare solo dallo shadow in poi. Sulla VPS il link c'è dal 2026-12-23 (ICH-505) e punta al checkout principale: non lanciarlo da un worktree |
| `bench` | questo repo (`mise.toml`, ICH-496) | benchmark della mod (`spec/benchmark/spec.md`): `bun bench/main.ts` con gli argomenti dopo `--`. Uso nella sezione «Benchmark della mod» qui sotto |
| `test-mod` | questo repo (`mise.toml`, ICH-193) | copia i tipi dalla mod installata più recente, poi `bun test tests/unit`, `claude plugin test .`, `tsc` e `claude plugin validate` nella cartella `hindsight-mod/`. `validate` controlla i tipi anche dei file di `tests/unit` (che `tsc` esclude) e stampa avvisi TS senza fallire: quelli su `bun:test`, `node:fs` e `import.meta.url` ci sono sempre; un campo obbligatorio nuovo in una porta (per esempio `SessionPort`) ne aggiunge uno per ogni porta finta scritta a mano nei test (ICH-252) |

- `claude plugin test <dir>` vuole la radice della mod (con `hooks/hooks.json`), esegue ogni `*.test.ts` e `*.test.tsx`
  sotto la cartella e rifiuta l'import di `bun:test`. Per questo i test di `bun` in `tests/unit` si chiamano `*.spec.ts`
  e il `tsconfig.json` della mod esclude `tests/unit` (provato il 2026-10-27 su una copia di `spike/ich-191`).
- Da una sessione dentro un worktree lancia `mise -C <percorso del worktree> run test-mod`: dal checkout
  principale il task prova `master`.
- `hindsight-mod/.claude-plugin/types/` è ignorato da git: un worktree nuovo, anche di review, non lo ha;
  copialo dal checkout di `master`.
- Il reviewer GPT non lancia `mise run test-mod` (riscrive i tipi): ne esegue le quattro fasi a mano.
- Il test della mod «il battito riscrive seenAt ogni 60 s; session.end lo ferma» aspetta a colpi di 2 ms ed è
  instabile sotto carico: il 2026-12-03 (macchina Linux locale, ICH-260) è fallito una volta su una decina di giri
  (`Expected: [60000, 60000]`, `Received: [60000]`) con un diff che non tocca il battito, e i due giri dopo sono
  passati. Se fallisce solo lui, rilancia `claude plugin test .` prima di indagare.

## Benchmark della mod (ICH-496, ICH-497, ICH-498)

Sulla VPS, dalla radice del repo, con le chiavi nell'ambiente della shell (`OPENAI_API_KEY`; `TYPESAFE_API_KEY` se Jev è
acceso; `HINDSIGHT_ANTHROPIC_API_KEY` per `filtro`; `VOYAGE_API_KEY` per `recall` con più bank; mai `ANTHROPIC_API_KEY`):

- `mise run bench -- gate [<dir>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella o file>]`:
  gate e Jev su `jev2`; default 3 giri, 4 chiamate in volo per fornitore, cartella
  `~/.local/state/hindsight-mod/bench/gate-<AAAAMMGG-hhmmss UTC>`. Rilanciato sulla stessa cartella riprende e rifà
  solo le righe mancanti; un flag omesso vale il suo default e deve coincidere con la corsa, tranne la soglia di Jev e
  `--giri` che può crescere.
- `mise run bench -- filtro [<dir>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella o file>]`
  (ICH-497): filtro Haiku via API sulle 18 domande gold registrate, chiave `HINDSIGHT_ANTHROPIC_API_KEY` solo con il
  filtro acceso; al massimo 18 chiamate per giro (54 in 3 giri), una per domanda con un candidato dopo i bypass. Stessa
  ripresa di `gate`, senza eccezioni nella config. Prova senza rete né chiavi:
  `mise run bench -- filtro <dir> --set recall_result_filter_enabled=false` dà 0 chiamate, 54 iniettate di cui 32
  pertinenti, e il riferimento 33/27/5 (provato il 2026-12-15, macchina Linux locale).
- `mise run bench -- recall [<dir>] [--banks <nome>,<nome>] [--giri N] [--concorrenza N] [--set chiave=valore]... [--riferimento <cartella>]`
  (ICH-498): qualità del recall della mod sulle 18 domande di `gold_questions.json`, contro il server su
  `127.0.0.1:8888` in sola lettura (solo `GET /banks` e i recall). Default 1 giro e il bank `trinity-project`;
  `--banks` alla lettera, con più bank il rerank di Voyage. `--concorrenza` conta le righe in volo: con B bank Hindsight
  riceve fino a N×B ricerche insieme (se vanno in timeout per il carico, rilancia con `--concorrenza 2`). Nessun
  riferimento di default: `--riferimento` vuole la cartella di un'altra corsa `recall`. Una corsa senza righe da fare
  non chiama il server.
  Insidia (2026-12-15, VPS `ov-beb073`): la shell ha già `VOYAGE_API_KEY` e su `127.0.0.1:8888` risponde il server
  Hindsight di produzione, quindi anche una prova della CLI con bank inventati fa la `GET /banks` vera (poi exit 2,
  nessun recall). Il percorso `/mnt/data/...` è la VPS (`/Dati` → `/mnt/data`): controlla con `hostname`. Per una prova senza rete usa un errore d'uso (`--banks a,a`); una corsa vera chiede il consenso dell'utente.
- `mise run bench -- rapporto <dir> [--set retain_jev_threshold=<valore>] [--riferimento <cartella o file>]`: ricalcola
  riepilogo e rapporto senza chiamate, di `gate`, `filtro` o `recall` secondo `corsa.json`; la soglia data si scrive
  anche in `corsa.json` (su una corsa `filtro` o `recall` dà exit 2).
- Exit: 0 tutto completo; 1 righe mancanti o 4xx contati; 2 uso, chiave mancante o rifiutata, dataset o riferimento non
  validi, config diversa dalla corsa, bank assente o server che non risponde (`recall`); 130 Ctrl+C. `mise` passa gli argomenti dopo `--` e l'exit code.
- Prima corsa vera di `gate` (2026-12-30, ICH-502, VPS): 600 righe in circa 12 minuti con 4 chiamate in volo, 399 a Jev;
  con Jev a 0,49 precisione 78,3% e copertura 50,7%. I file in `doc/benchmark-ich502/gate/` valgono come `--riferimento`.
  La stima senza spendere: `unshare -rn bun bench/main.ts gate <cartella usa-e-getta>` con due chiavi finte (senza rete ogni
  riga è un errore tecnico).
- Riferimento di default: le righe di luna di `doc/benchmark-modelli/gate.jsonl` per `gate`, le righe `haikuapi` di
  `doc/benchmark-modelli/filtro.jsonl` per `filtro` (ICH-194); nessuno per `recall`.

## Misure del recall dal vivo (ICH-503)

Sulla VPS, dalla radice del repo, con `HINDSIGHT_ANTHROPIC_API_KEY` e `VOYAGE_API_KEY` nell'ambiente: gli strumenti di
`spike/ich-503/` (proxy in sola lettura, lanciatore, cronometro, `corsa.mjs reali|gold|veri`, `analizza.mjs`,
`shadow.mjs`, `testo.mjs`, `prompt-veri.mjs`). Comandi, metodo della durata e risultati in
`doc/verifica-recall-ich503.md` §2; ICH-507 li riusa. Ogni corsa chiama Anthropic, Voyage e il server di produzione
(in sola lettura): chiede il consenso dell'utente.

Filtro sui candidati di due bank (ICH-774, `doc/verifica-filtro-ich774.md` §2 e §8): `spike/ich-774/candidati.ts`
(recall e rerank una volta, dietro il proxy, insiemi in `~/.claude/tmp/ich774/`; `--solo <id>` rifà una query dopo un
timeout), `filtro.ts <dir> base|g2|dopo <etichetta> [--conta]` (rigioca `filterResults` e registra solo la risposta;
`--conta` dà il numero di chiamate senza farle), `classifica.mjs <dir> [etichetta]`. Stesso consenso.
Test sulla VPS (2026-12-18, richiesta dell'utente dopo un crash del PC durante una corsa): un file alla volta con
`nice -n 19 ionice -c3 bun test tests/unit/<file>` dalla cartella `hindsight-mod/`, e `free -m` prima; la suite intera con `nice -n 19 ionice -c3 mise run test-mod` in background.

## Benchmark del legacy

Da `hooks/hindsight/benchmark/` di Trinity con `PYTHONUTF8=1 python <script>`. I dataset da
conservare sono in ICH-185.

| Script | Uso nel progetto |
|---|---|
| `retain_gate_jev_bench.py --run`, poi `--report` | ricalibrare la soglia Jev 0.47 se cambia il modello del gate (ADR di ICH-192); chiavi `OPENAI_API_KEY`, `TYPESAFE_API_KEY` |
| `hindsight_recall_result_filter_bench.py` | scelta del modello del filtro del recall (ADR di ICH-192) |
| `hindsight_retain_gate_bench.py --build-corpus`, poi `--evaluate` | gate su finestre reali etichettate; `--evaluate` ignora `--artifacts` e legge e scrive in `benchmark/artifacts/` (come lanciarlo fuori da Trinity: `doc/baseline-legacy.md`) |
| `hindsight_recall_quality_bench.py --banks <bank>` | qualità del recall (MRR, R@1, R@3) su bank reali |

Strumenti temporanei di ICH-170: vedi `reference_benchmark-ich170`.

## Benchmark dei modelli dentro una mod (ICH-194)

Sulla VPS, dalla radice del repo: `bun test spike/ich-194/test`, poi
`bun spike/ich-194/bench.ts prepara|esegui|analizza ~/.claude/tmp/ich194/giro` (circa 16 minuti per
3 giri). Dettagli in `doc/benchmark-modelli.md` §8.
