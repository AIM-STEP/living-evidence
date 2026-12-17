# 偏倚风险评估工具 · 技术方案记录（三模型版）

来源方案：用户提供的《偏倚风险评估工具优化与部署技术方案（三模型版）》
（Dec 17, 2026 · Ming2028；保存为 AIM-STEP/偏倚风险评估工具技术方案.pdf，
Claude Docs artifact 5X4tkR1UpQMgR14uEYra5S）。该 PDF/Doc 为权威来源，本文件
仅记录在其基础上经用户确认的增补与实现状态，不替代原方案。

## 用户已确认的实施决策（2026-12-17）
- 起步范围：先做客户端部分（§3 的 Prompt 展示面板 + 条目勾选）。
- 后端方案：三模型评估复用现有筛选后端（screening_ensemble 的 Python 服务 +
  计费台账），RoB 状态仍存浏览器 IndexedDB；不新建 FastAPI/Postgres/Redis 栈。
- 全文外发：已确认可把纳入研究全文发送给 OpenAI、DeepSeek、TypeSafe；方法学
  记录中须写明所用模型、版本、prompt 版本与人工角色（原方案 §10.2）。

## 增补（在原方案基础上，用户 2026-12-17 追加）
- 增补 1 — JEV 最终判断置信度：当某条目存在冲突、由 JEV 给出裁定时，JEV 除返回
  所选答案外，还要给出**对该最终判断的置信度**（沿用 §5.4 的类型化概率即可，
  但须作为“最终判断置信度”单列）。用途：在 §6.2 冲突逐条决定页向人工展示该
  置信度，**协助人工完成最后判断**；该置信度一并写入 §8.1 导出（条目明细表）。
  不改变“最终答案仍由人工在冲突项上决定”的原则。

## 实施状态
- 阶段 1a（Prompt 展示面板，纯前端）：进行中。
- 阶段 1b（条目勾选，纯前端）：待做。
- 阶段 2+（三模型评估/冲突分流/导出/验证，含上述增补 1）：待做，复用筛选后端。

## 增补（用户 2026-12-17，续）
- 增补 2 — 界面语言：工具页面与 Prompt 面板一律用英文。
- 增补 3 — Prompt 面板删去“JEV 裁定指令”块（只保留系统指令 + 条目指令两块）。
- 增补 4 — 条目勾选：使用者可在 Prompt 面板里按复选框自选要评估哪些条目
  （每领域含“全选”），默认全选；未勾选的条目不发送给模型、留待人工填写；勾选
  计入工作流签名（改动使 Pilot 批准失效）。
- 增补 5 — 自定义 Prompt 上传：使用者可上传自己的系统指令（.txt/.md/.json），按
  工具另存为新版本（<tool>-user1），不覆盖默认；可一键恢复默认。切换工具时面板
  （系统指令、条目、版本、勾选）随该工具变化。
- 增补 6 — 初始 Prompt 由 GEPA 生成：各工具的初始（v0→优化版）Prompt 可由模型
  依 GEPA 方法、基于检索到的该工具全部权威资料离线生成，产出版本化 prompt 文件
  并按 §4.3 验收；属 GEPA 阶段工作，未做前界面标“Expert draft v0 · not GEPA-optimised”。

## 实施状态（更新）
- 阶段 1a（Prompt 展示面板，英文、两块、复制）：已完成并上线（release 89→90）。
- 阶段 1b（条目勾选 + 自定义 Prompt 上传，纯前端）：已完成并上线（release 90）。
- 阶段 2+（三模型评估/冲突分流/JEV 置信度/导出/验证，复用筛选后端）：待做。
- GEPA 阶段（增补 6）：待做。

## 增补（用户 2026-12-17，续2）
- 增补 7 — 面板改为两个按钮 + 弹框：页面上只放 “Prompt” 和 “Items” 两个按钮；Prompt 弹框内可编辑/上传/复制/粘贴系统指令，Items 弹框内勾选要评估的条目。版本号/徽标（如 “RoB 2-v0”“Expert draft v0 · not GEPA-optimised”）与 “shared by all models” 等提示语不在前台显示，仅保留在后台（存储/导出）。
- 阶段 1b UI：已改为按钮+弹框并上线（release 92）。

## 增补（用户 2026-12-17，续3）
- 增补 8 — ROBUST-RCT 非核心条目：除 6 个核心条目外，提供 8 个可选（非核心）条目供
  使用者在 Items 弹框勾选（默认不选），逐字采自 Wang Y 等 BMJ 2025;388:e081199 Table 3
  （O1–O8）。未选的可选项不进入评估/判断/导出。工具描述文字（“core items…”“— Applies
  to…”）移到后台，前台不显示。
- 增补 9 — 两个按钮（Prompt、Items）移到 “Assessment tools” 标题处；版本/徽标/提示语不前台显示。
- 增补 10 — “Included studies” 面板更名为 “Studies to assess”。
- 修复 — rob-workflow 渲染调用未定义的全局 bar() 导致 “bar is not defined”、整个工作区打不开；
  已守卫该调用，并把这类原始错误文字从前台移除（改为记录到控制台 + 通用提示）。

## 增补（用户 2026-12-17，续4）— 评估对象由工具决定（可配置字段）
按用户提供的方案，把固定的 Outcome+Time point 改为由工具层级（A–E）决定的字段：
- A 结果级：Outcome(必填)、Time point(选填)、Result(选填)；RoB 2/ROBINS-I 加 Effect of interest；ROBINS-E 加 Exposure。
- B 结局级：Outcome(必填，按用户决定)、Time point(选填)。
- C 研究级：不显示字段，整研究一条评估。
- D 诊断：Index test(必填)、Target condition(必填)、Reference standard(选填)；QUADAS-C 为 Index tests compared。
- E 预测模型：Model(必填)、Outcome(必填)、Assessment type(dev/eval 或 dev/validation)。
实现：工具带 level+extras 配置表（新增工具只改表）；一个“目标”= 现有数组一行，额外字段存 outcomeMeta[i].fields；
units/label/setup/signature/AI 提示/导出均按层级；时间点改选填；必填为空只挡“完成”不挡草稿；
Outcome/Index test/Model 用 datalist 可选可新增（去重）；同研究同工具同目标不可重复；可把一条评估复制到另一目标（只改差异条目）。
C 级（ROBIS/AMSTAR 2/AXIS/JBI/CASP 等）不再要求结局——解决“并非所有评估都用结局/时间点”。
阶段 4 的“按结局分组红绿灯图”在本工具不适用（图表此前已移除）；导出每条评估一行并带 Target 列。
用户决策：B 级默认要求选结局；四阶段做完一次性上线（release 94）。

## 决定（用户 2026-12-17）— 进入三模型后端，去 Pilot、留 Main
用户选择：用"三模型（GPT+DeepSeek+JEV）+ 冲突分流"正式替换现有单模型评估流程；
去掉 Pilot（校准）阶段，保留 Main assess 作为"全量评估 + 人工复核确认"的阶段。
分阶段实现（保证期间工具可用，新流程就绪后再切换）：
  S1 服务端三模型模块（复用筛选后端：GPT/DeepSeek 独立作答所选条目 → 引文核验 → JEV 逐条裁定并给出最终判断置信度），含单元测试；不动现有 UI。
  S2 Main 改为调用 S1：冲突分流（三者一致且引文通过且有效=直接完成；否则交人工逐条决定），人工决定页展示 JEV 置信度（协助定案），无冲突可抽查改判。
  S3 判断计算/导出（来源列、是否抽查、JEV 置信度列）。
  S4 移除 Pilot 面板；Main 用新流程；保留手动逐条评估区。
全文外发 OpenAI/DeepSeek/TypeSafe 已获用户授权；方法学记录须注明所用模型与版本。

## 通用版 Prompt（基于官方文档生成，release 98）
基于用户上传的 24 份工具官方文档（AIM-STEP/偏倚风险与质量评价工具/），为每个工具生成一份忠实于文档的“通用版”系统 prompt，存于 app/rob-tool-prompts.js（window.AimstepRobToolPrompts，24 个工具 id→prompt）。选中某工具时，robActivePrompt 默认直接调用该工具的通用版 prompt 并在 Prompt 弹框呈现（版本标记 <tool>-v1，仅后台记录，不前台显示）；用户上传的自定义 prompt 优先级更高；无通用版时回退到通用 v0。每份 prompt 含：工具全称/版本、适用研究类型、领域与判断逻辑、工具自身答案码（逐字取自文档）、总体/汇总规则、以及统一的证据/NI/逐字引文规则；未在文档中出现的规则未臆造（如 NOS/PROBAST 无总体阈值时明确说明、AXIS 未标注反向计分故未断言）。这是“专家初版”，尚未经 GEPA 优化。
