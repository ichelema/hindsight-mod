---
status: accepted
date: 2026-12-10
---

# Ripristino REST nella riga del ritiro

Dopo un Sì a un ritiro (spec del retain §13) la riga «memoria ritirata» del §14 dice come ripristinare la memoria
(user story 28). Il testo viene dal legacy: `Per ripristinarla: invalidate_memory con restore=true.` La prova di
ICH-501 (`doc/prova-ich501.md`, finding F3, LOW) ha trovato che il tool MCP `invalidate_memory` del server 1.3.1 ha
solo `memory_id`, `reason` e `restore`: agisce sul bank dello shim MCP. Le memorie smentite vengono dai bank del
recall, che possono essere più d'uno: per una memoria di un altro bank il tool non trova la memoria. La stessa prova
ha visto sul server che `PATCH <bankUrl>/memories/<id>` con `{"state":"valid"}` ripristina una memoria ritirata su
qualunque bank: `invalidated_at` torna null e il recall la ritrova (`memory/reference_server-hindsight.md`).

## Decisione

1. **La riga suggerisce la PATCH REST** (decisione dell'utente del 2026-12-06): `Hindsight: memoria ritirata —
   «<testo, clip a 300>» (bank <bank>, id <id>). Per ripristinarla: PATCH <bankUrl>/memories/<id codificato> con
   {"state":"valid"}.` La prima frase della riga resta com'era.
2. **L'URL della PATCH appena fatta.** `<bankUrl>` è quello salvato nella domanda, lo stesso del GET e della PATCH del
   §13, e l'id si codifica allo stesso modo (vettore `id_da_codificare`: `a/b c` → `a%2Fb%20c`). Vale anche per la
   memoria già ritirata dalla stessa domanda (ADR 0037, punto 3), che ha la stessa riga.
3. **Valori veri anche con credenziali** (decisione dell'utente del 2026-12-10, con il piano di ICH-663; applica la
   decisione dell'utente su ICH-259 del 2026-12-02: store, PATCH e righe hanno il testo vero). Con lo slug che
   `bankEvent` nasconde nel log, la riga mostra bank e URL veri; lo stesso vale per credenziali dentro `api_base`. La
   riga esce con `$.ui.log`: va sullo schermo della persona, non al modello (ADR 0006) e non nel log di debug.
4. **Clip solo sul testo.** Il clip a 300 code point del §5 resta sul testo della memoria; la riga intera non si
   taglia, perché un URL tagliato non funziona. Con bank e id la riga superava già i 300 code point.
5. **La riga descrive la richiesta, non dà un comando:** metodo, URL e corpo, senza un comando `curl`.

## Perché

La riga è l'unico punto in cui la persona legge come annullare un ritiro: deve valere per ogni memoria che la mod può
ritirare, e la mod ritira su ogni bank del recall. La PATCH REST è la stessa richiesta che la mod ha appena fatto, sullo
stesso URL, con lo stato opposto. Un segnaposto al posto delle credenziali renderebbe la richiesta inutile, e il
segnaposto serve al log, che la riga non tocca. La forma descrittiva non dipende da una shell o da un client.

**Limite:** con credenziali nello slug o in `api_base` la riga le mostra sullo schermo, come già mostrava il nome vero
del bank. Restano fuori dal contesto del modello e dal log di debug.

## Scartati

- **Il tool MCP solo quando il bank è quello dello shim** (2026-12-06): due forme diverse per la stessa azione, e per
  gli altri bank serve comunque la PATCH.
- **Lasciare il limite** (2026-12-06): per le memorie di un altro bank la riga suggerisce un'azione che non le trova.
- **Un segnaposto al posto dello slug o dell'URL con credenziali** (2026-12-10): la richiesta suggerita non funziona.
- **Un comando `curl` completo** (2026-12-10): più lungo, legato alle regole di quoting di una shell, e la decisione
  del 2026-12-06 chiede la PATCH, non un comando.
- **Il clip a 300 sulla riga intera** (2026-12-10): taglierebbe l'URL.

## Rispetto al legacy

Scostamento dalla logica del legacy (`memory/feedback_regole-porting.md`, regola 2): il legacy suggerisce
`invalidate_memory con restore=true`. I vettori `ritiri` di `fixtures/retain/vettori-legacy.json` descrivono le PATCH e
non la riga: restano com'erano. Il loro test controlla in più che la riga porti l'URL della PATCH del vettore.
