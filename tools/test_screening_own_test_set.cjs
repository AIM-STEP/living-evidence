'use strict';
// Pilot screening: a test set the reviewer selected outside AIM-STEP (user request, 2026-12-15). The file needs
// no decision column; records are matched to Screening source; the selection is named as non-random. Synthetic.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../title-abstract-screening.html'),'utf8');
const part=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,start);return html.slice(a,b);};
const c={};vm.createContext(c);
vm.runInContext('const ensembleDecision=v=>({include:"yes",exclude:"no"})[String(v).toLowerCase()]||"";const ensembleRayyanVotes=()=>null;'+
  'function csvRows(t,s){return t.split(/\\r?\\n/).filter(Boolean).map(l=>l.split(s));}'+part('function ensembleReferenceEntry(','// Reference files from other')+
  part('function ensembleReferenceEntries(','async function importEnsembleReference(')+part('function ensembleUploadedText(','async function uploadEnsembleTestSet('),c);
const rows=c.ensembleReferenceEntries('Ref ID,Title,DOI,PMID\nX1,Trial one,10.1/a,111\nX2,Trial two,,222\n',{decisions:false});
assert.equal(rows.length,2);assert.deepEqual([...rows[1].keys],['X2','222']);assert.equal(rows[0].doi,'10.1/a');
assert.throws(()=>c.ensembleReferenceEntries('Ref ID,Title\nX1,Trial one\n'),/no screening decision column/,'human results still need decisions');
assert.throws(()=>c.ensembleReferenceEntries('Year,Journal\n2020,J\n',{decisions:false}),/match Screening source/);
const ris=c.ensembleReferenceEntries('TY  - JOUR\nTI  - Trial three\nDO  - 10.1/c\nAN  - 333\nER  - \n',{decisions:false});
assert.equal(ris[0].title,'Trial three');assert(ris[0].keys.includes('333'));
assert.equal(c.ensembleUploadedText({ids:['a','b'],selection:{file:'mine.ris',unmatched:1,earlier:0,repeated:2}}),
  'Test set: 2 records from mine.ris (your own selection, not random). Left out: 1 not found in Screening source; 2 repeated in the file.');
for(const marker of ['id="ensemble-test-upload"','id="ensemble-size-mode-uploaded"',"setting('Test set selection'",'selection:test.selection||null',
  'Finish this round (upload its human screening results) before uploading another test set.'])assert(html.includes(marker),marker);
console.log('PASS own pilot test set: decision-free CSV/RIS parsing, PMID keys, non-random label, report fields and the unfinished-round guard');
