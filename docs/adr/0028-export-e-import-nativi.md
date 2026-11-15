---
status: accepted
date: 2026-11-15
---

# Export e import con il transfer nativo del server, nel bank giusto

INTENTIONAL CHANGE.

**Oggi** (tag `legacy-baseline`):

- `tools/hindsight_export.py` scrive un JSON con il testo originale, il context, la data, i metadata e i tag di ogni
  documento di **un** bank, per default il core. Non salva i fatti, lo stato dei fatti (invalidati o cambiati a mano),
  le observation, `observation_scopes`, la config del bank con le mission, i mental model e le pagine;
- `tools/hindsight_import.py` rimanda ogni documento a `POST /memories`: il server ri-estrae i fatti con l'LLM (costo
  a ogni giro, fatti che possono cambiare, correzioni perse). Senza `update_mode` vale `replace`;
- l'import scrive per default nel **core**, anche quando il file viene da un altro bank (riga 127); `source_api_url`
  del file non si usa;
- lo scopo dichiarato è il cambio del modello degli embedding: export, cancellazione del bank, cambio del modello,
  import. Nessuno script cancella il bank.

**Con la mod** (`spec/diagnostica-export-import/spec.md`):

1. `/hindsight-export` usa `POST /banks/{bank}/transfer/export` e scarica l'archivio ZIP del server. L'archivio porta
   documenti, fatti, observation, config del bank con le mission, mental model e pagine;
2. `/hindsight-import` usa `POST /banks/{bank}/transfer/import`: il server ricalcola gli embedding con il modello attivo
   e non chiama l'LLM, quindi i fatti restano identici e l'import non costa token;
3. **export:** senza argomenti, il bank del progetto corrente (`retain_bank`, come i comandi dell'ADR 0024); nel repo
   di Trinity è il core. Un argomento sceglie un altro bank;
4. **import:** senza argomenti, ripristino nel bank da cui viene l'archivio; `--bank <nome>` sceglie un altro nome;
5. **bank esistente:** il ripristino non scrive mai in un bank che esiste. L'unione in un bank esistente chiede
   `--merge <bank>`, e un documento già presente resta com'è (`document_conflict=skip`);
6. la mod **non cancella mai un bank**. Per il cambio degli embedding l'utente cancella il bank vecchio a mano, fuori
   dalla mod.

**Prova sul server del 2026-11-15** (VPS, contratto 1.2.1):

- export di `hindsight-mod` (10 documenti) in meno di 1 s, 57 KB; del core (705 documenti) in 6 s, 29,4 MB;
- ripristino in un bank di prova in circa 4 s: 10 documenti, 43 fatti, 36 observation, 1 mental model, 5 pagine, le
  tre mission; un secondo ripristino sullo stesso nome riceve subito HTTP 400 («Target bank … already exists»);
- unione con `skip`: 10 documenti e 36 observation saltati, mental model e pagine senza doppioni;
- il bank di prova è stato cancellato con il consenso dell'utente.

**Conseguenze:**

- l'archivio è un formato del server: non si legge né si cambia a mano. Gli export JSON del legacy (due file di giugno
  2026 in Trinity) la mod non li legge;
- l'archivio supera il tetto di 4 MiB di `$.fs`, quindi la mod lo scarica e lo carica con `curl`;
- ogni export lascia anche una copia nello storage del server; il contratto 1.2.1 non ha un endpoint per toglierla;
- server e mod devono avere il transfer (`document_export_api` e `document_import_api` in `/version`).

**Decisione dell'utente del 2026-11-15** (spec di export e import, ICH-193), due domande: export nativo; regole della
scelta del bank. Scartati: il JSON dei testi con il re-retain, come oggi; l'import nel core per default.

**Perché:** lo scopo dell'export di oggi è il cambio degli embedding, e il transfer nativo lo copre senza perdere
fatti, correzioni, mission e pagine, e senza costi di LLM. L'import nel core per default sposta un progetto nel bank
sbagliato.
