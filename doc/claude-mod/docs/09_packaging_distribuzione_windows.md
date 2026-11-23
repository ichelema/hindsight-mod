# 09 - Packaging, distribuzione e Windows: marketplace, installazione, versioni, bundling e consegna

Versione di riferimento: Claude Code 2.1.296 (2026-10-10)

Fonti: `appendice_note_ricerca_EN/01_official_docs.md` (installazione, marketplace, caricamento, `dependencies`), `07_practices_testing_security_windows.md` (paragrafi 4 e 5: packaging e Windows), `06_community_examples.md` (confezionamento nei repository reali), `05_announcements_changelog_ecosystem.md`; skill `plugin-authoring` inclusa nella build 2.1.296 (`reference.md`, sezioni "Sharing a mod" e "Developing one"; `types/claude-code.d.ts`); documenti 01, 02, 07, 08, 10, 11 di questa KB; prove eseguite il 2026-10-10 sulla build 2.1.296 (Linux) con `claude plugin marketplace add/update`, `claude plugin install/update/list/details/uninstall/prune/tag`, `claude plugin validate/test`, `claude -p --plugin-dir`, `bun build` (1.4.2) e `git`, sempre in directory di configurazione isolate (`CLAUDE_CONFIG_DIR`) e in repository di prova nella scratchpad; una installazione reale da GitHub (`anthropics/claude-code`, plugin `commit-commands`) per provare la forma `owner/repo`; nulla sotto `~/.claude/dev-mods`, nulla installato a livello globale. Nulla è stato eseguito su Windows.

**Leggimi prima**

- A cosa serve: marketplace, installazione, versioni e cache, bundling e consegna; tutte le insidie di Windows (percorsi, barre, BOM, finali di riga).
- Quando leggerlo: prima di pubblicare o far installare una mod e in ogni sessione di lavoro su Windows.
- Prerequisiti: 02 e 07. Comandi rapidi: 16.

Legenda dell'affidabilità, usata in fondo a righe e paragrafi:

| Etichetta | Significato |
| :- | :- |
| [verificato 2.1.296] | Eseguito sulla build 2.1.296, oppure dichiarato nel `claude-code.d.ts` / `reference.md` distribuiti con la build 2.1.296 |
| [doc ufficiale] | Documentazione web code.claude.com (stampata "as of v2.1.287"), CHANGELOG, articolo di lancio |
| [dedotto] | Inferenza non provata: da trattare come ipotesi |

Regola di precedenza: quando la documentazione web e la build 2.1.296 divergono, vince la build, e il documento lo dice. Le divergenze sono raccolte nel paragrafo 11.2.

## Indice

1. [In breve](#1-in-breve)
2. [Marketplace minimo e layout del repository](#2-marketplace-minimo-e-layout-del-repository)
3. [Installazione, aggiornamento, cache e reload](#3-installazione-aggiornamento-cache-e-reload)
4. [Versioni: manifest, voce del marketplace, SHA, tag e dipendenze](#4-versioni-manifest-voce-del-marketplace-sha-tag-e-dipendenze)
5. [Un solo file senza npm: bundling con bun](#5-un-solo-file-senza-npm-bundling-con-bun)
6. [Un repository con più mod](#6-un-repository-con-più-mod)
7. [Consegna a una macchina Windows](#7-consegna-a-una-macchina-windows)
8. [Trabocchetti Windows](#8-trabocchetti-windows)
9. [Guardia di percorsi a prova di Windows (esempio verificato)](#9-guardia-di-percorsi-a-prova-di-windows-esempio-verificato)
10. [Checklist di rilascio](#10-checklist-di-rilascio)
11. [Lacune e punti da verificare](#11-lacune-e-punti-da-verificare)
12. [Riferimenti incrociati](#12-riferimenti-incrociati)

---

## 1. In breve

- Una mod è un plugin: si distribuisce come cartella o repository git con `.claude-plugin/plugin.json`, `hooks/hooks.json` e il modulo, e un `.claude-plugin/marketplace.json` che la elenca. Il marketplace minimo ha `name`, `owner` e `plugins[]` con `name` e `source` (che deve iniziare con `./` per i percorsi relativi). [verificato 2.1.296]
- Installazione da shell: `claude plugin marketplace add <owner/repo | ./cartella>`, poi `claude plugin install <mod>@<marketplace>`; in un solo passo `claude plugin install <mod> --marketplace <source>`. In sessione, solo da terminale: `/plugin install <mod> --marketplace <owner>/<repo>` (da 2.1.275; non riprodotto). La forma `owner/repo` è stata provata su GitHub. [verificato 2.1.296] [doc ufficiale]
- L'installazione copia il plugin in una cache per versione (`~/.claude/plugins/cache/<marketplace>/<plugin>/<versione>/`). Se `version` non cambia, `claude plugin update` non porta nulla, anche se il codice è cambiato: provato. Una voce a percorso relativo in un marketplace su CARTELLA si legge invece sul posto (`Read from:`), con `/reload-plugins`. [verificato 2.1.296]
- Versione: vince `version` di `plugin.json`, poi quella della voce del marketplace, poi gli ultimi 12 caratteri dell'SHA del commit (provato: `543900258836`). `claude plugin tag` crea il tag `<nome>--v<versione>` dopo aver controllato la concordanza dei due manifest. [verificato 2.1.296]
- `dependencies` si installano da sole (`(+ 1 dependency: dep-provider)`) e l'intervallo di versione viene fatto rispettare al caricamento: con un intervallo non soddisfatto l'installazione riesce ma il plugin risulta `× failed to load` in `claude plugin list`. [verificato 2.1.296]
- Niente npm nei moduli: per usare librerie si impacchetta in un solo file con `bun build src/main.ts --outfile hooks/register.js --format esm --target browser --external claude-code`, con `register` come dichiarazione `function` di primo livello. Con la sintassi `export const register = ...` il file prodotto è rifiutato. Un `package.json` con file di blocco DENTRO la cartella del plugin fa eseguire al motore un'installazione Node a ogni installazione in cache: tenerli fuori. [verificato 2.1.296]
- Su Windows: il BOM in `hooks/hooks.json` è fatale (non in `plugin.json`, `marketplace.json` né in `register.ts` su Linux); le barre rovesciate in `modules` passano `validate` e falliscono al caricamento; CRLF e spazi nei percorsi vanno bene; `CLAUDE_CODE_PLUGIN_DIRS` usa `;`; le maiuscole sbagliate negli import dovrebbero passare su Windows (file system che le ignora, [dedotto]) mentre `validate` su Linux le segnala. Il Desktop in sessione WSL non carica plugin. [verificato 2.1.296] (tranne dove indicato) [doc ufficiale]
- Per consegnare senza marketplace a un computer Windows: copiare la cartella, oppure uno `.zip` con voci a barre dritte, e `claude --plugin-dir C:\dev\my-mod`. [verificato 2.1.296] su Linux; su Windows [dedotto]
- Il test finale di un rilascio è un'installazione da zero in una configurazione isolata e un `claude -p "/ping"` (paragrafo 10).

---

## 2. Marketplace minimo e layout del repository

### 2.1 Marketplace per un repository con una sola mod

`.claude-plugin/marketplace.json` accanto a `.claude-plugin/plugin.json`, con `source: "./"` (la radice del repository è il plugin):

```json
{
  "name": "acme-solo",
  "owner": { "name": "Acme Example" },
  "metadata": { "description": "Mods by Acme Example" },
  "plugins": [
    { "name": "tool-budget", "source": "./" }
  ]
}
```

[verificato 2.1.296]: `claude plugin validate .` valida entrambi i manifest (`Validating marketplace manifest: ...` poi `Validating plugin: ...`, poi i moduli), `claude plugin marketplace add ./solo` e `claude plugin install tool-budget@acme-solo` riescono. Senza `metadata.description` (né `description` al primo livello) compare l'avviso `description: No marketplace description provided. Adding a description helps users understand what this marketplace offers` (che `--strict` trasforma in errore).

### 2.2 Regole del file

| Campo | Regola | Verifica |
| :- | :- | :- |
| `name` | Kebab-case; lettere, cifre, `.`, `_`, `-`, deve iniziare con lettera o cifra, niente spazi. Entra nell'identificatore `<mod>@<marketplace>` | Errori `name: Marketplace name cannot contain spaces. Use kebab-case (e.g., "my-marketplace")` e `name: Claude Code cannot install plugins from marketplace "bad mk". Each part of a plugin id (plugin@marketplace) may use only the letters a-z and A-Z, digits, ".", "_" and "-", and must start with a letter or digit. ...` [verificato 2.1.296] |
| `owner` | Oggetto obbligatorio, `{ "name": "..." }` | `owner: Invalid input: expected object, received undefined` [verificato 2.1.296] |
| `metadata.description` | Consigliato. Un `description` al primo livello del file (come in `esempi/05-noun-platform`) soddisfa la stessa verifica: nessun avviso | Avviso sopra; `claude plugin validate esempi/05-noun-platform` passa senza avvisi [verificato 2.1.296] |
| `plugins[].name` | Obbligatorio; deve coincidere con il `name` del `plugin.json` della mod | `plugins.2.name: Invalid input: expected string, received undefined` [verificato 2.1.296] |
| `plugins[].source` (stringa) | Deve iniziare con `./`; relativo alla radice del marketplace; con barre dritte | `plugins.0.source: Invalid string: must start with "./"`. Una voce `"./mods\\b"` (barra rovesciata dopo `./`) PASSA `validate` ma è un percorso con barra rovesciata: evitare [verificato 2.1.296] |
| `plugins[].description`, `category`, `author` | Facoltativi | |
| `allowCrossMarketplaceDependenciesOn`, `renames` | Facoltativi a livello di marketplace: il primo autorizza `dependencies` verso altri marketplace (paragrafo 4.3) | [doc ufficiale]; non provati |
| `plugins[].version` | Facoltativo; se presente deve coincidere con `plugin.json` (il manifest vince; `claude plugin tag` rifiuta la discordanza) | Paragrafo 4 |
| Voci duplicate (stesso `name` due volte) | Non segnalate da `validate` | [verificato 2.1.296] |

Forme di `source` per le voci:

| Forma | Esempio | Verifica |
| :- | :- | :- |
| Percorso relativo | `"source": "./mods/tool-budget"` | [verificato 2.1.296] |
| Sottocartella di un repository git | `"source": { "source": "git-subdir", "url": "<url git>", "path": "mods/tool-budget", "ref": "main" }` | [verificato 2.1.296] con un URL `file://` di un repository bare locale; installazione riuscita (`Version: 0.3.0`, `gitCommitSha` registrato) |
| Repository GitHub, URL git, archivio, npm, comando | `{ "source": "github", ... }`, `{ "source": "url", ... }` | [doc ufficiale], non provate. I campi esatti sono nello schema della pagina `plugins/marketplace-reference` |

Un marketplace che contiene solo `git-subdir`/`github` può vivere in un repository separato dal codice delle mod. [verificato 2.1.296] per `git-subdir`.

### 2.3 Layout del repository di sviluppo di una mod

```text
tool-budget/
├── .claude-plugin/
│   ├── plugin.json            # name, version, description, author, types, userConfig
│   ├── marketplace.json       # solo se il repository è anche il marketplace
│   └── types/                 # scritto dal motore; NON in git (ha un suo .gitignore con *)
├── hooks/
│   ├── hooks.json             # { "modules": ["./register.ts"] }
│   ├── register.ts
│   └── lib/core.ts
├── tests/                     # core.test.ts, register.test.ts
├── types/index.d.ts           # contratto PluginState
├── tsconfig.json              # { "extends": "./.claude-plugin/types/tsconfig.json" }
├── .gitignore                 # node_modules/, .claude-plugin/types/
├── .gitattributes             # vedi paragrafo 8
└── README.md                  # riga di installazione + versione di Claude Code provata
```

Che cosa arriva all'utente (provato installando da una cartella): tutta la cartella del plugin, quindi anche `tests/`, `tsconfig.json` e `types/`; da un marketplace su CARTELLA (che copia l'albero di lavoro, non git) anche `.claude-plugin/types/` (816 KB misurati), mentre da una fonte git non arriva perché il suo `.gitignore` interno contiene `*`. I file fuori dalla cartella del plugin non vengono copiati e un `import` che esce dalla cartella è rifiutato da `validate` (`cannot import "../../outside.ts" (from hooks/register.ts): it is outside the plugin's folder`). [verificato 2.1.296]

---

## 3. Installazione, aggiornamento, cache e reload

### 3.1 Comandi per chi installa

| Comando | Effetto | Verifica |
| :- | :- | :- |
| `claude plugin marketplace add owner/repo` | Aggiunge un marketplace GitHub (clona). Esempio provato: `anthropics/claude-code` produce `Clone complete, validating marketplace…` e `√ Successfully added marketplace: claude-code-plugins (declared in user settings)` in 1,5 s; `marketplace list` lo mostra come `Source: GitHub (anthropics/claude-code)` | [verificato 2.1.296] |
| `claude plugin marketplace add ./cartella` | Aggiunge un marketplace su cartella (`Source: Folder (<percorso>)`); i plugin con voce relativa si leggono sul posto | [verificato 2.1.296] |
| `claude plugin marketplace add <URL https o git>` | Altre sorgenti | [doc ufficiale] |
| `--scope user\|project\|local`, `--sparse <percorsi...>` | Dove dichiarare il marketplace (default `user`); checkout sparso per monorepo | `--help` [verificato 2.1.296]; scope diversi da `user` non provati |
| `claude plugin install <mod>@<marketplace>` | Installa e abilita (`√ Successfully installed plugin: tool-budget@acme-mods (scope: user)`) | [verificato 2.1.296] |
| `claude plugin install <mod> --marketplace <source>` | Aggiunge il marketplace se manca (`Adding marketplace…`), poi installa; se già presente stampa `Marketplace 'acme-mods' is already added` | [verificato 2.1.296] |
| `claude plugin install ... --config chiave=valore` (ripetibile) | Imposta opzioni di `userConfig` senza interfaccia; i valori finiscono in `settings.json` sotto `pluginConfigs["<mod>@<marketplace>"].options` con il tipo del campo (`"mode": "warn"`, `"maxBash": 5`) | [verificato 2.1.296] |
| `-s, --scope user\|project\|local` | Ambito dell'installazione (default `user`) | `--help` |
| `claude plugin list [--json]` | Elenca: `Version`, `Read from:` (se letto da cartella), `Scope`, `Status` (`√ enabled`, `× failed to load`) e l'eventuale `Error:`. Il JSON ha `id`, `version`, `scope`, `enabled`, `installPath`, `readFromFolder`, `installedAt`, `lastUpdated`, `projectEnabled` | [verificato 2.1.296] |
| `claude plugin details <mod>@<marketplace>` | Inventario dei componenti e costo in token proiettato; per una mod con soli hook di modulo mostra `Hooks (0)` (non li conta) | [verificato 2.1.296] |
| `claude plugin configure <mod>` / `--values-stdin` | Mostra le opzioni e quali sono non impostate; salva valori da stdin (JSON di stringhe su una riga) | `--help`; non provato oltre |
| `claude plugin disable\|enable\|uninstall` | Gestione; `uninstall` cancella anche la cartella dei dati del plugin (`~/.claude/plugins/data/{id}/`) salvo `--keep-data` | `--help` [verificato 2.1.296] |
| `claude plugin prune [--dry-run] [-y]` | Rimuove le dipendenze auto-installate non più necessarie | [verificato 2.1.296] |
| In sessione, da terminale: `/plugin install <mod> --marketplace <owner>/<repo>` | Flusso: `Add marketplace?` (risposta `y`), dettaglio del plugin, scelta dell'ambito, schermata delle opzioni di `userConfig`, `Installed <mod>. Plugin is now active.`; per una mod di soli moduli gira nella stessa sessione senza reload | [doc ufficiale] (skill 2.1.296); non riprodotto |

Messaggi di errore incontrati:

| Messaggio | Causa |
| :- | :- |
| `× Invalid marketplace source format. Try: owner/repo, https://..., or ./path` | Sorgente `file://...`, `git://...`, `git+file://...` o un percorso Windows `C:\...` dato a una build Linux: non sono forme accettate per un marketplace |
| `× Failed to add marketplace: Path does not exist: <percorso>` | Cartella inesistente |
| `Marketplace file not found at <percorso>` | La cartella non ha `.claude-plugin/marketplace.json` |
| `× Failed to install plugin "nonexist@acme-mods": Plugin "nonexist" not found in marketplace "acme-mods". Your local copy may be out of date — try `claude plugin marketplace update acme-mods`.` | Nome sbagliato o marketplace non aggiornato |
| `dumb http transport does not support shallow capabilities` | Il marketplace è servito da un server HTTP "stupido" (file statici): serve un server git vero (GitHub, GitLab) |
| `2 userConfig options not yet set — run /plugin configure tool-budget@acme-mods in Claude Code, or pass --config KEY=VALUE.` | Dopo l'installazione: opzioni senza valore (valgono i default se ci sono) |

[verificato 2.1.296]

### 3.2 Dove finisce ciò che si installa

| Percorso (sotto `CLAUDE_CONFIG_DIR`, di norma `~/.claude`) | Contenuto |
| :- | :- |
| `plugins/cache/<marketplace>/<plugin>/<versione>/` | Copia del plugin per versione; `${CLAUDE_PLUGIN_ROOT}` punta qui. Le versioni vecchie restano finché non vengono ripulite (14 giorni dopo l'aggiornamento o la disinstallazione, [doc ufficiale]) |
| `plugins/installed_plugins.json` | `version: 2`, per ogni `<mod>@<marketplace>`: `scope`, `installPath`, `version`, `installedAt`, `lastUpdated`, `gitCommitSha` |
| `plugins/known_marketplaces.json` | Sorgente, `installLocation`, `lastUpdated` di ogni marketplace |
| `plugins/marketplaces/<nome>/` | Clone dei marketplace remoti |
| `settings.json` | `extraKnownMarketplaces` (sorgente dichiarata), `enabledPlugins` (`"tool-budget@acme-mods": true`), `pluginConfigs` (opzioni) |

[verificato 2.1.296]. Il percorso della cache può essere spostato con `CLAUDE_CODE_PLUGIN_CACHE_DIR` [doc ufficiale]. Un plugin caricato con `--plugin-dir` o da `~/.claude/skills` si legge sul posto, senza copia (uno `.zip` o `--plugin-url` viene estratto in una cartella temporanea di sessione). [doc ufficiale]

### 3.3 Aggiornamento: tre casi provati

| Caso | Che cosa succede |
| :- | :- |
| Marketplace su cartella, voce relativa (`./mods/tool-budget`) | Il plugin si legge dalla cartella. Dopo il bump di `version` da 0.3.0 a 0.3.1 e `claude plugin update tool-budget@acme-mods`: `√ Plugin "tool-budget" updated from 0.3.0 to 0.3.1 for scope user. Restart to apply changes.` Una seconda esecuzione: `tool-budget is read from its folder, <cartella>: nothing to update. Edits there take effect at the next session start or /reload-plugins.` e `√ tool-budget is already at the latest version (0.3.1).` Nella cache restano le directory `0.3.0` e `0.3.1` |
| Voce `git-subdir`, versione alzata a 0.4.0 e pubblicata nel repository | `claude plugin update tool-budget@acme-git`: `√ Plugin "tool-budget" updated from 0.3.0 to 0.4.0 for scope user. Restart to apply changes.`; `claude plugin list` mostra `Version: 0.4.0`; la cache ha `0.3.0` e `0.4.0` |
| Stessa `version`, codice cambiato e pubblicato | `√ tool-budget is already at the latest version (0.4.0).` e la copia in cache è invariata (il testo modificato assente nella cache, presente nel repository): la versione è un perno, non il contenuto |

[verificato 2.1.296]. Una sessione già aperta continua con la versione vecchia; `/reload-plugins` applica la nuova (mostra `Plugin updated: <nome> · Run /reload-plugins to apply`) [doc ufficiale]. `claude plugin marketplace update [nome]` rilegge il catalogo (`Updating marketplace: acme-mods...Validating local marketplace`, poi `√ Successfully updated marketplace: acme-mods`); l'aggiornamento automatico è spento di default per i marketplace propri [doc ufficiale]. Per lo sviluppo di una mod installata: si cambia la versione ad ogni prova, oppure si usa un marketplace su cartella con voce relativa e `/reload-plugins` (ciclo C del paragrafo 8.5 di [07_test_validazione_debug.md](07_test_validazione_debug.md)), oppure `--plugin-dir`.

---

## 4. Versioni: manifest, voce del marketplace, SHA, tag e dipendenze

### 4.1 Da dove viene la versione

| Ordine | Fonte | Esempio provato |
| :- | :- | :- |
| 1 | `version` in `.claude-plugin/plugin.json` | `0.3.0` dà la cartella di cache `0.3.0` |
| 2 | `version` nella voce del marketplace | [doc ufficiale] |
| 3 | SHA del commit, accorciato a 12 caratteri (fonti `github`/`url`/`git-subdir`, e percorsi relativi in un marketplace ospitato su git); per archivi lo SHA-256; per fonti `command` un hash | `hello-mod` senza `version`: `claude plugin list --json` dà `"version": "543900258836"` e la cache usa `.../hello-mod/543900258836` [verificato 2.1.296] |

[verificato 2.1.296] per i casi 1 e 3. Ne seguono due politiche:

- **Versione fissata** (consigliata per una mod): `version` solo in `plugin.json`, alzata a ogni rilascio; la voce del marketplace NON ripete `version` (evita discordanze). Gli utenti restano sulla copia in cache finché la stringa non cambia.
- **Segui i commit**: nessuna `version` da nessuna parte; ogni commit è un rilascio (SHA). `claude plugin validate --strict` fallisce (avviso `No version specified`), `claude plugin tag` risponde `× No version to tag. Set "version" in .claude-plugin/plugin.json or in the marketplace entry at ... Tags are only used for dependency version constraints, which require an explicit semver — the git-SHA fallback does not need a tag.` [verificato 2.1.296]

### 4.2 `claude plugin tag`

```text
claude plugin tag [options] [path]
  --dry-run            stampa che cosa farebbe
  -f, --force          salta i controlli di albero sporco e di tag già esistente
  -m, --message <msg>  messaggio di annotazione (%s = versione)
  --push               spinge il tag a --remote dopo averlo creato
  --remote <name>      remote (default: origin)
```

Crea il tag annotato `{nome}--v{versione}` sul commit corrente del repository che contiene il plugin, dopo aver controllato che `plugin.json` e la voce del marketplace che lo racchiude concordino. Prova (dalla cartella della mod, repository con più mod):

```text
$ claude plugin tag --dry-run .
Plugin:  tool-budget
Version: 0.3.0 (from plugin.json)
Marketplace entry: plugins[0] in <repo>/.claude-plugin/marketplace.json
Tag:     tool-budget--v0.3.0

√ Dry run — would create tag tool-budget--v0.3.0 at HEAD in <repo>
  git -C <repo> tag -a tool-budget--v0.3.0 -m "tool-budget 0.3.0"
  git -C <repo> push origin refs/tags/tool-budget--v0.3.0
```

[verificato 2.1.296]. Con una discordanza il comando rifiuta: `× Version mismatch: plugin.json says "0.1.0" but .claude-plugin/marketplace.json plugins[0].version says "9.9.9". plugin.json wins at install time, so update the marketplace entry to "0.1.0" (or remove it) before tagging.` [verificato 2.1.296] (prova della ricerca allegata). I tag servono ai vincoli di versione delle dipendenze (paragrafo 4.3), non all'installazione. Nei repository di prova esistevano `dep-provider--v1.2.0` e `tool-budget--v0.2.0`. L'effetto del push reale non è stato provato (nessun remote).

### 4.3 `dependencies`

Forme (dettaglio in [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md), paragrafo 10): nome semplice, `nome@marketplace`, oppure `{ "name": "dep-provider", "version": "^1.0.0" }` (anche `marketplace`). Prove:

| Prova | Esito |
| :- | :- |
| `dep-consumer` con `dependencies: [{ "name": "dep-provider", "version": "^1.0.0" }]`, installato | `√ Successfully installed plugin: dep-consumer@acme-mods (scope: user) (+ 1 dependency: dep-provider)`; `claude plugin list` elenca entrambi |
| Disinstallazione del consumer | `1 auto-installed dependency no longer needed: dep-provider. Run `claude plugin prune` to remove.`; `claude plugin prune --dry-run` elenca `dep-provider@acme-mods (1.2.0-bbbeb9c77781)`; `claude plugin uninstall <mod> --prune -y` le toglie insieme |
| Intervallo non soddisfatto (`^2.0.0` contro il provider `1.2.0`) | L'installazione riesce, ma `claude plugin list` mostra per il consumer `Status: × failed to load` e `Error: Requires "dep-provider@acme-mods" ^2.0.0, installed 1.2.0`; il comando del consumer non esiste in sessione. (La mia prima lettura "intervallo ignorato" era sbagliata: l'intervallo è applicato al caricamento.) |
| `claude plugin validate` del consumer con l'intervallo non soddisfatto | Passa: l'intervallo non si controlla staticamente |

Altri messaggi documentati e non riprodotti [doc ufficiale]: `Dependency "X@mkt" ... is not in the allowlist` (dipendenza verso un altro marketplace senza `allowCrossMarketplaceDependenciesOn`), `has no git tag satisfying`, `has conflicting version requirements`, `is disabled — enable it or remove the dependency`.

[verificato 2.1.296]. La risoluzione dell'intervallo contro i tag git della dipendenza (`{nome}--v{versione}`) e le regole sui pre-rilasci (`^2.0.0-0`) sono [doc ufficiale], non provate. Il motore posa i contratti di tipi delle dipendenze in `.claude-plugin/types/<plugin>/index.d.ts` (doc 02, paragrafo 8). Una mod gira prima delle mod da cui dipende (doc 03).

---
## 5. Un solo file senza npm: bundling con bun

### 5.1 Quando serve e quando no

Un modulo importa solo file relativi dentro la cartella del plugin e il pacchetto virtuale `claude-code`. Niente `node_modules`, niente `require`, niente `import()`: l'import di un pacchetto nudo è un errore (`cannot import "tiny-case" (from src/core.ts): a hooks module imports its own files by relative path and "claude-code", nothing else`). [verificato 2.1.296] Per usare una libreria si hanno tre strade:

| Strada | Quando | Costo |
| :- | :- | :- |
| Non usarla: scrivere la funzione (poche righe) in `hooks/lib/` | Quasi sempre, per mod che filtrano, contano, formattano | Nessuno. È la scelta predefinita |
| Copiare il file ESM della libreria in `hooks/lib/vendor/` e importarlo con percorso relativo | La libreria è un singolo file ES module senza import propri e con licenza che lo permette | Aggiornamento a mano; va citata la licenza. Il percorso relativo è la forma ammessa dal caricatore (regole di [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md)); la copia di una libreria vera non è stata provata. [dedotto] |
| Bundle con `bun build` in un solo `register.js` | La libreria ha più file o dipendenze proprie | Un file generato nel repository, più difficile da rivedere; test da far passare dal bundle (5.3); passo di build in CI |

Il file generato è codice che l'utente esegue senza sandbox (doc 08, paragrafo 2): chi lo rivede deve poterlo rigenerare e confrontare (5.5).

### 5.2 Procedura verificata

Layout provato (un repository con più mod, `package.json` e `node_modules` alla radice; in un repository con una sola mod gli stessi file stanno nella cartella della mod):

```text
acme-mods-build/
├── package.json                 # { "private": true, "type": "module", "dependencies": { "tiny-case": "1.0.0" } }
├── node_modules/                # solo per lo sviluppo; non in git
└── mods/title/
    ├── .claude-plugin/plugin.json
    ├── src/main.ts              # sorgente: export function register(on)
    ├── src/core.ts              # import { titleCase } from 'tiny-case'
    ├── hooks/hooks.json         # { "modules": ["./register.js"] }
    ├── hooks/register.js        # PRODOTTO del bundle, in git
    └── tests/register.test.ts
```

`package.json`, il file di blocco e `node_modules/` stanno FUORI dalla cartella del plugin (`mods/title/`): così non viaggiano con la mod (5.3, riga su `package.json`). Nelle prove `tiny-case` è un pacchetto locale minimo con la sola funzione `titleCase`, non quello di npm.

Il sorgente d'ingresso. `register` è una dichiarazione `function` di primo livello, esportata:

```ts
// mods/title/src/main.ts
import type { Register } from 'claude-code'
import { shout } from './core.js'

export function register(on: Parameters<Register>[0]) {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'title', description: 'Title-case the argument' })
    return next(e)
  })
  on('command.run', { command: 'title' }, async (_$, e) => ({ text: shout(e.args) }))
}
```

Il comando di build, eseguito dalla radice del repository:

```bash
bun build mods/title/src/main.ts \
  --outfile mods/title/hooks/register.js \
  --format esm --target browser --external claude-code
```

Risultato: `Bundled 3 modules`, un `register.js` di 562 byte che contiene la libreria, `core.ts` e `main.ts` in testa a un `export { register }`. `claude plugin validate --strict` passa e legge il bundle come un modulo qualunque (`> ./register.js hooks: session.start, command.run{command=title}`, `answers its own command`, `calls: $.command.register`). Con `--minify` il bundle si carica ugualmente. [verificato 2.1.296] (bun 1.4.2)

### 5.3 Vincoli e errori del bundle

| Vincolo | Perché | Errore se violato | Verifica |
| :- | :- | :- | :- |
| `register` come `function register` di primo livello, esportata (`export function register`) | L'analisi statica accetta solo una funzione dichiarata in cima al file. Con `export const register = ...` il bundle produce `var register = (on) => ...` e il file è rifiutato | `modules../register.js: <plugin>: .../hooks/register.js:22: register is exported as "register", which is not a function declared at the top of this file; $ is always spelled $.noun.event(...) at the call site, ...` | [verificato 2.1.296] |
| `--external claude-code` quando si importano VALORI da `claude-code` (`atom`, `derive`, `update`, ...) | Sono forniti dal motore; il bundler non li trova | `error: Could not resolve: "claude-code". Maybe you need to "bun install"?` (da bun). Con soli `import type` l'opzione non serve ma non nuoce | [verificato 2.1.296] |
| `--format esm` | I moduli sono sempre ES module | | [dedotto] dalle regole del caricatore |
| `--target browser` | Evita shim di `node:`; il modulo non ha `require` né moduli di Node | | Configurazione provata; altri target non provati |
| Un test non importa sorgenti che a loro volta importano pacchetti nudi (`../src/core.js`) | `claude plugin test` risolve gli import come il caricatore: `../src/core.js` tira dentro `tiny-case` | `tests/core.test.ts: the file did not load` seguito da `cannot import "tiny-case" (from src/core.ts): a hooks module imports its own files by relative path and "claude-code", nothing else` | [verificato 2.1.296] |
| Le cartelle `src/` e `node_modules/` | `src/` sta dentro la cartella del plugin ed è copiata all'utente, ma `validate` non la legge (parte da `register.js`) | | [verificato 2.1.296]: `validate --strict` passa con `src/core.ts` che importa un pacchetto nudo |
| Il commento di intestazione di ogni blocco del bundle contiene il percorso relativo alla cartella da cui si lancia bun (`// mods/title/src/main.ts`) | La build è riproducibile solo se si lancia sempre dalla stessa cartella | Differenze spurie nel confronto di 5.5 | [verificato 2.1.296]: due build di fila, stessa cartella, file identici |
| `package.json` e un file di blocco (`package-lock.json`, `bun.lock`, `bun.lockb`, `npm-shrinkwrap.json`) DENTRO la cartella di un plugin copiato in cache | All'installazione il motore esegue da sé un'installazione Node (con `--ignore-scripts`, 60 s di timeout, senza modo di disattivarla) | Provato con `git-subdir`: dopo `claude plugin install` la cartella di cache contiene `node_modules/tiny-case` (1,5 s) e `Version: 739312a7dd2e-62f2fe79` (un suffisso che senza file di blocco non compare). Con `--plugin-dir` la cartella resta com'era, senza `node_modules` | [verificato 2.1.296]; regole [doc ufficiale] |
| Sourcemap | Il file `.js.map` accanto al bundle non ha dato problemi in una prova, ma l'accettazione non è stata isolata | | [dedotto]: non pubblicare mappe; un modulo non ha un debugger collegato |

### 5.4 Test di un bundle

I test si scrivono contro il bundle (l'unico codice che gira) e usano il kit come negli altri documenti. La logica che non dipende dalla libreria può essere provata dal sorgente; quella che la usa passa dal bundle:

```ts
// mods/title/tests/register.test.ts
import { expect, test } from 'claude-code/testing'

const SDK = { origin: { kind: 'sdk' }, presentation: { isFullscreen: false, columns: 80 } } as const

test('/title goes through the bundle and the vendored library', async ($, on) => {
  on('session.start', () => ({ cwd: '/work' }))
  on('command.register', () => ({ value: { command: 'title' } }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  const answer = await $.command.run({ command: 'title', args: '  hello big world ', ...SDK })
  expect(answer.text).toBe('Hello Big World!')
})
```

[verificato 2.1.296]: 1 pass. Regole del kit (`session.start` da alzare a mano, stub per le chiamate `$` del plugin) in [07_test_validazione_debug.md](07_test_validazione_debug.md), paragrafo 4.

JSX nel bundle. Con un `tsconfig.json` accanto che dichiara `"jsx": "react"`, `"jsxFactory": "h"`, `"jsxFragmentFactory": "Fragment"` (quello scritto dal motore le ha già), `bun build` lascia nel codice `h(Box, null, h(Text, null, "working"))`: i globali `h` e `Fragment` sono quelli del motore. Provato con un `ui.render` su `Spinner`: `validate` passa e un test con `$.ui.mount({ plugin: 'jsx-bundle', surface: 'terminal', component: 'Spinner', props: {} })` trova il testo `working` (e non trova un testo diverso). [verificato 2.1.296] Non importare né dichiarare `h` nel sorgente: la regola del doc 05 vale anche per il codice generato.

### 5.5 Build riproducibile e revisione

| Regola | Come |
| :- | :- |
| Versioni esatte delle librerie | `package.json` senza intervalli (`"tiny-case": "1.0.0"`), file di blocco in git. [dedotto] |
| `hooks/register.js` in git | L'utente installa dal repository e non esegue la build. Se non è in git, il plugin installato non ha il modulo |
| Controllo in CI che il bundle corrisponda ai sorgenti | Ricostruire con lo stesso comando dalla stessa cartella e `git diff --exit-code mods/title/hooks/register.js` (la build è deterministica: provato con confronto binario di due build). Un revisore può rifare lo stesso confronto |
| Typecheck dei sorgenti `src/` | Il `tsconfig.json` generato dal motore ha `include` solo `../../hooks`, `../../types`, `../../tests`: per `src/` sovrascrivere `include` (provato, doc 07 paragrafo 5). Servono anche i tipi della libreria, che arrivano da `node_modules` |
| Le librerie vendute sono codice non rivisto | Stesso criterio dei paragrafi 10 e 12 del doc 08: leggere il bundle, non solo i sorgenti |

---

## 6. Un repository con più mod

### 6.1 Layout e marketplace

```text
acme-mods/
├── .claude-plugin/marketplace.json
├── mods/
│   ├── tool-budget/     # .claude-plugin/plugin.json, hooks/, tests/, types/, tsconfig.json
│   ├── hello-mod/
│   ├── dep-provider/
│   └── dep-consumer/
├── scripts/lint-files.sh
├── .gitattributes
└── README.md
```

```json
{
  "name": "acme-mods",
  "owner": { "name": "Acme Example" },
  "metadata": { "description": "Mods used in the KB packaging tests" },
  "plugins": [
    { "name": "tool-budget", "source": "./mods/tool-budget", "description": "Limits Bash calls" },
    { "name": "hello-mod", "source": "./mods/hello-mod", "description": "Smallest mod" },
    { "name": "dep-provider", "source": "./mods/dep-provider" },
    { "name": "dep-consumer", "source": "./mods/dep-consumer" }
  ]
}
```

[verificato 2.1.296]: `marketplace add ./acme-mods` e quattro installazioni riescono. Ogni mod è autonoma: ha il proprio `plugin.json`, i propri test, i propri tipi e il proprio `tsconfig.json`. Un `import` non può uscire dalla cartella della mod, quindi il codice condiviso tra mod va copiato o pubblicato come mod di cui dipendere (`dependencies`, paragrafo 4.3; i contratti di tipo viaggiano come descritto nel doc 02, paragrafo 8).

### 6.2 Che cosa controlla `validate` alla radice

`claude plugin validate .` dalla radice del repository valida il marketplace e gli avvisi dei `plugin.json` delle voci, ma NON analizza i moduli:

```text
Validating marketplace manifest: <repo>/.claude-plugin/marketplace.json

‼ Found 1 warning:

  > plugins[1] plugin.json → version: No version specified. Consider adding a version following semver (e.g., "1.0.0")

√ Validation passed with warnings
```

[verificato 2.1.296]. I moduli si validano mod per mod, con `--strict` (che trasforma l'avviso sopra in errore, uscita 1 per `hello-mod` con `× Validation failed (--strict treats warnings as errors)`, 0 per le altre tre).

### 6.3 Ciclo di CI per tutte le mod

```bash
#!/usr/bin/env bash
set -euo pipefail
bash scripts/lint-files.sh                      # BOM e barre rovesciate (paragrafo 8.5)
claude plugin validate .                        # catalogo
for d in mods/*/; do
  echo "== $d"
  claude plugin validate --strict "$d"
  claude plugin test "$d"
done
```

[verificato 2.1.296] il ciclo di `validate --strict`; `tsc -p` per mod si aggiunge dopo aver generato i tipi (doc 07, paragrafo 5). Il gate sui guard senza `.catch` è nel doc 08, paragrafo 10.3; il controllo di compatibilità contro una versione minima nel doc 10, paragrafo 8.3.

### 6.4 Tag e versioni per mod

Un tag per mod e per versione, creato dalla cartella della mod: `cd mods/tool-budget && claude plugin tag --dry-run .` stampa `Tag: tool-budget--v0.3.0` e i due comandi git (paragrafo 4.2). Mod diverse hanno versioni indipendenti; il tag contiene il nome e quindi non collide. [verificato 2.1.296] (con `--dry-run`).

### 6.5 Marketplace in un repository separato

Il catalogo può vivere da solo e puntare a sottocartelle di un altro repository, utile per tenere il codice delle mod privato o per fissare il `ref`:

```json
{
  "name": "acme-git",
  "owner": { "name": "Acme Example" },
  "metadata": { "description": "Marketplace whose entries point at a git repository" },
  "plugins": [
    {
      "name": "tool-budget",
      "source": { "source": "git-subdir", "url": "https://github.com/acme/acme-mods.git", "path": "mods/tool-budget", "ref": "main" }
    }
  ]
}
```

[verificato 2.1.296] con un URL `file://` di un repository bare locale al posto di quello GitHub: installazione `Version: 0.3.0` con `gitCommitSha` registrato, aggiornamento a 0.4.0 con `claude plugin update`. L'URL GitHub dell'esempio non è stato provato per questa forma. I campi accettati oltre a `url`, `path` e `ref` sono nello schema della pagina `marketplace-reference` [doc ufficiale]. Per un monorepo grande, `claude plugin marketplace add owner/repo --sparse <percorsi...>` clona solo le cartelle indicate (opzione presente in `--help`, non provata).

---

## 7. Consegna a una macchina Windows

### 7.1 Scegliere il canale

| Canale | Quando | Pro | Contro | Verifica |
| :- | :- | :- | :- | :- |
| Marketplace GitHub (`owner/repo`) | Distribuzione stabile a più persone | Versioni, aggiornamenti, `dependencies`, nessun file da spostare | Serve rete e un repository; il gate di fiducia è dell'organizzazione (doc 08, paragrafo 4) | [verificato 2.1.296] su Linux |
| Marketplace su cartella | Rete assente o copia interna | Voci relative lette sul posto, aggiornamento con `/reload-plugins` | Il percorso Windows `C:\...` non è stato provato (una build Linux lo rifiuta con `Invalid marketplace source format`) | Linux [verificato 2.1.296]; Windows [dedotto] |
| `claude --plugin-dir <cartella>` | Prova, sviluppo, consegna una tantum | Nessuna installazione, nessuna versione, nessuna cache | Vale per una sessione; ripetibile (`--plugin-dir A --plugin-dir B.zip`); una cartella che contiene più plugin carica ciascun figlio | `--help` e prove su Linux [verificato 2.1.296] |
| `claude --plugin-dir <file.zip>` | Un solo file da inviare | Estratto in una cartella temporanea di sessione | Le voci dello zip devono avere barre dritte (7.3) | Linux [verificato 2.1.296] |
| `CLAUDE_CODE_PLUGIN_DIRS` | Applicazioni dove non si passa un flag | Persistente, con più cartelle | Separatore diverso per sistema; solo percorsi assoluti | Linux [verificato 2.1.296]; Windows [doc ufficiale] |
| `claude --plugin-url <url>` | Un `.zip` ospitato | Una sessione, nessuna installazione | Non provato | `--help`; [doc ufficiale] |

Un marketplace aggiunto da cartella viene dichiarato così nelle impostazioni (`settings.json`, ambito `user`; `known_marketplaces.json` ripete la sorgente con `installLocation`):

```json
{
  "extraKnownMarketplaces": {
    "acme-mods": { "source": { "source": "directory", "path": "/home/me/acme-mods" } }
  },
  "enabledPlugins": { "tool-budget@acme-mods": true }
}
```

[verificato 2.1.296]. Su Windows `path` porterebbe la lettera di unità; nel JSON le barre rovesciate vanno raddoppiate (`C:\\dev\\acme-mods`) oppure si usano barre dritte. Non provato: [dedotto]. Per i marketplace imposti dall'organizzazione vedere il doc 08, paragrafo 4.

### 7.2 Che cosa mettere nella cartella

| Includere | Escludere |
| :- | :- |
| `.claude-plugin/plugin.json`, `hooks/` (con `hooks.json` e i moduli), `types/` se `plugin.json` le dichiara, `README.md` | `.claude-plugin/types/` (scritta dal motore, 816 KB: si rigenera), `node_modules/`, `.git/`, e `package.json` con il suo file di blocco se la mod è un bundle (altrimenti l'installazione scarica da npm: paragrafo 5.3) |
| `tests/` e `tsconfig.json` se non danno fastidio | Qualunque file di segreti; `*.zip` precedenti |

Se esistono sia `src/` sia `hooks/register.js` (bundle), `src/` può restare: non viene letto dal caricatore. [verificato 2.1.296]

Sul computer di destinazione, in PowerShell o CMD:

```powershell
claude --version
claude --plugin-dir C:\dev\tool-budget
```

Le barre rovesciate vanno bene come argomento di shell; dentro i file JSON del plugin (`modules`, `source`) non si usano mai. Il minimo di Claude Code per le mod è 2.1.287 (doc 10, paragrafo 3); la versione di `CLAUDE_CODE_PLUGIN_DIRS` richiede 2.1.280 o successivi. [doc ufficiale]

### 7.3 Zip: come farlo bene

Uno zip si carica con `--plugin-dir mod.zip` se i suoi nomi usano barre dritte e i file del plugin sono alla radice dell'archivio o in un'unica cartella. Provato su Linux:

| Zip | Esito con `claude -p "/budget" --plugin-dir <zip>` |
| :- | :- |
| `zip -r mod.zip .` dall'interno della cartella (voci alla radice) | Carica: `tool-budget: 0/20 Bash calls v3 (block)` |
| Una cartella intermedia (`tool-budget/...`) | Carica |
| Voci con terminatori CRLF nei file | Carica |
| `git archive --format=zip HEAD:mods/tool-budget -o mod.zip` | Carica |
| Voci con barre rovesciate (`hooks\hooks.json`, `.claude-plugin\plugin.json`) | NON carica: il comando risulta "not available" |

[verificato 2.1.296]. Comandi consigliati dal repository di sviluppo:

```bash
# dalla cartella della mod (Linux, macOS, Git Bash)
zip -q -r ../../dist/tool-budget-0.4.0.zip . -x '.claude-plugin/types/*' -x 'node_modules/*' -x '.git/*'
unzip -Z1 ../../dist/tool-budget-0.4.0.zip | grep -c '\\' || true   # deve stampare 0
```

L'elenco delle voci e la riga con il conteggio sono la verifica: 0 barre rovesciate. [verificato 2.1.296] Dopo `-x`, il contenuto dello zip provato è `.claude-plugin/plugin.json`, `hooks/hooks.json`, `hooks/register.ts`, `hooks/lib/core.ts`, `tests/...`, `tsconfig.json`, `types/index.d.ts`.

Su Windows: lo zip creato con `Compress-Archive` di Windows PowerShell 5.1 è noto per scrivere i nomi con barre rovesciate; PowerShell 7 usa barre dritte. È un'informazione generale su PowerShell, non dalle fonti di Claude Code, e non è stata provata con questo caricatore. Meglio creare lo zip su Linux o con `git archive`, e controllarlo prima di inviarlo. [dedotto] Per l'archivio consegnato a un utente non tecnico, allegare la riga `claude --plugin-dir C:\percorso\mod.zip`.

### 7.4 `CLAUDE_CODE_PLUGIN_DIRS`

Carica cartelle di plugin come `--plugin-dir`, per applicazioni a cui non si passano flag. Percorsi assoluti (o con `~`; i relativi sono scartati), separati da `:` su Unix e da `;` su Windows. Si imposta nell'ambiente del processo o nell'`env` di `~/.claude/settings.json`, mai nelle impostazioni di un progetto. [doc ufficiale]

Prova su Linux: con `"a:b"` si caricano entrambe le cartelle; con `"a;b"` si carica soltanto la prima, senza errore. [verificato 2.1.296] Su Windows, perciò, scrivere `;`; un separatore sbagliato fa caricare metà dell'elenco in silenzio.

```powershell
$env:CLAUDE_CODE_PLUGIN_DIRS = "C:\dev\tool-budget;C:\dev\policy-guard"   # PowerShell, sessione
set CLAUDE_CODE_PLUGIN_DIRS=C:\dev\tool-budget;C:\dev\policy-guard          # CMD, sessione
```

```json
{ "env": { "CLAUDE_CODE_PLUGIN_DIRS": "C:\\dev\\tool-budget;C:\\dev\\policy-guard" } }
```

Nel JSON di `settings.json` le barre rovesciate si raddoppiano (è un valore di variabile d'ambiente, non un percorso del plugin). Con barre dritte, `C:/dev/tool-budget`, il comportamento non è stato provato. [dedotto]

### 7.5 Procedura di consegna (sei passi)

1. Sulla macchina di sviluppo: `claude plugin validate --strict`, `claude plugin test`, `tsc -p`, lint dei file (paragrafo 8.5). Tutti puliti.
2. Confezionare: cartella copiata senza `.claude-plugin/types/` e `node_modules/`, oppure zip (7.3), oppure tag e push per un marketplace.
3. Copiare sul computer di destinazione, per esempio in `C:\dev\tool-budget` (percorsi brevi, paragrafo 8.2).
4. Lanciare: `claude --plugin-dir C:\dev\tool-budget`, oppure `CLAUDE_CODE_PLUGIN_DIRS`.
5. Sulla destinazione: `claude plugin validate C:\dev\tool-budget` e `claude plugin test C:\dev\tool-budget`. Il risultato deve coincidere con quello di sviluppo; una differenza indica un problema di formato o di percorso (paragrafo 8).
6. Per il registro: `claude --debug-file C:\dev\mod-debug.log --plugin-dir C:\dev\tool-budget`, poi `Get-Content C:\dev\mod-debug.log -Wait | Select-String tool-budget`. [dedotto]

Che cosa chiedere a chi segnala un guasto: `claude --version`, l'uscita di `validate` e di `test`, le righe del registro che contengono il nome della mod. Elenco completo nel doc 07, paragrafo 9.

### 7.6 Portare fuori una mod scritta da Claude

Una mod che Claude scrive in una sessione (skill `plugin-authoring`) sta in `~/.claude/dev-mods/<id sessione>/<nome-mod>/`: si carica solo in quella sessione e viene cancellata dopo `cleanupPeriodDays` (default 30, minimo 1) insieme allo store inattivo. Per tenerla va copiata altrove subito. [doc ufficiale]; la cartella non è stata osservata (richiede una sessione interattiva: doc 07, paragrafo 12).

| Passo | Comando |
| :- | :- |
| 1. Copiare fuori da `dev-mods` | `cp -r ~/.claude/dev-mods/<id>/<nome> ~/src/<nome>` oppure, in PowerShell, `Copy-Item -Recurse "$env:USERPROFILE\.claude\dev-mods\<id>\<nome>" C:\dev\<nome>` (con `CLAUDE_CONFIG_DIR` impostata, la radice cambia) |
| 2. Togliere `.claude-plugin/types/` | Si rigenera al primo caricamento osservato |
| 3. Controllare i file | `scripts/lint-files.sh` (paragrafo 8.5), poi `claude plugin validate --strict` e `claude plugin test` sulla copia |
| 4. Mettere sotto git | `.gitignore`, `.gitattributes` (8.5); versione in `plugin.json` |
| 5. Scegliere il canale | Marketplace (paragrafi 2-4), `--plugin-dir` (7.2) oppure `~/.claude/skills/<nome>/` |

La cartella `~/.claude/skills/<nome>/` con `.claude-plugin/plugin.json` dentro viene caricata come plugin in ogni sessione, senza flag né installazione (id `<nome>@skills-dir`): è comoda per una mod personale e la più rischiosa per la sicurezza, perché non ha revisione né versione (doc 02, paragrafo 12; doc 08). [verificato 2.1.296]

---
## 8. Trabocchetti Windows

Nulla di ciò che segue è stato eseguito su Windows. Le righe marcate [verificato 2.1.296] sono prove su Linux di difetti che nascono su Windows (BOM, barre rovesciate, CRLF, spazi, separatori); le altre sono [doc ufficiale] o [dedotto] e lo dicono. Il modulo gira nel processo di lavoro di Claude Code, non nella shell dell'utente: la scelta tra Git Bash e PowerShell conta solo per gli hook di comando e per ciò che un modulo lancia con `$.process.run`.

### 8.1 File e formati

| Trabocchetto | Sintomo e messaggio esatto | Regola | Verifica |
| :- | :- | :- | :- |
| BOM UTF-8 in `hooks/hooks.json` | `validate`: `json: Invalid JSON syntax: JSON Parse error: Unrecognized token ''. At runtime this breaks the entire plugin load.` `test`: nessun test gira, `hooks/hooks.json names none in "modules" (hook-load-failed)`. Registro di sessione: `[ERROR] Failed to load hooks for tool-budget: JSON Parse error: Unrecognized token '\ufeff'` | JSON in UTF-8 senza BOM. È l'unico BOM provato fatale | [verificato 2.1.296] |
| BOM in `plugin.json` o `marketplace.json` | Nelle prove `validate` passa (il BOM del `marketplace.json` di prova non ha impedito di leggerlo) | Toglierlo comunque: il comportamento di altri lettori (strumenti di CI, `jq`) non è garantito | [verificato 2.1.296] |
| BOM in `register.ts` | Su Linux `validate`, `test` e `claude -p` riescono. `validate` non lo segnala | Toglierlo. Su Windows il caricamento non è stato provato (nella mia ipotesi iniziale era fatale: smentita su Linux) | [verificato 2.1.296] su Linux; Windows non provato |
| CRLF nei sorgenti, JSON e test | Nessuno: `validate --strict`, `test` (5 pass) e `claude -p` identici | `* text=auto eol=lf` (8.5) per gli script di shell; per i file del plugin non serve | [verificato 2.1.296] |
| Spazi nel percorso (`crlf sp/tool budget`) | Nessuno | Citare i percorsi nei comandi: `claude --plugin-dir "C:\My Mods\tool-budget"` | [verificato 2.1.296] |
| Barra rovesciata in `modules` (`".\\register.ts"`) | `validate` PASSA e stampa `.\register.ts hooks: ...`. `test`: `no hooks module to load; hooks/hooks.json names none in "modules" (path-traversal)`. Caricamento reale: `Path escapes plugin directory: .\register.ts (hooks) — its path contains a backslash, which is not resolved reliably on this platform`; la mod non c'è e `validate` non l'ha detto | Sempre `"modules": ["./register.ts"]`. Si guarda il file con il lint (8.5), non con `validate`. La documentazione dice che i componenti con barre rovesciate "caricano solo su Windows": su Windows non provato (paragrafo 11.2) | [verificato 2.1.296] su Linux |
| Barra rovesciata in un `source` del marketplace (`"./mods\\b"`) | `validate` PASSA | Barre dritte | [verificato 2.1.296] |
| Zip con voci a barre rovesciate (tipico di un archivio creato da alcuni strumenti Windows) | Il plugin non si carica; il comando "is not available" | Controllare l'elenco delle voci prima di consegnare (7.3) | [verificato 2.1.296] |
| Maiuscole sbagliate in un `import` | Su Windows l'import dovrebbe funzionare perché il file system ignora le maiuscole [dedotto]; su Linux `validate` dà `cannot import "./lib/Util.js" (from hooks/register.ts): no such file under <cartella>` (il file è `lib/util.ts`, e con il nome giusto passa) | Nomi di file e cartelle in minuscolo, trattini; far girare `validate` in CI su Linux | [verificato 2.1.296] |
| `Out-File` e `Set-Content -Encoding UTF8` di Windows PowerShell 5.1 scrivono un BOM | Il JSON così salvato diventa un BOM in `hooks.json` | Scrivere con `[System.IO.File]::WriteAllText` e `UTF8Encoding($false)`; PowerShell 7 con `-Encoding utf8` non lo scrive | [dedotto] dalla nota di ricerca; non eseguito |
| Nomi riservati dei file (`con`, `aux`, `nul`, `com1`), nomi che finiscono con punto o spazio | Il checkout di git su Windows può fallire; i file non si creano | Evitarli nel repository e nei percorsi di cui la mod si fida (paragrafo 9). Il CLI rifiuta già i nomi di caso di valutazione non memorizzabili su Windows | [doc ufficiale] |

### 8.2 Percorsi

| Trabocchetto | Regola | Verifica |
| :- | :- | :- |
| `${CLAUDE_PLUGIN_ROOT}` su Windows ha la forma `C:/Users/you/...` con barre dritte, di proposito (Git Bash legge le barre rovesciate come escape) | Mai ricostruire il percorso con `\`; per script che vogliono `\` usare un hook a forma esecutiva o `"shell": "powershell"` | [doc ufficiale] |
| Percorsi lunghi: la cache aggiunge `plugins\cache\<marketplace>\<plugin>\<versione>\` davanti ai file del plugin | Nomi di marketplace, mod e cartelle brevi; il limite storico di 260 caratteri (`MAX_PATH`) può valere se non è abilitato il supporto ai percorsi lunghi | [dedotto] |
| UNC (`\\server\share`) | Non si aggiunge come cartella di lavoro: mapparla su una lettera di unità e usare `--add-dir`. Una guardia di percorsi rifiuta UNC e `\\?\` (paragrafo 9) | [doc ufficiale] |
| Nomi brevi 8.3 (`PROGRA~1`) | `canon` del paragrafo 9 non li espande; fidarsi di `$.fs.stat(p, { resolve: true }).realPath`. Se `realPath` espanda i nomi brevi non è stato provato | [dedotto] |
| Maiuscole nel confronto | Windows ignora le maiuscole, Linux no: il confronto va fatto senza distinguerle solo per percorsi con lettera di unità; per percorsi POSIX esatto. Il paragrafo 9 lo fa | [verificato 2.1.296] (test del paragrafo 9) |
| Un modulo che calcola percorsi da `e.file_path` | Può ricevere `C:\...`, `C:/...`, `\\server\share\...`, `/c/...`: non spezzare mai solo su `/` | [doc ufficiale] (esempio `fs.stat` del `.d.ts`) |

### 8.3 Shell e processi

| Tema | Regola | Verifica |
| :- | :- | :- |
| Hook di comando (settings, o `hooks` con matcher in `hooks.json`; non gli hook di modulo) in forma shell | Su Windows girano in Git Bash; se Git Bash manca, in PowerShell. Il campo `"shell"` sceglie. Git Bash non trovato: `env.CLAUDE_CODE_GIT_BASH_PATH` in `settings.json`, per esempio `"C:\\Program Files\\Git\\bin\\bash.exe"` | [doc ufficiale] |
| Hook in forma esecutiva (`args`) | `command` deve essere un eseguibile vero (`node`, `git`): gli shim `.cmd` e `.bat` di `node_modules/.bin` non si lanciano senza shell. Usare `"command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/node_modules/eslint/bin/eslint.js"]` | [doc ufficiale] |
| `$.process.run` in un modulo | Prende un array `argv`, `cwd`, `env`, `stdin`, `timeoutMs` (30 s di default, 10 min al massimo) e restituisce `exitCode`, `stdout`, `stderr`, con 4 MiB per flusso. Nessuna shell. Per analogia con la forma esecutiva servono eseguibili veri: `git`, `node`; gli shim di `npm`, `npx`, `tsc` possono non partire, quindi lanciare `node` con il percorso dello script. Non presumere `sh`, `rm`, `ls`; controllare che `git` esista con una chiamata che fallisce con garbo | Firma [verificato 2.1.296] (`.d.ts`); shim [dedotto] |
| Processo figlio ucciso | Su Windows risulta come codice di uscita, segnale `null` | [verificato 2.1.296] (commento del `.d.ts`) |
| Strumento PowerShell | Con Git for Windows presente c'è anche lo strumento PowerShell; `CLAUDE_CODE_USE_POWERSHELL_TOOL=1` o `0` lo forza dove non è predefinito | [doc ufficiale] |

### 8.4 Ambienti

| Ambiente | Esito |
| :- | :- |
| Windows nativo (PowerShell, CMD) | Le mod girano; il Bash tool non ha sandbox (le mod non ne hanno comunque). Installare Git for Windows è facoltativo |
| WSL 2 | Comportamento identico a Linux; `claude plugin test` qui è la prova più vicina. Una mod su `C:` si carica come `/mnt/c/dev/my-mod` (non provato) |
| Desktop, scheda Code, sessione WSL | NESSUN plugin: "plugins aren't available in WSL sessions" |
| Desktop su Windows nativo | Le mod girano; versione minima del Desktop 2.1.286 (doc 10, riga 40) |

[doc ufficiale]. Per una mod che deve funzionare per utenti Windows nativi, la prova va fatta su Windows nativo (con e senza Git for Windows) oltre che in WSL.

### 8.5 Prevenzione: attributi, editor e controlli

`.gitattributes` (per tenere gli script di shell con terminatori LF sotto Git Bash; i file del plugin vanno bene in entrambi i modi):

```text
* text=auto eol=lf
*.json text eol=lf
*.ts text eol=lf
*.sh text eol=lf
*.zip binary
```

`.editorconfig` (`utf-8` senza BOM; `utf-8-bom` sarebbe l'opposto):

```ini
root = true
[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
```

`.gitignore`: `node_modules/` e `.claude-plugin/types/`. La cartella dei tipi ha già un suo `.gitignore` con `*`, ma un marketplace su cartella la copia comunque (paragrafo 2.3).

Controllo dei file (Linux, macOS, Git Bash): `scripts/lint-files.sh`. Esce con 1 se un JSON comincia con `EF BB BF` o se un `hooks.json` o `marketplace.json` contiene una barra rovesciata raddoppiata (cioè una `\` in un percorso):

```bash
#!/usr/bin/env bash
# Fails when a JSON file starts with a BOM or when a path in hooks.json/marketplace.json has a backslash.
set -u
bad=0
while IFS= read -r f; do
  if [ "$(head -c3 "$f" | od -An -tx1 | tr -d ' \n')" = "efbbbf" ]; then echo "BOM: $f"; bad=1; fi
done < <(find . -name '*.json' -not -path '*/node_modules/*' -not -path '*/.claude-plugin/types/*')
if grep -rn --include=hooks.json --include=marketplace.json '\\\\' . 2>/dev/null; then echo "backslash in a path above"; bad=1; fi
exit $bad
```

[verificato 2.1.296] su una cartella con un `hooks.json` con BOM (esce 1 e stampa `BOM: ./hooks/hooks.json`) e dopo averlo tolto (esce 0). Per togliere il BOM: `sed -i '1s/^\xEF\xBB\xBF//' hooks/hooks.json` [verificato 2.1.296].

L'equivalente per Windows PowerShell, per chi sviluppa su Windows. Non eseguito (nessun PowerShell disponibile): da provare prima di fidarsene. [dedotto]

```powershell
# scripts/lint-files.ps1
$bad = $false
$skip = '[\\/]node_modules[\\/]|[\\/]\.claude-plugin[\\/]types[\\/]'
Get-ChildItem -Recurse -Filter *.json -File | Where-Object { $_.FullName -notmatch $skip } | ForEach-Object {
  $b = [System.IO.File]::ReadAllBytes($_.FullName)
  if ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF) { "BOM: $($_.FullName)"; $bad = $true }
}
Get-ChildItem -Recurse -File -Include hooks.json, marketplace.json | Where-Object { $_.FullName -notmatch $skip } | ForEach-Object {
  if (Select-String -Path $_.FullName -Pattern '\\\\' -Quiet) { "backslash: $($_.FullName)"; $bad = $true }
}
if ($bad) { exit 1 }
```

Togliere il BOM da PowerShell (`ReadAllText` lo scarta in lettura):

```powershell
$p = 'hooks\hooks.json'
$t = [System.IO.File]::ReadAllText($p)
[System.IO.File]::WriteAllText($p, $t, (New-Object System.Text.UTF8Encoding($false)))
```

### 8.6 Che cosa si può provare su Linux e che cosa no

| Si può provare su Linux | Non si può provare su Linux |
| :- | :- |
| BOM, CRLF, spazi nei percorsi, barre rovesciate in JSON e nello zip, maiuscole sbagliate negli import, separatore `;` di `CLAUDE_CODE_PLUGIN_DIRS`, test della guardia di percorsi con ingressi in stile Windows (il paragrafo 9 non tocca il file system) | Percorsi con lettera di unità negli argomenti del CLI, shim `.cmd`, Git Bash contro PowerShell, nomi brevi 8.3, limite dei percorsi lunghi, blocco dei file in uso da parte di antivirus o indicizzatori, posizione delle credenziali dei campi `sensitive`, `Compress-Archive` |

---

## 9. Guardia di percorsi a prova di Windows (esempio verificato)

Il problema: una mod che decide in base a un percorso (consentire le scritture solo dentro il progetto) riceve `C:\work\project\a.ts`, `c:/WORK/project/a.ts`, `\\server\share\a`, `\\?\C:\work\project\a`, `D:x` (relativo all'unità), `a.txt::$DATA` (flusso NTFS), `CON`, nomi con punti o spazi finali e percorsi con `..`. Un confronto di stringhe con `startsWith` sbaglia in uno di questi casi; il caso classico è il prefisso: `C:\work\project-evil` comincia con `C:\work\project`.

Il modello (doc 08, paragrafo 8.3 e doc 11, P15): una funzione pura che porta il percorso a forma canonica e rifiuta ciò che non sa collocare, un confronto per segmento e, nell'hook, il percorso reale preso da `$.fs.stat(p, { resolve: true })`. La parte pura va in `hooks/lib/paths.ts` e si prova senza motore:

```ts
// hooks/lib/paths.ts
// Lexical canonical form of a Windows or POSIX path; undefined = "cannot be placed, refuse".
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i

export function canon(input: string): string | undefined {
  if (input === '' || /^[\\/]{2}/.test(input)) return undefined      // empty, UNC, \\?\ or \\.\ device
  if (/^[A-Za-z]:(?![\\/])/.test(input)) return undefined            // drive-relative: D:x
  const s = input.replace(/\\/g, '/')
  const drive = /^([A-Za-z]):\//.exec(s)
  const win = drive !== null || input.includes('\\')                 // Windows rules only for Windows-looking input
  const rest = drive ? s.slice(2) : s
  if (win && rest.includes(':')) return undefined                    // NTFS stream: a.txt::$DATA
  const out: string[] = []
  for (const raw of rest.split('/')) {
    if (raw === '' || raw === '.') continue
    if (raw === '..') { if (out.length === 0) return undefined; out.pop(); continue }
    const seg = win ? raw.replace(/[. ]+$/, '') : raw                // Windows drops trailing dots and spaces
    if (win && (seg === '' || RESERVED.test(seg))) return undefined
    out.push(seg)
  }
  return (drive ? `${(drive[1] ?? '').toUpperCase()}:` : '') + '/' + out.join('/')
}

export function isInside(root: string, candidate: string): boolean {
  const r = canon(root)
  const c = canon(candidate)
  if (r === undefined || c === undefined) return false
  const fold = /^[A-Za-z]:/.test(r) ? (p: string) => p.toLowerCase() : (p: string) => p
  const prefix = fold(r.endsWith('/') ? r : r + '/')
  return fold(c) === fold(r) || fold(c).startsWith(prefix)
}
```

L'adattatore. Fallisce chiuso: `.catch` decide da `e` e `next` (doc 08, paragrafo 8) e la radice è fissa solo per brevità; in una mod vera arriva da `userConfig` o dalla cartella della sessione:

```ts
// hooks/register.ts
import type { Register } from 'claude-code'
import { isInside } from './lib/paths.js'

export const register: Register = on => {
  on('tool.call', { tool: 'Write' }, async ($, e, next) => {
    const stat = await $.fs.stat(e.file_path, { resolve: true }).catch(() => undefined)
    const real = stat?.realPath ?? e.file_path
    return isInside('C:/work/project', real) ? next(e) : { deny: 'winpath: outside the project' }
  }).catch(($, e, next) => (next.called ? next(e) : { deny: 'winpath: guard failed' }))
}
```

I test (tutta la parte pura, nessuno stub di `$`):

```ts
// tests/paths.test.ts
import { expect, test } from 'claude-code/testing'
import { canon, isInside } from '../hooks/lib/paths.js'

const ROOT = 'C:\\work\\project'

test('both separators and any drive-letter case are inside', () => {
  expect(isInside(ROOT, 'C:/work/project/src/a.ts')).toBe(true)
  expect(isInside(ROOT, 'c:\\WORK\\Project\\src')).toBe(true)
  expect(isInside(ROOT, ROOT + '\\')).toBe(true)
})

test('prefix trap, dot-dot and other drives are outside', () => {
  expect(isInside(ROOT, 'C:\\work\\project-evil\\a.ts')).toBe(false)
  expect(isInside(ROOT, 'C:\\work\\project\\..\\other\\a.ts')).toBe(false)
  expect(isInside(ROOT, 'D:\\work\\project\\a.ts')).toBe(false)
})

test('forms that cannot be placed are refused', () => {
  for (const bad of ['', 'D:x', '\\\\server\\share\\a', '//server/share/a', '\\\\?\\C:\\work\\project\\a',
    'C:\\work\\project\\a.txt::$DATA', 'C:\\work\\project\\CON', 'C:\\work\\project\\nul.txt', 'C:\\..\\x']) {
    expect(canon(bad), bad).toBeUndefined()
    expect(isInside(ROOT, bad), bad).toBe(false)
  }
})

test('POSIX paths keep case and trailing dots', () => {
  expect(isInside('/work/proj', '/work/proj/a.ts')).toBe(true)
  expect(isInside('/work/proj', '/work/Proj/a.ts')).toBe(false)
  expect(isInside('/work/proj', '/work/proj./a.ts')).toBe(false)
})
```

[verificato 2.1.296]: `claude plugin validate --strict` passa (`hooks: tool.call{tool=Write}`, `gating hook with .catch: tool.call{tool=Write}`, `calls: $.fs.stat`), `claude plugin test` 5 pass (il file completo ha anche il caso dei punti e spazi finali: `canon('C:\\work\\project\\a.ts. ')` vale `C:/work/project/a.ts`) e `tsc -p .` è pulito.

Limiti e scelte:

| Scelta | Motivo |
| :- | :- |
| Funzione lessicale | Non conosce giunzioni, collegamenti simbolici e nomi brevi 8.3: ci pensa `$.fs.stat(..., { resolve: true }).realPath`, che nell'esempio è la prima cosa che si legge. Se `stat` fallisce (file nuovo) l'esempio ricade sul percorso lessicale: un collegamento simbolico nella cartella genitore non verrebbe risolto. Un guardiano vero risolve la cartella genitore e aggiunge il nome (doc 08, paragrafo 8.3) oppure nega (doc 11, P15) |
| Regole Windows solo per ingressi che sembrano Windows (lettera di unità o barra rovesciata) | Su POSIX `proj.` e `proj` sono cartelle diverse e il confronto deve restare esatto; un `proj./x` collassato in `proj/x` sarebbe un falso consenso |
| Confronto senza distinguere maiuscole solo se la radice ha una lettera di unità | Su un file system sensibile alle maiuscole `/work/Proj` non è `/work/proj` |
| Rifiutare invece di normalizzare UNC, `\\?\`, `D:x`, flussi NTFS, nomi riservati | Un guardiano che non sa collocare un percorso lo nega; la mod di policy non deve indovinare |
| Nessuna chiamata `$` nella parte pura | Si prova con `expect` semplici, senza stub (doc 07, paragrafo 7) |

Se la radice arriva dal runtime, farla passare da `canon` all'avvio e negare tutto se `canon` la rifiuta. Nel doc 11, P15, c'è la variante con allow-list e `realPath`.

---

## 10. Checklist di rilascio

### 10.1 Prima di tagliare il rilascio

| # | Controllo | Comando o criterio | Esito atteso |
| :- | :- | :- | :- |
| 1 | `version` alzata solo in `plugin.json` (semver); la voce del marketplace non la ripete o la ripete uguale | Leggere i due file; `claude plugin tag --dry-run .` rifiuta la discordanza | `Version: X.Y.Z (from plugin.json)` |
| 2 | Nomi neutri | `name` di mod e marketplace in kebab-case, senza i prefissi riservati (`claude-`, `anthropic-`, ...: doc 10, riga 39) | `validate` senza errori `name:` |
| 3 | File puliti | `bash scripts/lint-files.sh` (8.5) | Uscita 0 |
| 4 | `claude plugin validate --strict` per ogni mod e `claude plugin validate .` per il catalogo | Paragrafo 6.3 | `√ Validation passed` |
| 5 | Guard con `.catch` | Gate del doc 08, paragrafo 10.3 | Nessuna riga `gating hook without .catch` non voluta |
| 6 | `claude plugin test <mod>` | Doc 07 | Tutti i test passano; nessun blocco `the engine reported:` |
| 7 | `tsc -p <mod>` | Doc 07, paragrafo 5 (tipi generati) | Nessun errore |
| 8 | Superficie API e versione minima | Doc 10, paragrafo 8.3 | `compat-check.sh` esce 0 |
| 9 | Se c'è un bundle: ricostruirlo e confrontarlo | Paragrafo 5.5 | `git diff --exit-code` pulito |
| 10 | `dependencies` con intervalli realistici e tag delle dipendenze esistenti | Paragrafo 4.3 | Installazione da zero con `(+ N dependency: ...)` |
| 11 | `README` con la riga di installazione, la versione minima e la versione di Claude Code provata | | |

### 10.2 Tagliare e pubblicare

| # | Passo | Comando |
| :- | :- | :- |
| 12 | Commit del rilascio (versione, bundle, README) | `git commit` |
| 13 | Tag per mod | `cd mods/<mod> && claude plugin tag --dry-run .`, poi senza `--dry-run` (e `--push` per spingere il tag; `--push` non è stato provato) |
| 14 | Spingere i commit e il tag | `git push origin main` e il tag |
| 15 | Facoltativo, per consegne senza rete: zip | Paragrafo 7.3, poi `unzip -Z1 <zip>` senza barre rovesciate |

### 10.3 Prova da zero

Una configurazione vuota e usa e getta, per escludere che funzioni solo grazie allo stato della propria macchina:

```bash
export CLAUDE_CONFIG_DIR="$(mktemp -d)"
claude plugin marketplace add owner/repo            # oppure ./cartella
claude plugin install tool-budget@acme-mods
claude plugin list                                   # Version: X.Y.Z, Status: √ enabled
claude -p "/budget"                                  # risposta del comando della mod
```

[verificato 2.1.296] con marketplace su cartella e `owner/repo` (GitHub). Una seconda prova con la versione precedente installata e `claude plugin update <mod>@<marketplace>` conferma che l'aggiornamento porta la nuova cartella di cache (paragrafo 3.3). Su Windows: ripetere con `--plugin-dir C:\...`, `validate` e `test` (7.5).

### 10.4 Dopo il rilascio: sintomi frequenti

| Sintomo | Causa | Rimedio |
| :- | :- | :- |
| "Ho aggiornato ma non cambia nulla" | `version` invariata: la cache per versione non si rinnova | Alzare `version` e ritaggare (paragrafo 3.3) |
| `Status: × failed to load` e `Error: Requires "dep-provider@acme-mods" ^2.0.0, installed 1.2.0` | Intervallo di `dependencies` non soddisfatto | Pubblicare il provider alla versione richiesta o abbassare l'intervallo (paragrafo 4.3) |
| `Plugin "x" not found in marketplace "m". Your local copy may be out of date` | Nome sbagliato o catalogo non aggiornato | `claude plugin marketplace update m` |
| Il plugin si installa ma il comando non c'è | BOM in `hooks.json`, barra rovesciata in `modules`, voci di zip con `\` | Paragrafo 8.1; `claude plugin test` e il registro di debug (doc 07, paragrafo 9) |
| Su un solo computer metà delle mod mancano | Separatore sbagliato in `CLAUDE_CODE_PLUGIN_DIRS` | `;` su Windows (7.4) |
| `× Invalid marketplace source format. Try: owner/repo, https://..., or ./path` | Sorgente `file://` o `git://` o percorso di un altro sistema | Usare una forma ammessa (paragrafo 3.1) |

---

## 11. Lacune e punti da verificare

### 11.1 Lacune

- Nulla è stato eseguito su Windows: il caricamento di una mod con BOM in `register.ts`, uno zip creato da strumenti Windows (voci con barre rovesciate e terminatori CRLF), `--plugin-dir C:\...` con lettera di unità, il separatore `;` di `CLAUDE_CODE_PLUGIN_DIRS`, gli shim `.cmd` con `$.process.run`, il comportamento di Git Bash contro PowerShell, i nomi brevi 8.3, i percorsi lunghi, il blocco dei file in uso, `Compress-Archive`, gli script PowerShell del paragrafo 8.5, la posizione delle credenziali dei campi `sensitive`, il processo figlio di `claude plugin test` su Windows.
- Il flusso `/plugin install <mod> --marketplace <owner>/<repo>` dentro una sessione interattiva (domanda `Add marketplace?`, schermata di `userConfig`) non è riprodotto: è descritto dalla skill distribuita con la build 2.1.296.
- Non provate: `--plugin-url`; le forme di `source` `github`, `url`, `npm` e `command` di una voce di marketplace (solo percorso relativo e `git-subdir` con `file://` sono provate); `claude plugin tag --push` (nessun remote); `marketplace add --sparse`; gli ambiti `project` e `local`; `strictKnownMarketplaces` e i marketplace gestiti dall'organizzazione (doc 08); i tempi dell'aggiornamento automatico dei marketplace; la pulizia a 14 giorni delle versioni in cache.
- La risoluzione di un intervallo di `dependencies` contro i tag git della dipendenza (`{nome}--v{versione}`) e le regole sui pre-rilasci: non provate. Provato solo l'intervallo non soddisfatto contro una versione installata.
- Sourcemap accanto al bundle: un `.js.map` accanto a un modulo non ha dato problemi, ma l'accettazione non è stata isolata. Altri `--target` di bun e altri bundler (esbuild, rolldown) non sono stati provati.
- Una libreria reale (non il pacchetto minimo `tiny-case` di prova) nel bundle: le limitazioni del motore sui globali (`console`, `setTimeout`, `URL`, `crypto`, ...: doc 02, paragrafo 12) possono rompere librerie che usano `process`, `Buffer` o `fs`; non misurato.
- Installazione Node del motore (`package.json` con file di blocco in un plugin copiato in cache): provata una volta con `git-subdir` e npm raggiungibile. Non provato: quale strumento usa il motore (npm o bun), che cosa accade senza rete o senza npm sul computer dell'utente (in particolare su Windows), il significato del suffisso `-62f2fe79` nella versione di cache, un solo `package.json` senza file di blocco (che la documentazione dice non installare).
- Zip con una cartella intermedia profonda o con più plugin: provati solo radice e un livello.

### 11.2 Divergenze tra la documentazione e la build 2.1.296

| # | Tema | Documentazione | Build 2.1.296 | Che cosa fare |
| :- | :- | :- | :- | :- |
| 1 | Barre rovesciate nei percorsi dei componenti | "Caricano solo su Windows" | Su Linux il caricamento le rifiuta (`Path escapes plugin directory: ... contains a backslash`) e `validate` passa per `modules` | Barre dritte sempre; su Windows non provato |
| 2 | Sorgenti di `marketplace add` | La pagina di installazione elenca repository GitHub, URL git e percorsi | Rifiutati `file://`, `git://` e `git+file://` (`Invalid marketplace source format`); accettati `owner/repo`, URL https e percorsi. Una voce `git-subdir` accetta un `url` `file://` | Per prove locali usare una cartella; per i repository URL https o `owner/repo` |
| 3 | `dependencies` e intervalli | L'installazione risolve i vincoli sui tag | L'installazione riesce; l'intervallo non soddisfatto fa fallire il CARICAMENTO (`× failed to load`, `Requires "x" ^2.0.0, installed 1.2.0`) e `validate` passa | Provare l'installazione e `claude plugin list`, non solo `validate` |
| 4 | BOM e `register.ts` | Ipotesi iniziale: BOM fatale in ogni file | Fatale solo in `hooks.json` su Linux; `register.ts` con BOM si carica | Togliere il BOM ovunque; Windows non provato |
| 5 | `version` nella voce del marketplace e nel manifest | Il manifest vince | Conferma: il manifest vince; `claude plugin tag` rifiuta la discordanza | Non ripetere `version` nella voce |
| 6 | `claude plugin details` per una mod di soli moduli | Inventario dei componenti | Mostra `Hooks (0)`: gli hook di modulo non sono contati | Non usarlo per misurare una mod; usare `validate` |
| 7 | Aggiornamento di una mod con `version` invariata | Aggiornamento "all'ultima versione" | Non porta il codice nuovo: `already at the latest version`, copia in cache invariata | Alzare `version` a ogni rilascio |

Altre divergenze su comandi e pacchetti sono nel doc 10, paragrafo 6.4.

---

## 12. Riferimenti incrociati

- [01_panoramica_architettura.md](01_panoramica_architettura.md): che cos'è una mod, ciclo di vita e dove vive nel processo.
- [02_struttura_plugin_manifest_userconfig.md](02_struttura_plugin_manifest_userconfig.md): `plugin.json`, `hooks.json` e `modules`, regole di import, `dependencies` (paragrafo 10), `types` (paragrafo 8), globali del modulo.
- [03_eventi_e_catena_middleware.md](03_eventi_e_catena_middleware.md): ordine di esecuzione tra mod che dipendono l'una dall'altra.
- [04_api_dollar_namespaces.md](04_api_dollar_namespaces.md): `$.fs.stat`, `$.process.run` (limiti e argomenti).
- [05_ui_rendering.md](05_ui_rendering.md): JSX con i globali `h` e `Fragment`; elementi per superficie.
- [06_stato_store_contratti_noun.md](06_stato_store_contratti_noun.md): contratti di tipo che le dipendenze espongono.
- [07_test_validazione_debug.md](07_test_validazione_debug.md): `validate`, `test`, `tsc`, ricarica a caldo (8.5), debug e cosa chiedere a un utente Windows (paragrafo 9).
- [08_sicurezza_e_governance.md](08_sicurezza_e_governance.md): fiducia nei marketplace, controlli amministrativi, checklist degli installatori (paragrafo 10), guard di scrittura su percorso reale (8.3).
- [10_changelog_e_compatibilita.md](10_changelog_e_compatibilita.md): versione minima per funzione, divergenze su comandi e pacchetti (6.4), controllo di compatibilità in CI (8.3).
- [11_pattern_avanzati_e_pitfall.md](11_pattern_avanzati_e_pitfall.md): P15 (guardia di percorsi), P14 (test ostili), P16 (ripristino).
- [12_repository_e_mod_di_riferimento.md](12_repository_e_mod_di_riferimento.md): come i repository reali confezionano mod e marketplace.
- [14_fonti_e_bibliografia.md](14_fonti_e_bibliografia.md): pagine ufficiali su marketplace, installazione, loading e troubleshoot.
- Esempi: [`../esempi/`](../esempi/) (`01-policy-guard`, `02-flightdeck`, `03-tools-agents-broker`, `04-prompt-orchestrator`, `05-noun-platform`, `base`): le mod seguono la struttura del paragrafo 2.3; `05-noun-platform` è un marketplace di due mod (`vault-provider`, `vault-consumer`) con voci relative, come il paragrafo 6.1. Le cartelle `.claude-plugin/types/` che contengono sono scritte dal motore e non vanno consegnate (paragrafo 7.2).
