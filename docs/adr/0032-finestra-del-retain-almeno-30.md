---
status: accepted
date: 2026-11-29
---

# Finestra del retain di almeno 30 caratteri

INTENTIONAL CHANGE.

Il legacy accetta in `retain_window_max_chars` ogni intero maggiore di 0 (fondamenta §5). Il calcolo del contenuto
(`build_content_chunk`, `spec/retain/spec.md` §4 passo 9) mette però sempre l'intestazione `## Conversation (recent
turns)`, di 30 code point: con un budget da 1 a 29 il contenuto è l'intestazione da sola, oltre il budget e senza
dialogo. Da 30 in su il contenuto non supera mai il budget (review di ICH-252, PR #43: i 26 casi del vettore `finestra`
e 20.000 finestre casuali confrontate con la formula della spec). La spec dice che il contenuto non supera mai il
budget, e lo chiede anche la issue.

**Decisione dell'utente del 2026-11-29** (ICH-252): `retain_window_max_chars` è valido solo come intero maggiore o
uguale a 30. Un valore da 1 a 29 va nell'evento `config` con il motivo `invalid` e resta il valore sotto (fondamenta
§3), di solito il default 10.000. La formula del passo 9 non cambia.

Scartati: lasciare la regola del legacy, che con un budget sotto 30 manda al gate una finestra senza dialogo e oltre il
budget; un taglio in più nel core, che cambierebbe la formula del legacy per un valore che nessuno usa.

**Perché:** è la regola dell'ADR 0018 per i valori senza senso (un valore non valido lascia il valore sotto), e 30 è il
minimo con cui vale «il contenuto non supera mai il budget». Un minimo più alto sarebbe arbitrario: anche con 60
caratteri la finestra ha solo frammenti dei turni.
