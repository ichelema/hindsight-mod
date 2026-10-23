# US retain-01 — Domanda di consenso del retain fuori dal contesto

Milestone: M4 (UI del consenso; la logica del retain è in M3, `PLAYBOOK.md` §6) · Area: retain · Stato: in discussione · Issue: —

Documento di lavoro. Qui raccogliamo le decisioni e le specifiche approvate.
Alla fine Claude legge questo file e prepara il piano di implementazione.
Contesto generale, milestone e decisioni globali: `../00-macro.md`.

## Contesto

### Come funziona oggi il consenso

Il retain gate di Hindsight (plugin Trinity) valuta ogni turno al prompt
successivo, in un processo detached (`hooks/hindsight/hindsight-retain-worker.py`).
Quando l'esito è `uncertain`, oppure quando il context manca (ICH-73), il gate:

1. salva la POST pronta in un file pending (TTL 900 s, `RETAIN_PENDING_TTL`);
2. invia a Claude un'istruzione in `additionalContext`: "rispondi al prompt,
   poi chiedi all'utente «Vuoi che salvi questa memoria? …»";
3. mostra la stessa domanda all'utente in `systemMessage`.

Al prompt successivo, `handle_retain_consent` legge la risposta dell'utente:

- `sì` → esegue la POST e inietta una conferma in `additionalContext`;
- `no` → scarta il pending;
- `context: …` / `sì, context: …` → salva con quel context;
- qualsiasi altro prompt → `new_prompt`, scarta il pending.

Con il context mancante, Claude propone una `<PROPOSTA>` di context nella
domanda. Il worker la recupera dal transcript con una regex.

### Il problema: rumore nella sessione

Questi elementi entrano nel contesto del modello:

| Elemento | Canale |
|---|---|
| Istruzione del gate (con la preview della memoria) | `additionalContext` |
| Domanda in fondo alla risposta di Claude | messaggio dell'assistente |
| Risposta «sì» / «no» dell'utente | prompt utente |
| Conferma «memoria salvata» | `additionalContext` |

Solo `systemMessage` resta fuori dal contesto del modello.

Altri limiti del flusso attuale:

- la risposta costa un prompt intero;
- un prompt diverso da sì/no scarta la memoria (`new_prompt`);
- se tra due prompt passano più di 900 s, la memoria si perde;
- `additionalContext` è consultivo: Claude a volte omette la domanda
  (esiste il fallback `_question_was_asked`);
- il worker contiene logica solo per questo canale: `asks_consent`, parsing
  del «sì», regex della `<PROPOSTA>`, salto del consenso con outbox in ritardo.

### Cosa offrono le mod di Claude Code

Le mod vivono in `~/.claude/mods/` (TypeScript, tipi in
`.claude-plugin/types/claude-code/index.d.ts`). L'interfaccia della mod non
entra nel transcript né nel modello. Componenti e API rilevanti:

| API / componente | Comportamento |
|---|---|
| `Spinner` | visibile solo mentre un turno è attivo |
| `AbovePrompt` | fascia sopra il prompt, visibile sempre; flag `isWorking` |
| `$.ui.ask` | dialog AskUserQuestion nativo, modale; fallisce in `-p` |
| `$.ui.toast` | avviso a tempo; non tocca transcript e modello |
| `$.ui.status` | riga fissa sotto il prompt |
| `$.process.run` | esegue un processo (es. il worker Python) |

## Cosa vogliamo fare

Creare una mod che mostra la domanda di consenso del retain con due pulsanti
(Sì / No), fuori dal contesto della sessione.

Obiettivi:

1. Nessun elemento del consenso entra nel contesto del modello.
2. La risposta è un clic, non un prompt.
3. La domanda resta aperta: un prompt nuovo non scarta la memoria.
4. Il worker perde la logica che serve solo al canale attuale.

Punti aperti da decidere:

- D2 è superata dall'opzione B (2026-10-16): la mod non legge i file del worker;
- chi propone il context quando manca (gate, campo `Input` nel pannello);
- comportamento senza mod attiva.

Punti chiusi il 2026-10-21 (D4): nei run `-p` e nei subagenti il consenso salta
senza salvare; scadenza della domanda aperta. Il 2026-10-23 le ADR 0006, 0007 e
0008 di ICH-192 hanno fissato consenso, durata, pannello, fascia e tasti.

## Decisioni

### D1 — La domanda appare nella fascia `AbovePrompt` con i pulsanti Sì / No

- **Stato:** dal 2026-10-21 la fascia è il ripiego; la domanda principale sta nel
  pannello laterale (D4). Dal 2026-10-23 la fascia vale solo per salvataggio e
  ritiro, sotto la soglia del pannello: 144 colonne, 110 dopo la prima apertura
  della persona (ADR 0008). La domanda del recall va sempre nel pannello (ADR 0007).
- **Decisione:** la mod disegna la domanda di consenso nella fascia
  `AbovePrompt` (sopra il prompt), con due pulsanti: **Sì** e **No**.
- **Motivo:** la fascia è visibile sia durante il turno sia a turno finito
  (flag `isWorking`). Il gate spesso finisce dopo la fine del turno: lo
  `Spinner` a quel punto non esiste più e la domanda andrebbe persa.
- **Alternative scartate:**
  - `Spinner`: visibile solo mentre il turno è attivo;
  - `$.ui.ask`: dialog modale, blocca l'input e fallisce nei run `-p`.
- **Vincolo noto:** le mod `blast-radius` e `replay` disegnano già nella
  fascia `AbovePrompt`. La nuova mod deve chiamare `next(e)` e affiancare il
  proprio contenuto, senza sostituire quello delle altre mod.

### D2 — La mod scopre il pending leggendo i file del worker

- **Stato:** superata il 2026-10-16 dall'opzione B (`PLAYBOOK.md` §1): la mod ha
  il proprio stato e non legge i file del worker. Resta qui come storico.
- **Decisione:** la mod non riceve messaggi dal worker. La mod legge i file
  che il worker scrive già:
  - il pending del retain: `cache_dir()/hs-retain-pending/` (un file per
    session + cwd, scritto da `save_retain_pending` in
    `lib/hindsight_retain_gate.py`);
  - l'outbox del gate differito: `<queue_dir>/<session_id>.out.json`.
- **Quando la mod legge:**
  1. all'evento `prompt.submit`;
  2. all'evento `turn.complete` (fine del turno);
  3. con un controllo a tempo leggero (`$.clock.every`, circa 2 s) **solo
     mentre il gate è in corso**. Il controllo si ferma quando il pending
     appare o quando il gate finisce senza pending.
- **Motivo:** il gate gira in un processo detached e spesso finisce dopo la
  fine del turno. Senza il controllo a tempo, la domanda appare solo al
  prompt successivo. Un polling continuo, sempre attivo, è inutile.
- **Da definire nelle specifiche:** come la mod capisce che il gate è in
  corso (es. entry di coda della sessione presente e outbox assente).

### D3 — Il codice Python sparisce: tutta la logica va nella mod TypeScript

- **Decisione:** promossa a decisione globale **G1** (`00-macro.md` §6).
  Qui resta solo la conseguenza per questa user story.
- **Conseguenza per il consenso:** al «Sì» la mod esegue la POST a Hindsight
  direttamente in TypeScript. Nessun nuovo flag sul worker Python, nessun
  `$.process.run`.
- **Logica da portare in TypeScript per il consenso** (oggi in
  `handle_retain_consent`, `lib/hindsight_retain_gate.py`):
  - scelta del context;
  - POST del retain al bank;
  - ripristino della memoria in attesa se la POST fallisce;
  - log di debug.
- **Alternativa scartata:** la mod chiama il worker Python con un flag
  `--consent yes|no <session_id>`. Motivo: il worker Python sparisce.

### D4 — Pannello laterale, casi configurabili e durata della domanda (2026-10-21, ICH-190)

- **Canale:** il consenso passa sempre dai bottoni Sì / No, mai dalla chat, in
  tutti i casi: salvataggio, ritiro di una memoria smentita, memorie medium del
  recall. Senza interfaccia (`claude -p`, subagenti) la domanda salta e la mod
  non salva niente.
- **Interfaccia:** pannello laterale con il contenuto (memorie da usare, salvare
  o ritirare) e sotto i bottoni Sì / No. Per salvataggio e ritiro, sotto la
  soglia del pannello (144 colonne, 110 dopo la prima apertura; ADR 0008) la mod
  usa la fascia di D1, con l'inizio della memoria, Sì / No e «Apri il pannello».
  La domanda del recall apre il pannello mentre parte il prompt, quindi compare a
  ogni larghezza e non usa mai la fascia (ADR 0007).
- **Casi:** un config per tipo di memoria, con i default di oggi:
  `recall.high` `use` (oppure `ask`); `recall.medium` `ask` (oppure `use`,
  `drop`); `retain.sure` `save` (oppure `ask`); `retain.uncertain` `ask`
  (oppure `drop`; incerto = gate incerto o context mancante);
  `invalidate.contradicted` `ask` (oppure `keep`). Mancano apposta: salvare un
  incerto senza chiedere e ritirare senza chiedere.
- **Durata:** la domanda del recall trattiene il prompt fino al clic, al massimo
  60 s (2026-10-23, ADR 0007; prima «fino al prompt dopo»). Le domande di
  salvataggio e ritiro restano aperte finché l'utente risponde, in fila. A fine
  sessione le domande senza risposta si scartano, con avvisi: riga di stato,
  pannello su `/exit` (provato nello spike ICH-191), avviso alla sessione dopo
  per le chiusure che la mod non vede. Niente TTL di 900 s.
- **Cambio di logica:** domanda aperta, niente TTL e attesa del recall stanno
  nell'ADR 0007 (INTENTIONAL CHANGE in `doc/inventario-legacy.md`). Soglie del
  pannello, fascia e tasti `s` / `n`: ADR 0008.

## Specifiche approvate

_(vuoto)_
