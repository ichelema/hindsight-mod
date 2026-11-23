# pulse

Sparkline animata in un pannello, alimentata da un timer `$.clock.every`, disegnata con `Raster` sul terminale.

## Cosa dimostra

- `$.clock.every` avviato in `session.start` (termina col modulo, riparte al ricaricamento).
- `update` a ogni tick; il Pane fa `read` dell'atom, quindi ogni tick lo ridisegna.
- `Raster` solo sul terminale (`e.surface !== 'terminal'` restringe la tabella); ripiego a testo per desktop, vscode, mobile.
- Celle come triple u32 `[codePoint, fg, bg]` impacchettate in base64; `0x01000000` = sfondo di default.

## Eventi e API usati

- Eventi: `session.start`, `command.run` (`pulse`), `ui.render` con `component: 'Pane'`.
- API: `$.clock.every`, `$.command.register`, `$.ui.open`, `$.ui.resolve` (con `Raster`), `atom`/`read`/`update`.

## Come provarlo su Windows

Da PowerShell (adatta il percorso alla cartella dove hai copiato la KB):

```
claude --plugin-dir C:\percorso\esempi\base\pulse
```

Digita `/pulse`: compare una sparkline arancione che scorre ogni 500 ms.

## Test e verifica

Eseguiti il 2026-10-10 nella cartella dell'esempio, build 2.1.296, con il d.ts copiato temporaneamente in `.claude-plugin/types/claude-code/index.d.ts`:

| Comando | Esito |
| --- | --- |
| `claude plugin validate .` | Validation passed |
| `claude plugin test .` | 1 pass, 0 fail (1 test) |
| `tsc -p tsconfig.tests.json` | exit 0, nessun errore (strict, noUncheckedIndexedAccess) |

Il d.ts temporaneo e' stato poi rimosso (vedi l'indice `../README.md` per rigenerarlo).

## Limiti e punti non verificati

- Mai caricato in una sessione interattiva: il comportamento visivo reale (layout, colori, tasti) non e' verificato; i test usano il renderer simulato di `claude plugin test`.
- Verificato solo su Linux nel container; su Windows non e' stato eseguito.
- I dati sono casuali (dimostrativi). Il rendering reale di `Raster` e il costo di un redraw ogni 500 ms non sono misurati.
