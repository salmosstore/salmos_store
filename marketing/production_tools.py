"""Layered musical production. Cleanup and the recorded vocal are separate inputs."""
from __future__ import annotations
import io
import json
import math
import os
from pathlib import Path
import re
import struct
import subprocess
import sys
import tempfile
import time
import wave
import zipfile
from voice_tools import ffmpeg, ffmpeg_path

RATE = 44100
MODEL = 'htdemucs_6s'
MAX_ARCHIVE = 600 * 1024 * 1024
SOURCE_RE = re.compile(r'sources/[a-f0-9]{32}\.(wav|flac|mp3|ogg|m4a|webm|aac)')


def python_path(data):
    env = Path(data).parent / 'produccion-entorno'
    return env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def model_directory(data):
    return Path(data).parent / 'modelos-produccion'


def prepared(data):
    marker = model_directory(data) / 'prepared.json'
    if not python_path(data).is_file() or not marker.is_file():
        return False
    try:
        saved = json.loads(marker.read_text(encoding='utf-8'))
        return saved.get('model') == MODEL and all(Path(path).is_file() for path in saved['weights'])
    except (OSError, ValueError, KeyError):
        return False


def prepare(data):
    """Use a separate CPU environment; never replace ACE or cleanup dependencies."""
    target = python_path(data)
    if not target.is_file():
        subprocess.run([sys.executable, '-m', 'venv', str(target.parent.parent)], check=True)
    check = [str(target), '-c', 'import torch,torchaudio,demucs,numpy,soundfile']
    if subprocess.run(check, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode:
        subprocess.run([str(target), '-m', 'pip', 'install', '--disable-pip-version-check',
                        '--index-url', 'https://download.pytorch.org/whl/cpu',
                        'torch==2.5.1', 'torchaudio==2.5.1'], check=True)
        subprocess.run([str(target), '-m', 'pip', 'install', '--disable-pip-version-check',
                        'demucs==4.0.1', 'numpy==1.26.4', 'soundfile==0.13.1'], check=True)
    subprocess.run([str(target), str(Path(__file__).resolve()), '--prepare-model',
                    str(model_directory(data))], check=True)


def load_separator(directory):
    os.environ['TORCH_HOME'] = str(Path(directory) / 'torch')
    import torch
    from demucs.pretrained import get_model
    torch.set_num_threads(max(1, min(4, os.cpu_count() or 1)))
    model = get_model(MODEL)
    model.eval().to('cpu')
    return model


def prepare_model(directory):
    directory = Path(directory)
    load_separator(directory)
    files = [str(p.resolve()) for p in (directory / 'torch').rglob('*.th')]
    if not files:
        raise RuntimeError('Falta descargar el modelo para separar instrumentos.')
    (directory / 'prepared.json').write_text(json.dumps({'model': MODEL, 'weights': files}),encoding='utf-8')


def duration(path):
    result = subprocess.run([ffmpeg_path(), '-hide_banner', '-i', str(path)], capture_output=True, text=True)
    found = re.search(r'Duration: (\d+):(\d+):(\d+(?:\.\d+)?)', result.stderr)
    if not found:
        raise ValueError('No se pudo leer la duración del audio.')
    h, m, s = map(float, found.groups())
    return h * 3600 + m * 60 + s


def split_layers(source, folder, models, report=lambda message, progress: None, *, preserve_mix=False):
    """Real AI source separation, not duplicate copies of a mixed song."""
    import numpy as np
    import soundfile as sf
    import torch
    from demucs.apply import apply_model
    folder = Path(folder);folder.mkdir(parents=True, exist_ok=True)
    pcm = folder / 'separar.wav'
    ffmpeg(ffmpeg_path(), '-i', source, '-ac', '2', '-ar', str(RATE), '-c:a', 'pcm_s16le', pcm)
    values, sr = sf.read(pcm, dtype='float32', always_2d=True)
    if not .1 <= len(values) / sr <= 601:
        raise ValueError('La producción admite hasta diez minutos de audio.')
    report('Preparando la separación de instrumentos con IA…', .54)
    model = load_separator(models)
    waveform = torch.from_numpy(values.T.copy())
    reference = waveform.mean(0);mean = reference.mean();scale = reference.std()
    if float(scale) < .0001:
        raise ValueError('El audio está vacío; no hay instrumentos para separar.')
    normalized = (waveform - mean) / scale
    report('Separando batería, bajo, guitarra y voz…', .62)
    with torch.inference_mode():
        predictions = apply_model(model, normalized[None], device='cpu', shifts=0,
                                  split=True, segment=5, overlap=.25, progress=False, num_workers=0)[0]
    parts = {name: (predictions[i] * scale).cpu().numpy().T for i, name in enumerate(model.sources)}
    # The experimental piano stem is kept together with "other", rather than
    # presenting its bleed as a confidently isolated instrument.
    if 'piano' in parts:
        parts['other'] = parts.get('other', np.zeros_like(values)) + parts.pop('piano')
    names = {'drums': 'Batería', 'bass': 'Bajo', 'guitar': 'Guitarra',
             'other': 'Teclados y otros instrumentos', 'vocals': 'Voz de la canción'}
    total_rms = float(np.sqrt(np.mean(values ** 2)))
    floor = max(.0004, total_rms * .02)
    audible = {key: parts[key] for key in names if key in parts and
               (key == 'vocals' or float(np.sqrt(np.mean(parts[key] ** 2))) >= floor)}
    if preserve_mix:
        # Keep the original balance when a separated song is reassembled.
        residual = values.copy()
        for key, audio in audible.items():
            if key != 'other':
                residual -= audio
        audible['other'] = residual

    layers = []
    for key, audio in audible.items():
        level = float(np.sqrt(np.mean(audio ** 2)))
        filename = key + '.flac'
        sf.write(folder / filename, audio, RATE, subtype='PCM_24', format='FLAC')
        layers.append({'key': key, 'name': names[key], 'file': filename,
                       'kind': 'voice' if key == 'vocals' else 'instrument',
                       'duration': len(audio) / RATE, 'rms': round(level, 7),
                       'origin': 'ai-separated', 'model': MODEL})
        if key!='vocals':
            from accompaniment import analyse
            marker=folder/('pulso-'+key+'.wav')
            try:
                timing=analyse(folder/filename,marker,ffmpeg_path())
                layers[-1]['beats']=[round(float(at),5) for at in timing['beats'] if 0<=at<len(audio)/RATE]
            except (ValueError,RuntimeError):pass
            finally:marker.unlink(missing_ok=True)
    report('Capas listas para escuchar y editar.', .94)
    pcm.unlink(missing_ok=True)
    return layers


def fit_generated_layer(path,seconds,bpm):
    """Fit an instrument without appending silent seconds to a short generation."""
    import numpy as np
    import soundfile as sf
    values,rate=sf.read(path,dtype='float32',always_2d=True);target=round(seconds*rate)
    if len(values)<target:
        energy=np.max(np.abs(values),axis=1);active=np.flatnonzero(energy>max(.0005,float(energy.max())*.04))
        if not len(active):return
        end=int(active[-1])+1;start=max(int(active[0]),end-round(4*60/max(45,bpm)*rate));pattern=values[start:end]
        if not len(pattern):return
        values=values[:end];repeats=int(np.ceil((target-len(values))/len(pattern)));values=np.concatenate([values,np.tile(pattern,(repeats,1))])
    sf.write(path,values[:target],rate,subtype='PCM_24',format='FLAC')

def balance_generated_layers(layers,folder,voice):
    """Set audible instrument levels against the unchanged voice, excluding bleed."""
    import numpy as np
    import soundfile as sf
    values,rate=sf.read(voice,dtype='float32',always_2d=True)
    def typical(audio,sr):
        size=max(1,round(sr*.1));levels=np.array([np.sqrt(np.mean(audio[i:i+size]**2)) for i in range(0,len(audio),size)])
        active=levels[levels>max(.0005,float(levels.max())*.05)]
        return float(np.percentile(active,70)) if len(active) else 0
    vocal=typical(values,rate);ratios={'drums':.65,'bass':.40,'guitar':.60,'other':.25};kept=[]
    for layer in layers:
        path=Path(folder)/layer['file'];audio,sr=sf.read(path,dtype='float32',always_2d=True);level=typical(audio,sr)
        if level<.0005:continue
        gain=min(8,max(.1,max(.025,vocal)*ratios.get(layer['key'],.4)/level));peak=float(np.max(np.abs(audio)))
        gain=min(gain,.85/max(peak,1e-9));sf.write(path,audio*gain,sr,subtype='PCM_24',format='FLAC')
        layer.update(gainApplied=round(gain,5),rms=round(float(np.sqrt(np.mean((audio*gain)**2))),7));kept.append(layer)
    return kept


def unpack_project(payload, folder):
    folder = Path(folder)
    if len(payload) > MAX_ARCHIVE:
        raise ValueError('La producción supera el tamaño admitido.')
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        if len(z.infolist()) > 70 or sum(item.file_size for item in z.infolist()) > MAX_ARCHIVE:
            raise ValueError('La producción tiene demasiados archivos.')
        if 'project.json' not in z.namelist() or z.getinfo('project.json').file_size > 2000000:
            raise ValueError('Falta la configuración de la producción.')
        project = json.loads(z.read('project.json'))
        for item in z.infolist():
            if item.filename != 'project.json' and not SOURCE_RE.fullmatch(item.filename):
                raise ValueError('La producción contiene un archivo no permitido.')
            target = folder / item.filename;target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(z.read(item))
    validate_project(project, folder)
    return project


def finite(value, low, high, label):
    if isinstance(value, bool) or not isinstance(value, (float, int)) or not math.isfinite(value) or not low <= value <= high:
        raise ValueError('Revisá ' + label + '.')
    return float(value)


def validate_project(project, folder):
    finite(project.get('duration'), .05, 600, 'la duración de la producción')
    finite(project.get('speed', 1), .25, 3, 'la velocidad general')
    finite(project.get('volume', 1), 0, 2, 'el volumen general')
    sources = project.get('sources', {})
    if not isinstance(sources, dict) or not 1 <= len(sources) <= 32:
        raise ValueError('Revisá los audios de las capas.')
    for source in sources.values():
        if not isinstance(source, dict) or not SOURCE_RE.fullmatch(str(source.get('file', ''))):
            raise ValueError('Hay una fuente de audio inválida.')
        if not (Path(folder) / source['file']).is_file():
            raise ValueError('Falta un audio de esta prueba.')
        finite(source.get('duration'), .02, 601, 'la duración de una fuente')
    layers = project.get('layers', [])
    if not isinstance(layers, list) or not 1 <= len(layers) <= 24:
        raise ValueError('La prueba debe tener entre una y 24 capas.')
    count = 0
    for layer in layers:
        if layer.get('sourceId') not in sources:
            raise ValueError('Falta el audio de una capa.')
        finite(layer.get('volume', 1), 0, 2, 'el volumen de una capa')
        finite(layer.get('rate', 1), .25, 3, 'la velocidad de una capa')
        count += len(layer.get('clips', []))
        for clip in layer.get('clips', []):
            finite(clip.get('start'), 0, 600, 'el comienzo de una franja')
            a = finite(clip.get('in'), 0, 601, 'el comienzo del fragmento original')
            b = finite(clip.get('out'), .001, 601, 'el final del fragmento original')
            source_id = clip.get('sourceId', layer['sourceId'])
            if not isinstance(source_id, str) or source_id not in sources:
                raise ValueError('Falta el audio de una frase.')
            if b <= a or b > sources[source_id]['duration'] + .03:
                raise ValueError('Una franja sale del audio de su capa.')
            finite(clip.get('rate', 1), .25, 3, 'la velocidad de una franja')
            finite(clip.get('volume', 1), 0, 2, 'el volumen de una franja')
    if count > 300:
        raise ValueError('La producción admite hasta 300 franjas.')
    return project


def atempo(value):
    if abs(value-1)<1e-9:return 'anull'
    factors = []
    while value < .5:
        factors.append(.5);value /= .5
    while value > 2:
        factors.append(2.);value /= 2
    factors.append(value)
    return ','.join('atempo=' + format(number, '.9g') for number in factors)


def render_project(project, folder, output):
    validate_project(project, folder)
    folder = Path(folder);filters = [];args = [];inputs = {};channels = []
    for layer in project['layers']:
        if layer.get('muted'):
            continue
        for clip in layer.get('clips', []):
            if clip.get('muted') or clip.get('volume', 1) == 0:
                continue
            source_id = clip.get('sourceId', layer['sourceId'])
            if source_id not in inputs:
                inputs[source_id] = len(inputs)
                args += ['-i', str(folder / project['sources'][source_id]['file'])]
            index = len(channels);label = 'c' + str(index)
            speed = layer.get('rate', 1) * clip.get('rate', 1)
            seconds = (clip['out'] - clip['in']) / speed
            gain = layer.get('volume', 1) * clip.get('volume', 1)
            filters.append(f"[{inputs[source_id]}:a]atrim=start={clip['in']:.9f}:end={clip['out']:.9f},"
                           f"asetpts=PTS-STARTPTS,{atempo(speed)},volume={gain:.9f},"
                           f"afade=t=in:d={min(.008, seconds/4):.6f},"
                           f"afade=t=out:st={max(0,seconds-.008):.6f}:d={min(.008,seconds/4):.6f},"
                           f"adelay={round(clip['start']*1000)}:all=1[{label}]")
            channels.append('[' + label + ']')
    if channels:
        arrangement=project.get('arrangement') or {}
        rock=isinstance(arrangement,dict) and arrangement.get('kind')=='pop-rock'
        tone='acompressor=threshold=.30:ratio=1.65:attack=19:release=128:knee=2.5,volume=1.5dB,' if rock else ''
        ceiling=.83 if rock else .98
        filters.append(''.join(channels) + f'amix=inputs={len(channels)}:duration=longest:dropout_transition=0:normalize=0,'
                       f"apad,atrim=duration={project['duration']:.9f},{atempo(project.get('speed',1))},"
                       f"{tone}volume={project.get('volume',1):.9f},alimiter=level_in=1:level_out=1:limit={ceiling}:level=0:latency=1,"
                       f"apad,atrim=end_sample={round(RATE*project['duration']/project.get('speed',1))}[out]")
        graph = folder / 'mezcla-filtros.txt';graph.write_text(';\n'.join(filters),encoding='utf-8')
        ffmpeg(ffmpeg_path(), *args, '-filter_complex_script', graph, '-map', '[out]',
               '-ar', str(RATE), '-ac', '2', '-c:a', 'pcm_s24le', output)
    else:
        ffmpeg(ffmpeg_path(), '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
               '-t', str(project['duration'] / project.get('speed', 1)), '-c:a', 'pcm_s24le', output)
    return Path(output)


def follow_layer(source, output, instrument, bank_path, bpm=None, key=None, events=None):
    import numpy as np
    import soundfile as sf
    from accompaniment import analyse, load_samples, RATE
    if instrument not in ('kick', 'snare', 'hat', 'acoustic', 'electric', 'bass'):
        raise ValueError('Elegí uno de los instrumentos disponibles.')
    analysis = analyse(source, Path(output).with_suffix('.mono.wav'), ffmpeg_path(), bpm=bpm, key=key)
    bank = load_samples(bank_path);total = round(analysis['duration'] * RATE);audio = np.zeros(total, dtype='float32')
    if instrument in ('kick','snare','hat'):
        sample = bank[instrument]
    else:
        name, base = ('electric-A2',45) if instrument in ('electric','bass') else ('acoustic-C3',48)
        pitch = 40 + (analysis['tonic']-40)%12
        if instrument == 'bass':pitch -= 12
        ratio = 2**((pitch-base)/12);raw = bank[name]
        count = min(int(len(raw)/ratio),round(RATE * 60/analysis['bpm']*.85))
        sample = np.interp(np.arange(count)*ratio,np.arange(len(raw)),raw).astype('float32')
    reference,reference_rate=sf.read(Path(output).with_suffix('.mono.wav'),dtype='float32',always_2d=True)
    envelope=np.sqrt(np.mean(reference**2,axis=1));peak=float(np.max(envelope)) or 1
    beats=events if events is not None else analysis['beats']
    for index, at in enumerate(beats):
        # Follow only beats where the chosen reference layer is actually audible.
        a=max(0,round((at-.045)*reference_rate));b=min(len(envelope),round((at+.085)*reference_rate))
        if events is None and (b<=a or float(np.max(envelope[a:b]))<max(.0003,peak*.025)):continue
        first = round(at*RATE);count = min(len(sample),total-first)
        if count>0:audio[first:first+count]+=sample[:count]*.45
    sf.write(output,np.column_stack((audio,audio)),RATE,subtype='PCM_24',format='FLAC')
    return {'bpm': analysis['bpm'], 'duration': total/RATE, 'kind':'instrument', 'origin':'follows-layer','beats':[round(float(at),5) for at in beats]}


if __name__ == '__main__':
    if len(sys.argv)==3 and sys.argv[1]=='--prepare-model':
        prepare_model(sys.argv[2])
