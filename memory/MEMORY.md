# Indice delle memorie

Una riga per memoria: `- [Titolo](file.md) — gancio`. Il gancio dice di cosa parla il file e quando
leggerlo; il contenuto sta nel file, mai qui. Prefisso del file = tipo: `project_` (lavoro in corso,
decisioni), `reference_` (fatti verificati, puntatori), `feedback_` (insidie e regole di lavoro).
Fatto che cambia → aggiorna il file esistente.

- [Obiettivo: mod unica hindsight-mod](project_obiettivo-mod-unica.md) — perché portare gli hook Bash+Python di Hindsight in una sola mod TypeScript
- [Stato e roadmap](project_stato-e-roadmap.md) — milestone corrente, issue unite, stato di server e contratto API: leggi per sapere dove siamo
- [Decisioni prese](project_decisioni-prese.md) — decisioni dell'utente e delle ADR, in ordine di data, con il perché: leggi prima di decidere o di cambiare una scelta
- [Architettura della mod](project_architettura-mod.md) — com'è fatta oggi la mod (moduli, stato di sessione, battito, `session.end`, bank, failcheck, redazione, benchmark, test) con i limiti noti: leggi prima di toccare il codice
- [Prove dal vivo da fare](project_prove-dal-vivo.md) — prove dal vivo ancora aperte, per issue: leggi prima di una prova in REPL e quando una issue tocca la stessa area
- [Architettura Python attuale](project_architettura-python-attuale.md) — come funziona il legacy congelato che la mod sostituisce: hook, retain, server, soglia Jev, file chiave
- [Struttura della cartella](reference_struttura-cartella.md) — cosa contiene ogni file e cartella del repo
- [API delle mod verificate](reference_api-mod-verificate.md) — cosa fanno davvero l'API delle mod e il kit di test, provato dal vivo o dai tipi, per versione di Claude Code: leggi prima di usare un'API
- [Verifica dal vivo della mod](reference_verifica-dal-vivo.md) — ricetta per provare la mod dal vivo (`avvia.sh`, opzioni, tmux) con le insidie
- [Comandi](reference_comandi.md) — comandi di test, task mise e benchmark, con le insidie: leggi prima di lanciare un controllo
- [Server Hindsight sulla VPS](reference_server-hindsight.md) — versione del server sulla VPS (1.4.1, contratto riallineato il 2026-12-29) e differenze dalla 1.3.1, dalla 1.3.0 e dalla 1.2.1, forma del GET di una memoria, PATCH e refresh di pagine e mental model, misure della 1.2.1 (reflect, bank, documenti, transfer): leggi prima di toccare il server
- [Baseline del legacy](reference_baseline-legacy.md) — misure del legacy (ICH-186): gate, recall, registrazioni, con le insidie: riferimento per i confronti
- [Benchmark ICH-170](reference_benchmark-ich170.md) — primo benchmark di Haiku contro luna sul gate, con le lezioni: storico
- [Benchmark ICH-194](reference_benchmark-ich194.md) — benchmark di Haiku e luna su gate e filtro, soglie Jev e costi: leggi per la scelta dei modelli
- [Benchmark ICH-598](reference_benchmark-ich598.md) — gate con e senza gli esiti dei comandi e senza il paragrafo del prompt: leggi prima di cambiare contenuto o prompt del gate
- [Insidie dell'ambiente](feedback_insidie-ambiente.md) — trappole ovunque e per macchina (Blast Radius, git e worktree, legacy congelato, zsh, Linear, PC, VPS): leggi prima di comandi insoliti
- [Come chiedere le decisioni all'utente](feedback_decisioni-utente.md) — come portare una decisione all'utente con `AskUserQuestion`: leggi prima di fargli una domanda
- [Regole di lavoro sulla mod](feedback_regole-porting.md) — regole e divieti sulla mod (opzione B, ADR, clean room, core puro, tipi generati): leggi prima di scrivere codice
