# Limiti operativi essenziali

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

| Vincolo | Valore documentato |
|---|---|
| Tempo proprio di hook | 10 s; prompt.edit 50 ms |
| Error handler .catch | 1 s |
| session.end complessivo | budget SessionEnd, default 1,5 s |
| process.run | default 30 s, massimo 10 min |
| model.complete output | default 1024 token, massimo 64.000 o limite modello |
| fs.read/write | 4 MiB per file |
| store | 4 MiB JSON complessivo |
| session.messages | 4096 voci più recenti |
| Test | 5 s salvo timeoutMs |
| Nome command/tool/pane/agent | fino a 64 caratteri |

L’attesa in `next` e nelle API non conta come tempo proprio, eccetto clock.sleep. Una promise privata in attesa di una persona può far scadere il guard. I render invalidation sono coalesced/throttled; non equivalgono a un frame clock garantito.

Raccomandazione: mantenere backpressure esplicita, ring buffer limitati, output troncati con contatori e timeout per ogni sorgente. Per una mod complessa usare risorse esterne per archivi voluminosi, mantenendo nello store solo metadati e indici. Questi valori sono un inventario dello snapshot, da riconfermare all’upgrade.

## Fonti

- [S15](https://code.claude.com/docs/en/plugins/mods/reference.md)
