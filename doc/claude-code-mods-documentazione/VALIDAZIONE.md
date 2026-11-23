# Validazione del pacchetto

Stato controlli statici: **PASS**. Data: 10 ottobre 2026.

| Controllo | Numero |
|---|---:|
| json | 86 |
| python_syntax | 3 |
| plugin_entry | 26 |
| relative_import | 66 |
| marketplace_entry | 26 |
| local_link | 120 |
| mjs_syntax | 5 |
| reader_js_syntax | 1 |
| jsonl_record | 249 |
| upstream_identical_file | 202 |

## Limiti

Nessuna esecuzione dei plugin. Non effettuati validate/test CLI, typecheck contro tipi locali né smoke test live. I source files sono stati mantenuti identici ai checkout pinned e gli script propri sono stati controllati sintatticamente. La scansione import/hook è lessicale, non il validator ufficiale.

## Segnalazioni

Nessuna segnalazione nei controlli eseguiti.

## Distinzioni confermate

- Import Node nello script statusline esterno, non nel hooks module: esempi/community/mods/cache-clock/statusline/cache-clock.mjs → node:child_process
- Import Node nello script statusline esterno, non nel hooks module: esempi/community/mods/cache-clock/statusline/cache-clock.mjs → node:fs
- Import Node nello script statusline esterno, non nel hooks module: esempi/community/mods/cache-clock/statusline/cache-clock.mjs → node:path
- Import Node nello script statusline esterno, non nel hooks module: esempi/community/mods/cache-clock/statusline/cache-clock.mjs → node:url
