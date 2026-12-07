"""Accompaniment timed and voiced against the uploaded recording."""
from __future__ import annotations
from functools import lru_cache
import io
from pathlib import Path
import wave
import zipfile
import numpy as np
from voice_tools import ffmpeg

RATE = 44100
STYLES = {'rock', 'urban', 'ballad', 'gospel', 'worship', 'reggae'}
NOTES = ('Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si')


def read_pcm(path):
    with wave.open(str(path), 'rb') as f:
        if f.getsampwidth() != 2 or f.getframerate() != RATE or f.getnchannels() != 2:
            raise ValueError('El acompañamiento necesita audio estéreo PCM16 a 44.1 kHz.')
        return np.frombuffer(f.readframes(f.getnframes()), '<i2').reshape(-1, 2).astype('float32') / 32768


def analyse(source, mono_path, binary, bpm=None, key=None, first_beat=None):
    ffmpeg(binary, '-i', source, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', mono_path)
    with wave.open(str(mono_path), 'rb') as f:
        data = np.frombuffer(f.readframes(f.getnframes()), '<i2').astype('float32') / 32768
    explicit_bpm=bpm is not None
    hop, n, sr = 320, 2048, 16000
    window = np.hanning(n).astype('float32')
    pitch, rms, novelty = [], [], []
    previous = np.zeros(257)
    onset_window=np.hanning(512)
    for start in range(0, max(1, len(data)-n+1), hop):
        frame = data[start:start+n]
        if len(frame) < n:
            frame = np.pad(frame, (0, n-len(frame)))
        level = float(np.sqrt(np.mean(frame**2)))
        center=frame[n//2-256:n//2+256]
        spectrum = np.abs(np.fft.rfft((center-center.mean())*onset_window))
        novelty.append(float(np.maximum(0, np.log1p(spectrum*10)-np.log1p(previous*10)).sum()))
        previous = spectrum
        rms.append(level)
        frequency = 0.
        if level > .004:
            ac = np.fft.irfft(np.abs(np.fft.rfft((frame-frame.mean())*window, n*2))**2)[:n]
            ac /= max(1e-10, ac[0])
            lo, hi = 24, 213
            peaks = np.flatnonzero((ac[lo:hi] > ac[lo-1:hi-1]) & (ac[lo:hi] >= ac[lo+1:hi+1])) + lo
            if len(peaks):
                good = peaks[ac[peaks] >= max(.55, .9*float(ac[peaks].max()))]
                if len(good):
                    lag = float(good[0]);j=int(lag)
                    divisor = ac[j-1]-2*ac[j]+ac[j+1]
                    if abs(divisor) > 1e-8:lag += .5*(ac[j-1]-ac[j+1])/divisor
                    frequency = sr/lag
        pitch.append(69+12*np.log2(frequency/440) if frequency else np.nan)
    level, pitch = np.array(rms), np.array(pitch)
    flux = np.convolve(np.array(novelty), np.ones(3)/3, 'same')
    flux = np.maximum(0, flux-np.percentile(flux, 45))
    energy = float(np.dot(flux, flux))
    if not len(level) or np.percentile(level, 90) < .001:
        raise ValueError('La grabación está vacía o es demasiado baja para acompañarla.')
    if bpm is not None and not 45 <= bpm <= 200:
        raise ValueError('Elegí un pulso entre 45 y 200 por minuto, o dejalo automático.')
    fps = sr/hop
    if bpm is None:
        lags = np.arange(round(fps*60/160), round(fps*60/72)+1)
        correlation = np.array([np.dot(flux[lag:], flux[:-lag]) for lag in lags])
        scores = correlation.copy()
        for i, lag in enumerate(lags):
            if 2*lag < len(flux):scores[i] += .35*np.dot(flux[2*lag:], flux[:-2*lag])
        selected = int(np.argmax(scores));period=float(lags[selected]);confidence=float(correlation[selected]/max(energy,1e-9));bpm=60*fps/period
    else:
        period=60*fps/bpm;lag=max(1,round(period));confidence=float(np.dot(flux[lag:],flux[:-lag])/max(energy,1e-9))
    # Dynamic beat tracking follows local timing; a syllable is not itself a
    # beat. A log-interval penalty prevents arbitrary jumps between consonants.
    normalized=flux/max(float(np.percentile(flux,90)),1e-8)
    normalized=np.minimum(normalized,3.)
    cumulative=np.zeros(len(flux));links=np.full(len(flux),-1,dtype=int)
    lags=np.arange(max(1,round(period*.75)),max(2,round(period*1.30))+1)
    penalty=18*np.log(lags/period)**2
    for frame in range(len(flux)):
        valid=lags<=frame
        if valid.any():
            offsets=lags[valid];scores=cumulative[frame-offsets]-penalty[valid]
            winner=int(np.argmax(scores))
            if scores[winner]>0:links[frame]=frame-offsets[winner];cumulative[frame]=scores[winner]*.96
        cumulative[frame]+=normalized[frame]
    duration=len(data)/sr
    active_frames=np.flatnonzero(level>max(.003,float(np.percentile(level,80))*.10))
    first_active=int(active_frames[0]) if len(active_frames) else 0
    last_active=int(active_frames[-1]) if len(active_frames) else len(flux)-1
    last_range=np.arange(max(first_active,last_active-round(period*1.5)),last_active+1)
    cursor=int(last_range[np.argmax(cumulative[last_range])]);path=[]
    while cursor>=first_active-round(period*.4):
        path.append(cursor)
        if links[cursor]<0:break
        cursor=int(links[cursor])
    path=np.array(path[::-1],dtype=float)
    if explicit_bpm and first_beat is None:first_beat=float(path[0]/fps+n/(2*sr)) if len(path) else first_active/fps
    if first_beat is not None:
        if not 0<=first_beat<duration:raise ValueError('El primer golpe debe estar dentro del audio.')
        # A manually marked downbeat is authoritative. Follow the supplied
        # pulse without snapping it to an unrelated consonant.
        beats=list(np.arange(first_beat,duration,60/bpm))
    else:
        beats=list(path/fps+n/(2*sr))
    if not beats:beats=[first_active/fps]
    # Keep timing changes smooth across free sung phrases and pauses.
    if len(beats)>2 and not explicit_bpm:
        intervals=np.diff(beats);actual=float(np.median(intervals));bpm=60/actual
    histogram=np.zeros(12)
    valid=np.isfinite(pitch)&(level>max(.004,float(np.percentile(level,65))*.25))
    for midi,weight in zip(pitch[valid],level[valid]):histogram[round(midi)%12]+=weight
    profiles=[np.array([6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88]),np.array([6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17])]
    if key is not None:
        tonic=key%12;minor=key>=12
    else:
        candidates=[(float(np.dot(histogram,np.roll(profile,tonic)))/(np.linalg.norm(profile)+1e-8),tonic,mode==1) for mode,profile in enumerate(profiles) for tonic in range(12)]
        _,tonic,minor=max(candidates)
    return {'bpm':round(float(bpm),1),'confidence':round(confidence,3),'estimated':confidence<.18,'beats':beats,'tonic':int(tonic),'minor':bool(minor),'key':NOTES[tonic]+(' menor' if minor else ' mayor'),'pitch':pitch,'rms':level,'onsets':flux,'hop':hop/sr,'frameOffset':n/(2*sr),'duration':duration}


def backing_grid(analysis, style):
    """Estimate a shared pulse for the band and nudge it only on repeated evidence."""
    preferred_bpm = {'rock':110,'urban':96,'ballad':78,'gospel':96,'worship':76,'reggae':84}[style]
    hop = analysis['hop']
    peak_level = float(np.max(analysis['rms']))
    first_active = np.flatnonzero(analysis['rms']>max(min(.003,.45*peak_level),.06*peak_level))[0]
    onset = analysis['onsets']
    onset = np.maximum(0, onset-np.percentile(onset, 72))
    scale = max(1e-8, float(np.percentile(onset[onset>0], 90))) if np.any(onset>0) else 1
    strength = np.minimum(1, np.sqrt(onset/scale))
    strength = np.convolve(strength, [.1,.2,.4,.2,.1], mode='same')[:len(onset)]
    frames = np.arange(len(strength))

    # Several repetitions distinguish the pulse from short syllables within a beat.
    periods = np.arange(60/(175*hop), 60/(56*hop), .10, dtype=float)
    lag = np.arange(1, min(len(strength)//2, int(periods[-1]*6)+2))
    centered = strength-strength.mean()
    energy = max(float(centered@centered), 1e-8)
    fft_size = 1 << (2*len(centered)-1).bit_length()
    power = np.abs(np.fft.rfft(centered,fft_size))**2
    correlation = np.fft.irfft(power,fft_size)[lag]/energy
    if len(correlation):
        evidence = sum(weight*np.interp(periods*multiple, lag, correlation, right=0)
                       for multiple,weight in enumerate((.48,.22,.13,.08,.05,.04),1))
        preference = .07*np.abs(np.log2(60/(periods*hop*preferred_bpm)))
        score = evidence-preference
        winner = int(np.argmax(score))
        period = float(periods[winner])
        confidence = float(evidence[winner])
    else:
        period,confidence = 60/(preferred_bpm*hop),0.
    estimated = confidence<.16 or len(strength)<period*5
    if estimated:
        # Sparse a cappella has no reliable meter. Use a quiet, regular support.
        period = 60/(preferred_bpm*hop)

    # Establish the phase at the start of the performance. Earlier notes are
    # weighted enough to break ties between a beat and its offbeat.
    first = max(0, first_active-round(period*.25))
    phases = np.arange(first, first+period, .20)
    count = min(16, max(1, int((len(strength)-first)/period)))
    probe = phases[:,None]+np.arange(count)*period
    hits = np.interp(probe, frames, strength, right=0)
    weights = np.linspace(1.5,1,count)
    fit = hits@weights
    if not np.any(fit):
        at = float(first_active)
    else:
        # When other phases explain the accents equally well, start at the
        # earlier one so syncopated entrances don't reset the whole pattern.
        best = np.flatnonzero(fit>=fit.max()*.98)[0]
        at = float(phases[best])

    beats = []
    residuals = []
    correction = 0.
    while (at*hop+analysis['frameOffset'])<analysis['duration']:
        beats.append(at*hop+analysis['frameOffset'])
        low,high = max(0,round(at-.17*period)),min(len(strength),round(at+.17*period)+1)
        peak = low+int(strength[low:high].argmax()) if high>low else low
        residuals.append(peak-at if high>low and strength[peak]>.28 else None)
        nearby = [r for r in residuals[-5:] if r is not None]
        # A lone loud consonant cannot move the guitar or drum grid.
        adjustment = 0.
        if not estimated and len(nearby)>=3:
            middle = float(np.median(nearby))
            spread = float(np.median(np.abs(np.array(nearby)-middle)))
            if spread<period*.075:
                adjustment = float(np.clip(.45*middle,-.055*period,.055*period))
        correction = .45*correction+.55*adjustment
        at += period+correction

    if not beats:
        beats = [min(first_active*hop,analysis['duration']*.5)]
    return {'beats':beats,'bpm':round(60/(period*hop),1),'confidence':round(confidence,3),'estimated':estimated}


def load_samples(archive):
    bank={}
    if not Path(archive).is_file():
        raise RuntimeError('Faltan los instrumentos. Descargá y abrí el iniciador actualizado.')
    with zipfile.ZipFile(archive) as z:
        for name in ['kick','snare','hat','acoustic-C3','acoustic-C4','electric-A2','electric-A3']:
            with wave.open(io.BytesIO(z.read(name+'.wav')), 'rb') as f:
                if f.getnchannels()!=1 or f.getsampwidth()!=2 or f.getframerate()!=RATE:
                    raise RuntimeError('La biblioteca de instrumentos no es válida.')
                bank[name]=np.frombuffer(f.readframes(f.getnframes()),'<i2').astype('float32')/32768
    return bank


def arrangement_chords(analysis):
    tonic,minor=analysis['tonic'],analysis['minor']
    scale=[0,2,3,5,7,8,10] if minor else [0,2,4,5,7,9,11]
    qualities=[3,3,4,3,3,4,4] if minor else [4,3,3,4,4,3,3]
    candidates=[((tonic+root)%12,qualities[i]) for i,root in enumerate(scale) if i!=6]
    beats=analysis['beats'];histograms=[]
    for i in range(0,len(beats),4):
        start=beats[i];end=beats[i+4] if i+4<len(beats) else analysis['duration']
        a,b=max(0,round((start-analysis['frameOffset'])/analysis['hop'])),round((end-analysis['frameOffset'])/analysis['hop']);hist=np.zeros(12)
        for note,weight in zip(analysis['pitch'][a:b],analysis['rms'][a:b]):
            if np.isfinite(note):hist[round(note)%12]+=weight
        histograms.append(hist/max(hist.sum(),1e-8))
    if not histograms:return [(tonic,3 if minor else 4)]
    scores=np.zeros((len(histograms),len(candidates)));previous=np.zeros_like(scores,dtype=int)
    for bar,hist in enumerate(histograms):
        for j,(root,third) in enumerate(candidates):
            own=hist[root]*1.15+hist[(root+third)%12]+hist[(root+7)%12]*.9
            if bar:
                transitions=scores[bar-1]-np.array([0 if k==j else .23 for k in range(len(candidates))])
                previous[bar,j]=transitions.argmax();own+=transitions.max()
            else:own+=.18 if root==tonic else 0
            scores[bar,j]=own
    index=int(scores[-1].argmax());chords=[]
    for bar in range(len(histograms)-1,-1,-1):
        chords.append(candidates[index]);index=int(previous[bar,index])
    return chords[::-1]


def vocal_notes(analysis):
    """Keep sustained notes. Ignore brief consonants and slides between pitches."""
    pitch,level=analysis['pitch'],analysis['rms']
    hop,offset=analysis['hop'],analysis['frameOffset']
    gate=max(.002,float(np.percentile(level,80))*.18)
    labels=np.rint(np.where(np.isfinite(pitch)&(level>gate),pitch,-1)).astype(int)
    gaps=np.flatnonzero((labels[1:-1]!=labels[:-2])&(labels[:-2]==labels[2:])&(labels[:-2]>=0))+1
    labels[gaps]=labels[gaps-1]
    edges=np.r_[0,np.flatnonzero(np.diff(labels))+1,len(labels)]
    notes=[]
    for a,b in zip(edges[:-1],edges[1:]):
        if labels[a]<0 or (b-a)*hop<.10:
            continue
        stable=pitch[a:b][np.isfinite(pitch[a:b])]
        if len(stable)<3:
            continue
        note=int(labels[a])
        tuning=float(np.clip(np.median(stable)-note,-.49,.49))
        notes.append((a*hop+offset,b*hop+offset,note,float(np.median(level[a:b])),tuning))
    return notes


def voice_tuning(notes):
    if not notes:
        return 0.
    weights = [min(end-start, .65)*level for start, end, _, level, _ in notes]
    tuning = np.average(np.exp(2j*np.pi*np.array([note[4] for note in notes])), weights=weights)
    return round(float(np.clip(np.angle(tuning)/(2*np.pi), -.35, .35)), 2) if abs(tuning) > .50 else 0.


def sustained_chords(analysis, notes):
    """Find a progression from sustained vocal notes with a penalty for abrupt changes."""
    tonic, minor = analysis['tonic'], analysis['minor']
    diatonic = dict(zip((0, 2, 3, 5, 7, 8, 10) if minor else (0, 2, 4, 5, 7, 9, 11),
                        (3, 0, 4, 3, 3, 4, 4) if minor else (4, 3, 3, 4, 4, 3, 0)))
    candidates = [(root, third) for root in range(12) for third in (3, 4)
                  if diatonic.get((root-tonic) % 12, 0) or (root-tonic) % 12 in (3, 8, 10)]
    transitions = np.empty((len(candidates),len(candidates)))
    prior = np.empty(len(candidates))
    weights = np.empty((len(candidates),12))
    for index, (root, third) in enumerate(candidates):
        degree = (root-tonic) % 12
        prior[index] = .11 if diatonic.get(degree) == third else -.18
        tones = ((root+interval) % 12 for interval in (0, third, 7))
        weights[index] = -.08
        for tone, weight in zip(tones, (1.10,.94,.91)):
            weights[index,tone] = weight
        for before, (previous, quality) in enumerate(candidates):
            if previous == root and quality == third:
                transitions[before,index] = 0.
            else:
                transitions[before,index] = -.17 if (root-previous) % 12 in (5,7,9) else -.27
    beats = analysis['beats']
    sounds = np.zeros((len(beats[::4]),12))
    note_index = 0
    for bar, start in enumerate(beats[::4]):
        end = beats[4*(bar+1)] if (bar+1)*4 < len(beats) else analysis['duration']
        while note_index < len(notes) and notes[note_index][1] <= start:
            note_index += 1
        for onset, release, midi, level, _ in notes[note_index:]:
            if onset >= end:
                break
            sounds[bar,midi % 12] += np.sqrt(level)*max(0,min(release,end)-max(onset,start))
    histograms = sounds / np.maximum(sounds.sum(axis=1,keepdims=True),1e-8)
    emissions = histograms@weights.T + (sounds.sum(axis=1,keepdims=True)>1e-8)*prior
    scores=emissions[0]+np.array([.14 if root==tonic else 0 for root,_ in candidates])
    links=[]
    for bar in range(1,len(histograms)):
        paths=scores[:,None]+transitions
        links.append(np.argmax(paths,axis=0))
        scores=emissions[bar]+paths.max(axis=0)
    result=[]
    index=int(np.argmax(scores))
    for previous in reversed(links):
        result.append(candidates[index]);index=previous[index]
    return [candidates[index],*reversed(result)]


def consonant_hold(midi, hit, end, notes, tuning):
    """Stop a held note before it conflicts with a sustained sung pitch."""
    for onset, release, lead, _, offset in notes:
        if onset >= end:
            break
        if release-hit < .065:
            continue
        interval = (midi+tuning-lead-offset) % 12
        if min(abs(interval-stable) for stable in (0,3,4,5,7,8,9,12)) > .57:
            end = min(end, onset)
            break
    return max(0., end-hit)


# Attacks are measured in beats relative to each bar's detected downbeat.
# Each harmony part shares one progression, but has its own register and phrasing.
PARTS = {
    'rock': {
        'guitar': ([(0,.72,.53,2),(1.5,.32,.26,1),(2,.64,.44,2),(3.5,.24,.26,2)],
                   [(0,1.05,.48,2),(2.5,.37,.32,2),(3.5,.28,.25,1)]),
        'bass': ([(0,1.6,.57,1),(2,1.22,.42,1)],[(0,1.5,.55,1),(2,.69,.43,1),(3,.6,.34,1)])
    },
    'urban': {
        'keys': ([(0,1.6,.46,2),(2.75,.65,.34,2)],[(.5,.83,.43,2),(2,1.15,.36,2)]),
        'bass': ([(0,1.2,.61,1),(1.75,.7,.45,1),(3,.7,.47,1)],[(0,.74,.56,1),(1.5,1.15,.52,1),(3.25,.52,.44,1)])
    },
    'ballad': {
        'keys': ([(0,1.75,.52,2),(2,1.3,.41,2)],[(0,1.68,.57,2),(2.5,.74,.37,1)]),
        'guitar': ([(.5,.75,.29,1),(1.5,.48,.26,1),(2.5,.80,.30,1)],
                   [(1,.95,.35,1),(3,.73,.31,1)])
    },
    'gospel': {
        'keys': ([(0,1.2,.55,2),(1.5,.38,.38,2),(2,1.6,.52,2)],[(0,.56,.58,3),(1,.72,.41,2),(2.5,1.3,.48,2)]),
        'bass': ([(0,1.4,.59,1),(2,.76,.52,1),(3,.65,.40,1)],[(0,1.8,.55,1),(2.5,.52,.45,1),(3.5,.35,.36,1)])
    },
    'worship': {
        'keys': ([(0,2.65,.48,2),(3,.76,.35,1)],[(0,1.6,.53,2),(2,1.5,.42,2)]),
        'guitar': ([(0,1.22,.42,2),(2,.90,.34,2)],[(.5,.85,.38,1),(1.5,.55,.28,1),(3,1.12,.39,2)]),
        'bass': ([(0,2.5,.44,1)],[(0,1.7,.46,1),(2,1.55,.37,1)])
    },
    'reggae': {
        'guitar': ([(.5,.20,.48,2),(1.5,.19,.41,2),(2.5,.21,.46,2),(3.5,.15,.36,2)],
                   [(.5,.18,.49,2),(2.5,.21,.45,2),(3.5,.16,.30,1)]),
        'bass': ([(0,1.4,.60,1),(1.75,1.18,.47,1),(3.25,.5,.38,1)],[(0,1.2,.61,1),(2,1.4,.48,1)])
    }
}


def timed_grid(analysis):
    beats = np.array(analysis['beats'])
    period = 60/analysis['bpm']
    beats = np.r_[beats,beats[-1]+period]
    ticks = np.arange(len(beats))
    def at(beat):
        return float(np.interp(beat, ticks, beats))
    return at


def drum_events(analysis, style, variant):
    at = timed_grid(analysis)
    for i, beat in enumerate(analysis['beats']):
        bar,phase = divmod(i,4)
        if style=='worship' and bar<2:
            continue
        kick, snare = (0,2),(1,3)
        if style=='urban':kick,snare=(0,),(2,)
        elif style=='reggae':kick=snare=(2,)
        elif style=='worship':kick,snare=(0,),(2,)
        if phase in kick:yield beat,'kick',.94 if style in ('rock','urban') else .75
        if phase in snare:yield beat,'snare',.63 if style!='worship' else .45
        if style=='rock' and phase==2 and (not analysis['estimated'] or variant%2):
            yield at(i+.5),'kick',.44
        if style=='urban' and phase in (1,3):
            yield at(i+(.75 if variant%2 else .5)),'kick',.47
        yield beat,'hat',.21 if style=='rock' else .14
        if style in ('rock','reggae','gospel') or phase==3:
            yield at(i+.5),'hat',.15
        if (bar+variant//2)%4==3 and phase==3 and style in ('gospel','rock'):
            yield at(i+(.75 if variant%2 else .5)),'snare',.24


def track_placement(length):
    def place(track, sample, time, gain):
        first=max(0,round(time*RATE));end=min(length,first+len(sample))
        if end>first:track[first:end]+=sample[:end-first]*gain
    return place


def sampled_guitar(bank, electric, release=.060):
    samples=[('electric-A2',45),('electric-A3',57)] if electric else [('acoustic-C3',48),('acoustic-C4',60)]
    @lru_cache(maxsize=64)
    def note(midi,hold):
        key,root=min(samples,key=lambda item:abs(item[1]-midi))
        raw=bank[key];speed=2**((midi-root)/12);size=min(round(hold*RATE),int(len(raw)/speed))
        points=np.arange(size)*speed
        left=points.astype('int32')
        result=(raw[left]+(raw[np.minimum(left+1,len(raw)-1)]-raw[left])*(points-left)).astype('float32')
        fade=min(len(result),round(release*RATE))
        if fade:result[-fade:]*=np.linspace(1,0,fade)
        return result
    return note


@lru_cache(maxsize=64)
def soft_tone(midi,hold,kind):
    times=np.arange(round(hold*RATE),dtype='float32')/RATE
    phase=2*np.pi*440*2**((midi-69)/12)*times
    if kind=='bass':
        sound=np.sin(phase)+.26*np.sin(phase*2)+.09*np.sin(phase*3)
        attack=.018;decay=2.8
    else:
        sound=np.sin(phase)+.31*np.sin(phase*2)+.11*np.sin(phase*3)+.035*np.sin(phase*4.004)
        attack=.026;decay=1.1 if kind=='organ' else 2.6
    envelope=np.minimum(1.,times/attack)*np.exp(-times*decay)*np.minimum(1.,(hold-times)/.09)
    return (sound*.64*envelope).astype('float32')


def pitch_events(analysis, chords, lead, tuning, style, variant, kind):
    at=timed_grid(analysis)
    patterns=PARTS[style][kind]
    notes_index=0
    for bar,(root,third) in enumerate(chords):
        if style=='worship' and kind=='bass' and bar<2:
            continue
        pattern=patterns[(variant+((bar+variant//2)%4==3))%len(patterns)]
        for offset,span,gain,voices in pattern:
            beat=bar*4+offset
            if beat>=len(analysis['beats']):
                break
            hit=at(beat)
            finish=min(analysis['duration'],at(beat+span))
            if finish-hit<.09:
                continue
            if style=='ballad' and kind=='guitar' and bar%2==1:
                gain*=.66
            while notes_index<len(lead) and lead[notes_index][1]<hit-.1:
                notes_index+=1
            heard=lead[notes_index:]
            heard_pitch=next((note[2] for note in heard if note[1]>hit and note[0]<finish),None)
            low=34 if kind=='bass' else 45 if kind=='guitar' else 48
            # Try inversions under the voice. Keep a strong chord tone even
            # when the singer bends through the chord's root or third.
            options=[]
            for index,interval in enumerate((0,7,third)):
                if kind=='bass' and index==2:
                    continue
                midi=low+(root+interval-low)%12
                if kind!='bass' and heard_pitch and midi+12<heard_pitch-7 and index:
                    midi+=12
                sustain=consonant_hold(midi,hit,finish,heard,tuning)
                if sustain>=.095:
                    weight=sustain/(finish-hit)+(.24,.12,.04)[index]
                    options.append((weight,midi,sustain))
            chosen=sorted(sorted(options,reverse=True)[:voices],key=lambda value:value[1])
            for index,(_,midi,sustain) in enumerate(chosen):
                stagger=index*(.019 if kind=='guitar' else .008)
                if sustain-stagger>=.085:
                    yield hit+stagger,midi+tuning,sustain-stagger,gain*(.62 if index else 1)


def backing_tracks(analysis, length, archive, style, variant):
    lead=vocal_notes(analysis)
    chords=sustained_chords(analysis,lead)
    tuning=voice_tuning(lead)
    library=load_samples(archive)
    for key,sample in library.items():
        attack=np.flatnonzero(np.abs(sample)>np.max(np.abs(sample))*.045)
        if len(attack):
            library[key]=sample[max(0,min(round(.15*RATE),int(attack[0])-round(.003*RATE))):]
    electric=style=='rock'
    guitar=sampled_guitar(library,electric,release=.035 if style=='reggae' else .068)
    place=track_placement(length)
    track=np.empty(length,dtype='float32')
    if style!='ballad':
        track.fill(0)
        events=[]
        for hit,sample,gain in drum_events(analysis,style,variant):
            place(track,library[sample],hit,gain)
            if sample!='hat':events.append(hit)
        yield 'drums','Batería',track,.54 if style=='worship' else .60,events
    for kind in PARTS[style]:
        track.fill(0)
        events=[]
        for hit,midi,hold,gain in pitch_events(analysis,chords,lead,tuning,style,variant,kind):
            sample=guitar(round(midi,2),round(hold,2)) if kind=='guitar' else soft_tone(round(midi,2),round(hold,2),
                'organ' if kind=='keys' and style=='gospel' else kind)
            place(track,sample,hit,gain);events.append(hit)
        if kind=='guitar':name,ratio=('Guitarra eléctrica limpia' if electric else 'Guitarra acústica'),.32
        elif kind=='bass':name,ratio='Bajo',.26
        else:name,ratio=('Órgano suave' if style=='gospel' else 'Teclado suave'),.32
        yield kind,name,track,ratio,events


def arrange_tracks(analysis, length, archive, style):
    drums=np.zeros(length,dtype='float32');guitar=np.zeros(length,dtype='float32')
    bank=load_samples(archive);chords=arrangement_chords(analysis);notes=[]
    place=track_placement(length)
    beat_length=60/analysis['bpm'];electric=style in ('rock','gospel')
    guitar_note=sampled_guitar(bank,electric,release=.030)
    for i,at in enumerate(analysis['beats']):
        phase=i%4;beat=(analysis['beats'][i+1]-at) if i+1<len(analysis['beats']) else beat_length
        # The hats define eighths; kick and snare leave room for the singer.
        kick=phase in (0,2);snare=phase in (1,3)
        if style=='urban':kick=phase==0 or phase==2;snare=phase in (1,3)
        if style=='reggae':kick=snare=phase==2
        if style in ('ballad','worship'):kick=phase==0;snare=phase==2
        if kick:place(drums,bank['kick'],at,.95)
        if snare:place(drums,bank['snare'],at,.65)
        for half in [0,.5]:place(drums,bank['hat'],at+half*beat,.16 if half else .22)
        if style=='rock' and phase==2:place(drums,bank['kick'],at+beat*.5,.45)
        root,third=chords[min(len(chords)-1,i//4)];base=40+(root-40)%12
        chord=[base,base+7,base+12] if style=='rock' else [base,base+third,base+7]
        times=[(at, .80)] if style=='rock' and phase in (0,2) else [(at,.38)] if style=='rock' else [(at,.65),(at+beat*.5,.26)] if style in ('urban','gospel') else [(at,.60)]
        if style=='reggae':times=[(at+beat*.5,.70)]
        if style in ('ballad','worship') and phase%2:times=[]
        hold=1.5 if style=='rock' and phase in (0,2) else .55 if style in ('rock','reggae','urban') else 1.8
        for when,gain in times:
            for j,midi in enumerate(chord):place(guitar,guitar_note(midi,hold*beat),when+j*.012,gain/3)
            notes.append({'time':round(when,3),'root':int(root),'minor':third==3})
    return drums,guitar,chords,notes,electric


def render_sampled_layers(source, folder, archive, binary, style, report, variant=0):
    """Render standalone, editable stems from sampled instruments."""
    if style not in STYLES:
        raise ValueError('La base liviana no está disponible para ese género.')
    report('Detectando el pulso y la tonalidad de tu voz…', .15)
    analysis=analyse(source,folder/'analisis-voz.wav',binary)
    analysis.update(backing_grid(analysis,style))
    with wave.open(str(source),'rb') as original:
        seconds=original.getnframes()/original.getframerate()
    length=round(seconds*RATE)
    report('Ajustando acordes y tiempos de los instrumentos a la voz…', .46)
    beats=[round(float(at),4) for at in analysis['beats'] if 0<=at<seconds]
    import soundfile as sf
    voice_level=max(.025,float(np.percentile(analysis['rms'],80)))
    layers=[]
    for key,name,track,ratio,times in backing_tracks(analysis,length,archive,style,variant):
        block=RATE//10
        levels=np.array([np.sqrt(np.mean(track[i:i+block]**2)) for i in range(0,length,block)])
        audible=levels[levels>.001]
        if not len(audible):
            continue
        gain=min(voice_level*ratio/np.percentile(audible,60),.85/np.max(np.abs(track)))
        track*=gain
        fade=min(len(track),round(RATE*.20))
        track[-fade:]*=np.linspace(1,0,fade)
        filename=key+'-base.flac'
        sf.write(folder/filename,track,RATE,subtype='PCM_24',format='FLAC')
        layers.append({'key':key,'name':name,'file':filename,'kind':'instrument','origin':'sampled-backing',
                       'duration':length/RATE,'beats':beats,'events':sorted({round(time,4) for time in times if time < seconds})})
    if not layers:
        raise RuntimeError('No se obtuvo una base audible para esta grabación.')
    return layers,analysis['bpm'],analysis['estimated']


def render_accompaniment(source, output, archive, binary, style='rock', bpm=None, key=None, drum_level=.35, guitar_level=.30, report=lambda message:None, rhythm_source=None, first_beat=None):
    if style not in STYLES:raise ValueError('Elegí uno de los estilos de acompañamiento disponibles.')
    if not all(0<=value<=1 for value in (drum_level,guitar_level)):raise ValueError('Revisá el volumen de los instrumentos.')
    report('Leyendo el pulso y las notas de tu voz…')
    analysis=analyse(source,output.with_name('analisis-voz.wav'),binary,bpm,key,first_beat)
    if rhythm_source:
        rhythm=analyse(rhythm_source,output.with_name('analisis-ritmo.wav'),binary,bpm,key,first_beat)
        for field in ('bpm','confidence','estimated','beats'):analysis[field]=rhythm[field]
    voice=read_pcm(source);length=len(voice)
    report('Colocando batería y guitarra sobre el pulso de la grabación…')
    drums,guitar,chords,notes,electric=arrange_tracks(analysis,length,archive,style)
    # Backing fades in extended pauses; the vocal array is never processed.
    gate=np.zeros(length,dtype='float32');block=round(.1*RATE)
    levels=np.array([np.sqrt(np.mean(voice[j:j+block]**2)) for j in range(0,length,block)])
    threshold=max(.001,float(np.percentile(levels,85))*.025)
    active=levels>threshold
    hold=max(1,round(1.2/.1));activity=np.convolve(active.astype(float),np.ones(hold),mode='full')[:len(active)]>0
    gains=np.where(activity,1.,.12)
    gate=np.interp(np.arange(length),np.arange(len(gains))*block,gains).astype('float32')
    fade=min(round(RATE*.8),length)
    if fade:gate[-fade:]*=np.linspace(1,0,fade)
    def level_track(data,amount):
        rms=np.array([np.sqrt(np.mean(data[j:j+block]**2)) for j in range(0,length,block)])
        typical=float(np.percentile(rms[rms>1e-5],70)) if np.any(rms>1e-5) else 1.
        target=float(np.percentile(levels[active],70)) if active.any() else .03
        return data*(target/max(typical,1e-5))*amount*gate
    drums=level_track(drums,drum_level);guitar=level_track(guitar,guitar_level)
    backing=np.column_stack((drums+guitar*.92,drums+guitar))
    # Reduce only the backing at peaks. A loud syllable must not mute the
    # instruments for the whole recording or change the vocal gain.
    safe=np.ones_like(backing)
    positive=backing>1e-8;negative=backing<-1e-8
    safe[positive]=np.minimum(1,np.maximum(0,(32767/32768-voice[positive])/backing[positive]))
    safe[negative]=np.minimum(1,np.maximum(0,(-1-voice[negative])/backing[negative]))
    step=round(RATE*.01)
    chunk=np.array([safe[i:i+step].min() for i in range(0,length,step)])
    for _ in range(4):chunk=np.minimum(chunk,np.minimum(np.r_[chunk[0],chunk[:-1]],np.r_[chunk[1:],chunk[-1]]))
    envelope=np.interp(np.arange(length),np.arange(len(chunk))*step,chunk).astype('float32')
    # Rare half-block edge cases can only lower the instruments, never the voice.
    envelope=np.minimum(envelope,np.min(safe,axis=1))
    mixed=voice+backing*envelope[:,None]
    with wave.open(str(output),'wb') as f:
        f.setparams((2,2,RATE,0,'NONE','not compressed'));f.writeframes(np.rint(np.clip(mixed,-1,32767/32768)*32768).astype('<i2').tobytes())
    report('Acompañamiento listo. Tu voz conserva sus tiempos y su afinación.')
    return {k:analysis[k] for k in ('bpm','confidence','estimated','key')}|{'method':'sampled-instruments-v2','rhythmReference':'original' if rhythm_source else 'voice','beatTimes':[round(float(at),4) for at in analysis['beats']],'chords':[{'root':int(root),'third':int(third)} for root,third in chords],'voiceUnchanged':True,'instruments':['Batería','Guitarra eléctrica' if electric else 'Guitarra acústica'],'drumLevel':drum_level,'guitarLevel':guitar_level,'beats':len(analysis['beats']),'guitarEvents':len(notes),'duration':length/RATE,'firstBeat':analysis['beats'][0]}
