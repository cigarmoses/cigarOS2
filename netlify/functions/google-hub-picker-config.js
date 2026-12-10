// Authenticated owner only. A short-lived access token is supplied to official Google Picker;
// the OAuth client secret and refresh credentials never leave the server.
import {getUser} from '@netlify/identity';
import {oauthConfig,readCookie,unseal} from './lib/google-hub-oauth.mjs';
const json=(status,value)=>new Response(JSON.stringify(value),{status,headers:{'Cache-Control':'private, no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export default async function(request){
 if(request.method!=='POST')return json(405,{error:'Use POST.'});
 try{
  const config=oauthConfig(),owner=await getUser();
  if(request.headers.get('origin')!==config.origin)return json(403,{error:'Invalid origin.'});
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return json(401,{error:'Owner sign-in required.'});
  const token=unseal(readCookie(request.headers,'__Host-cigaros-google-session'),config,'tokens');
  if(!token||token.owner!==owner.id)return json(401,{error:'Connect your Google account first.'});
  const key=process.env.CIGAROS_GOOGLE_PICKER_API_KEY,appId=process.env.CIGAROS_GOOGLE_PROJECT_NUMBER;
  if(!key||!/^\d+$/.test(appId||''))return json(503,{error:'Google Picker has not been configured.'});
  return json(200,{accessToken:token.access,developerKey:key,appId});
 }catch{return json(503,{error:'Owner connection not ready.'});}
}
