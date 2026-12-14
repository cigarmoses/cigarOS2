(() => {
"use strict";
const TOKEN="pk.eyJ1IjoiY2lnYXJzb2NpYWwiLCJhIjoiY21ianl5bHd1MGxicTJqcHdhb3dpZ3ZwNCJ9.ijIrVkm0sLmv9xApK1zxBw";
const PATH="/pos/cigars/origin-countries.geojson";
const originTint="#49cde9",originOpacity=.48,originStroke="#86eaff",originStrokeEdge="#126078";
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

const anatomyOutline="<svg class=\"origin-anatomy-outline\" viewBox=\"0 0 1000 139\" aria-hidden=\"true\"><g data-outline-role=\"Wrapper\"><path class=\"origin-anatomy-outline-edge\" d=\"M457 5H115C50 5 4 31 4 69S27 133 109 133H374Z\"/><path class=\"origin-anatomy-outline-core\" d=\"M457 5H115C50 5 4 31 4 69S27 133 109 133H374Z\"/></g><g data-outline-role=\"Binder\"><path class=\"origin-anatomy-outline-edge\" d=\"M457 5H655L526 133H374Z\"/><path class=\"origin-anatomy-outline-core\" d=\"M457 5H655L526 133H374Z\"/></g><g data-outline-role=\"Filler\"><path class=\"origin-anatomy-outline-edge\" d=\"M655 5H977Q992 5 993 22L996 104Q996 133 980 133H526Z\"/><path class=\"origin-anatomy-outline-core\" d=\"M655 5H977Q992 5 993 22L996 104Q996 133 980 133H526Z\"/></g></svg>";
const anatomyRoles=["Wrapper","Binder","Filler"];
let anatomyActive="", anatomyFields={};
function cutawayRole(x,y){
 const wrapperEdge=46-9*y;
 const fillerEdge=66-14*y;
 return x<wrapperEdge?"Wrapper":x<fillerEdge?"Binder":"Filler";
}
function setupAnatomy(d){
 const controls=d.querySelector(".origin-anatomy-controls");
 const art=d.querySelector(".origin-anatomy-art");
 controls.onclick=e=>{
  const b=e.target.closest('[data-anatomy-role]');
  if(!b)return;
  const rect=art.getBoundingClientRect();
  const inArt=e.detail>0&&rect.width>0&&rect.height>0&&e.clientY>=rect.top&&e.clientY<=rect.bottom;
  const role=inArt?cutawayRole(100*(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height):b.dataset.anatomyRole;
  const data=anatomyFields[role];
  if(data?.targets.length&&role!==anatomyActive)open(data.value,role,data.targets);
 };
}
function updateAnatomy(d,role){
 const panel=d.querySelector(".origin-anatomy");
 panel.hidden=!anatomyRoles.includes(role);
 if(panel.hidden)return;
 const heading=panel.querySelector(".origin-anatomy-name");
 const name=document.querySelector("#cdCard .cd-name")?.textContent?.trim()||"";
 const brand=document.querySelector("#cdCard .cd-brand")?.textContent?.trim()||"";
 const fullName=brand&&name&&name.toLowerCase()!==brand.toLowerCase()&&!name.toLowerCase().startsWith(brand.toLowerCase()+" ")?brand+" "+name:name||brand||"Cigar";
 const title=fullName.replace(/^COHIBA(?=\s|$)/,"Cohiba");
 heading.textContent=title;
 heading.title=title;
 fitAnatomyName(heading);
 anatomyActive=role;
 panel.dataset.active=role;
 anatomyFields={};
 document.querySelectorAll("#cdCard .cd-tobacco-row").forEach(row=>{
  const label=row.querySelector(".cd-card-label")?.textContent?.trim();
  if(!anatomyRoles.includes(label))return;
  const value=row.querySelector(".cd-tobacco-value")?.textContent?.trim()||"";
  anatomyFields[label]={value,targets:parse(value,label)};
 });
 panel.querySelectorAll("[data-anatomy-role]").forEach(b=>{
  const name=b.dataset.anatomyRole;
  const unavailable=!anatomyFields[name]?.targets.length;
  b.setAttribute("aria-disabled",String(unavailable));
  b.setAttribute("aria-pressed",String(name===role));
  b.title=unavailable?"Origin not listed for this part":"Show "+name.toLowerCase()+" origin";
 });

}

function fitAnatomyName(heading){
 heading.style.removeProperty("font-size");
 const natural=parseFloat(getComputedStyle(heading).fontSize);
 if(heading.clientWidth>0&&heading.scrollWidth>heading.clientWidth){
   heading.style.fontSize=Math.max(14,Math.floor(natural*heading.clientWidth/heading.scrollWidth))+"px";
 }
}
function getDialog(){
 if(dialog)return dialog;
 dialog=document.createElement("dialog");dialog.id="origin-map-dialog";dialog.setAttribute("aria-label","Tobacco Origin");
 dialog.innerHTML='<div id="origin-map-canvas"></div><div class="origin-map-header"><button class="origin-map-close" type="button" aria-label="Back" autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.5 19.5L8 12l7.5-7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div><div class="origin-map-status" role="status">Loading terrain…</div><section class="origin-anatomy" aria-label="Interactive cigar cutaway" hidden><h2 class="origin-anatomy-name"></h2><div class="origin-anatomy-cutaway" role="group" aria-label="Show tobacco origin by layer"><div class="origin-anatomy-art"><img src="/pos/cigars/origin-cutaway-v6.webp" width="1000" height="139" alt="" draggable="false" decoding="async"><i aria-hidden="true"></i>'+anatomyOutline+'</div><div class="origin-anatomy-controls">'+anatomyRoles.map(role=>'<button type="button" data-anatomy-role="'+role+'"><span>'+role+'</span></button>').join('')+'</div></div></section>';
 dialog.style.setProperty("--origin-tint",originTint);
 dialog.style.setProperty("--origin-opacity",originOpacity);
 dialog.style.setProperty("--origin-stroke",originStroke);
 dialog.style.setProperty("--origin-stroke-edge",originStrokeEdge);
 document.body.append(dialog);setupAnatomy(dialog);dialog.querySelector(".origin-map-close").onclick=()=>dialog.close();
 window.addEventListener("resize",()=>{const heading=dialog.querySelector(".origin-anatomy-name");if(dialog.open&&heading.clientWidth)fitAnatomyName(heading);});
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
   map.addLayer({id:"origin-fill",type:"fill",source:"origin-selection",paint:{"fill-color":originTint,"fill-opacity":originOpacity}});
   map.addLayer({id:"origin-outline-shadow",type:"line",source:"origin-selection",paint:{"line-color":originStrokeEdge,"line-width":5.5,"line-opacity":0.9}});
   map.addLayer({id:"origin-outline",type:"line",source:"origin-selection",paint:{"line-color":originStroke,"line-width":2.8,"line-opacity":1}});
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
 const d=getDialog();if(!d.open)d.showModal();updateAnatomy(d,role);status("Loading terrain…");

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
 const panel=d.querySelector(".origin-anatomy");
 const panelBottom=panel.hidden?0:panel.getBoundingClientRect().bottom-d.getBoundingClientRect().top;
 const bottomRoom=Math.min(groups.length>1?198:167,h*.33);
 map.fitBounds(combined,{padding:{top:Math.min(panelBottom+24,h*.45),bottom:bottomRoom,left:Math.min(54,w*.13),right:Math.min(54,w*.13)},maxZoom:zoom,duration:0});
 const roleLabel=role==="Origin"?"Rolled in:":role.charAt(0).toUpperCase()+role.slice(1)+" from:";
 const labelGroups=groups.map((g,i)=>({...g,south:extents[i][0][1],center:g.items.length===1&&g.items[0].coords||g.feature.properties.label})).filter(g=>g.center&&Number.isFinite(g.center[0])&&Number.isFinite(g.center[1])).sort((a,b)=>map.project([a.center[0],a.south]).y-map.project([b.center[0],b.south]).y);
 const occupied=[];
 const popupWidth=groups.length>1&&w<500?Math.min(154,Math.floor(w/2)-14):Math.min(220,w-28);
 labelGroups.forEach(g=>{
   const center=g.center,name=g.feature.properties.name,regionNames=g.items.filter(x=>x.region).map(x=>x.region);
   const dot=document.createElement("div");dot.className="origin-map-dot";
   markers.push(new gl.Marker({element:dot,anchor:"center"}).setLngLat(center).addTo(map));
   const content=document.createElement("div"),heading=document.createElement("div"),caption=document.createElement("div"),emoji=document.createElement("span"),nameText=document.createElement("span");
   heading.className="origin-map-country";emoji.className="origin-map-flag";emoji.textContent=flag(g.code);emoji.setAttribute("aria-hidden","true");nameText.textContent=name;
   heading.append(nameText);
   caption.className="origin-map-caption";caption.textContent=roleLabel;
   content.className='origin-map-glass';content.append(caption,heading,emoji);
   if(regionNames.length){const region=document.createElement("div");region.className="origin-map-region";region.textContent=regionNames.join(" · ");content.append(region);}
   // Start at the polygon's southern edge, not at the marker inside the country.
   const shore=[center[0],g.south],screen=map.project(shore);
   const popup=new gl.Popup({closeButton:false,closeOnClick:false,anchor:"top",offset:10,maxWidth:popupWidth+"px",className:groups.length>1?"origin-map-multiple":""}).setLngLat(shore).setDOMContent(content).addTo(map);
   const box=popup.getElement().querySelector(".mapboxgl-popup-content").getBoundingClientRect();
   const half=box.width/2,mid=Math.max(half+8,Math.min(w-half-8,screen.x)),left=mid-half,right=mid+half;
   let y=screen.y+10;
   for(const prev of occupied){
    if(left<prev.right+8&&right>prev.left-8&&y<prev.bottom+7&&y+box.height>prev.y-7)y=prev.bottom+7;
   }
   if(y+box.height>h-10&&screen.y+10+box.height<=h-10)y=screen.y+10;
   popup.setOffset({top:[mid-screen.x,y-screen.y]});
   occupied.push({left,right,y,bottom:y+box.height});
   popups.push(popup);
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
