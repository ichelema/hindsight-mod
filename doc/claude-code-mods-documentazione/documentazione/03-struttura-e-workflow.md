# Struttura e workflow di sviluppo

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Un plugin con mod contiene `.claude-plugin/plugin.json`, `hooks/hooks.json` e un ES module che esporta `register(on, options)`. In hooks.json, `modules` contiene un solo percorso relativo al file, per esempio `./register.tsx`. `options` riceve i valori userConfig risolti.

```bash
claude --version
claude plugin validate ./mia-mod --strict --json
claude --plugin-dir ./mia-mod
```

Dentro la sessione controllare `/plugin`, usare `/plugin-types` quando disponibile, e `/reload-plugins` per aggiornare plugin installati. Non aggiungere Node, bundler o build step per necessità inesistenti: il runtime carica direttamente i moduli supportati.

Gli import sono statici e relativi all’interno del plugin, oltre a `claude-code`. Le API vanno scritte come `$.namespace.method(...)`, senza alias, destructuring o proprietà calcolate. Gli event name in `on` sono string literals. Non passare `$` a helper importati: tenere gli adapter che ricevono `$` al top level del medesimo file e i moduli di dominio puri.

Per sviluppo assistito esiste `/plugin-authoring`. Le mod create nella directory di sessione `~/.claude/dev-mods/<session-id>/` non sono una distribuzione permanente: copiarle fuori e preparare il marketplace.

## Fonti

- [S14](https://code.claude.com/docs/en/plugins/mods/create.md)
- [S31](https://code.claude.com/docs/en/plugins/cli-reference.md)
