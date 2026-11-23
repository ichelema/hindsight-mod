# Claude Code Mods — knowledge base italiana

**Ricerca verificata al 10 ottobre 2026.** Mod TypeScript annunciate il 1° ottobre 2026. Materiale per progettare una mod complessa con eventi, UI, agent orchestration, persistency e integrazioni.

## Avvio rapido

1. Leggere [versioni e fonti](documentazione/02-versioni-e-fonti.md): tipi locali prima dei tipi GitHub.
2. Studiare [struttura](documentazione/03-struttura-e-workflow.md), [middleware](documentazione/04-eventi-middleware.md), [UI/stato](documentazione/05-ui-e-stato.md).
3. Usare [architettura](documentazione/12-architettura-mod-complessa.md) e i tre blueprint.
4. Aprire [catalogo](catalogo/INDICE.md), scegliere esempi per pattern e consultare sorgenti/test.
5. Dare all’agente [istruzioni](agente/SYSTEM-PROMPT.md), [brief](agente/BRIEF-MOD.md) e `rag/chunks.jsonl`.

## Contenuto

| Cartella | Materiale |
|---|---|
| documentazione | 19 guide italiane: API, lifecycle, UI, testing, packaging, policy e architettura |
| catalogo | Schede italiane di 26 mod e quattro built-in |
| esempi/ufficiali-playground | 3 plugin completi Anthropic: Blast Radius, Replay Theater, Token Weather |
| esempi/community | 23 mod MIT con source, contratti, tests, docs e immagini upstream |
| fonti | 40 fonti, URL, data, commit e hash di acquisizione |
| riferimenti | Indici lessicali API e nomi dei tipi pubblici |
| rag | Chunk JSONL e indici per retrieval locale |
| agente | Istruzioni e brief per sviluppo AI |
| strumenti | Ricerca locale, integrità e acquisizione opzionale del core pinned |

## Esempi complessi prioritari

- mission-control: correlazione agenti/tool/file, UI live, generazioni e sintesi AI.
- browser-lanes: scheduler browser tra subagent, ownership e recovery.
- switchboard: model routing, fallback, usage ledger e stato reactive.
- merge-gate: CI, review e decision workflow con UI ask.
- session-saver: persistenza, resume e origine dei prompt.
- built-in diff/sec-default: UI produttiva e policy per tier, analizzati e collegati a commit.

## Stato della verifica

Sorgenti acquisiti e catalogati; controlli statici e integrità riportati in `VALIDAZIONE.md`. Il CLI Claude non è disponibile nell’ambiente di ricerca: non si dichiara esecuzione dei test kit o compatibilità runtime certificata. I tre blueprint sono progetti originali, non plugin pronti.

Le fonti hanno autorità e versioni diverse. Il repository core osservato arriva a 2.1.296; i tipi pubblici riportano 2.1.277. Non sono una specifica uniforme. Gli snapshot sono pinned e non aggiornati automaticamente.

## Licenze e completezza

Sorgenti redistribuibili inclusi con licenze. Le guide web sono sintetizzate in italiano; built-in core proprietari e tipi integrali sono collegati, con helper opzionale. Non si può garantire un censimento di ogni mod esistente. Leggere [licenze e provenienza](LICENZE-E-PROVENIENZA.md) e [domande aperte](documentazione/19-domande-aperte.md).

Aprire `LEGGIMI.html` per la lettura offline con ricerca. Markdown e JSONL sono il formato primario per l’agente. Nessun codice di plugin viene eseguito aprendo l’HTML.
