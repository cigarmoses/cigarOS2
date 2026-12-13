(() => {
"use strict";
const TOKEN="pk.eyJ1IjoiY2lnYXJzb2NpYWwiLCJhIjoiY21ianl5bHd1MGxicTJqcHdhb3dpZ3ZwNCJ9.ijIrVkm0sLmv9xApK1zxBw";
const PATH="/pos/cigars/origin-countries.geojson";
const aliases={NIC:["nicaragua","nicaraguan"],DOM:["dominican republic","dominican","d.r."],HND:["honduras","honduran"],ECU:["ecuador","ecuadorian"],CUB:["cuba","cuban"],MEX:["mexico","mexican","méxico"],USA:["united states","usa","u.s.a.","u.s.","connecticut","pennsylvania","kentucky","broadleaf connecticut"],BRA:["brazil","brazilian"],IDN:["indonesia","indonesian"],CMR:["cameroon","cameroonian"],COL:["colombia","colombian"],PER:["peru","peruvian"],CRI:["costa rica","costa rican"],PAN:["panama","panamanian"],PHL:["philippines","philippine","filipino"],IND:["india","indian"],CHN:["china","chinese"],ITA:["italy","italian"],ESP:["spain","spanish"],JAM:["jamaica","jamaican"],GTM:["guatemala","guatemalan"],PRY:["paraguay","paraguayan"],ARG:["argentina","argentinian"],TZA:["tanzania","tanzanian"]};
// Only actual place names explicitly appearing in the source text are eligible. Seed names alone are not geography.
const regions=[
  ["NIC","Estelí",["estelí","esteli"],[-86.35,13.09]],
  ["NIC","Jalapa",["jalapa"],[-86.13,13.92]],
  ["NIC","Condega",["condega"],[-86.40,13.36]],
  ["NIC","Ometepe",["ometepe"],[-85.58,11.50]],
  ["DOM","Cibao Valley",["cibao valley","valle del cibao"],[-70.72,19.44]],
  ["HND","Jamastran Valley",["jamastran valley","jamastrán valley"],[-86.35,14.10]],
  ["MEX","San Andrés Valley",["san andrés valley","san andres valley"],[-95.21,18.45]]
];
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
function has(s,v){return new RegExp("(^|[^a-z])"+norm(v).replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"($|[^a-z])","i").test(s)}
function parse(value, role){
 const s=norm(value).replace(/\bpiloto\s+cuban(?:o)?\b/g,"piloto").replace(/\b(cuban|habano|sumatra|connecticut|cameroon|ecuadorian|nicaraguan|dominican|honduran|mexican|brazilian|indonesian)\s*[- ]?seed\b/g,""), result=[];
 for(const [code,list] of Object.entries(aliases)){
   // Connecticut may be a wrapper seed from Ecuador, not a US origin.
   const v=code==="USA"?list.filter(a=>!["connecticut","pennsylvania","kentucky","broadleaf connecticut"].includes(a)):list;
   if(v.some(a=>has(s,a)))result.push({code});
 }
 for(const [code,label,names,coords] of regions){
   if(names.some(n=>has(s,n))&&(result.some(x=>x.code===code)||(!result.length&&["Estelí","Condega","Ometepe","Cibao Valley","Jamastran Valley","San Andrés Valley"].includes(label)))){
      result.push({code,region:label,coords});
   }
 }
 return result.filter(x=>x.region||!result.some(y=>y.code===x.code&&y.region));
}
let geoPromise, sdkPromise, map, mapReady, dialog, selectionToken=0;
let popups=[],markers=[];
const iso2={NIC:'NI',DOM:'DO',HND:'HN',ECU:'EC',CUB:'CU',MEX:'MX',USA:'US',BRA:'BR',IDN:'ID',CMR:'CM',COL:'CO',PER:'PE',CRI:'CR',PAN:'PA',PHL:'PH',IND:'IN',CHN:'CN',ITA:'IT',ESP:'ES',JAM:'JM',GTM:'GT',PRY:'PY',ARG:'AR',TZA:'TZ'};
function flag(code){return Array.from(iso2[code]||'').map(c=>String.fromCodePoint(127397+c.charCodeAt(0))).join('')}
const geo=()=>geoPromise||=(fetch(PATH).then(r=>{if(!r.ok)throw Error("Map boundary data unavailable");return r.json()}));
function sdk(){
 if(window.mapboxgl)return Promise.resolve(window.mapboxgl);
 return sdkPromise||=new Promise((resolve,reject)=>{
 const link=document.createElement("link");link.rel="stylesheet";link.href="https://api.mapbox.com/mapbox-gl-js/v3.11.0/mapbox-gl.css";document.head.append(link);
 const tag=document.createElement("script");tag.src="https://api.mapbox.com/mapbox-gl-js/v3.11.0/mapbox-gl.js";tag.onload=()=>resolve(window.mapboxgl);tag.onerror=reject;document.head.append(tag);
 });
}

const anatomyRoles=["Wrapper","Binder","Filler"];
const svgNS="http://www.w3.org/2000/svg";
const TAU=2*Math.PI;
// A compact exploded model: wrapper and binder are open shells, filler is a bundle.
function cigarMesh(){
 const faces=[];
 const add=(role,points,tone)=>faces.push({role,points,tone});
 const pipe=(role,x0,x1,r,inner,start,arc,seams=0)=>{
  const n=inner?28:12, point=(x,rad,t)=>[x,rad*Math.cos(t),rad*Math.sin(t)];
  for(let i=0;i<n;i++){
   const a=start+arc*i/n,b=start+arc*(i+1)/n, shade=Math.cos((a+b)/2);
   const A=point(x0,r,a), B=point(x1,r,a), C=point(x1,r,b), D=point(x0,r,b);
   const E=point(x0,inner,a), F=point(x1,inner,a), G=point(x1,inner,b), H=point(x0,inner,b);
   add(role,[A,B,C,D],.59+.25*shade+(i%5===0?.045:0));
   if(inner)add(role,[H,G,F,E],.49+.16*shade);
   add(role,[A,D,H,E],.73+.12*shade);
   add(role,[B,F,G,C],.84+.13*shade);
   if(seams&&i===0)add(role,[A,E,F,B],.94);
   if(seams&&i===n-1)add(role,[C,G,H,D],.94);
  }
 };
 pipe("Wrapper",-129,-55,23,18,-2.4,TAU-.95,1);
 pipe("Binder",-43,30,18,13,-2.8,TAU-1.20,1);
 // Seven individual tobacco folds give the core a distinct end grain.
 for(let i=0;i<7;i++){
  const theta=(i-1)*TAU/6, y=i?9*Math.cos(theta):0,z=i?9*Math.sin(theta):0;
  const before=faces.length, x=39+(i%3)*2, r=i?4.65:5;
  pipe("Filler",x,115+i%4*3,r,0,0,TAU);
  for(let j=before;j<faces.length;j++){
   faces[j].points=faces[j].points.map(([a,b,c])=>[a,b+y,c+z]);
   faces[j].tone*=.86+(i%4)*.07;
  }
 }
 return faces;
}
const anatomyMesh=cigarMesh();
let anatomyAngle=.48, anatomyActive="", anatomyFields={}, anatomyPolygons=[];
function drawAnatomy(svg){
 const yaw=.40, pitch=-.24, roll=anatomyAngle, sy=Math.sin(yaw),cy=Math.cos(yaw);
 const cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
 const project=([x,y,z])=>{
  const yy=y*cr-z*sr,zz=y*sr+z*cr;
  const a=x*cy-zz*sy,b=x*sy+zz*cy;
  const py=yy*cp-b*sp, depth=yy*sp+b*cp, p=440/(440-depth);
  return [146+a*p,47-py*p,depth];
 };
 const colors={Wrapper:[151,75,45],Binder:[214,145,77],Filler:[235,185,107]};
 const surfaces=anatomyMesh.map(f=>{
  const ps=f.points.map(project);
  return {f,ps,depth:ps.reduce((sum,p)=>sum+p[2],0)/ps.length};
 }).sort((a,b)=>a.depth-b.depth);
 for(let i=0;i<surfaces.length;i++){
  const {f,ps}=surfaces[i], active=anatomyActive===f.role, known=!!anatomyFields[f.role]?.targets.length;
  const rgb=colors[f.role].map((v,i)=>Math.min(255,Math.round(v*(f.tone+.25)+(active?[23,24,17][i]:0))));
  const p=anatomyPolygons[i]||(anatomyPolygons[i]=document.createElementNS(svgNS,"polygon"));
  p.dataset.role=f.role;
  p.setAttribute("points",ps.map(a=>a.slice(0,2).map(x=>x.toFixed(2)).join(",")).join(" "));
  p.setAttribute("fill","rgb("+rgb.join(",")+")");
  p.setAttribute("stroke","rgb("+rgb.join(",")+")");
  p.setAttribute("stroke-width",".34");
  p.setAttribute("opacity",known?"1":".43");
  p.style.cursor=known?"pointer":"default";
  if(!p.parentNode)svg.append(p);
 }
}
function setupAnatomy(d){
 const panel=d.querySelector(".origin-anatomy"), svg=panel.querySelector("svg");
 const choose=role=>{
  const data=anatomyFields[role];
  if(data?.targets.length&&role!==anatomyActive)open(data.value,role,data.targets);
 };
 panel.querySelectorAll("[data-anatomy-role]").forEach(b=>b.onclick=()=>choose(b.dataset.anatomyRole));
 panel.querySelector(".origin-anatomy-turn").onclick=()=>{anatomyAngle+=Math.PI/3;drawAnatomy(svg)};
 let pointer=null;
 svg.addEventListener("pointerdown",e=>{
  if(!e.isPrimary||e.button!==0)return;
  pointer={id:e.pointerId,x:e.clientX,angle:anatomyAngle,role:e.target.dataset.role,moved:false};
  svg.setPointerCapture(e.pointerId);
 });
 svg.addEventListener("pointermove",e=>{
  if(pointer?.id!==e.pointerId)return;
  const dx=e.clientX-pointer.x;
  if(Math.abs(dx)>5)pointer.moved=true;
  if(pointer.moved){anatomyAngle=pointer.angle+dx*.019;drawAnatomy(svg);}
 });
 svg.addEventListener("pointerup",e=>{
  if(pointer?.id!==e.pointerId)return;
  const {moved,role}=pointer;pointer=null;
  if(!moved&&role)choose(role);
 });
 svg.addEventListener("pointercancel",()=>{pointer=null});
 svg.addEventListener("lostpointercapture",()=>{pointer=null});
}
function updateAnatomy(d,role){
 const panel=d.querySelector(".origin-anatomy");
 panel.hidden=!anatomyRoles.includes(role);
 if(panel.hidden)return;
 anatomyActive=role;
 anatomyFields={};
 document.querySelectorAll("#cdCard .cd-tobacco-row").forEach(row=>{
  const label=row.querySelector(".cd-card-label")?.textContent?.trim();
  if(!anatomyRoles.includes(label))return;
  const value=row.querySelector(".cd-tobacco-value")?.textContent?.trim()||"";
  anatomyFields[label]={value,targets:parse(value,label)};
 });
 panel.querySelectorAll("[data-anatomy-role]").forEach(b=>{
  const name=b.dataset.anatomyRole;
  b.disabled=!anatomyFields[name]?.targets.length;
  b.setAttribute("aria-pressed",String(name===role));
  b.title=b.disabled?"Origin not listed for this part":"Show "+name.toLowerCase()+" origin";
 });
 drawAnatomy(panel.querySelector("svg"));
}

function getDialog(){
 if(dialog)return dialog;
 dialog=document.createElement("dialog");dialog.id="origin-map-dialog";dialog.setAttribute("aria-label","Tobacco Origin");
 dialog.innerHTML='<div id="origin-map-canvas"></div><div class="origin-map-header"><button class="origin-map-close" type="button" aria-label="Close map">×</button></div><div class="origin-map-status" role="status">Loading terrain…</div><section class="origin-anatomy" aria-label="Interactive cigar cutaway" hidden><div class="origin-anatomy-heading"><span>Cigar anatomy <small>· Drag to rotate</small></span><button class="origin-anatomy-turn" type="button" aria-label="Rotate cigar" title="Rotate cigar">↻</button></div><svg viewBox="0 0 292 94" aria-hidden="true"></svg><div class="origin-anatomy-controls" role="group" aria-label="Choose a tobacco layer"><button type="button" data-anatomy-role="Wrapper">Wrapper</button><button type="button" data-anatomy-role="Binder">Binder</button><button type="button" data-anatomy-role="Filler">Filler</button></div></section>';
 document.body.append(dialog);setupAnatomy(dialog);dialog.querySelector(".origin-map-close").onclick=()=>dialog.close();
 dialog.addEventListener("close",()=>{selectionToken++;});
 return dialog;
}
function status(text){dialog.querySelector(".origin-map-status").textContent=text;}
function ensureMap(gl){
 if(mapReady)return mapReady;
 gl.accessToken=TOKEN;
 map=new gl.Map({container:"origin-map-canvas",style:"mapbox://styles/mapbox/satellite-streets-v12",center:[-80,15],zoom:4,pitch:28,bearing:0,attributionControl:true,projection:"mercator"});
 mapReady=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error("Terrain map timed out")),18000);
  map.once("load",()=>{
   clearTimeout(timer);
   try{map.addSource("origin-dem",{type:"raster-dem",url:"mapbox://mapbox.mapbox-terrain-dem-v1",tileSize:512,maxzoom:14});map.setTerrain({source:"origin-dem",exaggeration:1.5});}catch(e){console.warn("Terrain unavailable",e)}
   // Satellite coastal colors are baked in; cover water with the streets water polygon layer,
   // while leaving terrain, roads and labels intact.
   try{
     const style=map.getStyle(),water=style.layers.find(l=>l.type==="fill"&&l["source-layer"]==="water");
     if(water){map.setPaintProperty(water.id,"fill-color","#08111e");map.setPaintProperty(water.id,"fill-opacity",1);}
     else if(style.sources.composite){const before=style.layers.find(l=>l.type==="line"||l.type==="symbol");map.addLayer({id:"origin-water-mask",type:"fill",source:"composite","source-layer":"water",paint:{"fill-color":"#08111e","fill-opacity":1}},before?.id);}
   }catch(e){console.warn("Water masking unavailable",e);}
   map.addSource("origin-selection",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
   map.addLayer({id:"origin-fill",type:"fill",source:"origin-selection",paint:{"fill-color":"#49cde9","fill-opacity":0.48}});
   map.addLayer({id:"origin-outline-shadow",type:"line",source:"origin-selection",paint:{"line-color":"#126078","line-width":5.5,"line-opacity":0.9}});
   map.addLayer({id:"origin-outline",type:"line",source:"origin-selection",paint:{"line-color":"#86eaff","line-width":2.8,"line-opacity":1}});
   resolve(map);
  });
 });
 return mapReady;
}
function bounds(f){
 let xs=[],ys=[];function visit(a){if(typeof a[0]==="number"){xs.push(a[0]);ys.push(a[1]);}else a.forEach(visit)}
 visit(f.geometry.coordinates);
 return [[Math.min(...xs),Math.min(...ys)],[Math.max(...xs),Math.max(...ys)]];
}
async function open(value,role,targets){
 const d=getDialog();if(!d.open){anatomyAngle=.48;d.showModal();}updateAnatomy(d,role);status("Loading terrain…");

 const current=++selectionToken;
 try{
 const [data,gl]=await Promise.all([geo(),sdk()]);
 if(current!==selectionToken)return;
 const available=targets.map(t=>({...t,feature:data.features.find(f=>f.properties.code===t.code)})).filter(t=>t.feature);
 if(!available.length){status("No verified geographic location in this field.");return}
 await ensureMap(gl);if(current!==selectionToken)return;
 map.resize();
 popups.forEach(p=>p.remove());markers.forEach(m=>m.remove());popups=[];markers=[];
 const groups=[...new Map(available.map(item=>[item.code,{code:item.code,feature:item.feature,items:available.filter(t=>t.code===item.code)}])).values()];
 map.getSource("origin-selection").setData({type:"FeatureCollection",features:groups.map(g=>g.feature)});
 const extents=groups.map(g=>bounds(g.feature));
 const combined=[[Math.min(...extents.map(b=>b[0][0])),Math.min(...extents.map(b=>b[0][1]))],[Math.max(...extents.map(b=>b[1][0])),Math.max(...extents.map(b=>b[1][1]))]];
 const span=Math.max(combined[1][0]-combined[0][0],combined[1][1]-combined[0][1]);
 const zoom=span>60?2.3:span>25?3:span>11?3.6:span>5?4.4:4.6;
 const w=map.getContainer().clientWidth,h=map.getContainer().clientHeight;
 // Frame the complete geometry, including Indonesia's outlying islands, rather than centering on a single pin.
 map.jumpTo({pitch:0,bearing:0});
 map.fitBounds(combined,{padding:{top:Math.min(125,h*.20),bottom:anatomyRoles.includes(role)?Math.min(210,h*.40):Math.min(100,h*.16),left:Math.min(54,w*.13),right:Math.min(54,w*.13)},maxZoom:zoom,duration:0});
 const roleLabel=role==="Origin"?"Rolled in:":role.charAt(0).toUpperCase()+role.slice(1)+" from:";
 const labelGroups=groups.map(g=>({...g,center:g.items.length===1&&g.items[0].coords||g.feature.properties.label})).filter(g=>g.center&&Number.isFinite(g.center[0])&&Number.isFinite(g.center[1])).sort((a,b)=>map.project(a.center).y-map.project(b.center).y);
 labelGroups.forEach((g,i)=>{
   const center=g.center,name=g.feature.properties.name,regionNames=g.items.filter(x=>x.region).map(x=>x.region);
   const dot=document.createElement("div");dot.className="origin-map-dot";
   markers.push(new gl.Marker({element:dot,anchor:"center"}).setLngLat(center).addTo(map));
   const content=document.createElement("div"),heading=document.createElement("div"),caption=document.createElement("div"),emoji=document.createElement("span"),nameText=document.createElement("span");
   heading.className="origin-map-country";emoji.className="origin-map-flag";emoji.textContent=flag(g.code);emoji.setAttribute("aria-hidden","true");nameText.textContent=name;
   heading.append(nameText);
   caption.className="origin-map-caption";caption.textContent=roleLabel;
   content.className='origin-map-glass';content.append(caption,heading,emoji);
   if(regionNames.length){const region=document.createElement("div");region.className="origin-map-region";region.textContent=regionNames.join(" · ");content.append(region);}
   // Alternate label directions in a combined view to avoid covering neighboring callouts.
   const vertical=labelGroups.length>1&&i%2===1?"top":"bottom";
   const x=map.project(center).x,w=map.getContainer().clientWidth;
   const anchor=x<120?vertical+"-left":x>w-120?vertical+"-right":vertical;
   popups.push(new gl.Popup({closeButton:false,closeOnClick:false,anchor,offset:16,maxWidth:"220px"}).setLngLat(center).setDOMContent(content).addTo(map));
 });
 status("");
 }catch(e){if(current===selectionToken)status("Map unavailable. "+role+": "+value);}
}
const icon='<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><path d="M10 9v5" stroke-linecap="round"/><circle cx="10" cy="6" r=".65" fill="currentColor" stroke="none"/></svg>';
function enhance(root){
 root.querySelectorAll(".cd-tobacco-row,.cd-origin-inline").forEach(row=>{
   if(row.querySelector(".cd-origin-info"))return;
   const isOrigin=row.classList.contains("cd-origin-inline");
   const role=isOrigin?"Origin":row.querySelector(".cd-card-label")?.textContent?.trim();
   const value=isOrigin?row.querySelector(".cd-origin-inline-text")?.textContent?.replace(/^Rolled in\s*/i,""):row.querySelector(".cd-tobacco-value")?.textContent;
   const targets=parse(value,role);
   if(!targets.length)return;
   const b=document.createElement("button");b.type="button";b.className="cd-origin-info";b.setAttribute("aria-label","View "+role.toLowerCase()+" origin map: "+value);b.innerHTML=icon;
   b.onclick=e=>{e.stopPropagation();open(value,role,targets)};row.append(b);
 });
}
const root=document.getElementById("cdCard");if(root){enhance(root);new MutationObserver(()=>enhance(root)).observe(root,{childList:true,subtree:true});}
})();