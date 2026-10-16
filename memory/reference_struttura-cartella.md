---
name: struttura-cartella
description: cosa contiene ogni file e cartella di D:/Sviluppo/Progetti/hindsight-mod (spec, doc, doc/api, trinity-memory, CLAUDE_FABLE.md)
metadata:
  type: reference
---

# Struttura della cartella

| Percorso | Contenuto |
|---|---|
| `CLAUDE.md` | 4 righe: scopo della cartella e import di `memory/MEMORY.md` |
| `CLAUDE_FABLE.md` | comportamento di Fable (copia di `E:\AI\Claude\Trinity\CLAUDE_FABLE.md`), iniettato dall'hook `inject-model-behavior.sh` di Trinity solo con Fable |
| `memory/` | base di conoscenza indicizzata: `MEMORY.md` è l'indice (una riga per memoria), ogni file è una memoria con frontmatter |
| `Piano di migrazione memoria Hindsight da hook Python a mod TypeScript.md` | **piano esecutivo** della migrazione: dove vive cosa, transizione per milestone M1-M6, golden test, shadow, cutover per evento, workflow e tracciamento. Revisione 2 del 2026-10-09 |
| `APPUNTI.md` | appunti liberi dell'utente (oggi vuoto) |
| `spec/00-macro.md` | **macro spec** della mod: contesto, milestone M1-M6, aree, convenzioni delle user story, decisioni globali G1-G2. In italiano. |
| `spec/<area>/us-NN-<slug>.md` | **user story** (micro spec) per area: `fondamenta`, `retain`, `recall`, `diagnostica`, `server`, `ops-tools`, `ritiro-python`. In italiano. |
| `spec/retain/us-01-domanda-consenso.md` | user story del **consenso del retain** (domanda Sì/No fuori contesto). Decisioni D1-D3 (D3 promossa a G1). |
| `spec/spec.md` | spec di **ICH-171** = milestone M1 (retain gate su Haiku via bridge). Copia identica del documento Linear. In inglese. |
| `doc/` | documentazione esterna (PDF sull'architettura dei function hooks). |
| `doc/api/` | contratto OpenAPI di Hindsight, tipi TypeScript generati (`hindsight-api-0.10.3.d.ts`), mappa degli endpoint usati. Vedi `doc/api/endpoints.md`. |
| `trinity-memory/` | **codice della mod** (G2), da creare in M1: plugin, handler, `src/`, test, fixture golden, `PORTING.md`. Caricata da `~/.claude/mods/trinity-memory` tramite junction. |
