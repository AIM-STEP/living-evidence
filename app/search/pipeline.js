/* Search strategy v2 (technical plan of 2026-12-15): the program side of every step.
 * The model proposes elements and terms once; this module registers the criteria, checks every proposal against
 * its quoted source, routes each term (section 6 of the plan), and checks validation recall and retrieval
 * completeness.
 * Nothing here calls a network service; app/search/sources.js does. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchPipeline=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';
const VERSION='search-strategy-v2-2026-12-18-abc';
const CORE_FIELDS=['population','condition','intervention','exposure','concept','phenomenon'];
const FIELD_LABEL={population:'Population',condition:'Condition',intervention:'Intervention',exposure:'Exposure',comparator:'Comparator',
 outcome:'Outcome',concept:'Concept',context:'Context',phenomenon:'Phenomenon of interest',study_design:'Study design',setting:'Setting',other:'Other'};
const str=(value,max=4000)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max);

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

function normalField(field){
 const f=String(field||'').toLowerCase();
 if(/population|participant|patient/.test(f))return 'population';if(/condition|disease/.test(f))return 'condition';
 if(/intervention/.test(f))return 'intervention';if(/exposure/.test(f))return 'exposure';if(/compar|control/.test(f))return 'comparator';
 if(/outcome/.test(f))return 'outcome';if(/design/.test(f))return 'study_design';if(/phenomen/.test(f))return 'phenomenon';
 if(/concept/.test(f))return 'concept';if(/context/.test(f))return 'context';if(/setting/.test(f))return 'setting';return 'other';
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
 // Author decision 2026-12-18 (B): a model-suggested free-text term with no source is kept as a usable
 // suggestion, flagged unsourced_suggestion so the page names it for verification, rather than held back — this
 // enriches synonyms. A claimed heading whose MeSH lookup was unavailable still stays held: an unverified
 // heading must not be emitted.
 if(!sourceOk&&!vocabularySource)return reasons.includes('vocabulary_unavailable')?{status:'unassessed',reasons}:{status:'usable',reasons:[...reasons,'unsourced_suggestion']};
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

const truncated=t=>/\*$/.test(String(t).trim());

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

// ---------------------------------------------------------------- 4 execution and reconciliation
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
// A late reply belongs to its own run: it never overwrites a strategy the author has since changed.
function acceptReply(project,{runId,strategyVersion}){
 return !!project.run&&project.run.id===runId&&(!strategyVersion||project.strategy?.version===strategyVersion);
}

// A free-text search word that reads like an eligibility clause, not one searchable concept: a coordinating
// conjunction inside it, an age / residence / enrolment clause, or more than seven words. Searched as one exact
// phrase it retrieves almost nothing, so the page holds it for the author instead of emitting it. MeSH headings
// and an author's own clinical phrase without these markers ("heart failure with reduced ejection fraction") pass.
const CLAUSEY=/(^|\s)(and|or)(\s|$)|\b(aged|living|residing|attending|presenting|undergoing|receiving|diagnosed|suffering|hospitali[sz]ed|enrolled|recruited)\b|\byears?\s+(old|and|or)\b|\b(and|or)\s+(above|below|older|younger|over|under)\b/i;
function clauseLikeTerm(t){return String(t==null?'':t).trim().split(/\s+/).length>7||CLAUSEY.test(' '+t+' ');}

return {VERSION,CORE_FIELDS,strategyNames,defaultUse,FIELD_LABEL,fold,locate,normalField,
 checkAnswer,defaultUse,applyVocabulary,groundOnEntryTerms,groundOnVariants,truncatable,truncationGroups,route,routeAll,
 recall,splitRange,reconcile,acceptReply,clauseLikeTerm};
});
