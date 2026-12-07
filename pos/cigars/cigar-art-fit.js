/* Analyze alpha bounds; display the original img at its natural aspect ratio. */
(() => {
  const card=document.querySelector('#cdCard'); if(!card)return;
  let img=null,frame=null,raf=0;const cache=new Map();
  const schedule=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;fit()});};
  const observer=new ResizeObserver(schedule);
  const bounds=(image)=>{
    const key=image.currentSrc||image.src;
    if(cache.has(key))return cache.get(key);
    const w=image.naturalWidth,h=image.naturalHeight;
    let box={x:0,y:0,w:1,h:1};
    try{
      const scale=Math.min(1,1024/Math.max(w,h));
      const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(w*scale));cv.height=Math.max(1,Math.round(h*scale));
      const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0,cv.width,cv.height);
      const data=ctx.getImageData(0,0,cv.width,cv.height).data;
      let x0=cv.width,y0=cv.height,x1=-1,y1=-1;
      for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++)if(data[(y*cv.width+x)*4+3]>=16){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}
      if(x1>=x0&&y1>=y0){
        x0=Math.max(0,x0-2);y0=Math.max(0,y0-2);x1=Math.min(cv.width-1,x1+2);y1=Math.min(cv.height-1,y1+2);
        box={x:x0/cv.width,y:y0/cv.height,w:(x1-x0+1)/cv.width,h:(y1-y0+1)/cv.height};
      }
    }catch(e){/* Cross-origin images fall back to full-frame contain. */}
    cache.set(key,box);return box;
  };
  function fit(){
    if(!img||!frame||!img.complete||!img.naturalWidth)return;
    const r=frame.getBoundingClientRect(),dock=document.querySelector('.cd-bottom-dock');
    const vv=window.visualViewport;
    const bottom=Math.min(vv?vv.offsetTop+vv.height:innerHeight,dock?dock.getBoundingClientRect().top-8:innerHeight-72);
    // Use document position so scrolling does not change the original sizing.
    const top=r.top+window.scrollY;const available=Math.max(80,bottom+window.scrollY-top);
    const box=bounds(img),w=img.naturalWidth,h=img.naturalHeight;
    const maxH=Math.min(frame.clientHeight,available,620);
    if(!frame.clientWidth||maxH<=0)return;
    const s=Math.min((frame.clientWidth-6)/(w*box.w),maxH/(h*box.h));
    if(!Number.isFinite(s)||s<=0)return;
    const visibleW=w*box.w*s,visibleH=h*box.h*s;
    img.dataset.artFit='true';
    Object.assign(img.style,{width:w*s+'px',height:h*s+'px',left:(frame.clientWidth-visibleW)/2-w*box.x*s+'px',top:Math.max(0,(maxH-visibleH)/2)-h*box.y*s+'px'});
  }
  function bind(){
    const next=card.querySelector('#cdStickImage');
    if(next===img)return;
    if(img)img.removeEventListener('load',schedule);
    if(frame)observer.unobserve(frame);
    img=next;frame=img?.closest('.cd-left')||null;
    if(frame)observer.observe(frame);
    if(img)img.addEventListener('load',schedule);
    schedule();
  }
  new MutationObserver(bind).observe(card,{childList:true,subtree:true});
  window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);
  bind();
})();