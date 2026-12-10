// Private staging: never run before owner Identity and approved origin are configured.
import {getUser} from '@netlify/identity';
import {oauthConfig,makeFlow,cookieHeader} from './lib/google-hub-oauth.mjs';
const respond=(status,message)=>new Response(message,{status,headers:{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8','Referrer-Policy':'no-referrer'}});
export default async function(request){
 if(request.method!=='POST')return respond(405,'Use POST.');
 try{
  const config=oauthConfig(),owner=await getUser();
  if(request.headers.get('origin')!==config.origin)return respond(403,'Invalid origin.');
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return respond(401,'Owner sign-in required.');
  const flow=makeFlow(owner.id,config);
  return new Response(null,{status:303,headers:{Location:flow.url,'Set-Cookie':cookieHeader('__Host-cigaros-google-flow',flow.cookie,600),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
 }catch{return respond(503,'Owner connection is not ready.');}
}
