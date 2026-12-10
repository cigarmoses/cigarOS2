// Private staging: never run before owner Identity and approved origin are configured.
import {getUser} from '@netlify/identity';
import {oauthConfig,makeFlow,cookieHeader} from './lib/google-hub-oauth.mjs';
const respond=(status,message)=>new Response(message,{status,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8','Referrer-Policy':'no-referrer'}});
export default async function(request){
 if(request.method!=='POST')return respond(405,'Use POST.');
 let stage='configuration';
 try{
  const config=oauthConfig();stage='identity';
  const owner=await getUser();stage='authorization';
  if(request.headers.get('origin')!==config.origin)return respond(403,'Invalid origin.');
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return respond(401,'Owner sign-in required.');
  stage='flow';
  const flow=makeFlow(owner.id,config);stage='response';
  return new Response(null,{status:303,headers:{Location:flow.url,'Set-Cookie':cookieHeader('__Host-cigaros-google-flow',flow.cookie,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }catch{
  // Never emit raw exceptions, credentials, URLs, tokens, or request data.
  let reason=stage;
  if(stage==='configuration'){
   try{
    const value=process.env.CIGAROS_GOOGLE_OAUTH_CLIENT_JSON;
    const raw=value?JSON.parse(value):null;
    if(!value)reason='oauth_json_missing';
    else if(!raw?.web?.client_id||!raw?.web?.client_secret)reason='oauth_json_web_fields_missing';
    else if(!process.env.CIGAROS_OWNER_ORIGIN)reason='owner_origin_missing';
    else if(!raw.web.redirect_uris?.includes(process.env.CIGAROS_OWNER_ORIGIN+'/.netlify/functions/google-hub-callback'))reason='oauth_callback_mismatch';
    else reason='oauth_configuration_invalid';
   }catch{reason='oauth_json_invalid';}
  }
  console.warn('Owner connection setup failure:',reason);
  return respond(503,'Owner connection is not ready.');
 }
}
