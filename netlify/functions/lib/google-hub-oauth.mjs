// Private staged OAuth flow; no credentials or workbook IDs are included.
import {randomBytes,createHash,createCipheriv,createDecipheriv,hkdfSync,timingSafeEqual} from 'node:crypto';
export const FILE_SCOPE='https://www.googleapis.com/auth/drive.file';
export const CALLBACK_PATH='/.netlify/functions/google-hub-callback';
export const random=()=>randomBytes(32).toString('base64url');
export const challenge=verifier=>createHash('sha256').update(verifier).digest('base64url');
export function oauthConfig(env=process.env){
 const raw=JSON.parse(env.CIGAROS_GOOGLE_OAUTH_CLIENT_JSON||'{}').web;
 const origin=env.CIGAROS_OWNER_ORIGIN;
 if(!raw?.client_id||!raw?.client_secret||!origin||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('Owner connection is not configured');
 const redirect=origin+CALLBACK_PATH;
 // Google requires the canonical URI exactly; tolerate only the stale trailing slash in downloaded metadata.
 // The actual authorization and token exchange always use the exact configured HTTPS callback.
 if(!Array.isArray(raw.redirect_uris)||!raw.redirect_uris.some(uri=>uri===redirect||uri===redirect+'/'))throw Error('OAuth callback does not match');
 return {id:raw.client_id,secret:raw.client_secret,origin,redirect};
}
const key=(config,purpose)=>Buffer.from(hkdfSync('sha256',Buffer.from(config.secret),Buffer.from(config.id),Buffer.from('cigaros-hub-v1:'+purpose),32));
export function seal(data,config,purpose){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(config,purpose),iv);
 const content=Buffer.concat([cipher.update(JSON.stringify(data),'utf8'),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),content]).toString('base64url');
}
export function unseal(value,config,purpose,now=Date.now()){
 try{
  if(typeof value!=='string'||value.length>12000)return null;
  const body=Buffer.from(value,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',key(config,purpose),body.subarray(0,12));
  decipher.setAuthTag(body.subarray(12,28));
  const data=JSON.parse(Buffer.concat([decipher.update(body.subarray(28)),decipher.final()]).toString('utf8'));
  return Number.isFinite(data.exp)&&data.exp>now?data:null;
 }catch{return null}
}
export function makeFlow(owner,config,now=Date.now()){
 const state=random(),verifier=random(),nonce=random(),exp=now+10*60*1000;
 const cookie=seal({owner,state,verifier,nonce,exp},config,'flow');
 const q=new URLSearchParams({client_id:config.id,redirect_uri:config.redirect,response_type:'code',scope:'openid email '+FILE_SCOPE,state,nonce,code_challenge:challenge(verifier),code_challenge_method:'S256',access_type:'offline',prompt:'consent'});
 return {cookie,url:'https://accounts.google.com/o/oauth2/v2/auth?'+q};
}
export function verifyFlow(cookie,returnedState,owner,config,now=Date.now()){
 const flow=unseal(cookie,config,'flow',now);
 if(!flow||flow.owner!==owner||typeof returnedState!=='string')return null;
 const a=Buffer.from(flow.state),b=Buffer.from(returnedState);
 return a.length===b.length&&timingSafeEqual(a,b)?flow:null;
}
export function tokenScopeIsNarrow(scope){
 const scopes=new Set(String(scope||'').split(/\s+/));
 return scopes.has(FILE_SCOPE)&&[...scopes].every(s=>['openid','email','https://www.googleapis.com/auth/userinfo.email',FILE_SCOPE].includes(s));
}
export function mustMatchGoogleUser(payload,ownerEmail,nonce){
 if(!payload?.email_verified||typeof ownerEmail!=='string'||payload.email?.toLowerCase()!==ownerEmail.toLowerCase()||payload.nonce!==nonce)throw Error('Google account does not match verified owner');
 return payload.sub;
}
export const cookieHeader=(name,value,maxAge)=>name+'='+encodeURIComponent(value)+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge;
export function readCookie(headers,name){
 const part=(headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='));
 try{return part?decodeURIComponent(part.slice(name.length+1)):null}catch{return null}
}
