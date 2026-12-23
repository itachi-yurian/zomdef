"""
A small music studio: patterns -> notes -> instruments -> parts with their own loudness, place and room -> a seamless loop.

Patterns are text. Every token is one step: a note (D4), a chord (D4+F4+A4), '-' holds, '.' rests, '|' is only for the eye.
A '!' after a note accents it, '?' makes it soft. With swing, the second half of every beat comes a little late.
"""
import math
import re
from itertools import combinations

import numpy as np

import sampler as sp
from dsp import _glottis, SR, TAU, Mix, bp, comp, curve, db, decay, drive, eq, fade, fit, follow, hp, limit, loud, lp, norm, phase, pink, rng, room, saw, secs, sine, square, sweep, thump, tract, tt, wet, white
from sampler import Instrument, hz, midi

NOTE_ON = re.compile(r'^([A-G](?:#|b)?-?\d(?:\+[A-G](?:#|b)?-?\d)*)([!?]*)$')


def seq(text, step=0.5, vel=0.8, at=0.0):
    """-> [(beat, beats held, [midi], velocity)]"""
    out, b = [], at
    for tok in text.replace('|', ' ').split():
        if tok == '-':
            if out:
                out[-1][1] += step
        elif tok != '.':
            m = NOTE_ON.match(tok)
            if not m:
                raise ValueError('bad token ' + tok)
            v = vel + 0.17 * m[2].count('!') - 0.2 * m[2].count('?')
            out.append([b, step, [midi(n) for n in m[1].split('+')], min(1, max(0.05, v))])
        b += step
    return [tuple(n) for n in out]


def beats(text, step=0.25):
    """Drum pattern: x hit, X accent, o soft, anything else a rest -> [(beat, velocity)]"""
    v = {'x': 0.72, 'X': 1.0, 'o': 0.4, ',': 0.24}
    return [(i * step, v[c]) for i, c in enumerate(text.replace(' ', '').replace('|', '')) if c in v]


def shift(notes, by=0.0, up=0, vel=1.0):
    return [(b + by, d, [m + up for m in ms], min(1, v * vel)) for b, d, ms, v in notes]


# ---- chords ----------------------------------------------------------------------------------------------------------
QUAL = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'dim': (0, 3, 6), 'dim7': (0, 3, 6, 9), 'm7b5': (0, 3, 6, 10), 'sus4': (0, 5, 7),
        'sus2': (0, 2, 7), '6': (0, 4, 7, 9), 'm6': (0, 3, 7, 9), '7b9': (0, 4, 7, 10, 13), 'm9': (0, 3, 7, 10, 14), 'add9': (0, 4, 7, 14), '5': (0, 7), 'aug': (0, 4, 8)}
PC = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}


def chord(name):
    """'A7/C#' -> (pitch classes, bass pitch class)"""
    n, _, b = name.partition('/')
    r = re.match(r'[A-G](#|b)?', n)[0]
    pcs = [(PC[r] + i) % 12 for i in QUAL[n[len(r):]]]
    return pcs, PC[b] if b else PC[r]


def voice_lead(names, lo, hi, k=3, prev=None):
    """Voicings that move as little as possible, between two notes, k voices."""
    lo, hi = midi(lo), midi(hi)
    out = []
    for name in names:
        pcs, _ = chord(name)
        if len(pcs) > k:  # drop the fifth first
            pcs = [p for i, p in enumerate(pcs) if i != 2][:k] if len(pcs) - 1 >= k else pcs
        best, cost, wide_ = None, 1e9, 0
        while best is None:  # nothing fits: allow a little more room
            pool = [m for m in range(lo - wide_, hi + wide_ + 1) if m % 12 in pcs]
            for c in combinations(pool, k):
                if len({m % 12 for m in c}) < min(k, len(pcs)) or min(np.diff(c), default=9) < 2:
                    continue
                q = sum(abs(a - b) for a, b in zip(c, prev)) if prev else abs(np.mean(c) - (lo + hi) / 2) * k
                q += 0.4 * (max(c) - min(c) > 14) * (max(c) - min(c) - 14)
                if q < cost:
                    best, cost = c, q
            wide_ += 1
        out.append(list(best))
        prev = best
    return out


def bass_note(name, lo='C2'):
    b = chord(name)[1]
    m = midi(lo)
    return m + (b - m) % 12


# ---- synthesised players: note(midi, velocity, seconds) -> samples ----------------------------------------------------------
class Synth:
    rel = 0.1
    human = 0.004

    def note(self, m, vel=0.8, d=0.3, rel=None):
        raise NotImplementedError


class Bass(Synth):
    """Fat analogue-style bass with an audible growl on small speakers."""

    def __init__(self, cut=900, env=1800, grit=2.0, sub=0.7, glide_=0.0, sq=0.4):
        self.p = (cut, env, grit, sub, sq)

    def note(self, m, vel=0.8, d=0.3, rel=0.06):
        cut, env, grit, sub, sq = self.p
        L = d + 0.07
        f = hz(m)
        x = saw(f * 0.9985, L) * 0.5 + saw(f * 1.0015, L, 0.3) * 0.5 + square(f, L, 0.5) * sq
        c = cut * (0.5 + 0.7 * vel) + env * vel * np.exp(-tt(L) / 0.09) + f
        x = sweep(x, c, 1.3) + np.sin(phase(f, L)) * sub
        e = np.minimum(1, tt(L) / 0.003) * (0.72 + 0.28 * np.exp(-tt(L) / 0.12)) * np.clip((L - tt(L)) / 0.06, 0, 1)
        return drive(x * e * 0.6, grit) * (0.35 + 0.65 * vel) * 0.5


class Choir(Synth):
    """A synthetic choir: several detuned singers per note, each a voice source through a mouth (settings found by search: heard as "choir")."""

    def __init__(self, vowel='a', singers=4, size=.87, attack=.2, to=None, air=.12):
        self.v, self.k, self.size, self.a, self.to, self.air, self.n = vowel, singers, size, attack, to or vowel, air, 0

    def note(self, m, vel=0.8, d=1.0, rel=0.35):
        L = d + rel
        t = tt(L)
        n = len(t)
        self.n += 1
        r = rng(self.n * 7 + m)
        x = np.zeros((n, 2))
        for i in range(self.k):
            f = hz(m) * 2 ** (r.normal(0, 19) / 1200) * (1 + 0.0095 * np.sin(TAU * r.uniform(4.8, 6.2) * t + r.uniform(0, 6)) * np.clip(t / 0.4, 0, 1))
            f = f * (1 - 0.02 * np.exp(-t / 0.06))
            s = _glottis(f, np.full(n, .46), np.full(n, .24), np.zeros(n), np.full(n, .05), np.zeros(n), r.uniform(-1, 1, 997))
            s = np.roll(lp(s, 3600 + 3000 * vel), int(r.integers(0, 1200)))
            p = (r.uniform(-0.85, 0.85) + 1) * math.pi / 4
            x += np.stack([s * math.cos(p), s * math.sin(p)], 1)
        x = x / self.k ** 0.6 + np.stack([white(L, self.n), white(L, self.n + 999)], 1) * self.air
        size = self.size * (1.15 if m < 57 else 1.0 if m < 69 else 0.88)
        out = []
        for c in (0, 1):
            y = tract(x[:, c], [(0, self.v), (d, self.to)], L, size, 1.4, 3 + c, 0.008)
            out.append(y + bp(y, 2900 / size, 2) * .67)
        e = np.clip(t / (self.a * (1.4 - 0.7 * vel)), 0, 1) * np.clip((L - t) / rel, 0, 1)
        return np.stack(out, 1) * e[:, None] * (0.3 + 0.7 * vel) * 0.12


class Theremin(Synth):
    """Wobbly ghost voice; slides from the note before if they touch."""
    slides = True

    def __init__(self, vib=0.011, bright=0.25, slide=0.07):
        self.vib, self.b, self.s, self.last, self.end = vib, bright, slide, None, -9

    def note(self, m, vel=0.8, d=0.5, rel=0.12, start=0.0):
        L = d + rel
        t = tt(L)
        a = self.last if self.last is not None and start - self.end < 0.06 else m - 0.7
        self.last, self.end = m, start + d
        mm = m + (a - m) * np.exp(-t / self.s)
        f = 440 * 2 ** ((mm - 69) / 12) * (1 + self.vib * np.sin(TAU * 5.6 * t) * np.clip((t - 0.08) / 0.25, 0, 1))
        p = phase(f)
        x = np.sin(p) + self.b * np.sin(2 * p + 0.3) + self.b * 0.4 * np.sin(3 * p) + 0.02 * bp(white(L, m), hz(m), 3)
        e = np.clip(t / 0.05, 0, 1) * np.clip((L - t) / rel, 0, 1)
        return x * e * (0.3 + 0.7 * vel) * 0.3


class Pluck(Synth):
    """Karplus-Strong string: mute shortens it, pick sets the brightness."""

    def __init__(self, t60=1.6, bright=0.55, pick=0.18, mute=0.0):
        self.p = (t60, bright, pick, mute)
        self.n = 0

    def raw(self, m, vel, d):
        t60, bright, pick, mute = self.p
        self.n += 1
        f = hz(m)
        N = SR / f - 0.5
        n0 = int(N)
        L = secs(d)
        r = rng(self.n)
        ex = lp(r.uniform(-1, 1, n0 + 1), 1500 + 9000 * bright * (0.4 + 0.6 * vel))
        k = max(1, int(n0 * pick))
        ex = ex - np.roll(ex, k)
        return _ks(ex, N, L, 0.001 ** (1 / (f * t60)), 0.5 - 0.42 * bright * (1 - mute), f)

    def note(self, m, vel=0.8, d=0.5, rel=0.08):
        x = self.raw(m, vel, d + rel)
        return fade(x, 0.0005, rel) * (0.3 + 0.7 * vel) * 0.5


def _ks(ex, N, L, g, s, f):
    from dsp import njit
    global _ksn
    try:
        return _ksn(np.ascontiguousarray(ex, np.float64), N, L, g, s)
    except NameError:
        @njit(cache=True)
        def _ksn(ex, N, L, g, s):
            n = int(N)
            fr = N - n
            b = np.zeros(n + 2)
            b[:len(ex)] = ex[:n + 2]
            y = np.empty(L)
            i, last = 0, 0.0
            M = n + 1
            for t in range(L):
                a = b[i]
                c = b[(i + 1) % M]
                v = a * (1 - fr) + c * fr
                w = v * (1 - s) + last * s
                last = v
                y[t] = a
                b[i] = w * g
                i = (i + 1) % M
            return y
        return _ksn(np.ascontiguousarray(ex, np.float64), N, L, g, s)


class Guitar(Synth):
    """Overdriven power chords through a speaker cabinet. One note in, root + fifth + octave out (or a palm-muted chug)."""

    def __init__(self, mute=False, grit=9.0, fifth=True):
        self.s = Pluck(0.16 if mute else 2.4, 0.42 if mute else 0.7, 0.13, 0.6 if mute else 0.0)
        self.mute, self.g, self.f = mute, grit, fifth

    def note(self, m, vel=0.8, d=0.4, rel=0.05):
        L = d + 0.05
        out = []
        for c in (0, 1):  # two takes, left and right
            x = self.s.raw(m, vel, L) + (self.s.raw(m + 7 + (0.03 if c else -0.03), vel, L) * 0.8 + (0 if self.mute else self.s.raw(m + 12.02, vel, L) * 0.6) if self.f else 0)
            x = hp(x, 90)
            y = drive(x * 1.6, self.g, 0.1)
            y = eq(y, ('hp', 85, 0.8), ('peak', 480, 0.8, -4), ('peak', 2300, 1.0, 5), (2, 'lp', 4600, 0.8), ('peak', 130, 1.1, 4))
            out.append(y)
        return fade(np.stack(out, 1), 0.001, 0.05) * (0.45 + 0.55 * vel) * 0.35


class Twang(Synth):
    """Surf guitar: a bright string picked near the bridge, a little tube grit, amp tremolo, the vibrato arm on long notes."""

    def __init__(self, trem=0.3, rate=5.6, grit=1.9, t60=2.2, arm=1.0):
        self.s, self.t, self.r, self.g, self.a = Pluck(t60, 0.85, 0.09), trem, rate, grit, arm

    def note(self, m, vel=0.8, d=0.3, rel=0.06):
        L = d + rel
        x = self.s.raw(m, vel, L + 0.06)
        n = secs(L)
        t = np.arange(n) / SR
        if d > 0.34 and self.a:
            w = 0.00042 * self.a * SR * np.clip((t - 0.12) / 0.2, 0, 1)
            x = np.interp(np.arange(n) + w * (1 + np.sin(TAU * 5.2 * t - 1.5)), np.arange(len(x)), x)
        x = fit(x, L)
        x = eq(x, ('hp', 95, 0.7), ('peak', 700, 0.9, -3), ('peak', 2500, 1.0, 6), ('high', 6500, 0.7, -5))
        x = drive(x * 1.3, self.g) * (1 - self.t * (0.5 + 0.5 * np.sin(TAU * self.r * t)) * np.clip(t / 0.1, 0, 1))
        return fade(x, 0.0005, rel) * (0.3 + 0.7 * vel) * 0.5


class Combo(Synth):
    """Sixties combo organ: buzzy reeds with a fast shiver."""

    def __init__(self, mix=(0.6, 0.35, 0.16), cut=4800, vib=0.006):
        self.m, self.c, self.v = mix, cut, vib

    def note(self, m, vel=0.8, d=0.3, rel=0.04):
        L = d + rel
        f = hz(m) * (1 + self.v * np.sin(TAU * 6.4 * tt(L)))
        x = square(f, L, 0.38) * self.m[0] + square(f * 2, L, 0.5) * self.m[1] + square(f * 4, L, 0.5) * self.m[2]
        x = eq(x, ('hp', 240, 0.7), ('peak', 1700, 0.8, 4), ('lp', self.c, 0.7))
        return fade(x, 0.004, rel) * (0.4 + 0.6 * vel) * 0.22


class Clav(Synth):
    """Funky keyboard through an auto-wah: harder notes open the filter further."""

    def __init__(self, hi=3000, lo_=520, q=2.8, grit=2.2, t=0.085):
        self.s, self.p = Pluck(0.8, 0.95, 0.07), (hi, lo_, q, grit, t)

    def note(self, m, vel=0.8, d=0.2, rel=0.03):
        hi, lo_, q, grit, k = self.p
        L = d + rel
        x = drive(eq(self.s.raw(m, vel, L), ('hp', 170, 0.7), ('peak', 950, 1, 3)) * 1.4, grit)
        x = sweep(x, lo_ + (hi - lo_) * vel ** 1.5 * np.exp(-tt(L) / k), q) + hp(x, 2500) * 0.12
        return fade(x, 0.0005, rel) * (0.3 + 0.7 * vel) * 0.45


class Pad(Synth):
    """Warm detuned strings-like pad."""

    def __init__(self, cut=1600, attack=0.3, rel=0.5):
        self.cut, self.a, self.r = cut, attack, rel

    def note(self, m, vel=0.8, d=1.0, rel=None):
        L = d + self.r
        t = tt(L)
        r = rng(m)
        ch = []
        for c in (0, 1):
            x = sum(saw(hz(m) * 2 ** (dt / 1200) * (1 + 0.0015 * np.sin(TAU * 0.31 * (i + 1) * t + c)), None, r.random()) for i, dt in enumerate((-9, 0, 8)))
            ch.append(sweep(x, self.cut * (0.6 + 0.6 * vel) * (0.7 + 0.3 * np.clip(t / self.a, 0, 1)), 0.8))
        return np.stack(ch, 1) * (np.clip(t / self.a, 0, 1) * np.clip((L - t) / self.r, 0, 1))[:, None] * (0.3 + 0.7 * vel) * 0.12


# ---- the kit ---------------------------------------------------------------------------------------------------------------
V, C = 'vsco-2-ce', 'vcsl'
_ID, _MB = 'Idiophones/*/', 'Membranophones/*/'
KIT = {  # name: function(velocity, round robin) -> samples
    'hat': lambda v, k: hp(sp.hit(C, _ID + 'Hi-Hat Cymbal/*HitC_v%d*' % (1 + int(v * 3.99)), k, 0.16), 350) * (0.25 + 0.6 * v),
    'ohat': lambda v, k: hp(sp.hit(C, _ID + 'Hi-Hat Cymbal/*Hit[LO]o*', k, 0.5), 350) * (0.25 + 0.55 * v),
    'pedal': lambda v, k: hp(sp.hit(C, _ID + 'Hi-Hat Cymbal/*Close*', k, 0.2), 350) * (0.3 + 0.6 * v),
    'snare': lambda v, k: sp.hit(C, _MB + 'Snare Drum, Modern 1/*HitSN_v%s*' % ('[35]' if v < 0.5 else '6' if v < 0.75 else '[79]'), k, 0.6) * (0.25 + 0.75 * v),
    'snare2': lambda v, k: sp.hit(C, _MB + 'Snare Drum, Modern 2/*HitSN*', k, 0.5) * (0.25 + 0.75 * v),
    'rim': lambda v, k: sp.hit(C, _MB + 'Snare Drum, Modern 2/*Xstick*', k, 0.25) * (0.25 + 0.75 * v),
    'bdrum': lambda v, k: sp.hit(C, _MB + 'Bass Drum 1/*v%s*' % ('[23]' if v < 0.6 else '[57]'), k, 1.6) * (0.3 + 0.7 * v),
    'tom1': lambda v, k: sp.hit(C, _MB + 'Tom 1/Stick/*', k, 0.9) * (0.3 + 0.7 * v),
    'tom2': lambda v, k: sp.hit(C, _MB + 'Tom 2/Stick/*', k, 1.1) * (0.3 + 0.7 * v),
    'crash': lambda v, k: hp(sp.hit(C, _ID + 'Clash Cymbals 1/*crash1_%s*' % ('ff' if v > .6 else 'mf'), k, 2.6), 200) * (0.3 + 0.7 * v),
    'splash': lambda v, k: hp(sp.hit(C, _ID + 'Suspended Cymbal 1/*hit_%s1*' % ('f' if v > .5 else 'mp'), k, 1.6), 250) * (0.3 + 0.7 * v),
    'shaker': lambda v, k: hp(sp.hit(C, _ID + 'Shaker, Small/*', k, 0.16), 900) * (0.25 + 0.75 * v),
    'cabasa': lambda v, k: hp(sp.hit(C, _ID + 'Cabasa/*', k, 0.25), 900) * (0.25 + 0.75 * v),
    'tamb': lambda v, k: hp(sp.hit(C, _ID + 'Tambourine 1/*[Hh]it*', k, 0.4), 700) * (0.25 + 0.75 * v),
    'clap': lambda v, k: sp.hit(C, _ID + 'Claps/Clap_*', k, 0.35) * (0.3 + 0.7 * v),
    'wood': lambda v, k: sp.hit(C, _ID + 'Woodblock/*', k, 0.3) * (0.3 + 0.7 * v),
    'claves': lambda v, k: sp.hit(C, _ID + 'Claves/*.wav', k, 0.3) * (0.3 + 0.7 * v),
    'guiro': lambda v, k: sp.hit(C, _ID + 'Guiro/*.wav', k, 0.5) * (0.3 + 0.7 * v),
    'cowbell': lambda v, k: sp.hit(C, _ID + 'Cowbells/*', k, 0.35) * (0.3 + 0.7 * v),
    'snap': lambda v, k: sp.hit(C, _ID + 'Claps/Solo*', k, 0.3) * (0.3 + 0.7 * v),
    'bongo_h': lambda v, k: sp.hit(C, _MB + 'Bongos/BongoH_Hit1_v%d*' % (1 + int(v * 2.99)), k, 0.4) * (0.3 + 0.7 * v),
    'bongo_l': lambda v, k: sp.hit(C, _MB + 'Bongos/BongoL_Hit1_v%d*' % (1 + int(v * 2.99)), k, 0.4) * (0.3 + 0.7 * v),
    'bongo_m': lambda v, k: sp.hit(C, _MB + 'Bongos/BongoH_HitMuted*_v%d*' % (1 + int(v * 2.99)), k, 0.3) * (0.3 + 0.7 * v),
    'quinto': lambda v, k: sp.hit(C, _MB + 'Conga/Quinto_HitN_v%d*' % (1 + int(v * 2.99)), k, 0.5) * (0.3 + 0.7 * v),
    'conga': lambda v, k: sp.hit(C, _MB + 'Conga/Conga_HitN_v%d*' % (1 + int(v * 2.99)), k, 0.5) * (0.3 + 0.7 * v),
    'tumba': lambda v, k: sp.hit(C, _MB + 'Conga/Tumba_HitN_v%d*' % (1 + int(v * 3.99)), k, 0.6) * (0.3 + 0.7 * v),
    'swell2': lambda v, k: hp(sp.hit(C, _ID + 'Suspended Cymbal 1/*cresc_2s*', 0, 3.4), 200) * (0.3 + 0.7 * v),
    'swell4': lambda v, k: hp(sp.hit(C, _ID + 'Suspended Cymbal 1/*cresc_4s*', 0, 5.5), 200) * (0.3 + 0.7 * v),
    'cajon': lambda v, k: sp.hit(C, _ID + 'Cajon/*', k, 0.5) * (0.3 + 0.7 * v),
    'frame': lambda v, k: sp.hit(C, _MB + 'Frame Drum/*[Hh]it*', k, 0.9) * (0.3 + 0.7 * v),
    'vibraslap': lambda v, k: sp.hit(C, _ID + 'Vibraslap/*/*.wav', k, 1.6) * (0.3 + 0.7 * v),
    'flexatone': lambda v, k: sp.hit(C, _ID + 'Flexatone/*%s*' % ('fast', 'long2', 'slap1')[k % 3], 0, 1.8) * (0.3 + 0.7 * v),
    'whip': lambda v, k: sp.hit(C, _ID + 'Slapstick/*', k, 0.5) * (0.3 + 0.7 * v),
    'gong': lambda v, k: sp.hit(C, _ID + 'Gong 1/*', k, 5.0) * (0.3 + 0.7 * v),
    'brake': lambda v, k: sp.hit(C, _ID + 'Brake Drum/*Hammer*', k * 2, 0.7) * (0.3 + 0.7 * v),
    'anvil': lambda v, k: sp.hit(C, _ID + 'Anvil/*v3*', k, 0.8) * (0.3 + 0.7 * v),
    'marks': lambda v, k: sp.hit(C, _ID + 'Mark Trees/*/*.wav', k, 3.0) * (0.3 + 0.7 * v),
    'kick': lambda v, k: _kick(v, k, 0.0), 'kick2': lambda v, k: _kick(v, k, 0.6),
    'taiko': lambda v, k: _taiko(v, k), 'tick': lambda v, k: _tick(v, k), 'bigsnare': lambda v, k: _bigsnare(v, k),
}


def _kick(v, k, hard):
    x = thump(165 + 40 * hard, 47, 0.32, 0.026, 0.24) * 1.0
    x[:secs(0.012)] += (hp(white(0.012, k), 1200) * np.linspace(1, 0, secs(0.012)) ** 2) * (0.7 + hard)
    return drive(x * (0.45 + 0.55 * v), 1.6 + 1.4 * hard) * 0.8


def _taiko(v, k):
    r = rng(k)
    f = 74 * r.uniform(0.97, 1.03)
    x = thump(f * 1.9, f, 0.9, 0.03, 0.75) + 0.5 * fit(thump(f * 3.1, f * 1.59, 0.5, 0.03, 0.35), 0.9)
    x += np.pad(lp(white(0.09, k), 1400) * decay(0.09, 0.07) * 1.8, (0, len(x) - secs(0.09)))
    return drive(x * (0.35 + 0.65 * v), 2.0) * 0.8


def _tick(v, k):
    d = 0.05
    f = (2100, 1650)[k % 2]
    return (np.sin(phase(f, d)) + 0.5 * np.sin(phase(f * 2.7, d))) * decay(d, 0.03, 0.0003) * v * 0.6


def _bigsnare(v, k):
    x = sp.hit(C, _MB + 'Snare Drum, Modern 1/*HitSN_v[79]*', k, 0.5)
    x = x if x.ndim == 2 else np.stack([x, x], 1)
    y = fit(np.stack([white(0.35, k + c) * decay(0.35, 0.3) for c in (0, 1)], 1), 0.5)
    b = fit(thump(260, 165, 0.2, 0.02, 0.14), 0.5)
    return drive(fit(x, 0.5) * 0.9 + eq(y, ('hp', 900, 0.7)) * 0.8 + b[:, None] * 0.6, 1.5) * (0.3 + 0.7 * v) * 0.8


# ---- the desk ----------------------------------------------------------------------------------------------------------------
def comping(chords, rhythm, lo, hi, k=3, step=0.5, vel=0.7, at=0, prev=None, meter=4):
    """Voice-led chords, one name per bar ('Dm Dm' or 'Gm,A7' for two halves), played on a rhythm like '. x . x'."""
    names = [n.split(',') for n in chords.split()]
    flat = voice_lead([c for n in names for c in n], lo, hi, k, prev)
    out, q = [], 0
    toks = rhythm.replace('|', ' ').split()
    for bar, n in enumerate(names):
        v = flat[q:q + len(n)]
        q += len(n)
        for i, tk in enumerate(toks):
            if tk == '-' and out and i:
                out[-1][1] += step
            elif tk[0] in 'xXo':
                out.append([(bar + at) * meter + i * step, step, v[min(len(n) - 1, i * len(n) // len(toks))], min(1, vel * {'x': 1, 'X': 1.25, 'o': .65}[tk[0]])])
    return [tuple(n) for n in out]


def arp(chords, order, lo, hi, step=0.5, vel=0.6, at=0, accents=None, meter=4):
    """Broken chords: `order` picks chord tones (counted upwards from lo) for every step of a bar."""
    out = []
    lo, hi = midi(lo), midi(hi)
    for bar, name in enumerate(chords.split()):
        hs = name.split(',')
        for i, o in enumerate(order):
            if o is None:
                continue
            c = hs[min(len(hs) - 1, i * len(hs) // len(order))]
            pool = [m for m in range(lo, hi + 1) if m % 12 in chord(c)[0]]
            out.append(((bar + at) * meter + i * step, step, [pool[min(o, len(pool) - 1)]], vel * (accents[i % len(accents)] if accents else 1)))
    return out


def bassline(chords, pattern, lo='G1', step=0.5, vel=0.85, at=0, meter=4):
    """pattern tokens: R root (the slash note), 5, 3, 8 (octave), 7, L (a semitone under the next root), - . as usual"""
    out = []
    names = [n.split(',') for n in chords.split()]
    toks = pattern.replace('|', ' ').split()
    for bar, n in enumerate(names):
        for i, tk in enumerate(toks):
            c = n[min(len(n) - 1, i * len(n) // len(toks))]
            pcs, b = chord(c)
            root = bass_note(c, lo)
            nxt = bass_note(names[(bar + 1) % len(names)][0], lo)
            acc = 1.18 if '!' in tk else 0.75 if '?' in tk else 1
            tk = tk.strip('!?')
            if tk == '-':
                if out:
                    out[-1][1] += step
                continue
            if tk == '.':
                continue
            r0 = PC[re.match(r'[A-G](#|b)?', c)[0]]
            up = lambda iv: midi(lo) + ((r0 + iv) % 12 - midi(lo) % 12) % 12  # noqa: E731
            m = {'R': root, '8': root + 12, '5': up(pcs_iv(c, 2)), '3': up(pcs_iv(c, 1)), '7': up(10), 'L': nxt - 1, 'U': nxt + 1}[tk]
            out.append([(bar + at) * meter + i * step, step, [m], min(1, vel * acc)])
    return [tuple(n) for n in out]


def pcs_iv(c, i):
    n = c.partition('/')[0]
    return QUAL[n[len(re.match(r'[A-G](#|b)?', n)[0]):]][i]


class Song:
    def __init__(self, bpm, bars, swing=0.5, meter=4, seed=1, tail=4.0, triplet=False):
        self.bpm, self.bars, self.swing, self.meter, self.tail, self.trip = bpm, bars, swing, meter, tail, triplet
        self.spb = 60 / bpm
        self.length = bars * meter * self.spb  # seconds
        self.n = int(round(self.length * SR))
        self.r = rng(seed)
        self.parts, self.notes, self.kick_times = {}, [], []
        self.rooms = {}

    def time(self, beat):
        w, f = math.floor(beat + 1e-6), beat - math.floor(beat + 1e-6)
        if self.swing != 0.5 and not self.trip:  # warp inside the beat: 0..0.5 -> 0..swing, 0.5..1 -> swing..1
            f = f / 0.5 * self.swing if f < 0.5 else self.swing + (f - 0.5) / 0.5 * (1 - self.swing)
        return (w + f) * self.spb

    def part(self, name, lufs, pan=0.0, hall=0.15, eqs=(), width=1.0, duck=0.0, group='main', comp_=None, rm='hall'):
        """lufs: loudness of this part in the mix (over its loudest seconds)."""
        self.parts[name] = dict(m=Mix(self.length + self.tail, 2), lufs=lufs, pan=pan, hall=hall, eq=eqs, width=width, duck=duck, group=group, comp=comp_, room=rm)
        return self

    def play(self, name, inst, notes, legato=0.92, vel=1.0, gain=1.0, human=0.006, maxlen=None, strum=0.0, rel=None, check=True, up=0):
        """Put notes on a part. inst: a sampler name, a list of them (layers) or a Synth."""
        p = self.parts[name]
        layers = inst if isinstance(inst, (list, tuple)) else [inst]
        layers = [Instrument(i) if isinstance(i, str) else i for i in layers]
        for b, d, ms, v in notes:
            t = self.time(b)
            L = max(0.05, (self.time(b + d) - t) * legato)
            if maxlen:
                L = min(L, maxlen)
            for i, m in enumerate(ms):
                m = m + up
                if check:
                    self.notes.append((b, d, m, name))
                jit = abs(self.r.normal(0, human)) if human else 0
                vv = min(1, max(0.04, v * vel * self.r.uniform(0.94, 1.05)))
                for ins in layers:
                    kw = {'start': t} if getattr(ins, 'slides', False) else {}
                    x = ins.note(m, vv, L, **({'rel': rel} if rel else {}), **kw)
                    p['m'].add(x, t + jit + i * strum, gain / len(layers) ** 0.5, p['pan'])
        return self

    def drum(self, name, piece, pattern, step=0.25, bars=None, vel=1.0, gain=1.0, pan=None, every=None, at=0.0, human=0.004):
        """pattern repeats over the bars given (list or range, from 0)."""
        p = self.parts[name]
        hits = beats(pattern, step) if isinstance(pattern, str) else pattern
        span = max(1, math.ceil(len(pattern.replace(' ', '').replace('|', '')) * step / self.meter)) if isinstance(pattern, str) else 1
        bars = range(0, self.bars, span) if bars is None else bars
        k = 0
        for bar in bars:
            for b, v in hits:
                bb = bar * self.meter + b + at
                if bb >= self.bars * self.meter:
                    continue
                t = self.time(bb) + (abs(self.r.normal(0, human)) if human else 0)
                x = KIT[piece](min(1, v * vel * self.r.uniform(0.93, 1.05)), k)
                k += 1
                p['m'].add(x, t, gain, p['pan'] if pan is None else pan)
                if piece in ('kick', 'kick2'):
                    self.kick_times.append(t)
        return self

    def fx(self, name, x, beat, gain=1.0, pan=0.0):
        self.parts[name]['m'].add(x, self.time(beat), gain, pan)
        return self

    # -- mixing --
    def _loop(self, x):
        """Fold what rings past the end back to the beginning."""
        y = np.zeros((self.n, 2))
        for k in range(0, len(x), self.n):
            s = x[k:k + self.n]
            y[:len(s)] += s
        return y

    def _wrap(self, x, f):
        """Run a filter or compressor on the loop as if it had been playing forever."""
        k = min(len(x), secs(3))
        return f(np.concatenate([x[-k:], x]))[k:]

    def mix(self, groups=('main',), loop=True, halls=None, report=False):
        """-> {group: stereo signal}, unmastered"""
        halls = halls or {'hall': room(1.9, 2.0, 0.7, 0.022, 8, 0.05, 11, 2, 6500), 'small': room(0.7, 0.8, 0.35, 0.008, 6, 0.02, 12, 2, 8000), 'big': room(3.0, 3.4, 1.0, 0.035, 8, 0.08, 13, 2, 5200)}
        out = {}
        duck = np.zeros(self.n + secs(self.tail))
        for t in self.kick_times:
            i = secs(t)
            w = np.exp(-np.arange(secs(0.3)) / (0.075 * SR))
            duck[i:i + len(w)] = np.maximum(duck[i:i + len(w)], w[:len(duck) - i])
        for name, p in self.parts.items():
            x = p['m'].x
            x = fit(x, max(self.length + self.tail, len(x) / SR))
            if not np.any(x):
                continue
            if p['eq']:
                x = eq(x, *p['eq'])
            if p['width'] != 1:
                mid, side = x.mean(1), (x[:, 0] - x[:, 1]) / 2 * p['width']
                x = np.stack([mid + side, mid - side], 1)
            if p['comp']:
                x = comp(x * db(-20 - loud(x, 3)), **p['comp'])
            x = x * db(p['lufs'] - loud(x, 3))
            if p['duck']:
                x = x * (1 - p['duck'] * fit(duck, len(x) / SR)[:len(x), None])
            if p['hall']:
                w = wet(x, halls[p['room']], p['hall'], 0)
                x = Mix(0, 2).add(x).add(hp(w, 140)).x
            x = self._loop(x) if loop else x
            if report:
                print('   %-10s %.1f LUFS peak %.2f' % (name, loud(x, 3), np.abs(x).max()))
            g = p['group']
            if g in groups:
                out[g] = (out[g] + x[:len(out[g])]) if g in out and len(out[g]) <= len(x) else (Mix(0, 2).add(out[g]).add(x).x if g in out else x)
        return out

    def master(self, x, target=-16.0, bright=0.0, glue=True, loop=True):
        def f(y):
            y = eq(y, (2, 'hp', 30, 0.7), ('high', 6500, 0.7, bright), ('peak', 3000, 0.5, bright * 0.5))
            y = y * db(-18 - loud(y, 3))
            if glue:
                y = comp(y, -20, 2.0, 0.025, 0.18, 1.0)
            y = drive(y * 0.9, 1.15) * 0.95
            y = y * db(target - loud(y, 8))
            return limit(y, -1.2, 0.12, 0.004)
        return self._wrap(x, f) if loop else f(x)


# ---- checking the harmony without ears ------------------------------------------------------------------------------------------
NAMES = 'C C# D Eb E F F# G G# A Bb B'.split()


def lint(song, allow=(), minlen=0.45, quiet=False):
    """Lists semitone rubs between parts that sound together for a while (as (bar, beat, notes))."""
    ns = sorted(song.notes)
    bad = {}
    for i, (b, d, m, p) in enumerate(ns):
        for b2, d2, m2, p2 in ns[i + 1:]:
            if b2 >= b + d - 1e-6:
                break
            o = min(b + d, b2 + d2) - b2
            iv = abs(m - m2)
            if o >= minlen and iv % 12 in (1, 11) and iv != 0 and iv < 25:
                a, c = sorted((m, m2))
                key = '%s-%s' % (NAMES[a % 12], NAMES[c % 12])
                if key not in allow:
                    bad.setdefault((int(b2 // song.meter) + 1, round(b2 % song.meter + 1, 2)), set()).add('%s%d %s / %s%d %s%s' % (NAMES[m % 12], m // 12 - 1, p, NAMES[m2 % 12], m2 // 12 - 1, p2, '' if iv < 12 else ' (9th apart)'))
    if not quiet:
        for k in sorted(bad):
            print('   bar %d beat %s: %s' % (k[0], k[1], '; '.join(sorted(bad[k]))))
    return bad
