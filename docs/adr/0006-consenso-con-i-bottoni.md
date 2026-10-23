---
status: accepted
date: 2026-10-21
---

# Consenso con i bottoni Sì / No, casi in un config

Il consenso passa sempre dai bottoni Sì / No della mod, mai dalla chat, in tutti e tre i casi:
salvataggio di una memoria, ritiro di una memoria smentita, memorie medium del recall. Nessun
elemento del consenso entra nel contesto del modello. Dove compaiono i bottoni: ADR 0008. Quanto
resta aperta la domanda: ADR 0007.

I casi in cui chiedere stanno in un config per tipo di memoria. I default rifanno il comportamento
di oggi:

```jsonc
{
  "recall": { "high": "use", "medium": "ask" },       // high: use | ask; medium: ask | use | drop
  "retain": { "sure": "save", "uncertain": "ask" },   // sure: save | ask; uncertain: ask | drop
  "invalidate": { "contradicted": "ask" }             // ask | keep
}
```

- «Incerto» vuol dire verdetto `uncertain` del gate oppure context mancante.
- Le memorie low cadono sempre; con almeno una high (o un bypass) le medium cadono, come oggi.
- `keep` lascia valida la memoria vecchia, senza domanda.
- Mancano apposta due valori: salvare un incerto senza chiedere e ritirare senza chiedere.

**Senza interfaccia la domanda salta e la mod non salva niente.** La mod mostra il consenso solo se
la sessione è interattiva (`isInteractive`) e il turno non ha `agentId`, cioè non è di un
subagente. Negli altri casi (`claude -p`, subagenti) non scrive niente nello store (spike ICH-191,
`doc/spike-ich191.md` §6).

**Perché:** oggi la domanda entra nel contesto quattro volte (istruzione del gate in
`additionalContext`, domanda nella risposta di Claude, prompt «sì», conferma). Inoltre la risposta
costa un prompt, e ogni prompt diverso da sì/no scarta la memoria. Nell'uso reale il gate ha dato
28 `uncertain` su 193 verdetti (`doc/baseline-legacy.md` §1).

**Rispetto al legacy:** il canale è un meccanismo (REPLACE: `consent_decision` e le funzioni del
consenso in chat). Con i default la logica resta quella di oggi. Un valore non di default cambia la
logica quando l'utente lo sceglie: questa ADR lo ammette. Fonti: `spec/retain/us-01-domanda-consenso.md`
D1 e D4; `doc/inventario-legacy.md`, «Matrice approvata».
