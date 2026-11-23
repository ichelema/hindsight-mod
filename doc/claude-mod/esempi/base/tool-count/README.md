# tool-count

Tre riscritture di componenti esistenti: Spinner, ToolUse e UserMessage.

## Cosa dimostra

- `Spinner` riscritto: si cambia una prop (`suffix`) e si chiama `next`, il motore continua ad animarlo.
- `ToolUse` avvolto con una riga fioca a chiamata finita, selezionato dal matcher annidato `props: { tool: 'Bash' }`.
- `UserMessage` sostituito per `origin.kind === 'task-notification'`, cedendo a `next(e)` quando `isExpanded` (ctrl+o).

## Eventi e API usati

- Eventi: `tool.call`, `ui.render` con `component` `Spinner`, `ToolUse`, `UserMessage`.
- API: `$.ui.resolve`, `atom`/`read`/`update`.

## Come provarlo su Windows

Da PowerShell (adatta il percorso alla cartella dove hai copiato la KB):

```
claude --plugin-dir C:\percorso\esempi\base\tool-count
```

Esegui qualche comando Bash: lo spinner mostra "N tool calls" e sotto ogni riga Bash conclusa compare la lunghezza del comando.

## Test e verifica

Eseguiti il 2026-10-10 nella cartella dell'esempio, build 2.1.296, con il d.ts copiato temporaneamente in `.claude-plugin/types/claude-code/index.d.ts`:

| Comando | Esito |
| --- | --- |
| `claude plugin validate .` | Validation passed (avviso informativo: "gating hook without .catch" su `tool.call`, voluto) |
| `claude plugin test .` | 1 pass, 0 fail (1 test) |
| `tsc -p tsconfig.tests.json` | exit 0, nessun errore (strict, noUncheckedIndexedAccess) |

Il d.ts temporaneo e' stato poi rimosso (vedi l'indice `../README.md` per rigenerarlo).

## Limiti e punti non verificati

- Mai caricato in una sessione interattiva: il comportamento visivo reale (layout, colori, tasti) non e' verificato; i test usano il renderer simulato di `claude plugin test`.
- Verificato solo su Linux nel container; su Windows non e' stato eseguito.
- Il nome e la forma esatta delle prop di `Spinner`, `ToolUse`, `UserMessage` dipendono dalla build: verificati solo sul d.ts 2.1.296.
