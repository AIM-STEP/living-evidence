/* Search strategy v2 (technical plan of 2026-12-15): the program side of every step.
 * The model proposes elements and terms once; this module registers the criteria, checks every proposal against
 * its quoted source, routes each term (section 6 of the plan), builds the Boolean logic tree, compiles it for each
 * platform, and checks validation recall, trial-search differences, retrieval completeness and de-duplication.
 * Nothing here calls a network service; app/search/sources.js does. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchPipeline=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';
const VERSION='search-strategy-v2-2026-12-15';
const CORE_FIELDS=['population','condition','intervention','exposure','concept','phenomenon'];
const FIELD_LABEL={population:'Population',condition:'Condition',intervention:'Intervention',exposure:'Exposure',comparator:'Comparator',
 outcome:'Outcome',concept:'Concept',context:'Context',phenomenon:'Phenomenon of interest',study_design:'Study design',setting:'Setting',other:'Other'};
// Element uses (section 4, step 1): in the main search, in trial searches only, or left to screening.
const USES=['main','trial','screening','not','filter'];
const PLATFORMS={
 pubmed:{label:'PubMed',db:'pubmed',auto:true,url:'https://pubmed.ncbi.nlm.nih.gov/advanced/'},
 europepmc:{label:'Europe PMC',db:'europepmc',auto:true,url:'https://europepmc.org/advancesearch'},
 ovid_medline:{label:'MEDLINE (Ovid)',db:'ovid',url:'https://ovidsp.ovid.com/'},
 ovid_embase:{label:'Embase (Ovid)',db:'ovid_embase',url:'https://ovidsp.ovid.com/'},
 embase_com:{label:'Embase.com',db:'embase',url:'https://www.embase.com/'},
 central:{label:'Cochrane CENTRAL (Cochrane Library)',db:'cochrane',url:'https://www.cochranelibrary.com/advanced-search/search-manager'}
};
// Validated randomized-trial filters (Cochrane Handbook technical supplement, chapter 4). CENTRAL takes none.
const RCT_FILTER={
 pubmed:{text:'(randomized controlled trial[pt] OR controlled clinical trial[pt] OR randomized[tiab] OR placebo[tiab] OR drug therapy[sh] OR randomly[tiab] OR trial[tiab] OR groups[tiab]) NOT (animals[mh] NOT humans[mh])',
  name:'Cochrane Highly Sensitive Search Strategy, sensitivity-maximizing version (2008), PubMed format'},
 ovid_medline:{text:'((exp randomized controlled trial/ or controlled clinical trial.pt. or randomized.ab. or placebo.ab. or drug therapy.fs. or randomly.ab. or trial.ab. or groups.ab.) not (exp animals/ not humans.sh.))',
  name:'Cochrane Highly Sensitive Search Strategy, sensitivity-maximizing version (2023 revision), Ovid MEDLINE format'},
 embase_com:{text:"(('randomized controlled trial'/exp OR 'controlled clinical trial'/de OR random*:ti,ab,tt OR 'randomization'/de OR 'intermethod comparison'/de OR placebo:ti,ab,tt OR (compare:ti,tt OR compared:ti,tt OR comparison:ti,tt) OR ((evaluated:ab OR evaluate:ab OR evaluating:ab OR assessed:ab OR assess:ab) AND (compare:ab OR compared:ab OR comparing:ab OR comparison:ab)) OR (open NEXT/1 label):ti,ab,tt OR ((double OR single OR doubly OR singly) NEXT/1 (blind OR blinded OR blindly)):ti,ab,tt OR 'double blind procedure'/de OR (parallel NEXT/1 group*):ti,ab,tt OR (crossover:ti,ab,tt OR 'cross over':ti,ab,tt) OR ((assign* OR match OR matched OR allocation) NEAR/6 (alternate OR group OR groups OR intervention OR interventions OR patient OR patients OR subject OR subjects OR participant OR participants)):ti,ab,tt OR (assigned:ti,ab,tt OR allocated:ti,ab,tt) OR (controlled NEAR/8 (study OR design OR trial)):ti,ab,tt OR (volunteer:ti,ab,tt OR volunteers:ti,ab,tt) OR 'human experiment'/de OR trial:ti,tt) NOT ((((random* NEXT/1 sampl* NEAR/8 ('cross section*' OR questionnaire* OR survey OR surveys OR database OR databases)):ti,ab,tt) NOT ('comparative study'/de OR 'controlled study'/de OR 'randomised controlled':ti,ab,tt OR 'randomized controlled':ti,ab,tt OR 'randomly assigned':ti,ab,tt)) OR ('cross-sectional study'/de NOT ('randomized controlled trial'/exp OR 'controlled clinical study'/de OR 'controlled study'/de OR 'randomised controlled':ti,ab,tt OR 'randomized controlled':ti,ab,tt OR 'control group':ti,ab,tt OR 'control groups':ti,ab,tt)) OR ('case control*':ti,ab,tt AND random*:ti,ab,tt NOT ('randomised controlled':ti,ab,tt OR 'randomized controlled':ti,ab,tt)) OR ('systematic review':ti,tt NOT (trial:ti,tt OR study:ti,tt)) OR (nonrandom*:ti,ab,tt NOT random*:ti,ab,tt) OR 'random field*':ti,ab,tt OR ('random cluster' NEAR/4 sampl*):ti,ab,tt OR ((review:ab AND review:it) NOT trial:ti,tt) OR ('we searched':ab AND (review:ti,tt OR review:it)) OR 'update review':ab OR (databases NEAR/5 searched):ab OR ((rat:ti,tt OR rats:ti,tt OR mouse:ti,tt OR mice:ti,tt OR swine:ti,tt OR porcine:ti,tt OR murine:ti,tt OR sheep:ti,tt OR lambs:ti,tt OR pigs:ti,tt OR piglets:ti,tt OR rabbit:ti,tt OR rabbits:ti,tt OR cat:ti,tt OR cats:ti,tt OR dog:ti,tt OR dogs:ti,tt OR cattle:ti,tt OR bovine:ti,tt OR monkey:ti,tt OR monkeys:ti,tt OR trout:ti,tt OR marmoset*:ti,tt) AND 'animal experiment'/de) OR ('animal experiment'/de NOT ('human experiment'/de OR 'human'/de))))",
  name:'Cochrane Embase RCT filter for searchers (2023 revision), Embase.com format'}
};
const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
const str=(value,max=4000)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max);
function hash(text){text=String(text);let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return text.length.toString(36)+'-'+(h>>>0).toString(16);}

// ---------------------------------------------------------------- 1 criteria and elements
// Text folded for comparison, with a map back to the original positions (code units).
function fold(text){
 let out='',map=[];const s=String(text||'');
 for(let i=0;i<s.length;i++){
  let c=s[i].normalize('NFKC').toLowerCase();
  if(/[‘’‚‛′]/.test(c))c="'";else if(/[“”„″]/.test(c))c='"';
  else if(/[‐-―−]/.test(c))c='-';else if(c==='­')continue;
  if(/\s/.test(c)){if(out.endsWith(' ')||!out)continue;c=' ';}
  for(const ch of c){out+=ch;map.push(i);}
 }
 return {text:out,map};
}
// Locate a quote in the listed texts ({id,text}); returns {id,start,end,text} in the original or null.
function locate(quote,texts){
 const q=fold(quote).text.trim();if(!q)return null;
 for(const t of texts){
  const f=fold(t.text),at=f.text.indexOf(q);
  if(at<0)continue;
  const start=f.map[at],end=f.map[at+q.length-1]+1;
  return {id:t.id,start,end,text:String(t.text).slice(start,end)};
 }
 return null;
}
// A strategy line names a term when each of its words matches a word of the line, a truncated stem (psoria*,
// arthrit$) or a wildcard (randomi?ed); adjacency operators and field tags are ignored.
function strategyNames(line,term){
 const tokens=fold(line).text.match(/[a-z0-9][a-z0-9'-]*[*$?#]?[a-z0-9'-]*[*$]?/g)||[];
 const patterns=tokens.map(t=>new RegExp('^'+t.replace(/[.+^{}()|[\]\\]/g,'\\$&').replace(/[*$]$/,'[a-z0-9-]*').replace(/[?#]/g,'[a-z]?')+'$'));
 const words=fold(term).text.replace(/[*$?]/g,'').split(/[\s,/]+/).filter(Boolean);
 return words.length>0&&words.every(w=>patterns.some(p=>p.test(w))||tokens.includes(w));
}
const ADJACENCY=/\b(?:adj\d*|near\/?\d*|next\/?\d*|w\/\d+|pre\/\d+)\b|~\d/i;
const contains=(text,term)=>{const t=fold(term).text.replace(/[*$?]/g,'').trim();return !!t&&fold(text).text.replace(/-/g,' ').includes(t.replace(/-/g,' '));};

// The confirmed Eligibility criteria (v2 record) as search input: stable criterion IDs, field, direction, the
// English text, the original wording and the located quotation with its source version.
function inputFromEligibility(record,{effective}={}){
 if(!record||!Array.isArray(record.candidates))return null;
 const rules=(effective||(()=>[]))(record);
 const byId=new Map(record.candidates.map(c=>[c.id,c]));
 const criteria=rules.map(rule=>{
  const c=byId.get(rule.source_candidate_ids?.[0]);
  return {id:rule.criterion_id,field:normalField(rule.field),direction:rule.disposition==='exclude'?'exclude':'include',text:str(rule.text),
   original:str(c?.wording||rule.text),quote:str(c?.span?.text||c?.quote||''),source:c?.span?{id:c.span.source,version:c.span.version??1,start:c.span.start,end:c.span.end}:null};
 }).filter(c=>c.text);
 const sources=(record.input?.sources||[]).map(s=>({id:s.id,name:s.name||'',version:s.version??1,text:String(s.text||'')}));
 const body={origin:'eligibility',question:str(record.input?.question||'',20000),framework:str(record.framework||'',40),criteria,sources,
  eligibility_revision:record.revision??0};
 return {...body,version:hash(JSON.stringify(body))};
}
// Criteria pasted or imported by the author: each non-empty line (or sentence list item) is one criterion.
function inputFromAuthor(text,{name='Author input',framework=''}={}){
 const source=String(text||'');
 const lines=source.split(/\n+|(?<=[.;。；])\s+(?=[A-Z一-鿿])/u).map(l=>l.trim()).filter(l=>l.length>1);
 let section='include';
 const criteria=[];
 for(const line of lines){
  if(/^(exclusion|exclude|排除)/i.test(line)&&line.length<40){section='exclude';continue;}
  if(/^(inclusion|include|纳入)/i.test(line)&&line.length<40){section='include';continue;}
  const body=line.replace(/^[-*•\d.)、\s]+/,'').trim();if(!body)continue;
  criteria.push({id:'A-'+String(criteria.length+1).padStart(2,'0'),field:guessField(body),direction:/^(exclude|excluding|not |排除)/i.test(body)?'exclude':section,
   text:body,original:body,quote:body,source:{id:'AUTHOR',version:1}});
 }
 const body={origin:'author',question:'',framework:str(framework,40),criteria,sources:[{id:'AUTHOR',name,version:1,text:source}]};
 return {...body,version:hash(JSON.stringify(body))};
}
function normalField(field){
 const f=String(field||'').toLowerCase();
 if(/population|participant|patient/.test(f))return 'population';if(/condition|disease/.test(f))return 'condition';
 if(/intervention/.test(f))return 'intervention';if(/exposure/.test(f))return 'exposure';if(/compar|control/.test(f))return 'comparator';
 if(/outcome/.test(f))return 'outcome';if(/design/.test(f))return 'study_design';if(/phenomen/.test(f))return 'phenomenon';
 if(/concept/.test(f))return 'concept';if(/context/.test(f))return 'context';if(/setting/.test(f))return 'setting';return 'other';
}
function guessField(text){
 const t=String(text).toLowerCase();
 if(/random|trial|cohort|case[- ]control|study design|研究设计|随机/.test(t))return 'study_design';
 if(/outcome|mortality|结局/.test(t))return 'outcome';
 if(/placebo|compar|versus|对照/.test(t))return 'comparator';
 if(/patients?|adults?|children|participants|人群|患者/.test(t))return 'population';
 return 'other';
}
// The texts a term may quote: criteria (English and original wording), author term lists, seed records and the
// search strategies of related Cochrane reviews.
function sourceTexts(input,authorTerms=[],seeds=[],references=[]){
 const out=[];
 for(const c of input.criteria||[]){out.push({id:c.id,kind:'criterion',text:c.text});if(c.original&&c.original!==c.text)out.push({id:c.id,kind:'criterion',text:c.original});}
 for(const t of authorTerms)out.push({id:t.id,kind:'author',text:t.term});
 for(const s of seeds)out.push({id:s.id,kind:'seed',text:[s.title,s.abstract,...(s.index_terms||[])].filter(Boolean).join('\n')});
 for(const r of references)out.push({id:r.id,kind:'reference',text:String(r.text||'')});
 return out;
}
const NEGATION=/(?:\bnot\b|\bwithout\b|\bno\b|\bnon[- ]?|\bexcept\b|\bexcluding\b|\bother than\b|无|非|不|除外)\s*\S*\s*$/i;
// The default use of an element (section 4, step 1): population, condition, intervention, exposure and
// concept enter the main search; comparator, outcome, thresholds, follow-up, design and exclusions are left to
// screening until the author decides otherwise.
// A population element that names only a demographic group (adults, children, women…) is left to screening:
// age and sex words in titles and abstracts lose eligible records (observed 2026-12-15, error notebook).
const DEMOGRAPHIC=/^(?:(?:adult|child|children|infant|adolescent|elderly|older adult|aged|women|men|female|male|patient|people|participant|person)s?|成人|儿童|老年人|女性|男性|患者)$/i;
function defaultUse(element){
 if(element.direction==='exclude')return 'screening';
 if(element.field==='population'&&DEMOGRAPHIC.test(String(element.label||'').trim()))return 'screening';
 return CORE_FIELDS.includes(element.field)?'main':'screening';
}

// Check the model's answer. Returns {elements, terms, relations, dropped}.
function checkAnswer(answer,input,{authorTerms=[],seeds=[],references=[],origin='extract',startElement=0,startTerm=0}={}){
 const texts=sourceTexts(input,authorTerms,seeds,references),criteria=new Map((input.criteria||[]).map(c=>[c.id,c])),dropped=[];
 const elementIds=new Map(),elements=[];
 for(const raw of answer?.elements||[]){
  const criterion_ids=(raw.criterion_ids||[]).filter(id=>criteria.has(id));
  const own=criterion_ids.flatMap(id=>texts.filter(t=>t.kind==='criterion'&&t.id===id));
  const span=locate(raw.quote,own.length?own:texts.filter(t=>t.kind==='criterion'));
  if(!span&&!criterion_ids.length){dropped.push({kind:'element',label:str(raw.label,200),quote:str(raw.quote),reason:'quote_not_found_anywhere',origin});continue;}
  const id='E'+(startElement+elements.length+1);elementIds.set(raw.element_id,id);
  const field=FIELD_LABEL[raw.field]?raw.field:normalField(raw.field);
  const element={id,field,label:str(raw.label,200)||FIELD_LABEL[field],direction:raw.direction==='exclude'?'exclude':'include',
   criterion_ids:span?.id&&!criterion_ids.includes(span.id)?[...criterion_ids,span.id]:criterion_ids,quote:str(raw.quote),span,origin,reasons:span?[]:['quote_not_located']};
  element.use=defaultUse(element);element.use_by='default';
  elements.push(element);
 }
 const terms=[];
 for(const raw of answer?.terms||[]){
  const element_id=elementIds.get(raw.element_id);const term=str(raw.term,300);
  if(!element_id||!term)continue;
  if(terms.some(t=>t.element_id===element_id&&fold(t.term).text===fold(term).text))continue;
  const quote=str(raw.quote);
  const own=texts.filter(t=>t.id===raw.source_id),span=quote?locate(quote,own.length?own:texts):null;
  const kind=span?texts.find(t=>t.id===span.id)?.kind||'criterion':null;
  const reasons=[];
  if(!quote)reasons.push('missing_source');
  else if(!span)reasons.push('quote_not_located');
  // A synonym the quote does not contain is the model's own suggestion: its source is still to be found
  // (a seed record, the author's list or a vocabulary entry can supply it).
  else if(!contains(span.text,term)&&!(kind==='reference'&&strategyNames(span.text,term)))reasons.push('term_not_in_quote');
  // One word taken from a proximity phrase (psoria* adj5 arthr*) would search that word alone: psoriatic alone
  // retrieves psoriasis. The phrase is the term; a lone word goes to the author.
  else if(kind==='reference'&&ADJACENCY.test(span.text)&&fold(term).text.trim().split(/\s+/).length<2)reasons.push('part_of_proximity');
  const element=elements.find(e=>e.id===element_id);
  if(span&&element?.direction==='include'){
   const f=fold(span.text).text,at=f.indexOf(fold(term).text.replace(/[*$?]/g,'').trim());
   if(at>0&&NEGATION.test(f.slice(Math.max(0,at-24),at)))reasons.push('negated_in_source');
  }
  const readings=(raw.ambiguity?.readings||[]).map(r=>str(r,500)).filter(Boolean);
  if(readings.length>1)reasons.push('ambiguous');
  if(raw.relation==='abbreviation'&&term.replace(/[^A-Za-z0-9]/g,'').length<=3)reasons.push('short_abbreviation');
  const vocabulary=['mesh_descriptor','mesh_supplementary','emtree'].includes(raw.vocabulary)?{claimed:raw.vocabulary,status:'unchecked'}:{claimed:'free_text',status:'not_applicable'};
  terms.push({id:'T'+(startTerm+terms.length+1),element_id,term,language:str(raw.language,20)||'en',relation:raw.relation||'synonym',
   source:span?{id:span.id,kind,quote:span.text,start:span.start,end:span.end}:{id:'',kind:'model',quote:quote||''},
   ambiguity:readings.length>1?{readings,chosen:null}:null,vocabulary,origin,reasons});
 }
 // Author terms are always candidates of their own, with the author as source.
 for(const a of authorTerms){
  const element=elements.find(e=>fold(e.label).text===fold(a.element).text||e.field===normalField(a.element));
  if(!element||terms.some(t=>t.element_id===element.id&&fold(t.term).text===fold(a.term).text))continue;
  terms.push({id:'T'+(startTerm+terms.length+1),element_id:element.id,term:str(a.term,300),language:'en',relation:'synonym',
   source:{id:a.id,kind:'author',quote:a.term},ambiguity:null,vocabulary:{claimed:'free_text',status:'not_applicable'},origin:'author',reasons:[]});
 }
 const relations=(answer?.relations||[]).map(r=>({type:r.type==='alternatives'?'alternatives':'all_required',element_ids:(r.element_ids||[]).map(id=>elementIds.get(id)).filter(Boolean),
  quote:str(r.quote),span:locate(r.quote,texts.filter(t=>t.kind==='criterion'))})).filter(r=>r.element_ids.length>1);
 for(const r of relations)if(!r.span)r.reasons=['quote_not_located'];
 return {elements,terms,relations,dropped};
}
// Criteria that name a searchable concept but no element covers: these get one targeted second pass.
function uncovered(input,elements){
 const covered=new Set(elements.flatMap(e=>e.criterion_ids));
 return (input.criteria||[]).filter(c=>c.direction==='include'&&CORE_FIELDS.includes(c.field)&&!covered.has(c.id));
}
// A core field of the criteria with no element in the main search.
// Fields count by concept group: a population is often searched through its condition, and an intervention
// and an exposure play the same part.
const CORE_GROUP={population:'population',condition:'population',intervention:'intervention',exposure:'intervention',concept:'concept',phenomenon:'concept'};
function missingCore(input,elements){
 const fields=new Set((input.criteria||[]).filter(c=>c.direction==='include'&&CORE_FIELDS.includes(c.field)).map(c=>CORE_GROUP[c.field]));
 const present=new Set(elements.filter(e=>e.use==='main'&&!e.removed).map(e=>CORE_GROUP[e.field]).filter(Boolean));
 return [...fields].filter(f=>!present.has(f));
}

// ---------------------------------------------------------------- 2 vocabulary and routing (section 6)
// Apply a vocabulary lookup result: {status:'verified', type, id, label, entry_terms} | {status:'not_found'} |
// {status:'unavailable'}.
function applyVocabulary(term,result){
 if(!result)return term;
 term.vocabulary={...term.vocabulary,...result,checked_at:result.checked_at||new Date().toISOString()};
 return term;
}
// A free-text term of an element that is an entry term of a heading verified for the same element has an
// authoritative source: the vocabulary entry (section 6, first row).
function groundOnEntryTerms(terms){
 const headings=terms.filter(t=>t.vocabulary?.status==='verified'&&t.vocabulary.type==='mesh_descriptor');
 for(const t of terms){
  if(t.vocabulary?.status==='verified'||!(t.reasons||[]).some(r=>['missing_source','term_not_in_quote'].includes(r)))continue;
  const h=headings.find(x=>x.element_id===t.element_id&&(x.vocabulary.entry_terms||[]).some(e=>fold(e).text===fold(t.term).text));
  if(h)t.vocabulary={claimed:t.vocabulary?.claimed||'free_text',status:'verified',type:'entry_term',id:h.vocabulary.id,label:h.vocabulary.label,checked_at:h.vocabulary.checked_at};
 }
 return terms;
}
// A spelling variant of a sourced term of the same element (British or American spelling, hyphen or space,
// singular or plural) has that term's source.
function variantKey(term){
 return fold(term).text.split(/[-\s]+/).filter(Boolean).map(w=>w.replace(/isation/g,'ization').replace(/is(e|es|ed|ing)$/,'iz$1').replace(/our/g,'or').replace(/ae/g,'e').replace(/oe/g,'e').replace(/ies$/,'y').replace(/(?:es|s)$/,'')).join('');
}
function groundOnVariants(terms){
 const sourced=terms.filter(t=>!(t.reasons||[]).some(r=>['missing_source','quote_not_located','term_not_in_quote'].includes(r)));
 for(const t of terms){
  if(!(t.reasons||[]).some(r=>['missing_source','term_not_in_quote'].includes(r)))continue;
  const base=sourced.find(s=>s!==t&&s.element_id===t.element_id&&variantKey(s.term)===variantKey(t.term));
  if(!base)continue;
  t.reasons=t.reasons.filter(r=>!['missing_source','term_not_in_quote','quote_not_located'].includes(r));
  t.source={id:base.source?.id||'',kind:'variant',quote:base.term,of:base.id};
 }
 return terms;
}
// Truncation (author decision, 2026-12-15): only the last word of a free-text term, with a stem of at least
// five letters; never abbreviations, codes, words with digits, drug names (international nonproprietary name
// stems) or headings. Terms that differ only in the end of their last word share one truncated term
// (randomised, randomized, randomisation -> randomi*); a term with no such partner is truncated at its own end
// (trial -> trial*). The page checks each proposal against PubMed counts before using it.
const TRUNC_MIN=5;
const INN_STEM=/(mab|nib|tinib|ciclib|parib|zomib|pril|sartan|olol|statin|cillin|mycin|floxacin|azole|vir|dipine|gliptin|gliflozin|parin|tide|lukast|prazole|setron|tidine|oxacin|cycline|semide|thiazide|dronate)$/i;
function truncatable(term){
 const t=String(term||'').trim();
 if(!t||/[*$?#"\d]/.test(t)||/[A-Z]{2,}/.test(t))return false;
 const last=t.split(/\s+/).pop();
 return /^[A-Za-z][A-Za-z'-]*$/.test(last)&&last.length>=TRUNC_MIN&&!INN_STEM.test(last);
}
function commonPrefix(a,b){let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;return a.slice(0,i);}
// words: [{term, relation}] of one element. Returns [{truncated, covers:[terms]}], longest groups first.
function truncationGroups(words){
 const usable=words.filter(w=>truncatable(w.term)&&!['brand_name','code_name','abbreviation'].includes(w.relation));
 const byLead=new Map();
 for(const w of usable){
  const parts=w.term.trim().split(/\s+/),last=parts.pop().toLowerCase(),lead=parts.join(' ').toLowerCase();
  if(!byLead.has(lead))byLead.set(lead,[]);byLead.get(lead).push({term:w.term,last});
 }
 const out=[];
 for(const [lead,list] of byLead){
  const left=[...list];
  while(left.length){
   const first=left.shift();
   // The shortest shared stem of five or more letters with the other variants of this word.
   let stem=first.last,covers=[first];
   for(const other of [...left]){
    const p=commonPrefix(stem,other.last);
    if(p.length>=TRUNC_MIN){stem=p;covers.push(other);left.splice(left.indexOf(other),1);}
   }
   if(stem.length<TRUNC_MIN)continue;
   out.push({truncated:(lead?lead+' ':'')+stem+'*',stem,covers:covers.map(c=>c.term)});
  }
 }
 return out.sort((a,b)=>b.covers.length-a.covers.length);
}
// Route a term. Returns {status, reasons}. Statuses: usable, needs_author, pending_source, unassessed, discarded.
function route(term){
 const reasons=[...(term.reasons||[])],v=term.vocabulary||{};
 if(term.decision?.action==='discard')return {status:'discarded',reasons};
 if(v.status==='unavailable')reasons.push('vocabulary_unavailable');
 if(v.status==='not_found')reasons.push('not_in_vocabulary');
 if(term.trial&&!term.trial.complete)reasons.push('trial_incomplete');
 if(term.ambiguity&&!term.ambiguity.chosen)reasons.includes('ambiguous')||reasons.push('ambiguous');
 // An author decision settles the term: accepting it, or choosing one reading of an ambiguous term.
 if(term.decision?.action==='accept'||term.ambiguity?.chosen)return {status:'usable',reasons};
 if(['ambiguous','negated_in_source','short_abbreviation','scope_change','part_of_proximity'].some(r=>reasons.includes(r)))return {status:'needs_author',reasons};
 const vocabularySource=v.status==='verified';
 const sourceOk=!['missing_source','quote_not_located','term_not_in_quote'].some(r=>reasons.includes(r));
 if(!sourceOk&&!vocabularySource)return {status:reasons.includes('vocabulary_unavailable')?'unassessed':'pending_source',reasons};
 if(reasons.includes('trial_incomplete'))return {status:'unassessed',reasons};
 // A claimed heading not in the vocabulary may still be kept as free text when its wording has a source.
 if(v.status==='unchecked'&&v.claimed!=='free_text')return {status:'unassessed',reasons:[...reasons,'vocabulary_unchecked']};
 if(v.status==='unavailable'&&!sourceOk)return {status:'unassessed',reasons};
 return {status:'usable',reasons};
}
function routeAll(project){
 for(const t of project.terms||[]){const r=route(t);t.status=r.status;t.route_reasons=r.reasons;}
 return project;
}
// The search form of a usable term: a verified heading as a heading, everything else as free text.
function searchForm(term){
 const v=term.vocabulary||{};
 // An entry term of a verified heading is searched as free text; the heading itself is its own term.
 if(v.status==='verified'&&['mesh_descriptor','mesh_supplementary','emtree'].includes(v.type))return {kind:v.type,text:v.label};
 const text=term.ambiguity?.chosen&&term.ambiguity.chosen!=='as_written'?term.ambiguity.chosen:term.term;
 return {kind:'free_text',text};
}

// ---------------------------------------------------------------- 3 Boolean plan and compilation
// Logic tree: AND over units; a unit is one element block (OR of its terms) or a group of alternative elements
// (A OR B). Elements with use 'not' are combined with NOT only after the author confirmed it.
function buildTree(project){
 const elements=(project.elements||[]).filter(e=>e.use==='main'&&!e.removed),usable=e=>(project.terms||[]).filter(t=>t.element_id===e.id&&t.status==='usable');
 const block=e=>({type:'OR',element_id:e.id,label:e.label,field:e.field,terms:usable(e).map(t=>({term_id:t.id,...searchForm(t)}))});
 // Groups of alternatives take the place of their first member, so the strategy follows the criteria order.
 const groupOf=new Map();
 for(const r of project.relations||[]){
  if(r.type!=='alternatives'||!(r.author_confirmed||r.span))continue;
  const members=elements.filter(e=>r.element_ids.includes(e.id)&&!groupOf.has(e.id));
  if(members.length<2)continue;
  const group={type:'OR',group:true,label:members.map(e=>e.label).join(' or '),children:members.map(block)};
  members.forEach(e=>groupOf.set(e.id,group));
 }
 const units=[],placed=new Set();
 for(const e of elements){
  const group=groupOf.get(e.id);
  if(!group)units.push(block(e));
  else if(!placed.has(group)){placed.add(group);units.push(group);}
 }
 const not=(project.elements||[]).filter(e=>e.use==='not'&&e.use_by==='author'&&!e.removed).map(block);
 const filter=(project.elements||[]).find(e=>e.use==='filter'&&e.field==='study_design'&&!e.removed);
 return {type:'AND',children:units,not,filter:filter?{element_id:filter.id,randomized:/random/i.test([filter.label,filter.quote].join(' '))}:null};
}
const dq=t=>'"'+String(t).replace(/"/g,'')+'"';
const sq=t=>"'"+String(t).replace(/'/g,"''")+"'";
const truncated=t=>/\*$/.test(String(t).trim());
// One term in one platform's syntax, or null when the platform cannot express it.
function termSyntax(platform,form){
 const t=String(form.text).trim();
 if(form.kind==='free_text'){
  switch(platform){
   case 'pubmed':return (truncated(t)&&!/\s/.test(t)?t:dq(t))+'[tiab]';
   case 'europepmc':return 'TITLE_ABS:'+(truncated(t)&&!/\s/.test(t)?t:dq(t));
   case 'ovid_medline':return t.replace(/\*$/,'*')+'.ti,ab,kf.';
   case 'ovid_embase':return t.replace(/\*$/,'*')+'.ti,ab,kw.';
   case 'embase_com':return sq(t)+':ti,ab,kw';
   case 'central':return (truncated(t)&&!/\s/.test(t)?t:dq(t))+':ti,ab,kw';
  }
 }
 if(form.kind==='mesh_descriptor')return {pubmed:dq(t)+'[mh]',ovid_medline:'exp '+t+'/',europepmc:'MESH_HEADING:'+dq(t),central:'[mh '+dq(t)+']'}[platform]||null;
 if(form.kind==='mesh_supplementary')return {pubmed:dq(t)+'[nm]',ovid_medline:t+'.nm.',europepmc:'CHEM:'+dq(t)}[platform]||null;
 if(form.kind==='emtree')return {ovid_embase:'exp '+t+'/',embase_com:sq(t)+'/exp'}[platform]||null;
 return null;
}
function limitLines(platform,scope){
 const lines=[],warnings=[];const start=String(scope?.coverage?.start||''),end=String(scope?.coverage?.end||''),lang=String(scope?.language||'');
 const y=d=>d.slice(0,4);
 if(start||end){
  const a=start||'1800-01-01',b=end||'3000-12-31';
  if(platform==='pubmed')lines.push('("'+a.replace(/-/g,'/')+'"[dp] : "'+b.replace(/-/g,'/')+'"[dp])');
  else if(platform==='europepmc')lines.push('FIRST_PDATE:['+a+' TO '+b+']');
  else if(platform==='embase_com')lines.push('['+y(a)+'-'+y(b)+']/py');
  else if(platform==='ovid_medline'||platform==='ovid_embase')lines.push({ovid:'limit to yr="'+y(a)+(end?'-'+y(b):'-Current')+'"'});
  else warnings.push('Set the date limit in the Cochrane Library interface; it is not part of the query text.');
 }
 if(lang){
  const name=lang.toLowerCase();
  if(platform==='pubmed')lines.push(name+'[la]');
  else if(platform==='europepmc')lines.push('LANG:'+dq(name.slice(0,3)));
  else if(platform==='embase_com')lines.push('['+name+']/lim');
  else if(platform==='ovid_medline'||platform==='ovid_embase')lines.push({ovid:'limit to '+name+' language'});
  else warnings.push('Set the language limit in the Cochrane Library interface.');
 }
 if((start||end||lang)&&!str(scope?.basis))warnings.push('BLOCK:limit_without_basis');
 return {lines,warnings};
}
// Compile the tree for one platform: line-by-line strategy, the combined query, warnings and whether the
// strategy may run formally (a core block that cannot be expressed keeps it a draft).
function compile(tree,platform,scope={}){
 const lines=[],warnings=[],blocked=[];const ovid=platform==='ovid_medline'||platform==='ovid_embase';
 const add=text=>{lines.push({n:lines.length+1,text});return lines.length;};
 const blockLine=b=>{
  // Databases ignore case, so terms that differ only in case are searched once.
  const parts=b.terms.map(form=>({form,text:termSyntax(platform,form)})).filter((p,i,all)=>!p.text||all.findIndex(q=>q.text?.toLowerCase()===p.text.toLowerCase())===i);
  for(const p of parts)if(!p.text)warnings.push(b.label+': '+p.form.text+' ('+p.form.kind.replace(/_/g,' ')+') is not searchable in '+PLATFORMS[platform].label+'; its free-text term is used if present.');
  const usable=parts.filter(p=>p.text);
  if(!usable.length){blocked.push('core_block_missing:'+(b.element_id||b.label));warnings.push(b.label+': no term can be expressed in '+PLATFORMS[platform].label+'. The strategy stays a draft.');return null;}
  if(platform==='ovid_embase'||platform==='embase_com')if(!b.terms.some(f=>f.kind==='emtree'))warnings.push(b.label+': no verified Emtree term; the block uses free text only. Check Emtree in the database before running.');
  if(ovid){const nums=usable.map(p=>add(p.text));return nums.length>1?add('or/'+nums[0]+'-'+nums.at(-1)):nums[0];}
  return add(usable.map(p=>p.text).join(' OR '));
 };
 const ref=n=>ovid?String(n):'#'+n;
 const unitLines=[];
 for(const unit of tree.children){
  if(unit.group){
   const members=unit.children.map(blockLine).filter(Boolean);
   if(!members.length){continue;}
   unitLines.push(members.length>1?add(members.map(ref).join(ovid?' or ':' OR ')):members[0]);
  }else{const n=blockLine(unit);if(n)unitLines.push(n);}
 }
 if(!tree.children.length){blocked.push('no_main_elements');warnings.push('No element is in the main search.');}
 let final=unitLines.length>1?add(unitLines.map(ref).join(ovid?' and ':' AND ')):unitLines[0];
 if(tree.not?.length&&final){
  const nots=tree.not.map(blockLine).filter(Boolean);
  for(const n of nots)final=add(ref(final)+(ovid?' not ':' NOT ')+ref(n));
 }
 if(tree.filter&&final){
  if(platform==='central')warnings.push('CENTRAL holds trial reports; no randomized-trial filter is added.');
  else if(tree.filter.randomized&&RCT_FILTER[platform]){const n=add(RCT_FILTER[platform].text);warnings.push('Design filter: '+RCT_FILTER[platform].name+'.');final=add(ref(final)+(ovid?' and ':' AND ')+ref(n));}
  else warnings.push('No validated design filter for this platform and question; the design is left to screening.');
 }
 const limits=limitLines(platform,scope);
 for(const w of limits.warnings)if(w.startsWith('BLOCK:'))blocked.push(w.slice(6));else warnings.push(w);
 if(final)for(const l of limits.lines){
  if(typeof l==='object')final=add('limit '+final+' to '+l.ovid.replace(/^limit to /,''));
  else final=add(ref(final)+' AND '+l);
 }
 if(blocked.includes('limit_without_basis'))warnings.push('A date or language limit has no recorded basis. Record the basis in Search scope before running.');
 return {platform,label:PLATFORMS[platform].label,lines,final,query:final?expand(lines,final,ovid):'',warnings:[...new Set(warnings)],blocked:[...new Set(blocked)],runnable:!blocked.length&&!!final};
}
// The single query a database API runs (line references replaced by their text).
function expand(lines,n,ovid){
 if(ovid)return lines.map(l=>l.n+' '+l.text).join('\n');
 const text=lines[n-1].text;
 return text.replace(/#(\d+)/g,(_,k)=>'('+expand(lines,Number(k),false)+')');
}
function compileAll(project){
 const tree=buildTree(project),out={};
 for(const p of project.scope?.platforms||[])if(PLATFORMS[p])out[p]=compile(tree,p,project.scope);
 return {tree,platforms:out,version:hash(JSON.stringify({tree,scope:project.scope}))};
}
// The query for a trial search (step 2): the same compiled strategy with one block extended by a candidate term.
function trialQueries(project,termId,platform='pubmed'){
 const term=(project.terms||[]).find(t=>t.id===termId);if(!term)return null;
 // Q0 is the strategy without the candidate, whatever its current status; Q1 adds it to its own block.
 const base=buildTree({...project,terms:project.terms.filter(t=>t.id!==termId)});
 const extend=node=>{
  if(node.element_id===term.element_id)return {...node,terms:[...node.terms,{term_id:term.id,...searchForm({...term,vocabulary:term.vocabulary?.status==='verified'?term.vocabulary:{}})}]};
  if(node.children)return {...node,children:node.children.map(extend)};
  return node;
 };
 const q1Tree={...base,children:base.children.map(extend)};
 const inMain=JSON.stringify(q1Tree)!==JSON.stringify(base);
 if(!inMain)return {error:'The term belongs to an element outside the main search.'};
 const q0=compile(base,platform,project.scope),q1=compile(q1Tree,platform,project.scope);
 return {q0:q0.query,q1:q1.query,platform,frozen:{blocks:base.children.length,scope:clone(project.scope)}};
}
// Q1 minus Q0 (step 2), with the author's judgments of the added records.
function trialDiff(q0,q1,judgments={}){
 const zero=new Set(q0.ids),added=q1.ids.filter(id=>!zero.has(id));
 const count=v=>added.filter(id=>judgments[id]===v).length;
 const complete=!!(q0.complete&&q1.complete);
 return {q0_count:q0.total,q1_count:q1.total,added,added_count:complete?added.length:q1.total-q0.total,eligible:count('eligible'),ineligible:count('ineligible'),
  pending:added.length-count('eligible')-count('ineligible'),complete,verified:complete?'verified':'unverified'};
}

// ---------------------------------------------------------------- validation material
// Development seeds and validation reports are separated by study (section 2). A study in both sets, or the same
// report identifier in both, blocks freezing until the author regroups them.
function leakage(seeds=[],validation=[]){
 const key=r=>[r.pmid&&'pmid:'+String(r.pmid).trim(),r.doi&&'doi:'+String(r.doi).trim().toLowerCase()].filter(Boolean);
 const study=r=>str(r.study).toLowerCase();
 const seedKeys=new Set(seeds.flatMap(key)),seedStudies=new Set(seeds.map(study).filter(Boolean));
 const issues=[];
 for(const v of validation){
  if(key(v).some(k=>seedKeys.has(k)))issues.push({ref:v.id,reason:'same_report_in_both_sets'});
  else if(study(v)&&seedStudies.has(study(v)))issues.push({ref:v.id,reason:'same_study_in_both_sets',study:v.study});
 }
 return issues;
}
// Relative recall on one platform (section 3, validation). checks[ref] = {retrievable, in_range, found, missed_blocks}.
function recall(validation,checks){
 const rows=validation.map(v=>{
  const c=checks[v.id]||{};
  const reason=c.error?'check_failed':!c.retrievable?'not_in_database':!c.in_range?'outside_coverage':c.found?'':
   c.missed_blocks?.length?'missed_by:'+c.missed_blocks.join(','):'missed';
  return {ref:v.id,pmid:v.pmid||'',doi:v.doi||'',study:v.study||'',found:!!c.found&&c.retrievable&&c.in_range,reason};
 });
 const eligible=rows.filter(r=>!['not_in_database','outside_coverage','check_failed'].includes(r.reason));
 const n=eligible.filter(r=>r.found).length,N=eligible.length;
 return {n,N,status:N?'assessed':'not_assessed',label:N?n+'/'+N:'Relative recall not assessed',rows,
  not_in_database:rows.filter(r=>r.reason==='not_in_database').length,outside_coverage:rows.filter(r=>r.reason==='outside_coverage').length,unknown:rows.filter(r=>r.reason==='check_failed').length};
}

// ---------------------------------------------------------------- 4 execution, reconciliation, de-duplication
// Split a PubMed date range in two (inclusive ISO dates); null when it is a single day.
function splitRange(start,end){
 const a=Date.parse(start+'T00:00:00Z'),b=Date.parse(end+'T00:00:00Z');
 if(!(b>a))return null;
 const mid=new Date(a+Math.floor((b-a)/86400000/2)*86400000),next=new Date(mid.getTime()+86400000);
 const iso=d=>d.toISOString().slice(0,10);
 return [[start,iso(mid)],[iso(next),end]];
}
// A source is complete only when the reported total, the union of identifiers and the saved records agree.
function reconcile({total,slices=[],saved=[]}){
 const union=new Set(),dupes=new Set();
 for(const s of slices)for(const id of s.ids||[]){if(union.has(id))dupes.add(id);union.add(id);}
 const savedSet=new Set(saved),missing=[...union].filter(id=>!savedSet.has(id)),extra=[...savedSet].filter(id=>!union.has(id));
 const sliceTotal=slices.reduce((n,s)=>n+(Number(s.count)||0),0);
 const sliceShort=slices.filter(s=>(s.ids||[]).length<Number(s.count||0)).map(s=>s.range||s.id);
 const complete=Number.isFinite(total)&&union.size===total&&missing.length===0&&!sliceShort.length;
 // Records the database counts but no slice returned an identifier for.
 const unaccounted=Number.isFinite(total)?Math.max(0,total-union.size):null;
 return {total,slice_total:sliceTotal,unique:union.size,saved:savedSet.size,duplicates:[...dupes],missing,extra,incomplete_slices:sliceShort,unaccounted,complete};
}
const REGISTRY=/\b(NCT\d{8}|ISRCTN\d{8}|ChiCTR[-A-Z0-9]{6,}|ACTRN\d{14}|EudraCT\s?\d{4}-\d{6}-\d{2}|DRKS\d{8}|CTRI\/\d{4}\/\d{2,3}\/\d{6}|JPRN-[A-Z0-9]+)\b/gi;
const normTitle=t=>String(t||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,' ').trim();
const normDoi=d=>String(d||'').toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//,'').trim();
// Report-level de-duplication across sources: one record per report (PMID, DOI, or title with year); reports
// of the same study (a shared trial registration number) stay separate records and are linked.
function dedupe(records){
 const out=[],index=new Map();let merged=0;
 for(const r of records){
  const keys=[r.pmid&&'pmid:'+r.pmid,normDoi(r.doi)&&'doi:'+normDoi(r.doi),normTitle(r.title).length>20&&r.year&&'ty:'+normTitle(r.title)+'|'+r.year].filter(Boolean);
  const hit=keys.map(k=>index.get(k)).find(x=>x!=null);
  if(hit!=null){
   const t=out[hit];merged++;
   for(const f of ['title','abstract','doi','pmid','pmcid','journal','year','date','volume','issue','pages','language','url'])if(!t[f]&&r[f])t[f]=r[f];
   if(!(t.authors||[]).length)t.authors=r.authors||[];
   t.keywords=[...new Set([...(t.keywords||[]),...(r.keywords||[])])];
   const seen=new Set((t.provenance||[]).map(p=>[p.db,p.runId,p.nativeSource,p.nativeId,p.file].join('|')));
   for(const p of r.provenance||[]){const k=[p.db,p.runId,p.nativeSource,p.nativeId,p.file].join('|');if(!seen.has(k)){t.provenance.push(p);seen.add(k);}}
   for(const k of keys)index.set(k,hit);
   continue;
  }
  const copy={...r,provenance:[...(r.provenance||[])],keywords:[...(r.keywords||[])]};
  out.push(copy);for(const k of keys)index.set(k,out.length-1);
 }
 const byStudy=new Map();
 for(const r of out){
  const ids=[...new Set([...String([r.title,r.abstract,(r.keywords||[]).join(' ')].join(' ')).matchAll(REGISTRY)].map(m=>m[1].toUpperCase().replace(/\s/g,'')))];
  r.registrations=ids;
  for(const id of ids){if(!byStudy.has(id))byStudy.set(id,[]);byStudy.get(id).push(r.uid);}
 }
 for(const r of out)r.study_links=[...new Set(r.registrations.flatMap(id=>byStudy.get(id)).filter(uid=>uid!==r.uid))];
 return {records:out,merged,linked_studies:[...byStudy.values()].filter(list=>list.length>1).length,method:'Report level: PMID, DOI, then normalised title with year. Reports sharing a trial registration number are linked as one study, not merged.'};
}
// Execution states (section 7).
const RUN_STATES=['pending','running','paused','partial','complete','failed'];
// A late reply belongs to its own run: it never overwrites a strategy the author has since changed.
function acceptReply(project,{runId,strategyVersion}){
 return !!project.run&&project.run.id===runId&&(!strategyVersion||project.strategy?.version===strategyVersion);
}

// ---------------------------------------------------------------- export (PRISMA-S)
function prismaS(project,runs=[],{dedup=null,now=new Date().toISOString()}={}){
 const lines=['Search report (PRISMA-S)','Generated: '+now.slice(0,10),'Method: '+VERSION,''];
 const scope=project.scope||{};
 lines.push('Coverage: '+((scope.coverage?.start||'database start')+' to '+(scope.coverage?.end||'search date')),
  'Language limit: '+(scope.language||'none'),'Limit basis: '+(scope.basis||'none recorded'),'');
 for(const [id,s] of Object.entries(project.strategy?.platforms||{})){
  const platformRuns=runs.filter(r=>r.platform===id||r.db===PLATFORMS[id].db);
  lines.push('Database: '+s.label);
  for(const r of platformRuns){
   lines.push('  Searched: '+String(r.executed_at||r.startedAt||'').slice(0,10)+' · status '+(r.state||r.status)+' · reported '+(r.total??'—')+' · retrieved '+(r.downloaded??r.fetched??'—'));
   if(r.executed_query&&r.executed_query!==s.query)lines.push('  Executed query (as run):',...String(r.executed_query).split('\n').map(l=>'    '+l));
  }
  if(!platformRuns.length)lines.push('  Not yet run.');
  lines.push('  Strategy:',...s.lines.map(l=>'    '+l.n+'. '+l.text));
  for(const w of s.warnings)lines.push('  Note: '+w);
  lines.push('');
 }
 for(const sup of project.supplementary||[])lines.push('Other source: '+sup.method+' · '+(sup.date||'')+' · records '+(sup.records??'—'));
 if(dedup)lines.push('','De-duplication: '+dedup.method,'Records after de-duplication: '+dedup.records.length+' (merged '+dedup.merged+')');
 if(project.validation_result)for(const [id,v] of Object.entries(project.validation_result))lines.push('Validation ('+(PLATFORMS[id]?.label||id)+'): '+v.label);
 return lines.join('\n');
}
return {VERSION,CORE_FIELDS,strategyNames,defaultUse,FIELD_LABEL,USES,PLATFORMS,RCT_FILTER,RUN_STATES,hash,fold,locate,inputFromEligibility,inputFromAuthor,normalField,
 checkAnswer,uncovered,missingCore,defaultUse,applyVocabulary,groundOnEntryTerms,groundOnVariants,truncatable,truncationGroups,route,routeAll,searchForm,buildTree,termSyntax,compile,compileAll,trialQueries,trialDiff,
 leakage,recall,splitRange,reconcile,dedupe,acceptReply,prismaS};
});
