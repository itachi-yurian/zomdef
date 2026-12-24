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


# ---- the Burning Lands -------------------------------------------------------------------------------
ASH = '#8c8186'
BASALT = '#4b4450'
HOT = '#e2552a'  # kept duller than the real lava, so that nobody mistakes it for that


def ash(m, spots, line='ash'):
    """Low, uneven heaps of ash: (x, y, half its width, half its depth, height)."""
    with cover(None):
        ma = mat('#8f8489', rough=1.0, spec=0.0, ao=0.45, ao_dist=7, mottle=0.5, mottle_scale=0.16, bump=0.4, bump_scale=0.5)
    rng = random.Random(len(spots) * 7 + int(abs(spots[0][0])))
    for i, (x, y, w, d, h) in enumerate(spots):
        for k, (dx, q, z) in enumerate(((0, 1.0, 1.0), (-0.52, 0.66, 0.72), (0.56, 0.6, 0.62))):
            m.soft(P(x + dx * w, y + rng.uniform(-0.2, 0.35) * d * (k > 0), 0), (w * 0.62 * q, d * q * KY, h * z), ma, 0.95, 0.95, line='~%s%d' % (line, i))


def basalt(c=BASALT, **k):
    return mat(c, **{'rough': 0.7, 'spec': 0.3, 'wear': 0.18, 'mottle': 0.24, 'mottle_scale': 0.16, 'ao': 0.55, 'ao_dist': 5, 'bump': 0.3, 'bump_scale': 0.3, **k})


def iron(c='#625b6a', **k):
    return steel(c, wear=0.3, **k)


def cracked(c=BASALT, scale=0.16, width=0.07, strength=1.5, seed=0.0, hot=HOT):
    """Stone with a glow in its cracks. `scale` counts in the mesh's own units: times r for a mesh that is scaled by r."""
    return crack_mat(c, hot, scale, width, strength, seed=seed)


def obsidian(c='#352a45'):
    return mat(c, rough=0.12, spec=0.7, coat=0.25, ao=0.4, ao_dist=5, emit=0.04, emit_color='#8a5cff')


def column6(m, x, y, u, r, h, ma, top, line, turn=0.0):
    """One hexagonal column of basalt."""
    pts = [(r * math.cos(TAU * i / 6 + turn), r * math.sin(TAU * i / 6 + turn)) for i in range(6)]
    m.add(prism_mesh(pts, h, 0.7), ma, T(P(x, y, u)), line)
    m.add(prism_mesh([(a * 0.8, b * 0.8) for a, b in pts], 0.7, 0.2), top, T(P(x, y, u + h - 0.1)), '~' + line)


def shards(m, spots, line='sh', c='#352a45'):
    ob = obsidian(c)
    for i, (x, y, r, L, dx, dy) in enumerate(spots):
        m.add(lathe_mesh([(0, 0), (0.86, 0), (1, 0.5), (0.52, 0.84), (0, 1)], 5), ob, aim_matrix(P(x, y, -1), P(x, y, -1) + Vector((dx, -dy, 1))) @ R('Z', i * 40) @ S(r, r * 0.72, L), '%s%d' % (line, i))


def flame(m, p, s, k=0, line='fl', cols=('#c8322a', '#f0702a', '#ffc850')):
    """A small fire, about 9 s high."""
    for i, (c, q) in enumerate(zip(cols, (1.0, 0.68, 0.38))):
        for z, (dx, w, h) in enumerate(((0.2, 1.0, 1.0), (-2.0, 0.66, 0.66), (2.2, 0.6, 0.78))[:3 if i < 2 else 1]):
            b = Vector(p) + Vector((dx * s * (1 - 0.12 * i), -1.7 * i * s, 0.25 * i * s))
            side = (1 if (k + z) % 2 else -1) * s
            H = 9.4 * s * h * q
            m.tube([b, b + Vector((side * 0.45, 0, H * 0.26)), b + Vector((-side * 0.35, 0, H * 0.62)), b + Vector((side * 0.9 * q, 0, H))], [1.9 * s * w * q, 2.6 * s * w * q, 1.3 * s * w * q, 0.08], glow(c, (0.8, 1.0, 1.3)[i]), '~%s%d%d' % (line, k, i) if i else '%s%d' % (line, k), 12)


def volcano_trunk(kind):
    m = Model()
    if kind == 'thorn':
        bk = basalt('#2f2837')

        def build():
            p = [(lathe_mesh([(0, 0), (15, 0), (13, 3.4), (9.4, 8.4), (6.4, 15), (0, 17)], 30), Matrix.Identity(4))]
            for i in range(7):
                a = TAU * i / 7 + 0.3
                d = Vector((math.cos(a), math.sin(a), 0))
                p.append((tube_mesh([d * 6 + Vector((0, 0, 7)), d * 13 + Vector((0, 0, 4.6)), d * 18 + Vector((-d.y * 3, d.x * 3, 1.6)), d * 20.5 + Vector((-d.y * 7, d.x * 7, -1))], [4.6, 3.8, 2.5, 0.8], 10), Matrix.Identity(4)))
            return p
        m.add(fused('thornfoot', build, 0.7, 4), cracked('#2f2837', 0.13, 0.055, 1.3, 2.0), None, 'trunk')
        horn(m, [(0, 0, 8), (-1.4, 0, 22), (0.8, 0, 36), (0, 0, 42)], 7.4, bk, 'trunk')
        for i, (x, y, L, dx) in enumerate(((-13, 6, 15, -0.5), (12, 8, 12, 0.55), (2, 13, 9, 0.1))):
            spike(m, P(x, y, 0), Vector((dx, -0.15, 1)), 3.0, L, bk, 'sp%d' % i)
        return m
    c = '#40343a' if kind == 'char' else '#5a3a34'
    bark = cracked(c, 0.15, 0.06, 1.7, 5.0 if kind == 'char' else 9.0) if kind == 'char' else mat(c, rough=0.85, spec=0.15, grain=(dark(c, 0.5), 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.35, bump=0.5, bump_scale=0.5)
    H, r = (30, 5.8) if kind == 'char' else (36, 5.4)

    def build():
        p = [(lathe_mesh([(0, 0), (r * 1.6, 0), (r * 1.25, 3.4), (r, 10), (r * 0.86, 24), (r * 0.8, H), (0, H)], 24), Matrix.Identity(4))]
        for i in range(5):
            a = TAU * i / 5 + 0.5
            d = Vector((math.cos(a), math.sin(a), 0))
            p.append((tube_mesh([d * 3 + Vector((0, 0, 7)), d * 8 + Vector((0, 0, 3.2)), d * 13.4 + Vector((0, 0, 0.8)), d * 16.4 + Vector((0, 0, -1))], [3.8, 3.2, 2.1, 0.8], 10), Matrix.Identity(4)))
        return p
    m.add(fused('emtrunk' + kind, build, 0.7, 4), bark, None, 'trunk')
    ash(m, ((-11, 7, 7, 3.4, 1.8), (11, 9, 6, 3.0, 1.6)))
    return m


F_LEAF = [('#c03a2c', '#ec7a2e', '#8a2436'), ('#a82c46', '#e0563e', '#6e1e44')]


def volcano_canopy(name):
    m = Model()
    kind, look = name[:-1], int(name[-1])
    if kind == 'char':
        bark = cracked('#40343a', 0.17, 0.06, 1.7, 5.0 + look)
        tips = branches(m, 41 + look * 12, (0, 0, 27), 4.8, 21, bark, 3, 1.0, 0.45)
        for i, (e, r, k) in enumerate(tips):
            if k == 0 and (i + look) % 2:
                m.ball(e, 1.5, glow('#ff9a4a', 1.4), '~em%d' % i, n=2)
        if look == 0:  # it still burns up there
            flame(m, (0, -2, 47), 1.5, 0)
            hi = max(tips, key=lambda t: t[0].z)[0]
            flame(m, hi + Vector((0, 0, -1)), 0.9, 1)
        else:  # a vulture waits
            e = max((t for t in tips if t[2] == 1), key=lambda t: t[0].z)[0] + Vector((0, -1, 1))
            fe, sk, ru = mat('#4b3f55', rough=0.85, ao=0.45, mottle=0.4), mat('#e08a8a', rough=0.6, ao=0.35), mat('#d8cfc8', rough=0.9, ao=0.4)
            m.soft(e + V(0, -1, 7), (5.6, 6.0, 7.4), fe, 0.9, 0.92, rot=R('X', 14), line='vb')
            for sx in (-1, 1):
                m.soft(e + V(sx * 5.0, -1.4, 7.4), (2.0, 5.2, 7.6), mat('#3b3145', rough=0.85, ao=0.4), 0.85, 0.9, rot=R('Y', sx * -10), line='vw%d' % sx)
                m.ball(e + V(sx * 1.9, 7.0, 16.6), 0.95, glow('#ffd23a', 1.2), '~ve%d' % sx, n=2)
                m.ball(e + V(sx * 1.9, 7.8, 16.6), 0.42, ink_mat(), '~vp%d' % sx, n=2)
            for i in range(9):
                a = TAU * i / 9
                m.ball(e + V(4.2 * math.cos(a), 1.6 + 2.6 * math.sin(a), 12.6), 2.3, ru, 'vr', n=2)
            m.tube([e + V(0, 2, 12), e + V(0, 4.6, 14.6), e + V(0, 4.6, 16.4)], [2.4, 2.2, 2.6], sk, 'vn')
            m.soft(e + V(0, 5, 16.6), (3.1, 3.4, 2.9), sk, 0.9, 0.9, line='vh')
            m.add(lathe_mesh([(0, 0), (1.7, 0), (1.3, 3), (0, 6)], 12), mat('#e8c15a', rough=0.5, ao=0.2), aim_matrix(e + V(0, 7.4, 16), e + V(0, 11, 13.2)), 'vk')
        return m
    if kind == 'ember':
        cols = F_LEAF[look]
        rng = random.Random(3 + look)
        rows = ((36, 6, 17.5, 9.6), (47, 5, 14, 9.6), (58, 4, 10, 9.0), (69, 3, 5.4, 7.8)) if not look else ((37, 7, 21, 9.2), (48, 6, 16.4, 9.2), (58.6, 4, 10.4, 8.6), (67, 2, 4.4, 7.2))
        n = 0
        for q, (u, k, d, r) in enumerate(rows):
            for i in range(k):
                a = TAU * i / k + q * 0.6 + look
                f = q / 3
                c = (mix(cols[0], cols[1], f * 0.8), mix(cols[1], '#ffc25a', f * 0.6), mix(cols[2], cols[0], f * 0.7))
                x, y = d * math.cos(a), d * 0.82 * math.sin(a)
                leaf_ball(m, (x, y, u + rng.uniform(-1.5, 1.5)), r * rng.uniform(0.94, 1.06), c, n, '~e%d' % n, 90, 0.5, 0.17, 1.3)
                n += 1
        for i, (x, y, u, h, dx) in enumerate(((0, 0, 72, 21, 3), (-10, -3, 58, 18, -4), (11, -2, 57, 17, 5), (-18, -2, 44, 14, -4), (18, -3, 44, 15, 4))[:5]):  # the tips curl like flames
            c = mix(cols[1], '#ffc25a', 0.5 if i < 3 else 0.2)
            s = 1 if not look else 0.86
            m.tube([Vector((x, y, u - 3)), Vector((x + dx * 0.2, y - 1, u + h * 0.35)), Vector((x + dx * 0.9, y - 1, u + h * 0.72 * s)), Vector((x + dx * 0.5, y - 1, u + h * s))], [4.6, 4.2, 2.3, 0.2], mat(c, rough=0.7, ao=0.35, ao_dist=6), '~t%d' % i, 10)
            leaf_ball(m, (x + dx * 0.3, y - 0.4, u + h * 0.3), 5.6, (mix(cols[0], cols[1], 0.5), c, cols[0]), i + 7, '~t%d' % i, 60, 0.55, 0.18, 1.5)
        return m
    # giant thorns
    bk = basalt('#2f2837')
    red = mat('#b03a34', rough=0.35, spec=0.5, ao=0.35)
    arms = (((0, 0, 38), (-8, -2, 56), (-24, -3, 66), (-36, -3, 56), (-37, -3, 44)), ((0, 0, 40), (7, -1, 60), (22, -2, 72), (34, -3, 66), (36, -4, 54)), ((0, 0, 40), (-2, 0, 64), (6, 0, 82), (18, -1, 88), (24, -2, 80)), ((2, -2, 34), (14, -7, 40), (26, -10, 36), (29, -11, 27))) if not look else \
        (((0, 0, 38), (10, -1, 54), (28, -2, 58), (38, -3, 46), (34, -4, 35)), ((0, 0, 40), (-6, 0, 62), (-20, -1, 76), (-34, -2, 72), (-38, -3, 60)), ((0, 0, 42), (4, 0, 66), (-4, 0, 84), (-14, -1, 86)), ((-2, -2, 34), (-14, -7, 42), (-27, -10, 40), (-31, -11, 30)))
    for i, pts in enumerate(arms):
        pts = curve(pts, 4)
        rr = lerp_list([6.0, 5.4, 4.2, 2.6, 0.3] if len(pts) > 13 else [5.0, 4.0, 2.4, 0.3], len(pts))
        m.tube(pts, rr, bk, 'an%d' % i, 12)
        for z in range(2, len(pts) - 2, 3):  # thorns along it
            d = (Vector(pts[z + 1]) - Vector(pts[z - 1])).normalized()
            side = Vector((d.z, -0.35, -d.x)) * (1 if (z // 3 + i) % 2 else -1)
            spike(m, Vector(pts[z]) + side * rr[z] * 0.6, side + d * 0.3, 1.9, 8.5 - z * 0.24, red if (z // 3) % 2 else bk, '~an%d' % i)
    return m


def volcano_rock(look, ore=None):
    m = Model()
    c = W.ROCK[ore] if ore else W.ROCK[None][look]
    if look == 0:  # columns
        parts = [(-1, 0, 14.5, (1.1, 0.95, 1.05)), (12, 9, 6.5, (1, 1, 0.8)), (-13, 9, 6.2, (1.1, 1, 0.8))]
        ma, top = basalt(c), basalt(light(c, 0.14))
        rng = random.Random(5)
        for i, (x, y, h) in enumerate(((0, -8, 34), (-10.4, -7, 27), (10.4, -7, 29), (-15.6, 2.0, 18), (-5.2, 2.0, 25), (5.2, 2.0, 21), (15.6, 2.0, 14), (-10.4, 11, 10), (0, 11, 13), (10.4, 11, 7))):
            column6(m, x, y, -1, 5.95, h + rng.uniform(-1.5, 1.5), ma, top, 'co%d' % i, 0.52)
    elif look == 1:  # a boulder that has not cooled
        parts = ROCKS[1]
        for i, (x, y, r, sq_) in enumerate(parts):
            m.add(hull_mesh(i + 13, 30 if r > 10 else 18, 0.075, sq_, 0.35, 0.13), cracked(c if i != 1 else light(c, 0.06), 0.13 * r, 0.06, 1.6, 3.0 + i), T(P(x, y, r * sq_[2] * 0.52)) @ R('Z', 40 * i) @ S(r), 'rk%d' % i)
    else:  # volcanic glass
        parts = [(0, 3, 13, (1.1, 0.8, 0.85)), (-13, 7, 7, (1, 1, 0.8)), (13, 9, 6, (1.1, 1, 0.8))]
        for i, (x, y, r, sq_) in enumerate(parts):
            m.add(hull_mesh(i + 23, 26 if r > 10 else 18, 0.075, sq_, 0.35, 0.13), basalt(c if i != 1 else light(c, 0.1)), T(P(x, y, r * sq_[2] * 0.5)) @ R('Z', 40 * i) @ S(r), 'rk%d' % i)
        shards(m, ((0, -3, 6.4, 39, -0.06, 0.0), (-8.6, -1, 5.0, 28, -0.42, 0.0), (8.6, -1, 5.4, 31, 0.34, 0.0), (-15, 5, 3.4, 17, -0.6, 0.1), (15.6, 5, 3.2, 16, 0.55, 0.1)))
    if ore:
        W.nuggets(m, look, ore, parts, None)
    pebbles_ring(m, look * 5 + 2, 4, 17, 22, (light(c, 0.05), dark(c, 0.15)))
    ash(m, ((13, 12, 8, 3.4, 1.8), (-14, 13, 7, 3.0, 1.5)))
    return m


def lily(m, x, y, h, s, k=0):
    """A flower like a flame."""
    st = mat('#6a5a3a', rough=0.7, ao=0.35)
    a = P(x, y, 0)
    b = a + Vector((((k * 37) % 9 - 4) * 0.5, -1.5, h))
    m.tube([a, (a + b) / 2 + Vector((0.8, 0, 0)), b], [0.95 * s, 0.8 * s, 0.8 * s], st, '~ls%d' % k)
    for i in range(6):
        t = TAU * i / 6 + k
        d = Vector((math.cos(t), math.sin(t), 0))
        c = ('#e8542c', '#ff8f3a')[i % 2]
        m.tube([b, b + d * 2.6 * s + Vector((0, 0, 3.0 * s)), b + d * 4.4 * s + Vector((0, 0, 6.4 * s)), b + d * 6.2 * s + Vector((0, 0, 6.8 * s))], [1.3 * s, 2.1 * s, 1.5 * s, 0.15], mat(c, rough=0.5, ao=0.35, emit=0.12, emit_color=c), 'lp%d' % k, 8)
    m.ball(b + Vector((0, 0, 3.4 * s)), 1.7 * s, glow('#ffd76a', 1.0), '~lc%d' % k, n=2)


def volcano_bush(look):
    m = Model()
    rng = random.Random(look + 21)
    if look == 0:  # red leaves and hot berries
        m.merge(W.bush(0, ('#8f3340', '#c4513f', '#5f2338')))
        for i, (x, y, u) in enumerate(((-11, 5, 11), (4, 9, 11.5), (11, 5, 13), (-3, 3, 20), (6, -1, 19), (-6, 10, 7), (-7, 0, 17), (12, 9, 7))):
            m.ball(P(x, y + 3.4, u), 2.0, mat('#ffb04a', rough=0.3, spec=0.5, ao=0.1, emit=0.8, emit_color='#ff8a2a'), '~by%d' % i, n=3)
    elif look == 1:  # fire lilies
        for i in range(5):
            blades(m, rng.uniform(-11, 10), rng.uniform(-2, 8), rng.uniform(11, 15), i, 8, ('#7d6a42', '#a08a55'), '~b%d' % (i % 4))
        for i, (x, y, h, s) in enumerate(((-9, 0, 17, 1.05), (2, -4, 23, 1.2), (11, 1, 16, 1.0), (-3, 7, 11, 0.95), (7, 8, 9, 0.8))):
            lily(m, x, y, h, s, i)
    else:  # what a fire leaves of a shrub
        tw = basalt('#4a3f45')
        for i in range(9):
            a = TAU * i / 9 + 0.3
            e = []
            branches(m, 50 + i, P(4 * math.cos(a), 3 * math.sin(a), 0), 1.7, rng.uniform(9, 13), tw, 2, 0.9, 0.35, '~tw%d' % (i % 3), e)
            for q, (p, r, k) in enumerate(e):
                if (q + i) % 3 == 0:
                    m.ball(p, 1.1, glow('#ff8a3a', 1.2), '~sp%d' % i, n=2)
        ash(m, ((-6, 6, 10, 4.4, 2.6), (7, 5, 10, 4.4, 2.6)))
    return m


def volcano_crate(look, opened):
    m = Model()
    ir = iron()
    if look == 0:  # an iron box with rivets
        blk(m, 0, 0, 0, 27, 17, 15, mat('#5c2a2a', rough=0.55, spec=0.35, ao=0.45, wear=0.15, mottle=0.3), 1.2, 'bx')
        for x in (-12, 12):
            blk(m, x, 0.2, 0, 4.0, 18, 15.6, ir, 0.7, 'b%d' % x)
            for u in (3, 12):
                m.ball(P(x, 9.4, u), 1.0, iron('#9a93a3'), '~rv%d%d' % (x, u), n=2)
        blk(m, 0, 9, 5, 9, 1.0, 6, mat('#e8b23a', rough=0.5, ao=0.2), 0.4, 'sg')
        m.add(prism_mesh([(-2.4, 0), (2.4, 0), (0, 4.2)], 0.8, 0.1), ink_mat(), T(P(0, 10, 5.8)) @ R('X', 90), '~sgt')
        if opened:
            blk(m, 0, 0, 14.4, 22, 13, 1.2, ink_mat('#1f1a20'), 0.2, 'in')
            for i in range(6):
                m.limb(P(-7 + i * 2.8, -2 + (i % 2) * 4, 15), P(-7 + i * 2.8, -2 + (i % 2) * 4, 18.4), 1.1, 0.5, gold(), 'am%d' % i)
            m.push(T(P(0, -9.4, 15)) @ R('X', 66))
            m.box((0, 0, 8), (27, 3, 16), mat('#6b302c', rough=0.55, spec=0.35, ao=0.4, wear=0.15), 1.0, None, 'lid')
            m.pop()
        else:
            blk(m, 0, 0, 15, 28, 18, 3.2, mat('#6b302c', rough=0.55, spec=0.35, ao=0.4, wear=0.15), 1.2, 'lid')
            m.tube([P(-6, 0, 18), P(-5, 0, 21), P(5, 0, 21), P(6, 0, 18)], [1.0, 1.0, 1.0, 1.0], ir, 'hn')
    elif look == 1:  # a black chest
        chest(m, opened, '#5a4048', gold('#d9973a'))
    else:  # a mine cart
        bd = mat('#6f6672', rough=0.45, spec=0.5, metal=0.3, ao=0.5, wear=0.2, mottle=0.4)
        for sx in (-1, 1):
            m.cyl(P(sx * 8.5, 9.6, 3.6), P(sx * 8.5, 7.4, 3.6), 3.8, 3.8, ir, 0.5, 'w%d' % sx)
            m.cyl(P(sx * 8.5, 10.0, 3.6), P(sx * 8.5, 9.4, 3.6), 1.3, 1.3, iron('#9a93a3'), 0.3, '~wh%d' % sx)
        m.add(prism_mesh([(-10.5, 0), (10.5, 0), (14, 15), (-14, 15)], 16, 0.9), bd, T(P(0, -8 / KY, 4.6)) @ R('X', 90), 'tub')
        blk(m, 0, 0, 18.4, 29.5, 18.4, 2.4, ir, 0.8, 'rim')
        blk(m, 0, 0, 19.9, 25, 13.6, 1.4, ink_mat('#241e25'), 0.3, 'in')
        rng = random.Random(4)
        for i in range(11):
            x, y = rng.uniform(-9.6, 9.6), rng.uniform(-4.4, 4.4)
            if opened:
                m.add(hull_mesh(40 + i, 12, 0.14, (1, 1, 1), 0, 0.2), gold() if i % 3 else mat('#ff8a3a', metal=0.2, rough=0.28, spec=0.7, ao=0.25, emit=0.12), T(P(x, y, 21.4)) @ S(rng.uniform(1.6, 2.6)), '~nu%d' % i)
            else:
                m.add(hull_mesh(50 + i, 14, 0.1, (1.1, 1, 0.9), 0, 0.2), mat('#3a343e', rough=0.6, spec=0.4, ao=0.4), T(P(x, y, 21.6)) @ R('Z', i * 47) @ S(rng.uniform(3.2, 4.8)), 'cl%d' % i)
    return m


def fire_basket(m, u, r, lit):
    """An iron basket for a fire, its foot at height u."""
    ir = iron()
    m.add(lathe_mesh([(0, 0), (r * 0.62, 0), (r * 0.82, r * 0.35), (r * 0.76, r * 0.5), (0, r * 0.4)], 26), ir, T(0, 0, u), 'bk')
    for q, h in ((1.0, 0.95),):
        m.add(torus_mesh(r * q, r * 0.1, 36, 8), ir, T(0, 0, u + r * h), 'bk')
    for i in range(10):
        a = TAU * i / 10 + 0.15
        d = Vector((math.cos(a), math.sin(a), 0))
        m.tube([d * r * 0.7 + Vector((0, 0, u + r * 0.2)), d * r * 1.02 + Vector((0, 0, u + r * 0.55)), d * r * 1.05 + Vector((0, 0, u + r * 1.0)), d * r * 1.22 + Vector((0, 0, u + r * 1.42))], [0.85, 0.85, 0.85, 0.3], ir, 'bk', 7)
    for i in range(7):
        a = TAU * i / 7
        q = 0.52 if i else 0
        m.add(hull_mesh(50 + i, 14, 0.1, (1.1, 1, 0.9), 0, 0.2), glow('#ff7a32', 1.1) if lit and i % 2 else mat('#3a343e', rough=0.7, ao=0.4), T(q * r * math.cos(a), q * r * math.sin(a), u + r * 0.78) @ S(r * 0.34), 'co%d' % i)


def volcano_lamp(look):
    m = Model()
    ir = iron()
    if look == 0:
        m.cyl((0, 0, 0), (0, 0, 3), 7.4, 6.4, basalt(), 0.8, 'ft')
        m.cyl((0, 0, 2), (0, 0, 34), 2.2, 1.8, ir, 0.4, 'post')
        for i in range(4):
            a = TAU * i / 4 + 0.4
            m.tube([(1.6 * math.cos(a), 1.6 * math.sin(a), 24), (5.4 * math.cos(a), 5.4 * math.sin(a), 28), (6.0 * math.cos(a), 6.0 * math.sin(a), 34)], [0.9, 0.9, 0.9], ir, 'post')
        fire_basket(m, 32.6, 8.4, True)
        flame(m, (0, -1, 39), 1.75, 0)
    else:  # knocked over
        m.cyl((0, 0, 0), (0, 0, 3), 7.4, 6.4, basalt(), 0.8, 'ft')
        m.limb((0, 0, 2), (3, -1, 17), 2.2, 1.9, ir, 'post')
        m.limb((3, -1, 17), (16, -4, 11), 1.9, 1.7, ir, 'post')
        m.push(T(18, -5, 10) @ R('Y', 112) @ S(0.96))
        fire_basket(m, 0, 8.0, False)
        m.pop()
        for i, (x, y) in enumerate(((24, 12), (19, 15), (28, 8), (14, 14))):
            m.add(hull_mesh(50 + i, 14, 0.1, (1.1, 1, 0.9), 0, 0.2), mat('#3a343e', rough=0.7, ao=0.4), T(P(x, y, 1.4)) @ S(2.6 - i * 0.3), 'cs%d' % i)
    ash(m, ((-7, 6, 6, 3.0, 1.8),))
    return m


VOLCANO_STYLE = [
    dict(clad='brick', wall='#4d4353', bricks=['#5c5061', '#4e4354', '#675a6a', '#453b4b'], top='#4c4252', trim='#8a3f33', floor=('#7a6a64', '#6c5d58', '#877670'), rug='#8a3a34', rug2='#d9a55a', roof=('#3f3546', '#372e3e', '#493e50'), ridge='#7a352c', paper='#8f7a72', odd='#8a3f33', wear=0.12),
    dict(clad='concrete', window='shop', wall='#7d767c', top='#6f686e', trim='#a8533a', frame='#6d4a44', awning=('#a8533a', '#e0c9a8'), floor=('#8f8a8c', '#817c7f', '#9c979a'), rug='#4a5a6a', rug2='#c9b27a', paper='#a59a8f'),
    dict(clad='boards', wall='#4a3a3c', boards=['#544245', '#473739', '#5f4c4d'], top='#4b3a3a', trim='#2e2428', floor=('#6e5548', '#614a3f', '#7b6052'), rug='#6a3f5a', rug2='#d9b27a', roof=('#42302c', '#372724', '#503b35'), ridge='#33262a', paper='#7d6a62', odd='#2e2226', wear=0.15),
]


def volcano_roof(v, tw, th):
    st = VOLCANO_STYLE[v]
    rng = random.Random(v * 9 + tw + th)
    if v == 1:  # a bunker
        con = mat('#6a6369', rough=0.95, spec=0.1, mottle=0.3, mottle_scale=0.05, ao=0.45, ao_dist=10, bump=0.4, bump_scale=0.9)
        m, w, h, z, rng = flat_roof(v, tw, th, st, con, stone('#7d767c', mottle=0.4), stone('#8f888d'), 23)
        ir = iron('#6f6874')
        hx, hy = w * 0.24, -h * 0.16  # a hatch
        m.cyl(P(hx, hy, z), P(hx, hy, z + 5), 13, 12.4, ir, 0.9, 'ha', 36)
        m.cyl(P(hx, hy, z + 5), P(hx, hy, z + 7.6), 10.4, 9.4, mat('#a8533a', rough=0.5, ao=0.4, wear=0.2), 0.9, 'hl', 36)
        m.add(torus_mesh(4.6, 0.9, 30, 8), ir, T(P(hx, hy, z + 9.4)), 'hw')
        for i in range(3):
            m.box(P(hx, hy, z + 9.2), (9, 1.3, 1.3), ir, 0.3, R('Z', i * 60), '~hw')
        for i, (x, y, hh) in enumerate(((w * 0.4, h * 0.26, 12), (w * 0.33, h * 0.32, 9))):  # pipes
            m.cyl(P(x, y, z), P(x, y, z + hh), 3.4, 3.4, ir, 0.4, 'pp%d' % i)
            m.cyl(P(x, y, z + hh - 0.8), P(x, y, z + hh + 0.8), 4.4, 4.4, mat('#a8533a', rough=0.5, ao=0.4, wear=0.2), 0.4, 'pc%d' % i)
            m.cyl(P(x, y, z + hh + 0.6), P(x, y, z + hh + 1.1), 2.6, 2.6, ink_mat('#1c181f'), 0.1, '~ph%d' % i)
        for i in range(9):  # sandbags
            blkx = -w * 0.38 + (i % 5) * 11.4 + (5 if i > 4 else 0)
            m.soft(P(blkx, -h * 0.3, z + 3 + (4.6 if i > 4 else 0)), (6.6, 4.2, 2.8), mat(['#b59a76', '#a88d6a', '#c2a883'][i % 3], rough=0.95, ao=0.45, bump=0.4), 0.7, 0.7, line='sb%d' % i)
        return m
    m = Model()
    m.merge(W.house_roof(v, tw, th))
    Wd, H = tw * 32 + 10, th * 32 + 8
    half, rise, eave = H / 2 * KY, 42, WH - 3.0
    L, ang = math.hypot(half, rise), math.degrees(math.atan2(rise, half))
    hx = Wd * 0.2
    for i in range(6):  # the hole still glows at its edge
        a = TAU * i / 6 + v
        m.push(T(0, -half, eave) @ R('X', ang))
        m.ball((hx + Wd * 0.105 * math.cos(a), L * 0.46 + L * 0.15 * math.sin(a), 3.0), 1.5, glow('#f0702a', 1.2), '~em%d' % i, n=2)
        m.pop()
    if v == 2:
        flame(m, Vector((Wd * 0.33, -half * 0.42, eave + rise * 0.6)), 1.35, 0)
    return m


def volcano_front(v, n, door_right):
    m = W.house_front(v, n, door_right)
    w, s = n * 32, 1 if door_right else -1
    ash(m, [(-s * (w / 2 - 14 - i * 24), 18, 14, 4.2, 3.4) for i in range(n - 1)])
    for i in range(n - 1):
        x = -s * (w / 2 - 9 - i * 27)
        m.add(hull_mesh(60 + i, 14, 0.1, (1.1, 1, 0.8), 0.2, 0.2), basalt(), T(P(x, 21, 2)) @ R('Z', i * 60) @ S(4.4 - i * 0.6), 'rb%d' % i)
        blades(m, x + s * 9, 21, 8, i, 7, ('#7d6a42', '#a08a55'))
    return m


def volcano_side(v, n):
    m = W.house_side(v, n)
    ash(m, [(sx * 16.6, -n * 16 + 16 + i * 30, 4, 13, 3.0) for i in range(n) for sx in (-1, 1)])
    return m


def volcano_base(v, tw, th):
    m = W.house_base(v, tw, th)
    for i, (x, y, w, d) in enumerate(((8, th * 16 - 42, 22, 8), (-tw * 16 + 48, th * 16 - 46, 13, 6), (tw * 16 - 44, 0, 11, 6))):
        m.push(T(0, 0, 1.4))
        ash(m, ((x, y, w * 0.8, d * 0.8, 2.0),), 'as%d' % i)
        m.pop()
    for i in range(5):  # embers fell through the roof
        a = i * 1.25
        m.ball(P(tw * 16 - 44 + 7 * math.cos(a), 4 * math.sin(a), 3.4), 1.2, glow('#f0702a', 1.1), '~em%d' % i, n=2)
    return m


def rune(m, x, y, u, k, s=1.0):
    """A sign cut into a stone's front face, glowing."""
    g = glow('#ff7a3a', 1.1)
    lines = (((0, -4), (0, 4)), ((0, 4), (3, 1)), ((0, 1), (3, -2))), (((-2.4, -4), (-2.4, 4)), ((2.4, -4), (2.4, 4)), ((-2.4, 1.4), (2.4, -1.4))), (((0, -4), (0, 4)), ((-3, 1.6), (0, 4)), ((3, 1.6), (0, 4))), (((-2.6, 3.6), (2.6, 0)), ((2.6, 0), (-2.6, -3.6)))
    for (x0, z0), (x1, z1) in lines[k % 4]:
        m.limb(P(x + x0 * s, y, u + z0 * s), P(x + x1 * s, y, u + z1 * s), 0.75 * s, 0.75 * s, g, '~ru%d%d' % (k, int(x)))


def beast_skull(m, x, y, s):
    """The skull of something big with horns."""
    bo, dk = bone_mat(), ink_mat('#2a1f28')
    m.push(T(P(x, y, 0)) @ S(s))
    m.soft(V(0, -5, 13), (13, 12, 11.5), bo, 0.85, 0.9, line='bs')
    m.soft(V(0, 9, 8.6), (8.0, 12, 7.0), bo, 0.8, 0.85, line='bs')
    for sx in (-1, 1):
        m.ball(V(sx * 6.0, 4.6, 15.4), (3.7, 2.4, 3.5), dk, 'be%d' % sx, n=3)
        m.ball(V(sx * 6.0, 6.0, 15.2), 1.3, glow('#ff8a3a', 1.6), '~bg%d' % sx, n=2)
        m.ball(V(sx * 2.4, 20.4, 9.6), (1.3, 1.1, 1.9), dk, '~bn%d' % sx, n=2)
        m.soft(V(sx * 7.6, 2, 18.6), (4.4, 4.2, 2.2), bo, 0.8, 0.85, rot=R('Y', sx * 18), line='bb%d' % sx)
        horn(m, [V(sx * 9, -8, 19), V(sx * 20, -10, 25), V(sx * 29, -7, 34), V(sx * 29, -4, 45)], 5.0, basalt('#5a4f55'), 'bh%d' % sx)
        for i in range(4):
            m.add(lathe_mesh([(0, 0), (1.25, 0), (0, 5.4 - i * 0.5)], 8), mat('#fff3d6', rough=0.4, ao=0.2), aim_matrix(V(sx * (6.6 - i * 0.7), 9 + i * 3.4, 5.6), V(sx * (6.9 - i * 0.7), 9.4 + i * 3.4, 0)), '~bt%d' % sx)
    m.pop()


def volcano_ruin(look, tall):
    """A black fortress: its forge, its altar or the skull that hung over the gate."""
    m = Model()
    w, h = (64, 128) if tall else (128, 64)
    rng = random.Random(look * 7 + tall + 13)
    c = ['#5d5363', '#64585c', '#565062'][look]
    blk(m, 0, 0, 0, w - 2, h - 2, 2.6, basalt(dark(c, 0.2)), 1.2, 'slab')
    n, k = int(w // 16), int(h // 16)
    for i in range(n):
        for j in range(k):
            if rng.random() < 0.8:
                blk(m, -w / 2 + 8 + i * 16, -h / 2 + 8 + j * 16, 1.8, 14.8, 14.8, 1.4, basalt(rng.choice([dark(c, 0.04), c, dark(c, 0.14), light(c, 0.05)])), 0.5, '~ft%d%d' % (i, j))
    y = -h / 2 + 7
    top = [44, 44, 34, 34, 42, 42, 30, 22, 12, 8, 14, 26, 34, 42, 42, 34] if w == 128 else [44, 44, 34, 40, 28, 16, 10, 20]
    if look == 1:
        top = top[::-1]
    W.brick_wall(m, -w / 2 + 1, y, w / 2 - 1, y, top, c, 12, 'bn', look)
    sx = -1 if look != 1 else 1
    nn = int((h - 14) // 8)
    side = [max(0, 34 - i * (58 / nn) + rng.uniform(-3, 3)) for i in range(nn)]
    W.brick_wall(m, sx * (w / 2 - 6), -h / 2 + 13, sx * (w / 2 - 6), h / 2 - 1, side, c, 10, 'bl', look + 5)
    lava = mat('#ff8a2a', rough=0.35, spec=0.5, emit=1.3, emit_color='#ff6a1a', ao=0.1, mottle=0.5, mottle_scale=0.2)
    hx = sx * (w / 2 - 36) if w == 128 else sx * 3
    for i in range(3):  # signs on the wall
        rune(m, hx - 16 + i * 14 if w == 128 else hx - 12 + i * 12, y + 6.4, 24, i + look, 0.95)
    if look == 0:  # the forge
        fx, fy = (-sx * 4, -4) if w == 128 else (-sx * 2, -26)
        blk(m, fx, fy, 2, 34, 22, 15, basalt(light(c, 0.05)), 1.4, 'fg')
        blk(m, fx, fy, 16.4, 27, 15, 1.4, lava, 0.4, 'fgl')
        for i in range(8):
            m.add(hull_mesh(50 + i, 14, 0.1, (1.1, 1, 0.9), 0, 0.2), mat('#3a343e', rough=0.7, ao=0.4), T(P(fx + rng.uniform(-11, 11), fy + rng.uniform(-5, 5), 18)) @ S(rng.uniform(1.6, 2.8)), 'fc%d' % i)
        ax, ay = (sx * 0 + 38 * -sx, 14) if w == 128 else (sx * 4, 18)
        ir = iron('#7a7584')
        m.cyl(P(ax, ay, 2), P(ax, ay, 11), 7.4, 6.8, wood('#6e4a36', 'z'), 0.8, 'bl')
        m.soft(P(ax, ay, 14), (6.0, 4.4, 3.6), ir, 0.4, 0.5, line='av')
        blk(m, ax, ay, 16, 22, 9.4, 5.2, ir, 1.0, 'av')
        horn(m, [P(ax + 10, ay, 18.8), P(ax + 16, ay, 19.4), P(ax + 21, ay, 20.6)], 3.2, ir, 'av')
        m.box(P(ax - 4, ay, 23.6), (12, 2.8, 1.6), mat('#ff9a4a', rough=0.4, emit=1.0, emit_color='#ff6a2a'), 0.4, R('Z', 14), 'bld')
        m.limb(P(ax - 15, ay + 12, 3), P(ax - 3, ay + 17, 4), 1.3, 1.2, wood('#8d6446', 'x'), 'hm')
        m.box(P(ax - 2, ay + 17.4, 5.6), (6.4, 10, 6.4), ir, 0.8, R('Z', -20), 'hh')
    elif look == 1:  # a bowl of fire between two pillars
        bx, by = (-sx * 8, 6) if w == 128 else (-sx * 3, 6)
        m.add(lathe_mesh([(0, 0), (8.4, 0), (7, 3), (4.4, 6), (5, 9), (13.6, 15), (14.6, 18), (12.6, 18), (11, 15.6), (0, 15)], 34, 3), basalt(light(c, 0.1)), T(P(bx, by, 2)), 'bw')
        m.cyl(P(bx, by, 16.4), P(bx, by, 18.6), 12, 12, lava, 0.3, 'bwl')
        flame(m, P(bx, by, 19), 1.5, 0)
        for q, dx, dy in ((0, -28, 2), (1, 28, 10)) if w == 128 else ((0, -19, -24), (1, 10, 40)):
            px, py, hh = bx + dx, by + dy, 38 - q * 16
            blk(m, px, py, 2, 14, 13, 4, basalt(light(c, 0.05)), 0.9, 'pb%d' % q)
            blk(m, px, py, 5, 10.4, 9.6, hh, basalt(light(c, 0.1)), 1.0, 'pl%d' % q)
            if not q:
                blk(m, px, py, 5 + hh, 14, 13, 4, basalt(light(c, 0.05)), 1.0, 'pt%d' % q)
                rune(m, px, py + 5.4, 31, 1)
            rune(m, px, py + 5.4, 15, 2 + q)
    else:  # what used to live here
        bx, by, s = (-sx * 6, 2, 1.0) if w == 128 else (-sx * 1, 14, 0.86)
        beast_skull(m, bx, by, s)
        for i in range(3):
            a, r = 0.4 + i * 0.5, 30
            x, yy = (bx - sx * (24 + i * 9), 18 - i * 2) if w == 128 else (bx + (i - 1) * 15, 48 - i * 2)
            m.tube([P(x, yy, 2), P(x + 1, yy, 10 - i), P(x - 3, yy - 2, 17 - i * 2), P(x - 9, yy - 3, 19 - i * 2)], [2.0, 1.9, 1.5, 0.5], bone_mat(), 'ri%d' % i, 10)
    for i in range(8):
        x, yy, s = rng.uniform(-w / 2 + 14, w / 2 - 14), rng.uniform(-h / 2 + 24, h / 2 - 8), rng.uniform(2.2, 4.8)
        m.add(hull_mesh(60 + i, 14, 0.12, (1.1, 1, 0.8), 0.2, 0.2), basalt(rng.choice([c, light(c, 0.12)])), T(P(x, yy, 2 + s * 0.4)) @ R('Z', i * 50) @ S(s), 'rb%d' % i)
    ash(m, ((sx * (w / 2 - 16), -h / 2 + 18, 11, 6, 4.0), (-sx * (w / 2 - 13), h / 2 - 8, 11, 5, 3.4)))
    return m


def volcano_wreck(kind, opened):
    m = W.wreck(kind, opened)
    for i, (s, f, w, d, h) in enumerate(((19, 16, 7, 14, 5.6), (-19, -14, 7, 15, 5.6), (3, 40, 15, 6, 4.6))):
        m.soft(V(s, f, 0), (w, d, h), mat('#8f8489', rough=1.0, spec=0.0, ao=0.45, mottle=0.5), 0.95, 0.95, line='~drift%d' % i)
    for i, (s, f, u) in enumerate(((7, 27, 20.6), (10, 23, 20.6), (4, 30, 20)) if kind != 1 else ((8, -6, 35.4), (11, -9, 35.4))):
        m.ball(V(s, f, u), 1.6, glow('#f0702a', 1.2), '~em%d' % i, n=2)
    if kind != 1:
        flame(m, V(8, 26, 19.6), 1.0, 0)
    return m


def volcano_nest():
    m = W.nest()
    shards(m, ((-38, 6, 5.0, 30, -0.45, -0.1), (-32, 17, 3.6, 19, -0.6, 0.2), (37, 2, 5.4, 32, 0.4, -0.1), (41, 11, 3.4, 17, 0.8, 0.2), (16, -30, 4.6, 27, 0.2, -0.4), (-18, -29, 5.0, 25, -0.3, -0.4), (24, 26, 3.2, 14, 0.4, 0.5)))
    for i, (x, y, r) in enumerate(((-28, 27, 8), (30, 25, 9), (0, 35, 7), (-44, -4, 6), (46, -8, 7))):
        m.add(hull_mesh(i + 13, 20, 0.08, (1.1, 1, 0.7), 0.35, 0.13), cracked(BASALT, 0.15 * r, 0.06, 1.5, 3.0 + i), T(P(x, y, r * 0.3)) @ R('Z', 40 * i) @ S(r), 'cr%d' % i)
    ash(m, ((-14, 36, 12, 4, 2.4), (17, 34, 12, 4, 2.4)))
    return m


def volcano_leftover(kind, look):
    if kind == 'char':
        m = W.stump('pine', look)
    elif kind == 'ember':
        m = W.stump('leafy', look)
    elif kind == 'thorn':
        m = Model()
        bk = basalt('#2f2837')
        m.add(lathe_mesh([(0, 0), (14, 0), (12, 3.4), (8.4, 7.4), (7.4, 9.4), (0, 9)], 26, 3), cracked('#2f2837', 0.13, 0.055, 1.3, 2.0), None, 'st')
        m.cyl((0, 0, 8.6), (0, 0, 9.8), 6.2, 6.0, mat('#a83a3a', rough=0.35, spec=0.5, ao=0.2), 0.4, '~cut')
        spike(m, P(-15, 6, 0), Vector((-0.5, 0, 1)), 3.0, 10, bk, 'sp0')
        horn(m, [P(8, 9, 2), P(16, 9, 3), P(22, 6, 6)], 3.0, bk, 'sp1')
    else:
        m = W.broken_rock(look, None if kind == 'rock' else kind)
    ash(m, ((-10, 6, 8, 3.6, 2.2), (9, 9, 8, 3.4, 2.0)))
    return m


def volcano_decal(k, i):
    m = Model()
    if k == 'ember':  # coals that glow a little
        for q, (x, y, s) in enumerate(((0, 0, 3.2), (5.4, 1.6, 2.5), (-4.6, 2.4, 2.3), (1.6, 4.4, 1.9))[:3 + i]):
            m.add(hull_mesh(50 + q + i * 3, 14, 0.1, (1.1, 1, 0.8), 0.1, 0.2), cracked('#3a343e', 0.34 * s, 0.12, 1.4, q + i), T(P(x, y, s * 0.5)) @ R('Z', q * 47) @ S(s), 'co%d' % q)
        ash(m, ((-1, 4, 7, 2.2, 0.9),))
    elif k == 'shard':
        shards(m, ((0, 0, 2.7, 13 + i * 3, -0.15, 0), (4.6, 2, 2.0, 8, 0.45, 0.1), (-4.2, 2.4, 1.8, 7, -0.6, 0.1))[:2 + i])
    elif k == 'vent':  # a little chimney of sulphur
        m.add(lathe_mesh([(0, 0), (8.4, 0), (6.4, 2.4), (3.4, 7.4), (2.4, 7.8), (1.9, 6.4), (0, 5.6)], 24, 2), basalt('#6a5f66'), None, 'vt')
        m.add(lathe_mesh([(2.0, 6.2), (3.9, 6.6), (3.2, 8.1), (2.2, 8.0)], 24, 2), mat('#d9c23f', rough=0.8, ao=0.3, mottle=0.5), None, '~vy')
        m.ball((0, 0, 6.2), (1.9, 1.9, 0.7), glow('#d9502a', 1.0), '~vg', n=2)
        for q, (x, y, s) in enumerate(((-6.4, 2, 1.7), (6, 3, 1.4), (1, 5, 1.2))):
            m.ball(P(x, y, 0.8), (s, s, s * 0.7), mat('#d9c23f', rough=0.8, ao=0.3), '~vs%d' % q, n=2)
    elif k == 'lily':
        blades(m, -2, 0, 8, i, 6, ('#7d6a42', '#a08a55'))
        lily(m, 0, 1, 9 + i * 2, 0.78, i)
    elif k == 'horn':  # a tip of a black thorn
        bk = basalt('#2f2837')
        horn(m, [P(-4, 1, -1), P(-4, 1, 6), P(-1, 0, 11), P(4, 0, 13)], 2.6, bk, 'hn')
        horn(m, [P(5, 2, -1), P(6, 2, 3), P(9, 2, 6)], 1.7, bk, 'hm')
    return m


TH.EXTRA_DECALS.update({k: (lambda i, k=k: volcano_decal(k, i)) for k in ('ember', 'shard', 'vent', 'lily', 'horn')})
TH.DECALS['volcano'] = ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'pebble0', 'pebble1', 'stone0', 'stone1', 'stone2', 'bone0', 'stick0', 'skull0', 'ember0', 'ember1', 'shard0', 'shard1', 'vent0', 'lily0', 'lily1', 'horn0', 'crack0', 'crack1', 'crack2', 'mound0', 'mound1', 'mound2']
TH.LOOK['volcano'] = dict(GRASS=['#8a7348', '#a08a55'], ROCK={None: ['#4d4455', '#4a414d', '#524955'], 'iron': '#454052', 'gold': '#54463f'}, WRECK=['#6a4f4a', '#77706f', '#7a4a3a'], IVY=('#8f3340', '#c4513f', '#5f2338'), STYLE=VOLCANO_STYLE, cover=(ASH, 0.72, 1.02, 1.2, 1.4, 17))
TH.MAPS['volcano'] = dict(trees=dict(char=2, ember=2, thorn=2), trunk=TH.bare(volcano_trunk), canopy=TH.bare(volcano_canopy), rock=volcano_rock, bush=TH.bare(volcano_bush), crate=TH.bare(volcano_crate), lamp=TH.bare(volcano_lamp), left=volcano_leftover, stumps=('char0', 'ember0', 'thorn0'),
                          nest=TH.bare(volcano_nest), wreck=volcano_wreck, ruin=volcano_ruin, base=volcano_base, side=volcano_side, front=volcano_front, roof=volcano_roof)
