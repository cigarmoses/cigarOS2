/** Private staging model. The caller must supply an authenticated owner identity
 * from the hosting platform and a server-only Sheets adapter. No public endpoint
 * or credentials are configured here. */
const response=(status,body)=>({status,body});
export function validUPC(value){
 if(value==="")return true;
 if(!/^\d{12}$/.test(value))return false;
 const sum=[...value.slice(0,11)].reduce((n,d,i)=>n+Number(d)*(i%2===0?3:1),0);
 return (10-sum%10)%10===Number(value[11]);
}
export async function saveBoxUPC(request,{ownerId,ownerOrigin,identity,sheet}){
 if(!ownerId||!ownerOrigin||!identity?.verified||identity.subject!==ownerId)return response(401,{ok:false,error:"Owner sign-in required."});
 if(request.method!=="POST")return response(405,{ok:false,error:"Use POST."});
 if(request.origin!==ownerOrigin)return response(403,{ok:false,error:"Request origin not allowed."});
 if(!request.body||typeof request.body.key!=="string"||(request.body.action!=="read"&&typeof request.body.manufacturerBoxUPC!=="string"))return response(400,{ok:false,error:"Invalid request."});
 const key=request.body.key.trim(),upc=String(request.body.manufacturerBoxUPC??"").trim();
 if(!key||key.length>160||!validUPC(upc))return response(422,{ok:false,error:"Invalid cigar key or UPC-A."});
 try{
  const headers=await sheet.headers();
  const indices=name=>headers.map((v,i)=>String(v).trim()===name?i:-1).filter(i=>i>=0);
  const kc=indices("Key"),uc=indices("Manufacturer Box UPC");
  if(kc.length!==1||uc.length!==1)return response(503,{ok:false,error:"HUB column mapping requires review."});
  const values=await sheet.keys(kc[0]);
  const matches=values.map((v,i)=>String(v).trim()===key?i+2:-1).filter(i=>i>=2);
  if(matches.length!==1)return response(matches.length?409:404,{ok:false,error:matches.length?"Duplicate cigar key. No change made.":"Cigar key not found."});
  const row=matches[0];
  if(String(await sheet.read(row,kc[0])).trim()!==key)return response(409,{ok:false,error:"HUB row changed. No change made."});
  const current=String(await sheet.read(row,uc[0]));
  if(request.body.action==="read")return response(200,{ok:true,key,manufacturerBoxUPC:current});
  if(typeof request.body.previousUPC!=="string"||request.body.previousUPC!==current)return response(409,{ok:false,error:"HUB barcode changed. Reload the owner editor before saving."});
  await sheet.writeRawText(row,uc[0],upc);
  if(String(await sheet.read(row,kc[0])).trim()!==key||String(await sheet.read(row,uc[0]))!==upc)return response(409,{ok:false,error:"HUB confirmation failed; check the master document."});
  return response(200,{ok:true,key,manufacturerBoxUPC:upc});
 }catch{return response(503,{ok:false,error:"HUB unavailable; no save confirmation."});}
}
