---
status: accepted
date: 2026-11-28
---

# Esiti dei comandi fuori dal retain

INTENTIONAL CHANGE.

**Oggi:** il legacy calcola gli esiti dei comandi Bash della finestra (`command_outcome`, `_command_names`,
`_command_name` e `_clip` in `doc/inventario-legacy.md`, PRESERVE): una riga breve per comando con le prove (righe di
test, prima e ultima riga di un comando fallito). Gli esiti vanno in testa al contenuto, nella sezione
`## Command outcomes`, fino a 2000 caratteri, e li ricevono gate, Jev e POST a Hindsight. Una riga dell'output con un
segreto dell'insieme largo (`OUTCOME_SECRET_PATTERNS`) si scarta, e un comando con un segreto diventa un segnaposto.

**Decisione dell'utente del 2026-11-28** (ICH-598): la mod non calcola gli esiti e non legge i risultati dei tool. Il
contenuto non ha la sezione `## Command outcomes`. Il resto della finestra non cambia: dialogo e, con
`retain_tool_calls` acceso, file modificati e comandi notevoli. `GATE_PROMPT` resta uguale al legacy, compreso il
paragrafo che descrive la sezione: dice «may open», quindi resta corretto.

**Perché:**

1. L'output di un comando è testo non fidato: la prima e l'ultima riga di un comando fallito possono contenere un
   messaggio d'errore, il contenuto di un file o la risposta di un server. Quel testo va al modello del gate, resta in
   una memoria permanente e il recall lo reinietta nelle sessioni dopo.
2. Le prove sono stato effimero (`5 passed` vale per un commit). Il dialogo di Claude di solito riporta già l'esito
   che conta.
3. Il porting si riduce: sparisce il §5 della spec del retain (tokenizer stile `shlex`, comandi di sola lettura,
   `OUTCOME_TEST_LINE`, 31 + 60 vettori). Spariscono anche `hasOutcomeSecret`, i pattern W6–W11 e il loro costo
   quadratico (`hasOutcomeSecret('eyJ-'.repeat(50000))` circa 1,5 s, review di ICH-526).

**Condizione, misurata:** il benchmark del gate senza gli esiti non salva meno memorie corrette, a parità di falsi
retain, oltre la variabilità tra i giri. Il 2026-11-28 sulla VPS, con 3 giri sulle 200 finestre di `jev2` (55 con gli
esiti), `gpt-5.6-luna` e `jev-1.14.0`, luna + Jev 0,49 (ADR 0014) dà 31 memorie corrette e 10 falsi retain con gli esiti
e 31 e 10 senza (`doc/benchmark-esiti.md`). Con meno falsi la differenza è di 1 o 2 memorie, dentro l'intervallo tra i
giri.

**Opzioni scartate:**

- lasciare gli esiti come oggi: stessi numeri, ma testo non fidato ed effimero in memoria e tutto il porting del §5;
- metterli sotto `retain_tool_calls` (spento di default): lascerebbe tutto il porting del §5 per una funzione spenta;
- togliere anche il paragrafo da `GATE_PROMPT`: il gate diventa più permissivo su tutte le finestre, anche senza esiti
  (34 memorie corrette e 13 falsi a 0,49; luna da solo passa da 75 a 95 falsi), e servirebbe una nuova soglia di Jev
  (ADR 0015).

**Rispetto al legacy:** in `doc/inventario-legacy.md` `command_outcome`, `_command_names`, `_command_name` e
`_first_operand` passano da PRESERVE a REMOVE, `_clip` resta PRESERVE per il ritiro e l'insieme largo di
`lib/hindsight_secrets.py` passa a REMOVE. Cambiano il punto 1 dell'ADR 0013 e la riga
sull'insieme largo dell'ADR 0022.
