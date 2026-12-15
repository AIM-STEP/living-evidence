# LLM-assisted title/abstract screening — method v3 (frozen)

Frozen on 2026-12-15. Do not edit the files in this folder; later changes to the method or the tool get a new version folder.

| Item | Value |
|---|---|
| Method document | `LLM辅助标题摘要筛选方案_v3_定稿.html` / `.pdf` |
| Tool code version | commit `b4003c4` (git tag `screening-method-v3`) |
| Tool page | `title-abstract-screening.html` |
| Screening server | `tools/screening_ensemble.py` |
| Models | GPT `gpt-6-luna`, DeepSeek `deepseek-flash`, JEV `jev-1.14.0`; translation: local Ollama `gemma4:31b-it-q8_0` |
| Decision record | `docs/PILOT_SCREENING_PROMPT.md` |

SHA-256 at freeze:

```
44a440329c3af412bd7f30f1acae9064affdbb1b8a2fac6885a4de81a6789047  LLM辅助标题摘要筛选方案_v3_定稿.html
da3d28f5445fa5669809561055ce9c52ddaca1dc7b2c7a2100355217ff50b47a  LLM辅助标题摘要筛选方案_v3_定稿.pdf
1ec319f708684afd77e16436d83076f468e6119d7f363d0ef113d96cc4a09d48  title-abstract-screening.html @ b4003c4
5fc917077a73500a8a37c85eddd068d59ecef9372e66ea830d7773d19bf7e1ab  tools/screening_ensemble.py @ b4003c4
```

To restore the frozen tool: `git checkout screening-method-v3 -- title-abstract-screening.html tools/screening_ensemble.py`.
