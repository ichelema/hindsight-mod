# Indice delle memorie

Una riga per memoria: `- [Titolo](file.md) — gancio`. Il contenuto sta nel file, mai qui.
Prefisso del file = tipo: `project_` (lavoro in corso, decisioni), `reference_` (fatti verificati,
puntatori), `feedback_` (insidie e regole di lavoro). Fatto che cambia → aggiorna il file esistente.

- [Obiettivo: mod unica trinity-memory](project_obiettivo-mod-unica.md) — portare gli hook Bash+Python di Hindsight in una mod TypeScript dentro Claude Code
- [Struttura della cartella](reference_struttura-cartella.md) — cosa contiene `spec/`, `api/`, `doc/`, `CLAUDE_FABLE.md`, `memory/`
- [Stato e roadmap](project_stato-e-roadmap.md) — 2026-10-09: ICH-170 Done, ICH-171 Todo, server 0.10.3, check 36/36 (Jev spento nel check e2e); roadmap in 6 fasi
- [Decisioni prese](project_decisioni-prese.md) — gate su `claude-haiku-5-5` low + addendum; precisione prima della copertura; prompt EN, documenti IT; solo `$.model.complete`
- [Benchmark ICH-170](reference_benchmark-ich170.md) — Haiku low + addendum 72,2% vs Luna 54,9% su 117 finestre; lezioni; strumenti temporanei in `~/.claude/tmp/haiku-bench`
- [API delle mod verificate](reference_api-mod-verificate.md) — `$.model.complete` senza schema JSON, `$.fs` senza delete e non atomico, `$.env.set` da verificare sugli hook, reload senza riavvio (`/reload-plugins`, `--plugin-dir`)
- [Architettura Python attuale](project_architettura-python-attuale.md) — flusso retain/drain, 184 eventi di produzione, soglia Jev 0.47, file chiave
- [Insidie dell'ambiente](feedback_insidie-ambiente.md) — Blast Radius su `rm -f`, D:/E: stesso disco, python mise + `PYTHONUTF8=1`, `bunx tsc`, Linear via skill `trinity:linear`
