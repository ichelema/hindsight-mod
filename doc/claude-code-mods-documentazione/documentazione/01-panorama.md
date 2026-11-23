# Che cosa sono le mod

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Le mod sono function hooks JavaScript/TypeScript eseguiti dentro Claude Code, distribuiti in un plugin. L’annuncio è del 1° ottobre 2026. Possono riscrivere eventi, aggiungere comandi, intervenire su tool call e comporre UI. Non sono sinonimi di skills o settings hooks.

| Componente | Ruolo progettuale |
|---|---|
| Mod | Logica deterministica, eventi e UI |
| Skill | Istruzioni e workflow per il modello |
| Settings hook | Automazione su lifecycle attraverso comando, HTTP o prompt |
| MCP server | Tool e integrazioni esterne |
| Plugin | Packaging e distribuzione dei componenti |

Nel CLI le mod sono abilitate di default da 2.1.287; la overview indica 2.1.286 per il Code tab di Desktop. Sono codice con i permessi dell’utente, non un sandbox. Le process API della mod non ereditano automaticamente il sandbox del Bash tool.

Per una mod complessa conviene usare la mod come control plane e mantenere skill, MCP e servizi specializzati come componenti complementari. È una raccomandazione architetturale di questo dossier.

I built-in vanno studiati separatamente dalle demo: essere pubblicato da Anthropic non implica supporto produttivo né una licenza permissiva.

## Fonti

- [S13](https://code.claude.com/docs/en/plugins/mods/overview.md)
- [S37](https://claude.com/resources/articles/claude-code-mods)
