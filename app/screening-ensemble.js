(function(root){
  'use strict';
  const decisions=['yes','no','maybe'],roles=['gpt','deepseek','jev'];
  const version='title-abstract-ensemble-v1';
  const counts=()=>({tp:0,fn:0,fp:0,tn:0});
  const keep=decision=>decision!=='no';
  const ratio=(a,b)=>b?a/b:null;
  const row=(actual,prediction)=>actual?(prediction?'tp':'fn'):(prediction?'fp':'tn');

  function assess(raw,record,criteria){
    const invalid=roles.filter(role=>raw[role]?.invalid||!decisions.includes(raw[role]?.decision));
    const votes=Object.fromEntries(roles.map(role=>[role,invalid.includes(role)?'maybe':raw[role].decision]));
    const known=new Set(criteria.map(c=>c.dimension));
    const evidence=(raw.jev?.criteria||[]).filter(item=>known.has(item.dimension)).map(item=>({
      ...item, verified:typeof item.quote==='string'&&!!item.quote.trim()&&record.abstract.includes(item.quote)
    }));
    const badQuote=evidence.some(item=>(item.quote||['direct_met','direct_no'].includes(item.type))&&!item.verified);
    const confidence=badQuote?'low':evidence.some(item=>item.type==='direct_no'&&item.verified)?'high':
      evidence.some(item=>item.type==='inferred_no')?'medium':'low';
    const allExclude=votes.gpt==='no'&&votes.deepseek==='no'&&votes.jev==='no';
    const checks=raw.jev?.checks;
    let route='human';
    if(!invalid.length){
      if(allExclude&&raw.jev.independent==='no'&&confidence==='high'&&checks?.gpt==='supported'&&checks?.deepseek==='supported')route='exclude';
      else if(votes.jev==='yes'&&(votes.gpt!=='no'||votes.deepseek!=='no'))route='include';
      else if(votes.jev==='maybe'&&votes.gpt!=='no'&&votes.deepseek!=='no'&&(votes.gpt==='yes'||votes.deepseek==='yes'))route='include';
    }
    return {votes,route,confidence,evidence,badQuote,invalid,raw};
  }

  function shuffle(values,seed){
    let state=seed>>>0;
    const next=()=>{
      state=(state+0x6D2B79F5)>>>0;
      let t=Math.imul(state^(state>>>15),1|state);
      t^=t+Math.imul(t^(t>>>7),61|t);
      return (t^(t>>>14))>>>0;
    };
    const result=values.slice();
    for(let i=result.length-1;i>0;i--){
      const size=i+1,limit=Math.floor(0x100000000/size)*size;
      let random=next();while(random>=limit)random=next();
      const j=random%size;
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result;
  }

  function logBinomialUpper(successes,n,p){
    if(successes===0||p===1)return 0;
    if(p===0)return -Infinity;
    let term=n*Math.log(p),sum=-Infinity;
    for(let failures=0;failures<=n-successes;failures++){
      const max=Math.max(sum,term);
      sum=max+Math.log1p(Math.exp(Math.min(sum,term)-max));
      term+=Math.log(n-failures)-Math.log(failures+1)+Math.log1p(-p)-Math.log(p);
    }
    return sum;
  }
  function exactLower(successes,n,alpha=.05){
    if(!n)return null;
    if(!successes)return 0;
    if(successes===n)return Math.pow(alpha,1/n);
    let lo=0,hi=1;
    for(let i=0;i<40;i++){
      const p=(lo+hi)/2;
      if(logBinomialUpper(successes,n,p)<Math.log(alpha))lo=p;
      else hi=p;
    }
    return (lo+hi)/2;
  }
  // Finite-population versions. The pilot result applies only to this library, which holds about E
  // eligible records; misses in a random test set then follow a hypergeometric distribution.
  function logChoose(a,b){
    let sum=0;
    for(let i=0;i<b;i++)sum+=Math.log(a-i)-Math.log(i+1);
    return sum;
  }
  // P(X <= misses) when n eligible records are drawn from E, of which D would be missed.
  function hyperLowerTail(misses,n,E,D){
    const lowest=Math.max(0,n-(E-D)),highest=Math.min(n,D);
    if(misses<lowest)return 0;
    let pmf=Math.exp(logChoose(D,lowest)+logChoose(E-D,n-lowest)-logChoose(E,n)),sum=0;
    for(let k=lowest;k<=Math.min(misses,highest);k++){
      sum+=pmf;
      pmf*=(D-k)*(n-k)/((k+1)*(E-D-n+k+1));
    }
    return Math.min(1,sum);
  }
  // One-sided lower confidence bound for sensitivity across the E eligible records in the library.
  function finiteLower(successes,n,E,alpha=.05){
    if(!n)return null;
    if(!Number.isFinite(E))return exactLower(successes,n,alpha);
    E=Math.max(E,n);
    const misses=n-successes;
    let lo=misses,hi=E-successes;
    while(lo<hi){
      const D=Math.ceil((lo+hi)/2);
      if(hyperLowerTail(misses,n,E,D)>alpha)lo=D;
      else hi=D-1;
    }
    return 1-lo/E;
  }
  // Fewest eligible test records that, with `misses` allowed, show sensitivity >= se0 in a library
  // holding E eligible records. Without a finite E this is the binomial size (59 for no misses).
  function finiteEligibleTarget(E,misses=0,se0=.95,alpha=.05){
    const finite=Number.isFinite(E)&&E>0;
    for(let n=misses+1;n<=(finite?E:100000);n++){
      if((finite?finiteLower(n-misses,n,E,alpha):exactLower(n-misses,n,alpha))>=se0)return n;
    }
    return finite?E:null;
  }
  function plannedTestSize(eligibleTarget,prevalencePercent){
    if(!Number.isSafeInteger(eligibleTarget)||eligibleTarget<1||!(prevalencePercent>=.01&&prevalencePercent<=100))return null;
    return Math.ceil(eligibleTarget*10000/Math.round(prevalencePercent*100));
  }
  function recallAudit(N,R){
    const minimum=Math.floor(R/19)+1;
    let p=minimum>N?0:1,required=0;
    while(p>.05){
      p*=1-minimum/(N-required);
      required++;
    }
    return {N,R,target:.95,minimum,required,manual:required>N/2};
  }
  function auditProbability(N,minimum,n){
    if(minimum>N-n)return 0;
    let p=1;
    for(let i=0;i<n;i++)p*=1-minimum/(N-i);
    return p;
  }
  function mcc({tp,tn,fp,fn},weight=1){
    fn*=weight;
    return ratio(tp*tn-fp*fn,Math.sqrt((tp+fp)*(tp+fn)*(tn+fp)*(tn+fn)));
  }
  function basic(ids,test){
    const confusion=counts(),routes={include:0,human:0,exclude:0};
    for(const id of ids){
      const result=test.results[id],actual=keep(test.gold[id]);
      confusion[row(actual,result.route!=='exclude')]++;
      routes[result.route]++;
    }
    const {tp,fn,fp,tn}=confusion;
    return {confusion,routes,sensitivity:ratio(tp,tp+fn),loss:ratio(fn,tp+fn),specificity:ratio(tn,tn+fp),
      accuracy:ratio(tp+tn,ids.length),mcc:mcc(confusion),weightedMcc:mcc(confusion,10),
      humanShare:ratio(routes.human,ids.length),directIncludeShare:ratio(routes.include,ids.length),
      workloadSaved:ids.length?1-routes.human/(2*ids.length):null};
  }
  function report(test,records){
    const ids=test.ids.filter(id=>test.gold[id]&&test.results[id]),metrics=basic(ids,test);
    const {tp,fn}=metrics.confusion,n=tp+fn;
    const models=Object.fromEntries(roles.map(role=>[role,{confusion:counts(),invalid:0,threeWay:Object.fromEntries(
      decisions.map(actual=>[actual,Object.fromEntries(decisions.map(predicted=>[predicted,0]))]))}]));
    const cells=Object.fromEntries(decisions.flatMap(a=>decisions.flatMap(b=>decisions.map(c=>[[a,b,c].join('/'),{total:0,eligible:0}]))));
    const confidence=Object.fromEntries(['high','medium','low'].map(level=>[level,{total:0,eligible:0}]));
    const missed=[],overcalled=[],years={},disagreements=[];
    let failedQuotes=0,quoteAssessments=0,invalidRecords=0;
    for(const id of ids){
      const result=test.results[id],actual=keep(test.gold[id]),votes=result.votes;
      const combo=roles.map(role=>votes[role]).join('/');
      const year=records.get(id)?.year||'Unknown';
      years[year]=(years[year]||0)+1;
      cells[combo].total++;
      if(actual)cells[combo].eligible++;
      for(const role of roles){
        models[role].confusion[row(actual,keep(votes[role]))]++;
        models[role].threeWay[test.gold[id]][votes[role]]++;
        if(result.invalid.includes(role))models[role].invalid++;
      }
      if(result.invalid.length)invalidRecords++;
      if(result.evidence.some(item=>item.quote||item.type.startsWith('direct_')))quoteAssessments++;
      if(result.badQuote)failedQuotes++;
      if(votes.gpt==='no'&&votes.deepseek==='no'){
        confidence[result.confidence].total++;
        if(actual)confidence[result.confidence].eligible++;
      }
      if(actual&&result.route==='exclude')missed.push({id,title:records.get(id)?.title,combo,modelsExcluding:roles.filter(role=>votes[role]==='no')});
      // Human-excluded records the models did not exclude: each one adds full-text workload.
      if(!actual&&result.route!=='exclude')overcalled.push({id,title:records.get(id)?.title,combo,route:result.route});
      if(test.replay[id]&&(test.replay[id].route!==result.route||roles.some(role=>test.replay[id].votes[role]!==votes[role])))disagreements.push(id);
    }
    for(const model of Object.values(models)){
      model.invalidShare=ratio(model.invalid,ids.length);
      model.mcc=mcc(model.confusion);
      model.weightedMcc=mcc(model.confusion,10);
    }
    const ranges={};
    if(ids.length>1){
      for(let i=0;i<200;i++){
        const subset=shuffle(ids,(test.seed+i+1)>>>0).slice(0,Math.max(1,Math.floor(ids.length*.8)));
        for(const [key,value] of Object.entries(basic(subset,test))){
          if(typeof value!=='number')continue;
          const range=ranges[key]??=[value,value];range[0]=Math.min(range[0],value);range[1]=Math.max(range[1],value);
        }
      }
    }
    const postCutoff={};
    for(const [role,cutoff] of Object.entries(test.cutoffs||{})){
      if(cutoff)postCutoff[role]=basic(ids.filter(id=>Number(records.get(id)?.year)>cutoff),test);
    }
    // With a recorded library size, judge sensitivity across the library's estimated eligible records.
    const libraryEligible=test.libraryTotal&&ids.length?Math.max(n,Math.round(n*test.libraryTotal/ids.length)):null;
    const lower=libraryEligible?finiteLower(tp,n,libraryEligible):exactLower(tp,n),ci=n?[exactLower(tp,n,.025),1-exactLower(fn,n,.025)]:null;
    return {...metrics,lower,libraryEligible,ci,lossCI:ci?[1-ci[1],1-ci[0]]:null,eligible:n,missed,overcalled,models,cells,confidence,years,postCutoff,ranges,
      failedQuotes,quoteFailureShare:ratio(failedQuotes,quoteAssessments),invalidRecords,invalidShare:ratio(invalidRecords,ids.length),
      replay:{n:Object.keys(test.replay).length,planned:Math.ceil(test.ids.length*.1),disagreements},
      passed:ids.length===test.ids.length&&lower!==null&&lower>=.95};
  }

  const api={version,roles,decisions,assess,shuffle,exactLower,finiteLower,finiteEligibleTarget,plannedTestSize,recallAudit,auditProbability,report};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.AimstepScreeningEnsemble=api;
})(globalThis);
