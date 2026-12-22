(() => {
'use strict';
const $=id=>document.getElementById(id),api=window.CigarosPublicationLists,searchAPI=window.CigarosPublicationSearch;
let lists=[],index=[],publisher=null,shown=30,loading=false,request=0;
const pubs=api.publishers;
const text=v=>String(v??'').trim();
const el=(tag,cls,value)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
const isCuban=r=>valid(r.origin)?/\bcuba\b|^cuban$/i.test(text(r.origin)):/^(?:x|yes|true|1|y|cuban|cuba|🇨🇺)$/i.test(text(r.cuban));
function imageURL(raw){try{const u=new URL(raw,location.origin);return ['https:','http:'].includes(u.protocol)?u.href:null;}catch{return null;}}
function sourceURL(raw){try{const u=new URL(raw);return u.protocol==='https:'&&['cigaraficionado.com','cigarjournal.com','halfwheel.com'].some(h=>u.hostname===h||u.hostname.endsWith('.'+h))?u.href:null;}catch{return null;}}
      function visiblePhotoBounds(img){
        const width = img.naturalWidth, height = img.naturalHeight;
        const full = {x:0,y:0,width,height};
        try{
          // Remove transparent padding only, never leaf pixels or white backgrounds.
          // Downsample solely for bounds detection; the displayed image stays original.
          const scale = Math.min(1, 1400 / Math.max(width,height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.ceil(width*scale));
          canvas.height = Math.max(1, Math.ceil(height*scale));
          const ctx = canvas.getContext("2d", {willReadFrequently:true});
          if(!ctx) return full;
          ctx.drawImage(img,0,0,canvas.width,canvas.height);
          const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
          let left=canvas.width, right=-1, top=canvas.height, bottom=-1;
          for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++){
            if(pixels[(y*canvas.width+x)*4+3] > 0){
              left=Math.min(left,x); right=Math.max(right,x);
              top=Math.min(top,y); bottom=Math.max(bottom,y);
            }
          }
          if(right < left || bottom < top) return full;
          const sx=width/canvas.width, sy=height/canvas.height;
          const x=Math.max(0,Math.floor((left-1)*sx));
          const y=Math.max(0,Math.floor((top-1)*sy));
          const x2=Math.min(width,Math.ceil((right+2)*sx));
          const y2=Math.min(height,Math.ceil((bottom+2)*sy));
          return {x,y,width:x2-x,height:y2-y};
        }catch{
          // Cross-origin images without CORS remain usable, without alpha trimming.
          return full;
        }
      }

function horizontalPhoto(url,record){
 const frame=el('div','favorite-photo-link'),img=new Image();img.alt='';img.decoding='async';img.loading='lazy';
 img.addEventListener('load',()=>{
  const b=visiblePhotoBounds(img),portrait=b.height>b.width,raw=text(record.cigar_image_orientation||record.image_orientation).toLowerCase().replace(/[^a-z]+/g,' '),orientation=['head top','head bottom','head left','head right'].includes(raw)&&(['head top','head bottom'].includes(raw)===portrait)?raw:portrait?'head top':'head right',vertical=orientation==='head top'||orientation==='head bottom',ns='http://www.w3.org/2000/svg';
  const art=document.createElementNS(ns,'svg'),source=document.createElementNS(ns,'image');
  art.classList.add('favorite-photo-art');art.setAttribute('viewBox',`0 0 ${vertical?b.height:b.width} ${vertical?b.width:b.height}`);art.setAttribute('preserveAspectRatio','xMidYMid meet');art.setAttribute('aria-hidden','true');art.setAttribute('focusable','false');
  source.setAttribute('width',img.naturalWidth);source.setAttribute('height',img.naturalHeight);source.setAttribute('href',url);
  source.setAttribute('transform',orientation==='head top'?`matrix(0 1 -1 0 ${b.y+b.height} ${-b.x})`:orientation==='head bottom'?`matrix(0 -1 1 0 ${-b.y} ${b.x+b.width})`:orientation==='head left'?`matrix(-1 0 0 -1 ${b.x+b.width} ${b.y+b.height})`:`translate(${-b.x} ${-b.y})`);art.append(source);frame.replaceChildren(art);
 },{once:true});img.addEventListener('error',()=>frame.replaceChildren(el('span','publication-placeholder','Photo unavailable')),{once:true});img.src=url;frame.append(img);return frame;
}
const valid=value=>!!text(value)&&!/^(?:n\/?a|none|null|undefined|unknown|[—–-])$/i.test(text(value));
const chevron=()=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg','svg');
 n.setAttribute('viewBox','0 0 24 24');n.setAttribute('fill','none');n.setAttribute('stroke','currentColor');
 n.setAttribute('stroke-width','2');n.setAttribute('stroke-linecap','round');n.setAttribute('stroke-linejoin','round');
 const p=document.createElementNS(n.namespaceURI,'path');p.setAttribute('d','m6 9 6 6 6-6');n.append(p);return n;
};
const pub=()=>pubs.find(p=>p.id===publisher);
const allValue='all';
function route(push=false){
 const u=new URL(location.href);
 u.searchParams.delete('cubans');
 for(const [key,value] of [['publication',publisher],['year',$('year').value],['q',$('search').value.trim()]]) {
  if(value)u.searchParams.set(key,value);else u.searchParams.delete(key);
 }
 if(u.href!==location.href)history[push?'pushState':'replaceState'](null,'',u.pathname+u.search+u.hash);
}
function card(item,{winners=false,searching=false,grouped=false}={}){
 const a=item.awards[0],r=a.record||item.record;
 const root=el('details','publication-row'),summary=el('summary','publication-card-link publication-card-summary'),meta=el('div','publication-meta');
 const showOne=winners||a.rank===1||!searching||item.awards.length<2;
 if(grouped){root.classList.add('search-award-row');meta.append(el('span','search-award-year',String(a.year)+(a.isTie?' · Tie':'')));}
 const rank=winners?String(a.year):a.rankLabel.replace(/^#/,'No. ');
 if(!grouped&&showOne){
  meta.append(el('span','publication-year',rank));
  if(!winners)meta.append(el('span','publication-rank',a.year));
 }else if(!grouped){
  meta.append(el('span','publication-rank',item.awards.map(x=>x.rankLabel+' · '+x.year).join(' / ')));
 }
 summary.append(meta);
 const photoPath=r.cigar_img||r.cigar_image||r.image;
 const photo=photoPath&&imageURL(photoPath);
 if(photo)summary.append(horizontalPhoto(photo,r));
 else{const holder=el('div','favorite-photo-link');holder.append(el('span','publication-placeholder','Photo unavailable'));summary.append(holder);}
 const cleanName=value=>grouped?text(value).replace(/🏆/gu,'').replace(/\s{2,}/g,' ').trim():text(value);
 const title=el(grouped?'h4':'h2','publication-name'),brand=cleanName(r.brand),full=cleanName(r.__publishedName||r.cigar||r.line||'Unknown cigar');
 const words=brand?full.split(/\s+/):[];
 const norm=v=>v.normalize('NFD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]/gu,'').toLowerCase();
 let product=full;
 if(brand){
  for(let i=1;i<words.length;i++){if(norm(words.slice(0,i).join(' '))===norm(brand)){product=words.slice(i).join(' ');break;}}
  title.append(el('span','publication-cigar-brand',(isCuban(r)?'🇨🇺 ':'')+brand.replace(/\s*\(Cuban\)\s*$/i,'')));
 }else title.classList.add('publication-name-unsplit');
 if(!brand||norm(product)!==norm(brand))title.append(el('span','publication-cigar-name',product));
 const toggle=el('span','publication-expand');toggle.setAttribute('aria-hidden','true');toggle.append(chevron());
 summary.append(title,toggle);root.append(summary);
 const panel=el('div','publication-details'),specs=el('div','publication-specs');
 const groups=[
  ['measurements',[['Ring',r.ring],['Length',r.length],['Vitola',r.vitola]]],
  ['profile',[['Wrapper shade',r.wrapper_shade],['Strength',r.strength]]],
  ['tobaccos',[['Wrapper',r.wrapper],['Binder',r.binder],['Filler',r.filler]]],
  ['origin',[['Rolled in (origin)',r.origin]]],
  ['construction',[['Shape',r.shape],...(/^(?:x|yes|y|true|1|✓|✔)$/i.test(text(r.box_pressed))?[['Box-pressed','Yes']]:[])]]
 ];
 for(const [name,fields] of groups){
  const dl=el('dl','publication-spec-group'+(name==='tobaccos'?' publication-tobacco-block':''));dl.dataset.specRow=name;
  for(const [label,value] of fields){
   const tile=el('div','publication-spec-item'+(name==='tobaccos'?'':' publication-spec-tile'));tile.dataset.spec=label;
   tile.append(el('dt','',label),el('dd','',valid(value)?value:'—'));dl.append(tile);
  }
  specs.append(dl);
 }
 panel.append(specs);
 const current=a.publisherId==='ca'&&a.year===2026;
 if(current&&/^\d{2,3}$/.test(text(r.cigar_aficionado_top_25_rating)))panel.append(el('p','publication-detail-note','Cigar Aficionado rating: '+r.cigar_aficionado_top_25_rating));
 if(r.cigar_journal_tasting_notes||r.excerpt)panel.append(el('p','publication-detail-note',r.cigar_journal_tasting_notes||r.excerpt));
 const source=sourceURL(a.sourceUrl);
 if(source){const link=el('a','publication-source','View original ranking ↗');link.href=source;link.target='_blank';link.rel='noopener noreferrer';panel.append(link);}
 root.append(panel);return root;
}
function groupAwards(items){
 const order=new Map(pubs.map((p,i)=>[p.id,i]));
 const seen=new Set(),rows=[];
 for(const item of items)for(const award of item.awards){
  const key=String(item.id)+'|'+award.publisherId+'|'+award.year+'|'+award.rank;
  if(seen.has(key))continue;seen.add(key);
  rows.push({record:award.record||item.record,awards:[award],id:item.id});
 }
 const name=item=>text(item.record.__publishedName||item.record.cigar||item.record.brand);
 return rows.sort((a,b)=>a.awards[0].rank-b.awards[0].rank||
  (order.get(a.awards[0].publisherId)??99)-(order.get(b.awards[0].publisherId)??99)||
  b.awards[0].year-a.awards[0].year||name(a).localeCompare(name(b),'en',{numeric:true,sensitivity:'base'})||
  String(a.id).localeCompare(String(b.id)));
}
function ordinal(rank){
 const n=Number(rank);return n+([11,12,13].includes(n%100)?'th':({1:'st',2:'nd',3:'rd'}[n%10]||'th'));
}
function renderGroupedAwards(rows){
 let rankSection=null,outletSection=null,rank=null,outlet=null;
 const fragment=document.createDocumentFragment();
 for(const item of rows){
  const a=item.awards[0];
  if(rank!==a.rank){
   rank=a.rank;outlet=null;rankSection=el('section','search-rank-section');
   rankSection.append(el('h2','search-rank-title',ordinal(rank)+' place'));
   fragment.append(rankSection);
  }
  if(outlet!==a.publisherId){
   outlet=a.publisherId;outletSection=el('section','search-outlet-section');
   const label=pubs.find(p=>p.id===outlet)?.name||outlet;
   outletSection.append(el('h3','search-outlet-title',outlet==='consensus'?'Halfwheel':label));
   const group=el('div','search-outlet-rows');outletSection.append(group);
   rankSection.append(outletSection);
  }
  outletSection.lastElementChild.append(card(item,{grouped:true,searching:true}));
 }
 return fragment;
}
function updateYears(value){
 const years=[...new Set(lists.filter(l=>l.kind==='annual'&&(!publisher||l.publisherId===publisher)).map(l=>l.year))].sort((a,b)=>b-a);
 $('year').replaceChildren(new Option('All years',allValue),new Option('No. 1s','winners'),...years.map(y=>new Option(String(y),String(y))));
 $('year').value=[...$('year').options].some(o=>o.value===value)?value:(publisher&&!$('search').value.trim()&&years.length?String(years[0]):allValue);
}
function render(){
 const searching=!!$('search').value.trim(),active=searching||!!publisher,year=$('year').value,winners=year==='winners',cfg=pub();
 const list=!searching&&cfg&&year!==allValue?lists.find(l=>l.id==='pub:'+publisher+':'+year):null;
 $('publications').hidden=active;$('publicationFilters').hidden=!searching;$('browse').hidden=!active;
 $('back').setAttribute('aria-label',active?'Back to publications':'Back to Cigar Social');$('backLabel').hidden=!active;
 $('landing-title').hidden=active;$('searchBar').hidden=!!cfg&&!searching;
 document.body.classList.toggle('rankings-search-mode',searching);
 const cleanWinner=!!cfg&&winners&&!searching&&['ca','cj'].includes(cfg.id);
 document.body.classList.toggle('publication-clean-header',cleanWinner);
 const annual=list?.kind==='annual';
 document.body.classList.toggle('annual-ranking',annual);
 document.body.classList.toggle('publication-no-summary',annual);
 $('summary').classList.toggle('sr-only',annual);
 $('summary').hidden=cleanWinner||(!annual&&!!list&&cfg.id==='consensus');
 $('publicationHeading').classList.toggle('sr-only',cleanWinner);
 $('publicationLogo').hidden=!cfg||searching;$('publicationLogo').parentElement.hidden=searching||(!cfg&&!cleanWinner);
 if(cfg){$('publicationLogo').src=window.CigarosPublicationLogos[cfg.id]||cfg.logo;$('publicationLogo').alt=cfg.name;$('publicationLogo').dataset.publication=cfg.id;}
 const logoBar=$('publicationLogo').parentElement,host=cleanWinner?logoBar:$('selectionHost');
 if(!$('yearPicker').querySelector('svg')){const icon=chevron();icon.setAttribute('aria-hidden','true');$('yearPicker').prepend(icon);}
 if($('yearPicker').parentElement!==host)host.append($('yearPicker'));
 $('yearPicker').classList.toggle('logo-picker',cleanWinner);
 if(annual){
  $('publicationName').replaceChildren(el('span','','Top 25 of'),document.createTextNode(' '),el('span','',list.year));
 }else $('publicationName').textContent=searching?'Search results':list?.title||(winners?'No. 1s':year===allValue?(cfg?'All years':'Search results'):year);
 $('searchYearLabel').textContent=year===allValue?'All years':winners?'No. 1s':year;
 $('publicationDescription').textContent=list?.description||'';
 $('publicationDescription').hidden=annual||!list?.description;
 if(!active){$('results').replaceChildren();$('summary').textContent='';return;}
 let results;
 if(list){results=list.entries.map(a=>({record:a.record,awards:[a]}));}
 else{
  let matches=searching?searchAPI.search(index,$('search').value):index;
  matches=matches.map(item=>({...item,awards:item.awards.filter(a=>year===allValue||(winners?a.rank===1:String(a.year)===year))})).filter(item=>item.awards.length);
  const view=searchAPI.rankResults(matches,pubs,publisher||'all');results=view.results;
  for(const b of $('publicationFilters').children){const id=b.dataset.publication,count=view.counts?.[id]||0;b.querySelector('strong').textContent=count;b.setAttribute('aria-pressed',String((publisher||'all')===id));}
  if(winners)results.sort((a,b)=>b.bestYear-a.bestYear);
 }
 if(searching){
  const rows=groupAwards(results);
  $('summary').textContent=results.length+' cigar'+(results.length===1?'':'s')+' · '+rows.length+' ranking'+(rows.length===1?'':'s');
  $('results').replaceChildren(renderGroupedAwards(rows.slice(0,shown)));
  if(!rows.length)$('results').append(el('p','search-empty','No cigars match these filters.'));
  $('more').hidden=rows.length<=shown;
  return;
 }
 const type=cfg?.id==='consensus'?'blend':'cigar';
 $('summary').textContent=results.length+' '+type+(results.length===1?'':'s')+(list?.year?' · '+list.year:'');
 $('results').replaceChildren(...results.slice(0,shown).map(item=>card(item,{winners,searching})));
 if(!results.length)$('results').append(el('p','','No cigars match these filters.'));
 $('more').hidden=results.length<=shown;
}
function choose(id,{restore=false,keepYear=false}={}){
 const u=new URL(location.href);publisher=pubs.some(p=>p.id===id)?id:null;shown=30;
 if(restore)$('search').value=u.searchParams.get('q')||'';
 updateYears(restore?u.searchParams.get('year')||'':keepYear?$('year').value:'');
 if(!restore)route(true);
 render();
}
async function load(){
 if(loading)return;loading=true;const seq=++request;$('status').hidden=false;$('status').textContent='Loading rankings…';$('retry').hidden=true;
 try{
  const res=await fetch('/.netlify/functions/rankings-data',{cache:'no-store',credentials:'omit'});
  if(seq!==request)return;
  if(!res.ok)throw Error('Rankings could not be loaded. Please try again.');
  const data=await res.json();
  lists=api.build(data.rows).lists;index=searchAPI.build(lists,pubs,data.rows);
  $('viewer').hidden=false;$('status').hidden=true;choose(new URL(location.href).searchParams.get('publication'),{restore:true});
 }catch(e){if(seq!==request)return;$('status').textContent=e.message;$('retry').hidden=false;}
 finally{loading=false;}
}
for(const p of pubs){
 const b=el('button');b.type='button';b.setAttribute('aria-label',p.name);const img=el('img','publication-logo');
 img.src=window.CigarosPublicationLogos[p.id]||p.logo;img.alt=p.name;img.dataset.publication=p.id;
 b.append(img,el('span','arrow','›'));b.onclick=()=>choose(p.id);$('publications').append(b);
}
$('back').onclick=()=>{if(publisher||$('search').value.trim()){$('search').value='';choose(null);}else{location.assign('https://cigarsocial.allstarcigars.com/');}};
$('retry').onclick=load;
$('year').addEventListener('change',()=>{shown=30;route(true);render();});
$('search').addEventListener('input',()=>{shown=30;if(!$('search').value.trim())publisher=null;updateYears($('search').value.trim()?$('year').value:'');route();render();});
for(const [id,label] of [['all','All'],...pubs.map(p=>[p.id,p.id==='consensus'?'Halfwheel':p.id==='ca'?'Aficionado':'Journal'])]){
 const b=el('button','publication-filter');b.type='button';b.dataset.publication=id;b.append(el('span','',label),el('strong','','0'));
 b.setAttribute('aria-label',id==='all'?'All publications':pubs.find(p=>p.id===id)?.name||label);
 b.onclick=()=>choose(id==='all'?null:id,{keepYear:true});$('publicationFilters').append(b);
}
$('more').onclick=()=>{shown+=30;render();};
window.addEventListener('popstate',()=>choose(new URL(location.href).searchParams.get('publication'),{restore:true}));
load();
})();
