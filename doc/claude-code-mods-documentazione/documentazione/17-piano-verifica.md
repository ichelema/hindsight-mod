# Piano di verifica prima dello sviluppo e della release

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Proposta di validation per la futura mod.

## Baseline riproducibile

Registrare CLI version, OS, surface, provider, tier, plugin manifest hash e dependency versions. Rigenerare tipi locali. Eseguire validate strict/json e leggere calls, env e state inventory. Salvare l’output come evidenza, senza segreti.

## Domain tests

Reducer idempotente, transizioni lecite, limiti buffer, migrazione schema, normalizzazione, stale generation e interleaving. Separare dati incomplete/unknown da empty/success. Nessun test deve confermare solo la stessa regex duplicata nell’asserzione.

## Engine tests

Registrare stub prima delle calls; emettere session.start quando necessario; negare un’API con `{ deny }`; esercitare streaming e leggere il generator fino al return. Verificare che next sia chiamato esattamente quanto richiesto e che failure post-next non ripeta side effect.

## UI tests

Pane e AbovePrompt, terminal/desktop, dimensioni ridotte, focus e hotkeys, input, close, callback stale, clear/resume/branch, reload, tree invalidato, source failure. Separare mount tests dal paint reale.

## Live tests

Repository sacrificabile con file noti; comandi read-only prima di side effect. Provider scelto esplicitamente, budget contenuto. Ripetere su OS richiesti. Non eseguire merger, send, credential setup o subprocess distruttivi come parte di uno smoke test generico.

## Release

Pin commit e dependency, note di compatibilità e breaking change, license/notice, checklist di uninstall e rollback. Evals per workflow agentico dove presenti sono distinte dai test della mod: misurano qualità/costo, non provano l’invariante di un guard.

## Fonti

- [S09](https://code.claude.com/docs/en/plugin-evals.md)
