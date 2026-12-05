# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-05 · Sessione: interattiva-20261205-ich-501 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. Porta all'utente i tre finding di ICH-501 (`doc/prova-ich501.md`, «Finding»), uno per dialogo: per ognuno, issue
   nuova o limite accettato. F1 cambia un comportamento della mod: con un fix serve un'ADR se si scosta dal legacy.
3. Issue libere, con le decisioni già prese il 2026-12-05 (`memory/project_decisioni-prese.md`): **ICH-633** (ADR:
   `redact` dove il context nasce, più il log di `retain_consent`); **ICH-599** (ADR: chiavi di S3 da destra a
   sinistra); **ICH-653** (domande perse con uno store che rifiuta); **ICH-654** (spike su `ifVersion`); **ICH-652**
   (solo test, bassa). L'utente avvia `/trinity:workflow:1_create-worktree master ICH-NNN`.
4. Prova dal vivo di ICH-264 e ICH-650: la catena di `session.end` con lo store vero e alcune domande aperte, sotto
   1,5 s. Non blocca le issue del punto 3, salvo ICH-653. Ricetta con le domande e il proxy:
   `memory/reference_verifica-dal-vivo.md` (ultima voce).
5. Altre prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-257 … ICH-263; ICH-253 … ICH-256 restano sul
   PC). Una prova contro il server vero chiede ogni volta il consenso dell'utente.
6. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, blocca ICH-502), ICH-499 e ICH-500. ICH-508 (live sui
   bank di produzione) non è più bloccata da ICH-501.
7. Ticket liberi fuori dalla VPS: ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545, ICH-546, ICH-547 (basso).
8. Review: leggi `memory/feedback_insidie-ambiente.md` («Clean room e subagenti», `litellm-bridge:reviewer`,
   «Blast Radius») prima di lanciare reviewer o implementer.
9. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **Finding di ICH-501:** F1 (MEDIUM, la mod ritira una memoria cambiata dopo la domanda senza rileggerla), F2 (a
  200×50 il pannello mostra solo tre righe; Ctrl+X Tab non dà il focus), F3 (LOW, la riga di ripristino nomina
  `invalidate_memory`, che non ha un parametro per il bank). Issue o limite?
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
