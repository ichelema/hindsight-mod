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
| `/config` | il reload di `/config` che rilancia `classic.SessionStart` (blocco due volte?) |
| Bank (ADR 0029) | il parser URL di `$.http.fetch` con `.` e `..` (non provato) |
| ICH-240 | i percorsi cambiati dalla review, dopo il merge: `session.end` per id, nascita tardiva, riallineamento del log |
| ICH-241 | il reload e `claude --resume` con lo stesso id |
| ICH-543 | un `/clear` con un gestore fermo oltre 1,5 s: la chiusura rimandata usa il `$` di `session.end` già tornato (spec §9); se Claude Code lo rifiuta, valutare il `$` di un evento dopo |
| ICH-571 | l'attesa di `seal()` limitata dalla scadenza (fix della review `8176c9a`, provata solo nei test; la scadenza sulle `delete` è provata dal vivo) |
| ICH-570 | reload e subito `/exit` con una `delete` che rifiuta: le chiamate `$` del log dopo la scadenza; con una `delete` che sfora di oltre 300 ms la riga può perdersi |
| ICH-573 | la mod corretta (dal vivo è provato solo `usage()`, con `spike/ich-573/`); `/resume` dentro la REPL; `--fork-session`: che inizio dà `usage()` a un id nato da un fork? |
| ICH-244 | fix della review provati solo nel kit: la riga della mod in fondo alla fascia (gestore di `AbovePromptList`, e il nome della riga dal vivo: `hindsight-mod` o `hindsight-mod@inline`?) con blast-radius in coda e un avviso più alto di `maxRows`; il tetto di 20.000 caratteri con «… altre N righe»; il nuovo disegno a `session.end` dopo `/clear` |
| ICH-247 | la chiamata vera ad Anthropic con `$.http.fetch` (risposta accettata dal controllo dello schema, `classifier_latency_ms`), con `recall_mode: shadow` e la chiave in `/config`; il campo `sensitive` di `anthropic_api_key` in `/config` (finisce nel secure storage, non nei settings?) |
| ICH-248 | il recall con due bank in `shadow` con la chiave Voyage vera in `/config`: le ricerche parallele, la risposta di Voyage accettata dal controllo di `data`, `merge` `voyage` e `per_bank_counts` nell'evento `recall`; il campo `sensitive` di `voyage_api_key`; i campi testo `recall_max_results_multibank` e `recall_min_rerank_score` svuotati da `/config`. Il reranker degradato in `live` lo prova ICH-249 |
| ICH-249 | il recall in `live` (`recall_mode: live`): il pannello `hindsight-recall` con le sole medium, collocato e con il focus, i tasti `s` e `n`; Esc durante l'attesa, che deve chiudere il pannello con origine `person` (risposta `no`); il reload della mod durante l'attesa, che deve far partire il prompt senza memorie (l'evento `recall` resta nel log); 60 s senza risposta; il blocco nel `context` con `yes` e con le high; il reranker degradato in `live` (`fc:rr:<id>` nello store); `sleep` nel `PATH` del PC (MSYS2), da provare dal PC solo con l'utente; su Desktop, `$.process.run` (CLI only nei tipi) e un `sleep` che esce con un errore danno subito `timeout`; una seconda domanda mentre la prima aspetta vale `no_ui` (provata solo a mano dalla review) |
| ICH-252 | il retain in `shadow` a fine turno: `retain_skip` (`throttling` ai turni 1 e 2, `turn_incomplete` con Esc) e `s:<id>:retain` nello store; righe di `$.session.messages()` con più blocchi di testo, con i blocchi `context` del recall e con il corpo di una skill; tempo di `$.session.messages()` con 4096 righe; i 16 campi nuovi in `/config` (`openai_api_key` e `typesafe_api_key` `sensitive`) |
| ICH-254 | un turno nuovo con un gate ancora in volo (gate sovrapposti). Il resto è provato il 2026-12-01 (`project_architettura-mod.md`, «Retain») |
| ICH-255 | `$.ui.log` chiamato dal lavoro staccato dopo il ritorno del gestore di `turn.complete`, in una sessione reale; un errore vero del gate (per esempio chiave OpenAI sbagliata → `http 401`) con `s:<id>:retain` che scende di uno e `gateErrorNotified` a vero; in `live` la riga dell'avviso del §14 una volta per sessione e nessuna riga nella sessione nuova se il gate fallisce dopo `/clear` (guardia `current === cur` nell'adapter di `$.ui.log`, provate nel kit). Jev vero e `$.store` dal lavoro staccato sono provati il 2026-12-01 |
| ICH-256 | branch e commit da `git` con `$.process.run` sul PC con MSYS2, solo dall'utente (la issue lo chiede, le regole del repo vietano la prova da qui). Il resto è provato il 2026-12-01 sulla VPS |
| ICH-257 | dopo ICH-260 (`available()` vero): la proposta del context con `openai_api_key` vera (OpenAI accetta `PROPOSE_SCHEMA` strict con il nome `retain_context_proposal`? la riga è nella lingua della conversazione?); la domanda `s:<id>:q:<uuid>` nello store con l'item pronto; `crypto.randomUUID()` nel modulo di hook; `/clear` con il gate in volo → `no_pending` e nessuna chiave orfana |
| ICH-258 | dopo ICH-260 (bottoni che chiamano `answerQuestion`): Sì con la POST vera sul bank della domanda e la riga `Hindsight: memoria salvata — …` con `$.ui.log`, fuori dal contesto; No senza righe; due pressioni rapide sullo stesso Sì → una sola POST; server spento → riga «NON riuscito», domanda di nuovo nel pannello e un altro Sì che riesce; testo del campo cambiato → «indicato da te»; `retain_consent` nel log con `wait_ms`; un Sì durante un reload della mod (due stati della stessa sessione, commento su ICH-260); se `$.store` mostra una chiave prima che la sua `set` risolva (Sì perso durante la scrittura della domanda) |
| ICH-259 | dopo ICH-260 (`available()` vero e bottoni collegati): una finestra che smentisce una memoria del bank → domanda `kind: invalidate` nello store, in fila dopo la domanda di salvataggio dello stesso turno; Sì con la PATCH vera `/memories/<id>` (`state: invalidated`) su un bank usa-e-getta, la riga `Hindsight: memoria ritirata — …` e il ripristino con `invalidate_memory` e `restore=true`; No senza richieste; ritiro parziale con il server che rifiuta la seconda PATCH → riga «NON riuscito», domanda di nuovo nel pannello con le sole memorie rimaste; memoria cambiata tra domanda e risposta; una PATCH che scade dopo 10 s con la richiesta ancora in volo (stato finale sul server). Oggi nella mod si vede solo `invalidate_skip` `no_ui` nel log (provato nel kit, non dal vivo) |
| ICH-253 | quante memorie torna il recall senza `limit` su un bank con molte memorie; la scadenza comune con un orologio vero. Recall senza `limit` e forma di `/memories/list` provati il 2026-12-01 (server 1.3.0) |
| ICH-587 | la scheda rifiutata alla nascita (store vicino ai 4 MiB, riempito prima dell'avvio con `--session-id`), poi un reload: nel log nessun secondo `session_start` |
