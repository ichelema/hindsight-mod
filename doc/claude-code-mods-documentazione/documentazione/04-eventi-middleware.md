# Eventi e middleware

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Ogni hook riceve `$`, `e`, `next`. `e` è deeply frozen: per modificarlo passare una copia. `next(e)` prosegue la catena; non chiamarlo significa rispondere direttamente. Per osservare l’esito, attendere `next`, registrare il risultato e restituirlo invariato.

Tool call e permission check sono punti diversi: `tool.call` può impedire l’esecuzione; `tool.check` decide il verdetto dopo i controlli sottostanti. Un deny restituito dopo l’esecuzione può occultare l’esito, non annullare gli effetti.

`turn.step` e `process.spawn` richiedono async generators: inoltrare lo stream con `yield* next(e)`. Una normale async function non conserva quel contratto.

I matcher possono filtrare con stringhe, array o regex; evitare registrazioni duplicate dello stesso evento senza matcher. La catena segue tier organizzativi, user, append e built-in; il primo hook vede input per primo e risultato per ultimo. Le dependencies influiscono sull’ordine.

Un errore prima di `next` può lasciare proseguire l’evento. Un guard deve avere `.catch` appropriato: se `next.called` è vero, non ripetere effetti. Usare `next.signal` per cancellazione. Non interpretare il completamento di una tool call come successo senza verificare deny/isError.

## Fonti

- [S18](https://code.claude.com/docs/en/plugins/mods/events.md)
