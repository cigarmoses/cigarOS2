import {getUser} from '@netlify/identity';
import {getStore} from '@netlify/blobs';
import {saveHubConnection,connectionStoreName} from './lib/google-hub-connection.mjs';
import {OAuth2Client} from 'google-auth-library';
import {oauthConfig,verifyFlow,readCookie,cookieHeader,seal,tokenScopeIsNarrow,mustMatchGoogleUser} from './lib/google-hub-oauth.mjs';
const respond=(status,message)=>new Response(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
export default async function(request){
 if(request.method!=='GET')return respond(405,'Use GET.');
 try{
  const config=oauthConfig(),owner=await getUser(),url=new URL(request.url);
  if(url.origin!==config.origin||url.pathname!=='/.netlify/functions/google-hub-callback')return respond(403,'Invalid callback.');
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return respond(401,'Owner sign-in required.');
  const flow=verifyFlow(readCookie(request.headers,'__Host-cigaros-google-flow'),url.searchParams.get('state'),owner.id,config);
  if(!flow||url.searchParams.has('error')||!url.searchParams.get('code'))return respond(400,'Connection expired or was cancelled. Restart the owner connection.');
  const tokenResponse=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({code:url.searchParams.get('code'),client_id:config.id,client_secret:config.secret,redirect_uri:config.redirect,code_verifier:flow.verifier,grant_type:'authorization_code'})});
  if(!tokenResponse.ok)return respond(400,'Google authorization did not complete.');
  const token=await tokenResponse.json();
  if(!tokenScopeIsNarrow(token.scope)||!token.access_token||!token.id_token)return respond(403,'Google granted the wrong permissions.');
  const verifier=new OAuth2Client(config.id),ticket=await verifier.verifyIdToken({idToken:token.id_token,audience:config.id});
  const googleSubject=mustMatchGoogleUser(ticket.getPayload(),owner.email,flow.nonce);
  const expires=Date.now()+Math.min(Number(token.expires_in)||3600,3600)*1000;
  // Keep the interactive session short for Picker/barcode workflows. Only catalog sync uses the saved grant.
  let remembered=false;
  const master=process.env.CIGAROS_MASTER_SHEET_ID;
  if(master&&token.refresh_token){
   try{
    remembered=await saveHubConnection(getStore({name:connectionStoreName,consistency:'strong'}),config,owner,master,googleSubject,token.refresh_token);
   }catch{/* The interactive connection still works; never emit credentials or provider errors. */}
  }
  const value=seal({owner:owner.id,googleSubject,access:token.access_token,exp:expires},config,'tokens');
  const headers=new Headers({Location:'/owner/hub/?google='+(remembered?'saved':'session'),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
  headers.append('Set-Cookie',cookieHeader('__Host-cigaros-google-flow','',0));
  headers.append('Set-Cookie',cookieHeader('__Host-cigaros-google-session',value,Math.floor((expires-Date.now())/1000)));
  return new Response(null,{status:303,headers});
 }catch{return respond(503,'Google connection could not be verified. No spreadsheet was changed.');}
}
