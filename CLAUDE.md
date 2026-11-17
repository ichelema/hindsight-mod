# hindsight-mod — progettazione e sviluppo della mod unica per la memoria Hindsight (`hindsight-mod`)

Qui stanno spec, decisioni, contratti API, memorie e, da M2, il **codice** della mod in `hindsight-mod/`. Il Python da sostituire resta in Trinity (`$TRINITY_PLUGIN_DIR`).
Il piano unico è `PLAYBOOK.md` (decisioni, fasi, ciclo per issue); il lavoro da fare sta su Linear, progetto «Hindsight-mod».
La conoscenza sta in `memory/`: leggi il file indicato dall'indice prima di decidere. Un fatto nuovo o cambiato → un file in `memory/` più una riga nell'indice.
Dove siamo e cosa fare adesso: `RIPRESA.md`, importato qui sotto. Alla fine di ogni sessione riscrivilo seguendo le istruzioni in fondo al file.
Sulla VPS è previsto un loop autonomo che lavora le issue e riscrive `RIPRESA.md` (`LOOP.md`): prima di lavorare su `master` fai `git pull`.

## PC e VPS

Il repo si usa da tre macchine. Nei comandi usa `$TRINITY_PLUGIN_DIR` per Trinity e percorsi relativi alla radice di questo repo. I percorsi Windows rimasti nei documenti storici valgono solo sul PC.

| | PC Windows (MSYS2) | VPS `infomaniak` (Arch Linux) | Linux locale |
|---|---|---|---|
| Questo repo | `D:\Sviluppo\Progetti\hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` | `/Dati/AI/Claude/hindsight-mod` |
| Trinity (`$TRINITY_PLUGIN_DIR`) | `D:/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` | `/Dati/AI/Claude/Trinity` |
| Hindsight su `127.0.0.1:8888` | tramite il tunnel SSH | in locale, senza tunnel né SSH | non verificato |

Insidie di ciascuna macchina: `memory/feedback_insidie-ambiente.md`.

## Agent skills

### Issue tracker

Le skill di Matt Pocock (`/trinity:to-spec`, `/trinity:to-tickets`, `/trinity:code-review`, `/trinity:triage`) usano Linear, team ICH, progetto «Hindsight-mod»; `to-spec` e `to-tickets` pubblicano in italiano con la label `ready-for-agent`, stato Todo e priorità media. Comandi, ID e label di triage: `docs/agents/issue-tracker.md`.

@RIPRESA.md
@memory/MEMORY.md
