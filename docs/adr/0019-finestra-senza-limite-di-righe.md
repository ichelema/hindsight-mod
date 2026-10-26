---
status: accepted
date: 2026-10-26
---

# Finestra del retain senza il limite di 200 righe

INTENTIONAL CHANGE.

**Oggi:** il worker legge solo le ultime 200 righe del file del transcript (`load_transcript`, W:223-239). Il file
contiene anche molti record tecnici (allegati, richieste all'API, code dei messaggi). Quando un turno lancia tanti
comandi, i 4 turni della finestra non stanno nelle 200 righe e la finestra parte a metà di un turno. Misura del
2026-10-25 sulla VPS, su 628 finestre reali di 4 turni: 163 (26%) perdevano turni per questo limite.

**Con la mod:** la finestra si calcola su tutte le righe che `$.session.messages()` restituisce, una per ogni messaggio
dell'utente o di Claude, al massimo le ultime 4096 (limite di Claude Code). La finestra ha i suoi `retain_every_n_turns` +
`retain_overlap_turns` turni, 4 con i default, quando l'inizio del primo turno sta in quelle righe. Se non ci sta, la
finestra parte dalla prima riga restituita, come oggi quando i turni non stanno nelle 200 righe del file. Il budget di
`retain_window_max_chars` (10.000 caratteri) resta, con le sue priorità: con turni lunghi cadono comunque i turni più
vecchi, come oggi.

**Perché:** decisione dell'utente del 2026-10-26 (spec «retain», scelta D1). Il limite di 200 righe serviva alla velocità
del Python; la regola della finestra è «4 turni». Le righe di `$.session.messages()` non sono le righe del file, quindi
il limite di oggi non si può copiare uguale. Nella stessa misura le finestre con più di 200 messaggi erano 65 (10%), e al
p99 una finestra aveva 1804 messaggi, sotto il limite di 4096. Il limite di 4096 resta: è di Claude Code, non della mod.

**Opzione scartata dall'utente (2026-10-26):** le ultime 200 righe di `$.session.messages()`, che taglierebbero ancora il
10% delle finestre.

**Conseguenza:** in circa 1 finestra su 4 il gate vede più storia di oggi, quindi su quelle finestre i verdetti possono
cambiare. Il confronto con il legacy in M5 ne tiene conto.

**Rispetto al legacy:** la riga `load_transcript` di `doc/inventario-legacy.md` passa da «REDESIGN (?) … PRESERVE per le
ultime 200 righe» a REPLACE: righe di `$.session.messages()` senza limite di righe (`spec/retain/spec.md` §4).
