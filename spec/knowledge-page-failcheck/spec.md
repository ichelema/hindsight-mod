# Spec — Knowledge page e failcheck della mod `hindsight-mod`

Milestone: M3 — Memory Engine · Area: knowledge page e failcheck · Stato: approvata (2026-10-24) · Issue: ICH-193, spec su Linear ICH-196 · ADR:
0001, 0002, 0003, 0004, 0005, 0008, 0009, 0011, 0013, 0016, 0017, 0018, 0040

Fonti: `PLAYBOOK.md` A.8, A.10, A.11; `spec/00-macro.md` §4; `spec/fondamenta/spec.md`; `doc/inventario-legacy.md`
(MM, FC, chiavi `failcheck_*` e `mental_model*`); `doc/api/endpoints.md` e i tipi Hindsight 1.3.1 (`get_mental_model`,
`list_operations`); legacy al tag `legacy-baseline` (Trinity `2e58aaf`): `hindsight-mm-inject.sh`,
`hindsight-failcheck.sh`, `test_hindsight_mm_inject.py`, le righe di `hindsight-recall.sh` (REC:302-327) e
`hindsight-retain-worker.py` (W:959-974, 1315) che scrivono i marker locali; risposte vere del server sulla VPS del
2026-10-24; tipi di Claude Code 2.1.310.

Questa spec contiene i valori esatti che servono alla clean room (ADR 0003): chi sviluppa la mod non legge il Python e
lavora da qui.

## Problema

Due funzioni piccole del legacy girano ancora negli hook di Trinity, anche con recall e retain spenti (A.11):

- all'avvio di una sessione, `hindsight-mm-inject.sh` mette nel contesto del modello due knowledge page del bank core: il
  profilo dell'utente e le convenzioni di progetto;
- a ogni prompt, `hindsight-failcheck.sh` cerca sul server le operazioni fallite e avvisa. Esempio: il server accetta un
  retain, poi l'estrazione dei fatti fallisce e la memoria non si salva.

Sono le prime due funzioni da passare nella mod (ADR 0002). Oggi hanno questi limiti:

- il failcheck mette l'avviso nel contesto del modello, che lo deve riferire; l'avviso resta nel transcript;
- il failcheck trattiene il prompt mentre interroga il server, fino a 30 s se il server non risponde;
- lo stato del failcheck sta in file della cache condivisi da tutte le sessioni, senza protezione;
- in `claude -p` (per esempio il loop autonomo) il failcheck segna gli avvisi come mostrati, e l'utente non li vede più
  nella sessione interattiva;
- dopo `/clear` e dopo la compattazione il modello perde le knowledge page fino alla sessione successiva.

## Soluzione

La mod porta le due funzioni con la stessa logica, dietro i flag `knowledge_page_mode` e `failcheck_mode` della
fondamenta.

- **Knowledge page:** a `classic.SessionStart` la mod legge le pagine dal bank del progetto (il core in Trinity e fuori da
  git, ADR 0040) e aggiunge al contesto della sessione
  lo stesso blocco di oggi: intestazione, pagine, taglio proporzionale, trailer. Lo fa all'avvio, dopo `/clear` e dopo
  la compattazione (decisione D2, ADR 0017).
- **Failcheck:** a ogni prompt di una sessione interattiva la mod controlla le operazioni fallite dei bank, i retain della
  mod non arrivati al server e il reranker degradato. Il controllo non trattiene il prompt. L'avviso compare nella fascia
  sopra il prompt e resta lì finché l'utente lo chiude; il modello non lo riceve (decisione D1, ADR 0016). Ogni anomalia
  compare una volta sola.

Con `shadow` le due funzioni calcolano tutto e scrivono il risultato nel log di debug, senza contesto e senza avvisi.
L'utente confronta il log con il legacy prima del passaggio.

## User story

1. Come utente, voglio che all'avvio della sessione il modello conosca il mio profilo e le convenzioni di progetto, così non le ripeto a ogni sessione.
2. Come utente, voglio lo stesso blocco di oggi (stessa intestazione, stesso ordine, stesso taglio, stesso trailer), così il passaggio alla mod non cambia cosa legge il modello.
3. Come utente, voglio scegliere le pagine con `mental_models_inject_ids`, oppure ricevere tutte quelle che il progetto definisce in `mental_models`, così aggiungo o tolgo una pagina senza toccare il codice.
4. Come utente, voglio un tetto ai caratteri del blocco (`mental_models_inject_max_chars`, 9500), con lo stesso algoritmo di oggi, così le pagine non riempiono il contesto.
5. Come utente, voglio che oltre il tetto ogni pagina perda una parte proporzionale alla sua lunghezza, a fine riga e con un marcatore visibile, così nessuna pagina sparisce del tutto.
6. Come utente, voglio che il trailer del blocco non venga mai tagliato, così il retain riconosce il blocco e non lo salva come memoria nuova.
7. Come utente, voglio che le pagine vengano dal bank del progetto in cui lavoro, e dal core solo in Trinity e fuori da git, così un progetto non riceve pagine che descrivono Trinity (ADR 0040).
8. Come utente, voglio che un repo di terzi non possa cambiare i bank delle pagine, così un progetto non mette testo suo nel contesto.
9. Come utente sul PC, voglio che la mod aspetti il server fino a 20 s mentre il tunnel si apre, così le pagine arrivano anche all'avvio a freddo.
10. Come utente, voglio che con il server giù la sessione parta dopo l'attesa, senza pagine e senza errori.
11. Come utente, voglio che una pagina assente, vuota o illeggibile si salti in silenzio, così le altre pagine arrivano comunque.
12. Come utente, voglio che la mod non ripeta il blocco quando riprendo una sessione (`resume`), così il contesto non contiene due copie.
13. Come utente, voglio che dopo `/clear` e dopo la compattazione il modello riabbia le pagine (D2).
14. Come utente, voglio che il blocco della mod si aggiunga al contesto degli hook di Trinity senza toglierlo, così ensure-up e le altre funzioni di Trinity restano come sono.
15. Come utente, voglio le knowledge page anche in `claude -p`, come oggi, così il loop autonomo parte con le stesse convenzioni.
16. Come utente, voglio sapere quando il server ha accettato un retain e poi non lo ha salvato, così ripeto quel lavoro.
17. Come utente, voglio sapere quando un retain della mod non è arrivato al server, così so che quella memoria manca.
18. Come utente, voglio sapere quando il reranker del recall lavora in modo degradato, così controllo i crediti Voyage.
19. Come utente, voglio vedere ogni anomalia una volta sola, così l'avviso non si ripete a ogni prompt.
20. Come utente, voglio l'avviso del reranker degradato al massimo una volta ogni 24 h finché il degrado dura.
21. Come utente, voglio avvisi solo sulle ultime 24 h (`failcheck_window_hours`), così al primo avvio la mod non ripesca tutta la storia del bank.
22. Come utente, voglio i retain falliti separati dai task di manutenzione, così capisco subito cosa ha perso dati.
23. Come utente, voglio che un `batch_retain` fallito e il suo `retain` figlio diano una sola riga.
24. Come utente, voglio che il failcheck controlli il bank di scrittura e i bank di lettura, così vedo anche i retain fatti via MCP sul core.
25. Come utente, voglio che il failcheck non trattenga il prompt, così un server lento non rallenta il lavoro (D1).
26. Come utente, voglio l'avviso nella fascia sopra il prompt e non nel contesto del modello, così lo vedo subito e il contesto resta pulito (D1).
27. Come utente, voglio che l'avviso resti nella fascia finché lo chiudo con «Chiudi» o con il tasto `c`, così non mi sfugge mentre lavoro.
28. Come utente, voglio che un avviso nuovo si aggiunga sotto quelli ancora aperti, così non perdo il primo.
29. Come utente, voglio che un reload della mod non tolga un avviso aperto.
30. Come utente, voglio che l'avviso non nasconda blast-radius, le altre mod della fascia e le domande del consenso.
31. Come utente, voglio che un bank irraggiungibile non fermi il controllo degli altri bank.
32. Come utente, voglio che un'anomalia mostrata in una sessione non ricompaia in un'altra sessione, così due terminali aperti non ripetono gli avvisi.
33. Come utente, voglio che il loop autonomo in `claude -p` non segni gli avvisi come mostrati, così li vedo nella sessione interattiva (D1).
34. Come utente, voglio che un avviso non consegnato resti da mostrare, così un errore della mod non lo perde.
35. Come utente, voglio che con `shadow` le due funzioni scrivano nel log cosa farebbero, così le confronto con il legacy prima del passaggio.
36. Come utente, voglio che con `off` le due funzioni non facciano niente: nessuna richiesta di rete, nessuna scrittura nello store, nessuna riga di log.
37. Come utente, voglio che al passaggio a `live` nessuna anomalia vada persa, anche se rivedo una volta quelle delle ultime 24 h già mostrate dal legacy.
38. Come utente, voglio che il failcheck parta solo per i prompt che scrivo io, così un prompt automatico (schedule, plugin, altre sessioni) non mostra né consuma avvisi.
39. Come utente, voglio che lo stato del failcheck non cresca senza limite nello store, così il limite di 4 MiB resta lontano.
40. Come area recall, voglio una funzione per registrare un recall con il reranker degradato, così il failcheck lo segnala come oggi.
41. Come area retain, voglio una funzione per registrare un retain non arrivato al server, così il failcheck lo segnala come oggi.
42. Come utente, voglio che i dati di debug delle due funzioni non entrino mai nel contesto del modello (ADR 0009).
43. Come utente, voglio che il log di debug delle due funzioni contenga solo testi redatti (ADR 0013).
44. Come sviluppatore, voglio i due moduli nel core, senza `$`, così li provo con `bun test` e un orologio finto.
45. Come sviluppatore, voglio vettori di prova calcolati dal legacy per il taglio delle pagine, così provo la parità senza leggere il Python.
46. Come revisore, voglio che nessun test usi la rete, il server Hindsight, lo store vero o il log di debug vero.

## Decisioni di implementazione

### 1. Moduli

- Due moduli nuovi nel core, sopra la fondamenta (config, bank, client Hindsight, log, stato): `knowledge page` e
  `failcheck`. Nessun import di `claude-code`: i moduli ricevono le porte (`HttpPort`, `StorePort`, `ClockPort`,
  `SessionPort`).
- Il modulo di hook aggiunge tre gestori: `classic.SessionStart` per le knowledge page, `prompt.submit` per il failcheck
  e `ui.render` della fascia `AbovePrompt` per l'avviso del failcheck (§8). I gestori della fondamenta restano come sono.
- Il modulo failcheck espone ai moduli di recall e retain due funzioni per i marker locali (§9):
  `recordRerankDegraded(messaggi)` e `recordRetainNotArrived(messaggio)`. Recall e retain le chiamano quando passano
  nella mod.
- Il client Hindsight aggiunge due endpoint (tipi generati: `get_mental_model` con `detail: "content"`,
  `list_operations`):

  | Endpoint | Metodo | Timeout | Area |
  |---|---|---|---|
  | `/mental-models/{id}?detail=content` | GET | 3 s per la prima pagina, 2 s per le altre | knowledge page |
  | `/operations?status=failed&limit=<pagina>&offset=<k>` | GET | `failcheck_timeout` (3 s) | failcheck |

- L'id della pagina va nell'URL con la codifica dei nomi dei bank (fondamenta §7). Il legacy metteva l'id così com'è; per
  gli id di oggi (`user-profile`, `project-conventions`) l'URL non cambia.
- `detail=content` serve: senza, il server manda anche `reflect_response`, che può pesare centinaia di KB.

### 2. Config

Chiavi del catalogo della fondamenta (§5) usate da quest'area, con le regole di validità che questa spec aggiunge:

| Chiave | Default | Validità aggiunta | Progetto |
|---|---|---|---|
| `knowledge_page_mode` | `off` | — | solo verso il basso |
| `failcheck_mode` | `off` | — | solo verso il basso |
| `mental_models_inject_ids` | `user-profile`, `project-conventions` | lista di stringhe; gli id vuoti si ignorano; `.` e `..` non sono validi (ADR 0029); senza un valore valido nel file del progetto valgono gli id di `mental_models` (§4) | sì |
| `mental_models` | vuota | lista; le voci non si controllano (spec dei comandi §3) | solo nel file di progetto |
| `mental_models_inject_max_chars` | `9500` | intero maggiore di 0 | sì |
| `mental_model_inject_banks` | `auto` | come `recall_banks` | bloccata |
| `failcheck_window_hours` | `24` | numero finito maggiore di 0 | sì |
| `failcheck_timeout` | `3` | regola dei timeout della fondamenta: numero finito, non booleano, maggiore di 0 | sì |
| `failcheck_page_limit` | `100` | numero finito con parte intera al massimo 100 (ADR 0030); la mod usa `max(1, parte intera del valore)`, come oggi | sì |

- Le regole aggiunte sono più strette del legacy solo per valori senza senso (ADR 0018). Nel legacy un tetto `0` valeva
  9500 e un tetto negativo toglieva il taglio. Nella mod un valore non valido lascia il valore sotto, come vuole la fondamenta.
- `failcheck_page_limit` oltre 100 non è valido (ADR 0030, decisione dell'utente del 2026-11-20, ICH-565): il contratto
  OpenAPI 1.2.1 di `/operations` vuole `limit` tra 1 e 100, e un server conforme risponde `422`. Nel contratto 1.3.0 il
  massimo non c'è più e il server riduce a 100 i valori più alti (provato il 2026-12-01): la regola della mod resta.
- Il campo nel manifest di ogni chiave lo aggiunge la issue che porta la funzione.

### 3. Knowledge page: quando

- **Evento:** gestore di `classic.SessionStart`, con il campo `source` dell'evento.
  - **Decisione dell'utente del 2026-10-24 (D2, ADR 0017):** la mod inietta con `source` = `startup`, `clear` o
    `compact`, perché dopo `/clear` e dopo la compattazione il modello riparte senza le pagine. Mai con `resume` e
    `fork`: il transcript ha già il blocco.
  - Oggi il legacy inietta solo con `startup` (matcher di HJ:22-26).
- **`claude -p`:** la mod inietta anche qui, come oggi. I subagenti non ricevono `SessionStart`.
- **Catena:** il gestore avvia `next(e)` prima di aspettare il server, senza attendere la sua fine. Così gli hook di
  Trinity sotto la mod (ensure-up, che sul PC apre il tunnel) girano in parallelo con l'attesa. Alla fine il gestore
  restituisce il risultato di `next(e)` con il blocco aggiunto in fondo ad `additionalContext` (una voce). Senza blocco, o
  con un errore qualsiasi, il gestore restituisce il risultato di `next(e)` senza cambiarlo.
- **Budget dell'hook (10 s di tempo proprio, 40 s in una build senza JIT, `HookBudget`):** il tempo proprio si ferma mentre `next(e)` o una chiamata
  `$` sono in volo, ma non durante un `$.clock.sleep` da solo. Le regole dell'attesa (§4):
  - ogni pausa di 1 s è un `$.clock.sleep(1000)`. Mentre `next(e)` è ancora in volo (sul PC ensure-up apre il tunnel) la
    pausa non consuma budget; i tentativi sono GET in volo e non lo consumano mai;
  - prima di ogni pausa la mod legge `next.budget.remainingMs`: sotto 2000 ms smette di aspettare e non inietta niente
    (`outcome` `not_ready`, motivo `budget`). Così il gestore non supera mai il budget;
  - la guardia scatta solo se `next(e)` è già finito e il server rifiuta subito per circa 8 s di fila, cioè quando
    ensure-up ha già smesso di aspettare il tunnel. In quel caso l'attesa finisce prima dei 20 s di oggi: è un limite
    della piattaforma, non una scelta di logica;
  - se il budget finisce comunque, Claude Code esegue `next(e)` al posto del gestore: il contesto degli hook di Trinity
    resta, senza il blocco della mod;
  - il budget dipende dalla build di Claude Code: 10 s, oppure 40 s senza JIT (tipi di 2.1.354). Sulla VPS è 40 s (provato
    il 2026-12-22, ICH-499): la guardia non scatta e l'attesa arriva ai 20 s di oggi.

### 4. Knowledge page: cosa

Logica di oggi (MM:36-150), con i bank e gli id del commit Trinity `1dd02b8` (ADR 0040):

1. **Bank.** Le pagine vengono dai bank di `mental_model_inject_banks`, nell'ordine (risoluzione della fondamenta §7). Con
   il default `auto`: il bank del progetto in un progetto, il core in Trinity e fuori da git. Nessuna richiesta va a un
   bank fuori dalla lista. Una lista vuota, o `$.session.repo()` che rifiuta, vale il core, come per gli altri bank.
2. **Id:** nell'ordine, senza doppioni (vale il primo). Senza id: niente. La fonte è la prima che c'è:
   - `mental_models_inject_ids` nel file del progetto, anche vuota; `null` o un valore non valido vale come assente;
   - gli id delle voci di `mental_models` nel file del progetto, nell'ordine; una voce senza un `id` stringa, o
     con `.` o `..` (ADR 0029), non dà un id e le altre restano; lista vuota → nessun id;
   - `mental_models_inject_ids` da `/config`, poi il default.
3. **Attesa del server.** La prima pagina del primo bank fa da sonda:
   - un tentativo è una GET di quella pagina con timeout 3 s;
   - il server è pronto se risponde con uno stato HTTP sotto 500, anche 404 (pagina o bank che non esiste) o 422;
   - il server non è pronto con un errore di rete, un timeout o uno stato da 500 in su;
   - un id `.` o `..` non parte mai (fondamenta §8, ICH-555): la sonda smette come con una risposta pronta, e la pagina
     va nel log con `error: 'invalid'`;
   - dopo un tentativo senza risposta pronta, la mod controlla il tempo: se sono passati 20 s dall'inizio dell'attesa, si
     ferma e non inietta niente; altrimenti aspetta 1 s, con la guardia sul budget del §3, e riprova;
   - la risposta del tentativo pronto vale come prima pagina, senza una richiesta in più.
4. **Altre pagine:** una GET per pagina, timeout 2 s, nessun nuovo tentativo. Le GET possono partire in parallelo: il
   risultato non cambia. Con più bank, a ogni bank dopo il primo vanno solo gli id ancora senza una pagina valida, per
   qualsiasi motivo (anche un errore o un timeout): ogni id viene dal primo bank che ha il suo contenuto.
5. **Pagina valida:** stato 2xx, corpo JSON che è un oggetto, campo `content` stringa non vuota dopo il trim. Altrimenti
   la pagina si salta. Il titolo è il campo `name` se è una stringa, altrimenti l'id.
6. **Pezzo di una pagina:** `### <titolo>\n\n<content dopo il trim>`. I pezzi seguono l'ordine dei bank, poi quello degli id.
7. **Nessun pezzo:** niente.
8. **Testo.** Costanti esatte (tra parentesi la lunghezza):

   ```text
   HEADER  = "## Hindsight knowledge pages (advisory, auto-maintained)\n\n"                       (58)
   TRAILER = "\n\nUse as consultative context. Verify mutable facts against the repo."            (69)
   SEP     = "\n\n"                                                                            (2)
   MARKER  = "\n[...troncato: budget contesto]"                                                (31)
   ```

   Taglio, algoritmo di oggi da copiare alla lettera (`n` = numero dei pezzi, `max_chars` =
   `mental_models_inject_max_chars`):

   ```text
   budget = max_chars − len(HEADER) − len(TRAILER) − len(SEP) × (n − 1)
   totale = somma delle lunghezze dei pezzi
   se totale > budget:
     ratio = (budget − len(MARKER) × n) / totale
     per ogni pezzo p:
       target = len(p) × ratio, troncato verso lo zero
       se 0 < target < len(p):
         testa = i primi target caratteri di p
         se testa contiene "\n": testa = testa fino all'ultimo "\n", escluso
         p = testa senza spazi finali + MARKER
       altrimenti p resta intero
   blocco = HEADER + pezzi uniti con SEP + TRAILER
   ```

   - Lunghezze, tagli e trim contano i **code point Unicode**, come Python, non le unità UTF-16 di `.length`. Con le emoji
     il taglio cambia (vettore V2 nelle decisioni sui test).
   - Il trailer non si taglia mai: è l'ancora che il retain usa per riconoscere il blocco e non salvarlo
     (`strip_memory_block`, spec del retain).
   - Un pezzo con `target` minore o uguale a 0 resta intero. Succede solo con un tetto molto piccolo rispetto al numero
     e alla lunghezza delle pagine, e allora il blocco supera il tetto (vettore V3). È la logica di oggi e la mod la tiene:
     con il default 9500 il caso non capita. Il tetto è quindi un obiettivo dell'algoritmo, non un limite garantito.
9. **Redazione:** il blocco iniettato non si redige, come oggi: viene dal server dell'utente e va solo al modello della
   sessione. La copia nel log di debug è redatta (fondamenta §10).

### 5. Knowledge page: shadow e log

- **`shadow`:** stesse richieste e stesso testo; il gestore restituisce il risultato di `next(e)` senza cambiarlo.
- **Evento `knowledge_page`** nel log di debug, uno per gestore che lavora, in `shadow` e in `live`:
  - `mode`, `source`, `banks` (i bank risolti, nell'ordine), `ids`;
  - `outcome`: `injected` (in shadow `would_inject`), `no_target`, `not_ready`, `empty`;
  - `attempts` e `wait_ms` dell'attesa;
  - per ogni pagina chiesta a un bank: `bank`, `id`, stato HTTP o tipo di errore, `chars`, `used` oppure il motivo dello scarto;
  - `chars` del blocco, `truncated`, `ms` totali, `text` del blocco;
  - i nomi dei bank passano dalla regola dell'evento `bank` (fondamenta §10): uno slug che può portare credenziali esce
    come `[REDACTED]`.
- Il legacy non scrive eventi di log per le knowledge page: l'evento è nuovo e serve al confronto dello shadow (M5).

### 6. Failcheck: quando

- **Decisione dell'utente del 2026-10-24 (D1, ADR 0016):**
  - il controllo parte a ogni `prompt.submit` scritto dalla persona (`e.origin.kind` = `composer`, senza `isMeta`),
    comandi con `/` compresi, in una sessione con il terminale o il desktop (`$.session.surfaces()` contiene `terminal` o
    `desktop`, le sole superfici che disegnano la fascia). Non parte per i prompt che arrivano da altre origini
    (`bridge`, `sdk`, `scheduled-trigger`, `peer`, `plugin`, `task-notification` e le altre dei tipi). Il gestore chiama
    `next(e)` senza cambiare l'evento e lancia il controllo senza `await`: il prompt non aspetta. L'avviso compare nella
    fascia quando il controllo finisce (§8);
  - in `claude -p` e nei subagenti il failcheck non gira: la fascia non esiste e la mod non scrive nello store
    (fondamenta §9);
  - al massimo un controllo in volo per sessione: se il controllo precedente non è finito, il prompt nuovo non ne avvia un
    altro.
- **Oggi:** hook `UserPromptSubmit` che trattiene il prompt (timeout dell'hook 30 s) e gira anche in `claude -p`;
  l'avviso va nel contesto del modello (`additionalContext`).
- **Opzioni scartate dall'utente il 2026-10-24:** l'avviso nel contesto del modello, come oggi; una riga di avviso nella
  conversazione con `$.ui.log`, che scorre via con la conversazione.

### 7. Failcheck: operazioni fallite sul server

Logica di oggi (FC:69-141, 238-274):

1. **Bank:** l'URL del bank di scrittura, poi gli URL dei bank di lettura (fondamenta §7), senza doppioni, nell'ordine.
   Nel repo di Trinity resta solo il core. Il nome del bank nell'avviso e nelle chiavi è l'ultimo pezzo dell'URL, cioè il
   nome codificato.
2. **Finestra:** `limite = adesso − failcheck_window_hours`.
3. **Pagine di un bank:** `pagina = max(1, parte intera di failcheck_page_limit)`, `offset` da 0, una GET per pagina, in
   serie. I bank possono andare in parallelo; i record si uniscono nell'ordine dei bank. Il bank si ferma:
   - a un errore della richiesta (rete, timeout, stato non 2xx, JSON non valido o non oggetto, nome di bank `.` o `..`
     con `error: 'invalid'`, fondamenta §8): restano i record già
     raccolti;
   - a una lista `operations` assente o vuota;
   - al primo record con `created_at` valido più vecchio del limite: la lista arriva in ordine di `created_at`
     decrescente, quindi quel record e i seguenti restano fuori;
   - quando `offset` è maggiore o uguale a `total`, se `total` è un intero;
   - quando `offset` è maggiore o uguale a 1000 (tetto per bank).

   Dopo ogni pagina, `offset` aumenta del numero dei record della pagina.
4. **Record:**
   - un record senza `created_at` leggibile come data (punto 5) si salta e si conta in `malformed` nel log. Lo schema del
     server vuole sempre `created_at`, e senza data la chiave del §10 non si toglierebbe mai. Il legacy teneva il record
     con `created` vuoto, e da quel momento ogni altro record senza data dello stesso bank risultava già mostrato;
   - se `updated_at` (o, se manca, `created_at`) è valido e più vecchio del limite, il record si salta. La fermata del
     punto 3 viene prima: un'operazione nata prima del limite resta fuori anche con un retry recente (decisione
     dell'utente del 2026-11-20, ICH-564);
   - altrimenti la mod tiene `{bank, created: created_at, task_type o "?", error: error_message dopo il trim o ""}`.
5. **Date:** forma ISO 8601 con frazione di secondo di qualsiasi lunghezza e offset `Z` o `±HH:MM`. Il server manda per
   esempio `2026-10-20T04:22:17.674782+00:00`. Senza offset la data vale come UTC. Una stringa che non si legge vale come
   data assente. Il legacy, con una data senza offset, falliva tutto l'hook; `Date.parse` la leggerebbe come ora locale,
   quindi la mod non usa `Date.parse` da solo.
6. **Raggruppamento:** i record con la stessa coppia `(bank, created)` danno una riga. Vince il `task_type` con il rango
   più basso: `batch_retain` 0, `retain` 1, gli altri 9; a pari rango vince il primo. L'ordine dei gruppi è quello della
   loro prima comparsa. Sul server vero un `batch_retain` fallito e il suo `retain` hanno lo stesso `created_at`.
7. **Già mostrati:** la mod toglie i gruppi già segnalati (§10). Restano i gruppi nuovi.
8. **Gravità:** `retain` e `batch_retain` vanno tra i retain falliti, gli altri tipi tra i task di manutenzione.
9. **Riga:** `- <task_type> [bank: <bank>, <hh:mm>] — <errore>`. `<hh:mm>` sono i caratteri dall'11 al 15 di `created`,
   contati da 0 (la data è sempre leggibile, quindi lunga almeno 19 caratteri). `<errore>` sono i primi 160 code point
   di `error`.

### 8. Failcheck: avviso

- **Testo di oggi** (FC:283-304), da copiare alla lettera; l'emoji è U+26A0 U+FE0F:

  ```text
  P0 = "## ⚠️ Hindsight — anomalie rilevate\n"
  P1 = "**Retain falliti: memoria NON salvata.** Questi contenuti non sono stati memorizzati e vanno ri-sottomessi (verifica prima il credito OpenAI se l'errore e' RateLimitError):\n" + righe dei retain falliti unite con "\n"
  P2 = "\n**Task di mantenimento falliti** (di norma si auto-recuperano, nessuna perdita di dati utente):\n" + righe di manutenzione unite con "\n"
  P3 = "\n**Reranker degradato (fail-open attivo):** <N> recall senza rerank neurale tra le <hh:mm del primo> e le <hh:mm dell'ultimo> UTC — ultimo evento: <primi 160 code point del messaggio>. Il recall funziona ma in ordine RRF (qualita' ridotta). Controlla stato/crediti Voyage (VOYAGE_API_KEY) e /tmp/hs.log."
  avviso = P0, poi P1, P2 e P3 se presenti, uniti con "\n"
  ```

  - Le righe dei retain falliti: prima quelle del server, nell'ordine dei gruppi, poi quelle locali (§9).
  - `<hh:mm>` del reranker: caratteri dall'11 al 15 del `ts`.
- **Nessun avviso** se non ci sono gruppi nuovi, retain locali né reranker da segnalare.
- **Canale (D1, ADR 0016):** la fascia sopra il prompt (`ui.render` di `AbovePrompt`). Il modello non riceve l'avviso.
  Oggi il testo intero va nel contesto del modello.
- **Disegno:** la fascia non disegna il markdown, quindi la mod trasforma `avviso` con queste regole esatte:
  - le righe sono `avviso` diviso su `"\n"`, nell'ordine; una riga vuota resta una riga vuota. Fra due parti c'è quindi una
    riga vuota; fra P0 e P2 o P3, quando P1 manca, ce ne sono due, come oggi (vettori A1 e A2 nelle decisioni sui test);
  - la riga 0 perde `## ` e diventa tutta grassetto: `⚠️ Hindsight — anomalie rilevate`;
  - in ogni altra riga ogni tratto `**…**` diventa un pezzo in grassetto senza gli asterischi; il resto della riga resta
    testo normale;
  - ogni riga va a capo dentro la larghezza della fascia (`bodyColumns`);
  - sotto il testo c'è il bottone «Chiudi», con il tasto `c`. Il tasto vale solo con la fascia attiva (clic o Ctrl+X
    Tab), come i tasti `s` e `n` del consenso (ADR 0008). Mai cifre;
  - un avviso nuovo si aggiunge sotto quelli ancora aperti, separato da una riga vuota. «Chiudi» toglie tutti gli
    avvisi aperti;
  - un avviso più alto della fascia scorre dentro la fascia (`maxRows`, comportamento di Claude Code);
  - **tetto del disegno** (decisione dell'utente del 2026-11-23, ICH-244): Claude Code non disegna una fascia oltre
    100.000 caratteri serializzati, e «Chiudi» sparirebbe. Oltre 20.000 caratteri di testo degli avvisi aperti la fascia
    mostra le righe che entrano e poi `… altre <N> righe`; «Chiudi» resta. Il testo in `s:<sessionId>:fc:open` resta
    intero.
- **Fascia condivisa** (regole dell'ADR 0008):
  - la mod chiama sempre `next(e)` e mette l'avviso sotto il disegno che riceve, così blast-radius e le altre mod restano
    visibili;
  - con un sondaggio di Claude Code (`hasSurvey`) la mod cede la fascia: l'avviso aspetta e ricompare dopo;
  - la riga della mod va in fondo alla fascia, sotto le righe delle altre mod, che restano nel loro ordine
    (`AbovePromptList`, decisione dell'utente del 2026-11-23, ICH-244): un avviso alto scorre senza nascondere
    blast-radius;
  - quando la fascia porta anche una domanda di salvataggio o di ritiro (sotto la soglia del pannello, ADR 0008), la
    domanda sta sopra e l'avviso sotto. Le domande arrivano con le spec di retain e UI.
- **Avvisi aperti:** stanno nella chiave di sessione `s:<sessionId>:fc:open`, una lista di testi scritta solo dalla
  sessione stessa, in serie (fondamenta §9). Così un reload della mod non toglie l'avviso. «Chiudi» cancella la chiave. A
  fine sessione la chiave si cancella con le altre chiavi della sessione.
- **Consegnato vuol dire scritto nella fascia di una sessione**, come oggi vuol dire scritto nel contesto di una
  sessione. Se quella sessione si chiude prima che la persona legga la fascia, l'avviso non ricompare altrove.
- **Da provare nella prima issue:** il disegno nella fascia accanto a blast-radius, il grassetto e l'a capo dentro
  `bodyColumns`.

### 9. Failcheck: marker locali

Due anomalie che il server non vede. Oggi stanno nei file `hs-retain-failed.log` e `hs-reranker-degraded.log` della cache,
comuni a tutte le sessioni. La mod non legge quei file.

- **Retain non arrivato** (oggi W:1315). La spec del retain chiama `recordRetainNotArrived(messaggio)` quando la POST di
  un salvataggio senza domanda non arriva al server. Testo di oggi: `non arrivato al server — <errore>`.
  - La mod scrive una chiave `fc:local:<ts>:<id casuale>` con `{ts, msg}`; `ts` è nella forma `AAAA-MM-GGTHH:MM:SSZ`.
  - Il failcheck legge tutte le chiavi `fc:local:`. Cancella quelle con `ts` valido più vecchio del limite della
    pulizia (passo 5 del §10). Quelle nella finestra o con un `ts` illeggibile vanno tra i retain falliti, in ordine di
    `ts`, con la riga `- retain [locale, <hh:mm>] — <primi 160 code point di msg>`. Dopo l'avviso la mod le cancella
    (§10).
- **Reranker degradato** (oggi REC:302-327). La spec del recall chiama `recordRerankDegraded(messaggi)` con i testi di
  oggi: `rerank globale multi-bank fallito (<errore>)` e `risultati senza scores.reranker: reranker del server in fallback
  RRF`. Quando chiamarla lo dice la spec del recall.
  - La mod tiene una chiave per sessione, `fc:rr:<sessionId>` = `{ts: [...], msg}`. Per ogni messaggio aggiunge un `ts`
    (lo stesso per i messaggi dello stesso recall), toglie i `ts` più vecchi del limite della pulizia e tiene in `msg`
    l'ultimo messaggio. Solo la sessione stessa scrive la sua chiave, in serie (fondamenta §9). Se la lettura della
    chiave rifiuta, la chiave riparte dai `ts` nuovi: l'evento resta, si perde solo il conteggio di prima.
  - Il failcheck unisce i `ts` di tutte le chiavi `fc:rr:` nella finestra. `N` è il loro numero; primo e ultimo sono il
    più vecchio e il più recente; il messaggio è il `msg` della chiave con il `ts` più recente (a pari `ts` la prima).
  - Il failcheck segnala se ci sono eventi nella finestra e la chiave `fc:rr-notified` manca, non si legge o è più vecchia
    del limite. La pausa è uguale alla finestra: 24 h con il default. `fc:rr-notified` è un `ts` nella forma dei marker.
- **Limite della pulizia** (decisione dell'utente del 2026-11-23, ICH-245): i marker sono comuni a tutti i progetti,
  la finestra è del progetto. Come per `fc:seen:` (§10, passo 5), la mod cancella un marker o un `ts` solo quando è più
  vecchio di `adesso − max(failcheck_window_hours, 24)` ore; l'avviso, `N` e la pausa usano la finestra. Così un
  progetto con la finestra corta non cancella un'anomalia che un progetto con il default non ha ancora mostrato.
- Le due funzioni non scrivono niente se `failcheck_mode` non è `live` o se la sessione non è interattiva (fondamenta
  §9: `$.session.surfaces()` non vuoto). Non lanciano: un rifiuto dello store torna a chi chiama.
- Le chiavi `fc:` non hanno il prefisso `s:`: restano dopo la fine della sessione e dopo la pulizia delle sessioni morte
  (fondamenta §9). Così un'anomalia di una sessione chiusa compare nella sessione dopo, come oggi.

### 10. Failcheck: stato e consegna

- **Già mostrati:** una chiave per gruppo, `fc:seen:<bank>|<created>`. Il carattere `|` non compare nel nome codificato
  del bank.
- **Prima l'avviso, poi lo stato**, come oggi. La consegna è la scrittura dell'avviso in `s:<sessionId>:fc:open`, seguita
  da `$.ui.invalidate` della fascia.
- **Passi, in quest'ordine.** Al primo `set` o `delete` rifiutato la mod si ferma, non fa i passi dopo e scrive l'evento
  `failcheck` con `outcome` `state_failed` e il numero del passo. L'ordine fa sì che un errore porti al massimo a un avviso
  ripetuto al prompt dopo, mai a un'anomalia persa:
  1. scrive l'avviso in `s:<sessionId>:fc:open` (consegna). Se fallisce, `outcome` è `delivery_failed` e nulla cambia;
  2. scrive una chiave `fc:seen:` per ogni gruppo nuovo;
  3. cancella le chiavi `fc:local:` mostrate;
  4. se ha segnalato il reranker, scrive `fc:rr-notified` = adesso e poi cancella tutte le chiavi `fc:rr:`. La chiave
     della sessione del controllo fa eccezione (ICH-597): il recall della stessa sessione può scriverla dopo la lettura.
     In serie con `recordRerankDegraded` la mod la rilegge e toglie solo i `ts` letti all'inizio: senza `ts` rimasti la
     cancella, altrimenti la riscrive con quelli nuovi. Le chiavi delle altre sessioni si cancellano intere (ADR 0011);
  5. cancella le chiavi `fc:seen:` con `created` più vecchio del limite. Tutte hanno una data leggibile (§7, punto 4).
     Il passo 5 gira a ogni controllo `live` con lo store leggibile, anche senza avviso (decisione dell'utente del
     2026-11-23, ICH-244): un rifiuto senza avviso dà `state_failed` con il passo 5 e si ritenta al prompt dopo. Le
     chiavi sono comuni a tutti i progetti, quindi il limite della pulizia è `adesso − max(failcheck_window_hours, 24)`
     ore (decisione dell'utente del 2026-11-23): un progetto con una finestra corta non toglie le chiavi a quelli con il
     default. Limite noto: una finestra oltre 24 h in un altro progetto può ancora ripetere un'anomalia. Con lo stesso
     limite il passo 5 cancella poi le chiavi `fc:local:` scadute e le chiavi `fc:rr:` senza `ts` dopo il limite (§9),
     queste ultime solo se il passo 4 non le ha già cancellate tutte; per la chiave della sessione vale l'eccezione del
     passo 4.
- **Lettura rifiutata** (decisione dell'utente del 2026-11-23, ICH-244): se la lettura delle chiavi dello store per i
  «già mostrati» rifiuta, la mod salta quel prompt: nessun avviso, nessuna scrittura, `outcome` `delivery_failed`. Le
  anomalie restano sul server e compaiono al primo prompt con lo store leggibile. Vale anche per la lettura di un
  marker (ICH-245): così il passo 4 non cancella una chiave `fc:rr:` che il controllo non ha contato.
- **Chiave sparita:** una chiave che un'altra sessione cancella fra la lista delle chiavi e la lettura non c'è più, e
  non entra nell'avviso.
- **ADR 0011:** nessuna lista condivisa tra sessioni. C'è una chiave per anomalia e una chiave per sessione per il
  reranker. `fc:rr-notified` è un solo valore, non una lista: due sessioni che lo scrivono insieme scrivono tutte e due
  «adesso», quindi l'ultima scrittura non perde informazione.
- **Due sessioni insieme** possono mostrare la stessa anomalia se controllano nello stesso momento, come oggi
  (FC:253-259).
- **Crescita:** una chiave `fc:seen:` vive una finestra; le chiavi `fc:local:` e `fc:rr:` spariscono all'avviso o alla
  fine della finestra.

### 11. Failcheck: shadow e log

- **`shadow`:** stesso controllo, nessun avviso nella fascia e nessuna scrittura nello store: la mod legge i marker
  locali ma non cancella niente, nemmeno i scaduti. Senza lo stato dei «già mostrati», l'evento `failcheck` riporta a
  ogni prompt tutte le anomalie della finestra: il confronto con il legacy le conta una volta per coppia
  `(bank, created)`. Le chiavi `fc:seen:` che un progetto in `live` scrive nello stesso store non contano.
- **Al passaggio a `live`** le anomalie delle ultime 24 h che il legacy ha già mostrato possono comparire una volta nella
  fascia. Una ripetizione costa meno di un'anomalia mai mostrata: la mod non sa quali anomalie il legacy ha mostrato,
  perché non legge i suoi file.
- **Evento `failcheck`** nel log di debug, uno per controllo:
  - `mode`;
  - per ogni bank: `bank`, `pages`, `ops`, tipo di errore se c'è;
  - `raw`, `malformed`, `fresh`, `crit`, `maint`, `local` (righe locali nell'avviso), `rr_events` (eventi del
    reranker nella finestra), `rr_notify` (vero se l'avviso ha P3);
  - `outcome`: `none`, `shown`, `would_show`, `delivery_failed`, `state_failed` (con il passo);
  - `ms`, e `text` quando c'è un avviso.
- Il legacy scrive solo `failcheck_skip` (interruttore spento) e `failcheck_error` (input dell'hook non valido). Nella mod
  il primo non serve, perché con `off` non c'è log, e il secondo non esiste, perché l'evento arriva come oggetto.

### 12. Rapporto con il legacy

- **Passaggio (ADR 0002):** `knowledge_page_mode: live` nella mod e `mental_models_inject_on_start: false` in Trinity;
  `failcheck_mode: live` nella mod e `failcheck_enabled: false` in Trinity. Mai tutti e due attivi: il modello
  riceverebbe due blocchi e l'utente vedrebbe gli avvisi due volte. La knowledge page è passata il 2026-12-24 sulla VPS
  (ICH-505, `doc/passaggio-knowledge-page-ich505.md`).
- **File del legacy:** la mod non legge e non scrive `hs-failcheck-seen.json`, `hs-retain-failed.log`,
  `hs-reranker-degraded.log` e `hs-reranker-notified.ts`. Oggi recall e retain del legacy sono spenti (CFG:10-11), quindi i
  due file dei marker non ricevono righe nuove.
- **ensure-up e tunnel** restano in Trinity (`spec/00-macro.md` §4).

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno di un modulo: dato un input e le risposte delle porte finte,
  controlla l'output, le chiamate fatte, le scritture nello store e gli eventi di log. Non guarda funzioni interne.
- **Punto principale: core con `bun test`** e porte finte, approvato dall'utente il 2026-10-24. Niente rete, niente store
  vero, niente attese vere: l'orologio è finto.
  - **knowledge page**, con i comportamenti dei 5 test del legacy (`test_hindsight_mm_inject.py`: pagine in ordine, prima
    pagina assente che vale come server pronto, attesa del server, flag spento senza richieste, una sola GET per pagina)
    più questi casi:
    - stato 500 non pronto, 404 e 422 pronti; attesa finita dopo 20 s senza blocco; risposta pronta riusata come prima
      pagina;
    - guardia del budget con un `next.budget.remainingMs` finto: sotto 2000 ms la mod smette di aspettare (`not_ready`,
      motivo `budget`) e non fa altre pause;
    - pagina con `content` vuoto, nullo o non stringa; corpo non JSON; JSON non oggetto; `name` assente;
    - id doppi e id vuoti; lista vuota;
    - bank del progetto (ADR 0040): pagine definite nel file e loro ordine, nessuna richiesta al core, bank senza pagine o
      che non esiste, Trinity e fuori da git; con più bank, primo che ha il contenuto; slug nascosto nel log;
    - taglio con i vettori V1, V2 e V3; trailer intatto; tetto non valido che lascia 9500;
    - `source`: blocco con `startup`, `clear` e `compact`; niente con `resume` e `fork`.
  - **Vettori del taglio**, calcolati il 2026-10-24 con l'algoritmo del legacy:
    - **V1:** `max_chars` 300; pagina «Profilo» con `content` = le righe `riga 1 del profilo` … `riga 8 del profilo`;
      pagina «Convenzioni» con le righe `regola 1` … `regola 12`. Risultato (284 caratteri):
      `"## Hindsight knowledge pages (advisory, auto-maintained)\n\n### Profilo\n\nriga 1 del profilo\nriga 2 del profilo\n[...troncato: budget contesto]\n\n### Convenzioni\n\nregola 1\nregola 2\nregola 3\n[...troncato: budget contesto]\n\nUse as consultative context. Verify mutable facts against the repo."`
    - **V2:** `max_chars` 200; pagina «Emoji» con le righe `1 😀😀😀😀` … `10 😀😀😀😀`. Il risultato tiene le righe da 1 a
      4: `"## Hindsight knowledge pages (advisory, auto-maintained)\n\n### Emoji\n\n1 😀😀😀😀\n2 😀😀😀😀\n3 😀😀😀😀\n4 😀😀😀😀\n[...troncato: budget contesto]\n\nUse as consultative context. Verify mutable facts against the repo."`.
      Con le lunghezze in unità UTF-16 resterebbero solo le righe 1 e 2.
    - **V3:** `max_chars` 1; pagina «X» con `content` = 100 volte `x`. `target` è negativo, quindi il pezzo resta intero
      e il blocco ha 234 caratteri: `"## Hindsight knowledge pages (advisory, auto-maintained)\n\n### X\n\n<100 x>\n\nUse as consultative context. Verify mutable facts against the repo."`.
  - **Vettori dell'avviso**, calcolati il 2026-10-24 con il codice del legacy (righe di `avviso` divise su `"\n"`):
    - **A1** (P1 con una riga del server e una locale, P2 con una riga, P3 con 3 eventi tra le 07:00 e le 09:30):
      0 `## ⚠️ Hindsight — anomalie rilevate` · 1 vuota · 2 `**Retain falliti: memoria NON salvata.** Questi contenuti
      non sono stati memorizzati e vanno ri-sottomessi (verifica prima il credito OpenAI se l'errore e' RateLimitError):`
      · 3 `- batch_retain [bank: trinity-project, 04:22] — RuntimeError: Fact extraction failed` · 4 `- retain [locale,
      09:15] — non arrivato al server — timeout` · 5 vuota · 6 `**Task di mantenimento falliti** (di norma si
      auto-recuperano, nessuna perdita di dati utente):` · 7 `- consolidation [bank: trinity-project, 08:01] — boom` ·
      8 vuota · 9 `**Reranker degradato (fail-open attivo):** 3 recall senza rerank neurale tra le 07:00 e le 09:30 UTC —
      ultimo evento: risultati senza scores.reranker: reranker del server in fallback RRF. Il recall funziona ma in
      ordine RRF (qualita' ridotta). Controlla stato/crediti Voyage (VOYAGE_API_KEY) e /tmp/hs.log.`
    - **A2** (solo P2): 0 `## ⚠️ Hindsight — anomalie rilevate` · 1 vuota · 2 vuota · 3 `**Task di mantenimento
      falliti** (di norma si auto-recuperano, nessuna perdita di dati utente):` · 4 `- consolidation [bank:
      trinity-project, 08:01] — boom`.
    - Nella fascia: la riga 0 senza `## `, tutta in grassetto; i tratti tra `**` in grassetto senza asterischi; le righe
      vuote restano.
  - **failcheck:**
    - paginazione: fermata sul primo record vecchio, `total` raggiunto, `total` assente, tetto di 1000, pagina vuota,
      `failcheck_page_limit` 0 che vale 1;
    - bank irraggiungibile, stato 500, JSON non oggetto: gli altri bank continuano;
    - record saltato per `updated_at` vecchio; `created_at` vecchio che ferma il bank anche con `updated_at` recente;
    - due record senza `created_at` o con una data illeggibile: saltati, contati in `malformed`, nessuna chiave
      `fc:seen:`;
    - date con microsecondi, con `Z`, senza offset (UTC);
    - `batch_retain` e `retain` dello stesso evento in una riga; gravi contro manutenzione; taglio a 160 code point;
    - gruppi già mostrati; pulizia di `fc:seen:` dopo la finestra;
    - retain locali nella finestra e scaduti; reranker con e senza `fc:rr-notified`, dentro e fuori dalla pausa;
    - testo esatto per ogni combinazione di P1, P2 e P3, con i vettori A1 e A2;
    - un `set` o `delete` rifiutato a ciascuno dei passi da 1 a 5 del §10: la mod si ferma, al prompt dopo nessuna
      anomalia manca e al massimo un avviso si ripete;
    - avvisi aperti: un avviso nuovo si aggiunge sotto quello aperto; «Chiudi» cancella la chiave;
    - `shadow`: nessun avviso aperto e nessuna scrittura nello store;
    - `recordRetainNotArrived` e `recordRerankDegraded`: forma delle chiavi, nessuna scrittura con il flag non `live`
      o senza interfaccia, `ts` vecchi tolti a ogni scrittura.
- **Punto di bordo: mod caricata con `claude plugin test`** e `$` finto, approvato dall'utente il 2026-10-24. Pochi
  test, solo i collegamenti:
  - `classic.SessionStart` con `source` `startup`, `clear` e `compact` aggiunge il blocco ad `additionalContext` e tiene
    le voci degli hook sotto; con `resume` restituisce il risultato di `next(e)` senza richieste al server;
  - con `shadow`, `additionalContext` resta com'è e il log ha l'evento `knowledge_page`;
  - `prompt.submit` con `origin.kind` `composer` lancia il failcheck e il prompt non aspetta la fine del controllo; con
    `origin.kind` `plugin` o `scheduled-trigger`, o con `isMeta`, nessun controllo anche con il terminale collegato;
  - `ui.render` di `AbovePrompt` con un avviso aperto: il disegno ha prima il risultato di `next(e)` e poi l'avviso con
    «Chiudi»; con `hasSurvey` il disegno è solo quello di `next(e)`; la pressione di «Chiudi» toglie l'avviso;
  - dopo un reload l'avviso aperto ricompare;
  - con i flag `off` nessuna chiamata `http.fetch`, nessuna scrittura nello store, nessuna riga di log;
  - in una sessione senza interfaccia il failcheck non gira.
- **Mai** rete, server Hindsight, store o log di debug veri nei test.
- **Esempi già nel repo:** `spike/ich-194/test/` (`bun test` sul core); `spike/ich-191/tests/spike.test.ts`
  (`claude plugin test` con `$` finto); le decisioni sui test della fondamenta.
- **Comando unico:** `mise run test-mod`.

## Fuori perimetro

- ensure-up, tunnel SSH e server Hindsight.
- Creazione e aggiornamento delle knowledge page (seed, refresh, chiavi `mental_models` e `knowledge_pages`, mission):
  arrivano con gli strumenti, dopo il retain (ADR 0004).
- Le chiamate a `recordRetainNotArrived` e `recordRerankDegraded`: le aggiungono le spec di retain e recall.
- Inspector, riga di stato, pannelli e la fascia delle domande del consenso (M4). Questa spec porta solo il disegno
  dell'avviso nella fascia.
- I file del legacy e la loro pulizia.
- Il recorder del legacy (`HINDSIGHT_RECORD`).
- Ogni modifica a Trinity, compresi gli interruttori del legacy al passaggio (M6) e `inject-core-behavior.sh` (ICH-174).

## Note

- **Decisioni dell'utente del 2026-10-24:** D1 (§6 e §8, ADR 0016): l'avviso del failcheck va nella fascia sopra il
  prompt, il prompt non aspetta il controllo e in `claude -p` il failcheck non gira.
  D2 (§3, ADR 0017): le knowledge page entrano nel contesto all'avvio, dopo `/clear` e dopo la compattazione.
- **Decisione dell'utente del 2026-11-20 (ICH-564):** la spec diceva due cose diverse su un'operazione nata prima
  della finestra e ritentata dentro la finestra. Vale il §7.3: il bank si ferma al primo `created_at` vecchio, e
  l'operazione non si segnala. Scartato: leggere le pagine oltre la finestra (fino a 1000 record per bank a ogni
  prompt) per trovare i retry recenti. Non provato: quale delle due letture fa il legacy (clean room).
- **Differenze dal legacy coperte da ADR:** avviso fuori dal contesto, controllo senza attesa, niente failcheck in
  `claude -p`, solo i prompt scritti dalla persona (ADR 0016); knowledge page anche dopo `/clear` e dopo la compattazione (ADR 0017);
  dati fuori contratto (ADR 0018, decisa il 2026-10-25 con la spec del recall): regole di validità più strette su
  quattro chiavi (`mental_models_inject_ids`, `mental_models_inject_max_chars`, `failcheck_window_hours`,
  `failcheck_timeout`), titolo dall'id se `name` non è una stringa (oggi con `null` il titolo era `None`), `content` non
  stringa saltato (oggi l'hook falliva), JSON non oggetto da `/operations` trattato come errore del bank (oggi l'hook
  falliva), record senza `created_at` leggibile saltato (oggi finiva in un gruppo con `created` vuoto, mai potato).
- **Riferimento del legacy per le pagine:** non il tag `legacy-baseline` ma il commit Trinity `1dd02b8` (2026-11-21), per i
  bank e gli id delle knowledge page (ADR 0040, ICH-798).
- **Differenze di meccanismo, senza ADR:** gestore `classic.SessionStart` della mod al posto dello script; `next(e)`
  avviato prima dell'attesa; altre pagine in parallelo; id codificato nell'URL; data senza offset letta come UTC (oggi
  l'hook falliva); stato in `$.store` con una chiave per anomalia e passi che si fermano al primo errore; shadow senza
  stato, con una possibile ripetizione al passaggio a `live`; guardia sul budget dell'hook, che in un caso limite chiude
  l'attesa prima dei 20 s; eventi di log nuovi.
- **Testo dell'avviso:** cita `VOYAGE_API_KEY` e `/tmp/hs.log` come oggi. La mod legge la sua chiave Voyage da
  `voyage_api_key`, ma il reranker del server usa ancora `VOYAGE_API_KEY`. Il 2026-10-24 sulla VPS `/tmp/hs.log` non
  esiste. Cambiare il testo è una scelta che passa da un'ADR.
- **Da provare nella prima issue:** `classic.SessionStart` con `clear` e `compact` arriva alla mod (la mod `forget`
  legge già `compact`); il tempo proprio di `classic.SessionStart` fermo durante le pause mentre `next(e)` è in volo, e
  la guardia sul budget (§3); se Claude Code
  aspetta la fine di `SessionStart` prima di mandare il primo prompt; l'avviso nella fascia accanto a blast-radius (§8).
- **Limite noto:** le richieste che perdono la gara con il timeout restano in volo fino a 30 s (fondamenta §8).
