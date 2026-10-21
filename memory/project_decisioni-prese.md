---
name: decisioni-prese
description: decisioni del 2026-10-16 (opzione B, passaggio una funzione alla volta, ICH-171 cancellata, clean room, G1 sul percorso hook, tunnel e shim fuori, baseline pilota, legacy congelato, loop autonomo sulla VPS), del 2026-10-21 (nome della mod hindsight-mod) e quelle precedenti (priorità, lingua, G2, gate su Haiku come proposta da ADR)
metadata:
  type: project
---

# Decisioni prese

Elenco completo e motivazioni in `PLAYBOOK.md` §1; qui la sintesi per le sessioni.

## 2026-10-16 (con l'utente)

- **Opzione B:** la mod ha la stessa logica del Python (finestre, soglie, filtri, prompt del gate,
  payload verso Hindsight); i meccanismi sono nuovi (tempi, consenso con UI, stato, processi) e il
  codice si riscrive da zero. Ogni scostamento dalla logica richiede una ADR approvata.
- **Passaggio una funzione alla volta** con gli interruttori del legacy: knowledge page →
  failcheck → recall → retain; rollback = riaccendere l'interruttore.
- **ICH-171 cancellata:** il bridge via file teneva vivo il Python.
- **Clean room:** chi scrive il TypeScript non legge il Python (regola `deny`).
- **G1 solo sul percorso hook:** gli strumenti manuali restano come sono.
- **Tunnel SSH e shim MCP fuori dalla mod.**
- **Baseline in 1–2 progetti pilota** con `HINDSIGHT_RECORD=1` (ICH-186).
- **Legacy congelato:** il percorso hook non si semplifica; `Hindsight_semplificazione_plan.md`
  è sospeso e cancellato.
- **Piano unico:** `PLAYBOOK.md`; il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`).
- **Loop autonomo sulla VPS** (`LOOP.md` §1, deciso il 2026-10-17): utente `ichelema` con regole
  `deny`; ogni ora dalle 07 alle 14 ora italiana (l'utente lavora dalle 18 alle 7 e controlla alle
  15), chiusura a +40 min e timeout a +50; Opus 5.5 `xhigh` con Fable per review e analisi; niente
  Edit/Write su Trinity e niente retain in Hindsight; avvisi ntfy; partenza da ICH-184 e ICH-189,
  mai merge. Il divieto di `claude -p` più sotto vale per la mod, non per il loop.

## 2026-10-21 (con l'utente, ICH-190)

- **Nome della mod:** `hindsight-mod`, come il progetto (prima `trinity-memory`). I tool che la mod
  registra si chiamano `mcp__hindsight-mod__<nome>`. `spec/spec.md` (ICH-171, storico) tiene il nome
  vecchio.

## Precedenti

- **Modello del retain gate (proposta, 2026-10-09):** `claude-haiku-5-5`, effort `low`, prompt di
  produzione `GATE_PROMPT` **in inglese** + addendum alla regola 3 sul lavoro non concluso (testo
  esatto in `spec/spec.md` §5.2). Con l'opzione B è un cambiamento di logica: si decide nell'ADR
  di ICH-192, con la controprova sulle 200 finestre di `jev2`.
- **Priorità dell'utente:** una memoria sbagliata costa più di una memoria persa. A parità di
  condizioni vince la variante più precisa.
- **Lingua:** prompt dei modelli in inglese; issue e spec Linear, documenti di lavoro e risposte
  all'utente in italiano. Dal 2026-10-21 le issue sono in italiano: la lingua la decide il progetto
  Linear (skill `linear`), e senza la label `lang:en` vale l'italiano.
- **Niente API key Anthropic, niente `claude -p`, niente processi nuovi** per le chiamate ai
  modelli Anthropic: solo `$.model.complete` dentro la mod.
- **Progetto unico fuori da Trinity** (G2, 2026-10-10): il repo `ichelema/hindsight-mod` (percorsi
  in `CLAUDE.md`) contiene progettazione e codice della mod (`hindsight-mod/`). L'utente vuole progettarla e
  svilupparla come progetto a sé; più avanti deciderà se usarla dentro Trinity o dal
  marketplace. Il Python e il cutover in `hooks.json` restano PR su Trinity.
