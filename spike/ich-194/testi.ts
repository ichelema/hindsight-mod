// generato da estrai-legacy.py dal tag legacy-baseline (2e58aaf), non modificare a mano
export const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
export const OPENAI_STRICT = true;
export const GATE_MODEL = "gpt-5.6-luna";
export const GATE_TIMEOUT_S = 20;
export const WINDOW_MAX_CHARS = 10000;
export const GATE_PROMPT = "You decide whether a Claude Code session window deserves to be persisted to Hindsight long-term memory.\n\nChoose action \"retain\" ONLY if the window contains durable, verified knowledge likely useful in future sessions: decisions or conventions with their rationale, domain rules, non-obvious constraints, root causes and workarounds, relevant discarded approaches, environment quirks.\n\nChoose action \"skip\" for: temporary or trivial information, anything easily recoverable from the repository or git history, ordinary command output, intermediate attempts, work still in progress with no conclusion, or content whose durable part is already covered by the existing memories provided, even when the window wraps it in fresh ephemeral material.\n\nThe window may open with a \"## Command outcomes\" section: Bash commands that failed, with their error, and test result lines. It is evidence, not knowledge. Use it to judge whether a claim made in the conversation is verified: a passing test supports the claim; a failure left unresolved, or one that contradicts the conversation, means the claim is not verified. The section lists only failures and test results, so a command missing from it proves nothing. Never list an outcome line as a durable claim, and never retain a window for its outcomes alone.\n\nAsk yourself: \"Could this information avoid work, mistakes or repeated analysis in the future?\"\n\nDuplicate and contradiction check — fill these fields BEFORE choosing the action:\n- durable_claims: ONE short sentence for EACH distinct durable fact this window states, up to 5, in the same language as the conversation. Never merge two facts into one sentence: split them. List them even when you believe memory already contains them — covered_by is where you say so. Ephemeral material — command output, intermediate attempts, anything recoverable from the repository or git history — is not a durable claim; leave the list empty when the window states none.\n- covered_by: indices of the existing memories that, taken together, already cover EVERY claim you listed. Judge substance, not wording: a memory that is phrased differently, is more general, or is written in another language still covers a claim. Extra ephemeral material in the window never prevents coverage. If you listed no durable claim but the window's content is already reflected by the existing memories, set covered_by to the memories that reflect it. Leave it empty when at least one claim is missing from the existing memories, or when no existing memory was provided.\n- contradicted: indices of the existing memories that this window proves wrong or outdated: the window states the opposite, a newer value that replaces it, or shows the memory's claim failing. A memory that is only different, narrower, broader or about another subject is NOT contradicted, and a memory listed in covered_by is never contradicted. Leave it empty when in doubt or when no existing memory was provided. Contradicted memories never change the action.\n- contradiction_reason: when contradicted is not empty, ONE short sentence, in the same language as the conversation, stating what the window shows instead; otherwise \"\".\n\nRules:\n1. action \"retain\": set preview to ONE short self-contained sentence, in the same language as the conversation, stating WHAT gets stored and WHY it matters (favour the why over the what).\n2. action \"skip\": set preview to \"\".\n3. action \"uncertain\": when the window contains knowledge that WOULD be durable but is not yet confirmed — an unverified hypothesis with concrete value, a provisional decision, conflicting sources — or when retain and skip both seem defensible; set preview to the short summary you would store. Coverage is never borderline: when covered_by is not empty, choose \"skip\" with reason \"duplicate\" instead of \"uncertain\".\n4. reason must match the action:\n   - action \"retain\": durable_decision, root_cause_or_workaround, environment_constraint, convention_or_preference, discarded_approach\n   - action \"skip\": trivial_or_ephemeral, repo_recoverable, intermediate_attempt, duplicate, no_durable_knowledge\n   - action \"uncertain\": borderline (the only reason it admits)\n5. A covered window is a duplicate: whenever covered_by is not empty the window adds nothing durable, so the verdict is action \"skip\" with reason \"duplicate\" — not \"repo_recoverable\", not \"no_durable_knowledge\", not \"intermediate_attempt\". Conversely, never report reason \"duplicate\" with an empty covered_by.\n6. Judge the window as a whole: ONE durable claim that is not already covered is enough to retain, and the ephemeral material around it does not matter. A window whose durable claims are all covered is never retained, however much extra text it contains.\n7. context: ONE short line, in the same language as the conversation, describing the technical domain the window is about — subject and project, not an activity and not a bare category (e.g. \"architettura del recall automatico Hindsight nel plugin Trinity\", NOT \"tooling\"). Fill it for every action; empty string only if the window has no technical subject.";
export const GATE_SCHEMA_NAME = "retain_gate_decision";
export const GATE_SCHEMA = {
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "durable_claims": {
      "type": "array",
      "items": {
        "type": "string"
      },
      "maxItems": 5
    },
    "covered_by": {
      "type": "array",
      "items": {
        "type": "integer"
      }
    },
    "contradicted": {
      "type": "array",
      "items": {
        "type": "integer"
      }
    },
    "contradiction_reason": {
      "type": "string"
    },
    "action": {
      "type": "string",
      "enum": [
        "retain",
        "skip",
        "uncertain"
      ]
    },
    "reason": {
      "type": "string",
      "enum": [
        "borderline",
        "convention_or_preference",
        "discarded_approach",
        "duplicate",
        "durable_decision",
        "environment_constraint",
        "intermediate_attempt",
        "no_durable_knowledge",
        "repo_recoverable",
        "root_cause_or_workaround",
        "trivial_or_ephemeral"
      ]
    },
    "preview": {
      "type": "string"
    },
    "context": {
      "type": "string"
    }
  },
  "required": [
    "durable_claims",
    "covered_by",
    "contradicted",
    "contradiction_reason",
    "action",
    "reason",
    "preview",
    "context"
  ]
};
export const GATE_ACTIONS = [
  "retain",
  "skip",
  "uncertain"
];
export const GATE_REASONS_BY_ACTION = {
  "retain": [
    "convention_or_preference",
    "discarded_approach",
    "durable_decision",
    "environment_constraint",
    "root_cause_or_workaround"
  ],
  "skip": [
    "duplicate",
    "intermediate_attempt",
    "no_durable_knowledge",
    "repo_recoverable",
    "trivial_or_ephemeral"
  ],
  "uncertain": [
    "borderline"
  ]
};
export const GATE_USER_TEMPLATE_NO_MEMORIES = "## Session window to evaluate\n{window}\n\n## Existing memories (duplicate check)\n(none)";
export const GATE_USER_TEMPLATE_WITH_MEMORIES = "## Session window to evaluate\n{window}\n\n## Existing memories (duplicate check)\n[0] {memory_0}\n[1] {memory_1}";
export const GATE_MEMORY_TEXT_MAX_CHARS = 1500;
export const JEV_URL = "https://api.typesafe.ai/v1/systemone";
export const JEV_MODEL = "jev-latest";
export const JEV_TIMEOUT_S = 5;
export const JEV_THRESHOLD = 0.47;
export const JEV_STATE_NOTE = "A window of a conversation between a developer and the Claude Code coding assistant (may be in Italian). It is being considered for storage in the assistant's long-term memory, to be recalled in future sessions.";
export const JEV_QUESTION_TYPE = "noul";
export const JEV_QUESTIONS = {
  "core": "Could the information in this window avoid work, mistakes or repeated analysis in a FUTURE session, if stored in long-term memory? Answer yes only for durable, verified knowledge.",
  "durable_decision": "Does the window state a decision or convention together with its rationale, settled by the end of the window?",
  "root_cause_or_workaround": "Does the window identify a root cause or a workaround that was confirmed to work?",
  "environment_constraint": "Does the window reveal a non-obvious constraint or quirk of the user's environment, tools or versions?",
  "convention_or_preference": "Does the user explicitly state a preference or a rule about how the assistant should work?",
  "discarded_approach": "Does the window show an approach that was tried and discarded, together with the reason it failed?",
  "ephemeral": "Is the window only ephemeral material: routine task execution, command output, intermediate attempts or work still in progress, with no lasting lesson?",
  "repo_recoverable": "Is everything durable in the window easily recoverable by reading the repository, the code or the git history?",
  "open_question": "Does the window end with an open question to the user, a proposed plan awaiting approval, or work that is not yet concluded?",
  "unverified": "Is the main claim of the window a hypothesis or a fix that was not confirmed by evidence (test, command result, or the user) within the window?"
};
export const FILTER_MODEL = "gpt-5.6-luna";
export const FILTER_TIMEOUT_S = 10;
export const FILTER_BYPASS_THRESHOLD = 0.8;
export const RECALL_MAX_RESULTS = 3;
export const RECALL_MAX_RESULTS_MULTIBANK = 5;
export const RECALL_MAX_PROMPT_CHARS = 1500;
export const FILTER_PROMPT = "Classifica ogni memoria rispetto al prompt corrente. Valuta la sua utilità concreta, non la somiglianza di parole.\n\nLivelli:\n- high: contiene una decisione, preferenza, regola, configurazione, vincolo, causa/fix o fatto storico specifico e direttamente azionabile per il prompt. Potrebbe cambiare o rendere più sicura la risposta.\n- medium: è plausibilmente utile, ma il collegamento non è abbastanza diretto o manca contesto per iniettarla senza chiedere all'utente.\n- low: è generica, ridondante col prompt, tangenziale, non azionabile o irrilevante.\n\nRegole:\n1. Classifica ogni indice indipendentemente; restituisci esattamente una voce per indice.\n2. Non alzare il livello per precauzione: medium esiste proprio per i dubbi.\n3. Una memoria sullo stesso strumento ma su un problema diverso è low.\n4. Una memoria mutabile ma specifica può essere high: verrà comunque verificata nel repository.\n5. Non valutare se Hindsight avrebbe dovuto essere chiamato; valuta soltanto le memorie fornite.";
export const FILTER_SCHEMA_NAME = "recall_result_classification";
export const FILTER_SCHEMA = {
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "classifications": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "index": {
            "type": "integer"
          },
          "confidence": {
            "type": "string",
            "enum": [
              "low",
              "medium",
              "high"
            ]
          },
          "reason": {
            "type": "string",
            "enum": [
              "directly_actionable",
              "generic_or_redundant",
              "irrelevant",
              "plausible_but_uncertain",
              "specific_constraint",
              "specific_history",
              "specific_preference",
              "tangential"
            ]
          }
        },
        "required": [
          "index",
          "confidence",
          "reason"
        ]
      }
    }
  },
  "required": [
    "classifications"
  ]
};
export const FILTER_USER_TEMPLATE = "## Prompt corrente\n{prompt}\n\n## Memorie da classificare\n[0] ({type_0}) {text_0}\n[1] ({type_1}) {text_1}";
export const FILTER_USER_TEMPLATE_NO_TYPE = "## Prompt corrente\n{prompt}\n\n## Memorie da classificare\n[0] (?) {text_0}";
export const FILTER_PROMPT_MAX_CHARS = 6000;
export const FILTER_MEMORY_TEXT_MAX_CHARS = 3000;
