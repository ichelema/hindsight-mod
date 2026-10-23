---
status: accepted
date: 2026-10-16
---

# Clean room: chi scrive il TypeScript non legge il Python

Chi scrive il codice della mod non legge il Python di `hooks/hindsight/` di Trinity. Lo impone una
regola `deny` di lettura, con i percorsi di ogni macchina (`PLAYBOOK.md` §5). Lo sviluppo parte da
spec, ADR e casi registrati: prompt, soglie, pattern e formati esatti stanno nelle spec di
ICH-193. Chi scrive ADR e spec può leggere il legacy.

**Perché:** evita di copiare i meccanismi insieme alla logica (ADR 0001) e obbliga le spec a
essere complete. La regola è un paletto, non una sandbox.
