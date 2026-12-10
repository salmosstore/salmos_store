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

  async function share(product,{apiBase,copyOnly=false}={}){
    const id=Number(product.id);
    if(!Number.isSafeInteger(id)||id<=0)throw new Error('El enlace del producto no está disponible.');
    const url=new URL('/api/share/producto/'+id,apiBase||location.origin).href;
    const name=product.name||'Producto';
    const title=name+' · SALMOS';
    const verse=[product.verse_text,product.verse_reference].filter(Boolean).join(' · ');
    const text=['Mirá '+name+' en SALMOS',verse].filter(Boolean).join('\n\n');
    const data={title,text,url};
    if(!copyOnly&&navigator.share){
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
