---
name: regole-porting
description: le 7 regole del porting Python → TS (mappa 1:1, parità HTTP, core puro, Python intatto, una issue per modulo, tipi generati, G1) e i 4 divieti
metadata:
  type: feedback
---

# Regole del porting

Valgono in ogni sessione della migrazione. Fonte: piano di migrazione (§Principi) e G1 di
`spec/00-macro.md` §6. Mappa dei file e comandi in `reference_comandi`.

1. **Mappa 1:1, architettura invariata.** Ogni `.py`/`.sh` del percorso hook ha un gemello TS con
   lo stesso nome in kebab-case. Stesse funzioni pubbliche, stessi confini, nessun refactoring: i
   miglioramenti vanno in issue `post-port`; un comportamento Python che sembra un bug si replica
   e si apre una issue `post-port`. Unica eccezione: le richieste HTTP passano dal client tipizzato
   di `src/hindsight/`, non da `urllib.request` a mano; il golden test verifica che restino identiche.
2. **Parità prima di tutto.** Un modulo è portato quando, con lo stesso input, produce le stesse
   chiamate HTTP (metodo, path, body normalizzato) e lo stesso output del Python.
3. **Core puro, `$` solo ai bordi.** La logica di dominio riceve porte iniettate (`HttpPort`,
   `StorePort`, `ClockPort`, `EnvPort`, `FsPort`, `ModelPort`); solo `hooks/register.ts` e gli
   adapter conoscono `$`.
4. **Python funzionante fino al cutover.** Nessun commit rompe gli hook Python. Il cutover è
   reversibile evento per evento: un commit con flag `off` e l'hook Python di nuovo in `hooks.json`.
5. **Una issue = una sessione = un branch.** Più di un modulo o più di ~400 righe Python: spezzare
   prima di iniziare. `hindsight_retain_gate.py` (916 righe) e il worker (2031) si spezzano per funzione.
6. **Tipi Hindsight generati, mai scritti a mano.** Fonte `doc/api/openapi-0.10.3.local.json`; si
   rigenerano solo col comando di `doc/api/endpoints.md`, sempre con `--default-non-nullable false`.
   Il `.d.ts` si **copia** in `src/hindsight/`. Un cambio di versione del server è una issue a sé.
7. **G1: niente logica nuova appoggiata al Python.** Esempio: al «Sì» del consenso la POST la fa la
   mod in TS (D3 di `spec/retain/us-01-domanda-consenso.md`).

## Divieti

- import di `claude-code` in `src/core`;
- `any` nei tipi Hindsight;
- modifiche alle fixture registrate (`fixtures/golden/`) e ai file in `doc/api/`;
- `$.process.run` (o flag del worker) verso il Python.

**Perché:** il Python è l'oracolo e il golden test è la prova di parità: un refactoring, un fix,
una fixture ritoccata o un tipo scritto a mano la invalidano. Il core senza `claude-code` resiste
agli aggiornamenti dell'API delle mod, che è giovane, e si testa con i fake; `any` spegne il
controllo che rende `limit` nel recall un errore di compilazione.

**Come applicare:** a ogni issue di porting e prima di ogni commit della mod. Se un passo richiede
di violare una regola o di toccare un secondo modulo: fermarsi, scrivere l'handoff, spezzare la issue.
