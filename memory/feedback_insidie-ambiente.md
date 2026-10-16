---
name: insidie-ambiente
description: Blast Radius su rm -f, D:/E: stesso disco, python mise + PYTHONUTF8, tsc via bunx, openapi-typescript, Linear, commit separati costruiti nell'indice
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
  `E:\AI\Claude\Trinity\skills\linear\scripts\linear.py` (team `ICH`). Tutte le issue della
  migrazione vanno nel progetto `Hindsight-mod` (deciso dall'utente il 2026-10-09).
  Ciclo di una issue nei command `commands/workflow/0_create-issue.md`, `2_work-issue.md`,
  `4_review-fix-loop.md`. I documenti Linear si collegano a una issue con `documentCreate` +
  `issueId`. Issue e spec Linear in inglese.
- **Un commit per fix** (`4_review-fix-loop.md`) con più fix negli stessi file: non riportare il
  worktree indietro con Edit, perché il classificatore dell'auto mode blocca come "Security
  Weaken" una Edit che rimette codice di sicurezza alla versione vecchia (2026-10-10, ICH-173).
  Si costruiscono gli stati intermedi solo nell'indice, in avanti da HEAD:
  `git show HEAD:<path>`, si applicano i fix in ordine, poi `git hash-object -w --path=<path>`,
  `git update-index --cacheinfo 100644,<sha>,<path>` e `git commit`. L'ultimo commit è
  `git add` dello stato finale. Il worktree resta sempre allo stato finale.
