# Strumenti

La documentazione e gli esempi Apache/MIT sono già inclusi e utilizzabili offline. Questi script non installano plugin.

```bash
python3 strumenti/leggi_rag.py 'tool.call cancellation' --limit 5
python3 strumenti/verifica_integrita.py
```

Acquisizione **opzionale** dei quattro built-in e dei tipi pubblici core; richiede rete e git e lettura dei Commercial Terms della fonte:

```bash
python3 strumenti/acquisisci_core.py --dest ./core-pinned --confermo-termini
```

Non usare i tipi pubblici 2.1.277 come sostituti di quelli installati. Avviare una singola mod con --plugin-dir e ottenere i tipi della propria build, prima di typecheck. I tests community che estendono `.claude-plugin/types/tsconfig.json` attendono quei file generati e non sono autosufficienti senza Claude Code.
