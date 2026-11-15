---
status: accepted
date: 2026-11-15
---

# Difetti del legacy corretti nei comandi

INTENTIONAL CHANGE.

L'ADR 0001 chiede di decidere in un'ADR ogni difetto del legacy che la mod corregge. La review della spec dei comandi
(`spec/comandi/spec.md`) ne ha trovati cinque con un effetto visibile. Fonti al tag `legacy-baseline`.

| Difetto di oggi | Con la mod |
|---|---|
| `hindsight-promote.py --move` non controlla il bank d'origine: un move dal core salva sul core e poi cancella l'originale dal core (righe 242-301) | `promote_move` rifiuta il core e i bank di `promote_exclude_banks` come origine, senza richieste |
| la cache del triage è per `bank/doc_id` senza `content_hash`: un documento riscritto tiene il verdetto vecchio (righe 209-218) | il verdetto vale solo con lo stesso `content_hash`; un documento cambiato torna da OpenAI |
| `GET /banks` di promote e `GET /mental-models` di `hindsight-mental-models.sh` leggono una sola pagina (100 voci) | le liste si leggono fino all'ultima pagina |
| `seed-kp` cerca le pagine esistenti solo a due livelli dell'albero e ricrea una pagina più in basso (righe 148-154) | `seed-pages` guarda tutto l'albero |
| un errore HTTP di promote esce come «server Hindsight non raggiungibile» (riga 360), anche per un `DELETE` fallito dopo il retain sul core, senza dire che il core ha già il documento; il JSON della risposta del `DELETE` del move si decodifica ma il chiamante lo ignora (`_request`, 114-116; chiamata, 292) | il messaggio dice il codice HTTP; un delete fallito è un errore che dice che il core ha già il documento e che l'originale resta nel progetto |

**Decisione dell'utente del 2026-11-15** (spec dei comandi, ICH-193), dopo il rilievo della review. Scartati: copiare il
legacy con i difetti; correggerne solo una parte.

**Perché:** il primo e l'ultimo difetto possono far perdere un documento o nascondere un errore. Gli altri tre costano
poco e oggi non cambiano i dati: i bank sono 12 e nessun bank ha più di 100 mental model.
