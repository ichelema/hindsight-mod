# Blueprint: control plane per refactor multi-agent

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Proposta originale di mod complessa; non è un plugin già implementato.

## Obiettivo

Seguire un refactor lungo con più agenti, conflitti sui file, review e test, senza confondere una proposta con una modifica applicata. Usare mission-control per l’osservabilità, replay-theater per timeline e agent-radar per drill-down. Non copiare la semantica del replay che registra anche tentativi falliti come se fossero successi.

## Modello di dominio

`Run { id, schemaVersion, generation, sessionId, phase, tasks, operations, checkpoints }`.
`Task { id, agentId?, dependencies, plannedPaths, status, acceptanceEvidence }`.
`Operation { id, turnId, agentId?, tool, target, startedAt, endedAt?, outcome }`.

plannedPaths sono intenzioni, non lock. Il file realmente toccato va registrato dall’evento osservato. Un path va normalizzato con la semantica del filesystem in uso; string prefix non basta a stabilire containment o identità con symlink.

## Event map

| Evento candidato | Azione |
|---|---|
| session.start | Registrare comando, ripristinare indice leggero |
| agent.spawn | Correlare task e agent, conservare esito effettivo |
| tool.call Edit/Write | Osservare prima e dopo next |
| turn.complete | Chiudere proiezione del turno; non agenti ancora attivi |
| classic.SessionStart | Reidratare dopo reset applicabili |
| ui.render Pane | Disegnare task graph e evidenze |
| command.run | Esporre stato, review e export deliberati |

Il tipo preciso degli eventi va rigenerato per la build locale.

## Algoritmo di conflitto

Le collisioni sui file sono warning con evidenza di sovrapposizione temporale; non dimostrano un conflitto Git. Per una protezione forte, ciascun worker opera in un worktree indipendente e il coordinatore integra patch con le precondizioni verificate. Se due patch dipendono dallo stesso base blob, confrontare quella base prima di applicarle.

## Criteri di accettazione

Nessuna operation perde il proprio outcome; due completion identiche non duplicano contatori; un agente background resta running dopo fine turno main; clear/reload non riapplicano modifiche; export non contiene segreti; test e review sono evidenze su una revisione esatta, non su “ultimo branch”. Il gate finale viene invalidato se cambia il tree hash.

## Matrice di test

Testare interleaving di agenti, denial, throw prima/dopo next, timeout, task senza agentId, completion tardive, checkpoint mancante, rename, file binari, worktree cambiato, conflitto base blob, reset e perdita host. In live smoke test usare repository sacrificabile. I test pure-domain e quelli del test kit verificano aspetti diversi.

## Fonti

- Analisi dei sorgenti inclusi e proposta progettuale originale; vedere il catalogo e i commit in `fonti/repository.json`.
