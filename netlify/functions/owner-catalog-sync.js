import {getUser} from '@netlify/identity';
import {getStore} from '@netlify/blobs';
import {getHubAccess,connectionStoreName} from './lib/google-hub-connection.mjs';
import {oauthConfig,readCookie,unseal} from './lib/google-hub-oauth.mjs';
import {planProjection,sheetColumn,buildProjection} from './lib/public-catalog.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Type':'application/json','Referrer-Policy':'no-referrer'};
const respond=(status,body)=>new Response(JSON.stringify(body),{status,headers});
export default async function(request){
 if(request.method!=='POST')return respond(405,{ok:false,error:'Use POST.'});
 try{
  const config=oauthConfig(),owner=await getUser();
  if(request.headers.get('origin')!==config.origin)return respond(403,{ok:false,error:'Invalid origin.'});
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return respond(401,{ok:false,error:'Owner sign-in required.'});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return respond(415,{ok:false,error:'Expected JSON.'});
  const raw=await request.text();if(raw.length>128)return respond(413,{ok:false,error:'Request too large.'});
  if(JSON.parse(raw)?.confirmPublicFields!==true)return respond(400,{ok:false,error:'Confirm the limited public fields first.'});
  const token=unseal(readCookie(request.headers,'__Host-cigaros-google-session'),config,'tokens');
  const selected=unseal(readCookie(request.headers,'__Host-cigaros-google-sheet'),config,'sheet');
  const id=process.env.CIGAROS_MASTER_SHEET_ID,tab=process.env.CIGAROS_MASTER_TAB;
  if(!id||!tab)return respond(503,{ok:false,error:'The approved master workbook is not configured.'});
  const sessionAccess=token&&selected&&token.owner===owner.id&&selected.owner===owner.id&&selected.fileId===id&&selected.googleSubject===token.googleSubject?token.access:null;
  const access=sessionAccess||await getHubAccess(getStore({name:connectionStoreName,consistency:'strong'}),config,owner,id);
  if(!access)return respond(401,{ok:false,error:'Connect Google once to save access to the master HUB.'});
  const prefix="'"+tab.replaceAll("'","''")+"'!";
  const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values';
  const get=async url=>{const r=await fetch(url,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(20000)});if(r.status===403||r.status===404)throw Error('master-access');if(!r.ok)throw Error('Sheets unavailable');return await r.json()};
  const sheetHeaders=(await get(base+'/'+encodeURIComponent(prefix+'1:1')+'?valueRenderOption=FORMATTED_VALUE')).values?.[0]||[];
  const plan=planProjection(sheetHeaders);
  const q=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE',majorDimension:'ROWS'});
  for(const range of plan.runs)q.append('ranges',prefix+sheetColumn(range.start)+'2:'+sheetColumn(range.end));
  const content=await get(base+':batchGet?'+q);
  const projection=buildProjection(plan,(content.valueRanges||[]).map(r=>r.values||[]));
  // Store only the projection. The original private workbook never enters storage.
  const store=getStore({name:'cigaros-public-catalog-v1',consistency:'strong'});
  await store.set('approved.csv',projection.csv,{metadata:{rows:projection.rows,updatedAt:new Date().toISOString()}});
  const readback=await store.get('approved.csv',{type:'text'});
  if(readback!==projection.csv)throw Error('Readback failed.');
  return respond(200,{ok:true,rows:projection.rows});
 }catch(e){if(e?.message==='master-access')return respond(403,{ok:false,error:'Google cannot read the approved master tab. Check the approved workbook selection before retrying.'});return respond(503,{ok:false,error:'Catalog sync could not be verified. Previous catalog remains available.'});}
}
