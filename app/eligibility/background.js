/* Eligibility criteria v2 orchestrator behind the established page (technical plan of 2026-12-15).
 * Steps: 1 prepare the original, 2 register explicit clauses, 3 one GPT extraction, 4 program checks,
 * 5 completeness with one targeted supplement, 6 route to effect or to the author. Translation into English
 * runs on the local model. The page's saved criteria format and the downstream handoff are unchanged. */
(function(root,factory){
 const load=(name,global)=>typeof module==='object'&&module.exports?require(name):root[global];
 const api=factory(root,load('./pipeline.js','AIMSTEPEligibilityPipeline'),load('./translation.js','AIMSTEPEligibilityTranslation'),
  load('../eligibility-reset.js','AimstepEligibilityReset'),load('./lessons.js','AIMSTEPEligibilityLessons'),load('./sparse-input.js','AIMSTEPEligibilitySparseInput'));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPEligibilityBackground=api;
})(typeof window==='object'?window:globalThis,function(root,P,T,Reset,Lessons,Sparse){
'use strict';
const {currentEpoch,requireEpoch,projectKeys,resetProject}=Reset;
const SCHEMA='eligibility-v4';
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const fail=(code,message)=>{throw new T.EligibilityError(code,'background',message);};
const now=()=>new Date().toISOString();
function signature(value){
 if(!value)return 'legacy-null';
 const machine=value.activeGenerator==='machine';
 const view={question:value.question,framework:value.framework,rows:machine?value.machineCriteria:value.criteria,refinement:machine?value.machineRefinement:value.manualRefinement};
 if(value.generationMethodChoice==='manual')view.manualInput=[value.manualFramework,value.criteria,value.dateRange,value.language,value.limitsOther,value.reviewType];
 return 'legacy-'+T.hash(JSON.stringify(view));
}
// Earlier versions kept an unfinished run's verified rules; this method shows nothing until a run completes.
function readGenerationDraft(){return null;}
const FRAMEWORK_IDS={PICO:'pico',PICOS:'pico',PECO:'peco',PECOS:'peco',PEO:'peo',PCC:'pcc',PICo:'pico_qualitative',CoCoPop:'cocopop',PIRD:'pird',SPIDER:'spider'};
// Which lesson a failed check teaches, for the extraction notebook's prompt ranking.
const LESSON={quote_not_found:'source_fidelity',number_changed:'source_fidelity',number_missing:'source_fidelity',comparator_changed:'age_bound',
 unit_changed:'source_fidelity',negation_changed:'source_fidelity',exception_dropped:'logical_scope',field_outside_framework:'framework_display',wording_missing:'source_fidelity'};

async function create({projectId,storage=root.localStorage,frameworkConfig,baseURL,translate}={}){
 if(!projectId)fail('PROJECT_REQUIRED','Open a registered project first.');
 const config=frameworkConfig||await root.fetch(new URL('config/eligibility-frameworks.json?v=20261215-eligibility-v2',baseURL||new URL('.',root.location.href).href)).then(r=>{if(!r.ok)throw Error('Could not load framework definitions.');return r.json();});
 const FRAMES=P.frameworks(config);
 const keys=projectKeys(projectId);
 const read=key=>JSON.parse(storage.getItem(key)||'null');
 function current(){
  const saved=read(keys.project),epoch=currentEpoch(storage,projectId);
  if(saved?.schema===SCHEMA&&saved.project_id===projectId&&(saved.criteria_epoch??null)===epoch)return saved;
  // An earlier method's record (or none): start a v2 record that continues its revision number.
  return {schema:SCHEMA,project_id:projectId,criteria_epoch:epoch,revision:saved?.revision??0,created_at:now(),updated_at:now(),
   candidates:[],clauses:[],suggestions:[],decisions:[],criteria:[],author_edits:[],calls:[],dropped:[],frameworks:FRAMES.map(f=>({framework_id:f.framework_id,display_name:f.display_name,slots:f.slots.map(s=>({slot_id:s.slot_id}))}))};
 }
 const view=record=>P.projection(record);
 function staged(project,expectedRevision,expectedSignature,classic=view(project)){return {project,expectedRevision,expectedSignature,classic};}
 function requireCurrentView(legacy){
  const stored=read(keys.legacy);
  if(stored?.eligibility_v3_revision!=null&&legacy?.eligibility_v3_revision!==stored.eligibility_v3_revision)
   fail('VERSION_CONFLICT','The criteria changed in another session. Reload the current criteria before generating.');
 }
 function validate(stage){
  requireEpoch(storage,projectId,stage.project.criteria_epoch);
  if((read(keys.project)?.revision??0)!==stage.expectedRevision||signature(read(keys.legacy))!==stage.expectedSignature)
   fail('VERSION_CONFLICT','The criteria changed while this request was running. Your newer edits have been kept.');
 }
 function transaction(stage,writeLegacy){
  validate(stage);
  const names=Object.values(keys),before=names.map(key=>storage.getItem(key));
  try{
   const result=writeLegacy();
   requireEpoch(storage,projectId,stage.project.criteria_epoch);
   stage.project.last_published_legacy_signature=signature(read(keys.legacy));
   storage.setItem(keys.project,JSON.stringify(stage.project));
   storage.removeItem(keys.draft);
   return result;
  }catch(error){
   // A reset that superseded this stage must never be undone by an old rollback.
   if(currentEpoch(storage,projectId)===(stage.project.criteria_epoch??null)){
    names.forEach((key,i)=>{try{before[i]==null?storage.removeItem(key):storage.setItem(key,before[i]);}catch(_){}});
   }
   throw error;
  }
 }
 function refreshPresentation(){return null;}

 // ------------------------------------------------------------ steps 3-6 for one batch of candidates
 function build(answerCandidates,sources,clauses,scope,origin,start,dropped){
  const out=[];
  answerCandidates.forEach((raw,index)=>{
   // Only an outcome can be a review focus without restricting eligibility (plan, step 7).
   const c={id:'K'+(start+index+1),origin,field:raw.field,direction:raw.direction==='exclude'?'exclude':'include',
    role:raw.role==='focus'&&raw.field==='outcome'?'focus':'eligibility',...(raw.role==='focus'&&raw.field!=='outcome'&&{role_corrected:true}),
    wording:String(raw.wording||'').trim().replace(/[.。;；]+$/u,''),quote:String(raw.quote||''),verbatim:!!raw.verbatim,
    ambiguity:Array.isArray(raw.ambiguity?.readings)&&raw.ambiguity.readings.filter(r=>String(r).trim()).length>1?{readings:raw.ambiguity.readings.map(String)}:null};
   c.span=P.locate(c.quote,sources);
   if(!c.span){
    // A partly correct quote that belongs to a registered clause goes to the author; anything else was invented.
    const clause=clauses.find(cl=>P.overlap(c.quote,cl.quote)>=.6);
    if(!clause){dropped.push({wording:c.wording,quote:c.quote,field:c.field,reason:'quote_not_found_anywhere',at:now()});return;}
    c.clause_quote=clause.quote;
   }
   const result=P.checkCandidate(c,c.span,scope,clauses);
   c.check=result.check;c.check_reasons=result.reasons;
   out.push(c);
  });
  return out;
 }
 async function extractRequest(modelClient,payload,signal){
  if(typeof modelClient?.extract!=='function')fail('MODEL_UNAVAILABLE','The extraction service is not connected.');
  return modelClient.extract(payload,signal);
 }
 // English criteria from source-language wording, on the local model.
 async function toEnglish(record,modelClient,signal,language){
  const items=[],english=language.startsWith('en');
  // An English source needs translation only where a passage is in another script.
  const need=text=>typeof text==='string'&&!!text.trim()&&(!english||T.needsSourceTranslation(text,'en'));
  for(const c of record.candidates){
   if(need(c.wording))items.push(c.wording);
   for(const reading of c.ambiguity?.readings||[])if(need(reading))items.push(reading);
  }
  if(need(record.review_topic))items.push(record.review_topic);
  let texts={};
  const from=english?T.sourceLanguage(null,items.join(' ')):language;
  const plan=items.length?T.translationPlan('en',items,from==='en'?'mul':from):null;
  if(plan){
   const request=(payload,schema,instruction,s)=>modelClient.request('translate_criteria',record,payload,schema,instruction,s);
   texts=(await T.translateCriteria(plan,request,signal)).texts;
  }
  const inEnglish=text=>String((need(text)?texts[text]:text)??'').trim().replace(/[.。;；]+$/u,'');
  for(const c of record.candidates){
   c.text=c.wording?inEnglish(c.wording):'';
   if(c.ambiguity)c.readings_text=c.ambiguity.readings.map(inEnglish);
  }
  record.review_topic_text=inEnglish(record.review_topic||'')||'';
 }
 function suggestionsFor(record,input){
  if(!Sparse||!input.registration||input.sources.length!==1||Array.from(input.sources[0].text).length>180)return [];
  const active=record.candidates.filter(c=>!c.dropped&&c.role==='eligibility');
  const fields=[...new Set(active.map(c=>c.field))];
  if(fields.length!==1)return [];
  const frame=FRAMES.find(f=>f.framework_id===record.framework);
  const elements=active.map(c=>({dimension_id:c.field,information_status:'explicit',semantic_role:'eligibility_condition'}));
  let found=[];
  try{found=Sparse.suggestions({sparse_dimension:fields[0],context:{registration:input.registration}},frame,elements);}catch{return [];}
  return found.slice(0,2).map((item,i)=>({id:'S'+(i+1),field:item.dimension,direction:'include',prompt:item.prompt,rationale:item.rationale,
   references:item.references,options:[].concat(item.criterion||[]).filter(Boolean),status:'suggested'}));
 }

 async function generate({legacy,question,reviewType,questionType,registration,sources=[],manualFramework,languageSample,modelClient,signal,onProgress}){
  requireEpoch(storage,projectId,legacy?.criteria_epoch);
  requireCurrentView(legacy);
  const saved=current(),revision=read(keys.project)?.revision??0,expected=signature(read(keys.legacy));
  // Step 1: the original texts, each with its own identifier and position system.
  const inputs=sources.filter(s=>typeof s?.text==='string'&&s.text.trim()).map((s,i)=>({id:'D'+String(i+1).padStart(3,'0'),version:1,name:s.name||'Source',
   page:s.page||null,kind:s.kind||'text',verification:s.verification||'original-text',text:s.text}));
  if(!inputs.length&&question)inputs.push({id:'D001',version:1,name:'Question / voice input',kind:'text',verification:'original-text',text:question});
  if(!inputs.length)fail('INPUT_REQUIRED','Enter text, record speech, or attach a readable document.');
  const record={...current(),candidates:[],clauses:[],suggestions:[],decisions:[],criteria:[],author_edits:[],calls:[],dropped:[],
   revision:revision+1,updated_at:now(),method:P.VERSION};
  record.input={question:question||'',reviewType:reviewType||'',questionType:questionType||'',registration:registration||null,
   manualFramework:manualFramework||null,sources:inputs};
  // Step 2: register explicit clauses without a model.
  record.clauses=P.registerClauses(inputs);
  // Step 3: one extraction call.
  const counts=Lessons?.readCounts(storage,keys.lessons)||{};
  const hint=Lessons?.prompt('extract_elements',{question:{sources:inputs.map(s=>({original_text:s.text}))}},counts)||'';
  const hints=hint?hint.replace(/^\s*Extraction notebook — /,'').split(/(?<=\.)\s+(?=[A-Z])/).slice(0,2):[];
  const request={sources:inputs.map(({id,name,text})=>({id,name,text})),frameworks:FRAMES,review_type:reviewType||'',question_type:questionType||'',
   registration:registration||null,framework_requested:FRAMEWORK_IDS[manualFramework]||null,hints};
  const observed=new Set();
  try{
   onProgress?.('Extracting criteria…',{phase:'extract'});
   const reply=await extractRequest(modelClient,{...request,mode:'full'},signal);
   signal?.throwIfAborted();
   const answer=reply.answer||{};
   record.framework=FRAMES.some(f=>f.framework_id===answer.framework)?answer.framework:FRAMEWORK_IDS[manualFramework]||'pico';
   record.review_topic=String(answer.review_topic||'').trim();
   record.model={provider:reply.provider,id:reply.model,fallback_reason:reply.fallback_reason||null};
   record.calls.push({step:'extract',provider:reply.provider,model:reply.model,ms:reply.ms,usage:reply.usage||null,fallback_reason:reply.fallback_reason||null,at:now()});
   const scope=P.fieldsInScope(record);
   // Step 4: program checks.
   onProgress?.('Checking criteria against the original…',{phase:'check'});
   record.candidates=build(Array.isArray(answer.candidates)?answer.candidates:[],inputs,record.clauses,scope,'extract',0,record.dropped);
   // Step 5: completeness against the registered clauses, with one targeted supplement.
   let missing=P.uncovered(record.clauses,record.candidates);
   if(missing.length){
    onProgress?.('Extracting clauses not yet expressed…',{phase:'supplement'});
    const more=await extractRequest(modelClient,{...request,mode:'supplement',framework_requested:record.framework,clauses:missing.map(({id,quote})=>({id,quote}))},signal);
    signal?.throwIfAborted();
    record.calls.push({step:'supplement',provider:more.provider,model:more.model,ms:more.ms,usage:more.usage||null,fallback_reason:more.fallback_reason||null,at:now()});
    record.candidates.push(...build(Array.isArray(more.answer?.candidates)?more.answer.candidates:[],inputs,record.clauses,scope,'supplement',record.candidates.length,record.dropped));
    missing=P.uncovered(record.clauses,record.candidates);
   }
   for(const clause of missing){
    observed.add('source_coverage');
    const source=inputs.find(s=>s.id===clause.source);
    record.candidates.push({id:'K'+(record.candidates.length+1),origin:'missing',field:clause.field||'other',direction:clause.direction,role:'eligibility',
     wording:'',quote:clause.quote,verbatim:false,ambiguity:null,clause_id:clause.id,
     span:{source:clause.source,version:source?.version??1,start:clause.start,end:clause.end,text:clause.quote,match:'clause'},
     check:'check_failed',check_reasons:['not_extracted'],route_reason:'missing'});
   }
   for(const c of record.candidates)for(const reason of c.check_reasons||[])if(LESSON[reason])observed.add(LESSON[reason]);
   // Step 6: route.
   P.route(record.candidates,record.clauses);
   // English criteria; the source-language wording stays with each candidate.
   record.source_language=T.sourceLanguage(answer.source_language,languageSample||inputs.map(s=>s.text).join('\n'));
   onProgress?.('Preparing the English criteria…',{phase:'translate'});
   await toEnglish(record,modelClient,signal,record.source_language);
   signal?.throwIfAborted();
   record.suggestions=suggestionsFor(record,record.input);
   record.criteria=P.effective(record);
   requireEpoch(storage,projectId,saved.criteria_epoch);
   onProgress?.('Saving eligibility criteria…',{phase:'ready'});
   return {...staged(record,revision,expected),inputLanguage:record.source_language};
  }catch(error){
   if(error?.code==='MODEL_SCHEMA_ERROR'||error?.code==='MODEL_UNAVAILABLE'||error?.code==='MODEL_TIMEOUT')observed.add('service_availability');
   throw error;
  }finally{
   if(!signal?.aborted&&observed.size&&currentEpoch(storage,projectId)===(saved.criteria_epoch??null))Lessons?.recordRun(storage,keys.lessons,observed);
  }
 }

 // ------------------------------------------------------------ author decisions (no model, except translating a rewrite)
 async function englishText(text,signal){
  const value=String(text||'').trim();
  if(!value)fail('ANSWER_REQUIRED','Enter the criterion as it should appear.');
  if(!T.needsSourceTranslation(value,'en'))return value;
  if(typeof translate!=='function')fail('TRANSLATION_UNAVAILABLE','Write the criterion in English, or connect the local model to translate it.');
  const result=await translate([value],signal);
  const english=result?.[value];
  if(!english||T.needsSourceTranslation(english,'en'))fail('TRANSLATION_FAILED','The criterion could not be translated into English. Write it in English.');
  return english;
 }
 async function decide({issue_id,option_id,answer_text,signal,criteriaEpoch}){
  requireEpoch(storage,projectId,criteriaEpoch);
  if(signal?.aborted)throw new DOMException('Confirmation stopped.','AbortError');
  const saved=current(),record=clone(saved),expected=signature(read(keys.legacy));
  const issue=P.openIssues(record).find(item=>item.issue_id===issue_id);
  if(!issue)fail('ISSUE_NOT_FOUND','This author check has already changed. Reload the saved criteria.');
  const rewrite=!option_id&&typeof answer_text==='string'&&answer_text.trim();
  if(option_id&&!issue.options.some(o=>o.option_id===option_id))fail('OPTION_NOT_FOUND','The selected answer is no longer available for this author check.');
  if(!option_id&&!rewrite)fail('ANSWER_REQUIRED','Choose an option or enter the criterion as it should appear.');
  const decision={decision_id:'D'+(record.decisions.length+1),issue_id,option_id:option_id||null,answer_text:rewrite?answer_text.trim():null,at:now()};
  const resolvedText=rewrite?await englishText(answer_text,signal):null;
  if(issue.suggestion_id){
   const s=record.suggestions.find(x=>x.id===issue.suggestion_id);
   if(option_id==='omit')s.status='dismissed';
   else{s.status=rewrite?'rewritten':'adopted';s.resolved_text=rewrite?resolvedText:s.options[Number(option_id.split(':')[1])];}
   s.decision_id=decision.decision_id;
  }else{
   const c=record.candidates.find(x=>x.id===issue.candidate_id);
   const group=[c,...(c.conflict_with||[]).map(id=>record.candidates.find(x=>x.id===id)).filter(o=>o&&o.status==='pending')];
   const settle=(chosen,text)=>{
    for(const member of group){member.status=member===chosen?(rewrite?'rewritten':'accepted'):'omitted';member.decision_id=decision.decision_id;}
    if(chosen)chosen.resolved_text=text;
   };
   if(option_id==='omit')settle(null);
   else if(rewrite)settle(c,resolvedText);
   else if(option_id==='accept')settle(c,c.text);
   else if(option_id.startsWith('reading:'))settle(c,(c.readings_text||c.ambiguity?.readings||[])[Number(option_id.split(':')[1])]);
   else if(option_id.startsWith('use:'))settle(group.find(m=>m.id===option_id.slice(4)),group.find(m=>m.id===option_id.slice(4))?.text);
   if(group.some(m=>['accepted','rewritten'].includes(m.status)&&!m.resolved_text))fail('OPTION_NOT_FOUND','The selected answer has no criterion text.');
  }
  record.decisions.push(decision);
  record.revision++;record.updated_at=now();
  record.criteria=P.effective(record);
  return staged(record,saved.revision,expected);
 }

 // An author's edit in the established editor is recorded; the edited rows stay the criteria in use.
 function recordEdit(previous,next,documentEdit){
  requireEpoch(storage,projectId,next.criteria_epoch);
  const saved=read(keys.project);
  if(!saved||saved.schema!==SCHEMA||(saved.criteria_epoch??null)!==(next.criteria_epoch??null)||signature(previous)===signature(next))return null;
  const record=clone(saved),rows=value=>clone((value.activeGenerator==='machine'?value.machineCriteria:value.criteria)||[]);
  const refinement=value=>value.activeGenerator==='machine'?value.machineRefinement:value.manualRefinement;
  record.revision++;record.updated_at=now();
  record.author_edits=[...(record.author_edits||[]),{revision:record.revision,at:record.updated_at,
   before:{rows:rows(previous),topic:refinement(previous)?.reviewTopic||'',paragraph:refinement(previous)?.manuscriptParagraph||''},
   after:{rows:rows(next),topic:refinement(next)?.reviewTopic||'',paragraph:refinement(next)?.manuscriptParagraph||''},
   ...(documentEdit?{document:clone(documentEdit)}:{})}].slice(-50);
  next.eligibility_v3_revision=record.revision;
  if(next.eligibilityV3Snapshot)next.eligibilityV3Snapshot={...next.eligibilityV3Snapshot,revision:record.revision};
  return {project:record,expectedRevision:saved.revision,expectedSignature:signature(previous)};
 }
 return {generate,decide,validate,transaction,recordEdit,refreshPresentation,current,projectToClassic:view,keys};
}
return {create,resetProject,currentEpoch,readGenerationDraft,projectToClassic:record=>P.projection(record),signature,renderDescription:P.renderDescription};
});
