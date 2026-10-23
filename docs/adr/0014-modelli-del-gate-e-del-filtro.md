---
status: proposed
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

| | luna | Haiku |
|---|---|---|
| Gate con Jev a 0.47 su `jev2` | precisione 69,2%, copertura 52,2%, 16 falsi `retain` | precisione 65,5%, copertura 53,7%, 19 falsi `retain` |
| Gate senza Jev | 43,6% / 86,6% | 44,1% / 85,1% |
| Latenza del gate p50 / p95 | 5,6 / 8,3 s | 4,6 / 6,4 s |
| Risposte non valide su 600 | 0 | 9 (3 JSON rotto per virgolette non escapate, 6 con più di 5 `durable_claims`) |
| Filtro, 18 domande gold: pertinenti tra le iniettate, perse | 28 su 41, 4 | 29 su 37, 3 |
| Latenza del filtro p50 / p95 | 1,9 / 3,4 s | 2,6 / 4,3 s |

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
- Soglie di Jev candidate: luna 0.49, Haiku 0.44 (ADR 0015).

**Conseguenze della scelta:**

- Haiku passa da `$.model.complete` con le credenziali della sessione: nessuna chiave API
  Anthropic e nessun `claude -p`. I limiti d'uso dell'abbonamento non sono documentati.
- `$.model.complete` non accetta uno schema JSON: la mod scrive lo schema nel prompt, valida la
  risposta e, se non è valida, non salva.
- Se Haiku vince sia il gate sia il filtro, la mod non usa più `OPENAI_API_KEY`. Altrimenti la chiave
  OpenAI va in `userConfig` come `sensitive`. `TYPESAFE_API_KEY` serve finché resta Jev.
- Un cambio di modello è un cambio di logica: la soglia di Jev si ricalibra (ADR 0015).

**Opzione scartata:** primo rilascio con i modelli di oggi (luna e Jev) e Haiku come issue
`evolve` dopo il rilascio.

**Rispetto al legacy:** righe ancora aperte in `doc/inventario-legacy.md`: `OPENAI_API_KEY`,
`TYPESAFE_API_KEY` e i valori di `retain_gate_model` e `recall_result_filter_model`. `api_json` e
`ask_jev` restano PRESERVE come ripiego.
