"""One explicit production job: ACE proposal, then real AI instrument layers."""
from __future__ import annotations
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time
import traceback
import faulthandler
if sys.platform=='win32':
    import ctypes
    ctypes.windll.kernel32.SetErrorMode(0x0001|0x0002)
faulthandler.enable()
from production_tools import split_layers, follow_layer, duration, ffmpeg, ffmpeg_path, balance_generated_layers, fit_generated_layer


def run(folder):
    folder=Path(folder);request=json.loads((folder/'production-request.json').read_text(encoding='utf-8'))
    def report(message,progress):
        staged=folder/'production-status.tmp'
        staged.write_text(json.dumps({'state':'running','message':message,'progress':progress},ensure_ascii=False),encoding='utf-8')
        staged.replace(folder/'production-status.json')
    def finish(value):
        (folder/'production-status.json').write_text(json.dumps(value,ensure_ascii=False),encoding='utf-8')
    try:
        source=folder/'input.wav';mode=request['mode'];actual=duration(source)
        if mode=='follow':
            report('Agregando el instrumento con el pulso de la capa elegida…',.25)
            filename='follow.flac'
            detail=follow_layer(source,folder/filename,request['instrument'],Path(__file__).with_name('instrumentos.zip'),request.get('bpm'),request.get('key'),request.get('events'))
            layers=[{**detail,'file':filename,'key':'follow','name':request.get('name','Instrumento añadido')}]
        else:
            if mode=='generate':
                root=Path(request['aceRoot']);ace=folder/'ace';ace.mkdir()
                shutil.copyfile(source,ace/'referencia.wav')
                from accompaniment import analyse
                timing=analyse(source,folder/'analisis-voz.wav',ffmpeg_path(),bpm=request.get('bpm'))
                request['bpm']=timing['bpm']
                payload={'name':'Propuesta de instrumentos','caption':request['caption'],
                         'lyrics':'','instrumental':True,'voice':'auto','duration':max(10,actual),
                         'reference':{'uploaded':True,'kind':'production'},'referenceDuration':actual,
                         'productionInstrumental':True,'productionTask':'complete','bpm':request.get('bpm'),'seed':-1,
                         'style':request.get('style','rock'),'saved':False}
                (ace/'request.json').write_text(json.dumps(payload),encoding='utf-8')
                env={**os.environ,'SALMOS_EDITOR_PYTHON':sys.executable,'PYTHONPATH':str(root),'PYTHONUTF8':'1'}
                with (folder/'ace.log').open('wb') as log:
                    process=subprocess.Popen([str(root/'python_embeded/python.exe'),'-X','faulthandler',str(Path(__file__).with_name('music_worker.py')),str(root),str(ace)],cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT)
                    while process.poll() is None:
                        try:
                            status=json.loads((ace/'status.json').read_text(encoding='utf-8'))
                            report(status.get('message','Generando la propuesta con IA…'),.03+.47*status.get('progress',0))
                        except (OSError,ValueError):pass
                        time.sleep(.35)
                status=json.loads((ace/'status.json').read_text(encoding='utf-8')) if (ace/'status.json').exists() else {}
                if process.returncode or status.get('state')!='done':
                    if status.get('state')=='error':raise RuntimeError(status.get('message') or 'El motor no pudo generar la propuesta.')
                    code=f'0x{process.returncode&0xffffffff:08X}' if process.returncode else 'sin resultado'
                    raise RuntimeError('El motor de música se cerró ('+code+'). No se generó una prueba. El detalle se conservó en ace.log.')
                source=ace/'cancion.wav'
            layers=split_layers(source,folder,request['models'],report)
            if mode=='generate':
                # The model's vocal stem is deliberately excluded. The user's
                # clean voice remains an independent, unchanged client-side layer.
                layers=[layer for layer in layers if layer['kind']!='voice']
            if not layers:raise RuntimeError('No se distinguieron instrumentos en el resultado. Tu audio se conservó.')
            if mode=='generate':
                for layer in layers:fit_generated_layer(folder/layer['file'],actual,request.get('bpm') or 120)
                layers=balance_generated_layers(layers,folder,folder/'input.wav')
                if not layers:raise RuntimeError('El resultado no contiene instrumentos audibles. No se guardó una prueba vacía; tu voz está intacta.')
            for layer in layers:layer['duration']=actual
        manifest={'format':'SALMOS_PRODUCTION_LAYERS','version':1,'style':request.get('style',''),
                  'duration':actual,'layers':layers,'mode':mode,'bpm':request.get('bpm')}
        (folder/'layers.json').write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf-8')
        finish({'state':'done','message':'Propuesta lista en capas. Todavía no está guardada como prueba.','progress':1,'manifest':manifest})
    except Exception as error:
        traceback.print_exc();finish({'state':'error','message':str(error)[:600],'progress':0});return 1
    return 0


if __name__=='__main__':
    sys.exit(run(Path(sys.argv[1]).resolve()))
