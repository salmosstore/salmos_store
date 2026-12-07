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
from music_worker import PRODUCTION_MODEL, memory_error_status, production_checkpoint_ready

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


def gpu_for_automatic_ace(root):
    if not root or not production_checkpoint_ready(Path(root)/'checkpoints'/PRODUCTION_MODEL):
        return False
    binary=shutil.which('nvidia-smi')
    if not binary:
        return False
    try:
        result=subprocess.run([binary,'--query-gpu=memory.total,memory.free','--format=csv,noheader,nounits'],
                              capture_output=True,text=True,check=True,timeout=4)
        total,free=map(int,result.stdout.splitlines()[0].split(','))
        return total>=10*1024 and free>=8*1024
    except (OSError,ValueError,IndexError,subprocess.SubprocessError):
        return False


def run_ace(root, ace, log_path, env, report, startup_timeout=None):
    command=[str(root/'python_embeded/python.exe'),'-X','faulthandler',
             str(Path(__file__).with_name('music_worker.py')),str(root),str(ace)]
    previous={}
    last_update=time.monotonic()
    low_memory_since=None
    with log_path.open('wb') as log:
        with subprocess.Popen(command,cwd=root,env=env,stdout=log,stderr=subprocess.STDOUT) as process:
            while process.poll() is None:
                status=read_ace_status(ace)
                if status and status!=previous:
                    report(status.get('message','Generando la propuesta con IA…'),.03+.47*status.get('progress',0))
                    previous=status
                    last_update=time.monotonic()
                if startup_timeout and time.monotonic()-last_update>startup_timeout:
                    process.terminate()
                    return {'state':'error','message':'El motor avanzado dejó de responder.','errorCode':'ace_timeout','progress':0}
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


def generate_ace_layers(request,folder,source,actual,report,automatic=False):
    from accompaniment import analyse
    if not request.get('aceRoot'):
        raise RuntimeError('Para acompañar este género, abrí el motor ACE-Step desde el iniciador.')
    root=Path(request['aceRoot']);ace=folder/'ace';ace.mkdir()
    shutil.copyfile(source,ace/'referencia.wav')
    timing=analyse(source,folder/'analisis-voz.wav',ffmpeg_path(),bpm=request.get('bpm'))
    request['bpm']=timing['bpm']
    payload={'name':'Propuesta de instrumentos','caption':request['caption'],
             'lyrics':'','instrumental':True,'voice':'auto','duration':max(10,actual),
             'reference':{'uploaded':True,'kind':'production'},'referenceDuration':actual,
             'productionInstrumental':True,'productionTask':'complete','bpm':request.get('bpm'),'seed':-1,
             'style':request.get('style','rock'),'saved':False}
    (ace/'request.json').write_text(json.dumps(payload),encoding='utf-8')
    env={**os.environ,'SALMOS_EDITOR_PYTHON':sys.executable,'PYTHONPATH':str(root),'PYTHONUTF8':'1'}
    status=run_ace(root,ace,folder/'ace.log',env,report,startup_timeout=120 if automatic else None)
    if status.get('state')!='done':
        return None,status
    # The recording remains separate from the generated instruments.
    layers=[layer for layer in split_layers(ace/'cancion.wav',folder,request['models'],report) if layer['kind']!='voice']
    for layer in layers:fit_generated_layer(folder/layer['file'],actual,request.get('bpm') or 120)
    layers=balance_generated_layers(layers,folder,source)
    if not layers:
        raise RuntimeError('El modelo avanzado no devolvió instrumentos audibles.')
    return layers,None


def read_refrain_timing(request, source, report):
    cache = request.get('transcriptionCache')
    if not cache or not Path(cache).is_dir() or not request.get('editorPython'):
        return []
    report('Buscando las entradas del estribillo en tu voz…', .08)
    try:
        result = subprocess.run([request['editorPython'], str(Path(__file__).with_name('pop_rock.py')),
                                 '--transcribe', str(source), cache, request.get('refrain', '')],
                                capture_output=True, text=True, encoding='utf-8', check=True, timeout=105)
        return json.loads(result.stdout)
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        print('Transcripción local no disponible para esta propuesta:', error, flush=True)
        return []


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
        arrangement=None
        from accompaniment import STYLES, render_sampled_layers
        automatic_backing=mode=='auto' and request.get('style') in STYLES
        if mode=='auto':
            mode='backing' if automatic_backing and (request.get('style')=='rock' or not gpu_for_automatic_ace(request.get('aceRoot'))) else 'generate'
        if mode=='generate':
            try:
                layers,failure=generate_ace_layers(request,folder,source,actual,report,automatic=automatic_backing)
            except Exception as error:
                traceback.print_exc()
                failure=memory_error_status(error) or {'state':'error','message':str(error)[:600],'progress':0}
            if failure:
                if not automatic_backing:
                    finish(failure)
                    return 1
                report('Preparando el acompañamiento local en esta misma prueba…',.14)
                mode='backing'
        if mode=='follow':
            report('Agregando el instrumento con el pulso de la capa elegida…',.25)
            filename='follow.flac'
            detail=follow_layer(source,folder/filename,request['instrument'],Path(__file__).with_name('instrumentos.zip'),request.get('bpm'),request.get('key'),request.get('events'))
            layers=[{**detail,'file':filename,'key':'follow','name':request.get('name','Instrumento añadido')}]
        elif mode=='backing':
            instruments=Path(__file__).with_name('instrumentos.zip')
            if request.get('style')=='rock':
                from pop_rock import render_pop_rock
                words=read_refrain_timing(request,source,report)
                layers,request['bpm'],tempo_estimated,arrangement=render_pop_rock(
                    source,folder,instruments,ffmpeg_path(),report,request.get('variant',0),words,
                    request.get('refrain',''),request.get('refrainStart'),request.get('bpm'))
            else:
                layers,request['bpm'],tempo_estimated=render_sampled_layers(
                    source,folder,instruments,ffmpeg_path(),request['style'],report,request.get('variant',0))
        elif mode=='split':
            layers=split_layers(source,folder,request['models'],report,preserve_mix=True)
            if not layers:raise RuntimeError('No se distinguieron instrumentos en el resultado. Tu audio se conservó.')
        if mode in ('generate','split'):
            for layer in layers:layer['duration']=actual
        manifest={'format':'SALMOS_PRODUCTION_LAYERS','version':1,'style':request.get('style',''),
                  'duration':actual,'layers':layers,'mode':mode,'bpm':request.get('bpm'),'tempoEstimated':tempo_estimated}
        if arrangement:
            manifest['arrangement']=arrangement
        (folder/'layers.json').write_text(json.dumps(manifest,ensure_ascii=False),encoding='utf-8')
        finish({'state':'done','message':'Propuesta lista en capas. Todavía no está guardada como prueba.','progress':1,'manifest':manifest})
    except Exception as error:
        traceback.print_exc()
        finish(memory_error_status(error) or {'state':'error','message':str(error)[:600],'progress':0})
        return 1
    return 0


if __name__=='__main__':
    sys.exit(run(Path(sys.argv[1]).resolve()))
