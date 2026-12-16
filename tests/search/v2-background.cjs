'use strict';
// Search strategy: the MeSH check of the search words. Synthetic, with a fixed vocabulary service.
const assert=require('node:assert/strict');
global.AIMSTEPSearchPipeline=require('../../app/search/pipeline.js');
const B=require('../../app/search/background.js');

(async()=>{
 const free={claimed:'free_text',status:'not_applicable'};
 const project={terms:[
  {id:'T1',element_id:'E1',term:'psoriatic arthritis',language:'en',relation:'source_wording',source:{id:'R-K1',kind:'criterion',quote:'psoriatic arthritis'},ambiguity:null,vocabulary:{...free},reasons:[]},
  {id:'T2',element_id:'E1',term:'psoriasis, arthritic',language:'en',relation:'synonym',source:null,ambiguity:null,vocabulary:{...free},reasons:['missing_source']},
  {id:'T3',element_id:'E2',term:'secukinumab',language:'en',relation:'source_wording',source:{id:'R-K2',kind:'criterion',quote:'secukinumab'},ambiguity:null,vocabulary:{...free},reasons:[]}]};
 const looked=[],progress=[];
 const sources={async meshLookup(term){looked.push(term);
  if(term==='psoriatic arthritis')return {status:'verified',type:'mesh_descriptor',id:'D015535',label:'Arthritis, Psoriatic',entry_terms:['Psoriatic Arthritis','Psoriasis, Arthritic']};
  if(term==='secukinumab')return {status:'unavailable'};
  return {status:'not_found'};}};
 await B.checkVocabulary(project,{sources,runId:null,onProgress:p=>progress.push(p.done)});
 assert.deepEqual(looked,['psoriatic arthritis','secukinumab'],'only source wordings are looked up');
 assert.deepEqual(progress,[0,1]);
 const heading=project.terms.find(t=>t.vocabulary?.type==='mesh_descriptor');
 assert.equal(heading.term,'Arthritis, Psoriatic','the heading of the source wording is added as its own term');
 assert.equal(heading.element_id,'E1');
 assert.equal(project.terms.find(t=>t.term==='psoriatic arthritis').vocabulary.claimed,'free_text','the source wording stays free text');
 const entry=project.terms.find(t=>t.term==='psoriasis, arthritic');
 assert.deepEqual([entry.vocabulary.type,entry.vocabulary.status,entry.vocabulary.id],['entry_term','verified','D015535'],'an unsourced entry term of the verified heading is grounded on it');
 assert.equal(project.terms.find(t=>t.term==='secukinumab').vocabulary.lookup,'unavailable');
 // Without a lookup service the words are left as they are.
 const same={terms:[]};assert.equal(await B.checkVocabulary(same,{sources:null}),same);
 console.log('PASS search v2 background: source wordings looked up, verified headings added, entry terms grounded, free text kept');
})().catch(e=>{console.error(e);process.exit(1);});
