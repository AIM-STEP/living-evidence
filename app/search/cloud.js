/* Search strategy on the project server (Firestore projects/{pid}/search/current): the page's saved draft
 * (criteria snapshot, search words with their checks, strategies, limits and author decisions), so the same search appears on any
 * device signed in to the project. Retrieved records stay in this browser (IndexedDB), where Screening reads them;
 * they can run to tens of thousands and exceed a Firestore document. Saved after each change; on opening, the
 * server copy is taken when it is newer than this browser's last change. */
(function(root,factory){const api=factory(root);if(typeof module==='object'&&module.exports)module.exports=api;else root.AIMSTEPSearchCloud=api;})(typeof window==='object'?window:globalThis,function(root){
'use strict';
const MAX_BYTES=900000,DELAY=2000;
const stateKey=projectId=>'aimstep-search-strategy:'+projectId,metaKey=projectId=>'aimstep-search-cloud:'+projectId;
function hash(text){let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return text.length+':'+(h>>>0).toString(16);}
function host(){let owner=root;try{while(owner.parent&&owner.parent!==owner&&owner.parent.location.origin===root.location.origin)owner=owner.parent;}catch(_){}return owner;}
async function connection(options){
 if(options?.connection)return options.connection;
 const auth=host().AIMSTEP?.auth,user=auth?.user?.();
 if(!auth||!user?.uid)return null;
 const {fs,db}=await auth.ready();
 return {fs,db,uid:user.uid};
}
const readMeta=(storage,id)=>{try{return JSON.parse(storage.getItem(metaKey(id))||'null')||{};}catch{return {};}};
const writeMeta=(storage,id,meta)=>{try{storage.setItem(metaKey(id),JSON.stringify(meta));}catch(_){}};
const bytes=text=>new TextEncoder().encode(text).length;
async function save(projectId,{storage=root.localStorage,...options}={}){
 const conn=await connection(options);
 if(!conn)return {saved:false,reason:'signed_out'};
 const record=storage.getItem(stateKey(projectId))||'null';
 if(bytes(record)>MAX_BYTES)return {saved:false,reason:'too_large'};
 let revision=0;try{revision=JSON.parse(record)?.revision??0;}catch(_){}
 const {fs,db,uid}=conn,ref=fs.doc(db,'projects',projectId,'search','current');
 const fields={record,hash:hash(record),revision:Number.isSafeInteger(revision)?revision:0,updated_at:fs.serverTimestamp(),updated_by:uid};
 try{await fs.updateDoc(ref,fields);}
 catch(error){if(error?.code!=='not-found')throw error;await fs.setDoc(ref,{...fields,created_at:fs.serverTimestamp(),created_by:uid});}
 writeMeta(storage,projectId,{...readMeta(storage,projectId),syncedHash:fields.hash,syncedAt:Date.now()});
 return {saved:true};
}
async function load(projectId,options={}){
 const conn=await connection(options);if(!conn)return null;
 const snap=await conn.fs.getDoc(conn.fs.doc(conn.db,'projects',projectId,'search','current'));
 if(!snap.exists())return null;
 const data=snap.data();
 return {record:data.record,hash:data.hash,updatedAt:data.updated_at?.toMillis?.()??0};
}
const timers=new Map();
function changed(projectId,{storage=root.localStorage,onResult,...options}={}){
 const meta=readMeta(storage,projectId),record=storage.getItem(stateKey(projectId))||'null';
 if(hash(record)===meta.syncedHash)return;
 writeMeta(storage,projectId,{...meta,modifiedAt:Date.now()});
 clearTimeout(timers.get(projectId));
 timers.set(projectId,setTimeout(()=>{timers.delete(projectId);save(projectId,{storage,...options}).then(r=>onResult?.(r),error=>onResult?.({saved:false,reason:'error',error}));},options.delay??DELAY));
}
// On opening: 'adopted' when the server copy replaced this browser's copy, otherwise 'kept' or 'none'.
async function sync(projectId,{storage=root.localStorage,...options}={}){
 const cloud=await load(projectId,options);
 const local=storage.getItem(stateKey(projectId))||'null',meta=readMeta(storage,projectId);
 if(!cloud){if(local!=='null')await save(projectId,{storage,...options});return 'none';}
 if(cloud.hash===hash(local)){writeMeta(storage,projectId,{...meta,syncedHash:cloud.hash});return 'kept';}
 if(local!=='null'&&meta.syncedHash!==hash(local)&&(meta.modifiedAt??0)>cloud.updatedAt){await save(projectId,{storage,...options});return 'kept';}
 storage.setItem(stateKey(projectId),cloud.record);
 writeMeta(storage,projectId,{...meta,syncedHash:cloud.hash,syncedAt:Date.now(),modifiedAt:cloud.updatedAt});
 return 'adopted';
}
return {save,load,changed,sync,stateKey,MAX_BYTES};
});
