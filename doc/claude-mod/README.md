# Knowledge base: mod TypeScript per Claude Code

Raccolta organizzata di documentazione, esempi e note di ricerca sulle "mod" di Claude Code, pensata come base di conoscenza per un agente AI che deve sviluppare una mod molto complessa.

Stato al 2026-10-10: Claude Code 2.1.296. Le mod sono funzioni TypeScript/JavaScript (hooks module) che girano dentro Claude Code, distribuite in plugin; introdotte il 2026-10-01 con la v2.1.287. Girano senza sandbox, con gli stessi permessi dell'utente.

Se sei un agente AI, inizia da `00_LEGGIMI_AGENTE.md`.

## Contenuto

| Cartella | Cosa contiene |
| --- | --- |
| `docs/` | 16 documenti in italiano (termini tecnici, codice e comandi in inglese) |
| `esempi/base/` | scheletro minimo e 4 esempi UI piccoli e verificati |
| `esempi/01..05` | 5 mod complesse con README, test e `claude plugin validate` verdi |
| `appendice_note_ricerca_EN/` | 7 note di ricerca grezze in inglese, con fonti e tabelle di dettaglio |

## Documenti

| File | Argomento |
| --- | --- |
| `docs/01_panoramica_architettura.md` | che cosa sono le mod, confronto con hooks/skills/MCP, superfici, limiti |
| `docs/02_struttura_plugin_manifest_userconfig.md` | file del plugin, vincoli del loader, userConfig, dependencies |
| `docs/03_eventi_e_catena_middleware.md` | tutti gli eventi, catena `($, e, next)`, matcher, tool tipizzati |
| `docs/04_api_dollar_namespaces.md` | i 21 noun di `$`: tool, agent, model, fs, process, http... |
| `docs/05_ui_rendering.md` | `ui.render`, pane, band, elementi per superficie, JSX |
| `docs/06_stato_store_contratti_noun.md` | `$.state`, `$.store`, contratti, noun custom |
| `docs/07_test_validazione_debug.md` | `claude plugin validate/test`, tsc, hot reload, debug |
| `docs/08_sicurezza_e_governance.md` | modello di sicurezza, `sec-default`, controlli admin |
| `docs/09_packaging_distribuzione_windows.md` | marketplace, versioni, bundling, insidie Windows |
| `docs/10_changelog_e_compatibilita.md` | 2.1.287-2.1.296, differenze doc web/build, issue aperte |
| `docs/11_pattern_avanzati_e_pitfall.md` | architetture per mod grandi e errori misurati |
| `docs/12_repository_e_mod_di_riferimento.md` | repo Anthropic e community da studiare |
| `docs/13_idee_per_mod_complesse.md` | idee non banali con architettura e rischi |
| `docs/14_fonti_e_bibliografia.md` | fonti annotate e come aggiornare la KB |
| `docs/15_glossario.md` | glossario italiano/inglese |
| `docs/16_cheatsheet.md` | scheda operativa |

## Esempi complessi

| Cartella | Dimostra |
| --- | --- |
| `esempi/01-policy-guard` | policy engine dichiarativo per le tool call, audit ledger, fail-closed |
| `esempi/02-flightdeck` | cruscotto di osservabilita': pane responsive, band, timer, export |
| `esempi/03-tools-agents-broker` | tool per il modello, subagent, `$.model`, persistenza |
| `esempi/04-prompt-orchestrator` | prompt.compose/submit, macro, comandi, autocomplete |
| `esempi/05-noun-platform` | provider/consumer di un noun `$.vault`, dependencies, marketplace |

## Come provare un esempio su Windows

```
claude --plugin-dir C:\Download\claude-mod\esempi\01-policy-guard
```

Per rigenerare i tipi del motore (cartella `.claude-plugin/types`, non inclusa) e per i comandi di verifica vedi `docs/07_test_validazione_debug.md` e il README di ciascun esempio.

## Limiti dichiarati

- Verifiche eseguite su Linux, build 2.1.296, con il test kit: nessuna prova su Windows reale ne' in sessione interattiva.
- Le note di ricerca derivano da documentazione ufficiale, dal d.ts della build e da repo pubblici; le fonti di terze parti sono segnalate come tali.
- Il comportamento puo' cambiare tra versioni: vedi `docs/10` e la sezione "come aggiornare" in `docs/14`.
