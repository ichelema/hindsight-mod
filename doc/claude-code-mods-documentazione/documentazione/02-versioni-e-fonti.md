# Versioni, autorità e limiti della ricerca

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Nel checkout ufficiale acquisito il changelog arriva a **2.1.296**. Questo dato descrive il repository osservato, non certifica che ogni canale di distribuzione o Desktop sia già su quella build.

Il file pubblico `mods/types/claude-code.d.ts` riporta **2.1.277**. La reference online si presenta come riferimento per 2.1.290, ma include note su release successive. Le discrepanze vanno conservate, non risolte inventando compatibilità.

Per programmare, dare precedenza ai tipi generati dalla build locale. La guida corrente descrive `.claude-plugin/types/claude-code/index.d.ts`, tipi dei built-in tools, MCP e dependency contracts; il vecchio snapshot descrive `.claude/types`. Rigenerare e controllare il percorso effettivamente prodotto.

| Feature | Minimo documentato |
|---|---|
| `ui.fault`, agent status `idle`/`waiting` | 2.1.289 |
| `tool.check` agentId/ceiling; `prompt.mention`; serverToolUses | 2.1.290 |
| model prompt/system block arrays; re-entry error metadata | 2.1.292 |
| `tool.register` isDeferred; test helper mock.session | 2.1.293 |

Controllare questi minimi contro i tipi locali prima di adottarli. La ricerca copre le guide ufficiali individuate nell’indice, tre demo ufficiali, quattro built-in pubblici e 23 mod community. Non pretende di censire ogni repository esistente né prove runtime non effettuate.

## Fonti

- [S14](https://code.claude.com/docs/en/plugins/mods/create.md)
- [S15](https://code.claude.com/docs/en/plugins/mods/reference.md)
- [S19](https://code.claude.com/docs/en/plugins/mods/api.md)
- [S20](https://code.claude.com/docs/en/plugins/mods/test.md)
