"""
Nature and world objects. Everything is centred on the object's game position; footprints are given in
game units through `P(x, y, u)` (see buildings.py), so they match the collision shapes on the server.
"""
from buildings import *

# ---- trees -----------------------------------------------------------------------------------------
LEAF = {
    'leafy0': ('#3fa046', '#6cc455', '#2c7f45'), 'leafy1': ('#5bb03c', '#93d14f', '#3a8a3e'), 'leafy2': ('#2f9458', '#5cbf6a', '#1f7050'),
    'pine0': ('#1f8562', '#3aa877', '#15604f'), 'pine1': ('#2c8f4a', '#4db35c', '#1d6b44'),
    'autumn0': ('#f08a2c', '#ffbe4a', '#c9562a'), 'autumn1': ('#e4553c', '#ff8f4a', '#a8323a'),
}


# colours that change from map to map (see themes.py)
GRASS = ['#7ccf4e', '#93dc5c']
ROCK = {None: ['#a3aebf', '#97a3b5', '#aeb6c2'], 'iron': '#5c6c8a', 'gold': '#84694f'}
WRECK = ['#d8553c', '#efe3c6', '#4b8fc9']
IVY = ('#4fae4a', '#7fce5c', '#2f8545')


def leaf_ball(m, p, r, cols, seed, line, n=130, L=0.42, w=0.17, sq=0.92):
    M = T(p) @ R('Z', seed * 67) @ S(r, r, r * sq)
    m.ball(p, (r * 0.93, r * 0.93, r * 0.93 * sq), mat(cols[2], rough=0.8, ao=0.4, ao_dist=7), line, n=3)
    for k, c in enumerate((cols[0], cols[1], cols[2])):
        m.add(leaves_mesh(seed % 4, n, L, w, part=k), mat(c, rough=0.62, spec=0.25, ao=0.5, ao_dist=7), M, line)


def grass(m, x, y, s, seed=0, line='~tuft', col=None):
    c = col or GRASS[seed % 2]
    m.add(tuft_mesh(seed % 5), mat(c, rough=0.7, ao=0.35, ao_dist=3), T(P(x, y, 0)) @ R('Z', seed * 77) @ S(s), line)


def trunk(kind):
    m = Model()
    pine = kind == 'pine'
    c = '#8a5a3a' if not pine else '#7a4e36'
    bark = mat(c, rough=0.85, spec=0.15, grain=(dark(c, 0.5), 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.35, bump=0.5, bump_scale=0.5)

    def build():
        H = 40 if not pine else 24
        p = [(lathe_mesh([(0, 0), (8.6, 0), (6.6, 3.0), (5.6, 9), (4.8, 24), (4.2, H), (0, H)], 24), Matrix.Identity(4))]
        for i in range(5):
            a = TAU * i / 5 + 0.5
            d = Vector((math.cos(a), math.sin(a), 0))
            p.append((tube_mesh([d * 3 + Vector((0, 0, 7)), d * 7.6 + Vector((0, 0, 3.0)), d * 12.6 + Vector((0, 0, 0.6)), d * 15.4 + Vector((0, 0, -1))], [3.6, 3.0, 2.0, 0.8], 10), Matrix.Identity(4)))
        if not pine:
            for a, u, L in ((0.4, 22, 15), (2.7, 25, 14)):
                d = Vector((math.cos(a), math.sin(a) * 0.4, 0.9))
                p.append((tube_mesh([Vector((0, 0, u)), Vector((0, 0, u)) + d * L * 0.6, Vector((0, 0, u)) + d * L], [2.9, 2.3, 1.6], 10), Matrix.Identity(4)))
        return p
    m.add(fused('trunk%d' % pine, build, 0.7, 4), bark, None, 'trunk')
    for i, (x, y, s) in enumerate(((-13, 5, 7), (12, 8, 6), (3, 12, 6.5), (-5, 10, 5))):
        grass(m, x, y, s, i)
    if not pine:
        m.soft(P(9.5, 7.5, 2.2), (2.0, 2.0, 2.6), mat('#fff1dc', ao=0.3), 0.8, 0.9, line='~ms')
        m.soft(P(9.5, 7.5, 5.2), (3.7, 3.7, 2.1), mat('#ef4b3f', rough=0.4, ao=0.3), 0.9, 0.95, flat=0.7, line='~mc')
        for x, y, u in ((8.2, 9.2, 6.6), (11.0, 8.6, 6.4), (9.6, 7.0, 7.4)):
            m.ball(P(x, y, u), 0.7, mat('#ffffff', ao=0), '~md', n=2)
    return m


def stump(kind, look=0):
    """What a felled tree leaves behind."""
    m = Model()
    pine = kind == 'pine'
    r, H = (4.8, 6.4) if pine else (6.2, 7.6)
    bark = mat('#8a5a3a' if not pine else '#7a4e36', rough=0.85, spec=0.15, grain=('#4a2f20', 0.5, 'z', 0.85), ao=0.6, ao_dist=4, wear=0.4, bump=0.5, bump_scale=0.5)

    def build():
        p = [(lathe_mesh([(0, 0), (r * 1.55, 0), (r * 1.2, 2.4), (r * 1.02, 4.6), (r, H), (0, H)], 24), Matrix.Identity(4))]
        for i in range(5):
            a = TAU * i / 5 + 0.5 + look
            d = Vector((math.cos(a), math.sin(a), 0)) * (r / 5.6)
            p.append((tube_mesh([d * 3 + Vector((0, 0, 4.6)), d * 7.6 + Vector((0, 0, 2.6)), d * 11.8 + Vector((0, 0, 0.6)), d * 14.4 + Vector((0, 0, -1))], [3.2, 2.8, 1.9, 0.8], 10), Matrix.Identity(4)))
        return p
    m.add(fused('stump%d%d' % (pine, look), build, 0.6, 3), bark, None, 'stump')
    pale, ring = mat('#f0cf96', rough=0.75, spec=0.15, ao=0.15), mat('#cf9d60', rough=0.8, spec=0.1, ao=0.1)
    for i, (k, ma) in enumerate(((0.9, pale), (0.66, ring), (0.55, pale), (0.31, ring), (0.2, pale))):  # year rings
        m.add(lathe_mesh([(0, 0), (r * k, 0), (r * k, 0.5), (0, 0.5)], 24), ma, T(P(0, 0, H - 0.25 + i * 0.1)), '~cut')
    m.add(prism_mesh([(-1.6, -0.5), (1.9, -0.9), (1.5, 0.8), (-1.4, 0.7)], 3.4, 0.2), pale, T(P(-r * 0.62, -r * 0.3, H - 0.4)) @ R('Y', -12), '~splinter')
    rng = random.Random(7 + look * 5 + pine)
    for i in range(5):  # chips
        a, d = rng.uniform(0.15, 0.95) * math.pi, rng.uniform(12, 18)
        m.add(prism_mesh([(-1.5, -0.8), (1.7, -0.6), (1.3, 0.9), (-1.2, 0.7)], 0.8, 0.15), pale, T(P(d * math.cos(a), d * math.sin(a) * 0.7, 0.3)) @ R('Z', rng.uniform(0, 360)) @ S(rng.uniform(0.9, 1.5)), '~chip%d' % i)
    if look and not pine:  # a branch left lying
        m.limb(P(9, 9, 1.4), P(22, 4, 1.8), 1.5, 0.9, bark, 'branch')
        m.limb(P(16, 6.4, 1.7), P(19.5, 11, 2.4), 0.9, 0.5, bark, 'branch')
        leaf_ball(m, P(22.5, 4.5, 2.6), 3.6, LEAF['leafy1'], 3, '~twig', 40, 0.62, 0.3)
    for i, (x, y, s_) in enumerate(((-11, 6, 6), (10, 7, 5.2) if not look else (-6, 11, 5), (2, 11, 5.4))):
        grass(m, x, y, s_, i + look)
    return m


def broken_rock(look, ore=None):
    """What a mined rock leaves behind."""
    m = Model()
    c = ROCK[ore] if ore else ROCK[None][0]
    rng = random.Random(31 + look * 7 + sum(map(ord, ore or '')))
    spots = [((-6, -1, 4.6), (4.5, 1.5, 5.4), (-1, 6.5, 3.4), (12, 6, 2.8), (-13, 6, 2.6), (9, -4, 2.8)), ((6, 0, 4.8), (-5, 3, 5.0), (1, -4, 3.6), (13, 7, 2.6), (-12, -2, 2.8), (3, 9, 2.6))][look % 2]
    for i, (x, y, r) in enumerate(spots):
        m.add(hull_mesh(60 + i + look * 9, 16, 0.09, (1.15, 1, 0.72), 0.3, 0.16), stone(light(c, 0.1) if i % 2 else c, wear=0.7, mottle=0.5), T(P(x, y, r * 0.3)) @ R('Z', rng.uniform(0, 360)) @ S(r), 'br%d' % i)
    pebbles_ring(m, look * 3 + 9, 6, 9, 19, (light(c, 0.08), dark(c, 0.08)))
    if ore:
        nug = mat('#ff8a3a', metal=0.2, rough=0.28, spec=0.7, ao=0.25, wear=0.6, emit=0.12) if ore == 'iron' else mat('#ffc21f', metal=0.3, rough=0.2, spec=0.8, ao=0.25, wear=0.8, emit=0.2)
        for i, (x, y, u) in enumerate(((3.5, 4.5, 2.6), (-7, 3.4, 2.2), (10, 9, 0.8))):
            m.add(hull_mesh(45 + i, 12, 0.14), nug, T(P(x, y, u)) @ S(1.7 - i * 0.2), '~nug%d' % i)
    for i, (x, y, s_) in enumerate(((-15, 9, 5), (10, 12, 4.6))):
        grass(m, x, y, s_, i + look)
    return m


def canopy(name, cols=None):
    m = Model()
    cols = cols or LEAF[name]
    kind, look = name[:-1], int(name[-1])
    rng = random.Random(sum(map(ord, name)))
    if kind == 'pine':
        tiers = [(15, 28, 25), (28, 23.5, 24), (41, 18, 22), (54, 12, 20)]
        for i, (u, r, h) in enumerate(tiers):
            m.add(lathe_mesh([(0, 0), (0.84, 0), (0.1, 0.86), (0, 0.9)], 28), mat(cols[2], rough=0.85, ao=0.5, ao_dist=8), T(0, 0, u) @ S(r, r, h), '~pt%d' % i)
            for k, c in enumerate((cols[0], cols[1], cols[2])):
                m.add(needles_mesh(i + look * 4, int(250 - i * 38), 0.36, 0.1 + i * 0.012, part=k, even=i == 3), mat(c, rough=0.68, spec=0.2, ao=0.55, ao_dist=7), T(0, 0, u) @ R('Z', i * 50) @ S(r, r, h), '~pt%d' % i)
        return m
    if look == 1 or kind == 'autumn' and look == 0:
        clumps = [(20 * math.cos(TAU * i / 6 + 0.3), 15.5 * math.sin(TAU * i / 6 + 0.3), 35, 13.6) for i in range(6)] + [(12 * math.cos(TAU * i / 4 + 0.8), 9 * math.sin(TAU * i / 4 + 0.8), 48, 13.8) for i in range(4)] + [(0, 0, 59, 12.6)]
    else:
        clumps = [(19 * math.cos(TAU * i / 7), 15 * math.sin(TAU * i / 7), 36 + 3 * (i % 2), 12.8) for i in range(7)] + [(10.5 * math.cos(TAU * i / 3 + 0.5), 8 * math.sin(TAU * i / 3 + 0.5), 49, 14.6) for i in range(3)] + [(2, -1, 58, 11.4)]
    for i, (x, y, u, r) in enumerate(clumps):
        k = rng.uniform(0.94, 1.08)
        c = cols if i % 3 else (mix(cols[0], cols[1], 0.35), cols[1], cols[0])
        leaf_ball(m, P(x, y, u), r * k, c, i + look * 5, '~c%d' % i)
    if name == 'leafy2':  # apples
        for x, y, u in ((-17, 10, 41), (9, 17, 38), (19, 4, 47), (-7, 12, 56), (4, 8, 66)):
            m.ball(P(x, y + 3, u), 3.1, mat('#f0483e', rough=0.25, spec=0.6, coat=0.4, ao=0.3), 'ap%d' % x, n=3)
            m.limb(P(x, y + 3, u + 2.6), P(x + 0.8, y + 3, u + 4.6), 0.4, 0.3, ink_mat('#4a3222'), '~st')
    return m


def pebbles_ring(m, seed, n, r0, r1, cols=('#9aa5b5', '#aeb8c6')):
    rng = random.Random(seed)
    for i in range(n):
        a = rng.uniform(0.1, 0.9) * math.pi if i % 3 else rng.uniform(0, TAU)
        r = rng.uniform(r0, r1)
        s = rng.uniform(1.5, 3.2)
        m.add(hull_mesh(seed + i, 14, 0.12, (1.15, 1, 0.8), 0.2), stone(rng.choice(cols)), T(P(r * math.cos(a), r * math.sin(a) * 0.8, s * 0.5)) @ S(s), 'pb%d' % i)


# ---- rocks and ore ---------------------------------------------------------------------------------
ROCKS = [
    [(-1.5, -1, 16, (1.12, 0.92, 0.92)), (12, 7, 8, (1, 1, 0.8)), (-13, 9, 6.2, (1.1, 1, 0.8))],
    [(-7, 0, 12.6, (0.95, 0.95, 1.15)), (8.5, 2, 11.6, (1.05, 1, 0.85)), (0, 11, 6, (1.2, 1, 0.7))],
    [(1.5, -2, 14.2, (0.92, 0.9, 1.3)), (-12.5, 5, 8.6, (1, 1, 0.95)), (13, 8, 6.6, (1.1, 1, 0.8))],
]


def nuggets(m, look, ore, rocks, top):
    """What is worth mining, sticking out of `rocks`. `top`: height of the gold crystals (None: without them)."""
    rng = random.Random(look * 3 + 1)
    nug = mat('#ff8a3a', metal=0.2, rough=0.28, spec=0.7, ao=0.25, wear=0.6, emit=0.12) if ore == 'iron' else mat('#ffc21f', metal=0.3, rough=0.2, spec=0.8, ao=0.25, wear=0.8, emit=0.2)
    for i, (x, y, r, sq_) in enumerate(rocks):
        n = 5 if r > 11 else 2
        for k in range(n):
            a = 0.35 + (math.pi - 0.7) * (k + 0.5) / n + rng.uniform(-0.15, 0.15)
            el = rng.uniform(0.35, 1.05)
            d = Vector((math.cos(a) * math.cos(el), -math.sin(a) * math.cos(el), math.sin(el)))
            p = P(x, y, r * sq_[2] * 0.52) + Vector((d.x * r * sq_[0], d.y * r * sq_[1], d.z * r * sq_[2])) * 0.86
            s = rng.uniform(3.4, 5.2) * (1 if r > 10 else 0.72)
            m.add(hull_mesh(40 + k, 12, 0.14, (1, 1, 1), 0, 0.2), nug, T(p) @ R('X', k * 50) @ S(s), 'ng%d%d' % (i, k))
    if ore == 'gold' and top:
        for x, y, u, d in ((-3, 4, top, (-0.3, -0.5, 1)), (4, 3, top - 2, (0.4, -0.4, 1))):
            m.add(lathe_mesh([(0, 0), (2.0, 0), (2.5, 5.4), (0, 9)], 6), nug, aim_matrix(P(x, y, u - 6), P(x, y, u - 6) + Vector(d)), 'gc%d' % x)


def rock(look, ore=None):
    m = Model()
    c = ROCK[ore] if ore else ROCK[None][look]
    for i, (x, y, r, sq_) in enumerate(ROCKS[look]):
        ma = stone(c if i != 1 else light(c, 0.12), wear=0.7, mottle=0.6, bump=0.4, bump_scale=0.3)
        m.add(hull_mesh(look * 10 + i + 3, 30 if r > 10 else 18, 0.075, sq_, 0.35, 0.13), ma, T(P(x, y, r * sq_[2] * 0.52)) @ R('Z', 40 * i) @ S(r), 'rk%d' % i)
    pebbles_ring(m, look * 5 + 2, 3, 17, 21, (light(c, 0.05), dark(c, 0.1)))
    if ore:
        nuggets(m, look, ore, ROCKS[look], 30 if look == 2 else 24)
    elif look != 1:
        ms = mat('#74b349', rough=0.95, ao=0.3, bump=0.6, bump_scale=1.1, mottle=0.4)
        x, y, r, sq_ = ROCKS[look][0]
        for k, (a, el, s) in enumerate(((2.5, 0.95, 4.6), (3.3, 1.1, 4.0), (2.9, 0.6, 3.4), (1.7, 1.25, 3.2), (2.2, 0.55, 2.4))):
            d = Vector((math.cos(a) * math.cos(el) * sq_[0], -math.sin(a) * math.cos(el) * sq_[1], math.sin(el) * sq_[2]))
            m.add(soft_mesh(0.9, 0.95), ms, T(P(x, y, r * sq_[2] * 0.52) + d * r * 0.9) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ S(s, s * 0.8, 1.3), '~moss')
    for i, (x, y, s) in enumerate(((-17, 10, 6), (9, 14, 5.5))):
        grass(m, x, y, s, i + look)
    return m


def bush(look, cols=None):
    m = Model()
    cols = cols or [('#4fae4a', '#86cf5e', '#2f8545'), ('#3c9a55', '#6cc46a', '#27754a'), ('#6db43e', '#a6d957', '#458c3a')][look]
    for i, (x, y, u, r) in enumerate(((-8.5, 1, 7, 8.6), (8.5, 2, 7, 8.4), (0, -3, 11.5, 10), (0.5, 6, 6.4, 8.0))):
        leaf_ball(m, P(x, y, u), r, cols, i + look * 3, '~b%d' % i, 100, 0.46, 0.2)
    spots = ((-11, 5, 11), (4, 9, 11.5), (11, 5, 13), (-3, 3, 20), (6, -1, 19), (-6, 10, 7))
    if look == 0:
        for i, (x, y, u) in enumerate(spots):
            m.ball(P(x, y + 3.5, u), 2.1, mat('#ff4a5e', rough=0.25, spec=0.6, ao=0.2), '~by%d' % i, n=3)
    elif look == 1:
        for i, (x, y, u) in enumerate(spots):
            for k in range(5):
                a = TAU * k / 5 + i
                m.ball(P(x, y + 4.4, u) + Vector((1.9 * math.cos(a), -0.4, 1.9 * math.sin(a))), (1.35, 0.8, 1.35), mat(['#ffffff', '#ffb3d1'][i % 2], ao=0.1, rough=0.7), '~fl%d' % i, n=2)
            m.ball(P(x, y + 5.2, u), 1.05, mat('#ffc63a', ao=0), '~fc%d' % i, n=2)
    grass(m, -15, 8, 5.5, 1)
    grass(m, 14, 9, 5, 2)
    return m


# ---- things to search ------------------------------------------------------------------------------
def crate(look, opened):
    m = Model()
    if look == 0:
        w, fr = wood('#c68a4c', 'x'), wood('#8d5a31', 'x')
        blk(m, 0, 0, 0, 22, 17, 19, w, 0.8, 'bx')
        for x in (-10, 10):
            for y in (-7.5, 7.5):
                blk(m, x, y, 0, 3.6, 3.4, 19.6, fr, 0.7, 'p%d%d' % (x, y))
        for u in (0.4, 16.0):
            blk(m, 0, 8.6, u, 23.4, 1.8, 3.6, fr, 0.6, 'h%d' % u)
        if not opened:
            m.limb(P(-7.5, 9.0, 4.4), P(7.5, 9.0, 15.4), 1.2, 1.2, fr, 'dg')
            blk(m, 0, 0, 18.4, 24, 18.6, 2.6, wood('#d79a5a', 'x'), 0.7, 'lid')
            for x in (-8.6, 8.6):
                blk(m, x, 0, 20.4, 3.2, 18.8, 1.5, fr, 0.5, 'lb%d' % x)
        else:
            blk(m, 0, 0, 16.6, 18, 13, 2.6, mat('#3a2a22', ao=0.2), 0.2, 'in')
            for i in range(5):
                m.add(tuft_mesh(i, 9, 1.0, 0.9, 0.12), mat('#f2cf6b', ao=0.3), T(P(-6 + i * 3, 1 - (i % 2) * 3, 17.6)) @ S(5), '~straw')
            m.push(T(P(15.4, 7, 8.6)) @ R('Y', 66) @ R('Z', 4))
            m.box((0, 0, 0), (21, 24, 2.4), wood('#d79a5a', 'x'), 0.7, None, 'lid')
            m.pop()
    elif look == 1:
        w, dr, kn = wood('#a8683a', 'z'), wood('#c98749', 'z'), gold()
        blk(m, 0, 0, 0, 27, 14.5, 32, w, 1.0, 'bx')
        blk(m, 0, 0, 31.4, 30, 17, 2.8, wood('#8d5a31', 'x'), 0.9, 'top')
        m.soft(P(-7, 0, 36.6), (3.2, 3.2, 3.0), mat('#4fa3ff', rough=0.3, ao=0.3), 0.8, 0.9, line='vase')
        if not opened:
            for sx in (-1, 1):
                blk(m, sx * 6.4, 7.4, 2.2, 12.2, 1.6, 27.4, dr, 0.7, 'd%d' % sx)
                blk(m, sx * 6.4, 8.2, 5.2, 7.4, 0.9, 21, w, 0.5, '~in%d' % sx)
                m.ball(P(sx * 1.9, 9.6, 15), 1.35, kn, 'kn%d' % sx, n=3)
        else:
            blk(m, 0, 6.8, 2.6, 23.4, 1.2, 26.4, mat('#3a2620', ao=0.2), 0.3, 'dark')
            blk(m, 0, 7.6, 14.4, 23.4, 1.6, 1.6, dr, 0.3, 'shelf')
            m.cyl(P(5, 7.8, 16), P(5, 7.8, 20.4), 2.0, 2.0, mat('#e8433a', rough=0.4, ao=0.2), 0.3, 'can')
            for sx in (-1, 1):
                m.push(T(P(sx * 13.0, 7.2, 2.2)) @ R('Z', sx * 62))
                m.box((sx * 6.0, 0, 13.7), (12.0, 1.7, 27.4), dr, 0.7, None, 'd%d' % sx)
                m.pop()
    else:
        b, d2, st = mat('#eef4f8', rough=0.3, spec=0.5, coat=0.3, ao=0.4, ao_dist=5, wear=0.2), mat('#dbe6ee', rough=0.3, spec=0.5, coat=0.3, ao=0.4), steel('#9fb0c8')
        blk(m, 0, 0, 0, 22, 14, 36, b, 2.2, 'bx')
        if not opened:
            blk(m, 0, 7.6, 1.4, 20.6, 1.8, 21, d2, 1.3, 'd1')
            blk(m, 0, 7.6, 23.4, 20.6, 1.8, 11.4, d2, 1.3, 'd2')
            m.limb(P(-7.2, 9.6, 12), P(-7.2, 9.6, 20), 0.95, 0.95, st, 'h1')
            m.limb(P(-7.2, 9.6, 25.4), P(-7.2, 9.6, 30), 0.95, 0.95, st, 'h2')
            for x, u, c in ((3.4, 29, '#ff6fae'), (6.6, 17, '#ffcf3a'), (2.0, 13, '#4fa3ff')):
                m.box(P(x, 9.0, u), (2.8, 0.8, 2.8), mat(c, ao=0), 0.5, None, '~mg%d' % x)
        else:
            blk(m, 0, 7.2, 1.8, 18.6, 1.0, 32, mat('#bfe9ff', ao=0.3, emit=0.35), 0.4, 'in')
            for u in (10, 19, 27):
                blk(m, 0, 7.8, u, 18.6, 1.6, 1.0, st, 0.2, '~sh%d' % u)
            m.cyl(P(-4, 8.0, 11), P(-4, 8.0, 16.4), 1.6, 1.2, mat('#57c26a', rough=0.2, ao=0.1), 0.4, 'bt')
            m.push(T(P(-10.6, 7.4, 1.4)) @ R('Z', -66))
            m.box((-0.6 - 9.6, 0, 16.6), (20.4, 2.4, 33), d2, 1.2, None, 'd1')
            m.pop()
    return m


# ---- wrecks ----------------------------------------------------------------------------------------
def wreck(kind, opened):
    """0 car, 1 van, 2 pickup; nose forward, about 78 long and 40 wide."""
    m = Model()
    c = WRECK[kind]
    ru = '#9a5a34'
    body = mat(c, rough=0.6, spec=0.3, ao=0.55, ao_dist=6, wear=0.3, grain=(ru, 0.14, 'z', 0.0), mottle=0.5, mottle_scale=0.1)
    rust = mat(ru, rough=0.95, spec=0.1, mottle=0.9, mottle_scale=0.3, ao=0.4, bump=0.5, bump_scale=0.5)
    dk, st = mat('#3a4256', rough=0.7, ao=0.5, wear=0.3), steel('#aab6c6')
    gls = mat('#5d7f94', rough=0.15, spec=0.7, ao=0.3)
    ty = mat('#343a4c', rough=0.9, ao=0.5, wear=0.4)
    rng = random.Random(kind + 4)
    for i, (s, f) in enumerate(((17.6, 23), (-17.6, 23), (17.6, -23), (-17.6, -23))):
        if i == [2, 1, 0][kind]:  # a missing wheel: the axle rests on bricks
            m.box(V(s, f, 3.4), (8, 10, 6.8), stone('#c46a4a'), 0.8, None, 'brk')
            continue
        m.add(torus_mesh(5.6, 2.9, 34, 12), ty, T(V(s, f, 6.6)) @ R('Y', 90) @ S(0.86, 1.06, 1.3), 'w%d' % i)
        m.cyl(V(s - 3 * (1 if s < 0 else -1), f, 6.8), V(s + (3.6 if s > 0 else -3.6), f, 6.8), 3.4, 3.2, rust if i % 2 else st, 0.6, 'h%d' % i)
    if kind == 1:  # van
        m.box(V(0, -3, 20), (37, 70, 28), body, 4.4, None, 'body', tx=0.94, ty=0.97)
        m.box(V(0, 33, 13.4), (34, 9, 14), body, 3.2, None, 'nose')
        m.box(V(0, 32.6, 26), (30, 3.0, 11), gls, 1.0, R('X', -24), 'ws')
        for sx in (-1, 1):
            m.box(V(sx * 18.4, 18, 25.6), (1.4, 13, 9), gls, 0.6, None, 'sw%d' % sx)
            m.box(V(sx * 18.8, -8, 15), (1.2, 40, 5), mat('#e8703a', rough=0.6, ao=0.3, mottle=0.4), 0.4, None, 'str%d' % sx)
        m.box(V(0, -8, 34.2), (26, 40, 1.4), light(c, 0.2) and mat(light(c, 0.15), rough=0.6, ao=0.4, mottle=0.4), 0.6, None, 'roof')
        for f in (-22, -12, -2, 8):
            m.box(V(0, f, 35.0), (24, 1.6, 1.0), body, 0.4, None, '~rb%d' % f)
        if opened:
            for sx in (-1, 1):
                m.push(T(V(sx * 17.4, -38, 7)) @ R('Z', sx * 100))
                m.box(V(-sx * 8.4, 0, 13), (16.4, 2.2, 25), body, 1.0, None, 'rd%d' % sx)
                m.pop()
            m.box(V(0, -38.2, 19), (31, 1.2, 23), ink_mat('#26222c'), 0.4, None, 'hole')
    else:
        m.box(V(0, 0, 12.4), (37, 74, 12.6), body, 4.6, None, 'body', tx=0.95, ty=0.98)
        if kind == 0:
            m.soft(V(0, -3.5, 22.6), (16.4, 21.5, 9.0), body, 0.55, 0.5, taper=-0.1, line='cab')
            m.box(V(0, 16.0, 22.4), (27, 2.6, 11.4), gls, 1.0, R('X', -40), 'ws')
            m.box(V(0, -23.0, 22.4), (26, 2.6, 10.4), gls, 1.0, R('X', 42), 'rs')
            for sx in (-1, 1):
                m.box(V(sx * 15.6, -3.4, 23.0), (2.0, 24, 7.0), gls, 0.8, R('Y', sx * -10), 'sw%d' % sx)
                m.box(V(sx * 16.2, -3.4, 23.4), (1.6, 2.4, 9.0), body, 0.4, R('Y', sx * -10), 'bp%d' % sx)
            tail = (-32, 19.0, 13)
        else:
            m.soft(V(0, 5, 23.4), (16.4, 13.5, 10.4), body, 0.5, 0.45, taper=-0.08, line='cab')
            m.box(V(0, 18.0, 23.6), (28, 2.6, 11.4), gls, 1.0, R('X', -30), 'ws')
            for sx in (-1, 1):
                m.box(V(sx * 15.8, 5, 24.6), (2.0, 14, 7.4), gls, 0.8, R('Y', sx * -8), 'sw%d' % sx)
                m.box(V(sx * 17.0, -23, 21.0), (3.4, 30, 5.4), body, 1.0, None, 'bed%d' % sx)
            m.box(V(0, -22.6, 19.2), (30.4, 27, 1.4), dk, 0.4, None, 'bedf')
            if not opened:
                m.box(V(0, -37.0, 20.8), (34, 3.0, 5.6), body, 0.9, None, 'gate')
                m.box(V(-6, -24, 24.4), (13, 12, 10), wood('#c68a4c', 'x'), 0.9, R('Z', 14), 'cr')
                m.cyl(V(8.4, -18, 19.4), V(8.4, -18, 30), 5.2, 5.2, mat('#e8703a', rough=0.5, ao=0.4, wear=0.4), 0.9, 'dr')
            else:
                m.box(V(0, -41.6, 14.6), (34, 3.0, 9), body, 0.9, R('X', -72), 'gate')
            tail = None
        m.box(V(0, 28.5, 19.0), (31, 17, 1.8), body, 0.8, R('X', 3) if not (opened and kind == 0) else R('X', 3), 'hood')
        m.soft(V(-7, 28, 20.0), (5.6, 4.4, 0.7), rust, 0.9, 0.9, rot=R('Z', 20), line='hood')
        if kind == 0:
            if opened:
                m.box(V(0, -33.4, 18.6), (28, 12, 1.0), ink_mat('#26222c'), 0.3, None, 'hole')
                m.box(V(0, -27.6, 27.0), (30, 2.0, 16), body, 0.9, R('X', 14), 'boot')
            else:
                m.box(V(0, -31.6, 19.2), (30, 12, 1.8), body, 0.8, R('X', -3), 'boot')
    # rust, scratches and front/rear details
    for i in range(7):
        s, f = rng.uniform(-13, 13), rng.uniform(-30, 30)
        u = {1: 34.6, 0: 31.2 if -22 < f < 13 else 19.6, 2: 33.4 if -6 < f < 15 else 19.8}[kind]
        if kind == 2 and f < -8:
            continue
        if kind == 0 and (13 <= f < 20 or -27 < f <= -22):
            continue
        m.soft(V(s * 0.8, f, u), (rng.uniform(2.0, 4.4), rng.uniform(2.2, 5.0), 0.75), rust, 0.9, 0.9, rot=R('Z', rng.uniform(0, 90)), line=('roof' if kind == 1 else 'cab') if u > 25 else 'hood' if f > 20 else 'body')
    for sx in (-1, 1):
        for f, w in ((22, 7), (-15, 9), (6, 5)):
            m.soft(V(sx * 18.7, f * (1 if sx > 0 else 0.8), 9.6 if kind != 1 else 11), (0.8, w, 2.6), rust, 0.9, 0.9, line='body')
    F = 37.4 if kind != 1 else 37.8
    m.limb(V(-16, F + 0.6, 7.4), V(16, F - (3 if kind == 0 else 0), 7.4 - (2.4 if kind == 0 else 0)), 1.7, 1.7, st, 'bump')
    m.box(V(0, F, 12.6), (18, 1.4, 5), dk, 0.5, None, 'grl')
    m.ball(V(12.4, F, 13.2), (3.1, 1.4, 3.1), glow('#ffeeb0', 0.8), 'hl1', n=3)
    m.ball(V(-12.4, F - 0.4, 13.2), (3.1, 1.2, 3.1), ink_mat('#2b3142'), 'hl2', n=3)
    m.limb(V(-16, -F, 7.4), V(16, -F, 7.4), 1.7, 1.7, rust, 'bumpr')
    for sx in (-1, 1):
        m.box(V(sx * 14, -F - 0.2, 13.6), (4.4, 1.2, 3.2), mat('#c9302c', rough=0.4, ao=0.1), 0.4, None, 'tl%d' % sx)
    # glass cracks
    if kind != 1:
        cy, cu = (16.6, 23.6) if kind == 0 else (18.8, 24.6)
        for a in range(5):
            q = TAU * a / 5 + 0.3
            m.limb(V(4, cy + 0.9, cu), V(4 + 5 * math.cos(q), cy + 0.9 - 2.6 * math.sin(q), cu + 3.4 * math.sin(q)), 0.28, 0.12, mat('#eaf6ff', ao=0), '~crk')
    # weeds growing round it
    for i, (s, f) in enumerate(((22, 6), (-22, -8), (20, -34), (-21, 32))):
        m.add(tuft_mesh(i), mat(GRASS[i % 2], ao=0.3), T(V(s, f, 0)) @ S(7.5), '~wd')
    return m


# ---- nest ------------------------------------------------------------------------------------------
def nest():
    m = Model()
    flesh = mat('#6a4a8c', rough=0.55, spec=0.35, mottle=0.7, mottle_scale=0.12, ao=0.65, ao_dist=8, bump=0.4, bump_scale=0.3)
    flesh2 = mat('#8a5fae', rough=0.5, spec=0.4, mottle=0.5, ao=0.55, ao_dist=6)
    goo = mat('#8cf04a', rough=0.12, spec=0.8, emit=0.9, emit_color='#6fe03a', ao=0.3)
    bone = bone_mat()

    def mound():
        p = [(lathe_mesh([(0, 0), (34, 0), (33, 4), (28, 11), (22.5, 16), (19, 15), (17, 9), (0, 8)], 44), S(1, 1.12, 1))]
        for i in range(11):
            a = TAU * i / 11 + 0.2
            r = 26 + (i % 3) * 2.4
            p.append((sphere_mesh(3), T(r * math.cos(a), r * math.sin(a) * 1.12, 6 + (i % 2) * 3) @ S(8.4 - (i % 3), 8.0, 8.6 + (i % 2) * 3)))
        for i in range(6):
            a = TAU * i / 6 + 0.55
            d = Vector((math.cos(a), math.sin(a) * 1.12, 0))
            p.append((tube_mesh([d * 24 + Vector((0, 0, 8)), d * 35 + Vector((0, 0, 4)), d * 43 + Vector((-d.y * 5, d.x * 5, 1.2)), d * 47 + Vector((-d.y * 12, d.x * 12, 0.2))], [5.4, 4.2, 2.6, 0.7], 12), Matrix.Identity(4)))
        return p
    m.add(fused('nest', mound, 0.9, 4, (1.6, 6, 0)), flesh, None, 'mound')
    m.cyl((0, 0, 8), (0, 0, 12.6), 19.5, 19.5, goo, 0.6, 'goo')
    m.stack.append(m.stack[-1])
    for i, (x, y, r) in enumerate(((-7, 3, 4.4), (6, -5, 3.4), (8, 6, 2.6), (-3, -8, 2.4))):
        m.soft(P(x, y, 13), (r, r, r * 0.7), goo, 0.95, 0.95, line='bub%d' % i)
        m.ball(P(x - r * 0.3, y - r * 0.2, 13 + r * 0.55), r * 0.24, glow('#ffffff', 1.0), '~sh', n=2)
    m.pop()
    for i in range(7):
        a = TAU * i / 7 + 0.35
        d = Vector((math.cos(a), math.sin(a) * 1.12, 0))
        spike(m, d * 23 + Vector((0, 0, 14)), d * 0.75 + Vector((0, 0, 1)), 3.0, 13 + (i % 3) * 3, bone, 'sp%d' % i)
    for i, (x, y, r) in enumerate(((-27, 8, 4.2), (24, 14, 3.6), (28, -7, 3.2), (-20, 19, 3.0))):  # glowing pustules
        m.ball(P(x, y, 13), r, mat('#c9f55a', rough=0.2, spec=0.7, emit=0.7, emit_color='#a8f03a', ao=0.3), 'ps%d' % i, n=3)
    m.push(T(P(9, 27, 5.4)) @ R('X', 14) @ R('Z', 14))  # a skull stuck in the slime
    m.ball((0, 0, 3), (5.2, 5.4, 4.9), bone, 'sk')
    m.box((0, -2.2, -1.4), (5.4, 5.4, 3.6), bone, 1.2, None, 'sk')
    for sx in (-1, 1):
        m.ball((sx * 2.1, -4.7, 2.6), (1.5, 1.0, 1.7), ink_mat(), '~se%d' % sx, n=3)
    m.pop()
    for a, b in (((-36, 16, 3), (-25, 24, 3)), ((33, 20, 3), (40, 11, 3))):
        m.limb(P(*a), P(*b), 1.5, 1.5, bone, 'bn%d' % a[0])
        for q in (a, b):
            m.ball(P(q[0], q[1] - 1.2, q[2]), 2.1, bone, 'bn%d' % a[0], n=3)
            m.ball(P(q[0], q[1] + 1.2, q[2]), 2.1, bone, 'bn%d' % a[0], n=3)
    return m


# ---- ruins -----------------------------------------------------------------------------------------
def brick_wall(m, x0, y0, x1, y1, heights, col, thick=10, line='bw', seed=0, plaster=None):
    """A broken masonry wall along x or y: one height per 8 units."""
    rng = random.Random(seed)
    n = len(heights)
    for i, h in enumerate(heights):
        if h <= 0:
            continue
        t0, t1 = i / n, (i + 1) / n
        cx, cy = x0 + (x1 - x0) * (t0 + t1) / 2, y0 + (y1 - y0) * (t0 + t1) / 2
        L = (abs(x1 - x0) + abs(y1 - y0)) / n
        w, d = (L + 0.02, thick) if y0 == y1 else (thick, L + 0.02)
        u = 0
        while u < h - 0.5:
            hh = min(5.6, h - u)
            c = rng.choice([col, light(col, 0.12), dark(col, 0.08)])
            blk(m, cx + (rng.uniform(-0.5, 0.5)), cy, u, w - 0.3, d, hh - 0.3, stone(c, mottle=0.4), 0.8, '%s%d_%d' % (line, i, u))
            u += 5.6


def ruin(look, tall):
    m = Model()
    W, H = (64, 128) if tall else (128, 64)
    rng = random.Random(look * 7 + tall)
    col = ['#b7b2a6', '#c08468', '#a9b0bd'][look]
    blk(m, 0, 0, 0, W - 2, H - 2, 2.6, stone('#96989f'), 1.0, 'slab')
    n, k = int(W // 16), int(H // 16)
    for i in range(n):  # floor tiles
        for j in range(k):
            if rng.random() < 0.8:
                blk(m, -W / 2 + 8 + i * 16, -H / 2 + 8 + j * 16, 2.0, 14.8, 14.8, 1.3, stone(rng.choice(['#b4b6ba', '#a7a9b0', '#c2c1bd'])), 0.4, '~ft%d%d' % (i, j))
    hs = lambda q, a, b: [rng.uniform(a, b) if rng.random() < 0.9 else 6 for _ in range(q)]
    top = [38, 36, 38, 33, 30, 25, 14, 8, 0, 6, 13, 22, 30, 34, 36, 38] if W == 128 else [38, 35, 30, 20, 9, 14, 26, 34]
    if look == 1:
        top = top[::-1]
    y = -H / 2 + 6
    brick_wall(m, -W / 2 + 1, y, W / 2 - 1, y, top, col, 10, 'bn', look)
    nn = int((H - 12) // 8)
    left = [max(0, 36 - i * (44 / nn) + rng.uniform(-3, 3)) for i in range(nn)]
    right = [max(0, 34 - i * (60 / nn) + rng.uniform(-3, 3)) for i in range(nn)]
    if look == 1:
        left, right = right, left
    brick_wall(m, -W / 2 + 6, -H / 2 + 12, -W / 2 + 6, H / 2 - 1, left, col, 10, 'bl', look + 5)
    brick_wall(m, W / 2 - 6, -H / 2 + 12, W / 2 - 6, H / 2 - 1, right, col, 10, 'br', look + 9)
    # a window hole with a crooked frame in the back wall
    wx = -W / 2 + (26 if look != 1 else W - 26)
    blk(m, wx, y + 5.4, 14, 15, 1.6, 15, ink_mat('#2b3142'), 0.4, 'win')
    m.box(P(wx, y + 6.4, 21.4), (17, 1.6, 2.4), wood('#a56c3a', 'x'), 0.4, R('Y', 18), 'wb')
    # rubble, rebar, a barrel and a flag of ivy
    for i in range(12):
        x, yy, s = rng.uniform(-W / 2 + 14, W / 2 - 14), rng.uniform(-H / 2 + 18, H / 2 - 8), rng.uniform(2.4, 6.4)
        m.add(hull_mesh(60 + i, 14, 0.12, (1.1, 1, 0.8), 0.2, 0.2), stone(rng.choice([col, '#a7a9b0', '#b4b6ba'])), T(P(x, yy, 2.6 + s * 0.4)) @ R('Z', i * 50) @ S(s), 'rb%d' % i)
    bx, by = W / 2 - 20, H / 2 - 14
    if look != 2:
        m.cyl(P(bx, by, 2.6), P(bx, by, 22), 7.4, 7.4, mat('#e0692f', rough=0.55, ao=0.5, wear=0.5, mottle=0.7, mottle_scale=0.2), 0.9, 'barrel')
        for u in (8, 16):
            m.add(torus_mesh(7.5, 0.8, 36, 8), mat('#b04a22', rough=0.6, ao=0.4), T(P(bx, by, u)), 'bar%d' % u)
        m.cyl(P(bx - 2, by - 1, 21.8), P(bx - 2, by - 1, 22.8), 1.7, 1.7, steel('#d5deea'), 0.2, '~cap')
    else:
        m.cyl(P(bx - 4, by - 4, 2.6), P(bx - 4, by - 4, 30), 6.4, 5.8, stone('#d6d2c8'), 0.9, 'col')
        m.cyl(P(-W / 2 + 26, H / 2 - 14, 8.0), P(-W / 2 + 50, H / 2 - 18, 8.0), 5.8, 5.4, stone('#d6d2c8'), 0.9, 'col2')
    iv = IVY
    for i in range(6):
        x = -W / 2 + 6 + i * 5
        if look == 1:
            x = -x
        leaf_ball(m, P(x, y + 5.0, 34 - abs(i - 1.5) * 5 + rng.uniform(-3, 3)), rng.uniform(3.6, 5.6), iv, i, '~iv%d' % (i // 3), 60, 0.6, 0.26)
    for i in range(5):
        grass(m, rng.uniform(-W / 2 + 4, W / 2 - 4), H / 2 + rng.uniform(-3, 2), rng.uniform(5, 8), i)
    return m


# ---- arena fences ----------------------------------------------------------------------------------
def fence(part):
    """Concrete barrier modules: 'h' and 'v' repeat every 32 units, 'post' closes the ends."""
    m = Model()
    con, lt, yl = stone('#9aa4b4'), stone('#c2cad6'), mat('#ffc52e', rough=0.6, ao=0.35, wear=0.4)
    ink = ink_mat('#2b3142')
    H = 27
    if part == 'post':
        blk(m, 0, 0, 0, 34, 33, H + 5, stone('#8a95a8'), 1.8, 'p')
        blk(m, 0, 0, H + 4, 36, 34.6, 3.2, lt, 1.2, 'pt')
        blk(m, 0, 0, H + 7, 18, 17, 2.4, yl, 1.0, 'py')
        for x in (-9, 0, 9):
            m.prism([(x - 4, -5), (x, -5), (x + 4, 5), (x, 5)], 0.6, ink, T(P(0, 17.0, 20)) @ R('X', 90), 0.05, '~hz')
        blk(m, 0, 16.2, 14.4, 30, 1.0, 11.4, yl, 0.4, 'pyf')
        return m
    if part == 'h':
        blk(m, 0, 0, 0, 32.02, 31, H - 4, con, 1.2, 'b')
        blk(m, 0, 0, H - 5, 32.02, 28, 5, lt, 1.4, 't')
        blk(m, 0, 15.2, 2.2, 25, 1.4, 13.4, stone('#aab4c3'), 0.8, 'pn')
        for x in (-8, 8):
            blk(m, x, 0, H - 0.4, 6.4, 6.0, 1.8, steel('#7a8698'), 0.6, 'bolt%d' % x)
        blk(m, 0, 13.0, H - 0.3, 32.02, 2.4, 0.9, yl, 0.2, '~ys')
        blk(m, 0, -13.0, H - 0.3, 32.02, 2.4, 0.9, yl, 0.2, '~ys2')
    else:
        blk(m, 0, 0, 0, 31, 32.02, H - 4, con, 1.2, 'b')
        blk(m, 0, 0, H - 5, 28, 32.02, 5, lt, 1.4, 't')
        blk(m, 0, 0, H - 0.4, 6.4, 6.0, 1.8, steel('#7a8698'), 0.6, 'bolt')
        for x in (-12.6, 12.6):
            blk(m, x, 0, H - 0.3, 2.4, 32.02, 0.9, yl, 0.2, '~ys%d' % x)
    return m


# ---- houses ----------------------------------------------------------------------------------------
WH = 34  # wall height
STYLE = [
    dict(wall='#f1e2c0', top='#9a7450', trim='#7d4d2b', floor=('#c08d58', '#b27f4c', '#cc9a64'), rug='#c9423e', rug2='#ffd27a', roof=('#d2573c', '#c04a34', '#e06a48'), ridge='#a83d2c', paper='#8fc4b8'),
    dict(wall='#e9eef2', top='#7d9bbb', trim='#5a7fa6', floor=('#a98a63', '#9c7d57', '#b69770'), rug='#3f7fc4', rug2='#d8ecff', roof=('#4a7fc0', '#3f70ad', '#5b93d3'), ridge='#345f96', paper='#f0c98a'),
    dict(wall='#c98264', top='#955f48', trim='#6b4427', floor=('#9c7450', '#8f6846', '#ab825c'), rug='#5aa05a', rug2='#f3e6b0', roof=('#b98a4e', '#a87b42', '#c99a5c'), ridge='#8a6234', paper='#c5b2dc'),
]


CLAD = {}  # more ways to clad a wall: name -> fn(m, style, x, y of the outer face, width, line, rng); see themes.py


# ---- the gas around the helicopter's landing place ------------------------------------------------------
def gas_sign(v):
    """Danger, gas: a yellow plate with a skull on a post, a little crooked."""
    m = Model()
    m.push(R('Y', (-5, 6)[v]) @ R('X', (-6, -10)[v]) @ S(1.4))
    post = mat('#8d97a8', rough=0.5, spec=0.5, metal=0.3, wear=0.6, ao=0.5, bump=0.3)
    m.cyl(P(0, 0, -1), P(0, 0, 32), 1.7, 1.7, post, 0.4, 'post')
    G = T(P(0, 2.0, 33)) @ R('X', 90)
    ring = [(math.cos(a) * r, math.sin(a) * r) for a, r in ((math.radians(d + o), 17.0) for d in (90, 210, 330) for o in (-9, 9))]
    inner = [(x * 0.83, y * 0.83) for x, y in ring]
    m.prism(ring, 2.2, ink_mat('#2a2634'), G, 0.6, 'plate')
    m.prism(inner, 2.9, mat('#ffcf33', rough=0.4, spec=0.4, coat=0.3, wear=0.3, ao=0.2, mottle=0.2, emit=0.22), T(P(0, 0.2, 0)) @ G, 0.4, '~plate')
    dk = ink_mat('#2a2634')
    m.soft(P(0, 4.0, 34.6), (5.6, 0.9, 4.9), dk, 0.8, 0.85, line='~sk')
    m.box(P(0, 4.0, 29.4), (6.0, 1.6, 4.2), dk, 0.7, None, '~sk')
    for sx in (-1, 1):
        m.ball(P(sx * 2.3, 4.9, 34.0), (1.55, 0.5, 1.7), mat('#ffcf33', ao=0, emit=0.22), '~se%d' % sx, n=2)
        m.box(P(sx * 1.1, 4.9, 28.2), (0.6, 0.5, 2.2), mat('#ffcf33', ao=0, emit=0.22), 0.1, None, '~st%d' % sx)
    m.pop()
    m.soft(P(0, 1, 0.6), (5.4, 4.2, 1.8), mat('#8f7a5a', rough=0.9, ao=0.5, bump=0.4), 0.8, 0.9, line='soil')
    for i, (x, y, s) in enumerate(((-6, 3, 5), (6, 2, 4.4))):
        grass(m, x, y, s, i + v)
    return m


def gas_drum(v):
    """An old barrel the gas comes from: standing, or on its side in what has run out of it."""
    m = Model()
    c = '#8fbf2e'
    body = mat(c, rough=0.45, spec=0.4, wear=0.6, ao=0.55, mottle=0.4, bump=0.25)
    band, dk = mat(dark(c, 0.35), rough=0.5, wear=0.6, ao=0.5), ink_mat('#2a2634')
    goo = mat('#b8f03c', rough=0.12, spec=0.8, coat=0.6, ao=0.2, emit=0.35)
    m.push(S(1.25))
    pre = Matrix.Identity(4) if v == 0 else T(P(0, 0, 9.6)) @ R('Z', -24) @ R('Y', 90) @ T(V(0, 0, -13))
    puddle = ((0, 4, 12, 6.4), (8, 8, 7, 4), (-8, 7, 6, 3.6)) if v == 0 else ((15, 5, 13, 7), (24, 9, 7, 4), (7, 9, 7, 4))
    for i, (x, y, rx, ry) in enumerate(puddle):
        m.soft(P(x, y, 0.2), (rx, ry, 1.1), goo, 0.7, 0.95, line='goo')
    for x, y, r in ((puddle[1][0] + 3, puddle[1][1] - 1, 1.7), (puddle[0][0] - 3, puddle[0][1] + 4, 1.2)):
        m.ball(P(x, y, 1.5), r, goo, '~bub', n=2)
    m.push(pre)
    m.cyl(V(0, 0, 0), V(0, 0, 26), 10, 10, body, 1.0, 'drum')
    for u in (1.2, 9.2, 17.2, 25):
        m.add(torus_mesh(10.0, 0.9, 40, 8), band, T(V(0, 0, u)), '~b%d' % u)
    m.cyl(V(0, 0, 24.8), V(0, 0, 26.3), 8.7, 8.7, band if v == 0 else goo, 0.3, 'lid')
    if v == 0:
        m.cyl(V(4, 2, 26), V(4, 2, 28), 1.7, 1.5, dk, 0.3, 'cap')
        m.box(V(0, 9.7, 13.2), (8.6, 1.6, 6.4), mat('#ffcf33', ao=0.2), 0.4, None, '~label')
        m.soft(V(0, 10.6, 13.9), (1.9, 0.5, 1.7), dk, 0.8, 0.8, line='~ls')
        m.box(V(0, 10.6, 11.9), (2.0, 0.9, 1.3), dk, 0.3, None, '~ls')
    m.pop()
    m.pop()
    return m


def wall_block(m, st, v, cx, cy, w, d, line, south=True):
    """One straight piece of house wall with a light cut-away top, cladding on the side facing us."""
    clad = st.get('clad') or ('timber', 'boards', 'brick')[v]
    wa = mat(st['wall'], rough=0.85, spec=0.15, mottle=0.45, mottle_scale=0.09, ao=0.45, ao_dist=7) if clad != 'brick' else stone(dark(st['wall'], 0.3) if 'clad' in st else '#8d5a44')
    blk(m, cx, cy, 0, w, d, WH - 1, wa, 0.7, line)
    blk(m, cx, cy, WH - 2.4, w + 0.02, d, 2.4, mat(st['trim'], rough=0.7, ao=0.4, wear=0.3), 0.6, line + 't')
    blk(m, cx, cy, WH - 0.6, max(3, w - 6), max(3, d - 6), 1.3, mat(st['top'], rough=0.8, ao=0.35, mottle=0.3, mottle_scale=0.08), 0.4, line + 'c')
    if not south:
        return
    y = cy + d / 2
    rng = random.Random(int(cx * 3 + w))
    if clad in CLAD:
        CLAD[clad](m, st, cx, y, w, line, rng)
    elif clad == 'timber':  # plaster with timber
        tr = wood(st['trim'], 'x')
        blk(m, cx, y - 0.2, 0, w, 1.6, 4.0, stone('#9aa0a8'), 0.6, line + 'f')
        blk(m, cx, y - 0.2, 26.4, w, 1.6, 4.2, tr, 0.5, line + 'b1')
    elif clad == 'boards':  # painted boards
        for i in range(6):
            blk(m, cx, y - 0.4, 1.0 + i * 5.2, w, 1.8 + (i % 2) * 0.3, 5.0, mat(st.get('boards', ['#eef3f7', '#e2e9ef', '#f6fafc'])[i % 3], rough=0.7, ao=0.35, wear=0.2, mottle=0.3), 0.5, '~%sbd%d' % (line, i))
    else:  # bricks
        row = 0
        u = 0.6
        while u < 30:
            x = cx - w / 2 + (0 if row % 2 else -4)
            while x < cx + w / 2 - 0.5:
                a, b = max(x, cx - w / 2), min(x + 8, cx + w / 2)
                if b - a > 1:
                    blk(m, (a + b) / 2, y - 0.4, u, b - a - 0.5, 2.0, 3.9, stone(rng.choice(st.get('bricks', ['#c9785a', '#bd6c50', '#d48a6a', '#b8644a'])), mottle=0.3), 0.5, '~%sbk' % line)
                x += 8
            u += 4.3
            row += 1


def window(m, st, x, y, boarded=True, broken=False):
    fr = wood(st['trim'], 'x')
    blk(m, x, y + 0.6, 10.4, 21, 2.2, 17.4, fr, 0.7, 'wf%d' % x)
    blk(m, x, y + 1.5, 12.4, 17, 1.4, 13.4, mat('#31465c', rough=0.15, spec=0.8, ao=0.3) if not broken else ink_mat('#1f2533'), 0.3, 'wg%d' % x)
    blk(m, x, y + 1.9, 12.4, 1.5, 1.4, 13.4, fr, 0.3, 'wc%d' % x)
    blk(m, x, y + 1.8, 8.2, 24, 4.0, 2.4, fr, 0.7, 'ws%d' % x)
    if boarded:
        for u, r in ((16.4, 9), (22.0, -8)):
            m.box(P(x, y + 3.0, u), (24, 1.4, 4.0), wood('#d39a58', 'x'), 0.5, R('Y', r), 'bo%d%d' % (x, u))
            for sx in (-9.4, 9.4):
                m.ball(P(x + sx, y + 4.0, u - sx * math.tan(math.radians(r))), 0.65, steel('#59657a'), '~nl', n=2)


WINDOW = {}  # other kinds of windows, by the style's 'window'; see themes.py


def house_base(v, tw, th):
    """Floor, back wall and everything lying about inside."""
    m = Model()
    st = STYLE[v]
    W, H = tw * 32, th * 32
    rng = random.Random(v * 11 + tw * 3 + th)
    with cover(None):  # no snow or sand on the floor
        _floor(m, st, v, W, H, rng)
    wall_block(m, st, v, 0, -H / 2 + 16, W, 32, 'back', south=False)
    with cover(None):
        _papered(m, st, v, W, H)
    return m


def _floor(m, st, v, W, H, rng):
    blk(m, 0, 0, -3, W - 4, H - 4, 3.4, stone('#8b8f99'), 0.8, 'found')
    y, r = -H / 2 + 18, 0
    while y < H / 2 - 3:  # floor boards
        x = -W / 2 + 4
        while x < W / 2 - 5:
            L = min(rng.uniform(34, 70), W / 2 - 4 - x)
            if L > 3:
                c = rng.choice(st['floor'])
                blk(m, x + L / 2, y, 0.2, L - 0.5, 8.9, 1.6, mat(c, rough=0.7, spec=0.2, grain=(dark(c, 0.35), 0.35, 'x', 0.6), ao=0.45, ao_dist=4), 0.35, '~pl%d' % r)
                r += 1
            x += L
        y += 9.2
    rx, ry = W * 0.21, H * 0.15  # a rug, a bit crooked
    rug = mat(st['rug'], rough=0.95, spec=0.05, mottle=0.5, mottle_scale=0.1, ao=0.2, bump=0.5, bump_scale=1.4)
    rug2 = mat(st['rug2'], rough=0.95, spec=0.05, mottle=0.4, ao=0.2, bump=0.5, bump_scale=1.4)
    M = T(P(0, 10, 0)) @ R('Z', 7 - v * 6)
    for k, (s, ma, u) in enumerate(((1.0, rug, 1.9), (0.82, rug2, 2.3), (0.72, rug, 2.6), (0.32, rug2, 2.9))):
        if v == 1:
            m.add(lathe_mesh([(0, 0), (1, 0), (1, 0.5), (0, 0.5)], 48), ma, M @ T(0, 0, u) @ S(rx * s, ry * s * KY * 1.1, 1), '~rug%d' % k)
        else:
            m.add(box_mesh(rx * 2 * s, ry * 2 * s * KY, 0.7, 0.2), ma, M @ T(0, 0, u), '~rug%d' % k)
    for i in range(9):  # debris
        x, y = rng.uniform(-W / 2 + 42, W / 2 - 42), rng.uniform(-H / 2 + 62, H / 2 - 40)
        q = rng.random()
        if q < 0.4:
            m.box(P(x, y, 2.6), (rng.uniform(5, 8), rng.uniform(6, 9), 0.3), mat('#fff8e6', ao=0.1, rough=0.9), 0.05, R('Z', rng.uniform(0, 90)), '~pp%d' % i)
        elif q < 0.7:
            m.box(P(x, y, 3.0), (rng.uniform(10, 17), 2.6, 1.4), wood('#8d5a31', 'x'), 0.4, R('Z', rng.uniform(0, 180)), '~sp%d' % i)
        else:
            s = rng.uniform(1.6, 3.0)
            m.add(hull_mesh(i + 80, 12, 0.12, (1, 1, 0.8), 0.2), stone('#b4b0a6'), T(P(x, y, 2 + s * 0.4)) @ S(s), '~db%d' % i)
    m.ball(P(-W * 0.16, H * 0.2, 1.5), (9, 7, 0.7), mat('#8c2b34', rough=0.4, ao=0, mottle=0.4), '~stain', n=3)


def _papered(m, st, v, W, H):
    """The back wall from the inside: wallpaper, skirting and two crooked pictures."""
    yb = -H / 2 + 32
    pa = mat(st['paper'], rough=0.9, spec=0.1, ao=0.5, ao_dist=9, stripes=(light(st['paper'], 0.35), 0.11, 0.3, 'x') if v != 1 else None, mottle=0.3, mottle_scale=0.06)
    blk(m, 0, yb, 0, W - 62, 1.4, 31, pa, 0.3, 'paper')
    blk(m, 0, yb + 0.8, 0, W - 62, 1.6, 4.4, wood(st['trim'], 'x'), 0.4, 'skirt')
    for sx, (fw, fh, c1, c2) in zip((-1, 1), ((15, 12, '#8fd0ff', '#5fb35a'), (12, 14, '#ffcf8a', '#c9423e'))):
        x = sx * (W / 2 - 74)
        m.box(P(x, yb + 1.6, 19), (fw, 1.6, fh), gold('#e0a83a'), 0.6, R('Y', sx * 5), 'pic%d' % sx)
        m.box(P(x, yb + 2.4, 19), (fw - 3.4, 1.0, fh - 3.4), mat(c1, ao=0.1), 0.1, R('Y', sx * 5), '~pi%d' % sx)
        m.box(P(x, yb + 2.7, 17), (fw - 3.4, 1.0, (fh - 3.4) * 0.4), mat(c2, ao=0.1), 0.1, R('Y', sx * 5), '~pj%d' % sx)


def house_side(v, n):
    m = Model()
    wall_block(m, STYLE[v], v, 0, 0, 32, n * 32 + 0.02, 'side')
    return m


def house_front(v, n, door_right):
    """`n` tiles of front wall; the door opening is on its right or left."""
    m = Model()
    st = STYLE[v]
    W = n * 32
    wall_block(m, st, v, 0, 0, W, 32, 'fr')
    s = 1 if door_right else -1
    tr = wood(st['trim'])
    blk(m, s * (W / 2 - 2.6), 0, 0, 5.4, 33.4, WH + 1.2, tr, 0.8, 'jamb')
    if v == 0 and 'clad' not in st:
        blk(m, -s * (W / 2 - 2.6), 15.6, 0, 5.2, 2.2, WH - 2, tr, 0.7, 'cn')
    WINDOW.get(st.get('window'), window)(m, st, -s * 5, 16.2, boarded=v != 1 or door_right, broken=v == 2)
    # weeds and a lamp by the door
    m.ball(P(s * (W / 2 - 9.6), 18.6, 24), (2.4, 2.4, 3.0), glow('#ffe7a0', 0.9), 'lamp', n=3)
    m.box(P(s * (W / 2 - 9.6), 17.2, 27.6), (5.0, 4.4, 1.6), ink_mat('#2b3142'), 0.5, None, 'lampc')
    for i in range(3 + n):
        grass(m, -W / 2 + 6 + i * (W - 16) / (2 + n), 17 + (i % 2) * 2, 6 + (i * 37 % 3), i)
    return m


def house_roof(v, tw, th):
    m = Model()
    st = STYLE[v]
    W, H = tw * 32 + 10, th * 32 + 8
    half = H / 2 * KY
    rise = 42
    L = math.hypot(half, rise)
    ang = math.degrees(math.atan2(rise, half))
    rng = random.Random(v * 5 + tw + th * 3)
    with cover(None):
        und = mat('#3b2a26', rough=0.9, ao=0.3)
    tile_w, row_h = (10.4, 9.4) if v != 1 else (12.6, 8.4)
    cols = [mat(c, rough=0.72, spec=0.25, mottle=0.4, mottle_scale=0.15, ao=0.5, ao_dist=4, wear=st.get('wear', 0.35), grain=(dark(c, 0.3), 0.4, 'y', 0.35) if v == 2 else None) for c in st['roof']]
    moss = mat(st.get('odd', '#7fae4e'), rough=0.95, ao=0.3, mottle=0.4)  # the odd tile out
    eave = WH - 3.0
    for s in (-1, 1):  # 1 = the slope facing us
        F = T(0, -s * half, eave) @ (Matrix.Identity(4) if s > 0 else R('Z', 180)) @ R('X', ang)  # local +y runs up the slope
        m.push(F)
        m.box((0, L / 2, -1.6), (W - 3, L, 2.4), und, 0.3, None, 'und%d' % s)
        nr, nc = int(L // row_h) + 1, int(round(W / tile_w))
        tw_ = W / nc
        hx, hy = (W * 0.2, L * 0.44) if s > 0 else (-W * 0.24, L * 0.5)
        for r in range(nr):
            off = tw_ / 2 if r % 2 and v != 0 else 0
            for c in range(nc + (1 if off else 0)):
                x = -W / 2 + tw_ * (c + 0.5) - off
                x0, x1 = max(-W / 2, x - tw_ / 2), min(W / 2, x + tw_ / 2)
                if x1 - x0 < 2:
                    continue
                y = r * row_h
                if y > L - 2:
                    continue
                dd = ((x - hx) / (W * 0.11)) ** 2 + ((y + 4 - hy) / (L * 0.15)) ** 2
                if s > 0 and dd < 1 + rng.uniform(-0.3, 0.3):
                    continue  # the hole
                ma = moss if rng.random() < 0.035 else rng.choice(cols)
                tilt = R('Z', rng.uniform(-2.5, 2.5) if rng.random() < 0.2 else 0)
                M = T((x0 + x1) / 2, y + row_h * 0.62, 1.4) @ R('X', -7) @ tilt
                if v == 0:  # round clay tiles
                    m.add(soft_mesh(0.75, 0.6), ma, M @ S((x1 - x0) / 2 + 0.1, row_h * 0.72, 2.7), '~rw%d%d' % (s, r))
                else:
                    m.add(box_mesh(x1 - x0 - 0.5, row_h * 1.34, 2.0, 0.6), ma, M, '~rw%d%d' % (s, r))
        if s > 0:  # rafters showing in the hole
            for q in (-0.05, 0.03):
                m.box((hx + W * q, hy, -0.2), (3.4, L * 0.34, 2.4), wood('#8d5a31', 'y'), 0.5, None, 'raf%d' % (q * 100))
            m.box((hx, hy + L * 0.02, 1.2), (W * 0.24, 3.4, 2.0), wood('#a56c3a', 'x'), 0.5, R('Z', 8), 'raf')
        tr = wood(st['trim'], 'y')
        for sx in (-1, 1):
            m.box((sx * (W / 2 + 0.6), L / 2, 1.4), (4.6, L + 2, 5.2), tr, 0.8, None, 'barge%d%d' % (s, sx))
        if s > 0:
            m.box((0, 0.6, 0.6), (W + 4, 3.6, 5.4), wood(st['trim'], 'x'), 0.8, None, 'fascia')
        m.pop()
    ridge = mat(st['ridge'], rough=0.65, spec=0.3, ao=0.4, wear=0.4)
    n = int(W // 13)
    for i in range(n):
        x = -W / 2 + (i + 0.5) * W / n
        m.cyl((x - W / n / 2 + 0.3, 0, eave + rise + 1.4), (x + W / n / 2 + 0.9, 0, eave + rise + 1.4), 4.4, 4.0, ridge, 0.8, 'rg%d' % i)
    # chimney
    cx, cy = -W / 2 + 34, -H * 0.12
    for u in range(4):
        blk(m, cx, cy, eave + 20 + u * 7.2, 19 - (u % 2) * 0.8, 14, 7.0, stone(['#c9785a', '#bd6c50'][u % 2], mottle=0.4), 0.8, 'ch%d' % u)
    blk(m, cx, cy, eave + 48, 23, 17, 4.0, stone('#a7b0c0'), 1.0, 'cht')
    blk(m, cx, cy, eave + 51.2, 13, 9, 1.2, ink_mat('#1f2533'), 0.2, 'chh')
    if v == 1:  # a little attic window
        blk(m, W * 0.24 - 60 if tw == 6 else 0, H * 0.2, eave + 10, 26, 13, 24, mat('#f4f7fa', rough=0.7, ao=0.4), 1.0, 'dorm')
        dx = W * 0.24 - 60 if tw == 6 else 0
        blk(m, dx, H * 0.2 + 7, eave + 17, 15, 1.6, 13, mat('#31465c', rough=0.15, spec=0.8, ao=0.2), 0.4, 'dw')
        blk(m, dx, H * 0.2 + 7.6, eave + 17, 1.6, 1.6, 13, mat('#f4f7fa', ao=0.2), 0.3, 'dwc')
        for sx in (-1, 1):
            m.box(P(dx + sx * 7.6, H * 0.2 + 0.8, eave + 38), (20, 24, 3.0), cols[0], 0.8, R('Y', sx * 38), 'dr%d' % sx)
    return m


# ---- ground details (painted into the terrain) -----------------------------------------------------
def decal(name):
    m = Model()
    k, i = name.rstrip('0123456789'), int(name[-1])
    if k == 'tuft':
        grass(m, 0, 0, 10 + i * 1.6, i, col=['#4c9f38', '#5fb344', '#83cc58', '#6fbd4b'][i])
        grass(m, 4.4, 1.0, 7, i + 1, col=['#6fbd4b', '#83cc58', '#5fb344', '#4c9f38'][i])
    elif k == 'flower':
        c = ['#ffffff', '#ffd84a', '#ff8fc0', '#a99bff'][i]
        for q, (x, y, s) in enumerate(((0, 0, 1), (6.4, 2.6, 0.8), (-5.4, 3.0, 0.75))):
            m.limb(P(x, y, 0), P(x + 0.6, y, 5.4 * s), 0.4, 0.35, mat('#3f8f36', ao=0.1), '~st%d' % q)
            for z in range(6):
                a = TAU * z / 6 + q
                m.ball(P(x + 0.6, y, 6.2 * s) + Vector((2.0 * s * math.cos(a), 2.0 * s * math.sin(a), 0)), (1.35 * s, 1.35 * s, 0.7 * s), mat(c, ao=0.15, rough=0.7), '~f%d' % q, n=2)
            m.ball(P(x + 0.6, y, 6.8 * s), 1.15 * s, mat('#ffa92e' if i != 1 else '#c9692a', ao=0), '~c%d' % q, n=2)
        grass(m, -1, 2, 6, i)
    elif k == 'mush':
        for q, (x, y, s) in enumerate(((0, 0, 1), (5, 2.4, 0.62))):
            m.soft(P(x, y, 2.4 * s), (1.6 * s, 1.6 * s, 2.8 * s), mat('#fff1dc', ao=0.3), 0.8, 0.9, line='s%d' % q)
            m.soft(P(x, y, 5.2 * s), (4.2 * s, 4.2 * s, 2.6 * s), mat(['#ef4b3f', '#d9a05a'][i], rough=0.4, ao=0.3), 0.9, 0.95, flat=0.7, line='c%d' % q)
            for a in (0.3, 2.2, 4.4):
                m.ball(P(x, y, 6.8 * s) + Vector((2.2 * s * math.cos(a), 2.2 * s * math.sin(a), 0)), 0.75 * s, mat('#ffffff', ao=0), '~d', n=2)
        grass(m, -3.4, 1.6, 5, i)
    elif k == 'stone':
        pebbles_ring(m, i * 9 + 1, 2 + i, 0, 5 + i, ('#a3aebf', '#b9c2cf', '#93a0b2'))
    elif k == 'pebble':
        pebbles_ring(m, i * 9 + 5, 3, 0, 6, ('#c2a27c', '#d1b38c', '#a98a66'))
    elif k == 'stick':
        m.tube([P(-8, 1, 1), P(-2, -0.6, 1.4), P(4, 0.8, 1.2), P(9, -1, 1)], [0.9, 1.1, 0.9, 0.5], wood('#8d5a31', 'x'), 'st')
        m.limb(P(-1, -0.4, 1.4), P(3, -4.6, 1.2), 0.7, 0.4, wood('#8d5a31', 'x'), 'st')
    elif k == 'leaf':
        rng = random.Random(i)
        for q in range(5):
            x, y = rng.uniform(-8, 8), rng.uniform(-6, 6)
            m.prism([(0, -2.6), (1.7, -0.6), (1.2, 1.6), (0, 3.0), (-1.2, 1.6), (-1.7, -0.6)], 0.4, mat(['#f08a2c', '#e4553c', '#ffbe4a'][q % 3], ao=0.1), T(P(x, y, 0.4)) @ R('Z', rng.uniform(0, 360)) @ R('X', 14), 0.1, '~l%d' % q)
    elif k == 'bone':
        b = bone_mat()
        m.limb(P(-5.4, 0, 1.4), P(5.4, 1.4, 1.4), 1.15, 1.15, b, 'b')
        for x, y in ((-5.8, -1.2), (-5.8, 1.2), (5.8, 0.2), (5.8, 2.6)):
            m.ball(P(x, y, 1.4), 1.6, b, 'b', n=3)
    elif k == 'clover':
        for q, (x, y) in enumerate(((0, 0), (5, 1.4), (2, 4), (-4, 3))):
            for z in range(3):
                a = TAU * z / 3 + q
                m.ball(P(x, y, 1.4) + Vector((1.5 * math.cos(a), 1.5 * math.sin(a), 0)), (1.55, 1.55, 0.6), mat(['#7ccf5c', '#8fdc6a'][q % 2], ao=0.2), '~c%d' % q, n=2)
    return m


DECALS = ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'flower0', 'flower1', 'flower2', 'flower3', 'mush0', 'mush1', 'stone0', 'stone1', 'stone2', 'pebble0', 'pebble1', 'stick0', 'leaf0', 'leaf1', 'bone0', 'clover0']
