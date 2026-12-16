'use strict';
// Processed Main screening results can be uploaded back (user request, 2026-12-16): rows moved between the report's
// Included, Excluded and Unclear sheets, or an edited Final decision, become human decisions; unchanged rows, stale
// columns and other sheets change nothing; two different new decisions for one record save nothing. Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const records=[1,2,3,4,5].map(n=>({uid:'r'+n,title:'Synthetic trial '+n,doi:'10.1/s'+n,provenance:[{originalId:String(100+n),originalIdLabel:'Key'}]}));
const main={results:{r1:{route:'include'},r2:{route:'exclude'},r3:{route:'human'},r4:{route:'exclude'}},human:{},auditVotes:{}};
const c={source:{records},recordById:new Map(records.map(r=>[r.uid,r])),ensembleState:()=>({main,test:{},archives:[]}),ensembleCurrent:()=>true,
  ensembleAfterRefresh:async()=>{},ensembleStatus:{},now:()=>'2026-12-16T00:00:00Z',log(){},render(){},ensembleUpdateAuditR(){},
  ensembleCommit:async(apply)=>apply(),ensembleExclusionSample:m=>(m.exclusionCheck?.ids||[]).filter(id=>m.results[id]),importFileId:r=>({value:r.provenance[0].originalId})};
vm.createContext(c);
vm.runInContext(part('function csvRows(','\n}\n')+'\n}\n'+part('const ensembleDecisionWords=','async function importEnsembleReference(')+
  part('const ENSEMBLE_GROUP_SHEETS=','// Pilot test set chosen by the reviewer'),c);
const group=rows=>[['Record ID','Title','Year','DOI','Decided by','Reason'],...rows];
// The downloaded report after review: r2 moved from Excluded to Included, r3 left in Unclear, r1 unchanged;
// the Records sheet still says what it said at download (stale) except r4, whose Final decision was edited.
const sheets=[{name:'Summary',rows:[['Item','Value','Meaning'],['Records screened','5','']]},
  {name:'Included',rows:group([['101','Synthetic trial 1','','10.1/s1','Models',''],['102','Synthetic trial 2','','10.1/s2','Models','']])},
  {name:'Excluded',rows:group([['','','','','','No records']])},
  {name:'Unclear',rows:group([['103','Synthetic trial 3','','10.1/s3','Models','']])},
  {name:'Records',rows:[['Record ID','Title','Year','DOI','Final decision','Decided by'],['101','Synthetic trial 1','','','Include',''],['102','Synthetic trial 2','','','Exclude',''],
    ['103','Synthetic trial 3','','','Unclear (to full text)',''],['104','Synthetic trial 4','','','Include',''],['105','Synthetic trial 5','','','Include','']]},
  {name:'Exclusion audit',rows:[['Order','Record ID','Title','Audit decision','Reason'],['','','No automatic exclusion has been audited.']]}];
(async()=>{
  await c.importMainResults(c.ensembleMainUploadEntries(sheets),'report.xlsx');
  assert.deepEqual(Object.keys(main.human).sort(),['r2','r4'],'only changed decisions are saved');
  assert.equal(main.human.r2.decision,'yes');assert.equal(main.human.r4.decision,'yes');assert.equal(main.human.r2.uploaded,'report.xlsx');
  assert.match(c.ensembleStatus.full,/^Uploaded report\.xlsx: 2 decisions changed \(2 to Included\)\. Rows left out: 1 not yet screened by the models\.$/);
  // A plain CSV from another tool, matched by DOI or title; the decision word may be in Chinese.
  await c.importMainResults(c.ensembleReferenceEntries('DOI,Title,Decision\n10.1/s1,,排除\n,Synthetic trial 3,Include\n10.9/x,Unknown,Exclude\n'),'mine.csv');
  assert.equal(main.human.r1.decision,'no');assert.equal(main.human.r3.decision,'yes');
  assert.match(c.ensembleStatus.full,/2 decisions changed \(1 to Included, 1 to Excluded\)\. Rows left out: 1 not found in Screening source\./);
  // The same record given two different new decisions: nothing is saved.
  const before=JSON.stringify(main.human);
  await assert.rejects(c.importMainResults(c.ensembleReferenceEntries('Record ID,Decision\nr2,Exclude\nr2,Unclear\n'),'x.csv'),/two different decisions/);
  assert.equal(JSON.stringify(main.human),before);
  await assert.rejects(c.importMainResults(c.ensembleReferenceEntries('Record ID,Decision\nr2,perhaps later?\nr1,banana\n'),'x.csv'),/Unrecognised screening decision "banana"/);
  await assert.rejects(c.importMainResults(c.ensembleReferenceEntries('Record ID,Decision\nzz,Include\n'),'x.csv'),/None of the records/);
  // The downloaded 10% sample comes back: a confirmed Exclude counts as checked, an Include moves the record.
  main.exclusionCheck={ids:['r5'],population:1,seed:1,share:.1};main.results.r5={route:'exclude'};delete main.human.r2;main.results.r2={route:'exclude'};main.exclusionCheck.ids.push('r2');
  await c.importMainResults(c.ensembleMainUploadEntries([{name:'Exclusion check',rows:[['Record ID','Title','Year','DOI','Abstract','Model evidence for exclusion','Decision','Reason'],
    ['105','Synthetic trial 5','','','','','Exclude',''],['102','Synthetic trial 2','','','','','Include','']]}]),'sample.xlsx');
  assert.equal(main.human.r5.decision,'no');assert.equal(main.human.r5.exclusionCheck,true);assert.equal(main.human.r2.decision,'yes');assert.equal(main.human.r2.exclusionCheck,true);
  assert.match(c.ensembleStatus.full,/1 decision changed \(1 to Included\); 1 sampled exclusion confirmed\./);
  assert(html.includes('<input id="main-results-file" type="file" hidden>'),'the file picker lists every file; the format is recognised from the content');
  assert(html.includes('bytes[0]===0x50&&bytes[1]===0x4B?ensembleMainUploadEntries(await xlsxSheets(bytes))'),'an Excel workbook is recognised by its ZIP signature, whatever its name');
  assert(html.includes("ensembleButton('main-upload','Upload screening results',!!busy)"),'the button sits beside Download screening report');
  assert(html.includes("'Uploaded screening results ('+human.uploaded+')'"),'the report says the decision came from the upload');
  console.log('PASS main upload: moved rows and edited decisions become human decisions; unchanged rows, other sheets and conflicts save nothing');
})().catch(e=>{console.error(e);process.exit(1);});
