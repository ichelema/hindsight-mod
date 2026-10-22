# Indice delle memorie

Una riga per memoria: `- [Titolo](file.md) — gancio`. Il contenuto sta nel file, mai qui.
Prefisso del file = tipo: `project_` (lavoro in corso, decisioni), `reference_` (fatti verificati,
puntatori), `feedback_` (insidie e regole di lavoro). Fatto che cambia → aggiorna il file esistente.

- [Obiettivo: mod unica hindsight-mod](project_obiettivo-mod-unica.md) — portare gli hook Bash+Python di Hindsight in una mod TypeScript dentro Claude Code
- [Struttura della cartella](reference_struttura-cartella.md) — cosa contiene `PLAYBOOK.md` (piano unico), `RIPRESA.md`, `LOOP.md`, `spec/`, `doc/`, `doc/api/`, `doc/inventario-legacy.md` (inventario del legacy), `doc/baseline-legacy.md` (baseline), `fixtures/`, `hindsight-mod/`, `CLAUDE_FABLE.md`, `memory/`
- [Stato e roadmap](project_stato-e-roadmap.md) — 2026-10-21: piano unico in `PLAYBOOK.md`, Linear M0–M6 con M0 corrente e M1 avviata, Gate A approvato, baseline ICH-186 in PR, ICH-171 Canceled, server 1.0.0 sulla VPS
- [Decisioni prese](project_decisioni-prese.md) — opzione B (stessa logica, meccanismi nuovi, ADR), passaggio una funzione alla volta, clean room, legacy congelato, loop autonomo sulla VPS; precisione prima della copertura; prompt EN, issue e documenti IT; G2; 2026-10-21: nome `hindsight-mod`, matrice approvata, consenso nel pannello, config della mod, strumenti nella mod dopo il retain, solo VPS, baseline dai dati esistenti; 2026-10-22: registrazioni dei prompt reali in git, redatte
- [Baseline del legacy](reference_baseline-legacy.md) — ICH-186, 2026-10-21 sulla VPS: gate luna + Jev su `jev2` 76,7% / 49,3%, hook del recall p50 2820 ms / p95 4218 ms, registrazioni in `fixtures/hs-golden/`; insidie del log (righe del PC, eventi dei test), di `--evaluate` e del recorder
- [Benchmark ICH-170](reference_benchmark-ich170.md) — Haiku low + addendum 72,2% vs Luna 54,9% su 117 finestre; lezioni; gli strumenti del benchmark non esistono più e vanno ricostruiti
- [API delle mod verificate](reference_api-mod-verificate.md) — `$.model.complete` senza schema JSON, `$.fs` senza delete e non atomico, `$.env.set` da verificare sugli hook, reload senza riavvio (`/reload-plugins`, `--plugin-dir`); dallo spike ICH-191: `$.store` senza compare-and-set, `$.http.fetch` con limite fisso di 30 s, `session.end` 1499 ms
- [Architettura Python attuale](project_architettura-python-attuale.md) — legacy congelato: retain dentro l'hook del recall (niente Stop hook né coda), server solo sulla VPS, 184 eventi di produzione, soglia Jev 0.47, file chiave
- [Insidie dell'ambiente](feedback_insidie-ambiente.md) — ovunque: Blast Radius rifiuta `rm -r` e `rm -f`, i Bash dei subagenti gpt-bridge chiedono `CLAUDE_CODE_AUTO_MODE_SERVER=0`, `bunx tsc`, Linear via `$TRINITY_PLUGIN_DIR`, un commit per fix costruito nell'indice; PC: solo D: (subst E: rimosso), python mise + `PYTHONUTF8=1`; VPS: PATH negli script, chiavi solo nella shell di login, LiteLLM attivo, home piccola
- [Come chiedere le decisioni all'utente](feedback_decisioni-utente.md) — comportamenti e non funzioni, una domanda alla volta in testo, termini spiegati prima, nomi di config che dicono cosa fa la mod
- [Regole di lavoro sulla mod](feedback_regole-porting.md) — opzione B, ADR per ogni scostamento, clean room, core puro, legacy funzionante fino al passaggio, una issue per sessione, tipi generati, G1; divieti
- [Comandi](reference_comandi.md) — unittest Python da `hooks/hindsight` (271 test al tag; sulla VPS isolati con `unshare -rn`), task mise di Trinity e della mod, benchmark
