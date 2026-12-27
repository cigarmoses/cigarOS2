// Owner-bound offline grant. This store is separate from the public CSV store.
// Never send a refresh credential to a browser, logs, or a public endpoint.
import {createHash} from 'node:crypto';
import {seal,unseal,tokenScopeIsNarrow} from './google-hub-oauth.mjs';

export const connectionStoreName='cigaros-private-google-hub-v1';
const purpose='owner-offline-connection';
const keyOf=owner=>createHash('sha256').update(owner.id).digest('hex');
const emailOf=owner=>String(owner.email||'').toLowerCase();
const usable=s=>typeof s==='string'&&s.length>0&&s.length<=2048;

export async function saveHubConnection(store,config,owner,workbook,subject,refresh,now=Date.now()){
 if(!usable(workbook)||!usable(subject)||!usable(refresh)||!emailOf(owner))return false;
 const record=seal({owner:owner.id,email:emailOf(owner),workbook,subject,refresh,exp:now+180*86400000},config,purpose);
 await store.set(keyOf(owner),record);
 return (await store.get(keyOf(owner),{type:'text'}))===record;
}

export async function getHubAccess(store,config,owner,workbook,{request=fetch,now=Date.now()}={}){
 return refreshHubAccess(store,config,owner.id,workbook,emailOf(owner),{request,now});
}

// Scheduled jobs are bound to the configured owner and exact approved workbook.
// The encrypted record was created only after Google confirmed the owner identity.
// No request parameter or browser session is accepted by this path.
export async function getScheduledHubAccess(store,config,ownerId,workbook,{request=fetch,now=Date.now()}={}){
 if(!usable(ownerId)||!usable(workbook))return null;
 return refreshHubAccess(store,config,ownerId,workbook,null,{request,now});
}
async function refreshHubAccess(store,config,ownerId,workbook,requiredEmail,{request,now}){
 const credential=unseal(await store.get(keyOf({id:ownerId}),{type:'text'}),config,purpose,now);
 if(!credential||credential.owner!==ownerId||!usable(credential.email)||(requiredEmail!==null&&credential.email!==requiredEmail)||credential.workbook!==workbook||!usable(credential.subject)||!usable(credential.refresh))return null;
 const response=await request('https://oauth2.googleapis.com/token',{
  method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},signal:AbortSignal.timeout(10000),
  body:new URLSearchParams({client_id:config.id,client_secret:config.secret,refresh_token:credential.refresh,grant_type:'refresh_token'})
 });
 if(!response.ok){
  const error=await response.json().catch(()=>null);
  if(error?.error==='invalid_grant')return null;
  throw Error('Google token renewal failed');
 }
 const token=await response.json();
 if((token.scope!=null&&!tokenScopeIsNarrow(token.scope))||!usable(token.access_token))throw Error('Google token scope could not be verified');
 return token.access_token;
}
