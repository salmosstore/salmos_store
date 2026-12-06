"""Render an ACE proposal, separate a mix or arrange a sampled base."""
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
from music_worker import memory_error_status

MEMORY_RESERVE = 128 * 1024**2


def available_windows_commit():
    if sys.platform != 'win32':
        return None

    class MemoryStatus(ctypes.Structure):
        _fields_=[('size',ctypes.c_uint32),('load',ctypes.c_uint32),
                  ('physical',ctypes.c_uint64),('available_physical',ctypes.c_uint64),
                  ('commit_limit',ctypes.c_uint64),('available_commit',ctypes.c_uint64),
                  ('virtual',ctypes.c_uint64),('available_virtual',ctypes.c_uint64),
                  ('extended',ctypes.c_uint64)]

    usage=MemoryStatus()
    usage.size=ctypes.sizeof(usage)
    if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(usage)):
        return usage.available_commit
    return None


def read_ace_status(folder):
    try:
        return json.loads((folder/'status.json').read_text(encoding='utf-8'))
    except (OSError,ValueError):
        return {}


def run_ace(root, ace, log_path, env, report):
    command=[str(root/'python_embeded/python.exe'),'-X','faulthandler',
             str(Path(__file__).with_name('music_worker.py')),str(root),str(ace)]
    previous={}
    low_memory_since=None
    with log_path.open('wb') as log:
        with subprocess.Popen(command,cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT) as process:
            while process.poll() is None:
                status=read_ace_status(ace)
                if status and status!=previous:
                    report(status.get('message','Generando la propuesta con IA…'),.03+.47*status.get('progress',0))
                    previous=status
                available=available_windows_commit()
                if previous.get('enginePhase')=='model' and available is not None and available<MEMORY_RESERVE:
                    now=time.monotonic()
                    if low_memory_since is None:
                        low_memory_since=now
                    elif now-low_memory_since>=2:
                        log.write(b'\n[SALMOS] Windows commit almost exhausted while loading the model.\n')
                        log.flush()
                        process.terminate()
                        return memory_error_status('',0xc000012d)
                else:
                    low_memory_since=None
                time.sleep(.4)
    status=read_ace_status(ace)
    if status.get('state')=='error':
        return status
    if process.returncode or status.get('state')!='done':
        with log_path.open('rb') as log:
            end=log.seek(0,os.SEEK_END)
            log.seek(max(0,end-16384))
            detail=log.read().decode('utf-8',errors='replace')
        memory=memory_error_status(detail,process.returncode)
        if memory:
            return memory
        code=f'0x{process.returncode&0xffffffff:08X}' if process.returncode else 'sin resultado'
        return {'state':'error','message':'El motor de música se cerró ('+code+'). El detalle quedó en ace.log.','progress':0}
    return status


def run(folder):
    folder=Path(folder);request=json.loads((folder/'production-request.json').read_text(encoding='utf-8'))
    def finish(value):
        staged=folder/'production-status.tmp'
        staged.write_text(json.dumps(value,ensure_ascii=False),encoding='utf-8')
        for attempt in range(4):
            try:
                staged.replace(folder/'production-status.json')
                return
            except PermissionError:
                if attempt==3:
                    raise
                time.sleep(.05)
    def report(message,progress):
        finish({'state':'running','message':message,'progress':progress})
    try:
        source=folder/'input.wav';mode=request['mode'];actual=duration(source)
        tempo_estimated=False
        if mode=='follow':
            report('Agregando el instrumento con el pulso de la capa elegida…',.25)
            filename='follow.flac'
            detail=follow_layer(source,folder/filename,request['instrument'],Path(__file__).with_name('instrumentos.zip'),request.get('bpm'),request.get('key'),request.get('events'))
            layers=[{**detail,'file':filename,'key':'follow','name':request.get('name','Instrumento añadido')}]
        elif mode=='backing':
            from accompaniment import render_sampled_layers
            layers,request['bpm'],tempo_estimated=render_sampled_layers(
                source,folder,Path(__file__).with_name('instrumentos.zip'),ffmpeg_path(),request['style'],report)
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
                status=run_ace(root,ace,folder/'ace.log',env,report)
                if status.get('state')!='done':
                    finish(status)
                    return 1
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
                  'duration':actual,'layers':layers,'mode':mode,'bpm':request.get('bpm'),'tempoEstimated':tempo_estimated}
        (folder/'layers.json').write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf-8')
        finish({'state':'done','message':'Propuesta lista en capas. Todavía no está guardada como prueba.','progress':1,'manifest':manifest})
    except Exception as error:
        traceback.print_exc()
        finish(memory_error_status(error) or {'state':'error','message':str(error)[:600],'progress':0})
        return 1
    return 0


if __name__=='__main__':
    sys.exit(run(Path(sys.argv[1]).resolve()))
