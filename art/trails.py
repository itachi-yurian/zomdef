"""
The little things that fall, float or lie behind somebody who runs (shared/gameConfig/cosmetics.js: TRAILS), and the
notes above somebody who dances. Every one has up to four frames: turns, flickers, or simply different ones.
They are modelled lying flat, their front up, around (0, 0, 0) and some 9 units big; `face` turns them to the camera.
"""
import math

import kit
from bodies import *
from hats import HEART, STAR
from kit import *

BRIGHT = ('#ff5f9e', '#ffd23c', '#46c8ff', '#7be05a')


def face(m, turn=0.0, roll=0.0, tilt=0.0):
    """The way a thing hangs in the air: front to the camera, turned around its own upright axis."""
    return R('X', 90 - kit.ELEV) @ R('Z', roll) @ R('Y', turn) @ R('X', tilt)


def puff(k):
    m, c, s = Model(), mat('#eef1f7', rough=0.9, ao=0.45), (0.62, 0.82, 1.0, 1.08)[k]
    for i, (x, y, r) in enumerate(((0, 0.4, 3.3), (-3.0, -0.8, 2.3), (2.9, -1.0, 2.4), (-1.2, 2.6, 2.1), (1.9, 2.2, 1.9))):
        m.ball((x * s * 1.05, y * s, 0.2 * i), r * s * (1 if i == 0 else 0.98 + 0.05 * math.sin(k * 2 + i)), c, 'puff', n=3)
    return m, face(m, 0, k * 14)


def slime(k):
    m, g, li = Model(), mat('#6fd63c', rough=0.12, spec=0.8, coat=0.7, ao=0.3), mat('#d8ffb0', rough=0.1, spec=0.9, ao=0, emit=0.3)
    def blob():
        out = [(sphere_mesh(3), S(3.4, 2.9, 1.0))]
        for i in range(6):
            a = TAU * i / 6 + k * 0.7
            r = 3.2 + 1.3 * math.sin(i * 2.4 + k * 1.9)
            out.append((sphere_mesh(3), T(math.cos(a) * r, math.sin(a) * r, 0) @ S(1.5 + 0.4 * math.sin(i + k), 1.4, 0.75)))
        return out
    m.add(fused('slime%d' % k, blob, 0.35, 2), g, None, 'slime')
    m.ball((-1.1, 1.0, 0.95), (0.9, 0.55, 0.25), li, '~gl', n=2)
    return m, Matrix.Identity(4)


def paw(k):
    m, c = Model(), mat('#4b3328', rough=0.9, ao=0.1)
    m.soft((0, -1.3, 0), (2.5, 2.0, 0.4), c, 0.9, 0.8, taper=0, line='~pad')
    for i, (x, y) in enumerate(((-3.0, 0.9), (-1.15, 2.6), (1.15, 2.6), (3.0, 0.9))):
        m.ball((x, y, 0), (0.95, 1.25, 0.4), c, '~toe%d' % i, n=3)
    return m, Matrix.Identity(4)


def note(k):
    m, c = Model(), mat(BRIGHT[k], rough=0.22, spec=0.6, coat=0.5, ao=0.2, emit=0.2)
    m.ball((-1.2, -3.0, 0), (2.0, 1.55, 1.3), c, 'note', R('Z', 24), 3)
    m.tube([(0.4, -2.6, 0), (0.4, 4.0, 0)], [0.55, 0.55], c, 'note', 10)
    m.tube([(0.4, 3.9, 0), (2.6, 2.6, 0), (3.2, 0.2, 0)], [0.95, 0.85, 0.3], c, 'note', 10)
    return m, face(m, 0, (-12, 6, 12, -5)[k])


def notes(k):
    m, c = Model(), mat(BRIGHT[(k + 2) % 4], rough=0.22, spec=0.6, coat=0.5, ao=0.2, emit=0.2)
    for x in (-2.6, 2.4):
        m.ball((x - 1.2, -3.0 + (0.7 if x > 0 else 0), 0), (1.7, 1.35, 1.2), c, 'note', R('Z', 24), 3)
        m.tube([(x + 0.2, -2.7 + (0.7 if x > 0 else 0), 0), (x + 0.2, 3.2 + (0.7 if x > 0 else 0), 0)], [0.5, 0.5], c, 'note', 10)
    m.prism([(-2.9, 2.0), (3.1, 2.8), (3.1, 4.5), (-2.9, 3.7)], 1.1, c, T(0, 0, -0.55), 0.3, 'note')
    return m, face(m, 0, (8, -8, 4, -12)[k])


def coin(k):
    m, g, gd = Model(), mat('#ffcb3d', metal=0.35, rough=0.22, spec=0.8, ao=0.25), mat('#d9921c', metal=0.3, rough=0.35, ao=0.2)
    m.add(cyl_mesh(3.9, 3.9, 1.3, 0.4, 36), g, T(0, 0, -0.65), 'coin')
    for s in (1, -1):
        m.add(torus_mesh(3.0, 0.24, 34, 6), gd, T(0, 0, 0.64 * s), '~rim%d' % s)
        m.prism(STAR, 0.3, gd, T(0, -0.1, 0.5 if s > 0 else -0.8) @ S(1.9, 1.9, 1), 0.05, '~st%d' % s)
    return m, face(m, (8, 52, 90, 128)[k])


def spark(k):
    m, s, r = Model(), (1.0, 0.78, 0.56, 0.88)[k], 0.27
    four = [(0, 1), (r, r), (1, 0), (r, -r), (0, -1), (-r, -r), (-1, 0), (-r, r)]
    m.prism(four, 0.9, glow('#ffb52e', 1.0), S(4.9 * s, 4.9 * s, 1), 0.02, 'spark')
    m.prism(four, 0.9, glow('#fff6c4', 1.4), T(0, 0, 0.5) @ S(3.3 * s, 3.3 * s, 1), 0.02, '~core')
    return m, face(m, 0, k * 11)


def ghost(k):
    m, w = Model(), mat('#f5f8ff', rough=0.5, spec=0.3, ao=0.3, emit=0.12)
    w0 = TAU * k / 4
    m.add(fused('ghost%d' % k, lambda: [(sphere_mesh(3), T(0, 1.4, 0) @ S(3.1, 3.0, 2.2)), (soft_mesh(0.8, 0.9), T(0, -0.6, 0) @ S(3.0, 2.4, 1.9))]
                + [(sphere_mesh(2), T(-2.1 + 1.4 * i, -2.9 + 0.7 * math.sin(w0 + i * 1.6), 0) @ S(0.85, 1.4, 1.1)) for i in range(4)], 0.3, 2), w, None, 'ghost')
    for sx in (-1, 1):
        m.ball((sx * 1.15, 1.5, 2.0), (0.55, 0.8, 0.4), ink_mat(), '~e%d' % sx, n=2)
        m.ball((sx * 3.1, -0.4 + 0.5 * math.sin(w0), 0.3), (0.9, 0.75, 0.7), w, 'arm%d' % sx, n=2)
    m.ball((0, -0.1, 2.05), (0.5, 0.65, 0.3), ink_mat(), '~m', n=2)
    return m, face(m, 10 * math.sin(w0), 6 * math.cos(w0))


def crystal(k):
    m, a, b = Model(), mat('#8fe0ff', rough=0.1, spec=0.9, coat=0.7, ao=0.2, emit=0.25), mat('#4fb4f0', rough=0.12, spec=0.8, coat=0.5, ao=0.25, emit=0.2)
    for i, (x, y, h, l) in enumerate((((0, 0, 7.6, 4), (-2.1, 0.5, 4.8, -24), (2.0, 0.3, 5.4, 26)), ((-0.6, 0, 6.4, -12), (1.7, 0.2, 7.0, 16), (-2.6, 0.2, 3.6, -34)), ((0.4, 0, 8.0, 10), (-1.8, 0, 6.0, -14), (2.6, 0.2, 3.8, 36)))[k]):
        m.add(lathe_mesh([(0, -0.4), (1.2, -0.2), (1.45, h * 0.6), (0, h)], 6), a if i % 2 == 0 else b, T(x, -y, 0) @ R('Y', l) @ R('Z', 20 * i), 'c%d' % i)
    return m, T(0, 0, -2.6)


def bolt(k):
    m = Model()
    pts = [(0.9, 5.0), (-2.9, -0.6), (-0.5, -0.4), (-1.5, -5.0), (2.9, 1.2), (0.5, 1.1), (2.7, 5.0)]
    m.prism(pts, 1.2, glow('#ffdf2e' if k == 0 else '#fff3a0', 0.9 + 0.3 * k), T(0, 0, -0.6) @ S(1 - 0.08 * k), 0.2, 'bolt')
    return m, face(m, 0, 8 - 18 * k)


def skull(k):
    m, b = Model(), bone_mat('#fbf6e8')
    m.add(fused('tskull', lambda: [(sphere_mesh(3), T(0, 1.0, 0) @ S(3.5, 3.1, 2.8)), (soft_mesh(0.7, 0.8), T(0, -2.2, 0.5) @ S(2.0, 1.5, 1.7))], 0.35, 2), b, None, 'skull')
    for sx in (-1, 1):
        m.ball((sx * 1.4, 0.5, 2.3), (0.95, 1.05, 0.7), ink_mat(), '~e%d' % sx, n=2)
        m.box((sx * 0.62, -2.9, 2.1), (0.22, 1.2, 0.3), ink_mat(), 0.02, None, '~t%d' % sx)
    m.ball((0, -0.9, 2.75), (0.38, 0.5, 0.3), ink_mat(), '~n', n=2)
    return m, face(m, (-32, 0, 32, 0)[k], (-10, 4, 10, -4)[k])


def flame(k):
    m, w = Model(), (0.0, 0.7, -0.2, -0.7)[k]
    h = (5.4, 4.6, 5.8, 4.9)[k]
    m.tube([(0, -3.6, 0), (0.3 * w, -1.2, 0), (0.9 * w, 1.6, 0), (2.0 * w, h, 0)], [2.0, 3.2, 1.9, 0.15], glow('#ff6420', 1.1), 'fl', 18)
    m.tube([(0, -3.4, 1.7), (0.3 * w, -1.6, 2.4), (0.7 * w, 0.8, 1.6)], [1.3, 1.9, 0.2], glow('#ffd040', 1.6), '~in', 14)
    return m, face(m)


def flake(k):
    m, c = Model(), mat('#ffffff', rough=0.3, spec=0.5, ao=0.1, emit=0.35, emit_color='#bfe6ff')
    for i in range(6):
        q = R('Z', 60 * i)
        m.tube([q @ Vector((0, 0, 0)), q @ Vector((0, 4.3, 0))], [1.0, 0.8], c, 'flake', 8)
        for sx in (-1, 1):
            m.ball(q @ Vector((sx * 1.15, 3.5, 0)), 0.8, c, 'flake', n=2)
    return m, face(m, (6, 40, 68, -36)[k], k * 15)


def heart(k):
    m = Model()
    m.prism([(x * 0.86, y * 0.86) for x, y in HEART], 2.0, mat('#ff3b62', rough=0.2, spec=0.7, coat=0.7, ao=0.2, emit=0.1), T(0, 0, -1.0), 0.8, 'heart')
    m.ball((-2.1, 2.1, 1.35), (0.85, 0.55, 0.3), mat('#ffd6df', ao=0, emit=0.3), '~gl', R('Z', 34), 2)
    return m, face(m, (-24, 0, 24, 0)[k], (-10, 0, 10, 0)[k])


def clover(k):
    m, g = Model(), mat('#4fc24a', rough=0.4, spec=0.4, ao=0.35)
    for i in range(4):
        m.prism(HEART, 1.0, g, R('Z', 90 * i + 45) @ T(0, 2.4, -0.5) @ S(0.44, 0.44, 1), 0.3, 'leaf%d' % (i % 2))
    m.tube([(0, 0, 0), (0.6, -2.6, -0.2), (1.9, -4.6, -0.2)], [0.5, 0.45, 0.4], mat('#2f8f38', ao=0.2), 'stem', 8)
    return m, face(m, (8, 44, 74, -40)[k], k * 20)


def egg(k):
    a, b, c = (('#ffb0d2', '#ffffff', '#ff5f9e'), ('#aee3ff', '#ffe46b', '#3f9dff'), ('#d5b8ff', '#ffffff', '#8a4fe8'), ('#c6f3a0', '#ff9c4a', '#4fae4a'))[k]
    m = Model()
    egg_ = lathe_mesh([(0, -4.2), (1.9, -3.7), (3.1, -1.8), (3.2, 0.2), (2.4, 2.8), (1.1, 4.3), (0, 4.6)], 34, 2)
    m.add(egg_, mat(a, rough=0.35, spec=0.5, coat=0.3, ao=0.25), R('X', -90), 'egg')
    for y, r, col in ((-1.6, 3.12, b), (1.4, 2.98, c)):
        m.tube([(math.cos(t) * r * 1.02, y + 0.6 * math.sin(i * math.pi), math.sin(t) * r * 1.02) for i, t in enumerate([math.pi * j / 10 for j in range(11)])], [0.42] * 11, mat(col, ao=0), '~b%d' % (y > 0), 6)
    return m, face(m, 0, (-16, 12, -6, 18)[k])


def petal(k):
    m = Model()
    m.prism([(0, -3.6), (1.7, -1.7), (2.5, 0.9), (1.7, 3.0), (0.5, 3.6), (0, 2.9), (-0.5, 3.6), (-1.7, 3.0), (-2.5, 0.9), (-1.7, -1.7)], 0.8, mat('#ff9cc4', rough=0.5, ao=0.2, spec=0.3), T(0, 0, -0.4), 0.3, 'petal')
    m.tube([(0, -3.0, 0.45), (0, 1.8, 0.45)], [0.3, 0.12], mat('#ff5f9e', ao=0), '~v', 6)
    return m, face(m, (10, 48, -52, 24)[k], (0, 60, 130, 210)[k], (0, 26, -20, 10)[k])


def sun(k):
    m, y, o = Model(), mat('#ffd52e', rough=0.35, spec=0.4, ao=0.15, emit=0.35), mat('#ff9a1f', rough=0.4, ao=0.1, emit=0.3)
    for i in range(8):
        q, h = R('Z', 45 * i + 22.5 * k), 5.2 if i % 2 else 4.5
        m.prism([(-1.0, 2.6), (1.0, 2.6), (0, h)], 0.9, o, q @ T(0, 0, -0.45), 0.2, 'ray')
    m.ball((0, 0, 0), (2.8, 2.8, 1.8), y, 'sun', n=3)
    for sx in (-1, 1):
        m.ball((sx * 0.95, 0.4, 1.75), (0.36, 0.55, 0.3), ink_mat(), '~e%d' % sx, n=2)
    m.tube([(-0.9, -0.9, 1.65), (0, -1.35, 1.7), (0.9, -0.9, 1.65)], [0.2] * 3, ink_mat(), '~s', 6)
    return m, face(m, 0, -8 + 16 * k)


def drop(k):
    m, c = Model(), mat('#4db8ff', rough=0.08, spec=0.9, coat=1.0, ao=0.15, emit=0.15)
    s = (1.0, 0.72)[k]
    m.add(lathe_mesh([(0, -3.0), (2.0, -2.4), (2.6, -0.6), (1.7, 1.8), (0.5, 3.8), (0, 4.4)], 28, 2), c, R('X', -90) @ S(s), 'drop')
    m.ball((-1.0 * s, -0.6 * s, 2.2 * s), (0.55, 0.9, 0.3), mat('#ffffff', ao=0, emit=0.4), '~gl', n=2)
    return m, face(m)


def bubble(k):
    m, s = Model(), (1.0, 0.8, 0.62)[k]
    m.ball((0, 0, 0), 3.6 * s, mat('#c9efff', rough=0.06, spec=1.0, coat=1.0, ao=0, emit=0.35), 'bubble', n=4)
    m.ball((0.2 * s, -0.3 * s, 1.2 * s), (2.7 * s, 2.7 * s, 2.5 * s), mat('#9adcff', rough=0.1, ao=0, emit=0.4), '~in', n=3)
    m.ball((-1.4 * s, 1.5 * s, 3.4 * s), (0.95 * s, 0.7 * s, 0.4), mat('#ffffff', ao=0, emit=0.9), '~gl', R('Z', 40), 2)
    m.ball((1.4 * s, -1.6 * s, 3.4 * s), (0.45 * s, 0.4 * s, 0.3), mat('#ffffff', ao=0, emit=0.9), '~g2', n=2)
    return m, face(m)


def plane(k):
    m, w, d = Model(), mat('#ffffff', rough=0.6, ao=0.35), mat('#cfdcec', rough=0.6, ao=0.3)
    n = Vector((0, 5.0, 0))
    for sx in (-1, 1):
        me = kit._cache(('tplane', sx), lambda: kit._pydata([(0, 5.0, 0.2), (sx * 4.2, -3.6, 1.2), (sx * 0.7, -3.4, 0.2), (0, 5.0, -0.2), (sx * 4.2, -3.6, 0.8), (sx * 0.7, -3.4, -0.2)], [(0, 1, 2), (3, 5, 4), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)]))
        m.add(me, w, None, 'w%d' % sx)
        ke = kit._cache(('tkeel', sx), lambda: kit._pydata([(0, 5.0, 0.0), (sx * 0.7, -3.4, 0.0), (0, -3.0, -2.2), (0, 5.0, -0.4)], [(0, 1, 2), (0, 2, 3)]))
        m.add(ke, d, None, 'k%d' % sx)
    return m, R('X', 30) @ R('Z', (30, -20, 70, -65)[k]) @ R('Y', (14, -12, 10, -16)[k])


def bat(k):
    m, b, f = Model(), mat('#5a3f86', rough=0.5, spec=0.3, ao=0.35), (1.0, 0.35, -0.6, 0.35)[k]
    m.ball((0, 0, 0), (1.7, 2.0, 1.6), b, 'bat', n=3)
    for sx in (-1, 1):
        m.prism([(-0.6, 0), (0.6, 0), (0.1 * sx, 1.9)], 0.7, b, T(sx * 0.9, 1.4, -0.35), 0.15, 'ear%d' % sx)
        m.ball((sx * 0.65, 0.5, 1.45), (0.42, 0.5, 0.3), glow('#ffd23c', 1.2), '~e%d' % sx, n=2)
        q = T(sx * 1.2, 0.3, 0) @ R('Z', sx * 24 * f) @ R('Y', sx * -10)
        m.prism([(0, 0.9), (sx * 2.4, 2.0), (sx * 5.0, 1.0), (sx * 4.4, -1.6), (sx * 3.2, -0.8), (sx * 2.2, -2.0), (sx * 1.2, -0.9), (0, -1.0)][::sx], 0.5, b, q, 0.12, 'wing%d' % sx)
    return m, face(m, 0, (-4, 0, 4, 0)[k])


def leaf(k):
    m, c = Model(), mat(('#f08a24', '#e0572b', '#f2b32e', '#c9452a')[k], rough=0.55, ao=0.25)
    m.prism([(0, -3.2), (1.2, -2.6), (3.2, -2.4), (2.4, -1.0), (3.9, 0.8), (2.1, 1.0), (2.0, 2.6), (0.9, 1.9), (0, 4.4), (-0.9, 1.9), (-2.0, 2.6), (-2.1, 1.0), (-3.9, 0.8), (-2.4, -1.0), (-3.2, -2.4), (-1.2, -2.6)], 0.7, c, T(0, 0, -0.35), 0.2, 'leaf')
    m.tube([(0, 2.6, 0.42), (0, -3.0, 0.42), (0.4, -5.0, 0.1)], [0.1, 0.2, 0.34], mat('#8f3d1a', ao=0), '~stem', 6)
    return m, face(m, (12, 46, -44, 20)[k], (0, 70, 150, 230)[k], (0, 20, -24, 8)[k])


def star(k):
    m, g = Model(), mat('#ffd23c', metal=0.2, rough=0.22, spec=0.8, coat=0.4, ao=0.2, emit=0.2)
    m.prism(STAR, 1.5, g, T(0, 0, -0.75) @ S(4.6, 4.6, 1), 0.35, 'star')
    return m, face(m, (6, 44, 78, -40)[k], k * 18)


def bauble(k):
    m, c = Model(), mat(('#e0243a', '#1f9a52', '#e0243a', '#3a7be0')[k], rough=0.1, spec=0.9, coat=0.9, ao=0.2)
    m.ball((0, -0.5, 0), 3.4, c, 'ball', n=4)
    m.cyl((0, 2.6, 0), (0, 3.9, 0), 1.2, 1.1, mat('#ffc93c', metal=0.3, rough=0.3, ao=0.2), 0.2, 'cap', 16)
    m.add(torus_mesh(0.7, 0.24, 18, 6), mat('#ffc93c', metal=0.3, rough=0.3, ao=0), T(0, 4.5, 0), '~hook')
    m.tube([(math.cos(t) * 3.42, -0.5 + 0.3 * math.sin(t * 6), math.sin(t) * 3.42) for t in [math.pi * j / 12 for j in range(13)]], [0.4] * 13, mat('#fff3c4', ao=0), '~band', 6)
    m.ball((-1.3, 0.9, 2.9), (0.8, 0.55, 0.35), mat('#ffffff', ao=0, emit=0.5), '~gl', R('Z', 38), 2)
    return m, face(m, 0, (-12, 10, 14, -8)[k])


BITS = {'puff': (puff, 4), 'slime': (slime, 4), 'paw': (paw, 1), 'note': (note, 4), 'notes': (notes, 4), 'coin': (coin, 4), 'spark': (spark, 4), 'ghost': (ghost, 4), 'crystal': (crystal, 3), 'bolt': (bolt, 2),
        'skull': (skull, 4), 'flame': (flame, 4), 'flake': (flake, 4), 'heart': (heart, 4), 'clover': (clover, 4), 'egg': (egg, 4), 'petal': (petal, 4), 'sun': (sun, 2), 'drop': (drop, 2), 'bubble': (bubble, 3),
        'plane': (plane, 4), 'bat': (bat, 4), 'leaf': (leaf, 4), 'star': (star, 4), 'bauble': (bauble, 4)}


def sheet():
    C = 16
    s = dict(name='fx_trail', cells=[], cw=C, ch=C, base=C / 2, ppu=4.0, low=2.5)
    for name, (fn, n) in BITS.items():
        for k in range(n):
            def go(col, row, fn=fn, k=k):
                m, pre = fn(k)
                m.place(col, row, C, C, 0, base=C / 2, pre=pre)
            s['cells'].append(('%s/0/%d' % (name, k), go))
    return s
