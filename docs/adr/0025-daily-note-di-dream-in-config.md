---
status: accepted
date: 2026-11-15
---

# Cartella delle daily note di dream in config

INTENTIONAL CHANGE.

**Oggi:** `/trinity:dream` confronta le memorie con le daily note di Obsidian. Il percorso
`e:/obsidian/sinapsi/🌅Daily/YYYY-MM/YYYY-MM-DD.md` è scritto nel testo del comando ed esiste solo sul PC Windows.
Sulla VPS il comando non trova le note.

**Con la mod** (`spec/comandi/spec.md` §7): la chiave `dream_daily_dir` (vuota di default, bloccata per i progetti) dà
la cartella delle daily note. Il prompt di `/hindsight-dream` usa la cartella della chiave. Con la chiave vuota, o con
la cartella assente, dream fa l'audit su memorie file, bank e stato reale, senza daily note, e il report lo dice
nell'intestazione. Sul PC la chiave vale `e:/obsidian/sinapsi/🌅Daily`, e il comportamento resta quello di oggi.

**Decisione dell'utente del 2026-11-15** (spec dei comandi, ICH-193). Scartati: il percorso del PC scritto nel prompt,
come oggi; dream fuori dalla mod, che avrebbe cambiato l'ADR 0004.

**Perché:** sul PC la logica non cambia, e sulla VPS dream diventa usabile.
