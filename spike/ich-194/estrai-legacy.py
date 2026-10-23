#!/usr/bin/env python
"""Estrae dal legacy congelato (copia del tag legacy-baseline, 2e58aaf) i testi e i
vettori che servono alla mod di benchmark di ICH-194. Chi scrive la mod lavora in
clean room: legge solo i file prodotti qui, non il Python.

Uso, dalla radice del repo hindsight-mod:

  PYTHONUTF8=1 "$PY" -I spike/ich-194/estrai-legacy.py ~/.claude/tmp/ich194/legacy spike/ich-194

Scrive <out>/testi.ts e <out>/test/vettori-legacy.json. Nessuna rete:
urllib.request.urlopen è sostituito da un finto che registra le richieste e risponde
con quanto accodato. Deterministico: le latenze non entrano nei file.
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
FRASE_REGOLA_3 = 'choose "skip" with reason "duplicate" instead of "uncertain".'


# ---------------------------------------------------------------------------
# Ambiente isolato e finto di rete
# ---------------------------------------------------------------------------


def isola_ambiente(cache: str) -> None:
    """Config del tag e chiavi finte; niente override dall'ambiente della shell."""
    for k in list(os.environ):
        if k.startswith("HS_") or k in (
            "CLAUDE_PROJECT_DIR",
            "HINDSIGHT_API_URL",
            "TRINITY_PLUGIN_DIR",
            "XDG_CACHE_HOME",
        ):
            del os.environ[k]
    os.environ["OPENAI_API_KEY"] = "dummy"
    os.environ["TYPESAFE_API_KEY"] = "dummy"
    os.environ["HS_CFG_BANK"] = '{"api_base":"http://127.0.0.1:9/v1/default"}'
    os.environ["XDG_CACHE_HOME"] = cache


class _Risposta(io.BytesIO):
    status = 200

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class Rete:
    """Sostituto di urllib.request.urlopen: registra ogni richiesta e risponde con
    quanto accodato per host (FIFO). Un host senza risposta è un errore."""

    def __init__(self) -> None:
        self.richieste: list[dict] = []
        self.code: dict[str, list] = {}

    def prepara(self, host: str, *risposte) -> None:
        self.code[host] = list(risposte)

    def svuota(self) -> list[dict]:
        out, self.richieste = self.richieste, []
        return out

    def __call__(self, req, timeout=None):
        host = urllib.parse.urlsplit(req.full_url).hostname
        self.richieste.append(registra_richiesta(req, timeout))
        coda = self.code.get(host)
        if not coda:
            raise RuntimeError(f"richiesta inattesa a {req.full_url}")
        risposta = coda.pop(0)
        if isinstance(risposta, Exception):
            raise risposta
        if not isinstance(risposta, bytes):
            risposta = json.dumps(risposta).encode("utf-8")
        return _Risposta(risposta)


def registra_richiesta(req, timeout) -> dict:
    corpo = req.data
    headers = {}
    for nome, valore in req.header_items():
        if nome.lower() == "authorization":
            chiave = "TYPESAFE_API_KEY" if "typesafe" in req.full_url else "OPENAI_API_KEY"
            valore = f"Bearer <{chiave}>"
        headers[nome] = valore
    return {
        "url": req.full_url,
        "method": req.get_method(),
        "timeout_s": timeout,
        "headers": headers,
        "body": json.loads(corpo.decode("utf-8")),
        "body_byte": len(corpo),
        "body_solo_ascii": corpo.isascii(),
        "body_sha256": hashlib.sha256(corpo).hexdigest(),
    }


def chat(contenuto) -> dict:
    """Risposta OpenAI minima: il legacy legge solo choices[0].message.content."""
    if not isinstance(contenuto, str):
        contenuto = json.dumps(contenuto, ensure_ascii=False)
    return {"choices": [{"message": {"content": contenuto}}]}


def jev(probabilita: dict) -> dict:
    return {"answers": {k: {"noul": p} for k, p in probabilita.items()}}


def http_500(url: str) -> urllib.error.HTTPError:
    return urllib.error.HTTPError(url, 500, "Internal Server Error", email.message.Message(), io.BytesIO(b""))


# ---------------------------------------------------------------------------
# Caricamento dei moduli del tag
# ---------------------------------------------------------------------------


def carica(nome: str, percorso: Path):
    spec = importlib.util.spec_from_file_location(nome, percorso)
    modulo = importlib.util.module_from_spec(spec)
    sys.modules[nome] = modulo
    spec.loader.exec_module(modulo)
    return modulo


def leggi_jsonl(percorso: Path) -> list[dict]:
    with percorso.open(encoding="utf-8") as handle:
        return [json.loads(riga) for riga in handle if riga.strip()]


def esito_gate(g) -> dict:
    """GateResult senza latenze (non deterministiche) e senza candidati."""
    return {
        "action": g.action,
        "reason": g.reason,
        "preview": g.preview,
        "context": g.context,
        "durable_claims": g.durable_claims,
        "covered_by": g.covered_by,
        "duplicate_of": g.duplicate_of,
        "contradicted": g.contradicted,
        "contradiction_reason": g.contradiction_reason,
        "error": g.error,
        "jev_score": g.jev_score,
        "jev_probs": g.jev_probs,
    }


# ---------------------------------------------------------------------------
# Estrazione
# ---------------------------------------------------------------------------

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

# F1 = max(0.9, 0.2, 0.3) * (1 - 0.1) * (1 - 0.1) = 0.729 >= 0.47
JEV_SOPRA = {
    "core": 0.8,
    "durable_decision": 0.4,
    "root_cause_or_workaround": 0.9,
    "environment_constraint": 0.3,
    "convention_or_preference": 0.2,
    "discarded_approach": 0.2,
    "ephemeral": 0.1,
    "repo_recoverable": 0.1,
    "open_question": 0.1,
    "unverified": 0.2,
}
# F1 = max(0.5, 0.2, 0.1) * (1 - 0.3) * (1 - 0.2) = 0.28 < 0.47
JEV_SOTTO = {**JEV_SOPRA, "root_cause_or_workaround": 0.5, "environment_constraint": 0.1, "ephemeral": 0.3, "repo_recoverable": 0.2}
# F1 = 0.47 esatto: non è < 0.47, quindi resta retain
JEV_SOGLIA = {**{k: 0.0 for k in JEV_SOPRA}, "root_cause_or_workaround": 0.47}

FINESTRA_BREVE = "## Conversation (recent turns)\n[user] Perché LiteLLM non risponde dopo il riavvio?\n\n[assistant] La unit `litellm` è `disabled`: dopo un riavvio va riaccesa con `systemctl --user start litellm`.\n"


def scegli_finestre(finestre: list[dict], max_chars: int) -> list[tuple[str, dict]]:
    def non_ascii(s: str) -> int:
        return sum(1 for c in s if ord(c) > 127)

    def astrali(s: str) -> int:
        return sum(1 for c in s if ord(c) > 0xFFFF)

    prima = finestre[0]
    lunga = max((f for f in finestre if len(f["content"]) <= max_chars), key=lambda f: (len(f["content"]), f["id"]))
    non_ascii_f = max(finestre, key=lambda f: (astrali(f["content"]), non_ascii(f["content"]), f["id"]))
    oltre = max(finestre, key=lambda f: (len(f["content"]), f["id"]))
    scelte = [
        ("prima riga di windows.jsonl", prima),
        (f"la più lunga entro retain_window_max_chars ({max_chars})", lunga),
        ("più caratteri fuori dal BMP (surrogate pair in UTF-16), poi più non ASCII", non_ascii_f),
        ("la più lunga in assoluto: oltre il budget, il gate la taglia", oltre),
    ]
    assert len({f["id"] for _m, f in scelte}) == 4, "finestre scelte non distinte"
    return scelte


def estrai(legacy: Path, out: Path) -> None:
    repo = out.resolve().parents[1]
    fixtures = repo / "fixtures"
    hooks = legacy / "hooks" / "hindsight"
    sys.path.insert(0, str(hooks / "lib"))
    rete = Rete()
    urllib.request.urlopen = rete

    C = carica("hindsight_config", hooks / "lib" / "hindsight_config.py")
    F = carica("hindsight_recall_filter", hooks / "lib" / "hindsight_recall_filter.py")
    G = carica("hindsight_retain_gate", hooks / "lib" / "hindsight_retain_gate.py")
    bench = carica("hindsight_retain_gate_bench", hooks / "benchmark" / "hindsight_retain_gate_bench.py")
    qualita = carica("hindsight_recall_quality_bench", hooks / "benchmark" / "hindsight_recall_quality_bench.py")

    cfg = C.load_config()
    assert cfg["bank"]["api_base"] == "http://127.0.0.1:9/v1/default"
    assert G.GATE_PROMPT.count(FRASE_REGOLA_3) == 1, "la frase della regola 3 deve comparire una volta sola"
    max_chars = C.window_max_chars(cfg.get("retain_window_max_chars"))

    # Nomi di schema e tipo delle domande Jev: letterali dentro le funzioni, si
    # catturano dalle chiamate vere.
    nomi: dict = {}

    def cattura_gate(model, system, user, schema_name, schema, timeout):
        nomi["gate"] = (schema_name, schema is G.GATE_SCHEMA, system is G.GATE_PROMPT)
        return RISPOSTA_RETAIN, 1.0

    def cattura_filtro(model, system, user, schema_name, schema, timeout):
        nomi["filtro"] = (schema_name, schema is F.CLASSIFIER_SCHEMA, system is F.CLASSIFIER_PROMPT)
        return {"classifications": [{"index": 0, "confidence": "low", "reason": "irrelevant"}]}, 1.0

    G.evaluate_retain("x", {"turns": []}, [], {**cfg, "retain_jev_enabled": False}, api_call=cattura_gate)
    F.route_results("p", [{"text": "m"}], "m", 0.8, 1.0, api_call=cattura_filtro)
    assert nomi["gate"][1:] == (True, True) and nomi["filtro"][1:] == (True, True)

    # ---- gate: 4 finestre attraverso --evaluate del benchmark -----------------
    finestre = leggi_jsonl(fixtures / "jev2" / "windows.jsonl")
    gate_vettori = []
    jev_richieste = []
    for n, (motivo, finestra) in enumerate(scegli_finestre(finestre, max_chars)):
        risposta_jev = JEV_SOTTO if n == 1 else JEV_SOPRA
        with tempfile.TemporaryDirectory() as tmp:
            art = Path(tmp) / "artifacts"
            art.mkdir()
            bench.ARTIFACTS = art
            bench.WINDOWS_FILE = art / "retain_windows.jsonl"
            bench.LABELS_FILE = art / "retain_labels.jsonl"
            bench.RESULTS_FILE = art / "retain_gate_results.jsonl"
            bench.WINDOWS_FILE.write_text(json.dumps(finestra, ensure_ascii=False) + "\n", encoding="utf-8")
            bench.LABELS_FILE.write_text(json.dumps({"id": finestra["id"], "expected_action": "retain"}) + "\n", encoding="utf-8")
            args = argparse.Namespace(model="", workers=1, with_dedup=False, dedup_bank_url="", dry_run_extract=0, bench_bank="retain-gate-bench")
            rete.prepara("api.openai.com", chat(RISPOSTA_RETAIN))
            rete.prepara("api.typesafe.ai", jev(risposta_jev))
            with contextlib.redirect_stdout(io.StringIO()):
                bench.evaluate(args)
            riga = json.loads(bench.RESULTS_FILE.read_text(encoding="utf-8"))
        richieste = rete.svuota()
        assert [urllib.parse.urlsplit(r["url"]).hostname for r in richieste] == ["api.openai.com", "api.typesafe.ai"]
        gate_req, jev_req = richieste
        contenuto = finestra["content"]
        atteso = G.gate_input(contenuto, [], cfg.get("retain_window_max_chars"))
        assert gate_req["body"]["messages"][0]["content"] == G.GATE_PROMPT
        assert gate_req["body"]["messages"][1]["content"] == atteso
        assert jev_req["body"]["state"]["window"] == contenuto
        assert list(jev_req["body"]["questions"]) == list(G.QUESTIONS)
        riga.pop("latency_ms")
        gate_vettori.append(
            {
                "id": finestra["id"],
                "scelta": motivo,
                "caratteri_finestra": len(contenuto),
                "caratteri_inviati_al_gate": len(contenuto[-max_chars:]),
                "tagliata": len(contenuto) > max_chars,
                "richiesta": gate_req,
                "risposta_finta_gate": RISPOSTA_RETAIN,
                "risposta_finta_jev": risposta_jev,
                "riga_evaluate": riga,
            }
        )
        jev_richieste.append({"id": finestra["id"], "finestra_intera_non_tagliata": True, "richiesta": jev_req})

    # ---- gate_validazione: risposte del modello -> esito del legacy -----------
    cfg_senza_jev = {**cfg, "retain_jev_enabled": False}
    casi_validazione = [
        ("retain_valido", RISPOSTA_RETAIN),
        ("skip_valido", {**RISPOSTA_RETAIN, "action": "skip", "reason": "trivial_or_ephemeral", "preview": ""}),
        ("uncertain_valido", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "preview": "Ipotesi: il timeout dipende dal DNS"}),
        ("retain_context_vuoto", {**RISPOSTA_RETAIN, "context": ""}),
        ("retain_preview_vuota", {**RISPOSTA_RETAIN, "preview": "   "}),
        ("retain_preview_e_context_con_spazi", {**RISPOSTA_RETAIN, "preview": "  anteprima  ", "context": "\n contesto \t"}),
        ("campo_mancante_context", {k: v for k, v in RISPOSTA_RETAIN.items() if k != "context"}),
        ("campo_mancante_preview", {k: v for k, v in RISPOSTA_RETAIN.items() if k != "preview"}),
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
        ("non_json", "Sure! Here is the decision: {"),
        ("json_con_testo_dopo", json.dumps(RISPOSTA_RETAIN) + "\nDone."),
        ("http_500", http_500(F.OPENAI_URL)),
    ]
    validazione = []
    for nome, risposta in casi_validazione:
        rete.prepara("api.openai.com", risposta if isinstance(risposta, Exception) else chat(risposta))
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg_senza_jev)
        rete.svuota()
        validazione.append(
            {
                "nome": nome,
                "risposta_modello": "HTTP 500" if isinstance(risposta, Exception) else (risposta if isinstance(risposta, str) else json.dumps(risposta, ensure_ascii=False)),
                "esito": esito_gate(g),
            }
        )

    # Con candidati di dedup finti (fetch_duplicate_candidates sostituita): il
    # ramo duplicate e il filtro delle contraddizioni.
    candidati = [{"id": "mem-a", "text": "La unit litellm è disabled: dopo un riavvio va riaccesa a mano"}, {"id": "mem-b", "text": "Il PC usa solo il disco D:"}]
    originale = G.fetch_duplicate_candidates
    G.fetch_duplicate_candidates = lambda bank_urls, query, timeout, max_candidates=8: [dict(c) for c in candidati]
    casi_dedup = [
        ("skip_coperto_da_0", {**RISPOSTA_RETAIN, "action": "skip", "reason": "repo_recoverable", "preview": "", "covered_by": [0]}),
        ("retain_con_copertura_parziale", {**RISPOSTA_RETAIN, "covered_by": [0]}),
        ("uncertain_coperto", {**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline", "covered_by": [0, 1]}),
        ("contraddetto_con_motivo", {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "Il PC ora ha anche il disco E:"}),
        ("contraddetto_senza_motivo", {**RISPOSTA_RETAIN, "contradicted": [1], "contradiction_reason": "  "}),
        ("contraddetto_e_coperto_insieme", {**RISPOSTA_RETAIN, "action": "skip", "reason": "duplicate", "preview": "", "covered_by": [0], "contradicted": [0, 1], "contradiction_reason": "Motivo"}),
        ("covered_by_duplicato", {**RISPOSTA_RETAIN, "covered_by": [0, 0]}),
        ("contradicted_fuori_intervallo", {**RISPOSTA_RETAIN, "contradicted": [2], "contradiction_reason": "Motivo"}),
    ]
    for nome, risposta in casi_dedup:
        rete.prepara("api.openai.com", chat(risposta))
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": [("user", "domanda"), ("assistant", "risposta")]}, ["http://127.0.0.1:9/v1/default/banks/x"], cfg_senza_jev)
        req = rete.svuota()[0]
        validazione.append(
            {
                "nome": nome,
                "candidati_finti": candidati,
                "messaggio_user": req["body"]["messages"][1]["content"] if nome == "skip_coperto_da_0" else None,
                "risposta_modello": json.dumps(risposta, ensure_ascii=False),
                "esito": esito_gate(g),
            }
        )
    G.fetch_duplicate_candidates = originale

    # ---- jev: risposte finte -> F1 e verdetto --------------------------------
    casi_jev = [
        ("sopra_soglia", jev(JEV_SOPRA)),
        ("sotto_soglia", jev(JEV_SOTTO)),
        ("uguale_alla_soglia", jev(JEV_SOGLIA)),
        ("chiave_core_assente", jev({k: v for k, v in JEV_SOPRA.items() if k != "core"})),
        ("probabilita_booleana", jev({**JEV_SOPRA, "ephemeral": True})),
        ("probabilita_fuori_intervallo", jev({**JEV_SOPRA, "ephemeral": 1.5})),
        ("answers_assente", {"error": "bad request"}),
        ("non_json", b"<html>502</html>"),
        ("http_500", http_500(G.JEV_URL)),
        ("chiave_typesafe_assente", None),
    ]
    jev_casi = []
    for nome, risposta in casi_jev:
        rete.prepara("api.openai.com", chat(RISPOSTA_RETAIN))
        if risposta is None:
            del os.environ["TYPESAFE_API_KEY"]
        else:
            rete.prepara("api.typesafe.ai", risposta)
        g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg)
        os.environ["TYPESAFE_API_KEY"] = "dummy"
        chiamate = rete.svuota()
        jev_casi.append(
            {
                "nome": nome,
                "risposta_jev": ("HTTP 500" if isinstance(risposta, Exception) else risposta.decode() if isinstance(risposta, bytes) else "nessuna chiamata: TYPESAFE_API_KEY assente" if risposta is None else risposta),
                "jev_chiamato": len(chiamate) == 2,
                "esito": esito_gate(g),
            }
        )
    rete.prepara("api.openai.com", chat({**RISPOSTA_RETAIN, "action": "uncertain", "reason": "borderline"}))
    g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], cfg)
    jev_casi.append({"nome": "gate_uncertain_jev_non_chiamato", "risposta_jev": None, "jev_chiamato": len(rete.svuota()) == 2, "esito": esito_gate(g)})
    rete.prepara("api.openai.com", chat(RISPOSTA_RETAIN))
    g = G.evaluate_retain(FINESTRA_BREVE, {"turns": []}, [], {**cfg, "retain_jev_enabled": False})
    jev_casi.append({"nome": "retain_jev_enabled_false", "risposta_jev": None, "jev_chiamato": len(rete.svuota()) == 2, "esito": esito_gate(g)})

    # ---- filtro del recall ----------------------------------------------------
    modello = cfg["recall_result_filter_model"]
    soglia = float(cfg["recall_result_filter_threshold"])
    timeout_filtro = float(cfg["recall_result_filter_timeout"])
    max_results = int(cfg["recall_max_results"])

    def riduci(r: dict) -> dict:
        return {k: r.get(k) for k in ("id", "type", "text", "scores")}

    def esito_filtro(routed: dict) -> dict:
        def voci(items):
            return [{"id": i.get("id"), "route": i.get("route"), "confidence": i.get("confidence"), "classifier_reason": i.get("classifier_reason")} for i in items]

        return {"automatic": voci(routed["automatic"]), "optional": voci(routed["optional"]), "discarded": voci(routed["discarded"]), "classifier_called": routed["classifier_called"], "error": routed.get("error")}

    def esito_hook(routed: dict) -> dict:
        # Regola di hindsight-recall.sh:388-412 riprodotta qui per etichettare il caso.
        ids = lambda items: [i.get("id") for i in items]
        if routed["automatic"]:
            return {"iniettate": ids(routed["automatic"]), "domanda_di_consenso": [], "cadute": ids(routed["optional"]) + ids(routed["discarded"]), "nota": "con almeno una automatic le medium cadono senza domanda"}
        if routed["optional"]:
            return {"iniettate": [], "domanda_di_consenso": ids(routed["optional"]), "cadute": ids(routed["discarded"]), "nota": "pending + domanda; se il pending non si scrive (niente session_id o cache non scrivibile) le medium entrano come fail_open"}
        return {"iniettate": [], "domanda_di_consenso": [], "cadute": ids(routed["discarded"]), "nota": "nessun contenuto"}

    registrazioni_dir = fixtures / "hs-golden" / "hindsight-recall"
    esiti = [r for r in leggi_jsonl(fixtures / "hs-golden" / "esiti.jsonl") if r["group"] == "gold-trinity" and r["rec"]]
    filtro_casi = []
    registrazioni = []
    for esito in esiti:
        record = json.loads((registrazioni_dir / esito["file"]).read_text(encoding="utf-8"))
        prompt = (record["stdin"].get("prompt") or "").strip()[: cfg["recall_max_prompt_chars"]]
        http = record["http"]
        risultati = (http[0]["response_body"].get("results") or [])[:max_results]
        voce = {"id": esito["id"], "file": esito["file"], "n_risultati_recall": len(http[0]["response_body"].get("results") or []), "candidati": [i for i, r in enumerate(risultati) if (F.result_score(r) or -1) < soglia], "bypass": [i for i, r in enumerate(risultati) if (F.result_score(r) or -1) >= soglia]}
        if len(http) < 2:
            voce["chiamata_al_filtro_registrata"] = False
            registrazioni.append(voce)
            continue
        contenuto = http[1]["response_body"]["choices"][0]["message"]["content"]
        rete.prepara("api.openai.com", chat(contenuto))
        routed = F.route_results(prompt, risultati, modello, soglia, timeout_filtro)
        req = rete.svuota()[0]
        stdout = json.loads(record["stdout"])
        contesto = stdout.get("hookSpecificOutput", {}).get("additionalContext", "")
        righe_stdout = [l for l in contesto.split("\n") if l.startswith("- (")]
        righe_attese = []
        for m in routed["automatic"]:
            testo = (m.get("text") or "").strip()
            if testo:
                entita = ", ".join(m.get("entities") or [])
                righe_attese.append(f"- ({m.get('type', '?')}) {testo}" + (f"  [entities: {entita}]" if entita else ""))
        voce.update(
            chiamata_al_filtro_registrata=True,
            richiesta_uguale_alla_registrata=req["body"] == http[1]["request_body"],
            stdout_coerente_con_il_routing=righe_stdout == righe_attese,
            esito=esito_filtro(routed),
        )
        assert voce["richiesta_uguale_alla_registrata"], esito["id"]
        assert voce["stdout_coerente_con_il_routing"], esito["id"]
        registrazioni.append(voce)
        if esito["id"] == "q01":
            filtro_casi.append({"nome": "q01_registrazione", "fonte": esito["file"], "prompt": prompt, "risultati": [riduci(r) for r in risultati], "richiesta": req, "risposta_finta": contenuto, "esito": esito_filtro(routed), "esito_hook": esito_hook(routed)})

    def risultato(i: str, reranker, tipo="world", testo=None) -> dict:
        r = {"id": i, "type": tipo, "text": testo or f"memoria {i}"}
        if reranker is not None:
            r["scores"] = {"reranker": reranker, "final": 0.5}
        return r

    sintetici = [
        ("bypass_medium_low", [risultato("a", 0.8), risultato("b", 0.79, "experience"), risultato("c", None, None)], {"classifications": [{"index": 1, "confidence": "medium", "reason": "plausible_but_uncertain"}, {"index": 2, "confidence": "low", "reason": "tangential"}]}),
        ("solo_medium", [risultato("a", 0.5), risultato("b", 0.6)], {"classifications": [{"index": 0, "confidence": "medium", "reason": "plausible_but_uncertain"}, {"index": 1, "confidence": "medium", "reason": "specific_history"}]}),
        ("tutti_bypass", [risultato("a", 0.95), risultato("b", 0.8)], None),
        ("indice_doppio_fail_open", [risultato("a", 0.5), risultato("b", 0.6)], {"classifications": [{"index": 0, "confidence": "high", "reason": "directly_actionable"}, {"index": 0, "confidence": "low", "reason": "irrelevant"}]}),
        ("indice_fuori_intervallo_fail_open", [risultato("a", 0.5)], {"classifications": [{"index": 1, "confidence": "high", "reason": "directly_actionable"}]}),
        ("voce_mancante_fail_open", [risultato("a", 0.5), risultato("b", 0.6)], {"classifications": [{"index": 0, "confidence": "high", "reason": "directly_actionable"}]}),
        ("confidence_fuori_enum_fail_open", [risultato("a", 0.5)], {"classifications": [{"index": 0, "confidence": "very_high", "reason": "directly_actionable"}]}),
        ("non_json_fail_open", [risultato("a", 0.5), risultato("b", 0.9)], "not json"),
        ("http_500_fail_open", [risultato("a", 0.5)], http_500(F.OPENAI_URL)),
        ("risultato_non_dict_ignorato", [None, risultato("a", 0.5), "x"], {"classifications": [{"index": 0, "confidence": "high", "reason": "specific_constraint"}]}),
    ]
    for nome, risultati, risposta in sintetici:
        if risposta is not None:
            rete.prepara("api.openai.com", risposta if isinstance(risposta, Exception) else chat(risposta))
        routed = F.route_results("Come riaccendo LiteLLM sulla VPS dopo un riavvio?", risultati, modello, soglia, timeout_filtro)
        chiamate = rete.svuota()
        assert bool(chiamate) == (risposta is not None), nome
        filtro_casi.append(
            {
                "nome": nome,
                "risultati": [riduci(r) if isinstance(r, dict) else r for r in risultati],
                "richiesta": chiamate[0] if chiamate else None,
                "risposta_finta": ("HTTP 500" if isinstance(risposta, Exception) else risposta if isinstance(risposta, str) or risposta is None else json.dumps(risposta)),
                "esito": esito_filtro(routed),
                "esito_hook": esito_hook(routed),
            }
        )

    # ---- pertinenza delle domande gold ---------------------------------------
    casi_pertinenza = [
        ("Il reranker migliore è 'ZeRank-2' che supera 'bge'", ["zerank"], 1),
        ("soglia del reranker alzata a 0,525 (prima 0.45)", ["0.525"], 1),
        ("valore 0x525 letto dal registro", ["0.525"], 1),
        ("soglia 0.52 e poi 525", ["0.525"], 1),
        ("eseguibile MISE-EXE copiato in ~/.local/bin", ["mise.exe", ".local/bin"], 2),
        ("serve all_strict sui tag", ["all_strict", "recinto"], 2),
        ("serve all_strict sui tag", ["all_strict", "recinto"], 1),
        ("zerank", ["zerank"], 0),
        (None, ["zerank"], 1),
        ("file Excalidraw.MD convertito", ["excalidraw.md"], 1),
    ]
    pertinenza = [{"testo": t, "pattern": p, "min_hits": m, "pertinente": qualita.is_relevant(t, p, m)} for t, p, m in casi_pertinenza]
    risultati_rank = [{"text": "niente"}, {"text": "ancora niente", "context": "zerank"}, {"text": "qui c'è ZERANK"}, {"text": "zerank di nuovo"}]
    domanda = {"expected": ["zerank"], "min_hits": 1}
    rank = [{"risultati": risultati_rank, "domanda": domanda, "k": k, "rank": qualita.first_relevant_rank(risultati_rank, domanda, k)} for k in (3, 2, None)]

    # ---- scrittura -------------------------------------------------------------
    costanti = {
        "OPENAI_URL": F.OPENAI_URL,
        "OPENAI_STRICT": gate_vettori[0]["richiesta"]["body"]["response_format"]["json_schema"]["strict"],
        "GATE_MODEL": cfg["retain_gate_model"],
        "GATE_TIMEOUT_S": cfg["retain_gate_timeout"],
        "WINDOW_MAX_CHARS": max_chars,
        "GATE_PROMPT": G.GATE_PROMPT,
        "GATE_SCHEMA_NAME": nomi["gate"][0],
        "GATE_SCHEMA": G.GATE_SCHEMA,
        "GATE_ACTIONS": sorted(G.GATE_ACTIONS),
        "GATE_REASONS_BY_ACTION": {k: sorted(v) for k, v in G.REASONS_BY_ACTION.items()},
        "GATE_USER_TEMPLATE_NO_MEMORIES": G.gate_input("{window}", []),
        "GATE_USER_TEMPLATE_WITH_MEMORIES": G.gate_input("{window}", [{"text": "{memory_0}"}, {"text": "{memory_1}"}]),
        "GATE_MEMORY_TEXT_MAX_CHARS": 1500,
        "JEV_URL": G.JEV_URL,
        "JEV_MODEL": G.JEV_MODEL,
        "JEV_TIMEOUT_S": cfg["retain_jev_timeout"],
        "JEV_THRESHOLD": cfg["retain_jev_threshold"],
        "JEV_STATE_NOTE": G.STATE_NOTE,
        "JEV_QUESTION_TYPE": jev_richieste[0]["richiesta"]["body"]["questions"]["core"]["type"],
        "JEV_QUESTIONS": G.QUESTIONS,
        "FILTER_MODEL": modello,
        "FILTER_TIMEOUT_S": cfg["recall_result_filter_timeout"],
        "FILTER_BYPASS_THRESHOLD": cfg["recall_result_filter_threshold"],
        "RECALL_MAX_RESULTS": cfg["recall_max_results"],
        "RECALL_MAX_RESULTS_MULTIBANK": cfg["recall_max_results_multibank"],
        "RECALL_MAX_PROMPT_CHARS": cfg["recall_max_prompt_chars"],
        "FILTER_PROMPT": F.CLASSIFIER_PROMPT,
        "FILTER_SCHEMA_NAME": nomi["filtro"][0],
        "FILTER_SCHEMA": F.CLASSIFIER_SCHEMA,
        "FILTER_USER_TEMPLATE": F.classifier_input("{prompt}", [(0, {"type": "{type_0}", "text": "{text_0}"}), (1, {"type": "{type_1}", "text": "{text_1}"})]),
        "FILTER_USER_TEMPLATE_NO_TYPE": F.classifier_input("{prompt}", [(0, {"text": "{text_0}"})]),
        "FILTER_PROMPT_MAX_CHARS": 6000,
        "FILTER_MEMORY_TEXT_MAX_CHARS": 3000,
    }
    assert "[0] (?) {text_0}" in costanti["FILTER_USER_TEMPLATE_NO_TYPE"]
    righe = [f"// generato da estrai-legacy.py dal tag {TAG}, non modificare a mano"]
    for nome, valore in costanti.items():
        letterale = json.dumps(valore, ensure_ascii=False, indent=2 if isinstance(valore, (dict, list)) else None)
        righe.append(f"export const {nome} = {letterale};")
    out.mkdir(parents=True, exist_ok=True)
    (out / "testi.ts").write_text("\n".join(righe) + "\n", encoding="utf-8", newline="\n")

    vettori = {
        "generato_da": f"estrai-legacy.py dal tag {TAG}; latenze omesse perché non deterministiche",
        "frase_regola_3": {"testo": FRASE_REGOLA_3, "occorrenze_in_GATE_PROMPT": G.GATE_PROMPT.count(FRASE_REGOLA_3)},
        "gate": {"nota": "richieste catturate passando da hindsight_retain_gate_bench.py --evaluate (senza --with-dedup: nessun bank, nessuna memoria esistente); header come li tiene urllib (nome capitalizzato)", "finestre": gate_vettori},
        "gate_validazione": {"finestra": FINESTRA_BREVE, "casi": validazione},
        "jev": {"soglia": cfg["retain_jev_threshold"], "confronto": "skip jev_rejected se jev_score < soglia (strettamente minore)", "formula": "max(p.root_cause_or_workaround, p.discarded_approach, p.environment_constraint) * (1 - p.ephemeral) * (1 - p.repo_recoverable)", "richieste": jev_richieste, "casi": jev_casi},
        "filtro": {"modello": modello, "soglia_bypass": soglia, "timeout_s": timeout_filtro, "casi": filtro_casi},
        "pertinenza": {"casi": pertinenza, "rank_primo_pertinente": rank},
        "registrazioni": registrazioni,
    }
    (out / "test").mkdir(parents=True, exist_ok=True)
    (out / "test" / "vettori-legacy.json").write_text(json.dumps(vettori, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"testi.ts: {len(costanti)} costanti; vettori: gate {len(gate_vettori)}, validazione {len(validazione)}, jev {len(jev_casi)}, filtro {len(filtro_casi)}, pertinenza {len(pertinenza)}, registrazioni {len(registrazioni)}")
    for voce in registrazioni:
        print(f"  {voce['id']} candidati {voce['candidati']} bypass {voce['bypass']} uguale {voce.get('richiesta_uguale_alla_registrata')} stdout {voce.get('stdout_coerente_con_il_routing')}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("legacy", type=Path, help="copia del tag (git archive legacy-baseline)")
    parser.add_argument("out", type=Path, help="cartella spike/ich-194")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as cache:
        isola_ambiente(cache)
        estrai(args.legacy.resolve(), args.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
