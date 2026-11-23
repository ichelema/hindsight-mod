# notes

Pannello di note con un campo di input, comando slash `/notes` e rami per superficie (terminale, mobile).

## Cosa dimostra

- `$.ui.open` con `focus` e `closeOnEscape`, risultato `{ isPlaced }` per dire se il pannello e' stato posizionato.
- Hook `Pane` ristretto per `requestId`.
- `Input` con `autoFocus` e `value=""` per svuotarlo dopo l'invio.
- Un `Button` con `key` per riga; `update` negli handler (mai la lista catturata).
- Ramo `e.surface === 'mobile'` che disegna solo `Box` e `Text`.

## Eventi e API usati

- Eventi: `session.start`, `command.run` (`notes`), `ui.render` con `component: 'Pane'`.
- API: `$.command.register`, `$.ui.open`, `$.ui.resolve`, `atom`/`read`/`update`.

## Come provarlo su Windows

Da PowerShell (adatta il percorso alla cartella dove hai copiato la KB):

```
claude --plugin-dir C:\percorso\esempi\base\notes
```

Digita `/notes`, scrivi una nota e premi Invio; il pulsante `x` accanto a ogni riga la elimina.

## Test e verifica

Eseguiti il 2026-10-10 nella cartella dell'esempio, build 2.1.296, con il d.ts copiato temporaneamente in `.claude-plugin/types/claude-code/index.d.ts`:

| Comando | Esito |
| --- | --- |
| `claude plugin validate .` | Validation passed |
| `claude plugin test .` | 2 pass, 0 fail (2 test) |
| `tsc -p tsconfig.tests.json` | exit 0, nessun errore (strict, noUncheckedIndexedAccess) |

Il d.ts temporaneo e' stato poi rimosso (vedi l'indice `../README.md` per rigenerarlo).

## Limiti e punti non verificati

- Mai caricato in una sessione interattiva: il comportamento visivo reale (layout, colori, tasti) non e' verificato; i test usano il renderer simulato di `claude plugin test`.
- Verificato solo su Linux nel container; su Windows non e' stato eseguito.
- Le note non sono persistite su disco: vivono nello stato della sessione.
