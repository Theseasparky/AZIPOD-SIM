"""Tiny numpy synth shared by the soundtrack scripts: a stereo bus, envelopes, filters, drums, a ship's horn."""
import numpy as np, wave, os
SR = 44100
rng = np.random.default_rng(7)

class Bus:
    def __init__(self, dur): self.N = int(SR * dur); self.L = np.zeros(self.N); self.R = np.zeros(self.N)
    def add(self, sig, at, gain=1.0, pan=0.0):
        i = int(at * SR); sig = sig[: max(0, self.N - i)]
        self.L[i:i + len(sig)] += sig * gain * (1 - max(0, pan)); self.R[i:i + len(sig)] += sig * gain * (1 + min(0, pan))
    def write(self, name, drive=1.3, fade=0.6):
        mix = np.stack([self.L, self.R]); mix = np.tanh(mix * drive) / np.tanh(drive)
        mix /= np.max(np.abs(mix)) / 0.92
        fo = int(fade * SR); mix[:, -fo:] *= np.linspace(1, 0, fo)
        out = os.path.join(os.path.dirname(__file__), '..', 'public', name)
        with wave.open(out, 'wb') as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((mix.T * 32767).astype('<i2').tobytes())
        print('wrote', out)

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


def horn(n):
    """A big ship's horn: A1 + E2 + A2 saws, low-passed, with a slow vibrato."""
    t = np.arange(n) / SR; vib = 1 + 0.004 * np.sin(2 * np.pi * 5 * t)
    x = sum(g * saw(f * vib, n) for f, g in ((55, 1), (82.4, 0.7), (110, 0.35)))
    x = lp(lp(x, 900), 900); e = np.minimum(1, t / 0.08) * np.minimum(1, (t[-1] - t) / 0.25)
    return np.tanh(1.6 * x) * e
