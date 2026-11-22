# Issue tracker: Linear

Le issue e le spec di questo repo stanno in Linear: team `ICH` (Ichelema), progetto «Hindsight-mod»
(https://linear.app/ichelema/project/hindsight-mod-2a01e686aee1).

**Lingua: italiano.** La lingua la decide il progetto Linear (skill `trinity:linear`, sezione
«Lingua»): senza la label di progetto `lang:en` vale l'italiano. Hindsight-mod non ha label, quindi
titoli, descrizioni e commenti si scrivono in italiano. Non aggiungere `lang:en` al progetto e non
creare `lang:it`: la skill legge solo `lang:en`. Nomi di file, comandi e stringhe di codice restano
nella forma originale.

Usa il CLI Linear di Trinity (skill `trinity:linear`) per ogni operazione. `$TRINITY_PLUGIN_DIR`
è impostata su entrambe le macchine (PC e VPS); il CLI legge la chiave dal `.env` della skill.

```bash
python "$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py" query '<graphql>' --variables '<json>'
python "$TRINITY_PLUGIN_DIR/skills/linear/scripts/linear.py" mutation '<graphql>' --variables '<json>'
```

Passa i body con `--variables @file.json` (`{"input": {...}}`, file in `$HOME/.claude/tmp/`), mai
dentro la stringa GraphQL: il JSON inline si rompe sui `\n` dei body markdown.
Il CLI scrive una riga `[linear]` su stderr: per fare `JSON.parse` dell'output usa `2>/dev/null`.
In zsh lancia il comando intero o una funzione di shell: una variabile che contiene il comando non
si divide in parole.

## ID (verificati il 2026-10-17; stato `Todo` il 2026-10-21)

| Cosa                    | ID                                     |
| ----------------------- | -------------------------------------- |
| team `ICH`              | `cfd58b01-0302-4be7-ae36-813de0c11a23` |
| progetto Hindsight-mod  | `c9f36579-3c05-414d-9219-080c5d36f82b` |
| label `ready-for-agent` | `ba027ec8-8bc0-4d25-a8e2-af45ad65eb9e` |
| stato `Todo`            | `be4960e3-b4d1-4188-8e2c-d85885a1ca84` |

Le query accettano l'identificatore (`ICH-189`) o l'UUID. Negli input delle mutation passa l'UUID
della issue (`id`): seleziona `id` ogni volta che crei o leggi una issue.

## Convenzioni

- **Creare una issue**: `issueCreate` con `teamId`, `projectId`, `title`, `description` (markdown),
  `labelIds`, `stateId` (`Todo`) e `priority: 3` (media). Sono i default per i ticket nuovi: cambiali
  solo se l'utente lo chiede.
  ```graphql
  mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier url } } }
  ```
- **Leggere una issue**: seleziona le relazioni in modo esplicito, altrimenti una issue bloccata
  sembra libera.
  ```graphql
  query($id: String!) { issue(id: $id) { id identifier title description state { name type }
    labels { nodes { name } } relations { nodes { type relatedIssue { identifier } } }
    inverseRelations { nodes { type issue { identifier } } }
    comments { nodes { body user { name } createdAt } } } }
  ```
- **Elencare le issue**: `issues(filter: { project: { id: { eq: "<project-id>" } } })`, aggiungendo
  `state: { type: { nin: ["completed", "canceled"] } }` o `labels: { name: { eq: "ready-for-agent" } }`
  quando serve.
- **Commentare una issue**: `mutation($input: CommentCreateInput!) { commentCreate(input: $input) { success } }`
  con `{"input": {"issueId": "<issue-uuid>", "body": "..."}}`.
- **Applicare o togliere label**: `issueAddLabel(id: "<issue-uuid>", labelId: "<label-id>")` /
  `issueRemoveLabel(...)`.
- **Chiudere**: mai a mano. Il merge della PR con `Fixes ICH-NNN` sposta la issue in Done tramite
  l'integrazione GitHub → Linear. Eccezione, solo su decisione dell'utente: una issue senza PR (una
  spec entrata con una PR che non la nominava, una decisione scritta con un commit diretto) si
  chiude a mano con un commento che dice cosa la chiude e perché (2026-11-19: ICH-527 e le nove
  issue «Spec: …»).

## Archi di blocco

Usa la relazione nativa di Linear. Pubblica prima i blocchi, così ogni arco punta a una issue vera:

```graphql
mutation($input: IssueRelationCreateInput!) { issueRelationCreate(input: $input) { success } }
```

con `{"input": {"type": "blocks", "issueId": "<blocker-uuid>", "relatedIssueId": "<blocked-uuid>"}}`,
cioè gli `id` che ha restituito `issueCreate`.
Linear aggiunge da solo la relazione inversa «blocked by». Nella sezione `## Blocked by` del body di
ogni issue scrivi gli identificatori che `issueCreate` ha restituito per i suoi blocchi. Se
`issueRelationCreate` fallisce, non cancellare la issue: di' all'utente quale arco manca. Quando la
sorgente è una issue esistente, nominala nella sezione `## Parent` del body; imposta `parentId` solo
se l'utente chiede delle sotto-issue.

I titoli di sezione `## Blocked by` e `## Parent` restano in inglese: sono quelli che producono le
skill.

## Label di triage

| Ruolo in mattpocock/skills | Label in Linear                           |
| -------------------------- | ----------------------------------------- |
| `ready-for-agent`          | `ready-for-agent`                         |
| `needs-triage`             | nessuna                                   |
| `needs-info`               | nessuna                                   |
| `ready-for-human`          | nessuna                                   |
| `wontfix`                  | nessuna                                   |
| `bug`                      | `Bug`                                     |
| `enhancement`              | `Feature` (comportamento nuovo) o `Improvement` |

Non creare label per i ruoli senza label: chiedi all'utente. Le label di team `adr`, `evolve` e
`spike` appartengono al piano di questo progetto (`PLAYBOOK.md`): applicale solo quando lo dicono il
piano o l'utente.

## Le PR come canale di richieste

**Le PR come canale di richieste: no.** Le PR stanno su GitHub (`ichelema/hindsight-mod`) e citano le
issue come `ICH-NNN` (`Fixes ICH-NNN` nel body), mai come `#NNN`.

## Quando una skill dice «publish to the issue tracker»

Crea una issue Linear nel team `ICH`, progetto Hindsight-mod, con la label `ready-for-agent`, stato
`Todo`, priorità media (`3`) e in italiano.

## Quando una skill dice «fetch the relevant ticket»

Esegui la query di lettura qui sopra con l'identificatore `ICH-NNN` che trovi nei messaggi di commit,
nel body della PR o nel nome del branch.
