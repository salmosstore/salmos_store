/* Conversión de video en el navegador, con FFmpeg de un hilo. */
'use strict';

const coreURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/';
const assets = {
  script: { name: 'ffmpeg-core.js', integrity: 'sha384-sKfkiFtvUk+vexk+0EUhEh366190/4WpgUAsUvaxEfyg7+E1Zt5Y5hrsU808g8Q9' },
  wasm: { name: 'ffmpeg-core.wasm', integrity: 'sha384-U1VDhkPYrM3wTCT4/vjSpSsKqG/UjljYrYCI4hBSJ02svbCkxuCi6U6u/peg5vpW' }
};

async function codecAsset({name, integrity}) {
  const response = await fetch(coreURL+name,{integrity});
  if(!response.ok)throw Error('No se pudo cargar el conversor MP4. Volvé a intentar con conexión a internet.');
  return response;
}

self.onmessage=async({data:{video,compact,duration}})=>{
  try{
    const [script,wasm]=await Promise.all([codecAsset(assets.script),codecAsset(assets.wasm)]);
    const scriptURL=URL.createObjectURL(await script.blob());
    try{importScripts(scriptURL);}finally{URL.revokeObjectURL(scriptURL);}
    const core=await self.createFFmpegCore({wasmBinary:new Uint8Array(await wasm.arrayBuffer())});
    core.setLogger(()=>{});
    core.setProgress(({time})=>self.postMessage({progress:Math.min(1,Math.max(0,time/(duration*1000000)))}));
    core.FS.writeFile('input',new Uint8Array(video));
    const maxSize=12000000;
    const videoRate=Math.max(75000,Math.floor(9200000*8/(duration+1)-96000));
    function encode(reduced=false){
      const args=['-i','input','-map','0:v:0','-map','0:a:0?','-threads','1',
        '-c:v','libx264','-preset','ultrafast','-pix_fmt','yuv420p','-profile:v','baseline'];
      if(compact){
        const rate=Math.min(1400000,Math.floor(videoRate*(reduced ? .53 : 1)));
        args.push('-vf',`scale=trunc(min(iw\\,${reduced?360:540})/2)*2:-2,fps=24`,'-b:v',String(rate),
          '-maxrate',String(rate),'-bufsize',String(rate*2),'-c:a','aac','-b:a','96k');
      }else args.push('-crf','21','-c:a','aac','-b:a','160k');
      core.reset();
      const code=core.exec(...args,'-movflags','+faststart','-y','video.mp4');
      if(code!==0)throw Error('No se pudo crear el MP4. Podés volver a intentar o descargar WebM.');
      const result=core.FS.readFile('video.mp4');
      if(!result.length)throw Error('El MP4 quedó vacío. Volvé a intentar.');
      return result;
    }
    let output=encode();
    if(compact&&output.length>maxSize)output=encode(true);
    self.postMessage({video:output.buffer},[output.buffer]);
  }catch(error){self.postMessage({error:error.message||'No se pudo convertir el video a MP4.'});}
};
