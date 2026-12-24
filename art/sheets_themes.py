"""Sheets for the other maps: the forest's sheets again, with the map's name behind (see themes.py and wilds.py)."""
import themes as TH
import wilds  # noqa: F401 (adds its two maps to TH.MAPS)
import world as W
from kit import *
from sheets_world import put, sheet


def of(name, fn, *a):
    """A model built in the colours of the map."""
    def go():
        with TH.wearing(name):
            return fn(*a)
    return go


def nature(n):
    M = TH.MAPS[n]
    s = sheet('w_nature_' + n, (92, 100), 28, shadow=(190, 150, 60), noshadow=lambda k: k.startswith('trunk'))
    for kind, looks in M['trees'].items():
        put(s, 'trunk/' + kind, of(n, M['trunk'], kind))
        for i in range(looks):
            put(s, 'canopy/%s%d' % (kind, i), of(n, M['canopy'], '%s%d' % (kind, i)))
    for i in range(3):
        put(s, 'rock/%d' % i, of(n, M['rock'], i))
        put(s, 'iron/%d' % i, of(n, M['rock'], i, 'iron'))
        put(s, 'gold/%d' % i, of(n, M['rock'], i, 'gold'))
        put(s, 'bush/%d' % i, of(n, M['bush'], i))
        put(s, 'crate/%d' % i, of(n, M['crate'], i, 0))
        put(s, 'crate/%do' % i, of(n, M['crate'], i, 1))
    for i in range(2):
        put(s, 'lamp/%d' % i, of(n, M['lamp'], i))
    return s


def leftovers(n):
    M = TH.MAPS[n]
    s = sheet('w_left_' + n, (64, 52), 19, shadow=(84, 64, 24))
    for k in M['stumps']:
        put(s, 'tree/' + k, of(n, M['left'], k[:-1], int(k[-1])))
    put(s, 'rock/0', of(n, M['left'], 'rock', 0))
    put(s, 'rock/1', of(n, M['left'], 'rock', 1))
    put(s, 'iron/0', of(n, M['left'], 'iron', 0))
    put(s, 'gold/0', of(n, M['left'], 'gold', 1))
    return s


def big(n):
    M = TH.MAPS[n]
    s = sheet('w_big_' + n, (150, 180), 80, shadow=(210, 190, 84))
    put(s, 'nest', of(n, M['nest']))
    for i in range(3):
        for o in (0, 1):
            put(s, 'wreck/%dh%s' % (i, 'o' if o else ''), of(n, M['wreck'], i, o), 90)
            put(s, 'wreck/%dv%s' % (i, 'o' if o else ''), of(n, M['wreck'], i, o), 0)
        put(s, 'ruin/%dh' % i, of(n, M['ruin'], i, 0))
        put(s, 'ruin/%dv' % i, of(n, M['ruin'], i, 1))
    return s


def houses(n, v):
    M = TH.MAPS[n]
    s = sheet('w_house%d_%s' % (v, n), (250, 268), 112, shadow=(330, 280, 120), noshadow=lambda k: not k.startswith('roof'))
    for tw in (6, 7):
        for th in (5, 6):
            put(s, 'base/%dx%d' % (tw, th), of(n, M['base'], v, tw, th))
            put(s, 'roof/%dx%d' % (tw, th), of(n, M['roof'], v, tw, th))
    for k in (1, 3, 4):
        put(s, 'side/%d' % k, of(n, M['side'], v, k))
    for k, r in ((2, 1), (2, 0), (3, 0)):
        put(s, 'front/%d%s' % (k, 'l' if r else 'r'), of(n, M['front'], v, k, bool(r)))
    return s


def decals(n):
    import paint
    s = sheet('w_decal_' + n, (38, 34), 12, post=dict(outer=0.5, inner=0.45, thin=0.26))
    s['finish'] = lambda key, cell, R0, cw: paint.decal(n, key, cell, R0) if key.startswith(TH.PAINTED) else cell
    for k in TH.DECALS[n]:
        put(s, k, of(n, TH.decal, k))
    return s


def sheets():
    s = {}
    for n in TH.MAPS:
        s['w_nature_' + n] = lambda n=n: nature(n)
        s['w_left_' + n] = lambda n=n: leftovers(n)
        s['w_big_' + n] = lambda n=n: big(n)
        s['w_decal_' + n] = lambda n=n: decals(n)
        for v in range(3):
            s['w_house%d_%s' % (v, n)] = lambda n=n, v=v: houses(n, v)
    return s
