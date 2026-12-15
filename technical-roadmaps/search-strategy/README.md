# Search strategy

当前方法：检索策略 v2（2026-12-15）。GPT 一次提出检索概念和词项，程序核对原文、词表和试检差集，作者决定歧义和范围变化；程序把确认的逻辑编译为各平台语法，验证已知文献的检出，执行检索并核对实际下载的完整性。

| 内容 | 位置 |
| --- | --- |
| 技术方案（负责人定稿） | [2026-12-15/plan-v2.pdf](2026-12-15/plan-v2.pdf) |
| 实施记录：方案与代码的对应、当天的决定、验证与状态 | [2026-12-15/implementation.md](2026-12-15/implementation.md) |
| 错误记录本 | [error-notebook.md](error-notebook.md) |
| 评估集与评估脚本 | [docs/search-evaluation](../../docs/search-evaluation/README.md) · `tools/evaluate_search_v2.cjs` |

## 代码

| 文件 | 作用 |
| --- | --- |
| `app/search/pipeline.js` | 条款登记、引文定位、分流、布尔逻辑树、各平台编译、试检差集、验证集隔离、相对召回、对账、去重、PRISMA-S |
| `app/search/sources.js` | PubMed（ESearch、EFetch、日期分片）、Europe PMC（游标）、MeSH 核对、验证文献检查、外部导出文件导入 |
| `app/search/background.js` | 编排：一次提取、定向补提、词表核对、作者决定、冻结策略、运行标识隔离 |
| `app/search/cloud.js` | Firestore 项目副本 |
| `tools/search_extract.py` | 服务器端 GPT 语义提取（本地模型备用） |
| `search-strategy.html` | 页面 |

## 运行与检查

AIM-STEP 服务器运行 `tools/local_model_server.py`（launchd `com.aimstep.local-model-server`）。GPT 配置与纳排工具共用 `private/screening-ensemble.json`；`private/search-strategy.json` 可设 `model`、`reasoningEffort`、`extractionProvider`（`local` 为全程本地）。

测试：`node tests/search/v2-pipeline.cjs`、`node tests/search/v2-sources.cjs`、`node tests/search/v2-background.cjs`、`python3 tools/test_search_extract.py`；发布前运行 `sh tools/check_eligibility_release.sh`。

## 保存位置

| 内容 | 位置 |
| --- | --- |
| 输入与策略快照、作者决定、运行标识、执行批次与游标 | Firestore `projects/{pid}/search/current`；浏览器 `aimstep-search-v2:<pid>` 为工作副本 |
| 检索得到的文献记录、执行检查点 | 浏览器 IndexedDB `aimstep-search-results`（筛选工具从这里读取） |
| 旧工具数据的备份 | 浏览器 IndexedDB `aimstep-search-legacy-backup`，页面可下载 |
