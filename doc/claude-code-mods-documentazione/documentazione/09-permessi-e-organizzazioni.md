# Permessi e organizzazioni

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Una mod può leggere sessione e segreti, usare rete/processi e incidere sui permission verdict. Il sandbox del Bash tool non costituisce isolamento della mod. Non può ridisegnare il permission prompt.

Per managed settings esistono prependPlugins/appendPlugins e il built-in sec-default. Il guard protegge impostazioni, contenuti e policy gestiti dall’organizzazione; un’elencazione esplicita di prependPlugins va valutata perché determina dove siede il guard.

`allowManagedModsOnly` è un’opzione del guard in `pluginConfigs["cc-plugin-sec-default@builtin"].options`, da impostare in managed settings. Non basta chiamare una mod con il nome di una mod aziendale: conta la provenienza/tier.

Un’altra opzione, allowModsToOverrideDenyRules, riguarda l’override dei deny. disableAllHooks, allowManagedHooksOnly e safe/bare hanno ambiti differenti: non applicare una scorciatoia “tutto è disabilitato” ai built-in.

Una policy mod può rifiutare plugin.register dopo aver esaminato e.uses, o intercettare le operation API. Review statica e policy non certificano l’assenza di bug. Per blocchi forti usare anche controlli della piattaforma o del servizio esterno.

Indicazione progettuale: separare chiaramente guard obbligatori, suggerimenti e override umani, registrando quale classe di decisione è stata presa.

## Fonti

- [S26](https://code.claude.com/docs/en/plugins/mods/admin.md)
- [S05](https://code.claude.com/docs/en/plugins/security.md)
