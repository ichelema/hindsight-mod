# Modelli, rete, processi e background

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Le API di accesso sono `$.fs`, `$.process`, `$.http`, `$.env`, `$.mcp`, `$.settings`: il modulo non ha Node, DOM o timer globals. `process.run` usa argv senza shell e restituisce exitCode/stdout/stderr; errori di avvio e timeout possono rigettare. `http.fetch` restituisce il body in `text`.

`model.complete` invia una richiesta indipendente; `model.fork` include la conversazione e il contesto, senza permettere al modello di chiamare tool. Entrambe consumano credenziali e budget dell’utente. Controllare isAnswered e reason, non soltanto eccezioni.

Da 2.1.292 complete accetta block arrays con cache breakpoint. Per mod distribuite la guida raccomanda il prefisso statico in prompt; provider/gateway possono influire sull’attribution e sulla cache. Non assumere un cache hit da un countdown.

I timer usano clock.after/every e vengono cancellati al reload. Evitare await su prompt.submit dentro un evento che tiene occupata la sessione: il nuovo turno aspetta l’idle. Session.send consegna a sessioni o agenti, con isDelivered/reason; il nome dichiarato dal mittente non è autenticazione.

Ogni chiamata API è a sua volta un evento intercettabile dalle mod precedenti. Gestire denial e re-entry.

## Fonti

- [S19](https://code.claude.com/docs/en/plugins/mods/api.md)
