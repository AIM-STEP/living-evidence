'use strict';
// Search strategy: rule-based translation of an author's own strategy between database syntaxes. Synthetic.
const assert=require('node:assert/strict');
const T=require('../../app/search/translate.js');

const ovid=`1 exp Arthritis, Psoriatic/
2 (psoria$ adj3 arthrit$).ti,ab.
3 or/1-2
4 (secukinumab or ixekizumab).ti,ab,kf.
5 3 and 4`;
// Numbered lines are combined into one expression; Ovid truncation $ becomes *.
assert.equal(T.translate(ovid,'pubmed','ovid').text,'("Arthritis, Psoriatic"[mh] OR (psoria*[tiab] AND arthrit*[tiab])) AND (secukinumab[tw] OR ixekizumab[tw])');
assert.equal(T.translate(ovid,'embase','ovid').text,"('Arthritis, Psoriatic'/exp OR (psoria* NEAR/3 arthrit*):ti,ab) AND (secukinumab:ti,ab,kw OR ixekizumab:ti,ab,kw)");
assert.equal(T.translate(ovid,'scopus','ovid').text,'(INDEXTERMS("Arthritis, Psoriatic") OR TITLE-ABS(psoria* W/3 arthrit*)) AND TITLE-ABS-KEY(secukinumab OR ixekizumab)');
assert.equal(T.translate(ovid,'wos','ovid').text,'(TS="Arthritis, Psoriatic" OR TS=(psoria* NEAR/3 arthrit*)) AND TS=(secukinumab OR ixekizumab)');
assert.equal(T.translate(ovid,'cochrane','ovid').text,'([mh "Arthritis, Psoriatic"] OR (psoria* NEAR/3 arthrit*):ti,ab) AND (secukinumab:ti,ab,kw OR ixekizumab:ti,ab,kw)');
assert.match(T.translate(ovid,'cinahl','ovid').text,/^\(\(MH "Arthritis, Psoriatic\+"\) OR \(TI \(psoria\* N3 arthrit\*\) OR AB \(psoria\* N3 arthrit\*\)\)\)/);

const pubmed=`#1 "Arthritis, Psoriatic"[Mesh] OR "psoriatic arthritis"[tiab] OR psoria*[tiab]
#2 secukinumab[tiab] OR "Interleukin-17"[mh:noexp]
#3 randomized controlled trial[pt]
#4 #1 AND #2 AND #3`;
assert.equal(T.translate(pubmed,'ovid','pubmed').text,'(exp Arthritis, Psoriatic/ or psoriatic arthritis.ti,ab. or psoria$.ti,ab.) and (secukinumab.ti,ab. or Interleukin-17/) and randomized controlled trial.pt.');
assert.equal(T.translate(pubmed,'europepmc','pubmed').text,'(MESH_HEADING:"Arthritis, Psoriatic" OR TITLE_ABS:"psoriatic arthritis" OR TITLE_ABS:psoria*) AND (TITLE_ABS:secukinumab OR MESH_HEADING:"Interleukin-17") AND PUB_TYPE:"randomized controlled trial"');
assert.equal(T.translate(pubmed,'cochrane','pubmed').text,'([mh "Arthritis, Psoriatic"] OR "psoriatic arthritis":ti,ab OR psoria*:ti,ab) AND (secukinumab:ti,ab OR [mh ^"Interleukin-17"]) AND "randomized controlled trial":pt');
// PubMed proximity takes two words without truncation; otherwise the words are combined with AND.
assert.equal(T.translate('(pain NEAR/3 relief):ti,ab','pubmed','embase').text,'"pain relief"[tiab:~3]');
assert.match(T.translate('(pain NEAR/3 relief):ti,ab','europepmc','embase').notes.join(' '),/no proximity/);
// Embase headings written as MeSH carry a note to check them.
assert.match(T.translate("'psoriatic arthritis'/exp",'pubmed','embase').notes.join(' '),/Emtree strategy and were written as MeSH/);
// Scopus and Web of Science field groups, and NOT.
assert.equal(T.translate('TITLE-ABS-KEY(a OR b) AND NOT TITLE-ABS-KEY(c)','pubmed','scopus').text,'(a[tw] OR b[tw]) NOT c[tw]');
assert.equal(T.translate('TS=(a OR b) NOT TS=(c)','scopus','wos').text,'TITLE-ABS-KEY(a OR b) AND NOT TITLE-ABS-KEY(c)');
// Brackets that do not close, and references to undefined lines, are reported.
assert.throws(()=>T.read('(a OR b'),/bracket/);
assert.throws(()=>T.read('#1 a\n#2 #1 AND #3'),/not defined/);
console.log('PASS search translate: numbered lines, fields, headings, proximity, truncation and NOT between PubMed, Ovid, Embase, Europe PMC, Scopus, Web of Science, Cochrane and EBSCO');
