// Full-text screening 29-path router (LLM辅助全文筛选方案, 2026-12-21): one case per path, asserting the
// path id and its destination (6 direct include, 9 exclude, 14 to-human), plus the destination tallies.
const assert = require('node:assert/strict');
const E = require('../app/fulltext-ensemble.js');
const d = input => E.decide(input);
// criterion helper
const c = (o) => ({ id: o.id || 'c1', priority: o.priority ?? 1, gpt: o.gpt, deepseek: o.deepseek,
  gptQuoteOk: o.gptQuoteOk !== false, deepseekQuoteOk: o.deepseekQuoteOk !== false, jev: o.jev, evidence: o.evidence });

const cases = {
  P1: { in: { preflight: 'P1' }, dest: 'human' },
  P2: { in: { preflight: 'P2' }, dest: 'human' },
  // both include
  '1': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'consistent' })] }, dest: 'include' },
  '2': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'different' })] }, dest: 'include' },
  '3a': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'contradictory', jev: 'met' })] }, dest: 'include' },
  '3b': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'contradictory', jev: 'not_met' })] }, dest: 'exclude' },
  '3c': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'contradictory', jev: 'uncertain' })] }, dest: 'human' },
  '4a': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'quote_unverified', jev: 'met' })] }, dest: 'include' },
  '4b': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'quote_unverified', jev: 'not_met' })] }, dest: 'exclude' },
  '4c': { in: { criteria: [c({ gpt: 'met', deepseek: 'met', evidence: 'quote_unverified', jev: 'uncertain' })] }, dest: 'human' },
  // one include one exclude, single contested criterion
  '5a': { in: { criteria: [c({ gpt: 'met', deepseek: 'not_met', jev: 'met' })] }, dest: 'human' },
  '5b': { in: { criteria: [c({ gpt: 'met', deepseek: 'not_met', jev: 'not_met' })] }, dest: 'exclude' },
  '5c': { in: { criteria: [c({ gpt: 'met', deepseek: 'not_met', jev: 'uncertain' })] }, dest: 'human' },
  '6a': { in: { criteria: [c({ gpt: 'met', deepseek: 'missing', jev: 'met' })] }, dest: 'include' },
  '6b': { in: { criteria: [c({ gpt: 'met', deepseek: 'missing', jev: 'not_met' })] }, dest: 'exclude' },
  '6c': { in: { criteria: [c({ gpt: 'met', deepseek: 'missing', jev: 'uncertain' })] }, dest: 'human' },
  // one include one exclude, multiple contested criteria (gpt includes = all met; deepseek excludes)
  '7a': { in: { criteria: [c({ id: 'c1', gpt: 'met', deepseek: 'not_met', jev: 'not_met' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'missing', jev: 'met' })] }, dest: 'exclude' },
  '7b': { in: { criteria: [c({ id: 'c1', gpt: 'met', deepseek: 'missing', jev: 'met' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'missing', jev: 'met' })] }, dest: 'include' },
  '7c': { in: { criteria: [c({ id: 'c1', gpt: 'met', deepseek: 'not_met', jev: 'met' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'missing', jev: 'met' })] }, dest: 'human' },
  '7d': { in: { criteria: [c({ id: 'c1', gpt: 'met', deepseek: 'not_met', jev: 'uncertain' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'missing', jev: 'met' })] }, dest: 'human' },
  // both exclude, same criterion
  '8a': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'not_met', evidence: 'consistent' })], jevConfirm: 'exclude' }, dest: 'exclude' },
  '8b': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'not_met', evidence: 'consistent' })], jevConfirm: 'overturn' }, dest: 'human' },
  '9a': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'not_met', evidence: 'contradictory', jev: 'not_met' })] }, dest: 'exclude' },
  '9b': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'not_met', evidence: 'contradictory', jev: 'met' })] }, dest: 'human' },
  '10a': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'missing', jev: 'not_met' })] }, dest: 'exclude' },
  '10b': { in: { criteria: [c({ gpt: 'not_met', deepseek: 'missing', jev: 'met' })] }, dest: 'human' },
  '11': { in: { criteria: [c({ gpt: 'missing', deepseek: 'missing' })] }, dest: 'human' },
  // both exclude, reasons on different criteria
  '12a': { in: { criteria: [c({ id: 'c1', gpt: 'not_met', deepseek: 'met', jev: 'not_met' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'not_met', jev: 'uncertain' })] }, dest: 'exclude' },
  '12b': { in: { criteria: [c({ id: 'c1', gpt: 'not_met', deepseek: 'met', jev: 'uncertain' }), c({ id: 'c2', priority: 2, gpt: 'met', deepseek: 'not_met', jev: 'uncertain' })] }, dest: 'human' }
};

const tally = { include: 0, exclude: 0, human: 0 };
for (const [path, spec] of Object.entries(cases)) {
  const r = d(spec.in);
  assert.equal(r.path, path, 'path ' + path + ' got ' + r.path + ' ' + JSON.stringify(r));
  assert.equal(r.destination, spec.dest, 'destination for ' + path + ': ' + r.destination);
  tally[r.destination]++;
}
assert.equal(tally.include, 6, 'six direct-include paths, got ' + tally.include);
assert.equal(tally.exclude, 9, 'nine exclude paths, got ' + tally.exclude);
assert.equal(tally.human, 14, 'fourteen to-human paths, got ' + tally.human);
// Auto destinations carry a confidence; human paths do not.
for (const path of Object.keys(cases)) { const r = d(cases[path].in); assert.equal(!!r.confidence, r.destination !== 'human', 'confidence presence for ' + path); }
console.log('PASS: all 29 full-text screening paths route to the plan\'s destinations (6 include, 9 exclude, 14 human)');
