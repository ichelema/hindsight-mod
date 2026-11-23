# md-preview — community

Categoria: **UI Markdown e lifecycle file**. Complessità relativa: **alta**.

## Analisi tecnica

Apre una preview Markdown con interazioni e stato della vista. Utile per separare file acquisition, contenuto, width e controls. Consultare i tests e le operation effettive rilevate nell’indice. Non dedurre supporto di ogni host dal rendering della demo. Per produzione limitare payload, validare link e assicurare refresh dopo cambiamento del file.

## Materiale incluso

Sorgente: [esempi/community/mods/md-preview](../../esempi/community/mods/md-preview/). Versione manifest: 0.1.3; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

5 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/md-preview --strict --json
claude plugin test ./esempi/community/mods/md-preview
claude --plugin-dir ./esempi/community/mods/md-preview
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/md-preview/hooks/register.tsx) | `command.run`, `session.start`, `tool.call`, `turn.complete`, `turn.start`, `ui.render` | `clock.after`, `clock.now`, `env.get`, `fs.exists`, `fs.read`, `fs.write`, `process.run`, `ui.close`, `ui.open`, `ui.panes`, `ui.resolve`, `ui.toast` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [md-preview.test.tsx](../../esempi/community/mods/md-preview/tests/md-preview.test.tsx): 30 test literal rilevati.
  - `catches Markdown a shell command writes, and new files`
  - `a new file is caught even when the repo had no Markdown yet`
  - `no shell command, no snapshot: outside edits during the turn are not reported`
  - `a Write/Edit change is not reported twice at turn end`
  - `a subagent starting mid-turn keeps the main turn tracking`
  - `tracks Markdown edits, ignores code files, toasts once per file per turn`
  - `/md opens on the latest file; GitHub renders it; n/p switch files`
  - `falls back to the built-in renderer when gh fails, and outside GitHub repos`
  - `no GitHub remote: nothing is sent to gh`
  - `/md <path> opens a given file; a bad path says so`
  - `text view when there is no Chrome, with changed blocks marked`
  - `text view in a terminal without pictures, and on desktop`
  - `re-renders when the shown file changes again`
  - `an edited file is drawn ahead, so /md opens on the page without drawing again`
  - `n/p back to a file reuses its drawing; a changed file is drawn again`
