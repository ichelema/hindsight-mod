# Ripresa del lavoro — Memory Mod `trinity-memory`

> Si **riscrive alla fine di ogni sessione** e si legge all'inizio della successiva: lo importa
> `CLAUDE.md`. Dice solo dove siamo e cosa fare adesso. Il piano sta in `PLAYBOOK.md`, il lavoro su
> Linear, la conoscenza in `memory/`.

Ultimo aggiornamento: 2026-10-16 · Sessione: trinity-92 · Milestone corrente: **M0 — Evidence**

## Dove siamo

- **Piano unico:** `PLAYBOOK.md`: decisioni §1, fasi §6, ciclo per issue §10, prompt del primo incarico in fondo.
- **Linear:** progetto «Hindsight-mod» (https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).
- **Fatto:**
  - struttura Linear M0–M6;
  - ICH-187 (tipi API 1.0.0) e ICH-188 (base di conoscenza) Done;
  - ICH-171 Canceled;
  - skill di Matt Pocock riportate in Trinity (`5fd4174`), non ancora provate.
- **Legacy congelato:** `hooks/hindsight/` di Trinity non si tocca, salvo bug che bloccano la baseline. È invariato dal commit `df0b7f6`.

## Prossimo passo

1. **ICH-184 — inventario**, in una sessione nuova aperta in questa cartella.
   - Per prima cosa crea il tag `legacy-baseline` sul `master` di Trinity (oggi `5fd4174`), dopo aver controllato che `hooks/hindsight/` sia ancora invariato dal commit `df0b7f6`.
   - Poi usa come prompt il «Primo incarico» in fondo a `PLAYBOOK.md`.
2. **In parallelo, senza dipendenze tra loro:**
   - **ICH-189**, configurazione delle skill di Matt per Linear. Va fatta prima di ICH-193 e serve un riavvio di Claude Code perché le skill compaiano.
   - **ICH-185**, dataset etichettati. Prima controlla se il repo `ichelema/hindsight-mod` è privato.
   - **ICH-191**, spike sulle sei incognite delle mod.

## In attesa dell'utente

- **ICH-186:** scegliere 1–2 progetti pilota per la baseline.
- **GitHub:**
  - cancellare i branch remoti delle PR #1 e #2, già mergiati;
  - attivare «Automatically delete head branches».
- **Chiave TypeSafe:** ruotarla, perché è stata stampata per errore nella sessione trinity-92.

## Attenzione

- **Ciclo di ogni issue:**
  - branch con il nome proposto da Linear (`miboscol/ich-NNN-…`);
  - PR con `Fixes ICH-NNN`, che Linear aggancia da solo;
  - merge solo dell'utente;
  - dopo il merge `git pull` e `git branch -d`.
- **Prototipi e spike:** fuori da `~/.claude/mods`, perché lì tutto si carica in ogni sessione. Si caricano con `claude --plugin-dir <cartella>`.
- **Cancellazioni:** Blast Radius trattiene `rm` e i permessi possono negarlo. Non aggirarlo: chiedi all'utente.
- **Worktree:** `E:` è un subst di `D:`, quindi i worktree si creano con `git worktree add` e path assoluti. Mai `git worktree prune`.
- **File da non committare:**
  - i `*.bak`, già ignorati da `.gitignore`;
  - i file non tracciati `CLAUDE_OPUS.md`, `CLAUDE_SONNET.md`, `doc/claude-mod/` e `doc/claude-code-mods-documentazione/`, che non sono nostri.
- **Hindsight:** risponde solo con il tunnel attivo (`127.0.0.1:8888`). SSH in sola lettura sulla VPS: `SSH_AUTH_SOCK=~/.ssh/agent-claude.sock ssh -o BatchMode=yes infomaniak '<cmd>'`.
- **Lingue:** commit e documenti in italiano; issue, spec Linear e prompt dei modelli in inglese.

## Ultima sessione (2026-10-16, trinity-92)

- Playbook v1 rivisto e sostituito da `PLAYBOOK.md` v2 (`710a462`).
- Piano rev. 2 rimosso (`7521c7a`); i vecchi piani in `C:\Download` sono stati cancellati.
- Linear riorganizzato: milestone, label, issue da ICH-184 a ICH-193.
- PR #1 (ICH-188) e #2 (ICH-187) mergiate. Il contratto di Hindsight 1.0.0 è identico allo 0.10.3 a parte il numero di versione.

---

## Come riscrivere questo file a fine sessione

1. Aggiorna data, nome della sessione e milestone corrente.
2. «Dove siamo» e «Prossimo passo»: solo lo stato attuale e la prossima azione concreta (issue, comando o prompt). Niente storia.
3. «In attesa dell'utente»: togli ciò che è risolto e aggiungi le domande nuove.
4. «Attenzione»: solo le insidie ancora valide.
   - I fatti durevoli vanno in `memory/`, con la riga in `MEMORY.md`.
   - Le decisioni vanno in `PLAYBOOK.md` o in un'ADR.
5. «Ultima sessione»: 3–5 righe con gli hash dei commit e le PR. Sostituisce quella vecchia.
6. Al massimo circa 60 righe.
7. Commit diretto su `master` (`docs: ripresa dopo la sessione <nome>`) e push: questo file non passa da PR.
