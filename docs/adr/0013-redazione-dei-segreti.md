---
status: accepted
date: 2026-10-23
---

# Redazione dei segreti nel retain, nel recall e nel debug

INTENTIONAL CHANGE.

**Oggi** (`lib/hindsight_secrets.py`, W:575-613):

- in produzione il legacy filtra solo gli esiti dei comandi Bash nella finestra del retain, prima
  di gate, Jev e POST, con l'insieme largo `OUTCOME_SECRET_PATTERNS`: la riga con un segreto si
  scarta, e un comando con un segreto diventa un segnaposto;
- il dialogo non si filtra, per scelta del legacy («il dialogo no»);
- il prompt del recall va in chiaro a Hindsight, a Voyage e al filtro;
- il log di debug non è redatto.

**Con la mod,** prima di ogni uscita dalla macchina e di ogni scrittura di debug:

1. **Retain.** Gli esiti dei comandi non ci sono più (ADR 0031, 2026-11-28): prima tenevano la
   regola di oggi (insieme largo, riga scartata). Il dialogo, cioè i prompt dell'utente e il testo di Claude, passa dall'insieme stretto
   `SECRET_PATTERNS`: il testo trovato si sostituisce con un segnaposto (`[REDACTED]`). Vale per gate,
   Jev, recall dei candidati e POST a Hindsight. Il context del gate e della proposta passa da `redact` dove nasce,
   e così anche `preview`, claim e motivo della contraddizione del gate (ADR 0034).
2. **Recall.** Il prompt passa dall'insieme stretto prima di Hindsight, Voyage e filtro.
3. **Debug.** Pannello di debug (ADR 0009) e log della mod mostrano i testi già redatti.

L'insieme stretto trova solo forme esplicite: chiavi private PEM, header `Authorization`,
`password=` e simili con almeno 8 caratteri, token GitHub e Slack, chiavi `sk-ant-`, JWT. Quindi
raramente cambia un testo normale. Pattern e segnaposto esatti li copia la spec (clean room, ADR
0003). Le chiavi di S3 si leggono da destra a sinistra, così una chiave dentro il valore di un'altra non
lascia il suo valore in chiaro (ADR 0035, 2026-12-07).

**Chiave PEM (precisazione dell'utente, 2026-10-24, ICH-193):** il pattern trova solo la riga
`BEGIN`. Il segnaposto copre tutto il blocco, dalla riga `BEGIN` alla riga `END` compresa, o fino
alla fine del testo se la riga `END` manca; altrimenti il corpo della chiave resterebbe in chiaro
(`spec/fondamenta/spec.md` §11).

**Percorsi e comandi notevoli (decisione dell'utente, 2026-10-26, spec «retain»):** con
`retain_tool_calls` acceso, anche i percorsi dei file modificati e i comandi notevoli della finestra
passano dall'insieme stretto, come il dialogo. Il legacy li mandava in chiaro: per esempio un comando
`curl -H "Authorization: Bearer …"` usciva con il token (`spec/retain/spec.md` §4). Scartata: percorsi
e comandi in chiaro, come oggi.

**Perché:** oggi una chiave incollata in un prompt può finire in una memoria, che Hindsight tiene
per sempre e reinietta in sessioni future, e nell'audit log del server.

**Opzioni scartate:** come oggi (solo gli esiti dei comandi); tutto il retain ma il prompt del
recall in chiaro.

**Rispetto al legacy:** la riga `lib/hindsight_secrets.py` di `doc/inventario-legacy.md` passa da
PRESERVE (?) a PRESERVE dei pattern, con la redazione estesa di questa ADR.
