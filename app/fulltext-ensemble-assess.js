/* Full-text screening — adapter from the three models' raw full-text readings to the
   deterministic 29-path router (app/fulltext-ensemble.js), per "LLM辅助全文筛选方案"
   (AIM-STEP, 2026-12-21).

   阶段 2 的确定性层：GPT 与 DeepSeek 各自读同一份全文 Markdown、逐条给出
   met|not_met|missing 结论 + 原文引句 + 页码（互不可见）；本模块
   (1) 程序逐字核验每条引句是否出现在 Markdown 中（quoteOk），
   (2) 对两模型一致的标准判定证据一致性 consistent|contradictory|quote_unverified，
   (3) 把 JEV 的独立判断与逐条裁定接到 router 的输入契约上，
   然后交给 decide() 得到 29 路径之一。

   纯逻辑：无模型调用、无网络、无 DOM。模型调用与版本锁定在 tools/fulltext_ensemble.py。
   无法在缺少引句时臆造结论——缺引句的"不符合"一律降级为转人工（通用规则②）。

   assess(raw, markdown, criteria) 入参：
     raw: {
       preflight: 'P1' | 'P2' | null,           // 程序预检 / 解析质检失败（无模型、无 JEV）
       gpt:      { invalid?: bool, criteria: [{dimension, judgment, quote, page, reason}] },
       deepseek: { invalid?: bool, criteria: [...] },
       jev: {                                     // 评审模型
         invalid?: bool,
         independent: 'include'|'exclude'|'uncertain',   // 仅凭全文的独立结论
         confirm?: 'include'|'exclude'|'overturn'|'uncertain', // 两模型一致时对联合结论的核对
         criteria: [{dimension, adjudication: 'met'|'not_met'|'uncertain'}] // 仅对争议标准
       }
     }
     markdown: string                             // 本地解构得到的全文 Markdown（逐字核验底本）
     criteria: [{id?, dimension, priority?}]       // 纳排标准，顺序即优先级

   judgment 允许同义写法：met/yes/satisfied/included → met；not_met/no/fail/excluded →
   not_met；missing/unclear/unknown/not reported → missing。

   返回：decide() 的 {path, destination, confidence, reasonCriterion}，外加
     verdicts: 每条标准的 {dimension, gpt, deepseek, gptQuoteOk, deepseekQuoteOk, jev, evidence}
     invalid: 被判无效（服务拒绝/返回不合法）的模型角色列表（非空即短路转人工）
*/
(function (root) {
'use strict';

var Ensemble = (typeof module === 'object' && module.exports)
  ? require('./fulltext-ensemble.js')
  : root.AimstepFulltextEnsemble;

var HUMAN = 'human';

// --- text normalisation for verbatim quote verification, matching ftDecision in the page:
// collapse whitespace and lowercase, so soft wrapping in the Markdown does not defeat an exact quote. ---
function squash(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().toLowerCase(); }

function quoteFound(quote, markdown) {
  var q = squash(quote);
  return !!q && squash(markdown).indexOf(q) !== -1;
}

// Map a model's free-form verdict word to met | not_met | missing.
function verdict(v) {
  var t = squash(v).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(not[_ ]?met|unmet|no|fails?|excluded?|not satisfied|does not)\b/.test(t)) return 'not_met';
  if (/^(met|yes|satisfied|meets?|included?|pass(es)?)\b/.test(t)) return 'met';
  return 'missing';
}

function jevVerdict(v) {
  var t = squash(v);
  if (t === 'met' || t === 'include' || t === 'yes') return 'met';
  if (t === 'not_met' || t === 'not met' || t === 'exclude' || t === 'no') return 'not_met';
  return 'uncertain';
}

// Index a model's per-criterion readings by normalised dimension name.
function indexByDimension(block) {
  var map = {};
  var list = (block && Array.isArray(block.criteria)) ? block.criteria : [];
  for (var i = 0; i < list.length; i++) {
    var c = list[i] || {};
    var key = squash(c.dimension || c.criterion || c.name);
    if (key && !map[key]) map[key] = c;
  }
  return map;
}

function assess(raw, markdown, criteria) {
  raw = raw || {};
  // Program preflight / parsing-QC failure: no model reading, straight to human.
  if (raw.preflight === 'P1' || raw.preflight === 'P2')
    return { path: raw.preflight, destination: HUMAN, confidence: '', reasonCriterion: null, verdicts: [], invalid: [] };

  // A service that refused a record, or returned an invalid reply, makes that reading unusable.
  // The record cannot be auto-decided on a partial ensemble, so it goes to human (operational
  // short-circuit outside the 29 numbered paths, like preflight).
  var invalid = ['gpt', 'deepseek', 'jev'].filter(function (role) {
    return raw[role] && raw[role].invalid === true;
  });
  if (invalid.indexOf('gpt') !== -1 || invalid.indexOf('deepseek') !== -1)
    return { path: 'invalid', destination: HUMAN, confidence: '', reasonCriterion: null, verdicts: [], invalid: invalid };

  var rows = (Array.isArray(criteria) ? criteria : []).filter(function (r) { return r && (r.dimension || r.id); });
  if (!rows.length)
    return { path: 'P2', destination: HUMAN, confidence: '', reasonCriterion: null, verdicts: [], invalid: invalid };

  var gpt = indexByDimension(raw.gpt), ds = indexByDimension(raw.deepseek), jev = indexByDimension(raw.jev);

  var verdicts = rows.map(function (r, i) {
    var key = squash(r.dimension || r.id);
    var g = gpt[key] || {}, d = ds[key] || {}, j = jev[key] || {};
    var gv = verdict(g.judgment !== undefined ? g.judgment : g.result), dv = verdict(d.judgment !== undefined ? d.judgment : d.result);
    var gOk = quoteFound(g.quote || g.evidence, markdown), dOk = quoteFound(d.quote || d.evidence, markdown);

    // 通用规则②：排除必须有一条通过核验的"不符合"引句，否则该"不符合"不算，降为 missing（→ 转人工倾向）。
    if (gv === 'not_met' && !gOk) gv = 'missing';
    if (dv === 'not_met' && !dOk) dv = 'missing';

    var v = {
      id: r.id != null ? r.id : ('c' + (i + 1)),
      dimension: r.dimension || r.id,
      priority: r.priority != null ? r.priority : (i + 1),
      gpt: gv, deepseek: dv, gptQuoteOk: gOk, deepseekQuoteOk: dOk,
      gptQuote: g.quote || '', deepseekQuote: d.quote || '',
      gptReason: g.reason || '', deepseekReason: d.reason || ''
    };

    // JEV adjudication for a contested criterion (the two differ, or both-not_met with doubtful evidence).
    if (j && j.adjudication !== undefined) v.jev = jevVerdict(j.adjudication);

    // Evidence consistency when both models agree (both met, or both not_met):
    if (gv === dv && (gv === 'met' || gv === 'not_met')) {
      if ((gv === 'not_met' || gv === 'met') && (!gOk || !dOk)) v.evidence = 'quote_unverified';
      else if (j && j.evidence) v.evidence = j.evidence;        // JEV may flag contradictory supporting passages
      else v.evidence = 'consistent';
      // If JEV adjudicated a both-agree criterion, surface its call so decide() can use rows 3/4/9.
      if (v.jev === undefined && j && j.adjudication !== undefined) v.jev = jevVerdict(j.adjudication);
    }
    return v;
  });

  // jevConfirm applies when every criterion is jointly consistent (both-include or both-exclude):
  // JEV confirms or overturns the joint conclusion rather than adjudicating one criterion.
  var input = { criteria: verdicts };
  var jc = raw.jev && raw.jev.confirm;
  if (jc) input.jevConfirm = jc;
  else if (raw.jev && raw.jev.independent) {
    input.jevConfirm = raw.jev.independent === 'include' ? 'include'
      : raw.jev.independent === 'exclude' ? 'exclude' : 'uncertain';
  }

  var decision = Ensemble.decide(input);
  decision.verdicts = verdicts;
  decision.invalid = invalid;
  return decision;
}

var api = { assess, squash, verdict, jevVerdict, quoteFound, VERSION: 'fulltext-ensemble-assess-2026-12-21' };
if (typeof module === 'object' && module.exports) module.exports = api; else root.AimstepFulltextEnsembleAssess = api;
})(typeof self !== 'undefined' ? self : this);
