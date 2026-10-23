---
name: benchmark-ich194
description: benchmark ICH-194 del 2026-10-23 dentro una mod (Haiku in abbonamento e via API contro luna su gate e filtro, Jev): numeri, soglie candidate, costi, deriva di jev-latest, strumenti in spike/ich-194 e loro insidie
metadata:
  type: reference
---

# Benchmark dei modelli (ICH-194)

Rapporto: `doc/benchmark-modelli.md`; dati per finestra in `doc/benchmark-modelli/`; codice in
`spike/ich-194/` (mod esecutrice, `core.ts`, `analisi.ts`, `bench.ts`, test). Misure del 2026-10-23
sulla VPS, Claude Code 2.1.309, mediana di 3 giri.

| | luna | Haiku 5.5 `low`, abbonamento | Haiku 5.5 `low`, API con schema nativo |
|---|---|---|---|
| Gate + Jev 0.47 su `jev2` | 69,2% / 52,2% | 65,5% / 53,7% | 74,4% / 43,3% |
| Gate senza Jev | 43,6% / 86,6% | 44,1% / 85,1% | 46,7% / 64,2% |
| Latenza gate p50 / p95 | 5,6 / 8,3 s | 4,6 / 6,4 s | 2,2 / 3,1 s |
| Filtro: pertinenti iniettate, perse | 28/41, 4 | 29/37, 3 | 27/33, 5 |
| Soglia Jev candidata (ADR 0015) | 0.49 | 0.44 | 0.42 |
| Costo di una chiamata del gate | fino a 0,0012 $ | quota dell'abbonamento | 0,00068 $ |

Scelta dell'utente (2026-10-23): gate luna + Jev 0.49, filtro Haiku via API (ADR 0014 e 0015).

Fatti:

- **`jev-latest` cambia.** Il 2026-10-23 risponde `jev-1.14.0` ed è più permissivo del 2026-10-21:
  luna + Jev scende da 76,7% a circa 69–70% di precisione con gli stessi verdetti di luna. Una
  soglia vale per una versione di Jev; la versione del 2026-10-21 non è registrata da nessuna parte.
  Tra tre giri dello stesso giorno Jev cambia decisione solo su 11 finestre su 200.
- Il vantaggio di Haiku di ICH-170 (72,2% contro 54,9% su `jev`) non si ripete su `jev2`: l'addendum
  era adattato a `jev`.
- Haiku senza schema strict: 9 risposte non valide su 600: 3 JSON rotto (virgolette non escapate
  dentro `durable_claims`), 6 con più di 5 `durable_claims`. La mod deve controllare lo schema scritto
  nel prompt (`erroreSchema` in `spike/ich-194/core.ts`), non solo le regole del legacy.
- Token di uscita di Haiku fino a 1462: con `maxTokens` 1024 (default) l'11% sarebbe tagliato.
  654 chiamate a `$.model.complete` senza limiti d'uso.
- **Haiku via API** (`$.http.fetch` verso `/v1/messages`, `output_config.format` json_schema ed
  `output_config.effort: "low"`): l'API rifiuta `maxItems` con un 400, quindi lo schema inviato non
  lo ha e la mod lo controlla dopo (3 risposte su 600 con più di 5 claim). Ragiona molto meno
  dell'abbonamento (uscita p50 311 contro 759 token, thinking in 3 risposte su 600) ed è più
  prudente. La chiave passa alle sessioni come `ICH194_ANTHROPIC_API_KEY`: con `ANTHROPIC_API_KEY`
  Claude Code userebbe l'API anche per la sessione.
- Costi misurati dai campi `usage`: luna riceve 2.800 token per chiamata del gate (l'86% dalla
  cache di OpenAI) e ne produce 514 (306 di ragionamento); Haiku via API 5.208 e 311. Listino di
  luna da siti di terze parti (0,20 $ / 1,20 $ per milione), di Haiku 5.5 ufficiale (0,10 $ / 0,50 $).
- Jev riceve la finestra intera (luna gli ultimi 10.000 code point): il suo punteggio non dipende dal
  modello del gate, quindi si calcola una volta per finestra.
- Il filtro del legacy ha il prompt di sistema in **italiano** (`FILTER_PROMPT`), il gate in inglese.
- Testi esatti del legacy in `spike/ich-194/testi.ts` e fatti in `spike/ich-194/LEGACY.md`, con i
  vettori di prova in `spike/ich-194/test/vettori-legacy.json`: servono anche a ICH-193.

Insidie degli strumenti:

- `$.fs.read` legge al massimo 4 MiB: i lavori del gate sono divisi in blocchi da 50 finestre.
- `prompt.submit` può aspettare decine di secondi di chiamate `$` (provato fino a 80 s) senza
  toccare il budget: un lavoro intero gira in una sola sessione `claude -p`.
- Il driver fissa il percorso reale di `claude` all'avvio: un aggiornamento durante il giro non
  cambia versione.
- `doc/benchmark-modelli/` contiene solo id, numeri ed etichette; le risposte grezze restano in
  `~/.claude/tmp/ich194/giro/`.
