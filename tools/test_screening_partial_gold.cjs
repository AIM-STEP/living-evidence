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
// Uploading again replaces the saved decisions for the records in the file (user request, 2026-12-15).
(async()=>{
const u={recordById:records,ensembleFastReport:new WeakMap(),ensembleStatus:{pilot:''},now:()=> 'T',fingerprint:()=> 'sig',ensembleCriteria:()=>null,render(){},
  ensembleAfterRefresh:async()=>{},ensembleCurrent:()=>true,ensembleCommit:async apply=>apply()};
vm.createContext(u);
vm.runInContext(part('function ensembleReferenceComplete(','function ensemblePilotNotice(')+part('async function importEnsembleReference(','// Pilot test set chosen'),u);
const saved={ids:['r1','r2'],results:{r1:{},r2:{}},votes:{a:{r1:'yes'},b:{r1:'yes'}},gold:{r1:'yes',r2:'no'},goldEntered:{r2:{decision:'no',at:'T0'}},approved:{at:'T0'}};
u.ensembleState=()=>({test:saved});u.ensembleFastReport.set(saved,{old:true});
u.ensembleReferenceEntries=()=>[{keys:['r1'],a:'no',b:'no',final:''},{keys:['r2'],a:'',b:'',final:'no'}];
await u.importEnsembleReference('file');
assert.deepEqual([saved.gold.r1,saved.votes.a.r1,saved.votes.b.r1,saved.gold.r2],['no','no','no','no'],'the new file replaces the saved decisions');
assert.equal(saved.goldEntered.r2,undefined,'a decision from the file replaces one entered on the page');
assert.equal(saved.approved,null,'a changed decision withdraws the approval of the earlier result');
assert.equal(u.ensembleFastReport.get(saved),undefined,'the result is recalculated');
assert.match(u.ensembleStatus.pilot,/1 saved decision changed; the result was recalculated\. The earlier approval was withdrawn\./);
const same={...saved,approved:{at:'T1'}};u.ensembleState=()=>({test:same});
await u.importEnsembleReference('file');
assert.deepEqual(same.approved,{at:'T1'},'an identical file keeps the approval');assert.equal(u.ensembleStatus.pilot,'');
assert(html.includes("upload.disabled=!test||!!busy;")&&html.includes("'Upload human screening results again'"),'the upload button stays available');
console.log('PASS partial human results: saved, missing records named with their IDs, completed by another upload or entered on the page with its source recorded, and uploaded again to replace saved decisions');
})().catch(e=>{console.error(e);process.exit(1);});
