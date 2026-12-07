/* Musical proposals in real audio layers. Original/clean voice never gain a sequencer. */
(() => {
  'use strict';
  const U=window.SalmosAudioUI,{node,button,uid,clamp,stepper,clipEnd}=U;
  const clone=value=>structuredClone(value);
  function labelAction(control,label){
    control.title=label;control.setAttribute('aria-label',label);
  }
  function iconButton(icon,label,action,extra=''){
    const control=button('',action,'production-icon-action '+extra);
    const symbol=node('i','fa-solid fa-'+icon+' salmos-action-icon');
    symbol.setAttribute('aria-hidden','true');control.append(symbol);labelAction(control,label);
    return control;
  }
  const chronological=(a,b)=>a.start-b.start;
  const clipBounds=(layer,clips)=>({start:clips[0].start,end:Math.max(...clips.map(clip=>clipEnd(layer,clip)))});
  function selectionGroups(layer){
    const groups=[];
    let group;
    for(const clip of [...layer.clips].sort(chronological)){
      if(!clip.selectionId){group=null;continue;}
      if(group?.id!==clip.selectionId){group={id:clip.selectionId,clips:[]};groups.push(group);}
      group.clips.push(clip);
    }
    return groups;
  }
  function cutLayer(layer,start,end){
    const selected=[],next=[],selectionId=uid();
    for(const clip of [...layer.clips].sort(chronological)){
      const last=clipEnd(layer,clip),a=Math.max(start,clip.start),b=Math.min(end,last);
      if(b-a<.000001){next.push(clip);continue;}
      const rate=(layer.rate||1)*(clip.rate||1);
      if(a>clip.start+.000001)next.push({...clip,id:uid(),out:clip.in+(a-clip.start)*rate});
      const middle={...clip,id:uid(),selectionId,start:a,in:clip.in+(a-clip.start)*rate,out:clip.in+(b-clip.start)*rate};
      next.push(middle);selected.push(middle.id);
      if(b<last-.000001)next.push({...clip,id:uid(),start:b,in:clip.in+(b-clip.start)*rate});
    }
    if(!selected.length)return selected;
    if(next.length>300)throw Error('La capa admite hasta 300 recortes. Quitá alguno antes de crear otra selección.');
    layer.clips=next;
    const seen=new Set();
    for(const group of selectionGroups(layer)){
      if(seen.has(group.id)){const id=uid();for(const clip of group.clips)clip.selectionId=id;}
      seen.add(group.id);
    }
    return selected;
  }
  function extendLayerPattern(layer,end,source={},bpm=120){
    const last=layer.clips.reduce((best,clip)=>!best||clipEnd(layer,clip)>clipEnd(layer,best)?clip:best,null);
    if(!last)return [];let at=clipEnd(layer,last);if(end<=at+.005)return [];
    const rate=(layer.rate||1)*(last.rate||1),beats=(source.beats||[]).filter(t=>t>=last.in&&t<=last.out),period=60/(bpm||120);
    let b=last.out,a=Math.max(last.in,b-4*period*rate);
    if(beats.length>=5){a=beats[beats.length-5];b=Math.min(last.out,beats[beats.length-1]);}
    if(b-a<.02){a=last.in;b=last.out;}if(layer.repeatPattern?.out>layer.repeatPattern?.in){a=layer.repeatPattern.in;b=layer.repeatPattern.out;}else layer.repeatPattern={in:a,out:b};const span=(b-a)/rate;
    if(span<.005||layer.clips.length+Math.ceil((end-at)/span)>300)throw Error('Elegí un patrón más largo para extender esta capa.');
    let offset=last.out>=a&&last.out<b-.005?last.out-a:0;const added=[];while(at<end-.005){const length=Math.min(end-at,(b-a-offset)/rate),copy={...last,id:uid(),start:at,in:a+offset,out:a+offset+length*rate};delete copy.selectionId;layer.clips.push(copy);added.push(copy.id);at+=length;offset=0;}return added;
  }
  function fitLayerEnd(layer,end,source,bpm){
    layer.clips=layer.clips.filter(clip=>clip.start<end-.005).map(clip=>({...clip,out:Math.min(clip.out,clip.in+(end-clip.start)*(layer.rate||1)*(clip.rate||1))}));
    extendLayerPattern(layer,end,source,bpm);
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
  function replaceVocalClip(layer,{start,end},{sourceId,in:sourceStart,out:sourceEnd}){
    if(layer.kind!=='voice')throw Error('Elegí una capa de voz separada.');
    if(end-start<.05)throw Error('Marcá una frase entre I y F.');
    const rate=(sourceEnd-sourceStart)/((end-start)*(layer.rate||1));
    if(!Number.isFinite(rate)||rate<.25||rate>3)throw Error('Elegí una frase de una duración más cercana a la franja I–F.');
    const edited={...layer,clips:[...layer.clips]};
    const removed=new Set(cutLayer(edited,start,end));
    if(!removed.size)throw Error('La franja marcada no contiene voz.');
    const clip={id:uid(),selectionId:uid(),start,in:sourceStart,out:sourceEnd,sourceId,rate,volume:1,muted:false};
    edited.clips=edited.clips.filter(item=>!removed.has(item.id));
    edited.clips.push(clip);
    edited.clips.sort(chronological);
    return {clips:edited.clips,clip};
  }
  function projectSourceIds(project){
    const layers=[...project.layers,...(project.restorePoint?.layers||[])];
    const used=new Set([project.originalSource,project.cleanSource].filter(Boolean));
    for(const layer of layers){
      used.add(layer.sourceId);
      for(const clip of layer.clips)if(clip.sourceId)used.add(clip.sourceId);
    }
    return used;
  }
  async function packProject(project,assets){
    const saved=clone(project),used=projectSourceIds(saved);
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
    const {track,genres={}}=options,assets=new Map(),history=[],ranges=new Map(),selections=new Map(),laneMarkers=new Map(),comparisons=new Map();
    let project,loaded,closed=false,dirty=false,busy=false,activeLayerId,selected=new Set(),generation=0,savedId=null,revision=track.request?.editRevision||0;
    let comparePlayer,compareId=null,soloLayerId=null;
    const trialGroup=options.trialGroup||track.request?.trialGroup||track.id;
    let trialIndex=track.request?.trialIndex||1;
    if(options.loadProduction)try{loaded=await options.loadProduction();}catch(error){options.notify?.(error.message);}
    async function addSource(blob,name,knownId){
      const id=knownId||uid(),buffer=await U.decode(blob);assets.set(id,{blob,buffer});
      project.sources[id]={file:'sources/'+id+'.'+extension(blob),name,duration:buffer.duration};return id;
    }
    function layerFor(sourceId,name,kind,origin){return {id:uid(),sourceId,name,kind,origin,volume:1,rate:1,muted:false,clips:[{id:uid(),start:0,in:0,out:project.sources[sourceId].duration,rate:1,volume:1,muted:false}]};}
    if(loaded){
      project=loaded.project;
      for(const [id,asset] of loaded.assets){asset.buffer=await U.decode(asset.blob);assets.set(id,asset);}
      project.name=track.name||project.name;savedId=track.id;trialIndex=project.trialIndex||trialIndex;
    }else{
      project={format:'SALMOS_MUSIC_PRODUCTION',version:1,name:track.name||'Mi canción',style:track.request?.galleryStyle||options.style||'rock',lyrics:options.lyrics??track.request?.lyrics??track.lyrics??'',trialGroup,trialIndex,speed:options.reel?.rate||track.playbackRate||1,volume:options.reel?.volume??1,duration:1,sources:{},layers:[]};
      const voiceInput=options.cleanInput,sourceName=voiceInput?(voiceInput.unprocessed?'Voz original':'Voz limpia'):'Mezcla de la canción';
      const sourceId=await addSource(voiceInput?.blob||options.blob,sourceName);
      project.duration=project.sources[sourceId].duration;project.baseDuration=project.duration;project.bpm=options.cleanInput?.bpm||track.request?.bpm||null;
      project.layers=[layerFor(sourceId,sourceName,voiceInput?'voice':'mix',voiceInput?(voiceInput.unprocessed?'raw-recording':'clean-recording'):'legacy-mix')];
      if(voiceInput&&!voiceInput.unprocessed)project.cleanSource=sourceId;
      project.originalSource=await addSource(options.originalBlob||options.blob,'Audio original');
      if(!options.cleanInput&&!track.uploadKind&&!track.request?.voiceOnly)savedId=track.id;
      if(options.cleanInput){trialIndex=options.nextTrialIndex||1;project.trialIndex=trialIndex;project.name=trialName(project.name,trialIndex);}
    }
    project.trialGroup=trialGroup;project.trialIndex=trialIndex;
    project.originalLyrics=project.originalLyrics||track.request?.originalLyrics||track.originalLyrics||project.lyrics||'';
    project.lyrics||=project.originalLyrics;
    project.recognizedLyrics??=track.request?.recognizedLyrics??track.lyricsCheck?.heard??'';
    let copiedPhrase=null;
    const sourceSpeed=loaded?project.speed:1;
    if(loaded&&options.reel){project.speed=clamp(project.speed*(options.reel.rate||1),.25,3);project.volume=clamp(project.volume*(options.reel.volume??1),0,2);}
    project.proposalReady=Boolean(project.proposalReady||project.layers.some(layer=>layer.kind==='instrument'));
    if(!project.restorePoint?.layers?.length){
      project.restorePoint=loaded
        ?{layers:project.layers.map(sourceLayer),speed:options.reel?project.speed:1,volume:options.reel?project.volume:1}
        :snapshotProposal();
    }
    // This is the reel's existing output trim. Layer selections never overwrite it.
    const range={start:0,end:project.duration};
    if(options.trim){range.start=clamp((options.trim.start||0)*sourceSpeed,0,project.duration-.02);range.end=options.trim.end>0?clamp(options.trim.end*sourceSpeed,range.start+.02,project.duration):project.duration;}
    activeLayerId=project.layers[0]?.id;
    const ui=U.modal('Producción musical','audio-production'),{dialog,head,body,footer}=ui;
    head.append(node('span','audio-stage-badge','Etapa 2 de 2'));
    const nameField=node('label','audio-name-field'),nameInput=node('input');nameInput.value=project.name;nameInput.maxLength=100;nameField.append(node('span','','Nombre de la prueba'),nameInput);
    const badge=node('span','audio-trial-badge','Prueba '+trialIndex),back=button('Marketing y reels',()=>void leave(true)),close=button('×',()=>void leave(false));close.setAttribute('aria-label','Cerrar producción');head.append(nameField,badge,back,close);
    const total=node('output','audio-final-duration');let transport;
    const originalLayer=assets.has(project.originalSource)?layerFor(project.originalSource,'Audio original','voice','original'):null;
    const player=new U.Player(mode=>mode==='original'
      ?{duration:project.sources[originalLayer.sourceId].duration,speed:1,volume:1,layers:[originalLayer]}
      :{...project,soloLayerId},assets,(seconds,playing)=>{
      transport?.sync(seconds,playing);syncPlaybackButtons();dialog.style.setProperty('--audio-head',seconds/project.duration*100+'%');
      if(options.reel)options.reel.draw(reelCanvas,options.reel.position(Math.max(0,seconds-range.start)/project.speed));
    },message=>ui.message(message));
    transport=U.transport(player,()=>project,{range,showRange:false});
    const globals=node('div','audio-global-controls'),globalSpeed=stepper('Velocidad general',project.speed,{min:.25,max:3,step:.05,unit:'×',onChange:n=>{remember();player.stop();project.speed=n;changed(false);}}),globalVolume=stepper('Volumen general',project.volume,{min:0,max:2,step:.05,percent:true,unit:' %',onChange:n=>{remember();project.volume=n;changed(false);}});
    const listenOriginal=button('Escuchar original',()=>{
      if(player.playing&&player.mode==='original'){player.stop();return;}
      if(!originalLayer)return ui.message('No se encontró el audio original de esta prueba.');
      void player.playFromCursor({mode:'original',to:project.sources[originalLayer.sourceId].duration});
    });
    player.beforePlay=stopComparison;
    const cleanupButton=button('Volver a limpieza',async()=>{
      if(busy)return;if(dirty&&!confirm('¿Volver a limpieza y descartar los cambios de producción sin guardar?'))return;
      const clean=project.cleanSource?{blob:assets.get(project.cleanSource).blob}:undefined;closeSaved();
      await window.SalmosSongEditor.openCleanup({...options,cleanInput:clean});
    });
    const newProposal=button('Propuesta nueva',()=>void requestNewProposal());
    cleanupButton.hidden=!(options.hasUploadedSource??Boolean(track.uploadKind||track.request?.uploadRootId||options.cleanInput));
    transport.controls.insertBefore(listenOriginal,transport.clock);transport.fragment.hidden=!options.reel;
    globals.append(globalSpeed,globalVolume,total,cleanupButton,newProposal);body.append(transport.element,globals);
    let reelTrimWave,reelTrimHandles,reelTrimI,reelTrimF,trimLabel;
    if(options.reel){
      const trimBox=node('section','production-reel-trim'),waveBox=node('div','production-reel-wave'),trimFields=node('div','production-layer-range');trimLabel=node('output');reelTrimWave=node('canvas');waveBox.append(reelTrimWave);
      const syncTrim=()=>{player.stop();reelTrimHandles?.sync();reelTrimI?.setValue(range.start/sourceSpeed);reelTrimF?.setValue(range.end/sourceSpeed);updateTrimReadout();transport.sync();};
      reelTrimI=stepper('I · Recorte del reel (s)',range.start/sourceSpeed,{min:0,max:600,step:.1,onChange:n=>{range.start=clamp(n*sourceSpeed,0,range.end-.02);syncTrim();}});
      reelTrimF=stepper('F · Recorte del reel (s)',range.end/sourceSpeed,{min:.02,max:600,step:.1,onChange:n=>{range.end=clamp(n*sourceSpeed,range.start+.02,project.duration);syncTrim();}});
      reelTrimHandles=U.rangeHandles(waveBox,{range,getDuration:()=>project.duration,onChange:syncTrim});
      U.wavePlayhead(waveBox,player,stopComparison);
      trimFields.append(reelTrimI,reelTrimF);trimBox.append(trimLabel,waveBox,trimFields);body.append(trimBox);updateTrimReadout();
    }
    function updateTrimReadout(){if(!trimLabel)return;trimLabel.value='Reel '+U.time(options.reel.duration)+' · Recorte '+U.time((range.end-range.start)/project.speed)+' · I '+U.time(range.start/sourceSpeed)+' · F '+U.time(range.end/sourceSpeed);}

    const compareBox=node('section','production-comparisons'),compareButtons=node('div'),compareClock=node('output');compareBox.hidden=true;compareBox.append(node('strong','','Pruebas para comparar'),compareButtons,compareClock);body.append(compareBox);
    const commands=node('section','production-create-controls'),styleField=node('label'),styleSelect=node('select');styleField.append(node('span','','Género de la propuesta'),styleSelect);
    for(const [id,[label]]of Object.entries(genres))styleSelect.add(new Option(label,id));styleSelect.value=genres[project.style]?project.style:'rock';project.style=styleSelect.value;
    const description=node('p','genre-description',U.genreDescription(project.style)),generate=button('Generar acompañamiento',()=>void propose('auto'),'primary'),separate=button('Preparar capas de esta canción',()=>void propose('split'));
    const backingStyles=new Set(['rock','urban','ballad','gospel','worship','reggae']);
    const upload=node('label','production-upload','Subir base rítmica'),file=node('input');file.type='file';file.accept='audio/*';upload.append(file);
    const creation=node('div','production-create-row');creation.append(styleField,generate,separate,upload);
    const refrainControls=node('div','production-refrain-controls'),refrainLabel=node('label'),refrainInput=node('input');
    const markedRefrain=(project.lyrics||'').match(/^\s*\[(?:estribillo|coro|chorus)\]\s*\n([^\n\[]+)/im)?.[1]?.trim();
    refrainInput.value=project.refrain||markedRefrain||'';refrainInput.maxLength=160;
    refrainInput.placeholder='Detectar en la voz';refrainLabel.append(node('span','','Frase del estribillo'),refrainInput);
    refrainInput.oninput=()=>{project.refrain=refrainInput.value.trim();dirty=true;};
    const markRefrain=button('Marcar en el cursor',()=>{
      remember();project.refrainStart=clamp(player.head,0,(project.baseDuration||project.duration)-.02);dirty=true;syncTools();
    }),clearRefrain=button('Detectar automáticamente',()=>{remember();delete project.refrainStart;dirty=true;syncTools();});
    const refrainTime=node('output');refrainControls.append(refrainLabel,markRefrain,refrainTime,clearRefrain);
    commands.append(creation,description,refrainControls);body.append(commands);
    let readinessNotice='';
    const launcher=node('a','button production-launcher','Descargar iniciador');launcher.href=options.launcher||'INICIAR_SALMOS.bat?v=28.29';launcher.download='INICIAR_SALMOS.bat';creation.append(launcher);
    styleSelect.onchange=()=>{remember();project.style=styleSelect.value;description.textContent=U.genreDescription(project.style);changed(false);};
    const center=node('div','production-center'),timeline=node('section','production-timeline'),ruler=node('div','production-ruler'),tracks=node('div','production-tracks'),reel=node('aside','production-reel-preview'),reelCanvas=node('canvas');
    const folded=new Set(),foldAll=iconButton('sort-up','Comprimir capas',()=>{
      const ids=project.layers.map(layer=>layer.id),expand=ids.every(id=>folded.has(id));
      ids.forEach(id=>expand?folded.delete(id):folded.add(id));draw();
    },'production-all-fold');
    const restoreAll=iconButton('rotate','Restaurar propuesta completa',restoreProposal);
    const timelineHead=node('div','production-timeline-heading'),timelineActions=node('div','production-timeline-actions'),refrainMarkers=node('div','production-refrain-markers');
    timelineActions.append(foldAll,restoreAll);timelineHead.append(node('h3','','Capas de audio'),timelineActions);
    reel.append(node('h3','','Vista previa del reel'),reelCanvas);reel.hidden=!options.reel;timeline.append(timelineHead,refrainMarkers,ruler,tracks);center.append(reel,timeline);body.append(center);

    // One active editor is mounted directly under its lane. Each lane owns its I/F.
    const detail=node('section','production-active-editor'),rangeFields=node('div','production-layer-range');
    const rangeI=stepper('I · Inicio (s)',0,{min:0,max:600,step:.1,onChange:n=>{const r=layerRange();r.start=clamp(n,0,r.end-.02);clearSelection();drawSelection();}});
    const rangeF=stepper('F · Fin (s)',project.duration,{min:.02,max:600,step:.1,onChange:n=>{const r=layerRange();r.end=clamp(n,r.start+.02,project.duration);clearSelection();commitLayerEnd();drawSelection();}});
    const createSelection=button('Crear selección',()=>{
      const layer=active(),r=layerRange();if(!layer)return;
      const copy={...layer,clips:layer.clips.map(clip=>({...clip}))};
      try{
        const ids=cutLayer(copy,r.start,r.end);
        if(!ids.length)return ui.message('No hay audio entre I y F en esta capa.');
        remember();player.stop();layer.clips=copy.clips;setSelection(ids);updateSelectedRange();changed();
      }catch(error){ui.message(error.message);}
    });
    const playSelection=button('Escuchar selección',()=>{const layer=active(),r=layerRange();if(player.playing&&player.mode==='selection'&&player.layerId===layer.id)player.stop();else if(layer)void player.playFromCursor({start:r.start,to:r.end,layerId:layer.id,mode:'selection'});});
    const rangeStatus=node('output','production-selection-status'),rangeCommands=node('div','production-range-commands');
    rangeFields.append(rangeI,rangeF,createSelection,playSelection,rangeStatus);
    const clipVolume=stepper('Volumen de selección',1,{min:0,max:2,step:.05,percent:true,unit:' %',onChange:n=>editSelected(clip=>clip.volume=n)}),clipSpeed=stepper('Velocidad de selección',1,{min:.25,max:3,step:.1,unit:'×',onChange:n=>editSelected(clip=>clip.rate=n,true)});

    const muteRange=button('Silenciar selección',()=>{
      const mute=!selectedClips().every(clip=>clip.muted);
      editSelected(clip=>{clip.muted=mute;});
    }),removeRange=button('Quitar selección',()=>{
      const layer=active();if(!layer||!selected.size)return;remember();player.stop();layer.clips=layer.clips.filter(clip=>!selected.has(clip.id));clearSelection();changed();
    });
    const repeatRange=button('Repetir selección',repeatSelection);
    const savedRanges=node('div','production-saved-ranges'),rangeList=node('div','production-saved-range-list');
    rangeList.setAttribute('role','group');rangeList.setAttribute('aria-label','Selecciones de esta capa');
    savedRanges.append(node('strong','','Selecciones'),rangeList);
    rangeCommands.append(clipVolume,clipSpeed,muteRange,repeatRange,removeRange);
    const layerActions=node('div','production-layer-actions'),muteLayer=button('Silenciar capa completa',()=>{const layer=active();if(!layer)return;remember();player.stop();layer.muted=!layer.muted;changed();}),duplicateLayer=button('Duplicar capa',()=>{
      const layer=active();if(!layer)return;remember();const copy=clone(layer);
      copy.restoreFrom=layer.restoreFrom||layer.id;copy.id=uid();copy.name+=' · copia';copy.clips.forEach(clip=>clip.id=uid());
      project.layers.push(copy);ranges.set(copy.id,{...layerRange(layer.id)});activate(copy.id);changed();
    }),restoreLayer=iconButton('rotate','Restaurar capa',restoreActiveLayer),
    removeLayer=iconButton('trash-can','Eliminar capa',()=>{
      if(project.layers.length===1)return ui.message('Tiene que quedar al menos una capa.');remember();player.stop();const id=activeLayerId;project.layers=project.layers.filter(layer=>layer.id!==id);ranges.delete(id);selections.delete(id);activate(project.layers[0].id);changed();
    },'production-layer-delete');
    layerActions.append(node('span','','Capa completa'),muteLayer,duplicateLayer,restoreLayer,removeLayer);
    const vocalTools=node('div','production-vocal-tools');
    const phraseFile=node('input');
    phraseFile.type='file';phraseFile.accept='audio/*,.mp3,.m4a,.wav,.flac,.ogg,.webm';phraseFile.hidden=true;
    const uploadPhrase=button('Subir frase cantada',()=>phraseFile.click());
    uploadPhrase.title='Reemplazar la voz entre I y F con esta frase';
    const copyPhrase=button('Copiar frase I–F',()=>{
      const layer=active(),{start,end}=layerRange();
      const clip=layer.clips.find(item=>!item.muted&&start>=item.start-.001&&end<=clipEnd(layer,item)+.001);
      if(!clip)return ui.message('Para copiar una frase, marcá I y F dentro de un mismo fragmento de voz.');
      const rate=(layer.rate||1)*(clip.rate||1);
      copiedPhrase={sourceId:clip.sourceId||layer.sourceId,
        in:Math.max(clip.in,clip.in+(start-clip.start)*rate),
        out:Math.min(clip.out,clip.in+(end-clip.start)*rate)};
      syncTools();
      ui.message('Frase copiada. Marcá el pasaje a corregir y tocá Pegar sobre I–F.');
    });
    const pastePhrase=button('Pegar sobre I–F',()=>{
      try{applyVocalRepair(active(),{...layerRange()},copiedPhrase);}
      catch(error){ui.message(error.message);}
    });
    vocalTools.append(node('strong','','Corregir frase'),copyPhrase,pastePhrase,uploadPhrase,phraseFile);
    detail.append(rangeFields,savedRanges,rangeCommands,vocalTools,layerActions);
    function applyVocalRepair(layer,target,phrase){
      const replacement=replaceVocalClip(layer,target,phrase);
      const clipCount=project.layers.reduce((sum,item)=>sum+(item===layer?replacement.clips.length:item.clips.length),0);
      if(clipCount>300)throw Error('La producción admite hasta 300 franjas.');
      if(projectSourceIds({...project,layers:project.layers.map(item=>item===layer?{...item,clips:replacement.clips}:item)}).size>32)
        throw Error('La producción admite hasta 32 fuentes de audio.');
      remember();player.stop();stopComparison();
      if(savedId&&!project.vocalRepaired){
        savedId=null;revision=0;discard.hidden=true;
        project.trialIndex=Math.max(project.trialIndex+1,options.nextTrialIndex||1);
        project.name=trialName(project.name,project.trialIndex);
        nameInput.value=project.name;
      }
      layer.clips=replacement.clips;
      project.vocalRepaired=true;project.recognizedLyrics='';
      setSelection([replacement.clip.id]);
      changed();renderHeard();
      player.setHead(target.start);
      ui.message('Frase reemplazada entre '+U.time(target.start)+' y '+U.time(target.end)+'. Escuchá la mezcla o usá Deshacer.');
    }
    phraseFile.onchange=async()=>{
      const file=phraseFile.files[0];phraseFile.value='';
      if(!file||busy)return;
      if(file.size>30*1024*1024)return ui.message('Elegí una frase cantada de hasta 30 MB.');
      const layer=active(),target={...layerRange()};
      let id;busy=true;player.stop();syncTools();
      try{
        const buffer=await U.decode(file);
        if(closed)return;
        const wav=options.tools.waveBlob(buffer);
        id=uid();
        assets.set(id,{buffer,blob:wav});
        project.sources[id]={file:'sources/'+id+'.wav',name:file.name,duration:buffer.duration};
        applyVocalRepair(layer,target,{sourceId:id,in:0,out:buffer.duration});
      }catch(error){
        if(id){delete project.sources[id];assets.delete(id);}
        if(!closed)ui.message(error.message);
      }finally{busy=false;if(!closed)syncTools();}
    };
    const attached=node('details','production-attached-lyrics');
    const lyricsGrid=node('div','production-lyrics-grid');
    const originalPanel=node('label'),attachedText=node('textarea');
    attachedText.rows=6;attachedText.maxLength=3000;attachedText.value=project.originalLyrics;
    attachedText.readOnly=Boolean(project.originalLyrics);
    attachedText.placeholder='Pegá la letra que querías cantar. Se guarda con la prueba.';
    attachedText.oninput=()=>{project.originalLyrics=attachedText.value;project.lyrics=attachedText.value;dirty=true;};
    originalPanel.append(node('strong','','Letra original'),attachedText);
    const heardPanel=node('section'),heardText=node('pre','production-heard-lyrics');
    const extractText=button('Extraer letra de la voz',async()=>{
      if(busy)return;
      const voices=project.layers.filter(layer=>layer.kind==='voice');
      if(!voices.length)return ui.message('Primero prepará las capas para separar la voz.');
      busy=true;player.stop();syncTools();
      ui.message('Escuchando la capa de voz para reconocer la letra…');
      try{
        const hasEdits=voices.length!==1||voices[0].clips.some(clip=>clip.sourceId)||voices[0].clips.length!==1;
        const blob=hasEdits
          ?await options.onRenderProduction(await packProject({...project,layers:voices,restorePoint:null,speed:1},assets))
          :assets.get(voices[0].sourceId).blob;
        const result=await options.onExtractLyrics(blob);
        if(closed)return;
        project.recognizedLyrics=result;dirty=true;renderHeard();
        ui.message('Letra reconocida. Se guardará junto a la original.');
      }catch(error){if(!closed)ui.message(error.message);}
      finally{busy=false;if(!closed)syncTools();}
    });
    extractText.hidden=!options.onExtractLyrics;
    function renderHeard(){
      attachedText.value=project.originalLyrics||'';
      heardText.textContent=project.recognizedLyrics||'Podés extraer la letra de la capa de voz.';
    }
    heardPanel.append(node('strong','','Letra reconocida'),heardText,extractText);
    lyricsGrid.append(originalPanel,heardPanel);
    attached.append(node('summary','','Letra de esta producción'),lyricsGrid);
    renderHeard();center.before(attached);
    const follows=node('section','production-follow'),instrument=node('select'),reference=node('select');instrument.setAttribute('aria-label','Instrumento para agregar');reference.setAttribute('aria-label','Capa cuyo ritmo se usará');
    for(const [id,name]of [['kick','Bombo'],['snare','Redoblante'],['hat','Hi-hat'],['acoustic','Guitarra acústica'],['electric','Guitarra eléctrica'],['bass','Bajo']])instrument.add(new Option(name,id));
    const follow=button('Agregar siguiendo esta capa',()=>void addFollowing());follows.append(node('strong','','Agregar un instrumento al ritmo de otra capa'),instrument,reference,follow);body.append(follows);
    const undo=button('Deshacer',()=>{const previous=history.pop();if(!previous)return;player.stop();project=previous;renderHeard();nameInput.value=project.name;styleSelect.value=project.style;refrainInput.value=project.refrain||markedRefrain||'';ranges.clear();selections.clear();activate(project.layers[0]?.id);changed();});
    const cancel=button('Cancelar producción',()=>void leave(false),'subtle'),save=button('Guardar prueba',()=>void saveTrial(true),'primary'),download=button('Descargar',()=>void downloadMix()),apply=button('Usar en el reel',()=>void useInReel(),'primary'),discard=button('Descartar esta prueba',()=>void deleteTrial(),'subtle');apply.hidden=!options.onApply;discard.hidden=!savedId;
    const actions=node('div','production-footer-actions');actions.append(undo,download,save,apply);footer.append(cancel,discard,actions);
    nameInput.oninput=()=>{project.name=nameInput.value.trim()||'Mi canción';dirty=true;};

    function trialName(name,index){return name.replace(/ · Prueba \d+$/,'')+' · Prueba '+index;}
    function active(){return project.layers.find(layer=>layer.id===activeLayerId);}
    function layerRange(id=activeLayerId){if(!ranges.has(id)){const layer=project.layers.find(l=>l.id===id),clips=layer?.clips||[];ranges.set(id,{start:clips.length?Math.min(...clips.map(c=>c.start)):0,end:clips.length?Math.max(...clips.map(c=>clipEnd(layer,c))):project.duration});}return ranges.get(id);}
    function activate(id){activeLayerId=id;if(!selections.has(id))selections.set(id,new Set());selected=selections.get(id);}
    function setSelection(ids){selected=new Set(ids);selections.set(activeLayerId,selected);}
    function clearSelection(){selected.clear();}
    function selectedClips(){return active()?.clips.filter(clip=>selected.has(clip.id)).sort(chronological)||[];}
    function remember(){history.push(clone(project));if(history.length>20)history.shift();}
    function sourceLayer(layer){
      const original=layerFor(layer.sourceId,layer.name,layer.kind,layer.origin);
      const restored={...layer,volume:original.volume,rate:original.rate,muted:false,clips:original.clips};
      delete restored.repeatPattern;
      return restored;
    }
    function snapshotProposal(){
      return {layers:clone(project.layers),speed:project.speed,volume:project.volume};
    }
    function restoreActiveLayer(){
      const layer=active();if(!layer||busy)return;
      const baseline=project.restorePoint.layers.find(entry=>entry.id===(layer.restoreFrom||layer.id));
      const restored=baseline?{...clone(baseline),id:layer.id,name:layer.name}:sourceLayer(layer);
      if(layer.restoreFrom){
        restored.restoreFrom=layer.restoreFrom;
        restored.clips.forEach(clip=>clip.id=uid());
      }
      remember();player.stop();stopComparison();
      project.layers[project.layers.indexOf(layer)]=restored;
      ranges.delete(layer.id);clearSelection();changed();
      ui.message('Capa restaurada. Podés usar Deshacer.');
    }
    function restoreProposal(){
      if(busy)return;
      remember();player.stop();stopComparison();soloLayerId=null;
      const {layers,speed,volume}=project.restorePoint;
      Object.assign(project,{layers:clone(layers),speed,volume});
      ranges.clear();selections.clear();folded.clear();
      activate(project.layers.some(layer=>layer.id===activeLayerId)?activeLayerId:project.layers[0].id);
      changed();player.setHead(Math.min(project.duration,player.head));
      ui.message('Propuesta restaurada. Podés usar Deshacer.');
    }
    function updateSelectedRange(){const values=selectedClips();if(values.length)Object.assign(layerRange(),clipBounds(active(),values));}
    function selectClips(clips){
      setSelection(clips.map(clip=>clip.id));updateSelectedRange();drawSelection();
    }
    function repeatSelection(){
      const layer=active(),clips=selectedClips();if(!clips.length)return;
      const {start,end}=clipBounds(layer,clips),span=end-start;
      if(layer.clips.length+clips.length>300||
        Math.max(end,...layer.clips.map(clip=>clipEnd(layer,clip)))+span>600)
        return ui.message('La repetición supera el límite de la capa.');
      remember();player.stop();
      const originalId=clips[0].selectionId||uid(),repeatId=uid();
      for(const clip of clips)clip.selectionId=originalId;
      for(const clip of layer.clips)if(!selected.has(clip.id)&&clip.start>=end-.000001)clip.start+=span;
      const copies=clips.map(clip=>({...clip,id:uid(),selectionId:repeatId,start:clip.start+span}));
      layer.clips.push(...copies);layer.clips.sort(chronological);
      setSelection(copies.map(clip=>clip.id));updateSelectedRange();changed();
    }
    function editSelected(edit,ripple=false){
      if(!selectedClips().length)return ui.message('Marcá I–F y tocá Crear selección, o tocá un recorte existente.');
      const layer=active();
      if(ripple){
        let shift=0;
        const clips=[...layer.clips].sort(chronological).map(clip=>{
          const next={...clip,start:clip.start+shift};
          if(selected.has(clip.id)){edit(next);shift+=clipEnd(layer,next)-next.start-(clipEnd(layer,clip)-clip.start);}
          return next;
        });
        if(clips.some(clip=>clipEnd(layer,clip)>600))return ui.message('La producción puede durar hasta diez minutos.');
        remember();player.stop();layer.clips=clips;
      }else{remember();player.stop();for(const clip of selectedClips())edit(clip);}
      updateSelectedRange();changed();
    }
    function recompute(){
      const end=Math.max(project.baseDuration||0,...project.layers.flatMap(layer=>layer.clips.map(clip=>clipEnd(layer,clip))));if(end>600)throw Error('La producción puede durar hasta diez minutos.');
      const wasFull=range.start===0&&Math.abs(range.end-project.duration)<.05;project.duration=Math.max(.05,end);
      range.start=clamp(range.start,0,project.duration-.02);range.end=wasFull?project.duration:clamp(range.end,range.start+.02,project.duration);
      for(const r of ranges.values()){r.start=clamp(r.start,0,project.duration-.02);r.end=clamp(r.end,r.start+.02,project.duration);}
    }
    function changed(redraw=true){
      try{recompute();dirty=true;total.value='Duración final · '+U.time(project.duration/project.speed);globalSpeed.setValue(project.speed);globalVolume.setValue(project.volume);updateTrimReadout();if(redraw)draw();else syncTools();transport.sync();}catch(error){ui.message(error.message);}
    }
    function drawSelection(){
      for(const row of tracks.children){const id=row.dataset.layerId,r=layerRange(id),chosen=id===activeLayerId;row.classList.toggle('active',chosen);
        for(const clip of row.querySelectorAll('[data-clip-id]'))clip.classList.toggle('selected',chosen&&selected.has(clip.dataset.clipId));
        const selection=row.querySelector('.production-selection');selection.hidden=!chosen;selection.style.left=r.start/project.duration*100+'%';selection.style.width=(r.end-r.start)/project.duration*100+'%';laneMarkers.get(id)?.sync();
        if(chosen){if(detail.parentNode!==row)row.append(detail);detail.hidden=folded.has(id);}
      }
      syncTools();
    }
    function syncTools(){
      const layer=active();if(layer){const r=layerRange(),values=selectedClips();detail.setAttribute('aria-label','Editar la capa '+layer.name);rangeI.setValue(r.start);rangeF.setValue(r.end);rangeCommands.hidden=!values.length;
        vocalTools.hidden=layer.kind!=='voice';
        muteLayer.textContent=layer.muted?'Activar capa completa':'Silenciar capa completa';
        if(values.length){const first=values[0];clipSpeed.setValue(first.rate||1);clipVolume.setValue(first.volume??1);muteRange.textContent=values.every(clip=>clip.muted)?'Activar selección':'Silenciar selección';}
        rangeStatus.textContent='I '+U.time(r.start)+' · F '+U.time(r.end)+' · Duración '+U.time((r.end-r.start)/project.speed);
      }
      const ready=options.productionReadiness?.();undo.disabled=!history.length;save.disabled=busy;apply.disabled=busy;download.disabled=busy;newProposal.disabled=busy;
      generate.disabled=busy||!canAccompany(ready);separate.disabled=busy||!ready?.separate;follow.disabled=busy||!reference.options.length||!ready?.separate;extractText.disabled=busy;
      commands.hidden=project.proposalReady;newProposal.hidden=!project.proposalReady;launcher.hidden=!ready?.download;
      refrainControls.hidden=project.style!=='rock'||!project.layers.some(layer=>layer.kind==='voice');
      const marked=Number.isFinite(project.refrainStart);
      refrainTime.textContent=marked?'Entrada · '+U.time(project.refrainStart):'';
      clearRefrain.hidden=!marked;refrainInput.disabled=markRefrain.disabled=clearRefrain.disabled=busy;
      for(const control of detail.querySelectorAll('button,input'))control.disabled=busy;
      pastePhrase.disabled=busy||!copiedPhrase;
      restoreAll.disabled=busy;
      if(layer)syncSavedRanges(layer);
      if(!project.proposalReady&&!busy&&(!ui.status.textContent||ui.status.textContent===readinessNotice)){
        readinessNotice=canAccompany(ready)?'':ready?.help||'Abrí el iniciador actualizado para generar una propuesta.';
        ui.message(readinessNotice);
      }
    }
    function syncSavedRanges(layer){
      const groups=selectionGroups(layer),index=groups.findIndex(group=>group.clips.some(clip=>selected.has(clip.id)));
      savedRanges.hidden=!groups.length;
      const savedKey=JSON.stringify(groups.map(group=>[group.id,...Object.values(clipBounds(layer,group.clips))]));
      if(rangeList.dataset.timeline!==savedKey){
        rangeList.dataset.timeline=savedKey;
        rangeList.replaceChildren(...groups.map((group,i)=>{
          const {start,end}=clipBounds(layer,group.clips);
          const item=button((i+1)+' · '+U.time(start)+'–'+U.time(end),()=>{
            if(busy)return;
            const currentGroup=selectionGroups(active()).find(entry=>entry.id===group.id);
            if(currentGroup){player.stop();selectClips(currentGroup.clips);}
          });
          item.disabled=busy;return item;
        }));
      }
      [...rangeList.children].forEach((item,i)=>item.setAttribute('aria-pressed',String(i===index)));
    }
    function canAccompany(ready){return Boolean(ready?.generate||ready?.separate&&backingStyles.has(project.style));}
    function draw(){
      const originNames={'ai-separated':'Capa separada con IA','sampled-backing':'Base liviana','uploaded':'Base rítmica subida','follows-layer':'Instrumento añadido','pop-rock-arrangement':'Arreglo pop rock'};
      const arrangement=project.arrangement,sections=arrangement?.sections||[];
      refrainMarkers.hidden=!sections.length;
      refrainMarkers.replaceChildren(...sections.map((section,index)=>{
        const marker=button('Estribillo '+(index+1)+' · '+U.time(section.start/project.speed),()=>{player.seek(section.start);transport.sync();});
        marker.title={lyrics:'Entrada ubicada por la letra',phrasing:'Entrada ubicada por el fraseo',marked:'Entrada marcada en la voz',estimated:'Entrada estimada por el pulso'}[arrangement.source]||'';
        return marker;
      }));
      ruler.replaceChildren(...[0,.25,.5,.75,1].map(n=>node('span','',U.time(project.duration*n))));tracks.replaceChildren();laneMarkers.clear();const priorReference=reference.value;reference.replaceChildren();
      for(const layer of project.layers){
        const row=node('article','production-track');row.dataset.layerId=layer.id;
        const title=node('div','production-track-title'),identity=node('div','production-layer-identity');
        const choose=button(layer.name,()=>{folded.delete(layer.id);activate(layer.id);draw();});
        choose.title=layer.name;
        const origin=node('small','',layer.kind==='voice'?'Voz independiente':originNames[layer.origin]||'Mezcla sin separar');
        identity.append(choose,origin);
        const audition=button('▶',()=>{
          if(player.playing&&player.layerId===layer.id)player.stop();
          else void player.playFromCursor({layerId:layer.id});
        });
        audition.dataset.playLayer=layer.id;audition.title='Escuchar sólo '+layer.name;audition.setAttribute('aria-label',audition.title);
        const solo=button('Solo',()=>{
          soloLayerId=soloLayerId===layer.id?null:layer.id;
          if(player.playing)void player.playFromCursor({to:player.until});
          syncPlaybackButtons();
        });
        solo.dataset.soloLayer=layer.id;solo.title='Silenciar las demás capas mientras escuchás '+layer.name;solo.setAttribute('aria-label',solo.title);
        const isFolded=folded.has(layer.id);
        const fold=iconButton('sort-up',(isFolded?'Descomprimir ':'Comprimir ')+layer.name,()=>{
          if(isFolded){folded.delete(layer.id);activate(layer.id);}else folded.add(layer.id);
          draw();
        },'layer-disclosure519');
        fold.setAttribute('aria-expanded',String(!isFolded));row.classList.toggle('folded519',isFolded);
        title.append(audition,identity,solo,fold);
        const lane=node('div','production-track-lane'),selection=node('div','production-selection');
        const r=layerRange(layer.id);
        function beginRange(event,box){
          if(event.button!==0)return;event.stopPropagation();activate(layer.id);player.stop();
          const rect=lane.getBoundingClientRect(),anchor=clamp((event.clientX-rect.left)/rect.width*project.duration,0,project.duration),startX=event.clientX;let moved=false;
          box.setPointerCapture(event.pointerId);drawSelection();
          box.onpointermove=e=>{if(Math.abs(e.clientX-startX)<4&&!moved)return;moved=true;clearSelection();const at=clamp((e.clientX-rect.left)/rect.width*project.duration,0,project.duration);r.start=Math.min(anchor,at);r.end=Math.min(project.duration,Math.max(r.start+.02,Math.max(anchor,at)));drawSelection();};
          box.onpointerup=box.onpointercancel=()=>{box.onpointermove=null;box.dataset.ranged=moved?'true':'';if(moved)commitLayerEnd();drawSelection();};
        }

        lane.onpointerdown=e=>{if(e.target===lane)beginRange(e,lane);};
        for(const clip of layer.clips){
          const end=clipEnd(layer,clip),box=node('button','production-clip'+(clip.muted||layer.muted?' muted':'')),wave=node('canvas'),label=node('span','production-clip-time',U.time(clip.start)+'–'+U.time(end));box.type='button';box.dataset.clipId=clip.id;box.style.left=clip.start/project.duration*100+'%';box.style.width=Math.max(.3,(end-clip.start)/project.duration*100)+'%';box.setAttribute('aria-label',layer.name+' · '+U.time(clip.start)+' a '+U.time(end));box.append(wave,label);
          box.onclick=()=>{if(box.dataset.ranged==='true'){box.dataset.ranged='';return;}activate(layer.id);
            const group=selectionGroups(layer).find(entry=>entry.id===clip.selectionId);
            selectClips(group?.clips||[clip]);
          };
          box.onpointerdown=e=>beginRange(e,box);lane.append(box);
          requestAnimationFrame(()=>{const asset=assets.get(clip.sourceId||layer.sourceId);if(wave.isConnected&&asset?.buffer)U.paintWave(wave,asset.buffer,{from:clip.in,to:clip.out,color:layer.kind==='voice'?'#f6bad7':'#e5c782'});});
        }
        lane.append(selection);U.wavePlayhead(lane,player,stopComparison);const handles=U.rangeHandles(lane,{range:r,getDuration:()=>project.duration,onChange:()=>{activate(layer.id);clearSelection();player.stop();drawSelection();},onCommit:key=>{if(key==='end'){activate(layer.id);commitLayerEnd();}}});laneMarkers.set(layer.id,handles);
        row.append(title,lane);tracks.append(row);if(layer.kind!=='voice')reference.add(new Option(layer.name,layer.id));
      }
      const collapsed=project.layers.every(layer=>folded.has(layer.id));
      labelAction(foldAll,collapsed?'Descomprimir capas':'Comprimir capas');foldAll.setAttribute('aria-expanded',String(!collapsed));
      if([...reference.options].some(o=>o.value===priorReference))reference.value=priorReference;
      separate.hidden=!project.layers.some(layer=>layer.kind==='mix');badge.textContent='Prueba '+project.trialIndex;total.value='Duración final · '+U.time(project.duration/project.speed);
      follows.hidden=!project.layers.some(layer=>layer.kind==='instrument');drawSelection();syncPlaybackButtons();paintReelTrim();
    }
    function commitLayerEnd(){
      const layer=active(),r=layerRange();if(!layer||layer.kind!=='instrument')return;
      const end=Math.max(0,...layer.clips.map(clip=>clipEnd(layer,clip)));if(r.end<=end+.005)return;
      try{remember();extendLayerPattern(layer,r.end,project.sources[layer.sourceId],project.bpm);changed();ui.message('Capa extendida hasta '+U.time(r.end)+' repitiendo su patrón.');}catch(error){ui.message(error.message);}
    }
    function syncPlaybackButtons(){
      listenOriginal.textContent=player.playing&&player.mode==='original'?'Pausar original':'Escuchar original';
      playSelection.textContent=player.playing&&player.mode==='selection'&&player.layerId===activeLayerId?'Ⅱ Pausar selección':'Escuchar selección';
      for(const b of body.querySelectorAll('[data-play-layer]')){const playing=player?.playing&&player.mode==='layer'&&player.layerId===b.dataset.playLayer;b.textContent=playing?'Ⅱ':'▶';}
      for(const b of body.querySelectorAll('[data-solo-layer]'))b.setAttribute('aria-pressed',String(b.dataset.soloLayer===soloLayerId));
    }
    function paintReelTrim(){
      if(!reelTrimWave)return;requestAnimationFrame(()=>{if(!reelTrimWave.isConnected)return;const W=Math.max(300,Math.round(reelTrimWave.clientWidth)),H=64;reelTrimWave.width=W;reelTrimWave.height=H;const c=reelTrimWave.getContext('2d');c.fillStyle='#281422';c.fillRect(0,0,W,H);
        for(let x=0;x<W;x++){const at=x/W*project.duration;let peak=0;for(const layer of project.layers){if(layer.muted)continue;for(const clip of layer.clips){if(clip.muted||at<clip.start||at>=clipEnd(layer,clip))continue;const asset=assets.get(clip.sourceId||layer.sourceId),data=asset?.buffer?.getChannelData(0);if(!data)continue;const position=(clip.in+(at-clip.start)*(layer.rate||1)*(clip.rate||1))*asset.buffer.sampleRate;for(let j=0;j<32;j++)peak=Math.max(peak,Math.abs(data[Math.min(data.length-1,Math.floor(position+j))]||0)*(clip.volume??1)*(layer.volume??1));}}c.fillStyle=at>=range.start&&at<=range.end?'#f5b3d2':'#87536e';const h=Math.min(H*.47,Math.sqrt(peak)*H*.47);c.fillRect(x,H/2-h,1,Math.max(1,h*2));}reelTrimHandles.sync();});
    }
    function stopComparison(){comparePlayer?.stop();compareId=null;for(const b of compareButtons.children)b.setAttribute('aria-pressed','false');}
    function keepComparison(record){
      comparisons.set(record.id,{project:clone(project),assets:new Map(assets)});drawComparisons();
    }
    function drawComparisons(){
      compareBox.hidden=!comparisons.size;compareButtons.replaceChildren();
      for(const [id,snapshot]of comparisons){const b=button('Escuchar Prueba '+snapshot.project.trialIndex,async()=>{
        if(compareId===id&&comparePlayer?.playing){stopComparison();return;}
        player.stop();stopComparison();comparePlayer?.dispose();compareId=id;
        comparePlayer=new U.Player(()=>snapshot.project,snapshot.assets,(seconds,playing)=>{compareClock.value='Prueba '+snapshot.project.trialIndex+' · '+U.time(seconds/snapshot.project.speed)+' / '+U.time(snapshot.project.duration/snapshot.project.speed);b.setAttribute('aria-pressed',String(playing));},ui.message);
        comparePlayer.setHead(player.head);await comparePlayer.playFromCursor();
      });b.title=snapshot.project.name;compareButtons.append(b);}
    }
    function beginNewProposal(){
      player.stop();stopComparison();soloLayerId=null;let voice=project.layers.find(layer=>layer.kind==='voice');
      if(!voice&&project.cleanSource&&assets.has(project.cleanSource))voice=layerFor(project.cleanSource,'Voz limpia','voice','clean-recording');
      if(!voice)return ui.message('Primero prepará la voz de esta canción.');
      project=clone(project);project.layers=project.layers.filter(layer=>layer.kind==='voice');if(!project.layers.length)project.layers=[voice];project.proposalReady=false;
      delete project.arrangement;
      project.trialIndex=Math.max(project.trialIndex+1,options.nextTrialIndex||1);project.name=trialName(project.name,project.trialIndex);savedId=null;revision=0;dirty=false;history.length=0;ranges.clear();selections.clear();activate(voice.id);
      project.baseDuration=project.sources[project.cleanSource||voice.sourceId].duration;project.duration=Math.max(project.baseDuration,...project.layers.flatMap(layer=>layer.clips.map(clip=>clipEnd(layer,clip))));range.start=0;range.end=project.duration;
      project.restorePoint=snapshotProposal();
      nameInput.value=project.name;discard.hidden=true;player.seek(0);draw();transport.sync();ui.message('Elegí el género o subí una base para la nueva prueba.');
    }
    async function requestNewProposal(){
      if(busy)return;
      const action=await U.confirmChoices('Propuesta nueva','¿Qué querés hacer con la propuesta actual?',[['save','Guardar actual'],['discard','Descartar'],['cancel','Cancelar']]);
      if(action==='save'){const record=await saveTrial(false);if(!record||closed)return;keepComparison(record);beginNewProposal();}
      else if(action==='discard'&&confirm('¿Seguro que querés descartar esta propuesta y sus cambios sin guardar?'))beginNewProposal();
    }
    async function propose(mode){
      if(busy)return;const ready=options.productionReadiness?.();if(!(mode==='auto'?canAccompany(ready):ready?.separate))return ui.message(ready?.help||'Esperá a que el iniciador esté listo.');
      const sourceId=mode==='split'?project.layers.find(layer=>layer.kind==='mix')?.sourceId:(project.cleanSource||project.layers.find(layer=>layer.kind==='voice')?.sourceId);
      if(!sourceId)return ui.message('Primero prepará una voz independiente o subí la base de esta canción.');
      const token=++generation;busy=true;player.stop();syncTools();
      body.querySelector('.production-error515')?.remove();
      ui.message(mode==='auto'?'Analizando tu grabación para generar el acompañamiento…':'Separando esta canción en capas con IA…');
      try{
        const result=await options.onProduce({mode,blob:assets.get(sourceId).blob,style:project.style,variant:Math.max(0,project.trialIndex-1),
          refrain:refrainInput.value.trim(),refrainStart:project.refrainStart,
          report:message=>{if(!closed&&token===generation)ui.message(message);}});if(closed||token!==generation)return;
        // Decode every returned stem before replacing the current proposal.
        const added=[];for(const stem of result.layers){
          const id=await addSource(stem.blob,stem.name);
          if(stem.beats)project.sources[id].beats=stem.beats;
          if(stem.events)project.sources[id].events=stem.events;
          added.push(layerFor(id,stem.name,stem.kind,stem.origin||'ai-separated'));
        }
        remember();project.layers=project.layers.filter(layer=>mode==='split'?layer.kind!=='mix':layer.kind==='voice');project.layers.push(...added);project.cleanSource=added.find(layer=>layer.kind==='voice')?.sourceId||project.cleanSource||project.layers.find(layer=>layer.kind==='voice')?.sourceId;
        project.proposalReady=true;project.arrangement=result.arrangement;project.restorePoint=snapshotProposal();
        const initialLayer=mode==='split'
          ?project.layers.find(layer=>layer.kind==='voice')
          :project.layers.find(layer=>layer.kind!=='voice');
        activate(initialLayer?.id||project.layers[0]?.id);
        clearSelection();project.bpm=result.bpm||project.bpm;changed();
        ui.message(result.arrangement?'Arreglo pop rock listo · '+result.bpm+' BPM. Escuchá las entradas del estribillo.' : result.mode==='backing'
          ?'Acompañamiento local listo · '+result.bpm+' BPM'+(result.tempoEstimated?' estimados':' detectados')+'. Escuchá las capas con tu voz.'
          :'Propuesta lista. Tocá una capa y marcá su selección. Se guarda sólo con Guardar prueba.');
      }catch(error){
        if(!closed&&token===generation){
          const memory=['windows_commit_limit','memory_exhausted'].includes(error.code);
          ui.message(error.message);
          if(error.productionId&&options.onReadProductionLog){
            const detail=node('details','production-error515'),log=node('pre','','Cargando detalle…');
            detail.append(node('summary','','Detalle del motor'),log);detail.open=!memory;commands.after(detail);
            try{const logs=await options.onReadProductionLog(error.productionId);log.textContent=logs.text||'El motor no escribió detalles.';}
            catch(e){log.textContent=e.message;}
          }
        }
      }finally{if(!closed&&token===generation){busy=false;syncTools();}}
    }
    async function addFollowing(){
      if(busy)return;const layer=project.layers.find(row=>row.id===reference.value);if(!layer)return;busy=true;syncTools();player.stop();
      try{
        ui.message('Leyendo los tiempos de '+layer.name+'…');const only={...project,layers:[layer],volume:1,speed:1};
        delete only.restorePoint;
        const archive=await packProject(only,assets),blob=await options.onRenderProduction(archive);
        const source=project.sources[layer.sourceId],notes=source.events||source.beats;
        const events=notes?layer.clips.filter(c=>!c.muted&&!layer.muted&&c.volume!==0).flatMap(c=>notes.filter(at=>at>=c.in&&at<c.out).map(at=>Number((c.start+(at-c.in)/((layer.rate||1)*(c.rate||1))).toFixed(5)))):undefined;
        const result=await options.onProduce({mode:'follow',blob,style:project.style,instrument:instrument.value,bpm:project.bpm,events,report:ui.message});if(closed)return;remember();
        for(const stem of result.layers){const name=instrument.selectedOptions[0].textContent+' · sigue '+layer.name,id=await addSource(stem.blob,name);if(stem.beats)project.sources[id].beats=stem.beats;const added=layerFor(id,name,'instrument','follows-layer');added.followsLayerId=layer.id;project.layers.push(added);activate(added.id);}changed();ui.message('Instrumento añadido con el ritmo de '+layer.name+'.');
      }catch(error){if(!closed)ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}
    }
    file.onchange=async()=>{
      const uploaded=file.files[0];file.value='';if(!uploaded||busy)return;busy=true;syncTools();
      try{const id=await addSource(uploaded,uploaded.name);remember();const layer=layerFor(id,'Base · '+uploaded.name.replace(/\.[^.]+$/,''),'instrument','uploaded');fitLayerEnd(layer,project.baseDuration||project.duration,project.sources[id],project.bpm);project.layers.push(layer);project.proposalReady=true;project.restorePoint=snapshotProposal();activate(layer.id);clearSelection();changed();ui.message('Base rítmica agregada. Tocá su onda para editar una selección.');}catch(error){ui.message(error.message);}finally{busy=false;syncTools();}
    };
    async function renderMix(){const archive=await packProject(project,assets);if(closed)throw Error('Producción cancelada.');return {archive,blob:await options.onRenderProduction(archive)};}
    async function saveTrial(ask){
      if(busy||closed)return null;busy=true;player.stop();syncTools();ui.message('Guardando la prueba con sus capas…');
      try{
        const result=await renderMix();if(closed)return null;const record=await options.onSaveProduction({id:savedId,revision,project:clone(project),archive:result.archive,blob:result.blob});if(closed)return null;
        savedId=record.id;revision=record.request?.editRevision||0;dirty=false;discard.hidden=false;ui.message('Prueba '+project.trialIndex+' guardada con sus capas.');
        if(ask){const next=await U.confirmChoices('Prueba guardada','¿Querés seguir con otra prueba o salir de producción?',[['continue','Seguir con otra prueba'],['exit','Salir']]);if(next==='continue'){keepComparison(record);beginNewProposal();}else if(next==='exit')closeSaved();}
        return record;
      }catch(error){if(!closed)ui.message(error.message);return null;}finally{busy=false;if(!closed)syncTools();}
    }
    async function useInReel(){const record=await saveTrial(false);if(!record||closed)return;busy=true;syncTools();try{const blob=record.blob||(await renderMix()).blob;if(closed)return;await options.onApply({blob,trim:{start:range.start/project.speed,end:range.end/project.speed},name:project.name,playbackRate:1,volume:1,trackId:record.id});closeSaved();}catch(error){ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}}
    async function downloadMix(){if(busy)return;busy=true;syncTools();player.stop();try{ui.message('Preparando la mezcla para descargar…');const {blob}=await renderMix();if(!closed){options.onDownload({name:project.name,blob});ui.message('Elegí MP3 o la calidad más alta.');}}catch(error){ui.message(error.message);}finally{busy=false;if(!closed)syncTools();}}
    async function deleteTrial(){if(!savedId||!options.onDeleteProduction)return;if(!confirm('¿Seguro que querés descartar la Prueba '+project.trialIndex+'? El original y las otras pruebas se conservan.'))return;busy=true;try{await options.onDeleteProduction(savedId);closeSaved();}catch(error){ui.message(error.message);}finally{busy=false;}}
    function disposeAudio(){player.dispose();comparePlayer?.dispose();}
    async function leave(marketing){if(!confirm('¿Seguro que querés cancelar la producción y descartar los cambios sin guardar?'))return;closed=true;generation++;disposeAudio();await options.onCancelProduction?.();dialog.close();if(marketing)options.onMarketing?.();}
    function closeSaved(){closed=true;generation++;disposeAudio();options.onDiscardProduction?.();dialog.close();}
    dialog.oncancel=event=>{event.preventDefault();void leave(false);};dialog.onclose=()=>{closed=true;disposeAudio();stopWatching?.();dialog.remove();};
    const stopWatching=options.watchVoice?.(()=>syncTools());
    activate(activeLayerId);ui.show();draw();transport.sync();
    if(project.layers.some(layer=>layer.kind==='mix')&&options.productionReadiness?.().separate)void propose('split');
    return {dialog,get project(){return project;},get assets(){return assets;},get dirty(){return dirty;},cutLayer};
  }
  window.SalmosMusicProduction={open,cutLayer,extendLayerPattern,fitLayerEnd,packProject,unpackProject,zipFiles,crc32,replaceVocalClip};
})();
