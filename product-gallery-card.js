/* The same multi-view sheet is shown in the product gallery and exported from Admin. */
(() => {
  'use strict';
  function wrappedLines(ctx,text,width){
    const lines=[];
    for(const paragraph of String(text||'').split('\n')){
      let line='';
      for(const word of paragraph.split(/\s+/).filter(Boolean)){
        const next=line?line+' '+word:word;
        if(line&&ctx.measureText(next).width>width){lines.push(line);line=word;}
        else line=next;
      }
      if(line)lines.push(line);
    }
    return lines;
  }
  async function draw(canvas,{images,title,verse,reference,details,price,styles,background}){
    const font=(style,size)=>`${style.fontStyle||'normal'} ${style.fontWeight||'400'} ${size}px ${style.fontFamily||'Georgia'}`;
    const sizes={title:54,verse:34,reference:28,details:24,price:48};
    const fonts=Object.fromEntries(Object.entries(sizes).map(([key,size])=>[key,font(styles[key],size)]));
    if(document.fonts?.load)await Promise.all(Object.values(fonts).map(value=>document.fonts.load(value,title||'SALMOS'))).catch(()=>{});
    const columns=Math.min(2,images.length),width=columns===1?1080:1800,padding=36,gap=24;
    const cell=(width-2*padding-gap*(columns-1))/columns,ctx=canvas.getContext('2d');
    const sourceWidth=img=>img.naturalWidth||img.width,sourceHeight=img=>img.naturalHeight||img.height;
    const rows=[];
    for(let i=0;i<images.length;i+=columns){
      rows.push(Math.max(...images.slice(i,i+columns).map(image=>cell*sourceHeight(image)/sourceWidth(image))));
    }
    const text={title,verse,reference,details};
    const lines=Object.fromEntries(Object.entries(text).map(([key,value])=>{
      ctx.font=fonts[key];
      return [key,wrappedLines(ctx,value,width-2*padding-(key==='title'?0:40))];
    }));
    const header=2*padding+65*lines.title.length;
    const height=header+rows.reduce((total,row)=>total+row+gap,0)+51*lines.verse.length+42*lines.reference.length+36*lines.details.length+156;
    if(width*height>64000000||height>16384)throw Error('Hay demasiadas fotos para una sola imagen.');
    canvas.width=width;canvas.height=Math.ceil(height);
    ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
    await background?.(ctx,canvas);
    ctx.textAlign='left';ctx.fillStyle=styles.title.color;ctx.font=fonts.title;
    lines.title.forEach((line,index)=>ctx.fillText(line,padding,padding+54+index*65));
    let y=header;
    for(const [row,h] of rows.entries()){
      for(let col=0;col<columns;col++){
        const image=images[row*columns+col];if(!image)continue;
        const scale=Math.min(cell/sourceWidth(image),h/sourceHeight(image));
        const w=sourceWidth(image)*scale,drawHeight=sourceHeight(image)*scale;
        ctx.drawImage(image,padding+col*(cell+gap)+(cell-w)/2,y+(h-drawHeight)/2,w,drawHeight);
      }
      y+=h+gap;
    }
    ctx.textAlign='center';
    for(const [key,lineHeight] of [['verse',51],['reference',42],['details',36]]){
      ctx.fillStyle=styles[key].color;ctx.font=fonts[key];ctx.globalAlpha=key==='details'?.65:1;
      for(const line of lines[key]){y+=lineHeight;ctx.fillText(line,width/2,y,width-2*padding);}
    }
    ctx.globalAlpha=1;ctx.fillStyle=styles.price.color;ctx.font=fonts.price;
    ctx.fillText(price,width/2,y+80,width-2*padding);
    return canvas;
  }
  window.SalmosProductGalleryCard={draw};
})();
