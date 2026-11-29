"""Generate the reel's soundtrack: a ship's horn for the hook, then a 120 BPM beat whose bars land on the cuts.
Pure numpy synthesis, so there is no licensing question. Writes public/music.wav (44.1 kHz stereo).
Timeline (seconds) matches src/timeline.ts: horn 0-2.5, drop at 2.5, breakdown at 19, end 23."""
import numpy as np, wave, os
SR = 44100; BPM = 120; B = 60 / BPM; DUR = 23.0
N = int(SR * DUR); L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(7)
t_all = np.arange(N) / SR

def add(sig, at, gain=1.0, pan=0.0):
    i = int(at * SR); sig = sig[: max(0, N - i)]
    L[i:i + len(sig)] += sig * gain * (1 - max(0, pan)); R[i:i + len(sig)] += sig * gain * (1 + min(0, pan))

def env(n, a, d):
    e = np.ones(n); na = max(1, int(a * SR)); e[:na] = np.linspace(0, 1, na)
    return e * np.exp(-np.arange(n) / SR / d)

def lp(x, fc):  # one-pole low-pass
    a = np.broadcast_to(np.exp(-2 * np.pi * np.asarray(fc, float) / SR), x.shape)
    y = np.empty_like(x); s = 0.0
    for i in range(len(x)): s = (1 - a[i]) * x[i] + a[i] * s; y[i] = s
    return y

def saw(f, n, ph=0.0):
    t = np.arange(n) / SR; return 2 * ((f * t + ph) % 1) - 1

def kick(n=int(0.45 * SR)):
    t = np.arange(n) / SR; f = 45 + 110 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 7) + 0.3 * np.tanh(4 * np.sin(2 * np.pi * np.cumsum(f) / SR)) * np.exp(-t * 30)

def snare(n=int(0.3 * SR)):
    t = np.arange(n) / SR; nz = rng.standard_normal(n)
    return (0.6 * (nz - lp(nz, 1500)) * np.exp(-t * 14) + 0.4 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25))

def hat(n=int(0.06 * SR)):
    nz = rng.standard_normal(n); return (nz - lp(nz, 7000)) * np.exp(-np.arange(n) / SR * 60)

def whoosh(n=int(0.5 * SR)):
    nz = rng.standard_normal(n); t = np.arange(n) / SR; e = np.sin(np.pi * t / t[-1]) ** 2
    hp = nz - lp(nz, 600 + 4000 * t / t[-1]); return hp * e

# --- hook: two blasts of a ship's horn (A1 + E2, a big ship's low chord), with a sub boom under the drop
def horn(n):
    t = np.arange(n) / SR; vib = 1 + 0.004 * np.sin(2 * np.pi * 5 * t)
    x = sum(g * saw(f * vib, n) for f, g in ((55, 1), (82.4, 0.7), (110, 0.35)))
    x = lp(lp(x, 900), 900); e = np.minimum(1, t / 0.08) * np.minimum(1, (t[-1] - t) / 0.25)
    return np.tanh(1.6 * x) * e
add(horn(int(1.05 * SR)), 0.02, 0.55)
add(horn(int(1.2 * SR)), 1.2, 0.6)
# riser into the drop
n = int(1.2 * SR); nz = rng.standard_normal(n); tt = np.arange(n) / SR
add((nz - lp(nz, 300 + 6000 * tt / tt[-1])) * (tt / tt[-1]) ** 2, 1.3, 0.25)

# --- groove 2.5 s → 19 s (33 beats)
bass_notes = [55, 55, 65.4, 49]   # A1 A1 C2 G1, one bar each
start, brk = 2.5, 19.0
nb = int((brk - start) / B)
for k in range(nb):
    t0 = start + k * B
    add(kick(), t0, 0.9)
    if k % 2 == 1: add(snare(), t0, 0.45, 0.1)
    add(hat(), t0 + B / 2, 0.18, -0.3); add(hat(), t0 + B / 4 * 3, 0.08, 0.3)
    f = bass_notes[(k // 4) % 4]; nn = int(B * SR * 0.9)
    bs = lp(saw(f, nn), 380) * env(nn, 0.005, 0.25)
    add(np.tanh(2.5 * bs), t0 + B / 2, 0.38)        # off-beat bass, pumping against the kick
# a whoosh on every cut (cuts are every 1.5 s from 2.5 s, then 13 s, 16 s)
for c in [2.5, 4.0, 5.5, 7.0, 8.5, 10.0, 11.5, 13.0, 16.0, 19.0]:
    add(whoosh(), c - 0.35, 0.22, 0.0)
# pads: a held chord that follows the bass
for k in range(nb // 4 + 1):
    t0 = start + k * 4 * B; f = bass_notes[k % 4] * 4; nn = int(4 * B * SR)
    pad = sum(saw(f * r, nn, ph) for r, ph in ((1, 0), (1.26, .3), (1.5, .6), (2.003, .1)))
    add(lp(pad, 1400) * np.sin(np.pi * np.arange(nn) / nn) ** 0.5, t0, 0.05, (-1) ** k * 0.4)

# --- breakdown / CTA 19 → 23 s: one big hit, horn, pad tail
add(kick(), brk, 1.0); add(snare(), brk, 0.4)
add(horn(int(1.6 * SR)), brk + 0.05, 0.45)
nn = int(3.9 * SR); pad = sum(saw(110 * r, nn) for r in (1, 1.26, 1.5))
add(lp(pad, 900) * np.exp(-np.arange(nn) / SR / 1.6), brk, 0.12)
for k in range(4): add(hat(), brk + 1.5 + k * B / 2, 0.08)

# master: gentle glue + limiter + fades
mix = np.stack([L, R]); mix = np.tanh(mix * 1.3) / np.tanh(1.3)
mix /= np.max(np.abs(mix)) / 0.92
fo = int(0.6 * SR); mix[:, -fo:] *= np.linspace(1, 0, fo)
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'music.wav')
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix.T * 32767).astype('<i2').tobytes())
print('wrote', out)
