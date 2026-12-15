# Eligibility criteria v2 · 评估集（方案第八节）

## 构成

- 10–20 个真实综述问题，覆盖常用框架、中英文、带附件与不带附件、含豁免和例外的情况。
- 每个问题由两人各自独立写出参考标准（条款、字段、方向），再裁定为一份。参考标准必须由人制定，`tools/evaluate_eligibility_v2.cjs` 不会生成参考标准。
- 约 5 个问题为开发集，可用于调提示；其余为冻结测试集，不得用于调提示。

## 文件

```text
docs/eligibility-evaluation/
  questions/<id>.json      {"question": "...", "review_type": "Systematic Review", "framework": "PICO" (可省略)}
  reference/<id>.json      {"question_id": "<id>", "framework": "pico", "clauses": [{"id": "R1", "field": "population", "direction": "include", "text": "..."}]}
  runs/<date>-<commit>/    每次运行的输出、评分表和指标
```

## 步骤

1. 运行：`node tools/evaluate_eligibility_v2.cjs run --questions docs/eligibility-evaluation/questions --out docs/eligibility-evaluation/runs/<date>-<commit>/output`（需本地模型服务器运行，默认 `http://127.0.0.1:8765`）。
2. 配对：`node tools/evaluate_eligibility_v2.cjs propose --reference reference/<id>.json --output runs/.../output/<id>.json > runs/.../scoring/<id>.json`。按文字重合度给每条参考条款配一个候选。
3. 人工核对评分表：逐条确认 `matched`、`field_ok`、`direction_ok`，并填写 `meaning_ok`。
4. 计算：`node tools/evaluate_eligibility_v2.cjs score --scoring runs/.../scoring/a.json --scoring runs/.../scoring/b.json`。

## 指标

| 指标 | 定义 |
| --- | --- |
| 漏项率 | 参考条款中，既未生效也未出现在待确认项里的条款数 ÷ 参考条款总数 |
| 错放率 | 字段或纳排方向与参考不符的生效规则数 ÷ 生效规则总数（已配对者） |
| 改义率 | 判为改变范围或含义的生效规则数 ÷ 生效规则总数（已配对者） |
| 交作者比例 | 待确认条目数 ÷ 全部条目数 |
| 运行情况 | 每个问题的耗时、调用次数、是否改用本地模型 |

每次发布前在冻结测试集上复跑，结果连同模型 ID、提交号写入 `runs/`。通过标准由负责人在首轮结果出来后设定。

## 当前状态（2026-12-15）

评估集尚未建立：问题、参考标准制定者和通过标准待负责人决定。尚无任何准确率结果；两个合成问题只用于功能验证。
