# Built-in sec-default

Policy middleware in tier privilegiato: protegge settings hooks, prompt, managed tool metadata e deny rules rispetto al tier user. Legge policy e gestisce failure closed. next.to richiede tier organizzativo: copiare il plugin con --plugin-dir non gli assegna lo stesso ruolo. Studiare tests su override policy, provider e plugin.register. Non aggiunge automaticamente nuove regole di business.

Fonte ufficiale pinned: https://github.com/anthropics/claude-code/tree/2301018b1f61073c501a8e7a4813ef48c239163b/mods/sec-default

Il repository è proprietario (Commercial Terms of Service). Il codice integrale non è redistribuito. `strumenti/acquisisci_core.py` scarica opzionalmente i file pinned per lo studio locale, senza installare o eseguire mod. Il manifest conserva il tier previsto; non cambiare nome/tier per aggirare il modello di policy.

Stato di verifica: sorgenti e README letti, nessun runtime test eseguito.
