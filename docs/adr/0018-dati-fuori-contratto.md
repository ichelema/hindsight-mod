---
status: accepted
date: 2026-10-25
---

# Dati fuori contratto: valore sotto o errore, mai gli effetti casuali del Python

Due casi non succedono con server e config sani: un valore di config senza senso e una risposta di un servizio fuori dal
suo formato. Il legacy li tratta per caso, con gli effetti del Python: l'hook si ferma, un indice negativo toglie
l'ultimo elemento, `true` vale 1, una lista assente dà zero risultati senza avviso. La mod non copia questi effetti e
segue due regole.

- **Config senza senso.** Un valore che non ha senso per la chiave non è valido: per esempio 0 o un negativo dove serve
  un numero positivo, un numero con decimali dove serve un intero. La mod lo ignora e usa il valore sotto, come la
  fondamenta (§5) fa con ogni valore non valido. Ogni spec scrive la validità aggiunta di ogni chiave.
- **Risposta fuori formato.** Una risposta che non rispetta il formato del servizio vale come un errore di quel servizio.
  Il formato è lo schema OpenAPI di Hindsight 1.2.1, oppure il formato documentato di Voyage e di Anthropic. La mod usa
  il ripiego che la spec ha già per gli errori in quel punto. Ogni spec scrive quale ripiego vale per ogni caso:
  - per tutta la risposta, lo stesso ripiego di un errore di rete: per esempio il rerank fallito o il bank senza
    risultati;
  - per una voce di una lista che la spec usa una per una, come un record di `/operations`: la voce si salta;
  - per un campo che la logica di oggi sostituisce già quando manca, come il titolo di una knowledge page (l'id al posto
    di `name`): la stessa sostituzione.
- **Dentro il contratto vale il legacy**, anche quando il risultato è strano: per esempio una memoria con `type` `null`
  dà `(None)` nel blocco del recall, come oggi.
- **Ogni caso ha un test.**

**Perché:** decisione dell'utente del 2026-10-25 (spec «recall», dopo la review di `gpt-bridge:reviewer`). Gli effetti
casuali non sono logica da conservare (ADR 0001): nessuno li ha scelti, cambiano da un caso all'altro e a volte
nascondono un guasto. Per esempio oggi una risposta di Voyage senza la lista dei punteggi toglie tutte le memorie senza
avviso; con questa ADR vale come rerank fallito, e il failcheck segnala il reranker degradato. Con le due regole ogni
caso ha un comportamento prevedibile, scritto nella spec e provato da un test.

**Opzione scartata dall'utente (2026-10-25):** copiare il comportamento del legacy anche con i dati fuori contratto.

**Rispetto al legacy:** cambiano solo i casi fuori contratto. Casi coperti al 2026-10-26:

- spec «recall»:
  - validità più stretta di cinque chiavi: `recall_min_prompt_chars`, `recall_max_prompt_chars`, `recall_max_results`,
    `recall_max_results_multibank`, `recall_per_bank_candidates`;
  - risposta di Hindsight fuori formato (corpo non oggetto, `results` assente o non lista, una memoria non oggetto o con
    `text`, `type` o `entities` del tipo sbagliato): vale come errore del bank. Oggi l'hook si fermava, oppure `results`
    assente dava zero risultati senza `recall_error`;
  - risposta di Voyage fuori formato (corpo non oggetto, `data` assente o non lista, una voce non oggetto, `index` non
    intero, `relevance_score` non numero; un booleano non vale come numero): vale come rerank fallito. Oggi `data`
    assente dava zero risultati senza avviso, `true` valeva come indice 1, `index` e `relevance_score` assenti valevano
    -1 e 0, e quasi tutti gli altri casi andavano nel ripiego;
- spec «knowledge page e failcheck»:
  - validità più stretta di quattro chiavi: `mental_models_inject_ids`, `mental_models_inject_max_chars`,
    `failcheck_window_hours`, `failcheck_timeout`;
  - titolo dall'id se `name` non è una stringa (oggi con `null` il titolo era `None`); pagina con `content` non stringa
    saltata (oggi l'hook si fermava); JSON non oggetto da `/operations` trattato come errore del bank (oggi l'hook si
    fermava); record senza `created_at` leggibile saltato (oggi finiva in un gruppo con `created` vuoto, mai potato);
- spec «retain» (2026-10-26):
  - validità più stretta di quattro chiavi: `retain_every_n_turns`, `retain_overlap_turns`, `retain_max_files`,
    `retain_max_cmds`;
  - recall dei candidati: un corpo fuori formato (non oggetto, `results` assente o non lista) dà una lista vuota per quel
    bank, come un errore; una memoria non oggetto, con `id` o `text` non stringa o con `document_id` né stringa né `null`
    si salta, e le altre restano. Oggi un corpo non oggetto o senza `results` dava già una lista vuota; un `results` non
    lista e non vuoto, una memoria non oggetto o una memoria con `text` di un altro tipo fermavano il worker; una memoria
    con `text` `null` si scartava; una memoria senza `id` restava senza ritiro possibile; un `document_id` di un altro
    tipo valeva come assente;
  - `/memories/list`: un corpo fuori formato (non oggetto, `items` non lista, `total` non intero) lascia il documento
    com'era, come una GET fallita; un fatto non oggetto, con `id` non stringa o con `text` presente e non stringa si
    salta. Oggi `total` non intero non contava, un fatto con `text` di un altro tipo fermava il worker, un fatto con
    `text` `null` si scartava già e un fatto senza `id` entrava, con il solo controllo dei doppioni per testo;
  - risposta del gate fuori dallo schema strict che la mod chiede a OpenAI (per OpenAI il formato è quello schema):
    proprietà in più o più di 5 `durable_claims` danno un errore del gate, come nel filtro del recall. Oggi il worker la
    accettava. `contradicted` e `contradiction_reason` assenti valgono ancora `[]` e `""`, perché il legacy li sostituisce
    per scelta (terzo caso della regola);
  - `input.command` o `input.file_path` non stringa in una chiamata a tool della finestra: nessun comando e nessun file.
    Oggi il worker si fermava.

## Estensione del 2026-11-28: un `index` ripetuto nella risposta di Voyage (ICH-248)

Il formato di Voyage dà ogni candidato una volta sola in `data`. Una risposta che ripete un `index` è fuori contratto,
e la spec del recall non diceva cosa fare: la stessa memoria entrava due volte nel blocco e `min_score_filtered`
diventava negativo (review indipendente di ICH-248, finding 2).

**Decisione dell'utente del 2026-11-28** (ICH-248): la voce ripetuta si salta, come una voce con `index` fuori dai
candidati (secondo caso della regola). Dopo l'ordinamento per `relevance_score` decrescente vale la prima voce di ogni
`index`, cioè quella col punteggio più alto; le altre memorie restano. `min_score_filtered` conta anche le voci saltate
così.

Scartati: il rerank fallito per tutta la risposta, che con la soglia attiva toglie anche le memorie buone; il doppione
lasciato entrare, che inietta due volte la stessa memoria.
