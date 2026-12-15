/* Eligibility criteria on the project server (Firestore projects/{pid}/eligibility/current), so the same
 * criteria, author decisions and structured record appear on any device signed in to the project.
 * The browser copy stays the working copy; this module saves it after each change and, on opening,
 * takes the server copy when it is newer than this browser's last change. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPEligibilityCloud=api;})(typeof window==='object'?window:globalThis,function(root){
'use strict';
const MAX_BYTES=1000000,DELAY=2000;
const metaKey=projectId=>'aimstep-eligibility-cloud:'+projectId;
function hash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return text.length+':'+(h>>>0).toString(16);}
function host(){
 let owner=root;
 try{while(owner.parent&&owner.parent!==owner&&owner.parent.location.origin===root.location.origin)owner=owner.parent;}catch(_){}
 return owner;
}
// The signed-in Firestore connection of the project page, or null (signed out, offline page, tests).
async function connection(options){
 if(options?.connection)return options.connection;
 const auth=host().AIMSTEP?.auth,user=auth?.user?.();
 if(!auth||!user?.uid)return null;
 const {fs,db}=await auth.ready();
 return {fs,db,uid:user.uid};
}
function readMeta(storage,projectId){try{return JSON.parse(storage.getItem(metaKey(projectId))||'null')||{};}catch{return {};}}
function writeMeta(storage,projectId,meta){try{storage.setItem(metaKey(projectId),JSON.stringify(meta));}catch(_){}}
function localCopy(storage,projectId){
 const legacy=storage.getItem('aimstep-eligibility:'+projectId)||'null',record=storage.getItem('aimstep-eligibility-v3:'+projectId)||'null';
 return {legacy,record,hash:hash(legacy+'\u0000'+record)};
}
const bytes=text=>new TextEncoder().encode(text).length;
async function save(projectId,{storage=root.localStorage,...options}={}){
 const conn=await connection(options);
 if(!conn)return {saved:false,reason:'signed_out'};
 const copy=localCopy(storage,projectId);
 if(bytes(copy.legacy)+bytes(copy.record)>MAX_BYTES)return {saved:false,reason:'too_large'};
 const {fs,db,uid}=conn,ref=fs.doc(db,'projects',projectId,'eligibility','current');
 let epoch=null;try{epoch=JSON.parse(copy.legacy)?.criteria_epoch??null;}catch(_){}
 let revision=0;try{revision=JSON.parse(copy.record)?.revision??0;}catch(_){}
 const fields={legacy:copy.legacy,record:copy.record,hash:copy.hash,revision:Number.isSafeInteger(revision)?revision:0,criteria_epoch:epoch,
  updated_at:fs.serverTimestamp(),updated_by:uid};
 try{await fs.updateDoc(ref,fields);}
 catch(error){
  if(error?.code!=='not-found')throw error;
  await fs.setDoc(ref,{...fields,created_at:fs.serverTimestamp(),created_by:uid});
 }
 writeMeta(storage,projectId,{...readMeta(storage,projectId),syncedHash:copy.hash,syncedAt:Date.now()});
 return {saved:true};
}
async function load(projectId,options={}){
 const conn=await connection(options);
 if(!conn)return null;
 const snap=await conn.fs.getDoc(conn.fs.doc(conn.db,'projects',projectId,'eligibility','current'));
 if(!snap.exists())return null;
 const data=snap.data();
 return {legacy:data.legacy,record:data.record,hash:data.hash,updatedAt:data.updated_at?.toMillis?.()??0};
}
// Record that this browser changed the criteria, then save them after a short pause.
const timers=new Map();
function changed(projectId,{storage=root.localStorage,onResult,...options}={}){
 const meta=readMeta(storage,projectId);
 if(localCopy(storage,projectId).hash===meta.syncedHash)return;
 writeMeta(storage,projectId,{...meta,modifiedAt:Date.now()});
 clearTimeout(timers.get(projectId));
 timers.set(projectId,setTimeout(()=>{
  timers.delete(projectId);
  save(projectId,{storage,...options}).then(result=>onResult?.(result),error=>onResult?.({saved:false,reason:'error',error}));
 },options.delay??DELAY));
}
// On opening: decide between this browser's copy and the server copy. Returns 'adopted' when the server
// copy replaced the browser copy (the page then reloads its state), otherwise 'kept' or 'none'.
async function sync(projectId,{storage=root.localStorage,...options}={}){
 const cloud=await load(projectId,options);
 const local=localCopy(storage,projectId),meta=readMeta(storage,projectId);
 if(!cloud){
  if(local.legacy!=='null')await save(projectId,{storage,...options});
  return 'none';
 }
 if(cloud.hash===local.hash){writeMeta(storage,projectId,{...meta,syncedHash:cloud.hash});return 'kept';}
 const localChangedSinceSync=local.legacy!=='null'&&meta.syncedHash!==local.hash&&(meta.modifiedAt??0)>cloud.updatedAt;
 if(localChangedSinceSync){await save(projectId,{storage,...options});return 'kept';}
 // The server copy is newer: take it, including its criteria epoch so later saves are accepted.
 storage.setItem('aimstep-eligibility:'+projectId,cloud.legacy);
 if(cloud.record&&cloud.record!=='null')storage.setItem('aimstep-eligibility-v3:'+projectId,cloud.record);
 else storage.removeItem('aimstep-eligibility-v3:'+projectId);
 let epoch=null;try{epoch=JSON.parse(cloud.legacy)?.criteria_epoch??null;}catch(_){}
 if(epoch)storage.setItem('aimstep-eligibility-epoch:'+projectId,epoch);
 storage.removeItem('aimstep-eligibility-summary:'+projectId);
 writeMeta(storage,projectId,{...meta,syncedHash:cloud.hash,syncedAt:Date.now(),modifiedAt:cloud.updatedAt});
 return 'adopted';
}
return {save,load,changed,sync,MAX_BYTES};
});
