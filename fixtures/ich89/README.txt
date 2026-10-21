ICH-89 (2026-08-18): misura controllata con bank PRODUCTION-LIKE (observation ATTIVE: 123 raw + 77 observation,
23 documenti = 10 verbatim + 13 parafrasi, stesso corpus/selezione di ICH-84, bank ri-estratto -> fatti diversi).
Label rigenerate con lo stesso recall del gate (types world/experience, top-8): retain_labels.jsonl.
candidate_mix.json: top-8 per finestra con e senza filtro types (media 2.87 observation/8 senza filtro, 23/23 finestre;
fatti propri in vista 2.39 -> 2.91 col filtro).
run1-3   = gate ICH-89 (filtro types world/experience + include.entities=null)
master1-3 = CONTROLLO: gate di master (nessun filtro, observation in vista) sullo STESSO bank.
Popolamento/label/cancellazione: ich89_bench_bank.rb (populate|labels|delete <worktree_root>).
