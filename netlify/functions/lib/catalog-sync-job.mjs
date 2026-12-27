import {createHash} from 'node:crypto';
import {planProjection,sheetColumn,buildProjection} from './public-catalog.mjs';
import {resolveMasterHubTab} from './master-hub-tab.mjs';

export const catalogStoreName='cigaros-public-catalog-v1';
export const syncStatusStoreName='cigaros-private-catalog-status-v1';
const key='approved.csv';
const hash=s=>createHash('sha256').update(s).digest('hex');

export async function syncApprovedCatalog({access,id,tabId,store,request=fetch,stage=()=>{},automatic=false,signal}){
 const old=await store.getWithMetadata(key,{type:'text'});
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id);
 const get=async url=>{
  const r=await request(url,{headers:{Authorization:'Bearer '+access},signal:signal||AbortSignal.timeout(20000)});
  if(r.status===401)throw Error('master-session');
  if(r.status===403||r.status===404)throw Error('master-access');
  if(!r.ok)throw Error('master-read');
  return await r.json();
 };
 stage('approved-tab');
 if(automatic&&(tabId===undefined||tabId===''))throw Error('master-tab');
 const tab=resolveMasterHubTab(await get(base+'?fields='+encodeURIComponent('sheets(properties(sheetId,title,hidden))')),tabId);
 const prefix="'"+tab.replaceAll("'","''")+"'!";
 stage('catalog-headers');
 const h=(await get(base+'/values/'+encodeURIComponent(prefix+'1:1')+'?valueRenderOption=FORMATTED_VALUE')).values?.[0]||[];
 const plan=planProjection(h);
 const q=new URLSearchParams({valueRenderOption:'FORMATTED_VALUE',majorDimension:'ROWS'});
 for(const r of plan.runs)q.append('ranges',prefix+sheetColumn(r.start)+'2:'+sheetColumn(r.end));
 stage('catalog-read');
 const content=await get(base+'/values:batchGet?'+q);
 stage('catalog-validate');
 if(content.spreadsheetId!==id||!Array.isArray(content.valueRanges)||content.valueRanges.length!==plan.runs.length||content.valueRanges.some(r=>!r||r.majorDimension!=='ROWS'||(r.values!==undefined&&!Array.isArray(r.values))))throw Error('Incomplete catalog');
 const projection=buildProjection(plan,content.valueRanges.map(r=>r.values||[]));
 const digest=hash(projection.csv);
 const updatedAt=new Date().toISOString();
 if(old?.data===projection.csv)return {rows:projection.rows,changed:false,updatedAt:old.metadata?.updatedAt||updatedAt};
 // Scheduled publication is conservative: unexpectedly large losses should be reviewed
 // manually using the existing owner-triggered publish path. Keep the last-good catalog.
 if(automatic&&(!Number.isSafeInteger(old?.metadata?.rows)||projection.rows<Math.ceil(old.metadata.rows*.90)))throw Error('Catalog needs owner review');
 stage('catalog-store');
 // v6.5 Blobs supports strongly consistent ETag reads, not conditional writes.
 // Check again after the Google read to avoid replacing a more recent manual sync.
 const latest=await store.getMetadata(key);
 if((latest?.etag||null)!==(old?.etag||null))throw Error('Catalog changed during sync; retry');
 if(signal?.aborted)throw Error('Deadline');
 await store.set(key,projection.csv,{metadata:{rows:projection.rows,updatedAt,digest}});
 const readback=await store.getWithMetadata(key,{type:'text'});
 if(readback?.data!==projection.csv)throw Error('Readback failed');
 return {rows:projection.rows,changed:true,updatedAt};
}
