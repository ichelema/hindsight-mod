# merge-gate — community

Categoria: **Gate PR con CI e review**. Complessità relativa: **alta**.

## Analisi tecnica

Intercetta Bash per gh pr merge e codex review, legge CI via gh, conserva stato review nello store e usa ui.ask per override. Include parsing dei segmenti shell e directory operative. Il modello Codex fissato e le regole anti exec sono preferenze dell’autore. Il count viene scritto all’avvio della review: non equivale a review riuscita. Per produzione correlare evidenze a commit/tree hash e invalidarle dopo nuove modifiche.

## Materiale incluso

Sorgente: [esempi/community/mods/merge-gate](../../esempi/community/mods/merge-gate/). Versione manifest: 0.1.4; commit `e687416b0f2df0f3ad7f4dfc2065eefe6bc17ea9`; fonte R02.

3 file codice; 1 file test. Nessun test runtime è stato eseguito in questa ricerca. Il numero di file non è un benchmark di qualità.

## Studio e prova

1. Leggere manifest, hooks.json e entry module.
2. Consultare `rag/code-index.json` per hook/API e i tests inclusi.
3. Confermare OS, CLI e dipendenze dal codice/README upstream.
4. In una shell esterna al turno Claude eseguire:

```bash
claude plugin validate ./esempi/community/mods/merge-gate --strict --json
claude plugin test ./esempi/community/mods/merge-gate
claude --plugin-dir ./esempi/community/mods/merge-gate
```

Questi comandi non sono stati eseguiti dal dossier. I README upstream, conservati in inglese per fedeltà, appartengono al materiale di terze parti; le guide del dossier sono italiane. Non caricare entrambe le implementazioni omonime senza valutare precedence e collisioni.

## Hook e API effettivamente presenti

Inventario lessicale del source, esclusi tests; non sostituisce `claude plugin validate`.

| File | Hook literal | API calls literal |
|---|---|---|
| [register.tsx](../../esempi/community/mods/merge-gate/hooks/register.tsx) | `command.run`, `session.start`, `tool.call`, `turn.complete`, `ui.render` | `command.register`, `env.get`, `fs.read`, `process.run`, `session.cwd`, `store.get`, `store.set`, `ui.ask`, `ui.resolve` |

## Test presenti nel pacchetto

Nomi delle prove conservati come identificatori del codice. La presenza non significa esecuzione o successo in questa ricerca.

- [merge-gate.test.tsx](../../esempi/community/mods/merge-gate/tests/merge-gate.test.tsx): 15 test literal rilevati.
  - `helpers`
  - `Codex: Ollama config is refused, the model must be luna, one pass per PR`
  - `Codex: wrong model refused, first luna pass runs, second refused`
  - `Codex: one pass per PR, counted for the PR where the review runs`
  - `merge: a leading cd checks the PR, CI and Codex count of that folder`
  - `Codex: a session started in another repo counts the review for the repo it cds into`
  - `cdTargets and resolveDir find where a command runs`
  - `codex exec is never run`
  - `bare and prNumber read the command as the shell does`
  - `a long command is still read quickly`
  - `codex exec, codex review and gh pr merge are caught where the shell runs them`
  - `mentions in quotes, heredocs, patterns, messages and comments pass`
  - `merge is held when CI fails and Codex has not run`
  - `merge goes through when CI is green and Codex ran`
  - `the band shows the PR and stacks over what was there; /gate explains`
