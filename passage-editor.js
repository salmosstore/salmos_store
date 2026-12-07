/* Passage composition: text, a movable image, and a separate background. */
(() => {
  'use strict';
  const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const button=(text,fn,cls='')=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b;};
  const gradientTypes=[['vertical','Vertical'],['horizontal','Horizontal'],['diagonal','Diagonal'],['reverse','Diagonal inversa'],['radial','Circular desde el centro'],['corner','Circular desde una esquina'],['conic','Abanico circular'],['mesh','Mezcla de cuatro esquinas'],['bands','Franjas de colores'],['checker','Cuatro bloques']];
  function gradient(ctx,W,H,colors,type){
    if(type==='checker'){colors.forEach((color,i)=>{ctx.fillStyle=color;ctx.fillRect(i%2*W/2,Math.floor(i/2)*H/2,W/2,H/2);});return;}
    if(type==='mesh'){
      const c=document.createElement('canvas');c.width=160;c.height=200;const cx=c.getContext('2d'),data=cx.createImageData(c.width,c.height),rgb=colors.map(s=>[1,3,5].map(at=>parseInt(s.slice(at,at+2),16)));
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const a=x/(c.width-1),b=y/(c.height-1),at=(y*c.width+x)*4;for(let k=0;k<3;k++)data.data[at+k]=Math.round(rgb[0][k]*(1-a)*(1-b)+rgb[1][k]*a*(1-b)+rgb[2][k]*(1-a)*b+rgb[3][k]*a*b);data.data[at+3]=255;}
      cx.putImageData(data,0,0);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(c,0,0,W,H);return;
    }
    let g;if(type==='radial')g=ctx.createRadialGradient(W/2,H/2,0,W/2,H/2,Math.hypot(W,H)/2);
    else if(type==='corner')g=ctx.createRadialGradient(0,0,0,0,0,Math.hypot(W,H));
    else if(type==='conic'&&ctx.createConicGradient)g=ctx.createConicGradient(-Math.PI/2,W/2,H/2);
    else if(type==='horizontal')g=ctx.createLinearGradient(0,0,W,0);
    else if(type==='diagonal')g=ctx.createLinearGradient(0,0,W,H);
    else if(type==='reverse')g=ctx.createLinearGradient(W,0,0,H);
    else g=ctx.createLinearGradient(0,0,0,H);
    if(type==='bands')colors.forEach((color,i)=>{g.addColorStop(i/4,color);g.addColorStop((i+1)/4,color);});
    else if(type==='conic'){colors.forEach((color,i)=>g.addColorStop(i/4,color));g.addColorStop(1,colors[0]);}
    else colors.forEach((color,i)=>g.addColorStop(i/3,color));ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  }
  function fitStickerRect(rect,imageAspect){
    const ratio=imageAspect/.8,w=Math.max(.001,Math.min(rect.w,1-rect.x,(1-rect.y)*ratio));return {...rect,w,h:w/ratio};
  }
  function resizeStickerRect(r,key,dx,dy,imageAspect){
    const ratio=imageAspect/.8,hasX=/[ew]/.test(key),hasY=/[ns]/.test(key);
    const fromX=r.w+(key.includes('w')?-dx:dx),fromY=(r.h+(key.includes('n')?-dy:dy))*ratio;
    let w=hasX&&(!hasY||Math.abs(dx/r.w)>=Math.abs(dy/r.h))?fromX:fromY;w=Math.max(.025,w);
    const anchorX=key.includes('w')?r.x+r.w:key.includes('e')?r.x:r.x+r.w/2,anchorY=key.includes('n')?r.y+r.h:key.includes('s')?r.y:r.y+r.h/2;
    const maxW=key.includes('w')?anchorX:key.includes('e')?1-anchorX:2*Math.min(anchorX,1-anchorX),maxH=key.includes('n')?anchorY:key.includes('s')?1-anchorY:2*Math.min(anchorY,1-anchorY);w=Math.min(w,maxW,maxH*ratio);const h=w/ratio;
    return {x:key.includes('w')?anchorX-w:key.includes('e')?anchorX:anchorX-w/2,y:key.includes('n')?anchorY-h:key.includes('s')?anchorY:anchorY-h/2,w,h};
  }
  function open(text,reference,options){
    if(!text)return;const {modal,image,png,share,download,lines,safeName}=options;
    const dialog=modal('Un momento en su Palabra');dialog.classList.add('passage-dialog');
    const fonts=window.SalmosText?.fonts||[{id:'gf-lora',name:'Lora',family:'Lora'}];
    const appearance={color:'#fff0f2',opacity:93,fontId:'gf-lora',bold:false,italic:false,underline:false,textColor:'#402437',fontSize:54,rect:{x:.07,y:.073,w:.86,h:.85},colors:['#fff0f4','#edb4d0','#c8c0ef','#728cae'],gradient:'vertical'};
    try{const saved=options.composition?options.composition.appearance:JSON.parse(localStorage.getItem('salmos-passage-wrapper')||'null');for(const key of ['color','textColor'])if(/^#[0-9a-f]{6}$/i.test(saved?.[key]||''))appearance[key]=saved[key];if(Number.isFinite(saved?.opacity))appearance.opacity=clamp(saved.opacity,0,100);if(fonts.some(f=>f.id===saved?.fontId))appearance.fontId=saved.fontId;for(const key of ['bold','italic','underline'])appearance[key]=saved?.[key]===true;if(Number.isFinite(saved?.fontSize))appearance.fontSize=clamp(saved.fontSize,24,96);const r=saved?.rect;if(r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>=.2&&r.h>=.2&&r.x>=0&&r.y>=0&&r.x+r.w<=1&&r.y+r.h<=1)appearance.rect={...r};if(Array.isArray(saved?.colors)&&saved.colors.length===4&&saved.colors.every(c=>/^#[0-9a-f]{6}$/i.test(c)))appearance.colors=saved.colors;if(gradientTypes.some(([id])=>id===saved?.gradient))appearance.gradient=saved.gradient;}catch{}
    const initial={id:'nina',name:'La niña de sus ojos',src:new URL('admin-nina-ojos-bg.png',document.baseURI).href};
    let art=initial,background=null,mode='background',backgroundMode='gradient',selected='text',library=[],baseLibrary=[],galleryTab='designs',turn=0,timer,latest,drag,picking=null,stickerInitialized=false;
    const gallerySearch={designs:'',images:''};
    let galleryNotice='';
    const galleryLabels={designs:'Diseños SALMOS',images:'Imágenes'};
    const stickerDefault={x:.285,y:.05,w:.43,h:.43};
    const stickers=[];
    let activeSticker=null,paintedArtwork=[];
    const recipe=options.composition;
    if(recipe){
      mode=recipe.mode==='sticker'?'sticker':'background';
      stickerInitialized=mode==='sticker';
      if(['gradient','library','upload'].includes(recipe.backgroundMode))backgroundMode=recipe.backgroundMode;
      function restore(value){
        if(!value)return null;
        const id=String(value.id||'');
        if(id==='nina')return initial;
        return {id,name:value.name||'',src:id.startsWith('upload-')&&recipe.recipeVersion>=2?value.src:options.resolveDesign?.(id)||null};
      }
      art=restore(recipe.art)||initial;
      background=restore(recipe.background);
      const stored=Array.isArray(recipe.stickers)?recipe.stickers:mode==='sticker'?[{asset:recipe.art||initial,rect:recipe.sticker}]:[];
      for(const layer of stored){
        const asset=restore(layer?.asset);
        if(!asset)continue;
        const rect=layer.rect&&['x','y','w','h'].every(k=>Number.isFinite(layer.rect[k]))?{...layer.rect}:{...stickerDefault};
        stickers.push({asset,rect,front:layer.front===true,fitted:Boolean(layer.rect)});
      }
    }
    const cache=new Map(),urls=[];const getImage=src=>{if(!cache.has(src))cache.set(src,image(src));return cache.get(src);};
    const workspace=node('div','passage-workspace'),preview=node('div','passage-preview'),stage=node('div','passage-stage'),canvas=node('canvas');canvas.width=1200;canvas.height=1500;canvas.setAttribute('role','img');canvas.setAttribute('aria-label',text+' · '+reference);
    const frame=node('div','passage-frame'),stickerFrame=node('div','passage-frame passage-image-frame');frame.tabIndex=stickerFrame.tabIndex=0;frame.setAttribute('aria-label','Mover el recuadro del versículo');stickerFrame.setAttribute('aria-label','Mover la imagen como sticker');
    const guides=node('div','passage-center-guides');for(const cls of ['vertical','horizontal'])guides.append(node('i',cls));guides.hidden=true;
    stage.append(canvas,frame,stickerFrame,guides);const help=node('p','passage-drag-help','Mové el recuadro o el sticker con el mouse. Los puntos cambian su tamaño; las guías muestran el centro.');preview.append(stage,help);
    const settings=node('div','passage-settings'),heading=title=>node('h3','',title);
    const fontGallery=node('div','passage-fonts');fontGallery.setAttribute('aria-label','Fuentes SALMOS');
    for(const font of fonts){const b=button(font.name,()=>{appearance.fontId=font.id;for(const item of fontGallery.children)item.setAttribute('aria-pressed',String(item===b));update();},'passage-font');b.dataset.passageFont=font.id;b.style.fontFamily='"'+font.family+'"';b.title=font.name;b.setAttribute('aria-pressed',String(font.id===appearance.fontId));fontGallery.append(b);}
    settings.append(heading('Fuente'),fontGallery);const styles=node('div','passage-style-buttons');for(const [key,label]of [['bold','Negrita'],['italic','Cursiva'],['underline','Subrayado']]){const b=button(label,()=>{appearance[key]=!appearance[key];b.setAttribute('aria-pressed',String(appearance[key]));update();});b.dataset.passageStyle=key;b.setAttribute('aria-pressed',String(appearance[key]));styles.append(b);}settings.append(styles);
    let openColor=null,refreshExpanded=null;
    function closeColor(){
      const previous=openColor;if(!previous)return;
      openColor=null;previous.abort.abort();
      previous.trigger.setAttribute('aria-expanded','false');
      previous.picker?.destroyAndRemove();previous.panel.remove();
    }
    function applyColor(input,value){
      if(!/^#[0-9a-f]{6}$/i.test(value))return;
      input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    function cancelPicking(){
      if(!picking)return;
      const {trigger}=picking;picking=null;stage.classList.remove('picking-color');
      status.textContent='Cuentagotas cancelado.';trigger.focus({preventScroll:true});
    }
    async function pickColor(input,control){
      if(typeof window.EyeDropper==='function'){
        try{
          const result=await new window.EyeDropper().open({signal:control.abort.signal});
          if(openColor!==control||!dialog.open)return;
          control.picker?.setColor(result.sRGBHex,true);
          applyColor(input,result.sRGBHex);closeColor();control.trigger.focus({preventScroll:true});
          return;
        }catch(error){if(error.name==='AbortError'||openColor!==control||!dialog.open)return;}
      }
      closeColor();
      picking={input,trigger:control.trigger};stage.classList.add('picking-color');
      status.textContent='Tocá un color de la imagen o del fondo. Escape cancela el cuentagotas.';
    }
    function positionColor(control){
      const rect=control.trigger.getBoundingClientRect(),panel=control.panel;
      const bounds=dialog.getBoundingClientRect(),viewport=window.visualViewport;
      const top=Math.max(bounds.top,viewport?.offsetTop||0)+8;
      const bottom=Math.min(bounds.bottom,viewport?viewport.height+viewport.offsetTop:innerHeight)-8;
      const left=Math.max(8,bounds.left+8),right=Math.min(innerWidth,bounds.right)-8;
      panel.style.left=clamp(rect.left,left,Math.max(left,right-panel.offsetWidth))+'px';
      panel.style.maxHeight='';
      const spaceAbove=rect.top-top-8,spaceBelow=bottom-rect.bottom-8;
      const above=panel.offsetHeight>spaceBelow&&spaceAbove>spaceBelow;
      panel.style.maxHeight=Math.max(0,above?spaceAbove:spaceBelow)+'px';
      panel.style.top=(above?rect.top-panel.offsetHeight-8:rect.bottom+8)+'px';
    }
    function colorControl(input,title){
      const wrap=node('span','plate-color519'),trigger=button('',()=>{
        if(openColor?.trigger===trigger){closeColor();return;}
        closeColor();cancelPicking();
        const panel=node('div','plate-color-pop519'),anchor=node('span');
        panel.setAttribute('role','group');panel.setAttribute('aria-label',title);
        panel.append(anchor);dialog.append(panel);
        const control=openColor={trigger,panel,abort:new AbortController(),picker:null};
        trigger.setAttribute('aria-expanded','true');
        const eyedropper=button('',()=>void pickColor(input,control),'plate-color-eyedropper');
        eyedropper.title='Cuentagotas';eyedropper.setAttribute('aria-label','Cuentagotas');
        eyedropper.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 2.6-2.6a3.5 3.5 0 0 1 5 5L19 10M12 5l7 7m-5-5L4 17l-1 4 4-1L17 10"/></svg>';
        if(window.Pickr){
          const picker=window.Pickr.create({el:anchor,container:panel,useAsButton:true,inline:true,showAlways:true,
            theme:'nano',default:input.value,components:{preview:true,hue:true,interaction:{input:true}}});
          control.picker=picker;
          panel.querySelector('.pcr-color-preview').append(eyedropper);
          picker.on('init',()=>{if(openColor===control)positionColor(control);});
          picker.on('change',color=>applyColor(input,color.toHEXA().toString().slice(0,7)));
        }else{
          const row=node('div','plate-color-fallback'),sample=node('span','plate-color-sample');
          const hex=node('input');hex.value=input.value;hex.setAttribute('aria-label','Color hexadecimal');
          sample.style.backgroundColor=input.value;
          hex.oninput=()=>{applyColor(input,hex.value);sample.style.backgroundColor=input.value;};
          row.append(sample,eyedropper,hex);panel.append(row);
        }
        positionColor(control);
      },'plate-color-trigger519');
      trigger.title=title;trigger.setAttribute('aria-label',title);trigger.setAttribute('aria-expanded','false');
      input.type='hidden';trigger.style.backgroundColor=input.value;
      wrap.append(input,trigger);
      input.addEventListener('input',()=>trigger.style.backgroundColor=input.value);
      return wrap;
    }
    dialog.addEventListener('pointerdown',event=>{
      if(openColor&&!openColor.trigger.contains(event.target)&&!openColor.panel.contains(event.target))closeColor();
    },true);
    dialog.addEventListener('scroll',event=>{
      if(openColor&&!openColor.panel.contains(event.target))positionColor(openColor);
    },true);
    dialog.addEventListener('cancel',event=>{
      if(openColor){event.preventDefault();const {trigger}=openColor;closeColor();trigger.focus({preventScroll:true});}
      else if(picking){event.preventDefault();cancelPicking();}
    });
    dialog.addEventListener('close',closeColor,{once:true});
    const controls=node('div','passage-value-controls');
    for(const [key,title,type,min,max]of [['textColor','Color del texto','color'],['fontSize','Tamaño de letra','number',24,96],['color','Color del recuadro','color'],['opacity','Opacidad del recuadro','range',0,100]]){
      const label=node(type==='color'?'div':'label','',title),input=node('input'),value=node('output');input.type=type;input.value=appearance[key];input.dataset.passageControl=key;input.setAttribute('aria-label',title);if(type!=='color'){input.min=min;input.max=max;input.step=1;}
      const change=()=>{appearance[key]=type==='color'?input.value:clamp(Number(input.value)||0,min,max);input.value=appearance[key];value.textContent=type==='range'?appearance[key]+'%':'';update();};input.oninput=change;
      if(type==='number'){const row=node('span','passage-stepper');row.append(button('−',()=>{input.value=Math.max(min,Number(input.value)-1);change();}),input,button('+',()=>{input.value=Math.min(max,Number(input.value)+1);change();}));label.append(row);}
      else if(type==='color')label.append(colorControl(input,title));else label.append(input,value);controls.append(label);
    }settings.append(controls);
    const modeControls=node('div','passage-mode-controls'),asBackground=button('Imagen como fondo',()=>setMode('background')),asSticker=button('Imagen como sticker',()=>setMode('sticker'));modeControls.append(asBackground,asSticker);settings.append(heading('Imagen'),modeControls);
    const uploadLabel=node('label','passage-upload','Subir imagen / sticker'),upload=node('input');upload.type='file';upload.accept='image/png,image/jpeg,image/webp';uploadLabel.append(upload);modeControls.append(uploadLabel);
    const search=node('input');search.type='search';search.placeholder='Buscar diseño SALMOS…';search.setAttribute('aria-label','Buscar diseño para la imagen');
    const designLibrary=node('section','passage-design-library'),artGallery=node('div','passage-backgrounds');
    artGallery.setAttribute('aria-label','Diseños para la imagen');
    designLibrary.append(search,artGallery);preview.append(designLibrary);
    const stickerTools=node('section','passage-sticker-tools'),stickerShelf=node('div','passage-sticker-shelf');
    stickerShelf.setAttribute('role','group');stickerShelf.setAttribute('aria-label','Stickers colocados');
    const moveStickerForward=button('Traer adelante',()=>{
      if(!activeSticker)return;
      activeSticker.front=!activeSticker.front;
      stickers.push(...stickers.splice(stickers.indexOf(activeSticker),1));
      paintStickers();update();
    });
    const removeSticker=button('Quitar sticker',()=>{
      const index=stickers.indexOf(activeSticker);
      if(index<0)return;
      stickers.splice(index,1);activeSticker=stickers.at(-1)||null;
      selected=activeSticker?'image':'text';paintStickers();update();
    });
    stickerTools.append(heading('Stickers'),stickerShelf,moveStickerForward,removeSticker);
    settings.append(stickerTools);
    const backdropSettings=node('section','passage-backdrop-settings');backdropSettings.append(heading('Fondo detrás del sticker'));const backdropModes=node('div','passage-style-buttons'),colorMode=button('Crear con 4 colores',()=>{backgroundMode='gradient';syncBackdrop();update();}),galleryMode=button('Fondos SALMOS',()=>{backgroundMode='library';syncBackdrop();update();}),uploadBg=node('label','passage-upload','Subir fondo'),baseFile=node('input');baseFile.type='file';baseFile.accept=upload.accept;uploadBg.append(baseFile);backdropModes.append(colorMode,galleryMode,uploadBg);backdropSettings.append(backdropModes);
    const colorBox=node('div','passage-color-box'),colorGrid=node('div','passage-gradient-colors');
    for(let i=0;i<appearance.colors.length;i++){
      const title='Color '+(i+1),field=node('div','passage-gradient-color',title),input=node('input');
      input.type='color';input.value=appearance.colors[i];input.dataset.gradientColor=String(i);
      input.oninput=()=>{appearance.colors[i]=input.value;update();};
      field.append(colorControl(input,title));colorGrid.append(field);
    }
    const gradientLabel=node('label','','Cómo combinar los colores'),gradientSelect=node('select');gradientSelect.setAttribute('aria-label','Combinación de los cuatro colores');for(const [id,name]of gradientTypes)gradientSelect.add(new Option(name,id));gradientSelect.value=appearance.gradient;gradientSelect.onchange=()=>{appearance.gradient=gradientSelect.value;update();};gradientLabel.append(gradientSelect);colorBox.append(colorGrid,gradientLabel);
    const baseGallery=node('div','passage-backgrounds');baseGallery.setAttribute('aria-label','Fondos SALMOS para el sticker');backdropSettings.append(colorBox,baseGallery);settings.append(backdropSettings);const libraryStatus=node('p','passage-library-status');designLibrary.append(libraryStatus);
    let saving=false;workspace.append(preview,settings);const footer=node('footer'),store=button('Guardar placa',async()=>{if(!latest||saving||!options.savePlate)return;saving=store.disabled=true;
      try{
        const descriptor=a=>a?{id:a.id,name:a.name}:null,media={};
        const usedBackground=backgroundMode==='gradient'?null:background;
        const layers=mode==='sticker'?stickers:[];
        const sources=[['art',art],['background',usedBackground],...layers.map((layer,i)=>['sticker-'+i,layer.asset])];
        for(const [key,asset]of sources){
          if(!String(asset?.id||'').startsWith('upload-'))continue;
          if(asset.file)media[key]=asset.file;
          else if(asset.src){const response=await fetch(asset.src,{credentials:'include'});if(!response.ok)throw Error('Elegí de nuevo la imagen subida.');media[key]=await response.blob();}
          else throw Error('Elegí de nuevo la imagen subida para conservarla en esta vista.');
        }
        const saved=await options.savePlate(latest,{recipeVersion:3,title:options.parent?.title||reference||'Un momento en su Palabra',reference,text,appearance:structuredClone(appearance),mode,backgroundMode,art:descriptor(art),background:descriptor(usedBackground),
          stickers:layers.map(({asset,rect,front})=>({asset:descriptor(asset),rect:{...rect},front}))},media);
        if(saved){dialog.close();options.onSaved?.(saved);}
      }catch(e){status.textContent=e.message;}finally{saving=false;store.disabled=!latest;}},'btn btn-primary'),send=button('Compartir por WhatsApp',()=>{if(latest)share([latest],status);},'btn btn-primary'),save=button('Descargar placa',()=>{if(latest)download(latest);},'btn btn-ghost'),status=node('p');status.setAttribute('role','status');store.hidden=!options.savePlate;footer.append(store,send,save);dialog.append(workspace,status,footer);
    function drawGallery(host,items,active,choose){
      host.replaceChildren();
      for(const asset of items){
        const pick=button('',()=>choose(asset)),img=node('img');
        img.alt='';img.loading='lazy';img.crossOrigin='use-credentials';img.src=asset.thumb||asset.src;
        pick.dataset.passageBackground=asset.id;
        pick.setAttribute('aria-pressed',String(asset.id===active?.id));
        pick.setAttribute('aria-label',(mode==='sticker'&&host!==baseGallery&&asset.id.startsWith('design-')?'Agregar sticker ':'Elegir ')+asset.name);
        pick.append(img,node('span','',asset.name));host.append(pick);
      }
    }
    function searchKey(value){
      return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
    }
    function matchingArtwork(){
      const words=searchKey(gallerySearch[galleryTab]).split(/\s+/).filter(Boolean);
      const items=galleryTab==='images'?baseLibrary:[initial,...library];
      return items.filter(({name})=>words.every(word=>searchKey(name).includes(word)));
    }
    function selectGalleryImage(asset){
      if(galleryTab==='designs'){selectArt(asset);return;}
      if(mode==='sticker'){
        background=asset;
        backgroundMode='library';
        syncBackdrop();
      }else art=asset;
      paintGalleries();
      update();
    }
    function gallerySelection(){
      if(mode==='background')return art;
      return galleryTab==='images'?background:activeSticker?.asset;
    }
    function paintGalleryTabs(host){
      for(const tab of host.children)tab.setAttribute('aria-pressed',String(tab.dataset.galleryTab===galleryTab));
    }
    function galleryTabs(){
      const host=node('div','passage-gallery-tabs');
      host.setAttribute('role','group');
      host.setAttribute('aria-label','Origen de las imágenes');
      for(const [id,label] of Object.entries(galleryLabels)){
        const tab=button(label,()=>{
          if(galleryTab===id)return;
          galleryTab=id;
          paintGalleries();
          refreshExpanded?.();
        });
        tab.dataset.galleryTab=id;
        host.append(tab);
      }
      paintGalleryTabs(host);
      return host;
    }
    function galleryField(input){
      const label=galleryTab==='images'?'Buscar imagen':'Buscar diseño SALMOS';
      input.placeholder=label+'…';
      input.setAttribute('aria-label',label);
      if(input.value!==gallerySearch[galleryTab])input.value=gallerySearch[galleryTab];
    }
    function imageAsset(asset){
      return {...asset,id:'base-'+asset.id,src:asset.src||asset.url};
    }
    function newImagePicker(){
      const file=node('input');
      file.type='file';file.accept=upload.accept;file.multiple=true;file.hidden=true;
      const add=button('',()=>file.click(),'icon-btn passage-gallery-add');
      const symbol=node('i','fa-solid fa-plus');symbol.setAttribute('aria-hidden','true');
      add.append(symbol);add.title='Subir imágenes para las placas';add.setAttribute('aria-label',add.title);
      file.onchange=async()=>{
        const files=[...file.files];file.value='';
        if(!files.length)return;
        add.disabled=true;
        const errors=[];
        let selectedAsset;
        try{
          for(const image of files){
            if(image.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(image.type)){
              errors.push(image.name+': elegí PNG, JPG o WebP de hasta 20 MB.');continue;
            }
            try{
              const saved=imageAsset(await options.uploadPassageImage(image));
              baseLibrary=[saved,...baseLibrary.filter(asset=>asset.id!==saved.id)];
              selectedAsset=saved;
            }catch(error){errors.push(image.name+': '+error.message);}
          }
          if(!dialog.open)return;
          gallerySearch.images='';
          if(selectedAsset&&galleryTab==='images')selectGalleryImage(selectedAsset);
          galleryNotice=errors.join(' ');
          paintGalleries();refreshExpanded?.();
        }finally{add.disabled=false;}
      };
      return {add,file};
    }
    function paintGalleries(){
      const available=matchingArtwork();
      libraryStatus.textContent=galleryNotice;
      paintGalleryTabs(inlineTabs);galleryField(search);
      inlineImagePicker.add.hidden=galleryTab!=='images'||!options.uploadPassageImage;
      artGallery.setAttribute('aria-label',galleryLabels[galleryTab]);
      drawGallery(artGallery,available.slice(0,80),gallerySelection(),selectGalleryImage);
      if(!available.length)artGallery.append(node('small','',galleryTab==='images'?'Subí una imagen o cambiá la búsqueda.':'No hay diseños con esa búsqueda.'));
      drawGallery(baseGallery,baseLibrary,background,asset=>{background=asset;paintGalleries();update();});
    }
    function paintStickers(){
      stickerShelf.replaceChildren();
      for(const [index,layer] of stickers.entries()){
        const control=button(layer.asset.name||'Sticker '+(index+1),()=>{
          activeSticker=layer;selected='image';paintStickers();syncFrames();
        });
        control.title=control.textContent;
        control.setAttribute('aria-pressed',String(layer===activeSticker&&selected==='image'));
        stickerShelf.append(control);
      }
      const hasSelection=selected==='image'&&activeSticker;
      moveStickerForward.hidden=removeSticker.hidden=!hasSelection;
      moveStickerForward.textContent=activeSticker?.front?'Enviar detrás':'Traer adelante';
      stickerTools.hidden=mode!=='sticker'||!stickers.length;
    }
    const expandArt=button('',()=>expand(), 'passage-expand-gallery icon-btn');
    const expandIcon=node('i','fa-solid fa-expand');expandIcon.setAttribute('aria-hidden','true');expandArt.append(expandIcon);
    expandArt.title='Expandir diseños';expandArt.setAttribute('aria-label',expandArt.title);
    const searchRow=node('div','plate-design-search519'),inlineTabs=galleryTabs(),inlineImagePicker=newImagePicker();
    search.replaceWith(inlineTabs,searchRow);
    searchRow.append(search,inlineImagePicker.add,inlineImagePicker.file,expandArt);
    function expand(){
      closeColor();cancelPicking();
      const expanded=modal('Galería para la placa'),toolbar=node('div','passage-gallery-toolbar');
      const field=node('input'),grid=node('div','passage-expanded-gallery'),count=node('small');
      const tabs=galleryTabs(),images=newImagePicker(),uploadDesign=button('',()=>{
        options.openDesignUpload(()=>void loadDesignGallery(true));
      },'icon-btn passage-gallery-add');
      const plus=node('i','fa-solid fa-plus');plus.setAttribute('aria-hidden','true');uploadDesign.append(plus);
      uploadDesign.title='Subir un diseño SALMOS';uploadDesign.setAttribute('aria-label',uploadDesign.title);
      expanded.classList.add('passage-gallery-dialog');
      field.type='search';field.autocomplete='off';
      count.setAttribute('aria-live','polite');
      const notice=node('p','passage-gallery-notice');
      notice.setAttribute('role','status');
      toolbar.append(tabs,field,images.add,images.file,uploadDesign,count);expanded.append(toolbar,notice,grid);
      function fill(){
        const items=matchingArtwork();
        paintGalleryTabs(tabs);galleryField(field);
        images.add.hidden=galleryTab!=='images'||!options.uploadPassageImage;
        uploadDesign.hidden=galleryTab!=='designs'||!options.openDesignUpload;
        grid.setAttribute('aria-label',galleryLabels[galleryTab]);
        drawGallery(grid,items,gallerySelection(),asset=>{selectGalleryImage(asset);expanded.close();});
        count.textContent=items.length+' de '+(galleryTab==='images'?baseLibrary.length:library.length+1);
        notice.textContent=galleryNotice;
        notice.hidden=!galleryNotice;
        if(!items.length)grid.append(node('p','passage-gallery-empty',galleryTab==='images'?'Subí una imagen o cambiá la búsqueda.':'No hay diseños con esa búsqueda.'));
        grid.scrollTop=0;
      }
      refreshExpanded=fill;
      field.oninput=()=>{gallerySearch[galleryTab]=field.value;fill();paintGalleries();};
      fill();field.focus({preventScroll:true});
      expanded.addEventListener('close',()=>{refreshExpanded=null;expandArt.focus({preventScroll:true});},{once:true});
    }
    search.oninput=()=>{gallerySearch[galleryTab]=search.value;paintGalleries();};
    function addSticker(asset){
      const index=stickers.length,rect=index?{x:.1+.055*(index%9),y:.12+.045*(index%8),w:.35,h:.35}:{...stickerDefault};
      const layer={asset,rect,front:false};
      stickers.push(layer);activeSticker=layer;selected='image';
      paintStickers();paintGalleries();update();
      // The provisional placement is visible and the renderer fits it after loading.
      return layer;
    }
    function selectArt(asset){
      if(mode==='sticker'){addSticker(asset);return;}
      art=asset;paintGalleries();update();
    }
    async function readUpload(file,target){
      if(!file)return;
      if(file.size>30*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Elegí PNG, JPG o WebP de hasta 30 MB.');
      const url=URL.createObjectURL(file);urls.push(url);
      const asset={id:'upload-'+urls.length,name:file.name,src:url,file};
      await getImage(url);
      if(!dialog.open)return;
      if(target==='art'){selectArt(asset);return;}
      background=asset;backgroundMode='upload';syncBackdrop();update();
    }
    upload.onchange=()=>{const file=upload.files[0];upload.value='';void readUpload(file,'art').catch(e=>status.textContent=e.message);};
    baseFile.onchange=()=>{const file=baseFile.files[0];baseFile.value='';void readUpload(file,'background').catch(e=>status.textContent=e.message);};
    function setMode(next){
      if(mode===next)return;
      mode=next;selected='text';
      if(mode==='sticker'&&!stickerInitialized){
        stickerInitialized=true;appearance.rect={x:.07,y:.59,w:.86,h:.35};
        if(art.id.startsWith('base-')){background=art;backgroundMode='library';}
        else addSticker(art);
      }
      syncBackdrop();paintStickers();paintGalleries();update();
    }
    function syncBackdrop(){
      backdropSettings.hidden=mode!=='sticker';
      asBackground.setAttribute('aria-pressed',String(mode==='background'));
      asSticker.setAttribute('aria-pressed',String(mode==='sticker'));
      colorMode.setAttribute('aria-pressed',String(backgroundMode==='gradient'));
      galleryMode.setAttribute('aria-pressed',String(backgroundMode==='library'));
      colorBox.hidden=backgroundMode!=='gradient';baseGallery.hidden=backgroundMode!=='library';
    }
    function syncFrames(){
      const apply=(el,r)=>Object.assign(el.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'});
      apply(frame,appearance.rect);
      stickerFrame.hidden=mode!=='sticker'||selected!=='image'||!activeSticker;
      if(!stickerFrame.hidden)apply(stickerFrame,activeSticker.rect);
      frame.classList.toggle('inactive',selected==='image'&&mode==='sticker');
      const r=!stickerFrame.hidden?activeSticker.rect:appearance.rect;
      guides.classList.toggle('aligned-x',Math.abs(r.x+r.w/2-.5)<.00001);
      guides.classList.toggle('aligned-y',Math.abs(r.y+r.h/2-.5)<.00001);
    }
    function cover(ctx,img){const scale=Math.max(1200/img.width,1500/img.height),box={x:(1200-img.width*scale)/2,y:(1500-img.height*scale)/2,w:img.width*scale,h:img.height*scale};ctx.drawImage(img,box.x,box.y,box.w,box.h);return box;}
    async function render(id){
      const face=fonts.find(f=>f.id===appearance.fontId)||fonts[0],font=`${appearance.italic?'italic ':''}${appearance.bold?'700':'400'}`;
      if(document.fonts?.load)await document.fonts.load(`${font} 54px "${face.family}"`,text);
      const bgAsset=mode==='background'?art:backgroundMode!=='gradient'?background:null;
      if((mode==='background'||backgroundMode!=='gradient')&&!bgAsset?.src)throw Error('Elegí la imagen o el fondo de esta vista para continuar.');
      const layers=mode==='sticker'?[...stickers]:[];
      const [bg,...images]=await Promise.all([bgAsset?getImage(bgAsset.src):null,...layers.map(layer=>{
        if(!layer.asset.src)throw Error('Volvé a elegir el diseño «'+layer.asset.name+'» o quitá ese sticker.');
        return getImage(layer.asset.src);
      })]);
      if(id!==turn||!dialog.open)return;
      const c=canvas.getContext('2d');c.clearRect(0,0,1200,1500);paintedArtwork=[];
      if(bg)paintedArtwork.push({image:bg,box:cover(c,bg)});
      else gradient(c,1200,1500,appearance.colors,appearance.gradient);
      const renderStickers=front=>{
        layers.forEach((layer,i)=>{
          if(layer.front!==front)return;
          const image=images[i],ratio=image.width/image.height;
          layer.aspect=ratio;
          if(!layer.fitted){layer.rect=fitStickerRect(layer.rect,ratio);layer.fitted=true;}
          const {x,y,w,h}=layer.rect,box={x:x*1200,y:y*1500,w:w*1200,h:h*1500};
          c.drawImage(image,box.x,box.y,box.w,box.h);
          paintedArtwork.push({image,box,layer});
        });
      };
      renderStickers(false);
      const r=appearance.rect,x=r.x*1200,y=r.y*1500,w=r.w*1200,h=r.h*1500,pad=Math.min(50,w*.08),radius=Math.min(40,w*.06);c.fillStyle=appearance.color+Math.round(appearance.opacity*2.55).toString(16).padStart(2,'0');c.beginPath();c.roundRect(x,y,w,h,radius);c.fill();c.strokeStyle='#ad7957';c.lineWidth=3;c.beginPath();c.roundRect(x+14,y+14,w-28,h-28,Math.max(6,radius-8));c.stroke();c.textAlign='center';c.textBaseline='middle';const center=x+w/2;c.globalAlpha=1;c.fillStyle=appearance.textColor;c.font='bold 30px Georgia';c.fillText('@salmos_store',center,y+48,Math.max(100,w-pad*2));
      let size=appearance.fontSize,wrapped=[],lineHeight=0;const available=Math.max(60,h-190);do{c.font=`${font} ${size}px "${face.family}"`;wrapped=lines(c,text,w-pad*2);lineHeight=size*1.42;if(wrapped.length*lineHeight<=available)break;size--;}while(size>16);c.fillStyle=appearance.textColor;let at=y+78+(available-wrapped.length*lineHeight)/2+lineHeight/2;for(const line of wrapped){c.fillText(line,center,at);if(appearance.underline){const len=c.measureText(line).width;c.strokeStyle=appearance.textColor;c.lineWidth=Math.max(1,size*.035);c.beginPath();c.moveTo(center-len/2,at+size*.52);c.lineTo(center+len/2,at+size*.52);c.stroke();}at+=lineHeight;}
      c.fillStyle=appearance.textColor;c.font='bold 30px Georgia';c.fillText(reference||'',center,y+h-85,Math.max(100,w-pad*2));c.font='20px Georgia';c.fillText('NTV · SALMOS · creer amar crear',center,y+h-44,Math.max(100,w-pad*2));renderStickers(true);syncFrames();clearTimeout(timer);timer=setTimeout(async()=>{try{const file=new File([await png(canvas)],safeName(reference||'Pasaje SALMOS')+'.png',{type:'image/png'});if(id!==turn||!dialog.open)return;latest=file;store.disabled=saving;send.disabled=save.disabled=false;status.textContent='La placa está lista para compartir con estos ajustes.';}catch(e){if(id===turn)status.textContent=e.message;}},100);
    }
    function update(){latest=null;syncFrames();try{localStorage.setItem('salmos-passage-wrapper',JSON.stringify(appearance));}catch{}store.disabled=send.disabled=save.disabled=true;const id=++turn;clearTimeout(timer);status.textContent='Preparando la placa…';void render(id).catch(e=>{if(id===turn)status.textContent=e.message;});}
    function nearestCenter(value,axis){const size=axis==='x'?stage.clientWidth:stage.clientHeight;return Math.abs(value-.5)*Math.max(1,size)<=5?.5:undefined;}
    function installFrame(el,kind){
      for(const key of ['nw','n','ne','e','se','s','sw','w']){
        const handle=button('',null,'passage-handle');handle.dataset.resize=key;
        handle.setAttribute('aria-label','Cambiar tamaño '+(kind==='image'?'del sticker ':'del versículo ')+key);el.append(handle);
      }
      const selectionRect=()=>kind==='image'?activeSticker?.rect:appearance.rect;
      el.onpointerdown=event=>{
        const rect=selectionRect();
        if(event.button!==0||picking||!rect)return;
        event.preventDefault();selected=kind;paintStickers();syncFrames();
        drag={id:event.pointerId,x:event.clientX,y:event.clientY,bounds:stage.getBoundingClientRect(),rect:{...rect},
          handle:event.target.dataset.resize||'',layer:kind==='image'?activeSticker:null};
        el.setPointerCapture(event.pointerId);guides.hidden=false;
      };
      el.onpointermove=event=>{
        if(drag?.id!==event.pointerId)return;
        const {rect:r,bounds,handle,layer}=drag,dx=(event.clientX-drag.x)/bounds.width,dy=(event.clientY-drag.y)/bounds.height;
        let next={...r};
        if(!handle){
          next.x=clamp(r.x+dx,0,1-r.w);next.y=clamp(r.y+dy,0,1-r.h);
          const cx=nearestCenter(next.x+r.w/2,'x'),cy=nearestCenter(next.y+r.h/2,'y');
          if(cx!==undefined)next.x=clamp(cx-r.w/2,0,1-r.w);
          if(cy!==undefined)next.y=clamp(cy-r.h/2,0,1-r.h);
        }else if(layer?.aspect){
          next=resizeStickerRect(r,handle,dx,dy,layer.aspect);
        }else{
          let left=r.x,top=r.y,right=r.x+r.w,bottom=r.y+r.h;
          const min=layer?.07:.2;
          if(handle.includes('w'))left=clamp(left+dx,0,right-min);
          if(handle.includes('e'))right=clamp(right+dx,left+min,1);
          if(handle.includes('n'))top=clamp(top+dy,0,bottom-min);
          if(handle.includes('s'))bottom=clamp(bottom+dy,top+min,1);
          next={x:left,y:top,w:right-left,h:bottom-top};
        }
        if(layer)layer.rect=next;else appearance.rect=next;
        update();
      };
      el.onpointerup=el.onpointercancel=()=>{drag=null;guides.hidden=true;};
      el.onkeydown=event=>{
        if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key))return;
        const rect=selectionRect();if(!rect)return;
        event.preventDefault();const step=event.shiftKey?.015:.003;
        rect.x=clamp(rect.x+(event.key==='ArrowLeft'?-step:event.key==='ArrowRight'?step:0),0,1-rect.w);
        rect.y=clamp(rect.y+(event.key==='ArrowUp'?-step:event.key==='ArrowDown'?step:0),0,1-rect.h);
        update();
      };
    }
    installFrame(frame,'text');installFrame(stickerFrame,'image');
    const contains=(r,x,y)=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h;
    function sampleArtwork(x,y){
      const sample=document.createElement('canvas');sample.width=sample.height=1;
      const context=sample.getContext('2d',{willReadFrequently:true});
      for(const {image,box} of [...paintedArtwork].reverse()){
        if(!contains(box,x,y))continue;
        context.clearRect(0,0,1,1);
        context.drawImage(image,(x-box.x)/box.w*image.width,(y-box.y)/box.h*image.height,1,1,0,0,1,1);
        const pixel=context.getImageData(0,0,1,1).data;
        if(pixel[3]>=10)return pixel;
      }
      return canvas.getContext('2d').getImageData(clamp(Math.floor(x),0,1199),clamp(Math.floor(y),0,1499),1,1).data;
    }
    stage.addEventListener('pointerdown',e=>{
      const bounds=stage.getBoundingClientRect(),x=(e.clientX-bounds.left)/bounds.width,y=(e.clientY-bounds.top)/bounds.height;
      if(!picking){
        if(e.button!==0)return;
        const handle=e.target.closest?.('[data-resize]');
        let target=handle?.closest('.passage-frame');
        if(!target){
          const candidates=mode==='sticker'?stickers.filter(layer=>contains(layer.rect,x,y)).reverse():[];
          const hit=candidates.find(layer=>layer.front)||
            (!contains(appearance.rect,x,y)?candidates[0]:null);
          if(hit){activeSticker=hit;target=stickerFrame;}
          else if(contains(appearance.rect,x,y))target=frame;
        }
        if(target){e.stopImmediatePropagation();target.onpointerdown(e);}
        return;
      }
      e.preventDefault();e.stopImmediatePropagation();
      const {input,trigger}=picking;
      picking=null;stage.classList.remove('picking-color');
      try{
        const pixel=sampleArtwork(x*1200,y*1500);
        applyColor(input,'#'+[...pixel].slice(0,3).map(n=>n.toString(16).padStart(2,'0')).join(''));
      }catch{status.textContent='No se pudo tomar ese color. Podés elegirlo con el selector.';}
      trigger.focus({preventScroll:true});
    },true);
    dialog.addEventListener('close',()=>{turn++;clearTimeout(timer);urls.forEach(url=>URL.revokeObjectURL(url));});
    async function loadDesignGallery(force=false){
      if(!options.loadBackgrounds)return;
      try{
        const items=await options.loadBackgrounds(force);
        if(!dialog.open)return;
        library=items.filter(asset=>asset.id!=='nina');
        let resolved=false;
        for(const asset of [art,...stickers.map(layer=>layer.asset)]){
          if(asset.src)continue;
          const match=library.find(item=>item.id===asset.id);
          if(match){Object.assign(asset,match);resolved=true;}
        }
        paintStickers();paintGalleries();refreshExpanded?.();
        if(resolved)update();
      }catch(error){
        galleryNotice='No se pudo abrir la galería de diseños. '+error.message;
        paintGalleries();refreshExpanded?.();
      }
    }
    void loadDesignGallery();
    const baseLoader=options.loadBaseBackgrounds||(()=>window.SalmosMarketingBridge?.backgrounds?.()||[]);
    Promise.resolve().then(baseLoader).then(items=>{
      if(!dialog.open)return;
      const existing=new Set(baseLibrary.map(asset=>asset.id));
      baseLibrary.push(...items.map(imageAsset).filter(asset=>!existing.has(asset.id)));
      const resolve=asset=>asset?.src?asset:baseLibrary.find(item=>item.id===asset?.id)||asset;
      art=resolve(art);
      background=resolve(background)||baseLibrary[0]||null;
      paintGalleries();refreshExpanded?.();
      if(art.id.startsWith('base-')||mode==='sticker'&&backgroundMode==='library')update();
    }).catch(error=>{
      galleryNotice='No se pudieron abrir las imágenes: '+error.message;
      paintGalleries();refreshExpanded?.();
    });
    paintStickers();paintGalleries();syncBackdrop();update();return dialog;
  }
  window.SalmosPassageEditor={open,gradient,gradientTypes,fitStickerRect,resizeStickerRect};
})();
