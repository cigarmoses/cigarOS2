import {SCHEMA,PUBLIC_FIELDS} from './public-catalog-schema.mjs';
const allowed=new Set(PUBLIC_FIELDS), imageFields=new Set(['Manufacturer IMG','Brand IMG','Line IMG','Band art IMG','Cigar IMG']);
const publicLinks=new Map([['Cigar Aficionado Top 25 Link','www.cigaraficionado.com'],['HW Consensus Link','halfwheel.com'],['Cigar Journal Top 25 Full List','www.cigarjournal.com'],['Halfwheel Top 25 Link','halfwheel.com']]);
const clean=(v)=>String(v??'').trim();
export function sheetColumn(i){let s='',n=i+1;while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s}
// Match public columns by their explicit approved names, independent of private
// columns, ordering, or column count. Recognize only known safe header aliases.
// Keep the exported CSV schema stable for existing public consumers.
const headerKey=h=>clean(h).toLowerCase().replace(/\s+/g,' ');
const publicHeaders=new Map(PUBLIC_FIELDS.map(h=>[headerKey(h),h]));
publicHeaders.set(headerKey('Cigars Released'),'Number of Cigars Released');
publicHeaders.set(headerKey('Multicolor band'),'Band is multicolor');
export function planProjection(headers){
 const source=headers.map(h=>publicHeaders.get(headerKey(h))||null);
 // Missing/ambiguous approved fields must not silently erase published data
 // or allow an unintended column to be published. Unknown columns are ignored.
 if(PUBLIC_FIELDS.some(h=>source.filter(x=>x===h).length!==1))throw Error('Public catalog schema changed; review required.');
 const indices=PUBLIC_FIELDS.map(h=>source.indexOf(h)).sort((a,b)=>a-b),runs=[];
 for(const idx of indices){const last=runs.at(-1);if(last&&last.end===idx-1)last.end=idx;else runs.push({start:idx,end:idx})}
 return {source,runs};
}
function publicValue(h,v){
 v=clean(v);if(!allowed.has(h)||!v)return '';
 if(v.length>512||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))return '';
 if(imageFields.has(h)){
  if(!/^\/img\/[^?#:%\\<>\u0000-\u001f]+\.(?:svg|png|jpe?g|webp|gif)$/iu.test(v)||v.includes('..')||v.includes('//'))return '';
  return v;
 }
 if(publicLinks.has(h)){
  try{const u=new URL(v);return u.protocol==='https:'&&u.hostname===publicLinks.get(h)&&!u.username&&!u.password&&!u.search&&!u.hash?v:''}catch{return ''}
 }
 // Public named fields only; reject unexpected contact information, links and long opaque credential-like strings.
 if(/https?:|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:[A-Za-z0-9_-]{48,})/i.test(v))return '';
 return v;
}
const cell=v=>{const s=String(v);return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;};
export function buildProjection(plan,ranges){
 if(ranges.length!==plan.runs.length)throw Error('Incomplete catalog.');
 const count=Math.max(...ranges.map(r=>r.length),0);
 if(count<1000||count>50000)throw Error('Unexpected catalog row count.');
 const out=[SCHEMA.map(cell).join(',')];
 for(let i=0;i<count;i++){
  const vals=new Map();
  for(let j=0;j<plan.runs.length;j++)for(let c=plan.runs[j].start;c<=plan.runs[j].end;c++)vals.set(plan.source[c],ranges[j][i]?.[c-plan.runs[j].start]??'');
  if(!clean(vals.get('Brand')))continue;
  out.push(SCHEMA.map(h=>cell(publicValue(h,vals.get(h)))).join(','));
 }
 if(out.length<1001)throw Error('Unexpected public catalog size.');
 const csv=out.join('\n')+'\n';
 if(Buffer.byteLength(csv)>5_500_000)throw Error('Catalog exceeds size limit.');
 return {csv,rows:out.length-1};
}
