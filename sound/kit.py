"""
The register every sound goes through: name, number of variations, loudness, which file it is packed into.
A sound is a function of a seed (so each variation differs) that returns a mono signal (stereo for `st` sounds).
"""
import numpy as np

from dsp import *  # noqa: F401,F403
from dsp import SR, bar, bp, comp, curve, db, decay, drive, dust, eq, fade, fit, glide, hp, level, limit, loud, lp, Mix, modal, norm, pink, punch, rng, room, secs, sine, sweep, thump, trim, tt, wet, white

SOUNDS = {}


def snd(name, n=1, lufs=-18, pack='game', loop=False, st=False, keep=False, d=None):
    """lufs: how loud it plays in the mix (loudest 100 ms); loop: seamless; keep: do not trim; pack: ui | game | world | a loop file."""
    def reg(f):
        SOUNDS[name] = dict(f=f, n=n, lufs=lufs, pack=pack, loop=loop, st=st, keep=keep or loop, d=d)
        return f
    return reg


def make(name, i=0):
    s = SOUNDS[name]
    x = np.asarray(s['f'](i), np.float64)
    if not s['st'] and x.ndim == 2:
        x = x.mean(1)
    x = x - np.mean(x, 0) if not s['loop'] else x
    if not s['keep']:
        x = trim(hp(x, 28), -44)
    return x


_rooms = {}


def outdoors(x, amount=0.25, k=0, big=False):
    """The echo of a yard with houses and trees around it: a soft slap, then a short dark tail (mono)."""
    key = (k, big)
    if key not in _rooms:
        _rooms[key] = room(1.5 if big else 0.75, 1.5 if big else 0.7, 0.35 if big else 0.2, 0.03 if big else 0.018, 8, 0.045 if big else 0.028, 40 + k, 1, 4200 if big else 5200)
    return wet(x, _rooms[key], amount, tail=1.3 if big else 0.6)


def click(f=3000, q=1.5, ms=4, seed=0, body=0.0):
    """A tiny mechanical tick."""
    d = ms / 1000 * 6
    r = rng(seed)
    y = bp(white(d, seed) * decay(d, ms / 1000 * 2.5, 0.0002), f * r.uniform(0.94, 1.06), q) * 2.4
    return y + modal(d, [(f * 0.62, d * 0.8, 0.35), (f * 1.71, d * 0.5, 0.25)], seed) * (0.4 + body)


def metal(f=1400, t=0.09, seed=0, bright=1.0, hit_=0.6):
    """Small metal parts knocking together."""
    r = rng(seed)
    d = max(0.05, t * 1.6)
    m = [(f * a * r.uniform(0.985, 1.015), t * b, c * bright ** i) for i, (a, b, c) in enumerate([(1, 1, .8), (1.47, .9, .7), (2.09, .8, .75), (2.56, .65, .6), (3.41, .5, .55), (4.37, .4, .45), (5.63, .3, .35), (7.3, .22, .25)])]
    return modal(d, m, seed) * 0.5 + fit(bp(white(0.02, seed + 9) * decay(0.02, 0.012, 0.0002), f * 2.4, 0.8) * 2 * hit_, d)


def boomy(d, f0, f1, t60, seed=0, amt=2.2):
    """Low end that small speakers can still suggest: a falling sine, saturated."""
    return drive(thump(f0, f1, d, 0.045 + t60 * 0.08, t60) * 1.0, amt) * 0.8


def crunch(d, density, lo=700, hi=4200, seed=0, res=2.5, even=False):
    """Crackling: gravel, splinters, breaking things. density: crackles per second, may be an envelope; it dies away unless `even`."""
    r = rng(seed)
    if np.ndim(density) == 0 and not even:
        density = density * (1 - tt(d) / d) ** 1.6
    t = dust(d, density, seed)
    out = np.zeros(len(t))
    for k in range(5):
        f = lo * (hi / lo) ** (k / 4) * r.uniform(0.9, 1.1)
        part = t * (r.random(len(t)) < 0.45)
        out += bp(np.convolve(part, np.exp(-np.arange(200) / 26) * rng(seed + k).standard_normal(200), 'full')[:len(t)], f, res)
    return out * 1.5 if even else fade(out * 1.5, 0, min(0.05, d * 0.4))


def squelch(d=0.22, f0=1200, f1=320, seed=0, q=5, wetness=1.0):
    """Wet flesh: a mouth-like resonance sliding down through bubbly noise."""
    r = rng(seed)
    n = secs(d)
    x = white(d, seed) * (0.4 + 0.6 * np.clip(np.interp(np.arange(n), np.linspace(0, n, max(5, int(d * 60))), r.uniform(-0.6, 1.2, max(5, int(d * 60)))), 0, 1))
    f = glide([(0, f0 * r.uniform(0.85, 1.15)), (d * 0.35, f0 * 0.62), (d * 0.55, f0 * 0.8), (d, f1)], d)
    y = sweep(x, f, q, 'bp') * 1.8 + sweep(x, f * 2.3, q, 'bp') * 0.9 * wetness
    for _ in range(int(3 * wetness)):  # bubbles
        a, b = r.uniform(0.01, d * 0.7), r.uniform(350, 900)
        w = secs(0.035)
        i = secs(a)
        bub = np.sin(TAU * np.cumsum(np.linspace(b, b * r.uniform(1.6, 2.4), w)) / SR) * np.hanning(w) * 0.35
        m = min(w, n - i)
        if m > 0:
            y[i:i + m] += bub[:m]
    return y * decay(d, d * 1.5, 0.002)
