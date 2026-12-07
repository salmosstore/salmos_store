"""Arrange a pop-rock band around a clean vocal and its refrain."""
from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
import json
import math
from pathlib import Path
import re
import sys
import unicodedata

import numpy as np

from accompaniment import RATE, analyse, load_samples, sampled_guitar, sustained_chords, vocal_notes, voice_tuning


@dataclass(frozen=True)
class Phrase:
    start: float
    end: float
    contour: np.ndarray


def word_parts(value):
    normalized = unicodedata.normalize('NFKD', value.casefold())
    return re.findall(r'[a-z0-9]+', ''.join(c for c in normalized if not unicodedata.combining(c)))


def timed_refrains(words, cue):
    timeline = [(token, float(start)) for word, start in words for token in word_parts(word)]
    tokens = [word for word, _ in timeline]
    expected = word_parts(cue)
    matches = []
    if expected:
        size = len(expected)
        for start in range(len(tokens)):
            for width in range(max(1, size - 1), size + 2):
                passage = tokens[start:start + width]
                if len(passage) != width:
                    continue
                confidence = SequenceMatcher(None, expected, passage, autojunk=False).ratio()
                if confidence >= .81:
                    matches.append((confidence, timeline[start][1]))
    else:
        phrases = {}
        for i in range(len(tokens) - 5):
            phrase = tuple(tokens[i:i + 6])
            if len(set(phrase)) >= 4:
                phrases.setdefault(phrase, []).append(timeline[i][1])
        repeated = [times for times in phrases.values() if len(times) >= 2 and times[-1] - times[0] >= 7]
        if repeated:
            times = max(repeated, key=lambda values: (len(values), -values[0]))
            matches = [(1, time) for time in times]
    selected = []
    for _, time in sorted(matches, key=lambda pair: (-pair[0], pair[1])):
        if all(abs(time - previous) > 3.5 for previous in selected):
            selected.append(time)
    return sorted(selected)


def vocal_phrases(analysis):
    rms, pitch = analysis['rms'], analysis['pitch']
    hop, offset = analysis['hop'], analysis['frameOffset']
    threshold = max(.003, .065 * float(np.percentile(rms, 90)))
    voiced = np.flatnonzero(np.isfinite(pitch) & (rms > threshold))
    if not len(voiced):
        return []
    groups = np.split(voiced, np.flatnonzero(np.diff(voiced) * hop > .80) + 1)
    phrases = []
    for group in groups:
        a, b = int(group[0]), int(group[-1])
        if ((b - a) * hop < .35 or len(group) * hop < .20 or
                np.percentile(rms[group], 68) < max(.004, 2.2 * threshold)):
            continue
        low = max(0, a - int(.22 / hop))
        before = np.flatnonzero(rms[low:a] < threshold)
        onset = low + int(before[-1]) + 1 if len(before) else low
        if phrases and onset * hop + offset <= phrases[-1].end:
            onset = a
        contour = np.interp(np.linspace(a, b, 25), group, pitch[group])
        phrases.append(Phrase(max(0, onset * hop + offset - .02), min(analysis['duration'], b * hop + offset + hop), contour))
    return phrases


def repeated_block(phrases):
    """Compare sequences of sung lines. Return only repeated multi-line sections."""
    if len(phrases) < 6:
        return []
    contour = np.array([phrase.contour for phrase in phrases])
    span = np.array([phrase.end - phrase.start for phrase in phrases])
    best = None
    for first in range(min(4, len(phrases) - 5)):
        for width in range(3, min(9, (len(phrases) - first) // 2 + 1)):
            gap = phrases[first + width].start - phrases[first].start
            if not 10 <= gap <= 36:
                continue
            repeated = [first]
            distances = []
            for next_start in range(first + width, len(phrases) - 1, width):
                size = min(width, len(phrases) - next_start)
                delta = (contour[first:first + size] - contour[next_start:next_start + size] + 6) % 12 - 6
                error = float(np.mean(np.quantile(np.abs(delta), .70, axis=1)))
                duration_error = float(np.mean(np.abs(np.log(span[first:first + size] / span[next_start:next_start + size]))))
                if error > 1.84 or duration_error > .40:
                    break
                repeated.append(next_start)
                distances.append(error + duration_error)
            if len(repeated) >= 2:
                score = len(repeated) * width - .75 * first - 2.5 * float(np.mean(distances))
                if best is None or score > best[0]:
                    best = score, [phrases[i].start for i in repeated]
    return best[1] if best else []


def chorus_entries(analysis, phrases, words, cue, manual, period):
    detected = timed_refrains(words, cue)
    method = 'lyrics' if detected else 'phrasing'
    if not detected:
        detected = repeated_block(phrases)
    positions = [p.start for p in phrases]
    if method == 'lyrics' and positions:
        detected = [min(positions, key=lambda start: abs(start - t))
                    if min(abs(start - t) for start in positions) < .42 else t for t in detected]
    if manual is not None:
        detected = [manual, *(t for t in detected if abs(t - manual) >= 7.5)]
        method = 'marked'
    if not detected:
        # Make the first full section turn at a real vocal entrance when the
        # lyric is unavailable and the melody doesn't repeat cleanly.
        minimum = positions[0] + min(32 * period, analysis['duration'] * .31) if positions else 32 * period
        suitable = [t for t in positions if minimum - period <= t <= analysis['duration'] - 5 * period]
        detected = suitable[:1] or [min(minimum, analysis['duration'] * .60)]
        method = 'estimated'
    entries = []
    first_voice = positions[0] if positions else 0
    for t in sorted(detected):
        if t < 0 or t >= analysis['duration'] - period:
            continue
        if entries and t - entries[-1] < 8 * period:
            continue
        entries.append(float(t))
    # When a sung hook opens the recording, introduce it, then open up on its
    # next occurrence. An explicit mark always cues the band immediately.
    if manual is None and len(entries) > 1 and entries[0] - first_voice < 5 * period:
        entries.pop(0)
    return entries[:10], method


def find_period(analysis, phrases, preferred=None):
    if preferred is not None and 55 <= preferred <= 200:
        return 60 / preferred, False
    hop, onset = analysis['hop'], analysis['onsets']
    flux = np.maximum(0, onset - np.percentile(onset, 58))
    if phrases:
        time = np.arange(len(flux)) * hop + analysis['frameOffset']
        mask = np.zeros(len(flux), dtype=bool)
        for phrase in phrases:
            mask |= (time >= phrase.start - .10) & (time <= phrase.end + .14)
        flux *= mask
    flux -= np.mean(flux)
    length = min(len(flux) // 2, round(3.8 / hop))
    if length < 8 or not np.any(flux):
        return 60 / 128, True
    lags = np.arange(1, length + 1) * hop
    energy = max(1e-8, float(flux @ flux))
    correlation = [float(flux[i:] @ flux[:-i]) / energy for i in range(1, length + 1)]
    periods = np.linspace(60 / 171, 60 / 82, 380)
    evidence = sum(weight * np.interp(periods * n, lags, correlation, right=0)
                   for n, weight in ((1, .52), (2, .29), (3, .09), (4, .10)))
    index = int(np.argmax(evidence - .058 * np.abs(np.log2(periods / .439))))
    return (float(periods[index]), False) if evidence[index] > .076 else (60 / 128, True)


def beat_grid(duration, first, entries, period):
    start = first - 4 * period * math.floor(first / (4 * period))
    beats = [start]
    for point in entries:
        distance = point - beats[-1]
        if distance <= .13:
            continue
        count = 4 * max(1, round(distance / (4 * period)))
        if not .62 * period <= distance / count <= 1.43 * period:
            continue
        beats.extend(float(t) for t in np.linspace(beats[-1], point, count + 1)[1:])
    beats.extend(float(t) for t in np.arange(beats[-1] + period, duration + 4 * period, period))
    return np.array(beats)


def estimate_sections(analysis, words, cue, manual, bpm):
    phrases = vocal_phrases(analysis)
    period, estimated = find_period(analysis, phrases, bpm)
    starts, method = chorus_entries(analysis, phrases, words, cue, manual, period)
    first = phrases[0].start if phrases else 0.
    if starts and starts[0] < first + 2.5 * period:
        first = starts[0]
    grid = beat_grid(analysis['duration'], first, starts, period)
    points = []
    for start in starts:
        index = 4 * int(np.argmin(np.abs(grid[::4] - start)))
        if index < len(grid) and grid[index] < analysis['duration']:
            points.append(index)
    points = sorted(set(points))
    spans = [(index, min(index + 32, points[i + 1] - 8 if i + 1 < len(points) and points[i + 1] - index >= 20 else
                        points[i + 1] if i + 1 < len(points) else len(grid))) for i, index in enumerate(points)]
    markers = [{'start': round(float(grid[index]), 3), 'end': round(min(analysis['duration'], float(grid[min(end, len(grid)-1)])), 3)}
               for index, end in spans]
    actual = float(np.median(np.diff(grid))) if len(grid)>1 else period
    return grid, spans, markers, method, round(60 / actual, 1), estimated


def add_hit(track, sample, at, gain, pan=0.):
    start = round(at * RATE)
    left = max(0, -start)
    start = max(0, start)
    size = min(len(track) - start, len(sample) - left)
    if size <= 0:
        return
    values = sample[left:left + size] * gain
    if track.ndim == 1:
        track[start:start + size] += values
    else:
        angle = (pan + 1) * math.pi / 4
        track[start:start + size, 0] += values * math.cos(angle)
        track[start:start + size, 1] += values * math.sin(angle)


def eq_sample(audio, low, high):
    hz = np.fft.rfftfreq(len(audio), 1 / RATE)
    gain = (hz / np.maximum(hz, low))**1.25 * np.minimum(1., high / np.maximum(hz, high))**2
    return np.fft.irfft(np.fft.rfft(audio) * gain, n=len(audio)).astype(np.float32)


def cymbal_sample(seed, seconds, cutoff, decay):
    rng = np.random.default_rng(seed)
    time = np.arange(round(seconds * RATE), dtype=np.float32) / RATE
    noise = eq_sample(rng.standard_normal(len(time)), cutoff, 13750)
    pulse = .72 + .28 * np.sin(2 * np.pi * 31 * time)
    return (np.tanh(noise * 1.1) * pulse * np.minimum(time / .013, 1) * np.exp(-time / decay)).astype(np.float32)


def band_tracks(analysis, grid, spans, archive, length, variant):
    bank = load_samples(archive)
    rng = np.random.default_rng(9109 + variant)
    lead = vocal_notes(analysis)
    tuning = voice_tuning(lead)
    actual = [float(t) for t in grid if t < analysis['duration']]
    harmonic = {**analysis, 'beats': actual or [0.]}
    chords = sustained_chords(harmonic, lead)
    guitar = sampled_guitar(bank, True, .050)
    crash = cymbal_sample(5311, 2., 3900, .42)
    open_hat = cymbal_sample(9110, .51, 5300, .09)
    snare = eq_sample(bank['snare'], 135, 10600)
    kick = eq_sample(bank['kick'], 35, 7200)
    hat = eq_sample(bank['hat'], 2300, 14000)
    tom = np.interp(np.arange(round(.36 * RATE)) * 1.7, np.arange(len(kick)), kick).astype(np.float32)
    tom = eq_sample(tom, 71, 3900)
    entries = {start for start, _ in spans}
    bars = []
    for index, (root, quality) in enumerate(chords):
        beat = index * 4
        if beat + 1 >= len(grid):
            break
        full = any(a <= beat < b for a, b in spans)
        build = any(0 < a - beat <= 8 for a, _ in spans)
        stage = 2 if full else 1 if build else 0
        bars.append((beat, root, quality, stage))
    indices = np.arange(len(grid))
    def tick(beat):
        return float(np.interp(beat, indices, grid))
    duck_starts = [tick(i) for i in entries]
    def is_gap(time):
        return any(0 < start - time < .24 for start in duck_starts)

    for stem, name, channels, balance in (
        ('drums', 'Batería pop rock', 2, .73), ('bass', 'Bajo eléctrico', 1, .52),
        ('guitar', 'Guitarras eléctricas L/R', 2, .70), ('keys', 'Teclas del estribillo', 2, .28)
    ):
        track = np.zeros((length, 2) if channels == 2 else length, dtype=np.float32)
        events = []
        if len(bars) and .34 < grid[0] < 3.2:
            start = max(.07, grid[0] - .63)
            if stem == 'drums':
                add_hit(track, hat, start, .17, -.39)
                add_hit(track, kick, (start+grid[0])/2, .16)
            elif stem == 'guitar':
                root = bars[0][1]
                low = 40 + (root-40) % 12
                for i in (0,7):
                    muted = guitar(low+i, .25)
                    add_hit(track, eq_sample(np.tanh(muted*2.4), 105, 4110), start+.009*(i>0), .17, -.45)
        for beat, root, quality, stage in bars:
            full, build = stage == 2, stage == 1
            last = beat + 4 in entries
            unit = max(.10, (tick(beat + 4) - tick(beat)) / 4)
            at = tick(beat)
            parity = (beat // 4 + variant) % 4
            strength = ( .47, .72, 1. )[stage]
            if stem == 'drums':
                kicks = ((0, 2), (0, 2, 2.75), (0, .75, 2, 2.5), (0, 1.5, 2.25, 3.5))[2 + (parity % 2) if full else int(build)]
                for i in kicks:
                    time = tick(beat + i)
                    if not is_gap(time):
                        add_hit(track, kick, time, (.85 if i % 1 == 0 else .56) * strength)
                        events.append(time)
                for i in (1., 3.):
                    time = tick(beat + i) + .009
                    if last and i == 3:
                        continue
                    add_hit(track, snare, time, strength * (.94 if full else .68))
                    if full:
                        add_hit(track, snare, time + .014, .16, .19)
                        add_hit(track, snare, time + .032, .11, -.34)
                    events.append(time)
                for i in range(8):
                    time = tick(beat + i / 2) + .006 + float(rng.uniform(-.003, .004))
                    if is_gap(time) or not (full or build or i % 2 == 0):
                        continue
                    opened = full and i in (3, 7)
                    add_hit(track, open_hat if opened else hat, time, strength * (.19 if opened else .26 if i % 2 == 0 else .15), -.30)
                if beat in entries or full and parity == 0:
                    add_hit(track, crash, at, .37 if beat in entries else .19, .51)
                if last or full and parity == 3:
                    for offset, power, pan in ((2.75,.38,-.28),(3.15,.51,-.07),(3.5,.49,.26)):
                        add_hit(track, tom, tick(beat + offset), power, pan)
                    if last:
                        add_hit(track, crash[:round(.46*RATE)][::-1], tick(beat + 4) - .49, .14, .40)
            elif stem == 'bass':
                midi = 29 + (root - 29) % 12
                hits = ((0,1.7,0,.64),(2,1.42,0,.58))
                if build:
                    hits = ((0,1.2,0,.76),(1.5,.42,0,.60),(2,1.10,0,.70),(3.25,.49,7,.59))
                if full:
                    hits = ((0,.65,0,.96),(.75,.54,0,.70),(1.5,.44,0,.64),(2,.68,0,.89),
                            (2.75,.49,0,.68),(3.5,.34,7 if parity==3 else 0,.63))
                for offset, hold, interval, power in hits:
                    time = tick(beat + offset) + .006
                    if is_gap(time):
                        continue
                    freq = 440 * 2**((midi+interval+tuning-69)/12)
                    time_axis = np.arange(round(RATE*(hold*unit+.066)), dtype=np.float32) / RATE
                    phase = time_axis * (2*np.pi*freq)
                    body = np.sin(phase) + .32*np.sin(2*phase)*np.exp(-time_axis*4) + .135*np.sin(3*phase)*np.exp(-time_axis*9)
                    body *= np.minimum(time_axis/.012,1)*np.exp(-time_axis*1.25)*np.minimum((len(time_axis)/RATE-time_axis)/.064,1)
                    strings = guitar(round(midi+interval+tuning, 2), round(hold*unit, 2))
                    body[:len(strings)] += .52 * strings
                    add_hit(track, np.tanh(body*1.12), time, power*strength)
                    events.append(time)
            elif stem == 'guitar':
                base = 40 + (root - 40) % 12
                patterns = ((0,.43,.79),(1.5,.27,.47),(2,.51,.73),(3.5,.18,.42))
                if build:
                    patterns = ((0,.62,.88),(.75,.18,.57),(1.5,.24,.65),(2,.65,.92),(3.5,.25,.67))
                if full:
                    patterns = ((0,1.28,1.),(1.5,.36,.68),(2,1.26,.93),(3.5,.32,.72)) if parity%2==0 else (
                        (0,.93,1.),(1,.41,.63),(1.75,.21,.57),(2,1.32,.96),(3.5,.32,.69))
                for offset, span, power in patterns:
                    time = tick(beat+offset)
                    if is_gap(time):
                        continue
                    hold = min(span*unit, max(.075, tick(beat+4) - time - (.23 if last else .018)))
                    for side in (-1, 1):
                        notes = [base,base+7,base+12] if side < 0 else [base+7,base+12,base+19]
                        if not full:
                            notes = notes[:2]
                        for string, midi in enumerate(notes):
                            detune = tuning + .022*side + float(rng.normal(0,.010))
                            sound = guitar(round(midi+detune, 2), round(hold, 2))
                            if len(sound)<8:
                                continue
                            attack = .097 if not full else .36
                            if not full:
                                envelope = np.exp(-np.arange(len(sound))/(RATE*attack))
                                sound = sound * envelope
                            drive = 2.6 if not full else 5.1 if side < 0 else 4.0
                            amp = eq_sample(np.tanh(sound*drive),100 if side<0 else 151,5400 if full else 3710)
                            when = time + side*.009 + string*.010 + float(rng.uniform(-.003,.004))
                            level = power * strength * (.88**string) * (.95 if side<0 else .86)
                            add_hit(track, amp, when, level, side*.80)
                            if full:
                                add_hit(track, amp, when+.043, level*.085, -side*.64)
                    events.append(time)
            elif stage:
                # A wide sustained chord behind the band. The guitar keeps the
                # rhythmic figure and the keyboard supplies the missing thirds.
                for i, semitone in enumerate((0,7,12+quality,14)):
                    midi = 50 + (root - 50) % 12 + semitone
                    size = round(unit*RATE*(3.63 if full else 3.12))
                    time_axis = np.arange(size, dtype=np.float32) / RATE
                    freq = 440*2**((midi+tuning-69)/12)
                    phase=2*np.pi*freq*time_axis
                    wave = (np.sin(phase) + .16*np.sin(phase*2.004) + .08*np.sin(phase*2.993))
                    wave *= np.minimum(time_axis/.093,1)*np.minimum((len(time_axis)/RATE-time_axis)/.18,1)*np.exp(-time_axis*.48)
                    add_hit(track, wave, at+.014*i, (.17/(1+i*.14))*strength, -.60 if i%2==0 else .62)
                events.append(at)
        yield stem, name, track, balance, events


def render_pop_rock(source, folder, archive, binary, report, variant, words=None, cue='', manual=None, bpm=None):
    import soundfile as sf
    report('Midiendo el pulso y las frases de la voz limpia…', .19)
    analysis = analyse(source, folder/'analisis-voz.wav', binary)
    grid, spans, markers, method, tempo, estimated = estimate_sections(analysis, words or [], cue, manual, bpm)
    info = sf.info(source)
    length = round(info.frames * RATE / info.samplerate)
    seconds = length / RATE
    voice = max(.025, float(np.percentile(analysis['rms'], 79)))
    beats = [round(float(time), 4) for time in grid if time < seconds]
    layers = []
    report('Grabando batería, bajo y guitarras con el cambio de energía del estribillo…', .48)
    for key, name, track, ratio, events in band_tracks(analysis, grid, spans, archive, length, variant):
        window = RATE // 10
        size = len(track) // window * window
        if not size:
            continue
        channels = 1 if track.ndim == 1 else track.shape[1]
        blocks = track[:size].reshape(-1, window, channels)
        levels = np.sqrt(np.einsum('ijk,ijk->i',blocks,blocks)/(window*channels))
        audible = levels[levels>.001]
        if not len(audible):
            continue
        track *= min(voice*ratio / float(np.percentile(audible, 66)), .76 / max(1e-8, float(np.max(np.abs(track)))))
        fade = min(len(track), round(.28*RATE))
        envelope = np.linspace(1, 0, fade, dtype=np.float32)
        track[-fade:] *= envelope[:, None] if track.ndim == 2 else envelope
        filename = key+'-pop-rock.flac'
        sf.write(folder/filename, track, RATE, subtype='PCM_24', format='FLAC')
        layers.append({'key':key,'name':name,'file':filename,'kind':'instrument','origin':'pop-rock-arrangement',
                       'duration':seconds,'beats':beats,'events':sorted({round(time,4) for time in events if 0<=time<seconds})})
    if not layers:
        raise RuntimeError('No se obtuvo una base audible para esta grabación.')
    return layers, tempo, estimated, {'kind':'pop-rock','sections':markers,'source':method}


def transcribe_cached(source, cache, cue):
    from faster_whisper import WhisperModel
    model = WhisperModel('base', device='cpu', compute_type='int8', cpu_threads=3,
                         local_files_only=True, download_root=cache)
    segments, _ = model.transcribe(source, language='es', beam_size=3, word_timestamps=True,
                                   condition_on_previous_text=False, initial_prompt=cue or None)
    return [(word.word, round(word.start,3)) for phrase in segments if phrase.no_speech_prob < .80
            for word in (phrase.words or []) if word.probability >= .32 and word.start is not None]


if __name__ == '__main__' and sys.argv[1:2] == ['--transcribe']:
    print(json.dumps(transcribe_cached(*sys.argv[2:]), ensure_ascii=False))
