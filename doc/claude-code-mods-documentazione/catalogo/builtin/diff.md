# Built-in diff

Caso più ricco per una UI produttiva: fetch Git lazy, pane dock/inline, scroll e focus, keyboard actions, refresh dopo tool, polling HEAD e prompt context del file selezionato. Studiare separazione backend/diff/layout/views e tests. La baseline di confronto può essere session start, HEAD o merge-base. Non equivale a replay del solo ultimo turno. Un comando diff già registrato può far restare idle la copia caricata da sorgente.

Fonte ufficiale pinned: https://github.com/anthropics/claude-code/tree/2301018b1f61073c501a8e7a4813ef48c239163b/mods/diff

Il repository è proprietario (Commercial Terms of Service). Il codice integrale non è redistribuito. `strumenti/acquisisci_core.py` scarica opzionalmente i file pinned per lo studio locale, senza installare o eseguire mod. Il manifest conserva il tier previsto; non cambiare nome/tier per aggirare il modello di policy.

Stato di verifica: sorgenti e README letti, nessun runtime test eseguito.
