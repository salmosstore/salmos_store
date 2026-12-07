/* Shared controls for cleanup and production; no instrument sequencer. */
(() => {
  'use strict';
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n)),uid=()=>crypto.randomUUID().replaceAll('-','');
  const time=n=>Math.floor(Math.max(0,n)/60)+':'+(Math.max(0,n)%60).toFixed(2).padStart(5,'0');
  const node=(tag,className,text)=>{const el=document.createElement(tag);if(className)el.className=className;if(text!==undefined)el.textContent=text;return el;};
  const button=(label,click,className='')=>{const el=node('button',className,label);el.type='button';if(click)el.onclick=click;return el;};
  const descriptions={house:'Bombo constante en los cuatro tiempos, bajo marcado y sonidos electrónicos.',deep:'House más suave: bajo cálido, acordes envolventes y menos intensidad.',organic:'Base electrónica con percusión acústica y texturas naturales.',urban:'Pop con batería programada, bajo y melodías vocales; no es cumbia.',reggaeton:'Ritmo dembow, bajo profundo y percusión electrónica.',trap:'Bajo 808, redoblante espaciado y hi-hats rápidos.',hiphop:'Batería con pulso marcado, bajo y acompañamiento sencillo.',dance:'Pop bailable con sintetizadores y bombo constante.',rnb:'Voz melódica, armonías suaves y un ritmo relajado.',funk:'Bajo sincopado, batería precisa y guitarra rítmica.',rock:'Ritmo de batería en 4/4, bajo marcado y guitarras eléctricas. Ataque más contenido en estrofas y entrada abierta en el estribillo.',gospel:'Piano, órgano, bajo y batería con un acompañamiento expresivo.',worship:'Acompañamiento de adoración con piano, guitarras y una base que crece gradualmente.',ballad:'Acompañamiento tranquilo, con piano o guitarra y percusión moderada.',reggae:'Guitarra a contratiempo, bajo protagonista y batería relajada.',cumbia:'Cumbia norteña mexicana: acordeón, bajo y percusión característica.',bachata:'Guitarras rítmicas, bongó y güira con pulso de bachata.',salsa:'Piano, bajo y percusión latina con clave de salsa.',merengue:'Ritmo rápido y continuo con güira y tambora.',bossa:'Guitarra suave, acordes cálidos y percusión de bossa nova.',lofi:'Base tranquila de hip hop con teclados y sonidos suaves.'};
  function stepper(label,value,{min=0,max=2,step=.05,unit='',percent=false,onChange=()=>{}}={}){
    const root=node('label','audio-stepper'),title=node('span','',label),row=node('span','audio-stepper-row'),input=node('input');
    input.type='text';input.inputMode='decimal';input.setAttribute('aria-label',label);let current=value;
    const format=n=>(percent?Math.round(n*100):Number(n.toFixed(3))).toLocaleString('es-AR',{maximumFractionDigits:3})+unit;
    function set(n,emit=true){if(!Number.isFinite(n))return;current=clamp(n,min,max);input.value=format(current);if(emit)onChange(current);}
    const minus=button('−',()=>set(current-step)),plus=button('+',()=>set(current+step));
    minus.setAttribute('aria-label','Disminuir '+label);plus.setAttribute('aria-label','Aumentar '+label);
    input.onchange=()=>{const n=Number(input.value.replace(/\s|%|×|s/g,'').replace(',','.'));set(percent?n/100:n);};
    input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();input.blur();}if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();set(current+(e.key==='ArrowUp'?step:-step));}};
    row.append(minus,input,plus);root.append(title,row);root.setValue=n=>set(n,false);root.getValue=()=>current;root.input=input;set(value,false);return root;
  }
  function modal(title,stage){
    const dialog=node('dialog','audio-workflow-modal '+stage),head=node('header','audio-workflow-head');
    const titles=node('div','audio-workflow-titles'),h=node('h2','',title),status=node('p','audio-workflow-status');status.setAttribute('role','status');
    titles.append(h,status);head.append(titles);const body=node('div','audio-workflow-body'),footer=node('footer','audio-workflow-footer');
    dialog.append(head,body,footer);dialog.setAttribute('aria-label',title);
    return {dialog,head,body,footer,status,show:()=>{document.body.append(dialog);dialog.showModal();},close:()=>dialog.close(),message:text=>{status.textContent=text;}};
  }
  const decode=async blob=>{const context=new OfflineAudioContext(2,1,44100);return context.decodeAudioData(await blob.arrayBuffer());};
  function previewWav(buffer){
    const channels=Math.min(2,buffer.numberOfChannels),length=buffer.length,bytes=new ArrayBuffer(44+length*channels*2),v=new DataView(bytes);
    const text=(at,value)=>{for(let i=0;i<value.length;i++)v.setUint8(at+i,value.charCodeAt(i));};
    text(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,buffer.sampleRate,true);v.setUint32(28,buffer.sampleRate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,length*channels*2,true);
    const data=Array.from({length:channels},(_,channel)=>buffer.getChannelData(channel));let at=44;
    for(let i=0;i<length;i++)for(let channel=0;channel<channels;channel++){const n=clamp(data[channel][i],-1,1);v.setInt16(at,Math.round(n*(n<0?32768:32767)),true);at+=2;}
    return new Blob([bytes],{type:'audio/wav'});
  }
  function paintWave(canvas,buffer,{from=0,to=buffer.duration,color='#f1aacb'}={}){
    const rect=canvas.getBoundingClientRect(),width=Math.max(20,Math.round((rect.width||600)*devicePixelRatio)),height=Math.max(12,Math.round((rect.height||60)*devicePixelRatio));
    canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d'),values=buffer.getChannelData(0);ctx.fillStyle=color;
    const first=from*buffer.sampleRate,length=Math.max(1,(to-from)*buffer.sampleRate);
    for(let x=0;x<width;x++){const a=Math.max(0,Math.floor(first+x/width*length)),b=Math.min(values.length,Math.ceil(first+(x+1)/width*length));let peak=0;const skip=Math.max(1,Math.floor((b-a)/24));for(let j=a;j<b;j+=skip)peak=Math.max(peak,Math.abs(values[j]));const h=Math.max(1,Math.sqrt(peak)*height*.46);ctx.fillRect(x,height/2-h,1,2*h);}
  }
  const clipEnd=(layer,clip)=>clip.start+(clip.out-clip.in)/((layer.rate||1)*(clip.rate||1));
  class Player{
    constructor(getProject,assets,onTime=()=>{},onError=()=>{}){this.getProject=getProject;this.assets=assets;this.onTime=onTime;this.onError=onError;this.head=0;this.playing=false;this.ticket=0;this.mode=null;this.entries=new Map();this.urls=new Map();}
    playFromCursor({start=0,to=this.getProject().duration,...options}={}){
      const from=this.head>=start&&this.head<to?this.head:start;
      return this.play({...options,start,from,to});
    }
    async play({from=this.head,start=0,to=this.getProject().duration,onlyVoice=false,layerId=null,mode=layerId?'layer':'mix'}={}){
      this.beforePlay?.();
      this.stop();const ticket=this.ticket;this.mode=mode;this.head=clamp(from,start,to);this.until=to;this.onlyVoice=onlyVoice;this.layerId=layerId;
      this.playback={start,to,onlyVoice,layerId,mode};
      const project=this.getProject(mode);
      for(const layer of project.layers){
        if(onlyVoice&&layer.kind!=='voice'||layerId&&layer.id!==layerId)continue;
        for(const clip of layer.clips)this.sourceURL(clip.sourceId||layer.sourceId);
      }
      this.ctx??=new AudioContext();await this.ctx.resume();if(ticket!==this.ticket)return;this.clock=this.ctx.currentTime;this.start=this.head;this.playing=true;
      const remaining=Math.max(0,Math.min(to,project.duration)-this.head)/(project.speed||1);
      this.deadline=this.clock+remaining;this.endTimer=setTimeout(()=>{if(ticket!==this.ticket)return;this.head=Math.min(to,this.getProject(mode).duration);this.stop();},remaining*1000);
      this.tick();
    }
    sourceURL(sourceId){
      if(!this.urls.has(sourceId)){
        const asset=this.assets.get(sourceId);
        if(asset)this.urls.set(sourceId,URL.createObjectURL(asset.buffer?previewWav(asset.buffer):asset.blob));
      }
      return this.urls.get(sourceId);
    }
    setHead(value){this.head=clamp(value,0,this.getProject().duration);this.onTime(this.head,false);}
    resumeAtCursor(playback){if(playback&&this.head>=playback.start&&this.head<playback.to)void this.play({...playback,from:this.head});}
    seek(value){const playback=this.playing?this.playback:null;this.stop();this.setHead(value);this.resumeAtCursor(playback);}
    stop(){++this.ticket;clearTimeout(this.endTimer);this.playing=false;cancelAnimationFrame(this.frame);for(const entry of this.entries.values()){entry.audio.pause();entry.gain.gain.cancelScheduledValues(this.ctx.currentTime);entry.gain.gain.setValueAtTime(0,this.ctx.currentTime);}this.onTime(this.head,false);}
    tick(){
      if(!this.playing)return;
      const p=this.getProject(this.mode),speed=p.speed||1;this.head=this.start+(this.ctx.currentTime-this.clock)*speed;
      if(this.head>=Math.min(p.duration,this.until)){this.head=Math.min(p.duration,this.until);this.stop();return;}
      const active=new Set();
      for(const layer of p.layers){if(layer.muted&&!this.layerId&&!p.soloLayerId||this.onlyVoice&&layer.kind!=='voice'||this.layerId&&layer.id!==this.layerId||!this.layerId&&p.soloLayerId&&layer.id!==p.soloLayerId)continue;
        for(const clip of layer.clips){
          const end=clipEnd(layer,clip);
          if(clip.muted||this.head<clip.start||this.head>=end)continue;
          const sourceId=clip.sourceId||layer.sourceId,entryId=layer.id+':'+sourceId;
          if(active.has(entryId))continue;
          active.add(entryId);
          let entry=this.entries.get(entryId);
          if(!entry){
            const url=this.sourceURL(sourceId);
            if(!url)continue;
            const audio=new Audio(url);audio.preload='auto';audio.preservesPitch=true;
            const gain=this.ctx.createGain();gain.gain.value=0;
            this.ctx.createMediaElementSource(audio).connect(gain).connect(this.ctx.destination);
            entry={audio,gain,pending:false};this.entries.set(entryId,entry);
          }
          const rate=(layer.rate||1)*(clip.rate||1),position=clip.in+(this.head-clip.start)*rate;
          entry.audio.playbackRate=clamp(rate*speed,.0625,16);entry.audio.preservesPitch=true;
          if(entry.ticket!==this.ticket||entry.clipId!==clip.id||!entry.audio.seeking&&Math.abs(entry.audio.currentTime-position)>.12){
            try{entry.audio.currentTime=position;}catch{}
            entry.ticket=this.ticket;entry.clipId=clip.id;
          }
          const fade=clamp(Math.min(this.head-clip.start,end-this.head)/.008,0,1);
          entry.gain.gain.setTargetAtTime((p.volume??1)*(layer.volume??1)*(clip.volume??1)*fade,this.ctx.currentTime,.005);
          entry.gain.gain.setValueAtTime(0,this.deadline);
          if(entry.audio.paused&&!entry.pending){entry.pending=true;entry.audio.play().catch(error=>{if(this.playing&&error.name!=='AbortError'){this.stop();this.onError('No se pudo reproducir la capa «'+layer.name+'»: '+error.message);}}).finally(()=>{entry.pending=false;});}
          break;
        }
      }
      for(const [id,entry] of this.entries)if(!active.has(id)){entry.audio.pause();entry.gain.gain.cancelScheduledValues(this.ctx.currentTime);entry.gain.gain.setValueAtTime(0,this.ctx.currentTime);}
      this.onTime(this.head,true);this.frame=requestAnimationFrame(()=>this.tick());
    }
    dispose(){this.stop();for(const entry of this.entries.values()){entry.audio.src='';entry.audio.load();}for(const url of this.urls.values())URL.revokeObjectURL(url);this.entries.clear();this.urls.clear();this.ctx?.close().catch(()=>{});}
  }
  function transport(player,getProject,{range,onRange=()=>{},onHead=()=>{},showRange=true}){
    const root=node('section','audio-transport'),controls=node('div','audio-transport-controls'),clock=node('output'),seek=node('input');seek.type='range';seek.min=0;seek.step=.01;seek.setAttribute('aria-label','Posición de escucha');
    const play=button('▶ Escuchar',()=>player.playing&&player.mode==='mix'?player.stop():void player.playFromCursor()),fragment=button('Escuchar franja I–F',()=>{if(player.playing&&player.mode==='range'){player.stop();return;}void player.playFromCursor({start:range.start,to:range.end,mode:'range'});});
    seek.oninput=()=>player.seek(Number(seek.value));
    fragment.hidden=!showRange;controls.append(play,fragment,clock);const rangeReadout=node('output','audio-range-duration');root.append(controls,seek);
    const fields=node('div','audio-range-fields'),start=stepper('Desde (s)',range.start,{max:600,step:.1,onChange:n=>{range.start=clamp(n,0,Math.max(0,range.end-.02));onRange();sync();}}),end=stepper('Hasta (s)',range.end,{min:.02,max:600,step:.1,onChange:n=>{range.end=clamp(n,range.start+.02,getProject().duration);onRange();sync();}});
    const all=button('Audio completo',()=>{range.start=0;range.end=getProject().duration;onRange();sync();}),markI=button('I · Inicio aquí',()=>{range.start=clamp(player.head,0,Math.max(0,range.end-.02));onRange();sync();}),markF=button('F · Final aquí',()=>{range.end=clamp(player.head,range.start+.02,getProject().duration);onRange();sync();});fields.append(start,markI,end,markF,all,rangeReadout);fields.hidden=!showRange;root.append(fields);
    function sync(head=player.head,playing=player.playing){const p=getProject();seek.max=p.duration;seek.value=head;clock.value=time(head)+' / '+time(p.duration);play.textContent=playing&&player.mode==='mix'?'Ⅱ Pausar':'▶ Escuchar';fragment.textContent=playing&&player.mode==='range'?'Ⅱ Pausar recorte':'Escuchar recorte';rangeReadout.value='I '+time(range.start)+' · F '+time(range.end)+' · Duración '+time((range.end-range.start)/(p.speed||1));start.setValue(range.start);end.setValue(range.end);onHead(head);}
    return {element:root,controls,play,fragment,clock,sync,start,end,range};
  }
  function wavePlayhead(host,player,onScrub=()=>{}){
    const cursor=node('div','production-playhead'),handle=button('',null,'audio-playhead-handle');
    handle.title='Arrastrar la línea amarilla para elegir desde dónde escuchar';
    handle.setAttribute('aria-label','Posición de reproducción');handle.setAttribute('role','slider');
    handle.setAttribute('aria-valuemin','0');cursor.append(handle);host.append(cursor);
    let drag;
    function sync(){
      handle.setAttribute('aria-valuemax',String(player.getProject().duration));
      handle.setAttribute('aria-valuenow',String(Number(player.head.toFixed(2))));
      handle.setAttribute('aria-valuetext',time(player.head));
    }
    handle.onfocus=sync;sync();
    handle.onpointerdown=event=>{
      if(event.button!==0||drag)return;
      event.preventDefault();event.stopPropagation();handle.focus({preventScroll:true});
      const playback=player.playing?player.playback:null;
      const rect=host.getBoundingClientRect(),secondsPerPixel=player.getProject().duration/Math.max(1,rect.width);
      drag={id:event.pointerId,playback,position:player.head,x:event.clientX,secondsPerPixel};
      player.stop();onScrub();handle.setPointerCapture(event.pointerId);
    };
    handle.onpointermove=event=>{
      if(drag?.id!==event.pointerId)return;
      player.setHead(drag.position+(event.clientX-drag.x)*drag.secondsPerPixel);
      sync();
    };
    handle.onpointerup=handle.onpointercancel=handle.onlostpointercapture=event=>{
      if(drag?.id!==event.pointerId)return;
      const {playback}=drag;drag=null;
      player.resumeAtCursor(playback);
    };
    handle.onkeydown=event=>{
      const step=event.shiftKey?1:.1;
      const positions={ArrowLeft:player.head-step,ArrowRight:player.head+step,ArrowDown:player.head-step,ArrowUp:player.head+step,Home:0,End:player.getProject().duration};
      if(!Object.hasOwn(positions,event.key))return;
      event.preventDefault();event.stopPropagation();onScrub();player.seek(positions[event.key]);sync();
    };
    return cursor;
  }
  function rangeHandles(host,{range,getDuration,onChange=()=>{},onCommit=()=>{}}){
    const rail=node('div','audio-if-markers'),start=button('I',null,'audio-if-handle audio-if-start'),end=button('F',null,'audio-if-handle audio-if-end');start.setAttribute('aria-label','Arrastrar inicio I');end.setAttribute('aria-label','Arrastrar final F');rail.append(start,end);host.append(rail);
    function sync(){const total=getDuration()||1;start.style.left=range.start/total*100+'%';end.style.left=range.end/total*100+'%';start.title='Inicio · '+time(range.start);end.title='Final · '+time(range.end);}
    for(const [handle,key]of [[start,'start'],[end,'end']]){handle.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const rect=rail.getBoundingClientRect();handle.setPointerCapture(e.pointerId);const move=event=>{const value=clamp((event.clientX-rect.left)/Math.max(1,rect.width)*getDuration(),0,getDuration());range[key]=key==='start'?Math.min(value,range.end-.02):Math.max(value,range.start+.02);sync();onChange();};handle.onpointermove=move;handle.onpointerup=handle.onpointercancel=()=>{handle.onpointermove=null;onCommit(key);};};handle.onkeydown=e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const step=(e.shiftKey?1:.1)*(e.key==='ArrowLeft'?-1:1),value=range[key]+step;range[key]=key==='start'?clamp(value,0,range.end-.02):clamp(value,range.start+.02,getDuration());sync();onChange();onCommit(key);};}
    sync();return {element:rail,sync};
  }
  function confirmChoices(title,message,choices){
    return new Promise(resolve=>{const d=node('dialog','audio-choice-dialog'),h=node('h2','',title),p=node('p','',message),row=node('div','audio-choice-buttons');for(const [value,label]of choices)row.append(button(label,()=>{resolve(value);d.close();}));d.append(h,p,row);d.oncancel=()=>resolve(null);d.onclose=()=>d.remove();document.body.append(d);d.showModal();});
  }
  window.SalmosAudioUI={clamp,uid,time,node,button,stepper,modal,decode,previewWav,paintWave,clipEnd,Player,transport,wavePlayhead,rangeHandles,confirmChoices,genreDescription:id=>descriptions[id]||'Elegí un género para ver cómo será su acompañamiento.'};
})();
