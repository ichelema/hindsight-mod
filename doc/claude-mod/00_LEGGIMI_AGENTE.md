# Istruzioni per l'agente AI: come usare questa knowledge base

Versione di riferimento: Claude Code 2.1.296 (2026-10-10). Le mod sono state introdotte il 2026-10-01 con la v2.1.287.

Obiettivo: costruire una mod complessa per Claude Code (TypeScript, hooks module dentro un plugin) senza errori evitabili. Questa KB e' in italiano; identificatori, comandi, nomi di evento, messaggi di errore e codice restano in inglese.

## Ordine di lettura (inizia da qui)

1. `docs/16_cheatsheet.md`: scheletro minimo, 25 regole non negoziabili, tabella "voglio fare X -> API".
2. `docs/01_panoramica_architettura.md`: modello mentale, superfici, quando le mod sono disattivate.
3. `docs/02_struttura_plugin_manifest_userconfig.md`: file, vincoli del loader e del validator statico.
4. `docs/03_eventi_e_catena_middleware.md` e `docs/04_api_dollar_namespaces.md`: eventi e API `$` (consulta, non leggere tutto).
5. `docs/05_ui_rendering.md` e `docs/06_stato_store_contratti_noun.md`: solo se la mod disegna UI o tiene stato.
6. `docs/11_pattern_avanzati_e_pitfall.md`: pattern per mod grandi e catalogo degli errori misurati.
7. `esempi/base/00-scheletro-minimo/`: punto di partenza per il codice. Poi l'esempio piu' vicino a cio' che costruisci (tabella sotto).
8. `docs/07_test_validazione_debug.md` prima di dichiarare finito il lavoro.

Per sicurezza e distribuzione: `docs/08_sicurezza_e_governance.md`, `docs/09_packaging_distribuzione_windows.md`. Per compatibilita' tra versioni: `docs/10_changelog_e_compatibilita.md`. Termini: `docs/15_glossario.md`. Fonti: `docs/14_fonti_e_bibliografia.md`.

## Quale esempio studiare

| Se la tua mod... | Apri |
| --- | --- |
| parte da zero | `esempi/base/00-scheletro-minimo` |
| blocca, riscrive o audita tool call (policy, guardie) | `esempi/01-policy-guard` |
| disegna pane, band, grafici, timer, stato reattivo | `esempi/02-flightdeck` e `esempi/base/*` |
| registra tool per il modello, subagent, chiamate `$.model` | `esempi/03-tools-agents-broker` |
| riscrive prompt, aggiunge sezioni di sistema, macro, comandi | `esempi/04-prompt-orchestrator` |
| espone una nuova API `$.<noun>` ad altre mod, usa `dependencies` | `esempi/05-noun-platform` |

## Regole di metodo

- La build locale scrive i tipi autorevoli in `.claude-plugin/types/` (o vedi `docs/07`). Il d.ts vale piu' della documentazione web, scritta "as of v2.1.287". Se divergono, vale la build.
- Architettura obbligata nei progetti grandi: core puro senza `$` + un solo adapter sottile (il validator statico segue `$` solo in funzioni top-level dello stesso file).
- Prima di consegnare esegui sempre: `claude plugin validate <dir>`, `claude plugin test <dir>`, `tsc -p tsconfig.tests.json`. Non lanciare `claude` in modo interattivo da automazioni.
- Tutte le mod sono non sandboxed: leggi `docs/08` prima di usare `$.fs`, `$.process`, `$.http`, `$.env`.
- Le affermazioni sono marcate [verificato 2.1.296], [doc ufficiale] o [dedotto]. Tratta [dedotto] come ipotesi da provare.

## Cosa NON e' stato verificato (non darlo per certo)

- Nessuna prova su Windows reale e in sessione interattiva: il paint reale della UI, i prompt di permesso, `/resume`, `/branch`, l'hot reload interattivo.
- La posizione di `sec-default` tra i tier e' incerta (doc web: primo; tipi: quarto).
- Gli esempi sono verificati con `validate`, `test` e `tsc` su Linux con il test kit, non con un modello reale.

## Mappa della cartella

```
00_LEGGIMI_AGENTE.md   questo file
README.md              indice per l'utente
docs/                  16 documenti in italiano
esempi/                base/ (5 mod piccole) + 5 mod complesse con README e test
appendice_note_ricerca_EN/   7 note di ricerca grezze in inglese (fonti dei documenti)
```
