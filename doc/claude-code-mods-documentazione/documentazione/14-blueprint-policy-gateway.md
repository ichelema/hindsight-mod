# Blueprint: policy gateway con approval workflow

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Proposta originale, costruita a partire dai pattern del corpus.

## Scopo

Separare valutazione del rischio, evidenza della preview e consenso all’azione. Blast Radius mostra il pattern di hold, Merge Gate mostra un gate con stato esterno. Nessuno dei due sostituisce un parser shell completo o un enforcement lato servizio.

## Decision record

`Decision { operationId, inputDigest, policyVersion, observedRevision, class, reason, previewStatus, reviewerChoice, deadline }`.

La scelta si applica solo all’input valutato. Se comando, cwd, revisione o destinatario cambia, rivalutare. Un digest non elimina il TOCTOU: per operazioni sensibili occorrono precondizioni verificate nel sistema che applica la modifica.

## Pipeline

Adapter evento → normalizzazione → policy deterministica → preview read-only → UI ask → ricontrollo precondizioni → next → outcome.

Non eseguire una status migration alla cieca: può caricare codice del progetto. Preview fallita è unavailable, non “nessuna modifica”. Un comando shell con più segmenti va valutato interamente: una preview della prima parte non copre il resto.

## Classi di decisione

| Classe | Comportamento proposto |
|---|---|
| Observe | Prosegue e registra outcome |
| Advisory | Segnala senza cambiare esecuzione |
| Confirm | Richiede scelta specifica; assenza risposta rifiuta |
| Mandatory deny | Rifiuta senza override della stessa mod |

La mod deve dichiarare quale classe implementa. Una regex usata come reminder non va presentata come policy impermeabile. Per un blocco forte preferire tool typed, protezione branch e ACL lato sistema.

## Liveness

La coda deve essere limitata, ogni elemento cancellabile, le risposte legate alla stessa operation. Un reload invalida i callback obsoleti. In un headless run senza UI un confirm non diventa allow. L’attesa deve stare in una API del runtime compatibile con il budget, non in una promise privata eterna.

## Test

Input quoting/escaping, heredoc, command substitution, wrapper, env assignment, git -C, pipeline, force-with-lease, cwd dinamico, preview incompleta, risposta diversa dall’opzione attesa, abort, callback del pane precedente, duplicate delivery e policy backend indisponibile. Per tool.check e plugin.register usare refusal shape del relativo evento, non quella di tool.call.

## Fonti

- Analisi dei sorgenti inclusi e proposta progettuale originale; vedere il catalogo e i commit in `fonti/repository.json`.
