# Blueprint: scheduler di risorse e model router

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Proposta originale con browser-lanes, switchboard e review-watch come casi di studio.

## Risorse

Un browser session-specific, un processo di review e un budget AI sono risorse distinte. La coda del browser non deve rallentare task che non usano il browser. Un task che attende una risorsa deve avere cancellation e deadline.

## Ownership

`Lease { resourceId, ownerSessionId, ownerAgentId?, epoch, expiresAt, acquiredAt }`.
Conservare la lease nell’autorità che possiede la risorsa. Store get/set non è un protocollo di lock affidabile. Un lease scaduto non prova che il processo sia morto: usare fencing token se il backend lo supporta. Non uccidere processi trovati solo per nome senza verificare ownership.

## Routing modello

Precedenza suggerita: modello esplicitamente richiesto, vincoli del task, limiti organizzativi, preferenza costo/qualità, classificatore opzionale. Se la decisione è incerta o il provider non risponde, conservare il baseline. Fork e teammate vanno trattati secondo la loro semantica, non come normali spawn.

Separare picker cost e execution cost. Non incorporare il listino di una mod community come fonte economica ufficiale. Mostrare “sconosciuto” quando mancano model ID o usage.

## Telemetria locale

Durata, queue depth, timeout, denial count, cache read/write e risultato del task. Non trasmettere automaticamente prompt, path, codice o chiavi a un provider per classificare un’etichetta. Anche una label può contenere dati privati: una descrizione breve non garantisce anonimato.

## Test

Lease rinnovata, agent morto, sessione disconnessa, browser isolato non disponibile, serializzazione tra subagent, modello esplicito, classificatore lento, output malformed, confidence bassa, listino sconosciuto, callback dopo reload. Le prove con mock devono essere affiancate a smoke test reali di Playwright/MCP e dei processi su OS target.

## Fonti

- Analisi dei sorgenti inclusi e proposta progettuale originale; vedere il catalogo e i commit in `fonti/repository.json`.
