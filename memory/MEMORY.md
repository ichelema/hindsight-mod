# Indice delle memorie

Una riga per memoria: `- [Titolo](file.md) — gancio`. Il contenuto sta nel file, mai qui.
Prefisso del file = tipo: `project_` (lavoro in corso, decisioni), `reference_` (fatti verificati,
puntatori), `feedback_` (insidie e regole di lavoro). Fatto che cambia → aggiorna il file esistente.

- [Obiettivo: mod unica trinity-memory](project_obiettivo-mod-unica.md) — portare gli hook Bash+Python di Hindsight in una mod TypeScript dentro Claude Code
- [Struttura della cartella](reference_struttura-cartella.md) — cosa contiene `spec/`, `doc/`, `doc/api/`, `trinity-memory/`, `CLAUDE_FABLE.md`, `memory/`
- [Stato e roadmap](project_stato-e-roadmap.md) — 2026-10-09: ICH-170 Done, ICH-171 Todo, server 0.10.3, check 36/36 (Jev spento nel check e2e); roadmap in 6 fasi
- [Decisioni prese](project_decisioni-prese.md) — gate su `claude-haiku-5-5` low + addendum; precisione prima della copertura; prompt EN, documenti IT; solo `$.model.complete`; progetto unico fuori da Trinity (G2)
- [Benchmark ICH-170](reference_benchmark-ich170.md) — Haiku low + addendum 72,2% vs Luna 54,9% su 117 finestre; lezioni; strumenti temporanei in `~/.claude/tmp/haiku-bench`
- [API delle mod verificate](reference_api-mod-verificate.md) — `$.model.complete` senza schema JSON, `$.fs` senza delete e non atomico, `$.env.set` da verificare sugli hook, reload senza riavvio (`/reload-plugins`, `--plugin-dir`)
- [Architettura Python attuale](project_architettura-python-attuale.md) — flusso retain/drain, 184 eventi di produzione, soglia Jev 0.47, file chiave
- [Insidie dell'ambiente](feedback_insidie-ambiente.md) — Blast Radius su `rm -f`, D:/E: stesso disco, python mise + `PYTHONUTF8=1`, `bunx tsc`, Linear via skill `trinity:linear`, un commit per fix costruito nell'indice
- [Regole del porting](feedback_regole-porting.md) — 7 regole (mappa 1:1, parità HTTP, core puro, Python intatto, una issue per modulo, tipi generati, G1) e divieti: niente `claude-code` in `src/core`, niente `any`, fixture e `doc/api/` intoccabili, niente `$.process.run` verso il Python
- [Comandi e mappa dei file](reference_comandi.md) — unittest Python da `hooks/hindsight` (254 test, un e2e instabile), task mise esistenti e da creare (`test-mod*` in M4.1), benchmark, mappa `.py`/`.sh` → `.ts`
