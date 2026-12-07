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
 const s=norm(value).replace(/\b(cuban|habano|sumatra|connecticut|cameroon|ecuadorian|nicaraguan|dominican|honduran|mexican|brazilian|indonesian)\s*[- ]?seed\b/g,""), result=[];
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
let geoPromise, sdkPromise, map, popup, marker, mapReady, dialog, selectionToken=0;
const geo=()=>geoPromise||=(fetch(PATH).then(r=>{if(!r.ok)throw Error("Map boundary data unavailable");return r.json()}));
function sdk(){
 if(window.mapboxgl)return Promise.resolve(window.mapboxgl);
 return sdkPromise||=new Promise((resolve,reject)=>{
 const link=document.createElement("link");link.rel="stylesheet";link.href="https://api.mapbox.com/mapbox-gl-js/v3.11.0/mapbox-gl.css";document.head.append(link);
 const tag=document.createElement("script");tag.src="https://api.mapbox.com/mapbox-gl-js/v3.11.0/mapbox-gl.js";tag.onload=()=>resolve(window.mapboxgl);tag.onerror=reject;document.head.append(tag);
 });
}
function getDialog(){
 if(dialog)return dialog;
 dialog=document.createElement("dialog");dialog.id="origin-map-dialog";dialog.setAttribute("aria-label","Tobacco Origin");
 dialog.innerHTML='<div id="origin-map-canvas"></div><div class="origin-map-header"><span class="origin-map-title">Tobacco Origin</span><button class="origin-map-close" type="button" aria-label="Close map">×</button></div><div class="origin-map-choices"></div><div class="origin-map-status" role="status">Loading terrain…</div>';
 document.body.append(dialog);dialog.querySelector(".origin-map-close").onclick=()=>dialog.close();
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
   map.addSource("origin-selection",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
   map.addLayer({id:"origin-fill",type:"fill",source:"origin-selection",paint:{"fill-color":"#f5cf73","fill-opacity":0.12}});
   map.addLayer({id:"origin-outline",type:"line",source:"origin-selection",paint:{"line-color":"#ffdd92","line-width":2.4,"line-opacity":0.95}});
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
 const d=getDialog();if(!d.open)d.showModal();status("Loading terrain…");
 const box=d.querySelector(".origin-map-choices");box.replaceChildren();
 const current=++selectionToken;
 try{
 const [data,gl]=await Promise.all([geo(),sdk()]);
 if(current!==selectionToken)return;
 const available=targets.map(t=>({...t,feature:data.features.find(f=>f.properties.code===t.code)})).filter(t=>t.feature);
 if(!available.length){status("No verified geographic location in this field.");return}
 await ensureMap(gl);if(current!==selectionToken)return;
 map.resize();
 function choose(item){
  box.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.choice===item.code+(item.region||""))));
  const f=item.feature, name=f.properties.name, center=item.coords||f.properties.label;
  map.getSource("origin-selection").setData({type:"FeatureCollection",features:[f]});
  const b=bounds(f);
  if(center&&Number.isFinite(center[0])&&Number.isFinite(center[1])){
   // Wide context, not a close crop. Large countries retain broad country context.
   const span=Math.max(b[1][0]-b[0][0],b[1][1]-b[0][1]);
   const zoom=span>60?2.5:span>25?3.2:span>11?4:span>5?5:5.6;
   map.jumpTo({center,zoom,pitch:35,bearing:0});
   popup?.remove();marker?.remove();
   const dot=document.createElement("div");dot.className="origin-map-dot";
   marker=new gl.Marker({element:dot,anchor:"center"}).setLngLat(center).addTo(map);
   const content=document.createElement("div"),heading=document.createElement("div"),caption=document.createElement("div");
   heading.className="origin-map-country";heading.textContent=item.region||name;
   caption.className="origin-map-caption";caption.textContent=item.region?name+" • "+role:role==="Origin"?"Rolling country":role+" • Country";
   content.append(heading,caption);
   popup=new gl.Popup({closeButton:false,closeOnClick:false,anchor:"bottom",offset:13,maxWidth:"240px"}).setLngLat(center).setDOMContent(content).addTo(map);
  }
  status("");
 }
 if(available.length>1)available.forEach(item=>{
  const b=document.createElement("button");b.type="button";b.className="origin-map-choice";b.dataset.choice=item.code+(item.region||"");b.textContent=item.region||item.feature.properties.name;b.onclick=()=>choose(item);box.append(b)
 });
 choose(available[0]);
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