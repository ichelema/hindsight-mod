---
name: server-hindsight
description: misure e stato del server Hindsight 1.2.1 sulla VPS del 2026-11-15 (durata del reflect, mission e mental model per bank, documenti, retain_params)
metadata:
  type: reference
---

# Server Hindsight 1.2.1 sulla VPS: misure e stato (2026-11-15)

- **Reflect** con `budget: high`, `max_tokens: 4096`, `tags: ["claude-code"]`, `tags_match: any` (i parametri di
  `/trinity:reflect`): sei richieste su `hindsight-mod` e `trinity-project`, da 31,3 a 39,4 s, tutte 200. Supera il tetto
  di 30 s di `$.http.fetch`: vale anche per il tool `reflect` della spec dei tool MCP (ICH-467).
- **Mission e mental model per bank:** `hindsight-mod`, `ratacharm`, `Remit_Mappa`, `notcursesruby` e `zj-radar` hanno
  mission proprie e mental model con knowledge page; `trinity-project` ha `user-profile`, `project-conventions`,
  `recurring-learnings` e cinque pagine; `zeshij`, `typingcode`, `my-bazar`, `charming` e `Smith` hanno le mission del
  core (1320, 628 e 675 caratteri) senza mental model; `Obsidian_Sinapsi` non ha mission. Nessuno script del tag le ha
  scritte.
- **Documenti:** 865 in tutto su 12 bank (`trinity-project` 705). La lista dei documenti porta `content_hash`,
  `retain_params` e `text_length`; su `hindsight-mod` `retain_params` ha solo `context`.
- `GET /mental-models` elenca anche le knowledge page (`is_page`); il contratto 1.2.1 ha `pages` e `pages/tree` accanto
  a `knowledge-base/*`. `/reflect` non ha un modo asincrono; `context` è deprecato.
- Sulla VPS non esistono `logs/promote-state.json` né `logs/dream/` di Trinity: promote e dream non sono mai partiti qui.
