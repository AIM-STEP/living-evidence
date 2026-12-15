# Search strategy

当前方法：检索策略 v2（2026-12-15）。页面保持原来的框架和操作方式，只替换效果差的方法：扩展检索词改为 GPT 一次提取并逐词核对来源和 MeSH；布尔结构改由标准决定；PubMed 和 Europe PMC 改为分片或游标续传并对账；已知文献检查报告漏检的元素块。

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
| `app/search/background.js` | 词表核对（页面使用）；以及一次提取、定向补提、作者决定、冻结策略、运行标识隔离的编排（已测试，页面尚未使用） |
| `app/search/cloud.js` | Firestore 项目副本 |
| `tools/search_extract.py` | 服务器端 GPT 语义提取（本地模型备用） |
| `search-strategy.html` | 原页面；替换点为 `fillConceptWords`、`criteriaBooleanPlan`/`machineStrategies`、`retrievePubmed`、`retrieveEpmc`、`checkRecall` |

## 运行与检查

AIM-STEP 服务器运行 `tools/local_model_server.py`（launchd `com.aimstep.local-model-server`）。GPT 配置与纳排工具共用 `private/screening-ensemble.json`；`private/search-strategy.json` 可设 `model`、`reasoningEffort`、`extractionProvider`（`local` 为全程本地）。

测试：`tests/search/*.cjs`、`tools/test_search_*.cjs`（页面）、`python3 tools/test_search_extract.py`；发布前运行 `sh tools/check_eligibility_release.sh`。

## 保存位置

| 内容 | 位置 |
| --- | --- |
| 页面草稿（标准快照、检索词及其核对记录、检索式、限制） | Firestore `projects/{pid}/search/current`；浏览器 `aimstep-search-strategy:<pid>` 为工作副本 |
| 检索得到的文献记录、每次检索的检查点 | 浏览器 IndexedDB `aimstep-search-results`（筛选工具从这里读取） |
| 旧工具数据的备份 | 浏览器 IndexedDB `aimstep-search-legacy-backup`，页面可下载 |
