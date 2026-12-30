---
status: accepted
date: 2026-11-30
---

# Risposta di `recall` ridotta nei tool MCP

INTENTIONAL CHANGE.

**Al tag `legacy-baseline`:** lo shim MCP (`mcp/hindsight-mcp-shim.sh`) passa la risposta di `recall` così com'è. Ogni
risultato porta `id`, `text`, `fact_type`, `entities`, `context`, `occurred_start`, `occurred_end`, `mentioned_at`,
`document_id`, `metadata`, `chunk_id`, `tags`, `source_fact_ids` e `scores`; in coda all'oggetto ci sono `trace`,
`entities`, `chunks`, `source_facts`, `source_facts_truncated` e `documents`, di solito `null`. Il server ripete lo
stesso oggetto nel testo e in `structuredContent`. `max_tokens` limita solo i `text` dei risultati: nelle 4 recall della
sessione di notcursesruby del 2026-11-30 (lotto ICH-611) i metadati erano il 57–67% della risposta, circa 25k token su
42k, e il modello non li ha usati.

**In Trinity dal 2026-11-30** (commit `e7d3a1a`): lo shim avvia `mcp-remote` dietro
`hooks/hindsight/mcp/hindsight-mcp-filter.mjs`, che riduce testo e `structuredContent` di ogni risposta di `recall`
riuscita. Sul server locale una recall è passata da 5.791 a 2.653 caratteri, con gli stessi risultati nello stesso
ordine.

**Con la mod:** stessa riduzione nel gestore di `tool.call` del solo `recall`, sul testo che arriva al modello
(`spec/tool-mcp/spec.md` §5). Ogni risultato tiene, in quest'ordine:

- `id`;
- `fact_type`;
- `date`: i primi 10 caratteri di `occurred_start`, altrimenti di `mentioned_at`; manca se mancano tutti e due;
- `text`;
- `source_fact_ids`, solo se non è `null`.

Le altre chiavi dell'oggetto restano solo se non sono `null`: così `chunks`, `entities` e `source_facts` chiesti con
`include_*` arrivano ancora al modello. Un testo che non è JSON, o non ha l'array `results`, e una risposta con `isError`
passano come oggi. Gli altri 15 tool non cambiano.

**Decisione dell'utente del 2026-11-30**, dopo l'analisi del contesto della sessione di ICH-611. Scartate:

- `max_tokens` più basso (1500): a parità di metadati taglia i fatti, e nella recall del piano di ICH-611 2 dei 5 fatti
  citati stavano oltre i primi 1500 token di testo;
- `document_id` nel formato ridotto: serve solo a `get_document`, che la sessione non ha usato. I metadati completi di un
  fatto si leggono con `get_memory`.

Questa ADR fa un'eccezione all'ADR 0004 («fino al loro passaggio gli strumenti di oggi restano in Trinity come sono»):
lo shim cambia prima del passaggio, e la mod lo segue per non perdere il risparmio dopo.

**Perché:** ogni recall entra nel contesto della sessione principale e ci resta. A parità di fatti, la risposta ridotta
pesa circa la metà.

**Aggiornamento del 2026-12-29 (decisione dell'utente, server 1.4.1):** anche la chiave `contexts` si toglie, sempre. Dal
server 1.3.2 il `context` di ogni risultato è diventato `context_ref`, e i testi stanno una volta sola in `contexts`, in
coda alla risposta. La regola «le altre chiavi restano se non sono `null`» la teneva, ma senza `context_ref` il modello
non può collegarla ai risultati. Lo shim di Trinity la toglie dal commit `c6a1c4b`; la mod fa lo stesso
(`spec/tool-mcp/spec.md` §5).

**Aggiornamento del 2026-12-30 (decisione dell'utente):** a un `recall` senza `max_tokens` la mod aggiunge
`max_tokens: 2500` prima di mandarlo al server; un `max_tokens` indicato dal modello resta com'è
(`spec/tool-mcp/spec.md` §4). Lo shim di Trinity lo fa dal commit `013a19e`: il default del tool è 4096 e il server non ha
una variabile per cambiarlo. Senza la stessa regola nella mod, al passaggio quei `recall` tornerebbero a 4096. Il limite di
1500 scartato il 2026-11-30 resta scartato. Scartata in Trinity anche `HINDSIGHT_API_RECALL_PREFER_OBSERVATIONS` sul
server (commit `9e5ac9f`, annullato da `53d84c9`): toglieva fatti fra i più pertinenti. Lo schema del tool resta la copia
esatta di quello del server, quindi il modello legge ancora il default 4096.
