"""Copia e redige i dataset etichettati del benchmark legacy in fixtures/ (ICH-185).

Uso: python -I fixtures/redact.py <Trinity>/hooks/hindsight <radice del repo>
     python -I fixtures/redact.py <Trinity>/hooks/hindsight <radice del repo> <cartella hs-golden>
Con il terzo argomento redige le registrazioni di HINDSIGHT_RECORD (ICH-186) in fixtures/hs-golden/
al posto dei dataset.
Redige solo le stringhe dentro il JSON, cosi' ogni riga resta JSON valido;
le righe senza cambiamenti restano byte per byte come l'originale.
I valori aziendali (ID, dominio, nomi di macchina) stanno in fixtures/redact.local.json,
ignorato da git: {"<sostituto>": ["<regex>", ...], ...}. Senza quel file lo script non parte.
"""
import json, re, shutil, sys
from pathlib import Path

LEGACY, REPO = Path(sys.argv[1]), Path(sys.argv[2])
sys.path.insert(0, str(LEGACY / "lib"))
from hindsight_secrets import SECRET_PATTERNS, OUTCOME_SECRET_PATTERNS  # noqa: E402

BENCH, OUT = LEGACY / "benchmark", REPO / "fixtures"
FILES = {
    "benchmark": ["gold_questions.json", "bench_corpus_embed_hard.json", "bench_corpus_rerank.json"],
    "jev2": ["dataset.jsonl", "windows.jsonl", "retain_labels.jsonl", "labels_merged.json", "LABELING.md", "REVISIONE.md"],
    "jev": ["windows.jsonl", "retain_labels.jsonl", "REVISIONE.md"],
    "ich84": ["retain_labels.jsonl", "dedup_selection.json", "README.txt"],
    "ich89": ["retain_labels.jsonl", "candidate_mix.json", "README.txt"],
    "ich149": ["content_compare.jsonl"],
}
KEEP_EMAILS = {"git@github.com", "noreply@anthropic.com"}  # sintassi SSH e indirizzo pubblico, non persone
PROVIDER = re.compile(r"\b(?:sk-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|gsk_[A-Za-z0-9]{20,}|pa-[A-Za-z0-9_-]{30,}|lin_api_[A-Za-z0-9]{20,})")
FAKE = re.compile(r"[^\s\"'`]*FAKE[^\s\"'`]*")
URL_CRED = re.compile(r"(://)[^/\s:@]+:[^/\s@]+@")
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
IPV4 = re.compile(r"\b(?!(?:127|0)\.)(?:\d{1,3}\.){3}\d{1,3}\b")  # anche i privati: restano solo 127.* e 0.*
LOCAL = Path(__file__).with_name("redact.local.json")
if not LOCAL.exists():
    sys.exit(f"manca {LOCAL}: senza i valori aziendali la redazione sarebbe incompleta")
# ID aziendale (anche troncato), dominio AD, workstation e file server del PC di lavoro, nell'ordine del file
WORK = [(re.compile("|".join(pats), re.I), repl) for repl, pats in json.loads(LOCAL.read_text(encoding="utf-8")).items()]
JSON_KEY = re.compile(r"""(["'](?:password|passwd|pwd|client[_-]?secret|api[_-]?key|access[_-]?token|auth[_-]?token)["']\s*:\s*["'])[^"']+(["'])""", re.I)


def redact_text(t: str) -> str:
    for p in SECRET_PATTERNS:
        t = p.sub("[REDACTED]", t)
    t = PROVIDER.sub("[REDACTED]", t)
    t = FAKE.sub("[REDACTED]", t)
    t = URL_CRED.sub(r"\1[REDACTED]@", t)
    t = JSON_KEY.sub(r"\1[REDACTED]\2", t)
    t = EMAIL.sub(lambda m: m.group(0) if m.group(0) in KEEP_EMAILS else "[EMAIL]", t)
    t = IPV4.sub("[IP]", t)
    for p, repl in WORK:
        t = p.sub(repl, t)
    return t


def redact(v):
    if isinstance(v, str):
        return redact_text(v)
    if isinstance(v, list):
        return [redact(x) for x in v]
    if isinstance(v, dict):
        return {redact_text(k): redact(x) for k, x in v.items()}
    return v


def strings(v):
    if isinstance(v, str):
        yield v
    elif isinstance(v, list):
        for x in v:
            yield from strings(x)
    elif isinstance(v, dict):
        for k, x in v.items():
            yield k
            yield from strings(x)


def parsed(path: Path) -> list:
    """Le stringhe del file come le legge un programma: dentro il JSON gli escape sono gia' risolti."""
    t = path.read_text(encoding="utf-8")
    if path.suffix == ".jsonl":
        return [s for ln in t.split("\n") if ln.strip() for s in strings(json.loads(ln))]
    return list(strings(json.loads(t))) if path.suffix == ".json" else [t]


def leftovers(t: str) -> list:
    hits = [m.group(0) for p in SECRET_PATTERNS for m in p.finditer(t)]
    hits += [m.group(0) for p in (PROVIDER, FAKE, URL_CRED, IPV4, *(w for w, _ in WORK)) for m in p.finditer(t)]
    return hits + [e for e in EMAIL.findall(t) if e not in KEEP_EMAILS]


def dump(orig: str, o, r) -> str:
    """Riscrive r con lo stile JSON che riproduce orig (gli originali ne usano due)."""
    for sep in ((", ", ": "), (",", ":")):
        if json.dumps(o, ensure_ascii=False, separators=sep) == orig:
            return json.dumps(r, ensure_ascii=False, separators=sep)
    raise ValueError("stile JSON non riconosciuto")


if len(sys.argv) > 3:
    # Record del recorder (<script>/<UTC>-<pid>.json, indent=1): un record senza redazioni resta identico.
    n = 0
    for src in sorted(Path(sys.argv[3]).glob("*/*.json")):
        dst = OUT / "hs-golden" / src.parent.name / src.name
        dst.parent.mkdir(parents=True, exist_ok=True)
        raw = src.read_text(encoding="utf-8")
        o = json.loads(raw); r = redact(o)
        dst.write_text(raw if r == o else json.dumps(r, ensure_ascii=False, indent=1), encoding="utf-8")
        bad = [h for t in strings(r) for h in leftovers(t)]
        assert not bad, (dst, bad[:5])
        n += r != o
        print(f"OK hs-golden/{src.parent.name}/{src.name} redatto={r != o}")
    print(f"PASS: {n} registrazioni redatte")
    sys.exit()

changed = 0
for d, names in FILES.items():
    src_dir = BENCH if d == "benchmark" else BENCH / "artifacts" / d
    (OUT / d).mkdir(parents=True, exist_ok=True)
    for n in names:
        src, dst = src_dir / n, OUT / d / n
        raw = src.read_text(encoding="utf-8", newline="")  # conserva CRLF: i file senza redazioni restano identici
        if n.endswith(".jsonl"):
            lines = []
            for ln in raw.split("\n"):
                body = ln.rstrip("\r")
                if not body:
                    lines.append(ln)
                    continue
                o = json.loads(body); r = redact(o)
                lines.append(ln if r == o else dump(body, o, r) + ln[len(body):])
                changed += r != o
            out = "\n".join(lines)
            ids = lambda t: [json.loads(x)["id"] for x in t.split("\n") if x.strip()]
            assert ids(out) == ids(raw), dst
        elif n.endswith(".json"):
            o = json.loads(raw); r = redact(o)
            out = raw if r == o else dump(raw.rstrip("\r\n"), o, r) + raw[len(raw.rstrip("\r\n")):]
            changed += r != o
        else:
            out = redact_text(raw)
            changed += out != raw
        dst.write_text(out, encoding="utf-8", newline="")
        texts = parsed(dst)
        bad = [h for t in texts for h in leftovers(t)]
        assert not bad, (dst, bad[:5])
        rest = sorted({m.group(0)[:30] for t in texts for p in OUTCOME_SECRET_PATTERNS for m in p.finditer(t)})
        print(f"OK {d}/{n} bytes={len(out.encode())} outcome_pattern_hits={rest}")
print(f"PASS: {changed} record o file redatti")
