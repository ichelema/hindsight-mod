---
name: decisioni-prese
description: decisioni del 2026-10-16 (opzione B, passaggio una funzione alla volta, ICH-171 cancellata, clean room, G1 sul percorso hook, tunnel e shim fuori, baseline pilota, legacy congelato, loop autonomo sulla VPS), del 2026-10-21 (Gate A: nome hindsight-mod, matrice approvata, consenso nel pannello, config della mod, strumenti nella mod; solo VPS; baseline dai dati esistenti), del 2026-10-22 (registrazioni dei prompt reali in git, redatte) e quelle precedenti (priorità, lingua, G2, gate su Haiku come proposta da ADR)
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
- **G1 solo sul percorso hook:** gli strumenti manuali restano come sono. Cambiata il 2026-10-21 (sotto).
- **Tunnel SSH e shim MCP fuori dalla mod.** Cambiata il 2026-10-21: lo shim entra nella mod (sotto).
- **Baseline in 1–2 progetti pilota** con `HINDSIGHT_RECORD=1` (ICH-186). Cambiata il 2026-10-21:
  dati esistenti sulla VPS (sotto).
- **Legacy congelato:** il percorso hook non si semplifica; `Hindsight_semplificazione_plan.md`
  è sospeso e cancellato.
- **Piano unico:** `PLAYBOOK.md`; il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`).
- **Loop autonomo sulla VPS** (`LOOP.md` §1, deciso il 2026-10-17): utente `ichelema` con regole
  `deny`; ogni ora dalle 07 alle 14 ora italiana (l'utente lavora dalle 18 alle 7 e controlla alle
  15), chiusura a +40 min e timeout a +50; Opus 5.5 `xhigh` con Fable per review e analisi; niente
  Edit/Write su Trinity e niente retain in Hindsight; avvisi ntfy; partenza da ICH-184 e ICH-189,
  mai merge. Il divieto di `claude -p` più sotto vale per la mod, non per il loop.

## 2026-10-21 (con l'utente: ICH-190, poi ICH-186)

- **Nome della mod:** `hindsight-mod`, come il progetto (prima `trinity-memory`). I tool che la mod
  registra si chiamano `mcp__hindsight-mod__<nome>`. `spec/spec.md` (ICH-171, storico) tiene il nome
  vecchio.
- **Matrice approvata (Gate A):** `doc/inventario-legacy.md`, sezione «Matrice approvata»: la mod
  tiene la logica e cambia i meccanismi, riga per riga; 18 righe restano aperte (ADR e spec).
- **Consenso:** sempre bottoni Sì / No, mai chat, anche per ritiro e medium del recall; pannello
  laterale con il contenuto, fascia sotto le 144 colonne; casi in un config per tipo di memoria
  (default = oggi); domanda del recall fino al prompt dopo, salvataggio e ritiro aperti finché
  rispondi, scartati a fine sessione con avvisi; niente TTL di 900 s (ADR di ICH-192).
- **Config della mod:** `/config` più un file di override per progetto con il paletto di
  `PROJECT_BLOCKED_KEYS`; non legge il `hindsight.config.json` di Trinity né override dall'ambiente;
  default = valori effettivi di oggi.
- **Strumenti nella mod dopo il retain** (G1 allargata): comandi, mission, mental model, export e
  import, diagnostica, tool MCP al posto dello shim, benchmark. Restano fuori server, backup notturno,
  restore e tunnel. Le istruzioni con `mcp__hindsight-mod__*` cambiano in Trinity al passaggio dei
  tool, non prima: il tool non esiste ancora.
- **Solo VPS:** l'utente lavora solo sulla VPS e usa il PC solo in emergenza. Baseline, spike e
  misure si fanno sulla VPS, dove il server è locale; la latenza via tunnel dal PC (ICH-191,
  domanda 4) serve solo se il PC torna in uso.
- **Baseline dai dati esistenti** (ICH-186), senza progetti pilota né giorni di raccolta: log di
  debug dell'uso reale (dal 2026-08-10 al 2026-10-15), benchmark del gate del legacy sulle 200
  finestre di `jev2`, hook del recall rilanciato con `HINDSIGHT_RECORD=1` su domande gold e prompt
  reali. Nessuna config cambia e nessun bank riceve scritture. Metodo e vincoli nella issue.

## 2026-10-22 (con l'utente: ICH-186)

- **Registrazioni della baseline in git:** anche le 60 registrazioni dei prompt reali vanno in
  `fixtures/hs-golden/`, redatte con `fixtures/redact.py`, mentre la issue le teneva fuori da git.
  Così il confronto di M5 usa i casi reali dal repo e non dalla cache della VPS.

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
