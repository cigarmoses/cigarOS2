import sharp from 'sharp';
import {resolvePreview,loadPublic,fetchIcon} from './lib/link-preview.mjs';
const noStore={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export async function rasterize(buffer){
 return sharp(buffer,{density:144,limitInputPixels:32_000_000}).resize(1080,1080,{fit:'contain',background:{r:0,g:0,b:0,alpha:0}}).png().toBuffer();
}
export default async function(request){
 if(request.method!=='GET'&&request.method!=='HEAD')return new Response(null,{status:405,headers:noStore});
 try{
  const u=new URL(request.url),kind=u.searchParams.get('kind'),key=u.searchParams.get('key'),cuban=u.searchParams.get('cuban');
  const item=await resolvePreview({kind,key,cuban},loadPublic);
  if(!item||!item.icons.length)return new Response(null,{status:404,headers:noStore});
  if(u.searchParams.get('image')!=='1')return Response.json({title:item.title},{headers:noStore});
  for(const icon of item.icons.slice(0,6)){
   try{const png=await rasterize(await fetchIcon(icon,kind));return new Response(request.method==='HEAD'?null:new Uint8Array(png),{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});}catch{}
  }
 }catch{}
 return new Response(null,{status:404,headers:noStore});
}
