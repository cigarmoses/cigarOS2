import {getStore} from '@netlify/blobs';
import {getScheduledHubAccess,connectionStoreName} from './lib/google-hub-connection.mjs';
import {oauthConfig} from './lib/google-hub-oauth.mjs';
import {catalogStoreName,syncStatusStoreName,syncApprovedCatalog} from './lib/catalog-sync-job.mjs';

export const config={schedule:"*/15 * * * *"};

export default async function(){
 const checkedAt=new Date().toISOString();
 let stage='configuration',state='retry',result;
 try{
  const id=process.env.CIGAROS_MASTER_SHEET_ID,ownerId=process.env.CIGAROS_OWNER_ID,tabId=process.env.CIGAROS_MASTER_TAB_ID;
  if(!id||!ownerId||!tabId)throw Error('Configuration');
  const signal=AbortSignal.timeout(23000);
  const cfg=oauthConfig();
  stage='google-connection';
  const access=await getScheduledHubAccess(getStore({name:connectionStoreName,consistency:'strong'}),cfg,ownerId,id);
  if(!access){state='reconnect';return;}
  result=await syncApprovedCatalog({access,id,tabId,store:getStore({name:catalogStoreName,consistency:'strong'}),automatic:true,signal,stage:s=>{stage=s;}});
  state=result.changed?'updated':'current';
 }catch(e){
  if(e?.message==='master-session'||e?.message==='master-access')state='reconnect';
  else if(stage==='catalog-validate'||stage==='catalog-headers'||e?.message==='master-tab')state='review';
  console.warn('Automatic catalog check:',stage,state);
 }finally{
  try{await getStore({name:syncStatusStoreName,consistency:'strong'}).setJSON('latest',{checkedAt,state,...(result?{rows:result.rows,updatedAt:result.updatedAt}:{})});}catch{console.warn('Automatic catalog status unavailable');}
 }
}
