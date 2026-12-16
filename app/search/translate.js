/* Search strategy: rule-based translation of an author's own search strategy between database syntaxes.
 * The strategy is read into a Boolean tree of terms with their fields (title/abstract, subject heading, publication
 * type …), then written in the syntax of each selected database. Numbered search lines are combined into one
 * expression. Nothing is sent to a model; the same strategy always gives the same translation. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchTranslate=api;})(typeof window==='object'?window:globalThis,function(){
'use strict';

// ---------------------------------------------------------------- fields
// Canonical fields: tiab (title/abstract), tw (title/abstract/keywords), ti, ab, kw, all, subject (controlled
// vocabulary), pt (publication type), la (language).
const PUBMED_TAGS={tiab:'tiab','title/abstract':'tiab',ti:'ti',title:'ti',ab:'ab',abstract:'ab',tw:'tw','text word':'tw',
 all:'all','all fields':'all',mh:'subject',mesh:'subject','mesh terms':'subject','mh:noexp':'subject-noexp','mesh:noexp':'subject-noexp',
 majr:'subject-major','mesh major topic':'subject-major',sh:'subject',pt:'pt','publication type':'pt',la:'la',language:'la',ot:'kw',nm:'subject'};
function ovidFields(list){
 const f=list.toLowerCase().split(',').filter(Boolean),set=new Set(f);
 if(set.has('pt'))return 'pt';if(set.has('lg'))return 'la';if(set.has('sh')||set.has('hw'))return 'subject';if(set.has('mp')||set.has('af'))return 'all';
 if(set.has('tw'))return 'tw';
 const ti=set.has('ti'),ab=set.has('ab'),kw=set.has('kf')||set.has('kw')||set.has('ot');
 return ti&&ab?(kw?'tw':'tiab'):ti?'ti':ab?'ab':kw?'kw':'all';
}
function colonFields(list){// Embase.com and Cochrane: :ti,ab,kw
 const set=new Set(list.toLowerCase().split(',').map(s=>s.trim()));
 if(set.has('it')||set.has('pt'))return 'pt';if(set.has('la'))return 'la';
 const ti=set.has('ti')||set.has('tt'),ab=set.has('ab'),kw=set.has('kw')||set.has('de');
 return ti&&ab?(kw?'tw':'tiab'):ti?'ti':ab?'ab':kw?'kw':'all';
}
const FUNCTION_FIELDS={'title-abs-key':'tw','title-abs':'tiab',title:'ti',abs:'ab',key:'kw',authkey:'kw','all':'all',indexterms:'subject',
 'ts=':'tw','ti=':'ti','ab=':'ab','ak=':'kw','kp=':'kw','all=':'all','dt=':'pt','la=':'la'};

// ---------------------------------------------------------------- reading
const isOp=t=>t.type==='op';
function tokenize(text){
 const out=[];let i=0,chunk='';
 const flush=()=>{const c=chunk.trim();if(c)out.push({type:'chunk',text:c});chunk='';};
 const word=/^(AND|OR|NOT|ADJ\d*|NEAR\/\d+|NEXT\/\d+|W\/\d+|PRE\/\d+|N\d+|W\d+)(?=[\s()]|$)/i;
 while(i<text.length){
  const c=text[i];
  if(c==='"'||c==="'"&&/(^|[\s(])$/.test(chunk.slice(-1)||' ')){const j=text.indexOf(c,i+1);if(j<0){chunk+=text.slice(i);break;}chunk+=text.slice(i,j+1);i=j+1;continue;}
  if(c==='['){const j=text.indexOf(']',i);if(j<0){chunk+=text.slice(i);break;}chunk+=text.slice(i,j+1);i=j+1;continue;}
  if(c==='('){
   // A field function before the bracket: TITLE-ABS-KEY( … ), TS=( … ).
   const fn=chunk.trim().match(/(^|\s)(TITLE-ABS-KEY|TITLE-ABS|TITLE|ABS|KEY|AUTHKEY|ALL|INDEXTERMS|TS=|TI=|AB=|AK=|KP=|ALL=|DT=|LA=)$/i);
   if(fn){chunk=chunk.trim().slice(0,-fn[2].length);flush();out.push({type:'(',field:FUNCTION_FIELDS[fn[2].toLowerCase()]});i++;continue;}
   flush();out.push({type:'('});i++;continue;
  }
  if(c===')'){
   flush();
   // A field after the bracket applies to the whole group: ( … ).ti,ab.  ( … ):ti,ab,kw  ( … )[tiab]
   const rest=text.slice(i+1),suffix=rest.match(/^(\.[a-z]{2}(?:,[a-z]{2})*\.)|^(:[a-z]{2}(?:,[a-z]{2})*)|^(\[[^\]]+\])/i);
   const tok={type:')'};
   if(suffix){tok.field=suffix[1]?ovidFields(suffix[1].slice(1,-1)):suffix[2]?colonFields(suffix[2].slice(1)):PUBMED_TAGS[suffix[3].slice(1,-1).toLowerCase()]||null;i+=suffix[0].length;}
   out.push(tok);i++;continue;
  }
  if(/\s/.test(c)){
   const m=text.slice(i).match(/^\s+/)[0],next=text.slice(i+m.length);
   const w=next.match(word);
   if(w&&(chunk.trim()||out.length)){flush();const op=w[1].toUpperCase();
    // Scopus AND NOT is NOT.
    if(op==='NOT'&&out.at(-1)?.op==='AND')out.at(-1).op='NOT';else out.push({type:'op',op});i+=m.length+w[1].length;continue;}
   chunk+=m;i+=m.length;continue;
  }
  if(!chunk.trim()&&!out.length||!chunk.trim()&&out.length&&(isOp(out.at(-1))||out.at(-1).type==='(')){
   const w=text.slice(i).match(word);
   if(w&&out.length){out.push({type:'op',op:w[1].toUpperCase()});i+=w[1].length;continue;}
  }
  chunk+=c;i++;
 }
 flush();return out;
}
function leaf(chunk){
 let t=chunk.trim(),field=null,explode=true,major=false,m;
 if((m=t.match(/^\[mh\s+(\^)?"([^"]+)"\]$/i)))return {term:m[2],field:'subject',explode:!m[1],major:false};// Cochrane
 if((m=t.match(/^MeSH descriptor:\s*\[([^\]]+)\](.*)$/i)))return {term:m[1].trim(),field:'subject',explode:/explode all/i.test(m[2]),major:false};
 if((m=t.match(/^(exp\s+)?(\*)?(.+?)\/$/i))&&!/[[\]:]/.test(m[3]))return {term:m[3].trim(),field:'subject',explode:!!m[1],major:!!m[2]};// Ovid
 if((m=t.match(/^(.+?)\/(exp|de|mj|syn)$/i)))return {term:unquote(m[1]),field:'subject',explode:/exp/i.test(m[2]),major:/mj/i.test(m[2])};// Embase
 if((m=t.match(/^(MH|MM)\s+"?([^"]+?)(\+)?"?$/)))return {term:m[2],field:'subject',explode:!!m[3],major:m[1]==='MM'};// EBSCO
 if((m=t.match(/^(TI|AB|KW|SU|TX|PT|LA)\s+(.+)$/)))return {...text(m[2]),field:{TI:'ti',AB:'ab',KW:'kw',SU:'subject',TX:'all',PT:'pt',LA:'la'}[m[1]],explode:true,major:false};
 if((m=t.match(/^(TITLE_ABS|TITLE|ABSTRACT|KW|MESH_HEADING|MESH_DESC|PUB_TYPE|LANG):(.+)$/i)))return {...text(m[2]),field:{title_abs:'tiab',title:'ti',abstract:'ab',kw:'kw',mesh_heading:'subject',mesh_desc:'subject',pub_type:'pt',lang:'la'}[m[1].toLowerCase()],explode:true,major:false};
 if((m=t.match(/^(.+?)\[([^\]]+)\]$/))){
  const tag=m[2].toLowerCase(),near=tag.match(/^(tiab|ti|ab):~(\d+)$/);
  if(near){const words=unquote(m[1]).split(/\s+/);if(words.length>1)return {op:'NEAR',n:Number(near[2]),ordered:false,kids:words.map(w=>({term:w,field:near[1],phrase:false,explode:true,major:false}))};}
  const f=PUBMED_TAGS[tag]||'all';
  return {...text(m[1]),field:f.startsWith('subject')?'subject':f,explode:f!=='subject-noexp',major:f==='subject-major'};
 }
 if((m=t.match(/^(.+?)\.([a-z]{2}(?:,[a-z]{2})*)\.$/i)))return {...text(m[1]),field:ovidFields(m[2]),explode:true,major:false};
 if((m=t.match(/^(.+?):([a-z]{2}(?:,[a-z]{2})*)$/i))&&!/^https?$/i.test(m[1]))return {...text(m[1]),field:colonFields(m[2]),explode:true,major:false};
 return {...text(t),field,explode,major};
}
function unquote(s){s=s.trim();return /^(["']).*\1$/.test(s)?s.slice(1,-1):s;}
function text(s){
 s=s.trim();const quoted=/^(["']).*\1$/.test(s);let t=unquote(s);
 // Ovid truncation $ and $n, and wildcard #, become * and ?.
 t=t.replace(/\$\d*/g,'*').replace(/(\w)#(\w)/g,'$1?$2');
 return {term:t,phrase:quoted||/\s/.test(t)};
}
function parse(tokens){
 let i=0;
 const PREC={OR:1,AND:2,NOT:2};
 const primary=()=>{
  const t=tokens[i++];
  if(!t)throw new Error('The search strategy ends unexpectedly.');
  if(t.type==='('){const e=expr(0);const close=tokens[i++];if(!close||close.type!==')')throw new Error('A bracket in the search strategy is not closed.');const f=t.field||close.field;return f?withField(e,f):e;}
  if(t.type==='chunk')return leaf(t.text);
  throw new Error('The search strategy has an operator where a term is expected.');
 };
 const proxOf=op=>{let m;if((m=op.match(/^ADJ(\d*)$/)))return {n:Number(m[1]||1),ordered:false};if((m=op.match(/^(NEAR|W)\/(\d+)$/)))return {n:Number(m[2]),ordered:false};
  if((m=op.match(/^(NEXT|PRE)\/(\d+)$/)))return {n:Number(m[2]),ordered:true};if((m=op.match(/^N(\d+)$/)))return {n:Number(m[1]),ordered:false};if((m=op.match(/^W(\d+)$/)))return {n:Number(m[1]),ordered:true};return null;};
 const unary=()=>{let left=primary();while(tokens[i]&&isOp(tokens[i])&&proxOf(tokens[i].op)){const p=proxOf(tokens[i++].op);left={op:'NEAR',...p,kids:[left,primary()]};}return left;};
 const expr=min=>{
  let left=unary();
  while(tokens[i]&&(isOp(tokens[i])||tokens[i].type==='chunk')){
   const op=isOp(tokens[i])?tokens[i].op:'AND';// two terms side by side are combined with AND
   const prec=PREC[op];if(!prec||prec<min)break;
   if(isOp(tokens[i]))i++;
   const right=expr(prec+1);
   left=left.op===op&&op!=='NOT'?{op,kids:[...left.kids,right]}:{op,kids:[left,right]};
  }
  return left;
 };
 const tree=expr(0);
 if(i<tokens.length)throw new Error('The search strategy has an unmatched bracket.');
 return tree;
}
function withField(node,field){
 if(node.term!==undefined)return node.field?node:{...node,field};
 return {...node,kids:node.kids.map(k=>withField(k,field))};
}
// Numbered lines (#1 …, 1 …, 1. …) are combined: a line that refers to others (#1 OR #2, 1 or 2, or/1-3) takes their
// expressions. The last line is the search.
function combineLines(text){
 const rows=String(text||'').split('\n').map(r=>r.trim()).filter(Boolean);
 const numbered=rows.length>1&&rows.every(r=>/^#?\d+[.)]?\s+\S/.test(r));
 if(!numbered)return rows.join(' ');
 const lines=new Map();
 for(const r of rows){const [,n,body]=r.match(/^#?(\d+)[.)]?\s+(.*)$/);lines.set(Number(n),body.trim());}
 const resolved=new Map();
 const resolve=(n,seen=new Set())=>{
  if(resolved.has(n))return resolved.get(n);
  if(!lines.has(n)||seen.has(n))throw new Error('Search line '+n+' is referred to but not defined.');
  seen.add(n);let body=lines.get(n),m;
  if((m=body.match(/^(or|and)\/\s*([\d,\s-]+)$/i))){// Ovid or/1-3, and/1,4
   const ids=m[2].split(',').flatMap(p=>{const [a,b]=p.trim().split('-').map(Number);return b?Array.from({length:b-a+1},(_,k)=>a+k):[a];});
   body=ids.map(x=>'#'+x).join(' '+m[1].toUpperCase()+' ');
  }else if(/^[\s\d#()]+(?:\b(and|or|not)\b[\s\d#()]+)+$/i.test(body))body=body.replace(/(^|[\s(])#?(\d+)(?=[\s)]|$)/g,'$1#$2');
  const out=body.replace(/#(\d+)/g,(_,x)=>'('+resolve(Number(x),new Set(seen))+')');
  resolved.set(n,out);return out;
 };
 return resolve(Math.max(...lines.keys()));
}
function read(text){return parse(tokenize(combineLines(text)));}

// ---------------------------------------------------------------- writing
const dq=s=>'"'+String(s).replace(/"/g,'')+'"';
const sq=s=>"'"+String(s).replace(/'/g,"\\'")+"'";
const leaves=n=>n.term!==undefined?[n]:n.kids.flatMap(leaves);
const DEFAULT_FIELD={pubmed:'all',europepmc:'all',embase:'all',scopus:'tw',wos:'tw',cochrane:'tw',ebsco:'all',ovid:'all',rows:'all'};
const GROUP_FIELD={scopus:{tw:'TITLE-ABS-KEY',tiab:'TITLE-ABS',ti:'TITLE',ab:'ABS',kw:'KEY',all:'ALL',subject:'INDEXTERMS'},wos:{tw:'TS=',tiab:'TS=',ti:'TI=',ab:'AB=',kw:'AK=',all:'ALL=',la:'LA='}};
function syntaxOf(id){return ['cinahl','psycinfo'].includes(id)?'ebsco':['cnki','wanfang','vip','sinomed'].includes(id)?'rows':id;}
function write(tree,id,from=''){
 const sx=syntaxOf(id),notes=new Set();
 // Headings read from Emtree or EBSCO strategies are not MeSH terms.
 if(['embase','ebsco'].includes(syntaxOf(from))&&['pubmed','ovid','cochrane','europepmc'].includes(sx)&&JSON.stringify(tree).includes('"field":"subject"'))notes.add('Subject headings came from a '+(syntaxOf(from)==='embase'?'Emtree':'EBSCO')+' strategy and were written as MeSH; check each in the MeSH browser.');
 const word=(t,quote=true)=>t.phrase&&quote?dq(t.term):t.term;
 const term=(t)=>{
  const f=t.field||DEFAULT_FIELD[sx];
  if(f==='subject'){
   if(sx==='pubmed')return dq(t.term)+(t.major?'[majr]':t.explode?'[mh]':'[mh:noexp]');
   if(sx==='ovid')return (t.explode?'exp ':'')+(t.major?'*':'')+t.term+'/';
   if(sx==='embase'){notes.add('Subject headings were written as Emtree terms ('+"'"+'term'+"'"+'/exp); MeSH and Emtree differ, so check each in the Emtree browser.');return sq(t.term)+(t.major?'/mj':t.explode?'/exp':'/de');}
   if(sx==='cochrane')return '[mh '+(t.explode?'':'^')+dq(t.term)+']';
   if(sx==='europepmc')return 'MESH_HEADING:'+dq(t.term);
   if(sx==='ebsco'){notes.add('Subject headings were written as EBSCO headings (MH); CINAHL and APA headings differ from MeSH, so check each in the database thesaurus.');return '(MH '+dq(t.term+(t.explode?'+':''))+')';}
   if(sx==='scopus')return 'INDEXTERMS('+dq(t.term)+')';
   notes.add('This database has no MeSH field; subject headings are searched as topic words.');
   if(sx==='wos')return 'TS='+dq(t.term);
   return dq(t.term);
  }
  if(f==='pt'){
   if(sx==='pubmed')return dq(t.term)+'[pt]';if(sx==='ovid')return word(t,false)+'.pt.';if(sx==='embase')return sq(t.term)+':it';
   if(sx==='europepmc')return 'PUB_TYPE:'+dq(t.term);if(sx==='cochrane')return dq(t.term)+':pt';if(sx==='ebsco')return 'PT '+dq(t.term);
   notes.add('Publication types are searched as words in this database.');return sx==='wos'?'TS='+dq(t.term):sx==='scopus'?'TITLE-ABS-KEY('+dq(t.term)+')':dq(t.term);
  }
  if(f==='la'){
   if(sx==='pubmed')return t.term+'[la]';if(sx==='ovid')return t.term+'.lg.';if(sx==='embase')return t.term+':la';if(sx==='europepmc')return 'LANG:'+dq(t.term.slice(0,3).toLowerCase());if(sx==='wos')return 'LA='+t.term;if(sx==='ebsco')return 'LA '+t.term;
   notes.add('Apply language limits in the database interface.');return dq(t.term);
  }
  if(sx==='pubmed')return word(t)+({tiab:'[tiab]',tw:'[tw]',ti:'[ti]',ab:'[ab]',kw:'[ot]',all:''}[f]??'');
  if(sx==='ovid')return word(t,false)+({tiab:'.ti,ab.',tw:'.ti,ab,kf.',ti:'.ti.',ab:'.ab.',kw:'.kf.',all:'.mp.'}[f]??'');
  if(sx==='embase')return (t.phrase?sq(t.term):t.term)+({tiab:':ti,ab',tw:':ti,ab,kw',ti:':ti',ab:':ab',kw:':kw',all:''}[f]??'');
  if(sx==='cochrane')return word(t)+({tiab:':ti,ab',tw:':ti,ab,kw',ti:':ti',ab:':ab',kw:':kw',all:''}[f]??'');
  if(sx==='europepmc')return ({tiab:'TITLE_ABS:',tw:'TITLE_ABS:',ti:'TITLE:',ab:'ABSTRACT:',kw:'KW:',all:''}[f]??'')+word(t);
  if(sx==='ebsco')return f==='tiab'||f==='tw'?'(TI '+word(t)+' OR AB '+word(t)+')':({ti:'TI ',ab:'AB ',kw:'KW ',all:''}[f]??'')+word(t);
  if(sx==='scopus')return GROUP_FIELD.scopus[f]+'('+word(t)+')';
  if(sx==='wos')return (GROUP_FIELD.wos[f]||'TS=')+word(t);
  return word(t);
 };
 const opWord=op=>sx==='ovid'?op.toLowerCase():op;
 const near=(node)=>{
  const [a,b]=node.kids,n=node.n;
  if(sx==='pubmed'){
   if(a.term!==undefined&&b.term!==undefined&&!a.phrase&&!b.phrase&&!/[*?]/.test(a.term+b.term)&&['tiab','ti','ab'].includes(a.field||'tiab')){notes.add('Proximity is written as PubMed [tiab:~N].');return dq(a.term+' '+b.term)+'['+(a.field||'tiab')+':~'+n+']';}
   notes.add('PubMed proximity takes two words without truncation; other proximity groups were combined with AND.');return '('+w(a)+' AND '+w(b)+')';
  }
  if(sx==='europepmc'){notes.add('Europe PMC has no proximity operator here; proximity groups were combined with AND.');return '('+w(a)+' AND '+w(b)+')';}
  if(sx==='rows'){notes.add('Proximity groups were combined with AND.');return '('+w(a)+' AND '+w(b)+')';}
  const op=sx==='ovid'?'adj'+n:sx==='embase'?(node.ordered?'NEXT/':'NEAR/')+n:sx==='scopus'?(node.ordered?'PRE/':'W/')+n:sx==='ebsco'?(node.ordered?'W':'N')+n:'NEAR/'+n;
  // Databases that put the field on the group: (a NEAR/3 b):ti,ab, TITLE-ABS(a W/3 b), TS=(a NEAR/3 b).
  const f=a.field||b.field||DEFAULT_FIELD[sx];
  const inner=[a,b].map(k=>k.term!==undefined?(k.phrase?dq(k.term):k.term):w(k)).join(' '+op+' ');
  if(sx==='ovid')return '('+inner.replace(/\*/g,'$')+')'+({tiab:'.ti,ab.',tw:'.ti,ab,kf.',ti:'.ti.',ab:'.ab.',kw:'.kf.'}[f]||'.mp.');
  if(sx==='embase')return '('+inner+')'+({tiab:':ti,ab',tw:':ti,ab,kw',ti:':ti',ab:':ab',kw:':kw'}[f]||'');
  if(sx==='cochrane')return '('+inner+')'+({tiab:':ti,ab',tw:':ti,ab,kw',ti:':ti',ab:':ab',kw:':kw'}[f]||'');
  if(sx==='scopus')return (GROUP_FIELD.scopus[f]||'TITLE-ABS-KEY')+'('+inner+')';
  if(sx==='wos')return (GROUP_FIELD.wos[f]||'TS=')+'('+inner+')';
  if(sx==='ebsco')return f==='tiab'||f==='tw'?'(TI ('+inner+') OR AB ('+inner+'))':'('+inner+')';
  return '('+inner+')';
 };
 const w=(node)=>{
  if(node.term!==undefined){const s=term(node);return sx==='ovid'?s.replace(/\*/g,'$'):s;}
  if(node.op==='NEAR')return near(node);
  // Scopus and Web of Science: a group whose terms share one field is written once: TITLE-ABS-KEY(a OR b).
  if((sx==='scopus'||sx==='wos')&&node.op!=='NOT'){
   const ls=leaves(node),f=ls[0].field||DEFAULT_FIELD[sx];
   if(ls.every(l=>(l.field||DEFAULT_FIELD[sx])===f)&&GROUP_FIELD[sx][f]&&!JSON.stringify(node).includes('"op":"NEAR"')){
    const inner=x=>x.term!==undefined?(x.phrase?dq(x.term):x.term):'('+x.kids.map(inner).join(' '+x.op+' ')+')';
    return GROUP_FIELD[sx][f]+'('+node.kids.map(inner).join(' '+node.op+' ')+')';
   }
  }
  const op=node.op==='NOT'&&sx==='scopus'?'AND NOT':opWord(node.op);
  return '('+node.kids.map(w).join(' '+op+' ')+')';
 };
 let out=w(tree);
 if(out.startsWith('(')&&out.endsWith(')')&&tree.op&&tree.op!=='NEAR')out=out.slice(1,-1);
 if(sx==='rows')notes.add('Draft for the advanced-search form: enter each group in its own row and choose title/abstract/keyword fields there.');
 return {text:out,notes:[...notes]};
}
function translate(text,to,from=''){return write(read(text),to,from);}
return {read,write,translate,combineLines,syntaxOf};
});
