# Spec — Retain della mod `hindsight-mod`

Milestone: M3 — Memory Engine · Area: retain · Stato: approvata (2026-10-26) · Issue: ICH-193, spec su Linear ICH-213 ·
ADR: 0001, 0002, 0003, 0005, 0006, 0007, 0008, 0009, 0010, 0011, 0012, 0013, 0014, 0015, 0018, 0019, 0020, 0031, 0032, 0034,
0036, 0037, 0038

Fonti: `PLAYBOOK.md` A.1–A.5, A.8, A.9; `spec/00-macro.md` §4; `spec/fondamenta/spec.md`;
`spec/knowledge-page-failcheck/spec.md` (§9, `recordRetainNotArrived`); `spec/recall/spec.md` (§13, trailer del blocco);
`doc/inventario-legacy.md` (W, G, LCK, lato retain di REC, chiavi `retain_*` e `consent_*`);
`doc/api/hindsight-api-1.3.1.d.ts` (`RetainRequest`, `MemoryItem`, `RecallRequest`, `ListMemoryUnitsResponse`,
`UpdateMemoryRequest`, `MemoryUnitResponse`); `docs/adr/0014` e `0015`; vettori di contratto in
`fixtures/retain/vettori-legacy.json`, generati dal tag con `fixtures/retain/estrai-vettori.py`; le 200 finestre di
`fixtures/jev2/windows.jsonl`; legacy al tag
`legacy-baseline` (Trinity `2e58aaf`): `hindsight-retain-worker.py`, `lib/hindsight_retain_gate.py`,
`lib/hindsight_secrets.py`, `lib/hindsight_recall_lib.py`, `lib/hindsight_multibank.py`, `lib/hindsight_recall_filter.py`,
`hindsight-recall.sh` (colla del lato retain); tipi di Claude Code 2.1.310; prova del 2026-10-25 con una mod usa-e-getta
su `turn.complete` e `$.session.messages()`.

Questa spec contiene i valori esatti che servono alla clean room (ADR 0003): chi sviluppa la mod non legge il Python e
lavora da qui e dai vettori. I testi lunghi (prompt del gate, schema, domande di Jev) stanno in `costanti` del file dei
vettori, uguali carattere per carattere a `spike/ich-194/testi.ts`.

## Problema

Ogni 3 prompt il legacy valuta gli ultimi turni della sessione e salva in Hindsight la conoscenza durevole (A.1–A.5).
Oggi il retain del legacy è spento (`retain_enabled: false` dal 2026-10-16), e quando era acceso aveva questi limiti:

- valutava un turno solo al prompt dopo, in un processo Python staccato con un outbox: la domanda di consenso arrivava in
  ritardo, e l'ultimo turno della sessione non si valutava mai;
- la domanda di consenso entrava nel contesto del modello quattro volte, costava un prompt, e ogni prompt diverso da
  sì/no scartava la memoria; dopo 900 s la domanda scadeva;
- quando il gate non dava il context, Claude doveva proporlo in chat e il worker lo ripescava dal transcript con una regex;
- prompt e risposte andavano in chiaro a OpenAI, a TypeSafe e a Hindsight;
- leggeva solo le ultime 200 righe del file del transcript: su 628 finestre reali di 4 turni, 163 (26%) perdevano turni;
- le chiavi di OpenAI e di TypeSafe venivano dalla shell.

## Soluzione

La mod porta il retain con la stessa logica: finestra di 4 turni ogni 3 prompt valutati, budget di 10.000 caratteri con
priorità all'ultimo prompt e all'ultima risposta, candidati con il completamento per documento, gate
`gpt-5.6-luna` con schema strict, Jev con soglia 0,49, contraddizioni, POST con il contenuto guidato e il `document_id`
stabile, ritiro con PATCH reversibile. Cambiano i meccanismi coperti dalle ADR:

- la mod non calcola gli esiti dei comandi: il contenuto non ha la sezione `## Command outcomes` (ADR 0031);
- il gate parte a fine turno, staccato, senza processi né outbox (ADR 0010); lo stato sta in `$.store` (ADR 0011);
- il consenso passa dai bottoni Sì / No, con i casi nel config (ADR 0006); le domande restano aperte finché la persona
  risponde, in fila, e si scartano a fine sessione (ADR 0007); pannello, fascia e tasti li porta la spec della UI
  (ADR 0008);
- prompt, risposte, percorsi e comandi notevoli passano dall'insieme stretto della redazione prima di uscire dalla
  macchina (ADR 0013);
- avvisi ed esiti compaiono come righe della conversazione fuori dal contesto; nessun dato del retain entra nel contesto
  (ADR 0006, 0009);
- quando il gate non dà il context, il modello propone una riga di dominio in un campo che la persona può cambiare prima
  di Sì (ADR 0020); la finestra usa tutte le righe della conversazione, senza il limite di 200 righe (ADR 0019);
- soglia di Jev 0,49 (ADR 0015); chiavi in `/config` (ADR 0005, 0014); gli ultimi turni della sessione si perdono come
  oggi (ADR 0012); dati fuori contratto come l'ADR 0018.

Il flag `retain_mode` della fondamenta decide `off`, `shadow` o `live`. In `shadow` la mod fa le stesse letture e le
stesse chiamate a OpenAI e TypeSafe e scrive nel log cosa farebbe, senza scrivere su Hindsight e senza domande.

## User story

1. Come utente, voglio che la mod valuti la conversazione ogni 3 prompt e salvi in Hindsight la conoscenza durevole, così le sessioni future la ritrovano.
2. Come utente, voglio che la valutazione parta a fine turno senza far aspettare me o il turno, così il lavoro non rallenta.
3. Come utente, voglio che ogni valutazione guardi gli ultimi 4 turni, con 1 turno in comune con la valutazione prima, così un ragionamento a cavallo non si perde.
4. Come utente, voglio che un turno interrotto o fermo su una chiamata a tool non conti, così entra intero nella valutazione dopo, come oggi.
5. Come utente, voglio che un turno senza contenuto utile non faccia avanzare il conto dei 3 prompt, come oggi.
6. Come utente, voglio che la finestra stia in 10.000 caratteri con l'ultimo prompt e l'ultima risposta sempre dentro, come oggi.
7. Tolta dall'ADR 0031: gli esiti dei comandi non entrano nella finestra.
8. Tolta dall'ADR 0031: la mod non legge l'output dei comandi.
9. Come utente, voglio che i miei prompt e le risposte di Claude, e con `retain_tool_calls` acceso anche i percorsi dei file e i comandi notevoli, passino dall'insieme stretto della redazione prima di OpenAI, TypeSafe e Hindsight (ADR 0013).
10. Come utente, voglio che il blocco del recall e la knowledge page non entrino nella finestra, così una memoria iniettata non torna come memoria nuova.
11. Come utente, voglio che il gate veda le memorie già salvate più vicine alla finestra, così una conoscenza già presente non si salva di nuovo.
12. Come utente, voglio che un documento citato tra i candidati si completi con i suoi altri fatti, così il gate giudica la copertura su tutto il documento.
13. Come utente, voglio che il gate decida `retain`, `skip` o `uncertain` con lo stesso prompt e lo stesso schema di oggi.
14. Come utente, voglio che Jev confermi ogni `retain` con la soglia 0,49, così si salvano meno memorie sbagliate (ADR 0015).
15. Come utente, voglio che un errore del gate o di Jev non salvi niente e che la finestra si rivaluti al turno dopo, come oggi.
16. Come utente, voglio un solo avviso per sessione quando il gate non funziona, così so che il retain è fermo senza essere disturbato a ogni turno.
17. Come utente, voglio che una memoria sicura con il context si salvi senza domande, come oggi.
18. Come utente, voglio che una memoria incerta, o senza context, mi venga chiesta con i bottoni Sì / No (ADR 0006).
19. Come utente, voglio che la domanda resti aperta finché rispondo, anche dopo altri prompt (ADR 0007).
20. Come utente, voglio che più domande stiano in fila, nell'ordine in cui la mod le ha create (ADR 0007).
21. Come utente, voglio che con Sì la mod salvi la memoria preparata dal gate, e che con No la scarti senza messaggi.
22. Come utente, voglio vedere il context di una memoria da salvare in un campo che posso cambiare prima di Sì, così il server riceve la cornice giusta (ADR 0020).
23. Come utente, voglio che senza context dal gate il modello proponga una riga di dominio, e che senza proposta valga la riga da repo e branch, come oggi.
24. Come utente, voglio che una POST fallita dopo il mio Sì lasci la domanda aperta, così riprovo con un altro Sì (ADR 0011).
25. Come utente, voglio che lo stesso Sì non valga mai per due domande.
26. Come utente, voglio una riga nella conversazione con l'esito del mio Sì (memoria salvata, ritirata o errore), fuori dal contesto del modello.
27. Come utente, voglio che la mod mi chieda se ritirare una memoria che la conversazione smentisce, con il motivo, e non la ritiri mai da sola.
28. Come utente, voglio che il ritiro sia reversibile e che l'esito dica come ripristinare la memoria.
29. Come utente, voglio che una domanda di ritiro vada in fila dopo la domanda di salvataggio dello stesso turno, senza rinvii.
30. Come utente, voglio scegliere nel config se salvare o chiedere le memorie sicure, se chiedere o scartare le incerte e se chiedere o tenere le smentite (ADR 0006).
31. Come utente, voglio che senza interfaccia (subagenti, `claude -p`, UI non ancora presente) la mod non salvi niente che richiede una domanda.
32. Come utente, voglio che una POST di un salvataggio senza domanda che non arriva al server compaia nell'avviso del failcheck, come oggi.
33. Come utente, voglio che la stessa finestra salvata due volte dia un solo documento sul server, grazie al `document_id` stabile.
34. Come utente, voglio che una memoria di un progetto porti i tag `claude-code` e `repo:<nome>` e i metadata di oggi, così il recall la filtra come oggi.
35. Come utente, voglio che nel bank core le observation usino solo il tag `claude-code`, come oggi.
36. Come utente, voglio inserire le chiavi di OpenAI e di TypeSafe in `/config`, così il retain funziona senza variabili d'ambiente.
37. Come utente, voglio che con `shadow` la mod scriva nel log cosa farebbe, così la confronto con il legacy.
38. Come utente, voglio che con `off` il retain non faccia niente: nessuna richiesta, nessuna scrittura, nessun log.
39. Come utente, voglio un evento di log per ogni passo (salto, gate, salvataggio, domanda, risposta, ritiro), con i campi di oggi, redatto e fuori dal contesto (ADR 0009, 0013).
40. Come utente, voglio che un errore della mod non rompa mai il turno né il prompt dopo.
41. Come utente, voglio che un valore senza senso nel config lasci il valore sotto e che una risposta fuori formato valga come un errore (ADR 0018).
42. Come area UI, voglio leggere le domande aperte della sessione in ordine e mandare la risposta della persona al retain, così disegno pannello e fascia senza conoscere la logica.
43. Come area failcheck, voglio che il retain chiami `recordRetainNotArrived` con il testo di oggi.
44. Come sviluppatore, voglio i moduli del retain nel core, senza `$`, così li provo con `bun test`.
45. Come sviluppatore, voglio i vettori generati dal legacy al tag, così so che finestra, candidati, richieste e corpo della POST sono uguali a oggi.
46. Come revisore, voglio che nessun test usi la rete, il server Hindsight, OpenAI, TypeSafe, lo store vero o il log vero.

## Decisioni di implementazione

### 1. Moduli

- Moduli nuovi nel core, sopra la fondamenta (config, bank, client Hindsight, redazione, log, stato): finestra,
  contatore, candidati, gate, Jev, decisione, item della POST, domande, risposte, ritiro. Nessun import di
  `claude-code`: i moduli ricevono le porte.
- Due client nuovi sopra `HttpPort`, con la chiave da `/config` e nessun'altra fonte:
  - **OpenAI:** POST `https://api.openai.com/v1/chat/completions`, chiave `openai_api_key` (ADR 0014), per il gate e
    per la proposta del context (ADR 0020);
  - **TypeSafe:** POST `https://api.typesafe.ai/v1/systemone`, chiave `typesafe_api_key`.
- `SessionPort` riceve un metodo `git()` che restituisce `{ branch, commit }` e non rifiuta mai. L'adapter lancia nella
  cartella della sessione `git branch --show-current` e `git rev-parse --short=12 HEAD` con `$.process.run`, timeout 5 s
  ciascuno; uscita senza testo, codice diverso da 0, rifiuto o timeout danno una stringa vuota. È la logica di `git_info`
  (W:143-186). `$.session.repo()` non ha branch né commit. Ogni comando vale da solo: in un repo senza commit il branch
  c'è e il commit no; senza `$.process` (solo CLI) tutti e due sono vuoti (ICH-256).
- `SessionPort` riceve anche `cwd()`, cioè `$.session.cwd()`: la cartella in cui gira la sessione, che dopo un `/cd` può
  non essere `root()`. Serve a `metadata.cwd` (§11); un `cwd()` che rifiuta toglie solo quel campo.
- Una porta nuova per l'interfaccia, `RetainUiPort`:
  - `available()`: vero se la UI delle domande c'è e la sessione è interattiva. La disegna la spec della UI (M4); fino ad
    allora l'adapter restituisce falso;
  - `changed()`: la mod lo chiama dopo ogni domanda aggiunta, tolta o rimessa, così la UI ridisegna;
  - `log(riga)`: una riga nella conversazione, fuori dal contesto. L'adapter usa `$.ui.log(riga)` (tipi 2.1.310: «not
    sent to the model»; le righe di `$.ui.log` non compaiono in `$.session.messages()`).
- Il modulo di hook aggiunge il gestore di `turn.complete` del retain (§3).
- Il core espone alla spec della UI due funzioni: `openQuestions(sessionId)` e `answerQuestion(sessionId, id, answer,
  context?)` (§12, §13).
- Il retain chiama `recordRetainNotArrived` del failcheck (spec «knowledge page e failcheck», §9).

### 2. Config

Chiavi del catalogo della fondamenta (§5), con le regole di validità che questa spec aggiunge:

| Chiave | Default | Validità aggiunta |
|---|---|---|
| `retain_mode` | `off` | — |
| `retain_bank`, `recall_banks`, `core_bank` | come la fondamenta | — |
| `retain_every_n_turns` | `3` | intero maggiore o uguale a 1 |
| `retain_overlap_turns` | `1` | intero maggiore o uguale a 0 |
| `retain_max_files` | `15` | intero maggiore o uguale a 1 |
| `retain_max_cmds` | `10` | intero maggiore o uguale a 1 |
| `retain_tool_calls` | `false` | — |
| `retain_window_max_chars` | `10000` | intero maggiore o uguale a 30 (ADR 0032) |
| `retain_gate_model` (`gpt-5.6-luna`), `retain_gate_timeout` (20) | come la fondamenta | — |
| `retain_jev_enabled` (`true`), `retain_jev_threshold` (0.49), `retain_jev_timeout` (5) | come la fondamenta | — |
| `openai_api_key`, `typesafe_api_key` | vuote, `sensitive`, bloccate per i progetti | — |
| `consent_retain_sure` | `save` | `save`, `ask` |
| `consent_retain_uncertain` | `ask` | `ask`, `drop` |
| `consent_invalidate_contradicted` | `ask` | `ask`, `keep` |

- Le regole aggiunte sono più strette del legacy solo per valori senza senso (ADR 0018). Il legacy li passava a `int()`
  con effetti casuali: `retain_every_n_turns` 0 o negativo valeva 1, un numero con decimali si troncava;
  `retain_overlap_turns: -5` dava una finestra vuota e nessun salvataggio; `retain_max_files: 0` toglieva il tetto (in
  Python `lista[-0:]` è la lista intera) e un negativo toglieva i primi file. Un valore non valido lascia il valore sotto,
  come vuole la fondamenta.
- Il campo nel manifest di ogni chiave lo aggiunge la issue che porta il retain.

### 3. Quando

- **Evento:** `turn.complete` del main loop (`agentId` assente), con `retain_mode` diverso da `off`, solo in una sessione
  interattiva (`$.session.surfaces()` non vuoto). Nei subagenti e in `claude -p` il retain non gira e la mod non scrive
  nello store (fondamenta §9, ADR 0006). Il legacy in `claude -p` non valutava mai: l'unico turno non aveva un prompt dopo.
- **Prima di `next(e)`**, il gestore fa la parte veloce, così la finestra è quella di questo turno anche se la persona
  manda subito un altro prompt:
  1. se `e.isAborted` è vero: evento `retain_skip` con `reason: turn_incomplete`, nient'altro;
  2. legge le righe con `$.session.messages()`;
  3. calcola la finestra (§4); se manca: evento `retain_skip` con il motivo, nient'altro;
  4. aggiorna il contatore (§6); se non tocca: evento `retain_skip` con `reason: throttling`, nient'altro.
- **Dopo `next(e)`**, staccati e senza `await` nel gestore: candidati, gate, Jev, decisione, POST, domande (§7–§12). Il
  turno non aspetta (ADR 0010). Regole del lavoro staccato:
  - gate sovrapposti ammessi: un turno nuovo non ferma un gate in volo (ADR 0010);
  - ogni errore, anche fuori dalle porte, finisce in un evento `retain_error` con `where`; nessuna promessa resta rifiutata
    senza gestione;
  - un reload della mod durante il lavoro staccato perde quella finestra: il contatore è già avanzato, come quando oggi il
    processo staccato moriva;
  - se la sessione si chiude (`/clear`, `session.end`) con il lavoro in volo, la POST di una memoria sicura parte lo
    stesso, come col legacy; gli eventi e le righe non vanno nella sessione chiusa, il marker di una POST fallita (§11)
    si scrive lo stesso, perché vale per tutti i progetti (decisione dell'utente su ICH-256). Con `/exit` il processo
    finisce e il lavoro si perde.
- **Errore nella parte veloce:** evento `retain_error` e `next(e)` senza cambiare l'evento. Il retain non blocca mai il
  turno.
- **Turni con `reason` `refusal` o `error`:** valgono le regole del §4, come oggi per i turni senza interruzione.

### 4. Finestra

Logica di `evaluate`, `summarize_window` e `build_content_chunk` (W:317-757, W:996-1015), applicata alle righe di
`$.session.messages()` al posto delle voci del file JSONL. Vettori: `finestra` (26 casi, con le righe in ingresso e
l'esito).

**Righe.** La prova del 2026-10-25 ha mostrato che a `turn.complete` le righe sono le voci user e assistant del
transcript, una per una, compresa l'ultima risposta, con `toolUses` (`tool_use_id`, `tool`, `input`) nelle righe
assistant e `toolResults` (`tool_use_id`, `text`, `isError`) nelle righe user; promemoria e allegati non ci sono. Il core
usa solo questi campi. Una riga con solo il pensiero ha `text` vuoto.

**Quante righe: decisione dell'utente del 2026-10-26 (D1), ADR 0019.** La mod usa tutte le righe che
`$.session.messages()` restituisce, cioè al massimo le ultime 4096, e il budget di `retain_window_max_chars` resta. La
finestra ha tutti i suoi turni quando il K-esimo turno umano (passo 6) sta in quelle righe: nella misura del 2026-10-25 una
finestra di 4 turni aveva al p99 1804 righe. Altrimenti la lista comincia a metà di un turno e la finestra parte dalla
prima riga, come oggi quando i turni non stavano nelle 200 righe del file (vettore `lista_troncata`). Il legacy leggeva le
ultime 200 righe del file, dove molte righe sono record tecnici: il 26% delle finestre perdeva turni. Scartate le ultime
200 righe di `$.session.messages()`, che ne taglierebbero ancora il 10%.

**Passi**, nell'ordine:

1. **Coda senza risposta:** senza righe `assistant` → `no_transcript`. Altrimenti la mod toglie le righe `user` dopo
   l'ultima riga `assistant` (`drop_unanswered_tail`).
2. **Turno incompleto** (`turn_incomplete`, su tutte le righe): l'ultima riga `assistant` ha `toolUses` non vuoto, oppure
   una riga dopo di lei ha il testo (senza spazi ai bordi) che comincia con `The user doesn't want to proceed` o con
   `[Request interrupted by user` → `turn_incomplete`. Il contatore non cambia.
3. **Testo di una riga:** `text` senza spazi ai bordi, poi `strip_memory_block`: la mod toglie ogni tratto che corrisponde
   all'espressione qui sotto (flag `s`, sostituzione con stringa vuota) e di nuovo gli spazi ai bordi.

   ```text
   <hindsight_memories>.*?</hindsight_memories>|## Hindsight (?:persistent memory|knowledge pages|recall debug|retain debug).*?Verify mutable facts against the repo\.
   ```

4. **Redazione (ADR 0013):** il testo di ogni riga `user` e `assistant` passa da `redact` (insieme stretto, fondamenta
   §11) subito dopo il passo 3, prima dei confini, del budget e dei tagli. Così un taglio non lascia mai in chiaro un pezzo
   di segreto, e i caratteri contati sono quelli che escono. `redact` non allunga mai un testo: ogni pattern trova almeno
   12 caratteri e il segnaposto ne ha 10.
5. **Turno umano:** una riga `user` il cui testo (passi 3 e 4) non è vuoto e non comincia con `<`. Le righe con solo
   `toolResults`, i promemoria e le righe di comando (`<command-name>`) non sono turni umani. Il corpo di una skill e la
   riga `Caveat: …` sono turni umani, come oggi (vettore `pseudo_turni`).
6. **Confini:** `K` = `retain_every_n_turns` + `retain_overlap_turns` (4 con i default). La mod cerca all'indietro il
   K-esimo turno umano: la finestra parte da quella riga. Con meno di K turni umani la finestra parte dalla prima riga.
7. **Raccolta**, riga per riga nella finestra:
   - riga `user`: se la riga è un turno umano, va nei turni come `("user", testo)`. La mod non legge `toolResults`
     (ADR 0031, §5);
   - riga `assistant`: se il testo non è vuoto va nei turni come `("assistant", testo)`. Per ogni voce di `toolUses`,
     solo con `retain_tool_calls` vero: con `tool` `Write`, `Edit` o `MultiEdit`, `input.file_path` stringa non vuota,
     dopo `redact`, va nei file se non c'è già; con `tool` `Bash`, la prima riga del comando (primi 200 caratteri) va nei
     comandi notevoli se non comincia con uno di `ls`, `cat`, `head`, `tail`, `echo`, `pwd`, `which`, `type `, se
     contiene uno di `git `, `npm `, `pnpm `, `ruby `, `python `, `mise `, `curl `, `pip `, `gem `, `cargo `, `go ` e se,
     dopo `redact`, non c'è già. I due controlli guardano la riga prima di `redact`. La redazione dei percorsi e dei
     comandi notevoli è una decisione dell'utente del 2026-10-26 (ADR 0013): il legacy li mandava in chiaro (vettore
     `tool_calls_con_segreti`, con `esito_mod`);
   - le righe con un altro ruolo non contano.
8. **Tetti:** ultimi `retain_max_files` file; ultimi `retain_max_cmds` comandi.
9. **Contenuto** (`build_content_chunk`, budget `B` = `retain_window_max_chars`). Nessun turno e nessun file →
   `no_content`. Altrimenti, con le liste del punto 7 e le lunghezze in code point. Il calcolo è quello del legacy su una
   finestra senza esiti (ADR 0031):

   ```text
   tail   = ["## Files modified", ...("- " + file), ""]                  solo se ci sono file
          + ["## Notable commands", ...("- " + comando), ""]             solo se ci sono comandi
   header = "## Conversation (recent turns)"
   righe[i] = "[" + ruolo + "] " + testo + "\n"                          una per turno
   protetti = indici dell'ultimo turno user e dell'ultimo turno assistant, in ordine crescente
   avail() = B - len(join("\n", [header] + tail))
   need = somma su j in protetti di min(len(righe[j]) + 1, floor(B / 4))
   se avail() < need: tail = []
   budget = max(0, avail())
   costo[j] = len(righe[j]) + 1 per j in protetti
   se ci sono protetti e somma(costo) > budget:
       corto = il protetto con il costo minore (a parità il primo)
       costo[corto] = min(costo[corto], floor(budget / numero di protetti))
       per gli altri protetti: costo[j] = budget - costo[corto]
   tenuti[j] = testa_coda(righe[j], max(0, costo[j] - 1)) per j in protetti
   budget = budget - somma su j in protetti di (len(tenuti[j]) + 1)
   per i dall'ultimo turno al primo, saltando i tenuti:
       se len(righe[i]) + 1 > budget: stop        (la storia resta contigua)
       tenuti[i] = righe[i]; budget = budget - (len(righe[i]) + 1)
   contenuto = strip(join("\n", [header] + tenuti in ordine di indice + tail))

   testa_coda(t, m): se len(t) <= m: t
                     se m <= 5: gli ultimi m caratteri di t ("" se m <= 0)
                     altrimenti b = m - 5, h = floor(b * 2 / 5):
                     t[0:h] + "\n[…]\n" + gli ultimi (b - h) caratteri di t
   ```

- **Code point e spazi:** lunghezze, tagli e budget contano i code point Unicode, come Python (vettore `unicode_astrali`:
  999 code point, 1696 unità UTF-16). Gli spazi ai bordi sono quelli di Python `str.strip()`, come nella spec del recall
  (§4): U+0085 e U+001C si tolgono, U+FEFF e U+200B restano (vettore `spazi_ai_bordi`).
- **Testo unito:** i tipi dicono che `text` è l'unione dei blocchi di testo della voce. Il legacy univa con `\n` i blocchi
  senza spazi ai bordi. Una voce con più blocchi di testo è rara: da provare nella prima issue.
- Il contenuto non supera mai `B` (vettori `sezioni_e_budget_*`, `huge_turn_head_tail`, `storia_contigua`): l'intestazione
  ha 30 code point, e per questo `B` vale almeno 30 (ADR 0032).

### 5. Esiti dei comandi

Tolti dall'ADR 0031 (decisione dell'utente del 2026-11-28): la mod non calcola gli esiti dei comandi Bash
(`command_outcome`, W:533-617) e non legge i risultati dei tool. Il contenuto non ha mai la sezione
`## Command outcomes`, e l'insieme largo della redazione non serve più (fondamenta §11). I vettori `nomi_comandi` (31)
ed `esiti_comandi` (60) non si usano.

`clip(testo, limite)` (`_clip`, W:616-617) resta per il ritiro (§12, §14): se il testo ha più di `limite` code point,
i primi `limite − 1` più `…`; altrimenti il testo com'è.

`GATE_PROMPT` resta uguale al legacy, compreso il paragrafo che descrive la sezione (`The window may open with a
"## Command outcomes" section: …`): dice «may open», quindi resta corretto, e tiene il gate prudente anche sulle finestre
senza esiti. Il benchmark del 2026-11-28 (`doc/benchmark-esiti.md`) misura con luna + Jev 0,49 31 memorie corrette e
10 falsi retain con gli esiti e senza; senza esiti e senza il paragrafo, 34 e 13.

### 6. Contatore

Logica di `should_retain_now` e `note_gate_error` (W:385-444), con lo stato dell'ADR 0011.

- **Chiave:** `s:<sessionId>:retain` = `{ count, gateErrorNotified }`. Un valore assente o non valido (non oggetto,
  `count` non intero maggiore o uguale a 0) vale `{ count: 0, gateErrorNotified: false }`, come il file avvelenato di
  oggi.
- **Quando conta:** solo dopo una finestra con contenuto (§3, punto 4). `N` = `retain_every_n_turns`. Con `N` = 1 il
  gate parte sempre e il contatore non cambia. Altrimenti `count` + 1; il gate parte se il nuovo `count` è multiplo di
  `N`.
- **Errore del gate o di Jev** (§8, §9): `count` = max(0, `count` − 1), così la valutazione dopo rivede 3 dei 4 turni. Se
  `gateErrorNotified` è falso, la mod mostra l'avviso (§14) e lo mette a vero. Anche con `N` = 1 l'errore scrive la
  chiave (`count` 0, `gateErrorNotified` vero): serve per l'avviso una volta per sessione (decisione 4 dell'utente su
  ICH-255). In `shadow` le scritture sono le stesse.
- **Scritture:** lettura e scrittura passano dalla coda della chiave (fondamenta §9). Se la scrittura fallisce, la mod
  decide con il valore calcolato e scrive `retain_error`.
- Dopo `/clear` l'id di sessione è nuovo e il contatore riparte da 0, come oggi. `HS_RETAIN_FORCE` non esiste più: la
  mod non legge l'ambiente.

### 7. Candidati

Logica di `dedup_query`, `fetch_duplicate_candidates` e `complete_documents` (G:186-389). Vettori: `query_candidati` (9)
e `candidati` (9).

1. **Query:** primo turno user e ultimo turno assistant della finestra (testi redatti), senza spazi ai bordi. Se ci sono
   tutti e due e sono diversi: budget 1498 (1500 meno il separatore `\n\n`), al primo spetta
   min(len(primo), 749), all'ultimo min(len(ultimo), 1498 − quota del primo), poi il primo riprende
   min(len(primo), 1498 − quota dell'ultimo); query = inizio del primo + `\n\n` + fine dell'ultimo. Altrimenti il testo
   che c'è, tagliato a 1500. Query vuota → nessun candidato e nessuna richiesta.
2. **Recall sui bank di lettura** (fondamenta §7), uno alla volta nell'ordine: POST `<URL del bank>/memories/recall` con
   `{"query": <query>, "types": ["world", "experience"], "include": {"entities": null}}`, timeout
   `retain_gate_timeout` (20 s). Il legacy mandava anche `"limit": 8`, che il server ignora e i tipi generati rifiutano
   (fondamenta §8).
3. **Risposta valida** (ADR 0018): stato 2xx e corpo JSON che è un oggetto con `results` lista. Un errore o un corpo
   fuori formato danno una lista vuota per quel bank; gli altri bank contano. Ogni memoria è un oggetto con `id` stringa,
   `text` stringa e `document_id` stringa o `null` (o assente): sono i campi che il retain usa, e gli altri campi non
   contano per la validità, come nel recall (spec del recall §6). Una memoria fuori formato si salta e le altre restano.
   Il recall invece tratta una memoria fuori formato come un errore del bank; qui ogni candidato perso riduce il controllo
   dei doppioni.
4. **Doppioni e tetto:** chiave = testo in minuscolo, diviso sugli spazi e riunito con uno spazio solo; vince il primo
   bank che porta la chiave; una chiave vuota si scarta. Al massimo 8 candidati: arrivati a 8, la mod non interroga i bank
   dopo.
5. **Completamento per documento:** la mod raggruppa i candidati per `document_id` (stringa non vuota), nell'ordine della
   prima comparsa; un candidato senza `document_id` resta al suo posto. Scadenza = inizio del completamento +
   `retain_gate_timeout`. Per ogni documento, se il tempo rimasto è maggiore di 0: GET
   `<URL del bank del candidato>/memories/list?document_id=<id codificato>&state=valid&limit=21`, timeout min(rimasto,
   5 s); la codifica è quella dei nomi dei bank (fondamenta §7).
   - **Risposta valida** (ADR 0018): stato 2xx e corpo JSON che è un oggetto con `items` lista e `total` intero; gli
     altri campi (`limit`, `offset`) non contano. Un errore o un corpo fuori formato lasciano il documento com'era tra i
     candidati. Lo lasciano com'era anche più di 20 elementi in `items` e `total` maggiore del numero di `items`: il
     documento non è intero.
   - **Fatti:** un elemento che non è un oggetto, o che ha `id` non stringa, o `text` presente e non stringa (`null`
     compreso), si salta. Un `text` assente vale come testo vuoto, perché nei tipi di Hindsight il campo è facoltativo
     (vettore `fatto_senza_text`).
   - **Fatti nuovi:** quelli con chiave di testo non vuota, non già vista tra i candidati e i fatti accettati, e con `id`
     non già visto. Se i candidati più i fatti nuovi del documento restano entro 40, i fatti entrano subito dopo il loro
     documento; altrimenti il documento resta com'era e i suoi fatti non contano tra i visti.
6. **Esito:** la lista dei candidati, ognuno con `id`, `text`, `document_id` e il bank da cui viene, che serve al ritiro.

### 8. Gate

Richiesta e validazione di `evaluate_retain` (G:490-608), con il client OpenAI dell'ADR 0014. Vettori: `gate_input` (3),
`gate_validazione` (37) e `jev2` (200 finestre).

- **Chiave vuota** → errore `missing_key`, senza richiesta.
- **Richiesta:** POST `https://api.openai.com/v1/chat/completions`, timeout `retain_gate_timeout` (20 s), header
  `Authorization: Bearer <openai_api_key>` e `Content-Type: application/json`. Corpo:

  ```text
  {
    "model": <retain_gate_model>,
    "messages": [{"role": "system", "content": GATE_PROMPT}, {"role": "user", "content": USER}],
    "response_format": {"type": "json_schema", "json_schema": {"name": "retain_gate_decision", "schema": GATE_SCHEMA, "strict": true}}
  }
  ```

  `GATE_PROMPT` e `GATE_SCHEMA` sono in `costanti` dei vettori, uguali carattere per carattere; lo schema tiene l'ordine
  delle chiavi `durable_claims`, `covered_by`, `contradicted`, `contradiction_reason`, `action`, `reason`, `preview`,
  `context`.
- **USER:**

  ```text
  "## Session window to evaluate\n" + ultimi B code point del contenuto + "\n\n## Existing memories (duplicate check)\n" + MEMORIE
  MEMORIE = "(none)"                                         senza candidati
          = righe "[" + i + "] " + primi 1500 code point del testo del candidato, unite con "\n"   con i candidati
  ```

  Il contenuto del §4 sta già entro `B`: il taglio è solo una rete di sicurezza.
- **Risposta:** stato 2xx, corpo JSON, `choices[0].message.content` stringa, che a sua volta è JSON e un oggetto. Ogni
  altro caso è un errore: `timeout`, `network`, `http <stato>`, `json` (corpo o contenuto non JSON), `format: <campo>`.
- **Validazione**, nell'ordine; la prima che fallisce dà l'errore `format: <campo>`. La mod controlla tutto
  `GATE_SCHEMA`, come il filtro del recall controlla il suo schema (spec del recall §10), più le regole di oggi:
  1. `action` stringa tra `retain`, `skip`, `uncertain`;
  2. `reason` stringa tra le 11 di `GATE_REASONS_BY_ACTION` (qualsiasi azione);
  3. `preview` stringa; 4. `context` stringa;
  5. con `action` `retain`, `preview` non vuota dopo il trim;
  6. `durable_claims` lista di stringhe, al massimo 5;
  7. `covered_by` lista di interi (un booleano non vale), senza doppioni, ognuno tra 0 e il numero di candidati escluso;
  8. `contradicted` come `covered_by`; se manca vale `[]`;
  9. `contradiction_reason` stringa; se manca vale `""`;
  10. nessuna proprietà fuori dalle 8 dello schema; `<campo>` è il nome di una proprietà in più.

  I campi dei punti 8 e 9 possono mancare: il legacy li sostituisce per scelta («il ritiro è accessorio e non deve
  mandare la finestra in fail-closed») e l'ADR 0018 tiene la stessa sostituzione. I punti 6 (oltre 5 claim) e 10 sono più
  stretti del legacy, che non li controllava: con lo schema strict una risposta così è fuori formato (ADR 0018; vettori
  `claims_oltre_5` e `proprieta_in_piu`, con `esito_mod`).
- **Normalizzazione:**
  - `contradiction_reason` = spazi compressi (in Python `" ".join(s.split())`); `contradicted` senza gli indici di
    `covered_by`; con il motivo vuoto `contradicted` = `[]`; il motivo resta solo se `contradicted` non è vuoto;
  - `duplicate_of` = `covered_by` se `action` è `skip`, altrimenti `[]`; con `duplicate_of` non vuoto `reason` =
    `duplicate`; con `skip` e `reason` `duplicate` senza indici, `reason` = `no_durable_knowledge`;
  - `preview` e `context` senza spazi ai bordi; `durable_claims` = i claim non vuoti dopo il trim, con gli spazi
    compressi;
  - `context` passa poi da `redact` (ADR 0034, ICH-633): il modello può ripetere un segreto dei candidati, che non sono
    redatti. Domanda nello store, UI, log e POST hanno lo stesso testo; un context non vuoto resta non vuoto, quindi la
    decisione del §10 non cambia. Il legacy manda il context del gate com'è. Per lo stesso motivo passano da `redact`,
    per ultimi, anche `preview`, ogni claim di `durable_claims` e `contradiction_reason` (decisione dell'utente dopo la
    review di ICH-633): una `preview` non vuota resta non vuota;
  - azione e motivo male accoppiati (per esempio `retain` con `repo_recoverable`) restano come sono: l'azione del modello
    non cambia mai.
- **Numeri:** in JavaScript `JSON.parse` non distingue `1.0` da `1`: per la mod `1.0` è l'intero 1, per il legacy era un
  errore. Lo schema strict chiede interi, quindi la differenza è ammessa.

### 9. Jev

Logica di `ask_jev` e `jev_score` (G:414-487, G:609-626); soglia dell'ADR 0015. Vettori: `jev` (12) e `jev2`.

- **Quando:** solo con `action` `retain` dopo la normalizzazione e `retain_jev_enabled` vero.
- **Chiave vuota** → errore `jev: missing_key`, senza richiesta.
- **Richiesta:** POST `https://api.typesafe.ai/v1/systemone`, timeout `retain_jev_timeout` (5 s), header
  `Authorization: Bearer <typesafe_api_key>` e `Content-Type: application/json`. Corpo:
  `{"model": "jev-latest", "state": {"about": JEV_STATE_NOTE, "window": <contenuto del §4>}, "questions": {<chiave>:
  {"type": "noul", "instructions": <domanda>}}}`, con le 10 domande di `JEV_QUESTIONS` nell'ordine (`costanti`). La
  finestra va a Jev intera, senza la guida del §11.
- **Risposta valida:** stato 2xx, oggetto con `answers` oggetto; per ognuna delle 10 chiavi `answers[k].noul` numero (non
  booleano) tra 0 e 1. Ogni altro caso è un errore `jev: <tipo>`, con i tipi del §8.
- **F1** = max(p.root_cause_or_workaround, p.discarded_approach, p.environment_constraint) × (1 − p.ephemeral) ×
  (1 − p.repo_recoverable). Con F1 < `retain_jev_threshold` (strettamente minore): `action` `skip`, `reason`
  `jev_rejected`; preview, context, claim e contraddizioni restano (vettori `uguale_alla_soglia_0_49` e
  `appena_sotto_0_4899`).
- **Errore di Jev:** `action` `skip`, `reason` `gate_error`, errore `jev: <tipo>`: vale come un errore del gate (§6).

### 10. Decisione e consenso

Dopo gate e Jev, con il config del consenso (ADR 0006). «Sicura» vuol dire `action` `retain` con il context non vuoto;
«incerta» vuol dire `action` `uncertain`, oppure `retain` con il context vuoto.

1. **Errore** (gate o Jev): nessun salvataggio, nessuna domanda; contatore e avviso del §6; evento `retain_skip` con
   `reason: gate_error`, `error` e `notified`.
2. **`skip`:** nessun salvataggio; evento `retain_skip` con `reason: gate_<reason>` (per esempio `gate_duplicate`,
   `gate_jev_rejected`). Le contraddizioni valgono anche qui (punto 5).
3. **Sicura:** `consent_retain_sure: save` → POST subito (§11); `ask` → domanda di salvataggio (§12).
4. **Incerta:** `consent_retain_uncertain: ask` → domanda di salvataggio; `drop` → niente, evento `retain_skip` con
   `reason: consent_drop`.
5. **Contraddizioni** (`contradicted` non vuoto e almeno un candidato smentito con `id`):
   `consent_invalidate_contradicted: ask` → domanda di ritiro (§12) dopo l'eventuale domanda di salvataggio dello stesso
   turno; `keep` → niente, evento `invalidate_skip` con `reason: keep`. Dopo una POST fallita (punto 3) la mod non chiede
   il ritiro, come oggi: nessun evento sul ritiro, nemmeno con `keep`; vale come POST fallita anche l'orologio che
   rifiuta prima della POST (§11). Il ritiro si chiede anche quando il salvataggio salta per `consent_drop`, `no_ui` o
   `no_pending`; dopo un errore (punto 1) no (decisioni dell'utente su ICH-259). Una porta `available()` che rifiuta
   o che lancia vale come interfaccia assente (`no_ui`) per la domanda di salvataggio e per quella di ritiro: non ferma
   un salvataggio diretto già deciso e non fa perdere `retain_gate` né `invalidate_skip` (review di ICH-259).
6. **Senza interfaccia** (`RetainUiPort.available()` falso): una domanda salta e non si salva niente, evento
   `retain_skip` o `invalidate_skip` con `reason: no_ui`. Fino alla UI (M4), in `live` la mod salva solo le memorie
   sicure con `consent_retain_sure: save`.

- Oggi una domanda di ritiro nello stesso turno di una domanda di salvataggio aspettava il primo turno libero, e scadeva
  dopo 900 s (W:882-956). Nella mod le due domande stanno in fila (ADR 0007), quindi il rinvio non serve.
- Oggi il gate non partiva mentre una POST fallita aspettava un nuovo sì, perché un pending nuovo avrebbe sovrascritto il
  vecchio. Nella mod ogni domanda ha la sua chiave: il gate parte sempre.

### 11. POST del salvataggio

Item di `evaluate` (W:1083-1158). Vettori: `post` (10 casi, con le richieste e le domande del legacy).

- **Bank di scrittura:** `retain_bank` risolto dalla fondamenta (§7) al momento del gate; la domanda tiene l'URL, così il
  Sì salva nello stesso bank anche dopo un `/cd`.
- **Corpo** di POST `<URL del bank>/memories`, tipo `RetainRequest`: `{"items": [item], "async": true}`, timeout 10 s,
  header `Content-Type: application/json`.
- **Item** (`MemoryItem`), con le chiavi in quest'ordine:

  | Campo | Valore |
  |---|---|
  | `content` | con claim: `strip(join("\n", [preview, ""] + ("- " + claim)))` + `"\n\n"` + contenuto del §4, con `preview` e claim già redatti (§8, ADR 0034); senza claim: il contenuto del §4 |
  | `context` | il context del gate, già redatto (§8, ADR 0034); per una domanda, quello scelto alla risposta (§13) |
  | `tags` | `["claude-code"]`, più `"repo:<slug>"` se lo slug della fondamenta (§7) non è vuoto |
  | `observation_scopes` | `[["claude-code"]]` se il bank di scrittura è `core_bank`, altrimenti `[tags]` |
  | `timestamp` | adesso, ISO 8601 UTC |
  | `metadata` | `source` `claude-code-hook`, poi `cwd` (`$.session.cwd()`), `session_id`, `repo` (lo slug), `branch`, `commit` (§1), solo i valori non vuoti |
  | `document_id` | `<sessionId>-<primi 12 caratteri esadecimali di sha256(UTF-8 del contenuto del §4)>` |

- Il `document_id` usa il contenuto prima della guida: lo stesso replay dà lo stesso id e il server fa un upsert.
- `timestamp`: il legacy scriveva `+00:00` con i microsecondi, la mod scrive `Z` con i millisecondi. Il test di contratto
  ignora il campo. Per una domanda, `timestamp` è quello del gate.
- **Risposta:** stato 2xx = salvata, anche con un corpo non JSON (eventi `retain` prima della POST e `retain_result`
  dopo). Errore (`timeout`, `network`, `http <stato>`, `invalid` per un nome di bank `.` o `..`): evento `retain_error`
  con `where: post`, poi `recordRetainNotArrived("non arrivato al server — " + errore)` (spec «knowledge page e
  failcheck», §9). Il corpo della risposta non conta. Il core chiama il failcheck con una porta; un marker che lo store
  rifiuta dà `store_error`, come per il reranker del recall.
- Un orologio che rifiuta al `timestamp`: `retain_error` con `where: post`, nessuna POST e nessun marker (ICH-256).
- Una POST diretta riuscita non dà righe nella conversazione, come oggi.

### 12. Domande

Stato dell'ADR 0011 e fila dell'ADR 0007. Il pannello e la fascia li disegna la spec della UI.

- **Chiave:** `s:<sessionId>:q:<id>`, con un id unico. L'ordine della fila è `createdAt`; a parità il salvataggio sta
  prima del ritiro, poi decide l'id. L'id è casuale: senza la regola, con lo stesso orario il ritiro poteva finire
  davanti al salvataggio dello stesso turno (decisione dell'utente su ICH-259). Una domanda di ritiro scritta dopo una
  domanda di salvataggio dello stesso turno prende il suo `createdAt`, senza un'altra lettura dell'orologio: così
  l'ordine regge anche se l'orologio torna indietro tra le due (review di ICH-259). Nello store le domande del recall
  non ci sono (spec del recall §1).
- **Forma:**

  ```ts
  // forma delle domande nello store (decisione, non codice da copiare)
  type DomandaSalvataggio = {
    kind: 'save'; createdAt: string                 // ISO 8601 UTC
    why: 'uncertain' | 'no_context' | 'ask'         // uncertain del gate, retain senza context, sicura con consent_retain_sure: ask
    preview: string                                 // dal gate
    context: string                                 // context iniziale del campo (sotto)
    contextSource: 'gate' | 'proposal' | 'fallback' | 'explicit'   // explicit solo dopo un Sì con la POST fallita (§13)
    bank: string; bankUrl: string
    item: MemoryItem                                // pronto, con context ''
    slugHidden?: true                               // solo se bankEvent nasconde lo slug del repo (§16)
  }
  type DomandaRitiro = {
    kind: 'invalidate'; createdAt: string
    reason: string                                  // contradiction_reason
    memories: { id: string; text: string; bank: string; bankUrl: string }[]
  }
  ```

- **Memorie da ritirare:** i candidati di `contradicted` con `id` non vuoto, nell'ordine degli indici, cioè quello
  della lista `contradicted` del gate (decisione dell'utente su ICH-259). `bank` è il bank del candidato e `bankUrl` il
  suo URL, veri come nella domanda di salvataggio. `text` è il testo del candidato al momento del gate, come lo dà il
  server: alla risposta la mod lo confronta con il testo di adesso (§13, ADR 0037).
- **Context iniziale: decisione dell'utente del 2026-10-26 (D2), ADR 0020.** La UI lo mostra in un campo modificabile:
  1. il context del gate, se non è vuoto → `contextSource` `gate`;
  2. altrimenti la proposta del modello (sotto), se non è vuota → `proposal`;
  3. altrimenti la riga di ripiego → `fallback`. Testi di `fallback_context` (G:711-725; vettore `context_di_ripiego`),
     con `repo` e `branch` dei metadata dell'item: `sessione Claude Code nel repo <repo>, branch <branch>`; con il solo
     repo `sessione Claude Code nel repo <repo>`; con il solo branch `sessione Claude Code sul branch <branch>`; senza
     tutti e due `sessione Claude Code`.

  Nei tipi 2.1.310 la superficie mobile non ha ancora `Input`. Dove il campo non si può disegnare, la spec della UI
  decide come mostrare la domanda; una risposta senza `context` salva con il context della domanda (§13).
- **Proposta del modello:** una chiamata con il client OpenAI del §8, prima della scrittura, solo quando il context del
  gate è vuoto e la domanda si scrive davvero (`live`, `available()` vero):
  - stesso URL, header e timeout del gate (`retain_gate_timeout`, 20 s), modello `retain_gate_model`; chiave vuota →
    riga di ripiego, senza richiesta;
  - corpo: `{"model": <retain_gate_model>, "messages": [{"role": "system", "content": PROPOSE_PROMPT}, {"role": "user",
    "content": <contenuto del §4>}], "response_format": {"type": "json_schema", "json_schema": {"name":
    "retain_context_proposal", "schema": PROPOSE_SCHEMA, "strict": true}}}`;
  - PROPOSE_PROMPT, nuovo (ADR 0020); la seconda frase è il testo `propose` di oggi (W:1199-1204), senza il segnaposto
    `<PROPOSTA>`:

    ```text
    You read a window of a conversation between a developer and the Claude Code coding assistant. Propose ONE short descriptive line for the technical domain of this window (subject and project, e.g. "architettura del recall automatico Hindsight nel plugin Trinity"; never a bare category), in the language of the conversation. Put the line in the "context" field.
    ```

  - PROPOSE_SCHEMA, in JSON compatto:
    `{"type":"object","additionalProperties":false,"properties":{"context":{"type":"string"}},"required":["context"]}`;
  - risposta valida: come il gate (§8), con `context` stringa e nessuna proprietà in più. La proposta è `context` con
    gli spazi compressi (in Python `" ".join(s.split())`), così resta una riga sola, poi passata da `redact` come il
    context del gate (ADR 0034). La riga di ripiego non passa da `redact`: porta lo slug vero, come i tag. Errore, risposta fuori formato o
    proposta vuota → riga di ripiego, con il tipo di errore nell'evento `retain_question`: quelli del gate (`timeout`,
    `network`, `http <stato>`, `json`, `format: <campo>`), `missing_key` con la chiave vuota, `empty` con la proposta
    vuota (decisione dell'utente su ICH-257).
- **Scrittura:** dopo la scrittura la mod chiama `RetainUiPort.changed()` ed eventi `retain_question` o
  `invalidate_question`. Se la scrittura fallisce, la domanda salta: evento `retain_skip` o `invalidate_skip` con
  `reason: no_pending` ed `error`, come oggi senza pending. La domanda si scrive con lo stato della sessione, nella
  coda delle sue chiavi; un orologio che rifiuta dà lo stesso `no_pending` (decisione dell'utente su ICH-257). Lo
  stesso vale per la domanda di ritiro, con `invalidate_skip` (decisione dell'utente su ICH-259), e per un orologio
  che lancia prima di dare la promessa (review di ICH-259).
- **Testi per la UI** (la spec della UI decide dove):
  - salvataggio: `Vuoi che salvi questa memoria?`, con la preview e il campo del context;
  - ritiro di una memoria: `Ritiro la memoria contraddetta?`; di più memorie: `Ritiro le memorie contraddette?`; poi, per
    ogni memoria, `«<testo>» (bank <bank>)`, con il testo tagliato con `clip` a 300 caratteri, e `Motivo: <reason>`.
- **`openQuestions(sessionId)`:** le domande aperte della sessione, in ordine, con id e forma. La riga di stato e
  l'avviso su `/exit` usano il loro numero (spec della UI). Una chiave `s:<sessionId>:q:` con una forma diversa da quella
  sopra (un campo che manca o con un tipo sbagliato, per esempio dopo un cambio della forma tra due versioni della mod)
  non entra nella lista: la mod la cancella e scrive `retain_error` con `where: questions` e l'id (ADR 0018). Così la UI
  conta e disegna le stesse domande. Una domanda di ritiro senza memorie, o con una memoria senza `id`, non è valida:
  l'errore è `format: <primo campo sbagliato>`, con i campi delle memorie scritti `memories.id`, `memories.text`,
  `memories.bank`, `memories.bankUrl` (decisione dell'utente su ICH-259).
- **Fine sessione:** la fondamenta cancella le chiavi `s:<sessionId>:` (§9), quindi le domande si scartano; avvisi e
  conteggi delle sessioni morte: fondamenta e spec della UI (ADR 0007).
- Una domanda di un gate ancora in volo dopo `/clear`, `session.end` o un reload non si scrive: lo stato della
  sessione è chiuso e rifiuta, quindi la domanda salta con `no_pending` e lo store non riceve chiavi orfane (decisione
  dell'utente su ICH-257).

### 13. Risposte

`answerQuestion(sessionId, id, answer, context?)`, con `answer` `yes` o `no`. Logica di `handle_retain_consent` e
`handle_invalidate_consent` (G:742-916), con i bottoni al posto della chat.

- **Una volta sola:** la mod legge e cancella la chiave nella coda della chiave (fondamenta §9). Chiave assente → nessuna
  azione (risposta già data): nessun evento e nessuna riga. Lo stesso Sì non vale mai per due domande. Vale come
  assente anche la chiave che all'arrivo della risposta ha un'operazione in corso: un'altra risposta che la sta
  togliendo, o la scrittura che la rimette dopo una POST fallita, che la persona non ha ancora visto tornare (review
  di ICH-258). Lo stesso vale per la scrittura che crea la domanda: un Sì arrivato in quel momento si perde senza
  eventi, e la persona lo ripete. Se la UI può mostrare una domanda prima della fine di quella scrittura lo decide la
  spec della UI (ICH-260). Tolta la domanda, la mod chiama `changed()` prima della POST, così la UI mostra subito la domanda dopo.
  Fra due istanze della mod (un reload che rilegge il modulo da zero) la coda non è comune: la mod legge la domanda con
  la versione e la cancella con `ifVersion` (ADR 0036, ICH-676), così due risposte che leggono la stessa domanda la
  consumano al più una volta. Se la cancellazione condizionale non regge (un'altra risposta l'ha presa, o la domanda è
  stata riscritta, o la versione è cambiata senza scritture), la risposta vale come già data: nessun evento e nessuna
  riga, e una domanda rimasta la consuma la risposta dopo. Una domanda letta assente non si cancella.
- **Lettura che non riesce** (decisioni dell'utente su ICH-258): se lo store rifiuta la lettura o la cancellazione, se
  lo stato della sessione manca o se la sessione è già chiusa (`/clear`, `session.end`), la mod non fa la POST, la
  domanda resta com'è ed esce `retain_error` con `where: questions`, l'id e l'errore. Una domanda con una forma non
  valida resta cancellata, con `retain_error` e `format: <primo campo sbagliato>`, come in `openQuestions` (§12).
- **No:** nessuna richiesta, nessuna riga; evento `retain_consent` o `invalidate_consent` con `action: discarded`.
- **Sì a un salvataggio:**
  1. context (ADR 0020): la UI manda in `context` il testo del campo, una riga sola; dove il campo non c'è (per esempio
     nella fascia, o su una superficie senza `Input`) non lo manda. Se `context`, senza spazi ai bordi, è diverso dal
     context della domanda e, dopo `redact`, non è vuoto né uguale al context della domanda → il testo redatto,
     `context_source` `explicit`. Altrimenti il context della domanda, con il suo `contextSource`. Il campo si confronta
     prima di `redact` perché la riga di ripiego non è redatta: confermata com'è resta `fallback`, cambiata anche solo
     nel segreto va alla POST redatta (ADR 0034);
  2. POST del §11 con quel context;
  3. riuscita → riga del §14 ed evento `retain_consent` con `action: saved`, `status`, `context`, `context_source`;
  4. errore → la domanda torna nello store con lo stesso id e con il context scelto (anche `contextSource`), la mod
     chiama `changed()`, riga del §14 ed evento `retain_consent` con `action: error`, `error` e `restored`. Nessuna
     chiamata a `recordRetainNotArrived`: la persona vede l'errore e riprova. Una porta che lancia durante la POST vale
     come POST fallita. Se la domanda non può tornare nello store (sessione chiusa durante la POST, store pieno):
     `restored: false`, la riga senza la seconda frase e un `retain_error` con `where: questions` e l'errore dello
     store; la memoria si perde, senza marker (decisioni dell'utente su ICH-258).
- Oggi il testo `context: …` della persona vinceva anche sul context del gate (G:771-781): con il campo vale lo stesso.

- **Sì a un ritiro** (ADR 0037, decisioni dell'utente su ICH-661): per ogni memoria, nell'ordine, prima la rilettura e
  poi la PATCH. Il legacy non rilegge: i vettori `ritiri` descrivono le sole PATCH.
  1. **Rilettura:** GET `<bankUrl>/memories/<id codificato>`, senza corpo, timeout 10 s.
  2. **Memoria saltata**, senza PATCH e con la sua riga del §14: risposta 404 (`missing`); `state` `invalidated` con
     un `invalidation_reason` diverso dal `reason` della domanda (`invalidated`, anche con il testo cambiato: motivo e
     data del primo ritiro restano); `text` diverso dal `text` della domanda, con un confronto esatto, senza
     normalizzare (`changed`). Una memoria saltata esce dalla domanda: un altro Sì non cambierebbe l'esito.
  3. **Già ritirata da questa domanda:** `state` `invalidated` con `invalidation_reason` uguale al `reason` della
     domanda è la PATCH di un Sì precedente, scaduta ma arrivata al server. Conta come ritirata da questa risposta,
     con la riga «memoria ritirata» e l'id in `ids`, senza un'altra PATCH (review di ICH-661, #1, decisione
     dell'utente del 2026-12-10).
  4. **PATCH**, se la memoria è `valid` con il testo della domanda: `{"state": "invalidated", "reason": <reason>}`
     (`UpdateMemoryRequest`), timeout 10 s, header `Content-Type: application/json`. L'id si codifica come i nomi dei
     bank, nel GET e nella PATCH (vettore `id_da_codificare`: `a/b c` → `a%2Fb%20c`, `città` → `citt%C3%A0`).
  5. **Lettura fallita**, che vale come una PATCH fallita: un altro stato non 2xx (`http <stato>`), `timeout`,
     `network`, `invalid`; un corpo 2xx non JSON (`json`), senza `text` stringa (`format: text`, anche un corpo che non
     è un oggetto) o con `state` diverso da `valid` e `invalidated` (`format: state`, ADR 0018). Anche `state` assente
     vale `format: state`, benché il contratto 1.3.1 gli dia il default `valid`: senza lo stato la mod non ritira
     (review di ICH-661, #3, decisione dell'utente del 2026-12-10).
  - nessun errore → una riga del §14 per memoria, ritirata o saltata, nell'ordine; evento `invalidate_consent` con
    `action: invalidated`, anche se tutte le memorie sono saltate (`ids` vuoto);
  - un errore, della lettura o della PATCH, ferma le richieste dopo; la memoria non riuscita e le successive tornano
    nella domanda con lo stesso id, le saltate no; prima le righe delle memorie saltate, poi la riga del ritiro fallito;
    evento con `action: error`, `error`, gli id ritirati, le saltate e `restored` (vettore `seconda_fallita`). Un nuovo
    Sì rilegge le memorie rimaste.
  - Decisioni dell'utente su ICH-259. Una PATCH è riuscita con uno stato 2xx, anche con un corpo non JSON; gli errori
    hanno la forma della POST (`timeout`, `network`, `http <stato>`, `invalid`), e una porta che lancia vale come PATCH
    fallita (lo stesso per la rilettura). Dopo un ritiro parziale la riga del ritiro fallito elenca le memorie già
    ritirate, senza le righe «memoria ritirata». Se la domanda non può tornare nello store: `restored: false`, la riga
    senza l'ultima frase e un `retain_error` con `where: questions`; le memorie non ritirate escono dalla fila. Chiave
    assente, lettura dello store che non riesce e forma non valida valgono come per il salvataggio.
  - Limite (ADR 0037): fra la rilettura e la PATCH la memoria può ancora cambiare, perché la PATCH del server non
    accetta una condizione; la finestra è quella di una richiesta.
- La risposta funziona anche se nel frattempo `retain_mode` è cambiato: la persona ha chiesto un'azione esplicita. La
  POST e la riga ci sono anche con `shadow` o `off`; l'evento porta il `retain_mode` del momento della risposta
  (decisione dell'utente su ICH-258).

### 14. Avvisi ed esiti

Righe con `RetainUiPort.log`, fuori dal contesto. Oggi erano `systemMessage`, e gli esiti del consenso entravano anche in
`additionalContext` («## Hindsight retain … Non serve alcun retain manuale»): nella mod niente entra nel contesto
(ADR 0006).

| Quando | Riga |
|---|---|
| primo errore del gate o di Jev nella sessione | `Hindsight: retain automatico non eseguito — errore tecnico del gate (<errore>). Nessuna memoria salvata per questa finestra; il prossimo turno riprova.` |
| Sì, memoria salvata | `Hindsight: memoria salvata — <preview>`, con la preview intera; se il context non viene dal gate, in più ` [context «<context>», <etichetta>]` |
| Sì, POST fallita | `Hindsight: salvataggio della memoria in attesa NON riuscito — <errore>.`; se la domanda è tornata nello store, in più ` La domanda resta aperta: rispondi Sì per riprovare.` |
| Sì, memoria ritirata | per ogni memoria: `Hindsight: memoria ritirata — «<testo, clip a 300>» (bank <bank>, id <id>). Per ripristinarla: PATCH <bankUrl>/memories/<id codificato> con {"state":"valid"}.` |
| Sì, memoria cambiata | `Hindsight: memoria NON ritirata — il testo è cambiato dopo la domanda, ora dice «<testo attuale, clip a 300>» (bank <bank>, id <id>).` |
| Sì, memoria assente | `Hindsight: memoria NON ritirata — non esiste più: «<testo della domanda, clip a 300>» (bank <bank>, id <id>).` |
| Sì, memoria già ritirata | `Hindsight: memoria NON ritirata — era già ritirata: «<testo della domanda, clip a 300>» (bank <bank>, id <id>).` |
| Sì, ritiro fallito | `Hindsight: ritiro della memoria NON riuscito — <errore>.`; con memorie già ritirate ` Già ritirate: <id> (bank <bank>), ….`; se le altre sono tornate nello store ` La domanda resta aperta per le altre: rispondi Sì per riprovare.` |

- Etichette del context: `explicit` → `indicato da te`; `proposal` → `proposto dal modello` (oggi «proposto da
  Claude»); `fallback` → `ricavato da repo/branch`.
- Ripristino nella riga «memoria ritirata» (ADR 0038, decisione dell'utente su ICH-663): la PATCH REST vale su ogni
  bank, il tool MCP `invalidate_memory` del legacy solo su quello dello shim. `<bankUrl>` è quello della domanda, lo
  stesso del GET e della PATCH del §13, e l'id si codifica allo stesso modo. Bank e URL sono quelli veri anche con lo
  slug che `bankEvent` nasconde nel log (decisione dell'utente su ICH-259): la riga non va al modello né nel log. Il
  clip a 300 vale solo per il testo; l'URL resta intero.
- Gli avvisi di oggi sul prompt nuovo («memoria in attesa scartata», «domanda non posta da Claude») non esistono più: un
  prompt non è più una risposta (ADR 0007).
- In `shadow` nessuna riga.

### 15. Errori e tempi

- Ogni chiamata corre in gara con il suo timeout (fondamenta §8): recall dei candidati 20 s per bank, GET di un documento
  fino a 5 s entro una scadenza comune di 20 s, gate 20 s, Jev 5 s, POST, PATCH e rilettura di una memoria prima del
  ritiro 10 s. La richiesta che perde resta in volo fino a 30 s.
- Nel caso peggiore, con due bank, il lavoro staccato dura circa 95 s: nessuno lo aspetta. Il gate nell'uso reale ha
  misurato p50 di circa 3,5 s (`doc/baseline-legacy.md` §1).
- Gli ultimi turni della sessione, dopo l'ultima valutazione, si perdono come oggi (ADR 0012).

### 16. Shadow e log

- **`shadow`:** stessi passi del §3 e stesse scritture del contatore, così la cadenza è quella di `live`; stessi
  candidati (bank in sola lettura), stesso gate e stesso Jev (il costo raddoppia se gira anche il legacy, `PLAYBOOK.md`
  §12). Nessuna POST, nessuna domanda, nessuna PATCH, nessuna riga nella conversazione, nessuna chiamata a
  `recordRetainNotArrived`. Gli eventi hanno `mode: shadow` e dicono cosa farebbe `live`: con `decision: save` c'è anche
  l'evento `retain` della memoria che `live` salverebbe, senza `retain_result` e senza lanciare `git` (decisione
  dell'utente su ICH-256).
- **Eventi**, tutti con `session` (primi 8 caratteri dell'id) e `mode` (`live` o `shadow`); campi di oggi più quelli
  indicati:
  - `retain_skip`: `reason` tra `turn_incomplete`, `no_transcript`, `no_content`, `throttling`, `gate_error` (con
    `error` e `notified`), `gate_<reason>`, `consent_drop`, `no_ui`, `no_pending`;
  - `retain_gate`: `action`, `reason`, `duplicates` (numero di `duplicate_of`), `latency_ms`, `jev_score` e `jev_probs`
    a 2 decimali, `jev_latency_ms`, `error`, `preview` (primi 300 code point); in più `candidates` (numero) e `decision`
    (`save`, `ask`, `drop`, `no_ui`, `skip`, `error`) e `invalidate` (`ask`, `keep`, `no_ui` o assente);
  - `retain`: prima della POST, `doc_id`, `bank`, `context`, `tags`, `content_chars` (code point del `content` mandato,
    con la guida), `n_turns` (turni della finestra), `prompt` e `assistant` (primo turno user e ultimo turno assistant,
    primi 300 code point), `files`, `cmds`;
  - `retain_result`: `doc_id`, `status`, `response` (primi 300 code point); `retain_error`: `doc_id` se c'è, `error`,
    `where` (`turn` e `counter` nella parte veloce; `gate` per un errore imprevisto del lavoro staccato, `counter` per
    il decremento, `notice` per una riga che lancia, `post` per la POST, `questions` per una domanda fuori forma e per
    lo store che rifiuta in `openQuestions` o in una risposta, con l'id);
  - `notified` di `retain_skip` è vero solo nell'errore che mostra l'avviso (in `shadow`: che lo mostrerebbe);
  - se il remote porta credenziali che `bankEvent` nasconde (fondamenta §10), lo slug è nascosto anche in `bank` e nel
    tag `repo:` di `retain`, in `response` di `retain_result`, che ripete `bank_id`, e nel `context` di `retain` e di
    `retain_question`, qualunque sia l'origine del context: la riga di ripiego, il gate o la proposta possono ripetere
    lo slug (terza review di ICH-258, approvato dall'utente il 2026-12-02; prima valeva solo per la riga di ripiego).
    La POST e la domanda nello store hanno i valori veri. La domanda lo ricorda in
    `slugHidden` (§12), perché alla risposta l'identità del remote non c'è più: con `slugHidden` il `context` di
    `retain_consent` ha il segnaposto al posto dello slug, anche nella forma codificata dell'URL del bank e qualunque
    sia l'origine del context, mentre la POST e la riga del §14 hanno il testo vero (decisione dell'utente su ICH-258).
    Il `context` di `retain`, `retain_question` e `retain_consent` segue la regola del motivo di `invalidate_question`
    (sotto): i due ordini di redazione, e il solo segnaposto se non concordano. Per il testo della persona i due ordini
    partono dal testo prima di `redact`. La maschera cerca lo slug vero, con gli spazi compressi, redatto e redatto con
    gli spazi compressi, perché il context del gate e della proposta nasce redatto (ADR 0034, ICH-633). Se
    `redact` cambia un pezzo dello slug dentro il context in modo diverso da come lo cambia sullo slug da solo, nessuna
    forma si trova: se nel testo resta un pezzo dello slug di almeno 8 code point di fila, il log ha solo il segnaposto
    (ADR 0034). Limite: un frammento più corto dello slug può restare nel log;
  - `retain_question`: `id`, `why`, `doc_id`, `context`, `context_source`, `proposal_error` (se la proposta è fallita),
    `preview` (primi 300 code point); `retain_consent`: `id`, `answer`, `action`
    (`saved`, `error`, `discarded`), `status`, `context`, `context_source`, `error`, `restored`, `wait_ms`, sempre
    tutti e nove, con `null` dove il campo non si applica; `wait_ms` sono i millisecondi da `createdAt` all'arrivo
    della risposta, senza l'attesa dello store, `null` se l'orologio rifiuta o lancia (decisioni dell'utente su
    ICH-258);
  - `invalidate_question`: `id`, `ids`, `reason` (primi 300 code point); `invalidate_consent`: `id`, `answer`,
    `action` (`invalidated`, `error`, `discarded`), `ids`, `skipped`, `error`, `restored`, `wait_ms`; `invalidate_skip`:
    `reason` tra `keep`, `no_ui`, `no_pending`. Decisioni dell'utente su ICH-259: `invalidate_consent` ha sempre tutti
    i campi, con `null` dove il campo non si applica; `ids` sono gli id ritirati da questa risposta (tutti quelli non
    saltati con `invalidated`, i soli riusciti con `error`, lista vuota con No; anche quelli trovati già ritirati con il
    motivo della domanda, §13) e `wait_ms` vale come in
    `retain_consent`. `skipped` (ADR 0037, ICH-661) sono le memorie saltate dopo la rilettura (§13), nell'ordine, come
    `{"id": <id>, "why": "changed" | "missing" | "invalidated"}`: lista vuota con No e quando nessuna è saltata; il log
    non porta i testi delle memorie;
    `invalidate_skip` con `no_pending` porta anche `error`; in `shadow` `keep` e `no_ui` danno `invalidate_skip`, mentre
    con `ask` esce solo `retain_gate` con `invalidate: ask`; `retain_gate` esce prima della POST, quindi porta
    `invalidate` anche quando la POST poi fallisce; se `bankEvent` nasconde lo slug, `reason` di `invalidate_question`
    ha il segnaposto al posto dello slug, mentre lo store, la PATCH e le righe del §14 hanno il motivo del gate, già
    redatto (§8, ADR 0034). `reason` di `invalidate_question` si redige comunque intero prima del taglio a
    300 code point, perché il taglio può spezzare un segreto e lasciarne un pezzo che il log non riconosce (review di
    ICH-259). Con lo slug nascosto le due redazioni si disturbano: la maschera dello slug può togliere la chiave che fa
    riconoscere un segreto, e la redazione può togliere solo un pezzo dello slug. La mod calcola i due ordini: se danno
    lo stesso testo lo scrive, altrimenti `reason` è il solo segnaposto (seconda review di ICH-259). Il gate comprime
    gli spazi del motivo (§8) e lo slug li tiene: la maschera cerca lo slug anche con gli spazi compressi (terza review
    di ICH-259).
- Sostituiscono `retain_pending` (`saved`, `discarded`, `error`) e `invalidate_pending` (`saved`, `deferred`, `asked`);
  `retain_deferred` e i motivi `disabled` ed `expired` non servono più. Il log redige ogni stringa (fondamenta §10).
- Il debug nel contesto (`retain_debug_in_context`) non esiste più (ADR 0009); il log ha gli stessi dati.

### 17. Rapporto con il legacy

- **Passaggio (ADR 0002):** `retain_mode: live` nella mod; il retain del legacy è già spento (`retain_enabled: false`).
  Mai i due retain accesi insieme in `live`: ogni finestra si salverebbe due volte, con `document_id` diversi.
- **Hook del legacy:** `hindsight-recall.sh` porta oggi anche il lato retain (consenso, gate differito, outbox). Dopo il
  passaggio del recall e del retain, Trinity può togliere l'hook (PR su Trinity, fuori da questa spec).
- **Strumenti di oggi:** `tools/hindsight-check.sh` e `HS_RETAIN_FORCE` restano in Trinity con il legacy.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno di un modulo: dato un input e le risposte delle porte finte,
  controlla l'output, le chiamate fatte e gli eventi di log. Non guarda funzioni interne.
- **Punto principale: core con `bun test`** e porte finte, approvato dall'utente il 2026-10-25. Niente rete, niente
  store vero, niente attese vere: l'orologio è finto.
  - **finestra:** i 26 casi del vettore `finestra` (righe → contenuto o motivo del salto), uguali carattere per carattere
    all'`esito_mod` dove c'è, altrimenti all'`esito`;
    un token `ghp_` dentro un turno lungo, vicino al punto di taglio di `testa_coda`, resta redatto. Negli 8 casi in cui
    l'`esito` ha `outcomes` non vuoto la mod non ha esiti (ADR 0031): il valore atteso è l'`esito` con `outcomes` vuoto,
    `content` senza la sezione in testa (dalla riga `## Command outcomes` alla riga vuota prima di `## Conversation`) e
    le lunghezze ricalcolate. Il budget non cambia il risultato: in `esiti_comandi`, `esiti_tetto_2000`,
    `assistant_testo_e_tool_stessa_voce`, `comando_con_segreto` e `lista_troncata` il legacy tiene tutti i turni; nei
    tre `sezioni_e_budget_*` il legacy ha già tolto la sezione, e file e comandi non entrano neanche senza (controllato
    il 2026-11-28 con la formula del §4 passo 9);
  - **contatore:** con `N` = 3, i turni con contenuto 1 e 2 danno `throttling` e il 3 fa partire il gate; turni senza
    contenuto, incompleti o interrotti non contano; dopo un errore del gate il turno con contenuto dopo fa ripartire il
    gate; l'avviso compare una volta per sessione; con `N` = 1 il gate parte sempre; un valore non valido nello store vale
    0; una scrittura che fallisce non cambia la decisione;
  - **config:** per le quattro chiavi del §2, un negativo, un numero con decimali, un booleano e 0 (dove serve almeno 1)
    lasciano il valore sotto;
  - **candidati:** i 9 casi di `query_candidati` e i 9 di `candidati` (richieste, timeout e lista finale, con
    l'orologio finto per la scadenza comune); un corpo con `results` non lista dà una lista vuota per quel bank; una
    memoria con `id` o `text` non stringa, o con `document_id` numero, si salta e le altre restano; per
    `/memories/list`, `total` assente o non intero lascia il documento com'era, e un fatto con `id` assente o `text`
    `null` si salta;
  - **gate:** corpo della richiesta uguale ai vettori (URL, header, modello, messaggi, `response_format`); i 3 casi di
    `gate_input`; per le 200 finestre di `jev2`, sha256 del messaggio user e della finestra di Jev uguali al vettore; i 37
    casi di `gate_validazione` danno l'esito del vettore: `esito_mod` dove c'è, altrimenti `esito` (un errore del legacy
    è un errore della mod, il testo può cambiare); chiave vuota senza richiesta;
  - **Jev:** i 12 casi di `jev`; Jev solo su `retain`; chiave vuota;
  - **decisione:** ogni combinazione dei tre `consent_*` con esito sicuro, incerto e `skip`, con e senza contraddizioni,
    con `available()` vero e falso;
  - **POST:** item uguale ai casi di `post` senza `timestamp` (tag, scope del core, metadata parziali, contenuto guidato,
    `document_id` dal contenuto redatto); POST fallita → `recordRetainNotArrived` con il testo esatto e nessuna domanda di
    ritiro;
  - **domande e risposte:** chiave con il prefisso, ordine della fila, forma; una chiave con una forma non valida esce
    dalla lista, si cancella e dà `retain_error`; scrittura fallita → `no_pending`; Sì e No;
    due Sì sulla stessa domanda danno una sola POST; POST fallita → domanda di nuovo nello store con lo stesso id e con il
    context scelto; ritiro con le PATCH dei 3 casi di `ritiri`, con il ritiro parziale; rilettura prima di ogni PATCH
    (ADR 0037): memoria cambiata, assente o già ritirata con un altro motivo saltata con la sua riga, già ritirata
    con lo stesso motivo contata come ritirata, lettura fallita come una PATCH fallita;
  - **context:** context iniziale dal gate, dalla proposta e dai 4 casi di `context_di_ripiego`; richiesta della proposta
    (PROPOSE_PROMPT e schema uguali carattere per carattere), nessuna richiesta con il context del gate o con la chiave
    vuota; proposta con spazi e a capo compressi; errore, risposta fuori formato e proposta vuota → riga di ripiego; alla
    risposta, `context` cambiato (`explicit`, redatto), uguale, vuoto o assente (context della domanda);
  - **avvisi:** le righe esatte del §14, con l'URL del ripristino nella riga «memoria ritirata» (ADR 0038);
  - **shadow:** stesse richieste a OpenAI, TypeSafe e bank, contatore scritto, nessuna POST, PATCH, domanda o riga;
  - **log:** eventi e campi del §16.
- **Vettori di contratto: `fixtures/retain/vettori-legacy.json`**, dentro il punto principale. Li genera
  `fixtures/retain/estrai-vettori.py` dal tag, senza rete, con input sintetici (molti dai test del legacy) e le 200
  finestre di `jev2`; il file è deterministico. I casi della finestra hanno le righe nella forma di
  `$.session.messages()`. Le richieste del legacy hanno `"limit": 8` nel recall dei candidati: la mod non lo manda. Dove
  la mod si scosta dal legacy per l'ADR 0018, il caso porta anche `esito_mod`. Le uscite del legacy in chat
  (`uscita_del_legacy_solo_riferimento`) servono solo come riferimento.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto, approvato dall'utente il 2026-10-25. Pochi
  test, solo i collegamenti:
  - `turn.complete` del main loop in una sessione interattiva, con `retain_mode: live` e una `http.fetch` finta che non
    risponde mai: `next(e)` risponde lo stesso, e le righe vengono lette prima di `next(e)`;
  - `isAborted` vero: nessuna lettura delle righe e contatore invariato;
  - `agentId` presente, oppure `surfaces()` vuoto: nessuna scrittura nello store e nessuna `http.fetch`;
  - `off`: nessuna `http.fetch`, nessuno store, nessun log;
  - `shadow`: contatore scritto, richiesta al gate fatta, nessuna POST a `/memories`;
  - errore del gate: una riga con `$.ui.log`, una volta sola;
  - `git()`: `$.process.run` finto con branch e commit, e con un rifiuto (stringhe vuote).
- **Mai** rete, server Hindsight, OpenAI, TypeSafe, store o log veri nei test.
- **Esempi già nel repo:** `spike/ich-194/test/` (`bun test` sul core con vettori del legacy);
  `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); le decisioni sui test della fondamenta, della
  spec «knowledge page e failcheck» e del recall.
- **Comando unico:** `mise run test-mod`.

## Fuori perimetro

- Pannello e fascia delle domande, riga di stato, avviso e pannello su `/exit`, avviso dopo un crash, stile comune: spec
  della UI (ADR 0007, 0008).
- Il recall e la sua domanda: spec del recall.
- L'estrazione dei fatti sul server, `retain_mission` e le observation: restano sul server.
- La qualità del gate e di Jev sui dataset: misurata in ICH-194, si rimisura in M5.
- I tool MCP (`retain`, `invalidate_memory` e gli altri) e gli strumenti manuali: arrivano dopo il retain (ADR 0004).
- `tools/hindsight-check.sh`, `HS_RETAIN_FORCE` e il recorder del legacy (`HINDSIGHT_RECORD`).
- Ogni modifica a Trinity, compreso `retain_enabled`.

## Note

- **Decisioni dell'utente:** il 2026-10-25 i punti di test (core con `bun test` e vettori dal legacy, mod con `claude
  plugin test`); il 2026-10-26 D1, finestra su tutte le righe di `$.session.messages()` (ADR 0019), D2, context in un
  campo modificabile con la proposta del modello e la riga di ripiego (ADR 0020), e la redazione dei percorsi e dei
  comandi notevoli, dopo la review (ADR 0013).
- **Differenze dal legacy coperte da ADR:** gate a fine turno senza processi né outbox (ADR 0010); stato nello store,
  domanda consumata una volta e ripristinata (ADR 0011); consenso con i bottoni e config (ADR 0006); domande senza TTL, in
  fila, scartate a fine sessione, e ritiro in fila senza rinvio (ADR 0007); niente debug nel contesto (ADR 0009);
  redazione del dialogo, dei percorsi e dei comandi notevoli prima di gate, Jev, candidati e POST (ADR 0013); soglia di
  Jev 0,49 (ADR 0015); chiavi in `/config` (ADR 0005, 0014);
  validità più stretta di quattro chiavi, risposte dei bank fuori formato e risposte del gate fuori dallo schema strict
  (ADR 0018); finestra senza il limite di 200 righe (ADR 0019); context nel campo del pannello, con la proposta del
  modello al posto di quella di Claude in chat (ADR 0020).
- **Differenze di meccanismo, senza ADR:** righe di `$.session.messages()` al posto delle voci del file; branch e commit
  con `$.process.run`; slug dalla fondamenta; esiti e avvisi con `$.ui.log` al posto di `systemMessage`; tipi di errore
  al posto del nome dell'eccezione Python; `timestamp` con i millisecondi; niente `limit` nel recall dei candidati; `1.0`
  accettato come intero; contatore che non conta i turni interrotti già da `isAborted`.
- **Chiavi:** senza `openai_api_key` ogni valutazione dà l'errore del gate, con un avviso per sessione; senza
  `typesafe_api_key` ogni `retain` del gate dà l'errore di Jev. Oggi era uguale con `OPENAI_API_KEY` e `TYPESAFE_API_KEY`.
- **Da provare nella prima issue:** righe di `$.session.messages()` con più blocchi di testo, con i blocchi `context` del
  recall e con il corpo di una skill; `$.ui.log` e `$.store` dal lavoro staccato dopo il ritorno del gestore; tempo di
  `$.session.messages()` con 4096 righe; `git` con `$.process.run` sul PC (MSYS2).
- **Limite noto:** un reload della mod durante il lavoro staccato perde quella finestra (§3).
