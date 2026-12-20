(() => {
  const root=document.documentElement, media=window.matchMedia('(prefers-color-scheme: dark)');
  function saved(){try{return localStorage.getItem('theme');}catch{return null;}}
  function apply(theme){root.dataset.theme=theme==='dark'?'dark':'light';document.getElementById('theme-toggle')?.setAttribute('aria-pressed',String(root.dataset.theme==='dark'));}
  const sync=()=>apply(saved() || (media.matches?'dark':'light'));
  sync();
  media.addEventListener('change',sync);
  window.addEventListener('storage',event=>{if(event.key==='theme'||event.key===null)sync();});
  document.addEventListener('DOMContentLoaded',()=>{
    sync();
    document.getElementById('theme-toggle').addEventListener('click',()=>{
      const next=root.dataset.theme==='dark'?'light':'dark';
      try{localStorage.setItem('theme',next);}catch{}
      apply(next);
    });
  });
})();
