---
status: accepted
date: 2026-10-23
---

# Pannello, fascia e tasti del consenso

Meccanismo dell'interfaccia del consenso (ADR 0006), deciso con i risultati dello spike ICH-191
(`doc/spike-ich191.md` §3 e §7) e i tipi di Claude Code 2.1.308.

**Pannello.** Il pannello laterale mostra il contenuto (memorie da usare, salvare o ritirare) e
sotto i bottoni Sì / No. Una domanda di salvataggio o di ritiro nasce a fine turno, senza
un'azione della persona. Per un pannello così Claude Code fissa due soglie, che la mod non può
cambiare:

- 144 colonne, finché la persona non ha mai aperto quel pannello;
- 110 colonne, dopo che la persona l'ha aperto una volta con un clic, un comando o un prompt.

Claude Code ricorda la seconda soglia in `~/.claude.json` (`pluginPanes.asked`), anche nelle
sessioni dopo. Se la persona chiude il pannello a mano, Claude Code dimentica la scelta e torna a
144: per questo la mod chiude il pannello da sola dopo la risposta. L'utente ha chiesto una soglia
di 120 colonne: non è possibile, ma dopo il primo clic vale 110.

La domanda del recall si apre mentre parte il prompt della persona, quindi compare a ogni larghezza
(ADR 0007).

**Fascia.** Sotto la soglia la domanda va nella fascia sopra il prompt, con l'inizio della memoria,
Sì, No e «Apri il pannello». Il clic su «Apri il pannello» conta come apertura della persona e
porta la soglia a 110. La mod lascia aperto il pannello non collocato: se il terminale si allarga,
la domanda passa nel pannello.

**Fascia condivisa.** La fascia ha un solo disegno, deciso dall'hook più esterno. La mod chiama
sempre `next(e)` e mette la domanda sotto il disegno che riceve. Senza `next(e)` nasconderebbe
blast-radius e le altre mod più interne. La mod non conta di essere l'hook più esterno, perché
l'ordine tra le mod non è documentato. Con un sondaggio di Claude Code (`hasSurvey`) la mod cede la
fascia.

**Aggiornamento del 2026-11-23 (ICH-244, decisione dell'utente).** Dai tipi di Claude Code 2.1.330
la fascia chiede un disegno per ogni plugin e `AbovePromptList` impila le righe: blast-radius ha la
sua riga, e `next(e)` è solo la catena della riga della mod. La mod chiama ancora sempre `next(e)`
e cede la fascia con `hasSurvey`. In più mette la sua riga in fondo alla fascia, senza cambiare
l'ordine delle altre: un avviso alto scorre sotto blast-radius, che resta in vista con i suoi tasti.

**Tasti:** `s` per Sì e `n` per No. Valgono nella fascia dopo un clic o Ctrl+X Tab, e nel pannello
con il focus.

- Mai `1` e `2`: li usa blast-radius, e con due bottoni sullo stesso tasto vince quello disegnato
  dopo. Un `1` pensato per un comando darebbe il consenso a una memoria, o il contrario.
- Mai cifre: una cifra premuta con il prompt vuoto preme il bottone della fascia, quindi un prompt
  che comincia con quella cifra risponderebbe per errore.
- Replay usa `r` e `h` nella fascia: nessun conflitto.

**Aggiornamento del 2026-12-12 (ICH-662, decisione dell'utente).** Dal vivo con Claude Code 2.1.346
(`doc/prova-ich662.md`): Ctrl+X Tab porta il focus prima alla fascia, se ha righe, e poi al
pannello. Con il pannello in vista la domanda sta solo nel pannello e la fascia non ha i bottoni
della domanda. Con una riga qualunque nella fascia (di un'altra mod, per esempio `prompt-rail` dopo
un turno, o gli avvisi della mod stessa con `Chiudi`) per il pannello servono due Ctrl+X Tab, e dopo
il primo `s` finisce nel prompt; provato con la riga di `prompt-rail`. Si corregge la spec (UI §4),
non il codice. Scartato: Sì e No anche nella fascia con il pannello in vista, che chiedeva una riga
in più e uno scostamento dalla spec UI §7.

**Opzioni scartate:** cifre libere (`8` e `9`), più rapide ma con il rischio di un Sì per errore;
nessun tasto, solo clic.

**Rispetto al legacy:** meccanismo nuovo, nessun equivalente (oggi la domanda è in chat).
