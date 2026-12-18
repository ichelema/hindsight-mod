---
status: accepted
date: 2026-10-23
---

# Modelli del gate e del filtro: prima il benchmark, poi la scelta

Decisione dell'utente del 2026-10-23: il modello del gate e quello del filtro del recall si
scelgono dopo un benchmark. ICH-194 ricostruisce il benchmark dentro una mod e misura:

- **gate:** `claude-haiku-5-5` con effort `low`, prompt di produzione in inglese più l'addendum
  (`spec/spec.md` §5.2), contro `gpt-5.6-luna`, sulle 200 finestre di `jev2`, con e senza Jev;
- **filtro:** Haiku contro luna sulle 18 domande gold (risultato indicativo).

ICH-193 (spec) aspetta il risultato. I numeri di ICH-194 aggiornano questa ADR; la scelta resta
all'utente, che porta l'ADR ad `accepted`.

**Fatti di partenza:**

- luna + Jev su `jev2`: precisione 76,7%, copertura 49,3% (ICH-186, mediana di 3 giri);
- ICH-170: Haiku 72,2% contro luna 54,9% su 117 finestre di `jev`, senza Jev; il prompt di Haiku è
  stato messo a punto sulle stesse 117 finestre;
- Haiku non è mai stato misurato su `jev2` né insieme a Jev;
- gli strumenti di ICH-170 non esistono più.

**Risultati di ICH-194 (2026-10-23)**, mediana di 3 giri, rapporto in `doc/benchmark-modelli.md`:

| | luna | Haiku in abbonamento | Haiku via API (variante) |
|---|---|---|---|
| Gate con Jev a 0.47 su `jev2` | 69,2% / 52,2%, 16 falsi `retain` | 65,5% / 53,7%, 19 falsi | 74,4% / 43,3%, 10 falsi |
| Gate senza Jev | 43,6% / 86,6% | 44,1% / 85,1% | 46,7% / 64,2% |
| Gate alla soglia di Jev candidata, intero `jev2` | 0.49: 76,2% / 47,8%, 10 falsi | 0.44: 66,2% / 64,2%, 22 falsi | 0.42: 69,8% / 55,2%, 16 falsi |
| Latenza del gate p50 / p95 | 5,6 / 8,3 s | 4,6 / 6,4 s | 2,2 / 3,1 s |
| Risposte non valide su 600 | 0 | 9 (3 JSON rotto per virgolette non escapate, 6 con più di 5 `durable_claims`) | 3 (più di 5 `durable_claims`) |
| Filtro, 18 domande gold: pertinenti tra le iniettate, perse | 28 su 41, 4 | 29 su 37, 3 | 27 su 33, 5 |
| Latenza del filtro p50 / p95 | 1,9 / 3,4 s | 2,6 / 4,3 s | 1,5 / 3,5 s |
| Costo di 600 chiamate del gate | fino a 0,71 $ | quota dell'abbonamento | 0,41 $ |

Valori come precisione `retain` / copertura.

- La mod riproduce il legacy: luna da solo dà i numeri della baseline. luna + Jev ha 7,5 punti di
  precisione in meno della baseline (69,2% contro 76,7%) perché `jev-latest` (oggi `jev-1.14.0`) è
  diventato più permissivo dal 2026-10-21; il Jev di oggi sui verdetti di luna della baseline dà
  70,0% / 52,2%.
- Sul gate luna è un po' più preciso su `jev2` (3,7 punti con Jev) e il vantaggio di Haiku di
  ICH-170 non si ripete. Haiku è più veloce e varia di più tra i giri (precisione con Jev dal 61,0%
  al 69,1%).
- Sul filtro Haiku inietta meno memorie e più pertinenti, ma è più lento.
- 654 chiamate a Haiku con `$.model.complete`: nessun limite d'uso, nessun errore. Le risposte del
  gate arrivano a 1462 token di uscita: serve un `maxTokens` sopra il default di 1024.
- Soglie di Jev candidate: luna 0.49, Haiku 0.44, Haiku via API 0.42 (ADR 0015).
- **Haiku via API** (variante chiesta dall'utente, fuori dal vincolo «nessuna chiave Anthropic»):
  `$.http.fetch` verso l'API Messages con lo schema in `output_config.format` (senza `maxItems`,
  che l'API rifiuta) ed effort `low`. È più prudente e più veloce di Haiku in abbonamento e ragiona
  molto meno (token di uscita p50 311 contro 759). Alla soglia candidata di ciascuno resta sotto
  luna + Jev 0.49. Schema imposto, quantità di thinking e blocco di identità di Claude Code cambiano
  insieme: il benchmark non dice quale causa pesa di più.

**Decisione dell'utente (2026-10-23)**, dopo il benchmark:

- **gate:** `gpt-5.6-luna` + Jev con soglia 0.49 (ADR 0015), con `$.http.fetch` e lo schema strict
  di OpenAI come oggi;
- **filtro del recall:** `claude-haiku-5-5` via API Anthropic (`/v1/messages`) con `$.http.fetch`,
  effort `low`, schema in `output_config.format` e scritto nel prompt, come nel benchmark
  (`httpFiltroHaikuApi` in `spike/ich-194/core.ts`). Lo schema del filtro non ha `maxItems`: l'API
  lo applica intero.

Nel gate luna + Jev 0.49 salva più memorie giuste a parità di memorie sbagliate. Nel filtro Haiku
via API mette meno memorie non pertinenti nel prompt (6 contro 13 di luna) e ha la p50 più bassa
(1,5 s contro 1,9 s), con una memoria pertinente persa in più (5 contro 4). L'utente accetta una
chiave API Anthropic solo per il filtro: cambia la decisione del 2026-10-21 che la escludeva
(`doc/inventario-legacy.md`, punto 3).

**Conseguenze della scelta:**

- Tre chiavi in `userConfig` come `sensitive`: OpenAI per il gate, TypeSafe per Jev, Anthropic per
  il filtro. La chiave Anthropic non va esportata come `ANTHROPIC_API_KEY`: Claude Code userebbe
  l'API anche per la sessione.
- `$.model.complete` non serve né al gate né al filtro.
- Il filtro controlla la risposta come il legacy (numero e indici delle classificazioni,
  `confidence`, `reason`); ogni errore o risposta non valida dà il fail-open di oggi. Dal 2026-12-18 i candidati hanno
  le etichette `0..n-1` al posto della posizione nei risultati (ADR 0039, ICH-774).
- `$.http.fetch` non ha timeout: il timeout del filtro (10 s) si applica con `Promise.race`, come
  per luna.
- La soglia 0.49 è misurata con `jev-1.14.0`; `jev-latest` può cambiare versione (ADR 0015).

**Opzioni scartate:**

- Haiku in abbonamento (`$.model.complete`): nel gate meno preciso di luna, nel filtro più lento
  (p50 2,6 s);
- Haiku via API nel gate: a parità di memorie sbagliate salva meno memorie giuste di luna + Jev 0.49;
- primo rilascio con i modelli di oggi (luna e Jev) e Haiku come issue `evolve` dopo il rilascio.

**Rispetto al legacy:** `retain_gate_model` resta `gpt-5.6-luna`; `recall_result_filter_model`
diventa `claude-haiku-5-5`, con la chiamata all'API Anthropic. `OPENAI_API_KEY` e
`TYPESAFE_API_KEY` passano a `userConfig` (REDESIGN in `doc/inventario-legacy.md`). `api_json`
resta per il gate, `ask_jev` per Jev.
