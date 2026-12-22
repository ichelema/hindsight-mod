---
status: accepted
date: 2026-11-15
---

# Diagnostica in sola lettura, con le chiavi provate e sei controlli corretti

INTENTIONAL CHANGE.

**Oggi** `tools/hindsight-check.sh` (tag `legacy-baseline`) si chiama diagnostica ma cambia il server:

- a ogni lancio con il retain acceso salva sul core un documento finto `check-1234-<hash>` (righe 158-254), di cui il
  server estrae i fatti con l'LLM. Il 2026-11-15 il core ne ha 3;
- lancia `hindsight-mental-models.sh seed`, che crea i mental model mancanti (riga 327);
- prova il recall con l'hook vero, filtro LLM compreso (righe 138-156); il gate del retain parla con un OpenAI finto,
  quindi nessuna chiave dei modelli viene provata in modo diretto;
- guarda solo il core, con il nome `trinity-project` scritto nel codice (righe 15, 48).

**Con la mod** (`spec/diagnostica-export-import/spec.md`), `/hindsight-check`:

1. **legge e basta.** Nessun retain, nessun seed, nessuna scrittura di config, mental model o pagine. Il recall di
   prova è una lettura. Quando manca qualcosa, la riga del controllo nomina il comando che lo sistema
   (`/hindsight-mission`, `/hindsight-mental-models seed`, `/hindsight-mental-models seed-pages`,
   `/hindsight-mental-models refresh <id>`);
2. **prova ogni chiave impostata** con una chiamata minima vera al suo servizio: OpenAI e Anthropic con la lettura del
   modello configurato, Voyage con un rerank di un documento, TypeSafe con una domanda di Jev. Le chiamate non scrivono
   memorie;
3. **guarda il core e il bank del progetto corrente** (`retain_bank` della fondamenta §7), quando sono diversi;
4. **corregge sei controlli** che oggi danno un esito sbagliato:

| Difetto di oggi | Con la mod |
|---|---|
| recall e `min_scores` danno OK con una risposta d'errore JSON, perché `.get('results', [])` vale 0 (righe 62-63, 76-77) | OK solo con stato 2xx e `results` lista |
| `/health` e i tag del core accettano anche 404 (riga 50) | `/health` vuole 200 con `status` `healthy`; un bank vuole 200 |
| il seed risulta «idempotente» con il server spento: stdout vuoto, zero righe `+ creato` (riga 327) | il controllo dei mental model legge la lista dal server; un errore è KO |
| `show user-profile` supera i 200 byte anche con il contenuto vuoto (righe 334-335) | il contenuto deve essere non vuoto |
| il tag `claude-code` si cerca solo tra i primi 20 tag (righe 87-90) | il tag si cerca per nome con `q` |
| la prova del recall vuole `hookSpecificOutput`, che l'hook emette solo con memorie pertinenti alla query di prova (riga 150) | il recall è OK con una risposta valida, anche senza memorie |

**Conseguenze:**

- la diagnostica non prova più il salvataggio fino in fondo: lo provano i test della mod e l'Inspector
  `/hindsight-debug`, che mostra ogni retain vero;
- le mission controllate sono le tre che `/hindsight-mission` manda (`retain_mission`, `reflect_mission`,
  `observations_mission`); oggi il controllo guarda solo le prime due;
- i mental model del bank del progetto si controllano con le definizioni della config effettiva (`mental_models`,
  `knowledge_pages`), non con tre id scritti nel codice; quelli iniettati a inizio sessione con
  `mental_models_inject_ids`, sui bank di `mental_model_inject_banks` (dall'ADR 0040 il bank del progetto, prima il core);
- con il server spento i controlli che lo chiamano si saltano, invece di dare un KO ciascuno;
- i 3 documenti `check-1234-…` già nel core restano: li toglie, se l'utente vuole, il ticket di passaggio.

**Decisione dell'utente del 2026-11-15** (spec della diagnostica, ICH-193). Scartati: una diagnostica che salva un
documento di prova e crea i mental model mancanti, come oggi; il solo controllo che le chiavi non siano vuote, che dà
per buona una chiave revocata.

**Perché:** una diagnostica deve poter girare quante volte serve senza sporcare la memoria. Il tuo «Sì» resta l'unico
modo per salvare una memoria (ADR 0006). Una chiave sbagliata oggi si scopre tardi, da un errore del gate o del filtro.
