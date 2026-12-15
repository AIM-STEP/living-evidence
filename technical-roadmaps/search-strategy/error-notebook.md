# Search strategy 错误记录本（v2）

每个可复现的错误登记：错误代码、影响的平台、最小输入、预期输出和回归用例（方案第九节）。

## 方案第九节的回归用例

| 测试输入 | 预期结果 | 回归测试 |
| --- | --- | --- |
| 开发代号只有模型建议；词表服务超时 | 分别为“缺少来源”（`missing_source` → 待核来源）和“服务不可用”（`vocabulary_unavailable` → 未评估），作者都可以继续处理 | `tests/search/v2-pipeline.cjs` 用例 1 |
| “A 或 B 均须合并 C”；某平台丢失 C | 生成 `(A OR B) AND C`；缺少 C 的平台只能保存草稿（`core_block_missing`） | `tests/search/v2-pipeline.cjs` 用例 2 |
| 同一试验的主报告与随访报告分属种子和验证集 | 阻止生成和冻结（`same_study_in_both_sets`），按研究重新分组 | `tests/search/v2-pipeline.cjs` 用例 3、`v2-background.cjs` |
| PubMed 模拟返回 10,001 条；一片重复、另一片漏取 | 报告重复、未返回和未保存的数量；续传后才标记完成 | `tests/search/v2-pipeline.cjs` 用例 4、`v2-sources.cjs` |
| 作者已改词表；后台旧请求此时返回 | 结果挂回原运行，不覆盖作者编辑的策略 | `tests/search/v2-pipeline.cjs` 用例 5、`v2-background.cjs` |

## 分流理由代码

| 代码 | 含义 | 去向 |
| --- | --- | --- |
| `missing_source` | 模型建议，没有引文 | 待核来源；词表条目、种子记录或作者可补证 |
| `quote_not_located` | 引文在标准、作者词表或种子记录中找不到 | 待核来源 |
| `term_not_in_quote` | 引文存在，但不包含该词 | 待核来源 |
| `negated_in_source` | 原文否定了该词 | 交作者 |
| `ambiguous` / `short_abbreviation` | 多种读法 / 三个字符以内的缩写 | 交作者 |
| `vocabulary_unavailable` | 词表服务不可用 | 未评估，可重试 |
| `not_in_vocabulary` | 声称的主题词在 MeSH 中查无 | 有原文依据的保留为自由词，否则待核 |
| `trial_incomplete` | 试检两组记录未取全 | 未评估 |

## 已观察并已处理的模型行为

| 日期 | 现象 | 处理 | 回归测试 |
| --- | --- | --- | --- |
| 2026-12-15 | 真实 GPT 运行把纯人口学词“Adults”单独作为人群元素；进入主检索会因题名和摘要不写年龄而漏检 | 纯人口学的人群元素默认留给筛选，作者可改为主检索 | `tests/search/v2-pipeline.cjs`（defaultUse） |

## 新增条目

出现新的错误模式时，在这里登记现象、处理办法和一条可重现的回归测试。
