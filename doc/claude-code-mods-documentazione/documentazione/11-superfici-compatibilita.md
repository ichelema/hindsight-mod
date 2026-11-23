# Superfici e degradazione controllata

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

Le mod sono pensate per terminal e Code tab di Desktop. Un host headless può eseguire la logica senza UI: una domanda interattiva può fallire, non essere una scelta implicita. VS Code e client remoti possono avere capacità diverse dai tipi pubblici storici.

La presenza di un nome nel tipo RenderSurface non prova il supporto corrente dell’intero workflow su quell’host. Nel test specificare la surface; nel runtime usare l’evento e resolve per scegliere gli elementi disponibili.

Raccomandazioni progettuali:

- Definire un contratto di capabilities, non una sola variabile “desktop”.
- Ogni comando utile deve avere una risposta testuale leggibile senza pane.
- Separare un dato non disponibile da un valore zero o da un successo.
- Evitare side effect nel render: aprire processi o interrogare servizi da eventi e background worker.
- Mantenere UI osservativa e policy separabili: una finestra non disegnata non deve essere interpretata come consenso.
- Validare ridimensionamento, focus perso, clear, resume, plugin disable, reload e disconnessione host.

Le demo upstream possono essere terminal-only anche quando l’API attuale supporta Desktop. Per ogni esempio consultare la scheda italiana e i controlli effettivi nel sorgente.

## Fonti

- [S13](https://code.claude.com/docs/en/plugins/mods/overview.md)
- [S17](https://code.claude.com/docs/en/plugins/mods/gallery.md)
