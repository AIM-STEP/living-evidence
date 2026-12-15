'use strict';
// Changing the pilot test-set size redraws a set the models have not screened; a screened set keeps its size
// and the page says why (user report, 2026-12-15). Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const c={};vm.createContext(c);vm.runInContext(part('function ensembleUnscreened(','function ensemblePriorTests('),c);
assert.equal(c.ensembleUnscreened({results:{},gold:{}}),true);
assert.equal(c.ensembleUnscreened({results:{a:{}},gold:{}}),false,'a model result makes it screened');
assert.equal(c.ensembleUnscreened({results:{},gold:{a:'yes'}}),false,'a human result makes it screened');
assert.equal(c.ensembleUnscreened({skipped:true,results:{},gold:{}}),false);
assert.equal(c.ensembleUnscreened(null),false);
assert(html.includes("const current=active&&!ensembleTestReport(active)&&!(ensembleUnscreened(active)&&resized)?active:null;"),'an unscreened set is redrawn only at a new size');
assert(html.includes("filter(round=>!(round.test===previous?.test&&!round.main&&ensembleUnscreened(round.test)))"),'a replaced unscreened set is not kept as an earlier round');
assert(html.includes("so its size cannot change."),'a screened set explains why its size stays');
console.log('PASS test-set size: unscreened sets are redrawn and replaced; screened sets keep their size with an explanation');
