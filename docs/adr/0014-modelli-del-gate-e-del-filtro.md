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
