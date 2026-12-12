# Prova ICH-662 — altezza e focus del pannello `hindsight-domande`

Data: 2026-12-12 · VPS `ov-beb073` · Claude Code 2.1.346 (REPL in tmux con `.claude/skills/verify/avvia.sh`,
`--model haiku`) · mod dal branch `bug/ICH-662` (codice uguale a `master` `1b74dcd`) · nessun server Hindsight: la mod
punta alla porta 18896, dove non ascolta nessuno.

Indaga il finding F2 di `doc/prova-ich501.md`: a 200×50 il pannello mostrava solo titolo, domanda e preview, e dopo
Ctrl+X Tab il tasto `s` finiva nel prompt.

## Esito

| # | Domanda | Risposta |
|---|---|---|
| 1 | Da cosa dipende l'altezza di tre righe? | **Da Claude Code**: l'altezza conservata `pluginPanes.inlineRows: 5` in `~/.claude.json` |
| 2 | Le altre mod cambiano l'altezza? | No: 5 righe anche senza `prompt-rail` e `jev-skill-suggestion` |
| 3 | `rows` di `$.ui.open` la cambia? | No: una mod di prova con `rows=14` resta a 5 righe |
| 4 | Perché Ctrl+X Tab non dava il focus al pannello? | Ctrl+X Tab passa **prima dalla fascia**, poi dal pannello; con una riga di un'altra mod nella fascia il primo va alla fascia |
| 5 | Dove finisce `s` con il focus sulla fascia? | Nel prompt: con il pannello in vista la mod non ha bottoni nella fascia (spec UI §7) |
| 6 | Il contenuto c'è tutto? | Sì: con il focus le frecce scorrono il pannello fino a campo, bottoni e nota; in fullscreen da 110 colonne si vede tutto |

Decisioni dell'utente del 2026-12-12 (commento su ICH-662, `memory/project_decisioni-prese.md`): per l'altezza solo
documenti; per il focus si corregge la spec (§4 e ADR 0008), senza cambiare il codice; la `label` del campo diventa
`Context`, perché il terminale aggiunge `: ` dopo la `label` (fatto 5 sotto).

## Ambiente e protezioni

- `avvia.sh` usa `--setting-sources project,local`: niente Trinity, e niente impostazioni utente, quindi niente
  `"tui": "fullscreen"`; in tmux il default è il layout normale (tipi di `CommandPresentation`). Il comando
  `/spike-pane` della mod di prova risponde con `presentation.isFullscreen: false`.
  Per il fullscreen: `{"tui":"fullscreen"}` in `<cartella temporanea>/.claude/settings.json`, che è la cartella di
  progetto della sessione.
- Altre mod: `CLAUDE_CODE_PLUGIN_DIRS` vuota nel comando tmux le esclude tutte; per la sessione con le altre mod una
  cartella temporanea con i soli link a `~/.claude/mods/prompt-rail` e `~/.claude/mods/jev-skill-suggestion`.
- La domanda: una chiave `s:<id>:q:<uuid>` di salvataggio scritta nello store della mod
  (`~/.claude/plugins/store/hindsight-mod_inline-<hash>.json`) prima dell'avvio con `--session-id <id>`. Il pannello
  si apre con `/hindsight-domande` (con il focus); Esc rende i tasti al prompt e il pannello resta (non ha
  `closeOnEscape`). Da lì si prova Ctrl+X Tab. Nessun turno chiama il server: Sì tenta la POST verso la porta 18896 e
  fallisce con `network`.
- La mod di prova `ich662-spike` (usa-e-getta, in `~/.claude/tmp/`, fuori dal repo): `/spike-pane [rows=N] [focus]`
  apre un pannello di 12 righe, la cui prima riga mostra `placement`, `scroll.bodyRows`, `isFocused` e `bodyColumns`.
- `~/.claude.json` non è stato cambiato: `pluginPanes.inlineRows` 5 e `dockColumns` 72 prima e dopo. Claude Code ha
  aggiunto `ich662-spike/spike-662` a `pluginPanes.asked`.

## Sessioni

1. **200×50, layout normale, nessuna altra mod.** Il pannello si apre sopra il prompt: 5 righe, cioè bordo, «Hindsight»,
   domanda, preview, bordo. Con il focus (dopo `/hindsight-domande`, la riga in basso perde `(shift+tab to cycle)`) la
   freccia giù scorre fino a riga vuota, `[ Sì ][ No ]` e nota. Esc rende i tasti al prompt. Un Ctrl+X Tab dà il
   focus al pannello (la freccia su lo scorre) e `s` risponde: POST fallita, riga «NON riuscito», domanda rimessa,
   focus di nuovo al prompt. Mod di prova: `place=inline body=2` con le due schede, `body=3` da sola; `rows=14`, anche
   dopo una chiusura e con il pannello da solo, dà sempre `body=3`.
2. **Fullscreen, nessuna altra mod.** A 200×50 il pannello sta agganciato a destra (72 colonne) a tutta altezza e
   mostra tutto il contenuto. Un Ctrl+X Tab dà il focus al pannello e `s` risponde. A 100×50 e a 100×30 il pannello
   torna sopra il prompt, sempre di 5 righe: l'altezza non segue il terminale, quindi non è il «terzo» di default dei
   tipi. Con la domanda aperta, il primo `/exit` resta nella sessione e apre il pannello con il focus; dopo Esc il
   secondo `/exit` esce.
3. **200×50, layout normale, con `prompt-rail` e `jev-skill-suggestion`** (le condizioni di ICH-501). Prima del primo
   turno la fascia è vuota e un Ctrl+X Tab dà il focus al pannello. Dopo un turno (`reply only: ok`) `prompt-rail`
   disegna nella fascia la riga `#1 reply only: ok`. Ora il primo Ctrl+X Tab porta il focus alla fascia: la freccia su
   non scorre il pannello, e `s` finisce nel prompt (`❯ s`), come in ICH-501. Il secondo Ctrl+X Tab porta il focus al
   pannello, che scorre con le frecce.

## Fatti

1. **Altezza conservata.** I tipi 2.1.346 (`PaneOpenArgs.rows`) dicono che un'altezza data dalla persona al blocco
   sopra il prompt, in questa sessione o conservata, vale più di `rows`; senza `rows` il blocco prende un terzo. Il valore
   conservato è `pluginPanes.inlineRows` in `~/.claude.json`, comune a tutti i pannelli: con 5 il corpo ha 3 righe
   (2 con la riga delle schede). Come si azzera dall'interfaccia non è provato.
2. **Fullscreen.** Da 110 colonne il pannello sta a destra a tutta altezza, largo `dockColumns`; sotto le 110 sta sopra
   il prompt con l'altezza conservata. Nel layout normale sta sempre sopra il prompt.
3. **Ordine di Ctrl+X Tab.** Prima la fascia, se ha righe, poi il pannello. Con il focus sulla fascia una lettera
   senza bottone esce dalla fascia e va nel prompt.
4. **Scorrimento.** Con il focus sul pannello le frecce scorrono il corpo; i tasti dei bottoni sotto il bordo
   rispondono lo stesso.
5. **`label` di un `Input`.** Sul terminale Claude Code disegna la `label`, poi `: `, poi il campo: con la `label`
   `Context: ` il campo si leggeva `Context: : prova…`. Dopo la correzione (`label` `Context`, commit `a6a8227`), in
   fullscreen a 200×50 il campo si legge `Context: prova ICH-662: label del campo`. Sul desktop e su VS Code non è provato.
6. **Focus dopo una risposta.** Dopo un Sì con la POST fallita e la domanda rimessa, il focus torna al prompt e il
   pannello resta.
7. **`/hindsight-domande`** risponde anche come primo input della REPL, prima di ogni prompt.
