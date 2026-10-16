---
name: struttura-cartella
description: cosa contiene ogni file e cartella di questo repo (PLAYBOOK.md, spec, doc, doc/api, trinity-memory, CLAUDE_FABLE.md)
metadata:
  type: reference
---

# Struttura della cartella

| Percorso | Contenuto |
|---|---|
| `PLAYBOOK.md` | **piano unico** del progetto: decisioni, fasi M0–M6, ciclo per issue, test, rilascio, allegati con i fatti verificati |
| `CLAUDE.md` | scopo della cartella, rimando a `PLAYBOOK.md` e import di `memory/MEMORY.md` |
| `CLAUDE_FABLE.md` | comportamento di Fable (copia di `CLAUDE_FABLE.md` di Trinity), iniettato dall'hook `inject-model-behavior.sh` di Trinity solo con Fable |
| `memory/` | base di conoscenza indicizzata: `MEMORY.md` è l'indice (una riga per memoria), ogni file è una memoria con frontmatter |
| `spec/00-macro.md` | **macro spec**: contesto, obiettivo, aree, convenzioni delle user story, decisioni globali G1-G2. Milestone e decisioni complete in `PLAYBOOK.md` |
| `spec/<area>/us-NN-<slug>.md` | **user story** (micro spec) per area: `fondamenta`, `retain`, `recall`, `diagnostica`, `server`, `ops-tools`, `ritiro-python`. In italiano |
| `spec/retain/us-01-domanda-consenso.md` | user story del **consenso del retain** (domanda Sì/No fuori contesto). D1 valida, D2 superata dall'opzione B, D3 promossa a G1 |
| `spec/spec.md` | spec di **ICH-171** (retain gate su Haiku via bridge), **cancellata** il 2026-10-16: resta come storico e per il testo dell'addendum del gate (§5.2). In inglese |
| `doc/` | documentazione esterna: PDF sull'architettura dei function hooks; `doc/claude-mod/` e `doc/claude-code-mods-documentazione/` sono basi di conoscenza sulle mod, fuori da git (`.gitignore`): si copiano a mano, sulla VPS ci sono dal 2026-10-16 |
| `doc/api/` | contratto OpenAPI di Hindsight, tipi TypeScript generati (`hindsight-api-<versione>.d.ts`), mappa degli endpoint usati. Vedi `doc/api/endpoints.md` |
| `docs/adr/`, `docs/agents/` | da creare: ADR (ICH-192) e config delle skill di Matt per Linear (ICH-189) |
| `trinity-memory/` | **codice della mod** (G2), da creare in M2; struttura in `PLAYBOOK.md` §7 |
