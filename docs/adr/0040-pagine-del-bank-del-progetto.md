---
status: accepted
date: 2026-12-22
---

# Knowledge page dal bank del progetto

La mod seguiva il legacy al tag `legacy-baseline`: a inizio sessione leggeva sempre `user-profile` e
`project-conventions` dal bank core. Il commit Trinity `1dd02b8` (2026-11-21) ha corretto quel comportamento nel legacy,
perché quelle pagine descrivono Trinity e finivano nel contesto di ogni progetto. La verifica in shadow (ICH-499,
`doc/verifica-knowledge-page-ich499.md` §7) ha trovato la differenza: blocchi uguali in Trinity e fuori da git, diversi
negli altri progetti.

La mod porta il comportamento nuovo del legacy. Il riferimento è il messaggio del commit e il README di Trinity, non il
codice (clean room, ADR 0003).

## Decisione

1. **Bank.** Il default di `mental_model_inject_banks` è `auto`: il bank del progetto in un progetto, il core in Trinity e
   fuori da git. Le pagine vengono dai bank della lista, nell'ordine. Con più bank ogni id viene dal primo che ha il suo
   contenuto. La chiave resta bloccata nel file del progetto.
2. **Quali pagine** (decisione dell'utente del 2026-12-22). In `hindsight-mod.json` del progetto:
   - `mental_models_inject_ids`, se c'è ed è valida;
   - altrimenti gli id di tutte le voci di `mental_models`, nell'ordine del file;
   - altrimenti il valore sotto: `/config`, poi il default `user-profile`, `project-conventions`.
3. **Sonda di attesa** (decisione dell'utente del 2026-12-22). La prima pagina del primo bank. La sua risposta vale come
   prima pagina, senza una richiesta in più. Un 404, anche per un bank che non esiste, vale come server pronto.

Casi che la issue non decideva, approvati dall'utente con il piano del 2026-12-22:

- con più bank il blocco segue l'ordine dei bank, poi quello degli id;
- `mental_models` vuota, o con sole voci senza un id testuale, vuol dire «nessuna pagina»;
- un `mental_models_inject_ids` `null` o non valido vale come assente;
- una voce di `mental_models` con un id `.` o `..` (ADR 0029) si salta e le altre restano, come una voce senza id
  (decisione dell'utente del 2026-12-22, dalla review). Scartato: ignorare tutte le definizioni, come per l'elenco
  esplicito, perché un solo errore toglierebbe al progetto tutte le sue pagine. Il log non segnala la voce saltata;
- un id che un bank non dà per un errore o un timeout si cerca nel bank dopo;
- se `$.session.repo()` rifiuta, o se la lista dei bank è vuota, vale il core, come per gli altri bank (fondamenta §7).

## Opzioni scartate

- **Solo l'elenco di id nel file del progetto:** un progetto che definisce le sue pagine e dimentica l'elenco non riceve
  niente, senza avviso. È il caso che `1dd02b8` ha corretto.
- **Tutti i mental model del bank, dall'elenco del server:** non serve un file, ma il blocco cambia rispetto al legacy.
  Il 2026-12-22 `Ethereal` ha 3 mental model nel bank e ne definisce 1; `zj-radar` ne ha 3 in un ordine diverso dal suo
  file; Trinity ne ha 3 e ne inietta 2.
- **`/health` come sonda:** una richiesta in più a ogni avvio, e non è provato che risponda bene solo quando le pagine
  sono leggibili.
- **Sempre la prima pagina del core come sonda:** una richiesta in più in ogni progetto, per una pagina da scartare.

## Conseguenze

- **Prima di `live` (ICH-505)** ogni progetto con pagine sue deve avere `hindsight-mod.json`: la mod non legge
  `hindsight.config.json` (ADR 0005, decisione del 2026-11-28). Senza il file valgono gli id di default, che di solito
  nel bank del progetto non esistono.
- Il `hindsight-mod.json` di Trinity, quando il passaggio dei comandi gli darà `mental_models` (spec comandi §14), deve
  avere anche `mental_models_inject_ids` con i due id di oggi: senza, Trinity inietterebbe tutte e tre le sue pagine.
- In Trinity le pagine dipendono da `core_repo`: con un remote di identità diversa `auto` vale lo slug, come per retain e
  recall.
- L'evento `knowledge_page` del log ha `banks` al posto di `bank`, e ogni voce di `pages` ha il suo `bank`, con lo slug
  redatto come nell'evento `bank`.
- Supera la frase «legge solo dal core» dell'ADR 0024 e cambia il controllo delle pagine iniettate dell'ADR 0027.
