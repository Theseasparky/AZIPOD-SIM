"""Soundtracks for the reels, pure numpy synthesis (scripts/synth.py), so there is no licensing question.
usage: python scripts/music.py [reel] [yacht] [chart]  ->  public/music.wav, music-yacht.wav, music-chart.wav (44.1 kHz stereo)

reel:  120 BPM drive. Ship's horn for the hook (0-2.5 s), drop at 2.5 s, breakdown at 19 s, end 23 s.
chart: 120 BPM, sonar pings and a 16th arpeggio (radar-room techno), cuts at 3, 6, 9, 11.5, 14, 17, 19 s, end 23 s.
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

def ping(f=1180, n=int(1.6 * SR)):
    """Sonar ping: a pure tone with a fast attack, long decay and a soft echo."""
    t = np.arange(n) / SR; x = np.sin(2 * np.pi * f * t) * np.exp(-t * 3.2) * np.minimum(1, t / 0.004)
    e = np.zeros(n); d = int(0.32 * SR); e[d:] = x[:-d] * 0.35
    return x + e

def pluck(f, n=int(0.22 * SR)):
    t = np.arange(n) / SR; x = saw(f, n) * 0.6 + np.sin(2 * np.pi * f * t)
    return lp(x, 2600) * np.exp(-t * 16)

def chart():
    m = Bus(23.0)
    m.add(ping(), 0.02, 0.5, -0.2); m.add(ping(), 1.5, 0.35, 0.2)          # hook: two pings, nothing else
    cuts = [3.0, 6.0, 9.0, 11.5, 14.0, 17.0, 19.0]
    for c in cuts: m.add(ping(1180 if c < 19 else 880, int(1.2 * SR)), c, 0.16, 0.3); m.add(whoosh(), c - 0.35, 0.14)
    # arpeggio Am - F - C - G, 16ths, from the hook's second ping
    arp = [[220, 261.6, 329.6, 440], [174.6, 220, 261.6, 349.2], [130.8, 196, 261.6, 329.6], [196, 246.9, 293.7, 392]]
    bass = [55, 43.65, 65.4, 49]
    s16 = B / 4
    for k in range(int((19.0 - 1.5) / s16)):
        t0 = 1.5 + k * s16; bar = int((t0 - 1.5) / (4 * B)) % 4; ns = arp[bar]
        m.add(pluck(ns[[0, 1, 2, 3, 2, 1, 3, 2][k % 8]] * (2 if k % 16 >= 8 else 1)), t0, 0.07 * min(1, (t0 - 1.5) / 1.5 + 0.2), 0.25 * (-1) ** k)
    for k in range(int((19.0 - 3.0) / B)):                                    # the groove from the first cut
        t0 = 3.0 + k * B; bar = int((t0 - 1.5) / (4 * B)) % 4
        m.add(kick(), t0, 0.7)
        if k % 2: m.add(snare() * 0.7, t0, 0.25, 0.1)
        m.add(hat(), t0 + B / 2, 0.14, -0.3)
        nn = int(B * SR * 0.85)
        m.add(np.tanh(2 * lp(saw(bass[bar], nn), 300) * env(nn, 0.005, 0.2)), t0 + B / 2, 0.32)
    m.add(kick(), 19.0, 0.9); m.add(ping(880, int(2.5 * SR)), 19.02, 0.4)   # CTA: hit and a lower ping
    nn = int(3.9 * SR); pad = sum(saw(110 * r, nn) for r in (1, 1.19, 1.5))
    m.add(lp(pad, 800) * np.exp(-np.arange(nn) / SR / 1.8), 19.0, 0.1)
    m.write('music-chart.wav', drive=1.2, fade=0.8)

for name in sys.argv[1:] or ['reel', 'yacht', 'chart']: {'reel': reel, 'yacht': yacht, 'chart': chart}[name]()
