# turn-band

Banda sopra il prompt che mostra durata e numero di tool dell'ultimo turno, avvolgendo il contenuto degli altri plugin.

## Cosa dimostra

- `AbovePrompt` avvolto: `await next(e)` produce cio' che disegnano i plugin successivi e il motore, poi la banda viene aggiunta sotto.
- Cedere il passo quando `hasSurvey` e' vero o non c'e' ancora un turno.
- Dimensionare la riga su `bodyColumns` con `wrap="truncate-end"`.
- Stato con `atom`, `read`, `update` e contratto in `types/index.d.ts`.
- `Button` `plain` con `hotkey="h"` per nascondere la banda.

## Eventi e API usati

- Eventi: `prompt.submit`, `tool.call`, `turn.complete`, `ui.render` con `component: 'AbovePrompt'`.
- API: `$.clock.now`, `$.ui.resolve`, `atom`/`read`/`update`.

## Come provarlo su Windows

Da PowerShell (adatta il percorso alla cartella dove hai copiato la KB):

```
claude --plugin-dir C:\percorso\esempi\base\turn-band
```

Dopo un turno completato compare la riga "Last turn: Ns, M tool calls"; premi `h` per nasconderla.

## Test e verifica

Eseguiti il 2026-10-10 nella cartella dell'esempio, build 2.1.296, con il d.ts copiato temporaneamente in `.claude-plugin/types/claude-code/index.d.ts`:

| Comando | Esito |
| --- | --- |
| `claude plugin validate .` | Validation passed (due avvisi informativi "gating hook without .catch" su `prompt.submit` e `tool.call`, voluti: l'hook non nega nulla) |
| `claude plugin test .` | 1 pass, 0 fail (1 test) |
| `tsc -p tsconfig.tests.json` | exit 0, nessun errore (strict, noUncheckedIndexedAccess) |

Il d.ts temporaneo e' stato poi rimosso (vedi l'indice `../README.md` per rigenerarlo).

## Limiti e punti non verificati

- Mai caricato in una sessione interattiva: il comportamento visivo reale (layout, colori, tasti) non e' verificato; i test usano il renderer simulato di `claude plugin test`.
- Verificato solo su Linux nel container; su Windows non e' stato eseguito.
