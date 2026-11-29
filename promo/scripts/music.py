"""Soundtracks for the reels, pure numpy synthesis (scripts/synth.py), so there is no licensing question.
usage: python scripts/music.py [reel] [yacht]   ->  public/music.wav, public/music-yacht.wav (44.1 kHz stereo)

reel:  120 BPM drive. Ship's horn for the hook (0-2.5 s), drop at 2.5 s, breakdown at 19 s, end 23 s.
yacht: 120 BPM lounge (half-time feel). Soft chords from frame 0, groove under the voice-over, end 23 s.
Every cut of src/timeline.ts lands on a beat (15 frames at 30 fps), and each gets a whoosh."""
import sys
import numpy as np
from synth import SR, Bus, rng, env, lp, saw, kick, snare, hat, whoosh, horn
B = 60 / 120

def reel():
    m = Bus(23.0)
    m.add(horn(int(1.05 * SR)), 0.02, 0.55)                  # hook: two horn blasts
    m.add(horn(int(1.2 * SR)), 1.2, 0.6)
    n = int(1.2 * SR); nz = rng.standard_normal(n); tt = np.arange(n) / SR
    m.add((nz - lp(nz, 300 + 6000 * tt / tt[-1])) * (tt / tt[-1]) ** 2, 1.3, 0.25)   # riser into the drop
    bass_notes = [55, 55, 65.4, 49]                          # A1 A1 C2 G1, one bar each
    start, brk = 2.5, 19.0; nb = int((brk - start) / B)
    for k in range(nb):
        t0 = start + k * B
        m.add(kick(), t0, 0.9)
        if k % 2 == 1: m.add(snare(), t0, 0.45, 0.1)
        m.add(hat(), t0 + B / 2, 0.18, -0.3); m.add(hat(), t0 + B / 4 * 3, 0.08, 0.3)
        f = bass_notes[(k // 4) % 4]; nn = int(B * SR * 0.9)
        m.add(np.tanh(2.5 * lp(saw(f, nn), 380) * env(nn, 0.005, 0.25)), t0 + B / 2, 0.38)   # off-beat bass
    for c in [2.5, 4.0, 5.5, 7.0, 8.5, 10.0, 11.5, 13.0, 16.0, 19.0]: m.add(whoosh(), c - 0.35, 0.22)
    for k in range(nb // 4 + 1):                             # pads that follow the bass
        t0 = start + k * 4 * B; f = bass_notes[k % 4] * 4; nn = int(4 * B * SR)
        pad = sum(saw(f * r, nn, ph) for r, ph in ((1, 0), (1.26, .3), (1.5, .6), (2.003, .1)))
        m.add(lp(pad, 1400) * np.sin(np.pi * np.arange(nn) / nn) ** 0.5, t0, 0.05, (-1) ** k * 0.4)
    m.add(kick(), brk, 1.0); m.add(snare(), brk, 0.4)        # CTA: one big hit, horn, pad tail
    m.add(horn(int(1.6 * SR)), brk + 0.05, 0.45)
    nn = int(3.9 * SR); pad = sum(saw(110 * r, nn) for r in (1, 1.26, 1.5))
    m.add(lp(pad, 900) * np.exp(-np.arange(nn) / SR / 1.6), brk, 0.12)
    for k in range(4): m.add(hat(), brk + 1.5 + k * B / 2, 0.08)
    m.write('music.wav')

def epiano(f, n):
    """Soft electric-piano-ish note: sine + a little 2nd/3rd harmonic, bell attack, gentle tremolo."""
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t * 3) + 0.1 * np.sin(2 * np.pi * 3 * f * t) * np.exp(-t * 6)
    return x * env(n, 0.006, 1.4) * (1 + 0.15 * np.sin(2 * np.pi * 4.5 * t))

def shaker(n=int(0.09 * SR)):
    nz = rng.standard_normal(n); t = np.arange(n) / SR
    return (nz - lp(nz, 5000)) * np.sin(np.pi * t / t[-1]) ** 2

def yacht():
    m = Bus(23.0)
    # Fmaj9 - Em7 - Dm9 - Cmaj7: warm, a little wistful, sunset on the aft deck
    chords = [(87.3, [349.2, 440, 523.3, 659.3, 784]), (82.4, [329.6, 392, 493.9, 587.3]),
              (73.4, [293.7, 349.2, 440, 523.3, 659.3]), (65.4, [261.6, 329.6, 392, 493.9])]
    bar = 4 * B; nbars = int(23 / bar) + 1
    for k in range(nbars):
        t0 = k * bar; root, notes = chords[k % 4]
        for j, f in enumerate(notes):                         # chord, lightly strummed, plus an off-beat re-hit
            m.add(epiano(f, int(bar * SR)), t0 + j * 0.012, 0.07, (j / len(notes) - 0.5) * 0.6)
            m.add(epiano(f, int(B * 1.5 * SR)), t0 + 2.5 * B + j * 0.01, 0.035, (0.5 - j / len(notes)) * 0.6)
        nn = int(bar * SR)                                    # round sine bass, root then fifth
        for b, (mul, d) in enumerate(((1, 0), (1, 1.5), (1.5, 2.5))):
            ln = int(B * 1.2 * SR); bt = np.arange(ln) / SR
            m.add(np.tanh(1.5 * np.sin(2 * np.pi * root * mul * bt)) * env(ln, 0.01, 0.5), t0 + d * B, 0.3)
    for k in range(int(23 / B)):
        t0 = k * B
        if t0 < 0.9: continue                                 # the hook opens on chords alone, then the groove
        if k % 4 == 0: m.add(kick() * 0.8, t0, 0.55)          # half-time: kick on 1, snap on 3
        if k % 4 == 2:
            m.add(snare() * 0.6, t0, 0.22, 0.15)
        m.add(shaker(), t0 + B / 2, 0.1, 0.35); m.add(shaker(), t0, 0.05, -0.35)
        if k % 2: m.add(hat(), t0 + 0.75 * B, 0.05, -0.2)
    for c in [3.0, 5.0, 8.0, 10.0, 12.0, 14.0, 17.0]: m.add(whoosh(), c - 0.35, 0.12)
    m.add(horn(int(1.0 * SR)), 17.05, 0.18)                   # a far-off horn as the CTA lands
    m.write('music-yacht.wav', drive=1.1, fade=1.2)

for name in sys.argv[1:] or ['reel', 'yacht']: {'reel': reel, 'yacht': yacht}[name]()
