/* Search strategy: MeSH check of the search words. Each source wording is looked up as a possible heading, and
 * entry terms of a verified heading are grounded on it. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchBackground=api;})(typeof window==='object'?window:globalThis,function(root){
'use strict';
const P=root.AIMSTEPSearchPipeline||(typeof require==='function'?require('./pipeline.js'):null);

// Step 2: check claimed headings, and look up the source wording of each element as a possible heading.
async function checkVocabulary(project,{sources,signal,onProgress=()=>{},runId=project.run?.id,only=null}){
 if(!sources?.meshLookup)return project;
 const targets=project.terms.filter(t=>(!only||only.includes(t.id))&&t.status!=='discarded'&&(t.vocabulary?.claimed?.startsWith('mesh')||t.relation==='source_wording'));
 let done=0;
 for(const term of targets){
  onProgress({stage:'vocabulary',done,total:targets.length});
  const result=await sources.meshLookup(term.term,{signal});
  if(runId&&!P.acceptReply(project,{runId}))return project;
  // A free-text term stays free text; the lookup only records whether it is also a heading.
  if(term.vocabulary?.claimed==='free_text')term.vocabulary={...term.vocabulary,lookup:result.status,checked_at:result.checked_at};
  else P.applyVocabulary(term,result);
  // A source wording that is itself a heading adds the heading as a term of its own.
  if(term.vocabulary?.claimed==='free_text'&&result.status==='verified'&&!project.terms.some(t=>t.element_id===term.element_id&&(t.vocabulary?.id===result.id&&t.vocabulary.type===result.type||P.fold(t.term).text===P.fold(result.label).text))){
   project.terms.push({id:'T'+(project.terms.length+1),element_id:term.element_id,term:result.label,language:'en',relation:'synonym',
    source:{id:result.id,kind:'vocabulary',quote:result.label},ambiguity:null,vocabulary:{claimed:result.type,...result},origin:'vocabulary',reasons:[]});
  }
  done++;
 }
 P.groundOnEntryTerms(project.terms);
 return project;
}
return {checkVocabulary};
});
