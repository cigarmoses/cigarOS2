const origin='https://cigaros2.netlify.app';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll("'","&#39;");
export function previewQuery(u){
 let kind,key,cuban;
 if(/^\/pos\/cigars\/brand(?:\.html|\/)?$/.test(u.pathname)){kind='brand';key=u.searchParams.get('brand');cuban=u.searchParams.get('cuban');}
 else if(/^\/shops\/shop-page(?:\.html|\/)?$/.test(u.pathname)){kind='shop';key=u.searchParams.get('shop')||u.searchParams.get('id');}
 else if(/^\/shops\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname)&&!/^\/shops\/(?:index|list)\/?$/.test(u.pathname)){kind='shop';key=u.pathname.split('/')[2];}
 if(!key||key.length>200)return null;
 const p=new URLSearchParams({kind,key});if(kind==='brand'&&cuban!=null)p.set('cuban',/^(1|true|yes|cuban)$/i.test(cuban)?'1':'0');return p;
}
export function injectMetadata(html,title,image){
 const tags=[['og:title',title],['og:type','website'],['og:site_name','CigarOS'],['og:image',image],['og:image:secure_url',image],['og:image:type','image/png'],['og:image:width','1080'],['og:image:height','1080']];
 const names=new Set(tags.map(t=>t[0]));
 return html.replace(/<meta\b[^>]*>/gi,tag=>{const match=tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);return match&&names.has(match[1].toLowerCase())?'':tag;}).replace(/<\/head\s*>/i,tags.map(([name,value])=>'<meta property="'+name+'" content="'+esc(value)+'">').join('\n')+'\n$&');
}
export default async function(request,context){
 const query=previewQuery(new URL(request.url));if(!query||request.method!=='GET')return context.next();
 const response=await context.next();
 if(!response.ok||!/^text\/html/i.test(response.headers.get('content-type')||''))return response;
 try{
  const base=origin+'/.netlify/functions/link-preview?'+query.toString();
  const metadata=await fetch(base,{signal:AbortSignal.timeout(4500),redirect:'error'});
  if(!metadata.ok)return response;
  const {title}=await metadata.json();if(typeof title!=='string'||!title||title.length>200)return response;
  const html=await response.clone().text();if(!/<\/head\s*>/i.test(html))return response;
  const headers=new Headers(response.headers);for(const key of ['content-length','content-encoding','etag','last-modified'])headers.delete(key);
  headers.set('cache-control','no-cache');return new Response(injectMetadata(html,title,base+'&image=1'),{status:response.status,headers});
 }catch{return response;}
}
export const config={path:['/pos/cigars/brand','/pos/cigars/brand.html','/pos/cigars/brand/','/shops/*'],onError:'bypass'};
