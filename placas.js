/* Shared public plates and their administration. No product/catalog mutations. */
(() => {
  'use strict';
  const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const btn=(text,fn)=>{const b=el('button','',text);b.type='button';b.onclick=fn;return b;};
  const base=()=>String(window.SALMOS_CONFIG?.API_BASE_URL||'').replace(/\/$/,'');
  async function api(path,options={}){const r=await fetch(base()+path,{credentials:'include',...options});let d;try{d=await r.json();}catch{throw Error('No se pudo abrir la galería de placas.');}if(!r.ok)throw Error(d.error||'No se pudo completar la acción.');return d;}
  function device(){try{let id=localStorage.getItem('salmos-plate-device');if(!id){id=crypto.randomUUID();localStorage.setItem('salmos-plate-device',id);}return id;}catch{return sessionDevice;}}
  const sessionDevice=crypto.randomUUID();
  function fileDownload(file){const url=URL.createObjectURL(file),a=el('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  function modal(title,modifier=''){
    const d=el('dialog','plate-viewer515'+(modifier?' '+modifier:'')),head=el('header'),h=el('h2','',title),close=btn('×',()=>d.close());
    h.id='plate-title-'+crypto.randomUUID();
    d.setAttribute('aria-labelledby',h.id);close.setAttribute('aria-label','Cerrar');head.append(h,close);d.append(head);d.onclose=()=>d.remove();document.body.append(d);d.showModal();return d;
  }
  const countFields=[
    ['downloads','download','descarga','descargas'],
    ['shares','share-nodes','vez que se compartió','veces que se compartió'],
    ['devices','mobile-screen-button','dispositivo','dispositivos']
  ];
  const countKey=(item,kind=item.kind)=>String(item.counterId||(kind==='flyer'?'flyer-'+item.id:item.id));
  function glyph(name){
    const icon=el('i','fa-solid fa-'+name+' salmos-action-icon');icon.setAttribute('aria-hidden','true');return icon;
  }
  function adminAction(icon,label,callback){
    const action=btn('',callback);action.className='plate-admin-action';
    action.title=label;action.setAttribute('aria-label',label);action.append(glyph(icon));return action;
  }
  function fillCounters(host,values){
    host.replaceChildren(...countFields.map(([field,icon,singular,plural])=>{
      const count=Math.max(0,Math.floor(Number(values[field])||0)),number=count.toLocaleString('es-AR');
      const item=el('span','plate-stat-item');
      item.title=number+' '+(count===1?singular:plural);
      item.setAttribute('role','img');item.setAttribute('aria-label',item.title);
      const value=el('span','',number);value.setAttribute('aria-hidden','true');
      item.append(glyph(icon),value);return item;
    }));
  }
  function counters(item,kind=item.kind){
    const host=el('span','plate-stat-row');host.dataset.plateCount=countKey(item,kind);
    fillCounters(host,item);return host;
  }
  function updateCounters(item,data){
    for(const [field] of countFields)item[field]=Math.max(Number(item[field])||0,Number(data[field])||0);
    const key=countKey(item);
    for(const host of document.querySelectorAll('[data-plate-count]')){
      if(host.dataset.plateCount===key)fillCounters(host,item);
    }
  }
  function plateSupport(item,dialog,getView){
    const aliasValue='salmos.store',support=el('section','plate-support515'),follow=el('a','','Seguir en Instagram');
    follow.href='https://www.instagram.com/salmos_store/';follow.target='_blank';follow.rel='noopener noreferrer';
    const alias=btn('Alias: '+aliasValue,()=>openSupport(item,dialog,getView,aliasValue));
    alias.setAttribute('aria-haspopup','dialog');
    support.append(el('p','','Si esta placa te acompañó, podés apoyar a SALMOS.'),follow,alias);
    return support;
  }
  function openSupport(item,plate,getView,aliasValue){
    const dialog=modal('Apoyar a SALMOS','plate-support-dialog');
    const choices=el('div','plate-support-choices'),form=el('form','plate-support-payment'),status=el('p','plate-support-status');
    form.hidden=true;status.setAttribute('role','status');
    const copy=btn('Copiar alias',async()=>{
      try{await navigator.clipboard.writeText(aliasValue);status.textContent='Alias copiado.';}
      catch{status.textContent='Alias para transferencias: '+aliasValue;}
    });
    const pay=btn('Aportar con Mercado Pago',()=>{form.hidden=false;amount.focus();});
    const label=el('label','','Monto en pesos'),amount=el('input'),submit=el('button','','Continuar a Mercado Pago');
    amount.type='text';amount.inputMode='decimal';amount.placeholder='Ej. 2500';amount.required=true;submit.type='submit';
    label.append(amount);form.append(label,submit);
    form.onsubmit=async event=>{
      event.preventDefault();
      const match=/^([0-9]+)(?:[.,]([0-9]{1,2}))?$/.exec(amount.value.trim());
      const cents=match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):0;
      if(!Number.isSafeInteger(cents)||cents<=0){status.textContent='Ingresá el monto en pesos, con hasta dos decimales.';amount.focus();return;}
      submit.disabled=true;status.textContent='Abriendo Mercado Pago…';
      try{
        const result=await api('/api/support/mercadopago',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({amountCents:cents,id:item.id,view:getView()})});
        const url=new URL(result.initPoint);
        if(!['https://www.mercadopago.com.ar','https://www.mercadopago.com'].includes(url.origin)||url.username||url.password)throw Error('No se recibió un enlace válido. Podés copiar el alias para transferir.');
        if(dialog.open&&plate.open)location.assign(url.href);
      }catch(error){status.textContent=error.message;}finally{submit.disabled=false;}
    };
    choices.append(copy,pay);
    dialog.append(el('p','plate-support-alias',aliasValue),choices,form,status);
    copy.focus();
  }
  async function open(item,{admin=false,viewId=item.viewId}={}){
    const mediaType=String(item.mime_type||'image/png'),isVideo=mediaType.startsWith('video/'),isPdf=mediaType.includes('pdf'),d=modal(item.title||'Imagen de SALMOS'),image=el(isVideo?'video':isPdf?'iframe':'img','plate-full-image515'),actions=el('div','plate-actions515'),stats=counters(item),status=el('p','plate-status515');image.src=item.url;if(isVideo){image.controls=true;image.playsInline=true;}if(isPdf)image.title=item.title||'Flyer';image.alt=item.reference||item.title||'Placa de SALMOS';stats.classList.add('plate-viewer-totals');status.setAttribute('role','status');
    const versions=[item,...(item.views||[])];let current=versions.find(v=>v.viewId===viewId)||item,file,fetchTurn=0;
    const support=plateSupport(item,d,()=>current!==item?current.viewId:undefined);
    const record=async kind=>{if(admin)return;try{const data=await api('/api/placas/'+(item.counterId||item.id)+'/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device:device(),event:crypto.randomUUID(),kind})});updateCounters(item,data);}catch{status.textContent='La imagen está disponible; el contador no pudo actualizarse.';}};
    const download=btn('Descargar',()=>{if(file){fileDownload(file);void record('download');}}),share=btn('Compartir',()=>{if(!file)return;if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){navigator.share({files:[file]}).then(()=>record('share')).catch(e=>{if(e.name!=='AbortError')status.textContent='No se pudo compartir la imagen.';});}else{window.open('https://wa.me/?text='+encodeURIComponent((item.reference||item.title||'Placa de SALMOS')+' '+new URL('/?'+(item.kind==='flyer'?'flyer=':'placa=')+item.id+(current!==item?'&vista='+encodeURIComponent(current.viewId):''),location.origin).href),'_blank','noopener');void record('share');}});download.disabled=share.disabled=true;actions.append(download,share);d.append(image,actions,stats,support,status);
    const gallery=el('div','plate-views519');
    if(versions.length>1){versions.forEach((v,index)=>{const b=btn('Vista '+(index+1),()=>void pick(v));const thumb=el('img');thumb.src=v.thumb||v.url;thumb.alt='';b.prepend(thumb);gallery.append(b);});image.after(gallery);}
    async function pick(next){const ticket=++fetchTurn;current=next;file=null;download.disabled=share.disabled=true;image.src=next.url;
      [...gallery.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(versions[i]===next)));
      try{const response=await fetch(next.url,{credentials:'include'});if(!response.ok)throw Error('No se pudo preparar la placa.');const blob=await response.blob();if(ticket!==fetchTurn||!d.open)return;file=new File([blob],(item.reference||item.title||'SALMOS').replace(/[<>:"/\\|?*]/g,'-')+(isVideo?'.mp4':isPdf?'.pdf':mediaType.includes('jpeg')?'.jpg':mediaType.includes('webp')?'.webp':'.png'),{type:mediaType});download.disabled=share.disabled=false;status.textContent='';}catch(e){if(ticket===fetchTurn)status.textContent=e.message;}}
    void pick(current);
    if(!admin)try{const data=await api('/api/placas/'+(item.counterId||item.id)+'/stats');if(d.open)updateCounters(item,data);}catch{}
    return d;
  }
  async function save(file,metadata,{api:request=api,media={},parent}={}){
    let attach=false;
    if(parent){
      const choice=await new Promise(resolve=>{
        const d=modal('Guardar placa'),target=el('p','',parent.title||parent.reference),actions=el('div','plate-actions515');
        for(const [value,label] of [['new','Guardar como nueva'],['attach','Adjuntar como otra vista'],['','Cancelar']])actions.append(btn(label,()=>d.close(value)));
        d.append(target,actions);d.addEventListener('close',()=>resolve(d.returnValue),{once:true});
      });
      if(!choice)return null;attach=choice==='attach';
    }
    const form=new FormData();
    for(const [field,blob] of Object.entries(media))form.append(field,blob,blob.name||field);
form.append('file',file);form.append('title',metadata.title||metadata.reference||'Placa SALMOS');form.append('reference',metadata.reference||'');form.append('text',metadata.text||'');form.append('composition',JSON.stringify(metadata));const url=URL.createObjectURL(file);try{const image=await new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=reject;i.src=url;});const c=document.createElement('canvas');c.width=300;c.height=Math.round(300*image.height/image.width);c.getContext('2d').drawImage(image,0,0,c.width,c.height);const thumb=await new Promise(resolve=>c.toBlob(resolve,'image/webp',.83));if(thumb)form.append('thumb',new File([thumb],'placa.webp',{type:'image/webp'}));}finally{URL.revokeObjectURL(url);}const data=await request('/api/admin/placas'+(attach?'/'+parent.id+'/views':''),{method:'POST',body:form});if(!data.item?.id)throw Error('No se confirmó el guardado de la placa.');return data.item;}
  async function admin(host,{api:request=api,toast=()=>{},editPlate}={}){host.replaceChildren();const h=el('h2','','Placas'),hint=el('p','','Las placas guardadas se muestran en la tienda. Podés ocultarlas o cambiar su nombre acá.'),grid=el('div','plates-admin-grid515'),status=el('p');host.append(h,hint,status,grid);
    try{const data=await request('/api/admin/placas',{cache:'no-store'});for(const item of data.items||[]){const card=el('article'),image=el('img');image.src=item.thumb||item.url;image.alt=item.title;const title=el('input');title.value=item.title;title.setAttribute('aria-label','Nombre de la placa');const publish=el('input');publish.type='checkbox';publish.checked=!!Number(item.public);const label=el('label','','Mostrar en la tienda');label.prepend(publish);const views=[item,...(item.views||[])],select=el('select');views.forEach((v,i)=>select.add(new Option('Vista '+(i+1),String(i))));select.hidden=views.length<2;select.setAttribute('aria-label','Vista de '+item.title);
      select.onchange=()=>{const v=views[Number(select.value)];image.src=v.thumb||v.url;};
      const view=adminAction('eye','Ver placa',()=>open(item,{admin:true,viewId:views[Number(select.value)].viewId}));
      const edit=adminAction('pen','Editar placa',()=>{const v=views[Number(select.value)],recipe=v.composition||{},text=recipe.text||v.text||item.text;
        if(!text){status.textContent='Falta el texto guardado de esta placa. Actualizá el Worker de SALMOS.';return;}
        editPlate(text,recipe.reference||item.reference,{composition:recipe,parent:item,onSaved:()=>{toast('Placa guardada','success');void admin(host,{api:request,toast,editPlate});}});});
      edit.hidden=!editPlate;const commit=adminAction('floppy-disk','Guardar placa',async()=>{commit.disabled=true;try{await request('/api/admin/placas/'+item.id,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:title.value,public:publish.checked})});toast('Placa guardada','success');}catch(e){status.textContent=e.message;}finally{commit.disabled=false;}}),remove=adminAction('trash-can','Eliminar placa',async()=>{if(!confirm('¿Eliminar esta placa de la galería?'))return;try{await request('/api/admin/placas/'+item.id,{method:'DELETE'});card.remove();}catch(e){status.textContent=e.message;}});const actions=el('div','plate-admin-actions');
      remove.classList.add('plate-admin-remove');actions.append(view,edit,commit,remove);
      card.append(image,title,select,label,counters(item),actions);grid.append(card);}if(!grid.children.length)status.textContent='Todavía no guardaste placas.';}catch(e){status.textContent=e.message;}}
  function thumbnail(item){
    const b=btn('',()=>open(item));b.className='plate-thumbnail515';b.setAttribute('aria-label',item.title||item.reference||'Abrir imagen');
    const mime=String(item.mime_type||'image/png');let image;
    if(mime.startsWith('video/')){image=el('video');image.src=item.url;image.muted=true;image.playsInline=true;image.preload='metadata';}
    else if(mime.includes('pdf'))image=el('span','plate-document515','Flyer · '+(item.title||'PDF'));
    else{image=el('img');image.src=item.thumb||item.url;image.alt=item.reference||item.title||'';image.loading='lazy';}
    b.append(image,counters(item));return b;
  }
  async function publicGallery(){const host=document.getElementById('platesSection515');if(!host)return;const grid=host.querySelector('.plates-gallery515');const [plates,flyers]=await Promise.allSettled([api('/api/placas'),api('/api/flyers')]);const items=[...(plates.status==='fulfilled'?plates.value.items||[]:[]),...(flyers.status==='fulfilled'?flyers.value.items||[]:[]).map(f=>({...f,kind:'flyer',counterId:'flyer-'+f.id}))];host.hidden=!items.length;grid.replaceChildren();for(const item of items)grid.append(thumbnail(item));
    const collection=host.querySelector('[data-plates-collection]');
    if(collection)collection.onclick=()=>{const d=modal('Apoya SALMOS compartiendo'),all=el('div','plates-gallery515 plates-collection517');for(const item of items)all.append(thumbnail(item));d.append(all);};
    const query=new URL(location.href).searchParams,selected=items.find(item=>item.kind==='flyer'?String(item.id)===query.get('flyer'):String(item.id)===query.get('placa'));if(selected){host.scrollIntoView({block:'center'});void open(selected,{viewId:query.get('vista')||selected.viewId});}}

  window.SalmosPlacas={save,admin,open,publicGallery,counters};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',publicGallery);else void publicGallery();
})();
