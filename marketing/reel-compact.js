/* SALMOS: compact reel layout. Keeps the existing editor actions and project data. */
(()=>{
  'use strict';
  const q=(s,root=document)=>root.querySelector(s),qa=(s,root=document)=>[...root.querySelectorAll(s)];
  const visual=['background','add','effects'];
  const audio=window.SalmosAudioStudio;
  window.SalmosReelsCore.templates.push(...[['rise','Ascenso suave','El producto sube suavemente.'],['swing','Balanceo','Oscilación suave de la prenda.'],['revealDown','Revelación vertical','La imagen se revela de arriba hacia abajo.']].filter(([id])=>!window.SalmosReelsCore.templates.some(t=>t.id===id)).map(([id,name,description])=>({id,name,description})));
  let installed=false,selected='',lastGallery=null,genreValue='';
  const originalRender=audio.renderSongGallery,originalSync=audio.syncSongPlayback;
  const genreOf=t=>String(t.request?.galleryStyle??t.request?.style??'');
  const hasLyrics=t=>Boolean(String(t.request?.lyrics??t.lyrics??'').trim());
  function songDate(t){
    const raw=t.createdAt??t.created_at;if(!raw)return '';
    const n=Number(raw),d=new Date(Number.isFinite(n)?(n<1e11?n*1000:n):raw);
    if(!Number.isFinite(d.getTime()))return '';
    const zone='America/Argentina/Buenos_Aires';
    const day=new Intl.DateTimeFormat('es-AR',{weekday:'short',timeZone:zone}).format(d).replace(/\.$/,'');
    const parts=new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'2-digit',year:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:zone}).formatToParts(d);
    const get=k=>parts.find(p=>p.type===k)?.value||'';
    return day+' '+get('day')+'/'+get('month')+'/'+get('year')+' · '+get('hour')+':'+get('minute');
  }
  function syncCompact(host,playing){
    for(const b of qa('[data-compact-song]',host)){
      const id=b.dataset.compactSong;b.classList.toggle('active',id===selected);
      b.classList.toggle('playing',id===String(playing||''));b.setAttribute('aria-pressed',String(id===selected));
    }
    const play=q('#compactSongActions [data-compact-play]');
    if(play)play.textContent=selected===String(playing||'')?'Ⅱ Pausar':'▶ Escuchar';
  }
  audio.syncSongPlayback=function(host,playing){
    if(host.classList.contains('compact-song-strip')){if(lastGallery)lastGallery.options.playing=playing;syncCompact(host,playing);}
    else originalSync(host,playing);
  };
  function actions(track,options){
    const host=q('#compactSongActions');host.replaceChildren();host.hidden=!track;if(!track)return;
    for(const [label,action,key] of [['▶ Escuchar',options.listen,'play'],['Usar en el reel',options.use,'use'],['Editar',options.edit,'edit'],['Descargar',options.download,'download'],['Eliminar',options.discard,'delete']]){
      if(!action)continue;const b=document.createElement('button');b.type='button';b.textContent=label;
      if(key==='play')b.dataset.compactPlay='';
      if(key==='use'&&String(options.selected)===String(track.id))b.textContent='✓ En el reel';
      b.onclick=async()=>{if(key==='delete'&&!confirm('¿Eliminar esta canción?'))return;b.disabled=true;try{await action(track);}finally{b.disabled=false;}};
      host.append(b);
    }
  }
  function renderCompact(host,tracks,options){
    lastGallery={host,tracks,options};const select=q('#compactGenreSelect'),scroll=host.scrollLeft,genres=options.genres||{};
    const visible=tracks.filter(t=>!t.request?.recordedVoice||t.request.saved||t.saved20);
    const styles=[...new Set(visible.map(genreOf).filter(Boolean))].sort((a,b)=>(genres[a]?.[0]||a).localeCompare(genres[b]?.[0]||b,'es'));
    select.replaceChildren(new Option('Todos los géneros',''),...styles.map(id=>new Option(genres[id]?.[0]||id,id)));
    if(!styles.includes(genreValue))genreValue='';select.value=genreValue;
    const filtered=visible.filter(t=>(!genreValue||genreOf(t)===genreValue)&&(!options.filter||options.filter.includes({lyrics:hasLyrics(t)})));
    host.replaceChildren();host.classList.add('compact-song-strip');const add=document.createElement('button');add.type='button';add.className='reel-add-tile';add.textContent='+';add.title='Crear canción con IA';add.onclick=()=>window.SalmosOpenReelSongForm?.();host.append(add);
    if(!filtered.length){const empty=document.createElement('span');empty.className='compact-empty';empty.textContent=visible.length?'No hay canciones para estos filtros.':options.empty||'Tus canciones aparecerán acá.';host.append(empty);}
    for(const t of filtered){
      const b=document.createElement('button'),name=document.createElement('strong'),genre=document.createElement('span'),date=document.createElement('small');
      b.type='button';b.className='compact-song-tile';b.dataset.compactSong=String(t.id);
      name.textContent=t.name||audio.songName('',t.request?.style,genres);genre.textContent=genres[genreOf(t)]?.[0]||genreOf(t)||'Sin género';date.textContent=songDate(t);
      b.title=name.textContent;b.append(name,genre,date);if(String(options.selected)===String(t.id))b.classList.add('in-reel');
      b.onclick=()=>{selected=String(t.id);actions(t,options);syncCompact(host,options.playing);};host.append(b);
    }
    const track=filtered.find(t=>String(t.id)===selected);if(!track)selected='';actions(track,options);host.scrollLeft=scroll;syncCompact(host,options.playing);
  }
  audio.renderSongGallery=function(host,tracks,options){
    if(host.id==='aiMusicTracks19'){
      if(installed&&q('#musicCatalog')?.value==='ai19'){renderCompact(host,tracks,options);return;}
      if(q('#musicCatalog')?.value==='ai19')lastGallery={host,tracks,options};
      host.classList.remove('compact-song-strip');const actionHost=q('#compactSongActions');if(actionHost)actionHost.hidden=true;
    }
    originalRender(host,tracks,options);
  };
  function iconButton(b,label,icon){
    if(!b)return;b.type='button';b.title=label;b.setAttribute('aria-label',label);
    // Inline vector icons: this iframe does not load the Font Awesome font.
    const paths={
      clone:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
      trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
      microphone:'<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>',
      xmark:'<path d="m6 6 12 12M18 6 6 18"/>',
      ban:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>',
      pencil:'<path d="m4 17 13-13 3 3L7 20l-4 1zM14 7l3 3"/>',
      paintbrush:'<path d="m10 14 8-10 2 2-9 10M10 14c-4-2-6 1-7 5 5 0 8-1 8-3z"/>',
      'arrows-left-right':'<path d="M3 7h18m-4-4 4 4-4 4M21 17H3m4-4-4 4 4 4"/>',
      'circle-half-stroke':'<circle cx="12" cy="12" r="9"/><path d="M12 3v18" /><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
      'magnifying-glass-plus':'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/>',
      expand:'<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>',
      'arrow-right':'<path d="M3 12h18m-7-7 7 7-7 7"/>',
      'arrow-up':'<path d="M12 21V3m-7 7 7-7 7 7"/>',
      'arrow-down':'<path d="M12 3v18m-7-7 7 7 7-7"/>',
      'arrows-up-down-left-right':'<path d="M12 3v18M3 12h18m-12-6 3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3"/>',
      sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
      image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m3 17 6-5 4 4 3-3 5 4"/>',
      'hourglass-half':'<path d="M6 3h12M6 21h12M7 3v4l5 5-5 5v4M17 3v4l-5 5 5 5v4"/>',
      'table-columns':'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
      cloud:'<path d="M7 18a4 4 0 1 1 0-8 6 6 0 0 1 11-2 5 5 0 0 1 0 10z"/>',
      shirt:'<path d="m8 3-6 4 3 6 3-2v10h8V11l3 2 3-6-6-4c0 4-8 4-8 0z"/>',
      rotate:'<path d="M20 9a8 8 0 1 0 0 6M20 3v6h-6"/>',
      'volume-high':'<path d="M3 9h4l5-4v14l-5-4H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
      'wand-magic-sparkles':'<path d="m4 20 13-13 3 3L7 23M7 3v6M4 6h6M18 1v4m-2-2h4M19 16v4m-2-2h4"/>'
    };
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[icon]||paths['wand-magic-sparkles'])+'</svg>';
  }
  function install(){
    if(installed)return;
    const drawers=q('#dockDrawers'),ai=q('#aiMusic19'),created=q('#aiMusicCreationPane'),generated=q('#aiMusicGeneratedPane'),library=q('#aiMusicLibrary');
    if(!drawers||!ai||!created||!generated||!library)return;
    const bg=q('[data-drawer=background]'),add=q('[data-drawer=add]'),effects=q('[data-drawer=effects]'),music=q('[data-drawer=music]'),nav=q('#dockButtons'),rail=q('.motion-rail19'),body=q('.background-body19'),gallery=q('#backgroundGallery'),tabs=q('.background-tabs'),tools=q('.background-tools20'),general=q('[data-effect-panel=general]'),image=q('[data-effect-panel=image]');
    if(![bg,add,effects,music,nav,rail,body,gallery,tabs,tools,general,image].every(Boolean))return;
    installed=true;
    const activate=(id,sub)=>{const button=q('[data-dock='+id+']');if(button&&!button.classList.contains('active'))button.click();if(sub){const b=q('[data-effect-subtab='+sub+']');if(b&&!b.classList.contains('active'))b.click();}};
    const context=(el,id,sub)=>el.addEventListener('pointerdown',event=>{if(event.target.closest('button,input,label,select,textarea,summary'))activate(id,sub);},true);
    const work=q('.workspace');work.insertBefore(rail,q('#reelInspector'));rail.hidden=false;rail.id='reelMotionRail';context(rail,'background');
    q('#componentList').classList.add('reel-component-hidden');nav.classList.add('reel-context-nav');
    const sceneHead=q('.scene-heading'),sceneAdd=q('#addScene'),sceneOrder=q('.scene-order');
    sceneHead.append(sceneAdd);sceneAdd.classList.add('reel-add-scene');sceneAdd.setAttribute('aria-label','Agregar escena');sceneAdd.title='Agregar escena';
    for(const [id,label,icon] of [['duplicateScene','Duplicar escena','clone'],['deleteScene','Eliminar escenas','trash']])iconButton(q('#'+id),label,icon);
    q('#previousScene').hidden=true;q('#nextScene').hidden=true;sceneOrder.classList.add('reel-scene-actions');
    const addTab=q('[data-bg-mode=add]',tabs),originalTab=q('[data-bg-mode].active',tabs)||q('[data-bg-mode=salmos]',tabs);
    if(addTab&&originalTab){addTab.click();const input=q('#backgroundFile',gallery);if(input){const label=input.closest('label');label.classList.add('reel-add-tile');label.title='Agregar fondo';label.setAttribute('aria-label','Agregar fondo');label.replaceChildren(input,document.createTextNode('+'));addTab.hidden=true;const first=()=>{if(gallery.firstElementChild!==label)gallery.prepend(label);};new MutationObserver(first).observe(gallery,{childList:true});originalTab.click();first();}}
    // GIPHY has its own compact toolbar and one horizontally scrolling results strip.
    function arrangeGiphy(){
      if(!gallery.classList.contains('giphy-gallery'))return;
      const mine=q('.my-gifs13',gallery),fold=q('.giphy-search-fold',gallery),rights=q('.giphy-permission',gallery),status=q('output',gallery),brand=q('.giphy-attribution',gallery),own=q('.own-gif-shelf14',gallery),remote=q('.giphy-results',gallery);
      if(!mine||!fold||!rights||!remote)return;
      let toolbar=q('.reel-giphy-toolbar',gallery),strip=q('.reel-giphy-strip',gallery);
      if(!toolbar){toolbar=document.createElement('div');toolbar.className='reel-giphy-toolbar';gallery.append(toolbar);}
      if(!strip){strip=document.createElement('div');strip.className='reel-giphy-strip';gallery.append(strip);}
      const move=(node,host)=>{if(node&&node.parentElement!==host)host.append(node);};
      for(const node of [mine,fold,rights,brand])move(node,toolbar);
      for(const node of [own,remote])move(node,strip);
      const more=qa('button',gallery).find(b=>b.textContent.trim()==='Ver más');move(more,strip);
      if(status){if(!status.classList.contains('reel-giphy-status'))status.classList.add('reel-giphy-status');if(status.parentElement!==gallery)gallery.append(status);}
      const upload=q('.file-button',mine);if(upload&&!upload.classList.contains('reel-gif-upload')){
        upload.classList.add('reel-gif-upload');upload.title='Subir mis GIFs';
        for(const node of upload.childNodes)if(node.nodeType===3)node.textContent='+';
      }
    }
    // Watch gallery structure only; observing our own class changes can starve the UI thread.
    new MutationObserver(arrangeGiphy).observe(gallery,{childList:true,subtree:true});
    arrangeGiphy();
    // Fixed reading order; keep the original controls and handlers.
    const format=q('[data-background-panel14=format]'),framing=q('[data-background-panel14=framing]'),duration=q('.scene-duration',tools);
    tools.replaceChildren(format,framing,general);format.classList.add('reel-control-box');framing.classList.add('reel-control-box');general.classList.add('reel-control-box','reel-general-controls');
    const generalTitle=document.createElement('strong');generalTitle.textContent='Efectos generales';general.prepend(generalTitle);
    // Each control group stays visible and takes exactly one row, independently of active context.
    format.hidden=framing.hidden=general.hidden=image.hidden=false;
    const keepVisible=()=>{for(const panel of [general,image])if(panel.hidden)panel.hidden=false;};
    const visibility=new MutationObserver(keepVisible);
    for(const panel of [general,image])visibility.observe(panel,{attributes:true,attributeFilter:['hidden']});
    // Keep the original controls and invoke their original handlers from compact dropdowns.
    // No effect or project state is stored in the presentation layer.
    function compactChoice(buttons,heading,host){
      if(!buttons.length)return;
      const label=document.createElement('label'),select=document.createElement('select');
      label.className='reel-inline-choice';label.append(document.createTextNode(heading),select);
      select.setAttribute('aria-label',heading);
      for(const [i,button] of buttons.entries()){select.append(new Option(button.textContent.trim(),String(i)));button.classList.add('reel-choice-source');}
      const sync=()=>{const i=buttons.findIndex(b=>b.classList.contains('active'));if(i>=0)select.value=String(i);select.disabled=buttons.every(b=>b.disabled);};
      select.onchange=()=>{const button=buttons[Number(select.value)];if(button&&!button.disabled)button.click();};
      const observer=new MutationObserver(sync);
      for(const button of buttons)observer.observe(button,{attributes:true,attributeFilter:['class','disabled']});
      host.append(label);sync();
    }
    const formatButtons=qa('[data-select-id=ratio]',format);
    const ratioNames={'9:16':'9:16','4:5':'4:5','1:1':'1:1'};
    for(const button of formatButtons){button.title=button.textContent;button.textContent=ratioNames[button.dataset.selectValue]||button.textContent;}
    const formatLabel=q('#ratio',format)?.closest('label');if(formatLabel)for(const child of [...formatLabel.childNodes])if(child.nodeType===3)child.textContent='';
    const groundNames={none:'Sin apoyo',shadow:'Piso y sombra',near:'Cercano'};
    for(const button of qa('[data-ground10]',framing)){button.title=button.textContent;button.textContent=groundNames[button.dataset.ground10]||button.textContent;}
    for(const [key,name] of [['entryFx','Entrada'],['exitFx','Salida']]){
      const buttons=qa('[data-edge-key="'+key+'"]',general),host=buttons[0]?.closest('section');
      if(host){const heading=q('strong',host);if(heading)heading.hidden=true;compactChoice(buttons,name,host);}
    }
    const transitions=qa('[data-select-id=transition]',general);
    if(transitions.length){const label=q('#transition',general)?.closest('label');if(label){label.classList.add('reel-choice-source');compactChoice(transitions,'Transición',label.closest('section')||general);}}
    const transitionDuration=q('#transitionDuration',general)?.closest('label');if(transitionDuration){for(const child of [...transitionDuration.childNodes])if(child.nodeType===3)child.textContent='Seg. ';transitionDuration.title='Duración de la transición';transitionDuration.classList.add('reel-transition-duration');}

    // Flatten the three general effect sections into a single, bounded control row.
    // Their original inputs and buttons stay mounted and retain all existing callbacks.
    const generalFields=document.createElement('div');generalFields.className='reel-general-fields';
    for(const section of qa(':scope > section',general)){
      const label=q('.reel-inline-choice',section);
      if(label){
        const select=q('select',label);
        if(select){for(const option of select.options)option.textContent=label.textContent.startsWith('Entrada')?option.textContent.replace(/^Sin efecto$/,'Sin entrada'):label.textContent.startsWith('Salida')?option.textContent.replace(/^Sin efecto$/,'Sin salida'):option.textContent;}
        generalFields.append(label);
      }
      section.classList.add('reel-original-general');
    }
    if(transitionDuration)generalFields.append(transitionDuration);
    general.append(generalFields);
    // The compact proxy for transition must not disappear with its original label.
    const nativeTransition=q('#transition',general);
    if(nativeTransition&&!qa('.reel-inline-choice',generalFields).some(l=>q('select',l)?.getAttribute('aria-label')==='Transición')){
      const label=document.createElement('label'),proxy=document.createElement('select');
      label.className='reel-inline-choice';label.append(document.createTextNode('Transición'),proxy);proxy.setAttribute('aria-label','Transición');
      for(const opt of nativeTransition.options)proxy.append(new Option(opt.textContent,opt.value));
      const sync=()=>{proxy.value=nativeTransition.value;proxy.disabled=nativeTransition.disabled;};
      proxy.onchange=()=>{const button=qa('[data-select-id=transition]',general).find(b=>b.dataset.selectValue===proxy.value);if(button)button.click();else{nativeTransition.value=proxy.value;nativeTransition.dispatchEvent(new Event('input',{bubbles:true}));nativeTransition.dispatchEvent(new Event('change',{bubbles:true}));}sync();};
      nativeTransition.addEventListener('change',sync);nativeTransition.addEventListener('input',sync);
      new MutationObserver(sync).observe(nativeTransition,{attributes:true,childList:true,subtree:true});
      generalFields.insertBefore(label,transitionDuration||null);sync();
    }
    context(bg,'background');context(general,'effects','general');context(image,'effects','image');context(add,'add');context(music,'music');
    const imageHeading=document.createElement('div');imageHeading.className='reel-image-heading';
    const imageTitle=document.createElement('strong');imageTitle.textContent='Efectos de imagen';imageHeading.append(imageTitle);
    if(duration){
      const dLabel=q('label',duration);
      if(dLabel){dLabel.classList.add('reel-duration-inline');for(const child of dLabel.childNodes)if(child.nodeType===3)child.textContent='Duración de escena (s)';}
      duration.classList.add('reel-scene-duration-general');
      general.append(duration);
    }
    image.prepend(imageHeading);
    const icons={none:'ban',pencil:'pencil',brush:'paintbrush',wipe:'arrows-left-right',before:'circle-half-stroke',zoom:'magnifying-glass-plus',pulse:'expand',slide:'arrow-right',orbit:'arrows-up-down-left-right',spotlight:'sun',polaroid:'image',countdown:'hourglass-half',mirror:'table-columns',fade:'cloud',clean:'shirt',rise:'arrow-up',swing:'rotate',revealDown:'arrow-down'};
    for(const b of qa('#templates [data-template]')){const title=b.querySelector('strong')?.textContent||b.textContent.trim()||b.title;iconButton(b,title,icons[b.dataset.template]||'wand-magic-sparkles');}
    const usage=q('#usageDetails');document.body.append(usage);usage.classList.add('reel-usage-popover');
    new MutationObserver(()=>{if(usage.hidden)return;const a=window.SalmosUsageAnchor;if(!a)return;usage.style.left=Math.max(8,Math.min(innerWidth-310,a.right+7))+'px';usage.style.top=Math.max(8,Math.min(innerHeight-160,a.top))+'px';}).observe(usage,{attributes:true,attributeFilter:['hidden'],childList:true});
    document.addEventListener('pointerdown',event=>{if(!usage.hidden&&!usage.contains(event.target)&&!event.target.closest('.usage-badge'))usage.hidden=true;});
    const sound=q('[data-effect-panel=sound]'),narr=q('[data-drawer=narration]');
    function modal(title,content,onOpen){
      const d=document.createElement('dialog'),bar=document.createElement('div'),heading=document.createElement('strong'),close=document.createElement('button');d.className='reel-floating-dialog';bar.className='reel-floating-head';heading.textContent=title;iconButton(close,'Cerrar','xmark');close.onclick=()=>d.close();bar.append(heading,close);d.append(bar,content);document.body.append(d);return ()=>{onOpen?.();if(!d.open)d.showModal();};
    }
    const openNarr=modal('Añadir narración',narr,()=>activate('narration'));

    const narrBtn=document.createElement('button');iconButton(narrBtn,'Añadir narración','microphone');narrBtn.onclick=openNarr;
    narrBtn.style.display='inline-flex';narrBtn.style.alignItems='center';narrBtn.style.justifyContent='center';narrBtn.style.gap='4px';
    const narrIcon=narrBtn.querySelector('svg');narrIcon.setAttribute('width','14');narrIcon.setAttribute('height','14');narrIcon.style.cssText='width:14px;height:14px;flex:0 0 14px;pointer-events:none';
    narrBtn.append(document.createTextNode('Narración'));

    const wan=q('[data-main-mode=wan]'),reel=q('[data-main-mode=reel]');if(wan&&reel)reel.after(wan);
    // Music: one full-width strip; generation form opens in a modal without losing its inputs.
    const select=q('#musicCatalog'),modeButtons=qa('[data-select-id=musicCatalog]');
    for(const b of modeButtons){if(b.dataset.selectValue==='original')b.textContent='Bases';if(b.dataset.selectValue==='ai19')b.textContent='IA';if(b.dataset.selectValue==='library')b.textContent='Mis audios';}
    const header=document.createElement('div');header.className='reel-music-filters';
    const genre=document.createElement('label');genre.className='compact-genre-select';genre.title='Filtrar por género';genre.innerHTML='<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 4h18l-7 8v6l-4 2v-8z"/></svg>';
    const genreSelect=document.createElement('select');genreSelect.id='compactGenreSelect';genreSelect.setAttribute('aria-label','Filtrar canciones por género');genreSelect.append(new Option('Todos los géneros',''));genre.append(genreSelect);
    const filter=q('.song-filter',library);if(filter)header.append(filter);header.append(genre);
    const musicHead=q('.music-heading',music);if(musicHead)musicHead.append(header);else music.prepend(header);
    genreSelect.onchange=()=>{genreValue=genreSelect.value;if(select.value==='ai19'&&lastGallery)renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);else syncBases();};
    const actionHost=document.createElement('div');actionHost.id='compactSongActions';actionHost.hidden=true;library.append(actionHost);
    const createDialog=document.createElement('dialog');createDialog.className='reel-floating-dialog reel-create-song-dialog';const close=document.createElement('button');iconButton(close,'Cerrar creación de canción','xmark');close.onclick=()=>createDialog.close();
    const title=document.createElement('strong');title.textContent='Crear canción con IA';const bar=document.createElement('div');bar.className='reel-floating-head';bar.append(title,close);
    const launcher=document.createElement('a');launcher.className='primary button song-main-action reel-single-launcher';launcher.href=audio.launcherFile;launcher.download='INICIAR_SALMOS.bat';launcher.textContent='Descargar iniciador';
    // Delegate to the original download action so connection/retry messages remain intact.
    launcher.addEventListener('click',event=>{const original=q('#reelSongActions a[download]');if(original){event.preventDefault();original.click();}});
    const headerActions=document.createElement('div');headerActions.className='reel-modal-head-actions';headerActions.append(launcher,close);bar.append(headerActions);
    const left=document.createElement('div'),right=document.createElement('div');left.className='reel-ai-settings';right.className='reel-ai-content';
    const nameField=q('#aiMusicName19').closest('label'),voiceModes=q('.ai-music-options19',created),styles=q('#aiStyleChoices19'),genreHeading=styles.previousElementSibling,description=q('#aiGenreDescription'),variant=q('#aiMusicVariant');
    const details=q('#aiMusicStyle19').closest('label'),lyrics=q('#aiMusicLyrics19').closest('label'),durationFields=q('.ai-music-actions19',created),durationHelp=q('#reelSongDuration');
    left.append(...[nameField,voiceModes,genreHeading,styles,description,...qa('.music-options20',created)].filter(Boolean));
    right.append(...[variant,details,lyrics,durationFields,durationHelp].filter(Boolean));
    created.append(left,right);
    // Generation logic dynamically moves its own bar after lyrics or duration. Both targets
    // now live in the right column; the original action is never cloned or removed.
    const generation=q('#reelSongActions');if(generation)right.append(generation);
    createDialog.append(bar,created);ai.prepend(createDialog);
    window.SalmosOpenReelSongForm=()=>{activate('music');if(select.value!=='ai19'){select.value='ai19';select.dispatchEvent(new Event('change',{bubbles:true}));}if(!createDialog.open)createDialog.showModal();};
    // The native editor opens its own floating song editor. Keep it above the creation dialog.
    const upload=q('#musicFile')?.closest('label'),results=q('#musicResults');if(upload){upload.classList.add('reel-add-tile');const input=q('input',upload);upload.replaceChildren(input,document.createTextNode('+'));upload.title='Subir audio de la PC';}
    function syncBases(){
      if(select.value!=='original')return;
      const grid=q('.audio-choice-grid',results);if(!grid)return;
      const cards=qa('.audio-choice-card',grid);const group=card=>{const text=q('[data-music-track]',card)?.dataset.musicTrackName||'';return text.split('·').slice(1).join('·').trim()||'Otros';};
      const names=[...new Set(cards.map(group))].sort((a,b)=>a.localeCompare(b,'es')),value=genreSelect.value;
      genreSelect.replaceChildren(new Option('Todos los géneros',''),...names.map(name=>new Option(name,name)));genreSelect.value=names.includes(value)?value:'';
      for(const card of cards)card.hidden=!!genreSelect.value&&group(card)!==genreSelect.value;
      if(upload&&grid.firstElementChild!==upload)grid.prepend(upload);
      const filters=q('.music-lists',results);if(filters&&filters.parentElement!==header){q('.music-lists',header)?.remove();header.prepend(filters);}
    }
    const syncMusic=()=>{const ia=select.value==='ai19';if(filter)filter.hidden=!ia;const baseFilter=q('.music-lists',header);if(baseFilter)baseFilter.hidden=ia||select.value!=='original';if(select.value==='original')syncBases();if(!ia&&createDialog.open)createDialog.close();};
    select.addEventListener('change',syncMusic);new MutationObserver(()=>{if(select.value==='original')syncBases();}).observe(results,{childList:true,subtree:true});
    const controls=q('#musicSelectionControls');music.append(controls);
    const modeHost=modeButtons[0]?.parentElement;
    if(modeHost){
      modeHost.classList.add('reel-music-modes');
      const soundBtn=document.createElement('button');soundBtn.type='button';soundBtn.textContent='Efectos de sonido';soundBtn.className='reel-sound-tab';soundBtn.setAttribute('aria-pressed','false');
      const ownMode=modeButtons.find(b=>b.dataset.selectValue==='library');if(ownMode)ownMode.after(soundBtn);else modeHost.append(soundBtn);
      soundBtn.after(narrBtn);
      sound.classList.add('reel-sound-catalog');music.append(sound);
      const setSoundMode=(on)=>{
        music.classList.toggle('reel-sound-mode',on);
        soundBtn.classList.toggle('active',on);soundBtn.setAttribute('aria-pressed',String(on));
        if(on){sound.hidden=false;header.hidden=true;}
        else{sound.hidden=true;header.hidden=false;syncMusic();}
      };
      soundBtn.onclick=()=>{activate('effects','sound');setSoundMode(true);};
      modeHost.addEventListener('click',event=>{if(event.target.closest('[data-select-id=musicCatalog]'))setSoundMode(false);},true);
      select.addEventListener('change',()=>setSoundMode(false));
      const nativeSound=q('[data-effect-subtab=sound]');
      if(nativeSound)new MutationObserver(()=>{if(nativeSound.classList.contains('active')&&q('[data-dock=effects]')?.classList.contains('active'))setSoundMode(true);}).observe(nativeSound,{attributes:true,attributeFilter:['class']});
      context(sound,'effects','sound');
    }
    const scope=q('#sceneScopeFooter');if(scope){
      // Leave the footer in its original dock, outside the scrolling gallery region.
      scope.classList.add('reel-fixed-scope');
    }
    syncMusic();
    // The visible editor must never depend on an invisible navigation tab.
    const mainPanels=[bg,effects,add,music];
    const syncPanelVisibility=()=>{if(document.body.classList.contains('wan-mode'))return;for(const panel of mainPanels)if(panel.hidden)panel.hidden=false;keepVisible();};
    const panelsObserver=new MutationObserver(syncPanelVisibility);
    for(const panel of mainPanels)panelsObserver.observe(panel,{attributes:true,attributeFilter:['hidden']});
    new MutationObserver(syncPanelVisibility).observe(document.body,{attributes:true,attributeFilter:['class']});
    syncPanelVisibility();
    document.body.classList.add('compact-reel-layout','reel-single-screen');
    if(lastGallery&&select.value==='ai19')renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);
  }
  const ready=new MutationObserver(()=>{if(document.documentElement.dataset.studioReady==='true'){ready.disconnect();install();}});
  if(document.documentElement.dataset.studioReady==='true')install();else ready.observe(document.documentElement,{attributes:true,attributeFilter:['data-studio-ready']});
})();