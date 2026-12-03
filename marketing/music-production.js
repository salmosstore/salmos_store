/* Musical proposals in real audio layers. Original/clean voice never gain a sequencer. */
(() => {
  'use strict';
  const U=window.SalmosAudioUI,{node,button,uid,clamp,stepper,clipEnd}=U;
  const clone=value=>structuredClone(value);
  function cutLayer(layer,start,end){
    const selected=[];const next=[];
    for(const clip of layer.clips){const last=clipEnd(layer,clip),a=Math.max(start,clip.start),b=Math.min(end,last),rate=(layer.rate||1)*(clip.rate||1);
      if(b-a<.005){next.push(clip);continue;}
      if(a>clip.start+.005)next.push({...clip,id:uid(),out:clip.in+(a-clip.start)*rate});
      const middle={...clip,id:uid(),start:a,in:clip.in+(a-clip.start)*rate,out:clip.in+(b-clip.start)*rate};next.push(middle);selected.push(middle.id);
      if(b<last-.005)next.push({...clip,id:uid(),start:b,in:clip.in+(b-clip.start)*rate});
    }
    layer.clips=next;return selected;
  }
  const table=(()=>{const value=new Uint32Array(256);for(let i=0;i<256;i++){let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;value[i]=n>>>0;}return value;})();
  function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=table[(n^b)&255]^(n>>>8);return(n^0xffffffff)>>>0;}
  async function zipFiles(files){
    const chunks=[],central=[],encoder=new TextEncoder();let offset=0,count=0;
    for(const [name,blob] of files){const nameBytes=encoder.encode(name),bytes=new Uint8Array(await blob.arrayBuffer()),crc=crc32(bytes),header=new Uint8Array(30+nameBytes.length),h=new DataView(header.buffer);
      h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint32(14,crc,true);h.setUint32(18,bytes.length,true);h.setUint32(22,bytes.length,true);h.setUint16(26,nameBytes.length,true);header.set(nameBytes,30);chunks.push(header,blob);
      const c=new Uint8Array(46+nameBytes.length),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,crc,true);v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,nameBytes.length,true);v.setUint32(42,offset,true);c.set(nameBytes,46);central.push(c);offset+=header.length+bytes.length;count++;
    }
    const end=new Uint8Array(22),v=new DataView(end.buffer),centralSize=central.reduce((sum,c)=>sum+c.length,0);v.setUint32(0,0x06054b50,true);v.setUint16(8,count,true);v.setUint16(10,count,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);return new Blob([...chunks,...central,end],{type:'application/zip'});
  }
  async function packProject(project,assets){
    const saved=clone(project),used=new Set([...saved.layers.map(layer=>layer.sourceId),saved.originalSource,saved.cleanSource].filter(Boolean));
    saved.sources=Object.fromEntries(Object.entries(saved.sources).filter(([id])=>used.has(id)));
    const files=[['project.json',new Blob([JSON.stringify(saved)],{type:'application/json'})]];
    for(const [id,source] of Object.entries(saved.sources)){const asset=assets.get(id);if(!asset?.blob)throw Error('Falta el audio de '+(source.name||'una capa')+'.');files.push([source.file,asset.blob]);}
    return zipFiles(files);
  }
  async function unpackProject(blob){
    const bytes=await blob.arrayBuffer(),v=new DataView(bytes),decoder=new TextDecoder(),files=new Map();let at=0;
    while(at+30<=bytes.byteLength&&v.getUint32(at,true)===0x04034b50){
      const compression=v.getUint16(at+8,true),size=v.getUint32(at+18,true),nameLength=v.getUint16(at+26,true),extra=v.getUint16(at+28,true),name=decoder.decode(new Uint8Array(bytes,at+30,nameLength)),start=at+30+nameLength+extra;
      if(compression!==0||start+size>bytes.byteLength)throw Error('No se pudieron leer las capas guardadas de esta prueba.');
      if(name!=='project.json'&&!/^sources\/[a-f0-9]{32}\.(wav|flac|mp3|ogg|m4a|webm|aac)$/.test(name))throw Error('El proyecto contiene un archivo no permitido.');
      const data=new Uint8Array(bytes,start,size);if(crc32(data)!==v.getUint32(at+14,true))throw Error('Una capa se recibió incompleta.');
      files.set(name,blob.slice(start,start+size));at=start+size;
    }
    if(!files.has('project.json'))throw Error('Falta la configuración de las capas.');
    const project=JSON.parse(await files.get('project.json').text()),assets=new Map();
    if(project.format!=='SALMOS_MUSIC_PRODUCTION'||!Array.isArray(project.layers))throw Error('La producción guardada no es válida.');
    for(const [id,source]of Object.entries(project.sources)){if(!files.has(source.file))throw Error('Falta el audio de una capa.');const type=source.file.endsWith('.flac')?'audio/flac':source.file.endsWith('.mp3')?'audio/mpeg':'audio/wav';assets.set(id,{blob:new Blob([files.get(source.file)],{type})});}
    return {project,assets};
  }
  const extension=blob=>blob.type.includes('flac')?'flac':blob.type.includes('mpeg')?'mp3':blob.type.includes('ogg')?'ogg':blob.type.includes('webm')?'webm':blob.type.includes('mp4')?'m4a':blob.type.includes('aac')?'aac':'wav';
  async function open(options){
    const {track,tools,genres={}}=options,assets=new Map(),history=[];
    let project,loaded,closed=false,dirty=false,busy=false,activeLayerId,selected=new Set(),generation=0,savedId=null,revision=track.request?.editRevision||0;
    const trialGroup=options.trialGroup||track.request?.trialGroup||track.id;
    let trialIndex=track.request?.trialIndex||1;
    if(options.loadProduction)try{loaded=await options.loadProduction();}catch(error){options.notify?.(error.message);}
    async function addSource(blob,name,knownId){const id=knownId||uid(),buffer=await U.decode(blob);assets.set(id,{blob,buffer});project.sources[id]={file:'sources/'+id+'.'+extension(blob),name,duration:buffer.duration};return id;}
    function layerFor(sourceId,name,kind,origin){return {id:uid(),sourceId,name,kind,origin,volume:1,rate:1,muted:false,clips:[{id:uid(),start:0,in:0,out:project.sources[sourceId].duration,rate:1,volume:1,muted:false}]};}
    if(loaded){project=loaded.project;for(const [id,asset] of loaded.assets){asset.buffer=await U.decode(asset.blob);assets.set(id,asset);}project.name=track.name||project.name;savedId=track.id;trialIndex=project.trialIndex||trialIndex;}
    else{
      project={format:'SALMOS_MUSIC_PRODUCTION',version:1,name:track.name||'Mi canción',style:track.request?.galleryStyle||options.style||'rock',
        lyrics:options.lyrics??track.request?.lyrics??'',trialGroup,trialIndex,speed:options.reel?.rate||track.playbackRate||1,volume:options.reel?.volume??1,duration:1,sources:{},layers:[]};
      const sourceId=await addSource(options.cleanInput?.blob||options.blob,options.cleanInput?'Voz limpia':'Mezcla de la canción');
      project.duration=project.sources[sourceId].duration;project.baseDuration=project.duration;project.bpm=options.cleanInput?.bpm||track.request?.bpm||null;
      project.layers=[layerFor(sourceId,options.cleanInput?'Voz limpia':'Mezcla de la canción',options.cleanInput?'voice':'mix',options.cleanInput?'clean-recording':'legacy-mix')];
      if(options.cleanInput)project.cleanSource=sourceId;
      const originalId=await addSource(options.originalBlob||options.blob,'Audio original');project.originalSource=originalId;
      if(!options.cleanInput&&!track.uploadKind&&!track.request?.voiceOnly)savedId=track.id;
      if(options.cleanInput){trialIndex=options.nextTrialIndex||1;project.trialIndex=trialIndex;project.name=(track.name||'Mi canción').replace(/ · Prueba \d+$/,'')+' · Prueba '+trialIndex;}
    }
    project.trialGroup=trialGroup;project.trialIndex=trialIndex;
    if(loaded&&options.reel){project.speed=clamp(project.speed*(options.reel.rate||1),.25,3);project.volume=clamp(project.volume*(options.reel.volume??1),0,2);}
    const range={start:0,end:project.duration};if(options.trim){range.start=clamp((options.trim.start||0)*project.speed,0,project.duration-.02);range.end=options.trim.end>0?clamp(options.trim.end*project.speed,range.start+.02,project.duration):project.duration;}
    activeLayerId=project.layers[0]?.id;
    const ui=U.modal('Producción musical','audio-production'),{dialog,head,body,footer}=ui;
    head.append(node('span','audio-stage-badge','Etapa 2 de 2'));
    const nameField=node('label','audio-name-field'),nameLabel=node('span','','Nombre de la prueba'),nameInput=node('input');nameInput.value=project.name;nameInput.maxLength=100;nameField.append(nameLabel,nameInput);
    const badge=node('span','audio-trial-badge','Prueba '+trialIndex),back=button('Marketing y reels',()=>void leave(true)),close=button('×',()=>void leave(false));close.setAttribute('aria-label','Cerrar producción');head.append(nameField,badge,back,close);
    const total=node('output','audio-final-duration');
    let transport,markers;
    const player=new U.Player(()=>project,assets,(seconds,playing)=>{transport?.sync(seconds,playing);dialog.style.setProperty('--audio-head',seconds/project.duration*100+'%');if(options.reel){options.reel.draw(reelCanvas,options.reel.position(Math.max(0,seconds-range.start)/project.speed));}},message=>ui.message(message));
    transport=U.transport(player,()=>project,{range,onRange:()=>{selected.clear();drawSelection();}});
    const globals=node('div','audio-global-controls'),globalSpeed=stepper('Velocidad general',project.speed,{min:.25,max:3,step:.05,unit:'×',onChange:n=>{remember();player.stop();project.speed=n;changed();}}),globalVolume=stepper('Volumen general',project.volume,{min:0,max:2,step:.05,percent:true,unit:' %',onChange:n=>{remember();project.volume=n;changed(false);}});
    let originalAudio;
    const listenOriginal=button('Escuchar original',async()=>{player.stop();if(originalAudio&&!originalAudio.paused){originalAudio.pause();listenOriginal.textContent='Escuchar original';return;}originalAudio??=new Audio(URL.createObjectURL(assets.get(project.originalSource).blob));originalAudio.onended=()=>listenOriginal.textContent='Escuchar original';await originalAudio.play();listenOriginal.textContent='Pausar original';});
    player.beforePlay=()=>{originalAudio?.pause();listenOriginal.textContent='Escuchar original';};
    const cleanupButton=button('Volver a limpieza',async()=>{if(busy)return;if(dirty&&!confirm('¿Volver a limpieza y descartar los cambios de producción sin guardar?'))return;closeSaved();await window.SalmosSongEditor.openCleanup({...options,cleanInput:project.cleanSource?{blob:assets.get(project.cleanSource).blob}:undefined});});
    globals.append(globalSpeed,globalVolume,total,listenOriginal,cleanupButton);body.append(transport.element,globals);
    const commands=node('section','production-create-controls'),styleField=node('label'),styleSelect=node('select');styleField.append(node('span','','Género de la propuesta con IA'),styleSelect);for(const [id,[label]]of Object.entries(genres))styleSelect.add(new Option(label,id));styleSelect.value=genres[project.style]?project.style:'rock';project.style=styleSelect.value;
    const description=node('p','genre-description',U.genreDescription(project.style)),generate=button('Generar propuesta con IA',()=>void propose('generate'),'primary'),separate=button('Preparar capas de esta canción',()=>void propose('split'));
    const upload=node('label','production-upload','Subir base rítmica'),file=node('input');file.type='file';file.accept='audio/*';upload.append(file);
    const intro=node('p','production-intro','La voz es una capa independiente. Elegí un género para crear una banda; después podés editar cada instrumento y cada franja.');
    const creation=node('div','production-create-row');creation.append(styleField,generate,separate,upload);commands.append(intro,creation,description);body.append(commands);
    const launcher=node('a','button production-launcher','Descargar iniciador');launcher.href=options.launcher||'INICIAR_SALMOS.bat?v=28.15';launcher.download='INICIAR_SALMOS.bat';creation.prepend(launcher);
    styleSelect.onchange=()=>{remember();project.style=styleSelect.value;description.textContent=U.genreDescription(project.style);changed(false);};
    const center=node('div','production-center'),timeline=node('section','production-timeline'),ruler=node('div','production-ruler'),tracks=node('div','production-tracks'),reel=node('aside','production-reel-preview'),reelCanvas=node('canvas');
    reel.append(node('h3','','Vista previa del reel'),reelCanvas);reel.hidden=!options.reel;timeline.append(ruler,tracks);center.append(timeline,reel);body.append(center);markers=U.rangeHandles(timeline,{range,getDuration:()=>project.duration,onChange:()=>{player.stop();selected.clear();drawSelection();transport.sync();}});
    const layerTools=node('section','production-layer-tools'),selectedLabel=node('strong'),toolsRow=node('div','production-layer-actions');
    const layerVolume=stepper('Volumen de la capa',1,{min:0,max:2,step:.05,unit:' %',percent:true,onChange:n=>{const layer=active();if(!layer)return;remember();layer.volume=n;changed(false);}});
    const layerSpeed=stepper('Velocidad de la capa',1,{min:.25,max:3,step:.05,unit:'×',onChange:n=>{const layer=active();if(!layer)return;remember();player.stop();layer.rate=n;changed();}});
    const muteLayer=button('Silenciar capa',()=>{const layer=active();if(!layer)return;remember();layer.muted=!layer.muted;changed();}),duplicateLayer=button('Duplicar capa',()=>{const layer=active();if(!layer)return;remember();const copy=clone(layer);copy.id=uid();copy.name+=' · copia';copy.clips.forEach(clip=>clip.id=uid());project.layers.push(copy);activeLayerId=copy.id;selected.clear();changed();}),removeLayer=button('Quitar capa',()=>{if(project.layers.length===1)return ui.message('Tiene que quedar al menos una capa.');remember();project.layers=project.layers.filter(layer=>layer.id!==activeLayerId);activeLayerId=project.layers[0].id;selected.clear();changed();});
    toolsRow.append(layerVolume,layerSpeed,muteLayer,duplicateLayer,removeLayer);layerTools.append(selectedLabel,toolsRow);
    const rangeTools=node('section','production-range-tools'),rangeHeading=node('div','production-range-heading'),editRange=button('Editar franja I–F de esta capa',()=>{const layer=active();if(!layer)return;remember();selected=new Set(cutLayer(layer,range.start,range.end));changed();});
    const rangeStatus=node('strong','','Marcá I–F arriba o tocá un fragmento de la capa.');rangeHeading.append(rangeStatus,editRange);rangeTools.append(rangeHeading);
    const rangeCommands=node('div','production-range-commands');
    const clipSpeed=stepper('Velocidad de la franja',1,{min:.25,max:3,step:.05,unit:'×',onChange:n=>editSelected(clip=>clip.rate=n)}),clipVolume=stepper('Volumen de la franja',1,{min:0,max:2,step:.05,percent:true,unit:' %',onChange:n=>editSelected(clip=>clip.volume=n)}),clipStart=stepper('Ubicación de la franja (s)',0,{min:0,max:599,step:.1,onChange:n=>{const layer=active();const values=layer?.clips.filter(clip=>selected.has(clip.id));if(!values?.length)return;const first=Math.min(...values.map(clip=>clip.start));editSelected(clip=>clip.start=Math.max(0,clip.start+n-first));}});
    const muteRange=button('Silenciar franja',()=>editSelected(clip=>clip.muted=!clip.muted)),removeRange=button('Quitar franja',()=>{const layer=active();if(!layer||!ensureSelection())return;remember();layer.clips=layer.clips.filter(clip=>!selected.has(clip.id));selected.clear();changed();}),duplicateRange=button('Duplicar franja',()=>{const layer=active();if(!layer||!ensureSelection())return;remember();const values=layer.clips.filter(clip=>selected.has(clip.id)),a=Math.min(...values.map(clip=>clip.start)),b=Math.max(...values.map(clip=>clipEnd(layer,clip))),copies=values.map(clip=>({...clip,id:uid(),start:clip.start+b-a}));layer.clips.push(...copies);selected=new Set(copies.map(clip=>clip.id));changed();});
    rangeCommands.append(clipVolume,clipSpeed,clipStart,muteRange,removeRange,duplicateRange);rangeTools.append(rangeCommands,node('p','production-range-help','Arrastrá sobre la onda para marcar I–F. Arrastrá el horario de un fragmento para moverlo. I–F modifica sólo la capa elegida.'));
    const detail=node('div','production-edit-panels');detail.append(layerTools,rangeTools);body.append(detail);
    const attached=node('details','production-attached-lyrics'),attachedTitle=node('summary','','Letra de esta producción'),attachedText=node('textarea');attachedText.value=project.lyrics||'';attachedText.rows=3;attachedText.maxLength=3000;attachedText.setAttribute('aria-label','Letra de la producción');attachedText.oninput=()=>{project.lyrics=attachedText.value;dirty=true;};
    const extractText=button('Extraer letra de la voz',async()=>{if(busy)return;const id=project.cleanSource||project.layers.find(l=>l.kind==='voice')?.sourceId;if(!id)return ui.message('Primero prepará las capas para encontrar la voz.');busy=true;syncTools();try{attachedText.value=await options.onExtractLyrics(assets.get(id).blob);project.lyrics=attachedText.value;dirty=true;ui.message('Letra extraída. Se guardará con la prueba.');}catch(error){ui.message(error.message);}finally{busy=false;syncTools();}});extractText.hidden=!options.onExtractLyrics;attached.append(attachedTitle,attachedText,extractText);body.append(attached);
    const follows=node('section','production-follow'),instrument=node('select'),reference=node('select');instrument.setAttribute('aria-label','Instrumento para agregar');reference.setAttribute('aria-label','Capa cuyo ritmo se usará');
    for(const [id,name]of [['kick','Bombo'],['snare','Redoblante'],['hat','Hi-hat'],['acoustic','Guitarra acústica'],['electric','Guitarra eléctrica'],['bass','Bajo']])instrument.add(new Option(name,id));
    const follow=button('Agregar siguiendo esta capa',()=>void addFollowing());follows.append(node('strong','','Agregar un instrumento al ritmo de otra capa'),instrument,reference,follow,node('small','','El instrumento añadido sigue los tiempos de la capa elegida.'));body.append(follows);
    const undo=button('Deshacer',()=>{const previous=history.pop();if(!previous)return;player.stop();project=previous;nameInput.value=project.name;styleSelect.value=project.style;selected.clear();activeLayerId=project.layers[0]?.id;changed();});
    const cancel=button('Cancelar producción',()=>void leave(false),'subtle'),save=button('Guardar prueba',()=>void saveTrial(true),'primary'),download=button('Descargar',()=>void downloadMix()),apply=button('Usar en el reel',()=>void useInReel(),'primary'),discard=button('Descartar esta prueba',()=>void deleteTrial(),'subtle');apply.hidden=!options.onApply;discard.hidden=!savedId;
    const actions=node('div','production-footer-actions');actions.append(undo,download,save,apply);footer.append(cancel,discard,actions);
    nameInput.oninput=()=>{project.name=nameInput.value.trim()||'Mi canción';dirty=true;};
    function active(){return project.layers.find(layer=>layer.id===activeLayerId);}
    function remember(){history.push(clone(project));if(history.length>20)history.shift();}
    function ensureSelection(){if(selected.size)return true;const layer=active();if(!layer)return false;selected=new Set(cutLayer(layer,range.start,range.end));return selected.size>0;}
    function editSelected(edit){if(!active())return;remember();if(!ensureSelection())return;player.stop();for(const clip of active().clips)if(selected.has(clip.id))edit(clip);changed();}
    function recompute(){const end=Math.max(project.baseDuration||0,...project.layers.flatMap(layer=>layer.clips.map(clip=>clipEnd(layer,clip))));if(end>600)throw Error('La producción puede durar hasta diez minutos.');project.duration=Math.max(.05,end);range.end=clamp(range.end,range.start+.02,project.duration);}
    function changed(redraw=true){try{recompute();dirty=true;total.value='Duración final · '+U.time(project.duration/project.speed);globalSpeed.setValue(project.speed);globalVolume.setValue(project.volume);if(redraw)draw();else syncTools();transport.sync();}catch(error){ui.message(error.message);}}
    function drawSelection(){markers?.sync();for(const el of tracks.querySelectorAll('[data-clip-id]'))el.classList.toggle('selected',selected.has(el.dataset.clipId));for(const el of tracks.querySelectorAll('.production-selection')){el.style.left=range.start/project.duration*100+'%';el.style.width=(range.end-range.start)/project.duration*100+'%';}syncTools();}
    function syncTools(){const layer=active();if(!layer)return;selectedLabel.textContent='Capa · '+layer.name;layerVolume.setValue(layer.volume);layerSpeed.setValue(layer.rate);muteLayer.textContent=layer.muted?'Activar capa':'Silenciar capa';const values=layer.clips.filter(clip=>selected.has(clip.id));rangeCommands.hidden=!values.length;
      if(values.length){const first=values[0];clipSpeed.setValue(first.rate);clipVolume.setValue(first.volume);clipStart.setValue(Math.min(...values.map(clip=>clip.start)));rangeStatus.textContent='Franja · '+U.time(Math.min(...values.map(clip=>clip.start)))+' a '+U.time(Math.max(...values.map(clip=>clipEnd(layer,clip))));muteRange.textContent=values.every(clip=>clip.muted)?'Activar franja':'Silenciar franja';}else rangeStatus.textContent='Marcá I–F arriba o tocá un fragmento de la capa.';
      undo.disabled=!history.length;save.disabled=busy;apply.disabled=busy;generate.disabled=busy||!options.productionReadiness?.().generate;separate.disabled=busy||!options.productionReadiness?.().separate;download.disabled=busy;follow.disabled=busy||!reference.options.length||!options.productionReadiness?.().separate;
      const ready=options.productionReadiness?.();launcher.hidden=!ready?.download;if(ready&&!ready.separate&&!busy)ui.message(ready.help||'Abrí el iniciador actualizado para trabajar con capas.');
    }
    function draw(){
      ruler.replaceChildren(node('span','',U.time(0)),node('span','',U.time(project.duration/4)),node('span','',U.time(project.duration/2)),node('span','',U.time(project.duration*3/4)),node('span','',U.time(project.duration)));
      tracks.replaceChildren();reference.replaceChildren();
      for(const layer of project.layers){const row=node('article','production-track'+(layer.id===activeLayerId?' active':''));row.dataset.layerId=layer.id;
        const title=node('div','production-track-title'),choose=button(layer.name,()=>{activeLayerId=layer.id;selected.clear();draw();}),origin=node('small','',layer.kind==='voice'?'Voz independiente':layer.origin==='ai-separated'?'Capa separada con IA':layer.origin==='uploaded'?'Base rítmica subida':layer.origin==='follows-layer'?'Instrumento añadido':'Mezcla sin separar');title.append(choose,origin);
        const lane=node('div','production-track-lane'),asset=assets.get(layer.sourceId),cursor=node('i','production-playhead');
        const selection=node('div','production-selection');selection.style.left=range.start/project.duration*100+'%';selection.style.width=(range.end-range.start)/project.duration*100+'%';lane.append(selection,cursor);
        lane.onpointerdown=event=>{if(event.target!==lane&&event.target!==selection)return;activeLayerId=layer.id;selected.clear();const rect=lane.getBoundingClientRect(),start=clamp((event.clientX-rect.left)/rect.width*project.duration,0,project.duration);range.start=start;range.end=Math.min(project.duration,start+.05);lane.setPointerCapture(event.pointerId);lane.onpointermove=e=>{const at=clamp((e.clientX-rect.left)/rect.width*project.duration,0,project.duration);range.start=Math.min(start,at);range.end=Math.max(start+.02,at);transport.sync();selection.style.left=range.start/project.duration*100+'%';selection.style.width=(range.end-range.start)/project.duration*100+'%';};lane.onpointerup=lane.onpointercancel=()=>{lane.onpointermove=null;drawSelection();};};
        for(const clip of layer.clips){const end=clipEnd(layer,clip),box=node('button','production-clip'+(clip.muted||layer.muted?' muted':'')+(selected.has(clip.id)?' selected':'')),wave=node('canvas'),label=node('span','production-clip-time',U.time(clip.start)+'–'+U.time(end));box.type='button';box.dataset.clipId=clip.id;box.style.left=clip.start/project.duration*100+'%';box.style.width=Math.max(.3,(end-clip.start)/project.duration*100)+'%';box.setAttribute('aria-label',layer.name+' · '+U.time(clip.start)+' a '+U.time(end));box.append(wave,label);
          let ranged=false;
          box.onclick=()=>{if(ranged){ranged=false;return;}activeLayerId=layer.id;selected=new Set([clip.id]);range.start=clip.start;range.end=Math.min(project.duration,end);transport.sync();drawSelection();};
          box.onpointerdown=event=>{event.stopPropagation();if(event.button!==0)return;activeLayerId=layer.id;player.stop();const moving=event.target===label||event.altKey,original=clip.start,startX=event.clientX,width=lane.clientWidth,rect=lane.getBoundingClientRect(),anchor=clamp((event.clientX-rect.left)/width*project.duration,0,project.duration);let moved=false;ranged=false;box.setPointerCapture(event.pointerId);
            box.onpointermove=e=>{const delta=e.clientX-startX;if(Math.abs(delta)<4&&!moved)return;if(!moved){if(moving)remember();moved=true;}if(moving){clip.start=clamp(original+delta/width*project.duration,0,Math.max(0,600-(end-original)));box.style.left=clip.start/project.duration*100+'%';}else{ranged=true;selected.clear();const at=clamp((e.clientX-rect.left)/width*project.duration,0,project.duration);range.start=Math.min(anchor,at);range.end=Math.min(project.duration,Math.max(range.start+.02,Math.max(anchor,at)));transport.sync();drawSelection();}};
            box.onpointerup=box.onpointercancel=()=>{box.onpointermove=null;if(moved){if(moving){selected=new Set([clip.id]);changed();}else drawSelection();}};
          };
          lane.append(box);requestAnimationFrame(()=>{if(wave.isConnected&&asset?.buffer)U.paintWave(wave,asset.buffer,{from:clip.in,to:clip.out,color:layer.kind==='voice'?'#f6bad7':'#e5c782'});});}
        row.append(title,lane);tracks.append(row);
        if(layer.kind!=='voice')reference.add(new Option(layer.name,layer.id));
      }
      separate.hidden=!project.layers.some(layer=>layer.kind==='mix');badge.textContent='Prueba '+project.trialIndex;total.value='Duración final · '+U.time(project.duration/project.speed);drawSelection();syncTools();
      follows.hidden=!project.layers.some(layer=>layer.kind==='instrument');
    }
    async function propose(mode){
      if(busy)return;const ready=options.productionReadiness?.();if(!(mode==='generate'?ready?.generate:ready?.separate))return ui.message(ready?.help||'Esperá a que el iniciador esté listo.');
      const sourceId=mode==='generate'?(project.cleanSource||project.layers.find(layer=>layer.kind==='voice')?.sourceId):project.layers.find(layer=>layer.kind==='mix')?.sourceId;
      if(!sourceId)return ui.message('Primero prepará una voz independiente o subí la base de esta canción.');
      if(mode==='generate'&&savedId&&project.layers.some(layer=>layer.kind==='instrument'))newTrial();
      const token=++generation;busy=true;player.stop();syncTools();ui.message(mode==='generate'?'Generando una propuesta con IA; tu voz se conserva aparte…':'Separando esta canción en capas con IA…');
      try{const result=await options.onProduce({mode,blob:assets.get(sourceId).blob,style:project.style,report:message=>{if(!closed&&token===generation)ui.message(message);}});if(closed||token!==generation)return;remember();
        if(mode==='generate')project.layers=project.layers.filter(layer=>layer.kind==='voice');else project.layers=project.layers.filter(layer=>layer.kind!=='mix');
        for(const stem of result.layers){const id=await addSource(stem.blob,stem.name);if(stem.beats)project.sources[id].beats=stem.beats;const layer=layerFor(id,stem.name,stem.kind,stem.origin||'ai-separated');if(mode==='generate'&&stem.kind!=='voice')layer.volume=.5;if(stem.kind==='voice')project.cleanSource=id;project.layers.push(layer);}
        if(!project.cleanSource)project.cleanSource=project.layers.find(layer=>layer.kind==='voice')?.sourceId;
        activeLayerId=project.layers.find(layer=>layer.kind!=='voice')?.id||project.layers[0]?.id;selected.clear();project.bpm=result.bpm||project.bpm;changed();ui.message('Propuesta lista. Escuchala y editá sus capas; se guarda sólo cuando tocás Guardar prueba.');
      }catch(error){if(!closed&&token===generation){ui.message(error.message);if(error.productionId&&options.onReadProductionLog){let detail=body.querySelector('.production-error515');if(!detail){detail=node('details','production-error515');detail.append(node('summary','','Detalle del motor'),node('pre'));commands.after(detail);}detail.open=true;try{const logs=await options.onReadProductionLog(error.productionId);detail.querySelector('pre').textContent=logs.text||'El motor no escribió detalles.';}catch(e){detail.querySelector('pre').textContent=e.message;}}}}finally{if(!closed&&token===generation){busy=false;syncTools();}}
    }
    async function addFollowing(){if(busy)return;const layer=project.layers.find(row=>row.id===reference.value);if(!layer)return;busy=true;syncTools();player.stop();
      try{ui.message('Leyendo los tiempos de '+layer.name+'…');const only=clone(project);only.layers=[clone(layer)];only.volume=1;only.speed=1;const archive=await packProject(only,assets),blob=await options.onRenderProduction(archive);
        const beats=project.sources[layer.sourceId].beats,events=beats?layer.clips.filter(c=>!c.muted&&!layer.muted&&c.volume!==0).flatMap(c=>beats.filter(at=>at>=c.in&&at<c.out).map(at=>Number((c.start+(at-c.in)/((layer.rate||1)*(c.rate||1))).toFixed(5)))):undefined;
        const result=await options.onProduce({mode:'follow',blob,style:project.style,instrument:instrument.value,bpm:project.bpm,events,report:ui.message});if(closed)return;remember();for(const stem of result.layers){const name=instrument.selectedOptions[0].textContent+' · sigue '+layer.name,id=await addSource(stem.blob,name);if(stem.beats)project.sources[id].beats=stem.beats;const added=layerFor(id,name,'instrument','follows-layer');added.followsLayerId=layer.id;project.layers.push(added);activeLayerId=added.id;}changed();ui.message('Instrumento añadido con el ritmo de '+layer.name+'.');
      }catch(error){if(!closed)ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}
    }
    file.onchange=async()=>{const uploaded=file.files[0];file.value='';if(!uploaded)return;try{remember();const id=await addSource(uploaded,uploaded.name),layer=layerFor(id,'Base · '+uploaded.name.replace(/\.[^.]+$/,''),'instrument','uploaded');layer.clips[0].start=player.head;project.layers.push(layer);activeLayerId=layer.id;selected.clear();changed();ui.message('Base rítmica agregada. Podés editarla por franjas como las demás capas.');}catch(error){ui.message(error.message);}};
    function newTrial(){savedId=null;project.trialIndex=Math.max(project.trialIndex+1,options.nextTrialIndex||1);project.name=project.name.replace(/ · Prueba \d+$/,'')+' · Prueba '+project.trialIndex;nameInput.value=project.name;badge.textContent='Prueba '+project.trialIndex;dirty=false;discard.hidden=true;}
    async function renderMix(){const archive=await packProject(project,assets);if(closed)throw Error('Producción cancelada.');return {archive,blob:await options.onRenderProduction(archive)};}
    async function saveTrial(ask){if(busy||closed)return null;busy=true;player.stop();syncTools();ui.message('Guardando la prueba con sus capas…');
      try{const result=await renderMix();if(closed)return null;const record=await options.onSaveProduction({id:savedId,revision,project:clone(project),archive:result.archive,blob:result.blob});if(closed)return null;savedId=record.id;revision=record.request?.editRevision||0;dirty=false;discard.hidden=false;
        ui.message('Prueba '+project.trialIndex+' guardada con sus capas.');
        if(ask){const next=await U.confirmChoices('Prueba guardada','¿Querés seguir con otra prueba o salir de producción?',[['continue','Seguir con otra prueba'],['exit','Salir']]);if(next==='continue'){newTrial();draw();}else if(next==='exit')closeSaved();}
        return record;
      }catch(error){if(!closed)ui.message(error.message);return null;}finally{busy=false;if(!closed)syncTools();}
    }
    async function useInReel(){const record=await saveTrial(false);if(!record||closed)return;busy=true;syncTools();try{const blob=record.blob||(await renderMix()).blob;if(closed)return;await options.onApply({blob,trim:{start:range.start/project.speed,end:range.end/project.speed},name:project.name,playbackRate:1,volume:1,trackId:record.id});closeSaved();}catch(error){ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}}
    async function downloadMix(){if(busy)return;busy=true;syncTools();player.stop();try{ui.message('Preparando la mezcla para descargar…');const {blob}=await renderMix();if(!closed){options.onDownload({name:project.name,blob});ui.message('Elegí MP3 o la calidad más alta.');}}catch(error){ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}}
    async function deleteTrial(){if(!savedId||!options.onDeleteProduction)return;if(!confirm('¿Seguro que querés descartar la Prueba '+project.trialIndex+'? El original y las otras pruebas se conservan.'))return;busy=true;try{await options.onDeleteProduction(savedId);closeSaved();}catch(error){ui.message(error.message);}finally{busy=false;}}
    async function leave(marketing){if(!confirm('¿Seguro que querés cancelar la producción y descartar las pruebas sin guardar?'))return;closed=true;generation++;player.dispose();await options.onCancelProduction?.();dialog.close();if(marketing)options.onMarketing?.();}
    function closeSaved(){closed=true;generation++;player.dispose();originalAudio?.pause();options.onDiscardProduction?.();dialog.close();}
    dialog.oncancel=event=>{event.preventDefault();void leave(false);};dialog.onclose=()=>{closed=true;player.dispose();if(originalAudio){originalAudio.pause();URL.revokeObjectURL(originalAudio.src);}stopWatching?.();dialog.remove();};
    const stopWatching=options.watchVoice?.(()=>syncTools());
    ui.show();draw();transport.sync();
    if(project.layers.some(layer=>layer.kind==='mix')&&options.productionReadiness?.().separate)void propose('split');
    return {dialog,get project(){return project;},get assets(){return assets;},get dirty(){return dirty;},cutLayer};
  }
  window.SalmosMusicProduction={open,cutLayer,packProject,unpackProject,zipFiles,crc32};
})();
