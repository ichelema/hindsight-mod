#!/usr/bin/env python3
"""Ricerca lessicale locale dei chunk italiani, senza dipendenze o rete."""
import argparse,json,pathlib,re
p=argparse.ArgumentParser();p.add_argument('query');p.add_argument('--limit',type=int,default=6);a=p.parse_args()
root=pathlib.Path(__file__).resolve().parents[1]
terms=set(re.findall(r'[\w.$-]+',a.query.lower()))
hits=[]
for line in (root/'rag/chunks.jsonl').read_text().splitlines():
 row=json.loads(line);words=set(re.findall(r'[\w.$-]+',row['text'].lower()));score=len(terms&words)
 if score:hits.append((score,row))
for score,row in sorted(hits,key=lambda x:(-x[0],x[1]['id']))[:a.limit]:
 print(json.dumps({'score':score,**row},ensure_ascii=False,indent=2))
