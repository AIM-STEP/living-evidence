// Adapter from the three models' raw full-text readings to the 29-path router
// (app/fulltext-ensemble-assess.js). Covers verbatim quote verification, the
// "exclude needs a verified not_met quote" downgrade, invalid/preflight short-circuits,
// and representative end-to-end routes.
const assert = require('node:assert/strict');
const A = require('../app/fulltext-ensemble-assess.js');

const MD = 'Methods: this was a randomised double-blind trial in adults with rheumatoid arthritis. ' +
  'Participants received the study drug for 24 weeks. The ACR20 response was the primary outcome.';
const crit = [
  { id: 'c1', dimension: 'Population', priority: 1 },
  { id: 'c2', dimension: 'Design', priority: 2 }
];
const C1 = crit.slice(0, 1);

// Both models include, every quote verified and consistent → route 1, include, high.
let r = A.assess({
  gpt: { criteria: [
    { dimension: 'Population', judgment: 'met', quote: 'adults with rheumatoid arthritis' },
    { dimension: 'Design', judgment: 'met', quote: 'randomised double-blind trial' }] },
  deepseek: { criteria: [
    { dimension: 'Population', judgment: 'yes', quote: 'adults with rheumatoid arthritis' },
    { dimension: 'Design', judgment: 'satisfied', quote: 'randomised double-blind trial' }] },
  jev: { independent: 'include' }
}, MD, crit);
assert.equal(r.path, '1'); assert.equal(r.destination, 'include'); assert.equal(r.confidence, 'high');
assert.equal(r.verdicts[0].gpt, 'met'); assert.equal(r.verdicts[0].gptQuoteOk, true);

// Both exclude on the same criterion with a verified not_met quote, JEV confirms → route 8a, exclude.
r = A.assess({
  gpt: { criteria: [{ dimension: 'Design', judgment: 'not_met', quote: 'ACR20 response was the primary outcome' }] },
  deepseek: { criteria: [{ dimension: 'Design', judgment: 'no', quote: 'ACR20 response was the primary outcome' }] },
  jev: { independent: 'exclude', confirm: 'exclude' }
}, MD, [{ id: 'c2', dimension: 'Design', priority: 1 }]);
assert.equal(r.path, '8a'); assert.equal(r.destination, 'exclude');

// Exclude claimed, but the quote is NOT in the Markdown → not_met downgraded to missing;
// both now "missing" on the one criterion → route 11, human (通用规则②).
r = A.assess({
  gpt: { criteria: [{ dimension: 'Design', judgment: 'not_met', quote: 'open-label single arm study' }] },
  deepseek: { criteria: [{ dimension: 'Design', judgment: 'no', quote: 'no control group at all' }] },
  jev: { independent: 'exclude' }
}, MD, [{ id: 'c2', dimension: 'Design', priority: 1 }]);
assert.equal(r.verdicts[0].gpt, 'missing', 'unverified not_met downgraded');
assert.equal(r.verdicts[0].deepseek, 'missing');
assert.equal(r.path, '11'); assert.equal(r.destination, 'human');

// Models split on one criterion (met vs not_met with a verified quote), JEV says not_met → route 5b, exclude.
r = A.assess({
  gpt: { criteria: [{ dimension: 'Population', judgment: 'met', quote: 'adults with rheumatoid arthritis' }] },
  deepseek: { criteria: [{ dimension: 'Population', judgment: 'not_met', quote: 'the study drug for 24 weeks' }] },
  jev: { criteria: [{ dimension: 'Population', adjudication: 'not_met' }] }
}, MD, C1);
assert.equal(r.path, '5b'); assert.equal(r.destination, 'exclude');

// Same split, but DeepSeek's not_met quote is absent from the text → downgraded to missing,
// so it becomes met-vs-missing; JEV met → route 6a, include.
r = A.assess({
  gpt: { criteria: [{ dimension: 'Population', judgment: 'met', quote: 'adults with rheumatoid arthritis' }] },
  deepseek: { criteria: [{ dimension: 'Population', judgment: 'not_met', quote: 'children under twelve' }] },
  jev: { criteria: [{ dimension: 'Population', adjudication: 'met' }] }
}, MD, C1);
assert.equal(r.verdicts[0].deepseek, 'missing');
assert.equal(r.path, '6a'); assert.equal(r.destination, 'include');

// Preflight failures short-circuit to human with no model reading.
assert.equal(A.assess({ preflight: 'P1' }, MD, crit).destination, 'human');
assert.equal(A.assess({ preflight: 'P2' }, MD, crit).path, 'P2');

// An invalid GPT or DeepSeek reading short-circuits to human (operational, outside the 29 paths).
r = A.assess({ gpt: { invalid: true, criteria: [] }, deepseek: { criteria: [] }, jev: {} }, MD, crit);
assert.equal(r.path, 'invalid'); assert.equal(r.destination, 'human');
assert.deepEqual(r.invalid, ['gpt']);

// No criteria at all → parsing problem, human.
assert.equal(A.assess({ gpt: { criteria: [] }, deepseek: { criteria: [] } }, MD, []).destination, 'human');

console.log('PASS: full-text ensemble adapter verifies quotes, downgrades unverified exclusions, and routes to the 29 paths');
