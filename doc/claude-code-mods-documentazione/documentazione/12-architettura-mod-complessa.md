# Architettura consigliata per una mod complessa

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Questo capitolo è una proposta originale, non una specifica Anthropic.

## Confini dei moduli

| Layer | Responsabilità | Esempio nel corpus |
|---|---|---|
| Entry/adapter | Registrazioni literal, accesso `$`, traduzione eventi | hooks/register.tsx |
| Dominio puro | Reducer, parsing, stato e invarianti | mission-control tree/map; switchboard route |
| UI | Projection dello stato e callback | md-preview e agent-radar |
| Persistenza | Versioni schema, retention, reidratazione | session-saver |
| Integration | Timeout, protocollo, error mapping | browser-lanes e glance |
| Policy | Decisioni esplicite e denial deterministico | blast-radius e merge-gate |

Il vincolo del validator su `$` favorisce adapter locali al file entry: i helper importati ricevono dati serializzabili e restituiscono decisioni, non il motore. Evitare dependency injection generica che rende invisibili le calls allo scanner.

## Identità e causalità

Distinguere sessionId, turnId, agentId e tool_use_id. Usare un executionId di dominio se serve: non sostituirlo ad agentId. Un evento avviato e un evento completato devono riferirsi alla stessa operation; non usare il contenuto del comando come unica identità. Un completion tardivo non deve sovrascrivere la generazione corrente della UI.

Per ogni task conservare `pending → running → succeeded|failed|denied|aborted`. Aggiungere `unknown` quando non si è osservato l’esito. Non equiparare “hook ha visto l’input” a “tool ha eseguito”. Non inferire un successo dal silenzio di un processo.

## Concorrenza

Una sessione con subagent può produrre tool call sovrapposte. Separare read-only refresh e side effect. Una coda locale serializza i guard, ma non coordina altre sessioni o processi. Per risorse condivise usare un servizio proprietario della risorsa con lock/lease espliciti, oppure un backend che documenti transazioni; non inventare compare-and-swap in `$.store`.

Il reducer deve essere idempotente per operation ID; i worker devono usare generation token, deadline e segnale di cancellazione. I timer non devono accumulare refresh se il precedente è ancora in corso. Usare single-flight con dirty flag: almeno un refresh finale, non un processo per ogni render.

## Persistenza

Conservare una schemaVersion, validare dati importati, migrare senza sovrascrivere valori sconosciuti. Limitare byte e record, mantenere chiavi per elemento/sessione e descrivere retention. I payload sensibili non devono diventare metadati dell’indice. Un journal di osservazione non è un backup transazionale.

## Costi e modello

Usare chiamate AI per sintesi/classificazione e logica deterministica per l’esecuzione. Validare JSON, enum, lunghezza e confidence, anche se il prompt chiede un formato. Model choice esplicita del chiamante dovrebbe prevalere sul routing automatico. Budget model calls separato dal numero di tool. Registrare costo stimato separatamente dal costo realmente addebitato.

## UI

Una proiezione limitata a N righe deve esporre quanti elementi sono nascosti. Distinguere live, stale, errore e unavailable. Comporre la band restituendo anche il risultato di next quando appropriato; preservare spazio per survey e altre mod. Le chiavi dei controlli devono essere stabili e le azioni associate all’operation visualizzata, non all’ultimo elemento globale.

## Failure policy

Una mod osservativa può degradare conservando il risultato del tool. Una mod di guard deve definire cosa succede prima/dopo next, su timeout e in catch. Un errore di logging non deve eseguire di nuovo una tool call. Un deny post-esecuzione è un cambio del risultato, non un rollback. Le risorse esterne devono avere una storia del proprio stato; nessun controllo solo in UI può garantire atomicità distribuita.

## Contratti con altre mod

Se si aggiunge un namespace con engine.create, documentare ownership, dipendenza, optionalità, errori e versioni. Non rimuovere API sottostanti per comodità. Isolare feature dipendenti da tier organizzativi: un plugin user non diventa un amministratore perché dichiara una policy.

## Fonti

- Analisi dei sorgenti inclusi e proposta progettuale originale; vedere il catalogo e i commit in `fonti/repository.json`.
