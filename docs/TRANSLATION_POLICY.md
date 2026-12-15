# Translation runs on the local model

User decision, 2026-12-15: every translation task in the AIM-STEP tools, of any kind, is done by the local large language model (Ollama on the AIM-STEP server, currently `gemma4:31b-it-q8_0`). No translation goes to an online or paid model (GPT, DeepSeek, JEV/TypeSafe or any other API).

## Where it is enforced

`tools/translation_policy.py` is checked by `tools/local_model_server.py` on every model request, before routing. The public site reaches the same server through the online gateway, so the rule applies online and locally. A translation request is refused (HTTP 400, "Translation runs only on the local model") when:

- it names an online provider (`provider: "api"`, a caller API key, or a TypeSafe action that is not answered by the local model), or
- the configured local model is an Ollama proxy for a hosted model (a name ending in `:cloud` or `-cloud`).

A request counts as translation when its `action`, `task` or `step` contains "translat". **New translation features must use such a name** and send the request to the model server with `provider: "local"` (or a TypeSafe-route action listed in `LOCAL_TRANSLATION_ACTIONS`).

## Current translation tasks

| Tool | Task | Route |
| --- | --- | --- |
| Title/abstract screening | Chinese translation in the Unclear and excluded-record review | `screening-translate` → local Ollama |
| Eligibility criteria | Original-language copy of the criteria; translation of author edits | step `translate_criteria` → local model server |
| Eligibility criteria | English criteria extracted from a non-English question | extraction by the local model |
| Search strategy | Established Chinese equivalents of search words for Chinese databases | word generation by the local model |

Interface labels use the fixed, reviewed catalogue in `app/tool-i18n-catalog.js`; no model and no research content are involved. Search-syntax "translation" between databases is rule-based and is not language translation.

## Check

`python3 tools/test_translation_policy.py`
