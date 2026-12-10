---
status: accepted
date: 2026-12-10
---

# Rilettura delle memorie prima del ritiro

La domanda di ritiro (spec del retain §12) conserva id e testo delle memorie smentite al momento del gate. Al Sì la
mod faceva la PATCH `state: invalidated` sugli id, senza guardare le memorie. La prova di ICH-501
(`doc/prova-ich501.md` §5, finding F1, MEDIUM) ha cambiato il testo di una memoria fra la domanda e il Sì: la mod l'ha
ritirata lo stesso, anche se ora diceva la cosa giusta, e la riga «memoria ritirata» mostrava il testo vecchio. La spec
non diceva cosa fare in questo caso, e `PLAYBOOK.md` §11 lo elenca fra i casi da provare.

Fatti del server (sulla VPS, 1.3.1, 2026-12-10): `GET /memories/{memory_id}` risponde con `id`, `text`, `state`
(`valid` o `invalidated`), `edited_at` e gli altri campi (schema `MemoryUnitResponse` del contratto 1.3.1), e con 404
se la memoria non c'è (il 404 non è nel contratto). Il `text` del GET è identico, carattere per carattere, a quello del
recall da cui nasce il candidato (provato con `get_memory`). Anche i candidati del completamento per documento hanno
lo stesso testo: nel sorgente del server 1.3.1 `GET /memories/list` e il GET di una memoria leggono la stessa colonna
`text` di `memory_units`, senza trasformazioni (review di ICH-661, #2). La PATCH non accetta una condizione (nessun
campo come `if_text` o `if_edited_at`).

## Decisione

1. **Una rilettura prima di ogni PATCH** (decisione dell'utente del 2026-12-06, «rileggi e salta»): per ogni memoria
   della domanda, nell'ordine, `GET <bankUrl>/memories/<id codificato>` senza corpo, poi la sua PATCH, poi la memoria
   dopo. Il GET ha la scadenza della PATCH, 10 s, e l'id si codifica allo stesso modo.
2. **Testo cambiato → memoria saltata.** Se il `text` è diverso dal `text` della domanda, con un confronto esatto e
   senza normalizzare, la mod non fa la PATCH, scrive la riga «memoria NON ritirata — il testo è cambiato dopo la
   domanda, ora dice «…»» con il testo di adesso, e passa alla memoria dopo.
3. **Memoria assente o già ritirata → memoria saltata** (decisione dell'utente del 2026-12-10). Con 404 la riga dice
   «non esiste più»; con `state` `invalidated` dice «era già ritirata», anche se il testo è cambiato, e la PATCH non
   sovrascrive motivo e data del primo ritiro. Tutte e due le righe mostrano il testo della domanda. **Eccezione**
   (review di ICH-661, #1, decisione dell'utente del 2026-12-10): una memoria `invalidated` con `invalidation_reason`
   uguale al motivo della domanda è il ritiro di un Sì precedente della stessa domanda, con la PATCH scaduta ma arrivata
   al server (la richiesta resta in volo fino a 30 s). Conta come ritirata da questa risposta: riga «memoria
   ritirata», id in `ids`, nessuna nuova PATCH. Il server salva il motivo così come arriva nella PATCH.
4. **Lettura fallita → come una PATCH fallita** (decisione dell'utente del 2026-12-10, «ferma e riprova»): un altro
   stato non 2xx, `timeout`, `network`, `invalid`, un corpo 2xx non JSON (`json`), senza `text` stringa
   (`format: text`) o con `state` diverso da `valid` e `invalidated` (`format: state`, ADR 0018). Le richieste dopo si
   fermano; la memoria e le successive tornano nella domanda con lo stesso id; la riga è quella del ritiro fallito e un
   nuovo Sì rilegge. La mod non ritira mai una memoria senza averne letto il testo e lo stato. Anche `state` assente
   vale `format: state`, benché il contratto 1.3.1 gli dia il default `valid`: il server 1.3.1 lo manda sempre, e
   senza lo stato la mod non sa se la memoria è già ritirata (review di ICH-661, #3, decisione dell'utente del
   2026-12-10; scartato: `state` assente = `valid`).
5. **Le memorie saltate escono dalla domanda**, anche dopo un errore: un altro Sì non cambierebbe l'esito. Le loro
   righe escono nell'ordine delle memorie; dopo un errore prima le righe delle saltate, poi quella del ritiro fallito,
   che in «Già ritirate» elenca solo le memorie ritirate da questa risposta.
6. **Evento:** `invalidate_consent` ha il campo nuovo `skipped`, la lista delle memorie saltate come
   `{"id", "why"}` con `why` tra `changed`, `missing` e `invalidated`, sempre presente (vuota con No). `action` resta
   `invalidated` quando non c'è un errore, anche se tutte le memorie sono saltate e `ids` è vuoto. Il log non porta i
   testi delle memorie.

## Perché

Il ritiro è un'azione esplicita della persona su un testo che ha visto. Se il testo è cambiato, il Sì non si riferisce
più alla memoria di adesso, che può essere stata corretta proprio perché era sbagliata. Rileggere costa una richiesta
per memoria, sulla stessa risposta che la persona aspetta già; la domanda tipica ha una o due memorie. Fermarsi su una
lettura fallita tiene la regola «nessun ritiro senza il testo» anche con il server in difficoltà, con lo stesso
percorso di una PATCH fallita, già noto alla persona. Una memoria assente o già ritirata non cambia con un altro Sì:
rimetterla nella domanda la farebbe fallire allo stesso modo finché la persona non risponde No.

**Limite:** fra il GET e la PATCH la memoria può ancora cambiare, perché la PATCH del server non accetta una
condizione. La finestra è quella di una richiesta, contro i minuti fra la domanda e il Sì di prima. Il ritiro resta
reversibile con `{"state":"valid"}`.

## Scartati

- **Rileggere e ritirare comunque, mostrando il testo di adesso** (2026-12-06): la persona vedrebbe il testo nuovo
  solo dopo il ritiro.
- **Lasciare il limite scritto** (2026-12-06): F1 resta, e la riga mostra un testo che sul server non c'è più.
- **Lettura fallita: saltare la memoria e continuare, oppure ritirarla lo stesso** (2026-12-10): la prima perde il
  ritiro senza un modo di riprovare; la seconda ritira proprio quando la mod non sa che cosa dice la memoria.
- **Memoria assente o già ritirata: fermarsi e riprovare, oppure fare la PATCH** (2026-12-10): ogni nuovo Sì
  fallirebbe allo stesso modo; la PATCH su una memoria già ritirata sostituisce motivo e data del primo ritiro.
- **Dopo una PATCH scaduta, «era già ritirata» com'è, oppure una nuova PATCH** (review di ICH-661, #1, 2026-12-10):
  la prima dice «NON ritirata» per un ritiro fatto proprio da questa domanda e lo toglie da `ids`; la seconda
  sostituisce la data del ritiro con una richiesta in più.
- **Confronto normalizzato** (spazi, a capo): il server restituisce lo stesso testo del recall, quindi un testo diverso
  anche solo negli spazi è un testo cambiato da qualcuno.

## Rispetto al legacy

Scostamento dalla logica del legacy (`memory/feedback_regole-porting.md`, regola 2): il legacy fa la sola PATCH per
ogni memoria. I vettori `ritiri` di `fixtures/retain/vettori-legacy.json` restano com'erano e descrivono le PATCH: il
loro test controlla in più che ogni PATCH segua il GET della stessa memoria.
