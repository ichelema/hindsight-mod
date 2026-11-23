---
status: accepted
date: 2026-11-20
---

# Nomi `.` e `..` rifiutati per i bank e per le knowledge page

INTENTIONAL CHANGE.

Il legacy scrive il nome del bank nell'URL con `urllib.parse.quote(nome, safe="")`, che lascia `.` invariato, e la mod
copia la codifica (`spec/fondamenta/spec.md` §7). Un bank o una pagina di nome `.` o `..` dà quindi un segmento `.` o
`..`. Un parser URL WHATWG, quello di `fetch` e di `new URL`, toglie quei segmenti prima della richiesta, anche quando
sono scritti `%2E` (prova con `new URL` di Bun, 2026-11-20):

| Nome nell'URL | Percorso scritto | Percorso richiesto |
|---|---|---|
| `.` | `/banks/./memories/recall` | `/banks/memories/recall` |
| `..` | `/banks/../memories/recall` | `/memories/recall` |
| `%2E` | `/banks/%2E/memories/recall` | `/banks/memories/recall` |
| `%2E%2E` | `/banks/%2E%2E/memories/recall` | `/memories/recall` |

Nessuna codifica del nome raggiunge quel bank, e la richiesta può arrivare a un altro indirizzo: `/banks/./memories`
diventa `/banks/memories`.

**Decisione dell'utente del 2026-11-20** (ICH-544, dalla review di ICH-238): la mod non usa mai `.` e `..` come nome di
un bank né come id di una knowledge page.

- **Nella config** (`core_bank`, `retain_bank`, `recall_banks`, `mental_model_inject_banks`,
  `mental_models_inject_ids`) il valore non è valido: la chiave va nell'evento `config` con il motivo `invalid` e resta
  il valore sotto (§3). Una lista che contiene un nome così si ignora intera. Conta il nome come la mod lo scrive
  nell'URL: dopo il trim del §7 per `retain_bank` e per le due liste di bank, alla lettera per `core_bank` e per gli id.
- **Dal remote:** uno slug `.` o `..` vale come uno slug vuoto, cioè il nome della cartella `root` (§7). Se anche quel
  nome è `.` o `..` (radice non canonica), la cartella non dà un nome e `auto` vale il core, come per la radice di un
  volume.

Scartati: lasciare il limite e documentarlo; scrivere il punto come `%2E`, che il parser tratta come il punto.

**Perché:** una richiesta che arriva a un altro indirizzo non dà un errore che parla del nome. Il rifiuto non toglie
niente all'uso di oggi: nessuno dei 12 bank del server ha un nome che comincia con un punto.

**Non provato:** se `$.http.fetch` usa lo stesso parser di Bun; se il legacy, con `urllib`, raggiungeva un bank con
questi nomi. Il rifiuto vale in tutti e due i casi.

## Estensione del 2026-11-23: il client rifiuta il nome qualunque sia la fonte (ICH-555)

Le regole sopra coprono le fonti di oggi, config e remote. Le aree future portano nomi da altre fonti: gli argomenti di
`/hindsight-export` e `/hindsight-import` (`--bank`, `--merge`), la lista di `GET /banks`, il `bank` e il `doc_id` che il
modello passa a `promote_move`. Un `doc_id` `..` porta `…/banks/<bank>/documents/..` a `…/banks/<bank>/`, dove il
contratto ha anche `PUT`, `DELETE` e `PATCH`.

**Decisione dell'utente del 2026-11-23** (ICH-555): il controllo comune sta nel client Hindsight (fondamenta §8), prima
di ogni richiesta.

- Se l'ultimo segmento dell'URL del bank o un parametro di percorso vale `.` o `..`, `callHindsight` non chiama `fetch` e
  restituisce l'esito `{ ok: false, kind: 'invalid' }` («nome non valido»).
- Chi chiama lo tratta come gli altri errori della richiesta e lo mostra o lo scrive nel log. La knowledge page non
  aspetta il server per un nome così: aspettare non lo cambia.
- Le regole della config e del remote restano: danno all'utente il motivo prima di ogni richiesta.

Scartati: un controllo in ogni fonte, con più punti da scrivere e il rischio che una fonte nuova lo dimentichi; nessun
controllo nuovo, solo il limite scritto nelle spec, perché la richiesta può ancora arrivare a un altro indirizzo senza un
errore chiaro.
