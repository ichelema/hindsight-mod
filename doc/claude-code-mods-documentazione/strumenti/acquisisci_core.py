#!/usr/bin/env python3
"""Acquisizione opzionale pinned. Non installa e non esegue plugin."""
import argparse, hashlib, json, pathlib, subprocess, urllib.request
REVISION = '2301018b1f61073c501a8e7a4813ef48c239163b'
REPOSITORY = 'https://github.com/anthropics/claude-code.git'
p=argparse.ArgumentParser(description='Scarica sorgenti core pubblici soggetti ai Commercial Terms, senza eseguirli.')
p.add_argument('--dest',required=True,help='Nuova directory di destinazione')
p.add_argument('--confermo-termini',action='store_true',help='Conferma di aver letto la licenza repository')
a=p.parse_args()
if not a.confermo_termini:p.error('Leggere https://github.com/anthropics/claude-code/blob/'+REVISION+'/LICENSE.md e confermare i termini.')
dest=pathlib.Path(a.dest).resolve()
if dest.exists():p.error('La destinazione deve essere nuova; nessun file esistente viene sostituito.')
subprocess.run(['git','clone','--filter=blob:none','--no-checkout',REPOSITORY,str(dest)],check=True)
subprocess.run(['git','-C',str(dest),'sparse-checkout','set','mods'],check=True)
subprocess.run(['git','-C',str(dest),'checkout','--detach',REVISION],check=True)
actual=subprocess.check_output(['git','-C',str(dest),'rev-parse','HEAD'],text=True).strip()
if actual!=REVISION:raise RuntimeError('Commit non corrispondente')
records=[{'path':f.relative_to(dest).as_posix(),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()} for f in sorted((dest/'mods').rglob('*')) if f.is_file()]
(dest/'acquisizione.json').write_text(json.dumps({'commit':actual,'files':records},indent=2))
print('Acquisito commit '+actual+'. Nessuna mod installata o eseguita.')
