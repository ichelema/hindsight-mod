// Copia esatta di rules/example.json: i test non possono leggere file fuori dai moduli .ts.
// Se modifichi uno dei due, aggiorna l'altro (verifica nel README, sezione Test).
export const EXAMPLE_RULES_TEXT = String.raw`{
  "version": 1,
  "description": "Esempio di file regole per policy-guard. Si indica nell'opzione rulesFile e si rilegge con /policy reload.",
  "defaults": "keep",
  "unmatched": "allow",
  "rules": [
    {
      "id": "mcp-github-write-ask",
      "effect": "ask",
      "description": "Gli strumenti MCP di GitHub che scrivono chiedono conferma.",
      "when": { "tools": ["mcp__github__create_*", "mcp__github__merge_*", "mcp__github__delete_*"] }
    },
    {
      "id": "mcp-unknown-deny",
      "effect": "deny",
      "description": "Nessun server MCP oltre a quelli elencati.",
      "reason": "Usa solo gli strumenti MCP di GitHub e filesystem; gli altri server non sono approvati.",
      "when": { "tools": "mcp__*" }
    },
    {
      "id": "no-prod-deploy",
      "effect": "deny",
      "description": "Comandi che citano l'ambiente di produzione.",
      "reason": "Il deploy in produzione lo lancia una persona, non l'agente.",
      "when": { "tools": ["Bash", "PowerShell"], "commandRegex": { "pattern": "\\b(deploy|release)\\b.*\\b(prod|production)\\b", "flags": "i" } }
    },
    {
      "id": "edit-lockfile-ask",
      "effect": "ask",
      "description": "Modifica diretta dei lockfile.",
      "when": { "tools": ["Write", "Edit"], "args": { "file_path": { "glob": "**/{package-lock.json,yarn.lock,pnpm-lock.yaml}" } } }
    },
    {
      "id": "read-env-log",
      "effect": "log",
      "description": "Lettura di file .env nel progetto (solo traccia).",
      "when": { "tools": "Read", "args": { "file_path": { "glob": "**/.env*" } } }
    },
    {
      "id": "cap-bash-timeout",
      "effect": "rewrite",
      "description": "Il timeout di Bash non supera 2 minuti.",
      "when": { "tools": "Bash" },
      "rewrite": { "kind": "clamp-arg", "field": "timeout", "max": 120000 }
    },
    {
      "id": "strip-no-verify",
      "effect": "rewrite",
      "description": "Toglie --no-verify dai comandi git.",
      "when": { "tools": ["Bash", "PowerShell"], "commands": ["git-no-verify"] },
      "rewrite": { "kind": "strip-no-verify" }
    }
  ]
}
`
