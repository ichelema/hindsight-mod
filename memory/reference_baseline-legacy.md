---
name: baseline-legacy
description: baseline di ICH-186 (2026-10-21, VPS): gate luna + Jev su jev2 76,7% / 49,3%, luna da solo circa 44%; hook del recall p50 2820 ms / p95 4218 ms; uso reale dal log; insidie del log, del benchmark e del recorder
metadata:
  type: reference
---

# Baseline del legacy (ICH-186)

Report con metodo e comandi: `doc/baseline-legacy.md`; script: `doc/baseline-legacy/`. Registrazioni:
tutte le 96 redatte in `fixtures/hs-golden/` (le 60 dei prompt reali per scelta dell'utente del
2026-10-22), gli originali in `~/.cache/trinity/hs-golden/hindsight-recall/` sulla VPS. Misure del
2026-10-21 sulla VPS, server 1.0.0, tag `legacy-baseline`.

- **Gate** (`gpt-5.6-luna` + Jev 0.47) su `jev2`, mediana di 3 giri: precisione 76,7%, copertura
  49,3%; 157 finestre su 200 con lo stesso verdetto nei tre giri. Senza Jev luna darebbe `retain` su
  circa 130 finestre con precisione del 44% circa; Jev ne toglie circa 86, di cui 23–24 da salvare.
  Latenza di luna p50 5,5 s, p95 8,4 s. È il riferimento del legacy per l'ADR di ICH-192.
- **Recall** sulla VPS, prompt reali, un bank: hook p50 2820 ms, p95 4218 ms; recall di Hindsight
  p50 769 ms, p95 1521 ms; il filtro OpenAI pesa circa due terzi. Costo fisso dell'hook 76 ms, il
  recorder aggiunge 5 ms. È il riferimento della domanda 4 di ICH-191.
- **Due bank:** il rerank Voyage con soglia 0.6 toglie tutti i risultati in 7 domande gold su 18;
  con un bank vale la soglia del server (0.45).
- **Uso reale** (dal 2026-08-10 al 2026-10-15): 680 recall, 193 verdetti del gate, nessun «sì» alle
  22 domande di salvataggio (16 scartate da un prompt nuovo).

Insidie trovate:

- Il log `/Dati/AI/Claude/Trinity/logs/hindsight-debug.log` della VPS contiene le righe del PC fino
  al 2026-09-28 23:46 UTC (copia della cartella Trinity, `stat %w`) e quelle della VPS dopo.
- I test unitari del legacy e `tools/hindsight-check.sh` scrivono nel log vero: bank
  `127.0.0.1:<porta>` e `t`, sessioni `e2e-sess`, `sess-gat` e `check-test`. Regole per toglierli in
  `doc/baseline-legacy/analizza-log.mjs`.
- `hindsight_retain_gate_bench.py --evaluate` ignora `--artifacts`: legge e scrive in
  `benchmark/artifacts/` accanto allo script. Per tenere gli output fuori da Trinity si lancia da una
  copia del tag (`git archive`).
- L'hook del recall va lanciato dal checkout di Trinity con `.git`: senza il remote `origin` il bank
  `auto` non riconosce Trinity e cerca un bank `Trinity` che non esiste.
- Il recorder copia nel record i file di stato della cache per intero (pending di altre sessioni,
  log fino a 5 MB): per un rilancio serve una `XDG_CACHE_HOME` temporanea, e una per gruppo di
  casi. Con una sola cache i record gold portavano in git i pending dei prompt reali eseguiti prima.
- Sulla VPS alcune sessioni giravano senza `TYPESAFE_API_KEY` nell'ambiente degli hook: 11 errori
  del gate, tutti di Jev.
