# 00-scheletro-minimo

Punto di partenza per ogni nuova mod: tre pezzi essenziali in un solo file, commentato in italiano.

## Cosa dimostra

- Una guardia `tool.call` limitata a Bash che nega oltre `maxBash` chiamate o `rm -rf /`, con `.catch` fail-closed (se la guardia lancia prima di `next`, la chiamata e' negata).
- Un comando slash `/scheletro`: registrato in `session.start`, gestito con `command.run`.
- Uno stato con contratto: `atom` + `read`/`update`, forma dichiarata in `types/index.d.ts` (`PluginState`), puntata da `"types"` in `plugin.json`.
- Un'opzione `userConfig` (`maxBash`) letta da `options` e sovrascrivibile nei test.

## Eventi e API usati

- Eventi: `session.start`, `command.run`, `tool.call`.
- API: `$.command.register`, `atom`, `read`, `update`; `options`.
- Test: `claude-code/testing` (`test`, `expect`), `on(...)` per simulare il motore, `$.session.start`, `$.command.run`, `$.tool.call`.

## Come usarlo come base

1. Copia la cartella, rinomina e cambia `name` in `.claude-plugin/plugin.json` e la chiave in `types/index.d.ts` (devono coincidere con gli `atom`).
2. Il contratto puo' esportare solo tipi; senza `PluginState` dichiarato la validazione fallisce.
3. Estendi `hooks/register.ts` e aggiungi i test in `tests/`.

## Come provarlo su Windows

```
claude --plugin-dir C:\percorso\esempi\base\00-scheletro-minimo
```

Poi `/scheletro` per i contatori; dopo 3 chiamate Bash le successive sono negate.

## Test e verifica

Eseguiti il 2026-10-10, build 2.1.296, con il d.ts copiato temporaneamente in `.claude-plugin/types/claude-code/index.d.ts`:

| Comando | Esito |
| --- | --- |
| `claude plugin validate .` | Validation passed |
| `claude plugin test .` | 3 pass, 0 fail |
| `tsc -p tsconfig.tests.json` | exit 0, nessun errore |

Il d.ts temporaneo e' stato poi rimosso.

## Limiti e punti non verificati

- Mai caricato in una sessione interattiva; verificato solo su Linux nel container.
- Nei test `{ value: undefined } as never` e `{ command, args } as never` aggirano tipi piu' stretti (`CommandRunInput` richiede `origin` e `presentation`): il runner di test li accetta, tsc no senza cast.
- Il contatore `bashCalls` e' nello stato, non persistito su disco.
- `author` segnaposto.
