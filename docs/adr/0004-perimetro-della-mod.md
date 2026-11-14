---
status: accepted
date: 2026-10-21
---

# Perimetro della mod: il Python sparisce, l'infrastruttura resta fuori

**Nella mod:**

- il percorso degli hook: mental model all'avvio, failcheck, recall, retain, consenso e ritiri;
- dopo il retain, uno alla volta (ADR 0002), gli strumenti manuali: `promote`, `reflect`,
  `dream`, mission, mental model e knowledge pages, export e import, la diagnostica di
  `hindsight-check.sh`, i benchmark come script sul core della mod (quali, nell'ADR 0021: il bench degli embedding resta
  accanto al server);
- i tool MCP al posto dello shim (`mcp/hindsight-mcp-shim.sh`), con nome
  `mcp__hindsight-mod__<nome>`.

**Fuori dalla mod:** il server Hindsight (con `mise.toml`), il backup notturno (`hs-db-dump.sh` e
il timer), il restore (`hs-db-restore.sh`) e il tunnel SSH (`hindsight-ensure-up.sh`).

Nessuna funzione della mod si appoggia al Python (G1): niente `$.process.run` verso il Python e
niente flag del worker. Per esempio, al «Sì» del consenso la POST a Hindsight la fa la mod. Fino
al loro passaggio gli strumenti di oggi restano in Trinity come sono, e le istruzioni con i nomi
`mcp__hindsight-mod__*` cambiano in Trinity solo allo stesso passaggio.

**Storia:** dal 2026-10-16 al 2026-10-21 G1 valeva solo per il percorso degli hook («G1 ridotto»)
e lo shim MCP restava fuori. L'utente ha allargato il perimetro in ICH-190.

**Perché:** alla fine il Python di Hindsight sparisce del tutto da Trinity. Server e backup girano
anche senza Claude Code, e il tunnel serve prima che la sessione parta.
