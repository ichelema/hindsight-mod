# Benchmark del gate con e senza gli esiti dei comandi (ICH-598)

Misure del 2026-11-28, tra le 15:39 e le 16:25 UTC, sulla VPS (host `ov-beb073`), con Claude Code 2.1.332. Il
benchmark usa la mod usa-e-getta di ICH-194 (`spike/ich-194/mod`) con i lavori scritti da `spike/ich-598/esiti.ts`.
Tutte le 1800 risposte di luna vengono da `gpt-5.6-luna` (tranne una con errore) e tutte le 1200 di Jev da
`jev-1.14.0`, la versione su cui l'ADR 0014 ha scelto la soglia 0,49. Dati per finestra in `doc/benchmark-esiti/`:
solo id, numeri ed etichette. Decisione che ne segue: ADR 0031.

| Luna + Jev 0,49, mediana di 3 giri | Memorie corrette / falsi retain | Precisione / copertura | Intervallo nei giri |
|---|---|---|---|
| **con** gli esiti (oggi) | 31 / 10 | 76,7% / 46,3% | 31–33 / 9–14 |
| **senza** gli esiti | 31 / 10 | 75,6% / 46,3% | 31–33 / 10–12 |
| **nudo**: senza gli esiti e senza il paragrafo del prompt | 34 / 13 | 72,1% / 50,7% | 31–34 / 12–17 |

**Esito:** senza gli esiti il gate salva le stesse memorie corrette con gli stessi falsi retain. Togliere anche il
paragrafo del prompt che descrive la sezione rende il gate più permissivo su tutte le finestre.

## 1. Metodo

- **Dati:** le 200 finestre di `fixtures/jev2/windows.jsonl` con le etichette di `retain_labels.jsonl` (67 da salvare).
  55 finestre hanno la sezione `## Command outcomes`: 19 da salvare e 36 da scartare. La sezione sta sempre in testa e
  finisce con la riga vuota prima di `## Conversation (recent turns)`. Nessuna finestra supera 10.000 code point,
  quindi luna, che riceve gli ultimi 10.000, vede sempre la sezione intera.
- **Varianti:**
  - **con:** la finestra com'è, come il benchmark di ICH-194;
  - **senza:** la finestra senza la sezione; il resto è identico carattere per carattere;
  - **nudo:** come «senza», e in più `GATE_PROMPT` senza il paragrafo `The window may open with a "## Command outcomes"
    section: …` (557 caratteri in meno). Jev non riceve il prompt del gate: «nudo» usa il Jev di «senza».
- **Giri:** 3 per variante, con richieste identiche tra i giri; 1800 chiamate a luna e 1200 a Jev, concorrenza 4.
  I tre giri della variante «con» danno la variabilità tra i giri a parità di input.
- **Metriche:** quelle di ICH-194 (`spike/ich-194/analisi.ts`). Memorie corrette = finestre da salvare con verdetto
  `retain`; falsi retain = finestre da scartare con verdetto `retain`. Jev si applica ai `retain` di luna con il timeout
  di 5 s del legacy; un errore di Jev vale `skip`.

## 2. Gate su `jev2`

Mediana di 3 giri; tra parentesi memorie corrette / falsi retain.

| Configurazione | con | senza | nudo |
|---|---|---|---|
| luna da solo, 200 finestre | 42,7% / 86,6% (58 / 75) | 43,3% / 86,6% (58 / 76) | 39,5% / 94,0% (63 / 95) |
| luna + Jev 0,47, 200 finestre | 66,0% / 53,7% (36 / 18) | 71,4% / 52,2% (35 / 14) | 67,9% / 55,2% (37 / 17) |
| luna + Jev 0,49, 200 finestre | 76,7% / 46,3% (31 / 10) | 75,6% / 46,3% (31 / 10) | 72,1% / 50,7% (34 / 13) |
| luna da solo, 55 con esiti | 44,1% / 73,7% (14 / 17) | 40,6% / 68,4% (13 / 19) | 39,0% / 84,2% (16 / 25) |
| luna + Jev 0,49, 55 con esiti | 75,0% / 47,4% (9 / 3) | 80,0% / 42,1% (8 / 2) | 72,7% / 42,1% (8 / 3) |

- **Riproduzione di ICH-194:** il 2026-10-23 luna + Jev 0,49 dava 76,2% / 47,8% con 10 falsi; oggi «con» dà 76,7% /
  46,3% con 10 falsi.
- **Finestre che cambiano verdetto** (maggioranza dei 3 giri) rispetto a «con», con luna + Jev 0,49: 5 con «senza»
  (3 senza esiti), 10 con «nudo» (7 senza esiti). Con luna da solo: 18 con «senza» (10 senza esiti), 32 con «nudo»
  (21 senza esiti). Una finestra senza esiti ha lo stesso input in «con» e «senza»: quei cambi misurano la variabilità di luna.
- **Jev sulle 55 finestre con esiti:** senza la sezione il punteggio F1 scende in mediana di 0,015 (da −0,126 a +0,072);
  6 finestre attraversano la soglia 0,49.
- **Stesso verdetto di luna nei 3 giri:** 139 finestre con «con», 131 con «senza», 146 con «nudo».
- **Latenza del gate p50 / p95:** 5,9 / 8,8 s con «con», 5,8 / 9,0 s con «senza», 5,6 / 8,4 s con «nudo».
- **Errori:** nessuno con «con» e «senza»; una risposta di luna con errore con «nudo».

## 3. A parità di falsi retain

Per ogni numero massimo di falsi, le memorie corrette migliori sulla curva della soglia di Jev (da 0,30 a 0,70, passo
0,01; mediana dei giri per ogni soglia). La soglia di ciascun punto è in `riepilogo.json`, campo `parita_di_falsi`.

| Falsi al massimo | con | senza | nudo |
|---|---|---|---|
| 0 | 5 | 6 | 5 |
| 2 | 16 | 14 | 12 |
| 5 | 22 | 21 | 17 |
| 8 | 30 | 28 | 26 |
| 10 | 31 | 31 | 32 |
| 13 | 33 | 33 | 34 |
| 18 | 36 | 36 | 37 |

- **«senza» contro «con»:** sotto i 10 falsi «senza» salva da 2 memorie in meno a 1 in più, a 10 falsi le
  stesse. L'intervallo
  tra i giri di «con» a 0,49 è di 2 memorie (31–33): la differenza sta dentro la variabilità.
- **«nudo» contro «con»:** con pochi falsi «nudo» salva fino a 5 memorie in meno; le memorie in più arrivano solo con
  più falsi. Il paragrafo tiene luna prudente anche sulle finestre senza esiti; senza il paragrafo servirebbe una nuova
  soglia di Jev (ADR 0015).

## 4. Limiti del benchmark

- `jev2` ha 55 finestre con esiti, di cui 19 da salvare: una differenza di una memoria vale 5 punti di copertura su
  quel sottoinsieme.
- Le finestre «senza» sono quelle di `jev2` con la sezione tolta, non ricostruite dalla conversazione: dove il legacy
  aveva tagliato turni per fare spazio agli esiti, la mod terrebbe un po' più di storia. L'effetto non è misurato ed è
  probabilmente piccolo: il budget è di 10.000 caratteri e la sezione arriva al massimo a 1805.
- Il benchmark misura il gate, non il contenuto delle memorie salvate: non dice quanto testo dei comandi arriva in
  memoria con gli esiti.
- I numeri valgono per `gpt-5.6-luna` e `jev-1.14.0` del 2026-11-28 (`jev-latest` cambia nel tempo).

## 5. Comandi

Dalla radice del repo, sulla VPS, con `OPENAI_API_KEY` e `TYPESAFE_API_KEY` nell'ambiente:

```bash
bun spike/ich-598/esiti.ts prepara ~/.claude/tmp/ich598/giro 3     # 60 lavori: 3 giri × (luna con, senza, nudo + Jev con, senza)
bun spike/ich-194/bench.ts esegui ~/.claude/tmp/ich598/giro         # circa 45 minuti
bun spike/ich-598/esiti.ts analizza ~/.claude/tmp/ich598/giro      # scrive doc/benchmark-esiti/
```

Prova veloce prima del giro intero: `prepara <dir> 1 4` scrive i lavori di un giro sulle prime 4 finestre con esiti, e
`analizza` stampa i numeri senza scrivere `doc/`.

## 6. File

- `doc/benchmark-esiti/riepilogo.json`: metriche per configurazione, variante e insieme di finestre, con i giri e gli
  intervalli; curva della soglia; confronto a parità di falsi; finestre che cambiano; Jev; latenze; versioni.
- `doc/benchmark-esiti/gate.jsonl`: una riga per giro, variante e finestra (id, verdetto, motivo, latenza, F1 di Jev).
- Le risposte grezze restano fuori dal repo, in `~/.claude/tmp/ich598/giro/`.
