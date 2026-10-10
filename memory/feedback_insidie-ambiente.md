---
name: insidie-ambiente
description: Blast Radius su rm -f, D:/E: stesso disco, python mise + PYTHONUTF8, tsc via bunx, openapi-typescript, Linear
metadata:
  type: feedback
---

# Insidie dell'ambiente

- **Blast Radius** (mod in `~/.claude/mods/blast-radius`) trattiene i comandi con `rm -f` e li
  annulla dopo 5 minuti senza risposta. Evita le cancellazioni nei comandi composti, o chiedi
  prima all'utente.
- `D:\msys64\…` e `E:\msys64\…` sono la stessa cartella: Python può stampare `D:`.
- Python: `/e/msys64/home/Sphynx/.local/share/mise/shims/python`, con `PYTHONUTF8=1`.
- TypeScript: `bunx -p typescript@5 tsc --noEmit --strict <file>` (non `npx`).
- Tipi OpenAPI: `bunx openapi-typescript@7 … --default-non-nullable false` (vedi `doc/api/endpoints.md`).
- Linear: usa la skill `trinity:linear` (`/trinity:linear`), caricata in ogni progetto dal plugin
  Trinity: `SKILL.md` + `references/` (auth, query comuni, mutazioni, workflow git/PR). Script
  `E:\AI\Claude\Trinity\skills\linear\scripts\linear.py` (team `ICH`, progetto `Trinity`).
  Ciclo di una issue nei command `commands/workflow/0_create-issue.md`, `2_work-issue.md`,
  `4_review-fix-loop.md`. I documenti Linear si collegano a una issue con `documentCreate` +
  `issueId`. Issue e spec Linear in inglese.
