# Built-in telemetry

Provider di namespace tramite engine.create, contract types e consumers. Esempio utile per composition e ownership di una API aggiunta da una mod. È analytics first-party: non assumerne la disponibilità per plugin user o adottarlo come canale personale di telemetria. Analizzare provider optional e fallback dei consumer quando il namespace manca.

Fonte ufficiale pinned: https://github.com/anthropics/claude-code/tree/2301018b1f61073c501a8e7a4813ef48c239163b/mods/telemetry

Il repository è proprietario (Commercial Terms of Service). Il codice integrale non è redistribuito. `strumenti/acquisisci_core.py` scarica opzionalmente i file pinned per lo studio locale, senza installare o eseguire mod. Il manifest conserva il tier previsto; non cambiare nome/tier per aggirare il modello di policy.

Stato di verifica: sorgenti e README letti, nessun runtime test eseguito.
