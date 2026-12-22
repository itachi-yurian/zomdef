"""
Sound toolkit: oscillators, noise, filters, envelopes, voices, rooms, dynamics and meters.
Everything is a float32 numpy array at SR, mono (n,) or stereo (n, 2).
"""
import math

import numpy as np
from numba import njit
from scipy import signal as sg

SR = 44100
TAU = math.tau


# ---- time and envelopes ------------------------------------------------------------------------------
def secs(d):
    return int(round(d * SR))


def tt(d):
    return np.arange(secs(d), dtype=np.float64) / SR


def rng(seed):
    return np.random.default_rng(seed)


def curve(points, d=None, power=1.0):
    """Straight lines through (time, value) points; `power` > 1 bends every segment towards its end."""
    p = np.array(points, np.float64)
    d = p[-1, 0] if d is None else d
    t = tt(d)
    if power == 1.0:
        return np.interp(t, p[:, 0], p[:, 1])
    i = np.clip(np.searchsorted(p[:, 0], t, 'right') - 1, 0, len(p) - 2)
    u = np.clip((t - p[i, 0]) / np.maximum(p[i + 1, 0] - p[i, 0], 1e-9), 0, 1) ** power
    return p[i, 1] + (p[i + 1, 1] - p[i, 1]) * u


def glide(points, d=None):
    """Like curve(), but in equal steps of pitch (for frequencies)."""
    return np.exp(curve([(t, math.log(max(1e-6, v))) for t, v in points], d))


def decay(d, t60, attack=0.0005, hold=0.0):
    """A hit: quick attack, then an exponential fall that has lost 60 dB after t60 seconds (and ends clean)."""
    t = tt(d)
    e = np.exp(-6.9078 * np.maximum(0, t - attack - hold) / t60)
    e *= np.clip(t / max(attack, 1e-5), 0, 1)
    return e * np.clip((d - t) / min(0.01, d * 0.2), 0, 1)


def adsr(d, a=0.01, dc=0.1, s=0.7, r=0.1):
    t = tt(d)
    e = np.where(t < a, t / max(a, 1e-6), s + (1 - s) * np.exp(-(t - a) / max(dc, 1e-6) * 3))
    return e * np.clip((d - t) / r, 0, 1) ** 1.5


# ---- oscillators and noise ----------------------------------------------------------------------------
def phase(f, d=None):
    f = np.asarray(f, np.float64)
    if f.ndim == 0:
        return TAU * float(f) * tt(d)
    return TAU * np.cumsum(f) / SR


def sine(f, d=None, ph=0.0):
    return np.sin(phase(f, d) + ph)


@njit(cache=True)
def _blep(ph, dt):
    out = np.empty(len(ph))
    for i in range(len(ph)):
        t, d = ph[i], dt[i]
        v = 2 * t - 1
        if t < d:
            x = t / d
            v -= x + x - x * x - 1
        elif t > 1 - d:
            x = (t - 1) / d
            v -= x * x + x + x + 1
        out[i] = v
    return out


def saw(f, d=None, ph=0.0):
    f = np.full(secs(d), float(f)) if np.ndim(f) == 0 else np.asarray(f, np.float64)
    dt = np.clip(f / SR, 1e-6, 0.49)
    return _blep((np.cumsum(dt) + ph) % 1.0, dt)


def square(f, d=None, pw=0.5, ph=0.0):
    f = np.full(secs(d), float(f)) if np.ndim(f) == 0 else np.asarray(f, np.float64)
    dt = np.clip(f / SR, 1e-6, 0.49)
    a = (np.cumsum(dt) + ph) % 1.0
    return (_blep(a, dt) - _blep((a + pw) % 1.0, dt))


def tri(f, d=None):
    p = phase(f, d) / TAU % 1.0
    return 4 * np.abs(p - 0.5) - 1


def fm(fc, ratio, index, d=None):
    """Two-operator FM; `index` may be an envelope."""
    fc = np.full(secs(d), float(fc)) if np.ndim(fc) == 0 else np.asarray(fc, np.float64)
    return np.sin(phase(fc) + index * np.sin(phase(fc * ratio)))


def white(d, seed=0):
    return rng(seed).standard_normal(secs(d)) * 0.33


def pink(d, seed=0, tilt=-3.0):
    """Noise with a spectral slope of `tilt` dB per octave (-3 pink, -6 brown, +3 blue)."""
    n = secs(d)
    m = max(n, 64)
    s = np.fft.rfft(rng(seed).standard_normal(m))
    f = np.maximum(np.fft.rfftfreq(m, 1 / SR), 20)
    s *= (f / 1000) ** (tilt / 6.0206)
    s[0] = 0
    x = np.fft.irfft(s, m)[:n]
    return x / (np.std(x) + 1e-9) * 0.33


def dust(d, density, seed=0):
    """Random single-sample ticks, `density` per second (may be an envelope)."""
    r = rng(seed)
    n = secs(d)
    p = np.broadcast_to(np.asarray(density, np.float64), (n,)) / SR
    return (r.random(n) < p) * r.uniform(0.3, 1, n) * r.choice([-1, 1], n)


# ---- filters ------------------------------------------------------------------------------------------
def _sos(kind, f, q=0.7071, gain=0.0):
    f = min(max(f, 5), SR * 0.49)
    w, A = TAU * f / SR, 10 ** (gain / 40)
    c, s = math.cos(w), math.sin(w)
    al = s / (2 * q)
    if kind == 'lp':
        b, a = [(1 - c) / 2, 1 - c, (1 - c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'hp':
        b, a = [(1 + c) / 2, -(1 + c), (1 + c) / 2], [1 + al, -2 * c, 1 - al]
    elif kind == 'bp':
        b, a = [al, 0, -al], [1 + al, -2 * c, 1 - al]
    elif kind == 'notch':
        b, a = [1, -2 * c, 1], [1 + al, -2 * c, 1 - al]
    elif kind == 'peak':
        b, a = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    elif kind == 'low':
        r = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) - (A - 1) * c + r), 2 * A * ((A - 1) - (A + 1) * c), A * ((A + 1) - (A - 1) * c - r)]
        a = [(A + 1) + (A - 1) * c + r, -2 * ((A - 1) + (A + 1) * c), (A + 1) + (A - 1) * c - r]
    else:  # high shelf
        r = 2 * math.sqrt(A) * al
        b = [A * ((A + 1) + (A - 1) * c + r), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - r)]
        a = [(A + 1) - (A - 1) * c + r, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - r]
    b, a = np.array(b) / a[0], np.array(a) / a[0]
    return np.concatenate([b, a])[None]


def eq(x, *bands):
    """bands: ('lp'|'hp'|'bp'|'peak'|'low'|'high'|'notch', freq, q, gain dB) ..., an integer in front repeats the filter."""
    s = []
    for b in bands:
        n = 1
        if isinstance(b[0], int):
            n, b = b[0], b[1:]
        s += [_sos(*b)] * n
    return sg.sosfilt(np.concatenate(s), x, axis=0)


def lp(x, f, q=0.7071, n=1):
    return eq(x, (n, 'lp', f, q))


def hp(x, f, q=0.7071, n=1):
    return eq(x, (n, 'hp', f, q))


def bp(x, f, q=1.0, n=1):
    return eq(x, (n, 'bp', f, q))


@njit(cache=True)
def _svf(x, f, q, mode):
    a, b = 0.0, 0.0
    y = np.empty(len(x))
    for i in range(len(x)):
        g = math.tan(math.pi * min(f[i], 0.49))
        k = 1.0 / q[i]
        h = 1.0 / (1.0 + g * (g + k))
        v3 = x[i] - b
        v1 = h * a + g * h * v3
        v2 = b + g * h * a + g * g * h * v3
        a, b = 2 * v1 - a, 2 * v2 - b
        y[i] = v2 if mode == 0 else v1 * k if mode == 1 else x[i] - k * v1 - v2 if mode == 2 else x[i] - k * v1
    return y


def sweep(x, f, q=0.7071, mode='lp'):
    """A filter whose cutoff (and q) move over time. mode: lp, bp, hp, notch."""
    n = len(x)
    f = np.broadcast_to(np.asarray(f, np.float64), (n,)) if np.ndim(f) == 0 else np.interp(np.arange(n), np.linspace(0, n, len(f)), f)
    q = np.broadcast_to(np.asarray(q, np.float64), (n,)) if np.ndim(q) == 0 else np.interp(np.arange(n), np.linspace(0, n, len(q)), q)
    return _svf(np.asarray(x, np.float64), np.ascontiguousarray(np.clip(f, 10, SR * 0.48) / SR), np.ascontiguousarray(np.maximum(q, 0.05)), {'lp': 0, 'bp': 1, 'hp': 2, 'notch': 3}[mode])


# ---- shaping -------------------------------------------------------------------------------------------
def drive(x, amt=2.0, bias=0.0, kind='tanh', out=1.0):
    """Saturation (4x oversampled): adds the harmonics that make low sounds audible on small speakers."""
    n = len(x)
    y = sg.resample_poly(x, 4, 1, axis=0) * amt + bias
    if kind == 'tanh':
        y = np.tanh(y) - math.tanh(bias)
    elif kind == 'hard':
        y = np.clip(y, -1, 1)
    elif kind == 'fold':
        y = np.sin(y)
    else:  # tube: softer on one side
        y = np.where(y > 0, 1 - np.exp(-np.maximum(y, 0)), -1.3 * (1 - np.exp(np.minimum(y, 0) / 1.3)))
    y = sg.resample_poly(y, 1, 4, axis=0)[:n]
    return y * out


def norm(x, peak=0.9):
    m = np.max(np.abs(x)) if len(x) else 0
    return x * (peak / m) if m > 0 else x


def db(v):
    return 10 ** (v / 20)


def fade(x, a=0.0, b=0.0):
    x = np.array(x, np.float64)
    n, m = secs(a), secs(b)
    w = np.ones(len(x))
    if n:
        w[:n] *= 0.5 - 0.5 * np.cos(np.linspace(0, math.pi, n))
    if m:
        w[-m:] *= 0.5 + 0.5 * np.cos(np.linspace(0, math.pi, m))
    return x * (w if x.ndim == 1 else w[:, None])


# ---- arranging ------------------------------------------------------------------------------------------
class Mix:
    """A canvas to drop sounds on. ch=1 or 2; grows as needed."""

    def __init__(self, d=0.0, ch=1):
        self.ch = ch
        self.x = np.zeros((secs(d), ch) if ch == 2 else secs(d))

    def add(self, x, at=0.0, gain=1.0, pan=0.0):
        """pan -1..1 (constant power)."""
        x = np.asarray(x, np.float64)
        i = max(0, secs(at))
        if len(x) + i > len(self.x):
            pad = len(x) + i - len(self.x)
            self.x = np.concatenate([self.x, np.zeros((pad, 2) if self.ch == 2 else pad)])
        if self.ch == 2:
            a = (pan + 1) * math.pi / 4
            l, r = math.cos(a) * math.sqrt(2), math.sin(a) * math.sqrt(2)
            if x.ndim == 1:
                self.x[i:i + len(x), 0] += x * gain * l
                self.x[i:i + len(x), 1] += x * gain * r
            else:
                self.x[i:i + len(x)] += x * gain * np.array([min(l, 1.15), min(r, 1.15)])
        else:
            self.x[i:i + len(x)] += (x if x.ndim == 1 else x.mean(1)) * gain
        return self


def fit(x, d):
    n = secs(d)
    if len(x) >= n:
        return x[:n]
    return np.concatenate([x, np.zeros((n - len(x),) + x.shape[1:])])


def resample(x, ratio):
    """Play faster (ratio > 1: shorter and higher) or slower, with a good filter."""
    if abs(ratio - 1) < 1e-6:
        return x
    x = np.asarray(x, np.float64)
    n = max(1, int(len(x) / ratio))
    if ratio > 1:
        x = sg.sosfiltfilt(sg.butter(8, min(0.98, 0.94 / ratio), output='sos'), x, axis=0)
    up = 4
    y = sg.resample_poly(x, up, 1, axis=0)
    p = np.arange(n) * ratio * up
    return _cubic(y, p)


def _cubic(y, p):
    i = np.floor(p).astype(np.int64)
    u = p - i
    m = len(y)
    g = lambda k: y[np.clip(i + k, 0, m - 1)]
    a, b, c, d = g(-1), g(0), g(1), g(2)
    if y.ndim == 2:
        u = u[:, None]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))


def bend(x, ratio):
    """Varispeed with a moving ratio (array of playback speeds, one per output sample)."""
    y = sg.resample_poly(x, 4, 1, axis=0)
    p = np.cumsum(np.asarray(ratio, np.float64)) * 4
    p = p[p < len(y) - 4]
    return _cubic(y, p)


def stretch(x, k, win=0.06, seed=1):
    """Make a sound k times longer without changing its pitch (overlapping grains, good for noise and growls)."""
    x = np.asarray(x, np.float64)
    w = secs(win)
    hop = w // 4
    n = int(len(x) * k)
    out, tot = np.zeros(n + w), np.zeros(n + w)
    h = np.hanning(w)
    r = rng(seed)
    for i in range(0, n, hop):
        s = int(i / k + r.integers(-hop // 3, hop // 3 + 1))
        s = min(max(0, s), max(0, len(x) - w))
        g = x[s:s + w]
        out[i:i + len(g)] += g * h[:len(g)]
        tot[i:i + len(g)] += h[:len(g)]
    return (out / np.maximum(tot, 0.3))[:n]


# ---- things that ring -----------------------------------------------------------------------------------
def modal(d, modes, seed=0, spread=0.0):
    """A struck object: modes = [(freq, t60, gain)...]. `spread` detunes them a little for each variation."""
    t = tt(d)
    r = rng(seed)
    y = np.zeros(len(t))
    for f, q, g in modes:
        f = f * (1 + spread * r.uniform(-1, 1))
        if f < SR * 0.48:
            y += g * r.uniform(0.8, 1.2) * np.sin(TAU * f * t + r.uniform(0, 0.4)) * np.exp(-6.9078 * t / q)
    return y


def bar(f, d=0.5, t60=0.4, seed=0, bright=1.0, kind='wood'):
    """Struck bars, plates and blocks with typical overtone ratios."""
    R = {'wood': [(1, 1, 1), (2.57, .5, .5), (4.6, .3, .28), (6.9, .2, .14)], 'metal': [(1, 1, .8), (2.76, .8, .7), (5.40, .6, .55), (8.93, .45, .4), (13.3, .3, .3)],
         'glass': [(1, 1, .7), (2.32, .9, .6), (4.25, .7, .5), (6.63, .6, .4), (9.38, .4, .35)], 'plate': [(1, 1, .7), (1.51, .9, .6), (1.99, .9, .6), (2.44, .8, .55), (3.32, .7, .5), (4.13, .6, .45), (5.2, .5, .4), (6.7, .4, .35), (8.3, .35, .3)]}[kind]
    return modal(d, [(f * a, t60 * b, c * bright ** i) for i, (a, b, c) in enumerate(R)], seed, 0.012)


def thump(f0, f1, d=0.25, sweep_t=0.05, t60=0.25, click=0.0):
    """A punch: a sine that falls from f0 to f1."""
    t = tt(d)
    f = f1 + (f0 - f1) * np.exp(-t / sweep_t)
    y = np.sin(phase(f)) * decay(d, t60, 0.0008)
    if click:
        y[:secs(0.004)] += click * np.hanning(secs(0.004))
    return y


# ---- voices (zombies, bosses, people) --------------------------------------------------------------------
@njit(cache=True)
def _glottis(f0, oq, rough, sub, breath, nz, nz2):
    """A voice source: asymmetric pulses with jitter, subharmonic flutter and breath in the open phase."""
    n = len(f0)
    y = np.empty(n)
    ph, cyc, amp, jit, last = 0.0, 0, 1.0, 1.0, 0.0
    for i in range(n):
        ph += f0[i] * jit / 44100.0
        if ph >= 1.0:
            ph -= 1.0
            cyc += 1
            jit = 1.0 + rough[i] * nz2[(cyc * 7) % len(nz2)] * 0.16
            amp = 1.0 + rough[i] * nz2[(cyc * 13 + 5) % len(nz2)] * 0.55
            if cyc % 2:
                amp *= 1.0 - sub[i]
                jit *= 1.0 + 0.05 * sub[i]
        o = oq[i]
        if ph < o:
            u = ph / o
            g = u * u * (3.0 - 2.0 * u) if u < 0.72 else (1.0 - ((u - 0.72) / 0.28) ** 2) * 0.80
        else:
            g = 0.0
        v = g * amp
        d = (v - last) * (44100.0 / f0[i]) * 0.14
        last = v
        y[i] = d + breath[i] * nz[i] * (0.2 + 0.8 * g)
    return y


VOWEL = {  # formants of a grown man: frequencies of the first four; the rest follow from the length of the throat
    'a': (730, 1090, 2440, 3400), 'o': (500, 840, 2400, 3300), 'u': (320, 800, 2240, 3200), 'e': (530, 1840, 2480, 3500), 'i': (290, 2250, 3000, 3700),
    'A': (660, 1700, 2410, 3500), 'r': (490, 1350, 1690, 3300), 'V': (620, 1190, 2390, 3350), 'm': (250, 1000, 2200, 3000),
}
_BW = (75, 95, 140, 210, 260, 330)


@njit(cache=True)
def _tract(x, F, B):
    """Resonators in a row (as in a real throat), with moving formants: F, B are (k, n)."""
    y = x.copy()
    for k in range(F.shape[0]):
        a1, a2 = 0.0, 0.0
        for i in range(len(y)):
            r = math.exp(-math.pi * B[k, i] / 44100.0)
            b = 2 * r * math.cos(2 * math.pi * F[k, i] / 44100.0)
            c = -r * r
            v = (1 - b - c) * y[i] + b * a1 + c * a2
            a2, a1 = a1, v
            y[i] = v
    return y


def tract(src, vowels, d, size=1.0, tight=1.0, seed=0, wobble=0.015):
    """Shape a source with a mouth: vowels 'a' or [(t, 'a'), ...]; size > 1: a bigger creature; tight < 1: sharper formants."""
    n = len(src)
    r = rng(seed)
    vw = [(0, vowels), (d, vowels)] if isinstance(vowels, str) else list(vowels)
    if vw[-1][0] < d:
        vw.append((d, vw[-1][1]))
    F, B = np.zeros((6, n)), np.zeros((6, n))
    for k in range(6):
        hz = lambda v: VOWEL[v][k] if k < 4 else (4200, 5100)[k - 4]
        c = np.exp(np.interp(np.arange(n) / SR, [t for t, _ in vw], [math.log(hz(v) / size) for _, v in vw]))
        m = max(4, int(d * 7) + 2)
        F[k] = np.minimum(c * (1 + wobble * np.interp(np.arange(n), np.linspace(0, n, m), r.standard_normal(m))), SR * 0.45)
        B[k] = _BW[k] * tight / size ** 0.4
    return _tract(np.asarray(src, np.float64), F, B)


def voice(d, pitch, vowels, size=1.0, rough=0.25, sub=0.0, breath=0.12, oq=0.62, amp=None, seed=0, gurgle=0.0, tremor=0.0, tight=1.0, soft=2600):
    """
    A creature or a person. pitch: Hz or [(t, Hz)...]; vowels: see tract(); rough: shaky cords; sub: growling subharmonics 0..1;
    breath: air; gurgle: wet flutter in the throat; tremor: a trembling voice; soft: how dull the cords are (Hz).
    """
    n = secs(d)
    r = rng(seed)
    f0 = np.full(n, float(pitch)) if np.ndim(pitch) == 0 else glide(pitch, d)

    def slow(hz, a):
        m = max(4, int(d * hz) + 2)
        return 1 + a * np.interp(np.arange(n), np.linspace(0, n, m), r.standard_normal(m))
    f0 = f0 * slow(9, 0.025) * slow(3, 0.04) * (1 + tremor * 0.08 * np.sin(phase(6.1, d) + r.uniform(0, 6)))
    arr = lambda v: np.full(n, float(v)) if np.ndim(v) == 0 else curve(v, d)
    src = _glottis(f0, np.clip(arr(oq), 0.2, 0.95), arr(rough), arr(sub), arr(breath), lp(r.standard_normal(n), 7000), r.uniform(-1, 1, 997))
    src = lp(src, soft * slow(5, 0.08).mean()) if soft else src
    e = adsr(d, min(0.06, d * 0.2), 0.25, 0.85, min(0.16, d * 0.4)) if amp is None else curve(amp, d)
    if gurgle:  # the uvula flutters
        g = np.clip(np.sin(phase(np.clip(23 * slow(8, 0.35), 8, 45))) * 1.6, -1, 1)
        src = src * (1 - gurgle * (0.5 + 0.5 * g))
    y = tract(src * e * slow(12, 0.10), vowels, d, size, tight, seed + 7)
    return hp(y, 55) * 0.5


def throat(x, amt=3.0, size=1.0):
    """Gravel: saturates a voice and puts it through a chest and mouth again."""
    y = drive(norm(x, 1), amt, 0.15)
    return eq(y, ('peak', 180 / size, 0.8, 4), ('peak', 900 / size, 0.7, 3), ('high', 5000, 0.7, -8))


# ---- rooms ----------------------------------------------------------------------------------------------
def room(d=1.2, low=1.2, high=0.4, pre=0.01, er=6, size=0.03, seed=1, ch=2, dark=6000):
    """An impulse response: early reflections, then a tail whose treble dies faster than its bass."""
    n = secs(d + pre)
    r = rng(seed)
    out = np.zeros((n, ch))
    t = np.arange(n - secs(pre)) / SR
    bands = [(0, 250), (250, 1000), (1000, 3500), (3500, 20000)]
    for c in range(ch):
        z = r.standard_normal(len(t))
        tail = np.zeros(len(t))
        for i, (a, b) in enumerate(bands):
            s = sg.butter(2, [max(a, 30) / (SR / 2), min(b, SR * 0.49) / (SR / 2)], 'band', output='sos')
            rt = low * (high / low) ** (i / 3)
            tail += sg.sosfilt(s, z) * np.exp(-6.9078 * t / rt)
        out[secs(pre):, c] = tail * np.clip(t / 0.012, 0, 1) * 0.5
        for k in range(er):
            p = secs(pre * 0.4 + size * (k + r.uniform(0.2, 0.9)))
            if p < n:
                out[p, c] += r.choice([-1, 1]) * 1.6 / (k + 1.5) ** 0.7
    out = lp(out, dark)
    out /= math.sqrt(np.sum(out ** 2) / ch) + 1e-9
    return out if ch == 2 else out[:, 0]


def wet(x, ir, mix=0.25, dry=1.0, tail=None):
    """Add a room to a sound. Mono in + mono room = mono; anything stereo gives stereo."""
    st = np.ndim(x) == 2 or np.ndim(ir) == 2
    a = np.asarray(x, np.float64)
    if not st:
        y = sg.fftconvolve(a, ir) * mix
        y[:len(a)] += a * dry
    else:
        a = a if a.ndim == 2 else np.stack([a, a], 1)
        i = ir if ir.ndim == 2 else np.stack([ir, ir], 1)
        y = np.stack([sg.fftconvolve(a[:, c], i[:, c]) for c in (0, 1)], 1) * mix
        y[:len(a)] += a * dry
    if tail is not None:
        y = y[:len(a) + secs(tail)]
        y = fade(y, 0, min(tail, 0.3))
    return y


def echo(x, time, fb=0.35, mix=0.3, dark=3000, n=6):
    m = Mix(0, 2 if np.ndim(x) == 2 else 1).add(x)
    y = np.asarray(x, np.float64)
    for i in range(1, n + 1):
        y = lp(y, dark) * (fb if i > 1 else 1)
        m.add(y, time * i, mix)
    return m.x


def wide(x, amount=0.5, seed=3):
    """Mono to stereo: the sides get their own short diffusion (stays solid in mono)."""
    x = np.asarray(x, np.float64)
    if x.ndim == 2:
        return x
    r = rng(seed)
    side = np.zeros(len(x))
    for k in range(5):
        p = r.integers(secs(0.004), secs(0.022))
        side[p:] += r.choice([-1, 1]) * x[:len(x) - p] * 0.45
    side = hp(side, 250) * amount
    return np.stack([x + side, x - side], 1)


# ---- dynamics --------------------------------------------------------------------------------------------
@njit(cache=True)
def _follow(x, a, r):
    e, y = 0.0, np.empty(len(x))
    for i in range(len(x)):
        c = a if x[i] > e else r
        e = x[i] + (e - x[i]) * c
        y[i] = e
    return y


def follow(x, attack=0.005, release=0.1):
    m = np.abs(x) if np.ndim(x) == 1 else np.max(np.abs(x), 1)
    return _follow(np.ascontiguousarray(m, np.float64), math.exp(-1 / (SR * attack)), math.exp(-1 / (SR * release)))


def comp(x, thresh=-18, ratio=3, attack=0.01, release=0.12, makeup=0.0, key=None, knee=6):
    e = 20 * np.log10(follow(x if key is None else key, attack, release) + 1e-9)
    o = e - thresh
    g = np.where(o < -knee / 2, 0, np.where(o > knee / 2, o, (o + knee / 2) ** 2 / (2 * knee))) * (1 / ratio - 1)
    g = db(g + makeup)
    return x * (g if np.ndim(x) == 1 else g[:, None])


def limit(x, ceil=-1.0, release=0.08, look=0.004):
    """Look-ahead peak limiter."""
    c = db(ceil)
    m = np.abs(x) if np.ndim(x) == 1 else np.max(np.abs(x), 1)
    n = secs(look)
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    pk = maximum_filter1d(m, 2 * n + 1)
    g = np.minimum(1, c / np.maximum(pk, 1e-9))
    g = 1 - _follow(np.ascontiguousarray(1 - g), 0.0, math.exp(-1 / (SR * release)))
    g = uniform_filter1d(g, n)
    y = x * (g if np.ndim(x) == 1 else g[:, None])
    return np.clip(y, -c, c)


def punch(x, amt=0.6, fast=0.002, slow=0.03):
    """Lift the attack of a sound (positive) or soften it (negative)."""
    a, b = follow(x, 0.0005, fast * 10), follow(x, slow, slow * 4)
    k = np.clip(a / (b + 1e-6), 0.25, 4) ** amt
    return x * (k if np.ndim(x) == 1 else k[:, None])


# ---- meters ----------------------------------------------------------------------------------------------
_K = np.concatenate([[[1.53512485958697, -2.69169618940638, 1.19839281085285, 1.0, -1.69065929318241, 0.73248077421585]], [[1.0, -2.0, 1.0, 1.0, -1.99004745483398, 0.99007225036621]]])


def loud(x, win=0.4, phone=False):
    """Loudness of the loudest `win` seconds, in LUFS (K-weighted, 48 kHz coefficients are close enough). phone: as a phone speaker plays it."""
    x = np.asarray(x, np.float64)
    if phone:
        x = eq(x, (2, 'hp', 320, 0.7071))
    y = sg.sosfilt(_K, x, axis=0)
    p = y ** 2 if y.ndim == 1 else np.sum(y ** 2, 1)
    n = secs(win)
    if len(p) < n:
        p = np.concatenate([p, np.zeros(n - len(p))])
    c = np.concatenate([[0], np.cumsum(p)])
    return -0.691 + 10 * math.log10(max(1e-12, np.max(c[n:] - c[:-n]) / n))


def level(x, target, win=0.1, ceil=-1.0):
    """Set a sound to a loudness (LUFS over its loudest `win` seconds); peaks are caught by the limiter."""
    g = target - loud(x, win)
    y = x * db(g)
    return limit(y, ceil) if np.max(np.abs(y)) > db(ceil) else y


def trim(x, floor=-60, pad=0.004):
    """Cut silence off both ends."""
    m = np.abs(x) if np.ndim(x) == 1 else np.max(np.abs(x), 1)
    pk = np.max(m) if len(m) else 0
    if pk == 0:
        return x
    w = np.nonzero(m > pk * db(floor))[0]
    a, b = max(0, w[0] - secs(pad * 0.25)), min(len(x), w[-1] + secs(pad))
    return fade(x[a:b], 0, min(0.02, (b - a) / SR * 0.2))
