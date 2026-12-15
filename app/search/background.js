/* Search strategy v2: orchestration of steps 1 and 2 and the author's decisions.
 * One extraction per input version; one retry inside the server when the structure is unreadable; one targeted
 * second pass for core criteria that no element covers; the rest goes to the author. Every reply carries its run
 * ID, and a reply for an older run or strategy is kept apart instead of overwriting the author's work. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchBackground=api;})(typeof window==='object'?window:globalThis,function(root){
'use strict';
const P=root.AIMSTEPSearchPipeline||(typeof require==='function'?require('./pipeline.js'):null);
const now=()=>new Date().toISOString();
const uid=prefix=>prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
const FORMAT='aimstep-search/v2';

function blankProject(){
 return {format:FORMAT,method:P.VERSION,revision:0,created_at:now(),updated_at:now(),input:null,seeds:[],validation:{refs:[],frozen_at:null},
  scope:{platforms:['pubmed','europepmc'],coverage:{start:'',end:''},language:'',basis:'',supplementary_sources:'',author_terms:[]},
  run:null,runs_history:[],elements:[],terms:[],relations:[],dropped:[],decisions:[],late:[],strategy:null,validation_result:{},
  trials:{},executions:[],supplementary:[]};
}
function touch(project){project.revision=(project.revision||0)+1;project.updated_at=now();return project;}
// Keep author terms as {id, element, term}.
function authorTerms(project){return (project.scope.author_terms||[]).map((t,i)=>({id:t.id||'AT'+(i+1),element:t.element||'',term:t.term||''})).filter(t=>t.term);}

// Step 1. modelClient.extract(payload, signal) returns the server reply ({provider, model, requested_model,
// answer, ms, usage, fallback_reason}). sources.meshLookup(term) checks the vocabulary (step 2).
async function generate(project,{modelClient,sources,signal,onProgress=()=>{}}){
 if(!project.input?.criteria?.length)throw Object.assign(new Error('Confirm the criteria first: there is no criterion to search.'),{code:'NO_CRITERIA'});
 const leak=P.leakage(project.seeds,project.validation.refs);
 if(leak.length)throw Object.assign(new Error('A development seed and a validation report belong to the same study or report. Regroup them before generating.'),{code:'LEAKAGE',issues:leak});
 const run={id:uid('run'),input_version:project.input.version,started_at:now(),status:'running',calls:[],model:null};
 project.run=run;
 const seeds=project.seeds.map(s=>({id:s.id,title:s.title||'',abstract:s.abstract||'',index_terms:s.index_terms||[]}));
 const base={question:project.input.question,framework:project.input.framework,
  criteria:project.input.criteria.map(c=>({id:c.id,field:c.field,direction:c.direction,text:c.text})),author_terms:authorTerms(project),seed_records:seeds};
 onProgress({stage:'extract'});
 const reply=await modelClient.extract({...base,mode:'full'},signal);
 if(!P.acceptReply(project,{runId:run.id}))return {late:true};
 const record=r=>({step:r.step,provider:r.provider,model:r.model,requested_model:r.requested_model||null,ms:r.ms,fallback_reason:r.fallback_reason||null,at:now()});
 run.calls.push(record({...reply,step:'extract'}));
 run.model={provider:reply.provider,id:reply.model,requested:reply.requested_model||null,fallback_reason:reply.fallback_reason||null,prompt_version:reply.version||null};
 let checked=P.checkAnswer(reply.answer,project.input,{authorTerms:authorTerms(project),seeds});
 // One targeted second pass for core criteria that no element covers (method, section 3).
 const missing=P.uncovered(project.input,checked.elements);
 if(missing.length){
  onProgress({stage:'supplement'});
  const more=await modelClient.extract({...base,mode:'supplement',targets:missing.map(c=>c.id)},signal);
  if(!P.acceptReply(project,{runId:run.id}))return {late:true};
  run.calls.push(record({...more,step:'supplement'}));
  const extra=P.checkAnswer(more.answer,project.input,{authorTerms:[],seeds,origin:'supplement',startElement:checked.elements.length,startTerm:checked.terms.length});
  checked={elements:[...checked.elements,...extra.elements],terms:[...checked.terms,...extra.terms],relations:[...checked.relations,...extra.relations],dropped:[...checked.dropped,...extra.dropped]};
 }
 const stillMissing=P.uncovered(project.input,checked.elements);
 Object.assign(project,{elements:checked.elements,terms:checked.terms,relations:checked.relations,dropped:checked.dropped,strategy:null,validation_result:{},trials:{}});
 project.missing_criteria=stillMissing.map(c=>({criterion_id:c.id,field:c.field,text:c.text}));
 await checkVocabulary(project,{sources,signal,onProgress,runId:run.id});
 if(!P.acceptReply(project,{runId:run.id}))return {late:true};
 P.routeAll(project);
 run.status='complete';run.finished_at=now();
 project.runs_history=[...(project.runs_history||[]).slice(-19),{id:run.id,started_at:run.started_at,finished_at:run.finished_at,model:run.model,calls:run.calls,input_version:run.input_version}];
 touch(project);
 return {project};
}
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
// Author decisions (section 6): accept, discard (with a reason), choose a reading, change an element's use,
// confirm a relation. Each is kept with its time and author.
function decide(project,{target,action,value=null,reason='',by=''}){
 const decision={id:'D'+((project.decisions||[]).length+1),target,action,value,reason:String(reason||'').slice(0,1000),by:String(by||'').slice(0,200),at:now()};
 const term=project.terms.find(t=>t.id===target),element=project.elements.find(e=>e.id===target),relation=project.relations[Number(String(target).replace(/^REL/,''))];
 if(term){
  if(action==='accept'||action==='discard'){if(action==='discard'&&!decision.reason)throw new Error('Give a reason for discarding the term.');term.decision={action,reason:decision.reason,source:value||'',decision_id:decision.id};}
  else if(action==='reading'){if(!term.ambiguity)throw new Error('The term has no alternative readings.');term.ambiguity.chosen=value;term.decision={action:'reading',value,decision_id:decision.id};}
  else if(action==='reopen'){delete term.decision;if(term.ambiguity)term.ambiguity.chosen=null;}
  else throw new Error('Unknown decision.');
 }else if(element){
  if(action==='use'){if(!P.USES.includes(value))throw new Error('Unknown use.');element.use=value;element.use_by='author';element.use_decision=decision.id;}
  else if(action==='remove'){element.removed=true;element.removed_reason=decision.reason;}
  else if(action==='restore'){element.removed=false;}
  else throw new Error('Unknown decision.');
 }else if(relation){
  if(action==='confirm')relation.author_confirmed=true;else if(action==='reject'){relation.author_confirmed=false;relation.span=null;relation.rejected=true;}
  else throw new Error('Unknown decision.');
 }else throw new Error('The item was not found.');
 project.decisions=[...(project.decisions||[]),decision];
 P.routeAll(project);
 project.strategy=null;
 return touch(project);
}
// An author term added to an element: the author is its source.
function addTerm(project,{element_id,term,by=''}){
 const text=String(term||'').trim();if(!text)throw new Error('Enter a term.');
 const element=project.elements.find(e=>e.id===element_id);if(!element)throw new Error('The element was not found.');
 if(project.terms.some(t=>t.element_id===element_id&&P.fold(t.term).text===P.fold(text).text))throw new Error('The element already has this term.');
 const id='T'+(Math.max(0,...project.terms.map(t=>Number(t.id.slice(1))||0))+1);
 project.terms.push({id,element_id,term:text.slice(0,300),language:'en',relation:'synonym',source:{id:'author',kind:'author',quote:text,by},
  ambiguity:null,vocabulary:{claimed:'free_text',status:'not_applicable'},origin:'author',reasons:[]});
 P.routeAll(project);project.strategy=null;touch(project);
 return id;
}
// Step 3: freeze the compiled strategy as an immutable snapshot (section 7).
function freeze(project){
 const compiled=P.compileAll(project);
 const missing=P.missingCore(project.input||{criteria:[]},project.elements.filter(e=>!e.removed));
 project.strategy={...compiled,frozen_at:now(),method:P.VERSION,missing_core:missing,
  snapshot:{elements:project.elements.map(e=>({id:e.id,label:e.label,field:e.field,use:e.use,removed:!!e.removed})),
   terms:project.terms.filter(t=>t.status==='usable').map(t=>({id:t.id,element_id:t.element_id,term:t.term,form:P.searchForm(t)})),scope:JSON.parse(JSON.stringify(project.scope))}};
 for(const p of Object.values(project.strategy.platforms))if(missing.length){p.runnable=false;p.blocked=[...new Set([...p.blocked,'core_concept_missing'])];}
 touch(project);
 return project.strategy;
}
return {FORMAT,blankProject,touch,generate,checkVocabulary,decide,addTerm,freeze,uid};
});
