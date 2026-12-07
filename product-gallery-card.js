/* Product details and the downloadable multi-view sheet. */
(() => {
  'use strict';

  function details(product,{fit=product.fit,description=product.short_description,color}={}){
    const cut=String(fit||'').trim();
    const colors=color?[color]:[...new Set((product.variants||[]).filter(item=>item.active!==0).map(item=>item.color).filter(Boolean))];
    const fields=[
      cut&&(/^corte\s/i.test(cut)?cut:'Corte '+cut),
      ...String(description||'').split('·').map(part=>part.trim()),
      colors.length&&(colors.length===1?'Color ':'Colores ')+colors.join(', ')
    ].filter(Boolean);
    const normalized=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
    return fields.filter((value,index)=>fields.findIndex(field=>normalized(field)===normalized(value))===index).join(' · ');
  }

  function wrappedLines(ctx,text,width){
    const lines=[];
    for(const paragraph of String(text||'').split('\n')){
      let line='';
      for(const word of paragraph.split(/\s+/).filter(Boolean)){
        const next=line?line+' '+word:word;
        if(ctx.measureText(next).width<=width){line=next;continue;}
        if(line)lines.push(line);
        line='';
        for(const letter of word){
          if(line&&ctx.measureText(line+letter).width>width){lines.push(line);line='';}
          line+=letter;
        }
      }
      if(line)lines.push(line);
    }
    return lines;
  }

  async function draw(canvas,{images,title,verse,reference,details,price,styles={},background}){
    if(!images.length)throw Error('Elegí al menos una vista.');
    const columns=Math.min(2,images.length),width=columns===1?1080:1800,padding=36,gap=22;
    const cell=(width-2*padding-gap*(columns-1))/columns;
    const sizes=columns===1
      ?{title:62,verse:57,reference:46,details:41,price:63}
      :{title:76,verse:72,reference:58,details:50,price:83};
    const fonts=Object.fromEntries(Object.entries(sizes).map(([key,size])=>{
      const style=styles[key];
      const italic=key==='verse'?'italic':'normal';
      const weight=key==='details'?500:key==='verse'?600:700;
      const fallback=key==='details'||key==='price'?'system-ui':'Georgia';
      return [key,`${italic} ${weight} ${size}px ${style?.fontFamily||fallback}`];
    }));
    if(document.fonts?.load){
      await Promise.allSettled(Object.entries({title,verse,reference,details,price}).map(([key,value])=>document.fonts.load(fonts[key],value||'SALMOS')));
    }
    const ctx=canvas.getContext('2d'),widthOf=image=>image.naturalWidth||image.width,heightOf=image=>image.naturalHeight||image.height;
    const rows=[];
    for(let i=0;i<images.length;i+=columns){
      const photos=images.slice(i,i+columns);
      const height=Math.min(cell*1.25,Math.max(...photos.map(image=>cell*heightOf(image)/widthOf(image))));
      rows.push({photos,height});
    }
    const captionInset=columns===1?40:56;
    const blocks=[];
    for(const [key,value] of Object.entries({title,verse,reference,details,price})){
      ctx.font=fonts[key];
      const lines=wrappedLines(ctx,value,width-2*(padding+captionInset));
      if(lines.length)blocks.push({key,lines,height:Math.ceil(sizes[key]*1.21)});
    }
    const heading=blocks[0]?.key==='title'?blocks.shift():null;
    const headerHeight=heading?heading.height*heading.lines.length+2*padding:padding;
    const captionGap=22,captionHeight=blocks.length
      ?2*captionInset+blocks.reduce((sum,block)=>sum+block.lines.length*block.height,0)+captionGap*(blocks.length-1)
      :0;
    const photosHeight=rows.reduce((sum,row)=>sum+row.height+gap,0);
    const height=Math.ceil(headerHeight+photosHeight+captionHeight+padding);
    if(width*height>64000000||height>16384)throw Error('Hay demasiadas fotos para una sola imagen.');
    canvas.width=width;canvas.height=height;
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    ctx.fillStyle='#20160e';ctx.fillRect(0,0,width,height);
    await background?.(ctx,canvas);
    ctx.textBaseline='top';
    function write(block,x,y,color){
      ctx.font=fonts[block.key];ctx.fillStyle=color;
      for(const line of block.lines){ctx.fillText(line,x,y);y+=block.height;}
      return y;
    }
    if(heading){
      ctx.fillStyle='#21170f';ctx.fillRect(0,0,width,headerHeight-gap);
      ctx.textAlign='left';write(heading,padding,padding-6,'#fff5e2');
    }
    let y=headerHeight;
    for(const {photos,height:rowHeight} of rows){
      const rowX=padding+(columns-photos.length)*(cell+gap)/2;
      photos.forEach((image,index)=>{
        const scale=Math.min(cell/widthOf(image),rowHeight/heightOf(image));
        const w=widthOf(image)*scale,h=heightOf(image)*scale;
        ctx.drawImage(image,rowX+index*(cell+gap)+(cell-w)/2,y+(rowHeight-h)/2,w,h);
      });
      y+=rowHeight+gap;
    }
    if(blocks.length){
      ctx.fillStyle='#fff6e4';
      ctx.beginPath();
      ctx.roundRect(padding,y,width-2*padding,captionHeight,28);
      ctx.fill();
      y+=captionInset;
      ctx.textAlign='center';
      const ink={verse:'#2b1e14',reference:'#69400e',details:'#39291e',price:'#633900'};
      for(const block of blocks)y=write(block,width/2,y,ink[block.key])+captionGap;
    }
    return canvas;
  }

  function photoKey(photo){return String(photo.id||photo.url);}
  function selectedPhotos(photos,selection){
    return selection?photos.filter(photo=>selection.has(photoKey(photo))):photos;
  }

  window.SalmosProductGalleryCard={draw,details,photoKey,selectedPhotos};
})();
