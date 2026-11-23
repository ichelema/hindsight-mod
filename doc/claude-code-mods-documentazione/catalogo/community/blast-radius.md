# blast-radius — community

Categoria: **Hold, preview e consenso su Bash**. Complessità relativa: **alta**.

## Analisi tecnica

Due implementazioni nell’archivio: ufficiale e community. La community aggiunge timeoutSeconds, headless cancellation e stato reactive. Verificare le differenze nel sorgente invece di trasferire automaticamente le note di una versione all’altra. Studiare queue e decision association. Non è un parser shell completo né un sandbox; preview può essere incompleta e processi di status possono caricare codice.

## Materiale incluso

Sorgente: [esempi/community/mods/blast-radius](../../esempi/community/mods/blast-radius/). Versione manifest: 0.2.2; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/blast-radius --strict --json
claude plugin test ./esempi/community/mods/blast-radius
claude --plugin-dir ./esempi/community/mods/blast-radius
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/blast-radius/hooks/register.tsx) | `tool.call`, `ui.render` | `clock.now`, `env.get`, `process.run`, `session.surfaces`, `ui.close`, `ui.open`, `ui.resolve` |

## Configurazione dichiarata dal manifest

I nomi e i valori sono tecnici e restano invariati. Descrizione completa nel manifest upstream; dati relativi a questo commit.

| Opzione | Tipo | Default | Sensitive | Valori enumerati |
|---|---|---|---|---|
| `timeoutSeconds` | `number` | `60` | no | `[]` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [blast-radius.test.tsx](../../esempi/community/mods/blast-radius/tests/blast-radius.test.tsx): 15 test literal rilevati.
  - `classifies only the risky commands`
  - `Cancel refuses the command with the reason`
  - `Proceed runs the command as written`
  - `lists files from the folder being deleted`
  - `a path with a shell variable says it cannot preview, never `
  - `~ and $HOME are expanded before the preview`
  - `a quoted `
  - `a safe command is never held`
  - `reads timeoutSeconds as whole seconds, 60 when unset or wrong`
  - `nobody pressing within 60 s cancels with the reason`
  - `a shorter timeoutSeconds cancels sooner`
  - `timeoutSeconds 0 waits for a press, with no countdown`
  - `a session with no screen cancels at once`
  - `the countdown shows in the band when the pane cannot open`
  - `a second held command gets its own full wait`
