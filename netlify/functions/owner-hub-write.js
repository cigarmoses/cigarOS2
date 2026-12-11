// Private staging: not deployable until Identity and server-only Sheets credentials are configured.
import {getUser} from '@netlify/identity';
import {oauthConfig,readCookie,unseal} from './lib/google-hub-oauth.mjs';
import {saveBoxUPC} from './lib/owner-writer-model.mjs';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Type':'application/json'};
const response=(status,body)=>new Response(JSON.stringify(body),{status,headers});
function column(index){let s='',n=index+1;while(n>0){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s}
async function sheetAdapter(request,owner){
 const config=oauthConfig();
 const token=unseal(readCookie(request.headers,'__Host-cigaros-google-session'),config,'tokens');
 const selected=unseal(readCookie(request.headers,'__Host-cigaros-google-sheet'),config,'sheet');
 if(!token||!selected||token.owner!==owner.id||selected.owner!==owner.id||selected.googleSubject!==token.googleSubject)throw Error('Approved workbook not selected');
 const qa=selected.fileId===process.env.CIGAROS_HUB_SHEET_ID&&process.env.CIGAROS_HUB_TAB==='CigarOS — Private Barcode QA (fictional test data)';
 const master=selected.fileId===process.env.CIGAROS_MASTER_SHEET_ID&&!!process.env.CIGAROS_MASTER_TAB;
 if(qa===master)throw Error('Approved workbook not selected');
 const id=selected.fileId,tab=qa?process.env.CIGAROS_HUB_TAB:process.env.CIGAROS_MASTER_TAB;
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'/values/';
 const prefix="'"+tab.replaceAll("'","''")+"'!";
 const rangeUrl=range=>base+encodeURIComponent(prefix+range);
 const call=async(url,method='GET',data)=>{const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token.access,'Content-Type':'application/json'},...(data?{body:JSON.stringify(data)}:{})});if(!r.ok)throw Error('Sheets request failed');return await r.json()};
 const read=async range=>(await call(rangeUrl(range)+'?valueRenderOption=FORMATTED_VALUE')).values||[];
 return {mode:qa?'qa':'master',headers:async()=>(await read('1:1'))[0]||[],keys:async c=>(await read(column(c)+'2:'+column(c))).map(row=>row[0]??''),read:async(r,c)=>(await read(column(c)+r))[0]?.[0]??'',writeRawText:async(r,c,value)=>{await call(rangeUrl(column(c)+r)+'?valueInputOption=RAW','PUT',{values:[[value]]})}};
}
export default async function(request){
 if(request.method!=='POST')return response(405,{ok:false,error:'Use POST.'});
 const ownerId=process.env.CIGAROS_OWNER_ID,ownerOrigin=process.env.CIGAROS_OWNER_ORIGIN;
 if(!ownerId||!ownerOrigin)return response(503,{ok:false,error:'Owner connection is not configured.'});
 if(request.headers.get('origin')!==ownerOrigin)return response(403,{ok:false,error:'Request origin not allowed.'});
 try{
  const user=await getUser();
  if(!user||user.id!==ownerId||!user.roles?.includes('owner'))return response(401,{ok:false,error:'Owner sign-in required.'});
  if(!request.headers.get('content-type')?.startsWith('application/json'))return response(415,{ok:false,error:'Expected JSON.'});
  const text=await request.text();if(text.length>1024)return response(413,{ok:false,error:'Request too large.'});
  let body;try{body=JSON.parse(text)}catch{return response(400,{ok:false,error:'Invalid JSON.'});}
  const sheet=await sheetAdapter(request,user);
  if(sheet.mode==='qa'&&body?.key!=='demo-test-001')return response(403,{ok:false,error:'Only the fictional test row is enabled.'});
  if(sheet.mode==='master'&&body?.key==='demo-test-001')return response(403,{ok:false,error:'Test key is not accepted for the master.'});
  // Actual writes are allowed only from the authenticated owner and exact selected workbook; model verifies current value and unique key.
  const result=await saveBoxUPC({method:request.method,origin:request.headers.get('origin'),body},{ownerId,ownerOrigin,identity:{verified:true,subject:user.id},sheet});
  return response(result.status,result.body);
 }catch{return response(503,{ok:false,error:'Owner HUB connection unavailable.'});}
}

