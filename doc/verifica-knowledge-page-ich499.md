# Verifica della knowledge page della mod in shadow (ICH-499)

Rapporto della verifica della knowledge page prima del passaggio a `live` (ICH-505): confronto con il blocco del
legacy, attesa del server, server fermo. Prove del 2026-12-21 e 2026-12-22 sulla VPS `ov-beb073`. Un comportamento
senza prova è UNVERIFIED. Le differenze sono descritte con posizione, lunghezza e hash, mai con il testo delle pagine.

| Ambiente | Valore |
|---|---|
| Macchina | VPS `ov-beb073` (Arch Linux), server Hindsight su `127.0.0.1:8888`, `api_version` 1.3.1 |
| Claude Code | 2.1.354 |
| Mod | codice di `master` `a122003` (il branch non cambia la mod), collegata con `mise run install-memory-mod` |
| Legacy | Trinity `147836d`, `mental_models_inject_on_start: true` |
| Strumenti | `spike/ich-499/` |

## 1. Esito per criterio

| Criterio della issue | Esito | Prova |
|---|---|---|
| Mod collegata, shadow nelle sole sessioni di prova, legacy invariato | PASS | §2 |
| In shadow il contesto ha solo il blocco del legacy | PASS: contesto identico con e senza la mod | §3 |
| `startup`: blocco uguale a quello del legacy | PASS in Trinity e fuori da git (45 su 45); **finding F1** negli altri progetti | §3, §7 |
| `clear` e `compact`: `would_inject` | PASS | §4 |
| `resume` e `fork`: nessuna richiesta | PASS | §4 |
| Attesa a caldo e a freddo | misurata | §5 |
| Server fermo | PASS: `not_ready` a 20,1 s, sessione usabile, contesto di Trinity presente | §6 |
| Stato finale | link della mod tolto, `/config` mai cambiato, Trinity invariata | §9 |

**Findings:**

- **F1.** Fuori dal repo di Trinity la mod e il legacy iniettano pagine diverse: ICH-798, che blocca ICH-505 (§7).
- **F2.** Con Claude Code 2.1.354 su questa macchina il budget di un hook è 40 s, non 10: la guardia del §3 della spec
  non scatta prima dei 20 s di attesa (§6). La mod legge il valore vero e il codice non cambia.

## 2. Metodo

Ogni sessione è un processo `claude -p` (haiku, `--tools ""`, `--strict-mcp-config`, risposta di una parola) con
Trinity attivo e la mod di `~/.claude/mods`. Le options arrivano da `--settings`: `knowledge_page_mode: shadow`, le
altre funzioni `off`, log in una cartella privata.

- **Blocco della mod:** `text` dell'evento `knowledge_page` nel log della mod. Il log è redatto: `chars`, calcolato
  prima della redazione, è uguale ai code point di `text` in tutte le sessioni, quindi la redazione non ha cambiato
  niente.
- **Blocco del legacy:** allegato `hook_additional_context` di `SessionStart` nel transcript della stessa sessione.
- **Coppia valida:** hash di `name` e `content` delle pagine, commit e `git status` di Trinity e della mod uguali prima
  e dopo la sessione; nel log lo shadow; nella riga `init` una sola copia della mod. Nessuna coppia è stata scartata
  perché non valida.
- **Sessioni fuori dal conto:** la prima sessione con la mod e 3 del gruppo `base` lanciate a mod già installata, per provare
  che il controllo le rifiuta. Tutte e 4 avevano il blocco uguale a quello del legacy.
- **Sessioni di riferimento:** le 6 senza la mod vengono da `recuperate.jsonl`, ricostruito dai transcript con uno script
  fuori dal repo, perché le righe originali erano state cancellate. `analizza.mjs` non le comprende.
- **Failcheck del legacy spento** nelle sole sessioni di prova (`HS_CFG_FAILCHECK_ENABLED=false`): segnerebbe come visti
  avvisi destinati all'utente.
- Una sessione alla volta, senza `nice`. Lo script dei riavvii l'ha lanciato l'utente.

Per ripetere (con la mod installata):

```bash
bun spike/ich-499/corsa.mjs trinity 20     # anche: fuori 10, progetto 5
bun spike/ich-499/proxy.mjs                # in background, poi:
bun spike/ich-499/corsa.mjs ripresa
bun spike/ich-499/server.mjs freddo        # riavvia hindsight.service: lo lancia l'utente (pronto: solo 5 riavvii)
bun spike/ich-499/server.mjs giu           # ferma hindsight.service: lo lancia l'utente
bun spike/ich-499/analizza.mjs
```

`PASS` vuol dire che ogni sessione è valida e che i blocchi sono uguali (con `giu`: `not_ready` e risposta in ogni
sessione). Da ICH-798 `corsa.mjs progetto [n] [radice...]` e `corsa.mjs vuoto [n]` lavorano su copie di prova (§10).

## 3. Confronto dei blocchi (`startup`)

| Gruppo | Sessioni | Uguali | Mod | Legacy |
|---|---|---|---|---|
| Repo di Trinity, a caldo | 20 | 20 | 2 pagine, 5829 code point, `f48ac9da9d9c0295` | lo stesso |
| Repo di Trinity, controlli attraverso il proxy | 2 | 2 | lo stesso | lo stesso |
| Repo di Trinity, dopo un riavvio del server | 13 | 13 | lo stesso | lo stesso |
| Fuori da git | 10 | 10 | lo stesso | lo stesso |
| Repo `hindsight-mod` | 5 | **0** | lo stesso | 1 pagina, 4122 code point, `aebc33f90ad581ce` |

Nel repo `hindsight-mod` la prima differenza è al code point 62, cioè nel titolo della prima pagina: sono pagine
diverse, non una formattazione diversa (§7).

**Contesto invariato.** In Trinity il contesto che gli hook di `SessionStart` mettono nella sessione è identico (stessi
hash) in 6 sessioni senza la mod installata e in tutte quelle con la mod in shadow e il server attivo: le regole di
`inject-core-behavior.sh` e un solo blocco di pagine, quello del legacy.

**Copertura.** Le pagine di oggi sono sotto il tetto di 9500 caratteri e senza caratteri fuori dal BMP: il taglio e il
conteggio per code point restano provati solo dai vettori dei test.

## 4. `clear`, `compact`, `resume`, `fork`

| `source` | Prova | Esito |
|---|---|---|
| `clear` | REPL in tmux, `/clear` | `would_inject`, 5829 caratteri, `attempts` 1; il legacy non inietta (ADR 0017) |
| `compact` | stessa REPL, 4 turni, `/compact keep:0` | `would_inject`, 5829 caratteri, `attempts` 1; il legacy non inietta |
| `resume` | `claude -p --resume` attraverso il proxy | 0 richieste, nessun evento, mod attiva (`session_start` nuovo nel log) |
| `fork` | `claude -p --resume --fork-session` attraverso il proxy | 0 richieste, nessun evento, mod attiva |

Un avvio normale prima e uno dopo hanno dato 2 richieste ciascuno, quindi il proxy contava. Con `resume` e `fork`
l'assenza dell'evento è l'esito atteso: la spec §5 lo scrive per ogni gestore che lavora. Quale `source` arrivi alla
mod con `--fork-session` in `claude -p` non è stato osservato.

Senza argomenti `/compact` è stato rifiutato dalla mod dell'utente `vcc-compact` («la conversazione sta tutta nella
coda»): per una conversazione corta serve `keep:0`.

## 5. Attesa del server

p50 e p95 con il metodo nearest-rank; con 3 e 5 campioni il p95 è il massimo.

| Gruppo | Sessioni | `attempts` | `wait_ms` p50 / p95 | `ms` p50 / p95 |
|---|---|---|---|---|
| A caldo, Trinity | 20 | 1 | 16 / 32 | 34 / 62 |
| A caldo, fuori da git | 10 | 1 | 14 / 27 | 39 / 53 |
| A caldo, `hindsight-mod` | 5 | 1 | 19 / 23 | 39 / 76 |
| A freddo, server appena pronto | 5 | 1 | 42 / 88 | 51 / 101 |
| A freddo, durante l'avvio del server | 3 | 5, 7, 10 | 6067 / 9086 | 6104 / 9093 |

- Dopo `systemctl restart` il server risponde a `/health` in 5,0–9,8 s (13 riavvii). Una sessione aperta subito aspetta
  il server e riceve il blocco, uguale a quello del legacy. L'avvio insieme alla macchina è più lento: 26 s il
  2026-12-18, oltre i 20 s di attesa; una sessione aperta in quei primi secondi resterebbe senza blocco (dedotto).
- «Server appena pronto»: la sessione parte 12–13 ms dopo il primo `/health` 200, senza altre letture in mezzo. Una prima
  serie di 5 (17/36 ms) è stata rifatta dopo la review, perché lo strumento leggeva le pagine subito prima della sessione
  e scaldava il server.
- I numeri comprendono la contesa con gli hook del legacy, che in `live` non ci sarà. Durante parte della corsa a caldo
  girava anche un `rspec` di un'altra sessione.

## 6. Server fermo

`hindsight.service` fermo per 218 s, con un timer systemd armato per riaccenderlo.

**Scostamento dal piano:** il piano vietava stop e riavvii dalle 00:00 alle 00:45, per il backup. L'utente ha chiesto di
partire subito dopo il backup: riavvii e stop sono andati dalle 00:22:04 alle 00:27:05 del 2026-12-22, un minuto dopo la
fine del backup (00:20:23–00:21:04, riuscito). La regola dello script è ora «mai con il backup in corso o previsto entro
30 minuti».

| Prova | Sessioni | Esito dell'evento | `wait_ms` | Sessione |
|---|---|---|---|---|
| Con Trinity, `claude -p` | 2 | `not_ready`, `timeout`, 21 tentativi | 20 099 e 20 100 | risposta corretta |
| Senza Trinity, `claude -p` | 3 | `not_ready`, `timeout`, 21 tentativi | 20 121–20 146 | risposta corretta |
| Con Trinity, REPL in tmux | 1 | `not_ready`, `timeout`, 21 tentativi | 20 106 | 2 prompt, 2 risposte |

- Il contesto di Trinity resta: le regole di `inject-core-behavior.sh` hanno lo stesso hash di quando il server è
  attivo, e in più c'è l'avviso di `hindsight-ensure-up.sh`. Nessun blocco di pagine, né della mod né del legacy.
- Con Trinity l'avvio dura circa 43 s, contro i circa 23 s senza: il resto è di `ensure-up`, che resta in Trinity anche
  dopo il passaggio a `live`.

**F2, il motivo `budget` non scatta più.** Il 2026-11-20 (Claude Code 2.1.328), senza hook lenti sotto la mod, la guardia
scattava dopo circa 8 s. Oggi, nello stesso caso, la mod aspetta tutti i 20 s; lo stesso con una porta chiusa e il
server attivo. I tipi di 2.1.354 danno a `next.budget.ms` 40 s «in a build with no JIT», altrimenti 10. Una mod di prova
ha letto `ms` 40 000 e, dopo una pausa di 1 s, `remainingMs` 38 998: 20 pause non portano il tempo sotto i 2 s della
guardia. L'attesa è quindi quella del legacy. Dove il budget è 10 s vale ancora la guardia.

## 7. F1: pagine diverse fuori da Trinity

Dal commit Trinity `1dd02b8` (2026-11-21) il legacy inietta le pagine del bank del progetto. La mod segue il
comportamento di prima: legge sempre `user-profile` e `project-conventions` dal core. Le due letture coincidono solo nel
repo di Trinity e fuori da git. In `live` ogni altro progetto riceverebbe le pagine di Trinity al posto delle sue.

**Decisione dell'utente (2026-12-21):** la verifica misura la mod com'è; il cambio lo porta ICH-798, con un'ADR, e
blocca ICH-505. Dopo ICH-798 si ripete solo il confronto nei progetti (`corsa.mjs progetto`): esito nel §10.

## 8. UNVERIFIED e osservazioni

- Il giro da `/config`: `knowledge_page_mode` scritto nei settings dell'utente e il reload che ne segue. Passa a ICH-505.
- `not_ready` con motivo `budget` su 2.1.354, e insieme al contesto di Trinity.
- Taglio oltre il tetto con pagine vere (§3).
- **`session_start` assente nel log di tre REPL su quattro** (due con un id scritto a mano, una con un id casuale). Il
  file comincia con `config`. Causa dedotta: all'avvio di una
  REPL la mod parte due volte entro circa 1,5 s (visto nel log di una sessione dell'utente, dove `config` e `bank`
  compaiono due volte); se la seconda partenza arriva prima della prima scrittura del log, le righe della prima si
  perdono e la sessione risulta già nota. L'evento `knowledge_page` c'era in tutte e quattro.

## 9. Stato finale

- **Mod non installata:** link `~/.claude/mods/hindsight-mod` tolto, come dopo ICH-503; ICH-505 la reinstalla.
  `knowledge_page_mode` in `/config` non è mai cambiato (`off`), e `~/.claude/settings.json` ha lo stesso hash di prima.
- Trinity invariata: stesso commit e `git status` vuoto prima e dopo.
- Server attivo con `/health` 200, timer di riaccensione tolto, nessuna operazione fallita nata durante le prove.
- Log, righe ed elenco degli id stanno in `~/.claude/tmp/ich499/`. Gli 80 transcript di prova sono
  stati cancellati per id il 2026-12-22, dopo il merge, con la conferma dell'utente.

## 10. Ripetizione dopo ICH-798 (2026-12-22): F1 chiuso

La mod legge le pagine dal bank del progetto (ADR 0040). Confronto ripetuto sulla VPS, Claude Code 2.1.354, mod del
branch `bug/ICH-798` collegata per la prova e poi tolta: **16 sessioni valide su 16 con il blocco uguale a quello del
legacy**, carattere per carattere.

| Gruppo | Sessioni | Uguali | Blocco | Cosa prova |
|---|---|---|---|---|
| `hindsight-mod` | 2 | 2 | 1 pagina, 4142 code point | `mental_models_inject_ids` nel file del progetto |
| `notcursesruby` | 2 | 2 | 1 pagina, 3808 | id presi da `mental_models` |
| `Ethereal` | 2 | 2 | 1 pagina, 5305 | 3 mental model nel bank, 1 definito: entra solo quello |
| `zj-radar` | 2 | 2 | 3 pagine, 7265 | ordine del file, diverso da quello del server |
| Progetto con un bank che non esiste | 2 | 2 | nessuno | `empty` al primo tentativo, nessuna pagina del core, bank non creato |
| Trinity | 3 | 3 | 2 pagine, 5829 | invariato |
| Fuori da git | 3 | 3 | 2 pagine, 5829 | invariato |

I progetti sono copie di prova in `~/.claude/tmp/ich499/progetti/`: una cartella git con lo stesso remote, il
`hindsight.config.json` del progetto per il legacy e un `hindsight-mod.json` per la mod, con le chiavi delle pagine dello
stesso file (`hindsight-mod` ha già il suo). I repo veri non si toccano, e la prova gira anche da un worktree prima del
merge: la mod legge il file dal checkout principale, dove il file nuovo ancora non c'è.

```bash
bun spike/ich-499/corsa.mjs progetto 2 "$PWD" <radice di un altro progetto>
bun spike/ich-499/corsa.mjs vuoto 2
```

### Seconda corsa, sull'ultimo commit della PR (`a0156f7`, dopo le semplificazioni e i fix delle review)

**24 sessioni valide su 24 uguali al legacy:** 2 per ognuno degli 8 progetti con pagine proprie (ai quattro della
tabella si aggiungono `termway` 4942 code point, `ratacharm` 4950, `wt` 4833, `Remit_Mappa` 2995), 2 con il bank che non
esiste, 3 in Trinity, 3 fuori da git. Poi i casi che il confronto non copre, in sessioni senza Trinity (il legacy non c'è,
il testo atteso viene dalle pagine lette dal server) attraverso un proxy che inoltra solo le GET dei mental model:

| Prova | Esito |
|---|---|
| `mental_model_inject_banks` `auto,core`, id `user-profile` e `recurring-learnings` | 3 GET: due al progetto, una al core per il solo id mancante; il `recurring-learnings` del progetto vince su quello del core; testo atteso |
| `mental_models` con `..` come prima voce, server che risponde 503 per tre volte | `attempts` 4, `wait_ms` 3011, `ids` senza `..`, `would_inject`; `ignored` vuoto nell'evento `config` |
| `knowledge_page_mode: live` nella sola sessione di prova | `injected`, un solo blocco nel contesto, testo atteso; alla domanda se vede le pagine il modello risponde «yes», con la mod a `off` «No» |
| `resume` e `fork` di quella sessione | 0 richieste, nessun evento |
| `mental_model_inject_banks` nel file del progetto | ignorata con `blocked`, pagine dal bank del progetto |
| REPL in tmux su `zj-radar`, con Trinity: `startup`, `/compact keep:0`, `/clear` | tre `would_inject` con lo stesso testo, 3 pagine |

I 49 transcript delle due corse sono stati cancellati per id il 2026-12-22, con la conferma dell'utente.

**UNVERIFIED:** l'ordine delle pagine con più bank rispetto al legacy; le pagine del progetto con il server vero fermo o
appena riavviato (qui solo simulato); il PC.
