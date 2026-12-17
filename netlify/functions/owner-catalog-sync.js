import {getUser} from '@netlify/identity';
import {getStore} from '@netlify/blobs';
import {getHubAccess,connectionStoreName} from './lib/google-hub-connection.mjs';
import {oauthConfig,readCookie,unseal} from './lib/google-hub-oauth.mjs';
import {planProjection,sheetColumn,buildProjection} from './lib/public-catalog.mjs';
import {resolveMasterHubTab} from './lib/master-hub-tab.mjs';
const headers={'X-CigarOS-Hub-Sync':'stable-tab-v1','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Type':'application/json','Referrer-Policy':'no-referrer'};
const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers});
export default async function(request){
 if(request.method!=='POST')return respond(405,{ok:false,error:'Use POST.'});
 let stage='owner';
 try{
  const config=oauthConfig(),owner=await getUser();
  if(request.headers.get('origin')!==config.origin)return respond(403,{ok:false,error:'Invalid origin.'});
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return respond(401,{ok:false,error:'Owner sign-in required.'});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return respond(415,{ok:false,error:'Expected JSON.'});
  const raw=await request.text();if(raw.length>128)return respond(413,{ok:false,error:'Request too large.'});
  if(JSON.parse(raw)?.confirmPublicFields!==true)return respond(400,{ok:false,error:'Confirm the limited public fields first.'});
  const token=unseal(readCookie(request.headers,'__Host-cigaros-google-session'),config,'tokens');
  const id=process.env.CIGAROS_MASTER_SHEET_ID;
  if(!id)return respond(503,{ok:false,error:'The approved master workbook is not configured.'});
  stage='google-connection';
  // This route already fixes the workbook server-side. The short-lived
  // owner token can read that workbook without using the Picker first.
  const sessionAccess=token?.owner===owner.id&&token.googleSubject&&token.access;
  const access=sessionAccess||await getHubAccess(getStore({name:connectionStoreName,consistency:'strong'}),config,owner,id);
  if(!access)return respond(401,{ok:false,error:'Connect Google once to save access to the master HUB.'});
  const spreadsheetUrl='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
  const get=async url=>{
   const r=await fetch(url,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(20000)});
   if(r.status===401)throw Error('master-session');
   if(r.status===403||r.status===404)throw Error('master-access');
   if(!r.ok)throw Error('master-read');
   return await r.json();
  };
  stage='approved-tab';
  const metadata=await get(spreadsheetUrl+'?fields='+encodeURIComponent('sheets(properties(sheetId,title,hidden))'));
  const tab=resolveMasterHubTab(metadata,process.env.CIGAROS_MASTER_TAB_ID);
  const prefix="'"+tab.replaceAll("'","''")+"'!";
  const base=spreadsheetUrl+'/values';
  stage='catalog-headers';
  const sheetHeaders=(await get(base+'/'+encodeURIComponent(prefix+'1:1')+'?valueRenderOption=FORMATTED_VALUE')).values?.[0]||[];
  const plan=planProjection(sheetHeaders);
  const q=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE',majorDimension:'ROWS'});
  for(const range of plan.runs)q.append('ranges',prefix+sheetColumn(range.start)+'2:'+sheetColumn(range.end));
  stage='catalog-read';
  const content=await get(base+':batchGet?'+q);
  stage='catalog-validate';
  const projection=buildProjection(plan,(content.valueRanges||[]).map(r=>r.values||[]));
  // Store only the projection. The original private workbook never enters storage.
  stage='catalog-store';
  const store=getStore({name:'cigaros-public-catalog-v1',consistency:'strong'});
  await store.set('approved.csv',projection.csv,{metadata:{rows:projection.rows,updatedAt:new Date().toISOString()}});
  const readback=await store.get('approved.csv',{type:'text'});
  if(readback!==projection.csv)throw Error('Readback failed.');
  return respond(200,{ok:true,rows:projection.rows});
 }catch(e){
  console.warn('Owner catalog sync stage:',stage);
  if(e?.message==='master-session')return respond(401,{ok:false,error:'Google rejected this session. Reconnect Google before retrying.'});
  if(e?.message==='master-access')return respond(403,{ok:false,error:'Google has not granted access to the approved workbook. Select that workbook, then try again.'});
  if(e?.message==='master-tab')return respond(409,{ok:false,error:'The approved catalog tab is not in this workbook. No catalog was changed.'});
  if(stage==='catalog-headers'||stage==='catalog-validate')return respond(409,{ok:false,error:'The approved tab did not pass catalog validation. The previous catalog is unchanged.'});
  if(stage==='google-connection')return respond(503,{ok:false,error:'The saved Google connection could not refresh. An active Google session can still sync.'});
  if(stage==='approved-tab'||stage==='catalog-read')return respond(503,{ok:false,error:'Google Sheets could not return the approved catalog. The previous catalog is unchanged.'});
  return respond(503,{ok:false,error:'Catalog storage could not be verified. Check the live catalog before retrying.'});
 }
}
