import {getUser} from '@netlify/identity';
import {getStore} from '@netlify/blobs';
import {catalogStoreName,syncStatusStoreName} from './lib/catalog-sync-job.mjs';
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Cache-Control':'private, no-store','Content-Type':'application/json','X-Content-Type-Options':'nosniff'}});
export default async function(request){
 if(request.method!=='GET')return reply({ok:false},405);
 try{
  const owner=await getUser();
  if(!process.env.CIGAROS_OWNER_ID||owner?.id!==process.env.CIGAROS_OWNER_ID||!owner.roles?.includes('owner'))return reply({ok:false},401);
  const status=await getStore({name:syncStatusStoreName,consistency:'strong'}).get('latest',{type:'json'});
  const catalog=await getStore({name:catalogStoreName,consistency:'strong'}).getMetadata('approved.csv');
  return reply({ok:true,checkedAt:status?.checkedAt,state:status?.state||'waiting',rows:catalog?.metadata?.rows,updatedAt:catalog?.metadata?.updatedAt});
 }catch{return reply({ok:false},503);}
}
