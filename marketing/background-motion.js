/* Transparent geometric movement; drawn identically in preview and export. */
(() => {
  const choices=[['blueprintFine','Plano fino'],['blueprintDepth','Plano en perspectiva'],['blueprintOrbit','Órbitas azules'],['blueprintDiagonal','Plano diagonal'],['blueprintGolden','Plano dorado'],['blueprintWhite','Plano blanco'],['blueprintRose','Plano rosa'],['blueprintDots','Puntos conectados'],['blueprintHex','Celdas geométricas'],['blueprintTopo','Curvas de plano'],['blueprintScan','Barrido suave'],['blueprintFrames','Marcos flotantes']];
  const ids=new Set(choices.map(([id])=>id));
  function paint(c,id,t,W,H){if(!ids.has(id))return false;c.save();c.lineWidth=1.4;
    const color=id==='blueprintGolden'?'#f5cd78':id==='blueprintRose'?'#f4b4d6':id==='blueprintWhite'?'#f4f8ff':'#76c9f2';
    c.strokeStyle=color+'62';c.fillStyle=color+'55';const offset=t*10%72;
    if(['blueprintFine','blueprintGolden','blueprintWhite','blueprintRose','blueprintDiagonal'].includes(id)){
      if(id==='blueprintDiagonal'){c.translate(W/2,H/2);c.rotate(Math.PI/6);c.translate(-W/2,-H/2);}
      const spacing=id==='blueprintFine'?42:72;c.lineWidth=id==='blueprintFine'?.8:1.3;
      for(let x=-H;x<W+H;x+=spacing){c.beginPath();c.moveTo(x+offset,-H);c.lineTo(x+offset,H*2);c.stroke();}
      for(let y=-H;y<H*2;y+=spacing){c.beginPath();c.moveTo(-H,y+offset);c.lineTo(W+H,y+offset);c.stroke();}
      c.strokeStyle=color+'88';c.lineWidth=2;for(let i=0;i<3;i++){const k=(i+1)*.14;c.strokeRect(W*k+Math.sin(t*.2+i)*8,H*k,W*(1-2*k),H*(1-2*k));}
    }else if(id==='blueprintDepth'){
      const van={x:W/2+Math.sin(t*.15)*W*.05,y:H*.4};for(let i=-8;i<=8;i++){c.beginPath();c.moveTo(van.x,van.y);c.lineTo(W/2+i*W*.18,H);c.stroke();}
      for(let i=0;i<14;i++){const p=((i/14+t*.028)%1)**2,y=van.y+p*(H-van.y);c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke();}
      c.globalAlpha=.45;c.beginPath();c.moveTo(0,van.y);c.lineTo(W,van.y);c.stroke();
    }else if(id==='blueprintOrbit'){
      for(let i=0;i<7;i++){const r=W*(.15+i*.1);c.save();c.translate(W*.5,H*.5);c.rotate(t*.035+i*.2);c.beginPath();c.ellipse(0,0,r,r*1.45,0,0,Math.PI*2);c.stroke();const a=t*.15+i*1.4;c.beginPath();c.arc(Math.cos(a)*r,Math.sin(a)*r*1.45,3.5,0,Math.PI*2);c.fill();c.restore();}
    }else if(id==='blueprintDots'){
      const points=[];for(let i=0;i<36;i++)points.push({x:(i%6+.5)*W/6+Math.sin(t*.17+i)*12,y:(Math.floor(i/6)+.5)*H/6+Math.cos(t*.14+i)*12});
      points.forEach((p,i)=>{for(const j of [i+1,i+6])if(points[j]&&(j%6!==0||j===i+6)){c.beginPath();c.moveTo(p.x,p.y);c.lineTo(points[j].x,points[j].y);c.stroke();}c.beginPath();c.arc(p.x,p.y,3,0,7);c.fill();});
    }else if(id==='blueprintHex'){
      const r=55,dy=Math.sqrt(3)*r;for(let column=-1;column<W/(r*1.5)+1;column++)for(let row=-1;row<H/dy+1;row++){const x=column*r*1.5+(t*5%82.5),y=row*dy+(column%2)*dy/2;c.beginPath();for(let i=0;i<6;i++){const a=i*Math.PI/3;i?c.lineTo(x+r*Math.cos(a),y+r*Math.sin(a)):c.moveTo(x+r*Math.cos(a),y+r*Math.sin(a));}c.closePath();c.stroke();}
    }else if(id==='blueprintTopo'){
      for(let i=0;i<22;i++){c.beginPath();for(let x=-10;x<=W+10;x+=12){const y=i*H/20+Math.sin(x/W*6+i*.2+t*.12)*30+Math.cos(x/W*3-t*.1)*25;x<0?c.moveTo(x,y):c.lineTo(x,y);}c.stroke();}
    }else if(id==='blueprintScan'){
      const y=(t*35%(H+220))-110,g=c.createLinearGradient(0,y-110,0,y+110);g.addColorStop(0,color+'00');g.addColorStop(.5,color+'25');g.addColorStop(1,color+'00');c.fillStyle=g;c.fillRect(0,Math.max(0,y-110),W,220);for(let i=0;i<7;i++){c.beginPath();c.moveTo(W*.1,i*H/6);c.lineTo(W*.9,i*H/6);c.stroke();}c.strokeStyle=color+'99';c.beginPath();c.moveTo(0,y);c.lineTo(W,y);c.stroke();
    }else if(id==='blueprintFrames'){
      for(let i=0;i<6;i++){const p=(i/6+t*.025)%1,inset=(1-p)*W*.47;c.globalAlpha=Math.sin(p*Math.PI)*.7;c.strokeRect(inset,H*.15+(1-p)*H*.28,W-2*inset,H*.7-(1-p)*H*.56);}
    }
    c.restore();return true;
  }
  window.SalmosBackgroundMotion={choices,paint};
})();
