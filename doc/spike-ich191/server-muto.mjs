#!/usr/bin/env bun
// ICH-191: server TCP che accetta le connessioni e non risponde mai (un tunnel appeso).
// Uso: bun doc/spike-ich191/server-muto.mjs [porta]   (default 18896); si ferma con SIGTERM.
const port = Number(process.argv[2]) || 18896
Bun.listen({ hostname: '127.0.0.1', port, socket: { open() {}, data() {} } })
console.log(`[pronto] server muto su 127.0.0.1:${port}`)
