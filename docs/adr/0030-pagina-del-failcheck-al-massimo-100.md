---
status: accepted
date: 2026-11-20
---

# Pagina del failcheck al massimo 100

INTENTIONAL CHANGE.

Il legacy accetta ogni numero in `failcheck_page_limit` e chiede a `/operations` pagine da
`max(1, parte intera del valore)` record (`spec/knowledge-page-failcheck/spec.md` §2 e §7.3). Il contratto OpenAPI
1.2.1 di `GET /v1/default/banks/{bank_id}/operations` dichiara invece `limit` intero tra 1 e 100
(`doc/api/openapi-1.2.1.local.json`; il `.d.ts` generato lo riduce a `number`). Con un valore da 101 in su un server
conforme risponde `422` alla prima pagina di ogni bank: l'evento `failcheck` dice `error: status`, `status: 422`,
`outcome: none`, e nessuna anomalia compare (review GPT di ICH-243, server finto conforme; non provato sul server vero).

**Decisione dell'utente del 2026-11-20** (ICH-565): un `failcheck_page_limit` la cui parte intera supera 100 non è
valido. La chiave va nell'evento `config` con il motivo `invalid` e resta il valore sotto (fondamenta §3), di solito il
default 100. Sotto 100 resta la regola di oggi: `max(1, parte intera del valore)`, quindi 0 e i negativi valgono 1.

Scartati: inviare al massimo 100 senza dirlo nel log; lasciare il comportamento di oggi, che fa fallire il controllo a
ogni prompt.

**Perché:** è la regola dell'ADR 0018 per i valori senza senso (un valore non valido lascia il valore sotto), e l'evento
`config` mostra che il valore è stato scartato.

**Nota del 2026-12-01 (contratto 1.3.0):** nel contratto 1.3.0 `limit` di `/operations` non ha più il massimo, e il
server riduce a 100 i valori più alti invece di rispondere `422` (provato sulla VPS: `limit=101` → 200 con `limit` 100).
La regola di questa ADR resta com'è: il riallineamento del contratto non la cambia, e un valore oltre 100 non dà comunque
più di 100 operazioni. Cambiarla chiede una decisione nuova dell'utente.
