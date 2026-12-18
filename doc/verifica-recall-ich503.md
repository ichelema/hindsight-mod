# Verifica del recall della mod (ICH-503)

Rapporto della verifica del recall prima del passaggio a `live` (ICH-507): shadow, qualità, latenze, resilienza e
testo iniettato. Prove del 2026-12-18 sulla VPS `ov-beb073`. Un comportamento senza prova è UNVERIFIED.

| Ambiente | Valore |
|---|---|
| Macchina | VPS `ov-beb073` (Arch Linux), server Hindsight su `127.0.0.1:8888` |
| Server Hindsight | `api_version` 1.3.1 |
| Claude Code | 2.1.352; Bun 1.4.3 |
| Mod | `hindsight-mod` 0.1.0, codice di `master` `8666624` (il branch non cambia la mod) |
| Legacy | `recall_enabled: false` in Trinity per tutta la verifica |
| Strumenti | `spike/ich-503/` (cronometro, proxy, lanciatore, script di corsa e di analisi) |

## 1. Esito per criterio

| Criterio della issue | Esito | Prova |
|---|---|---|
| Scelta del confronto in shadow | registrazioni golden di ICH-250 (scelta dell'utente) | §3 |
| In `shadow` il prompt non aspetta, nessun blocco né domanda | PASS: laboratorio e 40 prompt veri con la mod installata | §5 |
| Confronto con il legacy sugli stessi prompt | PASS come prova di contratto (97/97) | §3 |
| Prima corsa di `filtro` contro `haikuapi` | fatta: stesse 27 iniettate pertinenti, 3 iniettate in più | §8 |
| Prima corsa di `recall` sui bank scelti | fatta su `trinity-project` e su `hindsight-mod,trinity-project` | §8 |
| Corse copiate in `doc/` senza `grezze.jsonl` | fatto: `doc/benchmark-ich503/` | §8 |
| Durata p50/p95 per i gruppi della baseline | hook della mod 2558/3817 ms (reali) e 2537/3358 ms (gold, due bank) | §4 |
| Server giù | PASS: servizio fermato, porta chiusa e server muto | §6 |
| Voyage giù con più bank | PASS: `rerank_error` `http 401`, ripiego, nessuna `fc:rr:` | §6 |
| Testo iniettato uguale al §13, caratteri e crescita del transcript | PASS: 6 blocchi su 6 | §7 |
| Stato finale scelto dall'utente | link della mod tolto da `~/.claude/mods`; `recall_enabled` del legacy `false` | §11 |

**Finding:** con due bank il filtro Haiku ha risposto fuori formato (`classifier_error` `json`, poi fail-open con
tutte e 5 le memorie) in 3 chiamate su 6 con 5 candidati inviati, e in 0 su 96 con 1–4; causa UNVERIFIED (§9).
Correzione di ICH-774: le 3 chiamate fallite avevano 4 candidati, con un buco negli indici (§9).

**Decisione dell'utente (2026-12-18, commento su ICH-503):** la qualità del recall basta per il passaggio a `live`, ma
prima va trovata la causa del finding del filtro. L'indagine è ICH-774, che blocca ICH-507.

## 2. Metodo

Le sessioni di prova girano con `spike/ich-503/lancia.sh`. Lo script ha le stesse protezioni di
`.claude/skills/verify/avvia.sh` (niente Trinity, niente MCP, legacy spento dall'ambiente), con tre differenze:

- **Chiavi in un file:** le chiavi della mod vanno in un file di settings `0600`, cancellato all'uscita. Non passano
  mai dalla riga di comando né dal transcript (controllato a fine prove: nessun file delle prove le contiene).
- **Cronometro:** il lanciatore carica anche la mod di prova `spike/ich-503/cronometro/`.
- **Proxy in sola lettura:** il server della mod è `spike/ich-503/proxy.ts` su `127.0.0.1:18897`. Il proxy inoltra a
  8888 solo `POST /v1/default/banks/{trinity-project,hindsight-mod}/memories/recall` e risponde 403 al resto, senza
  seguire redirect. Nel registro delle fasi B e C le sole richieste bloccate sono le 3 di prova manuale: la mod ha
  fatto solo recall.

**Durata (metodo per ICH-507).** Il cronometro gestisce `prompt.submit` sopra `hindsight-mod` e scrive un file JSON
per prompt:

- **tempo dell'hook della mod:** il campo `ms` della voce `hindsight-mod` di `next.trace`, cioè il tempo del suo
  gestore senza i `next()` in volo. È il numero da confrontare con la durata dell'hook del legacy;
- **attesa del prompt:** `t1 - t0` intorno a `await next(e)`. Comprende le altre mod della catena (in queste prove
  `blast-radius`, `jev-skill-suggestion`, `prismantis`, `prompt-rail`) e l'ingresso del turno;
- **validità:** una misura vale solo se `next.trace` contiene `hindsight-mod`, non saltata. In tutte le misure di
  questo rapporto il cronometro era il primo anello e `hindsight-mod` il secondo;
- **blocco:** il cronometro registra anche ciò che `hindsight-mod` aggiunge a `context` (il blocco del §13).

Per ripetere la misura:

```bash
bun spike/ich-503/proxy.ts ~/.claude/tmp/ich503/proxy        # in background
bun spike/ich-503/corsa.mjs reali ~/.claude/tmp/ich503/reali  # 60 prompt reali, un bank, live
bun spike/ich-503/corsa.mjs gold ~/.claude/tmp/ich503/gold    # 18 gold, due bank con Voyage, live
bun spike/ich-503/analizza.mjs ~/.claude/tmp/ich503/reali ~/.claude/tmp/ich503/proxy/proxy.jsonl
```

Shadow con prompt veri (§5) e testo iniettato (§7):

```bash
bun spike/ich-503/prompt-veri.mjs ~/.claude/tmp/ich503/veri/prompt.jsonl   # 20 + 20 prompt, seed 503
ICH503_PROMPT=~/.claude/tmp/ich503/veri/prompt.jsonl ICH503_MODO=shadow ICH503_RISCALDA=0 \
  ICH503_SISTEMA='Reply with the integers from 1 to 400 separated by single spaces, and nothing else.' \
  bun spike/ich-503/corsa.mjs veri ~/.claude/tmp/ich503/veri
bun spike/ich-503/shadow.mjs ~/.claude/tmp/ich503/veri ~/.claude/tmp/ich503/proxy/proxy.jsonl
bun spike/ich-503/testo.mjs <cartella della REPL> <transcript .jsonl> [<corpi.jsonl del proxy>]
```

`corsa.mjs` lancia un processo `claude -p` (haiku, `--tools ""`, risposta di una parola) per prompt, con il prompt
da stdin, e un riscaldamento scartato. Nel gruppo `veri` la risposta lunga tiene aperta la sessione finché il recall
staccato dello shadow finisce. In `-p` l'origine del prompt è `sdk`, quindi una domanda del recall vale subito
`no_ui` e non entra nella durata. `analizza.mjs` calcola p50 e p95 con il metodo nearest-rank sulla mod e sulla
baseline, ricalcolata da `fixtures/hs-golden/esiti.jsonl`.

## 3. Confronto con il legacy: registrazioni golden

L'utente ha scelto il confronto sulle 96 registrazioni golden di ICH-250, non il recall del legacy riacceso: costo
nullo e confronto esatto, perché le risposte dei modelli sono fissate. Con il legacy riacceso le differenze fra il
filtro del legacy (OpenAI) e quello della mod (Haiku, ADR 0014) si sarebbero mescolate a quelle del recall; quanto
spesso i due filtri scelgono memorie diverse non è misurato qui.

`bun test tests/unit/recall-golden.spec.ts` sul commit `8666624`: **97 pass, 0 fail** (96 registrazioni più il
controllo del loro numero). Il test esegue `recall()` del core in `live` con le risposte registrate di Hindsight, di
Voyage e del filtro, e le differenze ammesse sono quelle delle ADR 0007, 0013, 0014 e 0018. È una prova di contratto,
non un confronto dal vivo: i dati sono di ottobre 2026 e non vedono i bank di oggi.

## 4. Latenze

Gruppi della baseline (`doc/baseline-legacy.md` §3), con la mod in `live` dietro il proxy; un processo Claude Code
nuovo per prompt, come il processo Python nuovo del legacy. Il riscaldamento ha scaldato la cache del server solo
nelle gold: nei prompt reali era `r01`, che salta il recall, quindi `r02` (2786 ms) è il primo recall della corsa.
Senza `r02` il p50 dei prompt reali vale 2540 ms invece di 2558 e il p95 non cambia (3817). `corsa.mjs` ora sceglie
come riscaldamento il primo prompt di almeno 24 caratteri.

**Prompt reali, un bank (`trinity-project`).** 60 prompt; `r01`, `r17` e `r48` sono sotto i 24 caratteri e saltano
il recall, come nella baseline: restano 57 misure valide su 57.

| Misura | Mod p50 / p95 | Legacy p50 / p95 |
|---|---|---|
| Hook | **2558 / 3817 ms** | 2820 / 4218 ms |
| Recall Hindsight (dal proxy, 57 chiamate) | 1100 / 1508 ms | 769 / 1521 ms |
| Filtro (Haiku contro OpenAI, 52 chiamate) | 1457 / 2994 ms | 1982 / 3272 ms |
| Attesa del prompt, tutte le mod | 4122 / 6714 ms | — |
| Esiti | 49 iniezioni, 5 domande (`no_ui`), 3 scartate | 52 iniezioni, 3 domande, 2 niente |

`r58` comincia con `/`: Claude Code non l'ha trattato come comando (`command` nullo), quindi la misura è
confrontabile.

**Domande gold, due bank (`hindsight-mod,trinity-project`, rerank di Voyage).** 18 misure valide su 18.

| Misura | Mod p50 / p95 | Legacy p50 / p95 |
|---|---|---|
| Hook | **2537 / 3358 ms** | 3088 / 4557 ms |
| Recall Hindsight (dal proxy, 36 chiamate) | 809 / 1281 ms | 756 / 1497 ms |
| Filtro (12 chiamate) | 1442 / 2324 ms | — |
| Attesa del prompt, tutte le mod | 3785 / 8316 ms | — |
| Esiti | 10 iniezioni, 6 nessuna, 1 domanda, 1 scartata | 10 iniezioni, 8 niente |

Note:

- La tabella di `doc/baseline-legacy.md` §3 dice 17 esecuzioni per le gold a due bank, ma i suoi 3088/4557 ms tornano
  con le 18 righe di `esiti.jsonl`; qui la baseline usa le 18 righe. Il recall Hindsight del legacy a due bank,
  ricalcolato sulle 36 chiamate, vale 756/1497 ms (la tabella dice 814/1497).
- Recall Hindsight e filtro sono colonne separate: non si sommano, perché i recall di più bank sono paralleli e il
  proxy non vede Voyage.
- L'attesa del prompt comprende le altre mod dell'utente: `jev-skill-suggestion` da sola ha aggiunto 1314 ms nella
  prima prova. Il legacy non ha una misura uguale.
- Il recall del server è più lento di ottobre sullo stesso bank (p50 1100 contro 769 ms dal proxy; 965 ms nel
  benchmark senza proxy, §8). La prima chiamata della giornata ha impiegato 5431 ms (prova iniziale, fuori dalle
  misure).

## 5. Shadow

**In laboratorio.** 10 prompt reali (`r02`–`r11`) in `shadow` con il proxy muto:

- hook della mod **2–7 ms**: il prompt non aspetta il recall;
- nessun blocco aggiunto a `context`, nessuna domanda;
- ogni recall finisce in `recall_error` `timeout` da 10 007 a 10 022 ms dopo l'inizio del prompt. La sessione restava
  aperta grazie a una risposta lunga del modello: cosa succede all'evento staccato quando la sessione finisce prima
  del recall non è provato (spec §15 dice che un reload lo perde).

**Con prompt veri e la mod installata.** Su richiesta dell'utente le sessioni vere sono state sostituite da una corsa
automatica con prompt veri, che mette alla prova la mod meglio di prompt scritti per l'occasione:

- `spike/ich-503/prompt-veri.mjs` estrae i prompt digitati dall'utente nei transcript di Claude Code di Trinity (1670
  distinti in 183 sessioni) e di questo repo (381 in 99 sessioni). Il campione è a strati, con seed 503: per progetto
  2 corti (sotto 24 caratteri), 2 lunghi (oltre 1500, fino a 15 239), 3 multiriga e 13 normali. Il file dei prompt
  stava in una cartella privata ed è stato cancellato: qui ci sono solo conteggi;
- `corsa.mjs veri` lancia un processo `claude -p` per prompt nella cartella vera del progetto, con la mod installata
  da `mise run install-memory-mod` (link `~/.claude/mods/hindsight-mod` verso il checkout principale),
  `recall_mode: shadow` e i bank della config (`auto,core`), dietro il proxy in sola lettura. La riga `init` ha
  confermato una sola copia di `hindsight-mod`, quella di `~/.claude/mods`, senza Trinity e senza server MCP.

| Controllo | Risultato |
|---|---|
| Misure valide | 40 su 40, tutte con `recall_mode` `shadow` nell'evento `config` |
| Tempo dell'hook della mod | 2–7 ms |
| Blocchi aggiunti a `context` | 0 |
| Eventi `recall_consent` (domande) | 0 |
| Esiti | 23 `would_inject`, 8 `would_ask`, 1 `dropped`, 4 `none`, 4 `recall_skip` (i 4 prompt corti) |
| Prompt lunghi | 4 eventi `recall_truncate`, query di 1500 caratteri |
| Bank risolti | Trinity: `trinity-project` (18); questo repo: `hindsight-mod` + `trinity-project` con `merge` `voyage` (18) |
| Richieste bloccate dal proxy | 0 |
| Errori del filtro | 2 `json` (§9) |

Il processo di un prompt è stato fermato dal timeout di 180 s di `corsa.mjs` durante la risposta del modello, dopo
l'hook: l'evento della mod è completo. Nessuna query conteneva un segreto da redigere, quindi la redazione della query
(ADR 0013) resta provata solo nei test.

## 6. Resilienza

| Prova | Configurazione | Esito |
|---|---|---|
| Server muto | `live`, un bank, proxy che non risponde | hook 10 006 ms, `recall_error` `timeout`, nessun blocco, prompt entrato |
| Server fermato | `systemctl --user stop hindsight.service` fatto dall'utente, loop fermo, `api_base` diretto su 8888 | hook 4 ms, `recall_error` `network`, nessun blocco, prompt entrato; dopo il riavvio `/health` 200 |
| Voyage giù | REPL, `live`, due bank, chiave Voyage finta, `failcheck_mode: off` | 8 candidati (2 + 6), `rerank_error` `http 401`, `merge` `rerank-failed-min-score` (soglia 0,6, spec §7 punto 6), nessun risultato, esito `none`; nello store nessuna chiave `fc:rr:` |

## 7. Testo iniettato

REPL in tmux, `live`, un bank, 6 domande gold con turni veri di haiku. Il blocco atteso è quello che il cronometro
vede passare sotto `hindsight-mod`; lo confronta `spike/ich-503/testo.mjs`.

- **6 blocchi su 6** sono identici, carattere per carattere, al contenuto dell'allegato `hook_additional_context` del
  transcript e compaiono nel testo della richiesta all'API.
- La forma è quella del §13: intestazione, righe `- (tipo) testo`, chiusura. Ogni riga corrisponde a una memoria
  delle risposte del recall registrate dal proxy.
- Caratteri per blocco: 525, 2544, 913, 992, 936, 922 (2–3 memorie per blocco).
- Ogni blocco finisce **3 volte** nel file del transcript (allegato, testo mostrato, richiesta all'API): 20 709 byte
  su 132 935 in 6 turni. Il file cresce di 11–22 KB per turno dopo il primo (60 KB con l'avvio della sessione).
- Nel contesto del modello i blocchi restano: al sesto turno i blocchi precedenti valgono 5910 caratteri, più i 922
  del turno.

## 8. Benchmark

Prime corse vere, con la stima mostrata e il consenso dell'utente prima del lancio. File in `doc/benchmark-ich503/`
(`corsa.json`, `righe.jsonl`, `riepilogo.json`, `rapporto.md`; `grezze.jsonl` resta fuori). I file contengono id,
numeri ed esiti, nessun testo di memoria.

**`filtro`** (3 giri, 54 chiamate ad Anthropic, token 87 816 in ingresso e 7438 in uscita), contro le righe
`haikuapi` di ICH-194:

| Metrica (mediana dei giri) | Corsa | Riferimento |
|---|---|---|
| iniettate | 36 | 33 |
| iniettate pertinenti | 27 | 27 |
| percentuale pertinenti | 75,0% | 81,8% |
| pertinenti perse | 5 | 5 |
| domande di consenso | 1 | 1 |
| domande senza pertinenti iniettate | 4 | 4 |
| latenza p50 / p95 | 1215 / 3302 ms | 1528 / 3489 ms |

**`recall`** (1 giro, nessun riferimento di default):

| Corsa | K | MRR | R@1 | R@3 | Trovate in K | Nel server | Risultati medi | p50 / p95 |
|---|---|---|---|---|---|---|---|---|
| `trinity-project` | 3 | 0,639 | 0,556 | 0,722 | 13 | 15 | 3,0 | 965 / 1881 ms |
| `hindsight-mod,trinity-project` | 5 | 0,500 | 0,500 | 0,500 | 9 | 15 | 2,2 | 1675 / 2101 ms |

Con due bank la soglia del rerank (`recall_min_rerank_score` 0,6) toglie risultati: 2,2 in media per domanda e 9
domande trovate in K contro 13. Voyage: 18 chiamate, 18 075 token. Il rapporto segnala `q02` (chiede l'embedder «ora
in produzione», spento il 2026-09-04) e `q01`/`q14` (fatti storici).

**Prove della CLI** (righe ICH-497 e ICH-498 di `memory/project_prove-dal-vivo.md`):

- rilancio sulla stessa cartella di `filtro` e di `recall` a due bank: 0 righe da fare, 0 chiamate, exit 0;
- cartella della corsa `0700`, `grezze.jsonl` `0600`;
- chiave Anthropic finta in una cartella a parte: exit 2, «chiave rifiutata da Anthropic (http 401): nessuna chiamata
  nuova» su stderr, corsa ferma dopo le 4 chiamate già in volo, chiave assente dai file della corsa.

## 9. Finding: risposte del filtro fuori formato con due bank

> **Correzione (ICH-774, `doc/verifica-filtro-ich774.md`).** Il conteggio dei candidati inviati di questo paragrafo è
> sbagliato per le chiamate fallite: con il fail-open `routing.bypass` vale 0, quindi `n_results - routing.bypass` dà
> sempre `n_results`. Le 3 chiamate fallite avevano 5 risultati e 1 bypass in mezzo: 4 candidati con un buco negli
> indici (per esempio `0, 2, 3, 4`). La causa è il buco: Haiku inventa una voce per l'indice mancante. Correzione
> nell'ADR 0039.

In tutte le prove di oggi il filtro ha dato `classifier_error` `json` 3 volte, sempre con due bank e 5 candidati
inviati. I candidati inviati sono i risultati meno quelli in bypass (`n_results - routing.bypass` dell'evento
`recall`, spec §10): una chiamata con 5 risultati e 2 in bypass manda al filtro 3 candidati. `analizza.mjs` e
`shadow.mjs` li stampano nella colonna `inviati`; `shadow.mjs` dà anche il riepilogo `filtro_per_inviati`.

| Corsa | Chiamate con 5 candidati inviati | `json` | Chiamate con 1–4 candidati inviati | `json` |
|---|---|---|---|---|
| Gold due bank (§4, con il riscaldamento) | 2 | 1 (`q18`) | 11 | 0 |
| Prompt veri, questo repo (§5) | 4 | 2 | 10 | 0 |
| Un bank (§4, §5, §7, prova iniziale) | 0 | — | 75 | 0 |
| **Totale** | **6** | **3 (50%)** | **96** | **0** |

Con `json` la mod va in fail-open (spec §10): `routing.fail_open` 5 e tutte e 5 le memorie sarebbero entrate senza
filtro. Il comportamento è quello della spec; il dato riguarda la qualità. Con un bank nessuna chiamata ha inviato 5
candidati, quindi dai dati dal vivo non si distingue se pesi il numero dei candidati o la presenza di due bank.

La corsa di diagnosi `filtro --giri 1 --set recall_max_results=5` (`doc/benchmark-ich503/filtro-k5-diagnosi/`) non lo
riproduce: sulle golden (un bank) 12 righe su 18 inviano 5 candidati (le altre 3 o 4), e Haiku risponde bene in tutte
e 18. La mod non registra la
risposta rifiutata, e il controllo che fallisce può essere la forma, il numero delle voci o gli indici (lo schema di
`output_config` non fissa numero e indici). **Causa UNVERIFIED.**

## 10. UNVERIFIED e limiti

- Causa delle risposte `json` del filtro con due bank (§9): trovata da ICH-774.
- «Nessuna richiesta oltre `GET /banks` e i recall» nel benchmark `recall`: il proxy non vede la CLI, perché
  `api_base` è fisso. La paginazione di `GET /banks` su più pagine resta provata solo con le porte finte.
- Ctrl+C durante una corsa (exit 130) e la ripresa di una riga a metà: non provati.
- Il pannello della domanda in `live` (risposta `s`) non è comparso: nelle 6 domande della REPL tutte le memorie
  erano automatiche. Il pannello resta nelle prove di ICH-249.
- Una sola giornata e un solo server, con i bank di oggi; le latenze di Anthropic, Voyage e del server cambiano nel
  tempo.

## 11. Stato finale

- **Mod non installata:** su scelta dell'utente il link `~/.claude/mods/hindsight-mod` è stato tolto dopo le prove;
  ICH-507 la reinstalla con `mise run install-memory-mod`.
- **Una mod aggiunta a `~/.claude/mods` parte subito anche nelle sessioni già aperte** (Claude Code 2.1.352): un
  minuto dopo l'installazione `hindsight-mod` girava in 4 sessioni aperte, compresa quella della verifica. Con tutti i
  `*_mode` a `off` ha scritto solo `session_start`, `config` e `bank`, e nello store sono rimaste le 4 schede
  `s:<id>:meta`. Per ICH-507: prima di installare la mod vanno scelte le options.
- `recall_enabled` del legacy è rimasto `false`; nessun file di Trinity è cambiato.
- Proxy fermo, file di settings delle prove cancellati, corpi registrati dal proxy e prompt estratti cancellati,
  server con `/health` 200.
- **Restano 40 sessioni di prova nella cronologia dei progetti veri:** il gruppo `veri` lancia `claude -p` nella
  cartella vera di Trinity e di questo repo, quindi i 40 transcript (20 per progetto, con i prompt dell'utente
  rigiocati) stanno in `~/.claude/projects/-mnt-data-AI-Claude-Trinity/` e `…-hindsight-mod/` e compaiono in
  `/resume`. I loro id sono in `mappa.jsonl` della corsa (`~/.claude/tmp/ich503/F-veri/`); ogni corsa `veri` ne
  aggiunge altri.
