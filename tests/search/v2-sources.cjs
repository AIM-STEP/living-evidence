'use strict';
// Search strategy v2: database services against fixed simulated responses (section 9). Synthetic, no network.
const assert=require('node:assert/strict');
global.AIMSTEPSearchPipeline=require('../../app/search/pipeline.js');
const S=require('../../app/search/sources.js');

// A minimal XML reader for the fixed EFetch replies: one <PMID> per article.
const parseXML=xml=>{const pmids=[...String(xml).matchAll(/<PMID>(\d+)<\/PMID>/g)].map(m=>m[1]);
 return {querySelector:()=>null,querySelectorAll:()=>pmids.map(pmid=>({querySelector:s=>s==='MedlineCitation > PMID'?{textContent:pmid}:null,querySelectorAll:()=>[],getAttribute:()=>null}))};};
const json=data=>({ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data),headers:{get:()=>null}});
const xml=ids=>({ok:true,status:200,text:async()=>ids.map(id=>'<PubmedArticle><PMID>'+id+'</PMID></PubmedArticle>').join(''),headers:{get:()=>null}});
const fast={gap:0,retryDelay:1,parseXML};

(async()=>{
 // Section 9, case 4: PubMed reports 10,001; one slice repeats a record, another misses one; resuming completes it.
 const all=Array.from({length:10001},(_,i)=>String(i+1));
 let missOne=true;
 const pubmed=async(url,init)=>{
  const u=new URL(url);
  if(u.pathname.endsWith('efetch.fcgi')){const ids=new URLSearchParams(init.body).get('id').split(',');
   // The first fetch of the last batch loses one record.
   if(missOne&&ids.includes('10001')){missOne=false;return xml(ids.filter(id=>id!=='10001'));}
   return xml(ids);}
  const term=u.searchParams.get('term'),retmax=Number(u.searchParams.get('retmax'));
  const range=term.match(/"(\d{4})\/\d\d\/\d\d"\[dp\] : "(\d{4})\/\d\d\/\d\d"\[dp\]/);
  if(!range)return json({esearchresult:{count:'10001',idlist:[]}});
  // Records 1..5000 before 1950, 5001..10001 from 1950; the second slice repeats record 5000 once.
  const lo=Number(range[1]),hi=Number(range[2]);
  let ids=all.filter(id=>{const y=Number(id)<=5000?1900:2000;return y>=lo&&y<=hi;});
  if(lo>=1950&&ids.length)ids=[...ids.slice(0,-1),'5000'];
  return json({esearchresult:{count:String(lo>=1950&&ids.length?5001:ids.length),idlist:retmax?ids.slice(0,retmax):[]}});
 };
 const store=new Map();let checkpoints=0;
 const state={query:'synthetic'};
 await S.runPubmed(state,{...fast,fetch:pubmed,saveRecords:list=>list.forEach(r=>store.set(r.pmid,r)),saveState:()=>{checkpoints++;}});
 assert.equal(state.total,10001);
 assert(state.slices.length>=2&&state.slices.every(s=>s.count<=9999),'exhaustive slices of at most 9,999');
 assert.equal(state.status,'partial');
 assert.deepEqual(state.reconciliation.duplicates,['5000']);
 assert.equal(state.reconciliation.unaccounted,1,'the record no slice returned is reported');
 assert(checkpoints>3,'checkpoints after every step');
 // The service is fixed; resuming fetches only what is missing and completes the source.
 const fixed=async(url,init)=>{const u=new URL(url);if(u.pathname.endsWith('efetch.fcgi'))return xml(new URLSearchParams(init.body).get('id').split(','));
  const term=u.searchParams.get('term'),retmax=Number(u.searchParams.get('retmax')),range=term.match(/"(\d{4})\/\d\d\/\d\d"\[dp\] : "(\d{4})\/\d\d\/\d\d"\[dp\]/);
  if(!range)return json({esearchresult:{count:'10001',idlist:[]}});
  const lo=Number(range[1]),hi=Number(range[2]),ids=all.filter(id=>{const y=Number(id)<=5000?1900:2000;return y>=lo&&y<=hi;});
  return json({esearchresult:{count:String(ids.length),idlist:retmax?ids.slice(0,retmax):[]}});};
 let fetched=0;
 await S.runPubmed(state,{...fast,fetch:async(u,i)=>{if(String(u).includes('efetch'))fetched+=new URLSearchParams(i.body).get('id').split(',').length;return fixed(u,i);},
  saveRecords:list=>list.forEach(r=>store.set(r.pmid,r))});
 assert.equal(state.status,'complete');assert.equal(store.size,10001);assert.equal(fetched,1,'only the missing record is fetched again');

 // Europe PMC: cursor pages with a source:id key; a cursor that stops moving keeps a partial, resumable result.
 const pages=[{hitCount:3,nextCursorMark:'A',resultList:{result:[{id:'1',source:'MED'},{id:'2',source:'MED'}]}},
  {hitCount:3,nextCursorMark:'A',resultList:{result:[]}}];
 let call=0;const epmcState={query:'q'};const saved=[];
 await S.runEuropePmc(epmcState,{...fast,fetch:async()=>json(pages[call++]),saveRecords:l=>saved.push(...l)});
 assert.deepEqual([epmcState.status,epmcState.stalled,saved.length,epmcState.cursor],['partial',true,2,'A']);
 await S.runEuropePmc(epmcState,{...fast,fetch:async()=>json({hitCount:3,nextCursorMark:'B',resultList:{result:[{id:'2',source:'MED'},{id:'X9',source:'PPR'}]}}),saveRecords:l=>saved.push(...l)});
 assert.deepEqual([epmcState.status,saved.length],['complete',3],'resumes from the saved cursor without repeating records');

 // MeSH: an exact heading is verified; a timeout is "unavailable", not "not found".
 const mesh=async url=>{const u=new URL(url);if(u.pathname.endsWith('esearch.fcgi'))return json({esearchresult:{idlist:['68015535']}});
  return json({result:{uids:['68015535'],68015535:{ds_meshui:'D015535',ds_recordtype:'descriptor',ds_meshterms:['Arthritis, Psoriatic','Psoriatic Arthritis'],ds_scopenote:'A type'}}});};
 const v=await S.meshLookup('Psoriatic Arthritis',{...fast,fetch:mesh});
 assert.deepEqual([v.status,v.type,v.id,v.label],['verified','mesh_descriptor','D015535','Arthritis, Psoriatic']);
 assert.equal((await S.meshLookup('AIN457',{...fast,fetch:async()=>json({esearchresult:{idlist:[]}})})).status,'not_found');
 assert.equal((await S.meshLookup('x',{...fast,fetch:async()=>{throw new TypeError('timeout');}})).status,'unavailable');

 // Validation: present, in range, found, and the block that missed a report.
 const val=async url=>{const term=new URL(url).searchParams.get('term');
  if(/^\(secukinumab\)/.test(term))return json({esearchresult:{count:'1',idlist:['11']}});
  if(/^\(arthritis\)/.test(term))return json({esearchresult:{count:'2',idlist:['11','22']}});
  if(term.startsWith('(full)'))return json({esearchresult:{count:'1',idlist:['11']}});
  return json({esearchresult:{count:'2',idlist:['11','22']}});};
 const checks=await S.validatePubmed([{id:'V1',pmid:'11'},{id:'V2',pmid:'22'},{id:'V3'}],{query:'full',blocks:[{element_id:'E1',query:'arthritis'},{element_id:'E2',query:'secukinumab'}]},{...fast,fetch:val});
 assert.deepEqual(checks.V1,{retrievable:true,in_range:true,found:true,missed_blocks:[]});
 assert.deepEqual(checks.V2.missed_blocks,['E2']);assert.equal(checks.V3.retrievable,false);

 // Imports from platforms that run outside AIM-STEP.
 const ris=S.importFile('embase.ris','TY  - JOUR\nTI  - A trial\nDO  - 10.1/x\nPY  - 2020\nAN  - 123456\nER  - \nTY  - JOUR\nTI  - Another\nER  - \n');
 assert.deepEqual(ris.map(r=>r.title),['A trial','Another']);assert.equal(ris[0].doi,'10.1/x');
 const nb=S.importFile('pubmed.nbib','PMID- 111\nTI  - First\nAB  - Text\n\nPMID- 222\nTI  - Second\n');
 assert.deepEqual(nb.map(r=>r.pmid),['111','222']);
 assert.deepEqual(S.importFile('c.csv','Title,DOI,Year\n"A, trial",10.1/y,2021\n').map(r=>[r.title,r.doi]),[['A, trial','10.1/y']]);
 assert.throws(()=>S.importFile('x.pdf',''),/RIS/);
 console.log('PASS search v2 sources: 10,001-record PubMed slices, gap report and resume, Europe PMC cursor resume, MeSH outcomes, validation misses by block, imports');
})().catch(e=>{console.error(e);process.exit(1);});
