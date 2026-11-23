#!/usr/bin/env python3
import hashlib,json,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[1]
bad=[]
for row in json.loads((root/'MANIFEST-SHA256.json').read_text()):
 p=root/row['path']
 if not p.is_file() or hashlib.sha256(p.read_bytes()).hexdigest()!=row['sha256']:bad.append(row['path'])
print('Integrità OK' if not bad else 'File mancanti o modificati: '+', '.join(bad))
sys.exit(bool(bad))
