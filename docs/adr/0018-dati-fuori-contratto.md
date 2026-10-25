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
  Il formato è lo schema OpenAPI di Hindsight 1.0.0, oppure il formato documentato di Voyage e di Anthropic. La mod usa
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

**Rispetto al legacy:** cambiano solo i casi fuori contratto. Casi coperti al 2026-10-25:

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
    fermava); record senza `created_at` leggibile saltato (oggi finiva in un gruppo con `created` vuoto, mai potato).
