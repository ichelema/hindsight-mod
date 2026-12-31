# Verifica del failcheck della mod in shadow (ICH-500)

Rapporto della verifica del failcheck prima del passaggio a `live` (ICH-506): confronto con gli avvisi del legacy, quando
parte il controllo, durata, bank irraggiungibile, uso vero. Prove controllate del 2026-12-29 sulla VPS `ov-beb073`, uso vero
dal 2026-12-29 al 2026-12-31 (§7). Un comportamento senza prova è UNVERIFIED.

| Ambiente | Valore |
|---|---|
| Macchina | VPS `ov-beb073` (Arch Linux), server Hindsight su `127.0.0.1:8888`, `api_version` 1.4.1 |
| Claude Code | 2.1.358 |
| Mod | codice di `master` `a46075e` (il branch non cambia la mod), installata in `~/.claude/mods` |
| Legacy | Trinity `c6a1c4b` nelle prove, fino a `b9bf13e` nell'uso vero, `failcheck_enabled` acceso; in `hooks/` cambiano solo lo shim MCP, `inject-core-behavior.sh` e i loro test, non l'hook del failcheck |
| Strumenti | `spike/ich-500/` |

## 1. Esito per criterio

| Criterio della issue | Esito | Prova |
|---|---|---|
| Mod collegata, `failcheck_mode: shadow` in `/config`, legacy invariato | PASS | §2, §7 |
| In shadow nessun avviso nella fascia, nessuna scrittura del failcheck nello store | PASS in 16 REPL, 12 con anomalie da mostrare | §3 |
| Stesse anomalie del legacy, sessioni di prova | PASS: testo identico in 10 casi su 11 (due senza anomalie), l'undicesimo diverso solo per l'ADR 0018 | §3 |
| Stesse anomalie del legacy, uso vero | nessuna differenza su 35 anomalie di manutenzione viste da tutti e due; **lo script dà UNVERIFIED** per una riga ambigua, chiarita a mano. Nessun retain fallito nel periodo | §7 |
| Il controllo parte solo per i prompt della persona | PASS | §4 |
| Il prompt non aspetta; p50 e p95 di `ms` | PASS; 22 e 58 ms nelle prove, 14 e 48 ms nell'uso vero | §5, §6, §7 |
| Bank irraggiungibile: errore per quel bank, gli altri continuano | PASS | §6 |
| Nessuna modifica a Trinity, file del legacy non usati | PASS | §8 |

**Nessun finding sulla mod.**

## 2. Metodo

Nelle ultime 24 ore nessun bank aveva operazioni fallite (l'ultima è del 2026-12-23), quindi l'osservazione da sola non
prova la parità. Il server ha però 130 record falliti degli ultimi 30 giorni in 6 progetti: nelle sole sessioni di prova
la finestra è di 720 ore, per la mod (option `failcheck_window_hours`) e per il legacy
(`HS_CFG_FAILCHECK_WINDOW_HOURS`).

- **Sessione:** una REPL in tmux con Trinity acceso, la mod installata e haiku, in una copia di prova del progetto (stesso
  remote). Le options arrivano da `--settings`. Due prompt per sessione, salvo dove è scritto.
- **Cache del legacy separata** (`XDG_CACHE_HOME`) in ogni caso: i «già mostrati» partono vuoti e gli avvisi destinati
  all'utente non si consumano.
- **Senza tool e senza MCP:** l'avviso chiede di «ri-sottomettere» i retain, e il modello scriverebbe nel bank vero.
- **Tre confronti, non uno:** il testo dell'evento contro l'avviso del legacy; i conteggi `fresh`, `crit` e `maint` contro
  le coppie `(bank, created)` ricalcolate dal server; le coppie segnate dal legacy contro le stesse coppie. Il testo da
  solo non basta: le 108 righe di `ratacharm` hanno solo 18 testi diversi, perché la riga porta l'ora e non la data.
- **Avviso lungo:** Claude Code scrive un avviso di 22,4 KB in un file e nel transcript lascia un'anteprima
  (`<persisted-output>`). Lo script legge il file.
- **Assenze:** «non parte» e «nessuna traccia» valgono solo con un evento `config` in `shadow` e almeno una chiave della
  sessione nello store; «nessun avviso» del legacy vale solo se il suo hook è partito senza errori (file del suo stderr
  presente e vuoto nella cache del caso). Dove non ci sono anomalie, «uguale» vuol dire che nessuno dei due ha segnalato.

Per ripetere (le sessioni REPL si aprono in tmux, `memory/reference_verifica-dal-vivo.md`):

```bash
bun test ./spike/ich-500
bun spike/ich-500/server.mjs                              # server finto, in background: casi c-misto, c-senzadata, e-muto, e-muto3
# una REPL per caso (casi in casi.mjs); in una cartella nuova conferma la fiducia con: send-keys -t v Down Enter
tmux -L hsverify new-session -d -s v -x 200 -y 50 "bun $PWD/spike/ich-500/sessione.mjs a-wt 'Reply only: ok'"
tmux -L hsverify capture-pane -p -t v                     # ripeti finché il primo turno è finito («● ok», casella vuota)
tmux -L hsverify send-keys -t v "Reply only: ok, again" Enter
tmux -L hsverify capture-pane -p -t v                     # ripeti finché è finito anche il secondo
tmux -L hsverify capture-pane -p -t v > ~/.claude/tmp/ich500/casi/a-wt/schermo.txt
bun spike/ich-500/esamina.mjs a-wt                        # con la REPL ancora aperta
# uso vero, sola lettura; con un limite di memoria, perché legge i transcript del periodo
systemd-run --user --scope -q -p MemoryMax=1500M -p MemorySwapMax=0 nice -n 19 ionice -c3 \
  bun spike/ich-500/osserva.mjs 2026-12-29T03:16:11Z
```

Senza `schermo.txt` l'esame di una REPL dà `FAIL`, ma non controlla quando è stata presa: una schermata presa prima della fine
dell'ultimo turno vale solo per i prompt di prima. Due casi hanno prompt propri: `d-repl` ne vuole tre (il secondo chiede un
subagente in background, il terzo si scrive dopo il suo ritorno); in `e-muto` il secondo si scrive entro 20 s dal primo.
`d-p` si lancia con `-p` al posto del prompt, senza tmux.

I record hanno una scadenza: a 720 ore l'unico gruppo di `zj-radar` esce il 2027-01-05, quelli del 18 dicembre il 17
gennaio.

## 3. Confronto con il legacy

`raw` e `malformed` contano i record, `fresh` le anomalie, `crit` i retain, `maint` la manutenzione. I conteggi sono uguali
al primo e al secondo prompt; il legacy avvisa solo al primo.

| Caso | Finestra | `raw` | `malformed` | `fresh` | `crit` | `maint` | Avviso | Esito |
|---|---|---|---|---|---|---|---|---|
| `hindsight-mod` | 720 h | 4 | 0 | 2 | 2 | 0 | 623 caratteri | uguale |
| `ratacharm` (2 pagine) | 720 h | 108 | 0 | 108 | 0 | 108 | 22.921 | uguale |
| `wt` | 720 h | 2 | 0 | 1 | 1 | 0 | 405 | uguale |
| `notcursesruby` | 720 h | 10 | 0 | 5 | 5 | 0 | 1244 | uguale |
| `termway` | 720 h | 4 | 0 | 2 | 2 | 0 | 611 | uguale |
| `zj-radar` | 720 h | 2 | 0 | 1 | 1 | 0 | 411 | uguale |
| `Ethereal` | 720 h | 0 | 0 | 0 | 0 | 0 | nessuno | uguale |
| Trinity (solo il core) | 720 h | 0 | 0 | 0 | 0 | 0 | nessuno | uguale |
| `notcursesruby`, finestra fra i record | 192 h | 8 | 0 | 4 | 4 | 0 | 1037 | uguale |
| Server finto, record misti | 24 h | 11 | 0 | 8 | 4 | 4 | 1012 | uguale |
| Server finto, record senza data | 24 h | 4 | 2 | 2 | 1 | 1 | diverso | ADR 0018 |

- **Record misti:** retain e manutenzione nello stesso avviso, record nel core, due bank con lo stesso `created_at`, errore
  con emoji oltre 160 code point, con spazi intorno, su due righe e nullo.
- **Nato prima della finestra e aggiornato dopo** (ICH-564): anche il legacy lo lascia fuori. Prima non era provato.
- **Record senza una data leggibile:** il legacy li mostra (`[bank: prova-500, ]` e `[bank: prova-500, ieri]`), la mod li
  salta e li conta in `malformed`. È l'unica differenza trovata, ed è quella dell'ADR 0018.
- **Senza tracce:** nessuna chiave `fc:` e nessuna `s:<id>:fc:open` nello store, nessun avviso sulla schermata.

## 4. Quando parte

| Turno | Controlli | Prova |
|---|---|---|
| Prompt scritto dalla persona (`human` nel transcript) | uno per prompt | tutte le REPL |
| Prompt durante un controllo ancora in corso | nessuno (§6 della spec) | `e-muto`: 2 prompt, 1 evento |
| Ritorno di un subagente in background (`peer`) e sua notifica (`task-notification`) | nessuno | `d-repl`: 3 prompt scritti, 3 eventi |
| `claude -p` | nessuno, con la mod attiva in `shadow` | `d-p` |
| Turno programmato (`scheduled`) e notifica di un task (`task-notification`), uso vero | nessuno | §7: 23 anomalie mostrate solo dal legacy |

In `claude -p` il legacy ha mostrato il suo avviso (623 caratteri): lo scostamento è quello dell'ADR 0016.

## 5. Durata

`ms` dell'evento, server vero, bank tutti raggiungibili o con un 404: 23 controlli in 11 sessioni.

| Controlli | n | p50 | p95 | Massimo |
|---|---|---|---|---|
| Tutti | 23 | 22 ms | 58 ms | 104 ms (`ratacharm`, primo prompt, 2 pagine) |

Il primo controllo di una sessione è di solito più lento (14–104 ms contro 8–26). I numeri per progetto dell'uso vero sono
nel §7. Il log del legacy non dà la durata del suo hook, e il transcript nemmeno: il confronto delle durate manca.

## 6. Bank irraggiungibile

Progetto `notcursesruby`, 5 anomalie attese dai bank sani.

| Caso | Errore nell'evento | Bank sani | `ms` | Risposta del modello |
|---|---|---|---|---|
| Bank di lettura che non esiste | `status` 404, solo su quel bank; il bank non nasce | 5 anomalie | 22, 19 | 1293, 867 ms |
| Bank che non risponde, attesa normale (3 s) | `timeout`, solo su quel bank | 5 anomalie | 3006, 3005 | 1337, 940 ms |
| Bank che non risponde, attesa di 20 s | `timeout`, solo su quel bank | 5 anomalie | 20 006 | **1207 ms** |
| Porta chiusa al posto del server | `network` su tutti i bank | — | 5, 3 | 1388, 855 ms |

- **Il prompt non aspetta:** con il controllo fermo per 20 s il modello ha risposto dopo 1,2 s.
- L'evento esce quando finisce il bank più lento: con un bank muto l'avviso di `live` arriverà fino a 3 s dopo il prompt.
- **«Server fermo» è simulato** con la porta chiusa, decisione dell'utente: `hindsight.service` è rimasto acceso.

## 7. Uso vero

`failcheck_mode: shadow` in `~/.claude/settings.json` (il file di `/config`) dal 2026-12-29 03:16:11 UTC. Le sessioni già
aperte l'hanno preso senza riavvio. Soglia decisa dall'utente: 2 giorni e almeno 10 sessioni nuove.

| Dato | Valore |
|---|---|
| Periodo | 2026-12-29 03:16:11 – 2026-12-31 03:20:18 UTC, 48,1 ore |
| Sessioni con un controllo | 42, di cui 38 nuove: soglia raggiunta |
| Controlli | 447, tutti in `shadow`; 441 senza anomalie, 6 con un avviso da mostrare |
| Conteggi diversi dal server | 0 su 447 |
| Bank con un errore | solo `Switchyard_Test`, che non esiste: 12 volte `status` 404 |
| Anomalie sul server | 77 in 7 bank, tutte `refresh_mental_model`: credito OpenAI esaurito dalle 03:00 UTC del 2026-12-31 |
| Viste da mod e legacy | 34 secondo lo script, 35 con la riga ambigua letta a mano |
| Mai controllate dalla mod | 42: nessun prompt della persona in quel progetto dopo l'errore. 23 le ha mostrate solo il legacy, 19 nessuno dei due |
| Differenze | 0 |
| Esito dello script | **UNVERIFIED** (exit 3), per una riga ambigua |

**La riga ambigua, letta a mano:** `trinity-project`, 03:15, 4 anomalie sul server, 1 mostrata dalla mod e 4 dal legacy. Le 4
operazioni sono fallite alle 03:19:17, 03:19:49, 03:19:59 e 03:20:00. L'ultimo controllo della mod è delle 03:19:47: poteva
vedere solo la prima, e il suo conteggio (11 per quel bank) è quello del server in quel momento. Le altre 3 le ha mostrate il
legacy alle 03:20 in un turno programmato, che non è un prompt della persona: lì la mod non controlla (§4). Non è una
differenza.

**Le 23 mostrate solo dal legacy** sono arrivate in due turni che la persona non ha scritto. È lo scostamento deciso con l'ADR
0016: la mod controlla solo i prompt della persona.

| Ora (UTC) | Turno | Sessione | Anomalie |
|---|---|---|---|
| 03:16:14 | notifica di un task (`task-notification`) | `68a54550`, progetto `wt` | 11 di `wt` |
| 03:20:01 | turno programmato (`scheduled`) | `a553aa0a`, progetto `hindsight-mod` | 9 di `hindsight-mod`, 3 di `trinity-project` |

**Per il passaggio a `live`:** sono 23 su 58 le anomalie che il legacy ha mostrato in turni dove la mod tace. Per la
spec (§6) la mod le mostra al primo prompt della persona in quel progetto, se arriva entro la finestra di 24 ore: nell'uso vero
non è stato osservato.

**Cosa non prova l'uso vero:** le anomalie sono di un solo tipo, manutenzione, e vengono dai primi 20 minuti di un solo
episodio, ancora in corso alla fine del periodo (l'ultimo errore è delle 03:25:29). L'avviso per un retain fallito resta
provato solo dalle sessioni di prova (§3).

Durata di `ms` nei 435 controlli senza errori, per bank del progetto:

| Bank | n | p50 | p95 | Massimo |
|---|---|---|---|---|
| `ratacharm` | 98 | 20 ms | 89 ms | 123 ms |
| `notcursesruby` | 94 | 14 ms | 40 ms | 1643 ms |
| `wt` | 70 | 14 ms | 27 ms | 2613 ms |
| `switchyard` | 50 | 11 ms | 40 ms | 66 ms |
| `hindsight-mod` | 38 | 14 ms | 42 ms | 61 ms |
| `trinity-project` | 38 | 8 ms | 27 ms | 65 ms |
| `Ethereal` | 25 | 16 ms | 30 ms | 39 ms |
| `termway` | 22 | 14 ms | 48 ms | 114 ms |
| **Tutti** | 435 | 14 ms | 48 ms | 2613 ms |

`osserva.mjs` confronta server, mod e legacy per bank e minuto di nascita dell'anomalia:

| Esito | Exit | Quando |
|---|---|---|
| `PASS` | 0 | almeno un'anomalia vista da mod e legacy, nessuna differenza e nessun dubbio |
| `FAIL` | 1 | un'anomalia che un controllo della mod poteva vedere manca alla mod o al legacy (senza avvisi persi), una delle due ne mostra una che il server non ha, o un conteggio diverso dal server |
| `UNVERIFIED` | 3 | nessuna anomalia vista da tutti e due (nessuna operazione fallita, o fallite senza un controllo della mod nella finestra), oppure un dubbio: un avviso lungo del legacy senza più il suo file, o righe `ambigue` |

**`UNVERIFIED` non vale come parità.** Un'anomalia mostrata dal legacy solo in `claude -p` non è una differenza e non è una
prova. Una riga è `ambigua` in tre casi, e le sue coppie si leggono a mano:

- nello stesso bank e minuto c'è un'anomalia che la mod poteva vedere e una che non poteva, e una delle due parti non le ha
  mostrate tutte: la riga di un avviso porta solo l'ora;
- in quel minuto c'è anche un'anomalia fallita prima dell'inizio del periodo: un numero più alto di quello del server non è
  una differenza, uno più basso resta un `FAIL`;
- un'anomalia manca al legacy, ma un suo avviso è perso.

Due sessioni che mostrano un'anomalia nello stesso istante (§10 della spec) danno un `FAIL` da leggere a mano.

## 8. Stato finale e UNVERIFIED

- Trinity invariata: stesso commit e stesso `git status` prima e dopo le prove del 2026-12-29 (per l'uso vero: tabella
  dell'ambiente). Il file dei «già mostrati» dell'utente ha lo stesso hash. Nessun bank di prova sul server.
- **File del legacy non usati dalla mod:** nel codice (`hindsight-mod/src`, `hindsight-mod/hooks` e manifest) non c'è
  nessuno dei quattro nomi del §12 della spec (`hs-failcheck-seen.json`, `hs-retain-failed.log`,
  `hs-reranker-degraded.log`, `hs-reranker-notified.ts`), né `XDG_CACHE_HOME` o un percorso in `.cache`. Le sole letture e
  scritture di `$.fs` sono `hindsight-mod.json` del progetto (`config.ts`) e il log di debug (`debug-log.ts`). È una prova
  sul codice: le letture di file dal vivo non sono state tracciate.
- `shadow` resta acceso fino a ICH-506. Il valore non è nel template di chezmoi: un `chezmoi apply` lo toglie.
- Log, esami, schermate (`~/.claude/tmp/ich500/`) e i 23 transcript di prova (id che finisce con `5a5a05050505`) sono
  cancellati dal 2026-12-31, con il consenso dell'utente.

**UNVERIFIED:** lo spegnimento vero di `hindsight.service` durante un controllo; l'avviso per un retain fallito nell'uso vero
(provato nel §3); i retain non arrivati e il reranker degradato in uso vero (ICH-507, ICH-508); il desktop, non ripetuto qui
(visto il 2026-11-23); la durata dell'hook del legacy.
