// Exact owner-approved workbook only. This endpoint verifies access without modifying data.
import {getUser} from '@netlify/identity';
import {oauthConfig,readCookie,unseal,cookieHeader,seal} from './lib/google-hub-oauth.mjs';
const json=(status,value,extra={})=>new Response(JSON.stringify(value),{status,headers:{'Cache-Control':'private, no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
export default async function(request){
 if(request.method!=='POST')return json(405,{error:'Use POST.'});
 try{
  const config=oauthConfig(),owner=await getUser();
  if(request.headers.get('origin')!==config.origin)return json(403,{error:'Invalid origin.'});
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return json(401,{error:'Owner sign-in required.'});
  const token=unseal(readCookie(request.headers,'__Host-cigaros-google-session'),config,'tokens');
  if(!token||token.owner!==owner.id)return json(401,{error:'Connect your Google account first.'});
  const body=await request.text();
  if(body.length>512)return json(413,{error:'Request too large.'});
  const selection=JSON.parse(body);
  const approved=[{mode:'qa',id:process.env.CIGAROS_HUB_SHEET_ID,tab:process.env.CIGAROS_HUB_TAB},{mode:'master',id:process.env.CIGAROS_MASTER_SHEET_ID,tab:process.env.CIGAROS_MASTER_TAB}].filter(item=>item.id&&item.tab);
  // Reuse only a Google grant that already covers the configured master file.
  const savedMaster=selection.approvedMaster===true&&Object.keys(selection).length===1;
  const target=approved.find(item=>savedMaster?item.mode==='master':typeof selection.fileId==='string'&&item.id===selection.fileId);
  if(!target)return json(403,{error:'Select an approved HUB workbook.'});
  const {id:expectedId,tab,mode}=target;
  const range="'"+tab.replaceAll("'","''")+"'!1:1";
  const result=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(expectedId)+'/values/'+encodeURIComponent(range),{headers:{Authorization:'Bearer '+token.access}});
  if(!result.ok)return json(403,{error:'Google has not granted access to the approved sheet.'});
  const headers=(await result.json()).values?.[0]||[];
  if(['Key','Manufacturer Box UPC'].some(name=>headers.filter(h=>String(h).trim()===name).length!==1))return json(409,{error:'The selected workbook has incorrect or duplicate headers.'});
  const selected=seal({owner:owner.id,fileId:expectedId,googleSubject:token.googleSubject,exp:token.exp},config,'sheet');
  return json(200,{ok:true,mode},{'Set-Cookie':cookieHeader('__Host-cigaros-google-sheet',selected,Math.max(0,Math.floor((token.exp-Date.now())/1000)))});
 }catch{return json(503,{error:'Workbook selection could not be verified.'});}
}
