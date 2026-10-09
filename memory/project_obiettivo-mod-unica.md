---
name: obiettivo-mod-unica
description: portare hook Bash+Python di Hindsight in una sola mod TypeScript di Claude Code (trinity-memory): motivo e vincoli
metadata:
  type: project
---

# Obiettivo

Portare tutta la gestione della memoria Hindsight (oggi hook Bash + Python in
`E:\AI\Claude\Trinity\hooks\hindsight\`) in **una sola mod di Claude Code**, in TypeScript.
Motivo: la mod gira dentro il processo Claude Code, usa l'OAuth della sessione per i modelli,
disegna UI fuori dal contesto del modello e non dipende da processi esterni.
