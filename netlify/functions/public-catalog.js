import {getStore} from '@netlify/blobs';
export default async function(request){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Use GET.',{status:405});
 try{
  const store=getStore({name:'cigaros-public-catalog-v1',consistency:'strong'});
  const value=await store.get('approved.csv',{type:'text'});
  if(typeof value!=='string'||!value.startsWith('Reference link,Reference link 2,'))return new Response('Catalog not available.',{status:503,headers:{'Cache-Control':'no-store'}});
  return new Response(request.method==='HEAD'?null:value,{headers:{'Content-Type':'text/csv; charset=utf-8','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
 }catch{return new Response('Catalog temporarily unavailable.',{status:503,headers:{'Cache-Control':'no-store'}});}
}
