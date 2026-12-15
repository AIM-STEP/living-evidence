# Search strategy v2 · 实施记录（2026-12-15）

方案原文：[plan-v2.pdf](plan-v2.pdf)（检索策略工具技术方案）。旧工具的页面、流程图、旧测试和流程图生成脚本已按负责人要求删除；备份在服务器私有目录 `private/search-backup-20261215/`，也可从 git 历史找回（本次提交之前）。

## 负责人当天的决定（方案第十一节）

| 事项 | 决定 |
| --- | --- |
| 模型通道与数据外发 | 允许。默认 GPT-6 Luna；不可用时改用本地 Gemma 并记录原因。翻译仍只用本地模型。 |
| 保存 | 策略存云端，记录存本机：输入与策略快照、决定、运行标识、批次和游标存 Firestore `projects/{pid}/search/current`；文献记录留在浏览器 IndexedDB（可能上万条，超出 Firestore 单文档上限），筛选工具照旧读取。 |
| 旧数据 | 全部清空重来。新页面首次打开项目时，把该项目旧工具的检索词、检索式和检索结果复制到浏览器的备份库 `aimstep-search-legacy-backup`，再从旧位置删除；页面显示一次说明，可下载备份。筛选工具中来自旧检索的记录随之消失，来自文件导入的记录不受影响。 |
| 评估集与门槛 | 以后定。先完成框架，状态为“框架完成，评估未完成”。 |

## 页面框架（负责人要求，2026-12-15）

保留原检索页面的整体框架和操作方式：Search words（框架、元素卡片、关键词、扩展检索词、MeSH 列表）→ Databases → Limits → Search strategies（各库标签页）→ Search results（运行、历史、导入、导出）。只替换其中效果差的方法；当天先做的独立四步页面已撤回。

## 被替换的方法

| 原方法 | 新方法（方案章节） | 代码 |
| --- | --- | --- |
| 本地模型按元素逐条扩展检索词，再用 PubMed 命中数和模型复核挑词 | 一次 GPT-6 Luna 结构化提取（固定模型、strict schema、本地模型备用，方案三）；每个词核对引文、否定、歧义和短缩写；MeSH 精确核对，主题词入 MeSH 列表，入口词和拼写变体视为有据；只把可用的词放进扩展检索词，需作者决定或缺来源的词列在元素下方（方案四-1、四-2、六） | 页面 `fillConceptWords`；`app/search/pipeline.js`（`checkAnswer`、`groundOnEntryTerms`、`groundOnVariants`、`route`）；`app/search/background.js`（`checkVocabulary`）；服务器 `tools/search_extract.py` |
| 扩展检索词不截词，变体逐个列出 | 程序截词（负责人决定，2026-12-15）：只截最后一个词，词干至少 5 个字母；缩写、编码、含数字的词、药名（INN 词干）、主题词不截；只在词尾不同的变体合为一个截词（randomised/randomized trial 的 trial、trials → trial*）；每个截词在 PubMed 比较截词前后的命中数，超过原来 3 倍的不用并列在元素下方，单个词截词后命中不增加的保留原词；截词记录在 `wordAudit.truncation`。Europe PMC 的短语内不截词，并在检索式说明中提示 | `pipeline.js`（`truncatable`、`truncationGroups`）；页面 `applyTruncation`、`freeText` |
| 检索式为一条嵌套的布尔表达式 | 分序号排列（负责人决定，2026-12-15）：每个检索词或主题词一行，每个 OR/AND 组一行，限定和过滤器各一行，最后一行组合；PubMed、Europe PMC、Embase、Scopus、Web of Science、Cochrane 用 #1，Ovid 用 1，EBSCOhost 用 S1。运行检索、计数和召回核对时由最后一行展开为单条检索式（引号内的 # 不展开，引用不存在或靠后的行时报错）；Scopus 和中文数据库不能组合行，说明中给出单条检索式 | 页面 `lineLabel`、`unwrapGroup`、`executableQuery`、`compileBooleanPlan` |
| Search words 需逐个添加元素、提取关键词、再点 Generate 扩展检索词 | 只勾选（负责人决定，2026-12-15）：Search words 与 Databases 一样按框架列出元素，勾选即可，没有纳入规则的元素不能勾选；删除 Add criterion、关键词提取、扩展检索词面板及其 Generate/Stop、检索词文件上传。检索词在 Search strategies 的 Generate 中生成；元素的纳入规则或框架未变时沿用已生成的检索词，生成不出检索词的元素报错并点名 | 页面 `wordElementChoices`、`selectWordElement`、`renderConcepts`、`generate`、`wordRuleKey` |
| 检索词只来自纳入标准和模型 | 参考 Cochrane 系统评价的检索式（负责人决定，2026-12-15）：Cochrane Library 拒绝程序访问，改为在 PubMed 找主题相关、开放获取的 Cochrane 系统评价，从 PMC 开放获取数据集（AWS pmc-oa-opendata）读取其检索式附件（…-SUP-…-searchStrategy.html）或附录；只保留与所选元素相关的检索块，同一行只保留一次。服务器动作 `cochrane-strategies`。模型第二次调用（`search-extract` 的 reference 模式）只为核心元素给出这些检索式使用的词，每个词须逐字引用检索式中的一行；页面核对引用（截词、邻近运算符、MeSH 行按词匹配），邻近短语中的单个词交作者决定。所用综述、查询和来自检索式的词记录在 `wordAudit.cochrane`；查不到或网络失败时照常生成并注明 | `tools/cochrane_reference.py`；`search_extract.py`（`REFERENCE`）；`pipeline.js`（`strategyNames`、`part_of_proximity`）；页面 `cochraneStrategies`、`fillConceptWords` |
| 自己写的检索式点 Generate 会被覆盖 | 使用作者自己的检索式（负责人决定，2026-12-15）：在 Search strategies 框里输入或修改的检索式作为作者检索式保存；点 Generate 时不调用模型、不改动检索词，只把每个所选数据库的 Limits 接在后面（分行检索式加一行限定和一行组合，单条检索式用 AND 连接），总是基于原检索式，不会重复追加；不同数据库之间不转换语法，并在说明中提示。可点 Use Search words instead 改回按元素生成。检索时照常合并分行并执行 | 页面 `withLimits`、`userStrategyText`、`canGenerate`、`generate` |
| 中文标准由模型直接生成英文词 | 先由本地模型翻译（翻译只用本地模型），GPT 不翻译 | 页面 `translateSearchInputs` |
| 本地模型决定布尔结构（哪些 OR、哪些 AND） | 程序按标准建布尔计划：元素内 OR，元素间 AND，标准写明“A 或 B”的元素合为 OR 组，验证过的设计过滤器以 AND 连接（方案四-3）；各库语法、限制和过滤器仍用原来的编译器 | 页面 `criteriaBooleanPlan`、`machineStrategies` |
| PubMed 最多取前 10,000 条；Europe PMC 只按页取 | PubMed 超过 9,999 条按出版日期分片，EFetch 每批 200 条，每批保存检查点，核对报告总数、分片标识并集与已保存记录，一致才标记 Complete，否则 Partial 并写明缺口，Continue 续传；Europe PMC 游标续传（方案四-4） | 页面 `retrievePubmed`、`retrieveEpmc`；`app/search/sources.js`（`runPubmed`、`runEuropePmc`）；`pipeline.js`（`reconcile`） |
| 已知文献检查只报告命中比例 | 相对召回：是否收录、是否命中，漏检时指出是哪个元素块漏掉（方案四-3 验证） | 页面 `checkRecall`；`sources.js`（`validatePubmed`）；`pipeline.js`（`recall`） |
| 草稿只存浏览器 | 草稿同时存 Firestore `projects/{pid}/search/current`，换设备可取回；文献记录仍存浏览器 | `app/search/cloud.js` |

## 方案中尚未接入页面的部分

`app/search/pipeline.js` 和 `sources.js` 已实现并有测试，但原页面框架里还没有对应的操作位置，待负责人决定是否加入：

- 试检（Q1 减 Q0 的差集与逐篇判定，方案四-2）：`trialQueries`、`trialDiff`、`trialSide`。
- 独立验证文献的登记与按研究隔离（方案二、九）：`leakage`。
- Ovid Embase 的检索式，以及 Ovid、Embase、CENTRAL 外部运行后回填执行式、日期和命中数（方案四-4）：`compile` 支持，页面仍用原来的导入。
- PRISMA-S 导出（方案七）：`prismaS`。

## 与方案的其他差异

- Emtree 没有公开接口：Embase 只用自由词，提示在库内核对。
- 三个字符以内的缩写一律交作者（程序新增的保守规则）。
- 未使用 EDirect；单日超过 9,999 条时报错，要求按其他字段拆分。

## 验证（2026-12-15）

- 程序测试：`tests/search/v2-pipeline.cjs`、`v2-sources.cjs`（固定模拟的 NCBI 和 Europe PMC 响应，含 10,001 条分片、缺口和续传）、`v2-background.cjs`；服务器 `tools/test_search_extract.py`。
- 原页面端到端（真实 GPT、MeSH 和 PubMed，合成问题）：清除旧数据并保留备份；三个元素的关键词提取；扩展检索词约 26 秒（未采用的 PsA、Cosentyx、Taltz、RCT 列在元素下方）；检索式由标准的布尔计划生成；PubMed 运行取回 634 条并对账一致。
- 真实服务（合成问题“secukinumab 治疗银屑病关节炎”）：GPT-6 Luna 一次提取约 12 秒；MeSH 核对、PubMed 试检（Q0 694、Q1 695）、验证检查和正式检索均为真实请求；PubMed 报告 693 条、取回 693 条，对账一致，跨来源去重后 692 条交给筛选工具，筛选工具的 Choose source 可见。这只是功能验证，不是召回评估。
- 真实运行中发现并已处理：纯人口学的人群元素（“Adults”）进入主检索、人群由疾病元素表达时误报核心概念缺失、同一主题词重复、仅大小写不同的词重复（均有回归测试）。
- Firestore 规则经 `firebase deploy` 编译并部署。

## 状态

框架完成，评估未完成。方案第十一节的评估主题、留出文献、独立核实人和验收门槛待负责人决定。
