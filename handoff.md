# Handoff — hindsight-mod

Cosa fare nella prossima sessione. Si riscrive a ogni fine sessione con le regole di `CLAUDE.md`
(«Fine della sessione»).

Ultimo aggiornamento: 2026-12-05 · Sessione: interattiva-20261205-ich-264 · Milestone corrente: **M3 — Memory Engine**

## Prossimo passo

1. `git pull` su `master`. Il loop resta in pausa (`loop/STOP` dal 2026-11-17): l'utente lavora in
   modo interattivo. Il ciclo di una issue segue la tabella «Passi del ciclo di una issue» di `CLAUDE.md`.
2. ICH-264 è unita (PR #58) con quattro finding aperti: prima di un'altra issue sulla UI porta all'utente la
   decisione sul valore di `ui:lost:` (prima domanda qui sotto). Testo dei finding: `spec/ui/spec.md` §11, blocchi
   «Aperti dopo la terza review» e «Quarta review», e i commenti su ICH-264.
3. Prova dal vivo chiesta da ICH-264 e non fatta: la catena di `session.end` con lo store vero e alcune domande
   aperte, sotto 1,5 s. L'esito va in un commento sulla PR #58. Riga ICH-264 di `memory/project_prove-dal-vivo.md`.
4. Issue libere: **ICH-501** (salvataggi e ritiri su un bank usa-e-getta): l'utente avvia
   `/trinity:workflow:1_create-worktree master ICH-501`. **ICH-633** (ADR: il context del gate o della proposta va
   alla POST senza `redact`): porta le tre opzioni all'utente con `AskUserQuestion`.
5. Altre prove dal vivo aperte: `memory/project_prove-dal-vivo.md` (ICH-257 … ICH-263; ICH-253 … ICH-256 restano sul
   PC). Una prova contro il server vero chiede ogni volta il consenso dell'utente
   (`memory/reference_verifica-dal-vivo.md`).
6. Sulla VPS: **ICH-496** (benchmark del gate con Jev su `jev2`, blocca ICH-502), ICH-499 e ICH-500.
7. Ticket liberi fuori dalla VPS: ICH-599 (serve un'ADR), ICH-572, ICH-265, ICH-266, ICH-504; bug ICH-545,
   ICH-546, ICH-547 (basso).
8. Review: leggi `memory/feedback_insidie-ambiente.md` («Clean room e subagenti», le due voci su
   `litellm-bridge:reviewer`, «Blast Radius») prima di lanciare reviewer o implementer.
9. Quando l'utente finisce il lavoro interattivo: `loop-start`.

## In attesa dell'utente

- **`ui:lost:` non dice quali domande conta** (ICH-264, terza review #4 MEDIUM e quarta review #3 LOW): vuoi
  un'identità del conteggio nel valore (cambia la spec UI §14), `delete` con `ifVersion` di `$.store` (rivede
  l'ADR 0011, chiede una prova dal vivo, toglie anche il limite della decisione A1 di ICH-260), o accetti il limite?
- Vuoi una issue per gli altri due finding LOW di ICH-264: il rifiuto tardivo che non va nel log (chiede una
  modifica a `debug-log.ts`) e l'avviso ripetuto dopo un reload fra consegna e cancellazione?
- Confermi i limiti scritti nei commenti di ICH-264 come «non ancora confermati»? Il più importante: una morte
  nuova dello stesso id, con un numero uguale o più piccolo di un conteggio non raccolto, non ha un avviso suo.
- Vuoi i 5 test che la review di ICH-263 indica come mancanti (commento sulla PR #57)? Sono rimasti fuori da ICH-264.
- Va bene l'eccezione scritta nella spec della UI §15 con i fix di ICH-260 (prima pressione dopo un reload senza
  `ui_error`)?
- Vuoi una issue per il limite di ICH-259 sul `context` di `retain_consent`, o entra in ICH-633?
- Vuoi il test `jev_rejected` con una contraddizione, suggerito dalla terza review di ICH-259?
- Il catalogo delle chiavi è su Linear (ICH-631, M5): la valutazione si fa con la mod in uso.
