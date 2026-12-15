# Search strategy v2 · 实施记录（2026-12-15）

方案原文：[plan-v2.pdf](plan-v2.pdf)（检索策略工具技术方案）。旧工具的页面、流程图、旧测试和流程图生成脚本已按负责人要求删除；备份在服务器私有目录 `private/search-backup-20261215/`，也可从 git 历史找回（本次提交之前）。

## 负责人当天的决定（方案第十一节）

| 事项 | 决定 |
| --- | --- |
| 模型通道与数据外发 | 允许。默认 GPT-6 Luna；不可用时改用本地 Gemma 并记录原因。翻译仍只用本地模型。 |
| 保存 | 策略存云端，记录存本机：输入与策略快照、决定、运行标识、批次和游标存 Firestore `projects/{pid}/search/current`；文献记录留在浏览器 IndexedDB（可能上万条，超出 Firestore 单文档上限），筛选工具照旧读取。 |
| 旧数据 | 全部清空重来。新页面首次打开项目时，把该项目旧工具的检索词、检索式和检索结果复制到浏览器的备份库 `aimstep-search-legacy-backup`，再从旧位置删除；页面显示一次说明，可下载备份。筛选工具中来自旧检索的记录随之消失，来自文件导入的记录不受影响。 |
| 评估集与门槛 | 以后定。先完成框架，状态为“框架完成，评估未完成”。 |

## 方案步骤与代码

| 方案 | 实现 |
| --- | --- |
| 二 输入：已确认的研究标准 | `P.inputFromEligibility`：读取纳排工具 v2 的结构化记录（稳定条款 ID、字段、方向、英文文本、原文措辞、引文和来源版本）；手工标准按行转为条款。上游有未决条款时沿用 `criteriaHandoffBlock` 阻止接入；标准变化后页面提示重新接入。 |
| 二 输入：作者直接输入 | `P.inputFromAuthor`：粘贴的标准按行登记，识别 Inclusion / Exclusion 标题，作为独立来源保存（来源 `AUTHOR`）。 |
| 二 输入：开发种子与独立验证文献 | 页面分两处登记（PMID 或 DOI、研究、理由）。种子取回题名、摘要和索引词，可进入提示；验证文献只在冻结后用于 PubMed 检查，从不进入模型、翻译或词汇发现。`P.leakage` 按研究和报告标识阻止跨集合泄漏。 |
| 二 输入：检索范围 | 平台、覆盖期、语种限制及其依据、作者词、补充来源。有限制而无依据时正式运行被阻止（`limit_without_basis`）。 |
| 三 模型与运行环境 | `tools/search_extract.py`，动作 `search-extract`：固定 `gpt-6-luna`、strict JSON Schema、`reasoning_effort: medium`、服务商默认温度；返回的模型 ID 与配置不符即报配置错误；结构无法解析时同模型重试一次；网络错误、429 或可重试 5xx 时改用本地模型并记录 `fallback_reason`。 |
| 三 翻译 | GPT 不翻译（提示中明确禁止，schema 不含 translation 关系）。非英文标准在提取前由本地模型译成英文（步骤名 `translate_search_criteria`，受 `tools/translation_policy.py` 约束），原文措辞保留。 |
| 三 调用边界 | 同一输入版本一次常规提取；核心条款（人群、疾病、干预、暴露、概念、现象）无元素覆盖时只对这些条款补提一次；仍缺失的列为“No element covers”交作者。 |
| 四-1 标准接入与检索元素 | `P.checkAnswer`：元素引文须在所属条款中找到，否则（且无有效条款 ID）丢弃并记入 dropped；词项逐条定位引文、检查否定、歧义和短缩写。元素默认用途：纳入的人群、疾病、干预、暴露、概念进入主检索；对照、结局、设计、排除条款留给筛选，作者可改为主检索、仅试检、NOT 或设计过滤器。 |
| 四-2 词汇扩展与外部核对 | `S.meshLookup`（NCBI MeSH 库，精确匹配主题词或补充概念及其入口词）；主题词按 [mh]/[nm] 使用，入口词作为有据的自由词（`groundOnEntryTerms`）。试检 `P.trialQueries` + `S.trialSide`：Q0 为不含候选词的冻结策略，Q1 在同一概念块加入候选词，报告 Q1−Q0 的记录数、作者判定的合格、不合格和待判数；两侧未取全时标为“未核实”。 |
| 四-3 布尔规划与数据库编译 | `P.buildTree`：概念内 OR，必需概念 AND，备选元素按原文分组为 (A OR B)；NOT 只在作者把元素设为 NOT 后使用。`P.compile`：PubMed、Europe PMC、MEDLINE (Ovid)、Embase (Ovid)、Embase.com、Cochrane CENTRAL 的字段、截词和主题词语法，逐行输出；随机对照试验过滤器只用 Cochrane 验证版本（PubMed、Ovid MEDLINE、Embase.com），CENTRAL 不加。核心块在某平台无法表达时该平台只能保存草稿。 |
| 四-3 验证 | `S.validatePubmed` + `P.recall`：先按标识核实是否收录、是否在覆盖期内，再报告 n/N 和每篇未命中的原因（未收录、超范围、被哪个概念块漏掉）。验证集为空时允许执行并标明“Relative recall not assessed”。 |
| 四-4 检索执行 | `S.runPubmed`：ESearch 取总数；超过 9,999 条按出版日期递归二分为互不重叠的分片；EFetch 每批 200 条；每批后保存检查点；`P.reconcile` 比较总数、分片标识并集与实际保存的记录（重复、未返回、未保存），一致才标记完成，续传时重新检索全部分片。`S.runEuropePmc`：游标分页，source:id 唯一键，游标不再前进时保留部分结果并可续传。 |
| 四-4 其他来源 | Ovid、Embase.com、CENTRAL：页面给出平台检索式，作者在原平台运行后回填实际执行式、日期、命中数并导入导出文件（RIS、.nbib、CSV、TSV）。试验注册平台、引文追踪、参考文献检查等补充来源分别登记方法并导入记录。 |
| 四-4 交接 | `P.dedupe`：跨库按报告去重（PMID、DOI、规范化题名+年份）；共享试验注册号的报告保留为不同记录并互相关联。记录写入 IndexedDB `aimstep-search-results`（筛选工具的 Choose source → Search strategy 读取），每次运行一条记录，部分完成的运行在页面上持续显示缺口。 |
| 五 候选数据结构 | 词项保存所属元素、原文依据（来源 ID、类型、引文及起止位置）、关系、词表结果（类型、ID、标签、核对时间）、作者决定、运行标识和实际模型 ID；纯模型建议的来源为空，待补证。 |
| 六 分流规则 | `P.route`：可用、交作者、待核来源、未评估、已舍弃；舍弃须填写理由，决定保存词项、理由、时间与操作者。 |
| 七 页面、导出与保存 | 页面依次为标准与元素（含词表和试检）、策略与验证、执行与交接。执行状态：待执行、运行中、已暂停、部分完成、完成、失败。冻结策略为不可变快照（`B.freeze`）；作者编辑后策略解冻，需重新编译；迟到的模型回复按运行标识隔离（`P.acceptReply`）。导出：策略 JSON、PRISMA-S 文本报告、记录 RIS/CSV。 |
| 八 评估集 | `tools/evaluate_search_v2.cjs`，说明见 [docs/search-evaluation](../../../docs/search-evaluation/README.md)。 |
| 九 错误记录本与测试 | [error-notebook.md](../error-notebook.md)；五个规定用例在 `tests/search/` 中用固定的模拟服务响应验证。 |

## 与方案的差异和尚未实现的部分

- Emtree 没有可用的公开接口：Embase 两个平台的概念块只用自由词，并提示在 Embase 中核对 Emtree；模型声称的 Emtree 词保持“未评估”，作者确认后才使用。
- 自动的验证检查和试检只在 PubMed 进行；其他平台的收录与命中由作者在评估文件中记录。
- 使用 NOT 或新增必需概念前的“宽式比窄式多检出记录”检查尚未自动化：页面要求作者明确把元素设为 NOT，但没有自动给出差集。这是后续工作。
- 三个字符以内的缩写一律交作者确认，这是程序新增的保守规则（方案只写“缩写多义”）。
- 未使用 EDirect；超过 10,000 条时用出版日期分片，单日超过 9,999 条时报错并要求按其他字段拆分。

## 验证（2026-12-15）

- 程序测试：`tests/search/v2-pipeline.cjs`、`v2-sources.cjs`（固定模拟的 NCBI 和 Europe PMC 响应，含 10,001 条分片、缺口和续传）、`v2-background.cjs`；服务器 `tools/test_search_extract.py`。
- 浏览器端到端（模拟模型与 NCBI）：接入标准、清除旧数据并保留备份、生成、选择读法、试检、接受、编译、验证 2/2、PubMed 运行并对账、交接 32 条记录。
- 真实服务（合成问题“secukinumab 治疗银屑病关节炎”）：GPT-6 Luna 一次提取约 12 秒；MeSH 核对、PubMed 试检（Q0 694、Q1 695）、验证检查和正式检索均为真实请求；PubMed 报告 693 条、取回 693 条，对账一致，跨来源去重后 692 条交给筛选工具，筛选工具的 Choose source 可见。这只是功能验证，不是召回评估。
- 真实运行中发现并已处理：纯人口学的人群元素（“Adults”）进入主检索、人群由疾病元素表达时误报核心概念缺失、同一主题词重复、仅大小写不同的词重复（均有回归测试）。
- Firestore 规则经 `firebase deploy` 编译并部署。

## 状态

框架完成，评估未完成。方案第十一节的评估主题、留出文献、独立核实人和验收门槛待负责人决定。
