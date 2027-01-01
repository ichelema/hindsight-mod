---
name: decisioni-prese
description: decisioni del 2026-10-16 (opzione B, passaggio una funzione alla volta, ICH-171 cancellata, clean room, G1 sul percorso hook, tunnel e shim fuori, baseline pilota, legacy congelato, loop autonomo sulla VPS), del 2026-10-21 (Gate A: nome hindsight-mod, matrice approvata, consenso nel pannello, config della mod, strumenti nella mod; solo VPS; baseline dai dati esistenti), del 2026-10-22 (registrazioni dei prompt reali in git, redatte), del 2026-10-23 (ADR di ICH-192: recall che aspetta il clic, tasti s/n, benchmark prima dei modelli, soglia Jev, poi gate luna + Jev 0.49 e filtro Haiku via API, ultimi turni persi, redazione estesa, config alla radice git) e quelle precedenti (priorità, lingua, G2, gate su Haiku come proposta da ADR)
metadata:
  type: project
---

# Decisioni prese

Elenco completo e motivazioni in `PLAYBOOK.md` §1; qui la sintesi per le sessioni.

## 2026-10-16 (con l'utente)

- **Opzione B:** la mod ha la stessa logica del Python (finestre, soglie, filtri, prompt del gate,
  payload verso Hindsight); i meccanismi sono nuovi (tempi, consenso con UI, stato, processi) e il
  codice si riscrive da zero. Ogni scostamento dalla logica richiede una ADR approvata.
- **Passaggio una funzione alla volta** con gli interruttori del legacy: knowledge page →
  failcheck → recall → retain; rollback = riaccendere l'interruttore.
- **ICH-171 cancellata:** il bridge via file teneva vivo il Python.
- **Clean room:** chi scrive il TypeScript non legge il Python (regola `deny`).
- **G1 solo sul percorso hook:** gli strumenti manuali restano come sono. Cambiata il 2026-10-21 (sotto).
- **Tunnel SSH e shim MCP fuori dalla mod.** Cambiata il 2026-10-21: lo shim entra nella mod (sotto).
- **Baseline in 1–2 progetti pilota** con `HINDSIGHT_RECORD=1` (ICH-186). Cambiata il 2026-10-21:
  dati esistenti sulla VPS (sotto).
- **Legacy congelato:** il percorso hook non si semplifica; `Hindsight_semplificazione_plan.md`
  è sospeso e cancellato.
- **Piano unico:** `PLAYBOOK.md`; il piano rev. 2 è rimosso (ultima versione nel commit `502cfa2`).
- **Loop autonomo sulla VPS** (`LOOP.md` §1, deciso il 2026-10-17): utente `ichelema` con regole
  `deny`; ogni ora dalle 07 alle 14 ora italiana (l'utente lavora dalle 18 alle 7 e controlla alle
  15), chiusura a +40 min e timeout a +50; Opus 5.5 `xhigh` con Fable per review e analisi; niente
  Edit/Write su Trinity e niente retain in Hindsight; avvisi ntfy; partenza da ICH-184 e ICH-189,
  mai merge. Il divieto di `claude -p` più sotto vale per la mod, non per il loop.

## 2026-10-21 (con l'utente: ICH-190, poi ICH-186)

- **Nome della mod:** `hindsight-mod`, come il progetto (prima `trinity-memory`). I tool che la mod
  registra si chiamano `mcp__hindsight-mod__<nome>`. `spec/spec.md` (ICH-171, storico) tiene il nome
  vecchio.
- **Matrice approvata (Gate A):** `doc/inventario-legacy.md`, sezione «Matrice approvata»: la mod
  tiene la logica e cambia i meccanismi, riga per riga; 18 righe restano aperte (ADR e spec).
- **Consenso:** sempre bottoni Sì / No, mai chat, anche per ritiro e medium del recall; pannello
  laterale con il contenuto, fascia sotto le 144 colonne; casi in un config per tipo di memoria
  (default = oggi); domanda del recall fino al prompt dopo, salvataggio e ritiro aperti finché
  rispondi, scartati a fine sessione con avvisi; niente TTL di 900 s (ADR di ICH-192).
- **Config della mod:** `/config` più un file di override per progetto con il paletto di
  `PROJECT_BLOCKED_KEYS`; non legge il `hindsight.config.json` di Trinity né override dall'ambiente;
  default = valori effettivi di oggi.
- **Strumenti nella mod dopo il retain** (G1 allargata): comandi, mission, mental model, export e
  import, diagnostica, tool MCP al posto dello shim, benchmark. Restano fuori server, backup notturno,
  restore e tunnel. Le istruzioni con `mcp__hindsight-mod__*` cambiano in Trinity al passaggio dei
  tool, non prima: il tool non esiste ancora.
- **Solo VPS:** l'utente lavora solo sulla VPS e usa il PC solo in emergenza. Baseline, spike e
  misure si fanno sulla VPS, dove il server è locale; la latenza via tunnel dal PC (ICH-191,
  domanda 4) serve solo se il PC torna in uso. Dal 2026-11-17 le prove dal vivo della mod si fanno
  sulla VPS o sulla macchina Linux locale (`/Dati`, come la VPS), mai sul PC Windows.
- **Baseline dai dati esistenti** (ICH-186), senza progetti pilota né giorni di raccolta: log di
  debug dell'uso reale (dal 2026-08-10 al 2026-10-15), benchmark del gate del legacy sulle 200
  finestre di `jev2`, hook del recall rilanciato con `HINDSIGHT_RECORD=1` su domande gold e prompt
  reali. Nessuna config cambia e nessun bank riceve scritture. Metodo e vincoli nella issue.

## 2026-10-22 (con l'utente: ICH-186)

- **Registrazioni della baseline in git:** anche le 60 registrazioni dei prompt reali vanno in
  `fixtures/hs-golden/`, redatte con `fixtures/redact.py`, mentre la issue le teneva fuori da git.
  Così il confronto di M5 usa i casi reali dal repo e non dalla cache della VPS.

## 2026-10-23 (con l'utente: ICH-192, ADR in `docs/adr/`)

- **Recall medium:** la mod trattiene il prompt finché l'utente clicca Sì / No, al massimo 60 s;
  sostituisce «la domanda del recall vale fino al prompt dopo» (ADR 0007).
- **Tasti della fascia:** `s` = Sì, `n` = No; mai `1`/`2` (blast-radius) né cifre (ADR 0008).
- **Soglia del pannello:** l'utente voleva 120 colonne; la fissa Claude Code (144, poi 110 dopo il
  primo clic su «Apri il pannello»); la mod chiude il pannello da sola dopo la risposta (ADR 0008).
- **Modelli:** prima il benchmark (ICH-194), anche per il filtro. Dopo il benchmark: gate
  `gpt-5.6-luna` + Jev con soglia 0.49; filtro del recall `claude-haiku-5-5` via API Anthropic con
  schema nativo, perché mette meno memorie non pertinenti nel prompt ed è più veloce. L'utente
  accetta una chiave API Anthropic solo per il filtro (ADR 0014 e 0015, accettate).
- **Soglia di Jev:** scelta su metà di `jev2`, controllata sull'altra; massima precisione con
  copertura non inferiore a oggi; anche se resta luna (ADR 0015).
- **Ultimi turni della sessione:** si perdono come oggi, niente coda di fine sessione (ADR 0012).
- **Redazione:** dialogo del retain (insieme stretto), prompt del recall e debug (ADR 0013). Gli esiti dei
  comandi, con l'insieme largo, non ci sono più dal 2026-11-28 (ADR 0031).
- **File di config del progetto:** alla radice git, fuori da git in `$.session.root()` (segue
  anche `/cd`); vince su
  `/config` tranne le chiavi bloccate (ADR 0005).
- **Meccanismi approvati:** gate a fine turno senza processi né outbox (0010); `$.store` con una
  chiave per sessione o per domanda, senza lock (0011).

## 2026-10-24 (con l'utente: ICH-193, spec della fondamenta)

- **Punti di test:** il core con `bun test` e porte finte; la mod caricata con `claude plugin test`
  solo per i collegamenti. Niente test contro il server vero nella fondamenta.
- **Flag nel file di progetto:** un progetto può abbassare un flag (`live` → `shadow` → `off`), mai
  alzarlo; così un repo non accende il retain della mod mentre gira il legacy.
- **Log di debug:** un file JSONL per sessione, perché `$.fs` non ha append; la mod non cancella i
  file vecchi.
- **Sessioni morte:** battito ogni 60 s nello store; una sessione senza battito da 10 minuti è
  morta, e una sessione viva cancella le sue domande e avvisa.
- **Chiave PEM:** la redazione toglie tutto il blocco, da `BEGIN` a `END` (precisazione dell'ADR
  0013).

## 2026-10-24 (con l'utente: ICH-193, spec «knowledge page e failcheck»)

- **Punti di test:** gli stessi due della fondamenta (core con `bun test`, mod con `claude plugin
  test`); i vettori vengono dalla spec, perché il failcheck non ha test nel legacy.
- **Avviso del failcheck (ADR 0016):** nella fascia sopra il prompt, finché la persona lo chiude;
  il modello non lo riceve, il prompt non aspetta il controllo, in `claude -p` il failcheck non
  gira. Scartate: contesto del modello come oggi, riga nella conversazione con `$.ui.log`.
- **Knowledge page (ADR 0017):** all'avvio, dopo `/clear` e dopo la compattazione; mai con `resume`
  e `fork`. Scartata: solo all'avvio, come oggi.

## 2026-10-25 (con l'utente: ICH-193, spec «recall»)

- **Punti di test:** gli stessi due della fondamenta (core con `bun test`, mod con `claude plugin
  test`); vettori di contratto dalle 96 registrazioni golden del recall.
- **Dati fuori contratto (ADR 0018):** un valore di config senza senso lascia il valore sotto; una
  risposta fuori formato vale come errore di quel servizio, con il ripiego che la spec ha già per gli
  errori. Vale anche per i casi simili della spec «knowledge page e failcheck». Scartata: copiare il
  legacy anche in questi casi.

## 2026-10-26 (con l'utente: ICH-193, spec «retain»)

- **Punti di test:** gli stessi due della fondamenta (core con `bun test` e porte finte, mod con
  `claude plugin test` solo per i collegamenti); vettori di contratto generati dal legacy al tag
  (`fixtures/retain/estrai-vettori.py`), più le 200 finestre di `jev2`.
- **Finestra senza limite di righe (ADR 0019):** la finestra si calcola su tutte le righe di
  `$.session.messages()` (al massimo 4096), quindi ha sempre i suoi 4 turni; il budget di 10.000
  caratteri resta. Scartata: le ultime 200 righe, che tagliano ancora il 10% delle finestre.
- **Context del salvataggio (ADR 0020):** campo modificabile nel pannello, precompilato con il
  context del gate, altrimenti con la proposta di `retain_gate_model`, altrimenti con la riga di
  ripiego da repo e branch. Scartate: solo la riga di ripiego; la proposta senza campo.
- **Redazione di percorsi e comandi notevoli (ADR 0013, dopo la review):** con `retain_tool_calls`
  acceso passano dall'insieme stretto, come il dialogo. Scartata: in chiaro, come oggi.

## 2026-10-27 (con l'utente: ICH-193, spec «UI», ICH-233)

- **Punti di test:** per la UI il punto principale è la mod con `claude plugin test` e `$.ui.mount`
  sulle quattro superfici; il core con `bun test` è il secondario (al contrario delle altre aree).
- **D1, Inspector:** `/hindsight-debug` e, con la chiave nuova `debug_panel: auto`, apertura da sola
  al primo evento (default `command`). Scartata: solo dal comando.
- **D2, riga di stato:** solo `Hindsight: N domande aperte`, niente con 0 domande. Scartata: riga
  sempre presente con funzioni, domande e ultimo salvataggio.
- **D3, chiusura a mano del pannello delle domande:** vale «dopo», la domanda va nella fascia.
  Scartata: vale No, come nel pannello del recall.
- **D4, impostazioni:** `/hindsight` (dal 2027-01-01 `/hindsight-impostazioni`, ICH-266) con tutte le 60 chiavi, divise in schede per area. Scartato il
  pannello con le sole chiavi a valori fissi. **Catalogo:** l'utente tiene tutte le chiavi e
  valuterà quali togliere con la mod in uso; la proposta dell'agente (32 su 60, regola nelle Note di
  `spec/ui/spec.md`) è il punto di partenza.

## 2026-10-27 (con l'utente: ICH-193, ticket e strumenti)

- **Ticket di M2–M6:** bozza di 45 ticket in `spec/ticket-m2-m6.md`, corretta dopo la review. I
  ticket 1–33 sono pubblicati subito (ICH-235 … ICH-267), dopo una PR parziale che porta le spec su
  `master`, così M2 parte mentre si scrivono le spec degli strumenti; i ticket 34–45 vanno nel secondo
  giro. Scartato: un solo giro dopo le spec degli strumenti.
- **Issue delle spec senza `ready-for-agent`:** ICH-195, ICH-196, ICH-197, ICH-213 e ICH-233 restano
  in Todo come parent; il loop lavora solo sui ticket. Scartata: una regola in `LOOP.md` che salta le
  spec.
- **Strumenti:** quattro spec, una per sessione: benchmark per primi (M5 li usa prima del passaggio a
  `live`), poi tool MCP, comandi (`promote`, `reflect`, `dream` e mental model, mission), diagnostica
  con export e import. Scartata: una sola spec per tutti gli strumenti.

## Precedenti

- **Modello del retain gate (proposta, 2026-10-09):** `claude-haiku-5-5`, effort `low`, prompt di
  produzione `GATE_PROMPT` **in inglese** + addendum alla regola 3 sul lavoro non concluso (testo
  esatto in `spec/spec.md` §5.2). Con l'opzione B è un cambiamento di logica: dal 2026-10-23
  lo decide l'ADR 0014 dopo il benchmark di ICH-194 sulle 200 finestre di `jev2`. Il benchmark
  ha tenuto luna nel gate (2026-10-23).
- **Priorità dell'utente:** una memoria sbagliata costa più di una memoria persa. A parità di
  condizioni vince la variante più precisa.
- **Lingua:** prompt dei modelli in inglese; issue e spec Linear, documenti di lavoro e risposte
  all'utente in italiano. Dal 2026-10-21 le issue sono in italiano: la lingua la decide il progetto
  Linear (skill `linear`), e senza la label `lang:en` vale l'italiano.
- **Niente `claude -p` e niente processi nuovi** per le chiamate ai modelli Anthropic. Fino al
  2026-10-23 valeva anche «niente API key Anthropic, solo `$.model.complete`»; dal 2026-10-23 il
  filtro del recall usa la chiave API Anthropic con `$.http.fetch` dentro la mod (ADR 0014).
- **Progetto unico fuori da Trinity** (G2, 2026-10-10): il repo `ichelema/hindsight-mod` (percorsi
  in `CLAUDE.md`) contiene progettazione e codice della mod (`hindsight-mod/`). L'utente vuole progettarla e
  svilupparla come progetto a sé; più avanti deciderà se usarla dentro Trinity o dal
  marketplace. Il Python e il cutover in `hooks.json` restano PR su Trinity.
- **Benchmark (2026-11-14, spec ICH-466, ADR 0021):** nella mod tre benchmark come script Bun sul
  core, lanciati con `mise run bench` sulla VPS: `gate` (luna + Jev su `jev2`, soglia scelta con
  l'ADR 0015), `filtro` (Haiku via API sulle 18 domande gold registrate), `recall` (recall della
  mod sul server, in sola lettura). Il bench degli embedding resta in Trinity accanto al server;
  duplicati, confronto dei contenuti, Jev sui claim e costruzione dei dataset non passano. Un solo
  punto di test (core con `bun test`). Domande gold invariate (`q02` superata, segnalata). Nessuna
  soglia di superamento: il rapporto confronta con il riferimento (righe di ICH-194 ricalcolate) e
  decide l'utente; l'exit code segnala solo errori tecnici e dati mancanti.
- **Tool MCP (2026-11-14, spec ICH-467, ADR 0022 e 0023):** la mod registra i 16 tool del server come
  `mcp__hindsight-mod__*` e inoltra ogni chiamata all'endpoint MCP `/mcp/<bank>/` (sessione stateful, SSE),
  con il bank `retain_bank` risolto a ogni chiamata. Punti di test: core con `bun test`, mod con `claude plugin test`.
  Redazione (insieme stretto) di `retain`, `sync_retain` e `update_memory`. Permessi chiesti dalla mod con
  `$.tool.check` e `$.ui.ask`; al passaggio 12 regole `allow` (sola lettura, `retain`, `sync_retain`), chiedono
  `update_memory`, `invalidate_memory`, `delete_document`, `cancel_operation`. Passaggio a sessioni chiuse.
- **Comandi (2026-11-15, spec ICH-480, ADR 0024, 0025 e 0026):** cinque comandi senza prefisso, `/hindsight-reflect`,
  `/hindsight-promote`, `/hindsight-dream [apply]`, `/hindsight-mental-models`, `/hindsight-mission`, più sei tool della
  mod per promote e dream (`promote_move` chiede il permesso, gli altri cinque `allow` al passaggio). Punti di test: core
  con `bun test`, mod con `claude plugin test`. Mission e mental model sul bank del progetto corrente (`retain_bank`),
  con i testi della config effettiva; definizioni dei mental model solo in `hindsight-mod.json` (ADR 0024). Daily note
  di dream in `dream_daily_dir`, audit senza daily note se manca (ADR 0025). Cinque difetti del legacy corretti: move dal
  core rifiutato, verdetto legato a `content_hash`, liste fino all'ultima pagina, `seed-pages` su tutto l'albero, errori
  HTTP distinti (ADR 0026). Reflect e retain sincrono con `curl` via `$.process.run` (120 s), perché il reflect supera i
  30 s di `$.http.fetch`. Nessun flag: il passaggio toglie i command da Trinity.
- **2026-11-15, spec della diagnostica, di export e import (ICH-492, ADR 0027 e 0028):** tre comandi `/hindsight-check`,
  `/hindsight-export [bank]`, `/hindsight-import [archivio] [--bank <nome> | --merge <bank>]`. Punti di test: core con
  `bun test`, mod con `claude plugin test`. Diagnostica in sola lettura (niente documento `check-1234`, niente seed),
  prova di ogni chiave impostata con una chiamata minima vera, core e bank del progetto, sei controlli del legacy
  corretti (ADR 0027). Export e import con `transfer/export` e `transfer/import` del server: niente re-retain e niente
  LLM; export del bank del progetto; ripristino nel bank dell'archivio, mai in un bank esistente; unione solo con
  `--merge` e `skip`; la mod non cancella mai un bank (ADR 0028). Archivi scaricati e caricati con `curl` via
  `$.process.run` (il core pesa 29,4 MB), file di conferma `<archivio>.json` perché `$.fs` non ha rename né delete.
- **2026-11-15 (secondo giro di ticket):** ticket 58 in più, «Togliere da Trinity il Python condiviso e i benchmark del
  legacy», dopo i tre passaggi degli strumenti (ICH-520). Schede del pannello `/hindsight-impostazioni` per le chiavi degli strumenti:
  `mcp_tools_mode` in `Funzioni`; le 9 chiavi dei comandi con un campo in `/config` (`retain_mission` compresa, fuori
  da `Retain`) ed `export_dir` in una scheda nuova `Comandi e strumenti` (`spec/ui/spec.md` §13). Le issue con la riga
  `Interattivo: richiede l'utente, il loop non lo prende.` il loop non le prende (`LOOP.md` §4, `loop/prompt.md` §3).
- **2026-11-19 (memoria manuale dell'agente):** nelle sessioni interattive l'agente usa Hindsight a mano: `recall`
  all'inizio della sessione, di ogni issue e prima delle decisioni architetturali; `retain` subito dopo decisioni,
  scelte architetturali, cause radice, comportamenti provati dal vivo, vincoli e lavoro aperto, con tag
  `claude-code` e `repo:hindsight-mod`. Regole in `CLAUDE.md` («Memoria Hindsight» e passo 6 di «Fine della
  sessione», fino al 2026-11-22 passo 7 di «Come riscrivere» in `handoff.md`), riga in `PLAYBOOK.md` §1. Il loop resta solo con il recall (`LOOP.md` §1): l'utente lo ha confermato lo
  stesso giorno, il retain nel loop non serve.
- **2026-11-20 (ICH-544, ADR 0029):** la mod rifiuta `.` e `..` come nome di un bank e come id di una knowledge page.
  Un parser URL toglie quei segmenti, anche scritti `%2E` (prova con `new URL` di Bun), quindi nessuna codifica
  raggiunge il bank. Nella config (`core_bank`, `retain_bank`, `recall_banks`, `mental_model_inject_banks`,
  `mental_models_inject_ids`) il valore va tra le chiavi ignorate con motivo `invalid` e resta il valore sotto; uno
  slug `.` o `..` vale come uno slug vuoto, e con un nome di cartella `.` o `..` (radice non canonica) `auto` vale il
  core. Scartati: limite documentato, codifica `%2E`. Non provato: il parser di `$.http.fetch` e il comportamento del
  legacy con questi nomi.
- **2026-11-20 (ICH-564, spec knowledge page e failcheck §7):** un'operazione fallita nata prima della finestra del
  failcheck e ritentata dentro la finestra non si segnala. Vale il §7.3: il bank si ferma al primo record con
  `created_at` valido più vecchio del limite, prima del filtro su `updated_at` del §7.4. La spec si contraddiceva (frase
  «un retry recente tiene dentro un'operazione nata prima» e test «tenuto per `updated_at` recente con `created_at`
  vecchio», tolti). Scartato: leggere pagine oltre la finestra, fino a 1000 record per bank a ogni prompt.
  Il legacy fa la stessa cosa: provato il 2026-12-29 con ICH-500 (`doc/verifica-failcheck-ich500.md` §3).
- **2026-11-20 (ICH-565, ADR 0030):** `failcheck_page_limit` con parte intera oltre 100 non è valido: va nell'evento
  `config` con motivo `invalid` e resta il valore sotto (di solito 100). Il contratto OpenAPI 1.2.1 di `/operations`
  vuole `limit` tra 1 e 100 e un server conforme risponde `422`, che faceva fallire il controllo a ogni prompt. Sotto
  100 resta `max(1, parte intera)`. Scartati: inviare al massimo 100 senza dirlo nel log; nessun cambio.
- **2026-11-21 (ICH-241, spec fondamenta §9):** alla nascita una scheda dello stesso id con `seenAt` più vecchio di
  10 minuti vale come sessione morta (`claude --resume` dopo un crash riusa l'id): chiavi contate e cancellate,
  scheda nuova, `session_start`. Prima la mod la trattava come un reload e le domande del processo morto tornavano
  vive senza l'avviso di ADR 0007 (commento della review di ICH-240 su ICH-241). Costo accettato: dopo un reload con
  il primo evento oltre 10 minuti dopo, la sessione scarta le proprie domande. Scartata: una issue a parte.
- **2026-11-21 (branch delle issue):** ogni issue usa la regola standard dei command `/trinity:workflow:*`, anche
  nelle sessioni interattive: branch `<prefisso>/ICH-NNN-<modello>` (`bug` o `improvments`) e worktree
  `.claude/worktrees/<prefisso>+ICH-NNN-<modello>`. Prima le sessioni interattive usavano il `branchName` di Linear
  (`miboscol/ich-NNN-…`, regola in `handoff.md` dal 2026-10-21, `c3e25df`, senza motivo scritto): i command non
  trovavano il worktree con la regola `/<issue-id>-<model>`, e ai reviewer servivano branch, PR e SHA a mano. Con la
  regola standard il collegamento automatico branch → issue di Linear non scatta: lo stato In Progress lo mette
  `/trinity:workflow:2_work-issue`, il resto `Fixes ICH-NNN` nella PR. Eccezione: ICH-241 (PR #24) resta sul branch
  `miboscol/ich-241-…`, perché rinominare il branch di una PR aperta la chiude.
- **2026-11-21 (ICH-543, spec fondamenta §2 e §9):** `session.end` scrive subito il buffer del log fuori dalla coda
  dei gestori e aspetta la coda al massimo 0,5 s; la chiusura resta in coda. Costo accettato: a `/exit` con un gestore
  fermo oltre 0,5 s manca `session_end` e la scheda la toglie la ricerca delle sessioni morte dopo circa 10 minuti,
  contata come sessione morta. Scartata la chiusura subito fuori dalla coda (consigliata dal reasoner GPT): 40–60 righe
  di protezioni in nascita dello stato, battito e log, e gare nuove a ogni attesa futura dei gestori.
- **2026-11-21 (ICH-571, spec fondamenta §9, opzione A):** `session.end` ha una scadenza condivisa a 1 s dall'inizio
  dell'evento per l'attesa della coda, l'attesa delle scritture in volo e le `delete`; dopo la scadenza la mod non
  avvia altre `delete`, le chiavi rimaste tengono la scheda e le toglie la ricerca delle sessioni morte. Anche la
  chiusura partita dopo la fine di `session.end` (dietro un gestore fermo, dopo `/clear`) non cancella niente.
  Scartata l'opzione B, la chiusura tardiva senza scadenza: con 200 chiavi a 4 MiB ferma per circa 4 s gli eventi
  della sessione nuova, e non è provato che Claude Code accetti i `$` dopo la fine di `session.end`.
- **2026-11-22 (ICH-573, spec fondamenta §9 e §10):** l'inizio di una sessione senza scheda viene da
  `$.session.usage().startedAt`. Dopo `claude --resume` il file del log è quello del primo inizio della sessione, come
  dice Claude Code: le righe nuove vanno nel file vecchio della stessa sessione, un file per sessione. Scartata la data
  di oggi solo per `--resume`, che chiede un caso speciale nel codice. Costo accettato: chi cerca i log di un giorno
  per data non trova le righe di una sessione ripresa, le trova per id.
- **2026-11-22 (ICH-587, spec fondamenta §9):** alla nascita, con lo store letto e senza una scheda della sessione, la
  mod legge l'ultimo file del log e non scrive `session_start` solo se, dal fondo, trova un rifiuto della scrittura
  della scheda (`store_error` `set` su `s:<id>:meta`) prima di un `session_start` o di un `session_end`: è il reload di
  una sessione con la scheda mai scritta. Senza una lettura riuscita dello store (sessione senza interfaccia, lettura
  rifiutata) `session_start` come prima: in `claude -p` nessuna lettura in più, e una scheda morta che la mod non legge
  non passa per una sessione aperta. Scartata la lettura del log ogni volta che la mod non conosce la scheda: toglie
  `session_start` a un `claude -p --resume` dopo un crash. Costo accettato: il reload senza interfaccia (ICH-572) e il
  reload con lo store illeggibile tengono un secondo `session_start`. Dopo la review della PR #31 (stesso giorno)
  l'utente ha ristretto la regola: la prima versione saltava `session_start` con qualunque ultimo evento diverso da
  `session_end`, e lo toglieva a `claude --resume` dopo un reload seguito da `/exit` senza eventi e dopo un crash con
  la scheda tolta dalla ricerca di un'altra sessione. Scartati la riga di chiusura scritta dalla ricerca nel log della
  sessione morta (rompe «due sessioni non scrivono mai lo stesso file», decisione D2) e i due casi accettati come limiti.
- **2026-11-22 (ruoli di `handoff.md`, `memory/` e `CLAUDE.md`):** `handoff.md` serve solo al passaggio di consegne: dice
  alla sessione dopo cosa fare (prossimo passo, domande per l'utente), senza storia né elenco del lavoro fatto. Le memorie
  durevoli e le cose importanti vanno in `memory/`; l'indice `memory/MEMORY.md` ha solo rimandi brevi ai file. Le regole
  di comportamento vanno in `CLAUDE.md`, che resta semplice: workflow, struttura delle cartelle, ripresa del lavoro,
  consultazione di `memory/` e uso di Hindsight. Le regole per riscrivere `handoff.md` passano dal fondo di `handoff.md`
  a `CLAUDE.md` («Fine della sessione»), e `loop/prompt.md` §7 rimanda lì. Motivo: per l'utente l'handoff era «molto
  incasinato»; conteneva stato tecnico della mod, storia delle sessioni e insidie (93 righe).
- **2026-11-22 (legacy congelato):** i commit Trinity `aaf567f`, `49a718e`, `802b792`, `1dd02b8` e `52b1326`, venuti
  dopo il tag `legacy-baseline` su `hooks/hindsight/` (tunnel, cache dello slug, mental model e mission sul bank del
  progetto), sono cambi attesi, come `75c67ef`. Il tag non si sposta; `loop/prompt.md` §4 elenca i commit attesi e il
  loop segnala solo un commit nuovo. Motivo: sono correzioni dell'utente, e da M2 la clean room vieta comunque di
  leggere il legacy.
- **2026-11-23 (ICH-244, spec knowledge page e failcheck §10):** con `failcheck_mode` `live`, se la lettura delle
  chiavi `fc:seen:` rifiuta, la mod salta quel prompt: nessun avviso nella fascia, nessuna scrittura nello store,
  `outcome` `delivery_failed` e `store_error` `keys` nel log. Le anomalie restano sul server e compaiono al primo prompt
  con lo store leggibile. Scartato: trattare tutte le anomalie come nuove, che le ripeterebbe a ogni prompt e le
  accumulerebbe nella fascia finché lo store non risponde. La spec copriva solo `set` e `delete` rifiutati.
- **2026-11-23 (ICH-244, review, spec §8 e nota dell'ADR 0008):** la riga di hindsight-mod va in fondo alla fascia
  (gestore di `AbovePromptList`), sotto blast-radius e le altre mod, che restano nel loro ordine: un avviso alto scorre
  senza nascondere i tasti `1` e `2` di blast-radius. Scartati: un avviso accorciato con «altre N anomalie» (cambia il
  testo di oggi, ADR) e lasciare il rischio.
- **2026-11-23 (ICH-244, review, spec §8):** tetto del disegno della fascia: oltre 20.000 caratteri di testo degli
  avvisi aperti la fascia mostra le righe che entrano e poi `… altre <N> righe`, con «Chiudi» sempre presente. Motivo:
  Claude Code non disegna una fascia oltre 100.000 caratteri serializzati, e con circa 480 anomalie l'avviso perdeva
  «Chiudi» fino a fine sessione. Il testo nello store resta intero. Scartato: lasciare il caso raro.
- **2026-11-23 (ICH-244, review, spec §10):** il passo 5 (pulizia delle chiavi `fc:seen:` scadute) gira a ogni
  controllo `live` con lo store leggibile, anche senza avviso; un rifiuto senza avviso dà `state_failed` passo 5 e si
  ritenta al prompt dopo. Motivo: le chiavi devono vivere una finestra (§10, «Crescita»), anche nelle settimane senza
  anomalie. Scartato: pulizia solo dopo un avviso nuovo.
- **2026-11-23 (ICH-244, review, spec §10):** la pulizia delle chiavi `fc:seen:` usa il limite
  `adesso − max(failcheck_window_hours, 24)` ore: le chiavi sono comuni a tutti i progetti, e un progetto con una
  finestra corta cancellava chiavi che servivano a quelli con il default (ripetizioni, mai perdite). Limite noto: una
  finestra oltre 24 h in un altro progetto. Scartato: lasciare il limite nella spec senza cambiare il codice.
- **2026-11-23 (ICH-245, spec §9 e §10):** anche i marker locali (`fc:local:` e i `ts` di `fc:rr:`) si cancellano solo
  oltre `adesso − max(failcheck_window_hours, 24)` ore, come `fc:seen:`; l'avviso, il conteggio del reranker e la
  pausa di `fc:rr-notified` usano la finestra del progetto. Motivo: i marker sono comuni a tutti i progetti, e un
  progetto con la finestra corta cancellava un retain non arrivato prima che un progetto con il default lo mostrasse
  (anomalia persa). Scartato: la lettura alla lettera della spec, con la finestra di ogni progetto.
- **2026-11-23 (ICH-555, ADR 0029 estesa):** un nome `.` o `..` da qualunque fonte (argomenti dei comandi, modello,
  `GET /banks`) si ferma nel client: se l'ultimo segmento dell'URL del bank o un parametro di percorso vale `.` o `..`,
  `callHindsight` non chiama `fetch` e restituisce `kind: 'invalid'` («nome non valido»). Motivo: il parser URL toglie
  quei segmenti e la richiesta arriva a un altro indirizzo, anche con `PUT`/`DELETE`/`PATCH` su `/banks/{bank_id}`.
  Scartati: un controllo in ogni fonte (una fonte nuova può dimenticarlo); solo il limite scritto nelle spec.
- **2026-11-24 (ICH-246, fondamenta §3):** `/config` non svuota un campo numerico già impostato (provato dal vivo), quindi
  le soglie «numero o vuoto» del recall hanno un campo stringa nel manifest, con la stringa vuota per «nessuna soglia»
  (`floor` in `config.ts`). La stessa regola vale nel file del progetto: testo vuoto → nessuna soglia, testo numerico o
  numero → soglia, altro testo → `invalid`; `null` lascia il valore sotto. Motivo: una regola sola, e dal file si può
  spegnere una soglia. Scartato: la stringa solo in `/config`, con il file che non può spegnere una soglia accesa.
  Oggi vale per `recall_min_semantic`, `recall_min_keyword`, `recall_min_reranker`, `recall_min_final`; ICH-248 la
  estende a `recall_max_results_multibank` e `recall_min_rerank_score` quando porta i loro campi.
- **2026-11-24 (ICH-247, spec recall §11, §12, §15):** il core `recall()` ha già il ramo `live` completo: dopo la
  scelta chiede a `RecallConsentPort` (`yes`, `no`, `timeout`, `no_ui`), decide le memorie del blocco e scrive
  `recall_consent`. Fino a ICH-249 `hooks/register.ts` passa al core `recall_mode: shadow` anche con `live`, e
  l'adapter della porta su `$` risponde sempre `no_ui`: a runtime nessuna domanda. Motivo: i test provano le risposte
  della porta sul percorso vero, e ICH-249 toglie solo la forzatura e collega il pannello. Scartato: una funzione di
  scelta a parte, che `recall()` non chiama fino a ICH-249 (codice che a runtime nessuno usa).
- **2026-11-28 (ICH-248, spec recall §7, §8, §15):** l'utente ha approvato con il piano quattro letture dove la spec
  non definisce i termini. `per_bank_counts`: per ogni bank i risultati della sua lista dopo il taglio a
  `recall_per_bank_candidates`, prima dei doppioni, 0 per un bank in errore. «Bank con risultati» della sola fonte: la
  stessa lista non vuota. `min_score_filtered`: candidati scartati dalla soglia e dagli indici fuori intervallo, prima
  del taglio a `max_n`. Reranker degradato: il core chiama una porta di `RecallPorts` e non lo store, così l'hook
  potrà registrare un errore dello store; fino a ICH-249 la porta non fa niente. Motivo: il legacy non si legge (clean
  room) e le registrazioni golden non hanno questi campi; le letture seguono l'ordine dei passi del §7.
- **2026-11-28 (ICH-248, ADR 0018 estesa, spec recall §7):** un `index` ripetuto nella risposta di Voyage si salta:
  vale la prima voce dopo l'ordinamento, col punteggio più alto, e le altre memorie restano. Motivo: la mod tratta già
  così un `index` fuori intervallo, e le memorie buone non si perdono. Scartati: il rerank fallito per tutta la risposta
  e il doppione lasciato entrare. Nella stessa review: con `merge` `none` e la soglia attiva l'evento `recall` ha
  `min_score` (§15).
- **2026-11-28 (ICH-249, spec recall §12):** con `isPlaced` falso la domanda del recall vale `no_ui` e la mod chiude
  subito il pannello `hindsight-recall`, come dopo `yes`, `no` e `timeout`. Motivo: il pannello non collocato resta
  aperto senza disegno, e Claude Code lo mostrerebbe più tardi (terminale più largo, superficie nuova) vuoto o con una
  domanda scaduta. Scartata la lettura letterale del §12, che chiudeva solo dopo le tre risposte.
- **2026-11-28 (config dei progetti, spec comandi §14):** i `hindsight.config.json` dei progetti diversi da Trinity e
  da questo repo diventano `hindsight-mod.json` con un passo del ticket del passaggio, su ogni macchina. La mod non
  legge il vecchio file (ADR 0005 invariata). Motivo: l'ADR 0005 contava zero progetti con il file (solo la VPS, il
  2026-10-23), ma sulla macchina Linux locale ce ne sono quattro con mission e knowledge page. Scartati: il ripiego sul
  vecchio file nella mod (nuova ADR, legacy e mod sullo stesso file) e un ticket separato.
- **2026-11-28 (ICH-598, ADR 0031):** l'utente ha accettato l'ADR 0031 con il prompt del gate intatto: la mod non
  calcola gli esiti dei comandi Bash e non legge i risultati dei tool, il contenuto non ha la sezione
  `## Command outcomes`, `GATE_PROMPT` resta uguale al legacy col paragrafo sulla sezione («may open»). Via il §5
  della spec del retain, l'insieme largo (`hasOutcomeSecret`, W6–W11) dalla fondamenta e dal codice, ICH-251
  annullata. Motivo: il benchmark sulla VPS (`doc/benchmark-esiti.md`) dà con luna + Jev 0,49 31 memorie corrette e
  10 falsi retain con gli esiti e senza; l'output dei comandi è testo non fidato ed effimero che resta in memoria.
  Scartati: lasciare gli esiti (stessi numeri, tutto il porting del §5); metterli sotto `retain_tool_calls`; togliere
  anche il paragrafo del prompt (34 e 13 a 0,49, gate più permissivo anche senza esiti, servirebbe una nuova soglia
  di Jev).
- **2026-11-29 (ICH-252, ADR 0032):** l'utente ha scelto `retain_window_max_chars` valido solo come intero maggiore o
  uguale a 30; da 1 a 29 il valore è `invalid` e resta quello sotto. Motivo: l'intestazione del contenuto ha 30 code
  point, quindi sotto 30 il contenuto supera il budget senza dialogo (finding della review di ICH-252); da 30 in su il
  tetto vale sempre. Scartati: la regola del legacy (intero > 0) e un taglio in più nel core.
- **2026-11-30 (ICH-253, spec retain §7):** l'utente ha approvato con il piano tre letture dove la issue e la spec non
  dicono niente. Un fatto aggiunto dal completamento ha il `document_id` del fatto stesso se è una stringa, altrimenti
  `null`, e il bank del documento. Candidati con lo stesso `document_id` da bank diversi formano un solo gruppo, con la
  GET sul bank del primo. Un orologio che rifiuta vale come scadenza passata: nessuna GET, documenti com'erano. Motivo:
  i vettori `completamento_documenti` e `fatto_senza_text` danno `null` ai fatti aggiunti, e `clearSession` tratta
  già così un orologio che rifiuta. Commento su ICH-253.
- **2026-11-30 (ICH-254, spec retain §8 e §16):** l'utente ha approvato con il piano cinque letture dove la issue e la
  spec non dicono niente. A1: i testi dei candidati vanno a OpenAI come li dà Hindsight, senza un'altra redazione
  (l'ADR 0013 redige il dialogo, cioè finestra e query dei candidati). A2: una busta della risposta fuori forma
  (`choices` vuoto, `content` non stringa, `content` JSON non oggetto) dà l'errore `json`, come il filtro del recall.
  A3: in `retain_gate` `latency_ms` è il tempo della richiesta a OpenAI, `null` con `missing_key`; dopo un errore
  `skip`, `gate_error`, preview vuota e `duplicates` 0. A4: con la chiave vuota i candidati si chiedono lo stesso
  (ordine §7 → §8). A5: un errore imprevisto nel lavoro staccato si perde in silenzio fino a ICH-255 (`retain_error`
  con `where`). Commento su ICH-254.
- **2026-11-30 (ADR 0033, spec tool MCP §5):** l'utente ha scelto di ridurre la risposta di `recall` a `id`,
  `fact_type`, `date` e `text` per risultato, prima nello shim di Trinity (commit `e7d3a1a`,
  `hooks/hindsight/mcp/hindsight-mcp-filter.mjs`) e poi nella mod, per non perdere il risparmio al passaggio. Motivo:
  nelle recall della sessione di notcursesruby del lotto ICH-611 i metadati erano il 57–67% della risposta, e il
  modello non li usa. Eccezione all'ADR 0004 per lo shim prima del passaggio. Scartati: `max_tokens` più basso (taglia
  fatti citati nel piano di ICH-611) e `document_id` nel formato ridotto (i metadati si leggono con `get_memory`).
  Dal 2026-12-29 (decisione dell'utente, server 1.4.1) si toglie anche `contexts`, che il server manda dalla 1.3.2 in
  ogni risposta: nello shim con il commit `c6a1c4b` di Trinity, nella mod con ICH-511. Dal 2026-12-30 (decisione
  dell'utente) un `recall` senza `max_tokens` parte con `max_tokens: 2500` al posto del default 4096 del server, e un
  valore indicato dal modello resta com'è: nello shim con il commit `013a19e` di Trinity, nella mod con ICH-511 (spec tool
  MCP §4). Scartata in Trinity la preferenza per le observation sul server: toglieva fatti fra i più pertinenti.
- **2026-12-01 (ICH-255, Jev ed errori del gate):** l'utente ha approvato il piano con i casi che la issue e `spec/retain`
  §9, §14 e §16 non scrivono. 1: errori di Jev con i tipi del §8 al posto delle eccezioni Python: corpo non JSON o non
  oggetto → `jev: json`, `answers` non oggetto → `jev: format: answers`, prima chiave non valida nell'ordine di
  `JEV_QUESTIONS` → `jev: format: <chiave>`, poi `jev: http <stato>`, `jev: timeout`, `jev: network`. 2: in `shadow` il
  contatore riceve le stesse scritture di `live`, anche `gateErrorNotified`, e `notified` dice cosa farebbe `live`, senza
  righe. 3: `notified` è vero solo nell'errore che mostra l'avviso. 4: con N = 1 un errore scrive lo stesso la chiave del
  contatore, per l'avviso una volta per sessione. 5: `decision` di `retain_gate` vale `error` o `skip`, `null` con
  `retain` e `uncertain` fino a ICH-256. 6: `where` nuovi: `gate`, `counter`, `notice`. 7: Jev non chiamato o senza
  chiave → `jev_score` `null`, `jev_probs` `{}`, `jev_latency_ms` `null`. Commento su ICH-255.
- **2026-12-01 (ICH-256, spec retain §1, §3, §10, §11, §16):** l'utente ha approvato il piano dopo la review di due
  agenti (Claude e GPT), con due scelte prese nel dialogo dove i revisori non erano d'accordo. **Shadow con `save`:** la
  mod scrive anche l'evento `retain` della memoria che `live` salverebbe, senza POST, senza `git` e senza
  `retain_result` (come lo shadow del recall, che scrive cosa inietterebbe). Scartato: solo `retain_gate` con
  `decision: save`, che non ha bank, context, tag e `doc_id`. **POST a sessione chiusa:** se `/clear` o `session.end`
  arrivano con il lavoro staccato in volo, la POST parte lo stesso, come col legacy; gli eventi non vanno nel log chiuso,
  il marker `fc:local:` di una POST fallita si scrive lo stesso (è globale). Scartato: controllare la sessione prima
  della POST, che perde la memoria. Letture approvate con il piano: `metadata.cwd` da `$.session.cwd()` (nuovo
  `SessionPort.cwd()`, `git()` in `SessionPort` come chiede la issue); i due comandi `git` falliscono uno alla volta;
  `retain_error` della POST con `where: post` e `doc_id`; orologio che rifiuta al `timestamp` → `retain_error` senza POST
  né marker; marker rifiutato dallo store → `store_error` (porta `notArrived`, come `degraded` del recall);
  `content_chars` = code point del `content` mandato, `n_turns` = turni della finestra; 2xx con corpo non JSON =
  salvata; slug nascosto da `bankEvent` anche nel tag e in `response`; il core legge `available()` (precedente
  ICH-247): falso → `no_ui`, vero → `decision: ask` senza domanda fino a ICH-257. POST con `callHindsight`, non con
  `fetchWithin` (corpo tipizzato dal contratto). Commento su ICH-256.
- **2026-12-01 (prova dal vivo di ICH-256, server vero):** l'utente ha scelto di provare il retain `live` contro il
  server vero della VPS, con il bank di prova `hsmod-prova-ich256`, **solo per quella prova**. `avvia.sh` rifiuta
  sempre 8888 e resta com'è: la mod passa da un proxy temporaneo che inoltra solo le richieste sul bank di prova (403
  sugli altri). Recall e failcheck spenti nella parte sul server vero; il bank di prova si cancella a fine prova con
  la conferma dell'utente (fatto). Scartati: solo un server finto (non prova cosa accetta e salva il server vero);
  rimandare la prova. Un'altra prova contro il server vero chiede di nuovo il consenso dell'utente.
- **2026-12-01 (ICH-257, domande di salvataggio, spec retain §12, §16):** l'utente ha approvato il piano con i casi che
  la issue e la spec non scrivono. 1: `proposal_error` vale `missing_key` con la chiave vuota (nessuna richiesta),
  `empty` con la proposta vuota dopo la compressione degli spazi, altrimenti i tipi del gate (`timeout`, `network`,
  `http <stato>`, `json`, `format: <campo>`). 2: `retain_skip` `no_pending` porta anche `error`; un orologio che
  rifiuta dà lo stesso `no_pending`. 3: `preview` di `retain_question` ai primi 300 code point. 4: in `openQuestions`
  una forma non valida dà `retain_error` `where: questions` con l'id e `format: <primo campo sbagliato>`, poi la
  cancellazione; `keys`, `get` o `delete` rifiutate danno un altro `retain_error`, e una chiave che non si legge resta.
  5: per ora solo `kind: save` (il ritiro con ICH-259). 6: `bank` e `bankUrl` veri nella domanda, come la POST. 7: la
  domanda si scrive con lo stato di sessione, quindi dopo `/clear`, `session.end` o un reload con il gate in volo salta
  con `no_pending`, senza domande orfane (la spec ammetteva l'orfana cancellata dalla fondamenta). 8: in `shadow` con
  `ask` solo `retain_gate` con `decision: ask`. Commento su ICH-257.
- **2026-12-01 (punti in attesa di `handoff.md`, quattro decisioni dell'utente):**
  1. **Clean room, blocco automatico.** Un hook `PreToolUse` del repo (`.claude/hooks/clean-room.sh`) ferma `Read`,
     `Grep`, `Glob`, `LSP` e `Bash` quando la chiamata nomina la cartella `hooks/hindsight` di Trinity, anche dai
     subagenti. La frase nei prompt di reviewer e implementer resta. Scartati: solo altri `deny` per `Grep` e `Glob`
     (i comandi di shell restano liberi); solo la frase nei prompt (un subagente l'ha ignorata il 2026-11-24).
  2. **Contratto e tipi alla 1.3.0 subito, senza issue.** L'utente ha chiesto di riallineare nella stessa sessione
     invece di aprire una issue. Il limite 100 di `failcheck_page_limit` resta (ADR 0030, nota del 2026-12-01), anche
     se il server 1.3.0 riduce a 100 invece di rispondere `422`.
  3. **Tool MCP: 18 tool.** `search_pages` e `get_page`, nuovi nella 1.3.0 e in sola lettura, seguono le regole degli
     altri tool in sola lettura: al passaggio 14 regole `allow`, 4 tool con domanda (`spec/tool-mcp/spec.md`,
     aggiornamento in coda all'ADR 0023). Scartati: una issue a sé che blocca ICH-511; restare a 16 tool (dopo il
     passaggio Claude perde i due tool delle pagine).
  4. **Catalogo delle chiavi (D4 del 2026-10-27): promemoria su Linear.** ICH-631 in M5 — Verification, senza label
     per gli agenti, al posto del punto in `handoff.md`. La decisione su quali chiavi togliere resta dell'utente, con
     la mod in uso.
- **2026-12-01 (ICH-258, risposte alle domande di salvataggio, spec retain §12, §13, §14, §16):** l'utente ha approvato
  il piano con i casi che la issue e la spec non scrivono. 1: chiave assente → nessun evento e nessuna riga. 2: store
  che rifiuta la lettura o la cancellazione, stato di sessione assente o sessione già chiusa → nessuna POST, la domanda
  resta, `retain_error` `where: questions` con id ed errore (come la decisione 4 di ICH-257). 3: forma non valida →
  la domanda resta cancellata, `retain_error` con `format: <campo>`. 4: `retain_consent` ha sempre i nove campi, `null`
  dove non si applicano. 5: `wait_ms` = millisecondi da `createdAt` alla risposta, `null` se l'orologio rifiuta. 6:
  `changed()` anche subito dopo che la domanda è tolta, prima della POST (spec della UI §9). 7: ripristino rifiutato
  dopo una POST fallita → `restored: false`, riga senza la seconda frase, un `retain_error`; la memoria si perde, senza
  marker. 8: una porta che lancia durante la POST vale come POST fallita. 9: **slug con credenziali:** la domanda
  ricorda in `slugHidden` (campo nuovo e facoltativo della forma) che `bankEvent` nasconde lo slug; `retain_consent`
  mostra il segnaposto al posto dello slug nel context, per ogni origine; POST, store e riga tengono il testo vero.
  Perché: alla risposta l'identità del remote non c'è più. Scartato: segnaposto sempre nella riga di ripiego, che
  lascia passare lo slug in un context scritto dalla persona. 10: l'evento porta il `retain_mode` del momento della
  risposta, anche `shadow` o `off`; POST e riga ci sono lo stesso. 11: preview intera nella riga «memoria salvata».
  Commento su ICH-258. **Dopo la review (stesso giorno, l'utente ha scelto di correggere i 4 finding):** una risposta
  arrivata mentre la chiave della domanda ha un'operazione in corso (un'altra risposta, o il ripristino dopo una POST
  fallita) non fa niente, e un Sì dopo il ripristino riprova; `wait_ms` si ferma all'arrivo della risposta, senza
  l'attesa dello store, e vale `null` anche se l'orologio lancia; lo slug nascosto si toglie dal log anche nella forma
  codificata dell'URL del bank. **2026-12-02, seconda e terza review:** l'utente ha rinviato a ICH-633 (ADR) il context
  del gate o della proposta mandato alla POST senza `redact`, e a ICH-260 il consumo di una domanda da due stati della
  stessa sessione dopo un reload. Ha approvato di allargare la spec §16: lo slug nascosto si toglie dal `context` di
  `retain` e di `retain_question` per ogni origine, non solo dalla riga di ripiego.
- **2026-12-02 (ICH-259, ritiro delle memorie smentite, spec retain §10, §12, §13, §14, §16):** l'utente ha approvato
  il piano con i casi che la issue e la spec non scrivono. 1: **ordine della fila** a parità di `createdAt`: prima il
  salvataggio, poi il ritiro, poi l'id. Perché: l'id è casuale, quindi con lo stesso orario il ritiro poteva finire
  davanti al salvataggio dello stesso turno. Scartato: spostare di 1 ms l'orario della domanda di ritiro (orario
  finto). 2: dopo una POST diretta fallita nessun evento sul ritiro, nemmeno `invalidate_skip`; vale come POST fallita
  anche l'orologio che rifiuta prima della POST; `retain_gate` porta comunque `invalidate`, perché esce prima. 3: il
  ritiro si chiede anche quando il salvataggio salta per `consent_drop`, `no_ui` o `no_pending`; dopo un errore del gate
  o di Jev no. 4: le memorie stanno nell'ordine della lista `contradicted` del gate. 5: PATCH riuscita con uno stato
  2xx, anche con corpo non JSON; errori nella forma della mod (`timeout`, `network`, `http <stato>`, `invalid`), quindi
  `seconda_fallita` dà `http 500`; una porta che lancia vale come PATCH fallita. 6: dopo un ritiro parziale esce solo
  la riga «NON riuscito» del §14, senza le righe «memoria ritirata» e senza il comando di ripristino per le memorie già
  ritirate. 7: `invalidate_consent` ha sempre i sette campi, con `null`; `ids` sono gli id ritirati da quella risposta
  (lista vuota con No). 8: domanda che non torna nello store → `restored: false`, riga senza l'ultima frase, un
  `retain_error`; chiave assente, lettura rifiutata e forma non valida come per il salvataggio. 9: una domanda di
  ritiro con `memories` vuota o con un `id` vuoto non è valida (`format: memories`, `format: memories.id`, …). 10:
  `invalidate_skip` `no_pending` porta `error`; orologio che rifiuta o stato assente danno `no_pending`. 11: in
  `shadow` `keep` e `no_ui` danno `invalidate_skip`, con `ask` esce solo `retain_gate`. 12: con lo slug nascosto da
  `bankEvent`, `reason` di `invalidate_question` ha il segnaposto; store, PATCH e righe hanno il testo vero. Nessuna
  ADR nuova (ADR 0006, 0007, 0011). Commento su ICH-259. **Dopo la review (stesso giorno, l'utente ha scelto di
  correggere i 5 finding):** la domanda di ritiro prende il `createdAt` della domanda di salvataggio dello stesso
  turno (completa la decisione 1: l'ordine regge anche con un orologio che arretra, senza orari finti); per il ritiro
  una porta `available()` che rifiuta o lancia vale `no_ui` e non ferma un salvataggio diretto; un orologio che lancia
  in modo sincrono alla creazione di una domanda dà `no_pending`; `reason` di `invalidate_question` si redige intero
  prima del taglio a 300 code point; la riga «memoria ritirata» usa il `clip` del §5 con l'ellissi. **PR #51 unita
  con la seconda review aperta (stesso giorno):** l'utente ha unito la PR senza sapere dei 3 finding della review
  mirata e ha scelto il revert del merge su `master`, come per ICH-255 (scartato: lasciare il merge e aprire una PR con
  i soli fix). Fix della seconda review: con lo slug nascosto il motivo di `invalidate_question` va nel log solo se i
  due ordini di redazione concordano, altrimenti il solo segnaposto; una porta `available()` che rifiuta o lancia vale
  `no_ui` anche per la domanda di salvataggio (prima dava `retain_error` `where: gate`).
- **2026-12-03 (ICH-260, pannello `hindsight-domande`, spec UI §3, §4, §5, §9):** l'utente ha approvato il piano con
  quattro decisioni. **A1, risposta durante un reload:** lo stato vecchio, sigillato, rifiuta le risposte nuove; lo
  stato nuovo aspetta le operazioni che il vecchio aveva già accettato (`sealed`) prima di rispondere. Limite
  accettato: se Claude Code ricarica il modulo da zero la mod nuova non vede quelle operazioni, e due pressioni sulla
  stessa domanda a cavallo del reload danno due richieste con lo stesso `document_id` (`$.store` non ha una
  cancellazione condizionale, ADR 0011). **A2, Sì durante la scrittura che crea la domanda:** nessuna modifica alla
  logica delle domande; la domanda resta nel pannello e la persona preme di nuovo. Scartato l'evento di debug per la
  risposta ignorata: una riga a ogni doppio clic, contro la decisione di ICH-258. **A3:** la mod chiude il pannello a
  `session.end`, quindi anche a `/clear`, perché le domande si scartano e il pannello resterebbe vuoto (ADR 0008).
  **A4:** il context nel pannello sta su una riga, con gli a capo interni cambiati in spazi solo sullo schermo.
  Scelte tecniche del piano: la mod apre il pannello solo per una domanda nuova o rimessa e dal comando, senza
  `$.ui.panes()` e senza gestore di `ui.close`; il comando si registra al primo `session.start` o `prompt.submit`.
  Nessuna ADR nuova (ADR 0006, 0007, 0008). Commento su ICH-260. **PR #53 unita dopo il passo 2 (stesso giorno):**
  l'utente ha unito la PR prima di semplificazione, prova dal vivo e review indipendente e, alla domanda, ha scelto il
  revert del merge su `master` (`64abc1a`) e una PR nuova (#54), come per ICH-255 e ICH-259. Scartati: tenere il merge
  e chiudere la issue; tenere il merge e fare la review dopo, con i finding in issue nuove. **Dopo la review (stesso
  giorno, 13 finding, l'utente ha scelto di correggerli tutti):** un disegno vale una sola pressione per domanda,
  anche dopo una richiesta fallita che rimette la domanda (#4, riprodotto: 2 POST); la domanda rimessa riapre il
  pannello anche con le riletture in ritardo (#1); il nuovo disegno non aspetta la coda di apertura e chiusura (#10);
  `session.end` della sessione vecchia lascia il pannello alla sessione nuova (#3); la risposta del comando è solo per
  la persona, con `isTextDisplayOnly` (#8); la riga di aiuto del pannello del recall è attenuata (#9). **La premessa
  di A1 era superata (#5):** i tipi 2.1.335 di `$.store` hanno lettura con versione e `set` e `delete` con
  `ifVersion`. A1 resta com'è; usare la cancellazione condizionale per togliere il limite tra due caricamenti del
  modulo chiede di rivedere l'ADR 0011 e una prova dal vivo: decisione ancora da prendere. **Dopo la review mirata
  (stesso giorno, 6 finding sullo SHA `ba2e4dc`, l'utente ha scelto di nuovo di correggerli tutti):** una risposta già
  presa prima di un reload va fino in fondo nella sessione aperta con lo stesso id, con domanda rimessa, riga ed evento
  (#1, estende A1; dopo `/clear` o `session.end` resta il limite del retain §13); il bottone vale solo per il contenuto
  che il disegno ha letto, e la domanda rimessa conta come un tentativo (#2); la chiusura di `session.end` sta nella
  coda delle aperture (#3); una lettura dello store rifiutata non vale come fila vuota, quindi niente chiusura del
  pannello e niente «nessuna domanda aperta.» dal comando, che scrive `ui_error` e lascia passare l'evento (#4).
  **Scelta di Claude Code dentro i fix, confermata dall'utente il 2026-12-05:** per #5 l'eccezione scritta nella spec §15
  (la prima pressione dopo un reload, se l'apertura della sessione rifiuta, non lascia `ui_error`), come per il #6
  della prima review; la terza review l'ha giudicata giusta nel merito. Nessuna ADR: nessuno di questi punti cambia
  la logica presa dal legacy. **Terza review (stesso giorno, su Opus perché la quota di GPT era finita; APPROVABILE
  CON RISERVE, 2 finding LOW, l'utente ha scelto di correggerli):** `/hindsight-domande` con una lettura dello store
  rifiutata risponde `domande non lette: riprova.`, solo per la persona (**decisione dell'utente**; scartati
  `lettura delle domande non riuscita: riprova.` e il solo `next(e)`, che mostra il messaggio di Claude Code per un
  comando senza risposta); l'esito di una risposta non riapre una sessione chiusa né quella di un'altra conversazione.
- **2026-12-04 (ICH-261, campo del context nel pannello, spec UI §2, §5, §6, §15):** prima del piano l'utente ha
  deciso con `AskUserQuestion` che **Sì con il campo non cambiato** salva come senza campo (fascia, mobile): niente
  `context` ad `answerQuestion`, quindi la POST usa il context intero della domanda con la sua etichetta. Il campo è
  «non cambiato» senza bozza o con la bozza che, su una riga, è il context della domanda su una riga. Motivo: la
  lettera della §6 (sempre il testo del campo su una riga) contraddiceva A4 di ICH-260, e un context su più righe non
  toccato sarebbe arrivato su una riga marcato `indicato da te`. Scartata «sempre il testo del campo». Un context con
  un segreto resta come su mobile e nella fascia: lo decide ICH-633. Assunzioni approvate con il piano (commento su
  ICH-261): il campo mostra il context su una riga (A4 esteso al campo); la bozza si perde quando la risposta prende la
  domanda, non con una pressione che non fa niente; un `{ deny }` di `$.ui.focus` non fa niente e un rifiuto dà
  `ui_error` `where: focus`; su mobile resta il testo anche se i tipi 2.1.335 hanno `Input` nella sua tabella. Nessuna
  ADR: la UI non ha righe del legacy (spec §16). **Review (stesso giorno, su Opus perché `litellm-bridge:reviewer` non
  era disponibile; APPROVABILE CON RISERVE, 1 MEDIUM e 2 LOW; l'utente ha scelto di correggerli tutti):** #2, gli
  spazi ai bordi non rendono cambiato il campo, perché li toglie anche il retain; prima un context su più righe con
  uno spazio finale nel campo arrivava su una riga marcato `indicato da te`. #3, Sì manda il testo del campo della
  sua superficie, non la bozza scritta su un'altra che quel disegno non mostra; scartato il ridisegno a ogni tasto,
  che rilegge lo store a ogni carattere e può riscrivere il campo mentre la persona digita. #1 (il focus su Sì dopo
  Invio non ha prova) resta alla prova dal vivo: il kit non implementa `$.ui.focus` di un plugin.
- **2026-12-04 (ICH-262, domanda nella fascia sotto la soglia, spec UI §7, §8, §15):** assunzioni approvate con il piano
  (commento su ICH-262): «Apri il pannello» rilegge le domande nella coda delle riletture e con la fila vuota non apre
  un pannello vuoto, come `/hindsight-domande`; un rifiuto di `$.session.id()` o `$.ui.panes()` nel disegno della fascia
  dà `ui_error` `where: render` e la fascia resta senza domanda; il ripiego «se `$.ui.open` con `focus` risponde
  `isPlaced: false`, chiudi e riapri una volta» (scritto nelle prove della issue) vale solo per il bottone della
  fascia, non per `/hindsight-domande`; nessuna riga vuota tra domanda e avvisi del failcheck. Scelta tecnica: lo stato
  «pannello collocato» lo cambiano solo il disegno del pannello, le chiusure e un'apertura non collocata, mai la
  fascia, così il pannello non ridisegna sé stesso all'infinito. Limite accettato: con il terminale stretto e poi
  allargato dopo che il pannello era collocato, la domanda può restare anche nella fascia fino al ridisegno dopo.
- **2026-12-04 (ICH-263, riga di stato e guardia di `/exit`, spec UI §10, §11, §15):** assunzioni approvate con il
  piano (commento su ICH-263). Riga di stato: con una lettura dello store incompleta la riga resta com'è e la mod
  scrive `ui_error` (`where: changed` dopo un `changed()`, `where: status` all'apertura della sessione), come per il
  pannello e per il comando; a `session.end` la riga sparisce subito, insieme al pannello, perché dopo `/clear`
  resterebbe fino al primo evento dell'id nuovo. Guardia: ogni rifiuto fa uscire con `ui_error` `where: exit` e senza
  `ui_exit` (lettura incompleta, lettura o scrittura dell'avviso, apertura della sessione); se la scrittura
  dell'avviso rifiuta la mod non ferma, perché senza l'avviso salvato ogni `/exit` si fermerebbe; `$.ui.open`
  rifiutato dà `ui_error` `where: open` e l'uscita si ferma lo stesso (l'avviso è salvato, la domanda sta nella
  fascia), senza il ripiego «chiudi e riapri» di ICH-262; la risposta ha `isTextDisplayOnly: true` (ADR 0006);
  `ui_exit` si scrive a ogni `/exit` con una superficie, anche con 0 domande. Limite accettato: la guardia non ha
  una scadenza, e una chiamata `$` che non risponde ferma `/exit` come ferma un prompt. Scelta tecnica: nessuna porta
  nuova, perché il retain chiama già `changed()`; la riga si legge solo per una sessione con lo stato nello store
  (una superficie, loop principale), così la mod non legge lo store senza superfici né nel turno di un subagente.
- **2026-12-04 (ICH-263, review della PR #57, finding #2): l'avviso di `/exit` ricorda quali domande ha mostrato.**
  `s:<sessionId>:ui:exit` contiene gli id delle domande aperte all'ultimo avviso, non più il `createdAt` della più
  recente, e `/exit` si ferma se una domanda aperta non è tra quegli id. Perché: il ritiro dello stesso turno prende
  il `createdAt` del salvataggio (decisione del 2026-12-02, ICH-259); scritto subito dopo l'avviso non era «più
  recente» e il secondo `/exit` lo scartava senza che la persona lo avesse visto. Gli id reggono anche un orologio che
  torna indietro. La decisione sostituisce due criteri di accettazione di ICH-263 (commento sulla issue) e cambia la
  spec UI §11 e §14; la stessa regola (`exitStop`) vale per il conteggio a `session.end` di ICH-264 (commento sulla
  issue). Scartati: tenere il `createdAt` e scrivere il limite; salvare `createdAt` e numero delle domande, che
  sbaglia se tra i due `/exit` la persona risponde a una domanda e ne arriva un'altra con la stessa ora.
- **2026-12-05 (ICH-264, avviso delle domande perse, spec UI §7, §11, §15):** assunzioni approvate con il piano
  (commento su ICH-264). A `session.end` la UI conta le chiavi `s:<sessionId>:q:` e applica `exitStop` ai loro id,
  come la pulizia delle sessioni morte, senza leggere le domande; prima ferma le scritture della sessione e aspetta
  quelle in corso, dentro la scadenza di 1 s di `session.end` (dopo la scadenza non conta, e le domande le trova la
  ricerca delle sessioni morte). Se la lettura dell'avviso di `/exit` rifiuta, la mod scrive lo stesso `ui:lost:`:
  un avviso ripetuto costa meno di un avviso perso. `session.end` senza la sessione aperta nella mod conta lo stesso,
  ma un rifiuto non lascia righe. Ogni rifiuto dello store va in `ui_error` `where: lost`; il rifiuto di `Chiudi` su
  `fc:open` resta `store_error`. La raccolta parte sempre a `session.start` e, a `prompt.submit`, solo con la ricerca
  delle sessioni morte, dopo la scrittura delle sessioni appena trovate. `ui_lost` si scrive solo quando l'avviso
  entra nella fascia; una chiave `ui:lost:` di un'altra forma conta zero e si cancella. Nell'avviso solo `Hindsight`
  è in grassetto. Limite accettato: con la pulizia di `session.end` non finita (store lento, `/exit` dietro un
  gestore fermo) la ricerca delle sessioni morte riconta le domande rimaste, e l'avviso può comparire due volte, o
  dopo un `/exit` ripetuto. Per le sessioni morte la spec non applica la regola di `/exit`: `recordLostQuestions`
  scrive con `n` maggiore di 0 anche dopo un avviso. Fuori dalla issue: i 5 test che la review di ICH-263 indica come
  mancanti.
- **2026-12-05 (ICH-264, review della PR #58, 4 finding): l'utente ha scelto di fixarli tutti.** (#1) Il conteggio
  delle domande perse va nello store prima della cancellazione: a `session.end`, con `keys` o la scrittura di
  `ui:lost:` rifiutate, la mod non cancella le chiavi della sessione (le conta la ricerca delle sessioni morte); la
  pulizia delle sessioni morte chiama `recordLostQuestions` prima delle `delete` e, con un rifiuto, lascia le chiavi
  alla ricerca dopo (cambia l'ordine scritto nella fondamenta §9). Perché: prima un rifiuto dello store lasciava
  solo una riga nel log, e l'ADR 0007 chiede l'avviso. (#2) A `session.end` il conteggio nuovo si somma a quello già
  sotto `ui:lost:<sessionId>` (un'altra vita dello stesso id, non raccolta); la pulizia di una sessione morta non
  somma, perché due sessioni possono pulire la stessa morte. (#3) Dopo la scadenza di 1 s il conteggio non avvia
  chiamate nuove allo store. (#4) Se la sessione che raccoglie finisce durante la raccolta, le chiavi `ui:lost:`
  tornano nello store e la sessione dopo ripete la raccolta. Scartati: tenere il conteggio in memoria e riprovare
  (un reload o l'uscita lo perdono); cambiare la forma della chiave con una voce per vita (cambia il §14 della spec).
- **2026-12-05 (ICH-264, seconda review della PR #58, 6 finding): l'utente ha scelto di fixarli tutti.** (#1) La
  raccolta rilegge ogni chiave `ui:lost:` prima della `delete` e la lascia se il conteggio è cambiato; il ripristino
  si somma al conteggio presente. Senza un'operazione condizionale dello store (ADR 0011) il fix riduce la finestra a
  due chiamate consecutive, non la chiude: detto all'utente prima della scelta. (#2) Finita la sessione che
  raccoglie, nessuna `delete` nuova, e tornano nello store solo le chiavi cancellate davvero; i rifiuti sulle chiavi
  `ui:lost:` vanno nel log della sessione aperta adesso. (#3) La deduplica della pulizia ricorda la vita morta (il
  `seenAt` della scheda), non solo l'id. (#4) Il conteggio a `session.end` confronta l'ora con la scadenza prima di
  ogni chiamata. (#5) La raccolta di `session.start` parte anche se la ricerca salta o è in volo. (#6) Il rifiuto di
  una chiamata finita dopo la scadenza va in `ui_error` prima di `session_end`. Perché: una ripetizione dell'avviso
  costa meno di un avviso perso (spec UI §11). Da decidere con l'utente: provare dal vivo `delete` con `ifVersion`
  per chiudere la finestra del #1 (domanda già aperta in `handoff.md` per la decisione A1 di ICH-260).
- **2026-12-05 (ICH-264, terza review della PR #58, 7 finding): l'utente ha scelto di fixarli tutti; 5 corretti, 2
  aperti.** (#1) Un ripristino rifiutato resta in memoria del modulo e ogni raccolta dopo riprova. (#2) La pulizia
  delle sessioni morte non scrive sotto un conteggio già presente: cambia la regola «scrive sempre il suo conteggio»
  della prima review. Perché: un processo con la pulizia a metà ha salvato il totale, e un secondo processo conta
  meno domande. Costo accettato con il fix: una morte nuova dello stesso id con un numero uguale o più piccolo di un
  conteggio non raccolto non ha un avviso suo. (#3) La raccolta ricontrolla la sessione dopo la rilettura. (#5) Il
  conteggio rilegge l'esito dello sleep dopo l'attesa dell'orologio. (#6) Un rifiuto di `recordLostQuestions` va
  nel log della sessione aperta in quel momento. **Aperti, da decidere con l'utente:** #4 (una morte nuova con lo
  stesso `n` prima della rilettura: serve un'identità del conteggio nel valore di `ui:lost:`, che cambia il §14
  della spec UI, oppure `ifVersion`) e #7 (rifiuto tardivo mentre `session_end` aspetta la sua ora: serve una
  modifica al logger condiviso). Scartati per #2: un segno `s:<id>:…` scritto nella sessione morta (lascia una
  chiave orfana e un secondo giro di pulizia); la somma (conta due volte la stessa morte).
- **2026-12-05 (ICH-264, quarta review della PR #58, su Opus: APPROVABILE CON RISERVE, 4 finding LOW): l'utente ha
  scelto di fixarli tutti; 2 corretti, 2 aperti.** Corretti: il doppio `ui_error` di un rifiuto arrivato prima della
  scadenza (#1) e il testo della PR, fermo a prima delle review (#4). **Aperti, da decidere con l'utente:** #2 (un
  reload fra consegna e cancellazione ripete l'avviso: per distinguerlo dalla fine della sessione serve seguire la
  vita dell'id in `register`, `start` e `end`, e il kit non riproduce il reload, quindi il fix non avrebbe un test)
  e #3 (dopo una pulizia della nascita a metà un `session.end` immediato conta due volte le domande del processo
  morto: è una scelta di regola, somma o conteggio più grande, legata all'aperto #4 della terza review). Perché
  aperti e non corretti: ogni ramo aggiunto nei tre giri prima ha prodotto finding nuovi nel giro dopo; questi due
  danno una ripetizione o un numero più alto, mai un avviso perso.
- **2026-12-05 (dopo ICH-264, parere di `trinity:deep-reasoner`): l'utente ha scelto la chiave per morte per
  `ui:lost:`.** La forma diventa `ui:lost:<sessionId>:<seenAt della scheda morta>` = `{ n }`; senza scheda (sessione
  orfana) resta `ui:lost:<sessionId>`. Regola unica: chi conta una morte scrive sotto la chiave di quella morte solo
  se il suo numero è più grande; `session.end` legge il `seenAt` dalla scheda e usa la stessa regola della pulizia,
  e la somma (`addLost`) sparisce, anche nel ripristino. Chiude il #4 della terza review (una morte nuova scrive una
  chiave nuova, che la raccolta in corso non cancella) e il #3 della quarta (pulizia della nascita e `session.end`
  scrivono la stessa chiave). Perché: i due finding hanno una causa sola, la chiave per id con un conteggio per
  morte, che obbliga ogni scrittore a scegliere fra somma e massimo. Riapre lo scarto della «chiave per vita» della
  terza review (motivo di allora: cambia il §14 della spec UI). Scartati: `{ n, life }` nel valore (regole nuove in
  quattro funzioni, resta la finestra fra rilettura e `delete`); `delete` con `ifVersion` (non chiude la forma
  principale del #4, perché `recordLost` non scrive e la versione non cambia, né il #3; chiede l'ADR 0011 rivista e
  una prova dal vivo); accettare il limite. L'ADR 0011 non cambia. Il `seenAt` serve anche per la morte trovata
  dalla ricerca: oggi `lostReporter` lo riceve ma non lo passa a `record` (`session-state.ts`). Restano fuori il
  reload fra consegna e cancellazione e il rifiuto tardivo nel log. La decisione A1 di ICH-260 su `ifVersion` resta
  aperta e chiede uno spike suo. Lavoro in una issue nuova.
- **2026-12-05 (ICH-650, assunzioni approvate con il piano, commento su ICH-650):** (1) a `session.end` una lettura
  rifiutata della scheda lascia le chiavi della sessione alla ricerca delle sessioni morte, come un `keys`
  rifiutato; (2) lo stesso per una lettura rifiutata della chiave `ui:lost:`. **Cambia la regola di ICH-264**, per
  cui un valore che non si legge valeva come assente: una scrittura alla cieca può mettere un numero più piccolo
  sopra uno più grande della stessa morte; costo, al massimo un avviso in ritardo di 10 minuti; (3) la lettura
  della scheda sta dentro la scadenza di 1 s, con `stop` prima di ogni chiamata; (4) restano come prima il testo
  dell'avviso, la rilettura prima della `delete` e il ripristino ritentato, ora con la regola del più grande sulla
  chiave intera; (5) una scheda di un'altra forma vale come sessione orfana (`ui:lost:<sessionId>`). Nessuno
  scostamento dal legacy (le domande perse sono della mod, ADR 0007); l'ADR 0011 non cambia.
- **2026-12-05 (ICH-650, doppi conteggi della chiave per morte): l'utente accetta i limiti scritti nella spec UI
  §11.** Il `seenAt` della scheda cambia a ogni battito, quindi in tre sequenze rare (reload con pulizia a metà,
  pulizia di `session.end` non finita seguita da un crash, pulizia sbagliata di una sessione ferma con PC sospeso)
  la stessa vita ha due chiavi e l'avviso conta le domande due volte. Costo accettato: al massimo un numero più
  alto nell'avviso, in casi rari. Scartata per ora l'identità della vita scritta una volta nella scheda
  `s:<id>:meta`: chiude i tre casi ma cambia la forma della scheda (fondamenta §9). Nessuna issue nuova.
- **2026-12-05 (decisioni in sospeso, sessione interattiva-20261205-ripresa): l'utente ha chiuso le domande aperte
  di `handoff.md`.** (1) ICH-264, LOW aperti (terza review #7, rifiuto tardivo non nel log; quarta review #2, reload
  fra consegna e cancellazione che ripete l'avviso): limiti accettati, scritti nella spec UI §11, nessuna issue.
  Perché: nessuno perde un avviso, e nei giri di review prima ogni ramo aggiunto ha prodotto finding nuovi.
  (2) ICH-264, limiti «non ancora confermati» del commento delle 15:03 (rifiuto del conteggio a `session.end` seguito
  da un resume entro 10 minuti; store che rifiuta sempre `ui:lost:<id>`): **non accettati**, issue ICH-653.
  (3) Spike su `delete` con `ifVersion` di `$.store` (ex A1 aperta di ICH-260, rivede l'ADR 0011): issue ICH-654.
  (4) Eccezione della spec UI §15 di ICH-260 (prima pressione dopo un reload senza `ui_error`): confermata.
  (5) I 5 test mancanti della review di ICH-263 (PR #57) e il test `jev_rejected` con una contraddizione (terza
  review di ICH-259): una issue di soli test, ICH-652. (6) Il limite di ICH-259 sul `context` di `retain_consent`
  (ordine fisso «maschera dello slug, poi `redact`», può lasciare un segreto nel log) entra in ICH-633, con la regola
  di `invalidate_question`. (7) ICH-633, opzione dell'ADR: **`redact` dove il context nasce** (uscita del gate §8 e
  della proposta §12): store, log, UI e POST hanno il testo redatto e il confronto per `explicit` torna giusto.
  Scartati: `redact` solo prima della POST, nessun cambio. (8) ICH-599, opzione dell'ADR: **chiavi di S3 lette da
  destra a sinistra**, i tre esempi della issue diventano `[REDACTED]`. Scartati: redigere il gruppo dopo la chiave
  consumata (copre solo una seconda chiave), nessun cambio. Le due ADR si scrivono nelle loro issue: ADR 0034 per
  ICH-633, ADR 0035 per ICH-599 (assunzioni approvate con il piano il 2026-12-07: il residuo fra due segnaposto può
  cambiare con un token S4 o S5 attaccato a una chiave; il ciclo fino al punto fisso resta).
- **2026-12-05 (ICH-501, piano approvato, commento su ICH-501): il ripristino di prova del `pg_dump` si fa su
  un'istanza PostgreSQL temporanea sulla VPS**, non sul server locale con ZFS chiesto dalla issue e da `PLAYBOOK.md`
  §12: la sessione girava sulla VPS senza accesso al server locale. L'istanza usa i binari di pg0 (con `vector`), un
  socket in una cartella temporanea e nessuna porta TCP, quindi non tocca la produzione. Scartati: il ripristino fatto
  dall'utente sul server locale e una issue a parte. Assunzioni approvate con il piano: bank `hsmod-prova-ich501`,
  server spento simulato fermando il proxy, 500 iniettato dal proxy sulla seconda PATCH, memoria cambiata a mano fra
  domanda e Sì. Esito e finding in `doc/prova-ich501.md`.
- **2026-12-06 (finding di ICH-501, `doc/prova-ich501.md`): tre issue nuove in M3.** F1 → **ICH-661**, **rileggi e
  salta**: prima della PATCH di un ritiro la mod rilegge ogni memoria; se il testo è cambiato dopo la domanda non la
  ritira e lo dice nella riga. Scartati: rileggere e ritirare comunque mostrando il testo attuale; limite accettato.
  F2 → **ICH-662**, issue di indagine: trovare se l'altezza di tre righe del pannello e il focus mancato con Ctrl+X Tab
  dipendono da Claude Code, dalle altre mod o dal disegno della mod, poi correggere se la causa è nella mod. Scartati:
  solo una riga nelle prove dal vivo; limite accettato. F3 → **ICH-663**, **suggerisci la PATCH REST**: la riga
  «memoria ritirata» propone `PATCH <bankUrl>/memories/<id>` con `{"state":"valid"}`, che funziona su ogni bank, al
  posto del tool MCP `invalidate_memory`, che agisce solo sul bank dello shim. Scartati: il tool MCP solo quando il
  bank è quello dello shim; limite accettato. F1 e F3 si scostano dal legacy: l'ADR si scrive nella issue.
- **2026-12-06 (ICH-633, ADR 0034, assunzioni approvate con il piano, commento su ICH-633): il context del gate e della
  proposta nasce redatto** (decisione dell'utente del 2026-12-05, punto 7). (A1) La riga di ripiego non passa da
  `redact`: porta lo slug vero, come i tag. (A2) Al Sì il campo redatto si confronta con il context della domanda
  redatto: un campo confermato com'è non diventa `explicit`, nemmeno con la riga di ripiego (prima il test «slug che
  redact toglie solo in parte…» fissava `explicit`). (A3) La regola dei due ordini di `invalidate_question` vale per il
  `context` di `retain`, `retain_question` e `retain_consent`, con lo slug cercato vero, compresso, redatto e redatto
  compresso; chiude il limite di ICH-259 sul testo della persona (punto 6 del 2026-12-05). (A4) Nessuna migrazione delle
  domande già nello store. Limite accettato nell'ADR: un frammento dello slug può restare nel log se `redact` lo cambia
  dentro il context in modo diverso da come lo cambia da solo.
- **2026-12-06 (ICH-633, review soft, ADR 0034 aggiornata): anche `preview`, claim e motivo della contraddizione
  nascono redatti** (finding 5, scelta dell'utente «redigili in questa PR»). Scartate: il limite scritto nell'ADR con
  una issue nuova; il solo limite nell'ADR. Perché: `preview` e claim vanno in testa al `content` della POST, e il
  motivo va nello store e nella PATCH; un segreto ripetuto dal modello entrava nella memoria come con il context.
  Finding 1, fixato con l'approvazione dell'utente: A2 cambia, il campo si confronta con il context della domanda
  **prima** di `redact`; intatto resta della sua origine, cambiato anche solo nel segreto va alla POST redatto con
  `explicit` (con la formula di A2 una riga di ripiego col token sostituito da `[REDACTED]` mandava il token alla POST).
- **2026-12-06 (ICH-633, seconda review soft, finding 6): regola prudente nel log.** Se dopo la maschera resta nel
  testo un pezzo dello slug nascosto di almeno 8 code point di fila, `hideInLog` scrive solo `[REDACTED]`. Perché: con
  lo slug `repo?key=<valore>&pwd=abc` e il gate che scrive `pwd=abc/settings`, `redact` taglia lo slug in modo diverso,
  nessuna forma si trova e la credenziale `<valore>` restava nel log (su `master` no). Costo accettato: un testo che
  nomina il repo con lo slug nascosto va nel log come solo segnaposto. Scartate: solo il limite scritto nell'ADR; il
  context prima di `redact` passato al log, che non copre `retain_consent` (lo store ha il testo redatto).
- **2026-12-07 (ICH-599, review soft della PR #62, finding 1): il token S4 o S5 troncato si accetta e si documenta**
  (ADR 0035, punto 4). Un token che arriva al minimo del suo pattern solo con il nome della chiave attaccata resta in
  chiaro anche con una catena (`sk-ant-<16>-pwd: pwd: abcdefgh` → `sk-ant-<16>-[REDACTED]`; prima
  `[REDACTED]: [REDACTED]`). Perché: con una chiave sola la `redact` di prima faceva già lo stesso, e un token vero è
  molto più lungo del minimo. Scartato: cambiare il codice per conservare l'esito di prima (meccanismo nuovo, altro
  confronto).
- **2026-12-07 (ICH-653, domande perse con uno store che rifiuta, dopo due pareri di design, commento su ICH-653):**
  (A) **scheda segnata morta.** A `session.end`, quando il conteggio resta `unsaved` per `keys` o per la chiave
  `ui:lost:`, la mod riscrive la scheda con `seenAt` = min(`seenAt`, ora) − 10 min − 1 ms: un `claude --resume` entro
  10 minuti conta le domande della vita finita, mostra l'avviso e le cancella, e un'altra sessione le pulisce alla
  prima ricerca. Forma della scheda invariata; cambia il significato di `seenAt` dopo una fine senza conteggio.
  Scartati: il resume da `classic.SessionStart` `source: resume` (serve uno spike: un reload che rilancia il segnale
  cancellerebbe domande vive), un archivio di riserva fuori da `$.store` (spike sul percorso dati, ADR 0011 rivista),
  la lettura del log. (B) **alla nascita pulire e riprovare.** Con il conteggio rifiutato la mod cancella lo stesso
  le chiavi del processo morto, riprova il conteggio e, se rifiuta ancora, lo tiene fra i ripristini in memoria.
  Costo accettato: con due rifiuti un reload o l'uscita prima del ripristino perdono l'avviso; riapre in parte lo
  scarto del conteggio in memoria della prima review di ICH-264. Scartati: pulire solo al secondo rifiuto; archivio
  di riserva. Assunzioni approvate con il piano: nessun segno senza l'ora, dopo la scadenza, con la scheda assente,
  di un'altra forma o già morta, o dopo una lettura rifiutata della scheda; il rifiuto del segno va in `ui_error`; la
  ricerca degli altri id non cambia; ogni rifiuto della nascita va in `ui_error` una volta. Nessuno scostamento dal
  legacy (ADR 0007); le ADR 0007 e 0011 non cambiano.
- **2026-12-07 (ICH-654, spike dal vivo e ADR 0036 approvata dall'utente): la mod userà le operazioni condizionali di
  `$.store`** dove un altro processo o un'altra istanza può scrivere la stessa chiave fra una lettura e una scrittura:
  `take` (consumo di una domanda, decisione A1 di ICH-260), rilettura e `delete` di `collectLost`, `raiseLost`. Una
  condizione che non regge vuol dire «un altro ha scritto»: domanda già presa, chiave `ui:lost:` che resta,
  `raiseLost` che riprova al massimo 3 volte e poi vale come rifiuto. Vale così anche un falso conflitto (i tipi dicono
  che la versione può cambiare senza scritture): la domanda resta nello store e una nuova pressione la consuma. Niente `delete` condizionale su una chiave letta
  assente (lo store risponde `isDeleted: true`); una lettura versionata può riscrivere il file e quindi rifiutare; la
  versione è un gettone. Il resto dell'ADR 0011 e la chiave per morte di ICH-650 restano; i finti dei test tengono le
  versioni. Perché: lo spike (`doc/spike-ich654.md`, 2.1.337) mostra che la condizione regge fra processi (160 su 160
  con 4 sessioni, 30 chiavi con 30 vincitori distinti, `delete` che fallisce dopo una scrittura di un altro processo),
  mentre senza condizione ogni fix delle gare ha spostato la finestra. Scartati: lasciare i limiti; un lock della mod
  con una chiave di possesso; `{ n, life }` nel valore; la condizione su ogni scrittura. Il codice va in issue nuove,
  una per finestra: **ICH-676** (consumo delle domande) e **ICH-677** (raccolta e `raiseLost`), aperte il 2026-12-08.
  Decisione dell'utente (2026-12-08): in catena, ICH-676 blocca ICH-677 e porta la base comune (`StorePort` versionata,
  adattatore, finti dei test con le versioni), così le due issue non toccano la porta in parallelo. Assunzioni approvate con il piano dello spike (commento su ICH-654): nessun codice della mod nello
  spike; sessioni isolate con `avvia.sh`; nello stesso spike la prova (1) di ICH-653, che passa.
- **2026-12-08 (ICH-676, piano approvato dall'utente, commenti su ICH-676): consumo condizionale delle domande.**
  `StorePort` riceve tre metodi nuovi, `getVersioned(key)` → `{ value, version }`, `setIf(key, value, version)` e
  `deleteIf(key, version)`, al posto dei sovraccarichi di `$.store`: `setIf` e `deleteIf` rispondono solo vero o falso,
  così la versione esce dalla porta solo dalla lettura (ADR 0036, regola 4); `setIf` è la base di ICH-677. La mappa
  `sealed` della decisione A1 resta: dentro lo stesso caricamento del modulo tiene in ordine la risposta e la domanda
  rimessa dopo una POST o una PATCH fallita; fra due caricamenti decide la cancellazione condizionale di `take`. Tutti i
  finti di `StorePort` hanno le versioni, da un helper comune (`tests/unit/versions.ts`), anche quelli che non passano
  da `take`: `claude plugin validate` controlla i tipi anche di `tests/unit`. Perché: una porta piccola e senza
  versioni da conservare; nessun cambio al meccanismo di A1, che resta corretto dentro un caricamento. Dalla review
  (#6): una lettura versionata senza versione numerica (per esempio da un Claude Code senza versioni) vale come lettura
  rifiutata, non come domanda già presa; il controllo sta in `take`, dove i finti di `StorePort` lo provano (seconda
  review, #1). Richiede Claude Code 2.1.335 o successivo (spec fondamenta §1).
- **2026-12-09 (ICH-677, piano approvato dall'utente, commento su ICH-677): raccolta e `raiseLost` condizionali.**
  Cinque scelte che la issue non scrive: (1) una lettura versionata di `ui:lost:` senza versione numerica vale come
  lettura rifiutata, in `raiseLost` e nella rilettura della raccolta, come in `take`; (2) il rifiuto dopo tre conflitti
  è `set <chiave>` con l'errore `chiave cambiata 3 volte`, in `ui_error` come gli altri; (3) tre conflitti restano un
  rifiuto anche se la scadenza di `session.end` passa durante il terzo giro, mentre un conflitto al primo o al secondo
  giro seguito dalla scadenza finisce senza rifiuto; (4) anche una chiave di un'altra forma si cancella con
  `ifVersion`, e una chiave riletta assente non si cancella (regola 3 dell'ADR 0036); (5) le due prove dal vivo della
  riga ICH-654 si fanno nel passo di implementazione, sulla VPS, con la mod di `spike/ich-677/`. Perché: un solo
  percorso per tutte le chiavi `ui:lost:`, e un rifiuto che dice la sua causa nel log. Esito delle prove in
  `doc/spike-ich677.md`: `ifVersion: 0` regge sulle chiavi scritte con una `set` normale; 2 catene su 240 oltre la
  scadenza di 1 s (un limite inferiore: la misura parte dal conteggio), una per una chiamata dello store di 1,4 s e
  una come somma di chiamate, con la più lenta a 959 ms. Dalla seconda review (#2, scelta dell'utente del 2026-12-09
  fra i fix): il doppio conteggio possibile dopo tre conflitti a `session.end` resta un limite scritto nella spec UI
  §11, senza cambio del codice.
- **2026-12-10 (piano di ICH-661): contratto e tipi alla 1.3.1 subito, senza issue.** Durante il piano di ICH-661
  Claude Code ha trovato sulla VPS il server 1.3.1 (pacchetto installato e servizio ripartito il 2026-12-02 alle
  19:39), con `doc/api/` e la memoria ancora a 1.3.0. L'utente ha chiesto di riallineare `doc/api/` prima di
  approvare il piano, con un commit su `master` senza issue, come il 2026-12-01. Negli endpoint della mod cambiano
  solo campi nuovi e facoltativi (`MemoryUnitResponse` per `GET`/`PATCH /memories/{memory_id}`, `proof_count`,
  `detail=basic`, `started_at` e `completed_at`); i tool MCP perdono `title`, che la mod non passa. Differenze in
  `doc/api/endpoints.md`. **2026-12-29:** stessa scelta per la 1.4.1, subito dopo l'aggiornamento del server: negli
  endpoint della mod non cambia nulla.
- **2026-12-10 (ICH-661, ADR 0037, piano approvato dall'utente, commento su ICH-661): rilettura prima del ritiro.**
  Due decisioni dell'utente oltre «rileggi e salta» del 2026-12-06. (1) **Lettura fallita → ferma e riprova**: un
  errore del GET (stato non 2xx diverso da 404, `timeout`, `network`, `invalid`, corpo non JSON, senza `text` o con
  `state` sconosciuto) vale come una PATCH fallita: la memoria e le successive tornano nella domanda e un nuovo Sì
  rilegge. Scartati: saltare la memoria e continuare; ritirarla lo stesso come il legacy. (2) **Memoria assente (404)
  o già ritirata (`state: invalidated`) → salta con una riga**, e la memoria esce dalla domanda; la PATCH non
  sovrascrive motivo e data del primo ritiro. Scartati: fermarsi e riprovare (ogni Sì fallirebbe uguale); fare la
  PATCH. Assunzioni approvate con il piano: un GET e poi la PATCH per memoria, 10 s; confronto esatto del `text`
  (il GET dà lo stesso testo del recall, provato con `get_memory`); `invalidated` vale «già ritirata» anche con il
  testo cambiato; tre righe nuove del §14, nell'ordine delle memorie, e dopo un errore prima le saltate e poi la riga
  del ritiro fallito; `invalidate_consent` con il campo `skipped` (`{id, why}`, otto campi), `action` `invalidated`
  anche con tutte le memorie saltate; la finestra fra GET e PATCH resta un limite; i vettori `ritiri` non cambiano.
- **2026-12-10 (ICH-661, review soft della PR #67): due scelte sui finding.** (#1) **Già ritirata con il motivo
  della domanda = ritirata da questa risposta**: dopo una PATCH scaduta ma applicata dal server, al Sì dopo una
  memoria `invalidated` con `invalidation_reason` uguale al `reason` della domanda dà la riga «memoria ritirata» e
  l'id in `ids`, senza un'altra PATCH; con un motivo diverso resta «era già ritirata». Scartati: il limite scritto
  nell'ADR; rifare la PATCH (data del ritiro sovrascritta). (#3) **`state` assente resta una lettura fallita**
  (`format: state`), anche se il contratto 1.3.1 gli dà il default `valid`: la mod non ritira senza conoscere lo
  stato, e il server 1.3.1 lo manda sempre. Scartato: `state` assente = `valid`.
- **2026-12-10 (ICH-663, ADR 0038, piano approvato dall'utente, commento su ICH-663): ripristino REST nella riga del
  ritiro.** Completa «suggerisci la PATCH REST» del 2026-12-06. La riga «memoria ritirata» finisce con `Per
  ripristinarla: PATCH <bankUrl>/memories/<id codificato> con {"state":"valid"}.`; la prima frase resta com'era.
  Assunzioni approvate con il piano: `bankUrl` della domanda, lo stesso del GET e della PATCH, e id codificato allo
  stesso modo; **bank e URL veri anche con credenziali** nello slug o in `api_base` (applica la decisione 12 di ICH-259:
  la riga va solo sullo schermo, non al modello né nel log); il clip a 300 solo sul testo, l'URL intero; la riga
  descrive la richiesta, senza un comando `curl`; dopo un ritiro parziale la riga «NON riuscito» resta senza il
  comando di ripristino. Scartati: segnaposto al posto delle credenziali (la richiesta non funziona); comando `curl`
  (quoting legato a una shell); clip della riga intera (URL tagliato).
- **2026-12-12 (ICH-662, indagine dal vivo, commento su ICH-662, `doc/prova-ich662.md`): tre scelte.** (1) **Altezza
  del pannello: solo documenti.** Il pannello sopra il prompt è alto 5 righe per l'altezza che Claude Code conserva in
  `~/.claude.json` (`pluginPanes.inlineRows`), che vale più di `rows` di `$.ui.open`: la mod non chiede `rows` (spec
  UI §5). Scartati: `rows` nella mod (aiuta solo senza un'altezza conservata) e un disegno più compatto con Sì e No
  sotto la domanda (ADR). (2) **Focus: si corregge la spec, non il codice.** Ctrl+X Tab passa prima dalla fascia, se
  ha righe, poi dal pannello: con una riga qualunque nella fascia (di un'altra mod o gli avvisi della mod) servono due
  Ctrl+X Tab (spec UI §4, ADR 0008).
  Scartato: Sì e No anche nella fascia con il pannello in vista (scostamento dalla spec UI §7, ADR). (3) **`label` del
  campo `Context`** (spec UI §6), corretta in ICH-662: il terminale aggiunge `: ` dopo la `label`, e con `Context: `
  il campo si leggeva `Context: : …`. Sul desktop e su VS Code resta da provare (riga ICH-261 di `project_prove-dal-vivo.md`).
  Scartati: una issue a parte, lasciare com'è.
- **2026-12-14 (ICH-652, `1_create-worktree`): una issue di soli test usa il prefisso `improvments`.** Linear non dava
  un tipo e la sola label era `ready-for-agent`: l'utente ha scelto `improvments` perché la issue migliora la copertura
  dei test e non corregge un difetto. Scartato: `bug`.
- **2026-12-15 (ICH-496, benchmark `gate`, piano approvato dall'utente): nove decisioni A1–A9** (`spec/benchmark/spec.md`
  §1, §2, §4, §8, §9). **A1** cartella della corsa e argomenti passano dal core: interfaccia `RunFiles` e parsing in
  `args.ts`, così ripresa, troncamento e `--set` si provano con `bun test` e la CLI resta un adapter. **A2** stop su
  401/403: nessuna chiamata nuova, nemmeno Jev di una riga con il gate fatto, che si scrive incompleta con Jev
  `non_partito` (né errore tecnico né latenza) e la ripresa rifà intera; una riga mai partita non scrive tentativi;
  si aspettano le chiamate in volo, poi riepilogo, rapporto ed exit 2. **A3** `corsa.json` tiene gli id con etichetta
  e metà, e metriche e `rapporto` usano quell'elenco: una corsa copiata in `doc/` resta leggibile anche se i fixture
  cambiano. **A4** alla ripresa un flag omesso vale il suo default e, se diverso dalla corsa, dà exit 2 col valore
  che cambia; eccezioni `retain_jev_threshold` (scritta in `corsa.json`) e `--giri`, che può solo crescere. **A5**
  `rapporto --set retain_jev_threshold` scrive la soglia anche in `corsa.json`; senza `--riferimento` usa quello di
  default e lo nomina in testa. **A6** le righe di ICH-194 non hanno lo sha256 del dataset: nota fissa in testa e
  controllo che ogni giro abbia gli stessi id; modello del gate = il letterale `gpt-5.6-luna`. **A7** latenze su ogni
  chiamata con un esito di produzione, in tutti i tentativi, con il numero di chiamate. **A8** un errore che la
  tabella del §4 non nomina (`http 3xx`, `missing_key`, stringa inattesa) è un errore tecnico (riga mancante, exit 1);
  una chiave di soli spazi vale assente, con lo stesso `trim()` di `askOpenAi` e `askJev`; chiavi `OPENAI_API_KEY`
  sempre, `TYPESAFE_API_KEY` solo con Jev acceso, mai `ANTHROPIC_API_KEY`. **A9** nessuna voce in `CHANGELOG.md`: il
  benchmark è uno strumento interno, fuori dalla mod caricata. Scelte locali dell'implementazione: `rapporto` esce
  con gli stessi codici della corsa (1 con righe mancanti o 4xx contati); `--concorrenza` non sta in `corsa.json` e
  non entra nel confronto della ripresa; `--riferimento` con un file di ICH-194 legge `riepilogo.json` accanto e senza
  quel file dà exit 2.
- **2026-12-15 (ICH-497, benchmark `filtro`, piano approvato dall'utente; `spec/benchmark/spec.md` §2, §6, §8).**
  **Decisione dell'utente:** la colonna «medium proposte» di ICH-194 diventa **«proposte»** e conta tutte le memorie che
  la scelta del §11 del recall manda alla domanda di consenso: con `consent_recall_high` `ask` anche bypass, high,
  fail-open e filtro spento. Iniettate, proposte e cadute danno sempre il numero dei risultati. Scartate: contare solo
  le medium proposte (i conti non tornano al totale), rifiutare `ask` con exit 2 (contraddice la issue, che nomina la
  chiave). **Assunzioni approvate con il piano:** `--set` di `filtro` accetta solo le chiavi di query, taglio, filtro e
  scelta (non `recall_min_prompt_chars`, che decide se fare il recall); memoria con testo vuoto, regex che non compila
  e registrazione mancante danno exit 2 prima di scrivere; la percentuale delle iniettate pertinenti si calcola nel
  giro e poi entra nella mediana, come la precisione del gate; il riferimento ricalcola sempre il destino con la config
  della corsa, anche se è un'altra corsa, e una riga senza chiamata o non valida ha tutti i risultati automatici;
  avviso se `recall_max_results` del riferimento è diverso, con 3 per le righe di ICH-194 (come il modello in A6);
  `refusal` del filtro è una risposta non valida, non un errore tecnico; `rapporto --set retain_jev_threshold` su una
  corsa `filtro` dà exit 2; nessuna voce in `CHANGELOG.md` (A9). Commento con le decisioni su ICH-497.
- **2026-12-15 (ICH-498, benchmark `recall`, piano approvato dall'utente; `spec/benchmark/spec.md` §2, §7, §9).**
  **Assunzioni approvate con il piano:** A1 `--set` solo con le chiavi di query, payload, timeout, più bank e taglio
  (non `recall_banks`, `recall_min_prompt_chars`, `api_base`, filtro e consenso); A2 `api_base` fisso al default, in
  `corsa.json` e in testa al rapporto, così un URL con credenziali non finisce nei file; A3 `--concorrenza` conta le
  righe in volo, con le ricerche di una riga in parallelo come in produzione (caso peggiore: timeout da carico con più
  bank, righe complete ma vuote ed exit 0; rimedio `--concorrenza 2`). Scartati un posto per ricerca (l'attesa in coda
  entra nella latenza della riga) e B posti per riga (con `--concorrenza` minore di B la riga non parte mai); A4 il
  riferimento usa il suo K, con l'avviso se diverso; A5 i risultati di un bank sono la lista intera del server; A6 una
  corsa senza righe da fare non chiama il server; A7 risposta fuori formato come in produzione (lista vuota); A8
  `--banks` alla lettera, senza `auto`/`core` né trim, con errori d'uso per vuoto, `.`, `..`, doppioni e flag ripetuto;
  A9 token di Voyage = `usage.total_tokens`; nessuna voce in `CHANGELOG.md`. Scelte del piano dopo il parere del
  deep-reasoner: `non_partito` vince su ciò che `multiRecall` restituisce; `k` di `corsa.json` deve coincidere con
  config e bank; correzioni della base comune (`corsaConfig` con il `null` delle chiavi «numero o vuoto», confronto
  della ripresa per contenuto). Commento con le decisioni su ICH-498.
- **2026-12-18 (ICH-503, verifica del recall, piano approvato dall'utente, commento su ICH-503,
  `doc/verifica-recall-ich503.md`).** (1) **Confronto in shadow sulle 96 golden di ICH-250**, non sul recall del legacy
  riacceso: costo nullo e confronto esatto; con il legacy riacceso le differenze fra il filtro OpenAI del legacy e
  quello Haiku della mod (ADR 0014) si sarebbero mescolate a quelle del recall (quanto spesso differiscono non è
  misurato). `recall_enabled` del legacy resta `false`. (2) **Durata
  misurata con il cronometro** di `spike/ich-503/cronometro/`, una mod di prova sopra `hindsight-mod`: tempo dell'hook =
  `ms` della voce `hindsight-mod` di `next.trace`; attesa del prompt = `t1 - t0` intorno a `await next(e)`. Nessun
  campo nuovo nell'evento `recall`; ICH-507 riusa il metodo. (3) **Sessioni di prova in `live` solo dietro un proxy
  in sola lettura** (`spike/ich-503/proxy.ts`) e con le chiavi in un file di settings `0600`. (4) **Shadow «in
  sessioni vere» sostituito, su richiesta dell'utente, da una corsa automatica con 40 prompt veri** estratti a strati
  dai suoi transcript (`spike/ich-503/prompt-veri.mjs`), con la mod installata in `~/.claude/mods`: prova la mod con
  prompt mirati invece di prompt scritti per l'occasione, e senza lavoro manuale. (5) Lo stop vero di
  `hindsight.service` l'ha fatto l'utente; benchmark `recall` su `trinity-project` e su `hindsight-mod,trinity-project`.
  (6) **Qualità del recall: basta per il passaggio a `live`, ma prima va trovata la causa delle risposte `json` del
  filtro con due bank e 5 candidati inviati** (3 su 6, fail-open con tutte e 5 le memorie; all'utente era stato
  mostrato «3 su 10», contando i risultati e non i candidati inviati: corretto dopo la review; ICH-774 ha poi trovato
  che anche «5 candidati» era sbagliato, erano 4 con un buco negli indici): issue ICH-774, che blocca
  ICH-507. Scartati: issue sul filtro non bloccante (in `live`, nei repo a due bank, memorie non filtrate) e «qualità
  non basta». (7) **Stato finale: link della mod tolto** da `~/.claude/mods`, perché con la mod installata
  `avvia.sh` carica due copie; ICH-507 la reinstalla. Scartati: mod installata con tutto `off` o in `shadow`.
- **2026-12-18 (ICH-774, filtro del recall con due bank): diagnosi con uno spike, poi etichette `0..n-1` (ADR 0039).**
  (1) **Prefisso `bug`** in `1_create-worktree`: la issue non aveva un tipo e la sola label `ready-for-agent`, ma indaga
  un difetto e lo corregge (diversa da ICH-652, solo test). Scartato: `improvments`. (2) **La risposta rifiutata si
  rende visibile con uno script di spike** (`spike/ich-774/`), mod e spec invariate per la diagnosi. Scartati: un campo
  nuovo nell'evento `recall` con ADR subito (testo del modello nel log); spike e campo dopo. (3) **Correzione A:
  etichette `0..n-1`** nel messaggio USER, rimappate sui candidati; controllo stretto e fail-open invariati. Perché: con
  un buco che parte da 0 Haiku inventa una voce (28 rifiuti su 30), con le etichette contigue 0 su 15; due pareri
  indipendenti (Claude e GPT) concordi. Scartati: B saltare la voce in più (un giudizio spostato sulla voce inventata
  farebbe cadere in silenzio una memoria utile; 3 memorie su 12 cambiano giudizio con il buco), C le due cose insieme
  (tolleranza speculativa), D lasciare il fail-open (blocca ICH-507). (4) **Campo `classifier_candidates`**
  nell'evento `recall`: i candidati inviati, `null` se la chiamata non parte, anche con la chiave vuota. Perché: con il
  fail-open `routing.bypass` vale 0 e il conto di ICH-503 dava 5 candidati invece di 4. Scartati: anche
  `classifier_indices` con gli indici rifiutati, nessun campo. Assunzioni approvate con il piano: dati privati in
  `~/.claude/tmp/ich774/` fino a fine issue, prompt veri solo di questo repo, tasso per insieme sulle risposte HTTP 200,
  stop se lo spike non riproduce, `bench filtro` dopo la correzione, confronto delle classificazioni prima e dopo.
- **2026-12-21 (ICH-499, verifica della knowledge page, piano approvato dall'utente, commento su ICH-499,
  `doc/verifica-knowledge-page-ich499.md`).** (1) **La mod seguirà il legacy sulle pagine del bank del progetto** (commit
  Trinity `1dd02b8`), con una issue a parte e un'ADR (ICH-798, blocca ICH-505); ICH-499 misura la mod com'è. Scartati:
  porting prima della verifica (nessuna misura fino al merge); tenere le pagine del core in ogni progetto (è il difetto
  che l'utente ha corretto nel legacy). (2) **Prefisso `improvments`** senza chiedere, come ICH-503 e ICH-652. (3)
  **Criteri cambiati:** shadow con `--settings` nelle sole sessioni di prova; `not_ready` al primo controllo dopo 20 s,
  non «entro 20 s»; «a freddo» in due misure (durante l'avvio, appena pronto). (4) **Failcheck del legacy spento nelle
  sole sessioni di prova.** (5) **Stop e riavvii del server li lancia l'utente** con uno script che arma prima un timer
  systemd di riaccensione; mai con il backup in corso o se parte entro 30 minuti. Il piano diceva «niente stop dalle 00:00 alle 00:45»: la notte
  del 22 l'utente ha chiesto di partire subito, e la regola è diventata questa. (6) **Stato finale: link della mod tolto**, come
  in ICH-503. Transcript di prova cancellati per id dopo il merge, con la conferma dell'utente.
- **2026-12-22 (ICH-798, pagine del bank del progetto, ADR 0040, piano approvato dall'utente, commento su ICH-798).**
  (1) **Quali pagine: le definizioni del progetto**, con la regola del legacy: `mental_models_inject_ids` di
  `hindsight-mod.json`, altrimenti tutti gli id di `mental_models`, altrimenti il valore sotto. Scartati: solo l'elenco di
  id (chi lo dimentica non riceve niente), tutti i mental model del bank dal server (blocco diverso in `Ethereal` e
  `zj-radar`). (2) **Sonda: la prima pagina del primo bank**; scartati `/health` e la prima pagina del core. (3) **Casi
  non decisi dalla issue:** `repo()` che rifiuta e lista dei bank vuota valgono il core (fondamenta §7 invariata); con più
  bank un errore del primo manda l'id al bank dopo. (4) **`hindsight-mod.json` di questo repo** ha solo
  `mental_models_inject_ids`: le definizioni non stanno in due file finché gira il legacy. (5) **Prerequisiti di ICH-505**
  scritti in un commento su quella issue: file in ogni progetto, remote di Trinity sul PC, nessun `auto,core` esplicito in
  `/config`. (6) **Prefisso `bug`** senza chiedere: issue nata da un finding, come ICH-633 e ICH-774.
  (7) **Id `.` o `..` in una voce di `mental_models`** (dalla review, 2026-12-22): si salta solo quella voce. Scartato:
  ignorare tutte le definizioni, come per l'elenco esplicito (ADR 0029): un errore toglierebbe tutte le pagine.
- **2026-12-23 (ICH-505, knowledge page a `live`, piano approvato dall'utente, commento su ICH-505,
  `doc/passaggio-knowledge-page-ich505.md`).** (1) **`hindsight-mod.json` dei progetti fuori da git**
  (`.git/info/exclude`): la mod lo legge dal checkout principale sul branch aperto, e un file versionato sparisce su un
  branch nato prima. Scartato: versionarlo nei 5 repo che hanno già `hindsight.config.json`. (2) **Fuori dalla VPS nessuna
  pagina finché la macchina non si migra.** Scartati: legacy acceso lì con una variabile d'ambiente; migrare tutto subito.
  (3) **Osservazione: 2 giorni e almeno 10 sessioni nuove senza anomalie, poi il merge.** Scartati: merge subito con
  l'esito dopo; una settimana. (4) **Criteri della issue senza il PC**, per `PLAYBOOK.md` §1. (5) **Assunzioni approvate:**
  `live` anche nel template chezmoi, solo per la VPS; link della mod al checkout principale; `avvia.sh` carica solo la mod
  in prova; una fase in `shadow` da `/config` per provare i ricaricamenti prima di `live`. (6) **Prefisso `improvments`**
  senza chiedere, come ICH-499. (7) **Controllo delle pagine dopo un merge che cambia la mod** (dalla review, 2026-12-29):
  sta in «Chiusura dopo il merge» di `CLAUDE.md` e Claude chiede il consenso ogni volta, perché apre una sessione vera.
  Scartati: lanciarlo senza chiedere; lasciarlo all'utente.
- **2026-12-24 (ICH-546, log di debug oltre 4 MiB, piano approvato dall'utente, commento su ICH-546).** (1) **Un evento
  che da solo supera 4 MiB lascia una riga breve** `{"ts","event","too_large"}`; scartata la perdita senza traccia, che nel
  log sembra un evento mai avvenuto. (2) **Limite di 4 MiB sul totale**, accanto alla regola dei 3 MiB già scritti;
  scartati i 3 MiB sul totale, che cambierebbero il caso «3 MiB esatti». (3) **Con una continuazione presente i file
  prima sono chiusi**, anche dopo un reload. (4) **Le righe di un buffer restano insieme**; se insieme superano 4 MiB, a
  gruppi consecutivi entro il limite (deciso dopo la review: scartata la scrittura una riga alla volta del piano, che
  riscriveva il file intero a ogni riga; un errore di scrittura perde tutto il gruppo).
- **2026-12-29 (ICH-265, Inspector, piano approvato dall'utente, commento su ICH-265).** (1) **Criterio corretto:**
  `language` al posto di `lang` nel `Code`. (2) **L'apertura da sola riprova** all'evento di area dopo, se una domanda
  aperta, l'assenza di superfici o un errore l'hanno fermata: alla lettera del «primo evento» non si aprirebbe più.
  (3) **Aspetta la fine del prompt in corso**, per non coprire la domanda del recall e non contare come chiesta dalla
  persona (ADR 0008); un timer non basta (provato dal vivo). (4) **Gli errori scritti da un disegno non chiedono un altro
  disegno**, contro la lettera di «a ogni evento nuovo»: altrimenti girano all'infinito. (5) **Chiusura non salvata dallo
  store:** vale in memoria, dopo un reload il pannello può tornare. (6) **`$.ui.open` che rifiuta:** il comando non dice
  `debug aperto.`. (7) **Il comando non porta davanti** un Inspector dietro un'altra scheda. (8) **Prefisso
  `improvments`** senza chiedere, come le altre issue della spec UI.
- **2026-12-29 (ICH-500, verifica del failcheck in shadow, piano approvato dall'utente, commento su ICH-500,
  `doc/verifica-failcheck-ich500.md`).** (1) **Confronto su record veri con la finestra a 720 ore** nelle sole sessioni di
  prova, per la mod e per il legacy, perché nelle ultime 24 ore non c'erano operazioni fallite; server finto uguale per
  tutti e due per i casi che i dati veri non hanno. (2) **Cache del legacy separata** in ogni sessione di prova, al posto
  del failcheck spento di ICH-499: qui il legacy serve acceso. (3) **«Server fermo» simulato con una porta chiusa.**
  Scartato: stop vero di `hindsight.service`. (4) **Osservazione dell'uso vero: 2 giorni e almeno 10 sessioni nuove**, come
  ICH-505, poi il merge. Scartato: solo prove controllate. (5) **`shadow` resta acceso** fino a ICH-506, senza toccare il
  template di chezmoi. (6) **Criteri 2 e 3 della issue precisati:** il failcheck non scrive nello store (la mod scrive le
  sue chiavi di sessione); nell'uso vero il confronto è per bank su tutta la macchina, perché il legacy mostra
  un'anomalia una volta sola. (7) **Prefisso `improvments`** senza chiedere, come ICH-499 e ICH-503.
- **2026-12-29 (ICH-504, regole manuali di Trinity e flag della mod, piano approvato dall'utente, commento su ICH-504, PR
  ichelema/Trinity#110).** (1) **Lo script legge direttamente `~/.claude/settings.json` e `hindsight-mod.json`.** Scartato: un
  file di stato scritto dalla mod, che avrebbe cambiato la mod durante l'osservazione di ICH-500. (2) **Mod non installata:
  decide solo il flag del legacy.** «Installata» basta, anche se la mod si rompe al caricamento; scartato un segnale di vita
  scritto dalla mod. (3) **In `claude -p` con `retain_mode: live` niente regola manuale**, anche se lì la mod non salva.
  Scartato: tenere la regola in `-p`, che può salvare cose non volute. (4) **Lettura come testo, senza processi in più;**
  scartata la lettura JSON vera, 200-450 ms sul PC. (5) **`CLAUDE_CONFIG_DIR` vale al posto di `~/.claude`.** (6) **Nessuna
  ADR:** cambia dove si legge il flag, non la logica (ADR 0001). (7) **Prefisso `improvments`** senza chiedere, come ICH-652.
- **2027-01-01 (ICH-266, pannello `/hindsight-impostazioni`, piano approvato dall'utente, commento su ICH-266).** (1) **Le
  quattro chiavi API vengono dal catalogo**, non da `$.config.list()`, che non le dà mai (criterio corretto). (2) **Testo sotto le chiavi
  API:** `Cambiala dal terminale: claude plugin configure hindsight-mod@inline --values-stdin`. Scartati: un testo breve
  senza il comando; il comando una volta sola nella scheda. (3) **Un valore di `/config` che la mod scarta ha una nota**,
  `Valore non valido: la mod usa <valore>.` Scartati: il solo valore di `/config`; il rinvio a ICH-267. (4) **Assunzioni
  approvate:** apertura con il focus; `sì`/`no` e `nessun valore`; taglio a 300 caratteri e caratteri di controllo come
  spazi; una riga bloccata tiene la nota del file del progetto e non ha quella di `mobile`; lo store che rifiuta la scheda
  apre `Funzioni`; `api_base` per intero, come in `/config`, anche con credenziali nell'URL (scartato: nasconderle).
  (5) **Nessuna ADR:** il legacy non ha questo pannello. (6) **Prefisso `improvments`** senza chiedere, come le altre issue
  della spec UI. (7) **Il comando è `/hindsight-impostazioni`, non `/hindsight`** (dalla prova dal
  vivo): Claude Code rifiuta un comando con il nome breve di una skill, e `trinity:hindsight` c'è su ogni macchina. Scartati: `/hindsight-config`;
  rinominare la skill di Trinity. (8) **Un clic sul pannello rimasto dalla sessione chiusa da `/clear`
  non vale** (review della PR #83, finding 3): la sessione nuova parte da `Funzioni`, come i bottoni delle domande.
  Scartato: il clic che vale nella sessione nuova.
- **2027-01-01 (ICH-502 e ICH-266, mod aggiornata a osservazione aperta, decisione dell'utente).** La PR #83 è entrata nella
  mod installata alle 20:50:59 UTC, a 23,8 ore dall'inizio dell'osservazione del retain in shadow, che **continua senza
  ripartire**. Motivi: la PR non cambia la logica del retain, e a quel punto c'era 1 sessione nuova su 10, quindi la fine non
  era vicina. Conseguenza: la misura copre due versioni della mod (`2b57a2b` e `f6c8da8`) con lo stesso retain, e il §6 del
  rapporto lo deve dire. Scartato: rimandare l'aggiornamento alla soglia. Vale per questa PR: per le altre che cambiano
  `hindsight-mod/` resta la regola di aspettare la fine. Precedente simile: PR #79 durante l'osservazione di ICH-505.
