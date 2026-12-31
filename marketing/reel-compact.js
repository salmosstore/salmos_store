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
    if(!b)return;b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<i class="fa-solid fa-'+icon+'" aria-hidden="true"></i>';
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
    // Fixed reading order; keep the original controls and handlers.
    const format=q('[data-background-panel14=format]'),framing=q('[data-background-panel14=framing]'),duration=q('.scene-duration',tools);
    tools.replaceChildren(format,framing,general);format.classList.add('reel-control-box');framing.classList.add('reel-control-box');general.classList.add('reel-control-box','reel-general-controls');
    const generalTitle=document.createElement('strong');generalTitle.textContent='Efectos generales';general.prepend(generalTitle);
    context(bg,'background');context(general,'effects','general');context(image,'effects','image');context(add,'add');context(music,'music');
    const imageHeading=document.createElement('div');imageHeading.className='reel-image-heading';imageHeading.textContent='Efectos de imagen';
    if(duration)imageHeading.append(duration);image.prepend(imageHeading);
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
    const openSound=modal('Efectos de sonido',sound,()=>activate('effects','sound'));
    const ideas=q('#ideasIcon'),narrBtn=document.createElement('button');iconButton(narrBtn,'Añadir narración','microphone');narrBtn.onclick=openNarr;ideas.before(narrBtn);
    const soundBtn=document.createElement('button');iconButton(soundBtn,'Efectos de sonido','volume-high');soundBtn.onclick=openSound;imageHeading.append(soundBtn);
    const wan=q('[data-main-mode=wan]'),reel=q('[data-main-mode=reel]');if(wan&&reel)reel.after(wan);
    // Music: one full-width strip; generation form opens in a modal without losing its inputs.
    const select=q('#musicCatalog'),modeButtons=qa('[data-select-id=musicCatalog]');
    for(const b of modeButtons){if(b.dataset.selectValue==='original')b.textContent='Bases';if(b.dataset.selectValue==='ai19')b.textContent='IA';if(b.dataset.selectValue==='library')b.textContent='Mis audios';}
    const header=document.createElement('div');header.className='reel-music-filters';
    const genre=document.createElement('label');genre.className='compact-genre-select';genre.title='Filtrar por género';genre.innerHTML='<i class="fa-solid fa-filter" aria-hidden="true"></i>';
    const genreSelect=document.createElement('select');genreSelect.id='compactGenreSelect';genreSelect.setAttribute('aria-label','Filtrar canciones por género');genreSelect.append(new Option('Todos los géneros',''));genre.append(genreSelect);
    const filter=q('.song-filter',library);if(filter)header.append(filter);header.append(genre);
    const musicHead=q('.music-heading',music);if(musicHead)musicHead.append(header);else music.prepend(header);
    genreSelect.onchange=()=>{genreValue=genreSelect.value;if(select.value==='ai19'&&lastGallery)renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);else syncBases();};
    const actionHost=document.createElement('div');actionHost.id='compactSongActions';actionHost.hidden=true;library.append(actionHost);
    const createDialog=document.createElement('dialog');createDialog.className='reel-floating-dialog reel-create-song-dialog';const close=document.createElement('button');iconButton(close,'Cerrar creación de canción','xmark');close.onclick=()=>createDialog.close();
    const title=document.createElement('strong');title.textContent='Crear canción con IA';const bar=document.createElement('div');bar.className='reel-floating-head';bar.append(title,close);
    const launcher=document.createElement('a');launcher.className='button';launcher.href=audio.launcherFile;launcher.download='INICIAR_SALMOS.bat';launcher.textContent='↓ Descargar iniciador';createDialog.append(bar,launcher,created);ai.prepend(createDialog);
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
    const controls=q('#musicSelectionControls');music.append(controls);syncMusic();
    document.body.classList.add('compact-reel-layout','reel-single-screen');
    if(lastGallery&&select.value==='ai19')renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);
  }
  const ready=new MutationObserver(()=>{if(document.documentElement.dataset.studioReady==='true'){ready.disconnect();install();}});
  if(document.documentElement.dataset.studioReady==='true')install();else ready.observe(document.documentElement,{attributes:true,attributeFilter:['data-studio-ready']});
})();