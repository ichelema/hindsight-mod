---
status: accepted
date: 2026-11-14
---

# Permessi dei tool MCP chiesti dalla mod

INTENTIONAL CHANGE.

**Oggi:** i 16 tool dello shim sono tool MCP di un server registrato in Claude Code, quindi passano dal sistema dei
permessi di Claude Code. Quattro hanno una regola `allow` in `~/.claude/settings.json` (template chezmoi):
`mcp__hindsight__recall`, `get_bank`, `list_tags` e `list_memories`. Per gli altri decide Claude Code: in modalità normale
chiede all'utente, in modalità auto decide il classificatore.

**Il vincolo:** Claude Code non chiede il permesso per un tool che una mod serve con un hook di `tool.call`. La risposta
dell'hook prende il posto del core, dialogo compreso (tipi 2.1.325, evento `tool.call`; «with no permission prompt»
per i tool serviti da un hook). Senza un controllo nella mod, anche `delete_document` partirebbe senza domanda.
`$.tool.check` dà il verdetto delle regole e della modalità, ma non apre dialoghi e non chiede al classificatore della
modalità auto.

**Con la mod** (`spec/tool-mcp/spec.md` §2):

1. prima di ogni richiesta al server, la mod chiede il verdetto con `$.tool.check`;
2. `allow` → la chiamata parte; `deny` → errore al modello;
3. `ask` → la mod apre il dialogo di Claude Code con `$.ui.ask` («Permetti» o «Rifiuta»); senza interfaccia
   (`claude -p`) la chiamata non parte;
4. al passaggio le regole `allow` passano da 4 a 12: i 10 tool in sola lettura (`recall`, `reflect`, `list_memories`,
   `get_memory`, `list_documents`, `get_document`, `list_operations`, `get_operation`, `list_tags`, `get_bank`) più
   `retain` e `sync_retain`. `update_memory`, `invalidate_memory`, `delete_document` e `cancel_operation` restano senza
   regola e chiedono.

**Conseguenze:** in modalità auto i quattro tool che cambiano o cancellano chiedono sempre all'utente, perché il
classificatore non decide più per loro. `reflect`, `retain` e `sync_retain`, che oggi in modalità normale chiedono,
partono senza domanda. Il dialogo della mod non offre «consenti sempre»: per liberare un tool serve una regola `allow`.

**Decisione dell'utente del 2026-11-14** (spec dei tool MCP, ICH-193), dopo il rilievo della review sul permesso
saltato.

**Perché:** le regole restano in un posto solo, come per ogni altro tool. I tool che leggono e salvano non
interrompono il lavoro, mentre modifiche e cancellazioni della memoria passano sempre dall'utente.

**Aggiornamento del 2026-12-01 (decisione dell'utente, server 1.3.0):** i tool del server sono 18. I due nuovi,
`search_pages` e `get_page`, sono in sola lettura e seguono la regola degli altri tool in sola lettura: al passaggio le
regole `allow` sono 14 (12 tool in sola lettura più `retain` e `sync_retain`). I quattro tool che cambiano o cancellano
chiedono come prima.
