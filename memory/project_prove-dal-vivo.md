---
name: prove-dal-vivo
description: prove dal vivo della mod ancora da fare, per area e per issue, con cosa osservare; la ricetta per avviare la mod sta in reference_verifica-dal-vivo.md
metadata:
  type: project
---

# Prove dal vivo da fare

Comportamenti della mod provati solo nei test, o comportamenti di Claude Code non ancora visti.
Ricetta per avviare la mod: `reference_verifica-dal-vivo.md` (`.claude/skills/verify/`). Prove dal
vivo solo sulla VPS o sulla macchina Linux locale, mai sul PC Windows. Quando una prova è fatta,
scrivi l'esito nel file giusto (`reference_api-mod-verificate.md` per Claude Code,
`project_architettura-mod.md` per la mod) e togli la riga da qui.

| Area o issue | Cosa provare |
|---|---|
| `/config` | il reload di `/config` che rilancia `classic.SessionStart` (blocco due volte?); il campo `type: number` |
| Bank (ADR 0029) | il parser URL di `$.http.fetch` con `.` e `..` (non provato) |
| Failcheck, prima di ICH-244 | l'origine dei prompt scritti in Claude Code Desktop (`composer`?). La fa l'utente: un prompt nel composer di Desktop con la mod caricata, `failcheck_mode` a `shadow` (il default è `off`) e il log di debug acceso (il default); un evento `failcheck` nel log vuol dire `composer` |
| ICH-240 | i percorsi cambiati dalla review, dopo il merge: `session.end` per id, nascita tardiva, riallineamento del log |
| ICH-241 | il reload e `claude --resume` con lo stesso id |
| ICH-543 | un `/clear` con un gestore fermo oltre 1,5 s: la chiusura rimandata usa il `$` di `session.end` già tornato (spec §9); se Claude Code lo rifiuta, valutare il `$` di un evento dopo |
| ICH-571 | l'attesa di `seal()` limitata dalla scadenza (fix della review `8176c9a`, provata solo nei test; la scadenza sulle `delete` è provata dal vivo) |
| ICH-570 | reload e subito `/exit` con una `delete` che rifiuta: le chiamate `$` del log dopo la scadenza; con una `delete` che sfora di oltre 300 ms la riga può perdersi |
| ICH-573 | la mod corretta (dal vivo è provato solo `usage()`, con `spike/ich-573/`); `/resume` dentro la REPL; `--fork-session`: che inizio dà `usage()` a un id nato da un fork? |
| ICH-587 | la scheda rifiutata alla nascita (store vicino ai 4 MiB, riempito prima dell'avvio con `--session-id`), poi un reload: nel log nessun secondo `session_start` |
