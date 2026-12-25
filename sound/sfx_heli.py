"""The helicopter that gets you out, and the gas around the place where it lands."""
import numpy as np

from dsp import TAU, Mix, bp, curve, drive, eq, norm, pink, rng, secs, thump, tt, white
from kit import snd
from sfx_wilds import bubbles
from sfx_world import swell


def ring(x, n):
    """Whatever rings past the end belongs to the start, so the loop has no seam."""
    y = np.zeros(n)
    for k in range(0, len(x), n):
        s = x[k:k + n]
        y[:len(s)] += s
    return y


@snd('heli', 1, -19, 'rescue', loop=True)
def _(i):
    """Blades that slap the air eleven times a second, no two blows alike, and the turbine above them. (The numbers come from a search: it is heard as "helicopter".)"""
    d, k = 2.0, 22
    n, r = secs(d), rng(2600)
    m = Mix(d)
    for j in range(k):
        a, at = (1, .7)[j % 2] * r.uniform(.84, 1.16), j * d / k
        m.add(thump(70, 56, .046, .028, .039), at, .29 * a)
        m.add(bp(white(.055, 2601 + j % 4), 220, 1.21) * curve([(0, 0), (.008, 1), (.03, .35), (.055, 0)], .055), at + .002, 2.72 * a)
    u = np.arange(n) / n * k % 1
    t = tt(d)[:n]
    jet = sum(np.sin(TAU * f * t + 1.1 * np.sin(TAU * v * t)) * g for f, v, g in ((1180, 1.5, .5), (1766, 2, .3), (2361, 1, .22), (590, .5, .4)))  # whole numbers of waves in the loop
    air = eq(np.tile(pink(d, 2620, -2), 3), ('hp', 60, .7), ('lp', 1200, .7))[n:2 * n]
    x = ring(m.x, n) + jet * .09 + air * 1.36 * (.33 + .67 * np.exp(-u * 7.9))
    return eq(np.tile(drive(norm(x), 2.7), 3), ('lp', 4960, .7), ('hp', 42, .7))[n:2 * n]


@snd('fumes', 1, -31, 'rescue', loop=True)
def _(i):
    """It hisses out of the barrels, and what runs out of them bubbles."""
    d = 6.0
    n = secs(d)
    hiss = eq(np.tile(pink(d, 2640, -1.5), 3), ('hp', 1300, .7), ('lp', 6400, .7), ('peak', 2700, 1.0, 4))[n:2 * n] * swell(d, .9, .45, 2641)[:n]
    low = eq(np.tile(pink(d, 2642, -4), 3), ('hp', 70, .7), ('lp', 300, .7))[n:2 * n] * swell(d, .5, .4, 2643)[:n]
    return ring(Mix(d).add(norm(hiss), 0, .4).add(norm(low), 0, .3).add(bubbles(d, 34, 2644, 190, 640, size=.075), 0, .55).x, n)
