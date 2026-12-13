'use strict';
// Eligibility criteria that were chosen but never generated do not block the screening page;
// stale generated criteria still do.
const assert=require('assert'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const L=require(path.join(root,'app/eligibility-library.js'));
let saved=null;
const storage={getItem:key=>key==='aimstep-eligibility:synthetic'?JSON.stringify(saved):null};
const html=fs.readFileSync(path.join(root,'title-abstract-screening.html'),'utf8');
assert(!html.includes('savedCriteriaHandoffBlock(localStorage'),'the screening page only uses the screening-specific gate');
const context={eligibilityHandoffBlock:()=>L.screeningCriteriaHandoffBlock(storage,'synthetic')};

saved={activeGenerator:'machine',generationMethodChoice:'ai',machineRun:null};
assert.equal(L.criteriaHandoffBlock(saved),L.notGeneratedMessage,'other pages still see the not-generated block');
assert.equal(context.eligibilityHandoffBlock(),'','screening treats never-generated criteria as absent');

saved={activeGenerator:'machine',generationMethodChoice:'ai',question:'New question',machineRun:{question:'Old question'}};
assert.match(context.eligibilityHandoffBlock(),/Eligibility input has changed/,'stale generated criteria still block');

saved=null;
assert.equal(context.eligibilityHandoffBlock(),'','no eligibility workspace does not block');
console.log('PASS screening page: never-generated Eligibility criteria do not block the prompt or pilot; stale criteria still block');
