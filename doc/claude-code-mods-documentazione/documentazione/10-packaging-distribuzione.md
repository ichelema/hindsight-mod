# Manifest, dependencies e distribuzione

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Il manifest sta in `.claude-plugin/plugin.json`. name è obbligatorio; per un progetto serio aggiungere version, description, author, repository e license. types punta al contratto PluginState/EngineInterface; userConfig definisce opzioni da validare. Usare i campi riconosciuti, non introdurre un ipotetico campo “mods”.

Dependencies sono plugin, non package npm. Il manifest accetta nomi e oggetti con name/version/marketplace. Un vincolo SemVer richiede tag del plugin risolvibili; le dependencies cross-marketplace devono rispettare allowlist e policy.

Il marketplace descrive plugin e sorgenti in `.claude-plugin/marketplace.json`. Una source locale è relativa al marketplace root. Non copiare alla cieca il marketplace ufficiale dopo aver spostato i file.

```bash
claude plugin marketplace add ./esempi/community
claude plugin install mission-control@claude-code-mods --scope user
```

I comandi sono per un’installazione deliberata dopo revisione; leggere prima il manifest e i prerequisiti. Per prova isolata usare --plugin-dir sulla singola mod. Per release incrementare version coerentemente e verificare update/load path, dependency closure e rollback del pacchetto.

L’archivio conserva due marketplace separati: identici nomi di mod ufficiali e community non vanno caricati insieme assumendo una composizione automatica.

## Fonti

- [S29](https://code.claude.com/docs/en/plugins/manifest-reference.md)
- [S08](https://code.claude.com/docs/en/plugins/dependencies.md)
- [S30](https://code.claude.com/docs/en/plugins/marketplace-reference.md)
- [S10](https://code.claude.com/docs/en/plugins/publish.md)
