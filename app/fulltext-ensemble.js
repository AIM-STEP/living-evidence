/* Full-text screening adjudication — the deterministic 29-path router from
   "LLM辅助全文筛选方案" (AIM-STEP, 2026-12-21).

   GPT and DeepSeek screen the same full-text Markdown back-to-back and give, per
   criterion, a verdict (met | not_met | missing), a quotation and a page. The
   program verifies each quotation verbatim against the Markdown (quoteOk). JEV
   adjudicates only the contested criteria: first independently, then by
   reconciling the two reasons, returning met | not_met | uncertain for a
   contested criterion, or confirming a jointly-consistent conclusion.

   This module is pure logic: it takes the already-parsed per-criterion verdicts,
   the program's quote-verification flags and JEV's adjudication, and returns one
   of the 29 paths with its destination (include | exclude | human) and
   confidence (high | medium | low). It performs no model calls and no I/O, so it
   is unit-tested exhaustively against the plan's path table.

   Input (decide(input)):
     preflight: 'P1' | 'P2' | null            // program preflight / parsing-QC failure (no model, no JEV)
     criteria: [ {
        priority: number,                      // reason order; lower = higher priority
        gpt:      'met' | 'not_met' | 'missing',
        deepseek: 'met' | 'not_met' | 'missing',
        gptQuoteOk:      boolean,              // GPT's quotation found verbatim in the Markdown
        deepseekQuoteOk: boolean,
        // JEV's adjudication, present only for a contested criterion (the two models differ,
        // or they agree-not_met but the evidence is contradictory / a quote failed verification):
        jev:      'met' | 'not_met' | 'uncertain' | undefined,
        // For a criterion both models agree on (both met, or both not_met), the program/JEV
        // consistency assessment of the two quotations:
        evidence: 'consistent' | 'contradictory' | 'quote_unverified' | undefined
     } ]
     // For both-include / both-exclude where every criterion is consistent, JEV confirms the joint
     // conclusion rather than adjudicating a criterion:
     jevConfirm: 'include' | 'exclude' | 'overturn' | 'uncertain' | undefined

   Output: { path, destination, confidence, reasonCriterion }
*/
(function (root) {
'use strict';

const INCLUDE = 'include', EXCLUDE = 'exclude', HUMAN = 'human';

// Destination of every path, from the plan's table (6 include, 9 exclude, 14 human).
const DESTINATION = {
  P1: HUMAN, P2: HUMAN,
  '1': INCLUDE, '2': INCLUDE, '3a': INCLUDE, '3b': EXCLUDE, '3c': HUMAN,
  '4a': INCLUDE, '4b': EXCLUDE, '4c': HUMAN,
  '5a': HUMAN, '5b': EXCLUDE, '5c': HUMAN,
  '6a': INCLUDE, '6b': EXCLUDE, '6c': HUMAN,
  '7a': EXCLUDE, '7b': INCLUDE, '7c': HUMAN, '7d': HUMAN,
  '8a': EXCLUDE, '8b': HUMAN, '9a': EXCLUDE, '9b': HUMAN,
  '10a': EXCLUDE, '10b': HUMAN, '11': HUMAN, '12a': EXCLUDE, '12b': HUMAN
};

// Confidence follows the plan: high needs explicit full-text support with a verified quote;
// a path that rests on JEV's own inference is medium; anything resting on "missing" or an
// unverified quote is low. Only the auto paths need a confidence; human paths return ''.
function confidenceFor(path, verdicts) {
  if (DESTINATION[path] === HUMAN) return '';
  // Exclusions from a verified not_met quote, or inclusions from consistent verified evidence, are high.
  const high = { '1': 1, '2': 1, '8a': 1, '12a': 1, '3b': 1, '4b': 0, '9a': 1, '10a': 1, '5b': 1, '6b': 1, '7a': 1 };
  // Inclusions/exclusions resting on JEV's inference over a contested or unverified criterion are medium.
  const medium = { '3a': 1, '4a': 1, '6a': 1, '7b': 1, '4b': 1 };
  if (high[path]) return 'high';
  if (medium[path]) return 'medium';
  return 'medium';
}

function clean(v) { return v === 'met' || v === 'not_met' || v === 'missing' ? v : 'missing'; }

// A single model's overall conclusion over its per-criterion verdicts: include only when every
// criterion is met; otherwise exclude (the plan: "每条标准都判符合，总结论为纳入；否则为排除").
function overall(role, criteria) {
  return criteria.every(c => clean(c[role]) === 'met') ? INCLUDE : EXCLUDE;
}

// The highest-priority criterion a model marked not_met (its stated exclusion reason), else the
// highest-priority one it left missing (a conclusion that "depends on 未报告").
function reasonCriterion(criteria) {
  const byPriority = (a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9);
  const notMet = criteria.filter(c => clean(c.gpt) === 'not_met' || clean(c.deepseek) === 'not_met').sort(byPriority);
  if (notMet.length) return notMet[0];
  const missing = criteria.filter(c => clean(c.gpt) === 'missing' || clean(c.deepseek) === 'missing').sort(byPriority);
  return missing[0] || null;
}

function result(path, reason) {
  return { path, destination: DESTINATION[path], confidence: confidenceFor(path), reasonCriterion: reason ? (reason.id ?? null) : null };
}

function decide(input) {
  if (input && (input.preflight === 'P1' || input.preflight === 'P2'))
    return { path: input.preflight, destination: HUMAN, confidence: '', reasonCriterion: null };

  const criteria = (input && Array.isArray(input.criteria) ? input.criteria : []).map(c => ({
    ...c, gpt: clean(c.gpt), deepseek: clean(c.deepseek)
  }));
  if (!criteria.length) return { path: 'P2', destination: HUMAN, confidence: '', reasonCriterion: null };

  const gptOverall = overall('gpt', criteria), dsOverall = overall('deepseek', criteria);
  const reason = reasonCriterion(criteria);
  const jev = input.jevConfirm;

  // ---- Branch: both models include (every criterion met by both) ----
  if (gptOverall === INCLUDE && dsOverall === INCLUDE) {
    const contradictory = criteria.find(c => c.evidence === 'contradictory');
    const unverified = criteria.find(c => c.evidence === 'quote_unverified');
    if (contradictory) {                                   // rows 3a/3b/3c
      const v = contradictory.jev;
      return result(v === 'met' ? '3a' : v === 'not_met' ? '3b' : '3c', contradictory);
    }
    if (unverified) {                                      // rows 4a/4b/4c
      const v = unverified.jev;
      return result(v === 'met' ? '4a' : v === 'not_met' ? '4b' : '4c', unverified);
    }
    // rows 1 / 2: JEV only confirms (destination include). Row 1 = evidence same or corroborating;
    // row 2 = evidence different but not contradictory.
    const differing = criteria.find(cc => cc.evidence === 'different');
    return result(differing ? '2' : '1', reason);
  }

  // ---- Branch: both models exclude ----
  if (gptOverall === EXCLUDE && dsOverall === EXCLUDE) {
    // Each model's own exclusion criterion (first not_met, else first missing).
    const gptReason = reasonForRole('gpt', criteria), dsReason = reasonForRole('deepseek', criteria);
    const sameCriterion = gptReason && dsReason && gptReason === dsReason ? criteria.find(c => c.id === gptReason || c === gptReason) : null;
    // Reasons rest on different criteria → rows 12a/12b.
    if (!gptReason || !dsReason || gptReason !== dsReason) {
      const anyNotMet = criteria.some(c => c.jev === 'not_met');
      return result(anyNotMet ? '12a' : '12b', reason);
    }
    const c = sameCriterion;
    const g = clean(c.gpt), d = clean(c.deepseek);
    if (g === 'missing' && d === 'missing') return result('11', c);          // row 11: both missing → human, no JEV
    if (g === 'not_met' && d === 'not_met') {                                 // rows 8 / 9
      if (c.evidence === 'contradictory' || c.evidence === 'quote_unverified')
        return result(c.jev === 'not_met' ? '9a' : '9b', c);
      // consistent evidence → JEV confirms or overturns the joint exclusion
      return result(jev === 'overturn' || jev === 'uncertain' || jev === 'include' ? '8b' : '8a', c);
    }
    // one not_met, one missing on the same criterion → rows 10a/10b
    return result(c.jev === 'not_met' ? '10a' : '10b', c);
  }

  // ---- Branch: one includes, one excludes ----
  // Contested criteria = where the two models' verdicts differ.
  const contested = criteria.filter(c => clean(c.gpt) !== clean(c.deepseek));
  if (contested.length <= 1) {
    const c = contested[0] || reason;
    const g = clean(c.gpt), d = clean(c.deepseek), pair = new Set([g, d]);
    if (pair.has('met') && pair.has('not_met'))                              // rows 5a/5b/5c: 符合 vs 不符合
      return result(c.jev === 'not_met' ? '5b' : c.jev === 'met' ? '5a' : '5c', c);
    // 符合 vs 未报告 → rows 6a/6b/6c
    return result(c.jev === 'met' ? '6a' : c.jev === 'not_met' ? '6b' : '6c', c);
  }
  // Multiple criteria diverge → rows 7a/7b/7c/7d.
  if (contested.some(c => c.jev === 'not_met')) return result('7a', contested.find(c => c.jev === 'not_met'));
  const hasUncertain = contested.some(c => c.jev === 'uncertain');
  const anyMetVsNotMet = contested.some(c => { const s = new Set([clean(c.gpt), clean(c.deepseek)]); return s.has('met') && s.has('not_met'); });
  if (hasUncertain) return result('7d', reason);
  if (anyMetVsNotMet) return result('7c', reason);        // all JEV met, but a divergence was 符合对不符合
  return result('7b', reason);                            // all JEV met, every divergence was 符合对未报告
}

// A model's own exclusion criterion id: first not_met it reported, else first missing (reason order
// is the array order unless priority is given).
function reasonForRole(role, criteria) {
  const byPriority = (a, b) => (a.priority ?? 1e9) - (b.priority ?? 1e9);
  const notMet = criteria.filter(c => clean(c[role]) === 'not_met').sort(byPriority);
  if (notMet.length) return notMet[0].id;
  const missing = criteria.filter(c => clean(c[role]) === 'missing').sort(byPriority);
  return missing.length ? missing[0].id : null;
}

const api = { decide, overall, DESTINATION, VERSION: 'fulltext-ensemble-2026-12-21' };
if (typeof module === 'object' && module.exports) module.exports = api; else root.AimstepFulltextEnsemble = api;
})(typeof self !== 'undefined' ? self : this);
