"""HTTP endpoints for explicit, cancelable production drafts and saved layers."""
from __future__ import annotations
import io
import json
import math
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import uuid
import zipfile
from production_tools import MAX_ARCHIVE, unpack_project, render_project, prepared, python_path, model_directory

JOBS={}
LOCK=threading.RLock()
CANCELLED={}


def is_busy():
    with LOCK:return any(job['process'].poll() is None for job in JOBS.values())


def status(ctx, identifier=None):
    with LOCK:
        if identifier is None:
            running=next((key for key,value in JOBS.items() if value['process'].poll() is None),None)
            if not running:return None
            identifier=running
        folder=draft_folder(ctx,identifier)
        try:result=json.loads((folder/'production-status.json').read_text(encoding='utf-8'))
        except (OSError,ValueError):result={'state':'running','message':'Preparando la producción…','progress':0}
        job=JOBS.get(identifier)
        if job and job['process'].poll() is not None and result['state']=='running':
            memory=ctx.memory_error_status
            result=(memory(error_log(ctx,identifier)['text'],job['process'].returncode) if memory else None) or {
                'state':'error','message':'La producción se interrumpió. El original se conservó.','progress':0}
        result['id']=identifier
        return result


def draft_folder(ctx, identifier):
    if not re.fullmatch(r'[a-f0-9]{32}',identifier):raise ValueError('La prueba no es válida.')
    return ctx.DATA/'.production-drafts'/identifier


def read_upload(handler, limit=MAX_ARCHIVE):
    size=int(handler.headers.get('Content-Length','0'))
    if not 0<size<=limit:raise ValueError('El archivo de la producción supera el tamaño permitido.')
    chunks=[];remaining=size
    while remaining:
        chunk=handler.rfile.read(min(1048576,remaining))
        if not chunk:raise ValueError('Se interrumpió la carga de la producción.')
        chunks.append(chunk);remaining-=len(chunk)
    return b''.join(chunks)


def start(ctx, handler):
    query=urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    mode=query.get('mode',['generate'])[0]
    if mode not in ('auto','generate','backing','split','follow'):raise ValueError('Elegí una operación de producción.')
    style=query.get('style',['rock'])[0][:32]
    identifier=query.get('id',[uuid.uuid4().hex])[0]
    folder=draft_folder(ctx,identifier)
    with ctx.LOCK,LOCK:
        if identifier in CANCELLED:return {'id':identifier,'state':'cancelled','message':'Producción cancelada.','progress':0}
        if folder.is_dir():return status(ctx,identifier)
        if ctx.busy() or ctx.VOICE_LOCK.locked():raise RuntimeError('Esperá a que termine el otro pedido de audio.')
        if not prepared(ctx.DATA):raise RuntimeError('Abrí el iniciador actualizado para preparar las capas de producción.')
        root=ctx.ace_root() if mode=='generate' or mode=='auto' and style!='rock' else None
        if mode=='generate' and not root:raise RuntimeError('No se encontró ACE-Step para generar la propuesta.')
        if root:
            external_busy=ctx.external_engine_busy()
            missing=ctx.missing_checkpoints(root) if ctx.missing_checkpoints else []
            if mode=='generate' and external_busy:raise RuntimeError('Cerrá la ventana aparte del motor y dejá abierto el iniciador SALMOS.')
            if mode=='generate' and missing:raise RuntimeError('Faltan modelos de ACE-Step: '+', '.join(missing))
            if external_busy or missing:root=None
        folder.mkdir(parents=True,exist_ok=True)
        try:
            source=folder/'input.wav'
            ctx.read_wav_upload(handler,source,ctx.MAX_REFERENCE_BYTES)
            duration=ctx.pcm_duration(source,minimum=.1)
            bpm=float(query['bpm'][0]) if query.get('bpm') else None
            if bpm is not None and not 30<=bpm<=240:raise ValueError('Revisá el ritmo.')
            request={'mode':mode,'style':style,
                     'caption':query.get('caption',['Pop rock, electric rhythm guitars, acoustic drum kit, clear steady backbeat, bass guitar'])[0][:1200],
                     'bpm':round(bpm) if bpm is not None else None,'models':str(model_directory(ctx.DATA)),
                     'aceRoot':str(root) if root else '', 'instrument':query.get('instrument',['kick'])[0],
                     'name':query.get('name',['Instrumento añadido'])[0][:100],
                     'variant':max(0,int(query.get('variant',['0'])[0]))%8}
            if style=='rock' and mode in ('auto','backing'):
                request['refrain']=query.get('refrain',[''])[0].strip()[:160]
                if query.get('refrainStart'):
                    mark=float(query['refrainStart'][0])
                    if not math.isfinite(mark) or not 0<=mark<duration:
                        raise ValueError('Marcá el estribillo dentro de la voz limpia.')
                    request['refrainStart']=mark
                request['editorPython']=sys.executable
                request['transcriptionCache']=str(ctx.DATA.parent/'modelos-transcripcion')
            if query.get('events'):
                events=json.loads(query['events'][0])
                if not isinstance(events,list) or len(events)>4000 or any(type(at) not in (int,float) or not 0<=at<=600 for at in events):raise ValueError('Revisá los tiempos de la capa de referencia.')
                request['events']=sorted(events)
            (folder/'production-request.json').write_text(json.dumps(request),encoding='utf-8')
            (folder/'production-status.json').write_text(json.dumps({'state':'running','message':'Preparando la producción…','progress':0}),encoding='utf-8')
            env={**os.environ,'PYTHONUTF8':'1','SALMOS_MUSIC_FFMPEG':ctx.ffmpeg_path() or ''}
            options={'creationflags':subprocess.CREATE_NEW_PROCESS_GROUP} if os.name=='nt' else {'start_new_session':True}
            with (folder/'production.log').open('wb') as log:
                process=subprocess.Popen([str(python_path(ctx.DATA)),str(Path(__file__).with_name('production_worker.py')),str(folder.resolve())],
                    cwd=str(Path(__file__).parent),env=env,stdout=log,stderr=subprocess.STDOUT,**options)
            JOBS[identifier]={'process':process,'folder':folder}
        except Exception:
            shutil.rmtree(folder,ignore_errors=True);raise
    return status(ctx,identifier)


def error_log(ctx,identifier):
    folder=draft_folder(ctx,identifier);saved=ctx.DATA/'.production-errors'/(identifier+'.json')
    if not folder.exists() and saved.exists():return json.loads(saved.read_text(encoding='utf-8'))
    chunks=[]
    for name in ('ace.log','production.log'):
        file=folder/name
        if file.exists():
            with file.open('rb') as stream:
                stream.seek(0,2);stream.seek(max(0,stream.tell()-32000));chunks.append(name+'\n'+stream.read().decode('utf-8',errors='replace'))
    return {'id':identifier,'text':'\n\n'.join(chunks)}


def cancel(ctx,identifier,discard=False):
    folder=draft_folder(ctx,identifier)
    with LOCK:
        CANCELLED[identifier]=time.monotonic()
        for key,created in list(CANCELLED.items()):
            if time.monotonic()-created>86400:CANCELLED.pop(key,None)
        job=JOBS.get(identifier)
        if job and job['process'].poll() is None:
            if os.name=='nt':
                subprocess.run(['taskkill','/PID',str(job['process'].pid),'/T','/F'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,check=False)
            else:
                try:os.killpg(job['process'].pid,signal.SIGTERM)
                except ProcessLookupError:pass
            try:job['process'].wait(timeout=5)
            except subprocess.TimeoutExpired:job['process'].kill()
        if folder.exists():
            if discard:
                logs=error_log(ctx,identifier)
                if logs['text']:
                    archive=ctx.DATA/'.production-errors';archive.mkdir(exist_ok=True)
                    (archive/(identifier+'.json')).write_text(json.dumps(logs,ensure_ascii=False),encoding='utf-8')
                shutil.rmtree(folder)
            else:(folder/'production-status.json').write_text(json.dumps({'state':'cancelled','message':'Producción cancelada.','progress':0}),encoding='utf-8')
        if discard:JOBS.pop(identifier,None)
    return {'cancelled':identifier,'discarded':discard}


def send_file(handler,path,mime):
    path=Path(path)
    if not path.is_file():raise ValueError('No se encontró el archivo de esta capa.')
    handler.send_response(200);handler.send_header('Content-Type',mime)
    handler.send_header('Content-Length',str(path.stat().st_size));handler.end_headers()
    try:
        with path.open('rb') as stream:shutil.copyfileobj(stream,handler.wfile)
    except ConnectionError:handler.close_connection=True


def get(ctx,handler,path):
    if not path.startswith('/api/music/production/'):return False
    try:
        parts=path.removeprefix('/api/music/production/').split('/')
        if len(parts)==2 and parts[0]=='jobs':
            folder=draft_folder(ctx,parts[1])
            if not folder.exists():raise ValueError('La prueba temporal ya no está disponible.')
            handler.json_response(status(ctx,parts[1]))
        elif len(parts)==2 and parts[0]=='logs':
            handler.json_response(error_log(ctx,parts[1]))
        elif len(parts)==3 and parts[0]=='files':
            folder=draft_folder(ctx,parts[1]);manifest=json.loads((folder/'layers.json').read_text(encoding='utf-8'))
            if parts[2] not in [layer['file'] for layer in manifest['layers']]:raise ValueError('Capa no válida.')
            send_file(handler,folder/parts[2],'audio/flac')
        elif len(parts)==2 and parts[0]=='project':
            draft_folder(ctx,parts[1]);send_file(handler,ctx.DATA/parts[1]/'production.zip','application/zip')
        else:raise ValueError('Acción de producción no disponible.')
    except (ValueError,OSError) as error:handler.json_response({'error':str(error)},404)
    return True


def post(ctx,handler,path,wan_busy=False):
    if not path.startswith('/api/music/production/'):return False
    try:
        parts=path.removeprefix('/api/music/production/').split('/')
        if parts==['start']:
            if wan_busy:raise RuntimeError('Esperá a que termine el movimiento de video.')
            handler.json_response(start(ctx,handler),202)
        elif len(parts)==2 and parts[0] in ('cancel','discard'):
            handler.json_response(cancel(ctx,parts[1],parts[0]=='discard'))
        elif parts==['mix']:
            payload=read_upload(handler)
            ctx.DATA.mkdir(parents=True,exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='.production-mix-',dir=ctx.DATA) as temp:
                folder=Path(temp);project=unpack_project(payload,folder);output=folder/'mix.wav'
                render_project(project,folder,output);send_file(handler,output,'audio/wav')
        elif len(parts)==2 and parts[0]=='commit':
            identifier=parts[1];draft_folder(ctx,identifier)
            query=urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
            parent_id=query.get('parent',[''])[0]
            if parent_id and not re.fullmatch(r'[a-f0-9]{32}',parent_id):raise ValueError('El original no es válido.')
            revision=int(query.get('revision',['0'])[0]);payload=read_upload(handler)
            ctx.DATA.mkdir(parents=True,exist_ok=True)
            with tempfile.TemporaryDirectory(prefix='.production-commit-',dir=ctx.DATA) as temp:
                work=Path(temp);project=unpack_project(payload,work/'sources-project');staged=work/'saved';staged.mkdir()
                render_project(project,work/'sources-project',staged/'cancion.wav')
                name=str(project.get('name','')).strip()
                if not name or len(name)>100:raise ValueError('Escribí un nombre de hasta 100 caracteres.')
                destination=ctx.DATA/identifier
                with ctx.LOCK:
                    existing=destination.is_dir()
                    previous=json.loads((destination/'request.json').read_text(encoding='utf-8')) if existing else {}
                    if existing and int(previous.get('editRevision',0))!=revision and (destination/'production.zip').is_file() and (destination/'production.zip').read_bytes()==payload:
                        handler.json_response({'id':identifier,'name':previous['name'],'saved':True,'request':previous,'duration':previous['duration']});return True
                    if existing and int(previous.get('editRevision',0))!=revision:raise ValueError('Esta prueba cambió en otra ventana. Volvé a abrirla.')
                    if not previous and parent_id:
                        try:previous=json.loads((ctx.DATA/parent_id/'request.json').read_text(encoding='utf-8'))
                        except FileNotFoundError:pass
                    request={**previous,'name':name,'duration':project['duration']/project.get('speed',1),
                        'saved':True,'audioEdit':True,'productionProject':True,'parentId':previous.get('parentId',parent_id),
                        'trialIndex':project.get('trialIndex',1),'trialGroup':project.get('trialGroup',identifier),
                        'style':project.get('style','rock'),'galleryStyle':project.get('style','rock'),
                        'lyrics':str(project.get('lyrics',''))[:3000],
                        'originalLyrics':str(project.get('originalLyrics') or previous.get('originalLyrics') or project.get('lyrics',''))[:3000],
                        'recognizedLyrics':str(project.get('recognizedLyrics') or '')[:16000],
                        'vocalRepaired':bool(project.get('vocalRepaired')),'voiceOnly':False,'recordedVoice':False,
                        'editRevision':revision+1,'backing':'ai-separated-stems','playbackRate':1}
                    root=query.get('uploadRootId',[''])[0]
                    if root and re.fullmatch(r'[a-f0-9]{32}',root):request.update(uploadRootId=root,origin='uploaded',recordedVoice=True)
                    original=destination/'cancion-original.wav'
                    if not original.is_file() and parent_id:original=ctx.DATA/parent_id/'cancion-original.wav'
                    if not original.is_file() and parent_id:original=ctx.DATA/parent_id/'cancion.wav'
                    if original.is_file():shutil.copyfile(original,staged/'cancion-original.wav');request['hasOriginal']=True
                    elif project.get('originalSource') in project['sources']:
                        from production_tools import ffmpeg,ffmpeg_path
                        original=work/'sources-project'/project['sources'][project['originalSource']]['file']
                        ffmpeg(ffmpeg_path(),'-i',original,'-ar','44100','-ac','2','-c:a','pcm_s24le',staged/'cancion-original.wav');request['hasOriginal']=True
                    (staged/'production.zip').write_bytes(payload)
                    (staged/'request.json').write_text(json.dumps(request,ensure_ascii=False),encoding='utf-8')
                    ctx.write_status(staged,{'state':'done','message':'Prueba guardada con sus capas','progress':1,'duration':request['duration']})
                    if existing:
                        for filename in ('pedido-original.json','lyrics-check.json','diagnostic.json'):
                            if (destination/filename).is_file():shutil.copyfile(destination/filename,staged/filename)
                        backup=work/'previous';destination.rename(backup)
                        try:staged.rename(destination)
                        except Exception:backup.rename(destination);raise
                    else:staged.rename(destination)
            handler.json_response({'id':identifier,'name':name,'saved':True,'request':request,'duration':request['duration']})
        elif len(parts)==2 and parts[0]=='project':
            draft_folder(ctx,parts[1]);destination=ctx.DATA/parts[1]
            if not (destination/'cancion.wav').is_file():raise ValueError('Guardá el audio de esta prueba antes de sus capas.')
            payload=read_upload(handler)
            with tempfile.TemporaryDirectory(prefix='.production-save-',dir=ctx.DATA) as temp:
                project=unpack_project(payload,Path(temp))
                staged=destination/'production.tmp';staged.write_bytes(payload);staged.replace(destination/'production.zip')
                request=json.loads((destination/'request.json').read_text(encoding='utf-8'))
                request.update(productionProject=True,trialIndex=project.get('trialIndex'),trialGroup=project.get('trialGroup'),
                               style=project.get('style') or request.get('style',''),saved=True)
                staged=destination/'request.tmp';staged.write_text(json.dumps(request,ensure_ascii=False),encoding='utf-8');staged.replace(destination/'request.json')
            handler.json_response({'saved':True,'id':parts[1],'productionProject':True})
        else:raise ValueError('Acción de producción no disponible.')
    except (ValueError,zipfile.BadZipFile) as error:handler.json_response({'error':str(error)},422)
    except Exception as error:handler.json_response({'error':'No se pudo completar la producción. '+str(error)},503)
    return True
