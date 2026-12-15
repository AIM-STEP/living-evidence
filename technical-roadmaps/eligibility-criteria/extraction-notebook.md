# Eligibility Criteria 错误记录本（v2）

记录已复现的错误、处理办法和对应的回归测试。生成时，`app/eligibility/lessons.js` 按本次原文匹配提示，每次最多给模型两条；同一项目上次出现过的错误类别优先。项目只保存类别和次数，不保存原文。

## 程序核对发现的错误类别

| 核对结果 | 记入类别 | 含义 | 回归测试 |
| --- | --- | --- | --- |
| `quote_not_found` | source_fidelity | 引文在原文中找不到 | v2-pipeline：步骤 4 |
| `number_changed` / `number_missing` | source_fidelity | 新增或遗漏数字 | v2-pipeline：步骤 4 |
| `comparator_changed` | age_bound | 界值方向或严格程度改变（如“65 岁及以上”写成“65 岁以上”） | v2-pipeline：步骤 4 |
| `unit_changed` | source_fidelity | 单位改变 | v2-pipeline：步骤 4 |
| `negation_changed` | source_fidelity | 否定被加入或丢失 | v2-pipeline：步骤 4 |
| `exception_dropped` | logical_scope | 原文的例外未写入 | v2-pipeline：步骤 4 |
| `field_outside_framework` | framework_display | 字段不在所选框架内 | v2-pipeline：步骤 4 |
| 补提后仍缺 | source_coverage | 原文明示的条款未被表达 | v2-background：补提与缺项 |
| 提取失败 | service_availability | 模型服务不可用或输出不可读 | v2-background：失败保留原标准 |

## 已观察并已处理的模型行为

| 日期 | 现象 | 处理 |
| --- | --- | --- |
| 2026-12-15 | “A or B” 被拆成两条独立的纳入条件，丢失“或”的关系 | 提示词要求备选项留在同一条候选中 |
| 2026-12-15 | 中文比较型问题中的干预和对照被标为“关注”，未进入纳入标准 | 提示词说明问题中的人群、干预、对照、设计都是资格条件；程序只允许结局为“关注” |
| 2026-12-15 | 豁免条款整句照搬（“… are eligible.”） | 提示词要求写成标准列表中的短语 |
| 2026-12-15 | 原文“对照组待定”的引文只取了“usual care or no exercise”，待定未被发现 | 在引文所在整句中查找“待定 / to be determined” |
| 2026-12-15 | 原语言版用了繁体 | 中文按原文用字标为 zh-Hans 或 zh-Hant |

## 新增条目

出现新的错误模式时，在这里登记现象、处理办法和一条可重现的回归测试。需要模型提示时，把经过核实的一句通用技巧和匹配条件写入 `lessons.js`。新增个案规则前，先在冻结测试集上确认它不让其他问题变差（方案第九节）。
