# DECISION_LOG

方法学决定记录。状态：`proposed`（待批准）/ `approved`（用户批准）/ `superseded`（被替代）/ `unresolved`（缺失，未定）。

---

## 2026-12-21 · 全文筛选引擎改为三模型 + JEV + 29 路径（《LLM辅助全文筛选方案.pdf》）

**状态：approved（用户 2026-12-21 当面确认分步实施）。实现：进行中。**

### 决定
Full-text assess 的 Pilot assess 与 Main assess 共用同一条全文筛选流程，按方案 PDF 重建后端判断引擎；**前端布局与呈现保持不变**（沿用本会话已做的 chips + 复核弹窗 + 记录卡片，卡片内改为展示三模型逐条判定与 JEV 裁定）。

- 三模型：模型 A = GPT `gpt-6-luna`（独立盲筛）、模型 B = DeepSeek `deepseek-flash`（独立盲筛）、模型 C = JEV `jev-1.14.0`（评审与裁定）。解构 = MinerU（本机，PDF→Markdown）。翻译 = 本机 Ollama Gemma 4 (31B)。版本固定，返回版本与登记不符即停。
- 流程：P1 PDF 预检（程序）→ 本地解构为 Markdown + P2 质检 → GPT/DeepSeek 读同一份 Markdown、逐条给结论(符合/不符合/未报告)+原文引句+页码（互不可见）→ 程序逐字核验引句 → 按两模型结论分三路 → JEV 先独立判断、再核对两份理由裁定 → **29 条路径**。
- 29 路径去向：**6 直接纳入 / 9 排除 / 14 转人工**（见 PDF 第五节表；已在 `app/fulltext-ensemble.js` 实现，`tools/test_fulltext_ensemble_routes.cjs` 逐条覆盖）。
- 通用规则：① 结论依赖"未报告"的一律转人工；② 排除必须有一条通过核验的"不符合"引句（GPT/DeepSeek/JEV 均可），否则转人工；③ 一条标准经确认不符合即排除，不受其他标准"未报告"影响。
- 信心：高 = 裁定有明确原文支持且引文通过核验；中 = 仅来自推断；低 = 全文未报告关键信息或引文未通过核验。JEV 概率只记录，不参与分流。
- 人工只做两件事：判断全部"转人工"文献；对自动排除抽检固定 10%（按路径分层）。直接纳入不经人工（错误纳入留待数据提取阶段，保留"退回排除"通道）。
- Pilot assess：对随机抽取测试集运行，计算敏感度、Clopper–Pearson 95% CI 与单侧 95% 下限、证据丢失率、MCC/加权 MCC（漏检 10 倍权）、工作量节省等；可多轮，每轮抽未用过的文献；错误分析经 GPT-6.2 Astra 提炼 3–5 条写入 Screening notes（只细化判断，不改标准/提示词）。
- Main assess：对全部文献运行；转人工交人工定案；排除抽检 10%；输出最终纳排清单、正式筛选报告（Excel：Summary / Included·Excluded·Manual / Exclusion reasons / Records / Preflight·Parsing QC / Spot check / Models·Registration）、PRISMA 计数。

### 已交付（阶段 1 契约 + 阶段 2）
**确定性层（可单测、可审计，无模型调用）：**
- `app/fulltext-ensemble.js` — 确定性 29 路径分流分类器，`decide(input)` 返回 `{path, destination, confidence, reasonCriterion}`。
- `app/fulltext-ensemble-assess.js` — 适配器：把三模型全文原始输出转成 `decide()` 输入；程序**逐字核验**每条引句是否出现在全文 Markdown 中（quoteOk），对两模型一致标准判定 consistent/contradictory/quote_unverified，接 JEV 独立判断与逐条裁定；落实通用规则②（无通过核验引句的"不符合"降级为转人工）；P1/P2 与模型无效短路转人工。
- `tools/test_fulltext_ensemble_routes.cjs`（29 路径逐条）、`tools/test_fulltext_ensemble_assess.cjs`（逐字核验、降级、短路、端到端路由）均通过。

**模型调用编排层（阶段 2 后端，镜像已验证的 `screening_ensemble.py`）：**
- `tools/fulltext_ensemble.py` — GPT/DeepSeek 各读同一份全文 Markdown 逐条给 met/not_met/missing+引句+页码（互不可见）；JEV 独立判断 + 对争议标准逐条裁定 + 两模型一致时核对联合结论；版本锁定 `fulltext-ensemble-v1`；复用同一 `private/screening-ensemble.json` 配置与 JEV `/systemone` 管线与线程模型。返回原始结构交前端适配器。
- `tools/local_model_server.py` — 分发 `fulltext-ensemble-config` / `fulltext-ensemble-run`。
- **此后端层无法在开发环境对真实模型执行**（无密钥、无运行后端），且依赖未决前提②。按成熟模式忠实实现，须真机验证后方可启用。

**尚未改动**：`full-text-screening.html` 与线上行为未变（现仍为单模型两次阅读）。全部现有全文测试套件通过，无回归。

### 未验证的前提（PDF 第十节自陈，`unresolved`，实现与上线前须逐一确认）
1. **MinerU 本机部署**：当前**未部署**。本轮决定：解构暂用现有 PDF→文本解析（pdf.js + embeddinggemma），P1/P2 质检按 MinerU 输出契约先建好、预留接口；MinerU 部署后再接。待确认：MinerU 对本项目文献表格解析质量（用 10–20 篇实测，关口一）。
2. **DeepSeek/JEV 对全文可用**：现有集成引擎（`tools/screening_ensemble.py` + `app/screening-ensemble.js`）只读 title+abstract，需扩展到发送全文 Markdown；JEV 在 64K 默认 / 262K 长上下文下仍能给**可逐字核验**的引句（关口二，PDF 说未验证）。262K 长上下文为实验性选项，试筛测试集须含长文献。
3. **全文上传授权**：全文 Markdown 会发送给 GPT、DeepSeek、JEV 的云端服务。本项目默认全部文献允许上传，由项目负责人确认，并登记在正式筛选报告的 Registration 中。

### 待实现（分阶段，按 PDF 第九节阶段 0–5）
- 阶段 1：P1 预检各项 + 解构两模式 + P2 判定（MinerU 输出契约先行，解析暂用现有）。**部分**：P1/P2 已在适配器/后端预留短路；预检各项与 P2 质检判定待实现。
- ~~阶段 2：GPT/DeepSeek 逐条全文判定 + 程序逐字核验 + JEV 独立判断与裁定 + 信心推导 + 版本锁定（后端）~~ **代码已交付（见上）**；长上下文真机验证 = 关口二，未决。
- 阶段 3（**待真机验证后进行，不盲目上线**）：把 29 路径接入全文页，替换现单模型两次阅读。接线点已固定：
  - `readReport()`（约 `full-text-screening.html:1469`）：provider=typesafe 分支改为 POST `action:'fulltext-ensemble-run'`（送全文 Markdown + passages + protocol），结果经 `app/fulltext-ensemble-assess.js:assess()` 得 `{path,destination,confidence,verdicts}`。
  - `ftDecision()`/`finalOf()`：以 assess 的 destination/verdicts 取代单模型 include/exclude/unclear 合并；`workspace.full.ai/ai2` 两次阅读结构改为三模型 + JEV 一次评估（数据结构变更，**前端 chips+弹窗+卡片布局不变**）。
  - `reportCard()`（约 `:1714`）：卡片内展示 GPT/DeepSeek 逐条判定 + JEV 裁定 + 路径/信心（沿用现有卡片样式）。
  - 配置/版本锁：页面启动时拉 `fulltext-ensemble-config`，模型/版本与登记不符即停（照 title-abstract 的 `screening-ensemble-config`）。
  - 完成后须 bump `criteria-release-N`（7 处 + json）并跑全套全文测试。
  - 另加：转人工复核界面（对照原始 PDF）、自动排除 10% 分层抽检、Excel 报告的三模型/JEV/抽检/预检页。
  - **前置**：关口二确认（DeepSeek/JEV 全文长上下文可给可逐字核验的引句）+ 对运行中的后端做 10–20 篇真机端到端测试。两者满足前不替换线上引擎、不 bump。
- 阶段 4：Pilot assess 多轮 + 指标 + 错误分析写 notes。
- 阶段 5：Main assess 全量 + 人工 + 抽检 + PRISMA + 正式报告。

### 当前全文页现状（被替换对象）
`full-text-screening.html` 现为**单模型两次阅读**（`action:'screen'`，ai/ai2），无三模型、无 JEV、无 29 路径。引擎替换时底层数据结构改变，但前端沿用 chips + 弹窗 + 卡片呈现。
