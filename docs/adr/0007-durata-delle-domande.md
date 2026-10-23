---
status: accepted
date: 2026-10-23
---

# Durata delle domande di consenso: niente TTL, scarto a fine sessione, attesa per il recall

INTENTIONAL CHANGE. Decisioni del 2026-10-21 (ICH-190) e del 2026-10-23 (ICH-192).

**Oggi:**

- un prompt diverso da sì/no scarta la domanda di salvataggio (W:1607-1623) o di ritiro
  (G:892-897, W:1662-1671), con un avviso;
- la domanda scade dopo 900 s (`RETAIN_PENDING_TTL`, G:649 e G:746); anche il ritiro usa lo stesso
  TTL (G:881), e i ritiri rinviati scadono (W:889-917, W:933);
- con sole memorie medium, Claude risponde senza memorie e chiude con la domanda; le memorie entrano
  con il prompt «sì» successivo; la domanda scade dopo `recall_pending_ttl`, 900 s (REC:75, 248,
  258, 399-412).

**Con la mod:**

1. **Salvataggio e ritiro.** La domanda resta aperta finché l'utente risponde, anche dopo altri
   prompt. Più domande stanno in fila («1 di 3»). Un ritiro che arriva mentre c'è già una domanda va
   in fila. Niente TTL.
2. **Fine sessione.** Le domande senza risposta si scartano, con avvisi:
   - riga di stato «Hindsight: N domande aperte»;
   - con domande aperte il primo `/exit` si ferma e mostra il pannello «Se esci, vengono
     scartate»; il secondo `/exit` esce (provato nello spike ICH-191, `doc/spike-ich191.md` §7);
   - dopo Ctrl+C, terminale chiuso o crash, la sessione dopo mostra un avviso.
3. **Memorie medium del recall (2026-10-23).** In `prompt.submit` la mod trattiene il prompt e apre
   il pannello con le memorie medium e Sì / No. Con Sì il prompt parte con le memorie; con No parte
   senza. Senza risposta entro 60 s il prompt parte senza memorie. Il pannello aperto mentre parte il
   prompt della persona compare a ogni larghezza (spike §7), quindi questa domanda non usa mai la
   fascia. Questa regola sostituisce quella del 2026-10-21, «la domanda del recall vale fino al
   prompt dopo».

**Perché:**

- Con i bottoni la risposta non costa un prompt. Un prompt nuovo quindi non è più una risposta
  implicita, e il TTL serviva solo al canale in chat.
- Per il recall, l'attesa fa servire le memorie al prompt per cui il recall le ha trovate. Il costo
  è un'attesa in circa 1 prompt su 21: nell'uso reale ci sono state 26 domande sulle memorie
  medium su 541 recall con il filtro (`doc/baseline-legacy.md` §1, senza gli eventi dei test).

**Opzione scartata (recall):** domanda aperta fino al prompt dopo, con le memorie nel prompt
successivo, che può parlare d'altro.

**Righe INTENTIONAL CHANGE** (`doc/inventario-legacy.md`): W `_consent_output`,
`_invalidate_output`, `defer_invalidation`, `ask_deferred_invalidation`; G `handle_retain_consent`,
`handle_invalidate_consent`; la chiave `recall_pending_ttl`. Test del legacy che fissano il
comportamento di oggi: `ConsentTests.test_negative_and_new_prompt_discard`,
`ConsentTests.test_discard_returns_preview`, `WorkerGateTests.test_retain_at_prompt_new_prompt_sets_notice`,
`InvalidationTests.test_deferred_invalidation_expires_after_ttl`.
