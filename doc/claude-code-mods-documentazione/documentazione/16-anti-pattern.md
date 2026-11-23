# Anti-pattern osservati e correzioni progettuali

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Analisi del corpus, non lista di bug certificati in ogni mod.

| Anti-pattern | Conseguenza | Alternativa |
|---|---|---|
| Regex shell usata come boundary forte | Wrapper e espansioni cambiano l’azione | Typed tool o enforcement nel sistema finale |
| Journal prima di next chiamato “modifiche applicate” | Tentativi negati diventano successi | Separare attempt e outcome |
| get/set condiviso chiamato atomico | Lost update | Autorità single-writer o backend transazionale |
| Await prompt.submit nel turno attivo | Dipendenza circolare con idle | Submission esterna non bloccante con error handling |
| UI render lancia processo | Molti effetti per redraw | Worker + snapshot del risultato |
| Callback usa “ultimo comando” globale | Consenso sulla operation sbagliata | Catturare operation ID/inputDigest |
| Band rimpiazza next tree | Altre mod spariscono | Composizione consapevole e budget righe |
| Cache countdown equivale a cache hit | Misura economica falsa | Usage reale della richiesta |
| Costi hard-coded equivalgono a fattura | Stima spacciata per costo effettivo | Fonte/versione e campo estimated |
| Catch generico su background | Errori invisibili | Stato degradato e debug senza segreti |
| Helpers generici ricevono `$` da import | Scanner non riconosce le calls | Adapter locali e dominio puro |
| Reload considerato solo estetico | Stato e callback cambiano | Test di generation e reidratazione |

Non rimuovere test upstream che dimostrano limiti. Conservare risultati upstream separati dalle verifiche del dossier. Una mod scritta per un workflow personale è utile come pattern ma non definisce automaticamente la policy desiderata da un altro team.

## Fonti

- Analisi dei sorgenti inclusi e proposta progettuale originale; vedere il catalogo e i commit in `fonti/repository.json`.
