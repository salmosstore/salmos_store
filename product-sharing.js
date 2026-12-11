(() => {
  'use strict';

  async function copyUrl(url){
    try{
      await navigator.clipboard.writeText(url);
      return;
    }catch{
      const focused=document.activeElement;
      const host=focused?.closest('dialog[open]')||document.body;
      const field=document.createElement('textarea');
      field.value=url;
      field.readOnly=true;
      field.tabIndex=-1;
      field.style.cssText='position:fixed;top:0;left:0;opacity:0;pointer-events:none';
      host.appendChild(field);
      try{
        field.select();
        field.setSelectionRange(0,url.length);
        if(document.execCommand?.('copy'))return;
      }catch{}
      finally{
        field.remove();
        focused?.focus({preventScroll:true});
      }
      throw new Error('No se pudo copiar el enlace.');
    }
  }

  function urlFor(product,apiBase){
    const slug=String(product?.slug||'').trim();
    if(!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(slug))throw new Error('El enlace del producto no está disponible.');
    return new URL('/'+slug,apiBase||location.origin).href;
  }

  function isMobile(){
    return navigator.userAgentData?.mobile ??
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent||'') ||
        (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1));
  }

  async function share(product,{apiBase,copyOnly=false}={}){
    const url=urlFor(product,apiBase);
    const data={url};
    if(!copyOnly&&isMobile()&&navigator.share){
      try{
        if(!navigator.canShare||navigator.canShare(data)){
          await navigator.share(data);
          return 'shared';
        }
      }catch(error){
        if(error?.name==='AbortError')return 'cancelled';
      }
    }
    await copyUrl(url);
    return 'copied';
  }

  window.SalmosProductSharing={share,copyUrl};
})();
