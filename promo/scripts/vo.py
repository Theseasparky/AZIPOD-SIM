#!/usr/bin/env python3
"""Voice-over with Kokoro-82M (Apache-2.0): one WAV per line in public/vo/<reel>_<i>.wav, sped up where a line
would overrun its slot ("max", seconds), and public/vo/timing.json with where each line starts and how long it runs.
Needs Python 3.10-3.12: pip install "kokoro>=0.9.4" soundfile torch, plus espeak-ng.
usage: python scripts/vo.py [reel ...]      (--level: only re-level the WAVs already there)"""
import json, os, sys
import numpy as np, soundfile as sf

def level(a, rms=0.17):
    """Same loudness for every line and both voices: RMS of the voiced part to about -15 dBFS, peaks soft-limited."""
    v = a[np.abs(a) > 0.02]; g = rms / max(1e-6, np.sqrt(np.mean(v ** 2))) if len(v) else 1.0
    return np.tanh(a * g / 0.95) * 0.95
if '--level' in sys.argv:
    import glob
    d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'vo')
    for f in sorted(glob.glob(os.path.join(d, '*.wav'))): a, sr = sf.read(f); sf.write(f, level(a), sr); print('levelled', os.path.basename(f))
    sys.exit()
from kokoro import KPipeline
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', 'public', 'vo'); os.makedirs(OUT, exist_ok=True)
cfg = json.load(open(os.path.join(HERE, 'vo.json')))
tpath = os.path.join(OUT, 'timing.json'); timing = json.load(open(tpath)) if os.path.exists(tpath) else {}
pipes = {}
def say(text, voice, speed):
    lang = voice[0]
    if lang not in pipes: pipes[lang] = KPipeline(lang_code=lang, repo_id='hexgrad/Kokoro-82M')
    a = np.concatenate([np.asarray(x) for _, _, x in pipes[lang](text, voice=voice, speed=speed)])
    nz = np.flatnonzero(np.abs(a) > 0.01)                 # trim the silence Kokoro leaves at either end
    return a[max(0, nz[0] - 240): nz[-1] + 2400] if len(nz) else a
for reel in sys.argv[1:] or cfg.keys():
    c = cfg[reel]; timing[reel] = []
    for i, ln in enumerate(c['lines']):
        sp = c['speed']; a = say(ln['text'], c['voice'], sp)
        while len(a) / 24000 > ln['max'] and sp < 1.35:      # too long for its slot: a touch faster
            sp = round(sp + 0.05, 2); a = say(ln['text'], c['voice'], sp)
        a = level(a)
        sf.write(os.path.join(OUT, f'{reel}_{i}.wav'), a, 24000)
        timing[reel].append({ 'at': ln['at'], 'dur': round(len(a) / 24000, 3), 'text': ln['text'] })
        print(f"{reel} {i} {len(a)/24000:.2f}s / {ln['max']}s @ {sp}  {ln['text']}")
json.dump(timing, open(tpath, 'w'), indent=1)
