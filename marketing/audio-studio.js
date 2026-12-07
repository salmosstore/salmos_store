(() => {
  'use strict';
  const newId=()=>crypto.randomUUID().replaceAll('-','');
  const offline=(channels,length,rate)=>new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(channels,Math.max(1,length),rate);
  const audioTypes={aac:'audio/aac',flac:'audio/flac',m4a:'audio/mp4',mp3:'audio/mpeg',ogg:'audio/ogg',
    opus:'audio/ogg',wav:'audio/wav',webm:'audio/webm',aif:'audio/aiff',aiff:'audio/aiff'};
  const audioName=file=>file.name.replace(/\.[^.]+$/,'').trim().slice(0,100)||'Audio subido';
  const launcherFile='INICIAR_SALMOS.bat?v=28.28';
  const maxSongDuration=600;
  const durationChoices=[10,15,20,30,45,60,90,120,150,180,240,300,360,600];
  const songApiVersion=20,productionVersion=28;
  const connectionAttempts=2;
  const lyricWords=text=>(text||'').replace(/\[[^\]\n]*\]/g,'').match(/[\p{L}\p{N}]+/gu)||[];
  const trackLyrics=track=>track.request?.lyrics??track.lyrics??'';
  const lyricKey=lyrics=>lyricWords(lyrics.normalize('NFC')).join(' ').toLocaleLowerCase('es');
  const canUseBeat=track=>!track.request?.voiceOnly&&track.uploadKind!=='recording'&&!lyricWords(trackLyrics(track)).length;
  let recentSongId='';
  function songName(name,style,genres){
    const label=genres?.[style]?.[0]||style||'Sin estilo';
    const text=name?.trim()||'',base=text.replace(/ · (?:nueva versión|con letra)$/i,'');
    const automatic=!base||/^Mi canción$/i.test(base)||Object.values(genres||{}).some(([genre])=>base==='Mi canción · '+genre);
    return automatic?'Mi canción · '+label:text;
  }
  function uploadRoots(tracks){
    const byId=new Map(tracks.map(track=>[String(track.id),track])),roots=new Map();
    const declared=track=>/\byo suelto la tristeza y suelto el enojo\b/.test([track.name,track.lyrics,track.request?.name,track.request?.lyrics].filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' '));
    const declaredSource=tracks.filter(declared).sort((a,b)=>Number(a.createdAt||0)-Number(b.createdAt||0))[0],declaredRoot=declaredSource?.request?.uploadRootId||declaredSource?.id;
    function root(track,seen=new Set()){
      const id=String(track.id),r=track.request||{};if(roots.has(id))return roots.get(id);if(seen.has(id))return null;seen.add(id);
      const explicit=r.uploadRootId||track.uploadRootId;
      if(explicit||track.uploadKind||r.uploadKind||r.origin==='uploaded'||track.origin==='uploaded'){const found=String(explicit||r.originalSourceId||id);roots.set(id,found);return found;}
      const ref=r.reference||track.reference||{};const parentIds=[r.parentId,r.versionOf,ref.id,r.referenceId,r.sourceTrackId,r.sourceId,r.originalSourceId,track.originalSourceId,track.parentId].filter(Boolean).map(String);
      for(const parentId of parentIds){const parent=byId.get(parentId);if(!parent)continue;const found=root(parent,new Set(seen));if(found){roots.set(id,found);return found;}}
      const knownAIParent=parentIds.some(parentId=>{const p=byId.get(parentId);return p&&!p.uploadKind&&!p.request?.uploadRootId&&!p.request?.voiceOnly&&!p.request?.recordedVoice&&p.request?.origin!=='uploaded';});
      const declaredUpload=declared(track);
      const legacyUpload=declaredUpload||r.recordedVoice||ref.uploaded||['uploaded','upload','recording','recorded','file'].includes(ref.kind||ref.type)||r.cleanupSource||r.uploadedAudio||r.audioSource==='upload'||r.voiceOnly&&!knownAIParent;
      if(legacyUpload){const found=String(ref.uploaded&&ref.id?ref.id:declaredUpload?declaredRoot:parentIds[0]||id);roots.set(id,found);return found;}
      return null;
    }
    tracks.forEach(track=>root(track));return roots;
  }
  function uploadGroups(tracks,roots){
    const groups=new Map();
    for(const track of tracks){const id=roots.get(String(track.id));if(!id)continue;
      if(!groups.has(id))groups.set(id,{id:'upload:'+id,rootId:id,lyrics:'',tracks:[]});
      groups.get(id).tracks.push(track);
    }
    for(const group of groups.values())group.tracks.sort((a,b)=>String(a.id)===group.rootId?-1:String(b.id)===group.rootId?1:Number(a.createdAt||0)-Number(b.createdAt||0));
    return [...groups.values()];
  }

  function generationState(data,{instrumental=false,recordedVoice=false,lyrics='',needsLyrics=false,working=false}={}){
    if(working)return {help:'Preparando tu canción…'};
    if(!data)return {download:true,help:'Después abrilo desde Descargas y dejá su ventana abierta.'};
    if(!(data.songApi>=productionVersion))return {download:true,help:'Hay un iniciador anterior abierto. Cerralo y abrí la versión actualizada.'};
    if(data.setup?.state!=='ready')return {help:data.setup?.message||'Esperando a que el iniciador indique SALMOS listo…'};
    if(!data.installed)return {help:'El iniciador está abierto. Falta ACE-Step para generar canciones.'};
    if(data.missingCheckpoints?.length)return {help:'Faltan modelos de ACE-Step · '+data.missingCheckpoints.join(', ')};
    if(data.externalBusy)return {help:'Cerrá la ventana aparte de ACE-Step o WanGP para generar desde SALMOS.'};
    if(data.wanBusy)return {help:'Esperando a que termine el movimiento de video…'};
    if(data.voiceStage)return {help:data.voiceStage};
    if(data.job?.state==='running')return {help:'El iniciador ya está generando una canción.'};
    if(data.productionJob?.state==='running')return {help:'Esperando a que termine la producción musical…'};
    if(needsLyrics&&!instrumental&&!recordedVoice){
      if(!lyricWords(lyrics).length)return {help:'SALMOS listo · Escribí la letra para poder generar.'};
      if(lyrics.length>3000)return {help:'SALMOS listo · La letra puede tener hasta 3.000 caracteres.'};
    }
    const reviewPending=!instrumental&&!recordedVoice&&data.setup.lyricsReady===false;
    return {ready:true,help:reviewPending?'SALMOS listo · Revisión automática de letra pendiente':'SALMOS listo'};
  }

  function monitorInitiator(helperFetch){
    const viewers=new Set(),listeners=new Set();
    let data=null,pending,timer=0,misses=0,wasReady=false;
    function probe(){
      if(pending)return pending;
      clearTimeout(timer);
      pending=(async()=>{
        try{
          const response=await helperFetch('/api/music',{cache:'no-store'},2800);
          data=await response.json();misses=0;
          if(data.setup?.state==='ready')wasReady=true;
        }catch{data=null;misses++;}
        finally{
          pending=null;
          if(viewers.size&&!document.hidden&&misses<connectionAttempts){
            timer=setTimeout(probe,misses?1800:2400);
          }
          for(const listener of listeners)listener(data);
        }
        return data;
      })();
      return pending;
    }
    function check(){misses=0;return probe();}
    function watch(viewer,visible){
      if(visible&&!viewers.has(viewer)){viewers.add(viewer);void check();}
      if(!visible&&viewers.delete(viewer)&&!viewers.size){
        clearTimeout(timer);data=null;
      }
    }
    function resume(){if(viewers.size&&!document.hidden)void check();}
    window.addEventListener('focus',resume);
    document.addEventListener('visibilitychange',resume);
    return {get data(){return data;},get offline(){return misses>=connectionAttempts;},
      get wasReady(){return wasReady;},check,watch,subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);}};
  }

  function generationBar(){
    const element=document.createElement('div');element.className='song-generate-bar';
    element.innerHTML=`<div class="song-generate-main">
      <a class="primary button song-main-action" href="${launcherFile}" download="INICIAR_SALMOS.bat">Descargar iniciador</a>
      <button type="button" class="primary song-main-action" hidden></button>
      <button type="button" class="song-cancel" hidden>Cancelar generación</button>
      <button type="button" class="song-reconnect" hidden>Reintentar conexión</button>
    </div><output class="song-generate-help" aria-live="polite"></output>`;
    const download=element.querySelector('a'),[generate,cancel,reconnect]=element.querySelectorAll('button');
    const help=element.querySelector('output');
    let downloadedAt=0,updating=false;
    download.onclick=event=>{
      const now=Date.now();
      if(now-downloadedAt<1800){event.preventDefault();return;}
      downloadedAt=now;
      help.textContent=downloadHelp();
      if(element.dataset.offline==='true')reconnect.hidden=false;
    };
    function downloadHelp(){
      return (updating?'Cerrá el iniciador anterior y abrí el nuevo desde Descargas. ':
        'Abrí INICIAR_SALMOS.bat desde Descargas y dejá la ventana abierta. ')+
        'La conexión se comprueba al volver a esta ventana.';
    }
    function update(state,{label='Generar canción',job=false,paused=false,cancelling=false,offline=false,wasReady=false}={}){
      download.hidden=!state.download;
      generate.hidden=!!state.download;
      if(generate.textContent!==label)generate.textContent=label;
      generate.disabled=!state.ready;
      cancel.hidden=!job||paused;cancel.disabled=cancelling;
      reconnect.hidden=!(paused||offline&&(wasReady||downloadedAt));
      reconnect.disabled=cancelling;
      element.dataset.offline=String(offline);
      updating=state.download&&state.help.includes('anterior');
      const message=downloadedAt&&state.download?downloadHelp():state.help;
      if(help.textContent!==message)help.textContent=message;
      element.dataset.ready=state.ready?'true':'false';
    }
    return {element,generate,cancel,reconnect,update};
  }

  function groupSongs(tracks){
    const groups=new Map();
    const timestamp=track=>{
      const at=Number(track.createdAt)||0;
      return at>1e11?at/1000:at;
    };
    for(const track of [...tracks].sort((a,b)=>timestamp(b)-timestamp(a)||
      (a.name||'').localeCompare(b.name||'','es',{numeric:true}))){
      const lyrics=trackLyrics(track);
      const key=lyricKey(lyrics);
      const id=key?'lyric:'+key:'audio:'+track.id;
      if(!groups.has(id))groups.set(id,{id,lyrics:key?lyrics:'',tracks:[]});
      groups.get(id).tracks.push(track);
    }
    return [...groups.values()];
  }
  function appendLyrics(host,lyrics){
    if(!lyrics)return;
    const box=document.createElement('details'),summary=document.createElement('summary'),text=document.createElement('p');
    const first=lyrics.split(/\r?\n/).find(line=>line.trim()&&!/^\s*\[/.test(line))||'Letra';
    summary.textContent='Letra · '+first.trim().slice(0,74);
    text.textContent=lyrics;box.append(summary,text);host.append(box);
    return box;
  }

  function createSongFilter(change){
    const element=document.createElement('div');
    element.className='song-filter';
    element.setAttribute('role','group');
    element.setAttribute('aria-label','Filtrar canciones por letra');
    let selected='all';
    function set(id){
      if(id===selected)return;
      selected=id;
      for(const item of element.children)item.setAttribute('aria-pressed',String(item.dataset.filter===id));
      change();
    }
    for(const [id,label] of [['all','Todas'],['vocal','Con letra'],['instrumental','Sin letra']]){
      const button=document.createElement('button');
      button.type='button';button.textContent=label;button.setAttribute('aria-pressed',String(selected===id));
      button.dataset.filter=id;button.onclick=()=>set(id);
      element.append(button);
    }
    return {element,set,includes:group=>selected==='all'||(selected==='vocal')===!!group.lyrics};
  }

  function songVersionButtons(host,track,open){
    const choices=[['Generar con otro estilo',false]];
    if(canUseBeat(track))choices.push(['Agregar letra al ritmo',true]);
    for(const [label,sameBeat] of choices){
      const button=document.createElement('button');button.type='button';button.textContent=label;
      button.onclick=()=>open(track,sameBeat);
      host.append(button);
    }
  }

  function syncSongPlayback(host,playing){
    const highlighted=playing||recentSongId;
    for(const row of host.querySelectorAll('[data-song-id]')){
      const isPlaying=!!playing&&row.dataset.songId===playing;
      const selected=row.dataset.songId===highlighted;
      const marker=row.querySelector('.song-list-state'),button=row.querySelector('[data-song-play]');
      row.dataset.songState=selected?(isPlaying?'playing':'recent'):'';
      marker.hidden=!selected;
      if(selected)marker.textContent=isPlaying?'Reproduciendo':'Recién generada';
      const label=isPlaying?'Ⅱ Pausar':'▶ Escuchar';
      if(button.textContent!==label)button.textContent=label;
    }
  }

  function renderSongGallery(host,tracks,{filter,genres,listen,playing,edit,download,variant,use,selected,uploadGrouping=false,classify,discard,empty,busy=false}){
    const expanded=new Set([...host.querySelectorAll('.song-group:has(details[open])')].map(group=>group.dataset.songGroup));
    const fragment=document.createDocumentFragment();
    const visible=tracks.filter(t=>uploadGrouping||!t.request?.recordedVoice||t.request.saved||t.saved20),roots=uploadRoots(tracks);
    const groups=(uploadGrouping?uploadGroups(visible,roots):groupSongs(visible)).filter(group=>!filter||(group.rootId?group.tracks.some(track=>filter.includes({lyrics:trackLyrics(track)})):filter.includes(group)));
    for(const group of groups){
      const card=document.createElement('article');
      card.className='song-group';card.dataset.songGroup=group.id;
      if(group.rootId){const root=group.tracks.find(track=>String(track.id)===group.rootId)||group.tracks[0],heading=document.createElement('h3');heading.textContent=root.name||'Audio subido';card.classList.add('song-upload-group');card.append(heading);}
      if(group.lyrics)appendLyrics(card,group.lyrics).open=expanded.has(group.id);
      for(const track of group.tracks){
        const row=document.createElement('div'),description=document.createElement('div');
        const title=document.createElement('strong'),meta=document.createElement('small'),actions=document.createElement('div');
        const heading=document.createElement('div'),marker=document.createElement('span');
        row.className='song-list-row';row.dataset.songId=track.id;actions.className='song-actions20';
        heading.className='song-list-title';marker.className='song-list-state';marker.hidden=true;
        title.textContent=track.name||songName('',track.request?.style,genres);
        if(String(track.id)===String(selected)){const check=document.createElement('span');check.className='song-in-reel';check.textContent='✓ En el reel';heading.append(check);row.dataset.inReel='true';}
        const request=track.request||{};
        const genre=genres[request.galleryStyle??request.style]?.[0];
        const origin=request.voiceOnly?'Voz limpia':track.uploadKind==='song'?'Canción subida':track.uploadKind==='recording'?'Grabación subida':
          genre||(request.parentId?'Versión editada':group.lyrics?'Canción':'Audio');
        meta.textContent=[origin,request.instrumental?'Instrumental':'',request.reference?'Sobre '+request.reference.name:'',
          track.duration>0?durationText(track.duration):''].filter(Boolean).join(' · ');
        if(group.rootId){meta.textContent=(String(track.id)===group.rootId&&(track.uploadKind||request.uploadKind)?'Original subido':'Versión')+' · '+meta.textContent;}
        heading.append(title,marker);if(request.trialIndex){const trial=document.createElement('small');trial.className='song-trial-badge';trial.textContent='Prueba '+request.trialIndex;heading.append(trial);}description.append(heading,meta);
        if(group.rootId&&trackLyrics(track))appendLyrics(description,trackLyrics(track));
        if(['review','unchecked'].includes(track.lyricsCheck?.status)){
          const review=document.createElement('small');review.className='song-lyric-review';
          review.textContent='Letra por revisar';review.title=lyricsCheckText(track.lyricsCheck);description.append(review);
        }
        for(const [label,action] of [['▶ Escuchar',listen],['Editar',edit],['Descargar',download]]){
          const button=document.createElement('button');button.type='button';button.textContent=label;
          if(action===listen)button.dataset.songPlay='';
          button.onclick=async()=>{
            button.disabled=true;
            try{await action(track);}
            finally{button.disabled=false;}
          };
          actions.append(button);
        }
        if(use){const button=document.createElement('button');button.type='button';button.textContent=String(track.id)===String(selected)?'✓ Usada en el reel':'Usar en el reel';button.onclick=()=>use(track);actions.append(button);}
        if(variant)songVersionButtons(actions,track,variant);
        if(classify&&!uploadGrouping){const b=document.createElement('button');b.type='button';b.textContent='Mover a Audios + IA';b.onclick=()=>classify(track);actions.append(b);}
        for(const button of actions.children)button.disabled=busy;
        if(discard){
          const remove=document.createElement('button');remove.type='button';remove.className='song-discard';
          remove.title='Descartar audio';remove.setAttribute('aria-label','Descartar '+title.textContent);
          remove.innerHTML='<i class="fa-solid fa-trash-can" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg></i>';
          remove.onclick=async()=>{
            if(!confirm('¿Estás segura de eliminar «'+title.textContent+'»?'))return;
            remove.disabled=true;
            try{await discard(track);}finally{remove.disabled=false;}
          };
          actions.append(remove);
        }
        row.append(description,actions);card.append(row);
      }
      fragment.append(card);
    }
    host.replaceChildren(fragment);
    syncSongPlayback(host,playing);
    if(!groups.length)host.textContent=tracks.length?'No hay audios con este filtro.':empty;
  }

  function versionSettings(track,sameBeat){
    const request=track.request||{},lyrics=trackLyrics(track);
    const name=(track.name||'Mi canción').slice(0,79)+(sameBeat?' · con letra':' · nueva versión');
    return {name,lyrics,style:request.galleryStyle??request.style,voice:request.voice||'auto',instrumental:!sameBeat&&!lyricWords(lyrics).length,
      bpm:request.bpm||null,duration:track.duration};
  }

  async function prepareReference(track,tools){
    const existing=!track.localOnly&&!track.uploadKind&&/^[a-f0-9]{32}$/.test(track.id);
    const reference={id:track.id,name:track.name||'Ritmo',uploaded:!existing};
    if(existing)return {reference,duration:track.duration};
    const blob=track.blob||(track.src&&await (await fetch(track.src)).blob());
    if(!blob)throw Error('El ritmo de referencia ya no está disponible.');
    const buffer=await stereoAudio(blob);
    if(buffer.duration<10||buffer.duration>maxSongDuration)
      throw Error('Elegí un ritmo de entre 10 segundos y 10 minutos.');
    return {reference,wav:tools.waveBlob(buffer),duration:buffer.duration};
  }

  function lyricsCheckText(check){
    if(check?.status==='match')return 'El reconocimiento local detectó las palabras de la letra.';
    if(check?.status==='review'){
      if(check.recognizedWords===0)return 'En esta toma no se reconocieron palabras cantadas.';
      if(check.missingBeginning)return 'Revisá el comienzo: el reconocimiento no detectó «'+check.openingWords+'».';
      if(check.missing?.includes('dios'))return 'Revisá la pronunciación. El reconocimiento no detectó «Dios».';
      if(check.missingEnding)return 'Revisá el final. El reconocimiento encontró diferencias en la última parte.';
      return 'Escuchá la letra antes de usarla. El reconocimiento detectó diferencias.';
    }
    return check?.status==='unchecked'?'Revisión automática pendiente. Escuchá la toma y comparala con tu letra.':'';
  }

  const jsonPost=data=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const reconnecting='Se interrumpió la consulta al iniciador. Comprobando la conexión…';
  const jobOffline='El iniciador dejó de responder. Reintentá la conexión para consultar este pedido.';
  const localAudioUnavailable='No pude traer el audio de tu PC. Si el iniciador está abierto, revisá que Chrome permita el acceso local a SALMOS.';
  const isConnectionError=error=>error?.name==='TypeError'||error?.name==='AbortError'||
    error?.status===408||error?.status>=500||!!error?.cause&&isConnectionError(error.cause);

  function durationText(seconds){
    const total=Math.max(0,Math.round(Number(seconds)||0)),minutes=Math.floor(total/60),rest=total%60;
    return [minutes&&minutes+' min',(rest||!minutes)&&rest+' s'].filter(Boolean).join(' ');
  }

  function minimumLyricDuration(lyrics,bpm){
    // Keep this estimate in sync with minimum_lyric_duration in music_worker.py.
    const phrases=lyrics.normalize('NFC').replace(/\[[^\]\n]*\]/g,'').split(/[\r\n.!?;:…]+/);
    let beats=0,syllables=0;
    for(const phrase of phrases){
      const words=lyricWords(phrase);
      const count=words.reduce((sum,word)=>sum+Math.max(1,word.match(/[aeiouáéíóúü]+/gi)?.length||0),0);
      syllables+=count;
      beats+=4*Math.ceil(Math.max(count*1.1,words.length*1.75)/4);
    }
    if(!syllables)return 10;
    const beat=60/(Number(bpm)||122);
    const seconds=Math.max(beats*beat,syllables*.45)+16*beat+6;
    return Math.max(45,5*Math.ceil(seconds/5));
  }

  function songTiming({lyrics='',bpm,instrumental,duration},{reelDuration=0,referenceDuration=0}={}){
    const minimum=instrumental?10:minimumLyricDuration(lyrics,bpm);
    const defaultLength=reelDuration>0?Math.max(10,Math.min(maxSongDuration,Math.ceil(reelDuration))):60;
    const automatic=referenceDuration?Math.max(referenceDuration,minimum):minimum>10?minimum:defaultLength;
    const selected=Number.isFinite(duration)?Math.ceil(duration):automatic;
    return {minimum,automatic,seconds:Math.max(selected,minimum,referenceDuration),referenceDuration};
  }

  function songTimingError(timing){
    if(timing.minimum>maxSongDuration)return 'A este tempo, la letra necesita más de 10 minutos. Subí el tempo o dividila en partes.';
    return timing.seconds>maxSongDuration?'Elegí una duración de hasta 10 minutos.':'';
  }

  function songTimingText(timing){
    const error=songTimingError(timing);
    if(error)return error;
    const {minimum,seconds,referenceDuration}=timing,parts=[];
    if(minimum>10)parts.push('Mínimo para esta letra · '+durationText(minimum)+'.');
    if(seconds!==minimum||minimum===10)parts.push('Se generará · '+durationText(seconds)+'.');
    if(referenceDuration&&seconds>referenceDuration)parts.push('El ritmo se repite para que entre la letra.');
    if(!referenceDuration&&minimum>10&&seconds-minimum>=5)parts.push('El tiempo extra se pide como cierre instrumental.');
    return parts.join(' ');
  }

  function jobMessage(job,readerVersion){
    const message=job?.message||'';
    if(job?.errorCode==='lyrics_mismatch'){
      const heard=job.lyricsCheck?.heard?.trim();
      return message+(heard?' Se detectó «'+heard.slice(0,160)+(heard.length>160?'…':'')+'».':'');
    }
    const memoryError=job?.errorCode==='windows_commit_limit'||
      /(?:os error|winerror)\s*[:=]?\s*1455\b|paging file is too small|archivo de paginación es demasiado pequeño/i.test(message);
    if(!memoryError)return message;
    const reason='Windows se quedó sin memoria virtual al cargar ACE-Step (error 1455). ';
    return reason+(readerVersion?
      'Cerrá otros programas pesados y revisá la memoria virtual de Windows antes de reintentar.':
      'Descargá el iniciador actualizado, cerrá el anterior y abrí el nuevo.');
  }

  function createSongJob({helperFetch,storageKey,report,completed}){
    const get=async(path,options={},timeout=6000)=>
      (await helperFetch('/api/music'+path,{cache:'no-store',...options},timeout)).json();
    let id='',timer=0,checking=false,posting=false,misses=0,retries=0;
    try{id=localStorage.getItem(storageKey)||'';}catch{}
    if(!/^[a-f0-9]{32}$/.test(id))id='';
    function remember(value){
      id=value;
      misses=retries=0;
      try{if(id)localStorage.setItem(storageKey,id);else localStorage.removeItem(storageKey);}catch{}
    }
    function resume(delay=0){
      if(!id||checking||posting||timer||retries>=connectionAttempts)return;
      timer=setTimeout(()=>{timer=0;void poll();},delay);
    }
    function reconnect(){retries=0;resume();}
    function finish(message,state,data){
      remember('');
      report(message,state,data);
    }
    async function poll(){
      if(!id||checking)return;
      const expected=id;
      let delay=1800;
      checking=true;
      try{
        let data;
        try{data=await get('/jobs/'+expected);}
        catch(error){
          if(error.status!==404)throw error;
          data=await get('');
        }
        if(id!==expected)return;
        let job=data.job?.id===expected?data.job:null;
        if(!job&&!data.songApi){
          const track=(await get('/tracks')).tracks?.find(item=>item.id===expected);
          if(track)job={state:'done',track};
        }
        if(!job){
          if(++misses>=3)finish('El iniciador no registró el pedido. Podés volver a generar.', 'notice',data);
          return;
        }
        misses=0;
        if(job.state==='running')report(job.message||'Generando tu canción…','working',data);
        else if(job.state==='error'||job.state==='cancelled'){
          finish(jobMessage(job,data.musicReaderVersion)||'La generación terminó sin audio.',
            job.state==='error'?'error':'notice',data);
        }else if(job.state==='done'){
          const track=job.track||(await get('/tracks')).tracks?.find(item=>item.id===expected);
          if(!track){finish('La generación terminó. Actualizá Mis audios para buscar el resultado.','notice',data);return;}
          recentSongId=track.id;
          try{await completed(track);}
          catch{
            finish('El audio quedó guardado en tu PC. Actualizá Mis audios para verlo.','notice',data);
            return;
          }
          const check=track.lyricsCheck,verdict=check?.status;
          if(verdict==='review'){
            const heard=check.heard?.trim();
            const quote=heard?' El reconocimiento oyó «'+heard.slice(0,160)+(heard.length>160?'…':'')+'».':'';
            finish('Esta toma tiene diferencias con tu letra.'+quote,'notice',data);
          }else if(verdict==='unchecked'){
            finish('La toma está disponible. '+lyricsCheckText(check),'notice',data);
          }else{
            finish(track.request?.recordedVoice?'Versión con tu voz lista.':verdict==='match'?
              'Canción lista. Se verificó la letra.':'Canción lista. Podés escucharla y guardarla.','success',data);
          }
        }
        retries=0;
      }catch(error){
        if(isConnectionError(error)||error instanceof SyntaxError){
          retries++;
          delay=2000;
          report(retries<connectionAttempts?reconnecting:jobOffline,retries<connectionAttempts?'working':'notice');
        }else finish(jobMessage(error)||'No se pudo abrir el resultado.','error');
      }finally{checking=false;resume(delay);}
    }
    async function start(payload,connection,source){
      if(id||posting)return;
      const state=generationState(connection,{...payload,needsLyrics:true});
      if(!state.ready)throw Error(state.help);
      const requestId=newId();
      posting=true;
      try{
        if(source?.wav){
          report(source.reference?.kind==='voice'?'Cargando tu voz limpia en el iniciador…':'Cargando el ritmo de referencia en tu PC…','working');
          await get('/reference/'+requestId,{method:'POST',headers:{'Content-Type':'audio/wav'},body:source.wav},120000);
        }
        remember(requestId);
        report('Enviando el pedido al iniciador…','working');
        const data=await get('/generate',jsonPost({...payload,reference:source?.reference,requestId}),12000);
        if(data.job?.id!==id)throw new SyntaxError('El iniciador no confirmó el pedido.');
        report('Pedido recibido. Generando tu canción…','working');
      }catch(error){
        if(!id)throw error;
        if(!isConnectionError(error)&&!(error instanceof SyntaxError)){remember('');throw error;}
        report('Todavía no pude confirmar el pedido. Estoy comprobando si el iniciador lo recibió…','working');
      }finally{posting=false;resume(300);}
    }
    async function cancel(){
      if(!id)return;
      try{await get('/cancel',jsonPost({id}),24000);}
      catch(error){if(!isConnectionError(error))throw error;report(reconnecting,'working');}
      resume();
    }
    return {get id(){return id;},get paused(){return retries>=connectionAttempts;},start,resume,reconnect,cancel};
  }
  async function decode(blob,rate=44100){
    const buffer=await offline(2,1,rate).decodeAudioData(await blob.arrayBuffer());
    if(!buffer.length||buffer.duration>600)throw Error('Elegí un audio de hasta diez minutos para esta edición.');
    return buffer;
  }
  function connectSource(ctx,buffer,to,volume=1,loop=false){
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    source.buffer=buffer;source.loop=loop;gain.gain.value=volume;
    source.connect(gain);gain.connect(to);source.start(0);
    return source;
  }
  async function stereoAudio(blob){
    const buffer=await decode(blob);
    if(buffer.numberOfChannels<=2)return buffer;
    const ctx=offline(2,buffer.length,buffer.sampleRate);
    connectSource(ctx,buffer,ctx.destination);
    return ctx.startRendering();
  }
  async function recordingForLyrics(blob,tools){
    const buffer=await decode(blob,16000),ctx=offline(1,buffer.length,16000);
    connectSource(ctx,buffer,ctx.destination);
    return tools.waveBlob(await ctx.startRendering());
  }

  function createTrackReader(helperFetch,dbAction,hiddenSongs){
    const pending=new Map();
    return async function readTrack(track){
      if(track.blob?.size)return track.blob;
      const key=track.id||track.src;
      if(pending.has(key))return pending.get(key);
      async function read(){
        const saved=await dbAction('assets','readonly',store=>store.get(track.id)).catch(()=>null);
        if(saved?.blob?.size)return saved.blob;
        const src=track.src||saved?.src;
        let blob;
        try{
          const response=src?await fetch(src):await helperFetch('/api/music/audio/'+track.id,{cache:'no-store'});
          if(!response.ok)throw Error('No se encontró el archivo de audio.');
          blob=await response.blob();
          const size=response.headers.get('Content-Length');
          if(!blob.size||size&&blob.size!==Number(size))throw Error('La descarga del audio quedó incompleta. Volvé a intentar.');
        }catch(error){
          if(!src&&isConnectionError(error))throw Error(localAudioUnavailable,{cause:error});
          throw error;
        }
        if(!src&&!hiddenSongs().has(track.id)){
          await dbAction('assets','readwrite',store=>{
            const existing=store.get(track.id);
            existing.onsuccess=()=>{
              if(!hiddenSongs().has(track.id))store.put({...track,remote:true,...existing.result,kind:'ai-music19',blob});
            };
          }).catch(()=>{});
        }
        return blob;
      }
      const reading=read().finally(()=>pending.delete(key));
      pending.set(key,reading);
      return reading;
    };
  }

  function openSongDownload(track,{helperFetch,readTrack,tools}){
    const dialog=document.createElement('dialog');dialog.className='song-download';
    const heading=document.createElement('h2'),name=document.createElement('p');
    heading.textContent='Descargar canción';name.textContent=track.name||'Audio SALMOS';
    dialog.setAttribute('aria-label',heading.textContent);
    const options=document.createElement('div'),status=document.createElement('p'),close=document.createElement('button');
    options.className='song-download-options';status.setAttribute('role','status');
    close.textContent='Cancelar';close.onclick=()=>dialog.close();
    let working=false;
    const formats=[['MP3','Archivo más liviano','mp3'],['Mejor calidad','Archivo original','original']];
    if(/^[a-f0-9]{32}$/.test(track.id)&&!track.localOnly&&!track.uploadKind&&!track.request?.audioEdit){
      formats.push(['Diagnóstico de letra','Letra y ajustes de esta toma','diagnostic']);
    }
    for(const [label,description,format] of formats){
      const button=document.createElement('button'),title=document.createElement('strong'),detail=document.createElement('small');
      title.textContent=label;detail.textContent=description;button.append(title,detail);options.append(button);
      button.dataset.downloadFormat=format;
      button.onclick=async()=>{
        if(working)return;
        working=true;close.disabled=true;
        for(const choice of options.children)choice.disabled=true;
        const messages={mp3:'Preparando el MP3…',original:'Buscando el archivo original…',diagnostic:'Leyendo los ajustes de la toma…'};
        status.textContent=messages[format];
        try{
          const {blob,extension}=await songDownloadFile(track,format,{helperFetch,readTrack,tools});
          const url=URL.createObjectURL(blob),link=document.createElement('a');
          link.href=url;
          const base=name.textContent.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().replace(/[ .]+$/g,'')||'Audio SALMOS';
          link.download=base+(format==='diagnostic'?' - diagnostico-'+track.id.slice(0,8):'')+'.'+extension;
          document.body.append(link);link.click();link.remove();
          setTimeout(()=>URL.revokeObjectURL(url),30000);
          dialog.close();
        }catch(error){
          status.textContent=isConnectionError(error)?localAudioUnavailable:error.message;
        }finally{
          working=false;close.disabled=false;
          for(const choice of options.children)choice.disabled=false;
        }
      };
    }
    dialog.oncancel=event=>{if(working)event.preventDefault();};
    dialog.onclose=()=>dialog.remove();
    dialog.append(heading,name,options,status,close);document.body.append(dialog);dialog.showModal();
  }
  async function songDownloadFile(track,format,{helperFetch,readTrack,tools}){
    if(format==='diagnostic'){
      const response=await helperFetch('/api/music/diagnostic/'+track.id,{cache:'no-store'});
      const report=await response.json();
      return {blob:new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),extension:'json'};
    }
    const blob=await readTrack(track);
    const originalExt=(track.fileName||blob.name||'').split('.').pop()?.toLowerCase();
    const mime=blob.type.split(';')[0];
    const extension=Object.hasOwn(audioTypes,originalExt)?originalExt:
      Object.keys(audioTypes).find(ext=>audioTypes[ext]===mime)||'wav';
    if(format==='original'||extension==='mp3')return {blob,extension};
    const wav=extension==='wav'&&blob.size<=108*1024*1024?blob:tools.waveBlob(await stereoAudio(blob));
    const response=await helperFetch('/api/music/mp3',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},180000);
    return {blob:await response.blob(),extension:'mp3'};
  }
  function install({host,helperFetch,readTrack,initiator,dbAction,tools,genres,refreshSongs,hiddenSongs,hideTrack,pause,onMarketing}){
    const dialog=document.createElement('section');dialog.id='audioOnlyStudio';
    dialog.innerHTML=`<div class="song-gallery-heading"><div class="song-origin-tabs" role="tablist" aria-label="Origen de las canciones"><button data-origin="generated" role="tab" aria-selected="true">IA</button><button data-origin="uploaded" role="tab" aria-selected="false">Audios + IA</button></div>
        <button data-upload>Subir audio</button>
        <button data-back-gallery hidden>‹ Volver a canciones</button>
      </div>
      <p data-status role="status" aria-live="polite" aria-atomic="true"></p>
      <div class="audio-studio-body"><section class="audio-create" data-form hidden><h2 data-form-title>Crear canción</h2>
        <div class="audio-source-input" data-upload-form hidden><label>Subir grabación o canción<input type="file" accept="audio/*,.ogg,.opus,.m4a,.wav,.mp3,.webm,.aac,.flac" data-file></label>
          <audio data-upload-player controls preload="metadata" hidden></audio>
          <div class="form-grid audio-upload-fields" data-upload-fields hidden>
            <label>Nombre del audio<input data-upload-name maxlength="100"></label>
            <label>Guardar como<select data-upload-kind><option value="recording">Grabación</option><option value="song">Canción</option></select></label>
          </div>
          <div class="button-row"><button type="button" data-save-upload class="primary" disabled>Guardar en Mis audios</button>
          <button type="button" data-use-upload disabled>Editar audio subido</button><button type="button" data-arrange-voice disabled>Limpiar audio y extraer letra</button><button type="button" data-transcribe disabled>Extraer letra</button></div></div>
        <div class="audio-generation-fields" data-generation-form>
        <p class="song-reference" data-reference hidden></p>
        <div class="form-grid"><label>Nombre<input data-name maxlength="100" placeholder="Mi canción"></label>
        <label>Tipo<select data-mode><option value="vocal">Con letra</option><option value="instrumental">Instrumental</option></select></label></div>
        <div class="audio-lyrics-editor" data-lyrics-field>
          <label>Letra para cantar<textarea data-lyrics rows="7" placeholder="Escribí la letra o extraela de tu grabación"></textarea></label>
          <div class="button-row"><button type="button" data-save-lyrics>Guardar letra</button><button type="button" data-copy-lyrics>Copiar letra</button></div>
          <label data-lyric-picker hidden>Usar una letra guardada<select data-choose-lyric></select></label>
        </div>
        <div class="form-grid"><label>Estilo<select data-genre></select></label><label>Ritmo<select data-bpm><option value="style">Según el estilo</option><option value="80">Suave · 80 BPM</option><option value="100">Medio · 100 BPM</option><option value="122">Ágil · 122 BPM</option><option value="132">Rápido · 132 BPM</option><option value="155">Muy rápido · 155 BPM</option></select></label>
        <label>Duración total<select data-duration aria-describedby="songDurationHelp"><option value="auto">Automática</option>${durationChoices.map(seconds=>`<option value="${seconds}">${durationText(seconds)}</option>`).join('')}<option value="custom">Personalizada</option></select></label>
        <label data-voice-field>Voz<select data-voice><option value="auto">Automática</option><option value="female">Femenina</option><option value="male">Masculina</option></select></label>
        <label data-custom-duration-field hidden>Duración en segundos<input type="number" data-custom-duration min="10" max="${maxSongDuration}" step="1" value="120" aria-describedby="songDurationHelp"></label></div>
        <small id="songDurationHelp" data-duration-help></small></div></section>
        <section class="audio-mix" data-gallery>
        <div class="audio-layer-heading"><div data-filters></div></div>
        <div class="song-gallery-player" data-selection hidden><p data-source-name></p>
        <fieldset data-edit-controls disabled><audio data-player controls preload="metadata"></audio>
        <div class="button-row"><button data-edit-selected>Editar audio</button><button data-save-original>Guardar original</button></div></fieldset></div>
        <div class="song-library" data-library></div></section>
        <section class="audio-saved" data-saved-lyrics><div class="audio-layer-heading"><h2>Mis letras</h2><button type="button" data-new-lyrics>Nueva letra</button></div><div class="audio-lyrics-list" data-lyrics-library></div></section></div>`;
    const bar=generationBar();
    bar.generate.dataset.generate='';
    bar.element.append(dialog.querySelector('[data-status]'));
    dialog.prepend(bar.element);
    host.append(dialog);
    const find=key=>dialog.querySelector('[data-'+key+']');
    function say(message,state='notice'){
      const status=find('status');
      if(status.textContent!==message)status.textContent=message;
      status.dataset.state=state;
    }
    for(const [id,[name]] of Object.entries(genres))find('genre').add(new Option(name,id));
    const player=find('player'),recordPlayer=find('upload-player');
    let recording=null,recordingURL='',savedUpload=null,active=null,sourceURL='',busy=false,gallerySeq=0;
    let visible=false,connected=false,view='gallery',variant=null,arrangementRun=null,originTab='generated';
    for(const button of dialog.querySelectorAll('[data-origin]'))button.onclick=()=>{originTab=button.dataset.origin;player.pause();find('selection').hidden=true;for(const tab of dialog.querySelectorAll('[data-origin]'))tab.setAttribute('aria-selected',String(tab===button));renderAudioLibrary(libraryEntries);sync();};
    let libraryEntries=new Map(),savedLyrics=[],remoteTracks=[],remoteRevision=0;
    const songFilter=createSongFilter(()=>renderAudioLibrary(libraryEntries));
    find('filters').append(songFilter.element);
    const song=createSongJob({helperFetch,storageKey:'salmos-active-audio-job',
      report(message,state){
        arrangementRun?.report(message,state);
        if(!song.id&&state!=='working')arrangementRun=null;
        say(message,state);
        sync();
      },
      async completed(track){
        const editorRun=arrangementRun;
        if(editorRun?.original)await put({id:'song-original:'+track.id,kind:'song-original',
          blob:editorRun.original.blob,name:editorRun.original.name,sourceId:editorRun.original.sourceId});
        remoteTracks=[track,...remoteTracks.filter(item=>item.id!==track.id)];
        songFilter.set('all');
        if(editorRun)await editorRun.complete(track);
        else showView('gallery');
        await library();
        if(visible&&!editorRun)await editTrack(track,{production:true});
        refreshSongs().catch(()=>{});
      }});
    async function request(path,options={},timeout){
      try{return await helperFetch('/api/music'+path,options,timeout);}
      catch(error){
        if(isConnectionError(error)){
          if(visible)void initiator.check();
          throw Error('La PC no respondió. Podés guardar y editar tus audios subidos desde el navegador.',{cause:error});
        }
        throw error;
      }
    }
    const api=async(path,options={},timeout)=>(await request(path,options,timeout)).json();
    async function connect(){
      const response=await initiator.check();
      if(response?.audioApi!==2)throw Error('Abrí el iniciador de SALMOS para continuar.');
      if(response.setup?.state!=='ready')throw Error('Esperá a que el iniciador indique SALMOS listo.');
      return response;
    }
    function monitorTranscription(){
      let stopped=false,timer;
      const check=async()=>{
        try{
          const {transcriptionStage}=await initiator.check()||{};
          if(!stopped&&transcriptionStage==='model')say('Grabación recibida. Preparando el modelo de voz en tu PC…','working');
          if(!stopped&&transcriptionStage==='reading')say('Grabación recibida. Extrayendo la letra en tu PC…','working');
        }catch{}finally{if(!stopped)timer=setTimeout(check,2200);}
      };
      if(Object.hasOwn(initiator.data||{},'transcriptionStage'))timer=setTimeout(check,800);
      return()=>{stopped=true;clearTimeout(timer);};
    }
    const localTracks=async()=>(await dbAction('assets','readonly',store=>store.getAll())).filter(a=>a.kind==='ai-music19');
    const put=record=>dbAction('assets','readwrite',store=>store.put(record));
    const uploadName=find('upload-name'),uploadKind=find('upload-kind');
    function uploadRecord(){
      return {...recording,name:uploadName.value.trim()||audioName(recording.blob),uploadKind:uploadKind.value,
        duration:Number.isFinite(recordPlayer.duration)?recordPlayer.duration:0};
    }
    function uploadIsSaved(){
      return !!recording&&savedUpload?.id===recording.id&&
        savedUpload.name===(uploadName.value.trim()||audioName(recording.blob))&&savedUpload.uploadKind===uploadKind.value;
    }
    async function saveUpload(entry){
      const {id,name,blob,fileName,uploadKind,duration,createdAt,lyrics}=entry;
      const record={id,name,blob,fileName,uploadKind,duration,createdAt,lyrics,request:{...entry.request,uploadRootId:entry.request?.uploadRootId||id,origin:'uploaded',lyrics:lyrics??entry.request?.lyrics},kind:'ai-music19',saved20:true,localOnly:true};
      try{await put(record);}
      catch{throw Error('El navegador no pudo guardar ese archivo. El original sigue disponible para descargar.');}
      if(recording?.id===id){savedUpload=record;uploadName.value=record.name;}
      if(active?.id===id){active={...record,saved:true};find('source-name').textContent=record.name;}
      originTab='uploaded';for(const tab of dialog.querySelectorAll('[data-origin]'))tab.setAttribute('aria-selected',String(tab.dataset.origin===originTab));
      say('Audio guardado en Audios subidos.','success');
      await library();
      await refreshSongs().catch(()=>{});return record;
    }
    const lyricsDraftKey='salmos-audio-lyrics-draft';
    const lyricsIdPrefix='audio-lyrics:';
    const lyricsInput=find('lyrics'),nameInput=find('name'),modeInput=find('mode');
    const durationInput=find('duration'),customDuration=find('custom-duration'),bpmInput=find('bpm');
    try{
      const draft=JSON.parse(localStorage.getItem(lyricsDraftKey)||'null');
      if(typeof draft?.text==='string'){
        lyricsInput.value=draft.text;
        nameInput.value=typeof draft.name==='string'?draft.name:'';
        modeInput.value=draft.mode==='instrumental'?'instrumental':'vocal';
        if([...durationInput.options].some(option=>option.value===draft.durationMode))durationInput.value=draft.durationMode;
        if(Number.isInteger(draft.customDuration)&&draft.customDuration>=10&&draft.customDuration<=maxSongDuration)customDuration.value=draft.customDuration;
      }
    }catch{}
    function saveLyricsDraft(){
      try{
        localStorage.setItem(lyricsDraftKey,JSON.stringify({name:nameInput.value,text:lyricsInput.value,mode:modeInput.value,
          durationMode:durationInput.value,customDuration:Number(customDuration.value)}));
        return true;
      }catch{return false;}
    }
    async function storeCurrentLyrics(){
      const text=lyricsInput.value;
      if(!text.trim())return;
      const name=nameInput.value.trim()||'Letra sin título';
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([name,text])));
      const id=lyricsIdPrefix+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      await put({id,kind:'audio-lyrics',name,text,savedAt:Date.now()});
    }
    async function copyLyrics(text){
      try{await navigator.clipboard.writeText(text);}
      catch{
        const previous=document.activeElement,selection=document.createElement('textarea');
        selection.value=text;
        selection.readOnly=true;
        selection.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';
        dialog.append(selection);
        try{
          selection.select();
          if(!document.execCommand('copy'))throw Error('No se pudo copiar la letra. Seleccionala en el editor y usá Ctrl+C.');
        }finally{selection.remove();previous?.focus();}
      }
      say('Letra copiada.','success');
    }
    async function openLyrics(entry){
      await storeCurrentLyrics();
      variant=null;
      nameInput.value=entry?.name||'';
      lyricsInput.value=entry?.text||'';
      modeInput.value='vocal';
      saveLyricsDraft();
      showView('generate');
      lyricsInput.focus({preventScroll:true});
      say(entry?'Letra cargada para editar.':'Ya podés escribir una letra nueva.','success');
      await renderLyrics();
    }
    async function renderLyrics(){
      savedLyrics=await dbAction('assets','readonly',store=>store.getAll(
        IDBKeyRange.bound(lyricsIdPrefix,lyricsIdPrefix+'\uffff')));
      savedLyrics.sort((a,b)=>b.savedAt-a.savedAt);
      const picker=find('choose-lyric');
      picker.replaceChildren(new Option('Elegí una letra…',''));
      for(const entry of savedLyrics)picker.add(new Option(entry.name,entry.id));
      find('lyric-picker').hidden=!savedLyrics.length;
      renderLyricsLibrary();
    }
    function renderLyricsLibrary(){
      const host=find('lyrics-library');
      const hidden=hiddenSongs();
      const linked=new Set([...libraryEntries.values()].filter(track=>!hidden.has(track.id)).map(track=>lyricKey(trackLyrics(track))));
      const rows=savedLyrics.filter(entry=>!linked.has(lyricKey(entry.text)));
      host.replaceChildren();
      for(const entry of rows){
        const card=document.createElement('article'),title=document.createElement('strong'),preview=document.createElement('p');
        const actions=document.createElement('div'),use=document.createElement('button'),copy=document.createElement('button');
        title.textContent=entry.name;
        preview.textContent=entry.text;
        actions.className='button-row';
        use.textContent='Usar letra';use.setAttribute('aria-label','Usar letra '+entry.name);
        use.onclick=()=>action('Abriendo la letra…',()=>openLyrics(entry));
        copy.textContent='Copiar';copy.setAttribute('aria-label','Copiar letra '+entry.name);
        copy.onclick=()=>copyLyrics(entry.text).catch(error=>say(error.message,'error'));
        use.disabled=copy.disabled=busy||!!song.id;
        actions.append(use,copy);card.append(title,preview,actions);host.append(card);
      }
      if(!rows.length)host.textContent='Acá aparecen las letras que todavía no tienen canción.';
    }
    const chosenBpm=()=>variant?.sameBeat?variant.track.request?.bpm||null:Number(bpmInput.value)||genres[find('genre').value]?.[2]||122;
    function songDuration(referenceDuration=variant?.sameBeat?variant.track.duration||0:0){
      const choice=durationInput.value;
      const duration=choice==='custom'?customDuration.valueAsNumber:choice==='auto'?null:Number(choice);
      return songTiming({lyrics:lyricsInput.value,bpm:chosenBpm(),instrumental:modeInput.value==='instrumental',
        duration:variant?.sameBeat?null:duration},{referenceDuration});
    }
    function showView(next){
      view=next;
      recordPlayer.pause();
      if(next!=='gallery')player.pause();
      sync();
    }
    async function openVariant(track,sameBeat){
      await storeCurrentLyrics();
      const settings=versionSettings(track,sameBeat);
      variant={track,sameBeat};
      nameInput.value=settings.name;
      lyricsInput.value=settings.lyrics;
      modeInput.value=settings.instrumental?'instrumental':'vocal';
      if(genres[settings.style])find('genre').value=settings.style;
      find('voice').value=settings.voice;
      bpmInput.value='style';durationInput.value='auto';
      showView('generate');
      say('');
      (sameBeat?lyricsInput:find('genre')).focus({preventScroll:true});
    }
    function sync(){
      const locked=busy||!!song.id,connection=initiator.data;describeGenre();
      const uploadReady=!!recording&&!recordPlayer.error&&recordPlayer.readyState>=1,uploadSaved=uploadIsSaved();
      const gallery=view==='gallery',generating=view==='generate',sameBeat=!!variant?.sameBeat;
      find('upload').hidden=!gallery;find('gallery').hidden=!(gallery||generating);find('saved-lyrics').hidden=!gallery||originTab==='uploaded';dialog.classList.toggle('audio-creation-split',generating);
      find('back-gallery').hidden=gallery;
      find('form').hidden=gallery;
      find('generation-form').hidden=!generating;find('upload-form').hidden=view!=='upload';
      find('form-title').textContent=view==='upload'?'Subir audio':sameBeat?'Agregar letra al ritmo':variant?'Generar con otro estilo':'Crear canción';
      find('reference').hidden=!variant;
      find('reference').textContent=variant?(sameBeat?'Ritmo de referencia · '+variant.track.name+'. La versión cantada se guarda aparte.':'Nueva versión de «'+variant.track.name+'». Cambiá el estilo y generá cuando esté listo.'):'';
      find('upload').disabled=busy;
      find('selection').hidden=!active;
      find('edit-controls').disabled=!active||locked;
      find('file').disabled=locked;find('transcribe').disabled=!uploadReady||locked||connection?.setup?.state==='preparing';
      find('use-upload').disabled=find('arrange-voice').disabled=!uploadReady||locked;
      const instrumental=modeInput.value==='instrumental';find('lyrics-field').hidden=find('voice-field').hidden=instrumental;
      if(generating){
        const after=instrumental?find('duration-help'):find('lyrics-field');
        if(bar.element.previousElementSibling!==after)after.after(bar.element);
      }else if(dialog.firstElementChild!==bar.element)dialog.prepend(bar.element);
      const readiness=generationState(connection,{instrumental:!generating||instrumental,lyrics:lyricsInput.value.trim(),
        needsLyrics:generating,working:locked});
      const timing=songDuration(),timingError=generating&&songTimingError(timing);
      if(readiness.ready&&timingError){readiness.ready=false;readiness.help=timingError;}
      if(locked)readiness.help='';
      bar.update(readiness,{label:generating&&variant?'Generar versión nueva':'Generar canción',job:!!song.id,paused:song.paused,
        offline:initiator.offline,wasReady:initiator.wasReady,cancelling:busy});
      find('save-upload').disabled=!uploadReady||locked||uploadSaved;
      find('save-upload').textContent=uploadSaved?'✓ Guardado en Mis audios':'Guardar en Mis audios';
      for(const el of dialog.querySelectorAll('[data-library] button, .audio-create select, .audio-create textarea, .audio-create input:not([type=file])'))el.disabled=locked;
      if(sameBeat){
        modeInput.disabled=bpmInput.disabled=durationInput.disabled=true;
      }
      for(const el of dialog.querySelectorAll('[data-lyrics-library] button, [data-new-lyrics]'))el.disabled=locked;
      find('save-lyrics').disabled=find('copy-lyrics').disabled=locked||!lyricsInput.value.trim();
      const diskCopy=active?.localOnly&&!active.uploadKind;
      find('save-original').textContent=diskCopy?'Guardar copia en la PC':active?.saved?'✓ Guardado':'Guardar original';
      find('save-original').disabled=!!active?.saved&&!diskCopy;
      const automatic=durationInput.options[0],automaticLabel='Automática · '+durationText(timing.automatic);
      if(automatic.textContent!==automaticLabel)automatic.textContent=automaticLabel;
      for(const option of durationInput.options)option.disabled=/^\d+$/.test(option.value)&&Number(option.value)<timing.minimum;
      if(durationInput.selectedOptions[0]?.disabled){durationInput.value='auto';saveLyricsDraft();}
      customDuration.min=timing.minimum;
      find('custom-duration-field').hidden=sameBeat||durationInput.value!=='custom';
      find('duration-help').textContent=songTimingText(timing);
    }
    async function action(message,fn){
      if(busy)return;busy=true;say(message,'working');sync();
      try{await fn();}catch(e){say(jobMessage(e,initiator.data?.musicReaderVersion),'error');}
      finally{busy=false;sync();}
    }
    function selectAudio(record,blob){
      player.pause();recordPlayer.pause();if(sourceURL)URL.revokeObjectURL(sourceURL);
      active={...record,blob};sourceURL=URL.createObjectURL(blob);player.src=sourceURL;player.playbackRate=record.playbackRate||record.request?.playbackRate||1;player.preservesPitch=true;
      find('source-name').textContent=record.name;sync();
    }
    async function loadTrack(t){
      const b=await readTrack(t);
      const remote=!t.uploadKind&&(t.remote||(!t.src&&!t.blob)||!!t.request&&!t.localOnly);
      selectAudio({...t,saved:!!(t.saved20||t.request?.saved),remote},b);
    }
    const deletingTracks=new Set();
    let pendingDeletionFlush;
    async function deleteTrackOnPc(id){
      try{await api('/delete',jsonPost({id}),10000);}
      catch(error){if(error.status!==400||!/^No encuentro esa canción[.!]?$/.test(error.message))throw error;}
    }
    async function flushPendingDeletions(){
      if(pendingDeletionFlush||initiator.data?.setup?.state!=='ready')return pendingDeletionFlush;
      pendingDeletionFlush=(async()=>{
        const assets=await dbAction('assets','readonly',store=>store.getAll());
        const pending=assets.filter(row=>row.kind==='pending-song-deletion');
        for(const item of pending){
          if(deletingTracks.has(item.trackId))continue;
          deletingTracks.add(item.trackId);
          try{
            await deleteTrackOnPc(item.trackId);
            await dbAction('assets','readwrite',store=>store.delete(item.id));
          }catch(error){if(isConnectionError(error))break;if(visible)say(error.message,'error');}
          finally{deletingTracks.delete(item.trackId);}
        }
      })().finally(()=>pendingDeletionFlush=null);
      return pendingDeletionFlush;
    }
    async function discardTrack(track){
      const id=String(track.id||'');
      if(!id||deletingTracks.has(id))return 'El audio se está eliminando.';
      const remote=!!track.remote&&!track.localOnly;
      let pending=remote&&initiator.data?.setup?.state!=='ready';
      deletingTracks.add(id);
      try{
        if(remote&&!pending){
          try{await deleteTrackOnPc(id);}
          catch(error){if(!isConnectionError(error))throw error;pending=true;}
        }
        await dbAction('assets','readwrite',store=>{
          if(pending)store.put({id:'song-deletion:'+id,kind:'pending-song-deletion',trackId:id});
          store.delete('song-edit:'+id);store.delete('song-original:'+id);
          return store.delete(id);
        });
        hideTrack?.(id);remoteRevision++;remoteTracks=remoteTracks.filter(row=>row.id!==id);
        if(savedUpload?.id===id)savedUpload=null;
        if(active?.id===id){
          player.pause();player.removeAttribute('src');player.load();
          if(sourceURL)URL.revokeObjectURL(sourceURL);
          sourceURL='';active=null;find('source-name').textContent='Elegí o subí un audio para escucharlo y editarlo.';
        }
        await library();await refreshSongs({deletedId:id}).catch(()=>{});sync();
        return pending?'Audio descartado. Se borrará de tu PC al conectar el iniciador.':'Audio eliminado.';
      }finally{deletingTracks.delete(id);}
    }
    async function library(){
      const seq=++gallerySeq;
      const assets=await dbAction('assets','readonly',store=>store.getAll()).catch(()=>[]);
      for(const item of assets)if(item.kind==='pending-song-deletion')hideTrack?.(item.trackId);
      const local=assets.filter(a=>a.kind==='ai-music19'),entries=new Map(local.map(t=>[t.id,t]));
      for(const t of remoteTracks){
        const previous=entries.get(t.id);
        entries.set(t.id,{...previous,...t,request:{...previous?.request,...t.request,saved:t.request?.saved||previous?.request?.saved},
          remote:true,localOnly:false,saved20:t.request?.saved||previous?.saved20});
      }
      const originals=new Map(assets.filter(a=>a.kind==='song-original'&&a.sourceId).map(a=>[a.id.replace(/^song-original:/,''),String(a.sourceId)]));
      for(const entry of entries.values())if(originals.has(String(entry.id)))entry.originalSourceId=originals.get(String(entry.id));
      const initialRoots=uploadRoots([...entries.values()]),knownRoots=new Set(initialRoots.values());
      for(const entry of entries.values()){
        const root=initialRoots.get(String(entry.id))||(knownRoots.has(entry.originalSourceId)?entry.originalSourceId:null);
        if(root&&!entry.request?.uploadRootId){entry.request={...entry.request,uploadRootId:root,origin:'uploaded'};try{await put({...entry,kind:'ai-music19'});}catch{}}
      }
      if(seq!==gallerySeq)return;
      libraryEntries=entries;
      renderAudioLibrary(entries);
      renderLyricsLibrary();
    }
    async function refreshLibrary(){
      const revision=++remoteRevision;
      const {tracks}=await api('/tracks');
      if(revision===remoteRevision){remoteTracks=tracks||[];await library();}
    }
    function renderAudioLibrary(entries){
      const hidden=hiddenSongs();
      const all=[...entries.values()].filter(t=>!hidden.has(t.id)),roots=uploadRoots(all);
      const tracks=all.filter(t=>originTab==='uploaded'?roots.has(String(t.id)):!roots.has(String(t.id)));
      renderSongGallery(find('library'),tracks,{filter:songFilter,genres,uploadGrouping:originTab==='uploaded',playing:player.paused?null:active?.id,
        empty:initiator.data?'Todavía no hay audios guardados.':'Abrí el iniciador para ver también los audios guardados en tu PC.',
        busy:busy||!!song.id,
        listen:t=>action('Abriendo el audio…',async()=>{
            if(active?.id===t.id&&!player.paused){player.pause();say('');return;}
            if(active?.id!==t.id)await loadTrack(t);
            await player.play();say('');
        }),
        edit:t=>action('Abriendo el audio…',async()=>{await editTrack(t);say('');}),
        download:track=>openSongDownload(track,{helperFetch,readTrack,tools}),
        discard:async track=>{try{say(await discardTrack(track),'success');}catch(error){say(error.message,'error');}},
        classify:track=>action('Moviendo el audio…',async()=>{const root=uploadRoots([...libraryEntries.values()]).get(String(track.id))||String(track.id),request={...track.request,uploadRootId:root,origin:'uploaded'};await saveOriginal({...track,request},track.name,{uploadRootId:root,origin:'uploaded'});originTab='uploaded';for(const b of dialog.querySelectorAll('[data-origin]'))b.setAttribute('aria-selected',String(b.dataset.origin===originTab));await library();}),variant:(track,sameBeat)=>action('Abriendo una nueva versión…',()=>openVariant(track,sameBeat))});
    }
    async function saveOriginal(t,name,extra={}){
      if(t.uploadKind){await saveUpload({...t,name});return;}
      const remote=!!t.remote&&!t.localOnly;
      if(remote){
        const status=await connect();
        if(!(status.songApi>=8)&&name!==t.name)await api('/rename',jsonPost({id:t.id,name}));
        const saved=await api('/save',jsonPost({id:t.id,name,...extra}));
        if(saved.id!==t.id||saved.name!==name||!saved.saved)throw Error('No se pudo confirmar el nombre guardado.');
      }
      const previous=await dbAction('assets','readonly',store=>store.get(t.id)).catch(()=>null);
      const request={...previous?.request,...t.request,name,saved:true,...extra};
      const {blob,...metadata}={...previous,...t,kind:'ai-music19',name,request,remote,localOnly:!remote,saved20:true,saved:true};
      const record={...metadata,blob};
      try{await put(record);}catch(error){if(!remote)throw error;}
      if(remote){
        remoteRevision++;
        remoteTracks=[metadata,...remoteTracks.filter(track=>track.id!==t.id)];
      }
      if(active?.id===t.id){active=record;find('source-name').textContent=name;}
      await library();
      await refreshSongs({updated:metadata}).catch(()=>{});
      say(name===t.name?'Audio guardado.':'Nombre guardado.','success');
    }
    async function editTrack(track,{reel,onApply,onSavedOriginal,trim,voice=false,production=false,onVariant,onMarketing:backToMarketing}={}){
      pause();
      if(active?.id!==track.id||!active.blob)await loadTrack(track);
      const source={...active,...track,blob:active.blob};
      const draftKey='song-edit:'+source.id;
      const draft=await dbAction('assets','readonly',s=>s.get(draftKey));
      let original=await dbAction('assets','readonly',s=>s.get('song-original:'+source.id));
      if(!original&&source.remote&&source.request?.hasOriginal)try{
        original={blob:await (await request('/original/'+source.id,{cache:'no-store'})).blob(),name:source.name,sourceId:source.id};
      }catch{}
      if(!original){
        const parentId=source.request?.versionOf||source.request?.parentId;
        const parent=parentId&&(libraryEntries.get(parentId)||await dbAction('assets','readonly',s=>s.get(parentId)));
        if(parent){
          original=await dbAction('assets','readonly',s=>s.get('song-original:'+parentId));
          if(!original)try{original={blob:await readTrack(parent),name:parent.name,sourceId:parent.id};}catch{}
        }
      }
      original??={blob:source.blob,name:source.name,sourceId:source.id};
      async function retainOriginal(record){
        await put({id:'song-original:'+record.id,kind:'song-original',blob:original.blob,
          name:original.name,sourceId:original.sourceId});
        return record;
      }
      async function storeMetadata(request,fields={}){
        const previous=await dbAction('assets','readonly',s=>s.get(source.id));
        const updated={...source,...previous,...fields,request,kind:'ai-music19'};
        await put(updated);
        Object.assign(source,fields,{request});
        if(active?.id===source.id)Object.assign(active,fields,{request});
        if(source.remote){
          remoteRevision++;
          remoteTracks=[updated,...remoteTracks.filter(track=>track.id!==source.id)];
        }
        await library();await refreshSongs({updated}).catch(()=>{});
      }
      const productionJobs=new Set(),pendingProductionIds=new Map();let productionCancelled=false;
      const group=source.request?.trialGroup||source.request?.uploadRootId||original.sourceId||source.id;
      const related=[...libraryEntries.values()].filter(t=>(t.request?.trialGroup||t.request?.uploadRootId||t.id)===group);
      const nextTrialIndex=Math.max(0,...related.map(t=>Number(t.request?.trialIndex)||(!t.uploadKind&&!t.request?.voiceOnly&&!t.request?.uploadRootId?1:0)))+1;
      async function discardProductions(){productionCancelled=true;await Promise.allSettled([...productionJobs].map(id=>api('/production/discard/'+id,{method:'POST'},15000)));productionJobs.clear();void initiator.check();}
      async function produce({mode,blob,style,instrument,bpm,events,variant=0,refrain,refrainStart,report}){
        productionCancelled=false;
        const status=await connect();
        if(!(status.songApi>=productionVersion)||!status.productionReady)throw Error('Abrí el iniciador actualizado para preparar la producción por capas.');
        const id=newId();productionJobs.add(id);
        const wav=tools.waveBlob(await stereoAudio(blob));
        if(productionCancelled)throw Error('Producción cancelada.');
        const query=new URLSearchParams({id,mode,style,variant:String(variant),caption:(genres[style]?.[1]||'Pop rock with electric rhythm guitar, bass guitar and acoustic drum kit')+'. Instrumental accompaniment of the source recording. Keep its tempo, rhythm and phrase timing. No singing, no spoken words, no added vocal effects.',...(instrument?{instrument}:{}),...(bpm?{bpm:String(bpm)}:{}),...(events?{events:JSON.stringify(events)}:{})});
        if(mode==='auto'&&style==='rock'){
          if(refrain)query.set('refrain',refrain);
          if(Number.isFinite(refrainStart))query.set('refrainStart',String(refrainStart));
        }
        const connectionPending='La conexión local se interrumpió. Consultando el mismo pedido…';
        let result,confirmed=false,misses=0;
        try{
          result=await api('/production/start?'+query,{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},60000);
          confirmed=true;
        }catch(error){
          if(!isConnectionError(error)&&!(error instanceof SyntaxError))throw error;
          result={state:'running',message:connectionPending};
        }
        while(!productionCancelled&&result.state==='running'){
          report?.(result.message||'Preparando las capas de la propuesta…');
          await new Promise(resolve=>setTimeout(resolve,misses?Math.min(5000,1800+misses*500):1800));
          if(productionCancelled)break;
          try{
            result=await api('/production/jobs/'+id,{cache:'no-store'},12000);
            confirmed=true;misses=0;
          }catch(error){
            if(!isConnectionError(error)&&!(error instanceof SyntaxError)&&(confirmed||error.status!==404))throw error;
            if(++misses>=8){
              const pending=Error('El iniciador dejó de responder durante la producción. Tu audio original sigue guardado.');
              pending.productionId=id;
              throw pending;
            }
            result={state:'running',message:connectionPending};
          }
        }
        if(productionCancelled||result.state==='cancelled')throw Error('Producción cancelada.');
        if(result.state!=='done'){const error=Error(result.message||'No se pudo preparar la propuesta. El original sigue disponible.');error.productionId=id;error.code=result.errorCode;throw error;}
        result={...result,...result.manifest};
        const layers=[];
        for(const layer of result.layers||[]){
          const response=await request('/production/files/'+id+'/'+encodeURIComponent(layer.file),{cache:'no-store'},120000),blob=await response.blob();
          if(!blob.size||Number(response.headers.get('Content-Length'))&&blob.size!==Number(response.headers.get('Content-Length')))throw Error('Una capa se recibió incompleta.');
          layers.push({...layer,blob});
        }
        if(!layers.length)throw Error('El motor no devolvió capas audibles. Tu voz se conserva.');
        void initiator.check();return {...result,layers};
      }
      async function removeProduction(id){
        const entry=libraryEntries.get(id)||await dbAction('assets','readonly',store=>store.get(id));
        if(entry)await discardTrack(entry);
      }
      await window.SalmosSongEditor.open({track:source,blob:source.blob,originalBlob:original.blob,tools,reel,trim,production,
        hasUploadedSource:uploadRoots([...libraryEntries.values(),source]).has(String(source.id)),
        trialGroup:group,nextTrialIndex,
        productionReadiness(){const data=initiator.data,updated=data?.songApi>=productionVersion,ready=updated&&data.setup?.state==='ready'&&data.productionReady&&!data.voiceStage&&!data.wanBusy&&data.job?.state!=='running'&&data.productionJob?.state!=='running';return {modelReady:data?.productionModelReady,download:!updated||data.setup?.state==='ready'&&!data.productionReady,separate:!!ready,generate:!!(ready&&data.installed&&!data.missingCheckpoints?.length&&!data.externalBusy),help:!updated?'Descargá y abrí el iniciador actualizado.':!data.productionReady?'El iniciador está preparando la producción por capas.':data.productionJob?.message||data.voiceStage||'Esperá a que el iniciador indique SALMOS listo.'};},
        onReadProductionLog:id=>api('/production/logs/'+id,{cache:'no-store'}),onProduce:produce,onCancelProduction:discardProductions,onDiscardProduction:discardProductions,
        onRenderProduction:async archive=>(await request('/production/mix',{method:'POST',headers:{'Content-Type':'application/zip'},body:archive},180000)).blob(),
        loadProduction:async()=>{
          const local=await dbAction('assets','readonly',s=>s.get(source.id));
          if(local?.productionArchive)return window.SalmosMusicProduction.unpackProject(local.productionArchive);
          if(source.request?.productionProject)return window.SalmosMusicProduction.unpackProject(await(await request('/production/project/'+source.id,{cache:'no-store'},120000)).blob());
          return null;
        },
        onSaveProduction:async ({id,revision,project,archive,blob})=>{
          const key=project.trialGroup+':'+project.trialIndex;
          id=id||pendingProductionIds.get(key)||newId();pendingProductionIds.set(key,id);
          const root=uploadRoots([...libraryEntries.values()]).get(String(source.id))||source.request?.uploadRootId||'';
          const result=await api('/production/commit/'+id+'?'+new URLSearchParams({revision:String(revision),parent:id===source.id?'':source.id,uploadRootId:root}),{method:'POST',headers:{'Content-Type':'application/zip'},body:archive},240000);
          const record={id,kind:'ai-music19',name:project.name,duration:result.duration,createdAt:Date.now()/1000,request:result.request,remote:true,localOnly:false,saved20:true,saved:true,blob,productionArchive:archive};
          try{await put(record);await retainOriginal(record);}catch{}
          const {blob:ignored,productionArchive:ignoredArchive,...metadata}=record;
          remoteRevision++;remoteTracks=[metadata,...remoteTracks.filter(t=>t.id!==id)];
          if(active?.id===id)selectAudio(record,blob);
          await library();await refreshSongs({updated:metadata}).catch(()=>{});return record;
        },
        onDeleteProduction:removeProduction,onRenameAudio:saveOriginal,
        settings:draft?.settings,working:draft?.working,voice,genres,launcher:launcherFile,readTrack,
        onMarketing:backToMarketing||onMarketing,onVariant:onVariant||((track,sameBeat)=>openVariant(track,sameBeat)),
        style:source.request?.galleryStyle||source.request?.style||'',bpm:source.request?.bpm||chosenBpm(),notify:say,
        onDraft:(settings,working)=>put({id:draftKey,kind:'song-edit',settings,working}),
        onClearDraft:()=>dbAction('assets','readwrite',s=>s.delete(draftKey)),
        onDownload:version=>openSongDownload({...source,...version,id:newId(),localOnly:true,request:{audioEdit:true}},
          {helperFetch,readTrack:async()=>version.blob,tools}),
        onSaveChanges:async edit=>{
          let nextBlob=source.blob,duration=source.duration,request={...source.request,...edit.request,name:edit.name,saved:true};
          const extra={playbackRate:edit.playbackRate,uploadRootId:uploadRoots([...libraryEntries.values()]).get(String(source.id))||source.request?.uploadRootId};
          await retainOriginal(source);
          if(edit.blob){
            nextBlob=tools.waveBlob(await stereoAudio(edit.blob));
            const decoded=await stereoAudio(nextBlob);duration=decoded.duration;
            if(source.remote&&!source.localOnly){
              const status=await connect();
              if(status.songApi<15)throw Error('Actualizá y abrí el iniciador para guardar sobre esta misma canción.');
              const saved=await api('/replace/'+source.id+'?'+new URLSearchParams({name:edit.name,revision:String(source.request?.editRevision||0),kind:request.recordedVoice?'arranged':request.voiceOnly?'clean':'edited',style:request.style||'',bpm:String(request.bpm||''),backing:request.backing||''}),
                {method:'POST',headers:{'Content-Type':'audio/wav'},body:nextBlob},180000);
              request={...saved.request,...request,hasOriginal:true,editRevision:saved.request.editRevision};
            }
            if(source.remote&&!source.localOnly)await api('/save',jsonPost({id:source.id,name:edit.name,...extra}));
          }else await saveOriginal(source,edit.name,extra);
          if(source.remote&&!source.localOnly&&edit.lyrics!==trackLyrics(source))await api('/lyrics',jsonPost({id:source.id,lyrics:edit.lyrics}));
          request={...request,lyrics:edit.lyrics,duration,playbackRate:edit.playbackRate,uploadRootId:uploadRoots([...libraryEntries.values()]).get(String(source.id))||source.request?.uploadRootId};
          await storeMetadata(request,{name:edit.name,blob:nextBlob,duration,playbackRate:edit.playbackRate,saved20:true,saved:true,...(edit.blob&&source.uploadKind?{fileName:edit.name+'.wav'}:{})});
          if(active?.id===source.id)selectAudio({...source,saved:true},nextBlob);
          onSavedOriginal?.(edit.name);
          return {blob:nextBlob,duration,request,playbackRate:edit.playbackRate};
        },
        onSaveVersion:async version=>retainOriginal(await saveBlob({...version,id:newId(),request:{...(version.request||source.request),lyrics:version.lyrics,uploadRootId:uploadRoots([...libraryEntries.values()]).get(String(source.id))||source.request?.uploadRootId}},version.blob,source.id)),
        onLyrics:async (lyrics,{instrumental=false}={})=>{
          const lyricsCheck=!instrumental&&trackLyrics(source)===lyrics?source.lyricsCheck:null;
          if(source.remote&&!source.localOnly){
            const status=await connect();
            if(instrumental&&status.songApi<songApiVersion)throw Error('Actualizá el iniciador para pasar el audio a Instrumental.');
            await api('/lyrics',jsonPost({id:source.id,lyrics,instrumental}));
          }
          const request={...source.request,lyrics,instrumental:instrumental||!lyrics.trim()&&!!source.request?.instrumental};
          await storeMetadata(request,{lyrics,lyricsCheck});
          return lyricsCheck;
        },
        onExtractLyrics:async blob=>{
          const status=await connect();
          if(!status.transcription)throw Error('Abrí el iniciador para extraer la letra.');
          const wav=await recordingForLyrics(blob,tools),stop=monitorTranscription();
          try{
            const data=await api('/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},20*60*1000);
            if(!data.lyrics?.trim())throw Error('No se distinguió una letra en este audio.');
            return data.lyrics;
          }finally{stop();}
        },
        onDiagnostic:async()=>{
          let candidate=source;
          const seen=new Set();
          while(candidate.request?.audioEdit&&!seen.has(candidate.id)){
            seen.add(candidate.id);
            const parentId=candidate.request.parentId||candidate.request.versionOf;
            if(!parentId)break;
            candidate=libraryEntries.get(parentId)||{id:parentId};
          }
          try{return await songDownloadFile(candidate,'diagnostic',{helperFetch,readTrack,tools});}
          catch(error){
            const message='Diagnóstico parcial: se descargaron los datos conservados. No se pudo recuperar la configuración del motor.';
            return {blob:new Blob([JSON.stringify({nombre:source.name,id:source.id,pedido:source.request||{},
              diagnosticoCompleto:false,nota:message,detalle:error.message},null,2)],{type:'application/json'}),extension:'json',message};
          }
        },
        onStyle:async style=>{
          if(source.remote&&!source.localOnly){
            const status=await connect();
            if(status.songApi<songApiVersion)throw Error('Actualizá el iniciador para guardar el género.');
            await api('/classify',jsonPost({id:source.id,style}));
          }
          await storeMetadata({...source.request,galleryStyle:style});
        },
        voiceReadiness(){
          const data=initiator.data,ready=data?.songApi>=20&&data.setup?.state==='ready'&&!data.voiceStage&&!data.externalBusy&&!data.wanBusy&&data.job?.state!=='running'&&data.productionJob?.state!=='running';
          return {ready:!!ready,canClean:!!ready,download:!data||data.songApi<20,
            help:!data?'Abrí el iniciador.':data.songApi<20?'Actualizá y abrí el iniciador.':data.setup?.state!=='ready'?'Esperá a que el iniciador diga SALMOS listo.':data.voiceStage||data.productionJob?.message||''};
        },
        watchVoice(listener){
          const viewer=Symbol('voice-editor'),stop=initiator.subscribe(listener);
          initiator.watch(viewer,true);
          return()=>{stop();initiator.watch(viewer,false);};
        },
        onPrepareVoice:async (sourceType,report,input)=>{
          const status=await connect();
          if(status.songApi<songApiVersion)throw Error('Actualizá el iniciador para preparar solo la voz.');
          const wav=tools.waveBlob(await stereoAudio(input?.blob||source.blob));
          const stop=initiator.subscribe(data=>{if(data?.voiceStage)report(data.voiceStage);});
          try{
            const response=await request('/voice?'+new URLSearchParams({source:sourceType,strength:String(input?.strength??.95),...(input?.start!==undefined?{start:String(input.start),end:String(input.end)}:{})}),
              {method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},20*60*1000);
            const blob=await response.blob(),length=Number(response.headers.get('Content-Length'));
            if(!blob.size||length&&length!==blob.size)throw Error('La voz limpia se recibió incompleta.');
            return {blob,duration:Number(response.headers.get('X-Salmos-Duration'))||source.duration,
              bpm:Number(response.headers.get('X-Salmos-BPM'))||null};
          }finally{stop();void initiator.check();}
        },
        onSaveVoice:async prepared=>{
          if(!prepared.id)return retainOriginal(await saveBlob({...prepared,id:newId(),request:{lyrics:prepared.lyrics,uploadRootId:uploadRoots([...libraryEntries.values()]).get(String(source.id))||original.sourceId,origin:'uploaded',cleanupSource:prepared.cleanupSource,
            bpm:prepared.bpm,voiceOnly:true,instrumental:false}},prepared.blob,source.id));
          const previous=libraryEntries.get(prepared.id)||await dbAction('assets','readonly',s=>s.get(prepared.id)),blob=tools.waveBlob(await stereoAudio(prepared.blob));
          let request={...previous.request,lyrics:prepared.lyrics,cleanupSource:prepared.cleanupSource,name:prepared.name};
          if(previous.remote&&!previous.localOnly){const result=await api('/replace/'+prepared.id+'?'+new URLSearchParams({name:prepared.name,kind:'clean',revision:String(previous.request?.editRevision||0)}),{method:'POST',headers:{'Content-Type':'audio/wav'},body:blob},180000);request={...request,...result.request,lyrics:prepared.lyrics};await api('/lyrics',jsonPost({id:prepared.id,lyrics:prepared.lyrics}));}
          const record={...previous,name:prepared.name,blob,request};await put(record);await retainOriginal(record);if(record.remote){remoteRevision++;remoteTracks=[record,...remoteTracks.filter(t=>t.id!==record.id)];}await library();await refreshSongs({updated:record}).catch(()=>{});return record;
        },
        onCheckLyrics:async lyrics=>{
          const status=await connect();
          if(!status.transcription)throw Error('Abrí el iniciador actualizado para revisar la letra.');
          const normalized=text=>lyricWords(text.normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('es'));
          const expected=normalized(lyrics);
          if(!expected.length)throw Error('Escribí la letra que querés comparar.');
          const wav=await recordingForLyrics(source.blob,tools);
          let heard='';
          try {
            const result=await api('/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},20*60*1000);
            heard=result.lyrics||'';
          } catch(error) {
            if(!error.message.includes('No se distinguieron palabras'))throw error;
          }
          const recognized=normalized(heard);
          return {heard,status:expected.join(' ')===recognized.join(' ')?'match':'review',
            missing:expected.filter(word=>!recognized.includes(word))};
        },
        onMP3:async wav=>{
          const status=await connect();
          if(!(status.songApi>=2))throw Error('Descargá y abrí el iniciador actualizado para exportar MP3.');
          return (await request('/mp3',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},180000)).blob();
        },
        onDelete:async()=>{say(await discardTrack(source),'success');},
        onApply});
    }
    async function saveBlob(t,blob,parentId=''){
      blob=tools.waveBlob(await stereoAudio(blob));
      let remote=false,reason='';
      if(initiator.data)try{
        await api('/versions/'+t.id+'?'+new URLSearchParams({name:t.name,parent:parentId,uploadRootId:t.request?.uploadRootId||'',kind:t.request?.recordedVoice?'arranged':t.request?.voiceOnly?'voice':'',style:t.request?.style||'',bpm:String(t.request?.bpm||''),backing:t.request?.backing||''}),
          {method:'POST',headers:{'Content-Type':'audio/wav'},body:blob});
        if(typeof t.request?.lyrics==='string'&&t.request.lyrics)
          await api('/lyrics',jsonPost({id:t.id,lyrics:t.request.lyrics})).catch(()=>{});
        remote=true;
      }catch(e){reason=e.message;}
      const record={kind:'ai-music19',id:t.id,name:t.name,duration:t.duration,createdAt:t.createdAt||Date.now()/1000,lyricsCheck:t.lyricsCheck,
        request:{...t.request,name:t.name,duration:t.duration,saved:true,parentId,audioEdit:true},saved20:true,remote,localOnly:!remote,blob};
      try{await put(record);}catch(e){if(!remote)throw Error('No se pudo guardar el audio en la PC ni en este navegador. Podés descargar el WAV.');}
      say(remote?'Audio guardado en tu PC.':['Audio guardado en este navegador.',reason].filter(Boolean).join(' '),'success');
      await library();if(initiator.data)refreshSongs().catch(()=>{});return record;
    }
    find('file').onchange=()=>{
      const file=find('file').files[0];
      if(!file)return;
      const format=file.type.split(';')[0].trim(),extension=file.name.split('.').pop().toLowerCase();
      const mime=/^audio\//i.test(format)?format:Object.hasOwn(audioTypes,extension)?audioTypes[extension]:'';
      if(!mime||!file.size){
        find('file').value='';
        say('Elegí un archivo de audio, como MP3, WAV, M4A u OGG.','error');
        return;
      }
      recordPlayer.pause();
      if(recordingURL)URL.revokeObjectURL(recordingURL);
      const blob=mime===file.type?file:new File([file],file.name,{type:mime});
      recording={id:newId(),blob,fileName:file.name,createdAt:Date.now()/1000};
      savedUpload=null;uploadName.value=audioName(blob);
      find('upload-fields').hidden=recordPlayer.hidden=false;
      recordingURL=URL.createObjectURL(blob);recordPlayer.src=recordingURL;
      if(!nameInput.value){nameInput.value=uploadName.value;saveLyricsDraft();}
      say('Abriendo el archivo de audio…','working');
      sync();
    };
    recordPlayer.onloadedmetadata=()=>{
      if(!busy&&!song.id)say('Archivo listo. Podés guardarlo en Mis audios.','success');
      sync();
    };
    recordPlayer.onerror=()=>{
      if(recording&&!busy&&!song.id)say('No se pudo reproducir el archivo. Probá con MP3, WAV, M4A u OGG.','error');
      sync();
    };
    uploadName.oninput=uploadKind.onchange=sync;
    find('save-upload').onclick=()=>action('Guardando el audio subido…',()=>saveUpload(uploadRecord()));
    find('transcribe').onclick=()=>action('Preparando la grabación para extraer la letra…',async()=>{
      const status=await connect();
      if(!status.transcription)throw Error('Cerrá y volvé a abrir el iniciador para instalar la extracción de letra.');
      recordPlayer.pause();
      const wav=await recordingForLyrics(recording.blob,tools);
      say('Enviando la grabación a tu iniciador…','working');
      const stop=monitorTranscription();
      let data;
      try{data=await api('/transcribe',{method:'POST',headers:{'Content-Type':'audio/wav'},body:wav},20*60*1000);}
      finally{stop();}
      if(!data.lyrics?.trim())throw Error('No se distinguió una letra.');
      if(lyricsInput.value.trim()&&lyricsInput.value!==data.lyrics){
        await storeCurrentLyrics();
        await renderLyrics();
      }
      modeInput.value='vocal';lyricsInput.value=data.lyrics;recording.lyrics=data.lyrics;
      variant=null;showView('generate');
      const draftSaved=saveLyricsDraft();
      sync();
      say(draftSaved?'Letra extraída y conservada como borrador. Podés guardarla en Mis letras.':'Letra extraída. Tocá Guardar letra para conservarla.','success');
    });
    function editUpload(voice){
      return action('Abriendo el audio subido…',async()=>{
        const entry={...await saveUpload(uploadRecord()),saved:true,localOnly:true};
        selectAudio(entry,recording.blob);
        await editTrack(entry,{voice});
      });
    }
    find('use-upload').onclick=()=>editUpload(false);
    find('arrange-voice').onclick=()=>editUpload(true);
    find('edit-selected').onclick=()=>action('Abriendo la edición…',()=>editTrack(active));
    find('upload').onclick=()=>showView('upload');
    find('back-gallery').onclick=()=>showView('gallery');
    find('choose-lyric').onchange=()=>action('Cargando la letra…',async()=>{
      const entry=savedLyrics.find(row=>row.id===find('choose-lyric').value);
      if(!entry)return;
      await storeCurrentLyrics();
      lyricsInput.value=entry.text;
      if(!variant)nameInput.value=entry.name;
      saveLyricsDraft();find('choose-lyric').value='';say('Letra cargada.','success');
    });
    bar.generate.onclick=()=>{
      if(song.id||busy)return;
      if(view!=='generate'){
        variant=null;showView('generate');say('');
        nameInput.focus();
        return;
      }
      return action('Comprobando el iniciador…',async()=>{
        const status=await initiator.check();
        const style=find('genre').value,lyrics=lyricsInput.value.trim(),instrumental=modeInput.value==='instrumental';
        const readiness=generationState(status,{instrumental,lyrics,needsLyrics:true});
        if(!readiness.ready)throw Error(readiness.help);
        const source=variant?.sameBeat?await prepareReference(variant.track,tools):null;
        const timing=songDuration(source?.duration),error=songTimingError(timing);
        if(error)throw Error(error);
        const bpm=chosenBpm(),payload={name:songName(nameInput.value,style,genres),style,caption:genres[style][1],lyrics:instrumental?'':lyrics,
          bpm,rhythm:({100:'slow',122:'medium',132:'fast'})[bpm],duration:timing.seconds,
          voice:find('voice').value,instrumental,versionOf:variant?.track.id};
        await song.start(payload,status,source);
      });
    };
    bar.cancel.onclick=()=>{
      if(!song.id||busy||!window.confirm('¿Querés cancelar la generación de esta canción?'))return;
      void action('Cancelando la generación…',()=>song.cancel());
    };
    bar.reconnect.onclick=()=>action('Comprobando el iniciador…',async()=>{
      const data=await initiator.check();
      if(!data)throw Error(song.id?jobOffline:localAudioUnavailable);
      song.reconnect();
      say(song.id?'Consultando el pedido…':'',song.id?'working':'notice');
    });
    find('save-original').onclick=()=>action('Guardando el audio…',()=>saveOriginal(active,active.name));
    durationInput.onchange=customDuration.oninput=modeInput.onchange=()=>{saveLyricsDraft();sync();};
    customDuration.onchange=()=>{
      const {minimum}=songDuration();
      if(customDuration.valueAsNumber<minimum&&minimum<=maxSongDuration)customDuration.value=minimum;
      saveLyricsDraft();sync();
    };
    const genreDescription=document.createElement('p');genreDescription.className='genre-description';find('genre').closest('.form-grid').before(genreDescription);function describeGenre(){const description=dialog.querySelector('[data-genre-description]');if(description)description.textContent=window.SalmosAudioUI.genreDescription(find('genre').value);}genreDescription.dataset.genreDescription='';describeGenre();bpmInput.onchange=sync;find('genre').onchange=()=>{describeGenre();sync();};
    nameInput.oninput=saveLyricsDraft;
    lyricsInput.oninput=()=>{saveLyricsDraft();sync();};
    find('save-lyrics').onclick=()=>action('Guardando la letra…',async()=>{
      await storeCurrentLyrics();
      await renderLyrics();
      say('Letra guardada en Mis letras.','success');
    });
    find('copy-lyrics').onclick=()=>copyLyrics(lyricsInput.value).catch(error=>say(error.message,'error'));
    find('new-lyrics').onclick=()=>action('Abriendo una letra nueva…',()=>openLyrics());
    function syncAudioPlayback(){
      syncSongPlayback(find('library'),player.paused||player.ended?null:active?.id);
    }
    player.onplaying=()=>{recordPlayer.pause();syncAudioPlayback();};
    player.onpause=player.onended=syncAudioPlayback;
    recordPlayer.onplay=()=>player.pause();
    initiator.subscribe(data=>{
      if(data?.audioApi===2&&data.setup?.state==='ready')void flushPendingDeletions().catch(error=>{if(visible)say(error.message,'error');});
      if(!visible&&!song.id)return;
      sync();
      const available=data?.audioApi===2&&data.setup?.state==='ready';
      if(available&&!connected){
        song.reconnect();
        refreshLibrary().catch(()=>{});
      }
      connected=available;
    });
    function deactivate(){
      visible=connected=false;initiator.watch('audio',false);
      player.pause();recordPlayer.pause();
    }
    function activate(){
      pause();visible=true;showView('gallery');
      initiator.watch('audio',true);
      if(song.id)say(song.paused?jobOffline:'Buscando el estado de tu canción…',song.paused?'notice':'working');
      library().catch(error=>say(error.message,'error'));
      renderLyrics().catch(()=>{find('lyrics-library').textContent='No se pudieron cargar tus letras. Volvé a abrir el Estudio.';});
    }
    sync();
    return {editTrack,activate,deactivate,discardTrack,renameTrack:async(track,name)=>{name=name.trim();if(!name||name.length>100)throw Error('Escribí un nombre de hasta 100 caracteres.');await saveOriginal(track,name);}};
  }
  window.SalmosAudioStudio={install,createSongJob,isConnectionError,songTiming,songTimingError,songTimingText,durationText,
    maxSongDuration,monitorInitiator,generationBar,generationState,createSongFilter,renderSongGallery,
    songName,uploadRoots,syncSongPlayback,openSongDownload,createTrackReader,lyricsCheckText,versionSettings,prepareReference,
    localAudioUnavailable,jobOffline,launcherFile};
})();
