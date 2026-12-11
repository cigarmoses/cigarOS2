import {getStore} from '@netlify/blobs';
import initialCatalog from './lib/catalog-seed/index.mjs';
export default async function(request){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Use GET.',{status:405});
 try{
  let value;
  try{const store=getStore({name:'cigaros-public-catalog-v1',consistency:'strong'});value=await store.get('approved.csv',{type:'text'});}catch{}
  // Seed is a validated read-only snapshot of the approved public fields; later authenticated syncs supersede it.
  if(typeof value!=='string')value=initialCatalog;
  if(typeof value!=='string'||!value.startsWith('Reference link,Reference link 2,'))return new Response('Catalog not available.',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(request.method==='HEAD'?null:value,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response('Catalog temporarily unavailable.',{status:503,headers:{'Cache-Control':'no-store'}});}
}
