"""Small things: shells, projectiles, debris, rubble, the bomb, and the pictures used by the interface."""
import contextlib

import bpy
import numpy as np

import bodies
import hats
import natives
import people
import pets
import raiders
import themes
import vehicles
import weapons
import wilds
import world as W
import zombies
import bosses
from buildings import KY, P, blk, gold, rivets, stone, turret_head, wood
from weapons import *


# ---- game objects ----------------------------------------------------------------------------------
def casing(red=False):
    m = Model()
    brass = mat('#f0bc3c', metal=0.45, rough=0.28, spec=0.8, ao=0.3, ao_dist=2, wear=0.5)
    if red:
        m.cyl(V(0, -2.6, 0), V(0, 3.4, 0), 1.75, 1.75, mat('#e2403a', rough=0.4, spec=0.5, ao=0.3), 0.3, 'b')
        m.cyl(V(0, -4.0, 0), V(0, -2.2, 0), 1.95, 1.95, brass, 0.3, 'c')
    else:
        m.cyl(V(0, -3.4, 0), V(0, 3.0, 0), 1.35, 1.25, brass, 0.3, 'b')
        m.cyl(V(0, -3.9, 0), V(0, -3.2, 0), 1.65, 1.65, brass, 0.2, 'c')
        m.cyl(V(0, 2.6, 0), V(0, 3.1, 0), 0.9, 0.9, mat('#5a4218', ao=0), 0.1, '~h')
    return m


def bolt():
    m = Model()
    m.cyl(V(0, -10, 0), V(0, 8, 0), 0.75, 0.75, wood('#c98f55', 'y'), 0.2, 'shaft', 14)
    m.add(lathe_mesh([(0, 0), (1.9, 0), (1.2, 2.4), (0, 5.4)], 4), steel('#e3ebf5'), aim_matrix(V(0, 7.4, 0), V(0, 12, 0)), 'tip')
    red = mat('#ea4035', ao=0.2)
    for a in (0, 120, 240):
        m.push(R('Y', a))
        m.prism([(0.4, -10.2), (3.0, -11.4), (3.0, -7.6), (0.4, -4.8)], 0.5, red, Matrix(((-1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, -0.25), (0, 0, 0, 1))), 0.1, 'fl%d' % a)
        m.pop()
    return m


def rocket():
    m = Model()
    olive = mat('#71853a', rough=0.45, spec=0.4, ao=0.4, ao_dist=3, wear=0.15)
    red = mat('#ea3a2e', rough=0.35, spec=0.6, coat=0.3, ao=0.35)
    m.cyl(V(0, -8, 0), V(0, 3.6, 0), 2.7, 2.7, olive, 0.4, 'b')
    m.add(lathe_mesh([(0, 0), (2.9, 0), (3.3, 1.0), (2.9, 3.6), (1.7, 6.0), (0.6, 7.6), (0, 7.9)], 28, 2), red, aim_matrix(V(0, 3.0, 0), V(0, 9, 0)), 'n')
    m.cyl(V(0, 1.6, 0), V(0, 3.2, 0), 2.95, 2.95, mat('#ffd04a', ao=0.2), 0.2, 'r')
    for a in range(0, 360, 90):
        m.push(R('Y', a + 45))
        m.prism([(2.2, -9.4), (6.0, -10.6), (6.0, -7.4), (2.2, -3.2)], 0.9, red, Matrix(((-1, 0, 0, 0), (0, -1, 0, 0), (0, 0, 1, -0.45), (0, 0, 0, 1))), 0.2, 'f%d' % a)
        m.pop()
    m.cyl(V(0, -9.4, 0), V(0, -7.8, 0), 1.6, 2.2, mat('#3a4152', ao=0.2), 0.2, 'z')
    m.ball(V(0, -9.5, 0), (1.5, 0.8, 1.5), glow('#ffc04a', 3), '~g', n=3)
    return m


def chip(kind, v):
    m = Model()
    if kind == 'wood':
        c = wood(('#c98f55', '#a8703a')[v], 'y')
        if v == 0:
            m.prism([(-1.4, -5.0), (1.5, -4.2), (1.9, 3.0), (0.9, 5.6), (-0.4, 3.6), (-1.7, 4.6)], 1.5, c, T(0, 0, -0.7), 0.2, 'c')
        else:
            m.prism([(-1.1, -3.6), (0.8, -4.4), (1.3, 2.2), (-0.2, 4.4)], 1.5, c, T(0, 0, -0.7), 0.2, 'c')
    elif kind == 'stone':
        m.add(hull_mesh(5 + v, 12, 0.08), stone('#b4bdca', mottle_scale=0.4), S(3.1 - v * 0.8), 'c')
    elif kind == 'metal':
        m.prism([(-2.6, -2.2), (2.2, -2.8), (3.0, 1.4), (0.4, 2.8), (-2.4, 1.6)] if v == 0 else [(-1.0, -3.4), (1.2, -3.0), (0.9, 3.2), (-1.3, 2.6)], 0.9, steel('#b9c6d8'), T(0, 0, -0.4), 0.15, 'c')
    else:
        m.add(hull_mesh(15 + v, 14, 0.1), mat(('#7a5638', '#5f4430')[v], rough=0.95, ao=0.4, mottle=0.5, mottle_scale=0.5), S(3.0 - v * 0.9), 'c')
    return m


def rubble(kind, big):
    """What is left of a destroyed structure: low, scattered pieces (the game puts a dust patch under them)."""
    m = Model()
    rng = random.Random(3 + big)
    h = 28 if big else 14
    for i in range(16 if big else 7):
        x, y = rng.uniform(-h, h) * 0.95, rng.uniform(-h, h) * 0.95
        a = rng.uniform(0, 360)
        if kind == 'wood':
            L = rng.uniform(9, 17) * (1.25 if big else 1)
            c = wood(rng.choice(('#c98f55', '#a8703a', '#8d5a31')), 'x')
            m.prism([(-L / 2, -2.2), (L / 2 - 2, -2.4), (L / 2, -0.4), (L / 2 - 2.4, 0.6), (L / 2 - 0.8, 2.2), (-L / 2 + 1, 2.2), (-L / 2 - 1.2, 0.4)], 1.9, c, T(P(x, y, 0.2 + i * 0.12)) @ R('Z', a) @ R('Y', rng.uniform(-9, 9)), 0.25, 'p%d' % i)
        elif kind == 'stone':
            r = rng.uniform(2.4, 5.6) * (1.2 if big else 1)
            m.add(hull_mesh(rng.randint(1, 9), 14, 0.08, squash=(1, 1, 0.7)), stone(rng.choice(('#b4bdca', '#9aa5b5', '#c4c4c8'))), T(P(x, y, r * 0.35)) @ R('Z', a) @ S(r), 'p%d' % i)
        else:
            r = rng.uniform(4, 8) * (1.2 if big else 1)
            c = steel(rng.choice(('#a9b8cc', '#7d8ba3', '#c7d2e2')))
            m.prism([(-r, -r * 0.7), (r * 0.8, -r * 0.8), (r, r * 0.4), (r * 0.1, r * 0.8), (-r * 0.8, r * 0.5)], 1.1, c, T(P(x, y, 0.4 + i * 0.1)) @ R('Z', a) @ R('X', rng.uniform(-14, 14)), 0.2, 'p%d' % i)
    return m


def c4(small=False):
    m = Model()
    red = mat('#e2403a', rough=0.45, spec=0.4, ao=0.5, ao_dist=3, wear=0.3)
    for i in range(3):
        x = (i - 1) * 5.0
        m.cyl((x, -8, 3), (x, 8, 3), 2.6, 2.6, red, 0.5, 's%d' % i)
        m.cyl((x, -8.6, 3), (x, -7.6, 3), 2.0, 2.0, mat('#f4e2c0', ao=0.2), 0.3, 'e%d' % i)
    for y in (-4.4, 4.4):
        m.box((0, y, 3.2), (16.2, 1.9, 6.4), mat('#3a4152', rough=0.6, ao=0.3), 0.6, None, 'tape%d' % y)
    m.box((0, 0, 6.9), (9.4, 5.8, 3.0), mat('#4d5870', rough=0.5, spec=0.4, ao=0.4), 0.7, None, 'box')
    m.box((-1.2, -0.4, 8.5), (5.4, 3.0, 0.5), glow('#ff5a4a', 1.6), 0.15, None, '~lcd')
    m.ball((3.3, 0.9, 8.5), 0.8, glow('#7bff5a', 1.6), '~led', n=3)
    m.tube([(4.4, 1, 7), (8, 3, 8.5), (7, 6.4, 5.4)], [0.5, 0.5, 0.5], mat('#ffd04a', ao=0), '~w1')
    m.tube([(-4.4, 1, 7), (-8, 2, 8.8), (-6, 6.4, 5.4)], [0.5, 0.5, 0.5], mat('#4aa8ff', ao=0), '~w2')
    return m


# ---- pictures for the interface --------------------------------------------------------------------
def fit(m, pre, size=57.0, pull=1.0):
    """Scale and centre a posed model so that it fills a square picture of `size` units."""
    lo, hi = Vector((1e9, 1e9)), Vector((-1e9, -1e9))
    for me, ma, M, line in m.parts:
        X = pre @ M
        co = np.empty(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        A = np.array(X, dtype=np.float32)
        w = co @ A[:3, :3].T + A[:3, 3]
        sx, sy = w[:, 0], w[:, 1] * SE + w[:, 2] * CE
        lo = Vector((min(lo.x, sx.min()), min(lo.y, sy.min())))
        hi = Vector((max(hi.x, sx.max()), max(hi.y, sy.max())))
    k = size / max(hi.x - lo.x, hi.y - lo.y) * pull
    cx, cy = (lo.x + hi.x) / 2, (lo.y + hi.y) / 2
    # move along the screen: x is x, up the screen is (0, SE, CE)
    return T(-cx * k, -cy * k * SE, -cy * k * CE) @ S(k) @ pre


def pose(elev=0, tilt=0, yaw=0):
    """View a model from `elev` degrees above the horizon, turned by `yaw` and tilted in the picture."""
    return R('X', elev - ELEV) @ R('Y', -tilt) @ R('Z', yaw)


def side_view(m, tilt=32, elev=12, yaw=90):
    return m, pose(elev, tilt, yaw)


def gun(name, tilt=30):
    m = Model()
    weapons.WEAPONS[name]['build'](m)
    return m, pose(14, tilt, 90)


def coins(n=7, one=False):
    m = Model()
    g, d = gold('#ffc73a'), gold('#e89a1c')
    if one:
        m.cyl((0, 1.6, 0), (0, -1.6, 0), 10, 10, g, 0.7, 'c')
        m.add(torus_mesh(8.0, 0.8, 44, 10), d, T(0, -1.6, 0) @ R('X', 90), '~r')
        m.add(prism_mesh([(math.sin(i * math.pi / 5) * (5.4 if i % 2 == 0 else 2.5), math.cos(i * math.pi / 5) * (5.4 if i % 2 == 0 else 2.5)) for i in range(10)], 1.4, 0.3), gold('#ffe27a'), T(0, -1.0, 0) @ R('X', 90), '~s')
        return m
    rng = random.Random(2)
    for (x, y, h) in ((-7.4, 0, 4), (6.4, 3.4, 6), (0.6, -7.4, 2)):
        for i in range(h):
            m.cyl((x + rng.uniform(-0.7, 0.7), y + rng.uniform(-0.7, 0.7), i * 3.0), (x + rng.uniform(-0.3, 0.3), y, i * 3.0 + 2.9), 6.6, 6.6, g, 0.6, 'c%d%d' % (x, i))
        m.add(torus_mesh(4.9, 0.6, 36, 8), d, T(x, y, h * 3.0), '~r')
    return m


def logs():
    m = Model()
    cut, ring = mat('#f3cf92', rough=0.6, ao=0.3), mat('#d9a562', rough=0.6, ao=0.2)
    for i, (x, z) in enumerate(((-5.6, 5), (5.6, 5), (0, 14.4))):
        y = (-1, 1.5, 0)[i]
        m.cyl((x, 13 + y, z), (x, -12 + y, z), 5.4, 5.4, wood(('#a8703a', '#b87d47', '#9a6232')[i], 'z'), 0.5, 'l%d' % i)
        m.cyl((x, -11 + y, z), (x, -12.9 + y, z), 4.5, 4.5, cut, 0.3, 'e%d' % i)
        for r in (3.0, 1.4):
            m.add(torus_mesh(r, 0.32, 30, 6), ring, T(x, -12.9 + y, z) @ R('X', 90), '~r')
    return m


def ingots():
    m = Model()
    for i, (x, y, z) in enumerate(((-7.6, 0, 0), (7.6, 0, 0), (0, 0, 8.4))):
        c = steel(('#a7b9d2', '#94a7c2', '#bccbe0')[i], wear=0.8)
        m.box((x, y, z + 4), (13.6, 24, 7.6), c, 1.0, None, 'i%d' % i, 0.74, 0.86)
        m.box((x, y, z + 7.5), (6.4, 13.5, 0.7), steel('#dbe6f4'), 0.2, None, '~s%d' % i)
    return m


def rounds(kind):
    """Ammo pictures: a few rounds standing together."""
    m = Model()
    brass = mat('#f0bc3c', metal=0.45, rough=0.28, spec=0.8, ao=0.35, ao_dist=3, wear=0.5)
    tip = {'pistol': '#d98a4a', 'rifle': '#d98a4a', 'sniper': '#c9d4e4'}.get(kind, '#d98a4a')
    if kind in ('pistol', 'rifle', 'sniper'):
        r, h, t = {'pistol': (4.0, 10, 6.0), 'rifle': (3.4, 17, 9.5), 'sniper': (4.3, 24, 13)}[kind]
        spots = {'pistol': ((-9, 1.5), (0, -3), (9, 1.5)), 'rifle': ((-7.8, 1.5), (0, -2.5), (7.8, 1.5)), 'sniper': ((-5.4, 1), (5.4, -1))}[kind]
        for i, (x, y) in enumerate(spots):
            m.add(lathe_mesh([(0, 0), (r * 1.12, 0), (r * 1.12, 1.4), (r * 0.86, 1.9), (r, 2.6), (r, h - 2), (r * (1 if kind == 'pistol' else 0.72), h), (0, h)], 26), brass, T(x, y, 0), 'c%d' % i)
            q = r * (0.94 if kind == 'pistol' else 0.66)
            m.add(lathe_mesh([(0, 0), (q, 0), (q * 0.92, t * 0.45), (q * 0.5, t * 0.86), (0, t)], 24, 2), mat(tip, metal=0.35, rough=0.3, spec=0.7, ao=0.3), T(x, y, h - 0.4), 't%d' % i)
    elif kind == 'shell':
        for i, (x, y, a) in enumerate(((-6.4, 1, -7), (6.4, -1, 8))):
            m.push(T(x, y, 0) @ R('Y', a))
            m.cyl((0, 0, 6), (0, 0, 23), 5.0, 5.0, mat('#e2403a', rough=0.4, spec=0.5, ao=0.4), 0.8, 'b%d' % i)
            m.cyl((0, 0, 0), (0, 0, 7), 5.5, 5.5, brass, 0.6, 'c%d' % i)
            for z in (11, 15, 19):
                m.add(torus_mesh(5.0, 0.35, 32, 6), mat('#b52a2a', ao=0), T(0, 0, z), '~g')
            m.pop()
    elif kind == 'bolt':
        for i, a in enumerate((-20, 0, 20)):
            m.merge(bolt(), T(0, i * 2.2, 0) @ R('Y', a) @ R('X', 90) @ S(1.35))
    elif kind == 'fuel':
        red = mat('#e2332c', rough=0.4, spec=0.5, ao=0.45, ao_dist=4)
        m.box((0, 0, 13), (22, 10, 24), red, 2.4, None, 'can')
        m.box((-3.4, 0, 27.6), (12, 3.4, 2.6), red, 1.0, None, 'hd')
        for x in (-8.6, 1.8):
            m.box((x, 0, 26), (2.2, 3.2, 4), red, 0.6, None, 'hd')
        m.cyl((7.6, 0, 24.4), (9.4, 0, 29.6), 2.4, 2.2, steel('#d5deea'), 0.4, 'cap')
        for s in (-1, 1):
            m.box((0, -5.2, 13), (22, 0.9, 1.8), mat('#b52a2a', ao=0.2), 0.3, R('Y', s * 42), '~x')
        m.prism([(0, 5.6), (2.9, 1.0), (2.4, -2.6), (0, -4.2), (-2.4, -2.6), (-2.9, 1.0)], 0.8, mat('#ffd04a', ao=0.1), T(0, -5.6, 13) @ R('X', 90), 0.3, '~drop')
    elif kind == 'rocket':
        for i, (x, a) in enumerate(((-6, -10), (6, 10))):
            m.merge(rocket(), T(x, i * 3, 0) @ R('Y', a) @ R('X', 90) @ S(1.6))
    else:
        for i, (x, y) in enumerate(((-6.4, 2), (6.4, 2), (0, -5))):
            m.push(T(x, y, 0) @ S(1.6))
            grenade(m)
            m.pop()
    return m


def heart():
    m = Model()
    red = mat('#ff4d5a', rough=0.22, spec=0.8, coat=0.6, ao=0.35, ao_dist=5, subsurface=0.1)
    pts = []
    for i in range(48):
        t = i / 48 * TAU
        pts.append((16 * math.sin(t) ** 3, 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)))
    parts = [(sphere_mesh(4), T(s * 6.6, 0, 4.2) @ S(8.6, 5.8, 8.6)) for s in (-1, 1)] + [(prism_mesh([(a * 0.93, b * 0.93) for a, b in pts], 6, 2.4, 3), R('X', 90) @ T(0, 0, -3))]
    parts += [(capsule_mesh(17, 7.4, 1.4), aim_matrix((s * 5.4, 0, 1.4), (0, 0, -15.2))) for s in (-1, 1)]
    m.add(fused_mesh('ui_heart', parts, 0.7, 10), red, None, 'h')
    m.ball((-8.4, -5.2, 7.6), (2.6, 1.3, 1.7), mat('#ffffff', emit=0.8, ao=0), '~hl', R('Y', 35), 3)
    return m


def shield_icon():
    m = Model()
    def shape(k):
        return [(x * k, y * k) for x, y in ((-13, 14), (-6, 15.4), (0, 18), (6, 15.4), (13, 14), (13, 2), (9.6, -8), (0, -17), (-9.6, -8), (-13, 2))]
    M = R('X', 90)
    m.prism(shape(1), 5, steel('#c3d0e2'), M, 1.2, 'rim')
    m.prism(shape(0.8), 2.4, mat('#3f8df0', rough=0.3, spec=0.6, coat=0.4, ao=0.35), T(0, -3.4, 0) @ M, 0.7, 'blue')
    m.prism([(0, 13.6), (10.0, 11.2), (10.0, 1.6), (7.2, -6.2), (0, -13)], 0.8, mat('#6db4ff', rough=0.3, spec=0.6, ao=0.2), T(0, -5.5, 0) @ M, 0.3, 'blue')
    m.prism([(math.sin(i * math.pi / 5) * (6.6 if i % 2 == 0 else 2.9), math.cos(i * math.pi / 5) * (6.6 if i % 2 == 0 else 2.9)) for i in range(10)], 1.6, gold('#ffd04a'), T(0, -6.2, 1.6) @ M, 0.4, 'star')
    return m


def backpack():
    m = Model()
    c, d = leather('#d9853f'), leather('#a85f2a')
    m.soft((0, 0, 12), (12, 8, 13), c, 0.6, 0.7, taper=0.1, line='b')
    m.soft((0, -3.0, 19.6), (12.4, 7.4, 6.4), d, 0.65, 0.7, line='flap')
    m.soft((0, -8.0, 8.4), (8.0, 3.6, 6.0), d, 0.6, 0.75, line='pocket')
    for x in (-5.4, 5.4):
        m.box((x, -9.8, 15.4), (2.0, 1.6, 8.6), leather('#6b3f22'), 0.4, None, 'st%d' % x)
        m.box((x, -11.0, 13.4), (3.2, 1.0, 2.6), gold(), 0.3, None, '~bk%d' % x)
    m.tube([(-4, 0, 25), (-3, 0, 29), (3, 0, 29), (4, 0, 25)], [1.0, 1.0, 1.0, 1.0], leather('#6b3f22'), 'hd')
    m.cyl((-10.6, 1, 27.2), (10.6, 1, 27.2), 3.9, 3.9, mat('#4fa46a', rough=0.8, ao=0.4), 1.4, 'roll')
    return m


def trophy():
    m = Model()
    g = gold('#ffc73a')
    m.add(lathe_mesh([(0, 11), (3.4, 11.6), (8.6, 17), (10.8, 26), (11.4, 30), (10.0, 30), (9.4, 26), (0, 20)], 40, 2), g, None, 'cup')
    m.add(lathe_mesh([(0, 3.6), (7.6, 3.6), (6.0, 5.6), (2.2, 7.4), (2.0, 11.6), (0, 11.6)], 36, 1), g, None, 'cup')
    m.box((0, 0, 1.8), (17, 13, 3.8), wood('#8d5a31', 'x'), 0.9, None, 'base')
    for s in (-1, 1):
        m.tube([(s * 10.4, 0, 27.6), (s * 16.2, 0, 27.4), (s * 15.6, 0, 20.4), (s * 7.4, 0, 16.6)], [1.3, 1.5, 1.4, 1.0], g, 'h%d' % s)
    m.prism([(math.sin(i * math.pi / 5) * (5 if i % 2 == 0 else 2.2), math.cos(i * math.pi / 5) * (5 if i % 2 == 0 else 2.2)) for i in range(10)], 1.6, mat('#ffffff', emit=0.25, ao=0), T(0, -10.6, 23.6) @ R('X', 98), 0.3, '~s')
    return m


def hammer_icon():
    m = Model()
    m.cyl((0, 0, -16), (0, 0, 12), 2.2, 2.0, wood('#c98f55'), 0.6, 'h')
    m.box((0, 0, 14.6), (15, 9, 9), steel('#a9b8cc'), 1.3, None, 'hd')
    m.box((9.0, 0, 14.6), (4, 10.6, 10.6), steel('#dbe6f4'), 1.0, None, 'f')
    m.prism([(-7, 19), (-7, 10.4), (-16, 9.6), (-15.6, 11.6)], 5.4, steel('#dbe6f4'), T(0, 2.7, 0) @ R('X', 90), 0.6, 'claw')
    m.cyl((0, 0, -16.6), (0, 0, -8), 2.7, 2.6, mat('#e2403a', ao=0.3), 0.7, 'gr')
    return m


def wrench_icon():
    m = Model()
    c = steel('#c3d0e2')
    m.box((0, 0, -2), (5.2, 3.4, 24), c, 0.9, None, 'w')
    m.prism([(-7.6, 9), (-8.2, 17), (-3.4, 21.4), (-3.4, 14), (3.4, 14), (3.4, 21.4), (8.2, 17), (7.6, 9), (3, 5.6), (-3, 5.6)], 4.6, c, T(0, 2.3, 0) @ R('X', 90), 0.7, 'w')
    m.add(torus_mesh(4.6, 2.2, 32, 12), c, T(0, 0, -16.6) @ R('X', 90), 'w')
    m.box((0, -1.6, -2), (2.4, 0.9, 16), mat('#e2403a', ao=0.2), 0.3, None, '~in')
    return m


def bomb_icon():
    m = Model()
    b = mat('#3f4860', rough=0.25, spec=0.8, coat=0.5, ao=0.35)
    m.ball((0, 0, 0), 13, b, 'b')
    m.cyl((5.4, 0, 9.6), (8.6, 0, 15), 4.2, 4.0, steel('#8b99b0'), 0.5, 'n')
    m.tube([(8.2, 0, 14), (10.6, 0, 19), (15, 0, 20), (17.4, 0, 17)], [0.95, 0.9, 0.85, 0.8], mat('#d9b98a', ao=0.2), 'f')
    for i in range(8):
        a = i / 8 * TAU
        spike(m, (17.4, 0, 17), (math.cos(a), 0, math.sin(a)), 1.4, 5.0 if i % 2 else 3.4, glow(('#ffb02e', '#ffe873')[i % 2], 2.0), '~fx')
    m.ball((17.4, -0.6, 17), 2.2, glow('#fff6c9', 3), '~fx', n=3)
    m.ball((-5.2, -10.2, 5.8), (2.6, 1.4, 1.9), mat('#ffffff', emit=0.7, ao=0), '~hl', R('Y', 35), 3)
    return m


def crown_icon():
    m = Model()
    g = gold('#ffc73a')
    m.add(lathe_mesh([(9.6, 0), (12.4, 0), (12.8, 4), (13.4, 8), (12.2, 8), (11.4, 4)], 48), g, None, 'c')
    for i in range(7):
        a = i / 7 * TAU - math.pi / 2
        d = Vector((math.cos(a), math.sin(a), 0))
        m.add(lathe_mesh([(0, 0), (4.6, 0), (0.7, 11.6), (0, 11.6)], 4), g, T(d * 12.4 + Vector((0, 0, 6.6))) @ R('Z', math.degrees(a) + 45) @ S(1, 1, 1), 'c')
        m.ball(d * 12.6 + Vector((0, 0, 19)), 2.0, mat(('#ff4d5a', '#4aa8ff', '#5fd068')[i % 3], rough=0.2, spec=0.8, coat=0.5, ao=0.2), 'g%d' % i, n=3)
        m.ball(d * 13.0 + Vector((0, 0, 4)), 1.5, mat(('#4aa8ff', '#ff4d5a', '#ffffff')[i % 3], rough=0.2, spec=0.8, ao=0.2), '~j%d' % i, n=3)
    return m


def skull_icon():
    m = Model()
    b = bone_mat('#f6eed8')
    parts = [(sphere_mesh(4), T(0, 0, 4) @ S(12.4, 11.6, 11)), (soft_mesh(0.6, 0.7), T(0, -3.4, -7.6) @ S(7.6, 6.8, 5.4)), (sphere_mesh(3), T(-8.6, -5, -2.4) @ S(4, 4, 3.4)), (sphere_mesh(3), T(8.6, -5, -2.4) @ S(4, 4, 3.4))]
    m.add(fused_mesh('ui_skull', parts, 0.7, 6), b, None, 's')
    k = ink_mat('#33263a')
    for s in (-1, 1):
        m.ball((s * 4.9, -9.6, 1.6), (3.7, 2.4, 4.0), k, '~e%d' % s, R('Y', s * 10))
    m.prism([(0, 2.6), (1.9, -1.6), (-1.9, -1.6)], 2, k, T(0, -10.6, -4.6) @ R('X', 90), 0.4, '~n')
    for x in (-3.6, 0, 3.6):
        m.box((x, -10.0, -10.4), (0.7, 1.2, 4.4), k, 0.2, None, '~t')
    return m


def turret_icon():
    """The little helper of an Engineer: a turret on three legs."""
    m = Model()
    dk, st = steel('#4c5a74', metal=0.2), steel('#8c9cb6', metal=0.2)
    for i, a in enumerate((-90, 30, 150)):
        q = math.radians(a)
        m.limb((math.cos(q) * 4, math.sin(q) * 4, 2.0), (math.cos(q) * 15.5, math.sin(q) * 15.5, -11.0), 2.4, 1.8, st, 'leg%d' % i)
        m.ball((math.cos(q) * 15.8, math.sin(q) * 15.8, -11.4), (3.2, 3.2, 1.8), dk, 'ft%d' % i, n=3)
    m.cyl((0, 0, -3), (0, 0, 2.4), 7.4, 8.8, dk, 0.8, 'hub')
    m.merge(turret_head('basic_turret', 1), T(0, 0, 1.0))
    return m


def flame_tube(m, y, h, wd, sway, material, line, low=-13.5):
    """One tongue of fire: fat at the bottom, pointed on top, and bent a little."""
    n, L, r = 26, [], []
    for i in range(n + 1):
        t = i / n
        L.append((sway * math.sin(t * 2.7) * t * h, y, low + t * h))
        r.append(max(0.35, wd * (math.sin(min(1.0, t * 1.9 + 0.22) * math.pi / 2) if t < 0.41 else (1 - ((t - 0.41) / 0.59) ** 1.35))))
    m.tube(L, r, material, line, 26)


def rage_icon():
    """A fist of fire: the Soldier's blood is up."""
    m = Model()
    def flame(k, y, h, wd, sway, material, line):
        flame_tube(m, y, h, wd, sway, material, line)
    hot = mat('#ff4a24', rough=0.35, spec=0.5, emit=0.35, ao=0.25)
    flame(0, 0, 33, 10.6, 0.10, hot, 'f0')
    for s, h, x in ((-1, 21, 7.6), (1, 24, 7.2)):
        m.push(T(s * x, 0.6, 0) @ R('Y', s * 13))
        flame(1, 0, h, 6.0, s * 0.10, hot, 'f0')
        m.pop()
    flame(2, -7.4, 21, 6.6, 0.12, glow('#ffa52a', 1.25), '~mid')
    flame(3, -11.4, 12, 3.9, 0.12, glow('#fff0a0', 1.7), '~core')
    return m


def star_icon():
    m = Model()
    m.prism([(math.sin(i * math.pi / 5) * (17 if i % 2 == 0 else 8), math.cos(i * math.pi / 5) * (17 if i % 2 == 0 else 8)) for i in range(10)], 6, mat('#ffcf3a', rough=0.25, spec=0.7, coat=0.4, ao=0.35), R('X', 90), 2.2, 's')
    m.ball((-4.6, -4.4, 5.4), (2.2, 1.0, 1.4), mat('#ffffff', emit=0.7, ao=0), '~hl', R('Y', 30), 3)
    return m


def syringe():
    m = Model()
    gl = mat('#dff6ff', rough=0.1, spec=0.9, coat=0.6, ao=0.1)
    m.cyl((0, 0, -8), (0, 0, 9), 4.6, 4.6, gl, 0.6, 'g')
    m.cyl((0, 0, -7.4), (0, 0, 4), 4.75, 4.75, mat('#4fe08a', rough=0.15, spec=0.9, emit=0.25, ao=0.1), 0.6, 'liq')
    m.cyl((0, 0, -11.4), (0, 0, -8), 2.2, 4.4, steel('#c3d0e2'), 0.4, 'nz')
    m.cyl((0, 0, -21), (0, 0, -11), 0.5, 0.8, steel('#e8f0fa'), 0.1, 'needle')
    m.cyl((0, 0, 9), (0, 0, 10.6), 6.6, 6.6, mat('#f4f7fb', ao=0.3), 0.5, 'fl')
    m.cyl((0, 0, 10), (0, 0, 17), 1.6, 1.6, steel('#c3d0e2'), 0.3, 'pl')
    m.cyl((0, 0, 17), (0, 0, 18.8), 5.0, 5.0, mat('#e2403a', ao=0.3), 0.6, 'top')
    for z in (-4, -0.6, 2.8, 6.2):
        m.box((2.2, -4.6, z), (3.4, 0.5, 0.7), ink_mat('#33506a'), 0.1, None, '~m')
    return m


def medkit():
    m = Model()
    m.box((0, 0, 9), (27, 13, 18), mat('#f4f7fb', rough=0.4, spec=0.5, ao=0.45, wear=0.3), 2.4, None, 'b')
    r = mat('#ea4035', rough=0.35, spec=0.5, ao=0.25)
    m.box((0, -6.6, 9), (12, 1.2, 4), r, 0.4, None, 'x')
    m.box((0, -6.6, 9), (4, 1.2, 12), r, 0.4, None, 'x')
    m.tube([(-5, 0, 17.6), (-4.4, 0, 21.6), (4.4, 0, 21.6), (5, 0, 17.6)], [1.1] * 4, mat('#8b99b0', ao=0.2), 'h')
    m.box((0, 0, 13.9), (27.3, 13.3, 1.0), mat('#c9d4e4', ao=0.2), 0.2, None, '~sl')
    return m


def vest_icon():
    m = Model()
    M = R('X', 90)
    v = mat('#4d6a8a', rough=0.6, spec=0.3, ao=0.5, ao_dist=4)
    sil = [(-10.4, -13), (10.4, -13), (11.6, -9), (11.4, 0), (8.8, 5.0), (8.6, 13.4), (4.4, 15.4), (3.0, 9.0), (0, 7.4), (-3.0, 9.0), (-4.4, 15.4), (-8.6, 13.4), (-8.8, 5.0), (-11.4, 0), (-11.6, -9)]
    m.prism(sil, 8, v, T(0, 4, 0) @ M, 2.0, 'v')
    m.prism([(x * 0.9, y * 0.9 - 0.6) for x, y in sil], 1.6, mat('#5f82aa', rough=0.55, spec=0.35, ao=0.35), T(0, -3.6, 0) @ M, 0.7, 'v2')
    m.box((0, -6.0, 1.4), (13.4, 2.6, 5.6), mat('#2f3b52', rough=0.5, ao=0.35), 0.8, None, 'plate')
    m.prism([(math.sin(i * math.pi / 5) * (2.7 if i % 2 == 0 else 1.2), math.cos(i * math.pi / 5) * (2.7 if i % 2 == 0 else 1.2)) for i in range(10)], 1.2, gold('#ffd04a'), T(0, -7.2, 1.4) @ M, 0.2, '~st')
    for x in (-6.8, 0, 6.8):
        m.box((x, -6.4, -7.4), (5.4, 4.0, 6.4), mat('#39485f', rough=0.6, ao=0.45), 0.9, None, 'p%d' % x)
        m.box((x, -8.4, -5.4), (5.6, 1.2, 2.2), mat('#2f3b52', rough=0.6, ao=0.2), 0.4, None, 'f%d' % x)
    return m


def swords_icon():
    m = Model()
    for i, s in enumerate((-1, 1)):
        q = Model()
        machete(q)
        m.merge(q, T(0, i * 3.0, 0) @ R('Y', s * 40) @ S(s, 1, 1) @ R('X', 90) @ R('Y', 90) @ T(V(0, -9, 0)))
    return m


def lock_icon():
    m = Model()
    m.box((0, 0, 7), (22, 9, 17), gold('#ffc73a'), 2.0, None, 'b')
    m.tube([(-6.6, 0, 13), (-6.6, 0, 21), (0, 0, 27.4), (6.6, 0, 21), (6.6, 0, 13)], [1.9] * 5, steel('#c3d0e2'), 'h')
    m.ball((0, -4.6, 8.6), (2.4, 1.0, 2.4), ink_mat('#4a3212'), '~k', n=3)
    m.box((0, -4.6, 4.8), (2.0, 1.0, 5), ink_mat('#4a3212'), 0.3, None, '~k')
    return m


def claws_icon():
    m = Model()
    sk = skin_mat('#8fbf6a')
    m.limb((0, 2, -16), (0, 0, -4), 5.4, 4.6, sk, 'hand')
    m.soft((0, 0, 1), (7.4, 4.4, 6.4), sk, 0.7, 0.8, line='hand')
    for i, (x, a, L) in enumerate(((-6.0, -26, 9), (-2.0, -8, 11.5), (2.2, 8, 11.2), (6.0, 24, 9))):
        d = Vector((math.sin(math.radians(a)), -0.25, math.cos(math.radians(a))))
        p = Vector((x, -0.6, 5))
        m.limb(p, p + d * L * 0.62, 2.3, 1.9, sk, 'hand')
        spike(m, p + d * L * 0.62, (d + Vector((0, -0.6, 0))).normalized(), 1.8, 8.4, bone_mat(), 'c%d' % i)
    d = Vector((-0.86, -0.3, 0.35))
    m.limb((-5.6, -1, -1), Vector((-5.6, -1, -1)) + d * 6, 2.4, 1.9, sk, 'hand')
    spike(m, Vector((-5.6, -1, -1)) + d * 6, d, 1.7, 6, bone_mat(), 'ct')
    return m


def bust(m, look, hairdo, hat=None, at=(0, 0, 0), turn=0, k=1.0):
    """Head and shoulders of a survivor."""
    people.WARD = WARDS[look % 4]
    q = Model()
    try:
        people.torso(q, pack=False)
        q.merge(people.head(mood='brave'))
        for layer in [people.hair_layer(hairdo, hat in people.FULL)] + ([people.hat_layer(hat)] if hat else []):
            layer.parts = [x for x in layer.parts if not (x[1] and x[1].name.startswith('holdout'))]
            q.merge(layer)
    finally:
        people.WARD = None
    m.merge(q, T(*at) @ R('Z', turn) @ S(k))


def user_icon():
    m = Model()
    bust(m, 0, 'short')
    return m


def users_icon():
    m = Model()
    bust(m, 3, 'ponytail', at=(9.5, 9, 0), turn=16, k=0.92)
    bust(m, 1, 'spiky', at=(-6.5, 0, 0), turn=-8)
    return m


def shirt_icon():
    m = Model()
    M = R('X', 90)
    b, d = cloth('#3e9bf0'), cloth('#2f7fd0')
    half = [(4.6, 12.6), (9.0, 11.4), (17.0, 4.6), (12.6, -1.4), (9.2, 1.4), (9.6, -13.4)]
    m.prism(half + [(-x, y) for x, y in reversed(half)] + [(-2.6, 10.0), (0, 9.2), (2.6, 10.0)], 7.5, b, T(0, 3.7, 0) @ M, 2.2, 'shirt')
    m.add(torus_mesh(4.4, 1.0, 36, 10), d, T(0, -1.6, 11.6) @ R('X', 62) @ S(1.08, 0.8, 1), '~collar')
    m.prism([(math.sin(i * math.pi / 5) * (5.2 if i % 2 == 0 else 2.3), math.cos(i * math.pi / 5) * (5.2 if i % 2 == 0 else 2.3)) for i in range(10)], 1.4, gold('#ffd04a'), T(0, -4.0, -2.4) @ M, 0.4, '~st')
    return m


def gear_icon():
    m = Model()
    c = steel('#b9c7da')
    out = []
    for i in range(8):
        a = i / 8 * TAU
        for da, r in ((-0.30, 11.6), (-0.18, 16.4), (0.18, 16.4), (0.30, 11.6)):
            out.append((math.cos(a + da) * r, math.sin(a + da) * r))
    m.prism(out, 7, c, T(0, 3.5, 0) @ R('X', 90), 1.3, 'g')
    m.add(torus_mesh(6.4, 1.9, 40, 12), steel('#dbe6f4'), T(0, -3.6, 0) @ R('X', 90), 'r')
    m.cyl((0, -2.6, 0), (0, -4.4, 0), 5.2, 5.2, mat('#3a4a63', ao=0.3), 0.3, '~h')
    return m


def chart_icon():
    m = Model()
    m.box((0, 0, 1.6), (32, 12, 3.2), wood('#8d5a31', 'x'), 0.9, None, 'base')
    for i, (h, c) in enumerate(((9, '#3f8df0'), (16, '#5fcf5a'), (25, '#ffc73a'))):
        m.box((-10 + i * 10, 0, 3 + h / 2), (7.6, 8, h), mat(c, rough=0.3, spec=0.6, coat=0.3, ao=0.35), 1.1, None, 'b%d' % i)
    return m


def globe_icon():
    m = Model()
    m.ball((0, 0, 0), 14, mat('#3f9df5', rough=0.25, spec=0.7, coat=0.4, ao=0.2), 'sea', n=5)
    g = mat('#6fd05a', rough=0.5, ao=0.3)
    rng = random.Random(8)
    for az, el, n, r in ((-58, 28, 7, 4.6), (-20, -18, 6, 4.2), (24, 22, 8, 4.8), (56, -8, 5, 4.0), (-70, -30, 4, 3.6), (10, 62, 5, 4.2), (30, -48, 4, 3.4)):
        parts = []
        for k in range(n):
            a, e = math.radians(az + rng.uniform(-14, 14)), math.radians(el + rng.uniform(-13, 13))
            d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            parts.append((sphere_mesh(3), aim_matrix(d * 12.6, d * 14.0) @ S(r * rng.uniform(0.6, 1), r * rng.uniform(0.6, 1), 1.9)))
        m.add(fused_mesh('land%d%d' % (az, el), parts, 0.5, 4), g, None, 'l%d%d' % (az, el))
    m.ball((-6.0, -10.6, 7.6), (2.6, 1.3, 1.8), mat('#ffffff', emit=0.8, ao=0), '~hl', R('Y', 35), 3)
    return m


def home_icon():
    m = Model()
    m.box((0, 0, 8), (22, 18, 16), mat('#f3dcae', rough=0.6, ao=0.45), 0.8, None, 'w')
    for s in (-1, 1):
        m.box((s * 7.4, 0, 20.6), (19.6, 23, 3.0), mat('#e2503f', rough=0.5, ao=0.4), 0.9, R('Y', s * 40), 'roof%d' % s)
    m.prism([(-10.6, 0), (10.6, 0), (0, 9.4)], 17, mat('#f3dcae', rough=0.6, ao=0.45), T(0, 8.5, 15.6) @ R('X', 90), 0.4, 'w')
    m.box((0, -9.2, 5.6), (7.4, 1.6, 11.4), wood('#8d5a31'), 0.6, None, 'door')
    m.ball((2.0, -10.4, 5.4), 0.8, gold(), '~k', n=3)
    m.ball((0, -9.0, 18.6), (2.6, 1.0, 2.6), glow('#8fe6ff', 1.2), '~win')
    m.box((8.4, 3, 25), (4.6, 4.6, 9), mat('#b06a4a', ao=0.4), 0.6, None, 'ch')
    return m


def moon_icon():
    m = Model()
    a = [math.radians(52 + k * 256 / 40) for k in range(41)]
    out = [(14 * math.cos(x), 14 * math.sin(x)) for x in a]
    c, r = 6.9, 11.4
    b0, b1 = math.atan2(out[-1][1], out[-1][0] - c), math.atan2(out[0][1], out[0][0] - c)
    b0, b1 = (b0 + TAU) % TAU, (b1 + TAU) % TAU
    inn = [(c + r * math.cos(b0 + (b1 - b0) * k / 30), r * math.sin(b0 + (b1 - b0) * k / 30)) for k in range(1, 30)]
    m.prism(out + inn, 6, mat('#ffe27a', rough=0.35, spec=0.5, emit=0.12, ao=0.3), T(0, 3, 0) @ R('X', 90), 1.9, 'm')
    for x, z, q in ((-8.6, 3.4, 1.9), (-7.4, -5.0, 1.4), (-2.6, -9.6, 1.6)):
        m.ball((x, -2.9, z), (q, 0.7, q), mat('#e9bd4a', ao=0), '~c', n=3)
    for x, z, q in ((8.6, 6.6, 3.0), (12.4, -4.0, 2.0)):
        m.prism([(math.sin(i * math.pi / 4) * (q if i % 2 == 0 else q * 0.38), math.cos(i * math.pi / 4) * (q if i % 2 == 0 else q * 0.38)) for i in range(8)], 1.8, glow('#fff6c9', 1.3), T(x, 0.9, z) @ R('X', 90), 0.3, 's%d' % x)
    return m


def clock_icon():
    m = Model()
    red = mat('#ea4b40', rough=0.3, spec=0.6, coat=0.4, ao=0.35)
    m.cyl((0, 4, 0), (0, -3.4, 0), 14, 14, red, 1.5, 'c')
    m.cyl((0, -2, 0), (0, -4.2, 0), 11.2, 11.2, mat('#fffaf0', rough=0.4, ao=0.15), 0.5, 'f')
    k = ink_mat('#2b3142')
    for i in range(4):
        a = i / 4 * TAU
        m.ball((math.sin(a) * 9, -4.4, math.cos(a) * 9), (0.9, 0.5, 0.9), k, '~t%d' % i, n=3)
    m.limb((0, -5, 0), (0, -5, 7.4), 1.0, 0.8, k, '~h')
    m.limb((0, -5, 0), (4.8, -5, -2.4), 1.0, 0.8, k, '~h')
    m.ball((0, -5.2, 0), 1.5, red, '~p', n=3)
    for s in (-1, 1):
        m.ball((s * 9.4, 0, 12.8), (4.6, 4.2, 3.4), gold(), 'b%d' % s, R('Y', s * 36))
        m.limb((s * 9.6, 0, -11), (s * 11.6, 0, -15.4), 1.7, 1.4, steel('#8b99b0'), 'l%d' % s)
    return m


def chat_icon():
    m = Model()
    w = mat('#ffffff', rough=0.35, spec=0.4, ao=0.3, ao_dist=4)
    m.box((0, 0, 3), (32, 7, 22), w, 3.4, None, 'b')
    m.prism([(-9.6, 0), (-0.6, 0), (-11.6, -9.4)], 5.4, w, T(0, 2.7, -7) @ R('X', 90), 0.9, 'b')
    for i, c in enumerate(('#3f8df0', '#5fcf5a', '#ffb52e')):
        m.ball((-8.4 + i * 8.4, -3.6, 3), (2.7, 1.3, 2.7), mat(c, rough=0.3, ao=0.1), '~d%d' % i)
    return m


GLOSS = dict(rough=0.28, spec=0.65, coat=0.4, ao=0.3)


def flat(m, pts, h, material, bev=1.3, line=None, y=0.0):
    """A thick shape standing upright, facing the viewer."""
    m.prism(pts, h, material, T(0, y + h / 2, 0) @ R('X', 90), bev, line)


def arc_arrow(m, a0, a1, r0, r1, head, color, line, n=26):
    """A curved arrow around the middle, from angle a0 to a1 (degrees, counter-clockwise)."""
    at = lambda r, a: (r * math.cos(math.radians(a)), r * math.sin(math.radians(a)))
    s = 1 if a1 > a0 else -1
    rm, w = (r0 + r1) / 2, (r1 - r0) / 2
    arc = [a0 + (a1 - a0) * i / n for i in range(n + 1)]
    pts = [at(r1, a) for a in arc] + [at(r1 + head - w, a1), at(rm, a1 + s * head * 5.4), at(r0 - head + w, a1)] + [at(r0, a) for a in reversed(arc)]
    flat(m, pts, 6, mat(color, **GLOSS), 1.2, line)


def crosshair_icon():
    m = Model()
    red = mat('#ff4d46', **GLOSS)
    m.add(torus_mesh(10.4, 2.7, 48, 14), red, R('X', 90), 'ring')
    for a in range(4):
        m.push(R('Y', a * 90))
        m.limb((0, -0.8, 6.6), (0, -0.8, 15.6), 1.9, 1.9, steel('#eef3fa'), 'b%d' % a)
        m.pop()
    m.ball((0, -1, 0), 2.9, red, 'dot')
    return m


def reload_icon():
    m = Model()
    arc_arrow(m, 158, 26, 7.6, 12.8, 6.4, '#ffc12e', 'a')
    arc_arrow(m, -22, -154, 7.6, 12.8, 6.4, '#ffc12e', 'b')
    return m


def rotate_icon():
    m = Model()
    arc_arrow(m, 20, 300, 7.8, 13.2, 6.6, '#5fbcff', 'a')
    return m


def hand_icon():
    m = Model()
    g = mat('#ffc65c', rough=0.5, spec=0.35, ao=0.45)
    m.soft((0, 0, -1), (7.8, 4.2, 7.4), g, 0.75, 0.8, line='h')
    for i, (x, a, n) in enumerate(((-5.6, -14, 8.0), (-1.9, -4, 10.6), (1.9, 5, 10.0), (5.5, 15, 7.2))):
        d = Vector((math.sin(math.radians(a)), -0.06, math.cos(math.radians(a))))
        q = Vector((x, -0.4, 4.0))
        m.limb(q, q + d * n, 2.5, 2.2, g, 'f%d' % i)
    m.limb((-4.6, -1.2, -3.4), (-12.4, -2.6, 2.2), 2.9, 2.3, g, 'th')
    m.cyl((0, 0, -7.0), (0, 0, -13.4), 6.8, 7.8, mat('#e2503f', rough=0.5, ao=0.4), 1.3, 'cuff')
    return m


def dash_icon():
    m = Model()
    for k, (x, c) in enumerate(((-6.2, '#3f9df5'), (4.8, '#8fe2ff'))):
        flat(m, [(x - 5.0, -11.6), (x + 1.8, -11.6), (x + 10.4, 0), (x + 1.8, 11.6), (x - 5.0, 11.6), (x + 3.0, 0)], 6, mat(c, emit=0.08, **GLOSS), 1.3, 'c%d' % k)
    for z, x0, x1 in ((7.0, -17.4, -13.6), (0, -16.6, -8.6), (-7.0, -17.4, -13.6)):
        m.limb((x0, 0, z), (x1, 0, z), 1.3, 1.6, mat('#ffffff', rough=0.4, ao=0.1), '~l%d' % z)
    return m


def up_icon():
    m = Model()
    flat(m, [(-5.4, -13.4), (5.4, -13.4), (5.4, -0.8), (13.4, -0.8), (0, 14.4), (-13.4, -0.8), (-5.4, -0.8)], 7, mat('#6fdc48', **GLOSS), 1.7, 'a')
    return m


def sound_icon():
    m = Model()
    m.box((-10.4, 0, 0), (7.6, 9, 10.4), steel('#8fa0b8'), 1.4, None, 'back')
    m.cyl((-7.4, 0, 0), (2.6, 0, 0), 4.4, 11.6, mat('#ff9a35', **GLOSS), 1.1, 'horn')
    for k, r in enumerate((8.4, 13.2)):
        a = [math.radians(-40 + i * 8) for i in range(11)]
        m.tube([(2.4 + math.cos(x) * r, 0, math.sin(x) * r) for x in a], [1.7] * 11, mat('#ffffff', rough=0.4, ao=0.15), 'w%d' % k)
    return m


def monitor_icon():
    m = Model()
    f = mat('#50627f', rough=0.4, metal=0.2, spec=0.5, ao=0.35)
    m.cyl((0, 1, -7), (0, 1, -14), 2.4, 2.8, f, 0.5, 'st')
    m.box((0, 1, -14.4), (15, 8, 2.4), f, 1.0, None, 'st')
    m.box((0, 0, 3.6), (33, 5, 22), f, 2.2, None, 'f')
    m.box((0, -2.4, 3.6), (28, 1.2, 17), mat('#58c3ff', rough=0.2, spec=0.8, emit=0.35, ao=0), 1.0, None, 's')
    m.prism([(-13.2, -8), (13.2, -8), (13.2, -2.0), (7.6, 2.6), (1.4, -3.2), (-5.6, 3.6), (-13.2, -3.6)], 0.8, mat('#63d054', emit=0.25, ao=0), T(0, -2.7, 4.0) @ R('X', 90), 0.2, '~h')
    m.ball((7.6, -3.2, 8.2), (2.2, 0.6, 2.2), mat('#ffe27a', emit=0.6, ao=0), '~sun', n=3)
    return m


def gamepad_icon():
    m = Model()
    w = mat('#eef2f8', rough=0.35, spec=0.5, ao=0.35)
    parts = [(soft_mesh(0.8, 0.7), T(0, 0, 2.4) @ S(13.6, 4.6, 7.4))] + [(capsule_mesh(9.0, 5.6, 4.6), aim_matrix((q * 10.4, 0, 1.6), (q * 14.4, 0, -8.6))) for q in (-1, 1)]
    m.add(fused_mesh('pad', parts, 0.6, 5), w, None, 'pad')
    k = ink_mat('#3a465e')
    m.box((-8.4, -4.6, 3.6), (7.6, 2.0, 2.6), k, 0.5, None, '~d')
    m.box((-8.4, -4.6, 3.6), (2.6, 2.0, 7.6), k, 0.5, None, '~d')
    for (x, z), c in zip(((8.4, 7.0), (11.8, 3.6), (8.4, 0.2), (5.0, 3.6)), ('#ffc12e', '#ff4d46', '#5fcf5a', '#3f9df5')):
        m.ball((x, -4.4, z), (1.8, 1.5, 1.8), mat(c, **GLOSS), '~b%s' % c, n=3)
    return m


def phone_icon():
    m = Model()
    m.box((0, 0, 0), (18, 4.4, 31), mat('#50627f', rough=0.35, metal=0.2, spec=0.6, ao=0.35), 2.0, None, 'f')
    m.box((0, -2.2, 1.2), (14.4, 1.0, 23.4), mat('#58c3ff', rough=0.2, spec=0.8, emit=0.35, ao=0), 0.8, None, 's')
    m.box((0, -2.5, 14.0), (5, 0.8, 1.1), ink_mat('#222c3e'), 0.3, None, '~sp')
    m.cyl((0, -2.0, -13.0), (0, -2.9, -13.0), 1.5, 1.5, mat('#c8d4e4', ao=0), 0.2, '~hb')
    m.prism([(-3.4, -4.6), (5.2, 0), (-3.4, 4.6)], 1.2, mat('#ffffff', rough=0.4, ao=0), T(0, -2.6, 1.4) @ R('X', 90), 0.4, 'pl')
    return m


def logout_icon():
    m = Model()
    m.box((-5.6, 2, 0), (20, 3, 31), mat('#7a4a2a', rough=0.6, ao=0.4), 1.0, None, 'fr')
    m.box((-5.6, 0.2, -1.0), (15, 2.4, 27), wood('#c98546'), 0.8, None, 'dr')
    m.ball((-1.0, -1.6, -1), 1.3, gold(), '~k', n=3)
    flat(m, [(-2.0, -3.4), (7.4, -3.4), (7.4, -9.0), (17.4, 0), (7.4, 9.0), (7.4, 3.4), (-2.0, 3.4)], 5, mat('#ff4d46', **GLOSS), 1.2, 'a', -5.5)
    return m


def trash_icon():
    m = Model()
    c = steel('#a9b8cc')
    m.cyl((0, 0, -13), (0, 0, 7), 8.8, 10.8, c, 1.0, 'b')
    for i in range(7):
        a = math.radians(-66 + i * 22)
        m.limb((math.sin(a) * 9.6, -math.cos(a) * 9.6, -10), (math.sin(a) * 10.9, -math.cos(a) * 10.9, 4.4), 0.75, 0.75, steel('#7f90a8'), '~r%d' % i)
    m.cyl((0, 0, 7.2), (0, 0, 10.8), 12.4, 11.4, mat('#ff5a50', **GLOSS), 1.2, 'l')
    m.tube([(-4, 0, 10.4), (-3.4, 0, 14.0), (3.4, 0, 14.0), (4, 0, 10.4)], [1.3] * 4, steel('#c3d0e2'), 'h')
    return m


# ---- the skill tree ---------------------------------------------------------------------------------
def star_shape(n, r0, r1, turn=0.0):
    """Points of a star with n rays, between the radii r1 and r0."""
    return [(math.sin(turn + i * math.pi / n) * (r0 if i % 2 == 0 else r1), math.cos(turn + i * math.pi / n) * (r0 if i % 2 == 0 else r1)) for i in range(2 * n)]


def tree_icon():
    """The skill tree: a trunk that branches, with something ripe at every end."""
    m = Model()
    w = wood('#a9703c')
    m.tube([(0, 0, -15), (0.6, 0, -8), (-0.3, 0, -2)], [3.4, 2.7, 2.4], w, 'w')
    m.tube([(-0.3, 0, -3), (0.2, 0, 4), (0, 0, 10)], [2.4, 1.9, 1.7], w, 'w')
    m.tube([(0, 0, -6), (-5.4, 0, -2.6), (-10.6, 0, 3.4)], [2.2, 1.9, 1.6], w, 'w')
    m.tube([(0, 0, -6), (5.4, 0, -2.6), (10.6, 0, 3.4)], [2.2, 1.9, 1.6], w, 'w')
    m.ball((0, 0.5, -15.6), (9.4, 5.4, 2.8), mat('#6fd05a', rough=0.6, ao=0.3), 'grass')
    for (x, z, r), c in zip(((-11.2, 5.4, 5.2), (0, 12.0, 6.6), (11.2, 5.4, 5.2)), ('#4aa8ff', '#ffc73a', '#ff5a5f')):
        m.ball((x, -1.2, z), r, mat(c, **GLOSS), 'b%s' % c)
        m.ball((x - r * 0.36, -1.2 - r * 0.8, z + r * 0.42), (r * 0.22, r * 0.12, r * 0.16), mat('#ffffff', emit=0.8, ao=0), '~hl%s' % c, R('Y', 35), 3)
    return m


def circle_icon():
    """The healing circle on the ground, with a cross in it."""
    m = Model()
    g, d = mat('#4fe08a', rough=0.25, spec=0.7, emit=0.35, ao=0.2), mat('#1fae62', rough=0.4, emit=0.15, ao=0.2)
    m.add(torus_mesh(15.0, 1.9, 56, 12), g, T(0, 0, 0), 'ring')
    m.add(torus_mesh(10.6, 0.9, 48, 10), d, T(0, 0, 0), '~in')
    m.push(T(0, 0, 8.4))
    w = mat('#f7fff9', rough=0.3, spec=0.5, ao=0.25)
    m.box((0, 0, 0), (14.0, 4.6, 4.8), w, 1.1, None, 'x')
    m.box((0, 0, 0), (4.8, 4.6, 14.0), w, 1.1, None, 'x')
    m.pop()
    return m


def wings_icon():
    """A heart with wings, and a halo."""
    m = Model()
    f, d = mat('#ffffff', rough=0.5, spec=0.35, ao=0.4, ao_dist=4), mat('#dbe8f8', rough=0.5, ao=0.35)
    for s in (-1, 1):
        for i, (a, L, r) in enumerate(((40, 11.4, 4.3), (16, 10.8, 4.1), (-10, 9.2, 3.8), (-38, 7.2, 3.4))):  # the long feathers, from top to bottom
            q = math.radians(a)
            p = Vector((s * 6.4, 2.4 - i * 0.9, 1.6 - i * 1.2)) + Vector((s * math.cos(q), 0, math.sin(q))) * L
            m.ball(p, (L, 2.2, r), f if i % 2 == 0 else d, 'w%d%d' % (s, i), R('Y', -s * a))
        m.ball((s * 9.6, -1.0, 3.4), (5.6, 2.8, 5.0), f, 'r%d' % s, R('Y', -s * 30))
    m.merge(heart(), T(0, -3.4, -1.6) @ S(0.68))
    m.add(torus_mesh(6.0, 1.3, 40, 12), mat('#ffd34a', rough=0.2, spec=0.8, emit=0.3, ao=0.1), T(0, 0, 15.6) @ R('X', 24), 'halo')
    return m


def blood_icon():
    """A drop that gives health back."""
    m = Model()
    prof = smooth_profile([(0, -13.4), (5.4, -12.4), (9.6, -8.4), (10.6, -3.4), (8.6, 2.6), (4.8, 9.0), (1.5, 15.0), (0, 17.2)], 5)
    m.add(lathe_mesh(prof, 40), mat('#f03a48', rough=0.18, spec=0.85, coat=0.6, ao=0.25, subsurface=0.1), S(1, 0.8, 1), 'd')
    w = mat('#ffffff', rough=0.35, spec=0.4, emit=0.1, ao=0.1)
    m.box((0, -8.8, -4.0), (9.2, 1.8, 3.2), w, 0.6, None, 'x')
    m.box((0, -8.8, -4.0), (3.2, 1.8, 9.2), w, 0.6, None, 'x')
    m.ball((-4.6, -6.0, 3.4), (1.5, 0.9, 3.0), mat('#ffffff', emit=0.8, ao=0), '~hl', R('Y', 24), 3)
    return m


def boot_icon():
    """A boot in a hurry."""
    m = Model()
    c, d, s = leather('#c9793a'), leather('#8d4f26'), rubber('#3a3142')
    parts = [(soft_mesh(0.7, 0.7), T(-4.2, 0, 4.4) @ S(6.0, 5.2, 10.2)), (soft_mesh(0.75, 0.7), T(2.0, 0, -6.4) @ S(11.4, 5.4, 5.4)), (sphere_mesh(4), T(8.4, 0, -6.6) @ S(6.4, 5.6, 5.4))]
    m.add(fused_mesh('ui_boot', parts, 0.6, 6), c, None, 'b')
    m.box((2.2, 0, -12.2), (26.6, 11.6, 3.4), s, 1.3, None, 'sole')
    m.box((-7.6, 0, -13.8), (7.6, 11.2, 3.2), s, 0.8, None, 'sole')
    m.cyl((-4.2, 0, 11.4), (-4.2, 0, 15.4), 6.9, 6.9, d, 1.0, 'cuff')
    for z, x in ((3.4, 1.4), (-0.4, 3.0), (-4.0, 6.0)):
        m.box((x, -5.0, z), (5.8, 1.4, 1.3), mat('#ffe9b0', rough=0.5, ao=0.1), 0.4, R('Y', 28), '~l%d' % z)
    for z, x0, x1 in ((6.6, -21.0, -14.4), (0.0, -23.6, -13.6), (-6.6, -21.0, -14.4)):
        m.limb((x0, 0, z), (x1, 0, z), 1.2, 1.5, mat('#ffffff', rough=0.4, ao=0.1), '~m%d' % z)
    return m


def wall_icon():
    """Bricks that hold."""
    m = Model()
    rng = random.Random(5)
    m.box((0, 0.8, 0), (31, 9.0, 24.6), mat('#d9d2c4', rough=0.9, ao=0.5), 0.6, None, 'm')
    for r in range(3):
        z, xs = -8.3 + r * 8.3, ((-10.6, 0, 10.6) if r % 2 == 0 else (-13.2, -5.3, 5.3, 13.2))
        for x in xs:
            w = 9.6 if r % 2 == 0 or abs(x) < 6 else 4.8
            m.box((x, -0.6, z), (w, 10.4, 7.2), mat(mix('#d2603f', '#e58a4e', rng.random()), rough=0.75, ao=0.45, mottle=0.3, wear=0.3), 1.0, None, 'b%d%d' % (r, x))
    return m


def battery_icon():
    m = Model()
    k = mat('#3a465e', rough=0.35, spec=0.6, coat=0.3, ao=0.35)
    m.cyl((0, 0, -15), (0, 0, 10.4), 9.4, 9.4, k, 1.4, 'b')
    m.cyl((0, 0, -9.6), (0, 0, 5.4), 9.75, 9.75, mat('#57d957', rough=0.25, spec=0.6, emit=0.2, ao=0.15), 0.4, 'g')
    m.cyl((0, 0, 9.6), (0, 0, 12.6), 9.5, 8.4, gold('#ffc73a'), 0.9, 'top')
    m.cyl((0, 0, 12.2), (0, 0, 16.2), 3.9, 3.7, steel('#dbe6f4'), 0.7, 'pole')
    m.prism([(2.6, 8.6), (-5.0, -1.4), (-0.6, -1.4), (-2.6, -8.6), (5.0, 1.8), (0.8, 1.8)], 2.4, mat('#fff3a8', rough=0.25, spec=0.6, emit=0.5, ao=0), T(0, -9.0, -2.2) @ R('X', 90), 0.4, 'z')
    return m


def turrets_icon():
    m = Model()
    m.cyl((0, 0, -11.6), (0, 0, -8.6), 15.6, 14.4, steel('#8c9cb6', metal=0.2), 0.9, 'b')
    m.cyl((0, 0, -8.8), (0, 0, 0), 9.6, 8.4, steel('#4c5a74', metal=0.2), 0.8, 'p')
    m.merge(turret_head('machine_gun_turret', 2), T(0, 0, 0.6) @ S(1.12))
    return m


def twins_icon():
    m = Model()
    for s in (-1, 1):
        m.merge(turret_icon(), T(s * 15.4, -s * 3.0, 0))
    return m


def spikes_icon():
    """A shield nobody wants to bite into."""
    m = Model()
    c = steel('#e8f0fa')
    for x, z, dx, dz in ((-12.4, 10, -1, 0.7), (12.4, 10, 1, 0.7), (-13, 1, -1, -0.05), (13, 1, 1, -0.05), (-9.0, -9, -0.9, -0.8), (9.0, -9, 0.9, -0.8), (-5.8, 15.4, -0.35, 1), (5.8, 15.4, 0.35, 1)):
        spike(m, (x, 0, z), Vector((dx, 0, dz)).normalized(), 2.7, 9.6, c, 's%d%d' % (x, z))
    m.merge(shield_icon(), S(0.96))
    return m


def fist_icon():
    """A fist, straight at you."""
    m = Model()
    g, d = leather('#e0913f'), leather('#b96c2a')
    m.soft((0, 1.6, 0.4), (11.6, 8.0, 10.2), g, 0.7, 0.75, line='palm')
    for i, x in enumerate((-8.2, -2.8, 2.7, 8.0)):
        m.soft((x, -5.4, 4.4 - abs(i - 1.5) * 0.5), (3.15, 5.4, 6.4), g, 0.72, 0.8, line='f%d' % i)
    m.limb((-9.4, -7.4, -5.4), (4.4, -10.2, -4.6), 3.4, 3.0, d, 'th')
    m.cyl((0, 2.4, -8.0), (0, 2.4, -16.0), 8.0, 9.2, mat('#e2503f', rough=0.5, ao=0.4), 1.4, 'cuff')
    for a, L in ((-58, 5.0), (-27, 6.4), (27, 6.4), (58, 5.0)):
        q = math.radians(a)
        p = Vector((math.sin(q) * 16.4, 0, 2.0 + math.cos(q) * 14.0))
        m.limb(p, p + Vector((math.sin(q), 0, math.cos(q))) * L, 1.2, 1.5, mat('#fff3b0', emit=0.25, ao=0), '~r%d' % a)
    return m


def shock_icon():
    """A wave that runs out from the middle, over the ground."""
    m = Model()
    for r, w, c, e in ((17.4, 1.7, '#8fe2ff', 0.25), (11.6, 1.9, '#3f9df5', 0.15)):
        m.add(torus_mesh(r, w, 60, 12), mat(c, rough=0.3, spec=0.6, emit=e, ao=0.2), S(1, 1, 1.5), 'r%d' % r)
    m.push(T(0, 0, 8.6))
    m.prism(star_shape(8, 12.4, 6.0), 4.4, mat('#ff9a2e', **GLOSS), T(0, 2.2, 0) @ R('X', 90), 1.0, 'a')
    m.prism(star_shape(8, 7.8, 3.9, 0.2), 1.8, glow('#fff0a0', 1.3), T(0, -1.8, 0) @ R('X', 90), 0.4, 'b')
    m.pop()
    return m


def boom_icon():
    m = Model()
    m.prism(star_shape(11, 17.6, 11.0), 6, mat('#ff5a2e', **GLOSS), T(0, 3, 0) @ R('X', 90), 1.4, 'a')
    m.prism(star_shape(10, 13.0, 8.2, 0.25), 2.6, mat('#ffb12e', rough=0.3, spec=0.5, emit=0.25, ao=0.15), T(0, -2.4, 0) @ R('X', 90), 0.7, 'b')
    m.prism(star_shape(8, 7.6, 4.8, 0.1), 2.0, glow('#fff6c0', 1.5), T(0, -4.2, 0) @ R('X', 90), 0.5, 'c')
    return m


def flame_icon():
    """A plain warm flame, with a spark on each side."""
    m = Model()
    warm = mat('#ff9a1f', rough=0.35, spec=0.5, emit=0.4, ao=0.2)
    flame_tube(m, 0, 34, 12.6, 0.16, warm, 'f', -15)
    flame_tube(m, -8.2, 22, 8.0, 0.14, glow('#ffd23c', 1.25), '~mid', -13.6)
    flame_tube(m, -13.0, 12.5, 4.4, 0.10, glow('#fffbe0', 1.8), '~core', -11.8)
    for x, z, k in ((-13.4, 6.6, 2.7), (14.6, 9.6, 2.3), (-10.4, 14.4, 1.7)):
        m.ball((x, 0, z), k, warm, 'sp%d' % z, n=3)
    return m


def cluster_icon():
    """Three little bombs on their way out."""
    m = Model()
    m.prism(star_shape(9, 8.4, 4.6), 3.0, mat('#ff8a2e', rough=0.3, spec=0.5, emit=0.3, ao=0.15), T(0, 4.6, -0.6) @ R('X', 90), 0.7, 'x')
    m.prism(star_shape(8, 5.0, 2.8, 0.2), 1.4, glow('#fff0a0', 1.4), T(0, 1.4, -0.6) @ R('X', 90), 0.3, 'y')
    b = mat('#3f4860', rough=0.25, spec=0.8, coat=0.5, ao=0.35)
    for a in (0, 122, -122):
        q = math.radians(a)
        d = Vector((math.sin(q), 0, math.cos(q)))
        p = d * 13.4 + Vector((0, -1.4, 0))
        m.ball(p, 6.6, b, 'b%d' % a)
        m.ball(p + Vector((-2.4, -5.4, 2.9)), (1.5, 0.8, 1.1), mat('#ffffff', emit=0.7, ao=0), '~hl%d' % a, R('Y', 35), 3)
        m.cyl(p + d * 5.4, p + d * 9.0, 2.3, 2.2, steel('#8b99b0'), 0.4, 'n%d' % a)
        m.ball(p + d * 10.6, 2.0, glow('#ffc04a', 2), '~g%d' % a, n=3)
    return m


def dancer_icon():
    """A survivor in the middle of a dance."""
    import emotes
    m, p = Model(), emotes.MOVES['disco'][0](0.0)
    p['roll'] -= 4
    o = people.WARD = WARDS[1]
    try:
        m.merge(emotes.layer(p, 'b'))
        d = emotes.frames_of(p)[2] @ emotes.NECK - emotes.NECK
        at = T(d) @ T(emotes.NECK) @ R('Y', p['tilt'] * 0.55 + p['roll']) @ R('Z', p['twist'] * 0.6) @ T(-emotes.NECK)
        m.merge(people.head(mood='happy'), at)
        hair = people.hair_layer('spiky', False)
        hair.parts = [q for q in hair.parts if not (q[1] and q[1].name.startswith('holdout'))]
        m.merge(hair, at)
    finally:
        people.WARD = None
    return m


def trade_icon():
    """One arrow there, one back."""
    m = Model()
    arrow = lambda s, z: [(s * -14.0, z - 3.2), (s * 2.0, z - 3.2), (s * 2.0, z - 7.6), (s * 14.6, z), (s * 2.0, z + 7.6), (s * 2.0, z + 3.2), (s * -14.0, z + 3.2)]
    flat(m, arrow(1, 8.0), 6, mat('#6fdc48', **GLOSS), 1.4, 'a')
    flat(m, arrow(-1, -8.0), 6, mat('#ffb52e', **GLOSS), 1.4, 'b')
    return m


def nametag_icon():
    """A sign with a letter on it."""
    m = Model()
    rim, card = [], []
    for x, z, a0 in ((12.5, 7.5, 0), (-12.5, 7.5, 90), (-12.5, -7.5, 180), (12.5, -7.5, 270)):
        for i in range(7):
            a = math.radians(a0 + i * 15)
            rim.append((x + 3.6 * math.cos(a), z + 3.6 * math.sin(a)))
            card.append((x + 1.6 * math.cos(a), z + 1.6 * math.sin(a)))
    flat(m, rim, 5, mat('#f4f8ff', **GLOSS), 1.1, 'rim')
    flat(m, card, 2.4, mat('#3f6fd8', rough=0.4, spec=0.4, ao=0.3), 0.5, 'card', -2.4)
    g = mat('#ffd34a', emit=0.1, **GLOSS)
    for a, b in (((-11.0, -5.6), (-6.6, 6.2)), ((-6.6, 6.2), (-2.2, -5.6)), ((-9.2, -2.0), (-4.0, -2.0))):
        m.limb((a[0], -4.4, a[1]), (b[0], -4.4, b[1]), 1.55, 1.55, g, 'letter')
    for z, x1 in ((3.0, 11.4), (-3.4, 8.2)):
        m.limb((2.4, -4.4, z), (x1, -4.4, z), 1.5, 1.5, mat('#bfe0ff', rough=0.4, ao=0.2), '~l%d' % z)
    return m


def news_icon():
    """What's new: a megaphone with something to say."""
    m = Model()
    a, b = Vector((-11.5, 2.4, -3.4)), Vector((6.4, -3.6, 5.0))  # from the mouthpiece to the opening
    d = (b - a).normalized()
    red, white, yel = mat('#f0483e', **GLOSS), mat('#fdf6ea', **GLOSS), mat('#ffc93c', **GLOSS)
    bell = [(0, 0), (3.9, 0), (4.6, 3.0), (5.7, 8.0), (7.7, 13.0), (10.8, 17.4), (11.6, 18.4), (10.2, 18.6), (6.6, 13.6), (0, 11.0)]
    m.add(lathe_mesh(bell, 44, 3), red, aim_matrix(a + d * 2.4, b), 'bell')
    m.add(torus_mesh(11.3, 1.55, 48, 14), white, aim_matrix(a + d * 20.6, b + d * 9), 'rim')
    m.ball(a + d * 14.2, 3.5, yel, 'in', n=4)
    m.cyl(a - d * 3.4, a + d * 3.6, 5.4, 5.2, white, 1.2, 'back')
    m.cyl(a - d * 5.6, a - d * 2.8, 3.2, 3.8, yel, 0.8, 'mouth')
    grip = a + d * 3.0
    m.limb(grip + Vector((0, 0, -3.4)), grip + Vector((1.8, 0, -11.4)), 2.6, 2.9, rubber('#33435f'), 'grip')
    side = d.cross(Vector((0, 1, 0))).normalized()  # up, as seen by the viewer
    if side.z < 0:
        side = -side
    for i, (t, r0, r1) in enumerate(((0.0, 25.4, 31.0), (0.62, 24.0, 29.6), (-0.62, 24.0, 29.6))):  # what it says
        q = (d * math.cos(t) + side * math.sin(t)).normalized()
        o = a + d * 5.0
        m.limb(o + q * r0, o + q * r1, 1.7, 1.9, yel, 'ray%d' % i)
    return m


def heli_icon():
    """The rescue helicopter, as a toy: few, big shapes that can still be told apart when they are tiny."""
    m = Model()
    red, white, yel = mat('#f2512d', **GLOSS), mat('#fdf6ea', **GLOSS), mat('#ffc93c', **GLOSS)
    glass, dk, st = mat('#63bdf0', rough=0.1, spec=0.9, coat=0.8, ao=0.1, emit=0.12), mat('#3a4256', rough=0.55, ao=0.4), mat('#c9d5e4', rough=0.4, ao=0.4)
    V = lambda x, y, z: Vector((x, y, z))
    m.limb(V(-6, 0, 1.6), V(-25, 0, 4.6), 5.2, 2.7, red, 'boom')
    m.box(V(-26.4, 0, 9.0), (6.4, 2.6, 12.4), white, 1.2, R('Y', -16), 'fin')
    m.soft(V(2, 0, 0), (15.4, 10.4, 10.6), red, 0.8, 0.85, line='hull')
    m.soft(V(-1.4, 0, 5.2), (11.6, 9.4, 7.6), white, 0.8, 0.85, line='top')
    m.soft(V(9.6, 0, 1.8), (10.4, 9.8, 8.8), glass, 0.9, 0.9, line='wind')
    m.box(V(-5.4, -9.6, -0.6), (8.4, 2.4, 10.4), dk, 1.4, None, 'way')
    for sy in (-1, 1):
        m.tube([V(-13, sy * 8.4, -16.4), V(12, sy * 8.4, -16.4), V(18, sy * 8.4, -14.8), V(21, sy * 8.4, -11.6)], [1.9, 1.9, 1.9, 1.7], st, 'skid%d' % sy)
        for x in (-6, 8):
            m.tube([V(x, sy * 8.0, -16), V(x, sy * 6.6, -8)], [1.7, 1.7], dk, 'strut%d%d' % (sy, x))
    m.cyl(V(1, 0, 10), V(1, 0, 17), 2.4, 2.2, st, 0.6, 'mast')
    m.box(V(1, 0, 17.6), (47, 5.4, 3.4), dk, 1.4, R('Z', 9), 'blade')
    for sx in (-1, 1):
        m.box(V(1 + sx * 21.6, sx * 3.4, 17.6), (6.6, 5.9, 3.9), yel, 1.2, R('Z', 9), 'tip%d' % sx)
    m.ball(V(1, 0, 19.0), (3.8, 3.8, 2.6), st, 'hub', n=3)
    for a in (35, 125):
        m.box(V(-25.6, -2.8, 6.4), (11.4, 1.5, 2.4), yel, 0.6, R('Y', a), 'tr%d' % a)
    return m


SKILLS = {
    'dance': (dancer_icon, (20, 0, 0)), 'trade': (trade_icon, (6, 0, 10)), 'nametag': (nametag_icon, (8, -8, 12)), 'news': (news_icon, (6, 0, 0)),
    'tree': (tree_icon, (6, 0, 8)), 'circle': (circle_icon, (38, 0, 0)), 'wings': (wings_icon, (4, 0, 0)), 'blood': (blood_icon, (4, 0, 0)), 'boot': (boot_icon, (14, 0, 12)),
    'wall': (wall_icon, (20, 0, 22)), 'battery': (battery_icon, (16, -12, 0)), 'tower': (turrets_icon, (26, 0, 40)), 'twins': (twins_icon, (24, 0, 24)), 'spikes': (spikes_icon, (4, 0, 0)),
    'fist': (fist_icon, (4, 0, 8)), 'shock': (shock_icon, (34, 0, 0)), 'boom': (boom_icon, (4, 0, 6)), 'cluster': (cluster_icon, (4, 0, 0)), 'flame': (flame_icon, (4, 0, 0)),
    'heli': (heli_icon, (17, -5, 22)),
}


def creature(fn, *a):
    return fn(*a), pose(26, 0, 14)


CHARS = {'zombie': ('walker', 0), 'runner': ('runner', 0), 'brute': ('brute', 0), 'exploder': ('exploder', 0), 'crawler': ('crawler', 0), 'shielder': ('shielder', 0),
         'splitter': ('splitter', 0), 'spitter': ('spitter', 0), 'screamer': ('screamer', 0), 'leaper': ('leaper', 0), 'freezer': ('freezer', 0), 'digger': ('digger', 0), 'toxic': ('toxic', 0),
         'drowned': ('drowned', 0), 'cinder': ('cinder', 0)}


WARDS = [
    dict(shirt='#2ec4b6', skin='#ffd7a8', hair='#7a5232', pants='#4a5d92', boots='#8a5530'),
    dict(shirt='#ff5a5f', skin='#c98f5f', hair='#3a3a46', pants='#3f4a5e', boots='#5a3a24'),
    dict(shirt='#ffc233', skin='#ffe2c2', hair='#c0582f', pants='#5a4a7a', boots='#6b4226'),
    dict(shirt='#7bd957', skin='#a8714a', hair='#e0b04a', pants='#4a5d92', boots='#8a5530'),
]


def survivor(look=0, weapon='assault_rifle', hairdo='spiky', hat=None, frame=0, run=None, armor=False, mood='brave', kick=0.0):
    """A whole survivor in real colours."""
    m = Model()
    o = people.WARD = WARDS[look % 4]
    try:
        m.merge(people.legs('run' if run is not None else 'idle', run or 0, o['pants'], o['boots']))
        m.merge(people.upper(weapon, frame, armor, kick))
        m.merge(people.head(mood=mood))
        for layer in [people.hair_layer(hairdo, hat in people.FULL)] + ([people.hat_layer(hat)] if hat else []):
            layer.parts = [q for q in layer.parts if not (q[1] and q[1].name.startswith('holdout'))]
            m.merge(layer)
    finally:
        people.WARD = None
    return m


def bot_icon():
    m = Model()
    c, d = mat('#4fb6f2', rough=0.35, spec=0.5, coat=0.4, ao=0.45, wear=0.4), rubber('#22304a')
    m.soft((0, 0, 15), (13, 10.5, 10.5), c, 0.55, 0.6, line='head')
    m.soft(V(0, 7.4, 15), (10.2, 4.4, 7.2), d, 0.5, 0.55, line='face')
    for sx in (-1, 1):
        m.ball(V(sx * 4.6, 11.4, 16.4), (2.3, 1.0, 2.7), glow('#7dffea', 1.6), '~eye%d' % sx, n=3)
        m.cyl(V(sx * 12.0, 0, 15), V(sx * 16.0, 0, 15), 4.4, 3.8, mat('#ffc93c', rough=0.35, spec=0.5, coat=0.3, ao=0.3), 0.9, 'ear%d' % sx)
    m.tube([V(-3.2, 11.6, 11.4), V(0, 11.9, 10.5), V(3.2, 11.6, 11.4)], [0.6] * 3, glow('#7dffea', 1.4), '~smile')
    m.tube([V(0, 0, 25), V(0, 0, 31)], [1.1, 0.9], d, 'ant')
    m.ball(V(0, 0, 32.6), 2.6, glow('#ff6a4d', 0.9), 'tip', n=3)
    m.cyl(V(0, 0, 1.6), V(0, 0, 6), 5.0, 4.4, d, 0.6, 'neck')
    m.soft((0, 0, -1.0), (14.5, 9.0, 4.6), c, 0.6, 0.7, line='chest')
    return m


def gift_icon():
    m = Model()
    r, w = mat('#e5404b', rough=0.4, spec=0.4, coat=0.2, ao=0.5), mat('#ffd34a', rough=0.35, spec=0.5, coat=0.3, ao=0.35)
    m.box((0, 0, 8), (24, 24, 16), r, 1.0, None, 'box')
    m.box((0, 0, 18.4), (27, 27, 6), r, 1.2, None, 'lid')
    m.box((0, 0, 8), (5.4, 24.8, 16.4), w, 0.4, None, 'rib')
    m.box((0, 0, 8), (24.8, 5.4, 16.4), w, 0.4, None, 'rib')
    m.box((0, 0, 18.5), (5.8, 27.8, 6.4), w, 0.4, None, 'rib2')
    m.box((0, 0, 18.5), (27.8, 5.8, 6.4), w, 0.4, None, 'rib2')
    for sx in (-1, 1):
        m.tube([(0, 0, 21.8), (sx * 6.4, -1.6, 30.0), (sx * 12.6, -1.0, 28.6), (sx * 11.0, 0.6, 22.8), (0, 0, 22.0)], [1.7, 2.6, 2.7, 2.4, 1.6], w, 'bow%d' % sx)
    m.ball((0, -0.6, 22.8), (3.4, 3.2, 2.8), w, 'knot', n=3)
    return m


def tower_icon():
    """The ruined city: three blocks with a few lit windows."""
    m = Model()
    rng = random.Random(4)
    for x, y, w, d, h, c in ((-9, 4, 14, 13, 27, '#8b93a6'), (7, 6, 14, 12, 38, '#a7866f'), (2, -6, 15, 11, 17, '#6f7d92')):
        m.push(T(x, y, 0))
        m.box((0, 0, h / 2), (w, d, h), mat(c, rough=0.8, ao=0.6, mottle=0.35, mottle_scale=0.2, wear=0.4), 0.7, None, 'b%d' % h)
        m.box((0, 0, h + 0.6), (w + 1.6, d + 1.6, 2.2), mat(dark(c, 0.18), rough=0.8, ao=0.4), 0.5, None, 'p%d' % h)
        for i in range(3):
            for k in range(int((h - 5) // 6)):
                m.box((-w / 2 + w * (i + 0.5) / 3, -d / 2 - 0.1, 5.4 + k * 6.0), (2.6, 0.7, 3.6), glow('#ffd45e', 1.3) if rng.random() < 0.42 else mat('#27324a', rough=0.3, spec=0.6, ao=0), 0.2, None, '~w%d%d%d' % (h, i, k))
        m.pop()
    m.cyl((9, 6, 38), (9, 6, 48), 0.7, 0.5, steel('#59657a'), 0.1, 'mast')
    m.ball((9, 6, 48.6), 1.3, glow('#ff5a4a', 2), '~ml', n=3)
    return m


def volcano_icon():
    """The Burning Lands: a mountain that is not asleep."""
    m = Model()
    rk, lv = mat('#5a4c58', rough=0.8, ao=0.6, mottle=0.5, mottle_scale=0.12, wear=0.3, bump=0.5, bump_scale=0.25), glow('#f0541c', 1.05)

    def build():
        p = [(lathe_mesh([(0, 0), (22, 0), (18.4, 5), (13.4, 13), (9.4, 22), (7.6, 27), (6.0, 27.6), (4.8, 25), (0, 24)], 40, 2), Matrix.Identity(4))]
        for i in range(7):
            a = TAU * i / 7 + 0.2
            d = Vector((math.cos(a), math.sin(a), 0))
            p.append((tube_mesh([d * 8 + Vector((0, 0, 20)), d * 13.6 + Vector((0, 0, 11)), d * 21 + Vector((0, 0, 1.6))], [1.6, 3.0, 3.6], 10), Matrix.Identity(4)))
        return p
    m.add(bodies.fused('volcano', build, 0.7, 4), rk, None, 'mount')
    m.cyl((0, 0, 23), (0, 0, 26.2), 5.8, 5.8, lv, 0.3, 'pool')
    for i, (a, L) in enumerate(((-1.9, 1.0), (-1.05, 0.72), (-2.75, 0.56))):  # streams of lava
        d = Vector((math.cos(a), math.sin(a), 0))
        path = [d * 5.6 + Vector((0, 0, 27.4)), d * 8.8 + Vector((0, 0, 24.4)), d * (8.8 + 5.4 * L) + Vector((d.y * 1.4, 0, 24.4 - 11.4 * L)), d * (8.8 + 12.6 * L) + Vector((-d.y * 0.6, 0, 24.4 - 21 * L))]
        m.tube(path, [1.9, 2.1, 2.0, 2.7], lv, 'ls%d' % i)
        m.tube([q + d * 1.3 + Vector((0, 0, 0.9)) for q in path], [0.8, 0.9, 0.8, 1.2], glow('#ffb43a', 1.0), '~lh%d' % i)
    for i, (x, z, r) in enumerate(((-2.4, 31, 4.4), (3.0, 34.4, 5.0), (-1.8, 38.6, 4.2))):  # smoke
        m.ball((x, 0.6, z), (r, r * 0.9, r * 0.86), mat(['#8b7f8a', '#a3979f', '#b9adb3'][i], rough=1, ao=0.35), 'sm%d' % (i // 2), n=4)
    for i, (x, z) in enumerate(((-9.6, 32), (10.4, 30.4), (7.6, 38.8))):
        m.ball((x, -2, z), 1.35, glow('#ffb02e', 1.6), '~sp%d' % i, n=2)
    return m


def fire_icon():
    m = Model()
    natives.fire(m, (0, 0, 0), 3.4, 0.1)
    return m


def landmark(name, *parts):
    """Something typical of a map, in its own colours."""
    m = Model()
    with themes.wearing(name) if name in themes.LOOK else contextlib.nullcontext():  # (the forest is how things are made anyway)
        for fn, a, M in parts:
            m.merge(fn(*a), M)
    return m


def pet_icon(fn, colours, *a):
    people.WARD = colours
    try:
        return fn(*a)
    finally:
        people.WARD = None


def cap_icon(name):
    """A hat on its own."""
    m = people.hat_layer(name)
    m.parts = [q for q in m.parts if not q[1].name.startswith('holdout')]
    return m


def icons():
    """name -> fn() -> (model, pose)"""
    I = {}
    for w in weapons.WEAPONS:
        if w == 'grenade':
            I[w] = lambda: (rounds_one(), pose(14, 12, 20))
        elif w in ('bat', 'crowbar', 'machete'):
            I[w] = lambda w=w: gun(w, 45)
        elif w in ('axe', 'pickaxe'):
            I[w] = lambda w=w: gun(w, 50)
        elif w == 'crossbow':
            I[w] = lambda w=w: (gun(w)[0], pose(44, 26, 90))
        else:
            I[w] = lambda w=w: gun(w, {'sniper_rifle': 34, 'rocket_launcher': 32, 'pistol': 20}.get(w, 28))
    for k in ('pistol', 'shell', 'rifle', 'sniper', 'bolt', 'grenade', 'fuel', 'rocket'):
        I['ammo_' + k] = lambda k=k: (rounds(k), pose(18 if k not in ('bolt', 'rocket') else 0, 0, -16 if k not in ('bolt', 'rocket') else 0))
    I['ammo'] = lambda: (rounds('rifle'), pose(18, 0, -16))
    I.update({
        'wood': lambda: (logs(), pose(24, 0, 38)), 'stone': lambda: (W.rock(1), pose(34, 0, 0)), 'iron': lambda: (ingots(), pose(30, 0, 34)), 'gold': lambda: (coins(), pose(36, 0, 0)),
        'coin': lambda: (coins(one=True), pose(4, 8, -20)), 'heart': lambda: (heart(), pose(6, 0, 0)), 'shield': lambda: (shield_icon(), pose(4, 0, 0)), 'bag': lambda: (backpack(), pose(18, 0, 24)),
        'trophy': lambda: (trophy(), pose(14, 0, 0)), 'hammer': lambda: (hammer_icon(), pose(16, -38, 18)), 'wrench': lambda: (wrench_icon(), pose(6, -40, 0)), 'bomb': lambda: (bomb_icon(), pose(4, 0, 0)),
        'mini_turret': lambda: (turret_icon(), pose(24, 0, 42)), 'rage': lambda: (rage_icon(), pose(4, 0, 0)), 'crown': lambda: (crown_icon(), pose(20, 0, 0)), 'skull': lambda: (skull_icon(), pose(4, 0, 12)), 'star': lambda: (star_icon(), pose(4, 0, 0)), 'antidote': lambda: (syringe(), pose(6, 45, 0)),
        'medkit': lambda: (medkit(), pose(20, 0, 24)), 'armor': lambda: (vest_icon(), pose(12, 0, 0)), 'swords': lambda: (swords_icon(), pose(2, 0, 0)), 'lock': lambda: (lock_icon(), pose(10, 0, 16)),
        'claws': lambda: (claws_icon(), pose(4, 0, 0)), 'crate': lambda: (W.crate(0, 0), pose(34, 0, 24)), 'c4': lambda: (c4(), pose(44, 0, 26)),
        'car': lambda: (both(vehicles.car, 25), pose(34, 0, 0)), 'motorcycle': lambda: (both(vehicles.motorcycle, 12), pose(24, 0, 0)), 'survivor': lambda: (survivor(), pose(24, 0, 18)),
    })
    for n, (t, l) in CHARS.items():
        I[n] = lambda t=t, l=l: creature(zombies.TYPES[t][0], l, 'walk', 0.08)
    I['raider'] = lambda: creature(raiders.raider, 0, 'walk', 0.08)
    I.update({
        'bot': lambda: (bot_icon(), pose(10, 0, 16)), 'gift': lambda: (gift_icon(), pose(28, 0, 28)), 'cadet': lambda: (cap_icon('cadet'), pose(30, 0, 22)),
        'forest': lambda: (landmark('forest', (W.trunk, ('pine',), None), (W.canopy, ('pine0',), None)), pose(22, 0, 0)),
        'snow': lambda: (landmark('snow', (themes.snow_trunk, ('pine',), None), (themes.snow_canopy, ('pine0',), None)), pose(22, 0, 0)),
        'desert': lambda: (landmark('desert', (themes.desert_trunk, ('cactus',), None), (themes.desert_canopy, ('cactus0',), None)), pose(22, 0, 0)),
        'city': lambda: (tower_icon(), pose(20, 0, 24)),
        'swamp': lambda: (landmark('swamp', (wilds.swamp_trunk, ('shroom',), None), (wilds.swamp_canopy, ('shroom0',), None)), pose(16, 0, 0)),
        'volcano': lambda: (volcano_icon(), pose(16, 0, 0)), 'fire': lambda: (fire_icon(), pose(4, 0, 0)),
        'dog': lambda: (pet_icon(pets.dog, dict(shirt='#e5404b', skin='#fff1dc', hair='#d08a45'), 'sit', 0.2), pose(22, 0, 24)),
        'drone': lambda: (pet_icon(pets.drone, dict(shirt='#ffb52e', skin='#8fa3bd', hair='#e9f0f8'), 1), pose(34, 0, 20)),
    })
    for i in range(7):
        I['boss%d' % i] = lambda i=i: creature(bosses.boss, i, 'walk', 0.08)
    I['boss'] = I['boss1']
    I.update({
        'user': lambda: (user_icon(), pose(14, 0, 12)), 'users': lambda: (users_icon(), pose(16, 0, 0)), 'shirt': lambda: (shirt_icon(), pose(8, 0, 10)), 'gear': lambda: (gear_icon(), pose(8, 0, 14)),
        'chart': lambda: (chart_icon(), pose(22, 0, 18)), 'globe': lambda: (globe_icon(), pose(0, 0, 0)), 'home': lambda: (home_icon(), pose(24, 0, 24)), 'moon': lambda: (moon_icon(), pose(4, -14, 8)),
        'clock': lambda: (clock_icon(), pose(6, 0, 12)), 'chat': lambda: (chat_icon(), pose(6, 0, 12)),
        'crosshair': lambda: (crosshair_icon(), pose(4, 0, 8)), 'reload': lambda: (reload_icon(), pose(6, 0, 8)), 'rotate': lambda: (rotate_icon(), pose(6, 0, 8)), 'hand': lambda: (hand_icon(), pose(6, 6, 10)),
        'dash': lambda: (dash_icon(), pose(6, 0, 10)), 'up': lambda: (up_icon(), pose(6, 0, 12)), 'sound': lambda: (sound_icon(), pose(10, 0, 18)), 'monitor': lambda: (monitor_icon(), pose(10, 0, 14)),
        'gamepad': lambda: (gamepad_icon(), pose(16, 0, 0)), 'phone': lambda: (phone_icon(), pose(8, -8, 16)), 'logout': lambda: (logout_icon(), pose(8, 0, 12)), 'trash': lambda: (trash_icon(), pose(18, 0, 0)),
    })
    for n, (fn, p) in SKILLS.items():
        I[n] = lambda fn=fn, p=p: (fn(), pose(*p))
    return I


def rounds_one():
    m = Model()
    m.push(S(2))
    grenade(m)
    m.pop()
    return m


def both(fn, deg):
    m = Model()
    M = R('Z', yaw_for_screen_angle(math.radians(deg)))
    m.merge(fn(deg, 'back'), M)
    m.merge(fn(deg, 'front'), M)
    return m
