# hindsight-mod — progettazione e sviluppo della mod unica per la memoria Hindsight (`hindsight-mod`)

Qui stanno spec, decisioni, contratti API, memorie e, da M2, il **codice** della mod in `hindsight-mod/`. Il Python da sostituire resta in Trinity (`$TRINITY_PLUGIN_DIR`).
Il piano unico è `PLAYBOOK.md` (decisioni, fasi, ciclo per issue); il lavoro da fare sta su Linear, progetto «Hindsight-mod».
La conoscenza sta in `memory/`: leggi il file indicato dall'indice prima di decidere. Un fatto nuovo o cambiato → un file in `memory/` più una riga nell'indice.
Dove siamo e cosa fare adesso: `handoff.md`. Non è importato: l'hook `SessionStart` lo indica e lo fa leggere quando chiedi di riprendere. Alla fine di ogni sessione rileggilo e riscrivilo seguendo le istruzioni in fondo al file.
Sulla VPS è previsto un loop autonomo che lavora le issue e riscrive `handoff.md` (`LOOP.md`): prima di lavorare su `master` fai `git pull`.

## PC e VPS

Il repo si usa da tre macchine. Nei comandi usa `$TRINITY_PLUGIN_DIR` per Trinity e percorsi relativi alla radice di questo repo. I percorsi Windows rimasti nei documenti storici valgono solo sul PC.

| | PC Windows (MSYS2) | VPS `infomaniak` (Arch Linux) | Linux locale |
|---|---|---|---|
| Questo repo | `D:\Sviluppo\Progetti\hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` |
| Trinity (`$TRINITY_PLUGIN_DIR`) | `D:/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` |
| Hindsight su `127.0.0.1:8888` | tramite il tunnel SSH | in locale, senza tunnel né SSH | non verificato |

Insidie di ciascuna macchina: `memory/feedback_insidie-ambiente.md`.

## Memoria Hindsight: recall e retain manuali dell'agente

La memoria è consultiva: repo, `memory/`, Linear e `handoff.md` valgono di più. Usa i tool `mcp__hindsight__*` come dice la skill `trinity:hindsight`; il bank lo risolve lo shim MCP. Tag sempre e solo `["claude-code", "repo:hindsight-mod"]`.

- **Recall** (`budget: "high"`, `tags_match: "any"`): all'inizio della sessione, dopo `/clear` o una compattazione, all'inizio di ogni issue (query sul tema della issue) e prima di una decisione architetturale. Ogni fatto mutabile richiamato si controlla nel repo.
- **Retain subito, non a fine sessione,** quando succede una di queste cose: una decisione dell'utente o un'ADR; una scelta architetturale o un cambio di convenzione; una causa radice non ovvia, un workaround, un'incompatibilità o un requisito di versione; un comportamento di Claude Code, del server o degli strumenti provato dal vivo; un vincolo o una preferenza dell'utente; lavoro aperto che una sessione futura deve conoscere.
- **Forma:** `content` ricco e crudo, con il perché e i riferimenti (issue, PR, commit, file); azioni in forma attiva con soggetto `Claude Code`; `context` di una riga che comincia con `Claude Code riferisce il proprio lavoro:` e nomina il dominio. Nessun tag oltre ai due.
- **Mai:** segreti, dati personali, log e stack trace interi, ciò che sta già nel codice o nella git history, lo stato effimero della sessione.
- **Non sostituisce `memory/`:** un fatto durevole va anche nel suo file di `memory/`, come dice la regola sopra.
- **Fine sessione:** un passo di «Come riscrivere» in `handoff.md` salva ciò che manca.
- **Loop autonomo:** solo recall; il retain resta vietato (`LOOP.md` §1 e §5).

## Agent skills

### Issue tracker

Le skill di Matt Pocock (`/trinity:to-spec`, `/trinity:to-tickets`, `/trinity:code-review`, `/trinity:triage`) usano Linear, team ICH, progetto «Hindsight-mod»; `to-spec` e `to-tickets` pubblicano in italiano con la label `ready-for-agent`, stato Todo e priorità media. Comandi, ID e label di triage: `docs/agents/issue-tracker.md`.

@memory/MEMORY.md
