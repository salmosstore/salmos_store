/* SALMOS: compact reel layout. Keeps the existing editor actions and project data. */
(()=>{
  'use strict';
  const q=(s,root=document)=>root.querySelector(s),qa=(s,root=document)=>[...root.querySelectorAll(s)];
  const visual=['background','add','effects'];
  const audio=window.SalmosAudioStudio;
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
    host.replaceChildren();host.classList.add('compact-song-strip');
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
  function wrap(panel,leftNodes,rightNodes){
    const left=document.createElement('div'),right=document.createElement('div');
    left.className='compact-effect-gallery';right.className='compact-effect-controls';
    left.append(...leftNodes.filter(Boolean));right.append(...rightNodes.filter(Boolean));panel.append(left,right);panel.classList.add('compact-effect-panel');
  }
  function install(){
    if(installed)return;
    const drawers=q('#dockDrawers'),ai=q('#aiMusic19'),created=q('#aiMusicCreationPane'),generated=q('#aiMusicGeneratedPane'),library=q('#aiMusicLibrary');
    if(!drawers||!ai||!created||!generated||!library)return;
    installed=true;
    // All three visual groups stay together. The original navigation still activates the relevant scene context.
    const syncVisual=()=>{
      const active=q('#dockButtons [data-dock].active')?.dataset.dock;
      document.body.classList.toggle('compact-visual-open',visual.includes(active));
    };
    const nav=q('#dockButtons');new MutationObserver(syncVisual).observe(nav,{subtree:true,attributes:true,attributeFilter:['class']});syncVisual();
    for(const id of visual){
      const panel=q('[data-drawer='+id+']'),button=q('[data-dock='+id+']');
      const activate=event=>{
        if(!document.body.classList.contains('compact-visual-open')||button.classList.contains('active'))return;
        if(event.type==='focusin'||event.target.closest('button,input,label,select,textarea,summary'))button.click();
      };
      panel.addEventListener('click',activate,true);panel.addEventListener('focusin',activate);
    }
    const layout=q('.background-layout19'),body=q('.background-body19'),rail=q('.motion-rail19'),tabs=q('.background-tabs'),gallery=q('#backgroundGallery');
    const addTab=q('[data-bg-mode=add]',tabs),originalTab=q('[data-bg-mode].active',tabs)||q('[data-bg-mode=salmos]',tabs);
    addTab.click();const addLabel=q('#backgroundFile',gallery)?.closest('label');
    if(addLabel){
      addLabel.classList.add('compact-add-background');addTab.hidden=true;
      const addFirst=()=>{if(gallery.firstElementChild!==addLabel)gallery.prepend(addLabel);};
      new MutationObserver(addFirst).observe(gallery,{childList:true});originalTab.click();addFirst();
    }
    const motion=document.createElement('button');motion.type='button';motion.textContent='Movimiento';motion.setAttribute('aria-pressed','false');
    rail.hidden=true;body.append(rail);tabs.append(motion);
    motion.onclick=()=>{rail.hidden=false;gallery.hidden=true;motion.classList.add('active');motion.setAttribute('aria-pressed','true');qa('[data-bg-mode]',tabs).forEach(b=>b.classList.remove('active'));};
    for(const b of qa('[data-bg-mode]',tabs))b.addEventListener('click',()=>{rail.hidden=true;gallery.hidden=false;motion.classList.remove('active');motion.setAttribute('aria-pressed','false');});
    // Keep the existing effect buttons and timing inputs, including confirm/reset.
    wrap(q('[data-effect-panel=image]'),[q('#templates')],[q('#effectSettingsBody')]);
    wrap(q('[data-effect-panel=sound]'),[q('#soundChoices')],[q('#soundSelectionControls'),q('#soundEvents')]);
    const general=q('[data-effect-panel=general]'),duration=q('#transitionDuration')?.closest('label');
    const generalNodes=[...general.children];wrap(general,generalNodes,[duration]);
    // IA: launcher, filter strip, same-sized song cards, then creation controls.
    const launcher=document.createElement('a');launcher.className='button compact-reel-launcher';launcher.href=audio.launcherFile;launcher.download='INICIAR_SALMOS.bat';launcher.textContent='↓ Descargar iniciador';
    ai.prepend(launcher);ai.insertBefore(generated,created);
    const header=document.createElement('div');header.className='compact-song-heading';header.append(q('h3',generated));
    const genre=document.createElement('label');genre.className='compact-genre-select';genre.title='Filtrar por género';
    genre.innerHTML='<i class="fa-solid fa-filter" aria-hidden="true"></i><span aria-hidden="true">⌄</span>';
    const select=document.createElement('select');select.id='compactGenreSelect';select.setAttribute('aria-label','Filtrar canciones por género');select.append(new Option('Todos los géneros',''));
    select.onchange=()=>{genreValue=select.value;if(lastGallery)renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);};genre.append(select);header.append(genre);generated.prepend(header);
    const filter=q('.song-filter',library);if(filter){header.insertBefore(filter,genre);}
    const actionHost=document.createElement('div');actionHost.id='compactSongActions';actionHost.hidden=true;library.append(actionHost);
    new MutationObserver(()=>{const isAI=library.parentElement===generated;if(filter&&filter.parentElement!==(isAI?header:library)){if(isAI)header.insertBefore(filter,genre);else library.prepend(filter);}if(!isAI)actionHost.hidden=true;}).observe(generated.parentElement.parentElement,{childList:true,subtree:true});
    // Move only existing nodes, never copy inputs or listeners.
    const heading=document.createElement('strong');heading.className='compact-create-title';heading.textContent='Generar una canción nueva';
    const basics=document.createElement('div'),styles=document.createElement('div'),words=document.createElement('div');
    basics.className='compact-music-basics';styles.className='compact-music-styles';words.className='compact-music-words';
    const style=q('#aiStyleChoices19');basics.append(q('#aiMusicName19').closest('label'),q('.ai-music-options19',created));
    styles.append(style.previousElementSibling,style,q('#aiGenreDescription'),...qa('.music-options20',created));
    words.append(q('#aiMusicStyle19').closest('label'),q('#aiMusicLyrics19').closest('label'));
    created.prepend(heading,basics,styles,words);
    document.body.classList.add('compact-reel-layout');
    if(lastGallery&&q('#musicCatalog').value==='ai19')renderCompact(lastGallery.host,lastGallery.tracks,lastGallery.options);
  }
  const ready=new MutationObserver(()=>{if(document.documentElement.dataset.studioReady==='true'){ready.disconnect();install();}});
  if(document.documentElement.dataset.studioReady==='true')install();else ready.observe(document.documentElement,{attributes:true,attributeFilter:['data-studio-ready']});
})();