# Eligibility Criteria

当前方法：纳排标准生成 v2（2026-12-15）。一个 GPT 模型提取候选，程序核对引文、数值与逻辑，未自动生效的一律交作者决定。

| 内容 | 位置 |
| --- | --- |
| 技术方案（负责人定稿的设计） | [2026-12-15/plan-v2.html](2026-12-15/plan-v2.html) |
| 实施记录：方案与代码的对应、当天的决定、验证与状态 | [2026-12-15/implementation.md](2026-12-15/implementation.md) |
| 错误记录本 | [extraction-notebook.md](extraction-notebook.md) |
| 评估集与评估脚本 | [docs/eligibility-evaluation](../../docs/eligibility-evaluation/README.md) · `tools/evaluate_eligibility_v2.cjs` |

## 代码

| 文件 | 作用 |
| --- | --- |
| `app/eligibility/pipeline.js` | 原文定位、条款登记、程序核对、完整性、分流、页面结构、Description |
| `app/eligibility/background.js` | 编排：提取、补提、核对、英文翻译、可选建议、作者决定、作者修订记录 |
| `app/eligibility/translation.js` | 本地模型翻译与错误信息 |
| `app/eligibility/cloud.js` | Firestore 项目副本 |
| `app/eligibility/sparse-input.js`、`lessons.js`、`document.js` | 可选建议、错误记录本提示、页面编辑辅助 |
| `tools/eligibility_extract.py` | 服务器端 GPT 提取（本地模型备用） |
| `eligibility.html` | 页面；保存格式与下游交接不变 |

## 运行与检查

在 AIM-STEP 服务器上运行 `python3 tools/local_model_server.py`（launchd 服务 `com.aimstep.local-model-server`）。GPT 密钥使用 `private/screening-ensemble.json` 中的 GPT 配置；可在 `private/eligibility-criteria.json` 设置 `model`、`reasoningEffort`、`extractionProvider`。

发布前运行 `sh tools/check_eligibility_release.sh`。

## 保存位置

| 内容 | 位置 |
| --- | --- |
| 生效标准、作者决定、修订历史、结构化记录（原文、引文、模型 ID） | Firestore `projects/{pid}/eligibility/current`；浏览器 `aimstep-eligibility:<pid>` 与 `aimstep-eligibility-v3:<pid>` 为工作副本 |
| 错误类别计数 | 浏览器 `aimstep-eligibility-lessons:<pid>`，只存类别和次数 |
| 服务异常日志 | 服务器 `private/eligibility-criteria/notebook/`，按 UTC 日期，只记时间、阶段、代码、数量 |
