"""Local ACE-Step jobs, Spanish transcription and saved WAV mixes for SALMOS."""
from __future__ import annotations

import filecmp
import importlib.util
import json
import hashlib
import io
import tempfile
import urllib.parse
import wave
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import uuid
import production_bridge
import production_tools
from pathlib import Path
from voice_tools import cleanup_voice, ffmpeg, ffmpeg_path, separate_voice, tempo_grid, replace_region

try:
    from music_worker import memory_error_status, missing_checkpoints
except ImportError:
    memory_error_status = None  # Older worker during an initiator update.
    missing_checkpoints = None
try:
    from music_worker import MAX_SONG_DURATION, SONG_API, minimum_lyric_duration, production_checkpoint_ready
except ImportError:
    SONG_API = 5 if missing_checkpoints else 4
    MAX_SONG_DURATION = 600

    def minimum_lyric_duration(lyrics, bpm):
        return 10

ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get('SALMOS_DATA', 'E:/SALMOS-IA-datos')) / 'musica'
MAX_REFERENCE_BYTES = MAX_SONG_DURATION * 48000 * 2 * 2 + 65536
LOCK = threading.RLock()
JOB = None
VOICE_LOCK = threading.Lock()
VOICE_STAGE = None


def ace_root():
    locations = [os.environ.get('SALMOS_ACE_STEP'), 'E:/ACE-Step-1.5', 'C:/ACE-Step-1.5']
    for location in filter(None, locations):
        root = Path(location)
        if (root / 'python_embeded/python.exe').is_file() and (root / 'acestep/handler.py').is_file():
            return root
    return None


def read_status(folder):
    try:
        return json.loads((folder / 'status.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {'state': 'running', 'message': 'Preparando música…', 'progress': 0}


def write_status(folder, status):
    temp = folder / 'status.tmp'
    temp.write_text(json.dumps(status, ensure_ascii=False), encoding='utf-8')
    temp.replace(folder / 'status.json')


def busy():
    with LOCK:
        return bool(JOB and JOB['process'].poll() is None) or production_bridge.is_busy()


def stopped_status(folder, exit_code):
    try:
        with (folder / 'motor.log').open('rb') as log:
            end = log.seek(0, os.SEEK_END)
            log.seek(max(0, end - 16_384))
            last_lines = log.read().decode('utf-8', errors='replace')
    except OSError:
        last_lines = ''
    memory = memory_error_status(last_lines, exit_code) if memory_error_status else None
    return memory or {'state': 'error', 'message': 'El motor se cerró. El detalle quedó en motor.log.', 'progress': 0}


def state(job_id=None):
    with LOCK:
        status = None
        if JOB and (job_id is None or job_id == JOB['id']):
            folder = JOB['folder']
            status = read_status(folder)
            exit_code = JOB['process'].poll()
            if exit_code is None and status.get('state') in ('done', 'error'):
                status = {'state': 'running', 'message': 'Terminando el pedido de audio…', 'progress': .99}
            elif exit_code is not None and status.get('state') not in ('done', 'error', 'cancelled'):
                (folder / 'referencia.wav').unlink(missing_ok=True)
                (folder / 'ritmo-ampliado.wav').unlink(missing_ok=True)
                status = stopped_status(folder, exit_code)
                write_status(folder, status)
        elif job_id and (DATA / job_id / 'status.json').is_file():
            folder = DATA / job_id
            status = read_status(folder)
            if status.get('state') == 'running':
                status = {'state': 'error', 'message': 'El iniciador se cerró antes de terminar la canción.', 'progress': 0}
        if status is not None:
            status['id'] = folder.name
            if job_id and status.get('state') == 'done':
                status['track'] = track_info(folder, status)
        root = ace_root()
        missing = missing_checkpoints(root) if root and missing_checkpoints else []
        return {'audioApi': 2, 'songApi': SONG_API,
                'musicReaderVersion': 1 if memory_error_status else 0, 'installed': bool(root), 'missingCheckpoints': missing,
                'transcription': importlib.util.find_spec('faster_whisper') is not None,
                'transcriptionStage': TRANSCRIPTION_STAGE, 'voiceStage': VOICE_STAGE, 'job': status,
                'backingReady': (ROOT / 'instrumentos.zip').is_file(),
                'productionModelReady':bool(root and SONG_API >= 23 and production_checkpoint_ready(root/'checkpoints'/'acestep-v15-base')),'productionReady':production_tools.prepared(DATA),'productionJob':production_bridge.status(sys.modules[__name__])}


def validate_request(data):
    if not isinstance(data, dict):
        raise ValueError('Pedido de música no válido.')
    caption = str(data.get('caption', '')).strip()
    lyrics = str(data.get('lyrics', ''))
    duration = None if data.get('duration') is None else float(data['duration'])
    voice = str(data.get('voice', 'auto'))
    instrumental = data.get('instrumental', False)
    reference = data.get('reference')
    with_recorded_voice = isinstance(reference, dict) and reference.get('kind') == 'voice'
    if not isinstance(instrumental, bool):
        raise ValueError('Elegí instrumental o con letra.')
    if not 5 <= len(caption) <= 1200 or len(lyrics) > 3000:
        raise ValueError('Revisá la descripción y la letra.')
    if duration is not None and not 10 <= duration <= MAX_SONG_DURATION:
        raise ValueError('Elegí una duración entre 10 segundos y 10 minutos.')
    bpm = data.get('bpm')
    if bpm is not None and (type(bpm) is not int or not 30 <= bpm <= 300):
        raise ValueError('Elegí un ritmo válido.')
    if voice not in ('auto', 'male', 'female'):
        raise ValueError('Elegí la voz.')
    if not instrumental and not with_recorded_voice and not re.search(r'[^\W_]', re.sub(r'\[[^\]\n]*\]', '', lyrics)):
        raise ValueError('Escribí la letra que querés cantar.')
    minimum_duration = 10 if instrumental or with_recorded_voice else minimum_lyric_duration(lyrics, bpm)
    if minimum_duration > MAX_SONG_DURATION:
        raise ValueError('A este tempo, la letra necesita más de 10 minutos. Subí el tempo o dividila en partes.')
    if duration is None:
        duration = 20 if instrumental else minimum_duration
    duration = max(minimum_duration, duration)
    seed = int(data.get('seed', -1))
    if not -1 <= seed <= 2147483647:
        raise ValueError('Semilla no válida.')
    instruments = data.get('instruments', [])
    if not isinstance(instruments, list) or len(instruments) > 16:
        raise ValueError('Revisá los instrumentos elegidos.')
    if reference is not None:
        if ((instrumental and not with_recorded_voice) or not isinstance(reference, dict)
                or not isinstance(reference.get('id'), str) or not 1 <= len(reference['id']) <= 128
                or type(reference.get('uploaded')) is not bool
                or (with_recorded_voice and (not reference['uploaded'] or instrumental))
                or (not reference['uploaded'] and not re.fullmatch(r'[a-f0-9]{32}', reference['id']))):
            raise ValueError('Elegí un ritmo válido y escribí la letra para cantar.')
        reference = {'id': reference['id'], 'name': str(reference.get('name', 'Ritmo'))[:100],
                     'uploaded': reference['uploaded'], 'kind': 'voice' if with_recorded_voice else 'beat'}
    return {'caption': caption, 'lyrics': lyrics, 'originalLyrics': lyrics, 'duration': duration, 'minimumDuration': minimum_duration, 'voice': voice, 'bpm': bpm,
            'reference': reference, 'versionOf': str(data.get('versionOf') or '')[:128],
            'mood': str(data.get('mood', 'joyful'))[:30], 'rhythm': str(data.get('rhythm', 'medium'))[:30],
            'instruments': [str(value)[:40] for value in instruments], 'saved': False,
            'instrumental': instrumental, 'style': str(data.get('style','house'))[:30], 'details': str(data.get('details',''))[:700], 'seed': seed, 'name': str(data.get('name', 'Mi canción'))[:100]}


def reference_inbox():
    return DATA / 'referencias-pendientes'


def pcm_duration(path, minimum=10, channels=(1,2), widths=(2,)):
    with wave.open(str(path), 'rb') as audio:
        if audio.getnchannels() not in channels or audio.getsampwidth() not in widths or not 8000 <= audio.getframerate() <= 48000:
            raise ValueError('El ritmo de referencia debe ser un WAV mono o estéreo de 16 bits.')
        frames = audio.getnframes()
        duration = frames / audio.getframerate()
        if not minimum <= duration <= MAX_SONG_DURATION:
            raise ValueError(f'Elegí un audio de entre {minimum:g} segundos y 10 minutos.')
        audio.setpos(frames - 1)
        if len(audio.readframes(1)) != audio.getnchannels() * audio.getsampwidth():
            raise ValueError('El audio de referencia está incompleto.')
        return duration


def read_wav_upload(handler, path, max_bytes=MAX_REFERENCE_BYTES):
    size = int(handler.headers.get('Content-Length', '0'))
    if handler.headers.get('Content-Type', '').split(';')[0] != 'audio/wav' or not 44 < size <= max_bytes:
        raise ValueError('Usá un WAV de hasta 10 minutos.')
    with path.open('wb') as output:
        while size:
            chunk = handler.rfile.read(min(size, 65536))
            if not chunk:
                raise ValueError('Se interrumpió la carga del audio.')
            output.write(chunk)
            size -= len(chunk)


def serve_clean_voice(handler):
    global VOICE_STAGE
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    mode = query.get('source', [''])[0]
    if mode not in ('voice', 'mix'):
        raise ValueError('Indicá si el audio trae acompañamiento.')
    with LOCK:
        if busy() or not VOICE_LOCK.acquire(blocking=False):
            raise RuntimeError('Esperá a que termine el otro pedido de audio.')
    try:
        def report(message):
            global VOICE_STAGE
            VOICE_STAGE = message

        report('Recibiendo la grabación…')
        DATA.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='.voz-', dir=DATA) as directory:
            folder = Path(directory)
            raw, prepared, stem, clean = (folder / name for name in ('entrada.wav', 'pcm.wav', 'voz.wav', 'limpia.wav'))
            read_wav_upload(handler, raw)
            duration = pcm_duration(raw, minimum=.25)
            try:
                strength = float(query.get('strength', ['.95'])[0])
                start = float(query.get('start', ['0'])[0])
                end = float(query.get('end', [str(duration)])[0])
            except ValueError:
                raise ValueError('Revisá la intensidad y el fragmento de limpieza.')
            if not .3 <= strength <= 1 or not 0 <= start < end <= duration+.002:
                raise ValueError('Elegí un fragmento válido dentro del audio.')
            end = min(duration, end)
            partial = start > 0 or end < duration-.002
            binary = ffmpeg_path()
            ffmpeg(binary, '-i', raw, '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', prepared)
            offset = max(0, start-1)
            fragment = prepared
            if partial:
                fragment = folder / 'fragmento.wav'
                ffmpeg(binary, '-i', prepared, '-ss', offset, '-t', min(duration, end+1)-offset,
                       '-c:a', 'pcm_s16le', fragment)
            if mode == 'mix':
                separate_voice(fragment, stem, DATA.parent / 'modelos-voz', report)
            else:
                stem = fragment
            report('Reduciendo el ruido del fragmento…' if partial else 'Reduciendo el ruido de la voz…')
            cleaned_part = folder / 'tramo-limpio.wav'
            cleanup_voice(stem, cleaned_part, binary, DATA.parent / 'modelos-voz', strength, report, reference=fragment)
            if partial:
                replace_region(prepared, cleaned_part, clean, start, end, offset)
            else:
                cleaned_part.replace(clean)
            grid = tempo_grid(clean)
            with clean.open('rb') as stream:
                handler.send_response(200)
                handler.send_header('Content-Type', 'audio/wav')
                handler.send_header('Content-Length', str(clean.stat().st_size))
                handler.send_header('Access-Control-Expose-Headers', 'X-Salmos-BPM, X-Salmos-Duration')
                handler.send_header('X-Salmos-Duration', str(duration))
                if grid:
                    handler.send_header('X-Salmos-BPM', str(grid[0]))
                handler.end_headers()
                try:
                    shutil.copyfileobj(stream, handler.wfile)
                except ConnectionError:
                    handler.close_connection = True
    finally:
        VOICE_STAGE = None
        VOICE_LOCK.release()


def serve_accompaniment(handler):
    global VOICE_STAGE
    from accompaniment import render_accompaniment
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    with LOCK:
        if busy() or not VOICE_LOCK.acquire(blocking=False):
            raise RuntimeError('Esperá a que termine el otro pedido de audio.')
    try:
        def report(message):
            global VOICE_STAGE
            VOICE_STAGE = message
        report('Recibiendo tu voz limpia…')
        DATA.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='.acompanamiento-', dir=DATA) as temporary:
            folder=Path(temporary);raw=folder/'entrada.wav';source=folder/'voz.wav';output=folder/'mezcla.wav'
            paired=query.get('reference',[''])[0]=='paired'
            read_wav_upload(handler,raw,MAX_REFERENCE_BYTES*(2 if paired else 1));pcm_duration(raw,minimum=.25,channels=(4,) if paired else (1,2))
            rhythm=None
            if paired:
                import numpy as np
                with wave.open(str(raw),'rb') as upload:
                    raw_rate=upload.getframerate();data=np.frombuffer(upload.readframes(upload.getnframes()),'<i2').reshape(-1,4)
                for filename,part in [('voz-separada.wav',data[:,:2]),('ritmo-original.wav',data[:,2:])]:
                    with wave.open(str(folder/filename),'wb') as output_file:
                        output_file.setparams((2,2,raw_rate,0,'NONE','not compressed'));output_file.writeframes(part.astype('<i2').tobytes())
                raw=folder/'voz-separada.wav';rhythm=folder/'ritmo-original.wav'
            ffmpeg(ffmpeg_path(),'-i',raw,'-ac','2','-ar','44100','-c:a','pcm_s16le',source)
            bpm=float(query['bpm'][0]) if query.get('bpm') else None
            key=int(query['key'][0]) if query.get('key') else None
            if key is not None and not 0<=key<24:raise ValueError('Elegí una tonalidad válida.')
            detail=render_accompaniment(source,output,ROOT/'instrumentos.zip',ffmpeg_path(),
                style=query.get('style',['rock'])[0],bpm=bpm,key=key,
                drum_level=float(query.get('drums',['35'])[0])/100,guitar_level=float(query.get('guitar',['30'])[0])/100,report=report,rhythm_source=rhythm,
                first_beat=float(query['firstBeat'][0]) if query.get('firstBeat') else None)
            handler.send_response(200)
            handler.send_header('Content-Type','audio/wav')
            handler.send_header('Content-Length',str(output.stat().st_size))
            handler.send_header('X-Salmos-Accompaniment',json.dumps(detail,ensure_ascii=True,separators=(',',':')))
            handler.send_header('Access-Control-Expose-Headers','X-Salmos-Accompaniment, Content-Length')
            handler.end_headers()
            try:
                with output.open('rb') as f:shutil.copyfileobj(f,handler.wfile)
            except ConnectionError:handler.close_connection=True
    finally:
        VOICE_STAGE=None;VOICE_LOCK.release()


def upload_reference(handler, job_id):
    if not re.fullmatch(r'[a-f0-9]{32}', job_id):
        raise ValueError('El pedido de referencia no es válido.')
    inbox = reference_inbox()
    inbox.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(prefix='ritmo-', suffix='.tmp', dir=inbox, delete=False) as output:
            temporary = Path(output.name)
        read_wav_upload(handler, temporary)
        duration = pcm_duration(temporary, minimum=.25)
        with LOCK:
            if not (DATA / job_id).exists():
                temporary.replace(inbox / (job_id + '.wav'))
            cutoff = time.time() - 86400
            for pending in inbox.glob('*.wav'):
                if pending.stat().st_mtime < cutoff:
                    pending.unlink(missing_ok=True)
        return {'duration': duration}
    finally:
        if temporary:
            temporary.unlink(missing_ok=True)


def find_reference(reference, job_id):
    if reference['uploaded']:
        path = reference_inbox() / (job_id + '.wav')
        if not path.is_file():
            raise ValueError('Todavía falta cargar el ritmo de referencia.')
        duration = pcm_duration(path, minimum=.25 if reference.get('kind') == 'voice' else 10)
    else:
        folder = DATA / reference['id']
        track = track_info(folder, read_status(folder))
        if not track:
            raise ValueError('Ya no encuentro el ritmo original en la PC.')
        path = folder / 'cancion.wav'
        duration = track['duration']
        if not 10 <= duration <= MAX_SONG_DURATION:
            raise ValueError('Elegí un ritmo de entre 10 segundos y 10 minutos.')
    return path, duration


def external_engine_busy():
    for port in (7860, 7861):
        with socket.socket() as sock:
            sock.settimeout(.10)
            if sock.connect_ex(('127.0.0.1', port)) == 0:
                return True
    return False


def start(data, wan_running=False, lyrics_ready=None):
    global JOB
    request = validate_request(data)
    job_id = data.get('requestId')
    if job_id is not None and (not isinstance(job_id, str) or not re.fullmatch(r'[a-f0-9]{32}', job_id)):
        raise ValueError('El identificador del pedido de música no es válido.')
    job_id = job_id or uuid.uuid4().hex
    root = ace_root()
    if not root:
        raise RuntimeError('No encuentro ACE-Step 1.5 en esta PC.')
    missing = missing_checkpoints(root) if missing_checkpoints else []
    if missing:
        raise RuntimeError('Faltan archivos de ACE-Step: ' + ', '.join(missing))
    if wan_running:
        raise RuntimeError('Esperá a que termine el movimiento de video.')
    if external_engine_busy():
        raise RuntimeError('Cerrá el motor de ACE-Step o WanGP que abriste aparte. Dejá abierta la conexión SALMOS.')
    with LOCK:
        folder = DATA / job_id
        if folder.is_dir():
            return state(folder.name)
        if busy() or VOICE_LOCK.locked():
            raise RuntimeError('Ya se está generando una canción.')
        parent=DATA/request['versionOf'] if re.fullmatch(r'[a-f0-9]{32}',request['versionOf']) else None
        previous={}
        if parent and (parent/'request.json').is_file():previous=json.loads((parent/'request.json').read_text(encoding='utf-8'))
        words=' '.join(lyric_tokens(request['lyrics'])) if 'lyric_tokens' in globals() else ' '.join(re.findall(r'\w+',request['lyrics'].casefold()))
        group=previous.get('trialGroup') or (hashlib.sha256(words.encode()).hexdigest()[:32] if words else job_id)
        indices=[]
        for saved in DATA.glob('*/request.json'):
            try:
                item=json.loads(saved.read_text(encoding='utf-8'))
                same=item.get('trialGroup')==group
                if not item.get('trialGroup') and words:same=' '.join(re.findall(r'\w+',item.get('lyrics','').casefold()))==words
                if same:indices.append(int(item.get('trialIndex',1)))
            except (OSError,ValueError,TypeError):pass
        request.update(trialGroup=group,trialIndex=max(indices,default=0)+1)
        if not request['instrumental'] and lyrics_ready is False and SONG_API < 6:
            raise RuntimeError('La revisión de letras no está lista. Volvé a abrir el iniciador con conexión a internet.')
        reference = request['reference']
        if reference:
            source, reference_duration = find_reference(reference, job_id)
            request['referenceDuration'] = reference_duration
            request['duration'] = max(request['duration'], reference_duration)
            if reference.get('kind') == 'voice':
                request['recordedVoice'] = True
        folder.mkdir(parents=True)
        try:
            if reference:
                if reference['uploaded']:
                    source.replace(folder / 'referencia.wav')
                else:
                    shutil.copyfile(source, folder / 'referencia.wav')
            (folder / 'request.json').write_text(json.dumps(request, ensure_ascii=False), encoding='utf-8')
            write_status(folder, {'state': 'running', 'message': 'Cargando el motor de música…', 'progress': .02})
        except OSError:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        env = dict(os.environ)
        env['PYTHONPATH'] = str(root.resolve())
        env['PYTHONUTF8'] = '1'
        env['SALMOS_EDITOR_PYTHON'] = sys.executable
        if binary := ffmpeg_path():
            env['SALMOS_MUSIC_FFMPEG'] = binary
        try:
            with (folder / 'motor.log').open('wb') as log:
                process = subprocess.Popen([str((root / 'python_embeded/python.exe').resolve()),
                    str(ROOT / 'music_worker.py'), str(root.resolve()), str(folder.resolve())],
                    cwd=str(root), env=env, stdout=log, stderr=subprocess.STDOUT)
        except OSError as exc:
            (folder / 'referencia.wav').unlink(missing_ok=True)
            write_status(folder, {'state': 'error', 'message': 'No se pudo abrir ACE-Step. ' + str(exc), 'progress': 0})
            return state(folder.name)
        JOB = {'id': folder.name, 'folder': folder, 'process': process}
        return state(folder.name)


def cancel(expected_id=None):
    with LOCK:
        if expected_id and (not JOB or JOB['id'] != expected_id):
            raise ValueError('Cambió la canción que está en curso.')
        if JOB and JOB['process'].poll() is None and read_status(JOB['folder']).get('state') == 'running':
            JOB['process'].terminate()
            try:
                JOB['process'].wait(timeout=10)
            except subprocess.TimeoutExpired:
                JOB['process'].kill()
                JOB['process'].wait(timeout=10)
            write_status(JOB['folder'], {'state': 'cancelled', 'message': 'Generación cancelada.', 'progress': 0})
            (JOB['folder'] / 'referencia.wav').unlink(missing_ok=True)
            (JOB['folder'] / 'ritmo-ampliado.wav').unlink(missing_ok=True)
    return state()


def submitted_lyrics(folder, request):
    saved = request.get('originalLyrics')
    if isinstance(saved, str):
        return saved
    for filename in ('pedido-original.json', 'resultado.json'):
        try:
            document = json.loads((folder / filename).read_text(encoding='utf-8'))
            text = (document.get('lyrics') if filename == 'pedido-original.json'
                    else document.get('salmos', {}).get('input', {}).get('lyrics'))
            if isinstance(text, str) and text.strip():
                return text
        except (OSError, ValueError, AttributeError):
            pass
    return request.get('lyrics', '')


def track_info(folder, status):
    if status.get('state') != 'done':
        return None
    try:
        request = json.loads((folder / 'request.json').read_text(encoding='utf-8'))
        modified = (folder / 'cancion.wav').stat().st_mtime
    except (OSError, ValueError):
        return None
    request.setdefault('originalLyrics', submitted_lyrics(folder, request))
    return {'id': folder.name, 'name': request.get('name', 'Mi canción'),
            'duration': status.get('duration', request.get('duration', 20)), 'request': request,
            'createdAt': modified, 'lyricsCheck': status.get('lyricsCheck')}


def tracks():
    rows = []
    if not DATA.is_dir():
        return rows
    for folder in DATA.iterdir():
        if not folder.is_dir() or not re.fullmatch(r'[a-f0-9]{32}', folder.name):
            continue
        track = track_info(folder, read_status(folder))
        if track:
            rows.append(track)
    return sorted(rows, key=lambda r: r['createdAt'], reverse=True)


def lyric_diagnostic(folder):
    track = track_info(folder, read_status(folder))
    if track is None or track['request'].get('audioEdit'):
        return None
    try:
        result = json.loads((folder / 'resultado.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        result = {}
    if not isinstance(result, dict):
        result = {}
    request_keys = ('lyrics', 'originalLyrics', 'caption', 'style', 'mood', 'rhythm', 'bpm', 'duration', 'minimumDuration',
                    'referenceDuration', 'instrumental', 'voice', 'seed')
    engine_keys = ('lyrics', 'caption', 'vocal_language', 'bpm', 'duration', 'seed', 'inference_steps',
                   'guidance_scale', 'shift', 'infer_method', 'thinking', 'task_type', 'audio_cover_strength')
    saved = result.get('salmos')
    if not isinstance(saved, dict):
        saved = {}
    engine = {key: result[key] for key in engine_keys if key in result and isinstance(result[key], (str, int, float, bool))}
    return {
        'nombre': track['name'], 'duracionAudio': track['duration'], 'creada': track['createdAt'],
        'pedido': {key: track['request'][key] for key in request_keys if key in track['request']},
        'entradaAlMotor': saved.get('input'), 'datosDevueltosPorMotor': engine,
        'motor': {key: saved[key] for key in ('songApi', 'model', 'inferenceSha256', 'randomSeed') if key in saved},
        'medicionAudio': saved.get('audio'), 'tomasDescartadas': saved.get('rejectedAttempts', []),
        'revisionLetra': track['lyricsCheck'],
    }


def get(handler, path, setup=None):
    if production_bridge.get(sys.modules[__name__],handler,path):return True
    if path == '/api/music':
        handler.json_response(state())
        return True
    if path == '/api/music/tracks':
        handler.json_response({'tracks': tracks()})
        return True
    if path.startswith('/api/music/jobs/'):
        job_id = path.rsplit('/', 1)[-1]
        if not re.fullmatch(r'[a-f0-9]{32}', job_id):
            handler.json_response({'error': 'Pedido de música no válido.'}, 400)
        else:
            handler.json_response({**state(job_id), 'setup': setup})
        return True
    if path.startswith('/api/music/diagnostic/'):
        track_id = path.rsplit('/', 1)[-1]
        if not re.fullmatch(r'[a-f0-9]{32}', track_id):
            handler.json_response({'error': 'Canción no válida.'}, 400)
            return True
        diagnostic = lyric_diagnostic(DATA / track_id)
        if diagnostic is None:
            handler.json_response({'error': 'No se encontraron los datos de esta canción.'}, 404)
        else:
            handler.json_response(diagnostic)
        return True
    if path.startswith(('/api/music/audio/', '/api/music/original/')):
        track_id = path.rsplit('/', 1)[-1]
        if not re.fullmatch(r'[a-f0-9]{32}', track_id):
            handler.json_response({'error': 'Canción no válida.'}, 400)
            return True
        audio = DATA / track_id / ('cancion-original.wav' if path.startswith('/api/music/original/') else 'cancion.wav')
        if not audio.is_file() and path.startswith('/api/music/original/'):
            audio = DATA / track_id / 'cancion.wav'
        try:
            stream = audio.open('rb')
        except FileNotFoundError:
            handler.json_response({'error': 'No encuentro esa canción.'}, 404)
            return True
        with stream:
            try:
                handler.send_response(200)
                handler.send_header('Content-Type', 'audio/wav')
                handler.send_header('Content-Length', str(os.fstat(stream.fileno()).st_size))
                handler.end_headers()
                shutil.copyfileobj(stream, handler.wfile)
            except ConnectionError:
                handler.close_connection = True
        return True
    return False


def manage(data, action):
    global JOB
    track_id = str(data.get('id', ''))
    if not re.fullmatch(r'[a-f0-9]{32}', track_id):
        raise ValueError('Canción no válida.')
    folder = DATA / track_id
    with LOCK:
        if not (folder / 'request.json').is_file():
            raise ValueError('No encuentro esa canción.')
        if JOB and JOB['id'] == track_id and JOB['process'].poll() is None:
            raise RuntimeError('Esperá a que termine la generación.')
        if action == 'delete':
            import shutil
            shutil.rmtree(folder)
            if JOB and JOB['id'] == track_id:
                JOB = None
            return {'deleted': track_id}
        request = json.loads((folder / 'request.json').read_text(encoding='utf-8'))
        if action == 'rename' or (action == 'save' and 'name' in data):
            name = data.get('name')
            name = name.strip() if isinstance(name, str) else ''
            if not name or len(name) > 100:
                raise ValueError('Escribí un nombre de hasta 100 caracteres.')
            request['name'] = name
        if action == 'classify':
            style = data.get('style', '')
            if not isinstance(style, str) or (style and not re.fullmatch(r'[a-z0-9_-]{1,32}', style)):
                raise ValueError('Elegí un estilo de la galería.')
            request['galleryStyle'] = style
        if action == 'lyrics':
            mark_instrumental = data.get('instrumental') is True
            lyrics = '' if mark_instrumental else data.get('lyrics')
            if not isinstance(lyrics, str) or len(lyrics) > 3000:
                raise ValueError('La letra puede tener hasta 3.000 caracteres.')
            if mark_instrumental or lyrics != request.get('lyrics'):
                status = read_status(folder)
                if status.pop('lyricsCheck', None):
                    write_status(folder, status)
            request.setdefault('originalLyrics', submitted_lyrics(folder, request))
            request['lyrics'] = lyrics
            if mark_instrumental or lyrics.strip():
                request['instrumental'] = mark_instrumental
        elif action == 'save':
            request['saved'] = True
            if 'playbackRate' in data:
                rate=float(data['playbackRate'])
                if not .5<=rate<=1.75:raise ValueError('La velocidad debe estar entre 0,5 y 1,75.')
                request['playbackRate']=rate
            if data.get('uploadRootId'):
                root=str(data['uploadRootId'])
                if not re.fullmatch(r'[a-f0-9]{32}',root):raise ValueError('El audio original no es válido.')
                request.update(uploadRootId=root,origin='uploaded')
        temp = folder / 'request.tmp'
        temp.write_text(json.dumps(request, ensure_ascii=False), encoding='utf-8')
        temp.replace(folder / 'request.json')
        return {'id': track_id, 'name': request.get('name'), 'saved': request.get('saved', False)}


TRANSCRIPTION_LOCK = threading.Lock()
TRANSCRIPTION_MODEL = None
TRANSCRIPTION_STAGE = None


def transcribe_recording(handler):
    """Receive normalized mono PCM. The user's recording stays on their PC."""
    global TRANSCRIPTION_MODEL, TRANSCRIPTION_STAGE
    size = int(handler.headers.get('Content-Length', '0'))
    if handler.headers.get('Content-Type', '').split(';')[0] != 'audio/wav' or not 44 < size <= 16000 * 2 * 600 + 44:
        raise ValueError('Elegí un audio de hasta diez minutos.')
    if not TRANSCRIPTION_LOCK.acquire(blocking=False):
        raise ValueError('Ya se está transcribiendo otra grabación.')
    try:
        data = handler.rfile.read(size)
        if len(data) != size:
            raise ValueError('La carga de la grabación se interrumpió.')
        with wave.open(io.BytesIO(data)) as source:
            if (source.getframerate(), source.getnchannels(), source.getsampwidth()) != (16000, 1, 2) or not 0 < source.getnframes() <= 16000 * 600:
                raise ValueError('No se recibió una grabación válida.')
            source.setpos(source.getnframes() - 1)
            if len(source.readframes(1)) != 2:
                raise ValueError('La grabación está incompleta.')
        try:
            from faster_whisper import WhisperModel
        except ImportError as exc:
            raise RuntimeError('Descargá el iniciador actualizado y abrilo para habilitar la transcripción.') from exc
        if TRANSCRIPTION_MODEL is None:
            TRANSCRIPTION_STAGE = 'model'
            TRANSCRIPTION_MODEL = WhisperModel('base', device='cpu', compute_type='int8',
                                               download_root=str(DATA.parent / 'modelos-transcripcion'))
        TRANSCRIPTION_STAGE = 'reading'
        segments, _ = TRANSCRIPTION_MODEL.transcribe(io.BytesIO(data), language='es', beam_size=5,
                                                     condition_on_previous_text=False)
        lyrics = '\n'.join(s.text.strip() for s in segments if s.text.strip() and s.no_speech_prob < .85)
        if not lyrics:
            raise ValueError('No se distinguieron palabras. Podés escribir la letra o elegir otra grabación.')
        return {'lyrics': lyrics}
    finally:
        TRANSCRIPTION_STAGE = None
        TRANSCRIPTION_LOCK.release()


def save_audio_version(handler, track_id):
    if not re.fullmatch(r'[a-f0-9]{32}', track_id):
        raise ValueError('La versión no es válida.')
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    name = query.get('name', [''])[0].strip()
    parent_id = query.get('parent', [''])[0]
    kind = query.get('kind', [''])[0]
    if kind not in ('', 'voice', 'arranged'):
        raise ValueError('Tipo de versión no válido.')
    if not name or len(name) > 100 or (parent_id and not re.fullmatch(r'[a-f0-9]{32}', parent_id)) or track_id == parent_id:
        raise ValueError('Revisá el nombre de la versión.')
    size = int(handler.headers.get('Content-Length', '0'))
    if handler.headers.get('Content-Type', '').split(';')[0] != 'audio/wav' or not 44 < size <= 162 * 1024 * 1024:
        raise ValueError('La versión debe ser un archivo WAV de hasta diez minutos.')
    DATA.mkdir(parents=True, exist_ok=True)
    destination = DATA / track_id
    with tempfile.TemporaryDirectory(dir=DATA, prefix='.audio-') as temp:
        folder = Path(temp) / 'version'
        folder.mkdir()
        audio = folder / 'cancion.wav'
        with audio.open('wb') as output:
            remaining = size
            while remaining:
                chunk = handler.rfile.read(min(remaining, 1024 * 1024))
                if not chunk:
                    raise ValueError('La carga del audio se interrumpió.')
                output.write(chunk)
                remaining -= len(chunk)
        with wave.open(str(audio)) as audio_file:
            duration = audio_file.getnframes() / audio_file.getframerate()
            if not 0 < duration <= 601 or audio_file.getnchannels() not in (1, 2) or audio_file.getsampwidth() not in (2,3):
                raise ValueError('El audio de esta versión no es válido.')
            audio_file.setpos(audio_file.getnframes()-1)
            if len(audio_file.readframes(1)) != audio_file.getnchannels()*audio_file.getsampwidth():
                raise ValueError('El audio de esta versión está incompleto.')
        request = {}
        if parent_id:
            try:
                request = json.loads((DATA / parent_id / 'request.json').read_text(encoding='utf-8'))
            except FileNotFoundError:
                pass  # The original can also be a recording saved only in the browser.
        request.update(name=name, duration=duration, saved=True, parentId=parent_id, audioEdit=True)
        root=query.get('uploadRootId',[''])[0]
        if root and re.fullmatch(r'[a-f0-9]{32}',root):request.update(uploadRootId=root,origin='uploaded')
        if kind == 'voice':
            request.update(voiceOnly=True, recordedVoice=False, instrumental=False, lyrics='')
        if kind == 'arranged':
            request.update(voiceOnly=False, recordedVoice=True, instrumental=False, style=query.get('style',['rock'])[0][:40],galleryStyle=query.get('style',['rock'])[0][:40])
            if query.get('backing',[''])[0] in ('sampled-instruments-v1','sampled-instruments-v2'):request['backing']=query['backing'][0]
            if query.get('bpm'):
                bpm=float(query['bpm'][0])
                if 45<=bpm<=200:request['bpm']=bpm
        if parent_id:
            parent=DATA/parent_id
            original=parent/'cancion-original.wav'
            if not original.is_file():original=parent/'cancion.wav'
            if original.is_file():
                shutil.copyfile(original,folder/'cancion-original.wav');request['hasOriginal']=True
            else:request.pop('hasOriginal',None)
        (folder / 'request.json').write_text(json.dumps(request, ensure_ascii=False), encoding='utf-8')
        write_status(folder, {'state':'done','message':'Versión guardada','progress':1})
        with LOCK:
            if destination.exists():
                previous = json.loads((destination / 'request.json').read_text(encoding='utf-8'))
                if (not previous.get('audioEdit') or previous.get('parentId') != parent_id or
                        previous.get('name') != name or not filecmp.cmp(audio, destination / 'cancion.wav', shallow=False)):
                    raise ValueError('Ya existe otro audio con este identificador.')
            else:
                folder.rename(destination)
    return {'id': track_id, 'saved': True}


def replace_audio(handler, track_id):
    """Commit an explicit edit to the same track, retaining its first audio."""
    if not re.fullmatch(r'[a-f0-9]{32}', track_id):
        raise ValueError('Canción no válida.')
    query = urllib.parse.parse_qs(urllib.parse.urlsplit(handler.path).query)
    name = query.get('name', [''])[0].strip()
    revision = int(query.get('revision', ['0'])[0])
    if not name or len(name) > 100:
        raise ValueError('Escribí un nombre de hasta 100 caracteres.')
    folder = DATA / track_id
    with tempfile.TemporaryDirectory(dir=DATA, prefix='.edicion-') as temp:
        staged = Path(temp) / 'audio.wav'
        read_wav_upload(handler, staged)
        duration = pcm_duration(staged, minimum=.02, widths=(2,3))
        with LOCK:
            if JOB and JOB['id'] == track_id and JOB['process'].poll() is None:
                raise RuntimeError('Esperá a que termine la generación.')
            request = json.loads((folder / 'request.json').read_text(encoding='utf-8'))
            if int(request.get('editRevision', 0)) != revision:
                raise ValueError('Esta canción cambió en otra ventana. Volvé a abrirla antes de guardar.')
            original = folder / 'cancion-original.wav'
            if not original.is_file():
                shutil.copyfile(folder / 'cancion.wav', original)
                shutil.copyfile(folder / 'request.json', folder / 'pedido-original.json')
            kind = query.get('kind', ['edited'])[0]
            style = query.get('style', [''])[0][:40]
            request.update(name=name, duration=duration, saved=True, hasOriginal=True, editRevision=revision+1,
                           audioEdit=True, voiceOnly=kind == 'clean', recordedVoice=kind == 'arranged')
            if kind == 'arranged' and style:
                request['instrumental'] = False
                request['style'] = style
                request['galleryStyle'] = style
                if query.get('backing',[''])[0] in ('sampled-instruments-v1','sampled-instruments-v2'):request['backing']=query['backing'][0]
                if query.get('bpm'):
                    bpm=float(query['bpm'][0])
                    if 45<=bpm<=200:request['bpm']=bpm
            request_tmp = folder / 'request.tmp'
            request_tmp.write_text(json.dumps(request, ensure_ascii=False), encoding='utf-8')
            staged.replace(folder / 'cancion.wav')
            request_tmp.replace(folder / 'request.json')
            status = read_status(folder)
            status.update(state='done', duration=duration, message='Cambios guardados', progress=1)
            write_status(folder, status)
    return {'id': track_id, 'name': name, 'saved': True, 'duration': duration, 'request': request}


def post(handler, path, wan_running=False, lyrics_ready=None):
    if production_bridge.post(sys.modules[__name__],handler,path,wan_running):return True
    if path in ('/api/music/voice','/api/music/accompaniment'):
        try:
            if wan_running:raise RuntimeError('Esperá a que termine el movimiento de video.')
            if path.endswith('/accompaniment'):serve_accompaniment(handler)
            else:serve_clean_voice(handler)
        except (ValueError, wave.Error, EOFError) as exc:
            handler.json_response({'error': str(exc) or 'No se pudo leer la grabación.'}, 422)
        except (OSError, RuntimeError, ImportError) as exc:
            handler.json_response({'error': str(exc) or 'No se pudo preparar la voz.'}, 503)
        except Exception:
            traceback.print_exc()
            handler.json_response({'error': 'Falló la separación de voz. El detalle quedó en la ventana del iniciador.'}, 503)
        return True
    if path == '/api/music/transcribe' or path.startswith(('/api/music/versions/', '/api/music/reference/', '/api/music/replace/')):
        try:
            identifier = path.rsplit('/', 1)[-1]
            if path.startswith('/api/music/reference/'):
                result = upload_reference(handler, identifier)
            elif path.startswith('/api/music/replace/'):
                result = replace_audio(handler, identifier)
            elif path.startswith('/api/music/versions/'):
                result = save_audio_version(handler, identifier)
            else:
                result = transcribe_recording(handler)
        except (ValueError, wave.Error, EOFError) as exc:
            handler.json_response({'error': str(exc) or 'No se pudo leer el audio.'}, 422)
        except Exception as exc:
            handler.json_response({'error': 'No se pudo completar el audio. ' + str(exc)}, 503)
        else:
            handler.json_response(result)
        return True
    if path not in ('/api/music/generate', '/api/music/cancel', '/api/music/rename', '/api/music/save', '/api/music/delete', '/api/music/lyrics', '/api/music/classify'):
        return False
    try:
        if not handler.headers.get('Content-Type', '').startswith('application/json'):
            raise ValueError('Formato de pedido no válido.')
        length = int(handler.headers.get('Content-Length', '0'))
        if not 0 < length <= 30000:
            raise ValueError('El pedido supera el tamaño permitido.')
        data = json.loads(handler.rfile.read(length).decode('utf-8'))
        action = path.rsplit('/', 1)[-1]
        if action in ('rename', 'save', 'delete', 'lyrics', 'classify'):
            handler.json_response(manage(data, action))
        else:
            handler.json_response(cancel(data.get('id')) if action == 'cancel' else start(data, wan_running, lyrics_ready), 202)
    except (ValueError, TypeError, OverflowError, wave.Error, EOFError) as exc:
        handler.json_response({'error': str(exc)}, 400)
    except (OSError, RuntimeError) as exc:
        handler.json_response({'error': str(exc)}, 409)
    return True
