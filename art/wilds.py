"""
The two hardest maps: the Rotten Swamp and the Burning Lands, in the manner of themes.py (which reads them in at its end).
"""
import themes as TH
import world as W
from themes import *

# ---- swamp -----------------------------------------------------------------------------------------
MOSS = '#5d7f41'
MUD = '#5d4a39'
BOG_BARK = '#5e5247'


def mud():
    with cover(None):
        return mat(MUD, rough=0.55, spec=0.35, ao=0.4, ao_dist=7, mottle=0.4, mottle_scale=0.14, bump=0.3, bump_scale=0.6)


def bog_bark(c=BOG_BARK):
    return mat(c, rough=0.85, spec=0.15, grain=(dark(c, 0.45), 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.4, bump=0.5, bump_scale=0.5)


def veil_mesh(seed, part, n=11):
    """A hanging string of leaves, from the origin down to z = -1. part 0, 1: its leaves in two shades, 2: the stalk."""
    def f():
        rng = random.Random(seed)
        ph, sw = rng.uniform(0, TAU), rng.uniform(0.05, 0.1)

        def at(t):
            return Vector((sw * math.sin(ph + t * 3.4) * t, sw * 0.6 * math.cos(ph + t * 2.6) * t, -t))
        vs, fs = [], []
        if part == 2:
            for i in range(9):
                p, w = at(i / 8), 0.016 * (1.3 - i / 8)
                vs += [p + Vector((-w, -w, 0)), p + Vector((w, -w, 0)), p + Vector((0, w, 0))]
            for i in range(8):
                b = i * 3
                fs += [(b, b + 3, b + 4, b + 1), (b + 1, b + 4, b + 5, b + 2), (b + 2, b + 5, b + 3, b)]
        else:
            for i in range(n * 2):
                t = 0.05 + 0.93 * (i // 2 + 0.5 * (i % 2)) / n
                s = 1 if i % 2 else -1
                if (i // 2 + i) % 3 == 0 and part == 0 or (i // 2 + i) % 3 != 0 and part == 1:
                    continue
                p = at(min(1, t))
                L = (0.17 if t < 0.86 else 0.12) * rng.uniform(0.85, 1.2)
                d = Vector((s * rng.uniform(0.5, 0.85), rng.uniform(-0.75, 0.15), -1)).normalized()
                e = Vector((0, 0, 1)).cross(d).normalized() * L * 0.3
                b = len(vs)
                vs += [p, p + d * L * 0.45 + e, p + d * L, p + d * L * 0.45 - e, p + d * L * 0.45 + Vector((0, -0.03, 0.01))]
                fs += [(b, b + 1, b + 4), (b + 1, b + 2, b + 4), (b + 2, b + 3, b + 4), (b + 3, b, b + 4)]
        me = kit.bpy.data.meshes.new('veil')
        me.from_pydata(vs, [], fs)
        return me
    return kit._cache(('veil', seed, part, n), f)


def veil(m, p, L, cols, seed, wide=1.0, line='~ve'):
    M = T(p) @ R('Z', (seed * 47) % 360 if wide < 1 else (seed * 13) % 40 - 20) @ S(L * wide, L * wide, L)
    for k, c in ((0, cols[0]), (1, cols[1]), (2, cols[2])):
        m.add(veil_mesh(seed % 7, k), mat(c, rough=0.75, spec=0.15, ao=0.4, ao_dist=6), M, line)


def moss_beard(m, p, L, seed, c=('#8a9a6a', '#a7b584', '#66754f'), r=1.0):
    """Grey-green moss hanging from a branch."""
    rng = random.Random(seed)
    for i in range(4):
        q = Vector(p) + Vector((rng.uniform(-2.4, 2.4) * r, rng.uniform(-1.4, 1.4) * r, 0))
        l_ = L * rng.uniform(0.55, 1.0)
        m.tube([q + Vector((0, 0, 0.6)), q + Vector((rng.uniform(-0.8, 0.8), 0, -l_ * 0.5)), q + Vector((rng.uniform(-1.2, 1.2), 0, -l_))], [1.5 * r, 1.25 * r, 0.2], mat(c[i % 3], rough=0.95, ao=0.4, ao_dist=5), '~mb%d' % (seed % 9), 7)


def shroom(m, p, s, c, k=0, glowing=0.35, line='sh', spots='#fff3dc', tall=1.0):
    """A mushroom of height about 8 s."""
    p = Vector(p)
    h = 5.4 * s * tall
    m.add(lathe_mesh([(0, 0), (1.7, 0), (1.25, 1.6), (1.05, 4), (1.3, 5.6), (0, 5.6)], 18), mat('#e9dfc4', rough=0.7, ao=0.45, ao_dist=3 * s, emit=0.0), T(p) @ S(s, s, s * tall), line + 's%d' % k)
    cap = mat(c, rough=0.35, spec=0.5, ao=0.35, ao_dist=4 * s, emit=glowing, emit_color=c)
    m.add(lathe_mesh([(0, 0.2), (3.7, 0), (4.3, 0.5), (3.9, 1.9), (2.4, 3.2), (0, 3.8)], 28, 3), cap, T(p + Vector((0, 0, h - 0.5 * s))) @ R('Y', (k % 3 - 1) * 5) @ S(s), line + 'c%d' % k)
    for i, (a, q) in enumerate(((0.4, 0.55), (2.0, 0.7), (3.7, 0.62), (5.0, 0.72), (4.4, 0.15))):
        u = 3.75 * math.cos(q * 1.35)
        m.ball(p + Vector((0, 0, h - 0.5 * s)) + Vector((3.7 * q * math.cos(a + k), 3.7 * q * math.sin(a + k), 0.5 + u * 0.88)) * s, (0.62 * s, 0.62 * s, 0.34 * s), mat(spots, ao=0, rough=0.6, emit=glowing * 0.8, emit_color=spots), '~' + line + 'd%d' % k, n=2)


def reed(m, x, y, h, k=0, head=True, c='#7d9a4c'):
    """One bulrush."""
    lean = ((k * 37) % 11 - 5) * 0.022
    a, b = P(x, y, 0), P(x, y, 0) + Vector((lean * h, 0, h))
    m.limb(a, b, 0.75, 0.5, mat(c, rough=0.7, ao=0.3), '~rs%d' % k)
    if head:
        q = a + (b - a) * 0.72
        m.limb(q, a + (b - a) * 0.94, 1.75, 1.6, mat('#6f452c', rough=0.95, ao=0.3, bump=0.4), 'rh%d' % k)


def blades(m, x, y, h, seed, n=9, c=('#7f9f4e', '#a3bf64'), line='~bl'):
    for i in range(2):
        m.add(tuft_mesh((seed + i) % 6, n, 1.0, 0.42, 0.085, 0.6, 0.3), mat(c[i], rough=0.7, ao=0.35, ao_dist=5), T(P(x + i * 1.6, y + i, 0)) @ R('Z', seed * 61 + i * 90) @ S(h * 0.9, h * 0.9, h), line)


def swamp_trunk(kind):
    m = Model()
    if kind == 'shroom':
        st = mat('#ddd2b4', rough=0.75, spec=0.2, ao=0.55, ao_dist=7, grain=('#a08f74', 0.3, 'z', 0.55), mottle=0.3)
        m.add(lathe_mesh([(0, 0), (9.4, 0), (8.0, 4), (6.2, 13), (5.4, 30), (6.2, 46), (0, 48)], 30, 3), st, None, 'trunk')
        m.add(lathe_mesh([(5.6, 0), (10.6, -3.4), (11.2, -2.6), (6.0, 1.4)], 40, 2), mat('#efe6cd', rough=0.7, ao=0.4), T(0, 0, 27), 'ring')  # its collar
        for i, (x, y, s, c) in enumerate(((-12, 5, 1.1, '#3fb8a8'), (11.5, 7, 0.85, '#3fb8a8'), (6, 12, 0.6, '#b46fd0'))):
            shroom(m, P(x, y, 0), s, c, i)
        blades(m, -5, 10, 8, 2)
        return m
    c = BOG_BARK if kind == 'willow' else '#51465a'
    bark = bog_bark(c)
    n, H, r = (7, 42, 6.6) if kind == 'willow' else (6, 30, 5.4)

    def build():  # stilt roots like those of a mangrove
        p = [(lathe_mesh([(0, 0), (r * 1.25, 0), (r * 1.12, 4), (r * 0.92, 10), (r * 0.76, 24), (r * 0.64, H), (0, H)], 24), Matrix.Identity(4))]
        for i in range(n):
            a = TAU * i / n + 0.35
            d = Vector((math.cos(a), math.sin(a), 0))
            out = 13.5 + (i % 3) * 2.6
            p.append((tube_mesh([d * r * 0.4 + Vector((0, 0, 14)), d * out * 0.55 + Vector((0, 0, 9.4)), d * out * 0.9 + Vector((0, 0, 3.4)), d * (out + 3.4) + Vector((0, 0, -1))], [3.1, 2.7, 2.0, 0.9], 10), Matrix.Identity(4)))
        return p
    m.add(fused('bogtrunk' + kind, build, 0.7, 4), bark, None, 'trunk')
    if kind == 'willow':
        for i, (x, y, s) in enumerate(((-15, 7, 0.8), (13, 10, 0.62))):
            shroom(m, P(x, y, 0), s, '#d9a05a', i, 0.0)
        for i, (a, u) in enumerate(((-1.5, 15), (-1.1, 20.5), (-1.75, 25))):  # brackets on the bark
            d = Vector((math.cos(a), math.sin(a), 0)) * 5.2
            m.soft(d + Vector((0, 0, u)), (4.0 - i * 0.5, 3.2, 1.2), mat('#e0a964', rough=0.7, ao=0.4), 0.9, 0.9, line='bk%d' % i)
    else:
        for i, (a, u, s) in enumerate(((-1.9, 12, 0.72), (-1.2, 17.5, 0.6), (-1.6, 23, 0.5))):
            d = Vector((math.cos(a), math.sin(a), 0)) * 4.8
            shroom(m, d + Vector((0, 0, u)), s, '#4fd8c0', i, 0.9)
    blades(m, -12, 8, 9, 1)
    blades(m, 11, 9, 7, 3)
    return m


W_LEAF = [('#5c8a4e', '#8bb35c', '#3d6a4a'), ('#6b8f3f', '#a3b84e', '#486c39')]


def swamp_canopy(name):
    m = Model()
    kind, look = name[:-1], int(name[-1])
    if kind == 'willow':
        cols = W_LEAF[look]
        rng = random.Random(4 + look)
        clumps = [(13.5 * math.cos(TAU * i / 6 + look * 0.4), 11 * math.sin(TAU * i / 6 + look * 0.4), 62 + 2 * (i % 2), 10.4) for i in range(6)] + [(3, 1, 71, 11.0), (-6, 0, 69, 9.4)]
        ring = 21
        for i in range(ring):  # the leaves hang down all round
            a = TAU * i / ring + 0.1
            d = (28.5, 23.0, 26.0)[i % 3]
            L = (37, 46, 30)[i % 3] * rng.uniform(0.9, 1.1) * (0.72 if math.sin(a) < -0.6 else 1 if math.sin(a) < 0.5 else 0.8)
            o = Vector((math.cos(a), 0.8 * math.sin(a), 0))
            top = o * d + Vector((0, 0, 60 - (i % 3) * 2))
            c = (cols, (mix(cols[0], cols[2], 0.45), cols[0], cols[2]), (mix(cols[0], cols[1], 0.4), cols[1], cols[0]))[i % 3]
            leaf_ball(m, top + Vector((o.x * 1.6, 0, 4 - L * 0.5)), 5.0, c, i + look * 3, '~dr%d' % i, 64, 0.5, 0.2, L / 10)
            for k in range(2):  # its loose ends
                veil(m, top + Vector((o.x * 1.6 - math.sin(a) * (k * 4 - 2), -1.5, 4 - L * 0.62)), L * (0.52 - 0.1 * k), (c[1], c[0], c[0]), i * 3 + k, 0.9, '~dr%d' % i)
        for i, (x, y, u, r) in enumerate(clumps):
            leaf_ball(m, P(x, y, u), r * rng.uniform(0.95, 1.07), cols if i % 3 else (mix(cols[0], cols[1], 0.4), cols[1], cols[0]), i + look * 5, '~c%d' % i)
        return m
    if kind == 'gnarl':
        bark = bog_bark('#51465a')
        tips = branches(m, 33 + look * 8, (0, 0, 27), 4.6, 21, bark, 3, 1.12, 0.4)
        for i, (e, r, k) in enumerate(tips):
            if (i + look) % 3 == 0 and e.z > 34:
                moss_beard(m, e, 15 if k else 10, i)
        if look:  # an owl looks down
            e = max((t for t in tips if t[2] == 1), key=lambda t: t[0].z)[0] + Vector((0, -1, 1))
            br, li = mat('#8a6a52', rough=0.85, ao=0.4, mottle=0.4), mat('#e3cda6', rough=0.85, ao=0.3)
            m.soft(e + V(0, 0, 6.4), (5.2, 4.6, 6.6), br, 0.92, 0.92, line='ob')
            m.soft(e + V(0, 3.4, 5.4), (3.6, 2.0, 4.6), li, 0.92, 0.92, line='~ow')
            m.soft(e + V(0, 0.8, 14.2), (5.0, 4.4, 4.2), br, 0.9, 0.9, line='oh')
            for sx in (-1, 1):
                m.ball(e + V(sx * 2.2, 4.2, 14.4), (2.4, 1.2, 2.4), li, '~of%d' % sx, n=3)
                m.ball(e + V(sx * 2.2, 5.2, 14.4), 1.5, glow('#ffd23a', 1.3), '~oe%d' % sx, n=3)
                m.ball(e + V(sx * 2.2, 6.4, 14.4), 0.7, ink_mat(), '~op%d' % sx, n=2)
                m.add(lathe_mesh([(0, 0), (1.5, 0), (0, 3.8)], 8), br, T(e + V(sx * 3.4, 0.6, 16.6)) @ R('Y', sx * 22), 'oh')
                m.soft(e + V(sx * 4.6, 0, 6.6), (1.6, 3.6, 5.4), mat('#6e523f', rough=0.85, ao=0.4), 0.9, 0.9, rot=R('Y', sx * -8), line='og%d' % sx)
            m.add(lathe_mesh([(0, 0), (1.1, 0), (0, 2.4)], 8), mat('#ffb43a', ao=0.1), aim_matrix(e + V(0, 5.0, 13.4), e + V(0, 7, 11.4)), '~ok')
        return m
    # a giant mushroom
    c, rim, spot = (('#2fa79a', '#7fe6cf', '#d8fff0'), ('#9a55c4', '#d79bf2', '#ffe9ff'))[look]
    top = 47 - look * 3
    cap = mat(c, rough=0.35, spec=0.5, ao=0.4, ao_dist=9, emit=0.22, emit_color=c, mottle=0.35, mottle_scale=0.06)
    prof = [(0, 1.0), (24, 0), (33, -2.0), (35, -0.4), (33.4, 3.2), (25.4, 8.0), (13.6, 11.4), (0, 12.6)] if not look else [(0, 1), (18, -1), (27, -5.0), (29.4, -3.6), (26.0, 1.6), (17.4, 9.4), (10.6, 19.6), (0, 33)]
    m.add(lathe_mesh(prof, 56, 4), cap, T(0, 0, top), 'cap')
    m.add(lathe_mesh([(5, 0), (prof[2][0] * 0.98, prof[2][1] - 0.6), (prof[2][0] * 0.93, prof[2][1] - 5.0), (prof[2][0] * 0.5, prof[2][1] - 9), (5, -10)], 56, 2), mat(rim, rough=0.6, ao=0.3, emit=0.9, emit_color=rim, stripes=None), T(0, 0, top + 0.6), 'gills')
    for i in range(30):  # its gills, seen from below at the front
        a = -math.pi * i / 29
        q0, q1 = prof[2][0] * 0.94, prof[2][0] * 0.5
        d = Vector((math.cos(a), math.sin(a), 0))
        m.limb(d * q0 + Vector((0, 0, top + prof[2][1] - 4.8)), d * q1 + Vector((0, 0, top + prof[2][1] - 8.8)), 0.75, 0.6, mat(mix(rim, c, 0.55), rough=0.7, ao=0.1, emit=0.25, emit_color=c), '~gl%d' % (i % 2))
    rng = random.Random(9 + look)

    def on(r_):  # height of the cap above radius r_
        for (r0, z0), (r1, z1) in zip(prof[4:], prof[5:]):
            if r1 <= r_ <= r0:
                return z0 + (z1 - z0) * (r0 - r_) / (r0 - r1)
        return prof[4][1]
    for i in range(12):  # pale warts
        q = math.sqrt((i + 0.6) / 12)
        a, r_ = i * 2.4 + look, q * prof[4][0] * 0.95
        s = rng.uniform(3.0, 5.2) * (1 - 0.3 * q) * (1 if not look else 0.8 + 0.25 * q)
        nrm = Vector((math.cos(a) * q, math.sin(a) * q, 1.15 - 0.6 * q)).normalized()
        m.add(soft_mesh(0.9, 0.95), mat(spot, rough=0.6, ao=0.2, emit=0.25, emit_color=spot), T(Vector((r_ * math.cos(a), r_ * math.sin(a), top + on(r_) - 0.4))) @ nrm.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ S(s, s, 1.3), '~wt%d' % i)
    for i in range(9):  # threads of slime
        a = -math.pi * (0.06 + 0.88 * i / 8)
        r_ = prof[3][0] * 0.96
        b = Vector((r_ * math.cos(a), r_ * math.sin(a), top + prof[3][1]))
        L = rng.uniform(4, 11)
        m.limb(b, b - Vector((0, 0, L)), 0.9, 0.35, mat(rim, rough=0.2, spec=0.7, emit=0.5, emit_color=rim, ao=0), '~sl%d' % i)
        m.ball(b - Vector((0, 0, L)), 1.0, mat(rim, rough=0.2, spec=0.7, emit=0.5, emit_color=rim, ao=0), '~sl%d' % i, n=2)
    return m


def swamp_rock(look, ore=None):
    m = W.rock(look, ore)
    if look == 0:
        shroom(m, P(-17, 12, 0), 0.8, '#3fb8a8', 0)
    elif look == 2:
        blades(m, 18, 10, 9, 5)
    return m


def flytrap(m, x, y, s, turn, k=0):
    """A plant with teeth."""
    st, gr, li = mat('#5f8a3e', rough=0.6, ao=0.4), mat('#7fae48', rough=0.5, spec=0.35, ao=0.45), mat('#d9486a', rough=0.35, spec=0.5, ao=0.3)
    b = P(x, y, 0)
    h = b + Vector((math.sin(turn) * 3 * s, -2.4 * s, 13 * s))
    m.tube([b, b + Vector((0, 1.6 * s, 6 * s)), h - Vector((0, 0, 2.4 * s))], [1.7 * s, 1.4 * s, 1.3 * s], st, 'fs%d' % k)
    m.push(T(h) @ R('Z', math.degrees(turn)))
    for up in (0, 1):
        m.push(R('X', 34 if up else -20))
        m.soft((0, -2.2 * s, (1.6 if up else -1.4) * s), (6.0 * s, 6.4 * s, 2.7 * s), gr, 0.85, 0.92, line='fh%d%d' % (k, up))
        m.soft((0, -2.8 * s, (0.4 if up else -0.2) * s), (4.9 * s, 5.4 * s, 1.5 * s), li, 0.9, 0.92, line='~fm%d%d' % (k, up))
        for i in range(7):
            a = -math.pi * (0.12 + 0.76 * i / 6)
            p = Vector((5.4 * s * math.cos(a), -2.2 * s + 5.8 * s * math.sin(a), (0.8 if up else -0.6) * s))
            m.add(lathe_mesh([(0, 0), (0.8, 0), (0, 3.1)], 8), mat('#fff3cf', rough=0.5, ao=0.1), aim_matrix(p, p + Vector((math.cos(a) * 0.35, math.sin(a) * 0.35, -1 if up else 1))) @ S(s), '~ft%d%d' % (k, up))
        m.pop()
    m.pop()


def swamp_bush(look):
    m = Model()
    rng = random.Random(look + 12)
    if look == 0:  # bulrushes
        for i in range(8):
            blades(m, rng.uniform(-13, 11), rng.uniform(-3, 8), rng.uniform(17, 24), i, 7, ('#8aa851', '#b3cc6c'), '~b%d' % (i % 4))
        for i in range(8):
            reed(m, -13 + i * 3.8, rng.uniform(-3, 7), rng.uniform(23, 34), i)
    elif look == 1:  # it bites
        for i in range(9):  # broad leaves
            a = TAU * i / 9 + 0.2
            d = Vector((math.cos(a), math.sin(a) * 0.8, 0.42)).normalized()
            m.add(lathe_mesh([(0, 0), (2.4, 1.6), (4.0, 9), (2.6, 14), (0, 18)], 14), mat(['#4f7f48', '#6a9a50'][i % 2], rough=0.55, spec=0.3, ao=0.45, ao_dist=5), aim_matrix(Vector((0, 0, 1.6)), Vector((0, 0, 1.6)) + d) @ S(1, 0.36, 1), 'lf%d' % i)
        flytrap(m, -5.6, -1, 1.15, -0.45, 0)
        flytrap(m, 7.4, 1, 0.95, 0.5, 1)
        flytrap(m, 0.6, 7.4, 0.72, 0.05, 2)
    else:  # a dark shrub full of glowing berries
        m.merge(W.bush(2, ('#4d7a58', '#77a566', '#335a48')))
        for i, (x, y, u) in enumerate(((-11, 5, 11), (4, 9, 11.5), (11, 5, 13), (-3, 3, 20), (6, -1, 19), (-6, 10, 7), (-7, 0, 17), (12, 9, 7))):
            m.ball(P(x, y + 3.4, u), 2.0, mat('#c98bff', rough=0.3, spec=0.5, ao=0.1, emit=0.7, emit_color='#a65cf0'), '~by%d' % i, n=3)
    return m


def barrel(m, x, y, u, r, h, c, line, lid=True, band=None):
    w, b = wood(c, 'z'), band or steel('#7d8a8c')
    m.add(lathe_mesh([(0, 0), (r * 0.84, 0), (r, h * 0.5), (r * 0.84, h), (0, h)], 30, 2), w, T(P(x, y, u)), line)
    for q in (0.14, 0.86):
        m.add(torus_mesh(r * 0.9, r * 0.085, 36, 8), b, T(P(x, y, u + h * q)), line + 'b%d' % (q * 10))
    if lid:
        m.cyl(P(x, y, u + h - 0.6), P(x, y, u + h + 0.5), r * 0.74, r * 0.74, wood(light(c, 0.18), 'x'), 0.3, line + 'l')


def swamp_crate(look, opened):
    m = Model()
    if look == 0:  # barrels
        barrel(m, -5, -2, 0, 9.4, 22, '#8a6644', 'b0', not opened)
        barrel(m, 9.5, 3, 0, 6.4, 14, '#9c7650', 'b1')
        if opened:
            m.cyl(P(-5, -2, 20.6), P(-5, -2, 21.8), 7.2, 7.2, ink_mat('#241c1a'), 0.2, 'in')
            for i in range(6):
                m.ball(P(-5 + 3.6 * math.cos(i * 1.1), -2 + 3.2 * math.sin(i * 1.1), 22), 1.6, gold(), '~cn%d' % i, n=3)
            m.cyl(P(-14.6, 9, 6.4), P(-12.4, 8.2, 6.8), 7.2, 7.2, wood('#a88058', 'x'), 0.4, 'ld')
    elif look == 1:  # a chest from the bottom of the bog
        chest(m, opened, '#6f6a4c', steel('#8a9c94'))
    else:  # a fisherman's cupboard
        m.merge(W.crate(1, opened))
        m.add(torus_mesh(5.2, 1.0, 30, 8), mat('#d9c39a', rough=0.9, ao=0.3), T(P(8, 0.5, 35.4)), 'rope')
        m.add(torus_mesh(4.4, 1.0, 30, 8), mat('#c9b288', rough=0.9, ao=0.3), T(P(8, 0.5, 37.0)), 'rope')
    return m


def swamp_lamp(look):
    """A crooked branch with a jar of fireflies."""
    m = Model()
    w = bog_bark('#6a5646')
    path = curve([(0, 0, -1), (-1.6, 0, 12), (1.2, 0, 26), (0.2, 0, 40), (6, 0, 47), (13, 0, 46)], 4) if not look else curve([(0, 0, -1), (-1.6, 0, 11), (1.6, 0, 21), (3, 0, 25)], 4)
    m.tube(path, lerp_list([3.0, 2.7, 2.3, 1.9, 1.4, 0.9] if not look else [3.0, 2.8, 2.5, 2.2], len(path)), w, 'post')
    m.limb((0.6, 0, 28), (-6, 0.6, 36), 1.3, 0.6, w, 'post')
    if not look:
        gl = mat('#d9ff9a', rough=0.08, spec=0.9, ao=0.1, emit=1.1, emit_color='#c8f56a')
        m.limb((12.6, 0, 46), (12.6, 0, 41), 0.45, 0.45, mat('#d9c39a', ao=0.1), '~st')
        m.add(lathe_mesh([(0, 0), (4.6, 0), (5.4, 1.4), (5.4, 8.0), (3.4, 10.0), (3.4, 11.4), (0, 11.4)], 28, 2), gl, T(12.6, 0, 29.6), 'jar')
        m.cyl((12.6, 0, 40.4), (12.6, 0, 42), 3.9, 3.9, wood('#a56c3a', 'x'), 0.4, 'cork')
        for i, (x, u) in enumerate(((10.6, 33), (14.4, 35), (12.2, 37.6), (14.8, 31.8))):
            m.ball((x, -5.3, u), 1.0, glow('#fffbd0', 2.2), '~ff%d' % i, n=2)
    else:
        for i in range(5):  # splinters where it broke, and the jar in pieces
            a = i * 1.26
            m.add(lathe_mesh([(0, 0), (1.0, 0), (0, 5)], 6), wood('#b58a5e'), aim_matrix(Vector((3 + 1.2 * math.cos(a), 1.2 * math.sin(a), 24)), Vector((3.4 + 2.4 * math.cos(a), 2.4 * math.sin(a), 30))), 'spl')
        gl = mat('#cfe8c0', rough=0.06, spec=0.95, ao=0.1, emit=0.1)
        for i, (x, y, a) in enumerate(((11, 8, 20), (15.4, 5, 130), (8, 11, 250))):
            m.prism([(-2.6, -1.8), (2.4, -2.2), (3.2, 1.2), (0.4, 2.6), (-2.4, 1.0)], 0.6, gl, T(P(x, y, 1.2)) @ R('Z', a) @ R('X', 24), 0.1, 'gs%d' % i)
    blades(m, -7, 5, 9, 2)
    blades(m, 6, 6, 7, 4)
    return m


SWAMP_STYLE = [
    dict(clad='boards', wall='#6f7f74', boards=['#74867a', '#677a70', '#80917f'], top='#5b6a5e', trim='#4f3f33', floor=('#8f7452', '#836a4a', '#9b7f5b'), rug='#4f7f6a', rug2='#d9cf9a', roof=('#4a5f66', '#42565d', '#567078'), ridge='#384a51', paper='#9db59a'),
    dict(clad='logs', wall='#7a5f45', top='#66503b', trim='#46372b', floor=('#94714a', '#876642', '#a07c54'), rug='#7a4a6a', rug2='#e2c98a', roof=('#b59a5e', '#a88d52', '#c4a96a'), ridge='#8f7541', paper='#b9a87e'),
    dict(clad='brick', wall='#7f8a78', bricks=['#8c9784', '#7c8876', '#98a28d', '#6f7b6b'], top='#6b7666', trim='#5a4636', floor=('#8a7a62', '#7e6f58', '#968670'), rug='#8a5a3e', rug2='#dcc792', roof=('#6a4f63', '#5f4759', '#775a6f'), ridge='#4d3949', paper='#c0b08a'),
]


def thatch(m, v, tw, th):
    """A roof of reeds, laid in rows, with a hole."""
    st = SWAMP_STYLE[v]
    Wd, H = tw * 32 + 10, th * 32 + 8
    half, rise, eave = H / 2 * KY, 42, WH - 3.0
    L, ang = math.hypot(half, rise), math.degrees(math.atan2(rise, half))
    rng = random.Random(v * 5 + tw + th * 3)
    cols = [mat(c, rough=0.95, spec=0.05, mottle=0.5, mottle_scale=0.2, ao=0.55, ao_dist=5, grain=(dark(c, 0.45), 0.9, 'y', 0.8), bump=0.4) for c in st['roof']]
    tr = wood(st['trim'], 'y')
    for s in (-1, 1):
        m.push(T(0, -s * half, eave) @ (Matrix.Identity(4) if s > 0 else R('Z', 180)) @ R('X', ang))
        with cover(None):
            m.box((0, L / 2, -1.6), (Wd - 3, L, 2.4), mat('#3b2a26', rough=0.9, ao=0.3), 0.3, None, 'und%d' % s)
        hx, hy = (Wd * 0.2, L * 0.46) if s > 0 else (-Wd * 0.24, L * 0.5)
        rows, w = 5, 5.6
        for r in range(rows):
            y = r * L / rows
            x, i = -Wd / 2 + w / 2, 0
            while x < Wd / 2:
                dd = ((x - hx) / (Wd * 0.12)) ** 2 + ((y + 8 - hy) / (L * 0.24)) ** 2
                if s < 0 or dd > 1 + rng.uniform(-0.25, 0.25):
                    hh = L / rows * rng.uniform(1.42, 1.66)
                    m.add(soft_mesh(0.62, 0.7, -0.12), cols[rng.randrange(3)], T(x + rng.uniform(-0.5, 0.5), y + hh * 0.36, 2.0 + r * 0.1) @ R('X', -6) @ R('Z', rng.uniform(-3, 3)) @ S(w * 0.62, hh * 0.62, 2.6), '~th%d%d' % (s, r))
                x += w
                i += 1
        if s > 0:
            for q in (-0.05, 0.03):
                m.box((hx + Wd * q, hy, -0.2), (3.4, L * 0.36, 2.4), wood('#7a5a3c', 'y'), 0.5, None, 'raf%d' % (q * 100))
            m.box((hx, hy + L * 0.02, 1.2), (Wd * 0.24, 3.4, 2.0), wood('#8d6a46', 'x'), 0.5, R('Z', 8), 'raf')
        for sx in (-1, 1):
            m.box((sx * (Wd / 2 + 0.6), L / 2, 1.0), (4.2, L + 2, 4.6), tr, 0.8, None, 'barge%d%d' % (s, sx))
        m.pop()
    n = int(Wd // 15)
    for i in range(n):  # the ridge, tied down with crossed sticks
        x = -Wd / 2 + (i + 0.5) * Wd / n
        m.soft((x, 0, eave + rise + 2.0), (Wd / n * 0.6, 7.4, 4.4), cols[i % 3], 0.85, 0.85, line='~rdg%d' % i)
        if i % 2:
            for sx in (-1, 1):
                m.limb(Vector((x - sx * 4, -8, eave + rise - 3)), Vector((x + sx * 4, 6, eave + rise + 9)), 1.0, 0.9, wood(st['trim']), 'xs%d%d' % (i, sx))
    cx, cy = -Wd / 2 + 34, -H * 0.12
    for u in range(4):
        blk(m, cx, cy, eave + 20 + u * 7.2, 19 - (u % 2) * 0.8, 14, 7.0, stone(['#7f8a78', '#8c9784'][u % 2], mottle=0.4), 0.8, 'ch%d' % u)
    blk(m, cx, cy, eave + 48, 22, 16, 3.6, stone('#99a48e'), 1.0, 'cht')
    blk(m, cx, cy, eave + 50.8, 13, 9, 1.2, ink_mat('#1f2533'), 0.2, 'chh')


def swamp_roof(v, tw, th):
    m = Model()
    Wd, H = tw * 32 + 10, th * 32 + 8
    if v == 1:
        thatch(m, v, tw, th)
    else:
        m.merge(W.house_roof(v, tw, th))
    rng = random.Random(v * 3 + tw + th)
    eave, x, i = WH - 3.0, -Wd / 2 + 8, 0
    while x < Wd / 2 - 6:  # moss hangs over the edge
        if rng.random() < 0.6:
            moss_beard(m, P(x, H / 2 + 1.6, eave + 2.6), rng.uniform(7, 15), i + v * 7, ('#7f9a54', '#9ab56a', '#5f7a44'), 1.3)
        x += rng.uniform(9, 17)
        i += 1
    half = H / 2 * KY
    for i, (q, t, s, c) in enumerate(((-0.33, 0.3, 1.25, '#4fd8c0'), (-0.27, 0.36, 0.85, '#4fd8c0'), (0.4, 0.62, 1.05, '#e0a05a'), (0.06, 0.2, 0.75, '#b46fd0'))):  # mushrooms on it
        if (i + v) % 4 != 3:
            shroom(m, Vector((Wd * q, -half * (1 - t), eave + 42 * t + 2.4)), s, c, i, 0.7 if c != '#e0a05a' else 0.0)
    return m


def swamp_front(v, n, door_right):
    m = W.house_front(v, n, door_right)
    w, s = n * 32, 1 if door_right else -1
    for i in range(n):
        blades(m, -s * (w / 2 - 8 - i * 26), 20, 12 - i, i + v)
    reed(m, -s * (w / 2 - 5), 21, 24, 1)
    reed(m, -s * (w / 2 - 10), 22, 19, 2)
    shroom(m, P(-s * (w / 2 - 20), 21, 0), 0.8, '#3fb8a8', 1)
    return m


def swamp_side(v, n):
    m = W.house_side(v, n)
    for i in range(n * 2):
        blades(m, (-1) ** i * 17.4, -n * 16 + 22 + i * 15, 9 + i % 3, i + v)
    return m


def swamp_base(v, tw, th):
    m = W.house_base(v, tw, th)
    for i, (x, y, w, d) in enumerate(((8, th * 16 - 42, 24, 8), (-tw * 16 + 52, th * 16 - 48, 13, 6))):
        m.soft(P(x, y, 1.7), (w, d * KY, 0.8), mat('#44615a', rough=0.06, spec=0.9, ao=0.1), 0.95, 0.95, line='~in%d' % i)  # rain came in
    with cover(None):
        shroom(m, P(tw * 16 - 48, 4, 2), 0.95, '#b46fd0', 0, 0.6)
        shroom(m, P(tw * 16 - 55, 7, 2), 0.65, '#b46fd0', 1, 0.6)
    return m


def gravestone(m, x, y, k, c, tilt=0.0, w=13.0, h=19.0):
    st = stone(c, wear=0.6, mottle=0.6)
    m.push(T(P(x, y, 2)) @ R('Y', tilt) @ R('X', 5))
    if k % 3 == 0:  # round top
        m.box((0, 0, h * 0.36), (w, 4.6, h * 0.72), st, 1.0, None, 'gv')
        m.cyl((0, 2.3, h * 0.7), (0, -2.3, h * 0.7), w / 2, w / 2, st, 0.9, 'gv')
    elif k % 3 == 1:  # pointed
        m.add(prism_mesh([(-w / 2, 0), (w / 2, 0), (w / 2, h * 0.66), (0, h * 1.02), (-w / 2, h * 0.66)], 4.6, 0.8), st, T(0, 2.3, 0) @ R('X', 90), 'gv')
    else:  # broken off
        m.add(prism_mesh([(-w / 2, 0), (w / 2, 0), (w / 2, h * 0.36), (w * 0.2, h * 0.5), (-w * 0.05, h * 0.42), (-w / 2, h * 0.66)], 4.6, 0.7), st, T(0, 2.3, 0) @ R('X', 90), 'gv')
    ink = mat(dark(c, 0.5), rough=0.9, ao=0)
    if k % 3 != 2:
        m.ball((0, -2.5, h * 0.6), (2.5, 0.7, 2.4), ink, '~gs', n=3)  # a skull cut into it
        m.box((0, -2.5, h * 0.46), (2.6, 1.2, 2.2), ink, 0.3, None, '~gs')
        for sx in (-1, 1):
            m.ball((sx * 1.0, -3.0, h * 0.6), 0.62, st, '~ge%d' % sx, n=2)
    for q in range(2):
        m.box((0, -2.5, h * (0.28 - q * 0.12)), (w * 0.56, 0.8, 0.9), ink, 0.1, None, '~gl')
    m.pop()


def swamp_ruin(look, tall):
    """An old graveyard with what is left of its chapel."""
    m = Model()
    w, h = (64, 128) if tall else (128, 64)
    rng = random.Random(look * 7 + tall + 3)
    c = ['#8d9886', '#958c80', '#7f8c90'][look]
    blk(m, 0, 0, 0, w - 2, h - 2, 2.4, stone(dark(c, 0.16)), 1.2, 'slab')
    n, k = int(w // 16), int(h // 16)
    for i in range(n):
        for j in range(k):
            if rng.random() < 0.62:
                blk(m, -w / 2 + 8 + i * 16, -h / 2 + 8 + j * 16, 1.8, 14.8, 14.8, 1.2, stone(rng.choice([dark(c, 0.08), c, dark(c, 0.2)])), 0.5, '~ft%d%d' % (i, j))
    y = -h / 2 + 7
    top = [30, 34, 40, 42, 40, 33, 24, 12, 6, 10, 20, 28, 34, 36, 30, 24] if w == 128 else [24, 34, 40, 42, 36, 22, 12, 20]
    if look == 1:
        top = top[::-1]
    W.brick_wall(m, -w / 2 + 1, y, w / 2 - 1, y, top, c, 11, 'bn', look)
    nn = int((h - 14) // 8)
    side = [max(0, 30 - i * (52 / nn) + rng.uniform(-3, 3)) for i in range(nn)]
    sx = -1 if look != 1 else 1
    W.brick_wall(m, sx * (w / 2 - 6), -h / 2 + 13, sx * (w / 2 - 6), h / 2 - 1, side, c, 10, 'bl', look + 5)
    wx = sx * (w / 2 - 28) if w == 128 else (-sx * 4)  # a tall pointed window
    dk = mat('#2b3b46', rough=0.1, spec=0.8, ao=0.2, emit=0.12, emit_color='#5fb8a8')
    m.add(prism_mesh([(-8.6, 0), (8.6, 0), (8.6, 14), (5, 21), (0, 25), (-5, 21), (-8.6, 14)], 1.8, 0.5), stone(light(c, 0.18)), T(P(wx, y + 6.6, 9)) @ R('X', 90), 'wf')
    m.add(prism_mesh([(-6.2, 0), (6.2, 0), (6.2, 13), (3.6, 18.4), (0, 21.6), (-3.6, 18.4), (-6.2, 13)], 1.6, 0.3), dk, T(P(wx, y + 7.6, 10.6)) @ R('X', 90), 'wg')
    m.box(P(wx, y + 8.6, 20), (1.2, 1.2, 20), stone(light(c, 0.18)), 0.2, None, 'wm')
    m.box(P(wx, y + 8.6, 21.6), (12, 1.2, 1.2), stone(light(c, 0.18)), 0.2, None, 'wm')
    if w == 128:
        spots = ((-sx * 40, -4, 0, 5), (-sx * 14, 2, 1, -6), (-sx * 42, 22, 2, 3), (sx * 12, 20, 0, -9), (-sx * 16, 25, 1, 7))
    else:
        spots = ((-sx * 14, -22, 1, 5), (sx * 8, 4, 0, -7), (-sx * 16, 16, 2, 4), (sx * 6, 40, 1, 8), (-sx * 17, 48, 0, -5))
    for i, (x, yy, kk, tl) in enumerate(spots):
        gravestone(m, x, yy, kk + look, ['#a3ac9c', '#8f9a94', '#b0a99a'][(i + look) % 3], tl)
        drift(m, ((x, yy + 8, 8, 6, 2.2),), mud(), '~gr%d' % i)
    x, yy = spots[2][0], spots[2][1]  # one of them is open: a hand comes out
    ha = skin_mat('#7fa88a')
    q = P(x + 1, yy + 9, 1)
    m.limb(q, q + Vector((1, 0, 9)), 1.7, 1.5, ha, 'hd')
    m.ball(q + Vector((1.2, 0, 10.6)), (2.5, 1.5, 2.6), ha, 'hd', n=3)
    for i in range(4):
        m.limb(q + Vector((-0.6 + i * 1.2, 0, 11.6)), q + Vector((-1.6 + i * 1.9, -0.8, 15.4 - abs(i - 1.5))), 0.75, 0.6, ha, 'hd')
    for i in range(7):
        x, yy, s = rng.uniform(-w / 2 + 14, w / 2 - 14), rng.uniform(-h / 2 + 22, h / 2 - 8), rng.uniform(2.2, 5.0)
        m.add(hull_mesh(60 + i, 14, 0.12, (1.1, 1, 0.8), 0.2, 0.2), stone(rng.choice([c, light(c, 0.1)])), T(P(x, yy, 2 + s * 0.4)) @ R('Z', i * 50) @ S(s), 'rb%d' % i)
    for i in range(6):
        leaf_ball(m, P(sx * (w / 2 - 6 - i * 5), y + 5.4, 32 - abs(i - 1.5) * 5 + rng.uniform(-3, 3)), rng.uniform(3.6, 5.6), W.IVY, i, '~iv%d' % (i // 3), 60, 0.6, 0.26)
    shroom(m, P(-sx * (w / 2 - 10), h / 2 - 9, 2), 1.15, '#3fb8a8', 0, 0.6)
    shroom(m, P(-sx * (w / 2 - 17), h / 2 - 6, 2), 0.75, '#3fb8a8', 1, 0.6)
    for i in range(6):
        blades(m, rng.uniform(-w / 2 + 6, w / 2 - 6), h / 2 + rng.uniform(-4, 1), rng.uniform(8, 14), i)
    return m


def swamp_wreck(kind, opened):
    m = W.wreck(kind, opened)
    md = mud()
    for i, (s, f) in enumerate(((17, 23), (-17, 23), (17, -23), (-17, -23))):  # sunk in up to the axles
        m.soft(V(s * 1.1, f, 0), (7.4, 11, 5.4), md, 0.95, 0.95, line='~drift%d' % i)
    for i, (s, f, h) in enumerate(((22, 2, 13), (-23, 16, 11), (23, -26, 12), (-22, -30, 10))):
        for q in range(2):
            m.add(tuft_mesh((i + q) % 6, 9, 1.0, 0.42, 0.085, 0.6, 0.3), mat(['#6d8f46', '#8bab58'][q], rough=0.7, ao=0.35), T(V(s + q, f, 0)) @ R('Z', i * 61 + q * 90) @ S(h * 0.9, h * 0.9, h), '~wd%d' % i)
    for i, (s, f, u) in enumerate(((-8, 24, 21), (-3.6, 27, 20.6)) if kind != 1 else ((-8, 10, 35.4), (-3, 13, 35.2))):
        shroom(m, V(s, f, u - 1), 0.72 - i * 0.2, '#e0a05a', i, 0.0)
    return m


def swamp_nest():
    m = W.nest()
    bark = bog_bark('#4a4050')
    for i, (x, y, dx, dy) in enumerate(((-36, 2, -0.5, 0.1), (-31, 18, -0.4, 0.5), (36, 4, 0.5, 0.0), (32, 19, 0.45, 0.5), (12, -30, 0.2, -0.5), (-16, -29, -0.3, -0.4))):  # roots that hold it
        b = P(x * 0.62, y * 0.62, 12)
        e = P(x * 1.34, y * 1.3, -1)
        m.tube(curve([b, P(x * 0.95, y * 0.95, 14 + (i % 2) * 4), P(x * 1.2, y * 1.16, 5), e], 4), lerp_list([2.2, 3.4, 2.8, 0.9], 13), bark, 'rt%d' % i)
    for i, (x, y, s, c) in enumerate(((-41, 12, 1.5, '#4fd8c0'), (-35, 20, 1.0, '#4fd8c0'), (40, 14, 1.35, '#b46fd0'), (33, 24, 0.9, '#b46fd0'), (20, 32, 0.8, '#4fd8c0'))):
        shroom(m, P(x, y, 0), s, c, i, 0.8)
    for i, (x, y) in enumerate(((-44, 0), (45, 2), (-14, 36))):
        blades(m, x, y, 12, i)
    return m


def swamp_leftover(kind, look):
    if kind == 'shroom':
        m = Model()
        st = mat('#ddd2b4', rough=0.75, spec=0.2, ao=0.55, ao_dist=5, grain=('#a08f74', 0.3, 'z', 0.55))
        m.add(lathe_mesh([(0, 0), (9.4, 0), (8.0, 4), (7.0, 9), (0, 9.4)], 30, 3), st, None, 'stump')
        m.cyl((0, 0, 8.4), (0, 0, 9.8), 6.4, 6.2, mat('#f7f0dc', rough=0.6, ao=0.15), 0.4, '~cut')
        m.cyl((0, 0, 9.5), (0, 0, 10.1), 3.4, 3.2, mat('#d9c7a2', rough=0.7, ao=0.1), 0.2, '~cut')
        shroom(m, P(-13, 5, 0), 0.95, '#3fb8a8', 0)
        m.soft(P(14, 8, 2.4), (8.4, 5.4, 2.8), mat('#2fa79a', rough=0.35, spec=0.5, ao=0.35, emit=0.15, emit_color='#2fa79a'), 0.8, 0.85, rot=R('Z', 14), line='bit')
    else:
        m = W.stump('pine' if kind == 'gnarl' else 'leafy', look) if kind in ('willow', 'gnarl') else W.broken_rock(look, None if kind == 'rock' else kind)
    blades(m, 13, 9, 8, look)
    blades(m, -13, 7, 7, look + 2)
    return m


def fern(m, x, y, s, k=0, c=('#5f8f4c', '#7fae58')):
    for i in range(7):
        a = 360 * i / 7 + k * 25
        M = T(P(x, y, 0.6)) @ R('Z', a) @ R('Y', -34) @ S(s)
        for part in (0, 1, 2):
            m.add(frond_mesh(i % 5, part), mat(c[part % 2], rough=0.7, ao=0.35, ao_dist=4), M, '~fe%d' % i)


def swamp_decal(k, i):
    m = Model()
    if k == 'shroom':
        for q, (x, y, s) in enumerate(((0, 0, 1.0), (5, 2.6, 0.66), (-4.4, 3.2, 0.5))[:2 + (i != 1)]):
            shroom(m, P(x, y, 0), s, ['#3fb8a8', '#b46fd0', '#e0a05a'][i], q, 0.75 if i < 2 else 0.0)
    elif k == 'fern':
        fern(m, 0, 0, 12 + i * 2.4, i)
    elif k == 'reeds':
        for q in range(3):
            blades(m, -4 + q * 4, q % 2 * 2, 12 + q * 1.6, q + i * 3, 6)
        for q in range(2 + i):
            reed(m, -5 + q * 4.6, 1 + q % 2, 17 + (q * 5) % 7, q + i)
    elif k == 'frog':
        g, b = mat('#8fbf4a', rough=0.35, spec=0.5, ao=0.35), mat('#e6e0a0', rough=0.5, ao=0.2)
        m.push(R('Z', 24))
        m.soft(V(0, 0, 2.6), (3.4, 4.2, 2.6), g, 0.9, 0.9, line='fb')
        m.soft(V(0, 3.0, 2.0), (2.9, 1.6, 1.5), b, 0.9, 0.9, line='~ft')
        for sx in (-1, 1):
            m.ball(V(sx * 1.7, 2.4, 5.0), 1.35, g, 'fb', n=3)
            m.ball(V(sx * 1.8, 3.3, 5.3), 0.75, mat('#ffd84a', ao=0, rough=0.3), '~fe%d' % sx, n=2)
            m.ball(V(sx * 1.8, 3.9, 5.4), 0.4, ink_mat(), '~fp%d' % sx, n=2)
            m.soft(V(sx * 3.4, -1.6, 1.6), (1.4, 2.6, 1.6), g, 0.9, 0.9, line='fl%d' % sx)
        m.pop()
    elif k == 'log':
        w = bog_bark('#6a5646')
        m.limb(P(-10, 1, 2.6), P(9, -1, 2.6), 3.0, 2.6, w, 'lg')
        m.cyl(P(8.4, -0.94, 2.6), P(11.6, -1.3, 2.6), 2.4, 2.4, mat('#cfa878', rough=0.8, ao=0.2), 0.3, 'lc')
        m.limb(P(-2, 0, 4), P(-4, -3, 8), 1.0, 0.6, w, 'lg')
        shroom(m, P(-5, 1.4, 4.6), 0.5, '#e0a05a', 0, 0.0)
        shroom(m, P(1.6, 1.6, 4.4), 0.38, '#e0a05a', 1, 0.0)
    elif k == 'grave':
        gravestone(m, 0, 0, i, ['#a3ac9c', '#8f9a94'][i], 6 - i * 13, 9.0, 13.0)
        blades(m, -6, 3, 7, i)
    return m


TH.EXTRA_DECALS.update({k: (lambda i, k=k: swamp_decal(k, i)) for k in ('shroom', 'fern', 'reeds', 'frog', 'log', 'grave')})
TH.DECALS['swamp'] = ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'pebble0', 'pebble1', 'stone0', 'stone1', 'stone2', 'bone0', 'stick0', 'skull0', 'shroom0', 'shroom1', 'shroom2', 'fern0', 'fern1', 'reeds0', 'reeds1', 'frog0', 'log0', 'grave0', 'grave1', 'mound0', 'mound1', 'mound2', 'puddle0', 'puddle1']
TH.LOOK['swamp'] = dict(GRASS=['#6d8f46', '#8bab58'], ROCK={None: ['#7a8880', '#6f7d78', '#87948a'], 'iron': '#566a6c', 'gold': '#7a6f4e'}, WRECK=['#8f6a4a', '#8fa89a', '#5f7f8a'], IVY=('#5f8a44', '#8fb058', '#3f6a3c'), STYLE=SWAMP_STYLE, cover=(MOSS, 0.88, 1.01, 1.22, 1.5, 17))
TH.MAPS['swamp'] = dict(trees=dict(willow=2, gnarl=2, shroom=2), trunk=swamp_trunk, canopy=TH.bare(swamp_canopy), rock=swamp_rock, bush=TH.bare(swamp_bush), crate=TH.bare(swamp_crate), lamp=swamp_lamp, left=swamp_leftover, stumps=('willow0', 'gnarl0', 'shroom0'),
                        nest=swamp_nest, wreck=swamp_wreck, ruin=swamp_ruin, base=swamp_base, side=swamp_side, front=swamp_front, roof=swamp_roof)
