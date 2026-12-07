// SALMOS · Directorio de clientes y ofertas por WhatsApp.
(() => {
  'use strict';
  let ctx,items=[],selected=new Set(),filters={};
  const $=s=>document.querySelector(s),esc=v=>ctx.escapeHtml(String(v??''));
  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
  const fields=[['name','Nombre'],['phone','Teléfono'],['email','Mail'],['address','Dirección'],['locality','Localidad'],['province','Provincia'],['zone','Zona'],['usual_shipping','Envío habitual']];
  function dialog(id,title){let el=$('#'+id);if(!el){el=document.createElement('dialog');el.className='admin-dialog client-dialog';el.id=id;document.body.append(el);}el.innerHTML=`<div class="dialog-shell"><div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-client-close aria-label="Cerrar">×</button></div><div class="dialog-body"></div></div>`;el.querySelector('[data-client-close]').onclick=()=>el.close();return el;}
  async function load(){items=(await ctx.api('/api/admin/clients')).items||[];items.sort((a,b)=>a.name.localeCompare(b.name,'es',{sensitivity:'base'}));selected=new Set([...selected].filter(id=>items.some(c=>c.id===id)));}
  function visible(){return items.filter(c=>['search','locality','province','zone'].every(key=>!filters[key]||norm(key==='search'?[c.name,c.phone,c.email,c.address,c.locality,c.province,c.zone,...(c.accounts||[]).map(account=>account.email)].join(' '):c[key]).includes(norm(filters[key]))));}
  function clientPortrait(client){
    const accounts=client.accounts||[];
    const choice=accounts.find(account=>['varon','mujer'].includes(account.avatar_choice))?.avatar_choice;
    const src=accounts.some(account=>account.has_avatar_photo)
      ?ctx.apiUrl('/api/admin/clients/'+Number(client.id)+'/avatar')
      :choice?'avatars/'+choice+'.webp':'';
    return `<span class="client-portrait" aria-hidden="true">${esc(client.name.trim().charAt(0).toUpperCase())}
      ${src?`<img loading="lazy" alt="" src="${esc(src)}">`:''}</span>`;
  }
  function latestAccount(client){
    const accounts=client.accounts||[];
    const lastLogin=Math.max(0,...accounts.map(account=>Number(account.last_google_auth_at)||0));
    const visit=accounts.map(account=>account.last_visit).filter(Boolean)
      .sort((a,b)=>String(b.last_seen).localeCompare(String(a.last_seen)))[0];
    if(!accounts.length)return '';
    return `<span class="client-card-activity">
      <span>${lastLogin?'Inicio con Google · '+esc(activityDate(lastLogin)):'Acceso registrado · '+esc(activityDate(accounts[0].last_login_at))}</span>
      ${visit?`<span>${esc(visit.product_name||activitySections[visit.section]||'Tienda')} · ${esc(activityDate(visit.last_seen))}</span>
      <span>Origen · ${esc(activitySource(visit.source))}</span>`:''}</span>`;
  }
  function rows(){
    const host=$('#clientDirectoryRows');if(!host)return;
    const list=visible();
    host.innerHTML=list.map(c=>`<article class="client-row client-card">
      <label class="client-select client-card-check"><input type="checkbox" data-client-select="${c.id}" ${selected.has(c.id)?'checked':''} aria-label="Marcar ${esc(c.name)}"></label>
      <button class="client-open" type="button" data-client-view="${c.id}">
        <span class="client-card-identity">${clientPortrait(c)}<strong>${esc(c.name)}</strong></span>
        <span>${esc([c.phone,c.email||c.accounts?.[0]?.email].filter(Boolean).join(' · '))}</span>
        <span>${esc([c.address,c.locality,c.province,c.zone].filter(Boolean).join(' · '))}</span>
        <span>${esc(c.usual_shipping)} · ${ctx.money(c.last_shipping_cost_cents)}</span>
        ${latestAccount(c)}
      </button>
      <button type="button" class="client-movements-button" data-client-movements="${c.id}"><i class="fa-solid fa-receipt" aria-hidden="true"></i> Movimientos · ${(c.orders||[]).length}<i class="fa-solid fa-chevron-right" aria-hidden="true"></i></button>
    </article>`).join('')||'<p class="muted">Sin clientes en este filtro.</p>';
    const btn=$('[data-client-select-all]');if(btn)btn.textContent=list.length&&list.every(c=>selected.has(c.id))?'Desmarcar todos':'Marcar todos';
    const any=list.some(c=>selected.has(c.id));
    for(const selector of ['[data-client-offer]','[data-client-delete-selected]']){const control=$(selector);if(control)control.disabled=!any;}
  }
  async function render(){await load();$('#adminContent').innerHTML=`<div class="admin-section-head"><div class="admin-actions"><button type="button" class="btn btn-ghost" data-client-select-all>Marcar todos</button><button type="button" class="btn btn-primary" data-client-new>+ Cliente</button><button type="button" class="btn btn-ghost" data-client-import><i class="fa-solid fa-address-book" aria-hidden="true"></i> Importar contactos</button><button type="button" class="btn btn-primary" data-client-offer>Oferta por WhatsApp</button><button type="button" class="icon-btn" data-client-delete-selected aria-label="Eliminar clientes marcados" title="Eliminar clientes marcados"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button></div></div><div class="client-filters">${[['search','Buscar nombre / teléfono'],['locality','Localidad'],['province','Provincia'],['zone','Zona']].map(([key,label])=>`<label class="field">${label}<input class="input" data-client-filter="${key}" ${key!=='search'?`list="client-filter-${key}"`:''} value="${esc(filters[key]||'')}" type="search">${key!=='search'?`<datalist id="client-filter-${key}">${[...new Set(items.map(c=>c[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')).map(v=>`<option value="${esc(v)}"></option>`).join('')}</datalist>`:''}</label>`).join('')}</div><section id="clientDirectoryRows"></section>`;rows();}
  const activitySections={tienda:'Tienda',catalogo:'Catálogo',mayorista:'Mayoristas',producto:'Producto',
    hombre:'Hombre',mujer:'Mujer',kids:'Kids',gorras:'Gorras',tazas:'Tazas y vasos',libros:'Libros',
    agendas:'Agendas',actividades:'Actividades',figuritas:'Álbum de figuritas',colorear:'Para colorear',
    animales:'Animales por tomos',cuadernos:'Cuadernos','otros-libros':'Otros libros'};
  const activitySources={instagram:'Instagram',facebook:'Facebook',whatsapp:'WhatsApp',google:'Google',
    tiktok:'TikTok',youtube:'YouTube',newsletter:'Correo',pinterest:'Pinterest'};
  const activityDateFormat=new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Argentina/Buenos_Aires'});
  function activityDate(value){
    if(!value)return 'Sin registro';
    const raw=String(value).replace(' ','T');
    const date=new Date(typeof value==='number'?value*1000:/(?:Z|[+-]\d\d:\d\d)$/.test(raw)?raw:raw+'Z');
    return Number.isNaN(date.valueOf())?'Sin registro':activityDateFormat.format(date);
  }
  const activitySource=source=>activitySources[source]||source||'Origen no informado';
  async function customerActivity(host,id){
    try{
      const {accounts=[],activity=[],signins=[]}=await ctx.api('/api/admin/clients/'+id+'/activity',{cache:'no-store'});
      if(!host.isConnected||!host.closest('dialog')?.open)return;
      if(!accounts.length){host.textContent='Sin cuenta de Google vinculada.';return;}
      const overview=accounts.map(account=>`<div class="client-account-overview">
        <strong>${esc(account.display_name||account.email)}</strong><span>${esc(account.email)}</span>
        <span>Alta en SALMOS <b>${esc(activityDate(account.created_at))}</b></span>
        <span>Último acceso registrado <b>${esc(activityDate(account.last_login_at))}</b></span>
        ${Number(account.last_google_auth_at)>0?`<span>Último inicio con Google <b>${esc(activityDate(Number(account.last_google_auth_at)))}</b></span>`:''}
      </div>`).join('');
      const recent=activity.map(visit=>`<li><strong>${esc(visit.product_name||activitySections[visit.section]||'Tienda')}</strong>
        <span>${esc(activitySource(visit.source))} · ${esc(activityDate(visit.last_seen))}</span></li>`).join('');
      const logins=signins.map(event=>`<li><strong>${esc(activityDate(Number(event.auth_at)))}</strong><span>${esc(event.email)}</span></li>`).join('');
      host.innerHTML=overview+
        (recent?`<h4>Visitas recientes</h4><ul class="client-activity-list">${recent}</ul>`:'<p class="muted">Sin visitas recientes registradas.</p>')+
        (logins?`<details class="client-signins"><summary>Inicios de sesión recientes</summary><ul class="client-activity-list">${logins}</ul></details>`:'');
    }catch(error){if(host.isConnected)host.textContent='No se pudo cargar la actividad. '+error.message;}
  }
  function view(client){
    if(!client)return;
    const el=dialog('clientViewDialog',client.name),body=el.querySelector('.dialog-body');
    const data=fields.filter(([key])=>key!=='name'&&client[key]).map(([key,label])=>`<div><dt>${label}</dt><dd>${esc(client[key])}</dd></div>`).join('');
    body.innerHTML=`<div class="client-view-header">${clientPortrait(client)}
      <div class="admin-actions">
        <button type="button" class="btn btn-ghost" data-client-movements="${client.id}"><i class="fa-solid fa-receipt" aria-hidden="true"></i> Movimientos</button>
        <button type="button" class="btn btn-primary" data-client-edit>Editar</button>
      </div></div>
      <dl class="client-view-data">${data}${client.last_shipping_cost_cents?`<div><dt>Último costo de envío</dt><dd>${ctx.money(client.last_shipping_cost_cents)}</dd></div>`:''}
      ${client.notes?`<div class="client-view-note"><dt>Nota</dt><dd>${esc(client.notes)}</dd></div>`:''}</dl>
      <section class="client-account-activity"><h3>Cuenta y actividad en la tienda</h3><div data-client-activity aria-live="polite">Cargando actividad…</div></section>`;
    body.querySelector('[data-client-edit]').onclick=()=>{el.close();void edit(client);};
    el.showModal();
    void customerActivity(body.querySelector('[data-client-activity]'),client.id);
  }
  async function edit(client=null,onSave=null){const el=dialog('clientEditDialog',client?'Editar cliente':'Agregar cliente'),body=el.querySelector('.dialog-body');body.innerHTML=`<form id="clientEditForm"><div class="form-grid">${fields.map(([key,label])=>`<label class="field">${label}<input class="input" name="${key}" value="${esc(client?.[key])}" ${key==='name'?'required maxlength="160"':'maxlength="500"'} type="${key==='email'?'email':key==='phone'?'tel':'text'}" ${key==='phone'?'placeholder="+54 9 …"':''}></label>`).join('')}<label class="field">Último costo de envío ($)<input class="input" name="shippingCost" type="number" min="0" step=".01" value="${(client?.last_shipping_cost_cents||0)/100}"></label></div>${client?`<button type="button" class="btn btn-ghost client-edit-movements" data-client-movements="${client.id}"><i class="fa-solid fa-receipt"></i> Ver movimientos y ventas · ${(client.orders||[]).length}</button>`:''}<label class="field client-note-field">Nota<textarea class="input" name="notes" rows="3" maxlength="4000">${esc(client?.notes||'')}</textarea></label><div class="admin-actions"><button type="submit" class="btn btn-primary">Guardar</button>${client?'<button type="button" class="icon-btn" data-client-delete aria-label="Eliminar cliente"><i class="fa-solid fa-trash-can" aria-hidden="true"></i></button>':''}</div><p role="status" class="client-form-status"></p></form>`;
    const form=body.querySelector('form');form.onsubmit=async e=>{e.preventDefault();if(!form.reportValidity())return;const button=form.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;try{const data=Object.fromEntries(new FormData(form));data.last_shipping_cost_cents=Math.round(Number(data.shippingCost)*100);if(client)data.revision=client.revision;const result=await ctx.api('/api/admin/clients'+(client?'/'+client.id:''),{method:client?'PATCH':'POST',body:JSON.stringify(data)});if(onSave)await onSave(result.item);el.close();if($('#clientDirectoryRows'))await render();ctx.toast('Cliente guardado','success');}catch(err){form.querySelector('[role=status]').textContent=err.message;}finally{button.disabled=false;}};
    if(client)body.querySelector('[data-client-delete]').onclick=async()=>{if(!confirm('¿Eliminar este cliente del directorio?'))return;try{await ctx.api('/api/admin/clients/'+client.id,{method:'DELETE',body:JSON.stringify({revision:client.revision})});selected.delete(client.id);el.close();await render();}catch(err){ctx.toast(err.message,'error');}};
    el.showModal();form.elements.name.focus();
  }
  const saleDate=value=>{const text=String(value||''),date=new Date(/(?:Z|[+-]\d\d:\d\d)$/.test(text)?text:text.replace(' ','T')+'Z');return Number.isNaN(date.getTime())?'—':date.toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'});};
  async function movements(id){
    let client=items.find(item=>Number(item.id)===Number(id));if(!client){await load();client=items.find(item=>Number(item.id)===Number(id));}if(!client)throw new Error('No se encontró el cliente.');
    const el=dialog('clientMovementsDialog','Movimientos de '+client.name);el.classList.add('client-movements-dialog');const records=client.orders||[],token=el._movementLoad=(el._movementLoad||0)+1;
    el.querySelector('.dialog-body').innerHTML=`<div class="client-movement-list">${records.map((record,index)=>`<article class="client-movement-expanded" data-client-expanded="${index}"><div class="client-movement-title"><strong>${esc(record.code||'Venta #'+record.id)}</strong><b>${ctx.money(record.total_cents)}</b></div><p role="status">Cargando artículos y pago…</p></article>`).join('')||'<p>Este cliente todavía no tiene movimientos vinculados.</p>'}</div>`;el.showModal();let next=0;
    await Promise.all(Array.from({length:Math.min(3,records.length)},async()=>{while(next<records.length&&el.open&&el._movementLoad===token){const index=next++,record=records[index],host=el.querySelector(`[data-client-expanded="${index}"]`);try{const sale=(await ctx.api(`/api/admin/clients/${client.id}/sales/${record.kind}/${record.id}`,{cache:'no-store'})).item;if(el._movementLoad!==token||!el.open)return;if(!sale)throw new Error('No se encontró la venta.');host.innerHTML=saleDetailHtml(sale);}catch(error){if(el._movementLoad===token&&el.open)host.innerHTML='<p role="status">'+esc(error.message)+'</p>';}}}));
  }
  function saleDetailHtml(sale){const methods={cash:'Efectivo',transfer:'Transferencia',debit:'Débito',credit:'Crédito',mercadopago:'Mercado Pago'},status={paid:'Pagado',pending:'Pendiente',refunded:'Reintegrado',cancelled:'Cancelado',rejected:'Rechazado',new:'Nuevo',preparing:'En preparación',ready:'Listo',on_the_way:'En camino',delivered:'Entregado'};let address={};try{address=JSON.parse(sale.shipping_address_json||'{}');}catch{}
      return `<div class="client-sale-summary"><strong>${esc(sale.code||'Venta #'+sale.id)}</strong><time>${esc(saleDate(sale.created_at))}</time><span>${esc(status[sale.payment_status]||sale.payment_status||status[sale.status]||sale.status||'')}</span><b>${ctx.money(sale.total_cents)}</b></div><div class="client-sale-items">${(sale.items||[]).map(item=>`<article class="client-sale-item">${item.preview_url?`<a href="${esc(item.preview_url)}" target="_blank" rel="noopener"><img src="${esc(item.preview_url)}" alt="${esc(item.product_name)}" loading="lazy"></a>`:'<span class="client-sale-no-preview"><i class="fa-solid fa-image"></i></span>'}<div><strong>${esc(item.product_name)}</strong><span>${esc(item.variant_label)}</span><span>Cantidad: ${Number(item.quantity)||0}${item.unit_price_cents!=null?' · '+ctx.money(item.unit_price_cents)+' c/u':''}</span></div><b>${ctx.money(item.line_total_cents)}</b></article>`).join('')}</div><section class="client-sale-payments"><h3>Pago</h3>${(sale.payments||[]).map(payment=>`<p>${esc(methods[payment.method]||payment.method||'Medio no registrado')} <strong>${ctx.money(payment.amountCents??payment.amount_cents)}</strong></p>`).join('')||'<p>Sin pago registrado.</p>'}${sale.surcharge_cents?`<p>Recargo <strong>${ctx.money(sale.surcharge_cents)}</strong></p>`:''}${sale.mp_payment_id?`<p>Operación: ${esc(sale.mp_payment_id)}</p>`:''}${sale.deposit_cents?`<p>Seña acordada: ${ctx.money(sale.deposit_cents)}</p>`:''}</section>${sale.shipping_method?`<section><h3>Entrega</h3><p>${esc(({moto:'Motomensajería',correo:'Correo Argentino',pickup:'Retiro',via_cargo:'Vía Cargo'})[sale.delivery_method||sale.shipping_method]||sale.shipping_method)} · ${ctx.money(sale.shipping_cost_cents||0)}<br>${esc(address.formattedAddress||address.clientLocation?.address||'')}${sale.tracking_number?'<br>Seguimiento: '+esc(sale.tracking_number):''}</p></section>`:''}${sale.consumptions?.length?`<section><h3>Consumos de la venta</h3>${sale.consumptions.map(item=>`<div class="client-sale-consumption">${item.preview_url?`<img src="${esc(item.preview_url)}" alt="${esc(item.design_name)}">`:''}<span><strong>${esc(item.material_name)}</strong> · ${esc(item.design_name)} · ${Number(item.quantity)} ${esc(item.unit)}${item.width_cm&&item.height_cm?' · '+Number(item.width_cm)+' × '+Number(item.height_cm)+' cm':''}</span></div>`).join('')}</section>`:''}${sale.notes?`<section><h3>Notas</h3><p class="client-sale-notes">${esc(sale.notes)}</p></section>`:''}${sale.files?.length?`<div class="admin-actions">${sale.files.map(file=>`<a class="btn btn-ghost" href="${esc(file.url)}" target="_blank" rel="noopener">${esc(file.file_name)}</a>`).join('')}</div>`:''}`;
  }
  async function saleDetail(clientId,kind,id){
    const el=dialog('clientSaleDetailDialog','Detalle de la venta');el.classList.add('client-sale-dialog');const body=el.querySelector('.dialog-body');body.innerHTML='<p role="status">Cargando venta…</p>';el.showModal();
    try{const sale=(await ctx.api(`/api/admin/clients/${clientId}/sales/${kind}/${id}`,{cache:'no-store'})).item;if(!sale)throw new Error('No se encontró la venta.');body.innerHTML=saleDetailHtml(sale);}catch(error){body.innerHTML='<p role="status">'+esc(error.message)+'</p>';}
  }
  async function choose(onChoose){
    await load();const el=dialog('clientChooseDialog','Cliente');el.classList.add('centered-prompt');
    el.querySelector('.dialog-body').innerHTML='<div class="client-pick-search"><label><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input class="input" data-client-pick-search type="search" aria-label="Buscar cliente"></label><button type="button" class="icon-btn" data-client-pick-new title="Agregar cliente" aria-label="Agregar cliente"><i class="fa-solid fa-circle-plus"></i></button></div><div class="client-pick-list"></div>';
    const draw=query=>{el.querySelector('.client-pick-list').innerHTML=items.filter(c=>norm([c.name,c.phone,c.email,c.address,c.locality,c.province,c.zone,...(c.accounts||[]).map(account=>account.email)].join(' ')).includes(norm(query))).map(c=>`<button type="button" class="btn btn-ghost" data-client-pick="${c.id}"><strong>${esc(c.name)}</strong><span>${esc(c.phone)}</span><small>${esc([c.address,c.locality,c.province].filter(Boolean).join(' · '))}</small></button>`).join('');};draw('');
    el.querySelector('input').oninput=e=>draw(e.target.value);el.addEventListener('click',async e=>{const button=e.target.closest('[data-client-pick]');if(button){try{await onChoose(items.find(c=>c.id===Number(button.dataset.clientPick)));el.close();}catch(error){ctx.toast(error.message,'error');}}if(e.target.closest('[data-client-pick-new]'))await edit(null,async client=>{await onChoose(client);el.close();});},{signal:(el._chooseController?.abort(),(el._chooseController=new AbortController()).signal)});el.showModal();el.querySelector('input').focus();
  }
  async function deleteSelected(){const chosen=visible().filter(c=>selected.has(c.id));if(!chosen.length||!confirm('¿Eliminar '+chosen.length+' clientes del directorio?'))return;const button=$('[data-client-delete-selected]');button.disabled=true;let count=0;try{for(const client of chosen){await ctx.api('/api/admin/clients/'+client.id,{method:'DELETE',body:JSON.stringify({revision:client.revision})});selected.delete(client.id);count++;}await render();ctx.toast(count+' clientes eliminados','success');}catch(error){await render();ctx.toast(error.message+(count?' · '+count+' eliminados':''),'error');}}
  async function offer(){const recipients=visible().filter(c=>selected.has(c.id));if(!recipients.length)return;const flyers=(await ctx.api('/api/admin/flyers')).items||[];window.SalmosShare.open({flyers,recipients});}
  async function importContacts(){
    await load();const el=dialog('clientImportDialog','Importar contactos');let contacts=[],marked=new Set(),limit=200,busy=false;const phoneKey=v=>String(v||'').replace(/\D/g,'').replace(/^00/,'');
    const known=new Set(items.map(c=>phoneKey(c.phone)).filter(Boolean));
    el.querySelector('.dialog-body').innerHTML=`<details class="contact-import-guide"><summary>Cómo descargar los contactos</summary><p>Si el contacto está guardado solo en WhatsApp, abrilo, elegí editar y activá «Sincronizar contacto con el teléfono» antes de exportar.</p><p><strong>PC con Google:</strong> abrí <a href="https://contacts.google.com" target="_blank" rel="noopener">Contactos de Google</a>, marcá los contactos y elegí Más acciones → Exportar → CSV de Google.</p><p><strong>Android:</strong> Contactos → Corregir y gestionar → Exportar a archivo → .vcf.</p><p><strong>iPhone:</strong> en <a href="https://www.icloud.com/contacts" target="_blank" rel="noopener">iCloud Contactos</a> seleccioná los contactos → Compartir → Exportar vCard.</p></details><label class="field">Archivo de contactos<input class="input" type="file" accept=".csv,.vcf,text/csv,text/vcard" data-import-file></label><p class="muted">Revisá que los teléfonos incluyan el código de país, por ejemplo +54 9 … para un celular argentino.</p><div class="admin-actions"><button type="button" class="btn btn-ghost" data-import-all disabled>Marcar todos</button><button type="button" class="btn btn-primary" data-import-save disabled>Importar</button></div><p role="status" data-import-status></p><div class="contact-import-preview"></div><button type="button" class="btn btn-ghost" data-import-more hidden>Ver más</button>`;
    const status=el.querySelector('[data-import-status]'),valid=c=>!!String(c.name||'').trim()&&String(c.name).length<=160&&/^[1-9]\d{6,14}$/.test(phoneKey(c.phone));
    const summarize=()=>{let duplicates=0,invalid=0;const seen=new Set(known);contacts.forEach((c,i)=>{if(!valid(c)){invalid++;marked.delete(i);}else if(seen.has(phoneKey(c.phone))){duplicates++;marked.delete(i);}seen.add(phoneKey(c.phone));});status.textContent=contacts.length+' contactos · '+marked.size+' marcados · '+duplicates+' repetidos · '+invalid+' para revisar';el.querySelector('[data-import-save]').disabled=busy||!marked.size;el.querySelector('[data-import-all]').disabled=busy||!contacts.length;el.querySelector('[data-import-save]').textContent='Importar '+marked.size;};
    const draw=()=>{el.querySelector('.contact-import-preview').innerHTML=contacts.slice(0,limit).map((c,i)=>`<div class="contact-import-row" data-import-row="${i}"><input type="checkbox" data-import-select="${i}" ${marked.has(i)?'checked':''} aria-label="Importar ${esc(c.name)}"><input class="input" data-import-name="${i}" value="${esc(c.name)}" aria-label="Nombre del contacto"><input class="input" data-import-phone="${i}" value="${esc(c.phone)}" aria-label="Teléfono con código de país"><span>${known.has(phoneKey(c.phone))?'Ya existe':valid(c)?'Listo':'Revisar nombre / teléfono'}</span></div>`).join('');el.querySelector('[data-import-more]').hidden=contacts.length<=limit;summarize();};
    el.querySelector('[data-import-file]').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>10*1024*1024){contacts=[];marked.clear();draw();status.textContent='El archivo supera 10 MB.';return;}try{contacts=window.SalmosContacts.parse(await file.text(),file.name).map(c=>({...c,name:c.name||c.phone}));marked=new Set(contacts.map((_,i)=>i));limit=200;draw();}catch(error){contacts=[];marked.clear();draw();status.textContent=error.message;}};
    el.querySelector('[data-import-all]').onclick=()=>{if(marked.size)marked.clear();else contacts.forEach((_,i)=>marked.add(i));draw();};el.querySelector('[data-import-more]').onclick=()=>{limit+=200;draw();};
    el.oninput=e=>{const {importName,importPhone}=e.target.dataset;if(importName!==undefined||importPhone!==undefined){const i=Number(importName??importPhone);contacts[i][importName!==undefined?'name':'phone']=e.target.value;marked.add(i);summarize();const row=e.target.closest('[data-import-row]');row.querySelector('[data-import-select]').checked=marked.has(i);row.querySelector('span').textContent=known.has(phoneKey(contacts[i].phone))?'Ya existe':valid(contacts[i])?'Listo':'Revisar nombre / teléfono';}};
    el.onchange=e=>{if(e.target.dataset.importSelect!==undefined){const i=Number(e.target.dataset.importSelect);e.target.checked?marked.add(i):marked.delete(i);summarize();e.target.checked=marked.has(i);}};
    el.querySelector('[data-import-save]').onclick=async()=>{if(busy||!marked.size)return;busy=true;const chosen=[...marked].map(i=>contacts[i]),allInputs=[...el.querySelectorAll('input,button')];allInputs.forEach(x=>x.disabled=true);let added=0,skipped=0,done=0;try{for(let i=0;i<chosen.length;i+=200){status.textContent='Importando '+Math.min(i+200,chosen.length)+' de '+chosen.length+'…';const result=await ctx.api('/api/admin/clients/import',{method:'POST',body:JSON.stringify({items:chosen.slice(i,i+200)})});added+=result.added;skipped+=result.skipped;done=i+Math.min(200,chosen.length-i);}await render();el.close();ctx.toast(added+' contactos agregados'+(skipped?' · '+skipped+' ya existentes':''),'success');}catch(error){status.textContent=error.message+(done?' Se procesaron '+done+' contactos. Podés volver a importar; los existentes no se duplican.':'');}finally{busy=false;allInputs.forEach(x=>x.disabled=false);el.querySelector('[data-import-save]').disabled=!marked.size;}};
    el.showModal();
  }
  let bound=false;
  function init(context){ctx=context;if(!bound){bound=true;
    document.addEventListener('error',event=>{if(event.target.matches?.('.client-portrait img'))event.target.remove();},true);document.addEventListener('click',async event=>{const movement=event.target.closest('[data-client-movements]'),order=event.target.closest('[data-client-order]');if(!movement&&!order)return;event.preventDefault();event.stopImmediatePropagation();try{if(movement)await movements(Number(movement.dataset.clientMovements));else await saleDetail(Number(order.dataset.clientSaleClient),order.dataset.clientOrder,Number(order.dataset.clientSaleId));}catch(error){ctx.toast(error.message,'error');}},true);document.addEventListener('input',e=>{if(e.target.matches('[data-client-filter]')){filters[e.target.dataset.clientFilter]=e.target.value;rows();}});document.addEventListener('change',e=>{if(e.target.matches('[data-client-select]')){const id=Number(e.target.dataset.clientSelect);e.target.checked?selected.add(id):selected.delete(id);rows();}});document.addEventListener('click',async e=>{try{if(e.target.closest('[data-client-delete-selected]'))await deleteSelected();if(e.target.closest('[data-client-import]'))await importContacts();if(e.target.closest('[data-client-new]'))await edit();const card=e.target.closest('[data-client-view]');if(card)view(items.find(c=>Number(c.id)===Number(card.dataset.clientView)));if(e.target.closest('[data-client-select-all]')){const list=visible(),all=list.length&&list.every(c=>selected.has(c.id));selected=all?new Set():new Set(list.map(c=>c.id));rows();}if(e.target.closest('[data-client-offer]'))await offer();}catch(err){ctx.toast(err.message,'error');}});}return {render,edit,choose,linkDesign:(id,designId)=>ctx.api('/api/admin/clients/'+id+'/designs',{method:'POST',body:JSON.stringify({designId})})};}
  window.SalmosClients={init};
})();
