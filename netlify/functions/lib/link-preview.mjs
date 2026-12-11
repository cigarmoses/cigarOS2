import publicCatalog from '../public-catalog.js';
const ORIGIN='https://cigaros2.netlify.app';
const clean=x=>String(x??'').trim();
export const keyOf=x=>clean(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/&/g,'and').replace(/[^a-z0-9]/g,'');
const identity=x=>keyOf(clean(x).replace(/\(cuban\)|🇨🇺/gi,''));
const validKey=x=>typeof x==='string'&&x.length>0&&x.length<=200&&!/[\u0000-\u001f]/.test(x);
export function parseCsv(csv){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<csv.length;i++){const c=csv[i];if(quoted){if(c==='"'){if(csv[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}else if(c==='"'&&!field){quoted=true;}else if(c===','){row.push(field);field='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&csv[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}else field+=c;}
 if(row.length||field){row.push(field);rows.push(row);}return rows;
}
const safeIcon=(p,kind)=>typeof p==='string'&&p.length<350&&(p.startsWith('/img/icons/'+(kind==='brand'?'brands':'shops')+'/')||(kind==='brand'&&p.startsWith('/img/brands/'))||(kind==='shop'&&p==='/uxui/darkmode/darkmodeshops.png'))&&!p.includes('..')&&!p.includes('//')&&!/[?#:%\\<>\u0000-\u001f]/.test(p)&&/\.(svg|png|jpe?g|webp)$/i.test(p);
function marketOf(row){const flag=clean(row.Cuban).toLowerCase();if(['yes','true','1','y','x'].includes(flag))return true;if(['no','false','0','n'].includes(flag))return false;return /\(cuban\)|🇨🇺/i.test(row.Brand)||/habanos/i.test(row.Manufacturer)||/^cuba$/i.test(row.Origin);}
export async function resolvePreview({kind,key,cuban},load){
 if(!validKey(key))return null;
 if(kind==='brand'){
  const [csv,brands]=await Promise.all([load('/.netlify/functions/public-catalog','text'),load('/data/brands.json','json').catch(()=>[])]);
  const [headers,...rows]=parseCsv(csv);const selected=['Brand','Brand IMG','Cuban','Manufacturer','Origin','Brand aka'];const index=Object.fromEntries(selected.map(h=>[h,headers.indexOf(h)]));if(index.Brand<0)return null;
  const q=identity(key),meta=(Array.isArray(brands)?brands:[]).find(b=>keyOf(b.slug)===keyOf(key)||identity(b.name)===q);
  let candidates=rows.map(r=>Object.fromEntries(selected.map(h=>[h,r[index[h]]||'']))).filter(r=>identity(r.Brand)===q||identity(r.Brand)===identity(meta?.name)||identity(r['Brand aka'])===q);
  if(cuban==='1'||cuban==='0')candidates=candidates.filter(r=>marketOf(r)===(cuban==='1'));else if(candidates.some(r=>!marketOf(r)))candidates=candidates.filter(r=>!marketOf(r));
  if(!candidates.length&&!meta)return null;
  const name=clean(candidates[0]?.Brand||meta?.name).replace(/\s*\(cuban\)\s*$/i,'');
  if(!name)return null;
  const slug=keyOf(meta?.slug||name);
  const icons=[candidates.find(r=>safeIcon(r['Brand IMG'],'brand'))?.['Brand IMG'],meta?.image,meta?.icon,meta?.svg,meta?.img,'/img/icons/brands/'+slug+'.svg','/img/icons/brands/'+slug+'.png'].filter(p=>safeIcon(p,'brand'));
  return {title:name,icons:[...new Set(icons)]};
 }
 if(kind==='shop'){
  const raw=await load('/shops/shops.json','json');const shops=Array.isArray(raw)?raw:raw.shops||raw.data||[];
  const q=keyOf(key);const s=shops.find(s=>keyOf(s.slug)===q)||shops.find(s=>keyOf(s.logoKey)===q)||shops.find(s=>keyOf(s.name)===q);
  if(!s)return null;
  const name=clean(s.name||s.title||s.shopName),logo=keyOf(s.logoKey||s.key||s.slug||name);
  if(!name||!logo)return null;
  const icons=[s.icon,s.logo,s.image,'/img/icons/shops/'+logo+'.svg','/img/icons/shops/'+logo+'.png','/uxui/darkmode/darkmodeshops.png'].filter(p=>safeIcon(p,'shop'));
  return {title:name,icons:[...new Set(icons)]};
 }
 return null;
}
const cache=new Map();
export async function loadPublic(path,type){
 const now=Date.now();const hit=cache.get(path);if(hit&&hit.until>now)return hit.value;
 const res=path==='/.netlify/functions/public-catalog'?await publicCatalog(new Request(ORIGIN+path)):await fetch(ORIGIN+path,{redirect:'error',signal:AbortSignal.timeout(3500)});
 if(!res.ok)throw Error('Public data unavailable.');
 const value=type==='json'?await res.json():await res.text();
 cache.set(path,{value,until:now+60000});return value;
}
export async function fetchIcon(path,kind){
 if(!safeIcon(path,kind))throw Error('Invalid image path.');
 const res=await fetch(ORIGIN+path,{redirect:'error',signal:AbortSignal.timeout(3500)});
 if(!res.ok||!/^image\//i.test(res.headers.get('content-type')||''))throw Error('Icon unavailable.');
 const len=Number(res.headers.get('content-length'));if(len>8_000_000)throw Error('Icon too large.');
 const buffer=Buffer.from(await res.arrayBuffer());if(buffer.length>8_000_000)throw Error('Icon too large.');
 return buffer;
}
