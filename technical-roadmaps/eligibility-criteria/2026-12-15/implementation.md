# Eligibility criteria v2 · 实施记录（2026-12-15）

方案原文：[plan-v2.html](plan-v2.html)（纳排标准生成工具技术方案 v2）。旧方案、旧流程图、旧规格书和旧评估记录已按负责人要求删除，可从 git 历史找回（提交 `86cab35` 之前）。

## 负责人当天的决定

| 事项 | 决定 |
| --- | --- |
| 翻译 | 仍用本地模型。方案第三节写由 GPT 翻译，与“所有翻译只用本地模型”的底层规则冲突，按底层规则执行（`tools/translation_policy.py`）。 |
| 保存 | 存 Firestore。筛选工具的数据其实在浏览器本地，方案第七节“与筛选工具同一机制”的前提不成立；改为新建 `projects/{pid}/eligibility/current`。 |
| 数据外发（第十一节第 1 项） | 允许。默认用 GPT-6 Luna；GPT 不可用时自动改用本地 Gemma。 |
| 另一会话未提交的改动 | 作废。补丁备份在服务器私有目录 `private/eligibility-backup-20261215/`。 |

## 方案步骤与代码

| 方案 | 实现 |
| --- | --- |
| 1 准备原文 | `app/eligibility/pipeline.js` 的 `locate`。逐字查找；找不到时依次放宽：Unicode 兼容字符（PDF 合字）、引号和破折号、软连字符、空白和折行、行尾连字符拼词、大小写。位置为 Unicode 码位。附件读取和图片转写沿用页面原有代码，图片转写用本地模型。 |
| 2 登记条款 | `registerClauses`。不调用模型。识别“纳入/排除标准”小节、字段小标题、列表项和含纳排动词的句子，登记纳入、排除、允许的备选项、豁免和研究问题句。小节只管辖其列表。 |
| 3 GPT 提取 | 服务器 `tools/eligibility_extract.py`，页面经现有网关以 `eligibility-extract` 请求。模型 `gpt-6-luna`（OpenAI 没有更细的日期快照；返回的模型名与之不同即报错），strict JSON Schema，`reasoning_effort: medium`。该模型只接受默认温度，无法设为 0。提示词与结构放在服务器上。错误记录本每次最多给两条提示。 |
| 3 失败处理 | 输出不可读时重试一次；仍失败则本次生成失败，已保存的标准不变。网络错误、429 或 5xx 时改用本地模型（`fallback_reason` 记入记录）。配置 `private/eligibility-criteria.json` 的 `"extractionProvider": "local"` 可强制本地。 |
| 4 程序核对 | `checkCandidate`。引文必须找到；数字双向一致（不新增、不遗漏）；比较符（≥、>、≤、<、区间）一致；单位一致；否定一致（排除条款改写成正向纳入视为等价）；例外不得丢失；字段须在所选框架或研究设计、语言、发表时间、其他之内。`verbatim` 标记与原文不符时按原文修正并记为 `repaired`。 |
| 5 完整性 | 登记条款至少 40% 的文字被候选引文覆盖才算已表达。仍缺的条款定向补提一次，补提结果同样经过第 4 步。之后仍缺的作为“缺项”交作者，并使交接门槛不通过。 |
| 6 分流 | `route`。核对通过且无歧义、无冲突的生效；歧义、冲突（同一字段方向相反或数值界限不相容）、引文所在句子写明“待定/to be determined”、核对未通过、缺项都交作者。只有引文在原文中完全找不到、且与任何登记条款都对不上的候选被丢弃，记入 `dropped`。 |
| 7 作者确认 | 页面原有的确认卡片：✓ 接受（或选一种读法、选冲突中的一方）、× 舍弃、Apply 改写。决定立即生效，不调用模型；非英文的改写由本地模型译成英文。 |
| 7 Description | `renderDescription`，由生效规则按字段生成，不调用模型。关注结局只写入 Description；只有原文要求研究报告的结局才成为筛选条件。程序规定：只有结局可以是“关注”，其他字段被标为关注时一律按资格条件处理。 |
| 7 双语 | GPT 按原文语言写候选，程序在原文语言内核对；英文标准由本地模型翻译。原语言版由页面再用本地模型生成。中文标记为 `zh-Hans` 或 `zh-Hant`，保持原文的简繁。 |
| 8 交接门槛 | 沿用 `app/eligibility-library.js`：缺项、待作者确认、验证失败、问题被修改时下游不读取。 |
| 第七节 保存 | 浏览器为工作副本；`app/eligibility/cloud.js` 在每次保存后两秒同步到 Firestore，打开页面时比较：服务器副本更新则采用，本机在上次同步后有更新的改动则上传本机。Clear 同步清空。规则见 `../../../firebase/firestore.rules`（`eligibility/current`：成员可读，所有者和编辑者可写，服务器时间戳，大小上限）。 |
| 第八节 评估集 | `tools/evaluate_eligibility_v2.cjs`（run / propose / score），说明见 [docs/eligibility-evaluation/README.md](../../../docs/eligibility-evaluation/README.md)。 |

## 与旧实现相比删除的部分

Jev（TypeSafe）逐条复核、混合复核与作者回答解读、旧的抽取/规范化/引擎/方法学模块（`engine.js`、`model.js`、`methodology.js`、`domain.js`、`registries.js`）、服务器的 `eligibility_hybrid_*`、`eligibility_transport`、`eligibility_legacy_citations`、旧评估脚本和依赖它们的测试；页面中不再调用的旧抽取与综合代码。

## 验证（2026-12-15）

- 程序测试：`tests/eligibility/v2-pipeline.cjs`（步骤 1、2、4、5、6 和 Description）、`tests/eligibility/v2-background.cjs`（编排、补提、作者决定、交接门槛四种情况、作者修订不被覆盖、失败保留原标准、服务器副本同步），`tools/test_eligibility_extract.py`（固定模型、结构化输出、重试、回退）；页面行为测试 `tests/eligibility/*.cjs` 与 `tools/test_eligibility_*.cjs`。
- 真实模型：两个合成问题（英文、中文）经本地服务器和 GPT-6 Luna 跑通，各约 5–13 秒；浏览器中完成生成、待确认、改写、交接和原语言版。这只是功能验证，不是准确率评估。
- Firestore 规则经 `firebase deploy --dry-run` 编译通过；本机没有 Java，未运行规则模拟器测试。

## 状态

框架完成，评估未完成。方案第十一节第 2、3 项（评估集的综述问题与两位参考标准制定者、各指标的通过标准）尚待负责人决定；阶段 6 的冻结测试集评估因此未做。阶段 3 要求的 GPT-6.2 Sol 对照运行也需要开发集。

## 页面调整（2026-12-15，负责人要求）

- 不再显示 Review topic，英文版、原语言版和 Word 导出都去掉。主题仍保存在标准中，供检索式和筛选工具使用。
- 框架改为 Criteria 标题旁的标签。原语言版与英文版改用 English / 原语言 切换，不再上下堆叠；选择按项目记住。Word 导出仍包含两种语言。
- 两栏宽度约为 2:3，以标准为主。机器生成时左栏随页面停留，输入框高度适中；手机宽度下改为单栏。
