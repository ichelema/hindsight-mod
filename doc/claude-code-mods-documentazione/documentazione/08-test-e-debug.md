# Test, debug e verifica

Aggiornamento: 10 ottobre 2026. Natura: fatti verificati e indicazioni progettuali.

`claude plugin test <directory>` esegue `.test.ts`/`.test.tsx` con `claude-code/testing`. I test esercitano il motore di hook senza login, rete o processi reali: le API esterne devono essere stubbed.

Registrare tutti gli stub prima della prima chiamata su `$`. session.start non viene emesso automaticamente. Uno stub che lancia può essere saltato: per simulare denial restituire `{ deny: reason }`. Le operation API usano normalmente `{ value }`; tool.call usa `{ result }`.

Usare mock.clock per avanzare timer, mock.store/mock.env per dati controllati. UI mount permette find/press/input; provare terminal e desktop separatamente. I test verificano albero e interazioni, non il paint effettivo del terminale.

Debug: partire da validate e dalla presenza delle hooks/calls rilevate; poi `claude --debug`, stderr headless o messaggi di reload. Distinguere modulo non caricato, hook saltato e albero UI rifiutato. Un validate riuscito non prova che il guard blocchi correttamente.

In questo archivio le verifiche sono statiche: JSON, entry point, dipendenze relative, sintassi JavaScript e integrità. Il CLI Claude non è installato nell’ambiente di ricerca; non sono stati eseguiti plugin test, validate o sessioni reali.

## Fonti

- [S20](https://code.claude.com/docs/en/plugins/mods/test.md)
- [S21](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md)
