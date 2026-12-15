/* Eligibility criteria v2 (technical plan of 2026-12-15): program steps around one GPT extraction.
 * Every criterion goes back to the original text. The program locates quotes and checks numbers, units,
 * comparators, negation and exceptions; a candidate that is not automatically in effect is shown to the
 * author. Only a quote that exists nowhere in the source and matches no registered clause is dropped. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPEligibilityPipeline=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';
const VERSION='eligibility-v2.0.0';

// ---------------------------------------------------------------- frameworks
const LABELS={population:'Population',sample:'Sample',intervention:'Intervention',exposure:'Exposure',comparator:'Comparison',
 outcome:'Outcomes',concept:'Concept',context:'Context',phenomenon_of_interest:'Phenomenon of Interest',condition:'Condition',
 index_test:'Index test',reference_test:'Reference test',target_condition:'Target condition',design:'Study design',
 evaluation:'Evaluation',research_type:'Research type',study_design:'Study design',language:'Language',
 publication_date:'Publication date',other:'Other'};
// Fields a study can be selected on in any framework. They show after the framework's own fields.
const EXTRA_FIELDS=['study_design','language','publication_date','other'];
const FALLBACK_FRAMEWORKS=[
 {framework_id:'pico',display_name:'PICO',slots:['population','intervention','comparator','outcome']},
 {framework_id:'peco',display_name:'PECO',slots:['population','exposure','comparator','outcome']},
 {framework_id:'peo',display_name:'PEO',slots:['population','exposure','outcome']},
 {framework_id:'pcc',display_name:'PCC',slots:['population','concept','context']},
 {framework_id:'pico_qualitative',display_name:'PICo',slots:['population','phenomenon_of_interest','context']},
 {framework_id:'cocopop',display_name:'CoCoPop',slots:['condition','context','population']},
 {framework_id:'pird',display_name:'PIRD',slots:['population','index_test','reference_test','target_condition']},
 {framework_id:'spider',display_name:'SPIDER',slots:['sample','phenomenon_of_interest','design','evaluation','research_type']}
].map(f=>({...f,slots:f.slots.map(slot_id=>({slot_id}))}));
function frameworks(config){
 const list=Array.isArray(config?.frameworks)?config.frameworks:config?.frameworks&&typeof config.frameworks==='object'?Object.values(config.frameworks):null;
 return (list||FALLBACK_FRAMEWORKS).map(f=>({framework_id:f.framework_id,display_name:f.display_name||f.framework_id,
  slots:(f.slots||[]).map(s=>({slot_id:s.slot_id,definition:s.definition||''}))}));
}
const label=field=>LABELS[field]||String(field||'Other').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());

// ---------------------------------------------------------------- 1 prepare: locate quotes in the original
const codePoints=text=>Array.from(text).length;
const FOLD={'‘':"'",'’':"'",'‚':"'",'‛':"'",'“':'"','”':'"','„':'"','′':"'",
 '‐':'-','‑':'-','‒':'-','–':'-','—':'-','−':'-',' ':' '};
// Fold the original for matching and keep, for each folded character, its UTF-16 index in the original.
// PDF ligatures (NFKC), typographic quotes and dashes, soft hyphens and line breaks are levelled; with
// joinBreaks a hyphen at a line end joins the word it splits.
function folded(text,{joinBreaks=false,lower=false}={}){
 let value='';const map=[];
 for(let i=0;i<text.length;){
  const cp=text.codePointAt(i),ch=String.fromCodePoint(cp),width=ch.length;
  if(ch==='­'){i+=width;continue;}
  if(joinBreaks&&/[-‐‑]/.test(ch)){
   const rest=text.slice(i+width).match(/^[ \t]*\r?\n[ \t]*/);
   if(rest&&/\p{L}/u.test(text[i+width+rest[0].length]||'')&&/\p{L}/u.test(text[i-1]||'')){i+=width+rest[0].length;continue;}
  }
  if(/\s/u.test(ch)){
   if(value&&!value.endsWith(' ')){value+=' ';map.push(i);}
   i+=width;continue;
  }
  let out=(FOLD[ch]||ch).normalize('NFKC');
  if(lower)out=out.toLowerCase();
  for(const part of out){value+=part;for(let k=0;k<part.length;k++)map.push(i);}
  i+=width;
 }
 map.push(text.length);
 return {value,map};
}
function foldQuote(quote,lower){return folded(String(quote||'').trim(),{lower}).value.trim();}
// Find the quote in the sources. Returns the exact original span with Unicode code-point offsets, or null.
function locate(quote,sources){
 const q=String(quote||'').trim();
 if(!q)return null;
 for(const source of sources){
  const at=source.text.indexOf(q);
  if(at>=0)return span(source,at,at+q.length,'exact');
 }
 for(const lower of [false,true])for(const joinBreaks of [false,true]){
  const needle=foldQuote(q,lower);
  if(!needle)continue;
  for(const source of sources){
   const f=folded(source.text,{joinBreaks,lower}),at=f.value.indexOf(needle);
   if(at>=0)return span(source,f.map[at],f.map[at+needle.length-1]+1+(source.text.codePointAt(f.map[at+needle.length-1])>0xffff?1:0),lower?'case':'normalized');
  }
 }
 return null;
}
function span(source,from,to,match){
 const unit=textUnits(source.text).find(u=>u.start<=from&&u.end>=to);
 return {source:source.id,version:source.version??1,start:codePoints(source.text.slice(0,from)),end:codePoints(source.text.slice(0,to)),
  text:source.text.slice(from,to),match,...(unit&&unit.text!==source.text.slice(from,to)&&{context:unit.text})};
}
// Share of the quote's words found in a passage: a partly correct quote still belongs to a registered clause.
function overlap(quote,passage){
 const words=value=>foldQuote(value,true).match(/[\p{L}\p{N}]+/gu)||[];
 const q=words(quote);if(!q.length)return 0;
 const p=new Set(words(passage));
 return q.filter(word=>p.has(word)).length/q.length;
}

// ---------------------------------------------------------------- 2 register explicit clauses (no model)
const HEADINGS=[
 ['population',/^(?:population|participants?|patients?|subjects?|people|sample|研究对象|人群|患者|参与者)$/i],
 ['intervention',/^(?:interventions?|treatments?|therapy|干预(?:措施)?|治疗)$/i],
 ['comparator',/^(?:comparators?|comparisons?|controls?|对照(?:组)?|比较)$/i],
 ['outcome',/^(?:outcomes?|(?:primary|secondary) outcomes?|endpoints?|结局(?:指标)?|主要结局|次要结局)$/i],
 ['exposure',/^(?:exposures?|暴露(?:因素)?)$/i],['concept',/^(?:concepts?|概念)$/i],['context',/^(?:context|settings?|情境|场景)$/i],
 ['phenomenon_of_interest',/^(?:phenomen(?:on|a)(?: of interest)?|关注现象)$/i],['condition',/^(?:conditions?|疾病|病症)$/i],
 ['index_test',/^(?:index tests?|待评价试验)$/i],['reference_test',/^(?:reference (?:tests?|standards?)|参考标准|金标准)$/i],
 ['target_condition',/^(?:target conditions?|目标疾病)$/i],
 ['study_design',/^(?:(?:study |research )?designs?|study types?|types? of studies|研究设计|研究类型)$/i],
 ['language',/^(?:languages?|语言)$/i],['publication_date',/^(?:(?:publication )?dates?|years?|时间|发表时间)$/i]
];
const SECTION_INCLUDE=/^(?:inclusion criteria|eligibility criteria|criteria for inclusion|纳入标准)\s*[:：]?\s*$/i;
const SECTION_EXCLUDE=/^(?:exclusion criteria|criteria for exclusion|排除标准)\s*[:：]?\s*$/i;
const EXCLUDE=/\b(?:exclud(?:e|ed|es|ing)|exclusion|ineligible|not (?:be )?eligible|(?:will|were|are) not (?:be )?(?:included|considered))\b|排除|不纳入|剔除|不予纳入/i;
const WAIVER=/\b(?:regardless of|irrespective of|no restrictions?\b|not (?:be )?restricted|without restriction|with or without|any (?:language|age|date|setting|duration|country))|不限|无论|不论/i;
const ALLOW=/\b(?:may|can|could) (?:also )?be (?:included|eligible|considered)\b|\balso (?:eligible|considered)\b|也可(?:纳入)?|亦可|允许/i;
const INCLUDE=/\b(?:includ(?:e|ed|es|ing)|eligible|eligibility|must|only|restricted to|limited to|required?|requiring|considered for inclusion)\b|纳入|仅(?:纳入|限|包括)?|限于|必须|须为|须是|要求/i;
const QUESTION=/\?|？|^(?:does|do|is|are|what|which|how|among|in|for)\b.*\b(?:compared (?:with|to)|versus|vs\.?|effect|effective|reduce|improve|associated)\b|与.{1,40}(?:相比|比较)|能否|是否/i;
const FIELD_WORDS=[
 ['study_design',/\b(?:randomi[sz]ed|trials?|RCTs?|cohort|case[- ]control|cross[- ]sectional|study designs?|observational|quasi-experimental)\b|随机|试验|队列|研究设计|病例对照/i],
 ['comparator',/\b(?:placebo|usual care|standard care|compared (?:with|to)|versus|control group|no treatment)\b|安慰剂|对照|常规护理/i],
 ['outcome',/\b(?:outcomes?|mortality|survival|incidence|endpoints?|quality of life|adverse events?)\b|结局|死亡率|生存/i],
 ['population',/\b(?:patients?|adults?|children|adolescents?|infants?|neonates?|participants?|people|women|men|aged|years? (?:old|of age)|older)\b|患者|成人|儿童|老年|人群|岁/i],
 ['intervention',/\b(?:interventions?|treatments?|therapy|therapies|programmes?|programs?|training|exercise|drugs?|surgery)\b|干预|治疗|疗法|训练/i],
 ['language',/\b(?:language|english|chinese)\b|语言|英文|中文/i],
 ['publication_date',/\b(?:published|publication date|since \d{4}|from \d{4}|before \d{4})\b|发表/i]
];
function guessField(text){for(const [field,pattern] of FIELD_WORDS)if(pattern.test(text))return field;return null;}
// Split one source into units with UTF-16 offsets. Lines that continue a wrapped sentence (as in PDF text)
// join it; a blank line, list item or "Heading:" line starts a new block. Blocks split at sentence ends.
const BLOCK_START=/^\s*(?:[-*•·●○▪]|\(?\d{1,2}[.)、]|[a-z][.)]\s|[^:：\n]{2,40}[:：])/iu;
const LIST_ITEM=/^\s*(?:[-*•·●○▪]|\(?\d{1,2}[.)、]|[a-z][.)]\s)/iu;
function textUnits(text){
 const blocks=[];let block=null,offset=0;
 for(const line of text.split('\n')){
  const start=offset;offset+=line.length+1;
  if(!line.trim()){block=null;continue;}
  const previous=block?.text.split('\n').at(-1)||'';
  const listItem=block&&LIST_ITEM.test(block.text);
  if(!block||BLOCK_START.test(line)||/[:：.!?。！？；;]\s*$/.test(previous)||listItem&&/^\s*(?:\p{Lu}|\p{Script=Han})/u.test(line)){block={start,text:line};blocks.push(block);}
  else block.text+='\n'+line;
 }
 const out=[];
 for(const b of blocks){
  let at=0;const re=/(?<=[^\d\s.][.!?;](?=\s))(?<!\b(?:e\.g|i\.e|et al|vs|approx|incl)\.)\s+|(?<=[。！？；])\s*/gu;let m;
  const push=(a,z)=>{const raw=b.text.slice(a,z),lead=raw.length-raw.trimStart().length,body=raw.trim();if(body)out.push({start:b.start+a+lead,end:b.start+a+lead+body.length,text:body});};
  while((m=re.exec(b.text))){if(m.index>at||m[0].length){push(at,m.index);at=m.index+m[0].length;}if(!m[0].length)re.lastIndex++;}
  push(at,b.text.length);
 }
 return out;
}
function registerClauses(sources){
 const clauses=[];let n=0;
 for(const source of sources){
  let section=null,listed=false;
  for(const unit of textUnits(source.text)){
   const item=LIST_ITEM.test(unit.text),bare=unit.text.replace(/^(?:[-*•·●○▪]|\(?\d{1,2}[.)、]|[a-z][.)])\s*/iu,'');
   if(SECTION_INCLUDE.test(bare)){section='include';listed=false;continue;}
   if(SECTION_EXCLUDE.test(bare)){section='exclude';listed=false;continue;}
   // A section heading governs its list; prose after the list is outside it.
   if(item)listed=true;else if(listed)section=null;
   const heading=bare.match(/^([^:：]{2,40})[:：]\s*(.*)$/u);
   let field=null,body=bare;
   if(heading){
    const hit=HEADINGS.find(([,pattern])=>pattern.test(heading[1].trim()));
    if(hit){field=hit[0];body=heading[2];}
    else if(/^(?:inclusion|纳入)/i.test(heading[1]))section='include';
    else if(/^(?:exclusion|排除)/i.test(heading[1]))section='exclude';
   }
   const words=(body.match(/[\p{L}\p{N}]+/gu)||[]).length,han=(body.match(/\p{Script=Han}/gu)||[]).length;
   if(!body.trim()||words<2&&han<4)continue;
   const kind=EXCLUDE.test(body)||section==='exclude'&&!WAIVER.test(body)?'exclude':WAIVER.test(body)?'waiver':ALLOW.test(body)?'allow':
    field||section||INCLUDE.test(body)?'include':QUESTION.test(body)?'question':null;
   if(!kind)continue;
   clauses.push({id:'C'+(++n),source:source.id,start:codePoints(source.text.slice(0,unit.start)),end:codePoints(source.text.slice(0,unit.end)),
    quote:unit.text,kind,direction:kind==='exclude'?'exclude':'include',field:field||guessField(body)});
  }
 }
 return clauses;
}

// ---------------------------------------------------------------- 4 program checks
const digits=text=>String(text||'').normalize('NFKC').replace(/[０-９]/g,d=>String.fromCharCode(d.charCodeAt(0)-0xfee0));
function numbers(text){return new Set((digits(text).match(/\d+(?:[.,]\d+)?/g)||[]).map(n=>n.replace(',','.')).map(n=>String(Number(n))));}
const COMPARATORS=[
 ['ge',/≥|>=|\bat least\b|\bor (?:older|more|above|greater)\b|\band (?:over|above|older)\b|\bminimum of\b|\bno (?:less|fewer) than\b|\bnot (?:less|fewer) than\b|及以上|以上|不少于|不低于|至少|不小于/i],
 ['le',/≤|<=|\bat most\b|\bor (?:younger|less|fewer|under|below)\b|\bno more than\b|\bnot more than\b|\bup to\b|\bmaximum of\b|及以下|以下|不超过|不高于|至多|不大于/i],
 ['gt',/(?<![<≥=])>(?!=)|\bmore than\b|\bgreater than\b|\bolder than\b|\bexceed(?:s|ing)?\b|\bover\b|\babove\b|超过|大于|高于|多于/i],
 ['lt',/(?<![>≤=])<(?!=)|\bless than\b|\bfewer than\b|\byounger than\b|\bunder\b|\bbelow\b|小于|低于|未满|不足|少于/i],
 ['range',/\bbetween\b.*\band\b|\d\s*(?:-|–|to|至|~|～)\s*\d/i]
];
function comparators(text){
 let rest=digits(text);const found=new Set();
 for(const [kind,pattern] of COMPARATORS){
  const re=new RegExp(pattern.source,pattern.flags.includes('g')?pattern.flags:pattern.flags+'g');
  if(re.test(rest)){found.add(kind);rest=rest.replace(re,' ');}
 }
 return found;
}
const UNITS=[['year',/^(?:years?|yrs?|y\b|岁|年)/i],['month',/^(?:months?|mos?|个?月)/i],['week',/^(?:weeks?|wks?|周|星期)/i],
 ['day',/^(?:days?|天|日)/i],['hour',/^(?:hours?|hrs?|h\b|小时)/i],['minute',/^(?:minutes?|mins?|分钟)/i],['mg',/^(?:mg|毫克)/i],
 ['kg',/^(?:kg|公斤|千克)/i],['g',/^g\b|^克/i],['ml',/^(?:ml|毫升)/i],['percent',/^(?:%|percent|per cent)/i],['mmhg',/^mm ?hg/i],
 ['bmi',/^kg\/m/i],['participants',/^(?:participants?|patients?|subjects?|people|例|人)/i]];
function unitSet(text){
 const out=new Set(),value=digits(text);
 for(const m of value.matchAll(/\d+(?:[.,]\d+)?\s*(?:-|–|to|至|~)?\s*(?:\d+(?:[.,]\d+)?)?\s*/g)){
  const after=value.slice(m.index+m[0].length,m.index+m[0].length+12);
  const hit=UNITS.find(([,pattern])=>pattern.test(after));
  if(hit)out.add(hit[0]);
 }
 return out;
}
const DIRECTION_WORDS=/\b(?:not (?:be )?eligible|(?:will|were|are) not (?:be )?(?:included|considered)|ineligible)\b|不纳入|不予纳入/gi;
const NEGATION=/\b(?:not|no|non|without|never|none|neither|nor|absence of|free of|lack of)\b|\bnon-|不|无|非|未|没有|否/i;
const EXCEPTION=/\b(?:except|unless|other than|apart from|with the exception of|but not|only if|provided that)\b|除外|除非|但不包括|除了/i;
function negated(text){return NEGATION.test(String(text||'').replace(DIRECTION_WORDS,' '));}
const sameSet=(a,b)=>a.size===b.size&&[...a].every(x=>b.has(x));
const PENDING=/\b(?:to be (?:determined|decided|confirmed|defined)|tbd|tbc|not yet (?:decided|determined)|under discussion|undecided)\b|待定|待确认|尚未确定|另行确定/i;
// Check one candidate against its located quote. Returns {check, reasons}.
function checkCandidate(candidate,located,fieldsInScope,clauses=[]){
 const reasons=[],quote=located?.text||'',wording=candidate.wording||'';
 if(!located)return {check:'check_failed',reasons:['quote_not_found']};
 if(!String(wording).trim())reasons.push('wording_missing');
 if(!fieldsInScope.includes(candidate.field))reasons.push('field_outside_framework');
 const qn=numbers(quote),wn=numbers(wording);
 if([...wn].some(n=>!qn.has(n)))reasons.push('number_changed');
 else if([...qn].some(n=>!wn.has(n)))reasons.push('number_missing');
 if(!sameSet(comparators(quote),comparators(wording)))reasons.push('comparator_changed');
 if(!sameSet(unitSet(quote),unitSet(wording)))reasons.push('unit_changed');
 const qNeg=negated(quote),wNeg=negated(wording),exclusionQuote=EXCLUDE.test(quote)||
  clauses.some(c=>c.direction==='exclude'&&c.source===located.source&&c.start<=located.start&&c.end>=located.end);
 const equivalent=qNeg&&!wNeg&&candidate.direction==='exclude'||!qNeg&&wNeg&&exclusionQuote&&candidate.direction==='include';
 if(qNeg!==wNeg&&!equivalent)reasons.push('negation_changed');
 const qe=String(quote).replace(candidate.direction==='exclude'?/\bexcluding\b/gi:/$^/,' ');
 if(EXCEPTION.test(qe)&&!EXCEPTION.test(wording)&&!/\bexcept|unless|other than|exclud|不包括|除/i.test(wording))reasons.push('exception_dropped');
 // The model's verbatim flag is a machine attribute: correct it from the original and keep the candidate.
 let repaired=false;
 if(candidate.verbatim&&!foldQuote(quote,true).includes(foldQuote(wording,true))){candidate.verbatim=false;repaired=true;}
 if(reasons.length)return {check:'check_failed',reasons};
 return {check:repaired?'repaired':'passed',reasons:[]};
}

// ---------------------------------------------------------------- 5 completeness
// A clause is expressed when candidate quotes cover at least 40% of it; a short quote that only touches
// a clause (a word repeated elsewhere) does not count.
function covered(clause,candidates){
 const length=clause.end-clause.start;if(length<=0)return true;
 const hit=new Set();
 for(const c of candidates){
  if(!c.span||c.span.source!==clause.source)continue;
  for(let i=Math.max(c.span.start,clause.start);i<Math.min(c.span.end,clause.end);i++)hit.add(i);
 }
 return hit.size/length>=.4;
}
function uncovered(clauses,candidates){return clauses.filter(clause=>clause.kind!=='question'&&!covered(clause,candidates));}

// ---------------------------------------------------------------- 6 routing
const ruleKey=text=>foldQuote(text,true).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function conflicts(candidates){
 const groups=new Map(),add=(a,b)=>{const id=[a.id,b.id].sort().join('|');groups.set(id,[a,b]);};
 const live=candidates.filter(c=>c.check!=='check_failed'&&!c.dropped);
 for(let i=0;i<live.length;i++)for(let j=i+1;j<live.length;j++){
  const a=live[i],b=live[j];
  if(a.field!==b.field||a.role!=='eligibility'||b.role!=='eligibility')continue;
  if(a.direction!==b.direction&&ruleKey(a.wording)===ruleKey(b.wording)){add(a,b);continue;}
  if(a.direction==='include'&&b.direction==='include'){
   const ca=comparators(a.wording),cb=comparators(b.wording),na=numbers(a.wording),nb=numbers(b.wording),ua=unitSet(a.wording),ub=unitSet(b.wording);
   if(ca.size===1&&sameSet(ca,cb)&&na.size===1&&nb.size===1&&!sameSet(na,nb)&&ua.size===1&&sameSet(ua,ub))add(a,b);
  }
 }
 return [...groups.values()];
}
function route(candidates,clauses){
 for(const pair of conflicts(candidates))for(const c of pair){c.conflict_with=[...new Set([...(c.conflict_with||[]),...pair.filter(o=>o!==c).map(o=>o.id)])];}
 for(const c of candidates){
  if(c.dropped)continue;
  // A pending decision may sit beside the quoted words, in the same sentence.
  const pending=c.span&&PENDING.test(c.span.context||c.span.text);
  const reason=c.route_reason==='missing'?'missing':c.check==='check_failed'?'check_failed':c.ambiguity?.readings?.length>1?'ambiguity':
   c.conflict_with?.length||pending?'conflict':null;
  c.route=reason?'author':'active';c.route_reason=reason;
  if(c.status==null)c.status=reason?'pending':'active';
 }
 return candidates;
}

// ---------------------------------------------------------------- effective criteria, issues, projection
function effective(record){
 const out=[];
 for(const c of record.candidates||[]){
  if(c.dropped||c.role!=='eligibility')continue;
  const text=c.status==='active'?c.text:['accepted','rewritten'].includes(c.status)?c.resolved_text||c.text:null;
  if(text)out.push({criterion_id:'R-'+c.id,field:c.resolved_field||c.field,disposition:c.resolved_direction||c.direction,text,
   source_candidate_ids:[c.id],source_decision_ids:c.decision_id?[c.decision_id]:[]});
 }
 for(const s of record.suggestions||[])if(['adopted','rewritten'].includes(s.status)&&s.resolved_text)out.push({criterion_id:'R-'+s.id,field:s.field,
  disposition:s.direction||'include',text:s.resolved_text,source_candidate_ids:[],source_decision_ids:s.decision_id?[s.decision_id]:[]});
 return out;
}
const REASON_TEXT={quote_not_found:'the quotation was not found in the original text',wording_missing:'no wording was returned',
 field_outside_framework:'the field is outside the selected framework',number_changed:'a number differs from the original',
 number_missing:'a number in the original is missing',comparator_changed:'a bound or comparison sign differs from the original',
 unit_changed:'a unit differs from the original',negation_changed:'a negation differs from the original',
 exception_dropped:'an exception in the original is missing'};
function issueFor(c,candidates){
 const display=c.text||c.wording||'',options=[];
 let text;
 if(c.route_reason==='missing'){
  text='This explicit source clause is not yet expressed as a criterion. Write the criterion as it should appear, or omit it if it is not an eligibility criterion.';
 }else if(c.route_reason==='check_failed'){
  text='Unverified: “'+display+'”. The program check found that '+c.check_reasons.map(r=>REASON_TEXT[r]||r).join('; ')+'. Accept the wording, rewrite it, or omit it.';
  options.push({option_id:'accept',label:'Use “'+display+'”'});
 }else if(c.route_reason==='ambiguity'){
  text='The original can be read in more than one way. Choose the reading that should apply, rewrite it, or omit it.';
  (c.readings_text||c.ambiguity.readings).forEach((reading,i)=>options.push({option_id:'reading:'+i,label:reading}));
 }else{
  const others=(c.conflict_with||[]).map(id=>candidates.find(o=>o.id===id)).filter(Boolean);
  text=others.length?'These conditions conflict. Choose which should apply, rewrite it, or omit it.':
   'The original leaves this condition pending. Accept the wording, rewrite it, or omit it.';
  options.push({option_id:'accept',label:'Use “'+display+'”'});
  for(const other of others)options.push({option_id:'use:'+other.id,label:'Use “'+(other.text||other.wording)+'”'});
 }
 options.push({option_id:'omit',label:'Omit'});
 return {issue_id:'I-'+c.id,candidate_id:c.id,reason:c.route_reason,text,options};
}
function openIssues(record){
 const candidates=record.candidates||[],seen=new Set(),out=[];
 for(const c of candidates){
  if(c.dropped||c.status!=='pending'||c.route!=='author')continue;
  // A conflict is answered once for the group.
  const group=[c.id,...(c.conflict_with||[])].sort().join('|');
  if(c.route_reason==='conflict'&&c.conflict_with?.length){if(seen.has(group))continue;seen.add(group);}
  out.push(issueFor(c,candidates));
 }
 for(const s of record.suggestions||[])if(s.status==='suggested')out.push({issue_id:'S-'+s.id,suggestion_id:s.id,reason:'suggestion',
  text:s.prompt,advice:{rationale:s.rationale,references:s.references},
  options:[...(s.options||[]).map((text,i)=>({option_id:'adopt:'+i,label:text})),{option_id:'omit',label:'Keep current criteria'}]});
 return out;
}
function fieldsInScope(record){
 const frame=(record.frameworks||FALLBACK_FRAMEWORKS).find(f=>f.framework_id===record.framework)||FALLBACK_FRAMEWORKS[0];
 return [...frame.slots.map(s=>s.slot_id),...EXTRA_FIELDS];
}
// The established page's preview structure ("classic"), built from the v2 record.
function projection(record){
 const frame=(record.frameworks||FALLBACK_FRAMEWORKS).find(f=>f.framework_id===record.framework)||FALLBACK_FRAMEWORKS[0];
 const slots=frame.slots.map(s=>s.slot_id),criteria=effective(record),rows=[];
 const order=[...slots,...EXTRA_FIELDS];
 for(const c of criteria){
  const dimension=label(c.field);
  let row=rows.find(r=>r.dimension===dimension);
  if(!row){row={dimension,include:[],exclude:[],field:c.field};rows.push(row);}
  if(!row[c.disposition].includes(c.text))row[c.disposition].push(c.text);
 }
 rows.sort((a,b)=>order.indexOf(a.field)-order.indexOf(b.field));
 const outcomes=(record.candidates||[]).filter(c=>!c.dropped&&c.role==='focus'&&c.field==='outcome'&&(c.text||c.wording)).map(c=>c.text||c.wording);
 const context=outcomes.length?{outcome_groups:[{label:'',items:[...new Set(outcomes)]}]}:{};
 const issues=openIssues(record);
 const confirmations=issues.map(issue=>{
  const c=(record.candidates||[]).find(x=>x.id===issue.candidate_id),s=(record.suggestions||[]).find(x=>x.id===issue.suggestion_id);
  const field=c?c.field:s?.field,domain=label(field),side=(c?.direction||s?.direction)==='exclude'?'exclude':'include';
  // The author sees the whole sentence around the quoted words.
  const evidence=c?.span?[{quote:c.span.context||c.span.text,source_id:c.span.source,start:c.span.start,end:c.span.end}]:c?.clause_quote?[{quote:c.clause_quote}]:[];
  return {item:issue.text,text:issue.text,kind:'proposal',type:issue.reason==='suggestion'?'method-advice':'source-ambiguity',domain,side,status:'suggested',
   backgroundIssue:true,reviewOnly:issue.reason==='suggestion',focusOnly:false,issue_id:issue.issue_id,questionNumber:null,
   locations:[{domain,section:slots.includes(field)||EXTRA_FIELDS.includes(field)?side:'include',subject:c&&c.route_reason!=='missing'?(c.text||c.wording):''}],
   options:issue.options,evidence,...(issue.advice&&{methodAdvice:issue.advice})};
 });
 const missing=(record.candidates||[]).filter(c=>c.status==='pending'&&c.route_reason==='missing');
 const blocking=issues.filter(i=>i.reason!=='suggestion');
 const status=blocking.length?'needs_clarification':'final';
 const description=renderDescription(rows.map(r=>({dimension:r.dimension,include:r.include,exclude:r.exclude})),context);
 const additional=[...new Set(rows.filter(r=>!slots.includes(r.field)).map(r=>r.dimension))];
 return {eligibilityPolicy:'framework-only-v1',reviewTopic:record.review_topic_text||record.review_topic||'',topicStyle:'concise-v4',
  framework:frame.display_name,frameworkSlots:slots.map(label),additionalSlots:additional,
  rows:rows.map(({dimension,include,exclude})=>({dimension,include,exclude})),manuscriptParagraph:description,descriptionContext:context,
  focusRows:[],pendingLogicRows:[],sourceConfirmations:confirmations,scopeSuggestions:[],uncertainties:[],clarifications:[],trace:[],
  audit:{version:VERSION,methodology:'eligibility-v2',status,project_revision:record.revision,model:record.model||null,
   calls:record.calls||[],dropped:record.dropped||[]},
  snapshot:{status,revision:record.revision,version:VERSION,
   validation:{valid:!blocking.length,blocking_issues:blocking.map(i=>i.issue_id),errors:[],
    completeness:{eligibility:{incomplete:missing.length>0,source_coverage:[]}}},
   issues:issues.map(i=>({issue_id:i.issue_id,status:'open',blocking:i.reason!=='suggestion'}))}};
}

// ---------------------------------------------------------------- Description (no model)
const trimEnd=text=>String(text||'').trim().replace(/[.。;；\s]+$/u,'');
const lowerFirst=text=>/^[A-Z][a-z]/.test(text)&&!/^[A-Z][a-z]*[A-Z]/.test(text)?text[0].toLowerCase()+text.slice(1):text;
function list(items){
 const parts=items.map(trimEnd).filter(Boolean).map(lowerFirst);
 if(parts.length<3)return parts.join(' and ');
 return parts.slice(0,-1).join('; ')+'; and '+parts.at(-1);
}
const SUBJECTS={Population:'Eligible participants were',Sample:'Eligible samples were',Intervention:'Eligible interventions were',
 Exposure:'Eligible exposures were',Comparison:'Eligible comparators were',Outcomes:'Studies had to report',Concept:'The concept was',
 Context:'The context was','Phenomenon of Interest':'The phenomenon of interest was',Condition:'The condition was',
 'Index test':'The index test was','Reference test':'The reference standard was','Target condition':'The target condition was',
 'Study design':'Eligible study designs were',Language:'Eligible languages were','Publication date':'Eligible publication dates were',
 Evaluation:'The evaluation was','Research type':'The research type was'};
// One methods paragraph from the criteria in effect. Outcomes of interest are described, not required.
function renderDescription(rows,context={}){
 const sentences=[],exclusions=[];
 for(const row of rows||[]){
  const name=row.dimension||row.label;
  if(row.include?.length){
   // An outcome requirement already names what studies must do ("report falls"); otherwise they must report it.
   if(name==='Outcomes'){
    const items=row.include.map(trimEnd).map(lowerFirst);
    const verb=items.every(item=>/^(?:report|measure|assess|include|have)\b/i.test(item));
    sentences.push('Studies had to '+(verb?'':'report ')+list(items)+'.');
   }else sentences.push((SUBJECTS[name]||name+' criteria were')+' '+list(row.include)+'.');
  }
  if(row.exclude?.length)exclusions.push('by '+(name==='Other'?'other criteria':name.toLowerCase())+' ('+row.exclude.map(trimEnd).map(lowerFirst).join('; ')+')');
 }
 if(exclusions.length)sentences.push('We excluded studies '+list(exclusions)+'.');
 const outcomes=(context.outcome_groups||[]).flatMap(g=>g.items||[]);
 if(outcomes.length)sentences.push('Outcomes of interest were '+list(outcomes)+'.');
 for(const limit of context.limits||[])if(String(limit).trim())sentences.push(trimEnd(String(limit).replace(/^Additional limit:\s*/i,''))+'.');
 return sentences.join(' ');
}

return {VERSION,LABELS,EXTRA_FIELDS,frameworks,label,folded,locate,overlap,textUnits,registerClauses,checkCandidate,numbers,comparators,
 unitSet,negated,covered,uncovered,conflicts,route,effective,openIssues,fieldsInScope,projection,renderDescription,ruleKey};
});
