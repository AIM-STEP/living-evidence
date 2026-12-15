# Pilot screening：自动生成、编辑与导入 Screening prompt

接口版本 `screening-prompt-v1`、生成器 `ai-four-sections-v1`，日期 2026-11-16。该功能调用工具现有 AI 服务理解当前已保存并启用的 Screening criteria，生成可查看、可编辑的执行提示词，供 TypeSafe/JEV 的标题摘要筛选使用。

## 用户操作

保存 Screening criteria 后，后台由服务器的 GPT 模型（gpt-6.2-astra，推理强度 medium，与 Generate 按钮同一四部分格式）自动生成标准化 Screening prompt 并保存，可在 Screening prompt 中查看、编辑后再保存。仅在尚无 Prompt、已清空或现有 Prompt 为未经编辑的 AI 生成稿时自动替换；手动编辑或导入的 Prompt 不被替换，只提示按新标准复核。

Pilot screening 标题旁依次提供 Eligibility criteria、Screening criteria、Screening prompt。

Eligibility criteria 不是编辑后两者的前置条件。没有上游标准时，Screening criteria 仍可打开，通过 Add criteria 添加、命名并保存纳排条件；不自动请求生成建议。Screening prompt 可先行输入、从本地导入、导出和保存，即使 Screening criteria 尚未保存。Pilot screening 只需已保存的 Screening criteria 或 Screening prompt 其中之一：只有 criteria 时使用固定指令“按下列纳排标准筛选”；只有 prompt 时把整个 prompt 作为唯一一条标准交给 JEV 逐条核对摘要原文；两者都有但 prompt 保存于标准修改之前时，须先复核保存 prompt。自动 Generate 需要有效的、已保存的 Screening criteria。稍后补充或修改标准后，自定义 Prompt 按原有版本保护要求复核保存。实际筛选依据已保存的 Screening criteria；没有上游标准时，向全文评估传递这些有效条件。

当前 Eligibility 工作区是标准内容的唯一自动来源；该弹窗本地导入或编辑通过共享事务先保存到当前工作区。Search strategy 历史快照、旧上传副本和未激活的生成模式不再作为空值回退，空白与删除都保持为空。Eligibility 弹窗也不从旧工作区补填空快照。Screening criteria 只恢复与当前标准版本匹配的保存配置；Clear 确认后立即保存空配置并移除生成建议缓存，不需再按 Save。保存失败恢复原工作区及可见草稿。仅有元素名称而无任何纳排规则的行不属于有效生成输入；没有有效 Screening criteria 时禁止生成 Prompt。

Eligibility criteria 弹窗提供 Clear，与旁边 Import from local、Edit eligibility criteria、Save 使用相同的文字按钮样式。确认清空后立即保存，无需再点击 Save；重新打开或刷新后保持为空。清空保留研究问题、附件与文献记录，旧标准及已有筛选结果按原有机制留存历史。保存的空标准会显式记录，不再回退加载旧标准；保存失败恢复原数据并提示错误，遇到并发标准变更时拒绝覆盖。普通编辑及导入仍需点击 Save 后生效。

嵌入预览启动及编辑均不得自动写入上游标准或标准库；只有独立 Eligibility 页面可以在启动时维护其标准库。弹窗打开时暂停源数据自动同步，避免重复去重和忙碌状态干扰操作。编辑器通过同源就绪消息初始化，无需等待字体、图片等完整加载；Clear 直接处理当前标准快照，不依赖嵌入编辑器加载成功。高度按预览内容测量，迟到的加载事件不得覆盖编辑或恢复已清空内容。操作被忙碌状态阻止时显示提示。

1. 可以先编辑两个弹窗；自动生成 Prompt 或开始筛选前，先保存 Screening criteria，保留本阶段需要判断的元素。
2. 打开 Screening prompt 时，编辑区显示已保存的 Prompt，状态行说明它是否已用于筛选（若保存时 Screening criteria 尚未保存或之后有改动，提示保存当前 Screening criteria 后再保存一次 Prompt）；没有已保存的 Prompt 时编辑区为空，Save 与 Export 暂不可用。点击 Generate、手动输入或本地导入可替换本次编辑区内容。Generate 重新读取已保存的有效 Screening criteria，再调用现有 `/api/eligibility/model` AI 服务。模型解释每一条当前标准，输出四部分：Role、Screening rules、How to use the rules、Assessment instructions。没有有效标准时不发请求；AI 失败或条件版本变化时保留草稿并报错，不以固定模板代替结果。等待期间可点击 Stop，停止后不应用迟到的响应。打开弹窗本身不删除后台已保存的执行指令。
3. 可直接编辑文本，或点击 Import from local 导入 `.txt`、`.md`、`.json`。JSON 支持字符串，或含 `text`、`prompt`、`instructions` 字符串字段的对象；本工具导出的 JSON 可往返导入。文件最多 1 MB，提示词最多 20,000 字符。
4. Generate 请求 AI 根据当前标准重新起草。点击 Export 打开 TXT / Markdown / JSON 格式菜单，选定后下载当前草稿；TXT 与 Markdown 保留提示词正文，JSON 另外携带版本及标准指纹。尚未保存的草稿不会自动生效。
5. Save 保存并应用当前文本。修改了实际指令时，旧 Pilot 和正式筛选结果归档，批准失效，需要重新预筛。保存本身不会调用模型或自动开始筛选。
6. Clear 与旁边按钮使用相同样式，立即清除当前草稿及后台已保存的 Prompt，重置导入文件、状态和导出菜单；重新打开或刷新后保持清空。显式清空标记阻止后台自动生成 Prompt，必须再次生成、输入或导入并 Save 才能恢复筛选。已有评估按原有机制归档，标准和导入记录保留；保存失败时恢复后台数据并保留当前草稿。

弹窗不显示生成原理说明、Execution preview 或归档机制长说明，这些机制继续在后台执行并记录。关闭或离开页面前，未保存修改会提示保留或放弃；解析或保存失败不会清空草稿。原始记录、已归档结果继续保留。

## 生成策略与研究依据

自动生成由真实 AI 请求完成，输入只有当前启用的 Screening criteria（稳定 ID、条件名称、纳入规则、排除规则），不发送 Eligibility criteria、研究问题、综述类型、框架标签、历史快照、旧 Prompt 或文献记录。模型撰写角色定位、逐条条件的语义解释、条件应用方法及评估说明。请求要求保留 AND/OR、否定、阈值、单位和例外，不新增疾病、年龄人群、研究设计、结局或排除规则；缺失或含糊的信息不得作为排除依据。

响应必须含四个字段，并按当前标准的 ID 完整对应；未知、重复、遗漏条件、空段落、超长文本、不合法 JSON，以及旧版研究元数据前言会被拒绝。最终“筛选规则”部分保留当前原始纳排文字，附上模型提供的解释；其余三个部分来自模型。本地格式化只保证结构及原文保留，不代表可以自动证明所有解释在语义上完全等价，因此仍需编辑、Save 及 Pilot 检验。生成结果保存生成器版本、模型标识、时间和条件哈希。没有有效标准或没有可用 AI 时不会生成替代文本。

2026-11-16 真实联调：恢复现有生成服务后，使用人工测试标准调用实际 `gemma4:31b-it-q8_0`，约 17 秒获得 HTTP 200，四部分及原始纳排条件通过生产验证器。请求 schema 避免不兼容的长字符串上限语法，长度限制仍由响应验证器执行。本次验证说明生成链路与结构可用，不代表真实综述筛选性能已验证。

输出直接以四部分开始，不再显示旧版总标题、研究问题、综述类型、两类框架、Eligibility criteria 原文堆叠或 `(not provided)` 占位前言。AI 生成只产生草稿；Save 才使其参与筛选。运行时只读取已保存的 Prompt，不再自动编译或补入默认 Prompt。旧版固定模板缺少当前 AI 生成版本与条件指纹时标为过期；原文本留存，但不能直接视为当前可执行版本。
- Homiar 等在持续更新的系统综述中迭代开发按标准提问的 Prompt，并在保留数据及后续更新中检验；这支持针对标准的问题、人工反馈与版本验证。[原始研究，2025-07-22](https://pmc.ncbi.nlm.nih.gov/articles/PMC12306261/)
- 2026-10-19 的模型—提示策略比较发现，召回、精确率/F1的最优配置不同，提示效果依赖模型和任务。因此不默认把长推理、自我反思或某种 few-shot 方案称为普适最优。[Research Synthesis Methods，PMID 42895556](https://pubmed.ncbi.nlm.nih.gov/42895556/)
- 2026 年的结构化提示教程使用针对标准的反馈及迭代优化，并在其他综述数据上检验；本实现沿用人工确认的纠错规则和带来源的示例。[原始研究，PMID 42543845](https://pubmed.ncbi.nlm.nih.gov/42543845/)

这些研究使用的模型、语料和标签不同，不能将其性能数字直接用于本工具/JEV。当前 Pilot 的一致率不是独立数据上的敏感度；本次没有完成真实文献性能标定。[完整研究记录](../.claude/context/artifacts/research-reports/screening-prompt-research-2026-11-16.md)

## 实际执行与标准优先级

```mermaid
flowchart TD
  A[已保存并启用的 Screening criteria] --> B[AI 理解条件并生成四部分 Prompt]
  B --> C[生成 / 编辑 / 本地导入草稿]
  C --> D[Save：绑定标准版本及 Prompt 指纹]
  D --> E[每篇报告附加标题摘要和已确认的相关纠错反馈]
  E --> F[TypeSafe：逐条件结构化判断]
  F --> G[TypeSafe：选择真实来源证据片段]
  G --> H[本工具校验条件名称和原文引文并汇总决定]
  H --> I[Pilot 人工评价与纠错]
  I --> E
```

TypeSafe `/v1/systemone` 使用共享 `state` 和逐问题 `instructions`，不是自由聊天返回文本的接口。[官方说明](https://api.typesafe.ai/redoc)

每次请求的 `input.screeningPrompt` 包含规则版本、提示词指纹与完整保存文本；`criteria` 始终是当前启用后的结构化标准；`record` 是当前报告，`reviewerCalibration` 是选出的人工确认反馈。新版连接器在两次 `/systemone` 请求中都携带 `state.screeningPrompt`，并在分类和证据选择问题中明确要求读取它。

为兼容仍运行旧版连接器的进程，相同文本也进入原有 `stagePolicy`，旧连接器已将该字段传入两阶段共享 state。新版返回 Prompt 版本确认；记录中的 `promptDelivery` 为 `structured-prompt` 或 `stage-policy`，说明实际传递路径。服务运行中的 Python 代码需要重启才会加载新版连接器；前端兼容路径不依赖重启，也不会静默只保存到展示框。

可编辑文本指导如何应用标准；当前结构化标准、阶段边界、固定返回选项和原文证据要求仍保留。系统不能自动识别所有语义冲突，用户应在 Pilot 核对导入/编辑内容的实际影响。添加或修改纳排条件应通过 Screening criteria。

仅对当前启用条件判断 `met / not met / unclear`。排除需要至少一项明确不满足的条件及当前报告的原文证据，缺少排除证据时保留为 Maybe；模型输出的未知条件不会成为排除依据。Include 与 Maybe 均继续进入全文评估。

## 人工反馈作为 Prompt 补充（2026-11-16）

本次实现的是上下文学习，不训练或更新 TypeSafe/JEV 的模型权重。基础 Prompt 继续由用户生成、编辑并保存；人工反馈形成独立的 `pilot-feedback-prompt-v1` 补充指令，追加到实际请求的 `stagePolicy`，并进入分类、证据选择两次 TypeSafe 调用。预筛选及正式筛选两种阅读顺序使用相同补充。

一轮全部人工评价保存完成后，按当前标准收集 Agree 与 Mistake。所有独立纠错说明均写入补充，重复说明合并并保留轮次和来源 ID；不受相关示例最多 4 条、选出规则最多 12 条的限制。Agree 作为正确判例进入记忆，按相关性选择示例，不把单篇文献的确认泛化为新纳排条件。未保存草稿、不完整轮次、过期或无效评价不会参与下一轮。本轮不使用尚在收集的本轮标签。

补充只解释当前启用的标准，不可增加年龄阈值、疾病、人群、研究设计等要求，也不能复制其他文献的事实或引文；与当前标准或其他反馈冲突时保留不确定。每轮冻结反馈快照，逐篇结果保存补充哈希、参与轮次、反馈来源和基础 Prompt 哈希。正式筛选使用批准时冻结的反馈；后续纠错使批准失效。基础 Prompt 在相同标准下编辑后仍保留已确认反馈，但归档旧结果并要求重新预筛；标准或源变更、明确清空 Pilot 则重置活动反馈。补充超过 24,000 字符时明确报错，要求整理已有纠错说明，不静默删除旧反馈。

## 判断、证据与汇总（`title-abstract-evidence-v2`）

每个启用条件都必须有判断；遗漏条件为 unclear，未知或已删除条件不参与判断。met 和 not met 均要求当前标题摘要中真实存在的原文引文。缺少、伪造引文时改为 unclear；同一条件出现相互矛盾的有证据判断时保留不确定。引文真实性校验不等于自动证明语义正确，仍需 Pilot 人工检验。

- 任一条件有证据 not met：Exclude。
- 全部启用条件有证据 met：Include。
- 其余情况：Maybe；不自动转换为 Include。

执行指令要求识别本文实际招募的人群和研究设计，不能将背景或综述纳入研究的特征当作本文特征。仅当当前标准要求 RCT 时，系统综述、RCT 的 Meta-analysis 或非随机研究才因研究设计不符而排除；不通过无条件关键词黑名单排除。

Pilot 显示并保存 Include、Maybe、Exclude。Agree 保留原判断；Mistake 必须选择一个不同的纠正判断并说明理由，AI 为 Maybe 时不默认翻转为 Include。正确率、一致率和 kappa 使用三分类；转入全文的召回率单独把 Include 与 Maybe 视为继续评估。正式筛选中，一次有证据的不满足不会被另一次无证据的 met 覆盖；同一条件出现两次有证据的直接矛盾则进入冲突处理。有效人工复核优先于 AI。

旧判断策略的结果与批准自动归档到 `decisionPolicyArchives`，需重新预筛。明确的旧人工纠错保留为补充记忆；旧版把 Maybe 显示为 Include 后得到的 Agree 不作为已确认纳入或正例沿用。归档和清空依赖结果使用同一次保存事务；失败恢复原状态，刷新后不重复归档。JSON 导出携带策略归档。

真实 API 合成样本测试：使用现有 TypeSafe 服务请求 `jev-latest`，实际返回 `jev-1.14.0`，连接器为 `typesafe-screen-v5`。儿童人群不符、系统综述及非随机研究为 Exclude；明确的成人 RCT 为 Include；缺少人群和设计信息为 Maybe。五条记录仅验证链路和这些边界案例，不是实际综述性能评估。

## Main screening 冲突复核与 Export（2026-11-17）

Main screening 继续处理其他文献时，已完成两次有效 AI 阅读或已有有效 Pilot 人工评价的报告仍可用 Yes/No 人工复核；源或标准变更、其他设置操作、未完成评估的报告及重叠人工保存仍受保护。No 要求排除理由。AI 刷新列表时保留正在编辑的理由、焦点和光标；成功保存清除对应已保存草稿，失败恢复原人工决定并保留重试内容，且不覆盖同期完成的 AI 阅读。页面 Conflicts 数字与队列只显示未解决项；保存后的记录进入 Yes 或 No 分类，完整 AI 分歧仍保留审计。后台 summary 保留 conflicts 总数和 conflictsResolved，并另提供 conflictsPending。

Main 的 Export 按钮打开格式菜单，直接选择 RIS、RevMan 兼容 RIS、CSV、BibTeX 或 JSON 下载，不再显示独立 Format 选择框。Records 的 Include/Exclude 范围选择保留；Include 仍包含 Yes 和 Maybe，未解决冲突不进入两类结果集合。菜单支持方向键、Home/End、Escape、Tab 和外部点击关闭；空集合禁用 Export。此更新不改变判断策略版本、不归档或重筛已有评估，也不启动额外模型调用。

## 版本与保存保护

- Prompt 绑定 `criteriaSig`、`stageSig` 及模块版本；指纹是确定性变化标识，不是密码学真实性验证。
- AI 生成、编辑和导入的保存版本均在标准变更后标为过期，保留原文；只有重新生成或明确编辑并 Save 后才可运行，不在后台自动改写。
- `screeningPromptSnapshot` 保存当前完整文本及指纹；`screeningPromptArchives` 保存变更前的筛选结果、标准、报告和 Prompt。源/标准变更归档也保存其对应 Prompt 快照。
- 保存筛选标准不会替用户生成 Prompt；启动预筛前核对明确保存的 Prompt 版本，准备阶段阻止重复启动。Prompt 变更后重置依赖结果并清除批准；原有批准也绑定 Prompt 指纹。Pilot 每轮和逐报告结果保留对应指纹，正式筛选继续使用同一规则。
- 弹窗打开时暂停后台自动刷新；Save 前重新读取上游内容并检查基准，发生并发标准变化时拒绝覆盖草稿。
- 保存失败恢复原工作区，未保存编辑内容仍留在弹窗。编辑文本通过 textarea/textContent 展示，不执行导入内容。
- 源数据及筛选结果的 JSON 导出均包含当前 Prompt 快照及 Prompt 变更归档；源数据 Export 仍保持原有完整去重集合的语义，因此重新预筛之前也能导出已归档记录。

## 验证

```sh
node tools/test_main_conflict_review.cjs
node tools/test_main_export_menu.cjs
node tools/test_screening_decisions.cjs
node tools/test_screening_workflow.cjs
node tools/test_screening_prompt.cjs
node tools/test_screening_prompt_workflow.cjs
node tools/test_screening_criteria_clear.cjs
node tools/test_screening_stages.cjs
node tools/test_screening_stages_save.cjs
node tools/test_screening_calibration.cjs
node tools/test_model_policy.cjs
node tools/test_screening_source_sync.cjs
cd tools && python3 -B -m unittest test_typesafe_model.py
```

新增检查执行实际页面函数及编辑器：每次打开空白、实际生成请求与模拟 AI 响应、四部分结构、缺项与旧前言拒绝、Stop 与失败保留草稿、导入、三种格式导出往返、菜单键盘与外部关闭、草稿隔离、失败回滚、标准并发变化、两种阅读顺序的 TypeSafe 请求，以及 Pilot → 人工评价 → 批准 → 编辑 Prompt → 归档并重新预筛。Python 检查验证两阶段请求均携带 Prompt、非法输入不发请求、无有效排除引文时保留记录。自动化回归以模拟模型响应验证流程；另使用五条合成记录完成上述真实 TypeSafe API 边界测试，未读取用户文献，也不据此声称真实综述性能。

旧 `test_pilot_ai_review.cjs` 仍缺少现有 `AIMScreeningCriteriaDialog` 测试替身，在修改前的 HEAD 页面也失败；新增完整页面工作流检查覆盖本次 Prompt 与 Pilot 集成。本环境此前没有可用的交互浏览器，视觉操作验收须与函数及部署文件核验区分。

## 试筛通过判定（2026-12-14 用户决定）

- 测试集中人工判为合格（Include 或 Uncertain）的记录数达到所需数（按文献库规模与估计纳入比例计算，例如 39 或 56 篇）时，沿用方案 §4.4：流程敏感度的单侧 95% 置信下限 ≥ 95%。
- 合格记录数不足所需数、但至少 29 篇时，改用敏感度点估计 ≥ 95%；判定文字注明“按敏感度通过”及当时的合格记录数和所需数。29 是无漏检时可证明敏感度 ≥ 90%（单侧 95%）的最小合格数，对应 2026 年 Systematic Reviews 工作流研究的召回率 ≥ 0.90 判定线（doi:10.1186/s13643-026-03397-2）。
- 合格记录少于 29 篇时不作判定（Not yet assessable），提示补抽记录或合并更多轮；不触发失败分析。
- Prompt、Screening criteria、三个模型版本、筛选策略版本和记录来源完全相同的各轮自动合并（Screening notes 在各轮之间本就持续更新，不作为合并条件），合并值显示在每个指标右侧；合并结果按同一规则判定，单轮或合并任一达标即通过。
- 风险说明：29 篇至所需数之间按点估计判定，证明力弱于下限判定；审核时应结合合格记录数与置信区间。
- 跳过试筛（2026-12-14 用户决定）：Test set 标题旁的 Skip pilot screening 经确认后直接开放 Main screening，不做三模型与人工金标准的对照验证；自动排除仍经 Main screening 的随机排除抽查（exclusion audit）核对。跳过记录在 Main screening 报告的 registration.pilotSkipped 中；Main screening 开始前可 Undo skip 恢复原测试集，Pilot 的 Clear 一并清除跳过状态。
- 人工批准（2026-12-14 用户决定）：完成至少一轮、结果未达通过标准时，右上角 Approve（位于 Skip 前）经确认后由审阅者批准该轮并开放 Main screening，沿用该轮的 prompt、标准、Screening notes 与模型。验证报告 Summary 标明 “Approved by the reviewer … (pass criterion not met)”，Main screening 报告记录 registration.pilotApprovedManually；Main screening 开始前可 Undo approval。
- 失败分析触发条件（2026-12-14 用户决定）：一轮试筛只要漏检至少 1 篇合格记录，且未通过、未经人工批准（包括合格记录不足 29 篇、暂不判定的轮次），即自动调用 GPT 分析并写入 Screening notes；无漏检的轮次不分析。
- 多轮补分析与综合（2026-12-14 用户决定）：当前轮结果显示后，之前已归档、漏检过合格记录且未通过、未批准、尚未分析的轮次自动补做 GPT 分析（只存入该轮，不逐轮写入 notes）。已分析轮次达到 2 轮或以上时，GPT-6.2 Astra（high）综合各轮的分析，写成一段 “Synthesis of N pilot rounds” 放在 Screening notes 末尾（只写判断记录的规则，不写团队任务；再次综合时替换旧段落）。综合认为当前 prompt 缺少、且多轮结果证明需要的通用规则，经 prompt 修订（不改纳入/排除条目、不放宽或收紧标准）后，在点击 Draw next test set 时先保存进 Screening prompt，再抽取下一轮；若期间 prompt 已被人工修改，则不写入。
- ~~全部轮次参考合并（2026-12-14）~~：已被下条替代。原规则：全部轮次合并只作参考，不用于通过判定。
- 标准条目修改建议（2026-12-14 用户决定）：已分析的轮次有新结果时，若使用 version 2 的 Screening criteria，GPT-6.2 Astra（high）判断漏检是否由某条纳入/排除条目的字面写法造成（人工的实际适用与条目字面不一致，模型按字面排除）；只有确属条目写法问题时，才提出该条的最小改写（不改研究问题、不新增条件），每次最多 5 条。模型本身、摘要信息不足、单篇特殊记录或疑似人工错误不提建议。建议显示在结果下方，由使用者逐条 Accept、Undo 或 Dismiss；已 Dismiss 的同一建议不再出现。接受的修改在点击 Draw next test set 时才写入 Screening criteria，Screening prompt 中相同原文同步替换后按新标准保存；找不到原文时提示人工核对 prompt。之前各轮保留其原有标准。
- 通过条件逐条显示（2026-12-14 用户决定）：Test result 下方列出全部通过条件——本轮单侧 95% 下限 ≥ 95%、本轮敏感度 ≥ 95%、同 prompt 合并轮次的这两项，以及人工批准——逐条给出数值和状态（Met / Not met / Not applicable 及原因）；任一适用条件达标即通过（规则不变）。Excel 验证报告 Summary 同步列出。
- Test result 综合全部轮次（2026-12-14 用户决定，替代“全部轮次参考合并”）：Test result 以同一记录来源下所有已完成并上传人工结果的轮次合并结果为主（不论 prompt、标准或模型），指标主值为全部轮次合计，右侧列出最近一轮及（如不同于全部轮次）同 prompt 合并值；全部轮次合并结果按同一通过规则判定，并与同 prompt 合并、最近一轮并列为通过条件，任一适用条件达标即通过。指标说明弹窗按全部轮次计算。方法学提示：早期轮次使用的 prompt 或标准与当前不同，其表现不完全代表当前配置。
- 只呈现总结果（2026-12-14 用户决定，修订上条）：Test result 移到 Earlier rounds 上方，只显示全部轮次合计的判定、指标和通过条件，不再显示最近一轮或同 prompt 合并的数值；有多轮时只由全部轮次合计结果判定是否通过（单轮或同 prompt 合并单独达标不再使试筛通过），仅一轮时以该轮结果判定；人工批准仍可开放 Main screening。当前轮次下方保留下载报告、稳定性检查、标准修改建议和下一轮 Test set。
- 指标格子固定布局（2026-12-14 用户决定，修订上条）：每个指标左侧为当前这一轮的数值，右侧为全部轮次整合值（“All N rounds”），此布局不得更改；判定与通过条件仍按全部轮次整合结果。指标说明弹窗按当前这一轮计算，并附全部轮次整合值。
- 通过条件依次判断（2026-12-14 用户决定，修订通过规则）：合格记录达到要求篇数时先看单侧 95% 下限 ≥ 95%；不达标时继续判断敏感度 ≥ 95%，达标亦判为通过（合格记录 29 篇至要求篇数之间仍只看敏感度，少于 29 篇不判定）。已向用户说明后果：下限 ≥ 95% 必然伴随敏感度 ≥ 95%，因此实际起作用的只剩敏感度 ≥ 95%，较 protocol 4.4 的下限要求明显放宽（例如 100 篇合格记录漏 4 篇、敏感度 96%、下限约 91% 也通过），用户确认采用。
- 通过条件清单不列人工批准（2026-12-14 用户决定）：Reviewer approval 不作为通过条件显示；Approve 按钮保留，人工批准仍可开放 Main screening。
- 验证报告覆盖全部轮次（2026-12-14 用户决定）：Download validation report (Excel) 包含所有已完成并上传人工结果的轮次。Summary 为全部轮次合计结果（与 Test result 一致）及通过条件；Rounds 表每轮一行（各轮单独指标与单轮判定）；Records 与 Missed 含全部轮次记录并标注轮次；Models 按全部轮次合计，版本列出各轮所用版本；Registration 每轮一列（抽样设置、模型、prompt、Screening notes、标准）；Notes 含各轮 GPT 分析、多轮综合和标准修改建议。
- 保留原始文件首列 ID（2026-12-14 用户决定）：导入检索结果文件时保存其首列 ID（CSV/TSV 为第一列，RIS 为 ID 或 AN 标签，NBIB 为 PMID）及列名；上传人工筛选结果时保存每篇记录在该文件首列的 ID 及列名（RIS 为 ID 或 AN）。验证报告 Records 与 Missed 表增加 “Import file ID (列名)” 和 “Human results file ID (列名)” 两列；测试集 CSV 末列增加 import_file_id。此前已导入或已上传的文件未保存该 ID，需重新导入或在新一轮上传后才有。
- Main screening 进度显示（2026-12-14 用户决定）：运行时与 Pilot screening 相同，显示 “Screening all records · 已完成 / 总数 records” 和进度条；跳过试筛或人工批准的说明不在页面显示，保留在 Main screening 报告（registration.pilotSkipped / pilotApprovedManually）；停止后不显示 “Stopped…” 提示，出错信息仍显示。
- 跳过试筛不显示说明（2026-12-14 用户决定）：Pilot screening 区域不再显示 “Pilot screening skipped on …” 说明，只在 Main screening 开始前保留 Undo skip 按钮；跳过日期记录在 Main screening 报告 registration.pilotSkipped 与 at。
- Screening source 只显示错误（2026-12-14 用户决定）：不再显示 “No local search records found…”、“At least 3 unique records…”、“Updating screening source…” 以及标准或 prompt 改动后的归档说明；只有真正的错误（如标准读取失败）仍显示。
- 去重摘要移入导出文件（2026-12-14 用户决定）：页面不再显示 “N records after deduplication. M possible duplicate pairs retained for screening.”。该提示写入导出：JSON 的 note 字段；BibTeX 文件开头的 @comment；重复记录 Excel 新增 Summary 表（提示、导入数、合并数、去重后记录数、可能重复对数）和 Possible duplicates 表；RIS（N1）与 CSV（Deduplication note 列）没有文件级说明位置，改为在涉及可能重复的记录上注明 “Possible duplicate of record #N …, retained for screening.”。只有可能重复、没有合并重复时仍不能导出重复记录 Excel（原规则不变）。
- Main screening 布局与导出（2026-12-14 用户决定）：“N / M assessed · 纳入 · 排除 · 待定”移到 Main screening 标题后；删除 “Main screening opens once the pilot passes, or after Skip pilot screening.”。全部记录都有最终决定后，面板只显示 “Download screening results ▾”，格式与 Pilot screening 的 Download test set 相同（CSV、RIS、Rayyan CSV、BibTeX），另含 Screening report (JSON)；每条记录写明决定（Include/Exclude）、决定来源（Models / Human review / Exclusion audit）和理由，CSV 含导入文件 ID。原 Records/Export 底栏在三模型筛选下隐藏。
- 四个文档只能在各自对话框中清除（2026-12-14 用户原则）：Pilot screening 下的 Eligibility criteria、Screening criteria、Screening prompt、Screening notes，只有打开对应对话框并点击其中的 Clear 才能清除；Screening source、Pilot screening、Main screening 的 Clear，以及任何后台流程，都不得清除它们（tools/test_screening_clear.cjs 守护）。
- Screening notes 的 Clear（2026-12-14 用户决定）：Screening notes 对话框 Save 旁增加 Clear，确认后清空并保存；如对话框打开期间 notes 被分析追加，则要求关闭重开后再清除。清空后已写入过的分析不会自动重新追加，新的分析仍会照常追加。
- 验证报告 Records/Missed 列（2026-12-14 用户决定，修订“保留原始文件首列 ID”）：删除 Round、No.、Import file ID、Human results file ID 四列；第一列 Record ID 取上传文件首列 ID——优先导入检索文件的首列 ID（导入时附在该记录上，与同行 title/year/DOI 来自同一条目；合并的重复条目列出各自 ID，分号分隔），其次人工筛选结果文件首列 ID（按记录 ID/DOI/标题匹配到该记录），都没有时用 AIM-STEP 记录 ID。
- 筛选提速（2026-12-14 用户要求，不改变任何筛选内容）：三模型筛选由“每批 4 条、等最慢一条”改为 8 条并发的滑动队列（一条完成即开始下一条，页面每 250 ms 刷新一次）；服务器端 JEV 的独立判断（本就不接收 GPT/DeepSeek 理由）与 GPT、DeepSeek 同时进行。每条记录的输入、模型、提示和判定规则不变。实测（本机、真实模型）每条平均 0.67 s → 0.30 s，8 并发无报错或限流。
- Main screening 完成后的下载（2026-12-14 用户决定，替代 “Download screening results ▾” 菜单）：全部记录有最终决定后，面板只显示 “Download screening report (Excel)”，格式参照试筛验证报告：Summary（纳入/排除数、三种去向、人工决定数、省下的工作量、试筛通过/批准/跳过、排除抽查结论与 N、R、K_min、n、p、随机种子）、Records（Record ID 为上传文件首列 ID，含最终决定、决定来源、理由及三个模型的判断与证据）、Exclusion audit、Models、Registration。
- Main screening 必须使用试筛登记的 prompt 与 notes（2026-12-14 用户原则）：Main screening 每条请求都使用试筛最近一轮（通过或人工批准的那一轮）登记的 prompt、Screening criteria 与 Screening notes（notes 为该轮首次运行时固定的文本），之后对 notes 的修改或追加不会进入 Main screening；prompt 或标准在试筛后被修改时，该轮不再是“当前”，Main screening 无法开始或继续，须重新试筛。跳过试筛时没有试筛登记，Main screening 开始时登记当时的 prompt、标准与 notes。由 tools/test_screening_ensemble.cjs 守护。
- Main screening 取消标题/摘要人工复核（2026-12-14 用户决定）：模型路径为“纳入”或“人工判断”（三模型意见不一致或不确定的 15 种情况，及不满足自动排除条件的组合 5）的记录，一律直接进入全文筛选，不再经人工复核；只有模型自动排除的记录保留为排除，并照旧做排除抽查，抽查发现漏检时剩余自动排除记录仍交人工判断。已做过的人工决定保留并优先。抽查中 R 计入“人工判断”路径直接进入全文的记录。全文页面与 Excel 报告标明 “uncertain, sent to full text without title/abstract review”。影响：标题/摘要阶段人工工作量只剩排除抽查，全文阶段需阅读的文章增加；对漏检风险无影响（这些记录本就不会被自动排除）。试筛指标中的 “Workload saved vs double screening” 仍按原定义（交人工记录数）计算。
- Main screening 显示与抽查补启动（2026-12-14 用户决定/修正）：标题后只显示 “N included · N excluded · N unclear”（unclear 为模型意见不一致或不确定、直接进入全文的记录）；完成后面板只有 Download screening report (Excel)，Excel 的 Final decision 区分 Include、Unclear (to full text)、Exclude。修正：上一版之前已跑完、但因有记录待人工复核而未启动排除抽查的 Main screening，页面会在所有记录都有模型结果时补启动抽查（例：920 篇仅 1 篇自动排除时，K_min = 49 > N = 1，无需抽样，直接确认排除）。
- Main screening 暂停时的显示（2026-12-14 用户决定）：暂停或未完成时，面板只保留 Resume model screening 和 Download screening report (Excel)；删除 Included / Excluded / Human decisions 浏览按钮和旧的 JSON 报告按钮。排除抽查需要人工核查时，核查界面仍显示。
- 试筛 AI 结果下载（2026-12-14 用户决定）：每轮 AI 筛完测试集后即显示 Download AI screening results (Excel)（上传人工结果前后均可用）。工作簿含 Summary（Include / Unclear / Exclude 数量、模型版本、抽样时间与样本标识）和 AI results（Record ID 为导入文件首列 ID，含 AI 决定、三个模型的判断与理由、JEV 核查与引用证据、证据信心）。 按钮位置（2026-12-14 用户决定）：放在 Test set 一行 Download test set 之后、Upload human screening results 之前，不再出现在结果区。
- 试筛完成后的显示（2026-12-14 用户决定）：“Pilot screening complete” 按钮后显示 AI 对测试集的结果 “N included · N excluded · N unclear”；不再显示 “Waiting for the human screening results (gold standard) …” 等待说明。

## 2026-12-14 · Prompt decision words and when rounds are analysed

- A saved Screening prompt may define its own output, for example `"decision":"INCLUDE|EXCLUDE|UNCLEAR"`. DeepSeek followed that format, so its decisions were rejected as invalid and counted as Uncertain. Automatic exclusion was then impossible, and too many records went to Unclear. The server now reads INCLUDE/EXCLUDE/UNCLEAR (and Uncertain) as yes/no/maybe. The model instruction also says the decision must keep those meanings. Unknown words are still invalid.
- A pilot round is now analysed, and its key lessons added to Screening notes, whenever it shows an error, whether it passed or not. Errors are: a missed eligible record, an invalid model reply, or a human-excluded record the models did not exclude. Approved rounds are not analysed.
- A passed round now also offers an optional next round ("Test set · round N (optional)") until Main screening starts. The pass result then covers all rounds combined. Approved rounds still do not offer one.

## 2026-12-14 · Reviewer decisions on Unclear records in Main screening

- Main screening shows Included, Excluded and Unclear counts and a **Review unclear records (N)** button, both while paused and after completion. The dialog shows one Unclear record at a time, with the model decisions and evidence. The reviewer chooses Include or Exclude, with an optional reason. The record moves at once, and the next undecided record follows. Previous/Next allow changing a decision, and "Back to Unclear" undoes one.
- Decisions are stored as `main.human[id]` with `unclearReview: true`. Unreviewed Unclear records still go to full text.
- The exclusion audit's R (records kept through other routes) is recomputed when a reviewer excludes an Unclear record. The seed, order and checked records stay the same. Excluding Unclear records lowers R, and the stopping rule must not be anti-conservative.
- The Excel report can be downloaded at any time. Its Summary starts with Status (complete or in progress) and the Included/Excluded/Unclear counts, plus how many Unclear records were reviewed. Separate Included, Excluded and Unclear sheets list each record with its decision source and reason.

## 2026-12-14 · Exclusion audit hidden in Main screening

- At the user's request, the exclusion audit line, the human review queue and the audit record are no longer shown in Main screening. Only the counts, Resume, Review unclear records and the Excel report are shown.
- Automatic exclusions (all three models exclude with verified abstract evidence) are now final Exclude without waiting for the audit.
- Audit decisions already made are kept. A record the audit found eligible stays Include.
- The Excel Summary records how far the audit got. For example: "Stopped: the audit found an eligible record among the automatic exclusions; the remaining exclusions were not reviewed and stand as Exclude".

## 2026-12-14 · Free translation in the Unclear review

- Translation no longer uses GPT, which cost about US$0.02 per record on the user's OpenAI account.
- It now uses Chrome's built-in on-device translator (`Translator` API, en→zh). This is free, and no text leaves the device.
- If the browser lacks the API, or it does not answer within 4 s, the title and abstract open in Google Translate in a new tab. The dialog also shows the link.
- The server action `screening-translate` was removed.
- Superseded the same day. The Chrome/Google Translate route did not work for the user. Translation now uses the local Gemma model (`gemma4:31b-it-q8_0` via Ollama) that the AIM-STEP Mac already runs (`screening-translate` in `local_model_server.py`). It is free, with good medical terminology, and takes about 17–22 s per full abstract once the model is loaded. In Chinese mode, the next two undecided records are translated ahead, one request at a time.

## 2026-12-14 · Code cleanup and layout

- Removed code the page no longer uses:
  - the single-model pilot from before the three-model screening (its view was always hidden), with its correction-learning, round review and approval logic;
  - the old Start/Stop for Main screening;
  - the TypeSafe key dialog, which nothing opened;
  - the two always-hidden ⓘ help tooltips;
  - always-false state flags and unreferenced functions and constants;
  - 131 CSS rules for elements that no longer exist.
- The page no longer loads `app/screening-calibration.js`. Full-text screening still uses it.
- Size went from 440 KB to about 361 KB.
- Kept: the read-only "Previous Main screening results" view and export for projects screened before the three-model screening. Their earlier data stays in the project.
- Layout:
  - an empty Main screening panel folds to its header;
  - the counts beside the Main title show only while the models run or the panel is folded, because the result chips show them otherwise;
  - the source table's Duplicates header is no longer cut off.
- Tests:
  - updated those that cut the page script at removed functions;
  - removed `tools/test_pilot_ai_review.cjs` and `tools/test_calibration_runtime.cjs`, which tested only the removed pilot and already failed before this change.

## 2026-12-14 · Optional check of automatic exclusions (10% sample)

- After the models have screened every record, the Excluded count in Main screening is a button.
- Clicking it draws, once, a fixed random 10% sample of the automatic exclusions (rounded up). The seed comes from the Main screening seed. The sample is kept as `main.exclusionCheck` with its seed, share and population.
- The sample opens in the same dialog as the Unclear review: Include / Exclude, optional reason, ‹ ›, Undo, translation.
- A record judged eligible moves to Included. It is stored as `main.human[id]` with `exclusionCheck: true`.
- The check is optional. Skipping it changes nothing.
- The Excel Summary has a row "Automatic exclusions checked by a human": how many were checked, how many were judged eligible, and the seed. Checked records are marked "Human check of an automatic exclusion (10% sample)" on the Included or Excluded sheet.

## 2026-12-15 · Pilot test set chosen by the reviewer

- The Test set size options have a third choice, **Own selection · Upload records**, beside Calculated size and Enter size.
- Accepted files:
  - Excel (.xlsx), CSV or TSV;
  - RIS, BibTeX, EndNote XML or .enw;
  - JSON.

  They can come from Rayyan, Covidence, ASReview, DistillerSR, EPPI-Reviewer, EndNote, Zotero or another reference manager. No decision column is needed.
- Each record is matched to Screening source by its AIM-STEP record ID, import file ID, PMID, DOI or title. Some records are left out and counted on the page:
  - records not found in Screening source;
  - records repeated in the file;
  - records already used in an earlier round.
- Which round the upload creates:
  - A finished round stays as an earlier round, and the upload becomes the next round. As with Next round, an analysed prompt or criteria change is applied first.
  - A drawn test set that the models have not screened yet is replaced.
  - A screened round that still waits for human results must be finished first.
- The page labels the test set "your own selection, not random". The selection (file, time, records left out) is kept as `test.selection`. It also appears in the validation report as "Test set selection" and in the JSON report registration.
- A non-random test set can overestimate or underestimate sensitivity, so its result should be reported as coming from a selected sample.

## 2026-12-15 · Human results that miss some test-set records

- A human screening results file that lacks some test-set records is no longer refused as a whole. The decisions it does contain are saved.
- The records still awaiting a decision are named below the test set (up to ten, then a count). Each shows its AIM-STEP record ID, its import file ID, its title and year, and its DOI. The message persists after a reload.
- The upload button then reads "Upload remaining human screening results". Download test set lists only the records still awaiting a decision. Another upload completes the gold standard.
- Validation results, pooling, the pass rule and Main screening still require the human results for every test-set record.
- A file that would change an already saved decision is still refused, as is a file with an invalid row. An invalid file saves nothing.

## 2026-12-15 · Model screening time

- Pilot screening and Main screening show the models' screening time, as on the Eligibility criteria page. While a run is going the line reads "Working · m:ss" and updates every second. Afterwards it reads "Elapsed time · m:ss" (h:mm:ss beyond an hour).
- Each run counts from its start to its end (finished, stopped or failed). Runs are summed, so Resume continues the count. The totals are saved with the round (`test.runMs`) and with Main screening (`main.runMs`), so a reload keeps them. The 10% stability check is timed separately (`test.repeatMs`) and is not shown.
- Human review time is not included.
- The pilot timing sits beside the run button. Main screening timing sits under the progress bar, or under the result chips once screening is complete.
- The reports record the time: "Model screening time" in the AI results and validation reports (per round, plus "Stability check time"), and in the Main screening report Summary.

## 2026-12-15 · Entering a missing human decision on the page (option D)

- Below the list of records still awaiting a human decision, each record (up to 20) shows its title, year, DOI, AIM-STEP ID and abstract. It has three buttons for the agreed human decision: Include, Exclude and Uncertain. Beyond 20 records, upload a file.
- The decision is the reviewers' own. It is saved in the gold standard and recorded in `test.goldEntered` with its time. The validation report's Records sheet has a column "Human decision source": "Uploaded file" or "Entered in AIM-STEP <date>". The JSON report lists the entries as `reference.enteredInAimstep`.
- Once every record has a decision, the result is calculated as before.

## 2026-12-15 · Uploading human results again

- The upload button stays available after the human results are complete; it reads "Upload human screening results again".
- A new file replaces the saved decisions (reviewer 1, reviewer 2, gold standard) for the records it contains. Records not in the file keep their saved decisions. A decision from the file replaces one entered on the page.
- If any saved decision changes, the result is recalculated and an approval given to the earlier result is withdrawn. The page states how many decisions changed.
