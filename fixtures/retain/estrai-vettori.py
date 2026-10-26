#!/usr/bin/env python
"""Estrae dal legacy congelato (copia del tag legacy-baseline, 2e58aaf) i vettori di
contratto della spec del retain (spec/retain/spec.md, ICH-193). Chi scrive la mod lavora
in clean room (ADR 0003): legge la spec e questi vettori, non il Python.

Uso, dalla radice del repo hindsight-mod:

  PYTHONUTF8=1 python -I fixtures/retain/estrai-vettori.py ~/.claude/tmp/ich194/legacy fixtures/retain

La copia del tag si fa con `git -C "$TRINITY_PLUGIN_DIR" archive legacy-baseline hooks/hindsight
| tar -x -C <cartella>`. Scrive <out>/vettori-legacy.json. Nessuna rete: urllib.request.urlopen
è sostituito da un finto che registra le richieste e risponde con quanto accodato. Gli
input sono sintetici (molti presi dai test del legacy), più le 200 finestre di
fixtures/jev2/windows.jsonl. Deterministico: latenze e timestamp non entrano nel file.

Il legacy lavora sulle voci del transcript (forma JSONL di Claude Code); i vettori della
finestra riportano le righe equivalenti di $.session.messages() (funzione riga), perché la
mod lavora sulle righe (spec del retain, §4).
"""

from __future__ import annotations

import argparse
import contextlib
import email.message
import hashlib
import importlib.util
import io
import json
import os
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TAG = "legacy-baseline (2e58aaf)"
BANK_URL = "http://127.0.0.1:9/v1/default/banks/"


# ---------------------------------------------------------------------------
# Ambiente isolato e finto di rete (come spike/ich-194/estrai-legacy.py)
# ---------------------------------------------------------------------------


def isola_ambiente(cache: str) -> None:
    for k in list(os.environ):
        if k.startswith("HS_") or k in ("CLAUDE_PROJECT_DIR", "HINDSIGHT_API_URL", "TRINITY_PLUGIN_DIR", "XDG_CACHE_HOME", "API_URL"):
            del os.environ[k]
    os.environ["OPENAI_API_KEY"] = "dummy"
    os.environ["TYPESAFE_API_KEY"] = "dummy"
    os.environ["HS_CFG_BANK"] = '{"api_base":"http://127.0.0.1:9/v1/default"}'
    os.environ["XDG_CACHE_HOME"] = cache


class _Risposta(io.BytesIO):
    def __init__(self, data: bytes, status: int = 200):
        super().__init__(data)
        self.status = status

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class Rete:
    """Registra ogni richiesta e risponde con quanto accodato per (host, percorso) o per
    host (FIFO). Una richiesta senza risposta accodata è un errore."""

    def __init__(self) -> None:
        self.richieste: list[dict] = []
        self.code: dict[str, list] = {}

    def prepara(self, chiave: str, *risposte) -> None:
        self.code.setdefault(chiave, []).extend(risposte)

    def svuota(self) -> list[dict]:
        out, self.richieste = self.richieste, []
        self.code = {}
        return out

    def __call__(self, req, timeout=None):
        url = urllib.parse.urlsplit(req.full_url)
        self.richieste.append(registra(req, timeout))
        for chiave in (f"{req.get_method()} {url.path}", url.path, url.hostname):
            coda = self.code.get(chiave)
            if coda:
                risposta = coda.pop(0)
                break
        else:
            raise RuntimeError(f"richiesta inattesa: {req.get_method()} {req.full_url}")
        if isinstance(risposta, Exception):
            raise risposta
        if not isinstance(risposta, bytes):
            risposta = json.dumps(risposta).encode("utf-8")
        return _Risposta(risposta)


def registra(req, timeout) -> dict:
    headers = {}
    for nome, valore in req.header_items():
        if nome.lower() == "authorization":
            valore = "Bearer <" + ("TYPESAFE_API_KEY" if "typesafe" in req.full_url else "OPENAI_API_KEY") + ">"
        headers[nome] = valore
    voce = {"method": req.get_method(), "url": req.full_url, "timeout_s": timeout, "headers": headers}
    if req.data is not None:
        corpo = json.loads(req.data.decode("utf-8"))
        if isinstance(corpo, dict):
            for item in corpo.get("items") or []:
                if isinstance(item, dict) and "timestamp" in item:
                    item["timestamp"] = "<ignorato: ISO 8601 UTC di adesso>"
        voce["body"] = corpo
    return voce


def chat(contenuto) -> dict:
    if not isinstance(contenuto, str):
        contenuto = json.dumps(contenuto, ensure_ascii=False)
    return {"choices": [{"message": {"content": contenuto}}]}


def jev(probabilita: dict) -> dict:
    return {"answers": {k: {"noul": p} for k, p in probabilita.items()}}


def http_500(url: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(url, 500, "Internal Server Error", email.message.Message(), io.BytesIO(b""))


def carica(nome: str, percorso: Path):
    spec = importlib.util.spec_from_file_location(nome, percorso)
    modulo = importlib.util.module_from_spec(spec)
    sys.modules[nome] = modulo
    spec.loader.exec_module(modulo)
    return modulo


def sha(testo: str) -> str:
    return hashlib.sha256(testo.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------------------
# Voci del transcript (JSONL) e righe di $.session.messages()
# ---------------------------------------------------------------------------


def u(testo: str) -> dict:
    return {"type": "user", "message": {"role": "user", "content": testo}}


def u_blocchi(testo: str) -> dict:
    return {"type": "user", "message": {"role": "user", "content": [{"type": "text", "text": testo}]}}


def a(testo: str) -> dict:
    return {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "text", "text": testo}]}}


def pensiero() -> dict:
    return {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "thinking", "thinking": ""}]}}


def tool(tid: str, nome: str, inp: dict) -> dict:
    return {"type": "assistant", "message": {"role": "assistant", "content": [{"type": "tool_use", "id": tid, "name": nome, "input": inp}]}}


def bash(tid: str, comando: str) -> dict:
    return tool(tid, "Bash", {"command": comando})


def ris(tid: str, testo: str, errore: bool = False) -> dict:
    return {"type": "user", "message": {"role": "user", "content": [{"type": "tool_result", "tool_use_id": tid, "content": testo, "is_error": errore}]}}


def riga(voce: dict) -> dict:
    """Riga di $.session.messages() per una voce user/assistant del JSONL, nella forma
    minima che usa il core (spike del 2026-10-25, Claude Code 2.1.310)."""
    msg = voce["message"]
    contenuto = msg.get("content")
    out: dict = {"role": msg.get("role") or voce.get("type"), "text": "", "toolUses": []}
    if isinstance(contenuto, str):
        out["text"] = contenuto
    elif isinstance(contenuto, list):
        out["text"] = "\n".join(b.get("text") or "" for b in contenuto if b.get("type") == "text")
        for b in contenuto:
            if b.get("type") == "tool_use":
                out["toolUses"].append({"tool_use_id": b.get("id"), "tool": b.get("name"), "input": b.get("input")})
            elif b.get("type") == "tool_result":
                assert isinstance(b.get("content"), str), "nei vettori il contenuto di un tool_result è una stringa"
                out.setdefault("toolResults", []).append({"tool_use_id": b.get("tool_use_id"), "text": b["content"], "isError": bool(b.get("is_error"))})
    return out


# ---------------------------------------------------------------------------
# Estrazione
# ---------------------------------------------------------------------------

BLOCCO_RECALL = (
    "## Hindsight persistent memory (advisory, source: fresh)\n\n- (world) La unit litellm è disabled\n\n"
    "Use as consultative context. Verify mutable facts against the repo."
)

RISPOSTA_RETAIN = {
    "durable_claims": ["Dopo un riavvio della VPS la unit litellm va riaccesa a mano"],
    "covered_by": [],
    "contradicted": [],
    "contradiction_reason": "",
    "action": "retain",
    "reason": "environment_constraint",
    "preview": "La unit litellm è disabled: dopo un riavvio della VPS va riaccesa a mano",
    "context": "ambiente della VPS infomaniak del progetto hindsight-mod",
}

JEV_SOPRA = {
    "core": 0.8, "durable_decision": 0.4, "root_cause_or_workaround": 0.9, "environment_constraint": 0.3,
    "convention_or_preference": 0.2, "discarded_approach": 0.2, "ephemeral": 0.1, "repo_recoverable": 0.1,
    "open_question": 0.1, "unverified": 0.2,
}
JEV_SOTTO = {**JEV_SOPRA, "root_cause_or_workaround": 0.5, "environment_constraint": 0.1, "ephemeral": 0.3, "repo_recoverable": 0.2}
JEV_SOGLIA = {**{k: 0.0 for k in JEV_SOPRA}, "root_cause_or_workaround": 0.49}
JEV_APPENA_SOTTO = {**{k: 0.0 for k in JEV_SOPRA}, "root_cause_or_workaround": 0.4899}

FINESTRA_BREVE = (
    "## Conversation (recent turns)\n[user] Perché LiteLLM non risponde dopo il riavvio?\n\n"
    "[assistant] La unit `litellm` è `disabled`: dopo un riavvio va riaccesa con `systemctl --user start litellm`.\n"
)


def estrai(legacy: Path, out: Path) -> None:
    repo = Path(__file__).resolve().parents[2]
    hooks = legacy / "hooks" / "hindsight"
    sys.path.insert(0, str(hooks / "lib"))
    rete = Rete()
    urllib.request.urlopen = rete

    C = carica("hindsight_config", hooks / "lib" / "hindsight_config.py")
    G = carica("hindsight_retain_gate", hooks / "lib" / "hindsight_retain_gate.py")
    W = carica("hindsight_retain_worker", hooks / "hindsight-retain-worker.py")
    S = sys.modules.get("hindsight_secrets") or carica("hindsight_secrets", hooks / "lib" / "hindsight_secrets.py")

    def redatto(testo: str) -> str:
        """redact della fondamenta (§11) per i casi dei vettori: S2-S5 diventano [REDACTED]. Il blocco PEM (S1) qui non c'è."""
        assert not S.SECRET_PATTERNS[0].search(testo), "S1 non gestito nei vettori"
        for p in S.SECRET_PATTERNS[1:]:
            testo = p.sub("[REDACTED]", testo)
        return testo

    cfg = C.load_config()
    assert cfg["bank"]["api_base"] == "http://127.0.0.1:9/v1/default"
    max_chars = C.window_max_chars(cfg.get("retain_window_max_chars"))
    cfg_mod = {**cfg, "retain_jev_threshold": 0.49}  # ADR 0015
    base_finestra = {"retain_every_n_turns": 3, "retain_overlap_turns": 1, "retain_window_max_chars": 10000, "retain_tool_calls": False, "retain_max_files": 15, "retain_max_cmds": 10}

    # ---- finestra -------------------------------------------------------------
    def finestra(voci: list[dict], **conf) -> dict:
        c = {**base_finestra, **conf}
        vecchio = dict(W.CFG)
        W.CFG.update(c)
        try:
            coda = W.drop_unanswered_tail(voci)
            if not coda:
                return {"skip": "no_transcript"}
            if W.turn_incomplete(voci):
                return {"skip": "turn_incomplete"}
            turni = max(1, int(c["retain_every_n_turns"])) + int(c["retain_overlap_turns"])
            s = W.summarize_window(coda, turni)
            content = W.build_content_chunk({}, s)
        finally:
            W.CFG.clear()
            W.CFG.update(vecchio)
        esito = {
            "skip": None if content else "no_content",
            "turns": [list(t) for t in s["turns"]],
            "outcomes": s["outcomes"],
            "files_modified": s["files_modified"],
            "bash_cmds": s["bash_cmds"],
            "content": content,
        }
        if content:
            esito["punti_di_codice"] = len(content)
            esito["unita_utf16"] = len(content.encode("utf-16-le")) // 2
            assert len(content) <= c["retain_window_max_chars"], "budget superato"
        return esito

    casi_finestra = []

    def caso(nome: str, nota: str, voci: list[dict], **conf):
        casi_finestra.append({
            "nome": nome,
            "nota": nota,
            "config": {**base_finestra, **conf},
            "righe": [riga(v) for v in voci],
            "esito": finestra(voci, **conf),
        })

    caso("due_turni", "dialogo semplice dentro il budget", [u("prima domanda"), a("prima risposta"), u("seconda domanda"), a("seconda risposta")])
    caso(
        "sei_turni_finestra_4",
        "6 turni umani: con retain_every_n_turns 3 e overlap 1 restano gli ultimi 4",
        [x for i in range(1, 7) for x in (u(f"domanda {i}"), a(f"risposta {i}"))],
    )
    caso(
        "pseudo_turni",
        "tool_result, promemoria e comandi (testo che comincia con «<») non sono turni umani; il corpo di una skill e il «Caveat» sì, perché non cominciano con «<»",
        [
            u("domanda vera 1"), a("risposta 1"),
            u("domanda vera 2"), pensiero(), bash("t1", "ls"), ris("t1", "a.txt"),
            u("<system-reminder>nota</system-reminder>"), u("<command-name>/model</command-name>"),
            a("risposta 2 dopo i tool"),
            u("Base directory for this skill: /x/skills/chezmoi\n\n# chezmoi"),
            a("risposta 3"),
            u("Caveat: The messages below were generated by the user while running local commands."),
            u("domanda vera 4"), a("risposta 4"),
        ],
    )
    caso(
        "pseudo_turni_finestra_2",
        "con retain_every_n_turns 1 e overlap 1 la finestra conta 2 turni umani",
        [u("domanda vera 1"), a("risposta 1"), ris("t9", "out"), u("<system-reminder>x</system-reminder>"), u("domanda vera 2"), a("risposta 2"), u("domanda vera 3"), a("risposta 3")],
        retain_every_n_turns=1,
    )
    caso(
        "blocco_memoria",
        "strip_memory_block: il blocco del recall e <hindsight_memories> spariscono dal testo; un messaggio fatto solo del blocco non è un turno",
        [
            u("domanda 1"), a("risposta 1"),
            u(BLOCCO_RECALL + "\n\nCome riaccendo LiteLLM?"),
            a("Così: `systemctl --user start litellm`. <hindsight_memories>\nmemoria citata\n</hindsight_memories> Fatto."),
            u(BLOCCO_RECALL),
            a("risposta 3"),
        ],
    )
    caso(
        "spazi_ai_bordi",
        "strip come Python: U+0085, U+001C e U+00A0 tolti, U+FEFF tenuto, U+200B tenuto",
        [u("\u0085\u001c domanda con spazi \n"), a("﻿risposta con BOM​  ")],
    )
    caso(
        "esiti_comandi",
        "sezione «## Command outcomes» in testa: comando fallito, righe di test, lettura di sola lettura, grep senza risultati, rifiuto dell'utente",
        [
            u("lancia i test e avvia il server"),
            bash("t1", "python test_x.py"), ris("t1", "....\nRan 4 tests in 0.1s\nOK\n[run] PASS: 4 righe"),
            bash("t2", "systemctl --user start hindsight"), ris("t2", "Exit code 1\navvio...\nOSError: porta 8888 occupata", True),
            bash("t3", "cat lib/run.sh"), ris("t3", 'echo "[run] PASS: 3 passed"'),
            bash("t4", "grep -rn PASS lib/"), ris("t4", "Exit code 1", True),
            bash("t5", "rm -rf build"), ris("t5", "The user doesn't want to proceed with this tool use.", True),
            a("Test verdi, il server non parte: la porta 8888 è occupata."),
        ],
    )
    voci_tetto = [u("lancia molti test")]
    for i in range(40):
        voci_tetto += [bash(f"t{i}", f"pytest suite_{i}"), ris(f"t{i}", f"FAILED test_{i} " + "x" * 200)]
    voci_tetto.append(a("Molti fallimenti."))
    caso("esiti_tetto_2000", "esiti oltre 2000 caratteri: restano i più recenti", voci_tetto)
    voci_tool = [u("sistema i moduli")]
    for i, (nome, inp) in enumerate([
        ("Edit", {"file_path": "/repo/src/a.py"}),
        ("Write", {"file_path": "/repo/src/b.py"}),
        ("MultiEdit", {"file_path": "/repo/src/a.py"}),
        ("Edit", {"file_path": "/repo/src/c.py"}),
        ("Read", {"file_path": "/repo/src/d.py"}),
        ("Bash", {"command": "git status --short"}),
        ("Bash", {"command": "ls -la && git log"}),
        ("Bash", {"command": "mise run test\nsecondo comando"}),
        ("Bash", {"command": "git status --short"}),
        ("Bash", {"command": "make all"}),
        ("Bash", {"command": "curl -s http://x/api"}),
    ]):
        voci_tool.append(tool(f"e{i}", nome, inp))
    voci_tool.append(a("Fatto."))
    caso(
        "tool_calls_true",
        "retain_tool_calls true: «## Files modified» e «## Notable commands» in coda, senza doppioni, con i tetti retain_max_files 2 e retain_max_cmds 2",
        voci_tool,
        retain_tool_calls=True, retain_max_files=2, retain_max_cmds=2,
    )
    caso(
        "solo_file",
        "nessun turno di dialogo ma un file modificato: il contenuto esiste",
        [tool("e1", "Edit", {"file_path": "/repo/x.py"}), a("")],
        retain_tool_calls=True,
    )
    caso("nessun_contenuto", "nessun testo umano né file: no_content", [ris("t1", "out"), pensiero(), a("")])
    caso("huge_turn_head_tail", "un turno enorme con limite 2000: inizio e fine con il marcatore «\\n[…]\\n»", [u("ULTIMA domanda"), a("INIZIO " + "x" * 9000 + " FINE")], retain_window_max_chars=2000)
    caso(
        "storia_contigua",
        "al primo turno che non entra cadono lui e i più vecchi",
        [u("A0 " + "a" * 100), a("A1 " + "a" * 100), u("A2 " + "b" * 6000), a("A3 " + "c" * 6000), u("A4 " + "d" * 100), a("A5 " + "e" * 100)],
    )
    caso(
        "ultimo_user_molti_assistant",
        "il prompt dell'utente resta anche con molti messaggi assistant dopo",
        [u("PROMPT_UTENTE_ORIGINALE")] + [a(f"passo {i} " + "a" * 1500) for i in range(8)] + [a("INTERMEDIO " + "b" * 6000), a("CONCLUSIONE finale")],
    )
    voci_sezioni = [u("VECCHIO " + "v" * 900), a("vecchia " + "w" * 900)]
    for i in range(12):
        voci_sezioni += [
            {"type": "assistant", "message": {"role": "assistant", "content": [
                {"type": "tool_use", "id": f"e{i}", "name": "Edit", "input": {"file_path": f"/repo/src/module_{i}/" + "f" * 60 + ".py"}},
                {"type": "tool_use", "id": f"t{i}", "name": "Bash", "input": {"command": f"python -m pytest suite_{i} " + "x" * 100}},
            ]}},
            ris(f"t{i}", f"FAILED test_{i} " + "y" * 250),
        ]
    voci_sezioni += [u("ULTIMA_DOMANDA " + "u" * 900), a("ULTIMA_RISPOSTA " + "r" * 900)]
    for limite in (800, 1500, 3000):
        caso(
            f"sezioni_e_budget_{limite}",
            f"sezioni accessorie piene e limite {limite}: prima cadono file e comandi, poi gli esiti; i due turni protetti restano",
            voci_sezioni,
            retain_tool_calls=True, retain_window_max_chars=limite,
        )
    caso(
        "unicode_astrali",
        "emoji fuori dal BMP: il budget e i tagli contano i code point, non le unità UTF-16",
        [u("domanda 🙂" * 30), a("🚀" * 1500 + " FINE")],
        retain_window_max_chars=1000,
    )
    caso("turno_incompleto_tool_use", "l'ultima voce assistant è una chiamata a tool: turn_incomplete", [u("domanda 1"), a("risposta 1"), u("domanda 2"), bash("t1", "make")])
    caso(
        "turno_interrotto",
        "dopo l'ultima voce assistant un testo che comincia con «[Request interrupted by user»: turn_incomplete",
        [u("domanda 1"), a("risposta 1"), u("domanda 2"), a("parziale"), u_blocchi("[Request interrupted by user]")],
    )
    caso(
        "coda_senza_risposta",
        "le voci user dopo l'ultima voce assistant non entrano (drop_unanswered_tail)",
        [u("domanda 1"), a("risposta 1"), u("prompt nuovo non ancora risposto")],
    )
    caso("senza_assistant", "nessuna voce assistant: no_transcript", [u("domanda sola")])
    caso(
        "assistant_testo_e_tool_stessa_voce",
        "una voce assistant con testo e chiamata Bash insieme: il testo è un turno, il comando conta per gli esiti",
        [u("prova"), {"type": "assistant", "message": {"role": "assistant", "content": [
            {"type": "text", "text": "Lancio i test."},
            {"type": "tool_use", "id": "t1", "name": "Bash", "input": {"command": "pytest -q"}},
        ]}}, ris("t1", "1 failed, 2 passed"), a("Uno rosso.")],
    )
    caso(
        "comando_con_segreto",
        "un comando con un segreto diventa il segnaposto; la riga di output con un segreto si scarta",
        [u("prova"), bash("t1", 'curl -H "Authorization: Bearer abcd1234efgh5678" https://x/api'), ris("t1", "Exit code 22\napi_key=sk-abcdefghijklmnop1234\nrichiesta fallita", True), a("Fallito.")],
    )
    caso(
        "lista_troncata",
        "la lista comincia a metà di un turno, come quando gli ultimi turni superano le 4096 righe di $.session.messages(): con meno di K turni umani la finestra parte dalla prima riga, anche se è una chiamata a tool o un suo risultato",
        [bash("t1", "pytest -q"), ris("t1", "3 passed"), a("Test verdi: chiudo il turno."), u("domanda 2"), a("risposta 2"), u("domanda 3"), a("risposta 3")],
    )
    percorso_segreto = "/repo/tmp/ghp_" + "a" * 36 + ".txt"
    comando_segreto = 'curl -H "Authorization: Bearer abcd1234efgh5678" https://x/api'

    def voci_segreti(percorso: str, comando: str) -> list[dict]:
        return [u("sistema i file"), tool("e1", "Edit", {"file_path": percorso}), ris("e1", "ok"), bash("t1", comando), ris("t1", '{"ok": true}'), a("Fatto.")]

    caso(
        "tool_calls_con_segreti",
        "retain_tool_calls true con un token nel percorso e un header Authorization nel comando notevole: il legacy li manda in chiaro; esito_mod = la mod li passa da redact (ADR 0013, decisione dell'utente del 2026-10-26)",
        voci_segreti(percorso_segreto, comando_segreto),
        retain_tool_calls=True,
    )
    # Qui i controlli dei comandi notevoli danno lo stesso esito prima e dopo redact e il comando non ha esiti:
    # l'esito della mod è quello del legacy sugli input già redatti.
    casi_finestra[-1]["esito_mod"] = finestra(voci_segreti(redatto(percorso_segreto), redatto(comando_segreto)), retain_tool_calls=True)
    assert casi_finestra[-1]["esito_mod"]["bash_cmds"] == ['curl -H "[REDACTED] https://x/api'], casi_finestra[-1]["esito_mod"]["bash_cmds"]
    assert casi_finestra[-1]["esito_mod"]["files_modified"] == ["/repo/tmp/[REDACTED].txt"]

    # ---- nomi dei comandi ----------------------------------------------------
    comandi_nomi = [
        "cd lib && grep -rn PASS .", "git -C lib --no-pager diff master", "git -c core.pager=cat show HEAD", "git", "gh pr view 100",
        "gh", "xargs -n 1 cat", "find . | xargs -0 grep -n x", "xargs", "/usr/bin/grep x", "FOO=1 grep x", "pytest 2>&1 | tail -3",
        "echo a;echo b", "(cd x && rg y)", "a || b & c", 'grep "unclosed', "grep 'a b' c # commento\npytest -q", "cd lib\npytest -q",
        "cat a\\ b.txt", 'echo "x\\"y" | sed s/a/b/', "make |& tee log", "ls >> out.txt", "echo $(pwd)", "cmd1 ;; cmd2", "",
        "   ", "a#b c", "grep x <in.txt", "rg 'PASS|FAIL' .", "echo '|' grep x", "git -C",
    ]
    nomi = [{"cmd": c, "nomi": W._command_names(c)} for c in comandi_nomi]

    # ---- esiti dei comandi -----------------------------------------------------
    x80 = "cd /repo/Trinity && " + "x" * 300
    fa, fb, fc = (f"FAILED tests/test_{n}.py::t - AssertionError: " + "x" * 90 for n in "abc")
    failed4 = "\n".join(f"FAILED tests/test_mod.py::test_case_{i} - AssertionError: " + "x" * 80 for i in range(4))
    casi_esiti = [
        ("git status --short", " M README.md", False),
        ("systemctl --user start hindsight", "Exit code 1\navvio...\nOSError: porta 8888 occupata", True),
        ("rm -rf build", "The user doesn't want to proceed with this tool use.", True),
        ("python test_x.py", "....\nRan 4 tests in 0.1s\nOK\n[run] PASS: 4 righe", False),
        ("grep -rn gate lib/", "lib/gate.py: fail-closed validation (any error means skip)\nlib/gate.py: password reset", False),
        ("grep -rn PASS lib/", 'lib/run.sh:12: echo "[run] PASS: $n righe"\nlib/run.sh:14: echo "FAIL: 3 passed"', False),
        ("cat lib/run.sh", 'lib/run.sh:12: echo "[run] PASS: $n righe"', False),
        ("cd lib && grep -n 'FAIL|PASS' run.sh | head -5", "run.sh:3: echo PASS", False),
        ("rg PASS\nsed -n 1,20p lib/run.sh", "FAIL: 3 passed", False),
        ("pytest -q | tail -3", "FAILED test_x - boom\n3 passed", False),
        ("FOO=1 grep -rn PASS lib/", "FAILED test_x - boom\n3 passed", False),
        ('grep "unclosed', "FAILED test_x - boom\n3 passed", False),
        ("cd lib\npytest -q", "3 passed in 0.2s", False),
        ("cd lib\ngrep -rn PASS .", "run.sh:3: echo PASS", False),
        ("cd lib # commento\npytest -q", "3 passed in 0.2s", False),
        ('git -C "/x" diff master', '+    print("PASS")\n-    # FAIL path', False),
        ("git -C lib commit -m x", "FAILED test_x - boom", False),
        ("grep -rn PASS nodir/", "Exit code 2\ngrep: nodir/: No such file or directory", True),
        ("grep -rn PASS lib/", "Exit code 2", True),
        ("git status --short | grep -i fail", "Exit code 1", True),
        ("find . -name '*.py' | xargs grep -n PASS", "Exit code 1", True),
        ("pytest", "Exit code 1", True),
        ("grep -rn PASS lib/", "Exit code 1\ngrep: lib/x: Permission denied", True),
        ('echo "PASS"', "PASS", False),
        ("gh pr view 100", "## Test\n- 3 passing\n- FAIL path covered", False),
        ("rg -l FAIL | xargs -n 1 grep -n FAIL", "FAIL: 1 failed", False),
        ("gh pr checks 100", "FAILED test_x - boom", False),
        ("pytest && echo PASS", "FAILED test_x - boom", False),
        ("npx tsc --noEmit || true", "src/a.ts(3,1): error TS2304: Cannot find name 'x'.\n\nFound 3 errors in 2 files.", False),
        ("pytest -q 2>&1 | tail -20", "=== 2 errors in 0.52s ===", False),
        ("npx mocha", "  3 passing (20ms)\n  1 failing\n\n  1) suite boom:\n     Error: x", False),
        ("go test ./...", "ok  \tgithub.com/x/pkg\t0.312s\nok  \tgithub.com/x/other\t(cached)", False),
        ("go test ./pkg", "--- FAIL: TestX (0.00s)\nFAIL\tgithub.com/x/pkg\t0.3s", False),
        ("make all", "[Request interrupted by user for tool use]", True),
        ("make all", "building...\nlinking\n<error>Command was aborted before completion</error>", True),
        ("make all", "building...\n<error>Command was aborted before completion</error>\nNote: a file read earlier has changed", True),
        ("make all", "Exit code 2\nbuilding...\nmake: *** Error 2", True),
        (x80, "Exit code 1\nAssertionError: 1 != 0", True),
        ("env | grep KEY", "Exit code 1\napi_key=sk-abcdefghijklmnop1234\nnessuna chiave valida", True),
        ("pytest", f"Exit code 1\n{failed4}\nE   RuntimeError: connessione rifiutata", True),
        ("make", "Exit code 2\n" + "FAILED " + "y" * 200 + "\nE " + "z" * 500, True),
        ("pytest", f"Exit code 1\n{fa}\n{fb}\n{fc}\n{fa}", True),
        ("pytest || true", "FAILED " + "y" * 293 + "\n5 failed, 2 passed in 3.0s", False),
        ('curl -H "Authorization: Bearer abcd1234efgh5678" https://x/api', "Exit code 22\nrichiesta fallita", True),
        ("OPENAI_API_KEY=sk-proj-abcdefghijklmnop1234567890 python run.py", "Exit code 22\nrichiesta fallita", True),
        ("printenv", "Exit code 1\nGITHUB_TOKEN=abcdefghijklmnop12345\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7\nfine", True),
        ("python t.py", "Exit code 1\nTraceback\nKeyError: 'retain_window_max_chars'", True),
        ("git rev-parse HEAD", "Exit code 1\n95afd7d646e692eb0167ee55220f6fb9455ebc12", True),
        ("pytest", "Exit code 1\nSyntaxError: unexpected token: SomeVeryLongIdentifierName", True),
        ("printenv", "Exit code 1\nCOSMOS_PRIMARY_KEY=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789==", True),
        ("run REDIS_CACHE_KEY=AbCdEfGhIjKlMnOpQrStUvWxYz0123456789==", "Exit code 1\nboom", True),
        ("deploy", "Exit code 1\npostgres://admin:S3cret@db:5432/app", True),
        ("git push", "Exit code 1\nhttps://github.com/org/repo", True),
        ("git push", "Exit code 1\ndocker login --password-stdin registry", True),
        ("pytest", "Exit code 1\nAssertionError: atteso «città» ma è «citta» 🙂 " + "è" * 300, True),
        ("pytest", "", True),
        ("pytest", "   \n\n  ", True),
        ("pytest", "Exit code 1", False),
        ("pytest x", "3 passed", False),
        ("cmd\r\nsecondo", "3 passed", False),
    ]
    esiti = []
    for cmd, risultato, errore in casi_esiti:
        esiti.append({"cmd": cmd, "risultato": risultato, "is_error": errore, "nomi": W._command_names(cmd), "esito": W.command_outcome(cmd, risultato, errore)})

    # ---- query dei candidati ----------------------------------------------------
    lungo_u = "U" * 1200 + "fine-user"
    lungo_a = "inizio-assistant" + "A" * 1200
    casi_query = [
        ("diversi", [("user", "prima domanda"), ("assistant", "x"), ("user", "seconda"), ("assistant", "conclusione")]),
        ("uguali", [("user", "stesso testo"), ("assistant", "stesso testo")]),
        ("solo_user", [("user", "solo domanda")]),
        ("solo_assistant", [("assistant", "solo risposta")]),
        ("nessuno", []),
        ("lunghi_entrambi", [("user", lungo_u), ("assistant", lungo_a)]),
        ("user_corto_assistant_lungo", [("user", "corto"), ("assistant", lungo_a + "B" * 2000)]),
        ("user_lungo_assistant_corto", [("user", lungo_u + "C" * 2000), ("assistant", "corto")]),
        ("spazi", [("user", "  domanda  "), ("assistant", "\trisposta\n")]),
    ]
    query = [{"nome": n, "turns": [list(t) for t in t_], "query": G.dedup_query({"turns": t_})} for n, t_ in casi_query]

    # ---- candidati: recall sui bank e completamento per documento --------------
    def mem(i: str, testo: str, doc: str | None = None) -> dict:
        r = {"id": i, "text": testo, "type": "world"}
        if doc:
            r["document_id"] = doc
        return r

    class Orologio:
        def __init__(self, passo: float):
            self.t, self.passo = 1000.0, passo

        def __call__(self):
            self.t += self.passo
            return self.t

    def candidati(nome: str, nota: str, banks: list[str], risposte: list, query_testo: str = "Come riaccendo LiteLLM?", passo: float = 0.0, timeout: float = 20.0):
        for chiave, valore in risposte:
            rete.prepara(chiave, valore)
        originale = G.complete_documents
        orologio = Orologio(passo)
        G.complete_documents = lambda ranked, t, max_total=40, fetch=None, clock=None: originale(ranked, t, max_total, fetch, orologio)
        try:
            lista = G.fetch_duplicate_candidates([BANK_URL + b for b in banks], query_testo, timeout)
        finally:
            G.complete_documents = originale
        richieste = rete.svuota()
        return {
            "nome": nome,
            "nota": nota,
            "bank": banks,
            "query": query_testo,
            "timeout_s": timeout,
            "orologio_passo_s": passo,
            "risposte_finte": [{"a": k, "risposta": v if not isinstance(v, Exception) else "HTTP 500"} for k, v in risposte],
            "richieste": richieste,
            "candidati": [{"id": c.get("id"), "text": c.get("text"), "document_id": c.get("document_id"), "bank": c.get("_bank_url", "").rsplit("/", 1)[-1]} for c in lista],
        }

    rec_a = "/v1/default/banks/progetto/memories/recall"
    rec_b = "/v1/default/banks/trinity-project/memories/recall"
    lista_a = "/v1/default/banks/progetto/memories/list"
    casi_candidati = [
        candidati(
            "due_bank_doppioni_e_tetto_8",
            "bank in serie nell'ordine; doppioni per testo normalizzato; al massimo 8 candidati; senza document_id nessuna GET",
            ["progetto", "trinity-project"],
            [
                (rec_a, {"results": [mem("a1", "Fatto UNO"), mem("a2", "fatto  uno"), mem("a3", "Fatto due"), mem("a4", ""), mem("a5", "Fatto tre"), mem("a6", "Fatto quattro")]}),
                (rec_b, {"results": [mem("b1", "fatto due"), mem("b2", "Fatto cinque"), mem("b3", "Fatto sei"), mem("b4", "Fatto sette"), mem("b5", "Fatto otto"), mem("b6", "Fatto nove")]}),
            ],
        ),
        candidati(
            "tetto_8_nel_primo_bank",
            "8 candidati già dal primo bank: il secondo bank non si interroga",
            ["progetto", "trinity-project"],
            [(rec_a, {"results": [mem(f"a{i}", f"Fatto {i}") for i in range(10)]})],
        ),
        candidati(
            "bank_giu",
            "un bank con errore dà una lista vuota; l'altro conta",
            ["progetto", "trinity-project"],
            [(rec_a, http_500("x")), (rec_b, {"results": [mem("b1", "Fatto uno")]})],
        ),
        candidati(
            "completamento_documenti",
            "ogni documento citato si completa con GET /memories/list; i fatti del documento restano contigui; doppioni per id e testo esclusi; un candidato senza document_id resta al suo posto",
            ["progetto"],
            [
                (rec_a, {"results": [mem("a1", "Fatto D1-a", "doc1"), mem("x1", "Fatto senza documento"), mem("a2", "Fatto D2-a", "doc2"), mem("a3", "Fatto D1-b", "doc1")]}),
                (lista_a, {"items": [mem("a1", "Fatto D1-a"), mem("a9", "Fatto D1-c"), mem("a8", "fatto d1-B"), mem("a7", "Fatto D1-d")], "total": 4}),
                (lista_a, {"items": [mem("a2", "Fatto D2-a"), mem("a6", "Fatto D2-b")], "total": 2}),
            ],
        ),
        candidati(
            "documento_parziale",
            "GET fallita, più di 20 fatti o total oltre gli item: il documento resta com'era nel top-k",
            ["progetto"],
            [
                (rec_a, {"results": [mem("a1", "Fatto D1", "doc1"), mem("a2", "Fatto D2", "doc2"), mem("a3", "Fatto D3", "doc3")]}),
                (lista_a, http_500("x")),
                (lista_a, {"items": [mem(f"d2-{i}", f"Fatto D2 n{i}") for i in range(21)], "total": 21}),
                (lista_a, {"items": [mem("d3-1", "Fatto D3 n1")], "total": 5}),
            ],
        ),
        candidati(
            "tetto_totale_40",
            "il completamento si ferma a 40 candidati in tutto; un documento che non entra resta parziale e non consuma il controllo dei doppioni",
            ["progetto"],
            [
                (rec_a, {"results": [mem("a1", "Fatto D1", "doc1"), mem("a2", "Fatto D2", "doc2"), mem("a3", "Fatto D3", "doc3")]}),
                (lista_a, {"items": [mem(f"d1-{i}", f"Fatto D1 n{i}") for i in range(20)], "total": 20}),
                (lista_a, {"items": [mem(f"d2-{i}", f"Fatto D2 n{i}") for i in range(20)], "total": 20}),
                (lista_a, {"items": [mem(f"d3-{i}", f"Fatto D3 n{i}") for i in range(17)], "total": 17}),
            ],
        ),
        candidati(
            "scadenza_condivisa",
            "le GET condividono la scadenza del timeout del gate (20 s): ogni GET ha timeout min(rimanente, 5 s); a scadenza raggiunta nessuna GET. Orologio finto: +4 s a ogni lettura",
            ["progetto"],
            [
                (rec_a, {"results": [mem(f"a{i}", f"Fatto D{i}", f"doc{i}") for i in range(1, 6)]}),
                *[(lista_a, {"items": [], "total": 0}) for _ in range(4)],
            ],
            passo=4.0, timeout=20.0,
        ),
        candidati("query_vuota", "query vuota: nessuna richiesta, nessun candidato", ["progetto"], [], query_testo=""),
        candidati(
            "fatto_senza_text",
            "un fatto di /memories/list senza text (campo facoltativo nei tipi di Hindsight) vale come testo vuoto e non entra; gli altri fatti del documento sì",
            ["progetto"],
            [
                (rec_a, {"results": [mem("a1", "Fatto D1-a", "doc1")]}),
                (lista_a, {"items": [{"id": "a9", "type": "world"}, mem("a8", "Fatto D1-b")], "total": 2}),
            ],
        ),
    ]

    # ---- gate: messaggio user con i candidati -----------------------------------
    gate_input_casi = [
        {"nome": "senza_candidati", "finestra": FINESTRA_BREVE, "candidati": [], "messaggio_user": G.gate_input(FINESTRA_BREVE, [], max_chars)},
        {"nome": "con_candidati", "finestra": FINESTRA_BREVE, "candidati": ["Fatto uno", "x" * 1600, ""], "messaggio_user": G.gate_input(FINESTRA_BREVE, [{"text": "Fatto uno"}, {"text": "x" * 1600}, {"text": ""}], max_chars)},
        {"nome": "finestra_oltre_il_limite", "finestra": "INIZIO " + "🙂" * 60 + " FINE", "limite": 50, "candidati": [], "messaggio_user": G.gate_input("INIZIO " + "🙂" * 60 + " FINE", [], 50)},
    ]

    # ---- gate: validazione della risposta ---------------------------------------
    cfg_senza_jev = {**cfg_mod, "retain_jev_enabled": False}

    def esito_gate(g) -> dict:
        return {k: getattr(g, k) for k in ("action", "reason", "preview", "context", "durable_claims", "covered_by", "duplicate_of", "contradicted", "contradiction_reason", "error", "jev_score", "jev_probs")}

    casi_validazione = [
        ("retain_valido", RISPOSTA_RETAIN),
        ("skip_valido", {**RISPOSTA_RETAIN, "action": "skip", "reason": "trivial_or_ephemeral", "preview": ""}),
        ("uncertain_valido", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "preview": "Ipotesi: il timeout dipende dal DNS"}),
        ("retain_context_vuoto", {**RISPOSTA_RETAIN, "context": ""}),
        ("retain_preview_vuota", {**RISPOSTA_RETAIN, "preview": "   "}),
        ("uncertain_preview_vuota", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "preview": ""}),
        ("retain_preview_e_context_con_spazi", {**RISPOSTA_RETAIN, "preview": "  anteprima  ", "context": "\n contesto \t"}),
        ("campo_mancante_context", {k: v for k, v in RISPOSTA_RETAIN.items() if k != "context"}),
        ("campi_contradicted_assenti", {k: v for k, v in RISPOSTA_RETAIN.items() if k not in ("contradicted", "contradiction_reason")}),
        ("action_fuori_enum", {**RISPOSTA_RETAIN, "action": "maybe"}),
        ("reason_fuori_enum", {**RISPOSTA_RETAIN, "reason": "because"}),
        ("preview_non_stringa", {**RISPOSTA_RETAIN, "preview": 5}),
        ("durable_claims_non_lista", {**RISPOSTA_RETAIN, "durable_claims": "un claim"}),
        ("covered_by_booleano", {**RISPOSTA_RETAIN, "covered_by": [True]}),
        ("covered_by_fuori_intervallo_senza_candidati", {**RISPOSTA_RETAIN, "action": "skip", "reason": "duplicate", "preview": "", "covered_by": [0]}),
        ("skip_duplicate_senza_indici", {**RISPOSTA_RETAIN, "action": "skip", "reason": "duplicate", "preview": "", "covered_by": []}),
        ("retain_con_reason_di_skip", {**RISPOSTA_RETAIN, "reason": "repo_recoverable"}),
        ("uncertain_con_reason_di_retain", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "durable_decision"}),
        ("claims_normalizzati", {**RISPOSTA_RETAIN, "durable_claims": ["  due   spazi \n a capo ", "", "   ", "ok"]}),
        ("proprieta_in_piu", {**RISPOSTA_RETAIN, "extra": 1}),
        ("claims_oltre_5", {**RISPOSTA_RETAIN, "durable_claims": [f"Fatto durevole {i}" for i in range(1, 7)]}),
        ("non_json", "Sure! Here is the decision: {"),
        ("json_con_testo_dopo", json.dumps(RISPOSTA_RETAIN) + "\nDone."),
        ("json_non_oggetto", "[1, 2]"),
    ]
    validazione = []
    for nome, risposta in casi_validazione:
        rete.prepara("api.openai.com", chat(risposta))
        try:
            g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg_senza_jev)
            esito = esito_gate(g)
        except Exception as exc:  # il legacy si rompe: la mod lo tratta come errore del gate (ADR 0018)
            esito = {"eccezione_nel_legacy": f"{type(exc).__name__}: {exc}"}
        rete.svuota()
        validazione.append({"nome": nome, "risposta_modello": risposta if isinstance(risposta, str) else json.dumps(risposta, ensure_ascii=False), "esito": esito})
    # ADR 0018: la mod controlla tutto lo schema strict, come il filtro del recall; il legacy non guardava
    # le proprietà in più né il numero dei claim. Qui l'esito della mod è diverso da quello del legacy.
    esito_mod = {"proprieta_in_piu": "format: extra", "claims_oltre_5": "format: durable_claims"}
    for c in validazione:
        if c["nome"] in esito_mod:
            c["esito_mod"] = {"action": "skip", "reason": "gate_error", "error": esito_mod[c["nome"]]}
    for nome, risposta in [("http_500", http_500("x")), ("content_null", {"choices": [{"message": {"content": None, "refusal": "no"}}]}), ("choices_vuoto", {"choices": []})]:
        rete.prepara("api.openai.com", risposta)
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg_senza_jev)
        rete.svuota()
        validazione.append({"nome": nome, "risposta_http": "HTTP 500" if isinstance(risposta, Exception) else risposta, "esito": esito_gate(g)})

    cand_finti = [{"id": "mem-a", "text": "La unit litellm è disabled: dopo un riavvio va riaccesa a mano"}, {"id": "mem-b", "text": "Il PC usa solo il disco D:"}]
    originale_fetch = G.fetch_duplicate_candidates
    G.fetch_duplicate_candidates = lambda bank_urls, q, timeout, max_candidates=8: [dict(c) for c in cand_finti]
    casi_dedup = [
        ("skip_coperto_da_0", {**RISPOSTA_RETAIN, "action": "skip", "reason": "repo_recoverable", "preview": "", "covered_by": [0]}),
        ("retain_con_copertura_parziale", {**RISPOSTA_RETAIN, "covered_by": [0]}),
        ("uncertain_coperto", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "covered_by": [0, 1]}),
        ("contraddetto_con_motivo", {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "Il PC ora ha anche il disco E:"}),
        ("contraddetto_motivo_su_piu_righe", {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "  Il PC\n ora ha   E:  "}),
        ("contraddetto_senza_motivo", {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "  "}),
        ("contraddetto_e_coperto_insieme", {**RISPOSTA_RETAIN, "action": "skip", "reason": "duplicate", "preview": "", "covered_by": [0], "contradicted": [0, 1], "contradiction_reason": "Motivo"}),
        ("covered_by_duplicato", {**RISPOSTA_RETAIN, "covered_by": [0, 0]}),
        ("contradicted_fuori_intervallo", {**RISPOSTA_RETAIN, "contradicted": [2], "contradiction_reason": "Motivo"}),
        ("contradicted_negativo", {**RISPOSTA_RETAIN, "contradicted": [-1], "contradiction_reason": "Motivo"}),
    ]
    for nome, risposta in casi_dedup:
        rete.prepara("api.openai.com", chat(risposta))
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": [("user", "domanda"), ("assistant", "risposta")]}, [BANK_URL + "x"], cfg_senza_jev)
        rete.svuota()
        validazione.append({"nome": nome, "candidati_finti": cand_finti, "risposta_modello": json.dumps(risposta, ensure_ascii=False), "esito": esito_gate(g)})
    G.fetch_duplicate_candidates = originale_fetch

    # ---- Jev ---------------------------------------------------------------------
    casi_jev = [
        ("sopra_soglia", jev(JEV_SOPRA)),
        ("sotto_soglia", jev(JEV_SOTTO)),
        ("uguale_alla_soglia_0_49", jev(JEV_SOGLIA)),
        ("appena_sotto_0_4899", jev(JEV_APPENA_SOTTO)),
        ("chiave_core_assente", jev({k: v for k, v in JEV_SOPRA.items() if k != "core"})),
        ("probabilita_booleana", jev({**JEV_SOPRA, "ephemeral": True})),
        ("probabilita_fuori_intervallo", jev({**JEV_SOPRA, "ephemeral": 1.5})),
        ("probabilita_intera_1", jev({**JEV_SOPRA, "ephemeral": 1})),
        ("answers_assente", {"error": "bad request"}),
        ("non_json", b"<html>502</html>"),
        ("http_500", http_500("x")),
    ]
    jev_casi = []
    for nome, risposta in casi_jev:
        rete.prepara("api.openai.com", chat(RISPOSTA_RETAIN))
        rete.prepara("api.typesafe.ai", risposta)
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg_mod)
        chiamate = rete.svuota()
        jev_casi.append({
            "nome": nome,
            "risposta_jev": "HTTP 500" if isinstance(risposta, Exception) else risposta.decode() if isinstance(risposta, bytes) else risposta,
            "richiesta_jev": chiamate[1] if len(chiamate) > 1 else None,
            "esito": esito_gate(g),
        })
    rete.prepara("api.openai.com", chat({**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline"}))
    g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg_mod)
    jev_casi.append({"nome": "gate_uncertain_jev_non_chiamato", "chiamate": len(rete.svuota()), "esito": esito_gate(g)})

    # ---- POST, domande e ritiri attraverso evaluate() ---------------------------------
    sid = "5ba887b8-fc55-4471-a852-497080fd77b3"
    voci_post = [u("Perché LiteLLM non risponde dopo il riavvio?"), a("La unit `litellm` è `disabled`: dopo un riavvio va riaccesa con `systemctl --user start litellm`.")]
    git_pieno = {"repo": "hindsight-mod", "branch": "master", "commit": "69cbc89a1b2c"}
    git_vuoto = {"repo": "", "branch": "", "commit": ""}

    def valuta(nome: str, nota: str, risposta_gate: dict, *, bank: str = "hindsight-mod", core: bool = False, git: dict = git_pieno,
               post=None, candidati_bank: list | None = None, jev_risposta=None) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            transcript = Path(tmp) / "t.jsonl"
            transcript.write_text("".join(json.dumps(v, ensure_ascii=False) + "\n" for v in voci_post), encoding="utf-8")
            pend_r, pend_i = Path(tmp) / "pr", Path(tmp) / "pi"
            os.environ["HS_RETAIN_PENDING_DIR"] = str(pend_r)
            os.environ["HS_INVALIDATE_PENDING_DIR"] = str(pend_i)
            originali = (W.git_info, W.recall_bank_urls, W.retain_bank_url, W.resolve_bank)
            W.git_info = lambda cwd: dict(git)
            W.recall_bank_urls = lambda c, cwd=None: [BANK_URL + "trinity-project"] if candidati_bank is not None else []
            W.retain_bank_url = lambda c, cwd=None: BANK_URL + bank
            W.resolve_bank = lambda kw, c, cwd=None: "trinity-project" if core else bank
            vecchio = dict(W.CFG)
            W.CFG.update({"retain_enabled": True, "retain_every_n_turns": 1, "retain_jev_enabled": True, "retain_jev_threshold": 0.49, "retain_debug_in_context": False})
            W.CFG.setdefault("bank", {})["core_bank"] = "trinity-project"
            if candidati_bank is not None:
                rete.prepara("/v1/default/banks/trinity-project/memories/recall", {"results": candidati_bank})
            rete.prepara("api.openai.com", chat(risposta_gate))
            if risposta_gate["action"] == "retain":
                rete.prepara("api.typesafe.ai", jev(jev_risposta or JEV_SOPRA))
            rete.prepara(f"/v1/default/banks/{bank}/memories", post if post is not None else {"success": True, "async": True})
            hook = {"session_id": sid, "cwd": "/Dati/AI/Claude/hindsight-mod", "transcript_path": str(transcript)}
            errore_marcatore = None
            with contextlib.redirect_stderr(io.StringIO()):
                rc, uscita = W.evaluate(hook, "deferred")
            marcatore = Path(os.environ["XDG_CACHE_HOME"]) / "trinity" / "hs-retain-failed.log"
            for candidato in (marcatore, Path(W.cache_dir()) / "hs-retain-failed.log"):
                if candidato.exists():
                    errore_marcatore = candidato.read_text(encoding="utf-8").split("\t", 1)[1].strip()
                    candidato.unlink()
            pend = {}
            for etichetta, cartella in (("retain", pend_r), ("ritiro", pend_i)):
                for f in sorted(cartella.glob("*.json")) if cartella.exists() else []:
                    dati = json.loads(f.read_text(encoding="utf-8"))
                    dati.pop("created_at", None)
                    for voce in dati.get("memories") or []:
                        if "deferred_at" in voce:
                            voce["deferred_at"] = "<ignorato: istante del rinvio>"
                        for item in (voce.get("payload") or {}).get("items") or []:
                            item["timestamp"] = "<ignorato: ISO 8601 UTC di adesso>"
                    pend[etichetta] = dati["memories"]
            W.CFG.clear()
            W.CFG.update(vecchio)
            W.git_info, W.recall_bank_urls, W.retain_bank_url, W.resolve_bank = originali
            del os.environ["HS_RETAIN_PENDING_DIR"], os.environ["HS_INVALIDATE_PENDING_DIR"]
        richieste = rete.svuota()
        uscita = dict(uscita or {})
        uscita.pop("asks_consent", None)
        return {
            "nome": nome,
            "nota": nota,
            "session_id": sid,
            "git": git,
            "bank_di_scrittura": "trinity-project" if core else bank,
            "risposta_gate": risposta_gate,
            "rc": rc,
            "richieste": [r for r in richieste if "openai" not in r["url"] and "typesafe" not in r["url"]],
            "pending_del_legacy": pend,
            "uscita_del_legacy_solo_riferimento": uscita,
            "marcatore_non_arrivato": errore_marcatore,
        }

    window = W.build_content_chunk({}, W.summarize_window(voci_post, 4))
    post_casi = [
        valuta("retain_bank_progetto", "retain con context e claim: POST diretta, contenuto guidato, scope = tag", RISPOSTA_RETAIN),
        valuta("retain_bank_core", "bank di scrittura = core: observation_scopes [[\"claude-code\"]]", RISPOSTA_RETAIN, bank="trinity-project", core=True),
        valuta("retain_senza_claims", "senza claim il contenuto è la finestra grezza", {**RISPOSTA_RETAIN, "durable_claims": []}),
        valuta("retain_fuori_da_git", "repo, branch e commit vuoti: un solo tag, metadata senza i tre campi", RISPOSTA_RETAIN, git=git_vuoto),
        valuta("retain_post_fallita", "POST 500: nessuna domanda, marcatore «non arrivato al server — …»", RISPOSTA_RETAIN, post=http_500("x")),
        valuta("uncertain_con_context", "uncertain: la POST pronta va in attesa del consenso", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline"}),
        valuta("retain_senza_context", "retain con context vuoto: in attesa del consenso, context da scegliere", {**RISPOSTA_RETAIN, "context": ""}),
        valuta(
            "retain_con_contraddizione",
            "POST diretta e poi la domanda di ritiro della memoria smentita",
            {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "Il PC ora ha anche il disco E:"},
            candidati_bank=[mem("mem-a", "Fatto non toccato"), mem("mem/b c", "Il PC usa solo il disco D:")],
        ),
        valuta(
            "skip_con_contraddizione",
            "skip: niente POST, ma la domanda di ritiro sì",
            {**RISPOSTA_RETAIN, "action": "skip", "reason": "no_durable_knowledge", "preview": "", "contradicted": [0], "contradiction_reason": "Ora è città"},
            candidati_bank=[mem("città", "Il PC usa solo il disco D:")],
        ),
        valuta(
            "uncertain_con_contraddizione",
            "uncertain e contraddizione: la domanda di salvataggio prima, il ritiro dopo (nella mod: in fila)",
            {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "contradicted": [0], "contradiction_reason": "Motivo"},
            candidati_bank=[mem("mem-c", "Fatto vecchio")],
        ),
    ]
    for c in post_casi:
        for r in c["richieste"]:
            if r["method"] == "POST" and r["url"].endswith("/memories"):
                c["finestra_grezza"] = window
                c["document_id_atteso"] = f"{sid}-{sha(window)[:12]}"

    # ---- context di ripiego, ritiro --------------------------------------------------
    ripiego = [{"metadata": m, "context": G.fallback_context(m)} for m in ({"repo": "hindsight-mod", "branch": "master"}, {"repo": "hindsight-mod"}, {"branch": "master"}, {})]

    ritiri = []
    for nome, memorie, risposte in (
        ("una_memoria", [{"id": "mem-a", "text": "Fatto", "bank_url": BANK_URL + "progetto"}], [{"success": True}]),
        ("id_da_codificare", [{"id": "a/b c", "text": "x", "bank_url": BANK_URL + "progetto"}, {"id": "città", "text": "y", "bank_url": BANK_URL + "trinity-project"}], [{"success": True}, {"success": True}]),
        ("seconda_fallita", [{"id": "m1", "text": "x", "bank_url": BANK_URL + "progetto"}, {"id": "m2", "text": "y", "bank_url": BANK_URL + "progetto"}], [{"success": True}, http_500("x")]),
    ):
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["HS_INVALIDATE_PENDING_DIR"] = tmp
            assert G.save_invalidate_pending(sid, "/cwd", memorie, "Motivo del ritiro")
            coda = list(risposte)  # una risposta per PATCH, nell'ordine

            def finta(req, timeout=None, coda=coda):
                rete.richieste.append(registra(req, timeout))
                risposta = coda.pop(0)
                if isinstance(risposta, Exception):
                    raise risposta
                return _Risposta(json.dumps(risposta).encode("utf-8"))

            urllib.request.urlopen = finta
            esito = G.handle_invalidate_consent("sì", sid, "/cwd")
            urllib.request.urlopen = rete
            rimaste = G.consume_pending(tmp, sid, "/cwd", float("inf")) if esito.get("restored") else None
            del os.environ["HS_INVALIDATE_PENDING_DIR"]
        ritiri.append({"nome": nome, "memorie": memorie, "motivo": "Motivo del ritiro", "richieste": rete.svuota(), "esito": esito, "tornate_in_attesa": rimaste})

    # ---- le 200 finestre di jev2 --------------------------------------------------------
    finestre = [json.loads(l) for l in (repo / "fixtures" / "jev2" / "windows.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    jev2 = []
    for f in finestre:
        c = f["content"]
        jev2.append({
            "id": f["id"],
            "punti_di_codice": len(c),
            "tagliata_dal_gate": len(c) > max_chars,
            "sha256_messaggio_user_gate": sha(G.gate_input(c, [], max_chars)),
            "sha256_finestra_jev": sha(c),
        })

    vettori = {
        "generato_da": f"fixtures/retain/estrai-vettori.py dal tag {TAG}; latenze e timestamp omessi",
        "costanti": {
            "OUTCOME_MAX_CHARS": W.OUTCOME_MAX_CHARS, "OUTCOMES_MAX_CHARS": W.OUTCOMES_MAX_CHARS, "OUTCOME_CMD_MAX_CHARS": W.OUTCOME_CMD_MAX_CHARS,
            "OUTCOME_TEST_LINE": W.OUTCOME_TEST_LINE.pattern, "TEXT_ONLY_CMDS": sorted(W.TEXT_ONLY_CMDS), "SEARCH_CMDS": sorted(W.SEARCH_CMDS),
            "XARGS_ARG_OPTS": list(W.XARGS_ARG_OPTS), "CMD_SEPARATORS": sorted(W.CMD_SEPARATORS), "USER_STOP_PREFIXES": list(W.USER_STOP_PREFIXES),
            "USER_ABORT_LINE": W.USER_ABORT_LINE, "OMISSION_MARKER": W.OMISSION_MARKER, "SECRET_CMD_PLACEHOLDER": W.SECRET_CMD_PLACEHOLDER,
            "NOISY_BASH_PREFIXES": list(W.NOISY_BASH_PREFIXES), "INTERESTING_BASH_PATTERNS": list(W.INTERESTING_BASH_PATTERNS),
            "DEDUP_QUERY_MAX_CHARS": G.DEDUP_QUERY_MAX_CHARS, "DEDUP_CANDIDATE_TYPES": G.DEDUP_CANDIDATE_TYPES, "DEDUP_DOC_FACTS_CAP": G.DEDUP_DOC_FACTS_CAP,
            "DEDUP_MAX_TOTAL_CANDIDATES": G.DEDUP_MAX_TOTAL_CANDIDATES, "DEDUP_DOC_FETCH_TIMEOUT": G.DEDUP_DOC_FETCH_TIMEOUT,
            "MEMORY_BLOCK_RE": W.strip_memory_block.__globals__["_MEMORY_BLOCK_RE"].pattern, "INVALIDATE_TEXT_MAX_CHARS": W.INVALIDATE_TEXT_MAX_CHARS,
            "OPENAI_URL": sys.modules["hindsight_recall_filter"].OPENAI_URL, "GATE_SCHEMA_NAME": "retain_gate_decision",
            "GATE_PROMPT": G.GATE_PROMPT, "GATE_SCHEMA": G.GATE_SCHEMA, "GATE_ACTIONS": sorted(G.GATE_ACTIONS),
            "GATE_REASONS_BY_ACTION": {k: sorted(v) for k, v in G.REASONS_BY_ACTION.items()}, "GATE_MEMORY_TEXT_MAX_CHARS": 1500,
            "JEV_URL": G.JEV_URL, "JEV_MODEL": G.JEV_MODEL, "JEV_STATE_NOTE": G.STATE_NOTE, "JEV_QUESTIONS": G.QUESTIONS,
        },
        "finestra": {"nota": "esito = passi di evaluate() fino al contenuto: drop_unanswered_tail, turn_incomplete, summarize_window, build_content_chunk; nessun taglio a 200 righe; esito_mod = esito della mod dove è diverso dal legacy (ADR 0013)", "casi": casi_finestra},
        "nomi_comandi": nomi,
        "esiti_comandi": esiti,
        "query_candidati": query,
        "candidati": {"nota": "il legacy manda anche \"limit\": 8 nel corpo del recall: la mod non lo manda (i tipi generati lo rifiutano, fondamenta §8)", "casi": casi_candidati},
        "gate_input": gate_input_casi,
        "gate_validazione": {"finestra": FINESTRA_BREVE, "nota": "Jev spento; eccezione_nel_legacy = il legacy si rompe, la mod vale come errore del gate (ADR 0018); esito_mod = esito della mod dove è diverso dal legacy (ADR 0018: tutto lo schema strict)", "casi": validazione},
        "jev": {"soglia": 0.49, "confronto": "skip jev_rejected se jev_score < soglia (strettamente minore)", "casi": jev_casi},
        "post": {"nota": "richieste a Hindsight di evaluate() con il gate e Jev finti; pending_del_legacy = la POST pronta e i ritiri in attesa; uscita_del_legacy_solo_riferimento = testi della chat di oggi, che la mod non usa", "casi": post_casi},
        "context_di_ripiego": ripiego,
        "ritiri": ritiri,
        "jev2": {"nota": "le 200 finestre di fixtures/jev2/windows.jsonl: hash UTF-8 del messaggio user del gate (gate_input senza candidati, limite 10000) e della finestra mandata a Jev", "limite": max_chars, "finestre": jev2},
    }
    out.mkdir(parents=True, exist_ok=True)
    (out / "vettori-legacy.json").write_text(json.dumps(vettori, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(
        f"finestra {len(casi_finestra)}, nomi {len(nomi)}, esiti {len(esiti)}, query {len(query)}, candidati {len(casi_candidati)}, "
        f"validazione {len(validazione)}, jev {len(jev_casi)}, post {len(post_casi)}, ritiri {len(ritiri)}, jev2 {len(jev2)}"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("legacy", type=Path, help="copia del tag (git archive legacy-baseline)")
    parser.add_argument("out", type=Path, help="cartella fixtures/retain")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as cache:
        isola_ambiente(cache)
        estrai(args.legacy.resolve(), args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
