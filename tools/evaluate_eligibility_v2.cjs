#!/usr/bin/env node
'use strict';
/* Evaluation set for Eligibility criteria v2 (plan of 2026-12-15, section 8).
 *
 *   run     --questions DIR --out DIR [--base URL]   run the full method on each DIR/<id>.json {question, review_type, framework?}
 *   propose --reference FILE --output FILE            pair each reference clause with output candidates; print a scoring sheet
 *   score   --scoring FILE [...]                      compute the metrics from reviewed scoring sheets
 *
 * The reference standard is written by two reviewers and adjudicated; this tool never writes it.
 * Reference file: {"question_id","framework","clauses":[{"id","field","direction","text"}]}.
 * A scoring sheet is checked by a person before `score`: each pair's field, direction and meaning judgement. */
const fs=require('node:fs'),path=require('node:path');
const B=require('../app/eligibility/background.js'),P=require('../app/eligibility/pipeline.js');
const config=require('../config/eligibility-frameworks.json');
const args=process.argv.slice(2),flag=name=>{const i=args.indexOf('--'+name);return i>=0?args[i+1]:null;},flags=name=>args.flatMap((a,i)=>a==='--'+name?[args[i+1]]:[]);

function memory(){const m=new Map();return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
function serverClient(base){
 const post=async body=>{
  const response=await fetch(base+'/api/eligibility/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Object.assign(new Error(data.error||'HTTP '+response.status),{code:data.code});
  return data;
 };
 return {extract:payload=>post({provider:'typesafe',action:'eligibility-extract',...payload}),
  async request(step,record,payload,schema,instruction){
   const data=await post({provider:'local',workflow:'eligibility-criteria',format:schema,messages:[{role:'system',content:instruction},{role:'user',content:JSON.stringify({step,payload})}]});
   return JSON.parse(data.message.content);
  }};
}
async function run(){
 const dir=flag('questions'),out=flag('out'),base=(flag('base')||'http://127.0.0.1:8765').replace(/\/$/,'');
 if(!dir||!out)throw Error('run needs --questions DIR --out DIR');
 fs.mkdirSync(out,{recursive:true});
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json')).sort()){
  const q=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8')),id=path.basename(file,'.json'),started=Date.now();
  const storage=memory();storage.setItem('aimstep-eligibility:'+id,'{}');
  const service=await B.create({projectId:id,storage,frameworkConfig:config});
  let result;
  try{
   const stage=await service.generate({legacy:{},question:q.question,reviewType:q.review_type||'Systematic Review',manualFramework:q.framework,
    sources:[{name:'Question',text:q.question}],modelClient:serverClient(base)});
   result={question_id:id,ok:true,ms:Date.now()-started,record:stage.project,classic:stage.classic};
  }catch(error){result={question_id:id,ok:false,ms:Date.now()-started,error:String(error.message||error),code:error.code||null};}
  fs.writeFileSync(path.join(out,id+'.json'),JSON.stringify(result,null,1));
  console.log(id,result.ok?'ok':'FAILED '+result.error,Math.round(result.ms/1000)+' s');
 }
}
// Items the method produced: criteria in effect and author checks, each with its field, direction and wording.
function items(result){
 const record=result.record||result;
 return (record.candidates||[]).filter(c=>!c.dropped&&c.role==='eligibility'&&c.status!=='omitted').map(c=>({id:c.id,field:c.field,direction:c.direction,
  wording:c.text||c.wording||'',quote:c.span?.text||c.quote||'',state:c.status==='active'?'active':'author'}));
}
function propose(){
 const reference=JSON.parse(fs.readFileSync(flag('reference'),'utf8')),output=JSON.parse(fs.readFileSync(flag('output'),'utf8'));
 const produced=items(output),pairs=[];
 for(const clause of reference.clauses){
  const ranked=produced.map(item=>({item,score:Math.max(P.overlap(clause.text,item.wording),P.overlap(clause.text,item.quote))})).sort((a,b)=>b.score-a.score);
  const best=ranked[0]?.score>=.5?ranked[0].item:null;
  pairs.push({reference:clause,candidate:best&&{id:best.id,field:best.field,direction:best.direction,wording:best.wording,state:best.state},
   judgement:{matched:!!best,field_ok:best?best.field===clause.field:null,direction_ok:best?best.direction===clause.direction:null,meaning_ok:null}});
 }
 const paired=new Set(pairs.map(p=>p.candidate?.id).filter(Boolean));
 const extra=produced.filter(item=>!paired.has(item.id));
 process.stdout.write(JSON.stringify({question_id:reference.question_id,model:output.record?.model||null,ms:output.ms??null,calls:output.record?.calls||[],
  pairs,unpaired_output:extra,note:'Check every pair. Set matched, field_ok, direction_ok and meaning_ok (true or false) before scoring.'},null,1)+'\n');
}
function score(){
 const sheets=flags('scoring').map(file=>JSON.parse(fs.readFileSync(file,'utf8')));
 let references=0,missed=0,active=0,misplaced=0,changed=0,author=0,all=0,unjudged=0;const runs=[];
 for(const sheet of sheets){
  for(const pair of sheet.pairs){
   references++;
   const j=pair.judgement;
   if(!j.matched){missed++;continue;}
   if(pair.candidate.state==='active'){
    active++;
    if(j.field_ok===false||j.direction_ok===false)misplaced++;
    if(j.meaning_ok===false)changed++;
    if(j.meaning_ok==null)unjudged++;
   }
  }
  const produced=[...sheet.pairs.filter(p=>p.judgement.matched).map(p=>p.candidate.state),...sheet.unpaired_output.map(i=>i.state)];
  all+=produced.length;author+=produced.filter(s=>s==='author').length;
  runs.push({question_id:sheet.question_id,ms:sheet.ms,calls:sheet.calls.length,fallback:sheet.calls.some(c=>c.fallback_reason)});
 }
 const rate=(n,d)=>d?Math.round(n/d*1000)/10+'%':'n/a';
 console.log(JSON.stringify({questions:sheets.length,reference_clauses:references,
  missing_rate:rate(missed,references),misplaced_rate:rate(misplaced,active),meaning_change_rate:rate(changed,active),author_share:rate(author,all),
  unjudged_meaning:unjudged,runs},null,1));
}
const command=args[0];
({run,propose,score}[command]||(()=>{console.error('Usage: evaluate_eligibility_v2.cjs run|propose|score …');process.exit(2);}))()?.catch?.(error=>{console.error(error);process.exit(1);});
