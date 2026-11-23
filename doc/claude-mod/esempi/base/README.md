# Esempi di base

Esempi piccoli e verificati (build 2.1.296, 2026-10-10): uno scheletro e quattro mod sull'interfaccia. Citati da `../../docs/05_ui_rendering.md` e dagli altri documenti.

## Ordine di lettura consigliato

1. `00-scheletro-minimo/`: struttura di un plugin, hook `tool.call` con `.catch` fail-closed, comando slash, stato con contratto, test.
2. `turn-band/`: avvolgere un componente (`AbovePrompt`) con `next(e)`.
3. `notes/`: pannello con `$.ui.open`, `Input`, rami per superficie.
4. `tool-count/`: riscrivere, avvolgere e sostituire componenti esistenti.
5. `pulse/`: timer `$.clock.every` e `Raster`.

## Esito delle verifiche (2026-10-10, build 2.1.296)

| Cartella | validate | test | tsc |
| --- | --- | --- | --- |
| 00-scheletro-minimo | passed | 3 pass | exit 0 |
| turn-band | passed | 1 pass | exit 0 |
| notes | passed | 2 pass | exit 0 |
| tool-count | passed | 1 pass | exit 0 |
| pulse | passed | 1 pass | exit 0 |

Nessun esempio e' stato caricato in una sessione interattiva.

## Struttura di ogni cartella

`.claude-plugin/plugin.json`, `hooks/hooks.json` (+ modulo), `tests/`, `types/index.d.ts` (contratto), `tsconfig.json`, `tsconfig.tests.json`, `README.md`.

## Rigenerare le definizioni dei tipi

Le cartelle non contengono `.claude-plugin/types/` (e' un file generato, non va versionato). Servono per `tsc`:

- Aprendo la cartella con `claude --plugin-dir C:\percorso\esempi\base\<nome>` in una sessione interattiva, che le genera; oppure
- copiando a mano il d.ts della skill plugin-authoring della build:

```
mkdir -p .claude-plugin/types/claude-code
cp <skill plugin-authoring>/types/claude-code.d.ts .claude-plugin/types/claude-code/index.d.ts
tsc -p tsconfig.tests.json
```

Verifica con `claude plugin validate .` e `claude plugin test .` dalla cartella dell'esempio.
