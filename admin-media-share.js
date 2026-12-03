/* Placas bíblicas y archivos para compartir desde Administración. */
(() => {
  'use strict';
  const safeName=value=>(value||'SALMOS').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[ .]+$/g,'');
  const download=file=>{
    const link=document.createElement('a'),url=URL.createObjectURL(file);
    link.href=url;link.download=file.name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  };
  const image=src=>new Promise((resolve,reject)=>{const img=new Image();img.crossOrigin='use-credentials';img.onload=()=>resolve(img);img.onerror=()=>reject(Error('No se pudo abrir la imagen.'));img.src=src;});
  const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No se pudo preparar la imagen.')),'image/png'));
  function modal(title){
    const dialog=document.createElement('dialog');dialog.className='admin-media-dialog';
    const head=document.createElement('header'),heading=document.createElement('h2'),close=document.createElement('button');
    heading.textContent=title;close.type='button';close.textContent='×';close.setAttribute('aria-label','Cerrar');
    close.onclick=()=>dialog.close();head.append(heading,close);dialog.append(head);
    dialog.addEventListener('click',event=>{if(event.target===dialog){const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)dialog.close();}});
    dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();return dialog;
  }
  function share(files,status,text=''){
    if(!navigator.share||navigator.canShare&&!navigator.canShare({files})){
      status.textContent='Este navegador no permite compartir archivos. Descargalos y adjuntalos en WhatsApp.';return;
    }
    // The files are ready before this click, preserving the browser's share gesture.
    try{Promise.resolve(navigator.share({files,...(text?{text}:{})})).catch(error=>{
      status.textContent=error.name==='AbortError'?'Envío cancelado.':'No se pudo compartir. Podés descargar el archivo.';
    });}catch{status.textContent='No se pudo abrir Compartir. Podés descargar los archivos.';}
  }
  function lines(ctx,text,width){
    const result=[];
    for(const paragraph of text.split('\n')){
      let line='';for(const word of paragraph.split(/\s+/).filter(Boolean)){
        const next=line?line+' '+word:word;
        if(line&&ctx.measureText(next).width>width){result.push(line);line=word;}else line=next;
      }if(line)result.push(line);
    }return result;
  }
  function openPassage(text,reference,options={}){
    return window.SalmosPassageEditor.open(text,reference,{...options,modal,image,png,share,download,lines,safeName});
  }
  async function designFile(asset,quality,apiUrl){
    const response=await fetch(apiUrl('/api/admin/design-assets/'+Number(asset.id)+'/file'),{credentials:'include',redirect:'manual'});
    if(!response.ok||response.type==='opaqueredirect')throw Error('No se pudo abrir el diseño. Revisá tu sesión.');
    let blob=await response.blob(),name=safeName(asset.file_name||asset.name||'Diseño');
    const header=new Uint8Array(await blob.slice(0,8).arrayBuffer()),isPng=[137,80,78,71,13,10,26,10].every((byte,index)=>header[index]===byte);
    if(String(asset.mime_type||blob.type).startsWith('image/')&&!(quality==='original'&&isPng)){
      const url=URL.createObjectURL(blob);
      try{const img=await image(url),canvas=document.createElement('canvas'),scale=quality==='light'?Math.min(1,1200/Math.max(img.width,img.height)):1;
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        blob=quality==='light'?await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('No se pudo preparar la imagen liviana.')),'image/webp',.82)):await png(canvas);
        name=name.replace(/\.[^.]+$/,'')+(blob.type==='image/webp'?'.webp':'.png');
      }finally{URL.revokeObjectURL(url);}
    }
    return new File([blob],name,{type:blob.type||asset.mime_type||'application/octet-stream'});
  }
  function openDesignFiles(assets,{apiUrl,sharing=true}={}){
    if(!assets.length)return;
    const dialog=modal(sharing?'Compartir diseños':'Descargar diseños'),body=document.createElement('div');body.className='admin-media-body';
    const label=document.createElement('label'),select=document.createElement('select'),status=document.createElement('p'),footer=document.createElement('footer'),send=document.createElement('button'),save=document.createElement('button');
    label.textContent='Calidad';select.className='select';select.add(new Option('Buena calidad · tamaño original','original'));select.add(new Option('Liviana · WebP hasta 1200 px','light'));label.append(select);
    const list=document.createElement('ul');for(const asset of assets){const item=document.createElement('li');item.textContent=asset.name||asset.file_name||'Diseño';list.append(item);}
    status.setAttribute('role','status');send.textContent='Compartir';send.className='btn btn-primary';save.textContent=assets.length>1?'Descargar archivos':'Descargar';save.className='btn btn-ghost';send.hidden=!sharing;footer.append(send,save);body.append(label,list,status);dialog.append(body,footer);
    let files=[],turn=0;
    async function prepare(){const current=++turn;send.disabled=save.disabled=true;status.textContent='Preparando '+assets.length+' archivo(s)…';
      try{const result=[];for(const asset of assets)result.push(await designFile(asset,select.value,apiUrl));if(current!==turn||!dialog.open)return;files=result;send.disabled=save.disabled=false;status.textContent=files.length+' archivo(s) listo(s). La transparencia se conserva.';}
      catch(error){if(current===turn)status.textContent=error.message;}
    }
    select.onchange=prepare;send.onclick=()=>share(files,status);save.onclick=()=>files.forEach(download);void prepare();return dialog;
  }
  window.SalmosAdminMedia={openPassage,openDesignFiles};
})();
