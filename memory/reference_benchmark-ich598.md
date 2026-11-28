---
name: benchmark-ich598
description: benchmark ICH-598 del 2026-11-28 (gate luna + Jev con e senza gli esiti dei comandi, e senza il paragrafo del prompt): numeri, effetto del paragrafo, strumenti in spike/ich-598 e loro insidie
metadata:
  type: reference
---

# Benchmark del gate con e senza gli esiti (ICH-598)

Rapporto: `doc/benchmark-esiti.md`; dati per finestra in `doc/benchmark-esiti/`; codice in `spike/ich-598/esiti.ts`,
che scrive i lavori per la mod di ICH-194 (`spike/ich-194/mod`). Misure del 2026-11-28 sulla VPS (host `ov-beb073`),
Claude Code 2.1.332, mediana di 3 giri, `gpt-5.6-luna` e `jev-1.14.0` in tutte le risposte. Decisione: ADR 0031.

| luna + Jev 0,49 | Corrette / falsi su 200 | Entro 5 falsi | Su 55 con esiti |
|---|---|---|---|
| con gli esiti | 31 / 10 | 22 | 9 / 3 |
| senza gli esiti | 31 / 10 | 21 | 8 / 2 |
| senza esiti e senza paragrafo del prompt | 34 / 13 | 17 | 8 / 3 |

Fatti:

- **Il paragrafo di `GATE_PROMPT` sulla sezione `## Command outcomes` cambia il gate su tutte le finestre.** Senza il
  paragrafo luna da solo passa da 75 a 95 falsi retain; delle 32 finestre che cambiano verdetto 21 non hanno esiti.
  Un cambio del prompt del gate vale una nuova scelta della soglia di Jev (ADR 0015).
- La variante con esiti riproduce ICH-194: 76,7% / 46,3% con 10 falsi contro 76,2% / 47,8% del 2026-10-23. Con
  `jev-1.14.0` invariato la soglia 0,49 dell'ADR 0014 resta valida.
- Variabilità tra i giri con input identico: 31–33 memorie corrette e 9–14 falsi a 0,49; con luna da solo cambiano
  verdetto di maggioranza 10 finestre senza esiti, cioè con lo stesso input.
- Le 55 finestre con esiti hanno la sezione sempre in testa, chiusa dalla riga vuota prima di
  `## Conversation (recent turns)`; nessuna finestra supera 10.000 code point. Jev senza la sezione scende in mediana
  di 0,015.
- Il giro intero (60 lavori, 1800 chiamate a luna e 1200 a Jev) dura circa 45 minuti: la catena di luna va in serie.

Insidie degli strumenti:

- Il prompt di sistema del gate contiene la stringa `Command outcomes`: per controllare che una finestra non abbia la
  sezione guarda il messaggio `user`, non il corpo intero della richiesta.
- `bun spike/ich-194/bench.ts esegui` riconosce la catena dal nome del lavoro (`luna`, `haiku`, `jev`): i lavori di
  `esiti.ts` si chiamano `gate-luna-<variante>-gN-pM` e `jev-<variante>-gN-pM` e non serve cambiare `bench.ts`.
- La mod dello spike funziona ancora con Claude Code 2.1.332; prima di un giro intero lancia la prova
  `prepara <dir> 1 4`.
- Le diagnostiche LSP su `spike/ich-598/esiti.ts` (`node:fs`, `process`, `import.meta.main`) vengono dalla mancanza di
  un `tsconfig` con i tipi di Bun, come per `spike/ich-194/bench.ts`: lo script gira con `bun`.
