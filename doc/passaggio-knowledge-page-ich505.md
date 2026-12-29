# Passaggio a `live` della knowledge page (ICH-505)

Dal 2026-12-24 alle 00:24, sulla VPS `ov-beb073`, le knowledge page di inizio sessione le dà la mod e non più
`hindsight-mm-inject.sh` di Trinity. Il codice della mod non è cambiato. Prove del 2026-12-23 e 2026-12-24 con Claude Code
2.1.357, server Hindsight 1.3.1, mod di `master` `6af6b61`. Un comportamento senza prova è UNVERIFIED.

## 1. Stato dopo il passaggio

| Cosa | Dove | Valore |
|---|---|---|
| Mod installata | `~/.claude/mods/hindsight-mod` | link a `hindsight-mod/` del checkout principale |
| Opzione della mod | `/config` (`~/.claude/settings.json`) | `knowledge_page_mode: live` |
| La stessa opzione, durevole | dotfile, `.chezmoitemplates/claude-settings.json` | `live`, solo con `vps` |
| Legacy | Trinity, `hindsight.config.json` | `mental_models_inject_on_start: false`: PR Trinity #109, unita il 2026-12-24 e presente nella cartella di Trinity sulla VPS |
| Pagine dei progetti | `hindsight-mod.json` alla radice di 7 progetti | solo `mental_models_inject_ids`, fuori da git |

- **chezmoi:** lo script `modify_settings.json` conserva solo `model`, `modelSettings` e `fastMode`. Un'opzione scritta solo
  da `/config` sparisce al primo `chezmoi apply`: ogni passaggio a `live` va anche nel template.
- **Progetti:** `zj_radar`, `termway`, `wt`, `ethereal`, `notcursesruby`, `ratacharm`, `Remit_Mappa`. Il file sta in
  `.git/info/exclude`, perché la mod lo legge dal checkout principale sul branch aperto in quel momento.
- **Altre macchine:** dopo il pull di Trinity restano senza pagine finché non si migrano (§5), per decisione dell'utente.

## 2. Prove

| Prova | Esito |
|---|---|
| `mise run test-mod` | verde (2027 test di `bun`, 308 del kit) |
| Backup | primo passaggio: dump del 2026-12-23 00:02, di 24 h e 12 min, **oltre le 24 ore approvate**; durato 9 minuti. Passaggio definitivo: dump del 2026-12-24 00:21, di 3 minuti |
| Shadow contro legacy sulla 2.1.357, con i file nuovi dei progetti | 20 sessioni su 20 uguali: Trinity 2, fuori da git 2, 8 progetti × 2 (copie) |
| Ricaricamenti con sessioni aperte | §3: nessuna pagina ricalcolata |
| `live`, `startup` con `claude -p`: Trinity, questo repo, fuori da git | 6 su 6: un blocco, dalla mod, attesa 6–12 ms |
| `live`, REPL in tmux: `startup`, `/compact keep:0`, `/clear` | un blocco ciascuno, dalla mod, attesa 17, 14 e 6 ms |
| `live`, `resume` e `fork` | nessun blocco nuovo, nessun evento |
| Ritorno indietro (`off`, poi legacy `true`) | 2 su 2: un blocco, dal legacy, nessun evento della mod |
| Passaggio definitivo (legacy `false`, poi `live`) | 2 su 2: un blocco, dalla mod |

- Nessun errore di hook in tutte le sessioni. Il blocco è lo stesso (hash uguale) prima, durante e dopo.
- **Conteggio:** `spike/ich-505/pagine.mjs` legge gli allegati di `SessionStart` nel transcript, un avvio alla volta. I due
  testi sono identici, quindi l'autore viene dall'evento `injected` della mod e dall'interruttore del legacy.

## 3. Ricaricamenti della mod

Con la mod in `shadow` e 4 sessioni già aperte:

| Innesco | Mod ricaricata in | `classic.SessionStart` rilanciato |
|---|---|---|
| installazione della mod | tutte e 4, entro 25 s | no (mod a `off`: provato solo che non dà errori) |
| salvataggio in `/config` | tutte e 4, entro 1 s | no |
| `/reload-plugins` | solo quella che lo esegue | no |
| `touch` di `hooks/register.ts` | nessuna, in 75 s | – |
| pull su `master` che cambia i file della mod (2026-12-24 19:46, merge di ICH-546, mod in `live`) | 5 sessioni aperte su 6 da 26 a 150 s dopo; la sesta dopo 44 minuti | no |

Per il pull la prova sono i log e i transcript delle 6 sessioni: `config` e `bank` riscritti, nessun avvio nuovo. I blocchi
arrivati dopo, in due delle 6, sono solo quelli di una compattazione. Che il ricaricamento della sesta venga dal pull non è
provato.

Anche il passaggio da `shadow` a `live` non ha aggiunto blocchi alle sessioni aperte.

## 4. Osservazione

2 giorni di uso normale dal 2026-12-23T23:24:53Z e almeno 10 sessioni nuove senza anomalie, poi il merge (decisione
dell'utente). Controllo, in sola lettura:

```bash
bun spike/ich-505/pagine.mjs osserva 2026-12-23T23:24:53Z
```

- **Esito:** FAIL (exit 1) con un'anomalia; IN CORSO (exit 3) prima di 48 ore e 10 sessioni nuove; poi PASS (exit 0).
- **Anomalie:** due blocchi, nessun blocco dove il progetto ha pagine sue (un elenco vuoto in
  `hindsight-mod.json` vuol dire «nessuna pagina» e va bene), un blocco non dato dalla mod, zero o più eventi
  della mod, errori di un hook, pagine con `resume` o `fork`, oltre 5 s di attesa del server.
- **Contano per le 10 sessioni** solo quelle interattive nuove: non le prove (id che finisce con `5a5a05050505`, e le
  sessioni nate da una prova con un fork o con `/clear`), non `claude -p`, non i fork. Le sessioni `claude -p` si
  controllano lo stesso.

**Esito finale: PASS** (2026-12-29 01:20, exit 0): 36 sessioni nuove, 120,9 ore, 48 avvii, 0 anomalie, legacy `false`.

Durante l'osservazione l'ambiente è cambiato, quindi l'esito non vale per una sola versione:

| Cosa | Da | A | Quando |
|---|---|---|---|
| Claude Code | 2.1.357 | 2.1.358 | installato il 2026-12-24 alle 16:05 |
| Mod, log di debug (ICH-546, PR #79) | `6af6b61` | `b5bf6d3` | 2026-12-24 19:46; le knowledge page non cambiano |
| Server Hindsight | 1.3.1 | 1.4.1 | 2026-12-29 00:26 |
| Mod, tipi dell'API 1.4.1 | `91ecb65` | `2a95bfb` | 2026-12-29 01:18 |

Con il server 1.4.1 c'è un solo avvio osservato (2026-12-29 01:20, un blocco, attesa 51 ms).

**Compattazione automatica:** 3 casi veri (2026-12-24 19:45 e 21:21, 2026-12-26 22:47; `trigger: auto` nel transcript). Un
solo evento della mod per ognuno; un blocco nei primi due, nessuno nel terzo, dove la mod ha dato `empty` senza anomalie.

**Subagenti:** un subagente che si compatta riceve le pagine come una sessione. Il suo evento sta nel log della sessione, il
suo avvio in un transcript a parte (`subagents/agent-*.jsonl`), che `osserva` ed `esamina` leggono dalla review del
2026-12-29. Rieseguito con quella lettura (2026-12-29 01:59): PASS, 38 sessioni nuove, 121,6 ore, 53 avvii, 0 anomalie. Tre
avvii sono di subagenti, tutti di compattazioni automatiche del 2026-12-24, con un blocco e un evento ciascuno.

## 5. Procedure

**Allineare Trinity sulla VPS dopo il merge della PR #109** (fatto: controllato il 2026-12-29). La cartella aveva già la
modifica, non committata. `git pull` si rifiutava (`pull.rebase` è attivo), e `git stash` o `git checkout` del file
avrebbero riacceso il legacy con la mod in `live`. Così il file resta sempre a `false` (provato in un repo finto):

```bash
git -C /Dati/AI/Claude/Trinity fetch origin
git -C /Dati/AI/Claude/Trinity add hindsight.config.json
git -C /Dati/AI/Claude/Trinity merge --ff-only origin/master
```

Poi `git status --short` è vuoto e `bun spike/ich-505/pagine.mjs stato` dà `"legacy":false`. Fino ad allora non annullare
la modifica e non cambiare branch in Trinity. La PR di Trinity va unita prima di quella di questo repo.

**Prima di ogni passaggio a `live`:** controlla subito prima l'età dell'ultimo file in `~/backups/hindsight`; con 24 ore o
più lancia prima un dump.

**Tornare indietro** (mai tutti e due accesi):

1. `/config` → Knowledge page `off`, e la stessa riga nel template chezmoi.
2. Trinity: `mental_models_inject_on_start: true` in `hindsight.config.json`, con un commit.
3. `bun spike/ich-505/pagine.mjs nuova legacy trinity`: apre una sessione vera, quindi un agente chiede prima il consenso
   dell'utente.

**Migrare un'altra macchina:**

1. Checkout di `hindsight-mod` su `master` e pull di Trinity.
2. `hindsight-mod.json` in ogni progetto con pagine sue; il remote di Trinity ha l'identità `github.com/ichelema/trinity`.
3. `mise run install-memory-mod`.
4. `/config` a `live`, e la condizione nel template chezmoi allargata a quella macchina.

## 6. Limiti

- La mod è il checkout principale: un merge su `master`, o un branch aperto lì, cambia le pagine di tutte le sessioni nuove.
- Un hook che fallisce non avvisa: le pagine mancano in silenzio. Lo mostra solo il controllo del §4.
- Se la cartella di Trinity torna a un commit con l'interruttore a `true`, i blocchi diventano due.
- Un progetto nuovo con pagine sue vuole il suo `hindsight-mod.json` (guida di setup di Trinity).

**UNVERIFIED:** le altre macchine; i test e `hindsight-check.sh` del legacy dopo il cambio, che lancia l'utente.
