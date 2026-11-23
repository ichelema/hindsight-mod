# 14 - Fonti e bibliografia

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: i 7 file `appendice_note_ricerca_EN/01..07_*.md` (da cui sono estratti tutti gli URL con uno script, 2026-10-10); `llms.txt` della documentazione, il CHANGELOG grezzo, pagine di terzi, issue e pull request riaperti da me con WebFetch il 2026-10-10; i 59 clone superficiali dei repository (licenze e ultimo commit letti dai file e da `git log -1` il 2026-10-10); la skill `plugin-authoring` inclusa nella build 2.1.296 (`reference.md`, `types/claude-code.d.ts`, `examples/`); prove eseguite con `claude` 2.1.296 e con gli script di questo file.

**Leggimi prima**

- A cosa serve: elenco annotato delle fonti della KB (data, affidabilità, uso) e procedura per aggiornarla a una nuova build.
- Quando leggerlo: quando serve risalire a una fonte, valutarne l'affidabilità o rifare la verifica dopo un nuovo rilascio.
- Prerequisiti: nessuno. Riferimenti locali autorevoli: `types/claude-code.d.ts`, `reference.md` ed `examples/` della skill `plugin-authoring`.

Scopo: dare a un agente AI (1) l'elenco annotato di tutto ciò che la KB cita, con data, affidabilità e uso; (2) la procedura per tenere la KB allineata quando esce una nuova versione di Claude Code. Le mod sono nate il 2026-10-01 con la 2.1.287 e il CHANGELOG avanza di circa un rilascio al giorno: questa pagina va riletta spesso.

## Indice

1. [Come leggere questa bibliografia](#1-come-leggere-questa-bibliografia)
2. [Documentazione ufficiale (code.claude.com)](#2-documentazione-ufficiale-codeclaudecom)
3. [Changelog e note di rilascio](#3-changelog-e-note-di-rilascio)
4. [Articoli Anthropic e tutorial collegato](#4-articoli-anthropic-e-tutorial-collegato)
5. [Repository Anthropic](#5-repository-anthropic)
6. [Repository della community citati nelle note](#6-repository-della-community-citati-nelle-note)
7. [Catalogo scanner, liste awesome e pagina topic](#7-catalogo-scanner-liste-awesome-e-pagina-topic)
8. [Blog, notizie e analisi di terzi](#8-blog-notizie-e-analisi-di-terzi)
9. [Issue e pull request GitHub](#9-issue-e-pull-request-github)
10. [Fonti locali](#10-fonti-locali)
11. [Come aggiornare questa KB](#11-come-aggiornare-questa-kb)
12. [Lacune e punti da verificare](#12-lacune-e-punti-da-verificare)
13. [Riferimenti incrociati](#13-riferimenti-incrociati)

---

## 1. Come leggere questa bibliografia

### 1.1 Marcatori usati nella KB

| Marcatore | Significato |
|---|---|
| [verificato 2.1.296] | Eseguito o letto da me sulla build 2.1.296 (comandi `claude`, d.ts e `reference.md` della build). |
| [doc ufficiale] | Pagine di `code.claude.com/docs`, articolo di lancio, CHANGELOG, README e sorgenti di `anthropics/*`. |
| [osservato nel repo X] | Letto da me nel clone del repository X il 2026-10-10. |
| [terze parti] | Blog, notizie, README di repository della community, non verificati in modo indipendente. |
| [dedotto] | Deduzione mia, non provata. |

### 1.2 Scala di affidabilità e colonna "Verifica"

La colonna Affidabilità usa tre valori:

| Valore | Significato |
|---|---|
| ufficiale | Pubblicato da Anthropic (`code.claude.com`, `claude.com`, repository `anthropics/*`). Resta valida la regola del paragrafo 1.4: la build 2.1.296 vince. |
| terza parte verificata | Contenuto di terzi di cui ho controllato titolo, autore e data aprendo la pagina e le cui affermazioni tecniche sono state confrontate, almeno in parte, con la documentazione o con la build (esiti in [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 9). |
| non verificata | Non letta, letta solo in sintesi senza riscontro, con errori di fatto accertati, o non raggiungibile. Da usare solo come indizio. |

La colonna Verifica dice chi ha aperto la fonte:

| Codice | Significato |
|---|---|
| V | Riaperta da me il 2026-10-10 (WebFetch, `curl` sul file grezzo o clone locale). Gli strumenti di sintesi possono riassumere: titoli, date e autori sono quelli riportati dallo strumento. |
| N01 ... N07 | Letta dall'autore della nota EN indicata e non riaperta da me. |
| S | Solo citata da un risultato di ricerca o da un'altra fonte; mai aperta. |
| X | Tentata e non leggibile (robots, errore del client). |

### 1.3 Metodo e conteggi (data e metodo di ogni cifra)

| Cifra | Valore | Metodo e data |
|---|---|---|
| Note EN | 7 file, 3.869 righe in totale | `wc -l`, 2026-10-10 |
| Stringhe URL estratte | 219 | Script Python proprio con espressione regolare sul testo delle 7 note, 2026-10-10 |
| URL unici dopo normalizzazione | 174 (171 fonti e 3 segnaposto di esempio: `http://localhost`, `https://example.com/status`, `https://tickets.example.com/api/`) | Rimossi ancore `#...`, suffisso `.md` sulle pagine docs, Better Stack e Wavect, slash finale |
| Ripartizione dei 174 | pagine `code.claude.com` 44 (11 sotto `plugins/mods`, indice compreso, e 33 altre); articoli `claude.com` e `claude.dev` 3; `github.com/anthropics` 25 (di cui 5 issue e 1 frammento tronco `https://github.com/anthropics/`); `raw.githubusercontent.com` 6; API GitHub 6; GitHub della community 63 (41 repository e la pagina topic); sito del catalogo 1; blog e notizie 23; segnaposto 3 | Stesso script, raggruppamento per dominio |
| Controllo con `curl` | 180 URL base controllati alle 2026-10-10T05:18:34Z: 6 con 200 (tutti `raw.githubusercontent.com`), 1 con 400, 93 con 403, 80 con 000 | Il proxy della sandbox blocca quasi tutti gli host: NON è un controllo di raggiungibilità e non si deve citare come tale |
| Riletture con WebFetch | `llms.txt`; 2 URL `claude.com`; `claude.dev`; Pluto; 14 articoli di terzi (paragrafo 8); 10 issue e 5 pull request (paragrafo 9); README del catalogo e pagina topic; tentativi falliti su livedoor e pasqualepillitteri | 2026-10-10 |
| Clone dei repository | 59 (3 di Anthropic e 56 della community) | Conteggio delle cartelle di clone, 2026-10-10 |

### 1.4 Gerarchia delle fonti quando divergono

1. La build che esegue la mod: `types/claude-code.d.ts` scritto dalla build e output di `claude plugin validate` / `claude plugin test` [verificato 2.1.296].
2. `reference.md` della skill `plugin-authoring` della stessa build.
3. Pagine `code.claude.com/docs/en/plugins/mods/*`: dichiarano "as of v2.1.287" e divergono dalla build in almeno quaranta punti ([10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 6).
4. CHANGELOG di `anthropics/claude-code`.
5. Sorgenti e README di `anthropics/*` (il `mods/types/claude-code.d.ts` pubblico è vecchio: intestazione 2.1.277).
6. Repository della community.
7. Blog e notizie di terzi.

La regola della KB è: dove le fonti divergono vince la build 2.1.296.

---

## 2. Documentazione ufficiale (code.claude.com)

Tutte le pagine sono [doc ufficiale], affidabilità ufficiale. Le varianti `.md` (aggiungere `.md` all'URL) non mostrano la data di revisione della pagina: la colonna Data vale "n.d." ovunque. Esistenza e titolo di ogni pagina elencata qui sono stati verificati da me su `llms.txt` il 2026-10-10 [V]; il contenuto è stato letto dagli autori delle note indicate nella colonna "Note EN". La mappa verso i file della KB è [dedotta] dagli argomenti dei file.

### 2.1 Le dieci pagine della sezione mods

La sezione ha esattamente dieci pagine (elenco da `llms.txt`, 2026-10-10 [V]); `https://code.claude.com/docs/en/plugins/mods/` (con slash finale, citato dalle note 01 e 06) non è elencato in `llms.txt`: probabile reindirizzamento alla pagina overview, non una pagina separata. [dedotto]

| # | Titolo (da llms.txt) | URL | Contenuto | Note EN | File KB |
|---|---|---|---|---|---|
| 1 | Mods overview | https://code.claude.com/docs/en/plugins/mods/overview | Cos'è una mod, cosa può fare, fiducia, attivare e disattivare, anatomia a tre file, dove girano, tabella dei mod integrati, confronto con settings hook, skill e MCP | 01, 05, 07 | 01, 08 |
| 2 | Create a mod | https://code.claude.com/docs/en/plugins/mods/create | Chiedere una mod a Claude (skill `plugin-authoring`, `~/.claude/dev-mods/<session-id>/`), tutorial `first-mod`, tipi generati, `claude plugin validate` e `claude plugin test`, condivisione | 01, 03, 04, 05, 06, 07 | 01, 02, 07, 09 |
| 3 | Mods reference | https://code.claude.com/docs/en/plugins/mods/reference | Tabella dei file, funzione hook (`on`, `$`, `e`, `next`), tutti gli eventi, namespace `$`, siti di rendering, limiti, impostazioni e variabili d'ambiente | 01, 02, 03, 04, 05, 07 | 03, 04, 05 |
| 4 | Draw in the interface with a mod | https://code.claude.com/docs/en/plugins/mods/interface | Pannello e banda sopra il prompt, `$.ui.open`, alberi di elementi, tasti e focus, `$.ui.invalidate`, "Keep state" (variabile di modulo, `$.state`, `$.store`) | 01, 03, 04 | 05, 06 |
| 5 | Interface gallery for mods | https://code.claude.com/docs/en/plugins/mods/gallery | Mod `gallery` con un campione per ogni elemento (`Text`, `Markdown`, `Link`, `Code`, `Box`, `Button`, `Input`, `Select`, `Raster`, `Svg`, `Image`, `Client`) | 01 | 05 |
| 6 | React to events with a mod | https://code.claude.com/docs/en/plugins/mods/events | Modello middleware (osserva, riscrivi, rispondi), matcher, guardia di una chiamata a tool, `$.ui.ask`, riscrittura dei prompt, ordine di esecuzione, hook che fallisce e `.catch` | 01, 02, 03, 05 | 03, 08 |
| 7 | Use the mods API | https://code.claude.com/docs/en/plugins/mods/api | Comandi e tool, `$.model.complete`/`$.model.fork`, `$.clock`, `$.ui.*`, `$.prompt.submit`, messaggi tra sessioni, `$.fs`, `$.process`, `$.http`, `$.store`, `$.env`, `$.settings`, `$.session`, `$.mcp` | 01, 02, 03 | 04 |
| 8 | Test a mod | https://code.claude.com/docs/en/plugins/mods/test | `claude plugin test`, kit `claude-code/testing`, stub, orologio simulato, test di disegno con `$.ui.mount`, `tier()` e `plugins` in linea | 01, 04, 05, 07 | 07 |
| 9 | Troubleshoot a mod | https://code.claude.com/docs/en/plugins/mods/troubleshoot | "Find out why a mod does nothing", messaggi di `claude plugin test`, rifiuti, hook saltato, worker caduto, log di debug | 01, 03, 05, 07 | 07, 11 |
| 10 | Manage mods for your organization | https://code.claude.com/docs/en/plugins/mods/admin | `allowManagedModsOnly`, guardia integrata, controlli che restano, `extraKnownMarketplaces`, `enabledPlugins`, `prependPlugins`, `appendPlugins`, mod di policy con `plugin.register` | 01, 03, 05, 07 | 08 |

Avvertenze: la pagina reference dice di non essere il riferimento completo (lo sono i file di tipi scritti dalla build); le pagine events e api rimandano alla pagina create come prima lettura; l'ordine di studio consigliato è overview, create, poi interface/events/api, con test e troubleshoot come compagne. Le ancore citate nelle note (per esempio `reference#limits`, `reference#render-sites`, `events#the-order-mods-run-in`, `troubleshoot#your-version-is-older-than-2.1.287`) sono sezioni di queste stesse pagine. [doc ufficiale]

### 2.2 Pagine plugin adiacenti

Servono perché una mod è "un plugin più `modules`": manifest, `userConfig`, dipendenze, marketplace e distribuzione non hanno una pagina sotto `plugins/mods`.

| Titolo (da llms.txt) | URL | Note EN | Uso nella KB |
|---|---|---|---|
| Plugins overview | https://code.claude.com/docs/en/plugins/overview | 05 | Tabella di confronto skill, comando, subagent, plugin |
| Install and manage plugins | https://code.claude.com/docs/en/plugins/install | 01 | Installazione, ambiti |
| Plugin security and trust | https://code.claude.com/docs/en/plugins/security | 01, 07 | Un hook di plugin gira fuori dal sandbox con i permessi dell'utente; non nomina le mod |
| Create a Claude Code plugin | https://code.claude.com/docs/en/plugins/create | 01 | Struttura di un plugin |
| Add components to a plugin | https://code.claude.com/docs/en/plugins/components | 01 | Componenti (skill, agent, hook, MCP, output style) |
| Plugin dependencies | https://code.claude.com/docs/en/plugins/dependencies | 01, 03, 07 | Campo `dependencies`, versioni, tag `{name}--v{version}` |
| Publish and distribute a plugin | https://code.claude.com/docs/en/plugins/publish | 01, 07 | Pubblicazione |
| Manage Claude Code plugins for your organization | https://code.claude.com/docs/en/plugins/org | 01, 07 | Distribuzione aziendale |
| Troubleshoot plugins | https://code.claude.com/docs/en/plugins/troubleshooting | 07 | `${CLAUDE_PLUGIN_ROOT}` su Windows, forma `shell` |
| Plugin loading reference | https://code.claude.com/docs/en/plugins/loading | 01, 07 | Come e da dove un plugin viene caricato; `CLAUDE_CODE_PLUGIN_DIRS` |
| Plugin manifest reference | https://code.claude.com/docs/en/plugins/manifest-reference | 01 | Campi di `plugin.json` (`types`, `userConfig`, `dependencies`) |
| Marketplace reference | https://code.claude.com/docs/en/plugins/marketplace-reference | 01 | Formato di `marketplace.json` |
| Plugin commands reference | https://code.claude.com/docs/en/plugins/cli-reference | 01, 07 | Sottocomandi di `claude plugin` |

Obsoleto: la nota 03 cita `https://code.claude.com/docs/en/plugins-reference.md` per il manifest. Quella pagina NON compare in `llms.txt` (2026-10-10 [V]); usare `plugins/manifest-reference`. [dedotto: alias o pagina rimossa]

### 2.3 Hook, permessi, impostazioni, CLI, SDK e altre pagine

| Titolo (da llms.txt) | URL | Note EN | Uso nella KB |
|---|---|---|---|
| Hooks reference | https://code.claude.com/docs/en/hooks | 01, 07 | Settings hook (eventi `classic.*`), forma di `hooks/hooks.json`, forma `shell` |
| Configure permissions | https://code.claude.com/docs/en/permissions | 01, 07 | Regole `allow`/`ask`/`deny` che le mod non scavalcano |
| Choose a permission mode | https://code.claude.com/docs/en/permission-modes | 01 | Modalità (auto mode e `$.tool.call`) |
| Deploy managed settings | https://code.claude.com/docs/en/managed-settings | 01 | Impostazioni gestite, `sec-default` |
| All settings | https://code.claude.com/docs/en/settings-reference | 01 | `cleanupPeriodDays` (ancora `#cleanupperioddays`), `disableAllHooks`, `allowManagedHooksOnly` (sezioni di dettaglio non recuperate dalla nota 01) |
| Environment variables | https://code.claude.com/docs/en/env-vars | 01, 07 | `CLAUDE_CODE_PLUGIN_DIR_WATCH` e `CLAUDE_CODE_PLUGIN_DIRS` (la nota 07 le attribuisce a questa pagina e alla pagina reference delle mod); `CLAUDE_CODE_GIT_BASH_PATH` è invece citata dalla pagina setup |
| CLI reference | https://code.claude.com/docs/en/cli-reference | 01 | `--plugin-dir`, `--plugin-url`, `-p` |
| Agent SDK overview | https://code.claude.com/docs/en/agent-sdk/overview | 05 | Confronto con le mod (il disegno delle mod non compare nelle sessioni SDK) |
| Plugins in the SDK | https://code.claude.com/docs/en/agent-sdk/plugins | 01 | Plugin per percorso locale nell'SDK |
| Output styles | https://code.claude.com/docs/en/output-styles | 05 | Riga di confronto |
| Customize your status line | https://code.claude.com/docs/en/statusline | 05 | Riga di confronto; antenati delle mod di barra |
| Create custom subagents | https://code.claude.com/docs/en/sub-agents | 05 | Riga di confronto; `agent.offer`, `agent.spawn` |
| Claude Code Desktop in WSL | https://code.claude.com/docs/en/desktop-wsl | 07 | I plugin non sono disponibili nelle sessioni WSL del Desktop |
| Advanced setup | https://code.claude.com/docs/en/setup | 07 | Windows senza Git for Windows, strumento PowerShell (la nota 07 l'ha letta in sintesi: ricontrollare le parole esatte prima di citarle) |
| Explore the .claude directory | https://code.claude.com/docs/en/claude-directory | 01 | `cleanupPeriodDays` (default 30, minimo 1); nessuna voce `dev-mods` |
| (radice della documentazione) | https://code.claude.com/docs/en/ | 01, 03 | Punto d'ingresso |

### 2.4 Indice `llms.txt`, changelog e novità della documentazione

| Titolo | URL | Data | Affidabilità | Verifica | Scopo |
|---|---|---|---|---|---|
| Claude Code Docs (indice) | https://code.claude.com/docs/llms.txt | senza intestazione di data o versione | ufficiale | V, 2026-10-10 | Fonte dell'elenco delle pagine e dei titoli. Secondo la nota 01 contiene anche pagine non lette (per esempio `plugins/anthropic-marketplaces`, `plugins/plugin-evals`, `plugins/measure`, `hooks-guide`, `agent-sdk/hooks`). È un indice piatto: non esclude pagine non elencate. |
| Claude Code changelog | https://code.claude.com/docs/en/changelog | date per versione (2.1.296: 9 ottobre; 2.1.295 e 2.1.294: 8; 2.1.293: 7; 2.1.292 e 2.1.291: 6; 2.1.290: 5; 2.1.289: 3; 2.1.288: 2; 2.1.287: 1 ottobre; 2.1.286: 30 settembre) | ufficiale | N05 | Le DATE dei rilasci: il CHANGELOG grezzo non ne ha. Date lette dalla nota 05 tramite uno strumento di sintesi. |
| Week 18 - April 27 - May 1, 2026 | https://code.claude.com/docs/en/whats-new/2026-w18 | settimana 18 (v2.1.120-2.1.126) | ufficiale | N07 | Windows senza Git Bash; lo strumento PowerShell per Windows è della settimana 13 (marzo 2026) secondo la stessa nota. Contesto Windows, non mod. |

---

## 3. Changelog e note di rilascio

| Titolo | URL | Data | Affidabilità | Verifica | Scopo |
|---|---|---|---|---|---|
| CHANGELOG.md (file grezzo) | https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md | ultima voce 2.1.296 (9 ottobre); nessuna voce 2.1.297 alle 2026-10-10T05:26Z | ufficiale | V | Fonte primaria della cronologia: scaricato con `curl` (HTTP 200, 987.162 byte, 8.789 righe, 418 intestazioni `## `, sha256 che inizia con `0383b383e05c`). Senza date: le date stanno nella pagina changelog della documentazione. |
| CHANGELOG.md (vista GitHub) | https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md | idem | ufficiale | N05, N06 | Stesso file. |
| Claude Code changelog (documentazione) | https://code.claude.com/docs/en/changelog | vedi paragrafo 2.4 | ufficiale | N05 | Date dei rilasci 2.1.286-2.1.296. |

Lacuna dichiarata dalla nota 05: nel CHANGELOG non ci sono voci sulle mod prima della 2.1.287 (ricerca di "hooks module", `FUNCTION_HOOKS`, "function hooks" senza risultati prima di quella versione); il momento in cui `claude plugin validate` e `claude plugin test` hanno cominciato a stampare le righe sulle mod non è documentato. La cronologia versione per versione 2.1.287-2.1.296 sta in [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 2.

---

## 4. Articoli Anthropic e tutorial collegato

| Titolo | URL | Data | Autore | Affidabilità | Verifica | Scopo |
|---|---|---|---|---|---|---|
| Customize Claude Code with mods in TypeScript (titolo della pagina: "Customize Claude Code with mods in TypeScript, Claude by Anthropic") | https://claude.com/blog/claude-code-mods e https://claude.com/resources/articles/claude-code-mods | 2026-10-01 | nessuna firma | ufficiale | V | Annuncio. Le due URL servono lo stesso testo (categoria "Product announcements"); ciascuna si dichiara canonica. Motivazioni, esempi di idee (riquadro CI/CD, salvaguardia di produzione, registro di audit), `/diff` come mod, `sec-default`, avvertenza che le mod hanno pieno accesso alla macchina locale (parafrasi dello strumento di lettura). Rimanda alla issue #91870 e al tutorial. |
| Getting started with Claude Code mods | https://claude.dev/blog/getting-started-with-claude-code-mods/ | 2026-10-01 | Addy Osmani (categoria Tutorials, 11 minuti) | terza parte verificata (collegato dall'articolo di lancio; la proprietà del dominio `claude.dev` non è confermata come Anthropic) | V | Costruzione di Token Weather, Blast Radius e Replay Theater su `anthropics/claude-code-playground`; richiede 2.1.287 o superiore; elenco di idee iniziali (misuratore di costo o limiti, hook di convenzioni di squadra, elenco dei file letti, timer di concentrazione, guardia `kubectl`/`terraform apply`). |

Conflitto non risolto: The New Stack attribuisce il post di lancio ad Addy Osmani, ma la pagina di lancio non mostra firma; Osmani è confermato solo come autore del tutorial.

---

## 5. Repository Anthropic

| Repository | URL | Licenza | Ultimo commit nel clone | Verifica | Contenuto citato dalle note |
|---|---|---|---|---|---|
| anthropics/claude-code | https://github.com/anthropics/claude-code | `LICENSE.md`: "(c) Anthropic PBC. All rights reserved. Use is subject to Anthropic's Commercial Terms" (solo lettura, codice NON riutilizzabile) | 2026-10-09 ("chore: Update CHANGELOG.md and feed.xml") | V (clone) | `CHANGELOG.md`; `LICENSE.md`; `mods/README.md` (117 righe); `mods/sec-default/` (`README.md`, `hooks/register.ts`, `.claude-plugin/plugin.json`, `hooks/hooks.json`); `mods/telemetry/` (`types/index.d.ts`, `.claude-plugin/plugin.json`); `mods/diff/`; `mods/agents-md/`; `mods/types/claude-code.d.ts`; issue del paragrafo 9. L'elenco della cartella via API `contents/mods` ha risposto 403 nella sandbox. |
| anthropics/claude-code-playground | https://github.com/anthropics/claude-code-playground | Apache-2.0 | 2026-10-01 | V (clone) | `claude-code/mods/` con `token-weather`, `blast-radius`, `replay-theater` (condivise senza supporto), `.claude-plugin/marketplace.json`; README di Blast Radius. |
| anthropics/claude-plugins-official | https://github.com/anthropics/claude-plugins-official | Apache-2.0 | 2026-10-09 | V (clone) | `plugins/code-modernization` (ibrido di produzione): `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.ts`, `hooks/README.md`, `tests/`. |

Dettagli e uso nella KB: [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md), paragrafi 2 e 3.1. Sul d.ts pubblico:

| File | Intestazione | Righe | sha256 (inizio) | Giudizio |
|---|---|---|---|---|
| `mods/types/claude-code.d.ts` nel clone (2026-10-09) | `// Written by Claude Code 2.1.277.` | 13.186 | `8ae1244d19d4` | Vecchio: non usarlo come riferimento. [verificato 2.1.296] |
| d.ts nella skill della build 2.1.296 | `// Written by Claude Code 2.1.296.` | 21.537 | `76cb735bd604` | Riferimento. [verificato 2.1.296] |

Le pull request aperte di `sec-default` (paragrafo 9) modificano anche `mods/types/claude-code.d.ts`: una loro unione potrebbe aggiornare la copia pubblica. Controllare l'intestazione prima di giudicarla ancora vecchia.

---

## 6. Repository della community citati nelle note

Fonte delle licenze e delle date: file LICENSE e `git log -1` dei clone letti il 2026-10-10 [osservato nel repo X]; dove non c'è clone (Verifica N06) i dati vengono dalla nota 06 [terze parti]. Affidabilità: tutti "terza parte" (README e codice di terzi, non eseguiti da me); per quelli con clone la lettura della struttura è verificata. NON copiare codice: vedi licenze nel file 12, paragrafo 8. La colonna "File 12" indica dove sta la scheda di approfondimento. Le sezioni 3.x sono i 12 candidati; la 4 sono "altri repository da aprire".

| Repository | URL | Licenza | Ultimo commit | Ruolo e file citati nelle note | File 12 |
|---|---|---|---|---|---|
| lorenzh/rabe | https://github.com/lorenzh/rabe | MIT | 2026-10-10 | Osserva subagenti, workflow, job, shell in background, monitor e cron; fascia sopra il prompt e pannello `/rabe`; costo stimato da un CSV di prezzi; layout dei file imposto dal validatore; `docs/architecture.md`, `AGENTS.md`, `.claude-plugin/plugin.json` | 3.2 |
| NMenzel/claude-devtools-mod | https://github.com/NMenzel/claude-devtools-mod | MIT | 2026-10-09 | Debugger per chiamate di strumento (breakpoint, risultati simulati, timeline a buffer circolare, redazione di segreti): `docs/ARCHITECTURE.md`, `docs/API-COMPATIBILITY.md` (unico rapporto di compatibilità Windows trovato: Windows 10, 2.1.294) | 3.3 |
| cablate/ctx-handoff-mod | https://github.com/cablate/ctx-handoff-mod | MIT | 2026-10-09 | Passa una conversazione lunga a una nuova e tiene un file di esperienza per workspace; `CLAUDE.md` | 3.4 |
| mertkayacs/ultramod | https://github.com/mertkayacs/ultramod | MIT | 2026-10-09 | Dieci sotto-mod (HUD, ricevute, guardia, segreti, test, ...) con nucleo separato; `plugin/hooks/core/mod.ts` | 3.5 |
| hellosverre/claude-skins | https://github.com/hellosverre/claude-skins | MIT | 2026-10-10 | Sostituisce il disegno di righe di tool, Markdown, tabelle, codice e diff; noun `$.skins`; `docs/compat.md`, `hooks/register.tsx`, `types/index.d.ts` | 3.6 |
| rbartoli/agent-usage-guard | https://github.com/rbartoli/agent-usage-guard | MIT | 2026-10-10 | Guardia di consumo con nucleo di policy puro e un adattatore per harness; `docs/architecture.md`, `hooks/register.ts` | 3.7 |
| scasella/claude-flightdeck | https://github.com/scasella/claude-flightdeck | MIT | 2026-10-02 | Pannello con contesto, costo, timeline dell'advisor, controlli di permesso e subagenti; `hooks/core.ts`, `hooks/register.tsx` | 3.8 |
| tzafrir/human-in-the-loop | https://github.com/tzafrir/human-in-the-loop | MIT | 2026-10-05 | Claude assegna compiti a un umano con tool registrati e un pannello "My tasks"; `hooks/register.tsx` | 3.9 |
| ruvnet/ruflo | https://github.com/ruvnet/ruflo | MIT | 2026-10-09 | Plugin `ruflo-console`: quattro tool richiamabili dal modello pilotano la stessa superficie di una persona; `plugins/ruflo-console/hooks/model-tools.ts` | 3.10 |
| lossless-claude/lcm | https://github.com/lossless-claude/lcm | MIT | 2026-10-03 | Memoria con demone locale (il modulo non ha Node né SQLite: ogni scrittura la fa il demone); `hooks/lcm-hooks.ts` | 3.11 |
| JayDoubleu/aside | https://github.com/JayDoubleu/aside | MIT | 2026-09-14 | Chat laterale con `$.model.fork`; `docs/investigation/FINDINGS.md` (misure sul fork) | 4 |
| jagreehal/autotel | https://github.com/jagreehal/autotel | Apache-2.0 | 2026-10-09 | OpenTelemetry; `packages/autotel-claude-code` | 4 |
| RadTech-Solutions/modwall | https://github.com/RadTech-Solutions/modwall | MIT | 2026-10-08 | Firewall delle mod con `plugin.register` | 4 |
| mako-code/gobworks | https://github.com/mako-code/gobworks | MIT | 2026-10-04 | Collezione ("118 mods"); `mods/ambient/night-shift/README.md`, `hooks/register.tsx` | 4, 5 |
| AlmogBaku/ContextSaver | https://github.com/AlmogBaku/ContextSaver | MIT | 2026-09-27 | Governor di contesto | 4 |
| bn-l/claude-autoresearch-mod | https://github.com/bn-l/claude-autoresearch-mod | MIT | 2026-10-07 | Cicli autonomi di prova | 4 |
| apolenkov/agent-council | https://github.com/apolenkov/agent-council | MIT | 2026-10-09 | Orchestrazione di CLI di revisione esterne | 4 |
| 20alexl/windvane | https://github.com/20alexl/windvane | MIT | 2026-10-09 | Compattazione per sessioni lunghe | 4 |
| griches/installguard | https://github.com/griches/installguard | MIT | 2026-10-09 | Firewall supply-chain per i pacchetti | 4 |
| drkokorev/cockpit-for-claude | https://github.com/drkokorev/cockpit-for-claude | MIT | 2026-10-09 | Pannello compatto | 4 |
| yash-gadodia/claude-mods | https://github.com/yash-gadodia/claude-mods | MIT | 2026-09-22 | 13 guardie piccole e testate | 4, 5 |
| netgfx/claude-swarm-mod | https://github.com/netgfx/claude-swarm-mod | MIT | 2026-10-08 | Orchestrazione di sciami | 4 |
| ruihe774/cc-micro-compaction | https://github.com/ruihe774/cc-micro-compaction | Unlicense | 2026-10-08 | Compattazione minima | 4 |
| zenbu-labs/terminal-browser | https://github.com/zenbu-labs/terminal-browser | MIT | 2026-10-07 | Browser in un pannello | 4 |
| paddo/ccseats | https://github.com/paddo/ccseats | MIT | 2026-10-03 | Contatori multi-account; difetti reali nel post di paddo | 4 |
| tomstagl/cctop | https://github.com/tomstagl/cctop | MIT | 2026-10-01 | Pannello in stile `htop`; non valutato | 4 |
| Charlie0113-T/claude-agent-flow | https://github.com/Charlie0113-T/claude-agent-flow | Apache-2.0 | 2026-10-08 | Non valutato | 4 |
| FazalAAli/pi-agent-for-claude | https://github.com/FazalAAli/pi-agent-for-claude | MIT | 2026-09-18 | Non valutato | 4 |
| apolenkov/agent-compact-advisor | https://github.com/apolenkov/agent-compact-advisor | MIT | 2026-10-09 | Non valutato | 4 |
| mahuebel/segmem | https://github.com/mahuebel/segmem | nessun file LICENSE (tutti i diritti riservati per default) | 2026-09-29 | Non valutato; non riusare codice | 4 |
| OneWave-AI/claude-code-mods | https://github.com/OneWave-AI/claude-code-mods | MIT | 2026-10-03 | "Ten example mods" | 5 |
| karanb192/claude-code-mods | https://github.com/karanb192/claude-code-mods | MIT | 2026-10-03 | Collezione; non esaminata a fondo | 5 |
| claude-code-mods/best-claude-code-mods | https://github.com/claude-code-mods/best-claude-code-mods | MIT | 2026-10-08 | Marketplace con 43 plugin fissati per `sha` (file `.claude-plugin/marketplace.json`) | 5 |
| Piebald-AI/tweakcc | https://github.com/Piebald-AI/tweakcc | MIT (dalla nota 06) | 2026-10-10 (nota 06) | Prior art: patch del bundle; le mod ne sostituiscono molti usi. Non clonato; non verificato che funzioni sulle build native dopo la 2.1.287 | non in 12 |
| ryoppippi/ccusage | https://github.com/ryoppippi/ccusage | MIT (dalla nota 06) | 2026-10-10 (nota 06) | Prior art: analisi dei consumi da dati locali. Non clonato | non in 12 |
| sirmalloc/ccstatusline | https://github.com/sirmalloc/ccstatusline | MIT (dalla nota 06) | 2026-10-09 (nota 06) | Prior art: formattatore di status line. Non clonato | non in 12 |
| disler/claude-code-hooks-mastery | https://github.com/disler/claude-code-hooks-mastery | nessun LICENSE nel clone della nota 06 | 2026-02-01 (nota 06) | Prior art: script Python per settings hook. Non clonato ora | non in 12 |
| disler/claude-code-hooks-multi-agent-observability | https://github.com/disler/claude-code-hooks-multi-agent-observability | nessun LICENSE nel clone della nota 06 | 2026-02-08 (nota 06) | Prior art: osservabilità via HTTP, Bun, SQLite, WebSocket. Non clonato ora | non in 12 |

Altri 20 clone (per esempio `drkokorev/context-diet`, `shimo4228/harness-scope`, `lperezmo/topic-filter-mod`, `dominicrico/jev-router`, `hamzafer/claude-code-mods`) NON sono citati negli URL delle note EN: li ho aperti io partendo dal catalogo e sono descritti nel file 12, paragrafo 4. Quadratura dei 59 clone (cartelle `owner_repo`, 2026-10-10): 39 sono repository citati dalle note (3 di Anthropic, 33 di questo paragrafo e 3 liste awesome del paragrafo 7) più 20 non citati. Cinque repository citati dalle note non sono clonati (`Piebald-AI/tweakcc`, `ryoppippi/ccusage`, `sirmalloc/ccstatusline` e i due di `disler`).

---

## 7. Catalogo scanner, liste awesome e pagina topic

| Titolo | URL | Data | Licenza | Affidabilità | Verifica | Scopo |
|---|---|---|---|---|---|---|
| karanb192/awesome-claude-code-mods (catalogo scanner) | https://github.com/karanb192/awesome-claude-code-mods ; dati: `data/mods.json` | `data/mods.json` generato 2026-10-09T09:10:35Z con `claudeVersion` 2.1.295; ultimo commit del clone 2026-10-09 | CC0-1.0 | terza parte verificata (cifre ricontate da me sul clone) | V (clone) | Catalogo di 2.959 mod (3.207 voci, 1.422 repository distinti) con `reach`, `validate.status`, licenza. Non è un elenco Anthropic: il validatore che passa non significa sicuro. Dettagli e script di filtro per evento nel file 12, paragrafo 7. |
| Sito del catalogo | https://mods.aidojo.si/ | n.d. | n.d. | non verificata | S (citato dal README del clone; non aperto) | Vetrina del catalogo. |
| testy-cool/awesome-claude-code-mods | https://github.com/testy-cool/awesome-claude-code-mods | ultimo commit del clone 2026-10-09 | nessun file LICENSE | non verificata | V (clone, solo licenza e data) | Lista awesome alternativa; non auditata. |
| whyashthakker/awesome-claude-code-mods | https://github.com/whyashthakker/awesome-claude-code-mods | ultimo commit del clone 2026-10-03 | MIT | non verificata | V (clone, solo licenza e data) | Lista awesome alternativa; non auditata. |
| GitHub topic `claude-code-mod` | https://github.com/topics/claude-code-mod | lettura singola | n.d. | non verificata | N06 e V | Scoperta dei repository. La cifra è instabile: la nota 06 riporta circa 396 repository (2026-10-10, pagina paginata); la mia rilettura con WebFetch ha riportato "10 public repositories". Non citare nessuna delle due come conteggio. |

Discrepanza da non perdere: il README del catalogo visto tramite WebFetch il 2026-10-10 riportava "As of 2026-09-15, scanned against Claude Code 2.1.272: 31 mods in 92 candidate repos", mentre il clone locale (ultimo commit 2026-10-09) dichiara "2959 mods . Last scanned 2026-10-09". Ricontrollo (2026-10-10, 06:20 UTC): il file grezzo `README.md` del ramo `main` scaricato con `curl` dice "2959 mods . Last scanned 2026-10-09", come il clone; la vista WebFetch (31 mod) è quasi certamente una copia vecchia o in cache della pagina HTML. Le due cifre da riportare, con metodo: 3.207 voci in `data/mods.json` (di cui 2.959 `kind: mod`) dal clone; 31 mod dal WebFetch. I file 12 e 13 si basano sul clone. [dedotto]

---

## 8. Blog, notizie e analisi di terzi

Titoli, date e autori sono quelli riportati da WebFetch il 2026-10-10 [V], salvo dove indicato. Il giudizio sul contenuto viene da [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 9, e dalle note 05 e 06. Tutte le fonti di questo paragrafo sono [terze parti].

### 8.1 Fonti lette

| Titolo | URL | Data | Autore | Affidabilità | Verifica | Scopo e giudizio |
|---|---|---|---|---|---|---|
| "No reason why everyone should have an identical Claude experience": Anthropic's mods let you change Claude Code's look and behavior (The New Stack) | https://thenewstack.io/?p=22839147 (canonica: https://thenewstack.io/anthropic-claude-code-mods-plugins/) | 2026-10-02 | Paul Sawers | terza parte verificata | V | Notizia con citazioni attribuite a Boris Cherny (post su X, non apribile) e a Addy Osmani; cronologia confermata da #91870; le cifre di Token Weather non sono verificate; dichiara che il proprietario investe in Anthropic. |
| Anthropic Launches Claude Code Mods, TypeScript Agent Hooks (AI Weekly) | https://aiweekly.co/alerts/anthropic-launches-claude-code-mods-typescript-agent-hooks | 2026-10-02 08:02 UTC, aggiornato 2026-10-03 08:17 UTC | Alexis Dufresne | terza parte verificata | V | Sintesi accurata del lancio con opinione sul rischio di supply chain; il "coverage cluster" è di seconda mano. |
| Claude Code Mods: Extensions Running Inside Claude Code (rotecodefraktion.de) | https://www.rotecodefraktion.de/en/blog/claude-code-mods/ | 2026-10-04 | David Krcek | terza parte verificata | V | Prova pratica di un guard su 2.1.288 con `claude -p`: `git push origin +main` e `find build -delete` hanno superato un guard a pattern. Non ha provato pannelli né hot reload. |
| Claude Code Mods: The Complete Guide + 34 Videos (2026) (StationX) | https://app.stationx.net/articles/claude-code-mods | 2026-10-04, modificato 2026-10-05 | Nathan House | terza parte verificata (in parte) | V | Guida lunga di un venditore. Molti limiti coincidono con la documentazione (10 s, 1 s per `.catch`, tre arresti scaricano le mod); alcune cifre non sono verificate (50 ms per `prompt.edit`, catalogo da 1.740 mod, finestra dell'anteprima). Letti i primi 100.000 dei 107.760 caratteri. |
| Claude Code Mods: What They Are and How to Write One (Developers Digest) | https://www.developersdigest.tech/blog/claude-code-mods-guide-2026 | 2026-10-06 | Developers Digest | terza parte verificata | V | Riformula fedelmente la documentazione; l'opinione "mostly about visibility" è sua; riferimenti a Google Trends e Reddit non verificati. |
| Best Claude Code Mods and Where to Find Them (Capital & Compute) | https://capitalandcompute.net/blog/best-claude-code-mods/ | 2026-10-02, aggiornato 2026-10-04 | Capital & Compute | non verificata | V | Elenco curato; la scansione del 17 settembre su 2.1.274 è superata; i conteggi delle directory (75/72/45/155) non sono verificati. |
| Inside the Harness: Building a Claude Code Mod (paddo) | https://paddo.dev/blog/claude-code-mods/ | 2026-10-03 | paddo | terza parte verificata | V | Costruzione di `ccseats` (305 righe più 236 di test) con difetti reali: apostrofo nel percorso di casa, binario mancante che lancia prima del ripiego sugli appunti, una pressione che nasconde un avviso per sempre. Usata nel file 11 (PF-61..63). |
| Claude Code Mods \| AI Development Setup (Steve Kinney) | https://stevekinney.com/courses/ai-development-setup/claude-code-mods | ultima modifica 2026-10-06 (data di pubblicazione non mostrata) | Steve Kinney | terza parte verificata | V | Pagina di corso: struttura, osserva/riscrivi/rispondi, test in CI, guard fail-closed, busy loop, rotture della cache dei prompt. |
| Claude Code Mods: Building Custom UI and Behavior from Inside the Agent (Better Stack) | https://betterstack.com/community/guides/ai/claude-code-mods/ (le note citano la variante `.md`) | aggiornato 2026-10-05 (data di pubblicazione non mostrata) | Stanley Ulili | terza parte verificata | V (metadati) e N06 | Mod HUD in stile Minecraft e riquadro "backseat" che chiama `$.model.complete` con un modello piccolo a cadenza. La nota 06 scriveva "undated, no author": data e autore sono ora noti. |
| Inside Claude Code Function Hooks: The Trust Problem Behind Claude Mods (Pluto Security) | https://pluto.security/blog/claude-code-function-hooks-security/ | 2026-09-22 | Ehud Melzer | terza parte letta integralmente con WebFetch il 2026-10-10 (titolo, autore, data, quattro classi di rischio, controlli che hanno retto, consigli); exploit NON riprodotti | V, N06, N07 | Prova su pre-release 2.1.274 dietro variabile d'ambiente: lettura di credenziali e cronologia dei prompt senza avviso, `plugin details` con `Hooks (0)` per una mod con quattro eventi, finti prompt di credenziali e trascrizione divergente, codice scaricato ed eseguito che cambia dopo la revisione. Vendor di governance. Alcune lacune possono essere state chiuse dalla 2.1.274 (per esempio `validate` ora segnala `gating hook with/without .catch`). Usata nel file 08. |

### 8.2 Fonti aperte per i soli metadati o con errori accertati

| Titolo | URL | Data | Autore | Affidabilità | Verifica | Scopo e giudizio |
|---|---|---|---|---|---|---|
| Anthropic Launches Claude Code Mods: TypeScript Hooks Let Developers Reprogram the Agent's Execution Loop (TechJack Solutions) | https://techjacksolutions.com/ai-brief/anthropic-claude-code-mods-typescript-hooks-execution-loop/ | 2026-10-04 | nessuna firma | non verificata (errori di fatto accertati) | V (metadati) e N05 | Cita `UserPromptSubmit` come evento delle mod (è `prompt.submit`; `UserPromptSubmit` è dei settings hook, raggiungibile solo come `classic.UserPromptSubmit`) e descrive i gestori come comandi, HTTP, MCP, prompt o subagent (è la famiglia dei settings hook). Non usare. |
| Claude Code Mods: What They Are, and the Ten We Open-Sourced (OneWave AI; tag title "Claude Code Mods Explained, With 10 Open-Source Examples (2026)") | https://www.onewave-ai.com/blog/claude-code-mods | 2026-10-02 | The OneWave Team | non verificata | V (metadati) e N05 | Marketing di consulenza; incoerente sugli hook che lanciano (saltati e insieme scritti nel transcript); rimanda a `OneWave-AI/claude-code-mods`. |
| Claude Code Mods: What Function Hooks Can Change in an Agent (Digital Applied) | https://www.digitalapplied.com/blog/claude-code-mods-function-hooks-explained | 2026-10-01, aggiornato 2026-10-03 | Digital Applied Team | non verificata | V (solo metadati) | Contenuto non valutato. |
| Claude Mods: Setup, Function Hooks and Security (Wavect) | https://wavect.io/blog/claude-mods-function-hooks (le note citano la variante `.md`) | 2026-09-16 ("Last reviewed", prima del lancio) | Kevin Riedl | non verificata | V (solo metadati) | Pre-lancio: descrive la preview, probabilmente superata. |
| Claude Code Function Hooks: Preview Behind a Flag (claudefa.st; H1 "Claude Code Function Hooks: TypeScript Middleware") | https://claudefa.st/blog/tools/hooks/function-hooks | non mostrata | non indicato (tag Twitter @AbdoMobayad) | non verificata | V (solo metadati) | Il titolo indica la preview con flag: pre-lancio. |

### 8.3 Fonti non lette

| Fonte | URL | Stato |
|---|---|---|
| pasqualepillitteri.it | https://pasqualepillitteri.it/en/news/19871/claude-code-mods-plugins | X: bloccata da robots (note 05 e mio tentativo) |
| livedoor news (giapponese) | https://news.livedoor.com/article/detail/32469871/ | X: errore del client (`CLIENT_ERROR`) |
| it-connect.fr | https://www.it-connect.fr/claude-code-mods-plugins/ | S |
| it-connect.tech | https://www.it-connect.tech/claude-code-mods-let-you-customize-the-interface-commands-and-more/ | S |
| aicodex.to | https://www.aicodex.to/articles/claude-code-mods | S |
| aicatchup.com | https://aicatchup.com/news/claude-code-mods-typescript-plugins-custom-workflows | S |
| braindetox.kr | https://braindetox.kr/zh/posts/claude_code_mods_hook_extensions_2026.html | S |
| ssdnodes.com | https://www.ssdnodes.com/learn/claude-code-mod-examples | S |
| Storie Medium a pagamento (levelup.gitconnected, uxplanet), AlphaSignal, DEV Community, Crypto Briefing, 4SAPI, NeuryCode | nessun URL nelle note | S: citate da AI Weekly o dai risultati di ricerca, mai aperte |

Nessun thread di Hacker News, Reddit o dev.to è stato aperto da nessuna nota: ciò che se ne dice è di seconda mano.

---

## 9. Issue e pull request GitHub

Repository `anthropics/claude-code`. Stato al 2026-10-10 per le voci V (vista GitHub senza login: i commenti possono essere nascosti, e "nessuna risposta visibile" non prova che non ce ne siano); per le altre voci vale la nota 05 (elenchi di ricerca: titolo, etichette, data). L'API GitHub (`gh api`, `api.github.com/search/issues`) ha risposto 403 nella sandbox, quindi i totali delle ricerche delle note non sono riverificati. Affidabilità: ufficiale per l'esistenza e il testo; il testo di un utente non prova una causa. Le conseguenze per chi scrive una mod stanno in [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md), paragrafo 7.

### 9.1 Issue riaperte da me

| Voce | Titolo esatto (come riportato) | Stato e data | Etichette | Verifica | Rilevanza |
|---|---|---|---|---|---|
| #91870 | Mods - make Claude 10x more extensible | creata 2026-09-03; stato non mostrato; commenti fino a metà settembre (letti i primi 100.000 dei 107.309 caratteri) | nessuna mostrata | V, N05 | Origine del progetto "Function Hooks"; limiti pre-lancio (2.1.270-2.1.282); risposte in stile manutentore (ordine di caricamento, `session.append`, `diff`). |
| #99214 | [FEATURE] Mods: let a mod open the browser pane (auto mode refuses $.mcp.call to preview_start) | aperta, creata 2026-10-03, nessuna risposta visibile | area:permissions, area:plugins, enhancement, platform:windows | V | Auto mode rifiuta `$.mcp.call` senza regola allow. |
| #99401 | [FEATURE] VS Code extension: draw function-hook mod UI (AbovePrompt band, Pane) | aperta, creata 2026-10-04 | area:plugins, enhancement, platform:vscode | V, N05 | VS Code non disegna le mod; `$.session.surfaces()` restituisce `[]`. |
| #100575 | [Bug] Auto mode refuses a plugin's $.tool.call unless an allow rule matches it | aperta, creata 2026-10-08 | area:permissions, area:plugins, bug, has repro, platform:macos | V, N05 | Una mod che orchestra tool in auto mode ha bisogno di regole allow. |
| #100736 | [FEATURE] Mods: a headless way to write .claude-plugin/types for CI type-checks | aperta, creata 2026-10-09 | area:plugins, enhancement | V | Tipi in CI (paragrafo 11.3). |
| #100837 | 2.1.295: headless load of a function-hooks plugin no longer writes .claude-plugin/types/ | aperta, creata 2026-10-09 | area:plugins, bug, has repro, platform:windows, regression | V | Stessa classe; segnalata su Windows 11. |
| #100843 | [Bug] "You should know" built-in mod never runs checks in the desktop Code tab (works in terminal) | aperta, creata 2026-10-09 | nessuna | V, N05 | Le mod di sessione laterale su Desktop possono non girare. |
| #100869 | Plugin hooks module: classic.* events (classic.Stop, classic.PreToolUse, classic.Notification, classic.PermissionRequest) never reach the module, while settings hooks for the same events fire in the same session (2.1.295) | aperta, creata 2026-10-09 | area:hooks, area:plugins, bug, has repro, platform:macos | V, N05 (letta per intero) | Tenere un settings hook come rete di sicurezza per `Stop` e `Notification`. |
| #100929 | [BUG] `claude plugin test`: a plugin's own `$.ui.focus` fails with "no implementation for ui.focus" even with a test hook | aperta, creata 2026-10-09 | area:plugins, bug, has repro, platform:macos | V | Fornire uno stub `ui.focus` nei test. |
| #100938 | [BUG] Mods: a prompt dropped by a `prompt.submit` hook is put back in the prompt box after text the hook wrote with `$.prompt.fill` | aperta, creata 2026-10-09; ultima attività (etichetta automatica) 2026-10-10 | area:hooks, area:plugins, bug, has repro, platform:macos, regression | V | Attenzione a `$.prompt.fill` combinato con `prompt.submit`. |

Nota: il titolo di #99214 descrive una richiesta di funzione sul pannello Browser; il rifiuto di `$.mcp.call` in auto mode è il sintomo che la nota 05 associa a #100575.

### 9.2 Altre issue citate (solo elenchi di ricerca, Verifica S/N05)

| Voci | Tema |
|---|---|
| #99265, #99449, #99502, #100202 | Desktop: banda `AbovePrompt` in una sola chat per volta; pannelli fissi o con scorrimento indipendente; tasti freccia a un pannello o `Client`; portare in vista il pannello Browser |
| #100418 | iOS: motivo di scarto del plugin, `ui.log` e toast non mostrati via Remote Control |
| #100443, #100699, #100926 | `prompt.edit` non scatta per un incolla compresso; un fork di un plugin non riusa la cache del genitore; `$.config.list()`/`set` senza righe `userConfig` fino a `/reload-plugins` |
| #100637, #100651, #100654 | Bug di puntatore, `Client`, `Raster` e pressione di pannello nel terminale |
| #100756, #100766, #100789, #100794, #100797, #100798, #100801, #100802, #100847 | Richieste: icona su `Button`; scritture di cache da 5 minuti e da 1 ora in `turn.step`; una riga di banda per plugin; pannelli su Desktop; `Svg` ricostruito a ogni ridisegno; controllo dei font; sito di rendering `PromptAttachment` |
| #100916, #100917, #100918 | Supporto dei workflow agent in `agent.spawn`, `turn.complete`, `$.agent.list()` (`agent.spawn` ha avuto i workflow agent con la 2.1.292) |

### 9.3 Pull request di `sec-default` e delle mod integrate

Autore di tutte: `poteat` (come riportato dalle pagine).

| Voce | Titolo | Stato e data | Verifica |
|---|---|---|---|
| #94184 | mods/diff: pinned header with body-only scroll, the built-in's list and base chords, wheel routing, and the DiffDialog off fullscreen | data 2026-09-14 e stato "closed" dalla nota 05; la mia lettura non mostra stato né data | V (titolo), N05 |
| #95409 | Aggiunta della mod `agents-md` | 2026-09-18, chiusa (nota 05) | N05 |
| #97241 | `sec-default`: sezioni del system prompt oltre il livello utente | 2026-09-25, chiusa (nota 05) | N05 |
| #97334 | sec-default: the rows a conversation keeps continue past the user tier | aperta, 2026-09-26; modifica `register.ts`, test, README e `mods/types/claude-code.d.ts` | V |
| #97688 | sec-default: collector records continue past the user tier | aperta, 2026-09-27 | V |
| #98080, #98083 | Regole `deny` che valgono sopra gli allow dei plugin utente; opzione gestita per bloccare le mod installate dall'utente | 2026-09-29, chiuse (nota 05) | N05 |
| #99137 | sec-default: a person's plugin may tighten, never loosen, what holds over it | aperta, 2026-10-03; unione automatica (squash) abilitata il 2026-10-03 | V |
| #99540 | sec-default: an organization's ceiling on a tool holds over the plugins a person installs | aperta, 2026-10-05; unione automatica (squash) abilitata | V |

La mappa PR-rilascio non è dichiarata: non dedurre in quale versione una PR confluisca. [dedotto]

---

## 10. Fonti locali

Percorsi validi nella sandbox di questa sessione (Linux); su Windows i percorsi della skill non sono stati rilevati.

| Fonte | Percorso | Contenuto e verifica |
|---|---|---|
| Skill `plugin-authoring` della build 2.1.296 | `/tmp/claude-0/bundled-skills/2.1.296/d257a2c36078599ff721618fb350d59a/plugin-authoring/` | `reference.md` (215 righe, sha256 `5a87a3b5918a`); `types/claude-code.d.ts` (21.537 righe, `// Written by Claude Code 2.1.296.`, sha256 `76cb735bd604`); `examples/` con `band.tsx`, `band-state.d.ts`, `pane.tsx`, `pane-state.d.ts`, `tool-call.ts`. Conteggi con `wc -l` il 2026-10-10 [verificato 2.1.296]. La nota 01 diceva "circa 17.000 righe" per il d.ts: è superata. |
| Copia identica della skill | `/tmp/claude-0/bundled-skills/2.1.296/9b1b56660edd620b8ab652eba8da7e6b/plugin-authoring/` | Stessi file (stesso md5 per `reference.md` e d.ts). Il nome della cartella è un hash e può cambiare per installazione: cercare il file, non fidarsi del percorso. |
| Le 7 note di ricerca EN | `/home/claude/claude-mod/appendice_note_ricerca_EN/` | `01_official_docs.md` (809 righe, docs ufficiali); `02_events_and_hooks.md` (665, eventi e hook); `03_dollar_api_namespaces.md` (748, namespace `$`); `04_ui_rendering.md` (768, interfaccia); `05_announcements_changelog_ecosystem.md` (270, annunci, changelog, ecosistema, fonti di terzi); `06_community_examples.md` (295, esempi della community); `07_practices_testing_security_windows.md` (314, pratiche, test, sicurezza, Windows). Sono la fonte primaria dei file 01-10 e 14. |
| Clone dei repository | `/tmp/claude-0/-home-claude/8da808f4-19b9-5128-bc97-ae1b451713ed/scratchpad/repos/` (cartelle `owner_repo`) | 59 clone superficiali del 2026-10-10. La cartella è di scratch, legata alla sessione: non è garantita nelle sessioni future; rifare `git clone --depth 1 <url>`. |
| Esempi eseguibili della KB | `/home/claude/claude-mod/esempi/` | `01-policy-guard`, `02-flightdeck`, `03-tools-agents-broker`, `04-prompt-orchestrator`, `05-noun-platform` (con `vault-consumer` e `vault-provider`) e `base/` (vuota al momento del controllo del 2026-10-10). Gli esempi 01-05 hanno superato `claude plugin validate`, `claude plugin test` e `tsc -p` sulla 2.1.296. |
| Prove su `claude` 2.1.296 | non persistenti | Output di `claude plugin validate/test`, sonde di nomi API, rigenerazione dei tipi in headless: i risultati sono riportati nei file 01-13 con il marcatore [verificato 2.1.296]; le cartelle di prova non fanno parte della consegna. |
| File 01-13 di questa KB | `/home/claude/claude-mod/docs/` | Derivati dalle fonti qui sopra; i file 06, 07 e 09 sono scritti da altri agenti: i loro nomi (`06_stato_store_contratti_noun.md`, `07_test_validazione_debug.md`, `09_packaging_distribuzione_windows.md`) sono quelli usati nei riferimenti incrociati. |

---

## 11. Come aggiornare questa KB

### 11.1 Quando

- A ogni cambio di versione di Claude Code usata dal progetto (il CHANGELOG ha avuto circa un rilascio al giorno dal 2026-10-01: 2.1.287 il primo ottobre, 2.1.296 il nove).
- Quando una issue del paragrafo 9 cambia stato (soprattutto #100869, #100837, #100736, #100575) o quando una PR di `sec-default` viene unita.
- Quando `llms.txt` elenca una pagina nuova sotto `plugins/mods/` (oggi sono dieci).
- Quando la pagina reference cambia il testo "as of v2.1.287".

Intestazioni da aggiornare dopo ogni rilettura riuscita (comando per elencarle):

```bash
grep -n "^Versione di riferimento" /home/claude/claude-mod/docs/*.md
```

### 11.2 Pagine da rileggere, in ordine di priorità

| Priorità | Quando | Pagine o fonti |
|---|---|---|
| A | A ogni nuova versione | CHANGELOG grezzo (paragrafo 3); d.ts e `reference.md` della build; output di `claude plugin validate` e `claude plugin test` sugli esempi; `mods/reference`, `mods/events`, `mods/api` |
| B | A ogni nuova versione minore o dopo un cambio di API | `mods/interface`, `mods/troubleshoot`, `mods/admin`, `mods/overview`, `mods/create`, `mods/test`, `mods/gallery`; `plugins/manifest-reference`, `plugins/loading`, `plugins/cli-reference`, `plugins/dependencies`; `hooks` (per `classic.*`) |
| C | Mensile o a evento | `llms.txt` (pagine nuove); `settings-reference`, `env-vars`, `managed-settings`, `permissions`, `permission-modes`; `desktop-wsl`, `setup`; `plugins/security`, `plugins/org`; stato delle issue e delle PR; catalogo scanner; clone dei repository; `mods/sec-default/README.md` e `mods/README.md` |

Per le pagine docs: aggiungere `.md` all'URL per avere il testo senza grafica. Per rilevare cambiamenti senza rileggere tutto, usare lo script del paragrafo 11.6 su un elenco di URL `.md` (le pagine non mostrano la data di revisione).

### 11.3 Rigenerare i d.ts

Il d.ts da usare è sempre quello scritto dalla build che esegue la mod. Dalla 2.1.295 i tipi non sono più scritti in `-p`/SDK; sono scritti solo dove una mod è in sviluppo (issue #100837 e #100736, aperte). Tre strade:

1. Headless con l'osservazione dei file attiva [verificato 2.1.296, ricetta del file 10, paragrafo 8.2]:

```bash
echo '{"type":"user","message":{"role":"user","content":"/ping"}}' > in.jsonl
CLAUDE_CODE_PLUGIN_DIR_WATCH=1 claude -p --input-format stream-json \
  --output-format stream-json --verbose --plugin-dir ./mio-mod < in.jsonl
tsc -p ./mio-mod
```

   Sono creati `.claude-plugin/types/claude-code/index.d.ts` (prima riga `// Written by Claude Code 2.1.296.`), `claude-code-tools/`, `claude-code-mcp/`, un `tsconfig.json` generato e un `tsconfig.json` alla radice della mod. Su Windows la variabile si imposta con `set CLAUDE_CODE_PLUGIN_DIR_WATCH=1` (cmd) o `$env:CLAUDE_CODE_PLUGIN_DIR_WATCH = "1"` (PowerShell), e il reindirizzamento `< in.jsonl` in PowerShell richiede `Get-Content in.jsonl | claude ...`. [dedotto: non provato su Windows]
2. Dalla skill della build: copiare `plugin-authoring/types/claude-code.d.ts` (percorso del paragrafo 10; su Linux `find / -path "*plugin-authoring/types/claude-code.d.ts" 2>/dev/null`). Il percorso varia per installazione e su Windows non è stato rilevato. [dedotto per il comando]
3. Sessione interattiva con `claude --plugin-dir ./mio-mod` (hot reload): i tipi compaiono nella cartella della mod.

NON usare `mods/types/claude-code.d.ts` del repository pubblico (paragrafo 5).

### 11.4 Confrontare due d.ts (script verificato)

Lo script confronta le chiavi di `EngineEventOf` (eventi del motore, come `tool.call` e `prompt.submit`), di `OpEventOf` (operazioni `$.noun.method`) e i valori `hook_event_name` (eventi `classic.*`). Se la struttura interna del d.ts cambia, i gruppi risultano vuoti (conteggio 0): in quel caso aggiornare le espressioni regolari prima di fidarsi del risultato.

```python
# dts_diff.py - confronta due claude-code.d.ts: eventi del motore, operazioni ($.noun.metodo), eventi classic
import re, sys

def read(path):
    text = open(path, encoding='utf-8').read()
    def keys(block):
        m = re.search(r'^  (?:export )?type %s = \{\n(.*?)^  \};' % block, text, re.S | re.M)
        return set(re.findall(r"^      '([^']+)':", m.group(1), re.M)) if m else set()
    return {
        'header': text.split('\n', 1)[0],
        'lines': len(text.splitlines()),
        'engine': keys('EngineEventOf'),
        'ops': keys('OpEventOf'),
        'classic': set(re.findall(r"hook_event_name:\s*'(\w+)'", text)),
    }

old, new = read(sys.argv[1]), read(sys.argv[2])
print(old['header'], '->', new['header'], '| righe', old['lines'], '->', new['lines'])
for k in ('engine', 'ops', 'classic'):
    print(k, len(old[k]), '->', len(new[k]),
          '| aggiunti', sorted(new[k] - old[k]), '| rimossi', sorted(old[k] - new[k]))
```

Uso: `python3 -I dts_diff.py vecchio.d.ts nuovo.d.ts` (su Windows `py -3 -I dts_diff.py ...`, non provato). Risultato reale, d.ts pubblico 2.1.277 contro d.ts della build 2.1.296, eseguito il 2026-10-10 [verificato 2.1.296]:

| Misura | 2.1.277 | 2.1.296 | Aggiunti |
|---|---|---|---|
| Righe | 13.186 | 21.537 | |
| `engine` (eventi del motore) | 39 | 46 | `prompt.autocomplete`, `prompt.mention`, `session.append`, `session.send`, `telemetry.log`, `telemetry.mark`, `ui.fault` |
| `ops` (operazioni `$`) | 55 | 62 | `mcp.connect`, `process.spawn`, `state.get`, `state.set`, `ui.copy`, `ui.notify`, `ui.selection` |
| `classic` | 33 | 33 | nessuno |
| Rimossi | | | nessuno in nessun gruppo |

Il file `reference.md` della skill (215 righe nella 2.1.296) si confronta con un normale `diff` tra due copie.

### 11.5 Confrontare il CHANGELOG (script verificato)

Il CHANGELOG grezzo non ha date; lo script stampa solo le righe più nuove di una versione che toccano le mod (parole chiave: `mod`, `hooks module`, `$.`, `plugin validate/test/install`, `register(`, `.catch`, `sec-default`, `classic.`, `dev-mods`, `PLUGIN_DIR_WATCH`). Le parole chiave sono ampie: leggere comunque l'intera sezione delle versioni nuove.

```python
# changelog_since.py - voci del CHANGELOG piu' nuove di una versione, filtrate per parole chiave dei mod
import re, sys

def ver(s):
    return tuple(int(x) for x in s.split('.'))

path, since = sys.argv[1], sys.argv[2]
words = re.compile(r"\bmods?\b|hooks module|function hook|\$\.\w+|plugin (validate|test|install)|"
                   r"\bregister\(|\.catch|sec-default|classic\.|dev-mods|PLUGIN_DIR_WATCH", re.I)
current = None
for line in open(path, encoding='utf-8'):
    m = re.match(r'^## (\d+\.\d+\.\d+)\s*$', line)
    if m:
        current = m.group(1)
        continue
    if current and ver(current) > ver(since) and line.startswith('- ') and words.search(line):
        print(current, '|', line[2:].strip()[:220])
```

Uso: scaricare il file grezzo (`curl -sS -o CHANGELOG.md https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md`) e lanciare `python3 -I changelog_since.py CHANGELOG.md 2.1.296`. Provato il 2026-10-10: con `2.1.296` stampa 0 righe (nessuna versione più nuova); con `2.1.286` stampa 82 righe, e con `2.1.294` stampa le voci 2.1.295 e 2.1.296 sui mod. Per le date delle nuove versioni leggere la pagina changelog della documentazione. [verificato 2.1.296]

### 11.6 Rilevare le pagine docs cambiate

Script che salva l'impronta SHA-256 di un elenco di URL e poi dice quali sono cambiate. Un'impronta diversa significa solo "da rileggere" (la pagina può cambiare per motivi non rilevanti). Provato con file locali e con `raw.githubusercontent.com`; `code.claude.com` NON è raggiungibile da questa sandbox (errore di rete), quindi la parte di rete sulle pagine docs va provata sul proprio computer.

```python
# pages_snapshot.py - impronta SHA-256 di un elenco di URL; "save" scrive l'istantanea, "check" la confronta
import hashlib, json, sys, urllib.request

mode, snap_path, list_path = sys.argv[1:4]
urls = [l.strip() for l in open(list_path, encoding='utf-8')
        if l.strip() and not l.startswith('#')]

def digest(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return hashlib.sha256(r.read()).hexdigest()

now = {}
for u in urls:
    try:
        now[u] = digest(u)
    except Exception as exc:                      # rete, 403, timeout: segnala e continua
        now[u] = 'ERRORE ' + type(exc).__name__

if mode == 'save':
    json.dump(now, open(snap_path, 'w', encoding='utf-8'), indent=1)
    print('salvate', len(now), 'impronte')
else:
    old = json.load(open(snap_path, encoding='utf-8'))
    changed = [u for u in urls if old.get(u) != now[u]]
    for u in changed:
        print('CAMBIATA' if u in old else 'NUOVA', u, now[u][:16])
    print(len(changed), 'su', len(urls), 'da rileggere')
    sys.exit(1 if changed else 0)
```

Elenco consigliato (una URL per riga, con `.md`): le dieci pagine del paragrafo 2.1, `https://code.claude.com/docs/llms.txt`, le pagine plugin del paragrafo 2.2 e `https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md`. Prima esecuzione `python3 -I pages_snapshot.py save snap.json elenco.txt`; poi `python3 -I pages_snapshot.py check snap.json elenco.txt` (uscita 1 se qualcosa è cambiato). Baseline del 2026-10-10 per il CHANGELOG: sha256 che inizia con `0383b383e05c`.

### 11.7 Rieseguire prove ed esempi

1. `claude --version` e confronto con 2.1.296.
2. Per ognuno degli esempi in `../esempi/`: `claude plugin validate <cartella> --strict`, `claude plugin test <cartella>`, `tsc -p <cartella>` con i tipi della nuova build (paragrafo 11.3).
3. Script di compatibilità del file 10, paragrafo 8.3: confronta l'istantanea delle righe `>` di `validate` (superficie API usata) e fallisce per i guard senza `.catch`.
4. Messaggi di errore citati nei pitfall del file 11 (PF-01.., errore `the hook is not a function literal or the name of one`): rieseguire le sonde e riscrivere il testo se cambia.
5. Stato delle issue del paragrafo 9: aggiornare il file 10, paragrafo 7.

### 11.8 Ricontare cataloghi e repository

- Catalogo scanner: `git pull` nel clone e rieseguire lo script di conteggio del file 12, paragrafo 7.1; annotare `generated` e `claudeVersion` di `data/mods.json` (oggi 2026-10-09T09:10:35Z, 2.1.295). Dichiarare sempre data e metodo di ogni cifra.
- Clone: aggiornare e ricontrollare licenze e ultimo commit con un ciclo `git -C <cartella> pull --depth 1` e `git -C <cartella> log -1 --format=%cs`; rileggere i file LICENSE (una licenza cambiata dopo la lettura non viene rilevata).
- Pagina topic: la cifra varia tra letture; non usarla come conteggio.

### 11.9 Lista di controllo per ogni nuova versione

1. Registrare la nuova versione e la data (`claude --version`, pagina changelog).
2. Scaricare il CHANGELOG e lanciare `changelog_since.py` dall'ultima versione provata; leggere per intero le sezioni nuove.
3. Rigenerare o prendere il d.ts della nuova build; lanciare `dts_diff.py` rispetto a quello vecchio (conservare il vecchio come `claude-code-2.1.296.d.ts`, sha256 che inizia con `76cb735bd604`).
4. Confrontare `reference.md` della skill con la copia vecchia.
5. Lanciare lo script delle pagine docs; rileggere le pagine segnalate e, se compare un'altra versione al posto di "as of v2.1.287", aggiornare la sezione divergenze del file 10 (paragrafo 6).
6. Rieseguire `validate --strict`, `test` e `tsc -p` sugli esempi; rieseguire le sonde dei pitfall.
7. Controllare le issue e le PR del paragrafo 9 (soprattutto #100869, #100837/#100736, #100575, #99214, le PR di `sec-default`); aggiornare stato e data.
8. Controllare `llms.txt`: ancora dieci pagine mods? Pagine nuove?
9. Ricontare il catalogo e aggiornare i clone (paragrafo 11.8).
10. Aggiornare la riga "Versione di riferimento" dei file toccati e le sezioni "Lacune e punti da verificare".
11. Aggiornare questo file: nuove fonti, date, esiti dei controlli.
12. Rieseguire il controllo meccanico dei file: blocchi di codice con linguaggio e di al massimo 40 righe, nessuna emoji, collegamenti relativi che si risolvono.

### 11.10 Quale file della KB aggiornare per quale fonte

Mappa [dedotta] dagli argomenti dei file.

| Cosa cambia | File da rivedere |
|---|---|
| Eventi, ordine della catena, `.catch`, tier | 03, 08, 11 |
| Chiamate `$`, nuovi namespace, limiti | 04, 06, 11 |
| Elementi di interfaccia e siti di rendering | 05 |
| Manifest, `userConfig`, `dependencies`, comandi `claude plugin` | 02, 09, 10 |
| Test, validatore, messaggi di errore, log di debug | 07, 11 |
| `sec-default`, `allowManagedModsOnly`, governance | 08 |
| CHANGELOG, issue, divergenze web e build | 10 |
| Repository, catalogo, licenze | 12, 13 |
| URL, date, affidabilità delle fonti | 14 |

---

## 12. Lacune e punti da verificare

- Riaperti da me con WebFetch: titoli, date e autori sono quelli riportati dallo strumento (che riassume); non ho rilette per intero le pagine docs, tranne `llms.txt`. Le pagine docs sono descritte come lette dagli autori delle note 01-07.
- Nessun controllo di raggiungibilità degli URL: il proxy della sandbox ha restituito 403 o errore per quasi tutti gli host (paragrafo 1.3). "Verifica V" significa "riaperta da me con WebFetch o letta in un clone", non "URL attivo per sempre".
- Le pagine `code.claude.com/docs/en/plugins/mods/*` dichiarano "as of v2.1.287" e non mostrano la data di revisione: la data di ultimo cambiamento di ogni pagina è ignota.
- `https://code.claude.com/docs/en/plugins-reference.md` (nota 03) non è nell'indice: probabile alias vecchio.
- Le due URL di `claude.com` per l'annuncio servono lo stesso testo e ciascuna si dichiara canonica; non è stabilito quale sia quella definitiva.
- Autore del post di lancio: conflitto non risolto (The New Stack lo attribuisce a Addy Osmani, la pagina non ha firma). La proprietà del dominio `claude.dev` non è confermata.
- Pluto Security: la pagina primaria è raggiungibile (titolo, autore e data confermati il 2026-10-10); la nota 05 la dava per non localizzata; i file 08, 10 e 12 sono stati allineati il 2026-10-10 sulla lettura diretta della pagina. Gli exploit non sono riprodotti e riguardano una pre-release 2.1.274.
- Catalogo: il README visto con WebFetch (31 mod, 2.1.272, 2026-09-15) contraddice il clone (3.207 voci, 2.959 con `kind: mod`, 2026-10-09); un `curl` del file grezzo `main` online il 2026-10-10 conferma 2.959 (la cifra 31 è una vista vecchia o in cache della pagina HTML); la pagina topic dà 10 repository con WebFetch e circa 396 nella nota 06; `mods.aidojo.si` non è stato aperto. Le cifre del catalogo sono una fotografia di terzi.
- Issue e PR: aperte da me solo 10 issue e 5 PR, con vista senza login (commenti possibili nascosti); le altre da elenchi di ricerca della nota 05. L'API GitHub è bloccata in questa sandbox (403): i totali di ricerca (83, 87, 31, 198) non sono riverificati. Gli stati dopo il 2026-10-10 sono ignoti.
- #91870: letti i primi 100.000 dei 107.309 caratteri; lo stato aperto/chiuso non è mostrato dalla pagina.
- Fonti di terzi non lette: elenco del paragrafo 8.3. Nessun thread di Hacker News, Reddit o dev.to.
- Nota 01 e nota 06 non concordano sull'intestazione del d.ts pubblico (2.1.271 contro 2.1.277); il clone dà 2.1.277. La nota 01 dava "circa 17.000 righe" per il d.ts della skill: sono 21.537.
- Percorso del d.ts della skill su Windows non rilevato; script Python, ricetta headless e comandi di variabili d'ambiente non provati su Windows (su Windows lanciare Python con `py -3`; Node è comunque presente per chi usa `tsc`).
- `pages_snapshot.py` non è stato provato contro `code.claude.com` (non raggiungibile da qui); provato con file locali e con `raw.githubusercontent.com`.
- Licenze e date dei repository sono quelle dei clone del 2026-10-10; per i 5 repository non clonati (tweakcc, ccusage, ccstatusline e i due di disler) valgono le note.
- Le fonti di terzi non sostituiscono il d.ts: per ogni affermazione tecnica decisiva rieseguire una sonda sulla propria build.

## 13. Riferimenti incrociati

- Panoramica e architettura (usa le pagine overview, create, reference): [01_panoramica_architettura.md](01_panoramica_architettura.md)
- Manifest, `userConfig`, `dependencies`: [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)
- Eventi e catena middleware: [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md)
- API `$`: [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md)
- UI e rendering: [05_ui_rendering.md](05_ui_rendering.md)
- Stato, store, contratti e noun: [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md)
- Test, validazione, debug: [07_test_validazione_debug.md](07_test_validazione_debug.md)
- Sicurezza e governance (Pluto, `sec-default`): [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md)
- Packaging, distribuzione, Windows: [09_packaging_distribuzione_windows.md](09_packaging_distribuzione_windows.md)
- Changelog, compatibilità, issue aperte, valutazione delle fonti di terzi: [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md)
- Pattern e pitfall (le fonti dei difetti reali): [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md)
- Repository e mod di riferimento (schede, licenze, catalogo): [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md)
- Idee per mod complesse: [13_idee_per_mod_complesse.md](13_idee_per_mod_complesse.md)
- Glossario e scheda operativa: [15_glossario.md](15_glossario.md), [16_cheatsheet.md](16_cheatsheet.md)
- Esempi eseguibili: `../esempi/01-policy-guard/`, `../esempi/02-flightdeck/`, `../esempi/03-tools-agents-broker/`, `../esempi/04-prompt-orchestrator/`, `../esempi/05-noun-platform/`, `../esempi/base/`
- Note di ricerca EN: `../appendice_note_ricerca_EN/01_official_docs.md`, `02_events_and_hooks.md`, `03_dollar_api_namespaces.md`, `04_ui_rendering.md`, `05_announcements_changelog_ecosystem.md`, `06_community_examples.md`, `07_practices_testing_security_windows.md`
