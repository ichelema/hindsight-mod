---
status: accepted
date: 2026-11-14
---

# Redazione dei segreti nei tool MCP che scrivono

INTENTIONAL CHANGE.

**Oggi:** lo shim MCP (`mcp/hindsight-mcp-shim.sh`) passa ogni chiamata al server così com'è, tramite `mcp-remote`.
Quando il modello chiama `retain`, `sync_retain` o `update_memory`, il testo che ha scritto arriva nel bank senza
filtri. Se il modello copia una password o un token visto in un file o in un comando, il segreto resta in memoria e
torna fuori a ogni recall. L'ADR 0013 ha portato la redazione nel retain automatico, nel recall e nel debug, ma non nei
tool MCP, che allora stavano fuori dalla mod.

**Con la mod:** prima di mandare la chiamata al server, la mod passa da `redact` (insieme stretto, `spec/fondamenta/spec.md`
§11) i campi di testo dei tre tool che scrivono:

- `retain` e `sync_retain`: `content`, `context` e ogni valore stringa di `metadata`;
- `update_memory`: `text` e `context`.

Il testo trovato diventa `[REDACTED]`, con la regola di S1 per le chiavi PEM. La risposta al modello dice quanti tratti
la mod ha coperto, così il modello sa che la memoria salvata è diversa dal testo che ha scritto. Gli altri campi
(`tags`, `document_id`, `timestamp`, `entities` e gli id) e gli altri 13 tool passano come oggi.

**Decisione dell'utente del 2026-11-14** (spec dei tool MCP, ICH-193). L'insieme è lo stretto, come per il dialogo
nell'ADR 0013: trova solo forme esplicite (PEM, `Authorization`, `password=` e simili, token GitHub e Slack, chiavi
`sk-ant-`, JWT) e quindi cambia di rado un testo normale. Un nome come `COSMOS_PRIMARY_KEY=…` lo troverebbe solo
l'insieme largo, che la mod non ha più (ADR 0031: era solo per gli esiti dei comandi del retain).

**Perché:** un segreto in memoria esce a ogni recall, anche in un altro progetto quando la memoria è nel core. La
redazione esiste già nella fondamenta e costa una chiamata per campo.
