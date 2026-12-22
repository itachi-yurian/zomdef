"""
Real instruments from two public-domain (CC0 1.0) sample libraries by Versilian Studios:
  VSCO 2 Community Edition   https://github.com/sgossner/VSCO-2-CE
  VCSL                       https://github.com/sgossner/VCSL
SND_LIB points at a folder that holds both checkouts (vsco-2-ce/ and vcsl/), see README.

Every sample is trimmed to its attack and its true pitch is measured (file names are off by octaves here and there).
"""
import glob
import hashlib
import math
import os
import re

import numpy as np
import soundfile as sf
from scipy import signal as sg

from dsp import SR, db, fade, resample, secs

LIB = os.environ.get('SND_LIB', os.path.expanduser('~/snd-lib'))
CACHE = os.environ.get('SND_CACHE', os.path.join(LIB, 'cache'))
NOTE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
_RE = re.compile(r'(?<![A-Za-z])([A-G])(#|b)?(-?\d)(?![0-9])')


def midi(n):
    """'C#4' -> 61 (C4 = 60)"""
    if not isinstance(n, str):
        return n
    m = re.fullmatch(r'([A-G])(#|b)?(-?\d)', n)
    return NOTE[m[1]] + {'#': 1, 'b': -1, None: 0}[m[2]] + 12 * (int(m[3]) + 1)


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def read(path, mono=False):
    x, sr = sf.read(path, always_2d=True)
    if sr != SR:
        g = math.gcd(SR, sr)
        x = sg.resample_poly(x, SR // g, sr // g, axis=0)
    if x.shape[1] > 2:
        x = x[:, :2]
    return x.mean(1) if mono or x.shape[1] == 1 else x


def onset(x, thr=-34):
    """Where a recorded note really starts."""
    m = np.abs(x if x.ndim == 1 else x.max(1))
    w = secs(0.002)
    e = np.sqrt(np.convolve(m ** 2, np.ones(w) / w, 'same'))
    p = e[:secs(1.2)].max() if len(e) else 0
    i = np.nonzero(e > p * db(thr))[0]
    return max(0, int(i[0]) - secs(0.0015)) if len(i) else 0


def pitch(x, pc=None):
    """Fundamental (as a fractional midi note), from the spectrum. pc: the pitch class it should be near, any octave."""
    x = x if x.ndim == 1 else x.mean(1)
    a = secs(0.06)
    s = x[a:a + secs(0.7)]
    if len(s) < secs(0.08):
        s = x[:secs(0.3)]
    n = 1 << 17
    S = np.abs(np.fft.rfft(s * np.hanning(len(s)), n))
    f = np.fft.rfftfreq(n, 1 / SR)
    best, score = None, -1
    cand = np.arange(20, 110, 0.05) if pc is None else np.concatenate([np.arange(pc + 12 * o - 0.8, pc + 12 * o + 0.8, 0.02) for o in range(1, 10)])
    lg = np.log1p(S / (np.median(S) * 8 + 1e-12))
    for m in cand:
        h = hz(m)
        if h < 24 or h > 9000:
            continue
        k = np.arange(1, 13) * h
        k = k[k < 12000]
        w = 0.86 ** np.arange(len(k))
        v = np.interp(k, f, lg)
        u = np.interp((np.arange(len(k)) + 0.5) * h, f, lg)  # energy between the harmonics speaks against this octave
        sc = np.sum(v * w) / np.sum(w) - 0.75 * np.sum(u * w) / np.sum(w)
        if sc > score:
            best, score = m, sc
    return best


def yin(x, lo, hi):
    """A second opinion on the pitch (difference function), between two frequencies."""
    x = x if x.ndim == 1 else x.mean(1)
    out = []
    for a in (0.05, 0.09, 0.14, 0.2):
        s = x[secs(a):secs(a) + secs(0.12)]
        if len(s) < secs(0.1):
            continue
        s = s - s.mean()
        W, n = len(s) // 2, 1 << 14
        c = np.fft.irfft(np.fft.rfft(s, n) * np.conj(np.fft.rfft(s[:W], n)), n)[:W]
        e = np.concatenate([[0], np.cumsum(s ** 2)])
        k = np.arange(W)
        d = e[W] + e[k + W] - e[k] - 2 * c
        cm = d * k / np.maximum(np.cumsum(d), 1e-12)
        a0, a1 = int(SR / hi), min(W - 2, int(SR / lo))
        if a1 <= a0 + 2:
            continue
        i = a0 + int(np.argmin(cm[a0:a1]))
        p, q, r = cm[i - 1], cm[i], cm[i + 1]
        out.append(69 + 12 * math.log2(SR / (i + 0.5 * (p - r) / (p - 2 * q + r + 1e-12)) / 440))
    return float(np.median(out)) if out else None


# name: (library, pattern, options). 
V, C = 'vsco-2-ce', 'vcsl'
TIMP = (41.46, 46.78, 49.5, 52.42, 54.46)  # the principal tone of each drum, measured
BAR = {'bar': 1}  # bars and bells: spectrum only
INSTRUMENTS = {
    'vln_pizz': (V, 'Strings/Violin Section/Pizz/*.wav', {}), 'vln_spic': (V, 'Strings/Violin Section/Spic/*.wav', {}), 'vln_sus': (V, 'Strings/Violin Section/susVib/*.wav', {}), 'vln_trem': (V, 'Strings/Violin Section/Trem/*.wav', {}),
    'vla_pizz': (V, 'Strings/Viola Section/pizz/*.wav', {}), 'vla_spic': (V, 'Strings/Viola Section/spic/*.wav', {}), 'vla_sus': (V, 'Strings/Viola Section/susvib/*.wav', {}), 'vla_trem': (V, 'Strings/Viola Section/trem/*.wav', {}),
    'vc_pizz': (V, 'Strings/Cello Section/pizzT/*.wav', {}), 'vc_spic': (V, 'Strings/Cello Section/spic/*.wav', {}), 'vc_sus': (V, 'Strings/Cello Section/susvib/*.wav', {}), 'vc_trem': (V, 'Strings/Cello Section/trem/*.wav', {}),
    'cb_pizz': (V, 'Strings/Solo Contrabass/Pizz/*.wav', {}), 'cb_spic': (V, 'Strings/Solo Contrabass/Spic/*.wav', {}), 'cb_sus': (V, 'Strings/Solo Contrabass/SusVib/*.wav', {}),
    'harp': (V, 'Strings/Harp/*.wav', {}),
    'horn': (V, 'Brass/F Horn/stac/*.wav', {}), 'horn_sus': (V, 'Brass/F Horn/sus/*.wav', {}),
    'tbn': (V, 'Brass/Tenor Trombone/stac/*.wav', {}), 'tbn_sus': (V, 'Brass/Tenor Trombone/sus/*.wav', {}), 'tbn_vib': (V, 'Brass/Tenor Trombone/vib/*.wav', {}),
    'tpt': (V, 'Brass/Trumpet/stac/*.wav', {}), 'tpt_sus': (V, 'Brass/Trumpet/sus/*.wav', {}), 'tuba': (V, 'Brass/Tuba/stac/*.wav', {}), 'tuba_sus': (V, 'Brass/Tuba/sus/*.wav', {}),
    'bsn': (V, 'Woodwinds/Bassoon/stac/*.wav', {}), 'bsn_sus': (V, 'Woodwinds/Bassoon/sus/*.wav', {}), 'cl': (V, 'Woodwinds/Clarinet/stac/*.wav', {}), 'cl_sus': (V, 'Woodwinds/Clarinet/susLong/*.wav', {}),
    'fl': (V, 'Woodwinds/Flute/stac/*.wav', {}), 'fl_sus': (V, 'Woodwinds/Flute/susvib/*.wav', {}), 'ob': (V, 'Woodwinds/Oboe/Stacc/*.wav', {}),
    'picc': (V, 'Woodwinds/Piccolo/Stac/*.wav', {}), 'picc_sus': (V, 'Woodwinds/Piccolo/Sus/*.wav', {}),
    'xylo': (V, 'Percussion/Xylo/*.wav', BAR), 'marimba': (V, 'Percussion/Marimba/*.wav', BAR), 'glock': (V, 'Percussion/Glock/*.wav', BAR),
    'timp': (V, 'Percussion/Timpani/*Hit*.wav', {'drums': TIMP}), 'timp_roll': (V, 'Percussion/Timpani/Rolls/*.wav', {'drums': TIMP}),
    'vibes': (C, 'Idiophones/*/Vibraphone/Hard Mallets/*.wav', BAR), 'vibes_soft': (C, 'Idiophones/*/Vibraphone/Soft Mallets/*.wav', BAR), 'vibes_bow': (C, 'Idiophones/*/Vibraphone/Bowed/*.wav', BAR),
    'tubular': (C, 'Idiophones/*/Tubular Bells 1/*.wav', BAR), 'kalimba': (C, 'Idiophones/*/Kalimba, Kenya/*.wav', BAR),
    'harpsi': (C, 'Chordophones/*/Harpsichord, French/Sustains/*.wav', {}), 'strum': (C, 'Chordophones/*/Strumstick/Finger/*.wav', {}), 'tranh': (C, 'Chordophones/*/Dan Tranh/Normal/*.wav', {}),
    'organ': (C, 'Aerophones/*/Pipe Organ/Loud/*.wav', {}), 'organ_soft': (C, 'Aerophones/*/Pipe Organ/Quiet/*.wav', {}), 'organ_ped': (C, 'Aerophones/*/Pipe Organ/Loud Pedal/*.wav', {}),
    'ocarina': (C, 'Aerophones/*/Ocarina, Small/Staccato/*.wav', {}), 'ocarina_sus': (C, 'Aerophones/*/Ocarina, Small/Sustain/*.wav', {}),
}


def files(lib, pattern):
    r = sorted(glob.glob(os.path.join(LIB, lib, pattern)))
    if not r:
        raise FileNotFoundError(f'no samples for {lib}/{pattern} (SND_LIB={LIB})')
    return r


def _vel(name):
    m = re.search(r'_v(\d+)', name)
    if m:
        return int(m[1])
    m = re.search(r'_(ppp|pp|p|mp|mf|f|ff|fff)(?=[_.])', name)
    return {'ppp': 1, 'pp': 2, 'p': 3, 'mp': 4, 'mf': 5, 'f': 6, 'ff': 7, 'fff': 8}[m[1]] if m else 1


class Instrument:
    """A pitched instrument: nearest recorded note, loudness layers and round robins."""
    _all = {}

    def __new__(cls, name):
        if name not in cls._all:
            cls._all[name] = super().__new__(cls)
            cls._all[name]._load(name)
        return cls._all[name]

    @classmethod
    def rewind(cls):
        """Start again with the first take of every note, so that a bake comes out the same each time."""
        for i in cls._all.values():
            i.rr.clear()

    def _load(self, name):
        lib, pat, opt = INSTRUMENTS[name]
        self.name, self.rr = name, {}
        fs = files(lib, pat)
        os.makedirs(CACHE, exist_ok=True)
        key = hashlib.md5((name + '|'.join(fs) + 'v8').encode()).hexdigest()[:12]
        idx = os.path.join(CACHE, f'{name}-{key}.npz')
        if os.path.exists(idx):
            z = np.load(idx)
            meta = list(zip(z['i'], z['m'], z['v'], z['on'], z['lv']))
        else:
            rows = []
            for i, f in enumerate(fs):
                x = read(f)
                o = onset(x)
                b = os.path.basename(f).split('.wav')[0]
                g = _RE.findall(b.replace('_', ' '))
                pc = None if opt.get('free') or not g else (NOTE[g[-1][0]] + {'#': 1, 'b': -1, '': 0}[g[-1][1]]) % 12
                nm = None if pc is None else pc + 12 * (int(g[-1][2]) + 1)
                if opt.get('drums'):
                    p = q = opt['drums'][int(b[7]) - 1]
                    nm = b.split('_')[0]
                else:
                    p = pitch(x[o:], pc)
                    q = p if opt.get('bar') or hz(p) > 1200 else yin(x[o:], hz(p - 1.3), hz(p + 1.3)) or p
                m = x if x.ndim == 1 else x.mean(1)
                rows.append([i, p, nm, _vel(b), o, float(np.sqrt(np.mean(m[o:o + secs(0.25)] ** 2)) + 1e-9), q])
            if not opt.get('drums'):  # one octave offset for the whole instrument
                offs = [round((r[1] - r[2]) / 12) for r in rows if isinstance(r[2], int)]
                k = max(set(offs), key=offs.count) if offs else 0
                for r in rows:
                    if isinstance(r[2], int):
                        for c in (1, 6):
                            r[c] = r[2] + 12 * k + (r[c] - r[2] + 6) % 12 - 6
            med = {}
            for r in rows:
                med.setdefault(r[2], []).extend([r[1], r[6]])
            for r in rows:  # both measurements agree: use them; otherwise what the other takes of this note say
                r[1] = (r[1] + r[6]) / 2 if abs(r[1] - r[6]) < 0.15 or r[2] is None else float(np.median(med[r[2]]))
            meta = [(r[0], r[1], r[3], r[4], r[5]) for r in rows]
            np.savez(idx, i=[m[0] for m in meta], m=[m[1] for m in meta], v=[m[2] for m in meta], on=[m[3] for m in meta], lv=[m[4] for m in meta])
        self.files, self.meta, self.data = fs, meta, {}
        self.notes = sorted({round(float(m[1])) for m in meta})
        self.vels = sorted({int(m[2]) for m in meta})

    def sample(self, i, on):
        if i not in self.data:
            self.data[i] = read(self.files[i])[int(on):]
        return self.data[i]

    def note(self, m, vel=0.8, d=None, rel=0.08, cents=0.0, maxd=6.0):
        """One note, loudness follows vel (0..1). d: how long it is held (None: let it ring)."""
        m = midi(m)
        near = min(abs(float(r[1]) - m) for r in self.meta)
        pool = [r for r in self.meta if abs(float(r[1]) - m) < near + 0.6]
        vs = sorted({int(r[2]) for r in pool})
        v = vs[min(len(vs) - 1, int(vel * len(vs) * 0.999))]
        pool = [r for r in pool if int(r[2]) == v]
        k = (round(m), v)
        self.rr[k] = self.rr.get(k, -1) + 1
        r = pool[self.rr[k] % len(pool)]
        x = self.sample(int(r[0]), r[3])
        ratio = 2 ** ((m - float(r[1]) + cents / 100) / 12)
        want = maxd if d is None else d + rel
        x = x[:int(secs(want) * ratio) + 64]
        y = resample(x, ratio)
        if d is not None and len(y) > secs(d):
            y = y[:secs(d + rel)]
            n = len(y) - secs(d)
            w = np.ones(len(y))
            w[secs(d):] = np.linspace(1, 0, n) ** 2
            y = y * (w if y.ndim == 1 else w[:, None])
        else:
            y = fade(y, 0, min(0.05, len(y) / SR * 0.2))
        g = 0.12 / float(r[4]) * (0.18 + 0.82 * vel ** 1.4)  # every recorded note at the same level, then our own dynamics
        return y * g


_hits = {}


def hit(lib, pattern, k=0, d=None, gain=None, mono=False):
    """An unpitched hit: the k-th file matching the pattern, trimmed, at an even level."""
    fs = files(lib, pattern)
    f = fs[k % len(fs)]
    if f not in _hits:
        x = read(f)
        _hits[f] = x[onset(x):]
    x = _hits[f]
    x = x.mean(1) if mono and x.ndim == 2 else x
    if d is not None and len(x) > secs(d):
        x = fade(x[:secs(d)], 0, d * 0.35)
    p = np.max(np.abs(x[:secs(0.5)]))
    return x * ((0.8 / p if p > 0 else 1) if gain is None else gain)


def count(lib, pattern):
    return len(files(lib, pattern))
