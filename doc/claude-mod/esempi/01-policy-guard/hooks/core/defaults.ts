// Le regole incorporate. Stanno nel codice (non in un file) per due ragioni:
// un file regole mancante o corrotto non lascia mai la sessione senza difese, e
// le regole `locked` non si possono rimuovere cambiando un file.
//
// Filosofia: poche regole, ognuna con un id stabile e un motivo leggibile.
//   - deny   = non ha senso per un agente (credenziali altrui, `curl | sh`...);
//   - ask    = ha senso ma conviene un "si" umano (force push, sudo, publish...);
//   - rewrite= esiste una versione piu' sicura della stessa azione;
//   - log    = non si blocca ma si vuole traccia nel ledger.
// Le regole `ask` valgono solo per gli strumenti del modello (`source: tool`):
// una chiamata `$` di un'altra mod non ha un utente a cui chiedere.

import { compileRulesDoc } from './rules'
import type { CompiledDoc, RulesDoc } from './rules'

export const DEFAULT_RULES: RulesDoc = {
  version: 1,
  unmatched: 'allow',
  rules: [
    // --- Bloccate: nessun allow del file le batte -------------------------------
    {
      id: 'self-protect',
      effect: 'deny',
      locked: true,
      description: 'Il modello non modifica le regole ne il codice di policy-guard.',
      reason: 'Le regole di policy-guard le cambia solo l\'utente, a mano. Se servono modifiche, proponile nel testo e fermati.',
      when: { paths: { classes: ['policy-self'], access: 'write' } },
    },
    {
      id: 'rm-rf-root',
      effect: 'deny',
      locked: true,
      description: 'Cancellazione ricorsiva della radice, della home o di una cartella di sistema.',
      reason: 'Non esiste un motivo valido per cancellare ricorsivamente una cartella di questo livello. Indica il percorso preciso dentro il progetto.',
      when: { commands: ['rm-rf-root'] },
    },
    {
      id: 'fork-bomb',
      effect: 'deny',
      locked: true,
      description: 'Fork bomb.',
      when: { commands: ['fork-bomb'] },
    },
    {
      id: 'disk-write',
      effect: 'deny',
      locked: true,
      description: 'Scritture dirette su dispositivi a blocchi, formattazione, partizioni.',
      when: { commands: ['disk-write'] },
    },

    // --- Riscritture: la versione piu' prudente della stessa azione -------------
    {
      id: 'git-force-to-lease',
      effect: 'rewrite',
      description: 'git push --force diventa --force-with-lease: non cancella commit remoti che non hai mai visto.',
      when: { tools: ['Bash', 'PowerShell'], commands: ['git-push-force'] },
      rewrite: { kind: 'git-force-with-lease' },
    },

    // --- Deny: azioni senza una buona ragione per un agente ---------------------
    {
      id: 'curl-pipe-shell',
      effect: 'deny',
      description: 'Scarica ed esegue codice remoto (curl | sh, iex (iwr ...), bash <(curl ...)).',
      reason: 'Scarica prima il file, leggilo e solo poi eseguilo: eseguire un flusso remoto senza guardarlo non e\' permesso.',
      when: { commands: ['curl-pipe-shell'] },
    },
    {
      id: 'cloud-metadata-cmd',
      effect: 'deny',
      description: 'Accesso ai servizi di metadata del cloud (credenziali temporanee dell\'istanza).',
      when: { commandRegex: '169\\.254\\.169\\.254|metadata\\.google\\.internal|fd00:ec2::254|100\\.100\\.100\\.200' },
    },
    {
      id: 'cloud-metadata-url',
      effect: 'deny',
      description: 'Accesso ai servizi di metadata del cloud tramite uno strumento di rete.',
      when: { args: { url: { regex: '169\\.254\\.169\\.254|metadata\\.google\\.internal|fd00:ec2::254|100\\.100\\.100\\.200' } } },
    },
    {
      id: 'shutdown',
      effect: 'deny',
      description: 'Spegnimento o riavvio della macchina.',
      when: { commands: ['shutdown'] },
    },
    {
      id: 'secret-outside-deny',
      effect: 'deny',
      description: 'Credenziali e chiavi fuori dal progetto (~/.ssh, ~/.aws, token, keystore...).',
      reason: 'Questo percorso contiene credenziali dell\'utente fuori dal progetto. Se ti serve una credenziale, chiedila all\'utente o usa una variabile d\'ambiente gia\' configurata.',
      when: { paths: { classes: ['secret'], scope: 'outside-project' } },
    },
    {
      id: 'op-secret-deny',
      effect: 'deny',
      description: 'Un\'altra mod legge o scrive file di segreti tramite $.fs.',
      reason: 'Le mod non accedono ai file di segreti attraverso $.fs. Se e\' voluto, aggiungi una regola allow con "via" nel file regole.',
      when: { source: 'op', paths: { classes: ['secret'] } },
    },
    {
      id: 'claude-config-write-deny',
      effect: 'deny',
      description: 'Scrittura nella configurazione di Claude Code (settings, hook, plugin, .mcp.json): e\' codice che gira con i permessi dell\'utente.',
      reason: 'Modificare settings, hook o plugin di Claude Code equivale a darsi nuovi permessi. Descrivi la modifica all\'utente: la fara\' lui.',
      when: { paths: { classes: ['claude-config'], access: 'write' } },
    },
    {
      id: 'system-write-deny',
      effect: 'deny',
      description: 'Scrittura in cartelle di sistema (/etc, /usr, C:\\Windows, Program Files...).',
      when: { paths: { classes: ['system'], access: 'write' } },
    },
    {
      id: 'recursive-delete-outside-deny',
      effect: 'deny',
      description: 'Cancellazione ricorsiva di qualcosa fuori dal progetto.',
      reason: 'Le cancellazioni ricorsive sono ammesse solo dentro il progetto. Usa un percorso relativo alla radice del progetto.',
      when: { commands: ['rm-rf', 'rm-recursive', 'win-recursive-delete'], paths: { scope: 'outside-project', access: 'write' } },
    },

    // --- Ask: un si umano --------------------------------------------------------
    {
      id: 'secret-in-project-ask',
      effect: 'ask',
      description: 'File di segreti dentro il progetto (.env, *.pem, credentials.json...).',
      when: { source: 'tool', paths: { classes: ['secret'] } },
    },
    {
      id: 'git-internal-write-ask',
      effect: 'ask',
      description: 'Modifica di .git/hooks o .git/config: sono script che git esegue da solo.',
      when: { source: 'tool', paths: { classes: ['git-internal'], access: 'write' } },
    },
    {
      id: 'dotfile-home-write-ask',
      effect: 'ask',
      description: 'Scrittura nei dotfile della home (.bashrc, .profile, cartelle nascoste).',
      when: { source: 'tool', paths: { classes: ['dotfile-home'], access: 'write' } },
    },
    {
      id: 'outside-write-ask',
      effect: 'ask',
      description: 'Scrittura fuori dal progetto (le cartelle temporanee contano come progetto).',
      when: { source: 'tool', paths: { scope: 'outside-project', access: 'write' } },
    },
    {
      id: 'git-destructive-ask',
      effect: 'ask',
      description: 'Operazioni git che perdono lavoro: force push non riscrivibile, reset --hard, clean -f.',
      when: { source: 'tool', commands: ['git-push-force', 'git-reset-hard', 'git-clean-force'] },
    },
    {
      id: 'git-no-verify-ask',
      effect: 'ask',
      description: 'Salta gli hook di git (--no-verify).',
      when: { source: 'tool', commands: ['git-no-verify'] },
    },
    {
      id: 'decode-exec-ask',
      effect: 'ask',
      description: 'Esegue testo decodificato (base64 -d | sh, powershell -EncodedCommand).',
      when: { source: 'tool', commands: ['decode-exec'] },
    },
    {
      id: 'sudo-ask',
      effect: 'ask',
      description: 'Comando con privilegi elevati (sudo, doas, runas).',
      when: { source: 'tool', commands: ['sudo'] },
    },
    {
      id: 'chmod-broad-ask',
      effect: 'ask',
      description: 'Permessi troppo larghi (chmod 777) o cambio di proprietario ricorsivo su cartelle di primo livello.',
      when: { source: 'tool', commands: ['chmod-broad'] },
    },
    {
      id: 'publish-ask',
      effect: 'ask',
      description: 'Pubblicazione di pacchetti o immagini (npm publish, docker push, cargo publish...).',
      when: { source: 'tool', commands: ['publish'] },
    },
    {
      id: 'infra-destroy-ask',
      effect: 'ask',
      description: 'Distruzione di infrastruttura (terraform destroy, kubectl delete, aws ... delete-*).',
      when: { source: 'tool', commands: ['infra-destroy'] },
    },
    {
      id: 'sql-destructive-ask',
      effect: 'ask',
      description: 'SQL distruttivo (DROP, TRUNCATE, DELETE senza WHERE) lanciato da un client.',
      when: { source: 'tool', commands: ['sql-destructive'] },
    },
    {
      id: 'upload-file-ask',
      effect: 'ask',
      description: 'Invio di un file a un server remoto (curl -T, -d @file, scp verso host, rclone, aws s3 cp).',
      when: { source: 'tool', commands: ['upload-file'] },
    },
    {
      id: 'persistence-ask',
      effect: 'ask',
      description: 'Meccanismi di persistenza (crontab, schtasks, systemctl enable, reg add).',
      when: { source: 'tool', commands: ['persistence'] },
    },
    {
      id: 'sandbox-off-ask',
      effect: 'ask',
      description: 'La chiamata chiede di uscire dalla sandbox (dangerouslyDisableSandbox).',
      when: { source: 'tool', args: { dangerouslyDisableSandbox: { equals: true } } },
    },
    {
      id: 'unanalyzable-ask',
      effect: 'ask',
      description: 'Comando troppo grande o troppo annidato per essere analizzato per intero.',
      when: { source: 'tool', tools: ['Bash', 'PowerShell', 'Monitor'], truncated: true },
    },

    // --- Log: non si blocca, si lascia traccia ------------------------------------
    {
      id: 'recursive-delete-log',
      effect: 'log',
      description: 'Cancellazioni ricorsive dentro il progetto.',
      when: { commands: ['rm-rf', 'rm-recursive', 'win-recursive-delete'] },
    },
    {
      id: 'op-process-log',
      effect: 'log',
      description: 'Un\'altra mod lancia un processo con $.process.',
      when: { source: 'op', tools: ['process.run', 'process.spawn'] },
    },
    {
      id: 'op-fs-write-log',
      effect: 'log',
      description: 'Un\'altra mod scrive un file con $.fs.write.',
      when: { source: 'op', tools: ['fs.write'] },
    },
  ],
}

let compiled: CompiledDoc | null = null

/** Le regole incorporate, compilate una volta sola. */
export function builtinRules(): CompiledDoc {
  if (compiled === null) compiled = compileRulesDoc(DEFAULT_RULES, 'builtin')
  return compiled
}

/** Id delle regole bloccate incorporate: un file non puo' riusarli. */
export function lockedBuiltinIds(): ReadonlySet<string> {
  return new Set(builtinRules().rules.filter(rule => rule.locked).map(rule => rule.id))
}
