# Spec — Interfaccia della mod `hindsight-mod`

Milestone: M4 — Native Control UI · Area: UI · Stato: approvata (2026-10-27) · Issue: ICH-193, spec su Linear ICH-233 ·
ADR: 0002, 0005, 0006, 0007, 0008, 0009, 0011, 0013, 0016, 0020, 0036

Fonti: `PLAYBOOK.md` §3, §6 (M4) e allegato B.E; `spec/00-macro.md` §4; `spec/fondamenta/spec.md` (§2, §5, §9, §10);
`spec/knowledge-page-failcheck/spec.md` (§8, §10); `spec/recall/spec.md` (§12); `spec/retain/spec.md` (§1, §10,
§12–§14); `spec/retain/us-01-domanda-consenso.md` (D1, D4); `doc/spike-ich191.md` §3, §6, §7;
`memory/reference_api-mod-verificate.md`; issue ICH-165 (pannello di debug) e ICH-172 (pannello delle impostazioni); tipi
di Claude Code 2.1.310 (`AbovePrompt`, `Pane`, `InputProps`, tabelle degli elementi per superficie, `$.ui.status`,
`$.config`, `$.ui.mount`).

La UI non porta logica del legacy: il legacy chiede in chat e mette il debug nel contesto. Questa spec non ha vettori del
legacy; i testi esatti vengono dalle spec delle altre aree o sono nuovi e stanno qui.

## Problema

Le spec di retain, recall e failcheck spostano il consenso e gli avvisi fuori dalla chat, ma lasciano alla UI il disegno.
Senza la UI:

- il retain non può chiedere niente: `RetainUiPort.available()` resta falso e una memoria incerta, senza context o
  smentita non si salva e non si ritira mai (spec del retain §10);
- la persona non sa quante domande aspettano una risposta e le perde a fine sessione senza avviso;
- dopo Ctrl+C, `/clear`, un terminale chiuso o un crash le domande spariscono in silenzio;
- i dati di debug (candidate, punteggi, verdetti, memorie iniettate, tempi) stanno solo nel file JSONL: oggi il legacy li
  metteva nel contesto, e l'ADR 0009 li ha tolti;
- la config si cambia solo da `/config` o a mano, e la persona non vede quale valore vale davvero quando il file del
  progetto ne cambia uno (ICH-172).

## Soluzione

La mod disegna l'interfaccia fuori dal contesto del modello:

- **Pannello delle domande:** a ogni domanda di salvataggio o di ritiro la mod apre da sola il pannello
  `hindsight-domande`, con il contenuto, il campo del context e i bottoni Sì / No (ADR 0006, 0008, 0020). Le domande
  stanno in fila, una alla volta, con «1 di 3» (ADR 0007).
- **Fascia:** sotto la soglia del pannello (144 colonne, 110 dopo la prima apertura della persona) la domanda va nella
  fascia sopra il prompt, con l'inizio della memoria, Sì, No e «Apri il pannello». La fascia porta anche gli avvisi del
  failcheck e l'avviso delle domande perse, sotto la domanda, con un solo «Chiudi» (ADR 0008, 0016).
- **Riga di stato:** `Hindsight: N domande aperte` sotto il prompt finché ci sono domande (ADR 0007).
- **Fine sessione:** con domande aperte il primo `/exit` si ferma, apre il pannello e dice che uscendo le domande si
  scartano; il secondo `/exit` esce. Dopo Ctrl+C, `/clear`, terminale chiuso o crash, la sessione dopo mostra nella
  fascia quante domande sono andate perse (ADR 0007).
- **Inspector:** `/hindsight-debug` apre un pannello con gli eventi di debug della sessione, gli stessi del log (ADR
  0009, ICH-165). Con `debug_panel: auto` il pannello si apre anche da solo.
- **Impostazioni:** `/hindsight-impostazioni` apre un pannello con tutte le chiavi della mod, divise in schede per area; un clic o un
  campo cambia il valore in `/config`, e il valore vale subito (ICH-172).

La UI non ha un flag suo: il pannello delle domande e la riga di stato lavorano quando il retain scrive domande, cioè
con `retain_mode: live`. I comandi esistono sempre, anche con le funzioni `off`.

## User story

1. Come utente, voglio che una domanda di salvataggio o di ritiro compaia a fine turno senza che io la chieda, così non devo ricordarmi di guardare.
2. Come utente, voglio vedere nel pannello tutta la memoria da salvare, così decido sul contenuto.
3. Come utente, voglio vedere nel pannello il context della memoria in un campo che posso cambiare prima di Sì (ADR 0020).
4. Come utente, voglio sapere se il context viene dal modello o da repo e branch, così capisco quanto fidarmi della riga.
5. Come utente, voglio vedere nel pannello le memorie da ritirare, con il bank e il motivo, prima di rispondere.
6. Come utente, voglio rispondere con un clic su Sì o No, o con i tasti `s` e `n` quando il pannello ha il focus (ADR 0008).
7. Come utente, voglio che il pannello aperto dalla mod non prenda il focus, così una lettera del prossimo prompt non risponde per errore.
8. Come utente, voglio una domanda alla volta, con «1 di 3», nell'ordine in cui la mod le ha create (ADR 0007).
9. Come utente, voglio che dopo una risposta compaia la domanda dopo, e che dopo l'ultima la mod chiuda il pannello, così Claude Code ricorda la soglia di 110 colonne (ADR 0008).
10. Come utente, voglio che con il terminale stretto la domanda compaia nella fascia sopra il prompt, con l'inizio della memoria, Sì, No e «Apri il pannello» (ADR 0008).
11. Come utente, voglio vedere nella fascia anche il context che Sì salverà, così non salvo una cornice che non ho visto.
12. Come utente, voglio che «Apri il pannello» apra il pannello a ogni larghezza e porti la soglia a 110 colonne (ADR 0008).
13. Come utente, voglio che la domanda passi dalla fascia al pannello quando allargo il terminale.
14. Come utente, voglio che la domanda nella fascia non nasconda blast-radius e le altre mod della fascia (ADR 0008).
15. Come utente, voglio che la mod ceda la fascia a un sondaggio di Claude Code e la riprenda dopo.
16. Come utente, voglio che nella fascia la domanda stia sopra gli avvisi del failcheck (ADR 0016).
17. Come utente, voglio che chiudere il pannello a mano non scarti la domanda, così un clic sbagliato sulla crocetta non mi fa perdere una memoria (D3).
18. Come utente, voglio aprire le domande aperte quando voglio con `/hindsight-domande`, anche dove la fascia non c'è.
19. Come utente, voglio una riga di stato con il numero di domande aperte, così so che qualcosa aspetta me (ADR 0007).
20. Come utente, voglio che la riga di stato sparisca quando non ci sono domande (D2).
21. Come utente, voglio che il primo `/exit` con domande aperte si fermi e mi dica che uscendo le scarto (ADR 0007).
22. Come utente, voglio che il secondo `/exit` esca davvero, così la mod non mi tiene in una sessione.
23. Come utente, voglio che una domanda nuova dopo l'avviso faccia fermare di nuovo `/exit`, così non perdo una domanda che non ho visto.
24. Come utente, voglio che dopo Ctrl+C, `/clear`, terminale chiuso o crash la sessione dopo mi dica quante domande sono andate perse (ADR 0007).
25. Come utente, voglio che l'avviso delle domande perse resti nella fascia finché lo chiudo, come gli avvisi del failcheck (ADR 0016).
26. Come utente, voglio un solo «Chiudi» per tutti gli avvisi della fascia, così due bottoni non litigano per il tasto `c`.
27. Come utente, voglio che un reload della mod non tolga domande, pannello, riga di stato e avvisi aperti.
28. Come utente, voglio che la domanda funzioni sul terminale, sul desktop, in VS Code e su mobile, ognuno con quello che sa disegnare.
29. Come utente su mobile, voglio vedere il context come testo e salvare con Sì, anche se il campo di testo lì non esiste ancora.
30. Come utente, voglio che domanda, risposta, avvisi e debug non entrino mai nel contesto del modello (ADR 0006, 0009).
31. Come utente, voglio che in `claude -p` e nei subagenti la UI non disegni niente e non scriva niente nello store.
32. Come utente, voglio aprire con `/hindsight-debug` un pannello con gli eventi di debug della sessione: recall, gate, Jev, salvataggi, domande, knowledge page, failcheck (ADR 0009, ICH-165).
33. Come utente, voglio che l'Inspector si aggiorni da solo quando arriva un evento nuovo.
34. Come utente, voglio che con `debug_panel: auto` l'Inspector si apra da solo al primo evento della sessione, senza coprire una domanda e senza riaprirsi dopo che l'ho chiuso (D1).
35. Come utente, voglio che l'Inspector mostri anche gli eventi di `shadow`, così confronto la mod con il legacy durante M5.
36. Come utente, voglio che l'Inspector contenga solo testi redatti, come il log (ADR 0013).
37. Come utente, voglio aprire con `/hindsight-impostazioni` un pannello con tutte le chiavi della mod, divise in schede per area, così trovo subito quella che cerco (ICH-172, D4).
38. Come utente, voglio cambiare con un clic un valore fisso e scrivere un numero, un testo o una lista nel suo campo, con lo stesso controllo di validità della config.
39. Come utente, voglio che dopo un cambio il pannello resti sulla stessa scheda.
40. Come utente, voglio che un valore cambiato nel pannello valga subito, senza riavviare Claude Code.
41. Come utente, voglio vedere nel pannello quando il file del progetto cambia un valore, così capisco perché il mio clic non ha effetto.
42. Come utente, voglio che le chiavi segrete non compaiano mai nel pannello, solo come «impostata» o «vuota».
43. Come utente, voglio che il pannello del recall abbia lo stesso stile del pannello delle domande, così riconosco subito una domanda della mod.
44. Come area retain, voglio che `RetainUiPort.available()` sia vero nelle sessioni con un'interfaccia, così il retain chiede.
45. Come area retain, voglio che la UI mandi il testo del campo solo dove il campo c'era, così il context della domanda vale altrove (spec del retain §13).
46. Come area fondamenta, voglio passare alla UI il numero di domande delle sessioni morte, così l'avviso non è compito mio.
47. Come area failcheck, voglio che la fascia disegni i miei avvisi sotto la domanda, con il mio «Chiudi».
48. Come sviluppatore, voglio i testi e le regole della UI nel core, senza `$`, così li provo con `bun test`.
49. Come sviluppatore, voglio provare fascia e pannelli con `$.ui.mount` sulle quattro superfici, così un disegno che una superficie non sa fare fallisce nel test.
50. Come revisore, voglio che nessun test usi la rete, il server Hindsight, lo store vero, il log vero o `/config` vero.

## Decisioni di implementazione

### 1. Moduli

- **Core**, senza import di `claude-code`: un modulo `ui` che calcola cosa disegnare dallo stato. Riceve le domande di
  `openQuestions`, le righe di `$.config.list()`, il catalogo delle chiavi della fondamenta (§5: tipo, validità, chiavi
  `sensitive`) con la scheda di ognuna (§13), la config effettiva, gli eventi del log e la superficie, e restituisce
  una vista: testi, righe, bottoni con chiave e tasto, campo del context. Calcola anche la regola di `/exit`, il testo
  della riga di stato e il testo dell'avviso delle domande perse.
- **Modulo di hook**, l'unico che conosce `$`: traduce la vista in elementi (`Box`, `Text`, `Button`, `Input`, `Code`),
  apre e chiude i pannelli, scrive la riga di stato, registra i comandi e risponde agli eventi `ui.press`, `ui.input`,
  `ui.close`, `command.run` e `session.end`.
- **Gestori aggiunti:**

  | Evento | Cosa fa la UI |
  |---|---|
  | `ui.render` di `Pane` | disegna `hindsight-domande`, `hindsight-debug` e `hindsight-impostazioni` (§4, §5, §12, §13) |
  | `ui.render` di `AbovePrompt` | estende il gestore del failcheck: domanda sopra, avvisi sotto (§7, §8) |
  | `ui.press`, `ui.input`, `ui.close` | risposte, campo del context, chiusura a mano (§6, §9) |
  | `command.run` | `/exit` con domande aperte (§11) e i tre comandi della mod (§3) |
  | `session.start`, `prompt.submit` | ricalcola la riga di stato dopo un reload o `/clear`; raccoglie le domande perse (§11) |
  | `session.end` | un solo gestore della mod, in ordine: la UI conta le domande e scrive `ui:lost:`, poi la fondamenta svuota il log e cancella le chiavi della sessione, poi `next(e)` (§11) |

- **Porte verso le altre aree:**
  - `RetainUiPort` del retain (§1 della spec del retain): `available()` è vero se `$.session.surfaces()` non è vuoto. Il
    retain la chiama solo nel lavoro di un `turn.complete` del main loop (spec del retain §3), quindi il controllo di
    `agentId` resta suo. `changed()` ridisegna e apre il pannello (§4); `log(riga)` resta `$.ui.log(riga)`;
  - `recordLostQuestions(sessionId, n, life?)` per la pulizia delle sessioni morte della fondamenta (§9 della
    fondamenta, §11 qui): `life` è il `seenAt` della scheda morta, assente per una sessione orfana (ICH-650);
  - un ascoltatore nel log di debug della fondamenta (§10 della fondamenta): riceve ogni evento già redatto, anche con
    `debug_log_enabled: false`, e lo passa all'Inspector (§12). L'ascoltatore non tocca `$.fs`.
- **Una chiave di config nuova:** `debug_panel` (§12). Nessun flag: la UI non sostituisce una funzione del legacy.

### 2. Superfici

Dai tipi 2.1.310: la fascia (`AbovePrompt`) esiste solo sul terminale e sul desktop; il pannello (`Pane`) su ogni
superficie collegata; mobile non ha `Input` né `Select`. Nei tipi 2.1.335 la tabella di mobile ha `Input`, ma un'app
che non lo ha nominato in `draws` riceve un Box vuoto e l'hook non può saperlo: su mobile il context resta testo
(ICH-261).

| Superficie | Fascia | Pannello | Campo del context |
|---|---|---|---|
| `terminal` | sì | sì | sì |
| `desktop` | sì | sì | sì |
| `vscode` | no | sì | sì |
| `mobile` | no | sì | no: il context è testo |

- Dove la fascia non c'è, la domanda aspetta il pannello: la persona lo apre con `/hindsight-domande`, che lo colloca a
  ogni larghezza perché lo chiede la persona.
- Su mobile Sì salva con il context della domanda, senza `context` nella risposta (ADR 0020, spec del retain §13).
- Senza superfici (`claude -p`) la UI non disegna e non scrive nello store; `available()` è falso.

### 3. Stile comune e comandi

- **Titolo:** `Hindsight` in grassetto, nella prima riga di ogni pannello e di ogni blocco della fascia. Il titolo del
  pannello per Claude Code (`title` di `$.ui.open`, visibile solo con più pannelli aperti) è `Hindsight` per le domande,
  `Hindsight · debug` e `Hindsight · impostazioni`.
- **Bottoni del consenso:** `Sì` con il tasto `s`, `No` con il tasto `n`, in quest'ordine, su una riga. Mai cifre (ADR
  0008). Il pannello del recall usa gli stessi bottoni e lo stesso titolo (spec del recall §12, contenuto invariato).
- **Testo secondario** (context, motivo, righe di aiuto) in `dimColor`. Niente markdown, niente emoji: l'unica emoji è
  quella dell'avviso del failcheck, che resta come oggi. Nel pannello del recall la riga di aiuto è `Senza risposta
  entro 60 s il prompt parte senza memorie.`: stesso testo, attenuato (review di ICH-260).
- **Tasti nella fascia:** `s`, `n`, `p` («Apri il pannello»), `c` («Chiudi», del failcheck). Valgono dopo un clic o
  Ctrl+X Tab. Replay usa `r` e `h` nella fascia; i suoi `p`, `n` e `c` stanno nel suo pannello e valgono solo con il suo
  focus.
- **Comandi**, senza prefisso (spike ICH-191 §7). Claude Code mostra la risposta con `hindsight-mod: ` davanti, quindi i
  testi non cominciano con «Hindsight»:

  | Comando | `description` | Cosa fa | Risposta |
  |---|---|---|---|
  | `/hindsight-impostazioni` | `Impostazioni della memoria Hindsight` | apre `hindsight-impostazioni` (§13) con `focus: true` | `impostazioni aperte.` |
  | `/hindsight-domande` | `Domande aperte della memoria Hindsight` | apre `hindsight-domande` con `focus: true` se ci sono domande | `<N> domande aperte.` / `1 domanda aperta.` / `nessuna domanda aperta.` / `domande non lette: riprova.` |
  | `/hindsight-debug` | `Eventi di debug della memoria Hindsight` | apre `hindsight-debug` (§12) | `debug aperto.` |

  Senza superfici la risposta è `nessuna interfaccia in questa sessione.` e nessun pannello si apre.

  `/hindsight-debug` non prende il focus (§12): se l'Inspector è già aperto dietro un'altra scheda, il comando risponde ma
  non lo porta davanti, e serve un clic sulla scheda. Se `$.ui.open` rifiuta non risponde `debug aperto.`: scrive
  `ui_error` con `where: open` e passa l'evento (assunzioni approvate con il piano di ICH-265).
  `/hindsight-impostazioni` fa lo stesso quando `$.ui.open` rifiuta; prende il focus, così Tab e Invio scelgono subito la
  scheda (assunzioni approvate con il piano di ICH-266).

  Il comando delle impostazioni si chiamava `/hindsight` (D4). **Decisione dell'utente del 2027-01-01:** si chiama
  `/hindsight-impostazioni`, perché Claude Code rifiuta di registrare un comando con il nome breve di una skill di un
  plugin, e `trinity:hindsight` occupa `/hindsight` (provato dal vivo, 2.1.358). Scartati: `/hindsight-config`;
  rinominare la skill.

  La risposta porta `isTextDisplayOnly: true`: è per la persona e resta fuori dalle richieste al modello (ADR 0006,
  review di ICH-260). Lettura delle domande e apertura del pannello stanno nella stessa coda delle riletture del §4:
  la chiusura per un'ultima risposta arrivata insieme al comando viene dopo l'apertura. Se lo store rifiuta una lettura
  (`keys` o una `get`), il comando non ha un conteggio da dare: risponde `domande non lette: riprova.`, anche questo
  solo per la persona, scrive `ui_error` con `where: command` e non apre il pannello (**decisione dell'utente del
  2026-12-03**, terza review di ICH-260; scartati un testo più lungo e il solo `next(e)`, che mostra il messaggio di
  Claude Code per un comando senza risposta).

  La mod registra i comandi al primo `session.start` o `prompt.submit` dopo ogni caricamento: all'avvio della REPL
  `session.start` può non arrivare (ICH-573). Un rifiuto di `$.command.register` va in `ui_error` (§15) e l'evento dopo
  riprova.

### 4. Pannello delle domande: apertura e chiusura

- **Id:** `hindsight-domande`, diverso da `hindsight-recall` (spec del recall §12). I due pannelli possono stare aperti
  insieme: Claude Code mostra quello aperto per ultimo e l'altro come scheda.
- **Apertura della mod:** a ogni `changed()` che porta una domanda nuova o rimessa (POST o PATCH fallita), la mod chiama
  `$.ui.open({ id: "hindsight-domande", title: "Hindsight" })` senza `focus`. Nessuna azione della persona sta dietro
  l'apertura, quindi il pannello compare da 144 colonne, da 110 se la persona l'ha aperto almeno una volta (ADR 0008).
  Sotto la soglia il pannello resta aperto in attesa (`isPlaced: false`) e la domanda va nella fascia (§8).
  Una domanda è nuova quando il suo id non era tra le domande aperte alla rilettura prima, né tra quelle del disegno
  su cui la persona ha premuto: così dopo un reload le domande già nel pannello non valgono come nuove. Una domanda è
  rimessa quando la risposta che l'aveva tolta la riscrive dopo la richiesta fallita: la mod lo sa dalla risposta
  stessa, senza dedurlo da due riletture. Le riletture, con l'apertura o la chiusura che decidono, vanno una alla
  volta, così una chiusura decisa su una lista vecchia non arriva dopo l'apertura per una domanda rimessa. Il nuovo
  disegno invece parte subito a ogni `changed()`, fuori da quella coda (ICH-260 e la sua review).
- **Senza focus:** la mod non dà mai il focus al pannello quando lo apre da sola, così una lettera del prompt non risponde
  per errore. I tasti `s` e `n` valgono dopo un clic sul pannello o con Ctrl+X Tab. Ctrl+X Tab porta il focus prima
  alla fascia, se ha righe, e poi al pannello: con una riga qualunque nella fascia (di un'altra mod, per esempio
  `prompt-rail` dopo un turno, o gli avvisi della mod con `Chiudi`, §7) servono due Ctrl+X Tab. Dopo il primo, `s` esce dalla fascia e finisce nel prompt, perché con il pannello in
  vista la fascia non ha i bottoni della domanda (§7). **Decisione dell'utente del 2026-12-12, ICH-662:** si corregge
  la spec, il codice non cambia (`doc/prova-ich662.md`).
- **Apertura della persona:** `/hindsight-domande`, «Apri il pannello» nella fascia e la guardia di `/exit` (§11)
  chiamano `$.ui.open` con `focus: true` dentro il comando o la pressione. Il pannello compare a ogni larghezza e Claude
  Code porta la soglia di questo id a 110 colonne anche nelle sessioni dopo (`pluginPanes.asked`).
- **Chiusura della mod:** quando `openQuestions` è vuoto dopo una risposta, la mod chiama `$.ui.close`. Così la persona
  non lo chiude a mano e Claude Code non dimentica la soglia di 110 colonne (ADR 0008). La lista vale come vuota solo
  con una lettura completa: se `keys` o una `get` dello store rifiutano, la mod lascia il pannello com'è, tiene come
  già viste le domande che aveva visto e scrive `ui_error` con `where: changed` (review mirata di ICH-260). Per lo
  stesso motivo della soglia la mod chiude il pannello a `session.end`, quindi anche a `/clear` (**decisione
  dell'utente del 2026-12-03, ICH-260**): le domande della sessione si scartano lì, e il pannello, che resta dopo `/clear`, sarebbe vuoto. Questa chiusura non
  aspetta e un suo rifiuto non scrive niente: il log si sta chiudendo. Sta nella coda delle riletture: un'apertura già
  partita finisce prima e non lascia il pannello aperto e vuoto. Se un evento della sessione nuova è arrivato
  prima del `session.end` della vecchia, il pannello è già della sessione nuova: lo decide la sua rilettura, che lo
  tiene con le sue domande e lo chiude senza (review di ICH-260).
- **Chiusura della persona** (crocetta o Ctrl+X X, `ui.close` con origine `person`), **decisione dell'utente del
  2026-10-27 (D3):** chiudere vuol dire «dopo». La domanda resta aperta e va nella fascia; la riga di stato la conta; la
  mod non apre di nuovo il pannello fino alla domanda nuova o a un'apertura della persona. Claude Code torna alla soglia
  di 144 colonne (ADR 0008). Il pannello non ha `closeOnEscape`. Scartata la chiusura che vale No, come nel pannello del
  recall: lì la domanda ferma il prompt, qui un errore farebbe perdere una memoria.
- **Reload:** se `$.ui.panes()` elenca ancora il pannello, il modulo nuovo lo ridisegna dallo store. Se il pannello non
  c'è più, la mod non lo riapre da sola, come dopo una chiusura (D3): la domanda va nella fascia e la riga di stato la
  conta. I tipi dicono che un modulo ricaricato ritrova il pannello rimasto aperto, ma non che il pannello resti: da
  provare. Il disegno del pannello legge lo store a ogni `ui.render`, anche prima del primo evento dopo il reload, e la
  mod apre il pannello solo per una domanda nuova o rimessa e per un'apertura della persona. Solo la fascia legge
  `$.ui.panes()`, a ogni disegno (§7); il gestore di `ui.close` di questo pannello ridisegna la fascia dopo la chiusura
  della persona e non risponde alla domanda (ICH-262).
- **Origine `unload`:** nessuna azione; le domande restano nello store.

### 5. Pannello delle domande: contenuto

Una domanda alla volta: la prima di `openQuestions(sessionId)`, che è già in ordine (`createdAt`, poi id). I testi delle
domande vengono dalla spec del retain (§12, §14).

**Salvataggio:**

```text
Vuoi che salvi questa memoria?                    grassetto; con N > 1, in più dim " (1 di N)"
<preview intera, a capo dentro bodyColumns>
                                                  riga vuota
Context: [campo con il context]                   Input, una riga (§6); su mobile testo "Context: <context>"
<etichetta>                                       dim, solo se contextSource non è "gate"
                                                  riga vuota
[Sì]  [No]
Le domande senza risposta si scartano a fine sessione.          dim
```

- Etichette (spec del retain §14): `explicit` → `indicato da te`; `proposal` → `proposto dal modello`; `fallback` →
  `ricavato da repo/branch`.
- Dove il context è testo (su mobile) la riga `Context: <context>` sta in dim e mostra il context su una riga: ogni
  sequenza di `\r` e `\n` diventa uno spazio solo sullo schermo, la POST usa il context intero della domanda
  (**decisione dell'utente del 2026-12-03, ICH-260**). Il campo mostra il context su una riga allo stesso modo (§6).
- **Altezza** (ICH-662, `doc/prova-ich662.md`): sopra il prompt Claude Code dà al pannello l'altezza che la persona ha
  scelto e che conserva in `~/.claude.json` (`pluginPanes.inlineRows`, comune a tutti i pannelli); senza quella, un
  terzo dello spazio. `rows` di `$.ui.open` non vale contro l'altezza conservata. Con 5 righe si vedono solo il
  titolo, la domanda e la preview: con il focus le frecce scorrono fino al campo e ai bottoni, e `s` e `n` rispondono
  anche con i bottoni sotto il bordo. In fullscreen da 110 colonne il pannello sta a destra a tutta altezza.
  **Decisione dell'utente del 2026-12-12:** solo documenti, la mod non chiede `rows`.

**Ritiro:**

```text
Ritiro la memoria contraddetta?                   con più memorie: "Ritiro le memorie contraddette?"; " (1 di N)" come sopra
«<testo, clip a 300>» (bank <bank>)               una riga per memoria, nell'ordine
Motivo: <reason>
                                                  riga vuota
[Sì]  [No]
Le domande senza risposta si scartano a fine sessione.          dim
```

- `clip` è quello della spec del retain (§5): oltre il limite i primi 299 caratteri più `…`.
- La UI conta, mette in fila e disegna solo le domande di `openQuestions`: pannello, fascia, «1 di N», riga di stato,
  guardia di `/exit` e domande perse usano la stessa lista. Una chiave con una forma non valida non arriva alla UI: la
  toglie `openQuestions` (spec del retain §12).

### 6. Campo del context

- `Input` con `key` `context`, `label` `Context`, una riga (`rows` assente), `value` = la bozza della domanda, se c'è,
  altrimenti `context` della domanda su una riga (§5). Sul terminale Claude Code aggiunge `: ` dopo la `label`, quindi
  il campo si legge `Context: …` come la riga di testo; con la `label` `Context: ` si leggeva `Context: : …`
  (**decisione dell'utente del 2026-12-12, ICH-662**; sul desktop e su VS Code da provare).
- **Bozza:** ogni `onInput` salva il testo come bozza della domanda, in memoria del modulo, per id. Un reload perde la
  bozza; una risposta la perde quando prende la domanda dallo store, mentre una pressione che non fa niente (disegno
  vecchio, Sì durante la scrittura che crea la domanda, §9) la lascia. Dopo una POST fallita la domanda torna con il
  context scelto (spec del retain §13), quindi il campo mostra il testo della persona.
- **Invio** (`onSubmit`, tasto Invio nel campo): la mod salva la bozza e porta il focus su `Sì` con `$.ui.focus`. Invio
  non salva la memoria: serve `Sì`. Un `{ deny }` di `$.ui.focus` non cambia niente; un rifiuto va in `ui_error` con
  `where: focus` (§15).
- **Sì nel pannello** con il campo disegnato e cambiato: `answerQuestion(sessionId, id, "yes", testo)`, dove `testo` è
  il testo del campo di quella superficie (la bozza al disegno, poi quello che la persona scrive lì) con ogni sequenza
  di `\r` e `\n` sostituita da uno spazio. Una bozza scritta su un'altra superficie parte solo da un disegno che la
  mostra (review di ICH-261, #3). Il retain toglie gli spazi ai bordi, redige e
  decide se il context è `explicit` (spec del retain §13). Con il campo non cambiato, cioè senza bozza o con la bozza
  che su una riga e senza spazi ai bordi è il context della domanda su una riga (gli spazi ai bordi li toglie anche il
  retain; review di ICH-261, #2), Sì risponde come senza campo: la POST usa il context intero
  della domanda, con la sua etichetta (**decisione dell'utente del 2026-12-04, ICH-261**: un context su più righe non
  toccato non arriva su una riga marcato `indicato da te`, come vuole la decisione A4 del §5).
- **Sì senza campo** (fascia, mobile): `answerQuestion(sessionId, id, "yes")`, senza `context`.
- **Ritiro:** nessun campo.

### 7. Fascia: composizione

Un solo gestore `ui.render` di `AbovePrompt` nella mod. Il failcheck lo crea in M3 per i suoi avvisi (spec «knowledge
page e failcheck» §8); la UI lo estende in M4.

1. Con `hasSurvey` vero il gestore restituisce `next(e)` e basta (ADR 0008).
2. Altrimenti chiama sempre `next(e)` e mette sotto il disegno ricevuto, in quest'ordine:
   1. il blocco della domanda (§8), se ci sono domande e il pannello `hindsight-domande` non è in vista;
   2. il blocco degli avvisi: prima gli avvisi del failcheck (`s:<sessionId>:fc:open`), poi l'avviso delle domande perse
      (`s:<sessionId>:ui:open`, §11), separati da una riga vuota, con un solo bottone `Chiudi` (tasto `c`) in fondo.
      `Chiudi` cancella le due chiavi.
3. Senza blocchi il gestore restituisce il disegno di `next(e)` com'è.

- **Pannello in vista** vuol dire: `$.ui.panes()` ha `hindsight-domande` con `isPlaced` vero. Un pannello chiuso o in
  attesa non è in vista, e la domanda va nella fascia. Un pannello collocato ma dietro un'altra scheda conta come in
  vista: i tipi fanno partire `ui.render` per i props, la larghezza, il load e `$.ui.invalidate`, non per un cambio di
  scheda, quindi la mod non lo vede. La scheda «Hindsight» e la riga di stato dicono che la domanda c'è.
- **Ridisegni:** la fascia si ridisegna da sola quando cambia la larghezza del terminale, e a ogni disegno rilegge
  `$.ui.panes()`. In più la mod chiama `$.ui.invalidate("ui.render")` dopo ogni `changed()`, dopo ogni esito di
  `$.ui.open` e `$.ui.close` (anche un rifiuto), dopo `ui.close` della persona e quando il disegno del pannello trova il
  pannello appena collocato. Il disegno del pannello chiama `invalidate` solo al passaggio da non collocato a collocato,
  non a ogni disegno, così non ridisegna sé stesso all'infinito. Lo stato «pannello collocato» (§14) diventa vero al
  primo disegno del pannello e torna falso quando la mod o la persona chiudono il pannello e quando `$.ui.open`
  risponde `isPlaced: false`. La fascia non lo cambia (ICH-262, scelta tecnica approvata con il piano). Limite: se il
  terminale si stringe dopo che il pannello era collocato, e poi si allarga, la domanda può restare anche nella fascia
  fino al ridisegno dopo.
- La fascia segue la vista della conversazione (`view`) senza differenze: le domande sono della sessione.

### 8. Fascia: domanda

Quattro righe, ognuna tagliata in fondo (`wrap: "truncate-end"`) dentro `bodyColumns`:

```text
Hindsight · 1 di N — Vuoi che salvi questa memoria?        "Hindsight" in grassetto; con N = 1 solo "Hindsight — …"
<preview>                                                   ritiro: «<testo della prima memoria>» (bank <bank>)
Context: <context> (<etichetta>)                            dim; ritiro: "Motivo: <reason>"; "(<etichetta>)" solo se contextSource non è "gate"
[Sì]  [No]  [Apri il pannello]
```

- La domanda del ritiro usa il testo della domanda con una o più memorie, come nel pannello.
- Preview e testo della memoria stanno su una riga, come il context (§5): ogni sequenza di `\r` e `\n` diventa uno
  spazio, così un a capo non allunga la fascia oltre le sue quattro righe (review di ICH-262, #2). Il pannello li
  mostra interi.
- La riga del context nella fascia è una scelta della spec: l'ADR 0008 elenca inizio della memoria, Sì, No e «Apri il
  pannello»; la riga in più mostra cosa salva Sì, perché nella fascia il campo non c'è.
- `Apri il pannello` (tasto `p`) chiama `$.ui.open({ id: "hindsight-domande", title: "Hindsight", focus: true })` nella
  pressione: è un'apertura della persona (§4). Come `/hindsight-domande`, la pressione sta nella coda delle riletture e
  rilegge le domande: se l'ultima risposta ha già svuotato la fila, non apre un pannello vuoto. Se l'apertura risponde
  `isPlaced: false` (un id già aperto e in attesa), la mod chiude il pannello e lo riapre una volta (note, da provare dal
  vivo); il ripiego vale solo per questo bottone (ICH-262, assunzioni approvate con il piano).
- Tra il blocco della domanda e il blocco degli avvisi non c'è una riga vuota (ICH-262).

### 9. Risposte

- `Sì` e `No`, nel pannello o nella fascia, chiamano `answerQuestion(sessionId, id, "yes" | "no", context?)` con l'id
  della domanda disegnata (§6 per `context`). La UI non aspetta la POST per ridisegnare: `answerQuestion` toglie la
  domanda dallo store prima della POST, quindi la UI mostra subito la domanda dopo.
- Una seconda pressione sulla stessa domanda non fa niente: la chiave non c'è più (spec del retain §13). Vale anche
  quando una richiesta fallita ha già rimesso la domanda: un disegno vale una sola pressione per domanda. Il bottone
  porta il numero di tentativi della domanda, che il disegno legge prima dello store: una pressione accettata conta
  per uno, e così la domanda rimessa, che può tornare cambiata (un ritiro con le sole memorie rimaste). Una pressione
  con un numero vecchio, dallo stesso disegno o da un'altra superficie, non fa niente: la persona non ha visto la
  domanda com'è ora. Per riprovare serve il disegno nuovo, che la mod chiede alla fine di ogni pressione accettata
  (ICH-260 e le sue due review).
- Dopo ogni risposta la UI ridisegna, aggiorna la riga di stato e chiude il pannello se non restano domande (§4).
- Gli esiti (memoria salvata, ritirata, errore) sono le righe del §14 della spec del retain, con `$.ui.log`.
- Una POST o PATCH fallita rimette la domanda nello store e chiama `changed()`: la domanda torna prima nella fila, perché
  ha il suo `createdAt`, e la mod riapre il pannello (§4).
- **Stato della risposta:** la pressione usa lo stato della sessione aperta in quel momento e, dopo un reload, apre la
  sessione come ogni altro evento. Un bottone disegnato per un'altra sessione (prima di `/clear`) non risponde.
- **Risposta durante un reload (decisione dell'utente del 2026-12-03, ICH-260):** lo stato vecchio, sigillato dal
  reload, rifiuta le risposte nuove (`retain_error` `where: questions`, la domanda resta). Prima di rispondere lo stato
  nuovo aspetta le operazioni che ogni stato lasciato dallo stesso id aveva già accettato, anche dopo due reload di
  fila: una risposta presa da uno stato vecchio ha già tolto la chiave, quindi una sola risposta prende la domanda.
  Una risposta che lo stato vecchio aveva già preso va fino in fondo: dopo la richiesta l'esito va alla sessione aperta
  in quel momento con lo stesso id, che la mod apre, come fa una pressione, se nessun evento l'ha ancora aperta: solo
  se l'id di Claude Code è ancora quello della risposta e il suo `session.end` non è arrivato (terza review). In
  quella sessione torna la domanda dopo una richiesta fallita, e lì vanno la riga e l'evento (review mirata di ICH-260).
  Dopo `/clear` o `session.end` nessuna sessione la continua: vale il limite della spec del retain §13, la domanda non
  torna.
  Se Claude Code ricarica il modulo da zero, la mod nuova non vede le operazioni di quella vecchia, e due pressioni
  sulla stessa domanda a cavallo del reload possono leggere tutte e due la domanda. La risposta la legge con la
  versione e la cancella con `ifVersion` (ADR 0036, ICH-676): la domanda si consuma al più una volta, e la pressione
  che perde vale come risposta già data (spec del retain §13). Da provare dal vivo quale dei due casi di reload vale.
- **Sì durante la scrittura che crea la domanda (decisione dell'utente del 2026-12-03, ICH-260):** quel Sì non fa
  niente, come ogni risposta arrivata con un'operazione in corso sulla chiave (spec del retain §13); la domanda resta
  nel pannello e la persona preme di nuovo. Scartato un evento di debug per la risposta ignorata: scriverebbe una riga
  a ogni doppio clic.

### 10. Riga di stato

**Decisione dell'utente del 2026-10-27 (D2):** la riga mostra solo il numero delle domande aperte e sparisce a 0.
Scartata una riga sempre presente con le funzioni accese, le domande e l'ora dell'ultimo salvataggio.

- Con N domande aperte: `$.ui.status("Hindsight: N domande aperte")`; con N = 1 `Hindsight: 1 domanda aperta`. Con N =
  0: `$.ui.status(undefined)`, nessuna riga (ADR 0007).
- Le domande del recall non contano: trattengono il prompt e hanno il loro pannello.
- La mod aggiorna la riga a ogni `changed()`, dopo ogni risposta, a `session.start` (anche dopo un reload) e al primo
  evento di un id di sessione nuovo (dopo `/clear`, la riga torna a 0).
- La lettura delle domande per la riga sta nella coda delle riletture del §4: una lettura vecchia non scrive sopra un
  conteggio nuovo. All'apertura di una sessione la mod scrive solo la riga: per le domande già nello store non apre il
  pannello da sola (§4). La mod legge solo per una sessione che ha lo stato nello store, cioè con una superficie e
  dal loop principale (fondamenta §9): senza superfici nessuna lettura e nessuna riga.
- **Decisioni dell'utente del 2026-12-04 (ICH-263):**
  - se lo store rifiuta una lettura (`keys` o una `get`), la mod non ha un conteggio e la riga resta com'è, come per
    il pannello e per il comando (§3, §4); l'errore va in `ui_error` (§15);
  - a `session.end` la mod toglie la riga subito, insieme alla chiusura del pannello (§4): dopo `/clear` la riga non
    aspetta il primo evento dell'id nuovo. Se un evento della sessione nuova è arrivato prima, la riga è già sua.

### 11. Fine sessione: `/exit` e domande perse

Regole dell'ADR 0007, punto 2, provate nello spike ICH-191 §7.

- **Guardia di `/exit`:** un gestore `command.run` su `exit`.
  - La mod ferma l'uscita se ci sono domande aperte e l'ultimo avviso non ne ha mostrata almeno una: nessun avviso
    (`s:<sessionId>:ui:exit` assente) oppure una domanda aperta il cui id non è tra quelli salvati.
  - **Decisione dell'utente del 2026-12-04 (review di ICH-263):** l'avviso salva gli id delle domande, non il
    `createdAt` della più recente, come diceva questa sezione. Il ritiro dello stesso turno ha il `createdAt` del
    salvataggio (spec del retain §12): scritto subito dopo l'avviso non risultava più recente, e il secondo `/exit` lo
    scartava senza che la persona lo avesse visto. Con gli id la regola regge anche un orologio che torna indietro.
    Scartati: tenere il `createdAt` e scrivere il limite; salvare `createdAt` e numero delle domande, che sbaglia
    se tra i due `/exit` la persona risponde a una domanda e ne arriva un'altra con la stessa ora.
  - Fermare vuol dire: salva in `s:<sessionId>:ui:exit` gli id delle domande aperte, apre il
    pannello delle domande con `focus: true` (apertura della persona, §4) e risponde `{ text }` senza `next(e)`:
    `<N> domande aperte. Se esci, vengono scartate: rispondi nel pannello, oppure ripeti /exit per uscire.`; con N = 1
    `1 domanda aperta. Se esci, viene scartata: rispondi nel pannello, oppure ripeti /exit per uscire.`
  - Negli altri casi la mod chiama `next(e)` e la sessione esce.
  - Evento `ui_exit` nel log con `outcome` (`stopped` o `passed`) e `n`.
  - Una domanda rimessa dopo una richiesta fallita tiene il suo id: non ferma di nuovo. Un valore salvato che non è un
    elenco vale come nessun avviso.
  - Lettura delle domande, avviso e apertura stanno nella coda delle riletture del §4, come `/hindsight-domande`. Dopo
    un reload la guardia apre la sessione nella mod come ogni altro evento, perché l'avviso sta nello stato della
    sessione. Senza superfici la guardia non fa niente: `next(e)`, nessuna lettura e nessun evento.
  - **Decisioni dell'utente del 2026-12-04 (ICH-263):**
    - ogni rifiuto nella guardia fa uscire, con `ui_error` `where: exit` e senza `ui_exit`: la lettura delle domande
      incompleta, la lettura o la scrittura dell'avviso, l'apertura della sessione nella mod. Se la scrittura
      dell'avviso rifiuta la mod non ferma l'uscita: senza l'avviso salvato ogni `/exit` si fermerebbe (§15);
    - se `$.ui.open` rifiuta, l'errore va in `ui_error` con `where: open` e l'uscita si ferma lo stesso con il suo
      testo: l'avviso è salvato e la domanda sta nella fascia. Il ripiego «chiudi e riapri» per `isPlaced: false` vale
      solo per il bottone della fascia (ICH-262), non qui;
    - la risposta porta `isTextDisplayOnly: true`, come quelle dei comandi della mod (§3, ADR 0006);
    - `ui_exit` si scrive a ogni `/exit` di una sessione con una superficie, anche senza domande (`passed`, `n: 0`);
    - la guardia non ha una scadenza: una chiamata `$` che non risponde ferma `/exit`, come ferma un prompt (limite
      dei gestori in coda, accettato).
- **Domande perse:** la mod ha un solo gestore di `session.end`, che fa questi passi in quest'ordine:
  1. la UI conta le domande aperte. Se ce n'è almeno una che l'ultimo avviso di `/exit` non ha mostrato (la stessa
     regola della guardia), scrive
     `ui:lost:<sessionId>:<seenAt>` = `{ n }`, con `n` = tutte le domande aperte e `seenAt` quello della scheda della
     sessione nello store (`ui:lost:<sessionId>` senza una scheda valida), con la regola del più grande (ICH-650, sotto);
  2. la fondamenta svuota il buffer del log e cancella le chiavi `s:<sessionId>:` (fondamenta §2 e §9);
  3. `next(e)`.

  Così Ctrl+C, `/clear` e SIGTERM lasciano un avviso, e un `/exit` ripetuto dopo l'avviso no. Il budget di 1,5 s vale
  per tutta la catena; una scrittura costa pochi millisecondi (spike ICH-191 §5).
- **Sessioni morte** (terminale chiuso, crash): la pulizia della fondamenta chiama `recordLostQuestions(sessionId, n)`
  con il `seenAt` della scheda morta; con `n` maggiore di 0 la UI scrive `ui:lost:<sessionId>:<seenAt>` = `{ n }`
  (`ui:lost:<sessionId>` per una sessione orfana). Una sessione morta non ha avuto `session.end`,
  quindi le due fonti scrivono per sessioni diverse. Due sessioni che puliscono insieme la stessa sessione morta scrivono la
  stessa chiave con lo stesso valore; se una raccolta cade tra le due scritture, l'avviso compare due volte, come può
  succedere nel failcheck (spec «knowledge page e failcheck» §10): una ripetizione costa meno di un avviso perso.
- **Avviso:** una sessione con il terminale o il desktop raccoglie le chiavi `ui:lost:` a `session.start` e a ogni
  pulizia della fondamenta (al massimo una volta al minuto, a `prompt.submit`). Somma `n` e aggiunge a
  `s:<sessionId>:ui:open` il testo `Hindsight: N domande senza risposta scartate: la loro sessione si è chiusa prima della
  risposta (Ctrl+C, /clear, terminale chiuso o crash).`; con N = 1 `Hindsight: 1 domanda senza risposta scartata: la sua
  sessione si è chiusa prima della risposta (Ctrl+C, /clear, terminale chiuso o crash).` Poi cancella le chiavi raccolte
  e chiama `$.ui.invalidate("ui.render")`. Prima la consegna, poi la cancellazione, come il failcheck (spec «knowledge
  page e failcheck» §10): un errore ripete l'avviso, non lo perde.
- L'avviso sta nella fascia finché la persona preme `Chiudi` (§7), come gli avvisi del failcheck (ADR 0016). Una sessione
  senza fascia (VS Code, mobile) non raccoglie le chiavi: l'avviso aspetta una sessione con la fascia.
- Dopo `/clear` l'avviso compare nella stessa finestra al primo `prompt.submit` che fa la pulizia.
- Evento `ui_lost` nel log con `sessions` e `n`.
- **Assunzioni approvate con il piano di ICH-264 (2026-12-05):**
  - a `session.end` la UI conta le chiavi `s:<sessionId>:q:` e applica la regola della guardia ai loro id, come la
    pulizia delle sessioni morte: non legge il contenuto delle domande, e una domanda fuori forma conta anche lei;
  - prima di contare, lo stato della sessione non accetta più scritture e la mod aspetta quelle in corso. Il passo
    della UI sta dentro la scadenza di 1 s di `session.end` (fondamenta §9): passata quella la mod non conta, le chiavi
    restano con la scheda e le domande le trova la ricerca delle sessioni morte. Uno sleep che rifiuta vale come nessuna
    scadenza, un orologio che rifiuta come scadenza passata;
  - se la lettura di `s:<sessionId>:ui:exit` rifiuta, la mod scrive lo stesso la chiave `ui:lost:` e registra
    l'errore: un avviso ripetuto costa meno di un avviso perso;
  - `session.end` senza la sessione aperta nella mod (reload e poi uscita, sessione lasciata da `/clear`) conta e
    scrive lo stesso; un rifiuto non lascia righe, perché il log della sessione non è aperto (§15);
  - la raccolta parte sempre a `session.start` e, a `prompt.submit`, solo quando parte la ricerca delle sessioni morte.
    Viene dopo la scrittura delle sessioni morte trovate dalla stessa ricerca, così il loro avviso compare subito;
  - `ui_lost` si scrive solo quando l'avviso entra nella fascia: `sessions` è il numero delle chiavi sommate (da
    ICH-650 una chiave per morte, quindi il numero delle morti), `n` la somma. Una chiave `ui:lost:` il cui valore non è `{ n }` con `n` intero maggiore di 0 conta zero e si cancella con
    le altre; una chiave che non si legge resta per la raccolta dopo;
  - nell'avviso solo `Hindsight` è in grassetto (§3); il blocco degli avvisi tiene la chiave `fc` e il bottone
    `fc-close`;
  - **limite accettato:** se la pulizia di `session.end` non finisce entro la scadenza (store lento, oppure `/exit`
    dietro un gestore fermo), la ricerca delle sessioni morte ritrova le domande rimaste: l'avviso può comparire una
    seconda volta, o anche dopo un `/exit` ripetuto. «Le due fonti scrivono per sessioni diverse» vale quando la pulizia
    finisce.
- **Fix della review di ICH-264 (2026-12-05, approvati dall'utente):**
  - **il conteggio va nello store prima della cancellazione.** A `session.end`, se lo store rifiuta la lettura delle
    chiavi o la scrittura di `ui:lost:<sessionId>`, la mod non cancella le chiavi della sessione: restano con la
    scheda, e le domande le conta la ricerca delle sessioni morte. Per una sessione morta la pulizia chiama
    `recordLostQuestions` prima delle `delete`; con un rifiuto le chiavi restano e la ricerca dopo riprova. Alla
    nascita con lo stesso id (`claude --resume` dopo un crash) un rifiuto vale come una `delete` rifiutata: niente
    stato, e l'evento dopo riprova. Prima un rifiuto lasciava solo una riga nel log, senza avviso. **Cambiato da
    ICH-653** (sotto): a `session.end` la scheda si segna morta, e alla nascita la pulizia va avanti;
  - **due vite dello stesso id.** A `session.end` un conteggio già sotto `ui:lost:<sessionId>` è di un'altra vita
    dello stesso id che nessuna fascia ha raccolto: la mod scrive la somma. Un valore che non si legge, o di un'altra
    forma, vale come assente. La pulizia di una sessione morta non somma, così due sessioni che puliscono la stessa
    morte non la contano due volte; dalla terza review non scrive sotto un conteggio già presente (più sotto).
    Limite: una sessione finita con un conteggio non raccolto, ripresa e poi morta, tiene il più grande dei due
    conteggi. **Sostituito da ICH-650:** una chiave per morte, niente somma (sotto);
  - **scadenza.** Passata la scadenza di 1 s, il conteggio già partito non avvia altre chiamate allo store; una
    chiamata già in volo finisce da sola;
  - **raccolta e fine della sessione.** Se la sessione che raccoglie finisce o viene lasciata dopo la consegna, la
    raccolta non cancella le chiavi `ui:lost:`, e rimette nello store quelle che ha cancellato nel frattempo: la sua
    lista va via con le sue chiavi, forse prima di un disegno. La sessione dopo le raccoglie di nuovo, e `ui_lost`
    non si scrive.
- **Fix della seconda review di ICH-264 (2026-12-05, approvati dall'utente):**
  - **la raccolta consuma solo il conteggio che ha letto.** Prima di ogni `delete` rilegge la chiave: se il conteggio
    è cambiato (un'altra vita dello stesso id ha scritto il suo), la chiave resta e la raccolta dopo la consegna
    intera. È una ripetizione, non un avviso perso. Il ripristino dopo la fine della sessione si somma al conteggio
    presente, non lo sostituisce (da ICH-650 vale la regola del più grande sulla stessa chiave). Il limite «rilettura e `delete`, come lettura e scrittura, sono due chiamate, e
    una scrittura arrivata in mezzo si perde» è **chiuso da ICH-677** (ADR 0036, sotto);
  - finita la sessione che raccoglie, la raccolta non avvia altre `delete` e rimette solo le chiavi cancellate
    davvero. Un rifiuto su una chiave `ui:lost:` va in `ui_error` nel log della sessione aperta in quel momento, se
    c'è: quelle chiavi non sono di una sessione;
  - **una morte, non un id.** La pulizia ricorda la vita morta (il `seenAt` della scheda) di una sessione rimasta a
    metà: se un'altra sessione finisce la pulizia e l'id muore di nuovo, il conteggio passa. Due morti senza scheda
    (orfane) dello stesso id non si distinguono, e la seconda non passa;
  - prima di ogni chiamata allo store il conteggio a `session.end` confronta l'ora con la scadenza: non basta la
    risposta dello sleep, che può arrivare dopo quella dello store;
  - la raccolta di `session.start` parte anche se l'orologio della ricerca rifiuta e, con una ricerca già in volo,
    quando quella finisce;
  - il rifiuto di una chiamata del conteggio finita dopo la scadenza va in `ui_error` (`where: lost`) se arriva prima
    di `session_end`; dopo non lascia righe.
- **Fix della terza review di ICH-264 (2026-12-05, approvati dall'utente):**
  - **il ripristino si ritenta.** Un conteggio che la raccolta ha cancellato e che la scrittura di ripristino ha
    rifiutato resta in memoria del modulo: ogni raccolta dopo riprova per prima cosa, su ogni superficie. Un reload
    o l'uscita del processo lo perdono;
  - **la pulizia non scrive sotto un conteggio presente.** `recordLostQuestions` legge `ui:lost:<sessionId>` e scrive
    solo un conteggio più grande. Il caso: un processo salva 3, cancella 2 domande e riceve un rifiuto; un altro
    processo pulisce la stessa morte e conta 1. Una lettura rifiutata vale come conteggio non salvato: le chiavi
    della sessione morta restano e la ricerca dopo riprova. Cambia la regola scritta dopo la prima review («scrive
    sempre il suo conteggio»). Limite: la chiave non dice di quale morte è il conteggio, quindi una morte nuova
    dello stesso id con un numero uguale o più piccolo di un conteggio non raccolto non cambia la chiave e non ha
    un avviso suo. **Chiuso da ICH-650** (sotto);
  - la raccolta controlla che la sessione sia ancora aperta anche dopo la rilettura, subito prima della `delete`;
  - il conteggio a `session.end` rilegge l'esito dello sleep della scadenza dopo l'attesa dell'orologio;
  - un rifiuto di `recordLostQuestions` durante la ricerca va in `ui_error` nel log della sessione aperta in quel
    momento, come i rifiuti della raccolta.
- **Aperti dopo la terza review, da decidere con l'utente:**
  - una morte nuova dello stesso id che scrive lo stesso `n` (o, con la regola qui sopra, uno più piccolo) prima
    della rilettura della raccolta non si distingue dal conteggio già consegnato. **Chiuso da ICH-650:** una chiave
    per morte (sotto). La versione dello store (`ifVersion`) non lo chiudeva: con un conteggio uguale o più piccolo
    la pulizia non scrive, e la versione non cambia;
  - un rifiuto tardivo del conteggio che arriva mentre la riga `session_end` aspetta la sua ora non va nel log:
    il logger legge l'orologio prima di mettere la riga nel buffer. Chiuderlo chiede una modifica al logger.
- **Quarta review di ICH-264 (2026-12-05):** un rifiuto del conteggio arrivato prima della scadenza va in `ui_error`
  una volta sola: lo sleep della scadenza, quando risponde dopo un conteggio già finito, non lo ripete come rifiuto
  tardivo. **Aperti, da decidere con l'utente:**
  - un reload della mod fra la consegna dell'avviso e la cancellazione delle chiavi `ui:lost:` vale per la raccolta
    come la fine della sessione: le chiavi restano, e la raccolta dopo mostra lo stesso avviso una seconda volta. La
    prima consegna non scrive `ui_lost`. È una ripetizione, non un avviso perso; il kit non riproduce il reload;
  - dopo una pulizia della nascita rimasta a metà (`claude --resume` dopo un crash, con una `delete` rifiutata), un
    `session.end` prima di un altro evento somma a `ui:lost:<sessionId>` le domande del processo morto, già contate:
    il numero dell'avviso è più alto del vero. Come per il primo punto aperto della terza review, il valore non
    dice quali domande conta. **Chiuso da ICH-650** (sotto).
- **Una chiave per morte (ICH-650, decisione dell'utente del 2026-12-05):** il conteggio è di una morte, quindi la
  chiave è di una morte: `ui:lost:<sessionId>:<seenAt>` = `{ n }`, con il `seenAt` della scheda della sessione come
  la legge la ricerca delle sessioni morte. Senza una scheda valida (sessione orfana) la chiave resta
  `ui:lost:<sessionId>`.
  - **Una sola regola di scrittura,** per `session.end`, `recordLostQuestions` e il ripristino della raccolta: la mod
    legge la chiave e scrive solo un conteggio più grande. Un conteggio già presente è della stessa morte (un altro
    processo, o una pulizia rimasta a metà), e la somma lo conterebbe due volte. Non c'è più la somma.
  - **`session.end`** legge la scheda nello store dopo `seal()`. Dopo una pulizia della nascita rimasta a metà la
    scheda è ancora quella del processo morto: pulizia e `session.end` scrivono la stessa chiave, e il numero resta
    quello della pulizia.
  - **Una morte nuova** dello stesso id ha un `seenAt` diverso, quindi una chiave sua: la raccolta in corso non l'ha
    letta e non la cancella, e l'avviso dopo la conta.
  - **Letture rifiutate a `session.end`:** se la lettura della scheda o della chiave `ui:lost:` rifiuta, la mod non
    scrive e non cancella le chiavi della sessione: le conta la ricerca delle sessioni morte, al massimo 10 minuti
    dopo (dopo una lettura rifiutata di `ui:lost:`, da ICH-653, alla prima ricerca: sotto). Prima una chiave che non
    si leggeva valeva come assente: una scrittura alla cieca può mettere un numero più piccolo sopra uno più grande
    della stessa morte.
  - Le chiavi nella forma di prima (`ui:lost:<sessionId>`) si raccolgono come le altre: hanno lo stesso prefisso.
    Limite del passaggio di versione: se la stessa morte ha già una chiave nella forma di prima, non ancora raccolta,
    e una pulizia a metà, la ricerca la riconta sotto la chiave nuova e l'avviso, una volta sola, somma le due.
  - Limiti che restano: due morti orfane dello stesso id hanno la stessa chiave. Senza la somma il caso è
    peggiorato: a `session.end` una sessione senza scheda valida, con una chiave `ui:lost:<sessionId>` più grande
    non ancora raccolta, non scrive, e le sue domande non entrano nell'avviso (prima si sommavano). Reload fra
    consegna e cancellazione e rifiuto tardivo nel log restano come sopra: l'utente li ha accettati come limiti il
    2026-12-05.
  - Limiti nuovi della chiave per morte (review della PR #59): un battito in volo della vecchia istanza dopo un
    reload, con un'uscita subito e la pulizia di `session.end` a metà, cambia il `seenAt` della scheda dopo la
    scrittura della chiave. Dopo 10 minuti la ricerca scrive le domande rimaste sotto un'altra chiave, e l'avviso
    dice `n` più le domande rimaste, oppure compare due volte; con la chiave per id il numero restava `n`. Fra la
    lettura delle chiavi e quella della scheda a `session.end`, la ricerca di un altro processo (scheda vecchia di
    oltre 10 minuti) può cancellare la scheda: `session.end` scrive la chiave orfana e il numero raddoppia, come
    prima con la somma. Se la pulizia di `session.end` non finisce (scadenza o `delete` rifiutata) e la sessione
    riprende entro 10 minuti senza fascia, il battito cambia il `seenAt` della scheda, che ha ancora le domande
    della vita prima: dopo un crash la ricerca le scrive sotto un'altra chiave, e l'avviso le conta due volte; con
    la chiave per id il numero restava giusto. Lo stesso dopo una pulizia sbagliata di una sessione viva ma ferma
    (PC sospeso oltre 10 minuti, fondamenta §9) rimasta a metà: il battito dopo cambia il `seenAt`, e un crash più
    tardi conta di nuovo le domande rimaste. La causa comune di questi casi è il `seenAt`, che cambia a ogni
    battito; un'identità della vita scritta una volta nella scheda li chiuderebbe, ma cambia la forma della scheda.
    L'utente ha accettato questi limiti il 2026-12-05 (ICH-650): la forma della scheda non cambia.
- **Store che rifiuta il conteggio (ICH-653, decisioni dell'utente del 2026-12-07):** l'utente non ha accettato due
  limiti di ICH-264: dopo un conteggio rifiutato a `session.end`, un `claude --resume` entro 10 minuti ritrovava aperte
  le domande della vita finita, senza avviso; con uno store che rifiuta sempre la chiave `ui:lost:` della morte (per
  esempio pieno), la ripresa di un id morto restava senza stato a ogni evento. Scelte dopo due pareri di design:
  - **la vita finita senza conteggio vale come morta.** A `session.end`, se `keys` o la lettura o la scrittura della
    chiave `ui:lost:` rifiutano, la mod riscrive la scheda della sessione con `seenAt` = il più piccolo fra `seenAt` e
    l'ora della fine, meno 10 minuti e 1 ms. La forma della scheda non cambia (fondamenta §9). La nascita dello stesso
    id e la ricerca di ogni altra sessione la trattano subito come un processo morto: contano le domande sotto
    `ui:lost:<sessionId>:<seenAt segnato>`, mostrano l'avviso e cancellano le chiavi. Un'altra sessione viva la pulisce
    alla sua prima ricerca (al massimo 1 minuto), non dopo 10 minuti;
  - la mod non segna la scheda senza l'ora della fine (orologio che rifiuta), passata la scadenza di 1 s, con la scheda
    assente o di un'altra forma, con la scheda già morta (una pulizia della nascita rimasta a metà ha già il conteggio
    sotto il suo `seenAt`: un segno nuovo lo conterebbe due volte) o dopo una lettura rifiutata della scheda, che il
    segno rifarebbe. Una scrittura della scheda rifiutata va in `ui_error` `where: lost` e lascia la scheda viva, come
    prima;
  - **alla nascita la pulizia va avanti.** Se il conteggio di una scheda morta dello stesso id rifiuta, la mod cancella
    lo stesso le chiavi del processo morto, poi riprova subito il conteggio: con lo store pieno le `delete` liberano lo
    spazio. Se rifiuta ancora, il conteggio va fra quelli da rimettere nello store, che ogni raccolta riprova (come il
    ripristino della terza review). La sessione ha lo stato; resta senza solo con una `delete` rifiutata. Ogni rifiuto
    va in `ui_error` `where: lost` una volta, non a ogni evento. La ricerca delle sessioni morte degli altri id non
    cambia: con un rifiuto le chiavi restano e la ricerca dopo riprova;
  - **costo accettato:** con due rifiuti alla nascita, un reload o l'uscita del processo prima del ripristino perdono
    l'avviso. Riapre in parte lo scarto del conteggio in memoria della prima review di ICH-264;
  - scartati: riconoscere il resume da `classic.SessionStart` con `source: resume` (non provato se un reload rilancia
    il segnale: in quel caso cancellerebbe domande vive); un archivio di riserva fuori da `$.store` (spike sul percorso
    dati e revisione dell'ADR 0011); la lettura del log; pulire solo al secondo rifiuto;
  - limiti che restano: uno store che rifiuta anche la scrittura della scheda lascia il comportamento di prima; la
    pulizia di `session.end` fermata dalla scadenza resta il limite accettato di ICH-264; due processi con lo stesso id
    non sono gestiti; dopo un `claude --resume`, prima del primo evento, pannello e fascia possono mostrare le domande
    del processo morto, perché leggono le chiavi `s:<sessionId>:q:` dello store per id. Gara fra processi (review di
    ICH-653): se la ricerca di un'altra sessione pulisce la scheda segnata negli stessi millisecondi del resume, la sua
    ultima `delete` può togliere la scheda nuova della sessione ripresa; fino al battito dopo (al massimo 60 s) le
    domande nuove restano senza scheda, e la ricerca di un'altra sessione può contarle come perse. Esisteva già per le
    schede morte da oltre 10 minuti; con la scheda segnata vale anche per un resume entro 10 minuti. Chiuderla del tutto
    chiede una `delete` condizionale della scheda nella pulizia delle sessioni morte: l'ADR 0036 lo permette, ma questo
    caso non è fra i suoi tre.
- **Operazioni condizionali sulle chiavi `ui:lost:` (ICH-677, ADR 0036; piano approvato dall'utente il 2026-12-09):**
  le due finestre fra processi rimaste dalla seconda review di ICH-264 sono chiuse.
  - **Scrittura del conteggio.** La regola «solo un numero più grande» legge la chiave con la versione e scrive con
    `ifVersion` sulla versione letta; con la chiave assente la versione è 0, quindi la scrittura passa solo se la
    chiave è ancora assente. Se la scrittura non passa, un altro processo ha scritto la chiave in mezzo: la mod rilegge
    e rifà il confronto, al massimo tre giri in tutto, il primo incluso. Un conteggio presente uguale o più grande
    chiude il giro senza scrittura e senza errore. Al terzo conflitto vale come un rifiuto (`set <chiave>: chiave
    cambiata 3 volte` in `ui_error`), con i rami di ogni rifiuto: a `session.end` il conteggio non è salvato, la
    pulizia salta e la scheda si segna morta (ICH-653); nella ricerca di un'altra sessione le chiavi della sessione
    morta restano; alla nascita dello stesso id la pulizia va avanti e riprova dopo le `delete`; nel ripristino il
    conteggio resta a chi chiama. Vale per tutti e tre i chiamanti: `session.end`, `recordLostQuestions`, ripristino.
  - **Scadenza.** A `session.end` la mod confronta l'ora con la scadenza prima di ogni chiamata allo store, anche nei
    giri ripetuti: una lettura o una scrittura partita prima della scadenza e finita dopo non avvia una scrittura, una
    rilettura o un altro giro, e la scadenza da sola non è un rifiuto. Tre conflitti restano un rifiuto anche se la
    scadenza passa durante il terzo giro.
  - **Raccolta.** La rilettura prima della `delete` è versionata e il confronto con il conteggio consegnato resta. Una
    chiave presente con il conteggio consegnato si cancella con `ifVersion` sulla versione riletta. Se la `delete` non
    passa (`isDeleted: false`) non è un errore: la chiave resta, e la raccolta dopo consegna il conteggio intero, una
    ripetizione. Solo una `delete` passata entra fra i conteggi che la raccolta rimette se la sessione finisce. Anche
    una chiave di un'altra forma si cancella con la condizione. Una chiave che la rilettura trova assente non si
    cancella: con la versione 0 lo store risponde `isDeleted: true` anche senza chiave.
  - **Rifiuti e versioni.** Una lettura versionata o una chiamata condizionale rifiutate dallo store valgono subito
    come i rifiuti di prima in quel punto, senza altri giri. Una lettura versionata senza versione numerica (un Claude
    Code senza versioni) vale come lettura rifiutata. Anche un cambio di versione senza cambio di valore, che i tipi
    ammettono, vale come un conflitto. La versione è un gettone: la mod non la confronta e non la salva.
  - **Misure (`doc/spike-ich677.md`, VPS, store a 4 MiB meno 4 000 caratteri):** la catena del conteggio con tre giri
    ha una mediana di 69–88 ms; 2 catene su 240 hanno superato la scadenza di 1 s. Una ha dentro una chiamata dello
    store di 1,4 s, che passa la scadenza da sola; l'altra (1 031 ms) ha una chiamata di 959 ms al più e passa la
    scadenza come somma delle sue chiamate: le misure non dicono se con un giro solo restava sotto. La catena misurata
    parte dal conteggio e non dall'inizio di `session.end`, quindi 2 su 240 è un limite inferiore. Oltre la scadenza
    valgono le regole di sopra: le chiavi restano con la scheda e le domande le conta la ricerca delle sessioni morte.
  - **Limiti che restano:** la `delete` della scheda di una sessione morta e la cancellazione delle chiavi `fc:rr:`
    restano senza condizione (ADR 0036, regola 1); una chiave rimasta perché cambiata fa contare due volte, nella
    raccolta dopo, la parte già consegnata. Dalla seconda review di ICH-677 (#2, limite accettato dall'utente il
    2026-12-09): a `session.end`, dopo tre conflitti, la mod segna la scheda morta senza guardare che cosa ha scritto
    chi ha causato i conflitti. Se un altro processo ha già contato la stessa morte sotto la chiave del `seenAt` di
    prima (una scheda vicina ai 10 minuti, che per la sua ricerca è già morta), la ricerca dopo la riconta sotto il
    `seenAt` segnato: due chiavi per la stessa morte, e l'avviso dice un numero più alto del vero. Nessuna domanda si
    perde. Chiuderlo chiede di non segnare la scheda quando la chiave ha già un conteggio, cioè un quarto sguardo
    alla chiave che la issue esclude.

### 12. Inspector

**Decisione dell'utente del 2026-10-27 (D1):** il pannello si apre con `/hindsight-debug` e, con `debug_panel: auto`,
anche da solo. Scartata l'apertura solo dal comando.

- **Id:** `hindsight-debug`. Senza `focus` e senza `closeOnEscape`: si chiude con la crocetta.
- **Chiave nuova** `debug_panel`, default `command`, valori `command` e `auto`, ammessa nel file del progetto. Il campo
  nel manifest lo aggiunge la issue dell'Inspector.
  - `command`: il pannello si apre solo con `/hindsight-debug`, quindi a ogni larghezza;
  - `auto`: la mod apre il pannello da sola al primo evento di recall, retain, knowledge page o failcheck della sessione
    (non per `config`, `bank`, `session_start`, `session_end`, `store_sweep`). L'apertura è della mod, quindi il pannello
    compare da 144 colonne, da 110 se la persona l'ha aperto almeno una volta (ADR 0008); sotto la soglia aspetta, senza
    ripiego nella fascia;
  - con `auto`, la mod non apre da sola il pannello mentre è aperto `hindsight-domande`, così non copre una domanda, e
    non lo riapre da sola nella sessione dopo una chiusura della persona (`ui.close` con origine `person`, chiave
    `s:<sessionId>:ui:debug-closed`). Il comando lo apre sempre;
  - se un controllo ferma l'apertura da sola (`hindsight-domande` aperto, anche non collocato; nessuna superficie; un
    errore), la mod riprova all'evento di area dopo;
  - l'apertura da sola aspetta la fine dei `prompt.submit` in corso. Claude Code conta come chiesto dalla persona ogni
    `$.ui.open` nato in un `prompt.submit` ancora in corso, anche da un timer avviato lì o dal `$` di un altro gestore
    (provato dal vivo il 2026-12-29, 2.1.358): il pannello comparirebbe a ogni larghezza e la soglia scenderebbe a 110
    colonne. Lì vive anche la domanda del recall, che così l'Inspector non copre. I comandi in corso non si aspettano: un
    evento nato prima, o in `classic.SessionStart` di `/clear` e `/compact`, non conta come chiesto (stessa prova; review
    di ICH-265, #1);
  - gli eventi del retain comprendono `invalidate_*`.
- **Chiusura non salvata:** se lo store rifiuta `ui:debug-closed`, la mod ricorda la chiusura in memoria e scrive
  `ui_error` con `where: close`; dopo un reload il pannello può tornare da solo. Queste regole sono assunzioni approvate
  con il piano di ICH-265 (commento sulla issue).
- **Dati:** gli eventi del log di debug della sessione corrente, ricevuti dall'ascoltatore (§1), già redatti e senza
  chiavi `sensitive` (fondamenta §10). Ultimi 100 eventi, in memoria del modulo; un reload o un id di sessione nuovo
  svuotano la lista. Il file JSONL resta la copia completa.
- **Disegno:** dal più recente al più vecchio; per ogni evento una riga in grassetto `<hh:mm:ss> <event>` (ora UTC del
  `ts`) e, sotto, un `Code` con `language` `json` con gli altri campi dell'evento, indentati di 2 spazi. Senza eventi:
  `Nessun evento in questa sessione.` I caratteri di controllo da `\x7f` a `\x9f` compaiono come `\u007f`…`\u009f`: uno
  solo farebbe rifiutare a Claude Code tutto il disegno. Il disegno confronta l'id di Claude Code con quello della
  sessione aperta nella mod: dopo `/clear` non mostra mai gli eventi della sessione lasciata.
- **Limite:** Claude Code disegna al massimo 100.000 caratteri per pannello; oltre, mancano gli eventi più vecchi.
- **Aggiornamento:** a ogni evento nuovo, con il pannello aperto, la mod chiama `$.ui.invalidate("ui.render")`; Claude
  Code unisce i ridisegni troppo vicini. Il ridisegno riguarda anche la fascia e gli altri pannelli della mod, quindi gli
  errori scritti da un disegno (`ui_error` con `where: render`, `retain_error` con `where: questions`) entrano nella
  lista ma non lo chiedono: con lo store che rifiuta, eventi e disegni girerebbero all'infinito. Una risposta a una domanda
  chiede il suo ultimo ridisegno dietro le proprie righe, quindi un suo `retain_error` compare subito (review di ICH-265,
  #3). Un pannello aperto ma non collocato non chiede ridisegni.
- Contiene gli eventi di tutte le aree e di tutti i modi, `shadow` compreso: in M5 il confronto con il legacy si legge
  anche qui.
- **ICH-165** chiedeva un popup quando `retain_debug_in_context` è acceso: la chiave non esiste più (ADR 0009) e il
  pannello mostra gli stessi dati di `retain_gate`, `retain`, `retain_result` e degli altri eventi.

### 13. Impostazioni

**Decisione dell'utente del 2026-10-27 (D4):** il pannello ha tutte le chiavi della mod, divise in schede per area.
Scartato il pannello con le sole chiavi a valori fissi. Scartata anche la riduzione del catalogo (32 chiavi su 60, con le
altre come costanti): l'utente valuterà quali chiavi togliere quando la mod sarà in uso.

- **Id:** `hindsight-impostazioni`, aperto da `/hindsight-impostazioni`, quindi collocato a ogni larghezza.
- **Righe:** da `$.config.list()`, solo quelle con `key` che comincia con `hindsight-mod.`, tranne le quattro chiavi
  segrete, che `$.config.list()` non dà (sotto). Le 59 chiavi del catalogo
  della fondamenta (§5) con un campo in `/config` (tutte tranne `mental_models`, ADR 0040), `debug_panel` e le chiavi degli strumenti hanno ognuna una sola scheda, in questa tabella, che
  sta nel core della UI; dentro una scheda le righe seguono l'ordine del catalogo.

  | Scheda | Chiavi |
  |---|---|
  | `Funzioni` | `knowledge_page_mode`, `failcheck_mode`, `recall_mode`, `retain_mode`; `mcp_tools_mode` (tool MCP) |
  | `Consenso` | le 5 chiavi `consent_*` |
  | `Recall` | le 22 chiavi `recall_*` tranne `recall_mode` e `recall_banks` |
  | `Retain` | le 11 chiavi `retain_*` tranne `retain_mode` e `retain_bank`; `retain_mission` no (sta in `Comandi e strumenti`) |
  | `Knowledge page e failcheck` | `mental_models_inject_ids`, `mental_models_inject_max_chars`, `mental_model_inject_banks`, `failcheck_window_hours`, `failcheck_timeout`, `failcheck_page_limit` |
  | `Server e bank` | `api_base`, `core_bank`, `retain_bank`, `recall_banks`, `core_repo` |
  | `Log e debug` | `debug_log_enabled`, `debug_log_dir`, `debug_panel` |
  | `Chiavi API` | `openai_api_key`, `typesafe_api_key`, `anthropic_api_key`, `voyage_api_key` |
  | `Comandi e strumenti` | le 9 chiavi dei comandi con un campo in `/config` (spec dei comandi §3, `retain_mission` compresa; `mental_models` e `knowledge_pages` vengono solo dal file di progetto) ed `export_dir` (spec della diagnostica §3) |

  Le chiavi degli strumenti stanno in `Funzioni` e in `Comandi e strumenti` per decisione dell'utente del 2026-11-15; ogni
  ticket che aggiunge una di queste chiavi la aggiunge anche qui. Una chiave nuova del catalogo entra anche in questa
  tabella. Una riga della mod che il catalogo non conosce va in una
  scheda `Altre`, mostrata solo se non è vuota.
- **Schede:** la prima riga del pannello ha un bottone per scheda, che va a capo dentro `bodyColumns` (`flexWrap`). La
  scheda scelta ha `▸` davanti ed è in grassetto. All'apertura vale `Funzioni`. La scheda scelta sta in
  `s:<sessionId>:ui:tab`, perché un cambio di valore può ricaricare la mod (sotto) e il pannello deve restare sulla
  stessa scheda. Un clic sul disegno di una sessione già chiusa non vale: per circa un secondo dopo `/clear` Claude Code
  mostra ancora il pannello di prima, e quel clic porta a `Funzioni` (**decisione dell'utente del 2027-01-01**, review di
  ICH-266, #3: stessa regola dei bottoni delle domande, §9; scartato: il clic che vale nella sessione nuova).
- **Riga:** la `label` della riga di `/config` in grassetto; sotto, il controllo; sotto ancora, in dim, la `description`
  tagliata a una riga; per ultime, in dim, le note di questa sezione. Nessun tasto: si sceglie con il clic o con Tab e Invio, così le lettere non entrano in conflitto
  con le altre mod.
- **Valore come testo** (ICH-266, assunzioni approvate con il piano): un booleano si legge `sì` o `no`, una lista ha i
  valori uniti da `, `, un valore vuoto si legge `nessun valore`. A capo e caratteri di controllo diventano spazi, perché
  un carattere di controllo fa rifiutare a Claude Code l'intero disegno, e oltre 300 caratteri il testo si taglia con
  `…`. Vale anche per i valori nelle note. `api_base` si vede per intero, come in `/config`.
- **Controlli** per tipo di riga (`kind`):
  - `boolean`: due bottoni, `sì` e `no`;
  - `choice`: un bottone per ogni valore di `options`;
  - nei due casi il valore attuale ha `●` davanti ed è in grassetto, gli altri `○`;
  - `number` e `text`, liste comprese: un `Input` di una riga con il valore attuale come testo (una lista con i valori
    uniti da `, `; vuoto se la chiave non ha valore) e `submitLabel` `salva`. Invio legge il testo: un numero con le
    regole di JavaScript sul testo senza spazi ai bordi; una lista divisa sulle virgole, senza spazi ai bordi e senza
    elementi vuoti; un testo vuoto vuol dire «nessun valore», solo per le chiavi che lo ammettono (fondamenta §3 e §5).
    Poi il valore passa dalle stesse regole di validità che la config usa per il file del progetto (fondamenta §5 e le
    regole aggiunte di ogni area). Un valore non valido non si scrive, e la riga mostra in dim
    `Valore non valido: <regola>.`
- **Scrittura:** `$.config.set({ key, value })`. Claude Code scrive il valore come in `/config`, e un cambio in `/config`
  ricarica la mod (fondamenta §3). Che `$.config.set` ricarichi la mod e lasci aperto il pannello è da provare:
  - se ricarica, il modulo nuovo ridisegna il pannello con il valore nuovo, sulla stessa scheda; se il pannello non
    resta aperto, la persona lo riapre con `/hindsight-impostazioni` e ritrova la scheda salvata;
  - se non ricarica, la issue fa rileggere alla mod la config dopo ogni `$.config.set` riuscito, così il valore vale
    subito.
- **Esito della scrittura:** con `{ deny }` la riga mostra in dim `Non cambiata: <motivo>.`
- **Chiavi segrete:** le quattro chiavi `sensitive` del catalogo (fondamenta §5). La UI le riconosce per nome dal
  catalogo, perché `ConfigRow` non dice se una riga è `sensitive`. `$.config.list()` non dà mai le loro righe, né
  impostate né vuote (provato dal vivo il 2026-12-31, 2.1.358): label e `description` stanno nel core, uguali al
  manifest, e lo stato viene dalle `options` della mod; se una versione dopo le desse, la UI le scarta. Mostrano solo
  `impostata` o `vuota`, con la riga dim
  `Cambiala dal terminale: claude plugin configure hindsight-mod@inline --values-stdin` (**decisione dell'utente del
  2026-12-31**: `/config` non le mostra; scartati un testo breve e il comando una volta sola nella scheda); il loro valore non entra mai nella vista né nel log. Il pannello non ha un campo per loro:
  `Input` mostra il testo in chiaro sullo schermo.
- **File del progetto:** se il valore effettivo (fondamenta §3) è diverso da quello di `/config` perché lo cambia
  `hindsight-mod.json`, la riga mostra in dim `Il file del progetto la porta a <valore>.` Per i flag il file può solo
  abbassare (fondamenta §4); le chiavi bloccate non hanno questa riga. I valori del file sono quelli che la mod ha già
  letto; quando li legge, all'apertura della sessione nella mod o al `prompt.submit` o `turn.complete` dopo un cambio,
  chiede un ridisegno. Dopo un reload, prima di ogni evento, il disegno legge il file da sé (ICH-266).
- **Valore non valido:** se la mod scarta il valore di `/config` (fondamenta §5; per esempio `0,5` con la virgola), la riga
  mostra in dim `Valore non valido: la mod usa <valore>.` (**decisione dell'utente del 2027-01-01**; scartati il solo
  valore di `/config` e il rinvio a ICH-267).
- **Riga bloccata** (`isLocked`): il valore senza controlli, con `Bloccata dalle impostazioni gestite.` Vale anche per un
  valore dato con `--settings`. La nota del file del progetto resta, perché il file cambia lo stesso il valore usato; la
  riga di `mobile` no.
- **Mobile:** niente `Input`, quindi le righe `number` e `text` mostrano il valore come testo, con
  `Cambiala dal terminale o in /config.`; bottoni e schede funzionano.
- Evento `ui_setting` nel log con `key`, `value` (per una chiave `sensitive` solo `set` o `unset`) e `outcome`
  (`set`, `deny`, `invalid`).

### 14. Stato

Chiavi nuove in `$.store`, con le regole dell'ADR 0011 e della fondamenta (§9):

| Chiave | Chi scrive | Valore | Fine |
|---|---|---|---|
| `s:<sessionId>:ui:exit` | guardia di `/exit` | id delle domande aperte all'ultimo avviso | fine sessione |
| `s:<sessionId>:ui:open` | raccolta delle domande perse | lista di testi | `Chiudi` o fine sessione |
| `ui:lost:<sessionId>:<seenAt>` (`ui:lost:<sessionId>` senza scheda) | `session.end` (la sua sessione), `recordLostQuestions` (una sessione morta) | `{ n }`, una chiave per morte (ICH-650) | raccolta di una sessione con la fascia |
| `s:<sessionId>:ui:tab` | pannello delle impostazioni | scheda scelta | fine sessione |
| `s:<sessionId>:ui:debug-closed` | chiusura dell'Inspector della persona | `true` | fine sessione |

- Le chiavi `ui:lost:` non hanno il prefisso `s:`: restano dopo la fine della sessione e dopo la pulizia, come le
  chiavi `fc:` del failcheck.
- Dopo un `session.end` senza conteggio il `<seenAt>` della chiave è quello della scheda segnata morta (§11, ICH-653).
- Bozze del context, lista dell'Inspector e stato «pannello in vista» stanno in memoria del modulo: un reload li perde.
  Scheda scelta e chiusura dell'Inspector stanno nello store perché ogni cambio nel pannello delle impostazioni ricarica
  la mod.
- Nessuna chiave senza superfici.

### 15. Errori

- Un errore in un gestore della UI scrive `ui_error` con `where` e lascia passare l'evento (`next(e)`); un disegno che
  fallisce restituisce il disegno di `next(e)`. La UI non blocca mai il prompt, il turno o `/exit`: un errore nella
  guardia fa uscire. Eccezione (review di ICH-260): `ui_error` va nel log della sessione aperta nella mod. Un disegno
  che fallisce dopo un reload, prima di ogni evento, non ha ancora quella sessione: restituisce il disegno di `next(e)`
  senza riga, perché il disegno non apre una sessione e non scrive nel log di un'altra. Un errore alla pressione di un
  bottone, compresa l'apertura della sessione che la pressione fa, scrive `ui_error` con `where: press`. Stessa
  eccezione per la prima pressione dopo un reload, se è l'apertura della sessione a rifiutare: la mod non ha ancora un
  log, quindi nessuna riga; la domanda resta nello store e la pressione dopo riprova (review mirata di ICH-260).
- Una lettura dello store rifiutata non vale come «nessuna domanda»: `retain_error` con `where: questions` dice la
  chiave, e la UI scrive `ui_error` con `where: changed` (la mod non chiude il pannello, §4) o `where: command` (il
  comando non dà un conteggio e risponde `domande non lette: riprova.`, §3). Il disegno mostra le domande lette.
- Un errore di `$.ui.open`, `$.ui.close` o `$.ui.status` finisce in `ui_error`; le domande restano nello store, la mod
  chiama lo stesso `$.ui.invalidate("ui.render")` (§7) e la fascia le mostra. Per la riga di stato `where` è `status`,
  anche quando la lettura delle domande all'apertura della sessione è incompleta (§10). `$.ui.status` non dà una
  promessa (tipi 2.1.336): la mod vede solo un errore lanciato dalla chiamata.
- Un errore nella guardia di `/exit` finisce in `ui_error` con `where: exit` e l'uscita passa (§11); solo un rifiuto di
  `$.ui.open` dentro la guardia va in `where: open` e non fa uscire.
- Nel disegno della fascia, un rifiuto di `$.session.id()` o di `$.ui.panes()` finisce in `ui_error` con `where: render`:
  la fascia mostra il resto (`next(e)` e gli avvisi) senza la domanda. Alla pressione di «Apri il pannello» un errore
  della lettura va in `ui_error` con `where: press` (ICH-262, assunzioni approvate con il piano).
- Un rifiuto di `$.ui.focus` dopo Invio nel campo finisce in `ui_error` con `where: focus`; la bozza resta (§6).
- Inspector (§12): `where` è `render` per il disegno, `open` per l'apertura (dal comando o da sola, con i suoi
  controlli), `close` per la chiusura non salvata, `command` per il resto del comando.
- Impostazioni (§13): `where` è `render` per il disegno, `press` per il clic su una scheda, `open` per l'apertura, `command`
  per il resto del comando. Se lo store rifiuta solo la lettura di `ui:tab` il pannello apre `Funzioni`; se rifiuta la
  scrittura la scheda del clic vale lo stesso, in memoria, fino al reload (ICH-266).
- Un `set` o `delete` dello store che rifiuta finisce in `ui_error`; per l'avviso delle domande perse vale l'ordine del
  §11. Per le domande perse `where` è `lost` ed `error` dice operazione e chiave (`set ui:lost:<sessionId>:<seenAt>: …`): vale
  per il conteggio a `session.end` (anche per il segno della scheda, `set s:<sessionId>:meta`, ICH-653), per
  `recordLostQuestions`, per la raccolta e per `Chiudi` su `ui:open`. Il rifiuto
  di `Chiudi` su `fc:open` resta `store_error`, come nel failcheck (ICH-264, assunzioni approvate con il piano).

### 16. Rapporto con le altre aree e con il legacy

- **Retain:** con la UI il retain chiede davvero (§10 della spec del retain). La UI va in `live` con il retain: non ha un
  flag e non ha uno shadow.
- **Recall:** il pannello `hindsight-recall` resta della spec del recall; qui solo lo stile comune (§3).
- **Failcheck:** testi, stato e consegna degli avvisi restano della sua spec; la UI aggiunge la domanda sopra e l'avviso
  delle domande perse sotto, con lo stesso `Chiudi`.
- **Legacy:** nessuna riga da portare. La UI sostituisce la domanda in chat e il debug nel contesto, già coperti dalle
  ADR 0006 e 0009.

## Decisioni sui test

- **Un buon test** guarda solo il comportamento esterno: cosa la persona vede su una superficie, cosa succede quando
  preme un bottone o scrive nel campo, cosa la mod manda alle porte e scrive nel log. Non guarda funzioni interne né la
  forma esatta dell'albero oltre a testi, chiavi e tasti.
- **Punto principale: mod caricata con `claude plugin test`** e `$.ui.mount`, approvato dall'utente il 2026-10-27.
  `$.ui.mount` disegna `AbovePrompt` o `Pane` attraverso i gestori veri su `terminal`, `desktop`, `vscode` e `mobile`, e
  rifiuta un albero che la superficie non sa disegnare. Il resto di `$` è finto: `store`, `http.fetch`, `clock`,
  `session`, `ui.open` (che risponde `isPlaced` vero o falso), `ui.panes`, `config.list` e `config.set`. Le domande
  entrano nello store finto con la forma del §12 della spec del retain. Casi:
  - **pannello:** domanda di salvataggio con il pannello collocato: testi del §5, campo con il context iniziale su
    `terminal`, `desktop` e `vscode`, testo su `mobile` (il kit accetta l'albero); etichetta per `proposal` e
    `fallback`, nessuna per `gate`; ritiro con una e con tre memorie;
  - **apertura:** `changed()` con una domanda nuova chiama `ui.open` senza `focus`; `/hindsight-domande` e
    `Apri il pannello` con `focus: true`;
  - **fila:** tre domande: «(1 di 3)», poi la seconda dopo un Sì; dopo l'ultima risposta `ui.close`;
  - **risposte:** Sì con il campo cambiato manda la POST con il testo della persona (redatto dal retain) e un a capo
    diventato spazio; Sì nella fascia e su mobile senza `context`; No senza richieste; due pressioni di Sì danno una
    POST; POST finta che fallisce: la domanda torna prima nella fila e il pannello si riapre, con la riga di `$.ui.log`;
  - **Invio nel campo:** nessuna POST, focus su Sì. Il kit 2.1.336 non implementa `$.ui.focus` chiamato da un plugin
    (rifiuta con `no implementation for ui.focus` senza passare dagli hook del test): il test vede la chiamata dal suo
    rifiuto in `ui_error`, e il focus su Sì è una prova dal vivo (ICH-261);
  - **fascia:** con `ui.open` finto `isPlaced: false`, su `terminal` e `desktop` la fascia ha il disegno di una mod finta
    più interna (`next(e)`) sopra la domanda; quattro righe e i tasti `s`, `n`, `p`; con `hasSurvey` solo il disegno di
    `next(e)`; con il pannello in vista nessuna domanda nella fascia; ordine domanda, avvisi del failcheck, avviso delle
    domande perse; un solo `Chiudi` con il tasto `c` cancella `fc:open` e `ui:open`;
  - **chiusura a mano:** `ui.close` con origine `person`: nessuna risposta, la domanda nella fascia. Il `$` del kit
    2.1.336 non ha `ui.close`: il test copre il pannello che `$.ui.panes()` non elenca più, e il gestore di `ui.close`
    con il suo ridisegno resta una prova dal vivo (ICH-262);
  - **errori delle porte:** `ui.open` e `ui.close` finti che rifiutano: `ui_error`, ridisegno, domanda nella fascia;
  - **reload:** con `ui.panes` finto che non elenca più `hindsight-domande`, nessuna apertura da sola e la domanda nella
    fascia;
  - **riga di stato:** testo con 1 e con 3 domande, `undefined` a 0, dopo un reload e dopo un id nuovo;
  - **`/exit`:** con domande aperte nessun `next`, il testo esatto, il pannello aperto con `focus`; il secondo `/exit`
    passa; una domanda nuova dopo l'avviso ferma di nuovo; senza domande passa; un errore nella guardia fa uscire;
  - **domande perse:** `session.end` con domande non avvisate scrive `ui:lost:` prima che le chiavi della sessione
    spariscano, con i gestori veri della fondamenta e della UI; dopo l'avviso di `/exit` no; la
    sessione dopo, con `terminal`, mostra l'avviso nella fascia e cancella la chiave; con sole superfici `vscode` la
    chiave resta;
  - **Inspector:** `/hindsight-debug` apre il pannello; un evento del log finto compare in cima, con i campi in un
    `Code`; nessuna chiave `sensitive`; evento `shadow` compreso; lista vuota con il testo esatto; con `debug_panel:
    auto` il primo evento di recall apre il pannello senza `focus`, un evento `config` no; nessuna apertura da sola con
    `hindsight-domande` aperto o dopo una chiusura della persona; il comando lo apre lo stesso;
  - **impostazioni:** `/hindsight-impostazioni` apre il pannello sulla scheda `Funzioni`; un clic su una scheda mostra le sue righe e
    la salva in `ui:tab`; dopo un reload il pannello torna sulla stessa scheda; un clic su un valore chiama `config.set`
    con chiave e valore; nel campo di un numero, di un testo e di una lista Invio scrive il valore letto (lista divisa
    sulle virgole); un valore non valido non chiama `config.set` e dà la riga del motivo; `{ deny }` dà la sua riga; le
    chiavi segrete come `impostata` e `vuota`, senza campo, anche quando `config.list` finto le dà come righe `text`
    con un valore vero, che non compare né nell'albero né nel log; nota del file del progetto; riga bloccata; su `mobile` il
    pannello si disegna con i valori liberi come testo;
  - **senza superfici:** `available()` falso, nessuna scrittura nello store, i comandi rispondono senza pannello.
- **Punto secondario: core con `bun test`**, approvato dall'utente il 2026-10-27, per la logica senza `$`:
  - testi esatti di domande, «(1 di N)», etichette, riga di stato, risposte dei comandi, testo di `/exit` e avviso delle
    domande perse, al singolare e al plurale;
  - regola di `/exit`: nessun avviso, avviso senza una delle domande aperte (anche con lo stesso `createdAt` di una
    domanda avvisata), avviso che copre tutte le domande;
  - conteggio a `session.end` e somma delle chiavi `ui:lost:`;
  - vista della fascia: blocco della domanda solo con il pannello non in vista;
  - righe delle impostazioni: una sola scheda per ognuna delle 59 chiavi del catalogo con un campo in `/config` e per `debug_panel`, scheda
    `Altre` per una riga sconosciuta, ordine, lettura del testo di un campo (numero, lista, testo vuoto) e controllo con
    le regole di validità della config, chiavi `sensitive` mai in chiaro, valore del progetto diverso, riga bloccata;
  - apertura da sola dell'Inspector: tipi di evento che la fanno partire, pannello delle domande aperto, chiusura della
    persona;
  - lista dell'Inspector: ordine, tetto di 100 (lo svuotamento a un id nuovo si prova nella mod: la lista sta nei dati
    della sessione aperta, ICH-265);
- **Mai** rete, server Hindsight, store, log o `/config` veri nei test.
- **Esempi già nel repo:** `spike/ich-191/tests/spike.test.ts` (`claude plugin test` con `$` finto); `spike/ich-194/test/`
  (`bun test` sul core); le decisioni sui test della fondamenta, del failcheck, del recall e del retain. `$.ui.mount` non
  ha ancora esempi nel repo: l'esempio è nei commenti in testa ai tipi di Claude Code (`notes`, ciclo sulle superfici).
- **Comando unico:** `mise run test-mod`.

## Fuori perimetro

- Logica, testi e risposte delle domande (`openQuestions`, `answerQuestion`, POST, PATCH, righe del §14): spec del
  retain.
- Contenuto e attesa del pannello del recall: spec del recall.
- Testi, stato e consegna degli avvisi del failcheck: spec «knowledge page e failcheck».
- Pulizia delle sessioni morte e battito: fondamenta.
- La scrittura delle chiavi segrete e del file del progetto dal pannello delle impostazioni.
- La riduzione del catalogo delle chiavi: l'utente la valuterà con la mod in uso (D4).
- La statusline nativa di Claude Code (una mod non la disegna), le notifiche `$.ui.notify` e i toast.
- I comandi degli strumenti (`promote`, `reflect`, `dream` e gli altri) e i tool MCP: arrivano dopo il retain (ADR 0004).
- Ogni modifica a Trinity.

## Note

- **Decisioni dell'utente del 2026-10-27:** i punti di test (mod con `claude plugin test` e `$.ui.mount` come punto
  principale, core con `bun test` come secondario); D1, Inspector anche aperto da solo con `debug_panel: auto` (§12);
  D2, riga di stato solo con domande aperte (§10); D3, la chiusura a mano del pannello delle domande vale «dopo» (§4);
  D4, tutte le chiavi nel pannello delle impostazioni, divise in schede per area (§13).
- **Catalogo delle chiavi:** il 2026-10-27 l'agente ha proposto di tenerne 32 su 60, con le altre come costanti (regola:
  chieste da un'ADR, sui dati e sulle pagine, cambiate nella storia di `hindsight.config.json` di Trinity o misurate da
  un benchmark, più l'interruttore del log). L'utente ha scelto di tenerle tutte e di valutare più avanti, con la mod in
  uso, quali togliere.
- **Scelte della spec, senza ADR:** riga del context nella fascia (§8); tasto `p` per «Apri il pannello»; avviso delle
  domande perse nella fascia con il `Chiudi` del failcheck, come l'ADR 0016; testi nuovi dei comandi, della guardia di
  `/exit`, dell'avviso delle domande perse e del pannello delle impostazioni.
- **Differenze dal legacy coperte da ADR:** consenso con i bottoni (ADR 0006); domande in fila senza TTL, scartate a fine
  sessione con gli avvisi (ADR 0007); pannello, fascia e tasti (ADR 0008); debug fuori dal contesto (ADR 0009); avvisi
  nella fascia (ADR 0016); campo del context (ADR 0020).
- **Copre** ICH-165 (pannello di debug) e ICH-172 (pannello delle impostazioni), segnate come doppioni di ICH-233 il 2026-10-27.
- **Da provare nella prima issue**, nella REPL vera:
  - soglie di 144 e 110 colonne per `hindsight-domande` aperto da `changed()`, e il passaggio dalla fascia al pannello
    quando il terminale si allarga;
  - `$.ui.open` chiamato dal lavoro staccato del retain, dopo il ritorno del gestore di `turn.complete`;
  - `$.ui.open` con `focus: true` su un id già aperto e in attesa, dalla pressione di «Apri il pannello»: se non lo
    colloca, la mod lo chiude e lo riapre (da un comando, senza `focus`, lo colloca: provato il 2026-12-29, 2.1.358);
  - la fascia accanto a blast-radius con domanda e avvisi insieme;
  - `$.ui.focus` dentro `onSubmit` del campo; `Input` nel pannello sul desktop;
  - `$.config.set` sulle righe della mod: ricarica la mod? Il pannello resta aperto (§13)?;
  - un pannello aperto resta dopo un reload della mod (§4);
  - alias di `/exit` (per esempio `/quit`) e il loro `e.command`;
  - `$.ui.status` su desktop, VS Code e mobile;
  - soglie del pannello aperto da solo su desktop e VS Code.
- **Limiti noti:** un reload perde bozze del context e lista dell'Inspector, quindi anche un cambio nel pannello delle
  impostazioni svuota l'Inspector; un cambio nel pannello delle impostazioni
  ricarica la mod, quindi perde il lavoro staccato in volo del retain (spec del retain §3), come un cambio in `/config`;
  su VS Code e mobile la persona apre le domande con `/hindsight-domande`, perché lì la fascia non c'è.
