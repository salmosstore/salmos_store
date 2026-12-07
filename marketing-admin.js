/* SALMOS · conexión del estudio con el panel. */
(() => {
  'use strict';
  if(window.SalmosMarketing)return;
  const studioURL=new URL('marketing/reels.html?v=50.26',document.currentScript?.src||document.baseURI);
  let dialog,iframe,closeButton,pending=null,ready=false,closeRequest=null;
  function requestClose(){
    if(!ready){dialog.close();return;}
    if(closeRequest)return;
    const id=crypto.randomUUID();
    closeButton.disabled=true;closeButton.textContent='Volviendo al panel…';
    const timer=setTimeout(()=>finishClose(id,'Guardado pendiente · Reintentar'),12000);
    closeRequest={id,timer};
    iframe.contentWindow.postMessage({type:'salmos-marketing-save-before-close',id},location.origin);
  }
  function finishClose(id,error,cancelled=false){
    if(closeRequest?.id!==id)return;
    clearTimeout(closeRequest.timer);closeRequest=null;
    closeButton.disabled=false;closeButton.textContent=error?'Volver al panel · Reintentar':'Volver al panel ×';
    closeButton.title=error||'';
    if(!error&&!cancelled)dialog.close();
  }
  function ensure(){if(dialog)return;dialog=document.createElement('dialog');dialog.id='salmosMarketingDialog';dialog.style.cssText='width:calc(100vw - 12px);max-width:calc(100vw - 12px);height:calc(100dvh - 12px);max-height:calc(100dvh - 12px);padding:0;border:0;border-radius:16px;overflow:hidden;background:#f3f1eb;';const shell=document.createElement('div');shell.style.cssText='height:100%;display:flex;flex-direction:column';const bar=document.createElement('div');bar.style.cssText='display:flex;justify-content:space-between;align-items:center;background:#71314e;color:#fff0f7;padding:8px 17px;font:12px Arial;';bar.textContent='SALMOS · Marketing y reels';const close=closeButton=document.createElement('button');close.type='button';close.textContent='Volver al panel ×';close.style.cssText='border:1px solid #d98db0;border-radius:8px;padding:8px 13px;background:#a24973;color:#fff;cursor:pointer';close.onclick=requestClose;bar.append(close);iframe=document.createElement('iframe');iframe.title='Estudio de contenido SALMOS';iframe.src=studioURL.href;iframe.allow='microphone; autoplay; local-network-access';iframe.style.cssText='flex:1;width:100%;border:0;min-height:0';shell.append(iframe);dialog.append(shell);document.body.append(dialog);dialog.addEventListener('cancel',event=>{event.preventDefault();requestClose();});dialog.addEventListener('close',()=>iframe.contentWindow?.postMessage({type:'salmos-marketing-home'},location.origin));}
  function send(payload){pending=payload;if(ready&&pending){iframe.contentWindow.postMessage({type:'salmos-marketing-composition',payload:pending},location.origin);pending=null;}}
  function open(payload=null){ensure();if(!dialog.open)dialog.showModal();if(payload)send(payload);else if(ready)iframe.contentWindow.postMessage({type:'salmos-marketing-home'},location.origin);}
  window.SalmosMarketing={open};
  window.addEventListener('message',async event=>{if(!iframe||event.source!==iframe.contentWindow||event.origin!==location.origin)return;const d=event.data;if(d?.type==='salmos-marketing-close-ready'){finishClose(d.id,d.error,d.cancelled);return;}if(d?.type==='salmos-marketing-close'){requestClose();return;}if(d?.type==='salmos-marketing-ready'){ready=true;if(pending)send(pending);return;}if(d?.type!=='salmos-marketing-request')return;try{const bridge=window.SalmosMarketingBridge;if(!bridge)throw new Error('Falta la conexión de Producción. Actualizá admin.js con el archivo del paquete.');let payload;if(d.action==='composition')payload=await bridge.composition();else if(d.action==='catalog')payload=await bridge.catalog();else if(d.action==='backgrounds')payload=await bridge.backgrounds();else if(d.action==='background')payload=await bridge.background(Number(d.assetId));else if(d.action==='product')payload=await bridge.product(Number(d.productId),Number(d.imageId),d.mode);else if(d.action==='productViews')payload=await bridge.productViews(Number(d.productId));else if(d.action==='appearance')payload=await bridge.appearance();else if(d.action==='assets')payload=await bridge.assets(d.kind);else if(d.action==='asset')payload=await bridge.asset(d.kind,Number(d.assetId));else throw new Error('Acción no disponible.');iframe.contentWindow.postMessage({type:'salmos-marketing-response',id:d.id,payload},location.origin);}catch(e){iframe.contentWindow.postMessage({type:'salmos-marketing-response',id:d.id,error:e.message},location.origin);}});
  function addButtons(){const nav=document.querySelector('.admin-nav');if(nav&&!nav.querySelector('[data-salmos-marketing-nav]')){const b=document.createElement('button');b.type='button';b.className='admin-nav-btn';b.dataset.salmosMarketingNav='';b.title='Marketing y reels';b.setAttribute('aria-label','Marketing y reels');b.innerHTML='<span aria-hidden="true">▶</span><span>Marketing y reels</span>';b.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();open();});nav.append(b);}const head=document.querySelector('#productionDialog .dialog-head');if(head&&!head.querySelector('[data-salmos-create-reel]')){const b=document.createElement('button');b.type='button';b.className='btn btn-ghost';b.dataset.salmosCreateReel='';b.textContent='▶ Crear reel';b.title='Traer esta vista con y sin estampa';b.onclick=async()=>{b.disabled=true;const old=b.textContent;b.textContent='Preparando…';try{if(!window.SalmosMarketingBridge)throw new Error('Actualizá admin.js con la conexión del paquete.');const payload=await window.SalmosMarketingBridge.composition();open(payload);}catch(e){alert(e.message);}finally{b.disabled=false;b.textContent=old;}};head.insertBefore(b,head.lastElementChild);}}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addButtons);else addButtons();
})();
