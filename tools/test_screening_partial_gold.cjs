'use strict';
// Human results that miss some test-set records are saved as far as they go; the missing records are named
// and another upload completes them (user decision, 2026-12-15). Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const records=new Map([['r1',{title:'Trial one',year:'2020',doi:'10.1/a',provenance:[{originalId:'R1',originalIdLabel:'RefID'}]}],['r2',{title:'Trial two',year:'2021'}]]);
const c={recordById:records};vm.createContext(c);
vm.runInContext(part('function importFileId(','function recordKeys(')+part('function ensemblePilotAssessed(','// Pass rule')+part('function ensembleReferenceComplete(','function ensemblePilotNotice('),c);
const test={ids:['r1','r2'],results:{r1:{},r2:{}},gold:{}};
assert.equal(c.ensembleAwaitingGoldNotice(test),'','nothing uploaded yet: no notice');
test.gold={r2:'yes'};
assert.deepEqual([...c.ensembleAwaitingGold(test)],['r1']);
assert.equal(c.ensembleAwaitingGoldNotice(test),'Human screening results are saved for 1 of 2 records. Still awaiting a human decision: AIM-STEP ID r1 · RefID R1 · Trial one (2020) · DOI 10.1/a. Enter the agreed human decision below, or upload a file with this record; Download test set now lists only the records still awaiting a decision.');
test.gold.r1='no';
assert.equal(c.ensembleAwaitingGoldNotice(test),'','complete results: no notice');
assert(!html.includes('awaiting gold-standard decisions.'),'an incomplete file is no longer refused');
assert(html.includes("'Upload remaining human screening results'"));
for(const marker of ['id="ensemble-gold-entry"','data-gold-entry=','Agreed human decision:',"goldEntered:{...test.goldEntered,[id]:{decision,at:now()}}",
  "'Human decision source'","'Entered in AIM-STEP '","enteredInAimstep:test.goldEntered||{}","row[19]==='Missed eligible record'"])assert(html.includes(marker),marker);
console.log('PASS partial human results: saved, missing records named with their IDs, completed by another upload or entered on the page with its source recorded');
