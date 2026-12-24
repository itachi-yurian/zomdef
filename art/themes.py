"""
The world on the other maps: snow, desert and a ruined city (the swamp and the Burning Lands: wilds.py). `wearing(map)` changes the colours of the forest's
recipes in world.py (and lays snow or dust on everything), `MAPS[map]` names what is modelled anew.
sheets_themes.py bakes them into the same kind of sheets as the forest's, with the map's name behind (w_nature_snow ...).
"""
import kit
import world as W
from world import *

# ---- helpers ---------------------------------------------------------------------------------------
SNOW = '#dde9f9'
SAND = '#ecca92'


def curve(pts, n=5):
    """A smooth line through `pts` (Catmull-Rom)."""
    p = [Vector(q) for q in pts]
    p = [p[0] * 2 - p[1]] + p + [p[-1] * 2 - p[-2]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n
            a, b, c, d = p[i - 1:i + 3]
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [p[-2]]


def lerp_list(vals, n):
    """Resample a list of numbers to n values."""
    out = []
    for i in range(n):
        x = i / (n - 1) * (len(vals) - 1)
        k = min(int(x), len(vals) - 2)
        out.append(vals[k] + (vals[k + 1] - vals[k]) * (x - k))
    return out


def snow():
    return mat(SNOW, rough=0.75, spec=0.2, ao=0.32, ao_dist=9, mottle=0.1, mottle_scale=0.1)


def sand(c='#dcb274'):
    return mat(c, rough=0.95, spec=0.05, ao=0.35, ao_dist=8, mottle=0.35, mottle_scale=0.12, bump=0.3, bump_scale=0.7)


def drift(m, spots, material, line='drift'):
    """Soft heaps of snow or sand: (x, y, half width, half depth, height)."""
    for i, (x, y, w, d, h) in enumerate(spots):
        m.soft(P(x, y, 0), (w, d * KY, h), material, 0.95, 0.95, line='%s%d' % (line, i))


def blanket_mesh(seed, w, d, thick=3.0, share=0.6, size=26.0, edge=5.0, holes=(), step=2.3):
    """A sheet of snow, w x d, with a wavy rim and bare patches: where there is none it dips below z = 0."""
    def f():
        from mathutils import noise
        nx, ny = max(5, int(w / step)), max(5, int(d / step))
        pts = [(-w / 2 + w * i / nx, -d / 2 + d * j / ny) for j in range(ny + 1) for i in range(nx + 1)]
        n = [noise.noise(Vector((x / size, y / size, seed * 7.31))) + 0.35 * noise.noise(Vector((x / size * 2.7, y / size * 2.7, seed * 3.7 + 9))) for x, y in pts]
        thr = sorted(n)[min(len(n) - 1, int((1 - share) * len(n)))] - (0.3 if share >= 1 else 0)
        vs, fs = [], []
        for (x, y), q in zip(pts, n):
            k = (q - thr) / 0.2
            wob = noise.noise(Vector((x / 9, y / 9, seed + 0.5)))
            k = min(k, (min(w / 2 - abs(x), d / 2 - abs(y)) / edge) * 1.5 - 0.5 - 0.7 * wob)
            deep = 2.6
            for hx, hy, rx, ry in holes:
                k2 = (math.hypot((x - hx) / rx, (y - hy) / ry) - 1 - 0.16 * wob) * 5
                k, deep = min(k, k2), 14 if k2 < -0.3 else deep
            vs.append((x, y, thick * math.sqrt(min(1, k)) * (0.86 + 0.3 * q) if k > 0 else -deep * min(1, -k * 1.6)))
        for j in range(ny):
            for i in range(nx):
                a = j * (nx + 1) + i
                fs.append((a, a + 1, a + nx + 2, a + nx + 1))
        me = kit.bpy.data.meshes.new('blanket')
        me.from_pydata(vs, [], fs)
        return me
    return kit._cache(('blanket', seed, w, d, thick, share, size, edge, tuple(holes)), f)


def around(r0, r1, n, seed=0, squash=0.72, front=True):
    """Spots in a ring round an object, most of them on the side facing us."""
    rng = random.Random(seed)
    for i in range(n):
        a = rng.uniform(0.05, 0.95) * math.pi if front and i % 4 else rng.uniform(0, TAU)
        r = rng.uniform(r0, r1)
        yield i, r * math.cos(a), r * math.sin(a) * squash, rng


def branches(m, seed, p, r, L, material, depth=3, spread=0.75, up=0.55, line='br', tips=None):
    """A bare crown, growing from `p` upwards."""
    rng = random.Random(seed)
    tips = [] if tips is None else tips

    def grow(p, d, L, r, k):
        q = p + d * L * 0.55 + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * L * 0.06
        d2 = (d + Vector((rng.uniform(-0.25, 0.25), rng.uniform(-0.2, 0.2), 0.12))).normalized()
        e = q + d2 * L * 0.5
        m.tube([p, q, e], [r, r * 0.82, r * 0.62], material, line, 9)
        tips.append((e, r * 0.62, k))
        if not k:
            m.tube([e, e + d2 * L * 0.3], [r * 0.6, 0.15], material, line, 7)
            return
        n = 3 if k == depth else 2 + (rng.random() < 0.45)
        a0 = rng.uniform(0, TAU)
        for j in range(n):
            a = a0 + TAU * j / n + rng.uniform(-0.4, 0.4)
            nd = (d2 * up + Vector((math.cos(a), math.sin(a) * 0.8, 0.25)) * spread).normalized()
            grow(e, nd, L * rng.uniform(0.64, 0.82), r * 0.64, k - 1)
    grow(Vector(p), Vector((0.05, 0, 1)).normalized(), L, r, depth)
    return tips


# ---- snow ------------------------------------------------------------------------------------------
S_LEAF = {'pine0': ('#2a7f68', '#4ba088', '#195a4d'), 'pine1': ('#2f7a86', '#55a3ab', '#1c5663'), 'frost0': ('#b7dcee', '#e4f5ff', '#86b6d6'), 'frost1': ('#c3d2f2', '#ebf1ff', '#93a6d8')}


def birch(m, H=38):
    bark = mat('#e9e5dd', rough=0.8, spec=0.15, grain=('#4b4852', 0.62, 'x', 0.95), ao=0.55, ao_dist=5, wear=0.2, bump=0.3)

    def build():
        p = [(lathe_mesh([(0, 0), (7.6, 0), (5.6, 3.0), (4.6, 9), (4.0, 24), (3.5, H), (0, H)], 22), Matrix.Identity(4))]
        for i in range(5):
            a = TAU * i / 5 + 0.3
            d = Vector((math.cos(a), math.sin(a), 0))
            p.append((tube_mesh([d * 3 + Vector((0, 0, 6)), d * 7 + Vector((0, 0, 2.4)), d * 11.4 + Vector((0, 0, 0.4)), d * 13.6 + Vector((0, 0, -1))], [3.2, 2.6, 1.7, 0.7], 10), Matrix.Identity(4)))
        return p
    m.add(fused('birch%d' % H, build, 0.7, 4), bark, None, 'trunk')
    return bark


def snow_trunk(kind):
    if kind == 'pine':
        m = W.trunk('pine')
    else:
        m = Model()
        birch(m)
        for i, (x, y, s) in enumerate(((-12, 5, 6), (11, 8, 5.4))):
            grass(m, x, y, s, i)
    drift(m, ((-7, 3, 11, 5, 3.6), (8, 5, 10, 5, 3.2), (0, 9, 8, 3.6, 2.4)), snow())
    return m


def snow_canopy(name):
    kind, look = name[:-1], int(name[-1])
    if kind == 'pine':
        with cover((SNOW, 0.96, 0.8, 0.95, 1.1, 13)):  # patches, so that the green still shows
            m = W.canopy(name, S_LEAF[name])
        sn = snow()
        for i, (u, r) in enumerate(((36, 15.5), (49, 12.2), (61, 8.6))):  # heavy loads on the tiers
            for k in range(6 - i):
                a = TAU * k / (6 - i) + i * 0.9 + look
                m.soft(Vector((r * math.cos(a), r * math.sin(a), u - 4)), (5.4 - i * 0.8, 5.0 - i * 0.8, 2.5), sn, 0.95, 0.95, rot=R('Z', math.degrees(a)) @ R('Y', 34), line='~sl%d%d' % (i, k))
        m.soft((0, 0, 73), (2.7, 2.7, 3.0), sn, 0.95, 0.95, line='~top')
        return m
    if kind == 'frost':
        with cover((SNOW, 0.9, 0.78, 0.98, 0.9, 12)):
            return W.canopy('leafy%d' % look, S_LEAF[name])
    m = Model()  # a bare birch
    bark = mat('#e9e5dd', rough=0.8, spec=0.15, grain=('#4b4852', 0.62, 'x', 0.95), ao=0.55, ao_dist=5, wear=0.2)
    tips = branches(m, 5 + look * 4, (0, 0, 30), 3.8, 20, bark, 3, 1.05, 0.45)
    sn = snow()
    for i, (e, r, k) in enumerate(tips):
        if k and i % 2 == 0:
            m.soft(e + Vector((0, 0, r * 0.7)), (r * 1.7 + 1.3, r * 1.6 + 1.1, r * 0.7 + 0.8), sn, 0.95, 0.95, line='~sn%d' % i)
    return m


def snow_rock(look, ore=None):
    m = W.rock(look, ore)
    drift(m, ((-13, 8, 9, 4.6, 3.2), (12, 10, 9, 4.4, 3.0)), snow())
    return m


def snow_bush(look):
    m = Model()
    if look == 0:  # holly
        with cover((SNOW, 0.95, 0.72, 0.95, 0.9, 7)):
            m.merge(W.bush(0, ('#2f8560', '#52a87d', '#1d5c48')))
    elif look == 1:  # a shrub that kept its dry leaves
        with cover((SNOW, 0.95, 0.72, 0.95, 0.9, 7)):
            m.merge(W.bush(2, ('#c07a3a', '#e0a050', '#8f552e')), S(0.94))
    else:  # a young fir
        m.push(S(0.52))
        m.merge(snow_canopy('pine0'))
        m.pop()
        m.cyl((0, 0, 0), (0, 0, 9), 2.6, 2.0, wood('#7a4e36'), 0.4, 'st')
        grass(m, -9, 6, 5, 1)
    drift(m, ((-9, 7, 9, 4, 2.8), (9, 8, 8, 4, 2.6)), snow())
    return m


def lamp_post(m, u, lit, c='#ffd88a'):
    """A lantern hanging at height u, at the origin."""
    ir = steel('#4b566b')
    m.cyl((0, 0, u - 9), (0, 0, u - 1.6), 3.3, 3.9, glow(c, 1.6) if lit else mat('#5c6f7e', rough=0.2, spec=0.7), 0.5, 'lgl')
    for k in range(4):
        a = TAU * k / 4 + 0.4
        m.limb((3.9 * math.cos(a), 3.9 * math.sin(a), u - 9), (4.3 * math.cos(a), 4.3 * math.sin(a), u - 1.4), 0.55, 0.55, ir, '~lbar%d' % k)
    m.cyl((0, 0, u - 10.6), (0, 0, u - 8.8), 4.3, 4.3, ir, 0.5, 'lb')
    m.add(lathe_mesh([(0, 0), (5.8, 0), (5.4, 1.2), (1.6, 4.4), (0, 4.6)], 24), ir, T(0, 0, u - 1.8), 'lt')


def snow_lamp(look):
    m = Model()
    w = wood('#7d5236')
    m.cyl((0, 0, 0), (0, 0, 44), 2.7, 2.2, w, 0.5, 'post')
    m.box(V(6.4, 0, 41), (17, 2.8, 2.8), wood('#7d5236', 'x'), 0.6, None if not look else R('Y', 16), 'arm')
    m.limb(V(1.4, 0, 32), V(8, 0, 40), 1.0, 1.0, w, 'brace')
    if not look:
        m.push(T(V(12.6, 0, 37)))
        lamp_post(m, 0, True)
        m.pop()
    else:  # fallen off
        m.push(T(V(12, 5, 4.6)) @ R('X', 70) @ R('Z', 30))
        lamp_post(m, 5, False)
        m.pop()
    drift(m, ((-3, 3, 8, 4.4, 4.4), (5, 5, 7, 3.4, 2.6)), snow())
    return m


def icicle(m, p, L, r=1.0, line='~ici'):
    m.add(lathe_mesh([(0, 0), (1, 0), (0.62, 0.45), (0, 1)], 10), mat('#bfe8ff', rough=0.08, spec=0.9, emit=0.12, emit_color='#7fd0ff', ao=0.2), T(p) @ R('X', 180) @ S(r, r, L), line)


DUSTED = (SNOW, 0.3, 0.45, 0.8, 1.6, 15)  # a thin layer on tiles and beams that the thick snow left free


def snow_roof(v, tw, th):
    with cover(DUSTED):
        m = W.house_roof(v, tw, th)
    Wd, H = tw * 32 + 10, th * 32 + 8
    rng = random.Random(v * 3 + tw + th)
    sn = snow()
    eave, rise = WH - 3.0, 42
    half = H / 2 * KY
    L, ang = math.hypot(half, rise), math.degrees(math.atan2(rise, half))
    for s in (-1, 1):  # thick sheets of snow on both slopes
        F = T(0, -s * half, eave) @ (Matrix.Identity(4) if s > 0 else R('Z', 180)) @ R('X', ang)
        holes = ((Wd * 0.2, L * 0.44 - L / 2, Wd * 0.15, L * 0.21),) if s > 0 else ()
        m.add(blanket_mesh(v * 9 + tw * 2 + th + s, Wd - 3, L - 1, 4.2, 0.62 if s > 0 else 0.74, 34, 5, holes), sn, F @ T(0, L / 2, 3.6), 'sheet%d' % s)
    x = -Wd / 2 + 3
    while x < Wd / 2 - 3:  # snow hanging over the edge of the roof, with icicles
        w = rng.uniform(7, 13)
        if rng.random() < 0.62:
            m.soft(P(x + w / 2, H / 2 - 0.6, eave + 3.6), (w * 0.62, 5.0, rng.uniform(3.2, 4.8)), sn, 0.85, 0.85, line='eave')
        if rng.random() < 0.75:
            icicle(m, P(x + w / 2, H / 2 + 1.8, eave + 0.6), rng.uniform(6, 13), rng.uniform(1.1, 1.8))
        x += w
    n = int(Wd // 15)
    for i in range(n):  # and a thick roll of it on the ridge
        if (i * 7 + v) % 5:
            m.soft(Vector((-Wd / 2 + (i + 0.5) * Wd / n, 0, eave + rise + 4.4)), (Wd / n * 0.62, 6.2, 3.6), sn, 0.9, 0.9, line='rsn')
    m.soft(P(-Wd / 2 + 34, -H * 0.12, eave + 52.6), (12, 9, 3.4), sn, 0.7, 0.7, line='chsn')
    return m


def on_wall(m, x, y, w, d, seed):
    """Snow lying on the top of a wall."""
    m.add(blanket_mesh(seed, w - 1.6, d * KY - 2.4, 4.0, 1.0, 26, 6), snow(), T(P(x, y, WH + 1.4)), 'top%d' % seed)


def snow_front(v, n, door_right):
    with cover(DUSTED):
        m = W.house_front(v, n, door_right)
    wd, s = n * 32, 1 if door_right else -1
    on_wall(m, -s * 2.6, 0, wd - 5.4, 32, n)
    drift(m, [(-s * (wd / 2 - 12 - i * 19), 18 + (i % 2) * 2, 14, 5, 7 - i * 1.6) for i in range(n)], snow())
    return m


def snow_side(v, n):
    with cover(DUSTED):
        m = W.house_side(v, n)
    on_wall(m, 0, 0, 32, n * 32, n + 4)
    drift(m, [(sx * 16.6, -n * 16 + 16 + i * 30, 4.4, 15, 5) for i in range(n) for sx in (-1, 1)], snow(), 'ds')
    return m


def snow_base(v, tw, th):
    with cover(DUSTED):
        m = W.house_base(v, tw, th)
    on_wall(m, 0, -th * 16 + 16, tw * 32, 32, tw + 20)
    with cover(None):
        for i, (x, y, w, d) in enumerate(((6, th * 16 - 42, 26, 9), (-tw * 16 + 48, th * 16 - 46, 15, 7), (-14, th * 16 - 26, 34, 8))):  # blown in through the door
            m.add(blanket_mesh(i + 40, w * 2, d * 2 * KY, 1.6, 1.0, 20, 9), snow(), T(P(x, y, 2.6)), '~in%d' % (i % 2))
    return m


def snow_ruin(look, tall):
    with cover((SNOW, 0.8, 0.8, 1.0, 1.5, 17)):
        m = W.ruin(look, tall)
    w, h = (64, 128) if tall else (128, 64)
    rng = random.Random(look + tall * 5)
    drift(m, [(rng.uniform(-w / 2 + 14, w / 2 - 14), rng.uniform(-h / 2 + 22, h / 2 - 8), rng.uniform(9, 17), rng.uniform(4, 8), rng.uniform(4, 7)) for _ in range(6)] + [(0, h / 2 - 2, w * 0.36, 5, 4.6)], snow())
    return m


def snow_wreck(kind, opened):
    with cover((SNOW, 0.96, 0.86, 0.99, 1.0, 12)):
        m = W.wreck(kind, opened)
    sn = snow()
    for i, (s, f, w, d, h) in enumerate(((20, 14, 7, 17, 7), (-20, -12, 7, 19, 8), (-19, 24, 6, 10, 5), (18, -26, 6, 11, 5), (3, 41, 14, 5, 5.4))):
        m.soft(V(s, f, 0), (w, d, h), sn, 0.95, 0.95, line='drift%d' % i)
    return m


def crystal_cluster(m, spots, line='~cr', c='#a8e6ff'):
    ic = mat(c, rough=0.07, spec=0.95, coat=0.6, emit=0.3, emit_color='#3fb4f5', ao=0.35, ao_dist=4)
    for i, (x, y, r, L, dx, dy) in enumerate(spots):
        m.add(lathe_mesh([(0, 0), (0.82, 0), (1, 0.62), (0, 1)], 6), ic, aim_matrix(P(x, y, 0), P(x, y, 0) + Vector((dx, -dy, 1))) @ S(r, r, L), '%s%d' % (line, i))


def snow_nest():
    with cover((SNOW, 0.95, 0.72, 0.97, 1.1, 10)):
        m = W.nest()
    crystal_cluster(m, ((-38, 6, 4.4, 26, -0.45, -0.1), (-33, 16, 3.2, 17, -0.6, 0.2), (37, 2, 4.8, 28, 0.4, -0.1), (41, 10, 3.0, 15, 0.8, 0.2), (16, -30, 4.0, 24, 0.2, -0.4), (-18, -29, 4.4, 22, -0.3, -0.4), (22, 26, 2.8, 12, 0.4, 0.5)))
    drift(m, ((-30, 24, 13, 5, 4.4), (28, 25, 14, 5, 4.4), (0, 34, 16, 4, 3.4)), snow())
    return m


def snow_leftover(kind, look):
    m = W.stump('pine' if kind == 'pine' else 'leafy', look) if kind in ('pine', 'frost', 'bare') else W.broken_rock(look, None if kind == 'rock' else kind)
    drift(m, ((-10, 5, 8, 4, 2.8), (9, 8, 8, 3.6, 2.4)), snow())
    return m


SNOW_STYLE = [
    dict(clad='logs', wall='#a9713f', top='#8a5c39', trim='#5d3c26', floor=('#c08d58', '#b27f4c', '#cc9a64'), rug='#2f6fb8', rug2='#e8f2ff', roof=('#8f4a3c', '#7f4034', '#a05747'), ridge='#6d342b', paper='#c9dce8'),
    dict(clad='boards', wall='#b8453d', boards=['#c04a40', '#b04037', '#cc564a'], top='#8f3a34', trim='#eef3f7', floor=('#a98a63', '#9c7d57', '#b69770'), rug='#c9423e', rug2='#fff0dc', roof=('#4f6a8c', '#456080', '#5b789c'), ridge='#3b5270', paper='#f0c98a'),
    dict(clad='brick', wall='#8d9cb4', bricks=['#9aa8bd', '#8b9ab1', '#a9b5c7', '#7f8ea6'], top='#6f7e96', trim='#5a4032', floor=('#9c7450', '#8f6846', '#ab825c'), rug='#5a8f6a', rug2='#f3e6b0', roof=('#3f7d7a', '#36706d', '#4c8e8a'), ridge='#2d5d5b', paper='#d7c2dc'),
]


# ---- ways to clad a wall -----------------------------------------------------------------------------
def clad_logs(m, st, cx, y, w, line, rng):
    for i in range(5):
        c = rng.choice([st['wall'], light(st['wall'], 0.12), dark(st['wall'], 0.12)])
        m.cyl(P(cx - w / 2 + 0.2, y - 0.6, 3.6 + i * 6.3), P(cx + w / 2 - 0.2, y - 0.6, 3.6 + i * 6.3), 3.4, 3.4, wood(c, 'z'), 0.8, '~%slg%d' % (line, i))


def clad_adobe(m, st, cx, y, w, line, rng):
    wa = mat(st['wall'], rough=0.95, spec=0.05, mottle=0.5, mottle_scale=0.08, ao=0.45, ao_dist=8, bump=0.35, bump_scale=0.3)
    blk(m, cx, y - 0.6, 0, w, 2.0, 30.5, wa, 1.6, line + 'pl')
    blk(m, cx, y + 0.4, 0, w, 2.3, 4.6, mat(st.get('foot', dark(st['wall'], 0.2)), rough=0.95, ao=0.4), 1.2, line + 'ft')
    x = cx - w / 2 + 8
    while x < cx + w / 2 - 4:  # beam ends
        m.cyl(P(x, y - 0.5, 28.4), P(x, y + 5.2, 28.0), 2.3, 2.3, wood('#8d5a31', 'y'), 0.6, '~%sbe%d' % (line, x))
        x += 16
    for _ in range(max(1, int(w // 40))):  # the plaster came off here and there
        px, pu = cx + rng.uniform(-w / 2 + 9, w / 2 - 9), rng.uniform(8, 20)
        for k in range(4):
            blk(m, px + (k % 2) * 5.6 - 2.8 + (k // 2) * 2, y + 0.7, pu + (k // 2) * 3.4, 5.2, 0.8, 3.0, stone('#c08a5c', mottle=0.3), 0.4, '~%sbk' % line)


def clad_concrete(m, st, cx, y, w, line, rng):
    wa = mat(st['wall'], rough=0.9, spec=0.12, mottle=0.6, mottle_scale=0.1, ao=0.5, ao_dist=7, bump=0.25)
    n = max(1, round(w / 32))
    for i in range(n):
        for k in range(2):
            blk(m, cx - w / 2 + (i + 0.5) * w / n, y - 0.4, 0.4 + k * 15.2, w / n - 0.7, 2.0, 14.6, wa, 0.6, '%spn%d%d' % (line, i, k))
    blk(m, cx, y + 0.2, 0, w, 2.0, 3.2, mat(dark(st['wall'], 0.35), rough=0.9, ao=0.4), 0.5, line + 'ft')
    for _ in range(max(1, int(w // 32))):  # cracks
        px, pu = cx + rng.uniform(-w / 2 + 6, w / 2 - 6), rng.uniform(9, 25)
        for k in range(3):
            nx, nu = px + rng.uniform(-3, 3), pu - rng.uniform(2, 4.4)
            m.limb(P(px, y + 0.8, pu), P(nx, y + 0.8, nu), 0.32, 0.26, ink_mat('#3a3f4c'), '~crk')
            px, pu = nx, nu


def clad_tiles(m, st, cx, y, w, line, rng):
    n, a = max(1, round(w / 8)), mat(st['wall'], rough=0.3, spec=0.5, ao=0.35, mottle=0.2)
    b = mat(st.get('tile2', '#7cc4b4'), rough=0.3, spec=0.5, ao=0.35, mottle=0.2)
    for i in range(n):
        for k in range(4):
            if rng.random() < 0.09:
                continue
            blk(m, cx - w / 2 + (i + 0.5) * w / n, y - 0.4, 0.5 + k * 7.6, w / n - 0.5, 1.8, 7.2, b if k == 1 else a, 0.4, '~%stl%d' % (line, k))


W.CLAD.update(logs=clad_logs, adobe=clad_adobe, concrete=clad_concrete, tiles=clad_tiles)


def arch_window(m, st, x, y, boarded=True, broken=False):
    """A round-topped hole in thick plaster with crooked shutters."""
    fr, dk, sh = mat(st['trim'], rough=0.8, ao=0.4, wear=0.3), ink_mat('#2a2430'), wood(st.get('shutter', '#3f8f9a'))
    blk(m, x, y + 0.5, 9.0, 18, 2.0, 12.4, fr, 0.8, 'wf%d' % x)
    m.cyl(P(x, y - 0.6, 21), P(x, y + 1.5, 21), 9.0, 9.0, fr, 0.8, 'wf%d' % x)
    blk(m, x, y + 1.4, 11.0, 13, 1.0, 10.4, dk, 0.2, 'wg%d' % x)
    m.cyl(P(x, y + 0.6, 21), P(x, y + 1.9, 21), 6.5, 6.5, dk, 0.2, 'wg%d' % x)
    blk(m, x, y + 1.8, 6.8, 21, 4.0, 2.6, fr, 0.8, 'ws%d' % x)
    for sx in (-1, 1):
        if broken and sx > 0:
            m.box(P(x + 12.6, y + 2.6, 12), (7.6, 1.6, 14), sh, 0.5, R('Y', 24), 'sh1')
        else:
            m.box(P(x + sx * 12.4, y + 1.8, 17.4), (7.0, 1.6, 15.6), sh, 0.5, None, 'sh%d' % sx)
            for k in range(3):
                m.box(P(x + sx * 12.4, y + 2.6, 12.8 + k * 4.6), (5.0, 1.0, 1.1), dark(st.get('shutter', '#3f8f9a'), 0.3) and mat(dark(st.get('shutter', '#3f8f9a'), 0.3), ao=0.2), 0.3, None, '~sl%d' % sx)
    if boarded:
        m.box(P(x, y + 2.6, 17.6), (17, 1.4, 3.6), wood('#c99355', 'x'), 0.5, R('Y', -9), 'bo%d' % x)


def shop_window(m, st, x, y, boarded=True, broken=False):
    """A wide pane with cracks, under an awning or a sign."""
    fr = steel(st.get('frame', '#5d6b80'))
    blk(m, x, y + 0.6, 4.6, 28, 2.2, 19.4, fr, 0.7, 'wf%d' % x)
    blk(m, x, y + 1.5, 6.2, 25, 1.4, 16.2, mat('#2c4658', rough=0.08, spec=0.9, ao=0.2) if not broken else ink_mat('#1f2533'), 0.3, 'wg%d' % x)
    m.box(P(x - 5, y + 2.4, 15), (1.6, 0.6, 15), glow('#9fd6ee', 0.5), 0.2, R('Y', 30), '~gl')
    cx, cu = x + 5, 13
    for a in range(6):
        q = TAU * a / 6 + 0.4
        m.limb(P(cx, y + 2.5, cu), P(cx + 6.4 * math.cos(q), y + 2.5, cu + 5.4 * math.sin(q)), 0.3, 0.14, mat('#e4f3fb', ao=0), '~crk')
    if boarded:
        m.box(P(x - 4, y + 3.0, 10), (27, 1.4, 4.0), wood('#c99355', 'x'), 0.5, R('Y', 7), 'bo%d' % x)
    a, b = mat(st['awning'][0], rough=0.8, ao=0.35), mat(st['awning'][1], rough=0.8, ao=0.35)
    for i in range(6):  # striped awning
        m.box(P(x - 13.5 + i * 5.4, y + 5.4, 26.4), (5.3, 11.5, 1.4), a if i % 2 else b, 0.4, R('X', 24), '~aw%d' % i)
        m.soft(P(x - 13.5 + i * 5.4, y + 9.6, 23.4), (2.6, 0.9, 2.2), a if i % 2 else b, 0.8, 0.8, line='~aw%d' % i)


def neon_window(m, st, x, y, boarded=True, broken=False):
    """Two narrow windows with a glowing cross between them."""
    fr = mat(st['trim'], rough=0.6, ao=0.35, wear=0.3)
    for sx in (-1, 1):
        blk(m, x + sx * 8.6, y + 0.6, 7.6, 11, 2.0, 17.4, fr, 0.6, 'wf%d' % sx)
        blk(m, x + sx * 8.6, y + 1.4, 9.2, 8.2, 1.3, 14.4, mat('#2c4658', rough=0.08, spec=0.9, ao=0.2) if sx < 0 or not broken else ink_mat('#1f2533'), 0.3, 'wg%d' % sx)
        blk(m, x + sx * 8.6, y + 1.8, 15.6, 8.2, 1.2, 1.2, fr, 0.2, 'wc%d' % sx)
    if boarded:
        m.box(P(x + 8.6, y + 2.8, 14), (15, 1.4, 3.8), wood('#c99355', 'x'), 0.5, R('Y', 12), 'bo%d' % x)
    blk(m, x, y + 2.0, 26, 13, 3.4, 13, steel('#4b566b'), 0.9, 'sgn')
    gr = glow('#56f0a4', 1.5)
    blk(m, x, y + 3.9, 31.0, 9.4, 1.0, 3.0, gr, 0.3, '~crs')
    blk(m, x, y + 3.9, 27.8, 3.0, 1.0, 9.4, gr, 0.3, '~crs')


W.WINDOW.update(arch=arch_window, shop=shop_window, neon=neon_window)


def holed_mesh(seed, w, d, hx, hy, rx, ry, thick=5.0):
    """A flat slab w x d with a ragged hole in it, its top at z = 0."""
    def f():
        rng = random.Random(seed)
        n = 26
        rim = []
        for i in range(n):
            a = TAU * i / n
            q = rng.uniform(0.78, 1.16)
            rim.append(Vector((hx + rx * q * math.cos(a), hy + ry * q * math.sin(a), 0)))
        out = []
        for p in rim:  # straight on from the middle of the hole to the edge of the slab
            dx, dy = p.x - hx, p.y - hy
            t = min(((math.copysign(w / 2, dx) - hx) / dx) if abs(dx) > 1e-4 else 1e9, ((math.copysign(d / 2, dy) - hy) / dy) if abs(dy) > 1e-4 else 1e9)
            out.append(Vector((hx + dx * t, hy + dy * t, 0)))
        vs, fs = [], []

        def quad(*q):
            b = len(vs)
            vs.extend(q)
            fs.append(tuple(range(b, b + len(q))))
        for i in range(n):
            j = (i + 1) % n
            a, b, c, e = rim[i], out[i], out[j], rim[j]
            corner = [] if abs(b.x - c.x) < 1e-3 or abs(b.y - c.y) < 1e-3 else [Vector((b.x if abs(abs(b.x) - w / 2) < 1e-3 else c.x, b.y if abs(abs(b.y) - d / 2) < 1e-3 else c.y, 0))]
            quad(a, b, *corner, c, e)
            quad(e, e - Vector((0, 0, thick)), a - Vector((0, 0, thick)), a)
        me = kit.bpy.data.meshes.new('holed')
        me.from_pydata(vs, [], fs)
        return me
    return kit._cache(('holed', seed, w, d), f)


# ---- flat roofs (desert and city) ----------------------------------------------------------------------
def flat_roof(v, tw, th, st, floor, parapet, cap, seed=0):
    """Floor, parapet all round and a hole with splintered beams. Returns the model, its size and the height of the floor."""
    m = Model()
    w, h = tw * 32 + 8, th * 32 + 6
    z = WH + 1.0
    rng = random.Random(seed + v * 5 + tw + th * 3)
    hx, hy, hr = (w * 0.2 if v != 1 else -w * 0.2), h * 0.14, 19
    m.add(holed_mesh(v * 7 + tw + th, w - 4, (h - 4) * KY, hx, -hy * KY, hr * 1.25, hr * KY), floor, T(0, 0, z), 'fl')
    m.box(P(hx, hy, z - 8), (hr * 2.9, hr * 2.6, 1), ink_mat('#2b2028'), 0.2, None, 'dark')
    for i in range(4):
        m.box(P(hx - 21 + i * 14, hy, z - 3.8), (3.2, hr * 2.7, 3.0), wood('#8d5a31', 'y'), 0.5, R('Y', rng.uniform(-8, 8)), 'bm%d' % i)
    for i in range(7):
        a = rng.uniform(0, TAU)
        s = rng.uniform(2.0, 4.0)
        m.add(hull_mesh(i + seed, 14, 0.12, (1.1, 1, 0.8), 0.2, 0.2), parapet, T(P(hx + hr * 1.35 * math.cos(a), hy + hr * 1.05 * math.sin(a), z + s * 0.3)) @ R('Z', i * 50) @ S(s), 'rb%d' % i)
    t, hh = 7.0, 8.4
    for sx in (-1, 1):
        blk(m, sx * (w / 2 - t / 2), 0, z - 6, t, h, hh + 6, parapet, 1.2, 'par')
        blk(m, sx * (w / 2 - t / 2), 0, z + hh - 0.6, t + 1.6, h + 1.6, 1.8, cap, 0.8, 'cap')
    for sy in (-1, 1):
        blk(m, 0, sy * (h / 2 - t / 2), z - 6, w - t * 1.4, t - 0.1, hh + 5.9, parapet, 0.4, 'par')
        blk(m, 0, sy * (h / 2 - t / 2), z + hh - 0.6, w - t * 1.4, t + 1.5, 1.78, cap, 0.4, 'cap')
    return m, w, h, z, rng


def jar(m, x, y, u, s, c, line, lid=False):
    ma = mat(c, rough=0.7, spec=0.25, ao=0.45, mottle=0.35, stripes=(light(c, 0.35), 0.21, 0.16, 'z'))
    m.add(lathe_mesh([(0, 0), (2.6, 0), (5.0, 4.4), (4.6, 8.4), (2.5, 11.4), (3.3, 13.0), (2.4, 13.0), (2.0, 11.2), (0, 11)], 26), ma, T(P(x, y, u)) @ S(s), line)
    if lid:
        m.ball(P(x, y, u + 13 * s), (3.2 * s, 3.2 * s, 1.3 * s), ma, line + 'l', n=3)


# ---- desert ------------------------------------------------------------------------------------------
def frames(pts):
    """Position, direction and two sideways axes along a line, turning with it."""
    out, u = [], None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((0.3, 1, 0.1))).normalized() if u is None else (u - d * u.dot(d)).normalized()
        out.append((p, d, u, d.cross(u)))
    return out


def ribbed(m, pts, r, c, line, n=9, spines=True, seed=0):
    """An arm of a cactus along `pts`, round at its end."""
    pts = curve(pts, 5)
    k = len(pts)
    rad = [r * (1 if i < k - 3 else (0.97, 0.8, 0.38)[i - k + 3]) for i in range(k)]
    a, b = mat(dark(c, 0.16), rough=0.7, spec=0.2, ao=0.5, ao_dist=5), mat(c, rough=0.6, spec=0.3, ao=0.5, ao_dist=5, mottle=0.3)
    m.tube(pts, [q * 0.9 for q in rad], a, line)
    m.ball(pts[-1], r * 0.36, b, line, n=3)
    fr = frames(pts)
    for j in range(n):
        q = TAU * j / n
        side = [p + (u * math.cos(q) + v * math.sin(q)) * rad[i] * 0.8 for i, (p, d, u, v) in enumerate(fr)]
        m.tube(side, [max(0.3, x * 0.3) for x in rad], b, line, 8)
        if spines:
            for i in range(1 + (j + seed) % 2, k - 1, 2):
                p, d, u, v = fr[i]
                o = u * math.cos(q) + v * math.sin(q)
                if o.y < 0.35:
                    m.ball(p + o * rad[i] * 1.08, 0.5, mat('#fff3cf', ao=0), '~sp', n=2)


def blossom(m, p, s, c, k=0):
    for z in range(6):
        a = TAU * z / 6 + k
        m.ball(Vector(p) + Vector((1.9 * s * math.cos(a), 1.9 * s * math.sin(a), 0)), (1.5 * s, 1.5 * s, 1.1 * s), mat(c, ao=0.15, rough=0.6), '~bl%d' % k, n=2)
    m.ball(Vector(p) + Vector((0, 0, 0.9 * s)), 1.3 * s, mat('#ffd34a', ao=0), '~bc%d' % k, n=2)


def desert_trunk(kind):
    m = Model()
    if kind == 'cactus':
        ribbed(m, [(0, 0, -2), (0, 0, 9), (0, 0, 18), (0, 0, 27)], 7.6, '#5fae5c', 'trunk', 10)
        for i, (x, y, s) in enumerate(((-13, 5, 3.4), (12, 6, 2.8), (-6, 10, 2.4), (8, 11, 2.2))):
            m.add(hull_mesh(20 + i, 16, 0.12, (1.15, 1, 0.8), 0.2), stone(W.ROCK[None][i % 3]), T(P(x, y, s * 0.5)) @ S(s), 'pb%d' % i)
    elif kind == 'palm':
        path = curve([(-3, 0, -2), (-2, 0, 12), (1.4, 0, 27), (6.4, 0, 42), (10, 0, 52)], 3)
        for i in range(len(path) - 1):  # rings of old leaf bases
            a, b = path[i], path[i + 1]
            r = 5.8 - 2.2 * i / len(path)
            m.cyl(a, b + (b - a) * 0.1, r * 0.82, r * 1.06, wood(['#b88a57', '#a87a49'][i % 2], 'z'), 0.7, 'tr%d' % i)
        for i, (x, y, s) in enumerate(((-12, 5, 7), (9, 8, 6), (-4, 10, 5.4))):
            grass(m, x, y, s, i)
    else:  # a dead tree
        bark = mat('#9a7a5c', rough=0.9, spec=0.1, grain=('#5a4232', 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.4, bump=0.5)

        def build():
            p = [(lathe_mesh([(0, 0), (8.0, 0), (5.8, 3.0), (4.6, 9), (3.8, 30), (0, 30)], 20), Matrix.Identity(4))]
            for i in range(6):
                a = TAU * i / 6 + 0.2
                d = Vector((math.cos(a), math.sin(a), 0))
                p.append((tube_mesh([d * 3 + Vector((0, 0, 6)), d * 8 + Vector((0, 0, 3)), d * 14 + Vector((0, 0, 1.4)), d * 18 + Vector((0, 0, -1))], [3.0, 2.4, 1.7, 0.7], 9), Matrix.Identity(4)))
            return p
        m.add(fused('deadtrunk', build, 0.7, 3), bark, None, 'trunk')
        grass(m, -13, 6, 6, 0)
    drift(m, ((9, 4, 9, 4, 2.2), (-8, 6, 9, 4, 1.8)), sand())
    return m


def frond_mesh(seed, part):
    """A palm leaf of length 1 along +x, arching down. part 0, 1: its two halves; 2: the rib."""
    def f():
        rng = random.Random(seed)
        drop, lift = rng.uniform(0.72, 0.95), rng.uniform(0.5, 0.66)

        def at(t):
            return Vector((t * (1 - 0.18 * t), 0, lift * t - drop * t * t))
        vs, fs = [], []
        if part == 2:
            for i in range(9):
                t = i / 8
                p, w = at(t), 0.022 * (1.15 - t)
                vs += [p + Vector((0, -w, 0.004)), p + Vector((0, w, 0.004)), p + Vector((0, 0, 0.03))]
            for i in range(8):
                b = i * 3
                fs += [(b, b + 3, b + 5, b + 2), (b + 1, b + 2, b + 5, b + 4)]
        else:
            s = -1 if part else 1
            n = 15
            for i in range(n):
                t = 0.1 + 0.9 * i / (n - 1)
                p, q = at(t), at(min(1, t + 0.05))
                d = (q - p).normalized() if t < 1 else (at(1) - at(0.95)).normalized()
                L = 0.33 * math.sin(math.pi * (0.16 + 0.8 * t)) ** 0.7 * rng.uniform(0.86, 1.1)
                o = (Vector((0, s, 0)) + d * 0.75 + Vector((0, 0, -0.42 - 0.3 * t))).normalized()
                w = 0.04
                b = len(vs)
                vs += [p - d * w * 0.6, p + d * w, p + o * L * 0.55 + d * w * 1.5, p + o * L, p + o * L * 0.5 - d * w * 0.7]
                fs += [(b, b + 1, b + 2, b + 3, b + 4)]
        me = kit.bpy.data.meshes.new('frond')
        me.from_pydata(vs, [], fs)
        return me
    return kit._cache(('frond', seed, part), f)


def desert_canopy(name):
    m = Model()
    kind, look = name[:-1], int(name[-1])
    if kind == 'cactus':
        c = ['#5fae5c', '#74b552', '#4fa173'][look]
        if look == 2:  # organ pipe
            for i, (x, y, h, r) in enumerate(((0, 0, 62, 7.2), (-13, 3, 46, 6.0), (12, 4, 52, 6.2), (5, 11, 36, 5.0), (-6, 12, 30, 4.8))):
                b = P(x * 0.35, y * 0.3, 14)
                ribbed(m, [b, P(x * 0.8, y * 0.8, 20), P(x, y, 27), P(x, y, h)], r, c, 'arm%d' % i, 9, seed=i)
                if i in (0, 2, 3):
                    blossom(m, P(x, y, h + r * 0.36), 1.0, '#ff7fae', i)
        else:
            ribbed(m, [(0, 0, 16), (0, 0, 32), (0, 0, 48), (0, 0, 66 if not look else 54)], 7.8, c, 'body', 10)
            blossom(m, (0, -1, (66 if not look else 54) + 2.6), 1.25, '#ff7fae' if not look else '#ffb03a', 0)
            arms = [[(5, 0, 31), (13, 0, 32), (18, 0, 39), (18.6, 0, 50), (18.6, 0, 60)], [(-5, 0, 23), (-12, 0, 24), (-16.6, 0, 30), (-17, 0, 40), (-17, 0, 47)]]
            for i, a in enumerate(arms if not look else [arms[1]]):
                ribbed(m, a, 5.0, c, 'arm%d' % i, 8, seed=i)
                e = a[-1]
                blossom(m, (e[0], -1, e[2] + 1.8), 0.95, '#ff7fae' if not look else '#ffb03a', i + 1)
    elif kind == 'palm':
        top = Vector((10, 0, 52))
        cs = [('#4fa646', '#8fd257', '#2f7d3f'), ('#6cae3c', '#b2d84e', '#4a8a36')][look]
        for ring, (n, L, up) in enumerate(((8, 33, 0), (6, 27, 0.35))):
            for i in range(n):
                a = 360 * i / n + ring * 27 + look * 14
                M = T(top + Vector((0, 0, ring * 2.4))) @ R('Z', a) @ R('Y', -math.degrees(up)) @ S(L)
                for part, c in ((0, cs[ring]), (1, cs[2] if not ring else cs[0]), (2, '#d9e07a')):
                    m.add(frond_mesh(i + ring * 8 + look * 20, part), mat(c, rough=0.55, spec=0.3, ao=0.45, ao_dist=6), M, '~fr%d%d' % (ring, i))
        for i in range(4):
            a = TAU * i / 4 + 0.5
            m.ball(top + Vector((4.2 * math.cos(a), 4.2 * math.sin(a), -2.6)), 3.3, mat('#8a5a32', rough=0.6, ao=0.4, mottle=0.5) if not look else mat('#f09a34', rough=0.4, spec=0.4, ao=0.4), 'co%d' % i, n=3)
    else:
        bark = mat('#9a7a5c', rough=0.9, spec=0.1, grain=('#5a4232', 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.4)
        tips = branches(m, 9 + look * 5, (0, 0, 24), 4.0, 20, bark, 3, 1.0, 0.45)
        if look:  # a vulture is waiting
            e = max((t for t in tips if t[2] == 0), key=lambda t: t[0].z)[0] + Vector((0, 0, 1))
            bl, pk = mat('#3b3448', rough=0.7, spec=0.3, ao=0.4, wear=0.3), mat('#f0a08c', rough=0.5, ao=0.3)
            m.soft(e + V(0, 0, 5), (4.4, 6.2, 5.2), bl, 0.9, 0.9, rot=R('X', 24), line='vb')
            m.soft(e + V(0, -6.6, 3.0), (2.8, 5.0, 1.3), bl, 0.7, 0.7, rot=R('X', -24), line='vt')
            m.add(torus_mesh(2.5, 1.2, 24, 8), mat('#f4ecdf', rough=0.9, ao=0.3), T(e + V(0, 3.0, 8.8)) @ R('X', 30), 'vr')
            m.limb(e + V(0, 3.2, 9), e + V(0, 6.2, 11.6), 1.5, 1.3, pk, 'vh')
            m.ball(e + V(0, 7.0, 12.4), 2.4, pk, 'vh', n=3)
            m.add(lathe_mesh([(0, 0), (1.3, 0), (0.9, 1.6), (0, 3.6)], 10), mat('#ffc24a', ao=0.2), aim_matrix(e + V(0, 8.8, 12.2), e + V(0, 11.4, 10.4)), 'vk')
            for sx in (-1, 1):
                m.ball(e + V(sx * 1.5, 8.6, 13.2), 0.75, ink_mat(), '~ve%d' % sx, n=2)
        else:
            for i, (e, r, k) in enumerate(tips):  # the last leaves
                if not k and i % 3 == 0:
                    leaf_ball(m, e + Vector((0, 0, 1)), 3.4, ('#c9a24c', '#e6c86a', '#94702f'), i, '~lf%d' % i, 40, 0.62, 0.3)
    return m


def desert_rock(look, ore=None):
    m = Model()
    c = W.ROCK[ore] if ore else W.ROCK[None][look]
    band = lambda q, k=2.1: stone(q, stripes=(mix(q, '#8f3f22', 0.5), k, 0.4, 'z'), wear=0.6, mottle=0.5, bump=0.4, bump_scale=0.3)
    parts = ROCKS[look] if look != 1 else [(-2, 0, 15, (1.0, 0.9, 0.62)), (11, 8, 7, (1.1, 1, 0.8)), (-15, 8, 6, (1.1, 1, 0.75))]
    for i, (x, y, r, sq_) in enumerate(parts):
        m.add(hull_mesh(look * 10 + i + 43, 30 if r > 10 else 18, 0.075, sq_, 0.35, 0.13), band(c if i != 1 else light(c, 0.12)), T(P(x, y, r * sq_[2] * 0.52)) @ R('Z', 40 * i) @ S(r), 'rk%d' % i)
    if look == 1:  # a slab balancing on a neck
        m.add(hull_mesh(71, 20, 0.08, (0.8, 0.8, 1.0), 0.2, 0.12), band(light(c, 0.06)), T(P(-2.4, 0, 17)) @ S(8.6), 'nk')
        m.add(hull_mesh(72, 26, 0.08, (1.2, 1.05, 0.5), 0.2, 0.12), band(light(c, 0.1), 3.4), T(P(-1.4, 0, 28)) @ R('Y', 5) @ S(13), 'slab')
    pebbles_ring(m, look * 5 + 2, 3, 17, 21, (light(c, 0.05), dark(c, 0.1)))
    if ore:
        W.nuggets(m, look, ore, parts, None)
    drift(m, ((12, 9, 11, 4.6, 2.8), (-14, 9, 9, 4, 2.2)), sand())
    grass(m, -17, 10, 5.6, look)
    return m


def desert_bush(look):
    m = Model()
    rng = random.Random(look + 3)
    if look == 0:  # tumbleweed
        c = ('#c99a52', '#e0b96a', '#a87a3c')
        for i, (x, y, r) in enumerate(((-3, 0, 12.4), (11, 6, 7.6))):
            o = P(x, y, r * 0.94)
            m.ball(o, r * 0.74, mat('#8a622f', rough=0.95, ao=0.6, ao_dist=6), 'tw%d' % i, n=3)
            for k in range(46 - i * 14):
                ax = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
                u = ax.orthogonal().normalized()
                v = ax.cross(u)
                a0, sp, q = rng.uniform(0, TAU), rng.uniform(1.6, 3.4), rng.uniform(0.82, 1.0)
                m.tube([o + (u * math.cos(a0 + sp * j / 5) + v * math.sin(a0 + sp * j / 5)) * r * q for j in range(6)], [0.66] * 6, mat(c[k % 3], rough=0.9, ao=0.4, ao_dist=5), '~tw%d%d' % (i, k % 9), 6)
    elif look == 1:  # barrel cacti
        for i, (x, y, r) in enumerate(((-7, 1, 9.4), (8, 4, 7.6), (1, 10, 5.2))):
            c = ['#5fae5c', '#74b552', '#4fa173'][i]
            o = P(x, y, r * 0.86)
            m.ball(o, r * 0.93, mat(dark(c, 0.16), rough=0.7, ao=0.5), 'bc%d' % i, n=4)
            for j in range(12):
                a = TAU * j / 12
                pts = [o + Vector((math.cos(a) * math.sin(q), math.sin(a) * math.sin(q), math.cos(q))) * r * 0.97 for q in [0.16 + 0.36 * z for z in range(7)]]
                m.tube(pts, [r * 0.1, r * 0.15, r * 0.17, r * 0.18, r * 0.17, r * 0.15, r * 0.12], mat(c, rough=0.6, spec=0.3, ao=0.5, ao_dist=4), 'bc%d' % i, 8)
                if math.sin(a) < 0.3:
                    for p in pts[1:6]:
                        m.ball(p + (p - o).normalized() * r * 0.17, 0.5, mat('#fff3cf', ao=0), '~sp', n=2)
            blossom(m, o + Vector((0, 0, r * 0.98)), 1.2 if i < 2 else 0.8, ['#ff7fae', '#ffb03a', '#ff7fae'][i], i)
    else:  # agave
        c = ('#6fb8a0', '#93d3b8', '#4f957f')
        for ring, (n, el, L) in enumerate(((9, 14, 19), (7, 40, 18), (5, 66, 16))):
            for i in range(n):
                a = TAU * i / n + ring * 0.4
                e = math.radians(el)
                d = Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)))
                b = Vector((0, 0, 2.4))
                M = aim_matrix(b, b + d)
                m.add(lathe_mesh([(0, 0), (1.9, 0), (3.1, 0.34 * L), (2.2, 0.72 * L), (0, L)], 12), mat(c[(i + ring) % 3], rough=0.45, spec=0.4, ao=0.5, ao_dist=5), M @ S(1, 0.42, 1), 'ag%d%d' % (ring, i))
                m.ball(b + d * L, 0.55, mat('#7a3d2e', ao=0), '~at', n=2)
    drift(m, ((-10, 8, 8, 3.4, 1.8), (10, 9, 8, 3.4, 1.8)), sand())
    grass(m, -15, 8, 5, 1)
    return m


def chest(m, opened, c, band):
    w, b = wood(c, 'x'), band
    blk(m, 0, 0, 0, 26, 17, 13, w, 0.9, 'bx')
    for x in (-11.4, 0, 11.4):
        blk(m, x, 0.2, 0, 3.2, 17.8, 13.4, b, 0.6, 'bd%d' % x)
    lid = Model()
    lid.cyl((-13, 0, 0), (13, 0, 0), 11.4, 11.4, w, 0.9, 'lid', 32)
    for x in (-11.4, 0, 11.4):
        lid.cyl((x - 1.7, 0, 0), (x + 1.7, 0, 0), 12.0, 12.0, b, 0.6, 'lb%d' % x, 32)
    if opened:
        blk(m, 0, 0, 11.4, 21, 12.6, 2, ink_mat('#2b1d18'), 0.2, 'in')
        m.push(T(P(0, -11.6, 15.4)) @ R('X', 72) @ S(1, 1, 0.52))
        m.merge(lid)
        m.pop()
        for i in range(5):
            m.ball(P(-7 + i * 3.4, 1.4 - (i % 2) * 3, 13.8), 1.5, gold(), '~cn%d' % i, n=3)
    else:
        m.push(T(P(0, 0, 12.2)) @ S(1, 1, 0.52))
        m.merge(lid)
        m.pop()
        blk(m, 0, 9.0, 8.6, 5.4, 2.0, 6.4, gold(), 0.7, 'lock')
        m.ball(P(0, 10.4, 11.4), 0.9, ink_mat(), '~kh', n=2)


def desert_crate(look, opened):
    m = Model()
    if look == 0:  # big clay jars
        for i, (x, y, s, c) in enumerate(((-6.4, -1, 1.65, '#c96f45'), (8, 2, 1.25, '#d99a5a'), (0.5, 7, 0.9, '#b85f4a'))):
            if opened and i == 0:
                m.push(T(P(-4, 2, 7.4)) @ R('Y', 84))
                jar(m, 0, 0, 0, s, c, 'jr0')
                m.pop()
                for k in range(4):
                    m.ball(P(12 + k * 2.2, 9 + (k % 2) * 2.6, 1), 1.3, gold(), '~cn%d' % k, n=3)
            else:
                jar(m, x, y, 0, s, c, 'jr%d' % i, not opened)
    elif look == 1:
        chest(m, opened, '#a8683a', gold('#e0a83a'))
    else:  # a cupboard with carved doors
        m.merge(W.crate(1, opened))
        blk(m, 8, 0, 34.2, 9, 9, 3, mat('#3f8f9a', rough=0.8, ao=0.3), 0.8, 'cloth')
    return m


def desert_lamp(look):
    """A stone bowl of embers on a pillar."""
    m = Model()
    c = '#d9a878'
    blk(m, 0, 0, 0, 13, 11, 5, stone(c), 1.0, 'b0')
    m.cyl((0, 0, 4), (0, 0, 24), 4.0, 3.4, stone(light(c, 0.1), stripes=(dark(c, 0.15), 0.3, 0.3, 'z')), 0.6, 'pl')
    m.push(T(0, 0, 24) @ (R('X', 0) if not look else R('Y', 10)))
    m.add(lathe_mesh([(0, 0), (3.6, 0), (8.4, 5.2), (8.8, 7.0), (7.2, 7.0), (6.4, 5.4), (0, 4.6)], 28), stone(dark(c, 0.1)), None, 'bw')
    rng = random.Random(4)
    for i in range(11):
        a, r = i * 2.4, 1.7 * math.sqrt(i)
        m.add(hull_mesh(i, 12, 0.1), glow(['#ff7a1e', '#ffb03a'][i % 2], 1.5) if not look and i % 4 != 2 else mat('#4a3a3e', rough=0.9, ao=0.4), T(r * math.cos(a), r * math.sin(a), 6.8) @ S(2.5), '~cl%d' % i)
    m.pop()
    drift(m, ((6, 5, 8, 3.6, 2.4), (-7, 4, 7, 3, 2)), sand())
    return m


DESERT_STYLE = [
    dict(clad='adobe', window='arch', wall='#e2b07a', top='#f0cf9c', trim='#a8683a', foot='#c08a5a', shutter='#3f9a9a', floor=('#d9b07c', '#cfa26c', '#e3bd8a'), rug='#c9423e', rug2='#ffd27a', paper='#e8c79a'),
    dict(clad='adobe', window='arch', wall='#f3ece0', top='#ffffff', trim='#3f78b8', foot='#8fb4d8', shutter='#3f78b8', floor=('#cfb594', '#c2a684', '#dcc4a4'), rug='#2f6fb8', rug2='#fff0dc', paper='#f0e4d0'),
    dict(clad='adobe', window='arch', wall='#cf7a52', top='#e09a70', trim='#f0d9a8', foot='#a85a3c', shutter='#6a9a4a', floor=('#c99a68', '#bd8c5a', '#d5a878'), rug='#e0a030', rug2='#7a2f4a', paper='#dc9a70'),
]


def desert_roof(v, tw, th):
    st = DESERT_STYLE[v]
    pl = mat(st['wall'], rough=0.95, spec=0.05, mottle=0.5, mottle_scale=0.08, ao=0.45, ao_dist=9, bump=0.3, bump_scale=0.3)
    m, w, h, z, rng = flat_roof(v, tw, th, st, mat(dark(st['wall'], 0.12), rough=0.95, spec=0.05, mottle=0.6, mottle_scale=0.05, ao=0.45, ao_dist=12), pl, mat(st['top'], rough=0.9, ao=0.35, wear=0.3), 3)
    x = -w / 2 + 12
    while x < w / 2 - 6:  # beam ends
        m.cyl(P(x, h / 2 - 2, z + 0.2), P(x, h / 2 + 5.0, z - 0.4), 2.5, 2.5, wood('#8d5a31', 'y'), 0.6, '~be%d' % x)
        x += 17
    if v == 0:  # an awning of striped cloth and jars in its shade
        ax, ay = -w * 0.24, -h * 0.12
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.cyl(P(ax + sx * 24, ay + sy * 17, z), P(ax + sx * 24, ay + sy * 17, z + (25 if sy < 0 else 19)), 1.3, 1.1, wood('#9a6a3e'), 0.4, 'pp%d%d' % (sx, sy))
        for i in range(9):
            m.box(P(ax - 25.6 + i * 6.4, ay, z + 22.6), (6.3, 40 * KY, 1.2), mat(['#d9483e', '#fff0dc'][i % 2], rough=0.95, ao=0.3), 0.4, R('X', 7), '~cl%d' % i)
        for i, (dx, dy, s, c) in enumerate(((36, 16, 1.0, '#c96f45'), (44, 8, 0.8, '#b85f4a'), (34, -6, 0.9, '#d99a5a'))):
            jar(m, ax + dx, ay + dy, z, s, c, 'j%d' % i)
    elif v == 1:  # a blue dome
        dx, dy = w * 0.2, -h * 0.13
        m.cyl(P(dx, dy, z - 1), P(dx, dy, z + 11), 30, 29.4, pl, 1.6, 'drum', 44)
        m.add(torus_mesh(29.6, 1.5, 48, 8), mat(st['trim'], rough=0.6, ao=0.3), T(P(dx, dy, z + 11)), 'ring')
        m.ball(P(dx, dy, z + 10.4), (28, 28, 21), mat('#3f82c9', rough=0.4, spec=0.45, ao=0.35, mottle=0.35, mottle_scale=0.09, wear=0.2), 'dome', n=5)
        m.cyl(P(dx, dy, z + 30), P(dx, dy, z + 35), 2.0, 1.6, gold(), 0.5, 'tip')
        m.ball(P(dx, dy, z + 37), 2.8, gold(), 'tip', n=3)
        for i, (x, y, s) in enumerate(((-w * 0.36, h * 0.3, 1.0), (-w * 0.3, h * 0.36, 0.75))):
            jar(m, x, y, z, s, ['#c96f45', '#3f78b8'][i], 'j%d' % i)
    else:  # a line of washing, a rug over the edge
        a, b = P(-w * 0.4, -h * 0.26, z + 24), P(w * 0.16, -h * 0.3, z + 24)
        for i, q in enumerate((a, b)):
            m.cyl(Vector((q.x, q.y, z)), q + Vector((0, 0, 2)), 1.4, 1.2, wood('#9a6a3e'), 0.4, 'wp%d' % i)
        m.tube([a, (a + b) / 2 - Vector((0, 0, 3)), b], [0.45] * 3, mat('#e9dcc0', ao=0.1), '~ln')
        for i, (t, c, ww, hh) in enumerate(((0.16, '#fff3dc', 13, 13), (0.36, '#3f9a9a', 11, 15), (0.58, '#e0a030', 14, 11), (0.8, '#c9423e', 11, 14))):
            q = a + (b - a) * t - Vector((0, 0, 1 + 5 * t * (1 - t) * 2))
            m.box(q - Vector((0, 0, hh / 2)), (ww, 1.0, hh), mat(c, rough=0.9, ao=0.3), 0.4, R('Y', rng.uniform(-3, 3)), 'wc%d' % i)
        for k, (c, ww) in enumerate((('#7a2f4a', 26), ('#e0a030', 21), ('#7a2f4a', 16))):
            blk(m, -w * 0.26, h / 2 + 0.6 + k * 0.4, z - 9, ww, 1.4, 19, mat(c, rough=0.95, ao=0.2), 0.3, '~rg%d' % k)
            blk(m, -w * 0.26, h / 2 - 4, z + 9.6 + k * 0.4, ww, 9, 0.9, mat(c, rough=0.95, ao=0.2), 0.3, '~rh%d' % k)
        jar(m, w * 0.34, -h * 0.32, z, 1.1, '#e2b07a', 'j0')
    m.push(T(0, 0, z))
    drift(m, [(rng.uniform(-w / 2 + 24, w / 2 - 24), sy * (h / 2 - 14), rng.uniform(12, 20), 5, 3) for sy in (-1, 1)], sand())
    m.pop()
    return m


def desert_front(v, n, door_right):
    m = W.house_front(v, n, door_right)
    w, s = n * 32, 1 if door_right else -1
    drift(m, [(-s * (w / 2 - 14 - i * 24), 18, 15, 4.4, 4.4 - i) for i in range(n - 1)], sand())
    return m


def desert_side(v, n):
    m = W.house_side(v, n)
    drift(m, [(sx * 16.6, -n * 16 + 16 + i * 30, 4, 14, 3.4) for i in range(n) for sx in (-1, 1)], sand(), 'ds')
    return m


def desert_base(v, tw, th):
    m = W.house_base(v, tw, th)
    for i, (x, y, w, d) in enumerate(((8, th * 16 - 42, 28, 9), (-tw * 16 + 48, th * 16 - 46, 16, 7), (tw * 16 - 50, 0, 14, 10))):
        m.soft(P(x, y, 1.6), (w, d * KY, 1.3), sand(), 0.95, 0.95, line='~in%d' % (i % 2))
    return m


def column(m, x, y, h, c, line, broken=True):
    """A fluted pillar."""
    ma = stone(c, wear=0.6)
    blk(m, x, y, 2, 15, 14, 3.6, ma, 0.9, line + 'b')
    m.cyl(P(x, y, 5), P(x, y, h), 5.2, 4.7, stone(dark(c, 0.12)), 0.4, line)
    for k in range(12):
        a = TAU * k / 12
        d = Vector((math.cos(a), math.sin(a), 0))
        m.limb(P(x, y, 6) + d * 4.7, P(x, y, h - 1) + d * 4.3, 1.25, 1.15, ma, line)
    if not broken:
        blk(m, x, y, h - 1, 15, 14, 4.4, ma, 1.0, line + 't')


def desert_ruin(look, tall):
    """What is left of a temple."""
    m = Model()
    w, h = (64, 128) if tall else (128, 64)
    rng = random.Random(look * 7 + tall)
    c = ['#c48a52', '#b8683e', '#bd9a66'][look]
    blk(m, 0, 0, 0, w - 2, h - 2, 3.4, stone(dark(c, 0.08)), 1.2, 'slab')
    n, k = int(w // 16), int(h // 16)
    for i in range(n):
        for j in range(k):
            if rng.random() < 0.72:
                blk(m, -w / 2 + 8 + i * 16, -h / 2 + 8 + j * 16, 2.8, 14.8, 14.8, 1.5, stone(rng.choice([dark(c, 0.1), c, dark(c, 0.2)])), 0.5, '~ft%d%d' % (i, j))
    y = -h / 2 + 7
    q = int((w - 2) // 14)
    prof = [3, 3, 3, 2, 2, 1, 2, 3, 3] if look != 1 else [2, 3, 3, 3, 2, 1, 0, 1, 2]
    for i in range(q):  # a wall of big blocks
        rows = prof[i % len(prof)] if q > 5 else [3, 3, 2, 3][i % 4]
        for r in range(rows):
            off = 3.5 if r % 2 else 0
            blk(m, -w / 2 + 1 + (i + 0.5) * (w - 2) / q + off * (0 if i == q - 1 else 1), y, 2.6 + r * 12, (w - 2) / q - 0.5, 12, 11.6, stone(rng.choice([c, light(c, 0.1), dark(c, 0.08)])), 1.3, 'wb%d%d' % (i, r))
    ink = mat(dark(c, 0.55), rough=0.9, ao=0)
    for i in range(3 if w > 100 else 1):  # carved signs
        x = -w / 2 + 20 + i * 17
        yy = y + 6.4
        if i % 3 == 0:  # an eye
            m.add(torus_mesh(3.4, 0.6, 26, 6), ink, T(P(x, yy, 20)) @ R('X', 90) @ S(1.3, 0.8, 1), '~sg')
            m.ball(P(x, yy, 20), 1.5, ink, '~sg', n=2)
        elif i % 3 == 1:  # water
            for r in range(2):
                m.tube([P(x - 6 + z * 3, yy, 18 + r * 4 + (z % 2) * 2) for z in range(5)], [0.6] * 5, ink, '~sg')
        else:  # the sun
            m.ball(P(x, yy, 20), 2.4, ink, '~sg', n=3)
            for z in range(8):
                a = TAU * z / 8
                m.limb(P(x + 3.6 * math.cos(a), yy, 20 + 3.6 * math.sin(a)), P(x + 5.6 * math.cos(a), yy, 20 + 5.6 * math.sin(a)), 0.5, 0.3, ink, '~sg')
    if w > h:
        cols = ((-w / 2 + 14, h / 2 - 13, 36, look == 1), (w / 2 - 16, h / 2 - 13, 20, True), (-6, h / 2 - 12, 27 if look else 14, True))
    else:
        cols = ((-w / 2 + 13, -4, 34, look == 1), (w / 2 - 13, -10, 22, True), (-w / 2 + 13, h / 2 - 16, 18, True))
    for i, (x, yy, hh, br) in enumerate(cols):
        column(m, x, yy, hh, light(c, 0.12), 'cl%d' % i, br)
    a, b = (P(w / 2 - 54, h / 2 - 14, 8.4), P(w / 2 - 30, h / 2 - 24, 8.4)) if w > h else (P(4, h / 2 - 38, 8.4), P(w / 2 - 10, h / 2 - 20, 8.4))
    m.cyl(a, b, 5.4, 5.0, stone(light(c, 0.12)), 0.8, 'fallen')  # a fallen pillar
    for z in range(10):
        q_ = TAU * z / 10
        o = Vector((0, 0, 1)) * math.sin(q_) * 4.9 + (b - a).normalized().cross(Vector((0, 0, 1))) * math.cos(q_) * 4.9
        m.limb(a + o, b + o * 0.94, 1.2, 1.1, stone(light(c, 0.12)), 'fallen')
    for i in range(9):
        x, yy, s = rng.uniform(-w / 2 + 14, w / 2 - 14), rng.uniform(-h / 2 + 20, h / 2 - 8), rng.uniform(2.4, 5.6)
        m.add(hull_mesh(60 + i, 14, 0.12, (1.1, 1, 0.8), 0.2, 0.2), stone(rng.choice([c, light(c, 0.1)])), T(P(x, yy, 3 + s * 0.4)) @ R('Z', i * 50) @ S(s), 'rb%d' % i)
    drift(m, [(rng.uniform(-w / 2 + 12, w / 2 - 12), rng.uniform(-h / 2 + 24, h / 2 - 8), rng.uniform(10, 18), rng.uniform(5, 8), rng.uniform(4.4, 6.4)) for _ in range(5)] + [(w * 0.1, h / 2, w * 0.34, 5, 4.4)], sand())
    return m


def desert_wreck(kind, opened):
    m = W.wreck(kind, opened)
    sd = sand()
    for i, (s, f, w, d, h) in enumerate(((20, 12, 8, 20, 8), (-20, -14, 8, 19, 7), (17, -28, 7, 11, 6), (-6, 41, 15, 6, 6), (-20, 22, 6, 11, 4))):
        m.soft(V(s, f, 0), (w, d, h), sd, 0.95, 0.95, line='drift%d' % i)
    return m


def desert_nest():
    m = W.nest()
    bn = bone_mat()
    for i, (x, y, dx) in enumerate(((-37, -4, 0.8), (-39, 5, 0.75), (-37, 14, 0.8))):  # ribs of something big
        b = P(x, y, 0)
        horn(m, [b, b + Vector((-3, 0, 12)), b + Vector((3, 0, 22)), b + Vector((12, 0, 26))], 2.4, bn, 'rib%d' % i)
        b = P(-x, y, 0)
        horn(m, [b, b + Vector((3, 0, 12)), b + Vector((-3, 0, 22)), b + Vector((-12, 0, 26))], 2.4, bn, 'rig%d' % i)
    drift(m, ((-31, 24, 14, 5, 4), (30, 25, 15, 5, 4), (0, 35, 17, 4, 3)), sand())
    return m


def desert_leftover(kind, look):
    if kind in ('iron', 'gold', 'rock'):
        m = W.broken_rock(look, None if kind == 'rock' else kind)
    elif kind == 'cactus':
        m = Model()
        ribbed(m, [(0, 0, -2), (0, 0, 4), (0, 0, 9)], 7.6, '#5fae5c', 'stump', 10)
        m.cyl((0, 0, 6.5), (0, 0, 10.4), 6.2, 6.0, mat('#d9f0a4', rough=0.4, spec=0.4, ao=0.2), 0.7, 'cut')
        m.cyl((0, 0, 10), (0, 0, 10.8), 3.0, 2.8, mat('#b2d978', rough=0.4, ao=0.1), 0.3, '~cut')
        ribbed(m, [P(11, 7, 3), P(17, 9, 3), P(22, 7, 3)], 3.6, '#5fae5c', 'bit', 8)
    else:
        m = W.stump('pine' if kind == 'palm' else 'leafy', look)
    drift(m, ((-10, 6, 8, 3.6, 1.8), (9, 9, 8, 3.4, 1.8)), sand())
    return m


# ---- city --------------------------------------------------------------------------------------------
CON = '#a3a8b0'


def planter(m, c=CON):
    """A square of soil with a kerb round it."""
    for x, y, w, d in ((0, -12, 30, 6), (0, 12, 30, 6), (-12.4, 0, 5.4, 19), (12.4, 0, 5.4, 19)):
        blk(m, x, y, 0, w, d, 6, stone(c), 1.0, 'kb%d%d' % (x, y))
    blk(m, 0, 0, 0, 21, 19, 4, mat('#6b4a35', rough=0.95, ao=0.4, mottle=0.7, mottle_scale=0.3), 0.3, 'soil')
    for i, (x, y, s) in enumerate(((-7, 5, 5), (6, 6, 4.4), (8, -4, 4))):
        m.push(T(0, 0, 3.6))
        grass(m, x, y, s, i)
        m.pop()


def city_trunk(kind):
    m = Model()
    if kind == 'pole':  # a wooden power pole
        m.cyl((0, 0, 0), (0, 0, 3), 7.4, 6.8, stone(CON), 0.8, 'ft')
        m.cyl((0, 0, 2), (0, 0, 40), 3.5, 3.1, wood('#8a6a50', 'z'), 0.5, 'trunk')
        m.box(P(0, 3.0, 20), (6.4, 0.8, 8.4), mat('#fff3dc', rough=0.9, ao=0.15), 0.1, R('Y', 5), '~po')
        m.box(P(0, 3.5, 21), (4.4, 0.8, 3.6), mat('#d9483e', ao=0.1), 0.1, R('Y', 5), '~pp')
        for i, (x, y, s) in enumerate(((-9, 4, 5.4), (8, 6, 5))):
            grass(m, x, y, s, i)
        return m
    planter(m)
    c = '#8a6a50' if kind == 'street' else '#6e6470'
    bark = mat(c, rough=0.9, spec=0.1, grain=(dark(c, 0.5), 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.4, bump=0.4)
    m.add(lathe_mesh([(0, 0), (6.0, 0), (4.4, 4), (3.7, 14), (3.3, 40), (0, 40)], 20), bark, T(0, 0, 3), 'trunk')
    m.box(P(-7, 0, 12), (1.4, 1.4, 20), wood('#c99355'), 0.3, None, 'stake')
    m.box(P(-3.4, 0.6, 18), (8, 1.2, 1.6), mat('#c9483e', ao=0.2), 0.3, None, '~tie')
    return m


def city_canopy(name):
    m = Model()
    kind, look = name[:-1], int(name[-1])
    if kind == 'street':
        return W.canopy('leafy%d' % look, [('#7ea94a', '#b0cf5e', '#557f3c'), ('#d99a34', '#f3c650', '#a86c2a')][look])
    if kind == 'dead':
        bark = mat('#6e6470', rough=0.9, spec=0.1, grain=('#3f3844', 0.5, 'z', 0.85), ao=0.6, ao_dist=5, wear=0.4)
        tips = branches(m, 21 + look * 6, (0, 0, 32), 3.6, 19, bark, 3, 0.9, 0.5)
        e = [t for t in tips if t[2] == 1][look][0]
        if look == 0:  # a plastic bag caught in it
            m.soft(e + Vector((0, 0, -3.4)), (3.6, 3.2, 4.4), mat('#f4f7fb', rough=0.3, spec=0.5, ao=0.4), 0.9, 0.9, line='bag')
            for sx in (-1, 1):
                m.limb(e + Vector((sx * 1.6, 0, 0)), e + Vector((sx * 0.6, 0, 1.8)), 0.7, 0.5, mat('#f4f7fb', ao=0.2), 'bag')
        else:  # two crows
            for i, t in enumerate([t for t in tips if t[2] == 0][2:9:5]):
                bl = mat('#4a4668', rough=0.5, spec=0.5, ao=0.3, wear=0.4)
                m.push(T(t[0] + Vector((0, 0, 1.4))) @ R('Z', 60 - i * 110) @ S(1.7))
                m.soft(V(0, 0, 1.6), (2.4, 3.8, 2.6), bl, 0.9, 0.9, rot=R('X', 16), line='cr%d' % i)
                m.soft(V(0, -4.0, 1.0), (1.4, 3.0, 0.8), bl, 0.7, 0.7, line='cr%d' % i)
                m.ball(V(0, 2.8, 4.4), 2.0, bl, 'cr%d' % i, n=3)
                m.add(lathe_mesh([(0, 0), (0.9, 0), (0, 2.8)], 8), mat('#ffb43a', ao=0.1), aim_matrix(V(0, 4.4, 4.4), V(0, 6, 4)), 'ck%d' % i)
                for sx in (-1, 1):
                    m.ball(V(sx * 1.2, 4.1, 5.2), 0.55, mat('#ffffff', ao=0), '~ce%d%d' % (i, sx), n=2)
                m.pop()
        return m
    w = wood('#8a6a50', 'z')
    m.cyl((0, 0, 36), (0, 0, 78), 3.1, 2.7, w, 0.5, 'pole')
    arms = ((70, 34, 0), (60, 26, -4)) if not look else ((70, 34, 9),)
    ins, wire = mat('#7fd0c0', rough=0.2, spec=0.7, ao=0.2), ink_mat('#2b3142')
    for i, (u, L, rot) in enumerate(arms):
        m.push(T(V(0, 2.4, u)) @ R('Y', rot))
        m.box((0, 0, 0), (L, 3.0, 3.6), wood('#9a7858', 'x'), 0.6, None, 'arm%d' % i)
        for x in (-L / 2 + 3, -L / 5, L / 5, L / 2 - 3):
            m.cyl((x, 0, 1.4), (x, 0, 5.4), 1.4, 1.1, ins, 0.4, 'in%d%d' % (i, x))
        m.pop()
    if not look:
        m.cyl(V(5.6, 0, 44), V(5.6, 0, 56), 4.6, 4.6, steel('#8d9cb2'), 0.9, 'can')
        m.cyl(V(5.6, 0, 56), V(5.6, 0, 58), 2.0, 1.6, ins, 0.4, 'cant')
    m.tube(curve([V(-14, 2.4, 74), V(-19, 3, 64), V(-21, 3, 48), V(-19, 4, 34)], 5), [0.6] * 16, wire, 'wr')  # torn wires
    m.tube(curve([V(14, 2.4, 75 if not look else 72), V(20, 3, 66), V(22, 3, 56), V(20.4, 4, 47)], 5), [0.6] * 16, wire, 'wr2')
    return m


def rebar(m, p, d, L, k=0):
    p, d = Vector(p), Vector(d).normalized()
    m.tube([p, p + d * L * 0.6, p + d * L + Vector((math.cos(k) * L * 0.3, 0, -L * 0.14))], [0.7] * 3, mat('#a85a34', rough=0.8, ao=0.3, mottle=0.4), '~rb%d' % k, 7)


def city_rock(look, ore=None):
    m = Model()
    rng = random.Random(look * 9 + 4)
    c = W.ROCK[ore] if ore else W.ROCK[None][look]
    if ore == 'iron':  # scrap metal
        st, ru, og = steel('#8d9cb2'), mat('#a85a34', rough=0.85, spec=0.15, mottle=0.8, mottle_scale=0.3, ao=0.5, bump=0.4), mat('#ff8a3a', metal=0.2, rough=0.4, spec=0.6, ao=0.35, wear=0.5, mottle=0.4)
        m.add(hull_mesh(5 + look, 24, 0.08, (1.25, 1, 0.75), 0.3), stone('#6d7587'), T(P(0, 1, 6)) @ S(14), 'hp')
        for i in range(8):
            a, r = rng.uniform(0, TAU), rng.uniform(2, 12)
            M = T(P(r * math.cos(a), r * math.sin(a) * 0.7, rng.uniform(7, 17))) @ R('Z', rng.uniform(0, 180)) @ R('X', rng.uniform(-50, 50))
            m.add(box_mesh(rng.uniform(9, 17), rng.uniform(6, 11), 1.8, 0.5), [st, ru, og][i % 3], M, 'pl%d' % i)
        for i, (x, y, u) in enumerate(((-9, 6, 11), (10, 5, 9))):
            m.add(torus_mesh(5.4, 1.8, 30, 10), [og, st][i], T(P(x, y, u)) @ R('X', 60 + i * 20) @ R('Y', 20), 'wh%d' % i)
            m.cyl(P(x, y, u) - Vector((0, 0.4, 0)), P(x, y, u) + Vector((0, 0.8, 0.4)), 2.0, 2.0, [st, ru][i], 0.4, 'hb%d' % i)
        for i, (x, y, dx) in enumerate(((-3, -2, -0.5), (6, -3, 0.6))):
            a = P(x, y, 12)
            m.cyl(a, a + Vector((dx * 14, 2, 15)), 1.9, 1.9, [og, st][i], 0.4, 'pi%d' % i)
    else:
        for i, (x, y, r, sq_) in enumerate(ROCKS[look]):  # broken slabs
            k = 3 if r > 10 else 1
            for j in range(k):
                M = T(P(x + rng.uniform(-3, 3) * (k > 1), y + rng.uniform(-2, 2) * (k > 1), r * (0.42 + j * 0.42))) @ R('Z', rng.uniform(0, 180)) @ R('X', rng.uniform(-28, 28)) @ R('Y', rng.uniform(-24, 24))
                m.add(box_mesh(r * 1.75, r * 1.35, r * 0.72, 1.3), stone(c if (i + j) % 2 else light(c, 0.12), wear=0.7, mottle=0.6), M, 'sl%d%d' % (i, j))
        for i, (x, y, u, dx) in enumerate(((-5, 1, 15, -0.6), (3, 0, 17, 0.3), (9, 4, 9, 0.9))):
            rebar(m, P(x, y, u), (dx, -0.2, 1), rng.uniform(8, 12), i)
        for i, x, y, r in ((i, x, y, r) for i, x, y, r in around(15, 21, 5, look)):
            blk(m, x, y, 0, 7, 4.4, 3.6, stone(r.choice(['#c9785a', '#bd6c50'])), 0.6, 'bk%d' % i, R('Z', r.uniform(0, 90)))
        if ore:  # a safe burst open
            m.push(T(P(1, 7, 0)) @ R('Z', -8))
            m.box((0, 0, 9), (19, 16, 18), steel('#5d6b80'), 1.6, None, 'safe')
            m.box((0, -8.0, 9), (15, 1.2, 14), ink_mat('#241d2b'), 0.4, None, 'sin')
            for i, (x, u) in enumerate(((-4.2, 3.6), (0.4, 3.6), (4.8, 3.6), (-2, 6.6), (2.6, 6.6), (0.3, 9.6))):
                m.box((x, -8.2, u), (4.2, 5.0, 2.6), gold(), 0.5, None, 'gb%d' % i, tx=0.8, ty=0.9)
            m.push(T(9.4, -8.0, 9) @ R('Z', 62))
            m.box((7.0, 0, 0), (14, 2.4, 15), steel('#74849c'), 1.0, None, 'sdr')
            m.add(torus_mesh(2.8, 0.7, 24, 8), gold('#e0a83a'), T(7, -1.8, 0) @ R('X', 90), 'dial')
            m.pop()
            m.pop()
            W.nuggets(m, look, 'gold', [q for q in ROCKS[look] if q[2] < 11], None)
    grass(m, -17, 10, 6, look)
    grass(m, 12, 14, 5, look + 1)
    return m


def city_bush(look):
    m = Model()
    if look == 0:  # an overgrown tub
        blk(m, 0, 2, 0, 30, 17, 9, stone('#b8a894'), 1.4, 'tub')
        m.push(T(0, 0, 5))
        m.merge(W.bush(0, ('#5f9a48', '#93c462', '#3d6f3a')), S(0.86))
        m.pop()
    elif look == 1:  # rubbish
        for i, (x, y, r, c) in enumerate(((-9, 1, 9.4, '#3d4358'), (7, -1, 8.6, '#3f6f8f'), (2, 8, 8.0, '#474d64'), (14, 8, 6.4, '#e8edf4'), (-14, 9, 5.6, '#3f6f8f'))):
            ma = mat(c, rough=0.28, spec=0.6, coat=0.25, ao=0.55, ao_dist=5, mottle=0.4, bump=0.8, bump_scale=0.5)
            m.add(fused('bag%d' % i, lambda i=i: [(soft_mesh(0.86, 0.9, 0.16), S(1.0, 0.95, 0.9)), (soft_mesh(0.9, 0.9), T(0, 0, 0.95) @ S(0.26, 0.26, 0.24))], 0.06, 2, (0.12, 0.5, i)), ma, T(P(x, y, r * 0.78)) @ R('Z', i * 40) @ S(r), 'bg%d' % i)
        m.push(T(P(-2, -7, 0)) @ R('Z', 12))
        m.box((0, 0, 7), (17, 13, 14), wood('#cf9f68', 'x'), 0.5, None, 'box')
        m.box((-6, -4, 14.6), (9, 5, 0.8), wood('#dcb07a', 'x'), 0.2, R('X', -30), 'fl1')
        m.pop()
        m.box(P(9, 12, 1), (8, 5, 0.4), mat('#fff3dc', rough=0.9, ao=0.1), 0.1, R('Z', 30), '~pp')
    else:  # weeds round an old tyre
        m.merge(W.bush(2, ('#8aa944', '#bdd45c', '#5f7f38')), S(0.9))
        ty = mat('#3a4052', rough=0.9, ao=0.5, wear=0.4)
        m.add(torus_mesh(7.4, 3.2, 36, 12), ty, T(P(10, 9, 3.4)) @ S(1, 1, 0.95), 'ty')
        for i, (x, y, u) in enumerate(((-10, 5, 13), (1, 8, 13), (-3, 1, 20), (7, 0, 18))):
            blossom(m, P(x, y + 3, u), 0.8, '#ffd84a', i)
    grass(m, -16, 9, 5.6, 1)
    return m


def city_crate(look, opened):
    m = Model()
    if look == 0:  # an army box
        c = '#6f8a4e'
        g, dk = mat(c, rough=0.6, spec=0.3, ao=0.5, wear=0.5, mottle=0.4), mat(dark(c, 0.3), rough=0.6, ao=0.4, wear=0.4)
        blk(m, 0, 0, 0, 28, 16, 15, g, 1.2, 'bx')
        for x in (-12.6, 12.6):
            blk(m, x, 0.2, 0, 2.8, 16.8, 15.4, dk, 0.6, 'bd%d' % x)
        st = mat('#fff3dc', ao=0.1, rough=0.8)
        m.prism([(3.4 * math.cos(math.pi / 2 + TAU * i / 10) * (1 if i % 2 == 0 else 0.42), 3.4 * math.sin(math.pi / 2 + TAU * i / 10) * (1 if i % 2 == 0 else 0.42)) for i in range(10)], 0.7, st, T(P(0, 8.2, 8)) @ R('X', 90), 0.05, '~star')
        if opened:
            blk(m, 0, 0, 13.6, 23, 11.6, 1.8, ink_mat('#242a22'), 0.2, 'in')
            for i in range(4):
                m.cyl(P(-8 + i * 5.2, 2, 14.4), P(-8 + i * 5.2, -3, 16.6), 1.3, 1.3, gold(), 0.4, 'bl%d' % i)
            m.box(P(0, -9.4, 22), (29, 2.6, 16), g, 0.9, R('X', -14), 'lid')
        else:
            blk(m, 0, 0, 14.4, 29.4, 17.4, 4.6, g, 1.2, 'lid')
            for x in (-6.6, 6.6):
                blk(m, x, 8.8, 11.4, 3.4, 1.6, 5.6, steel('#c3cdd9'), 0.5, 'lt%d' % x)
    elif look == 1:  # a vending machine
        rd, dk = mat('#d9403c', rough=0.35, spec=0.5, coat=0.3, ao=0.45, wear=0.3), steel('#3f485a')
        blk(m, 0, 0, 0, 24, 15, 40, rd, 1.8, 'bx')
        blk(m, 0, 7.6, 2, 20, 1.4, 34, dk, 0.6, 'fr')
        gl = mat('#bfefff', rough=0.1, spec=0.8, emit=0.55 if not opened else 0.1, emit_color='#8fdcff', ao=0.15)
        blk(m, -2.6, 8.4, 11, 13, 1.0, 24, gl if not opened else ink_mat('#1d2432'), 0.3, 'gl')
        for r in range(4):
            for k in range(3):
                if opened and (r + k) % 3:
                    continue
                m.cyl(P(-6.8 + k * 4.2, 9.2, 13 + r * 5.8), P(-6.8 + k * 4.2, 9.2, 16.8 + r * 5.8), 1.35, 1.35, mat(['#ffcf3a', '#4fa3ff', '#57c26a', '#ff8a3a'][(r + k) % 4], rough=0.3, ao=0.1), 0.3, '~c%d%d' % (r, k))
        blk(m, 7.2, 8.8, 20, 4.0, 1.0, 9, mat('#e8edf4', ao=0.2), 0.4, 'pad')
        blk(m, 7.2, 9.3, 25.4, 2.6, 0.6, 2.0, glow('#6ff0a0', 1.2), 0.2, '~lcd')
        blk(m, 0, 8.6, 3.6, 14, 1.2, 5, ink_mat('#1d2432'), 0.4, 'slot')
        if opened:
            for i, (x, y) in enumerate(((-8, 14), (4, 15), (11, 12))):
                m.cyl(P(x, y, 1.5), P(x + 4, y + 1, 1.5), 1.5, 1.5, mat(['#ffcf3a', '#4fa3ff', '#ff8a3a'][i], rough=0.3, ao=0.1), 0.3, 'cn%d' % i)
            m.box(P(-2, 9.6, 9.6), (12, 1, 2.2), mat('#cfeefc', rough=0.1, spec=0.8, ao=0), 0.2, R('Y', 10), '~sh')
    else:  # lockers
        b, dk = mat('#6f8fae', rough=0.5, spec=0.35, ao=0.45, wear=0.4, mottle=0.3), mat('#4f6a86', rough=0.5, ao=0.4)
        blk(m, 0, 0, 0, 27, 13, 38, b, 1.0, 'bx')
        for sx in (-1, 1):
            if opened and sx > 0:
                blk(m, 6.6, 6.8, 2, 11, 1.0, 34, ink_mat('#1d2432'), 0.2, 'in')
                blk(m, 6.6, 7.2, 24, 11, 1.4, 1.2, dk, 0.2, 'shf')
                m.push(T(P(13, 7, 2)) @ R('Z', 66))
                m.box((-5.8, 0, 17), (11.6, 1.6, 34), b, 0.7, None, 'dr1')
                m.pop()
            else:
                blk(m, sx * 6.6, 7.0, 2, 11.8, 1.6, 34, b, 0.7, 'dr%d' % sx)
                for k in range(3):
                    blk(m, sx * 6.6, 8.0, 27 + k * 2.4, 7, 0.6, 1.0, dk, 0.2, '~vt%d' % sx)
                m.ball(P(sx * 2.6, 8.6, 18), 1.0, steel('#dfe7f2'), 'kn%d' % sx, n=3)
        m.box(P(-6.6, 8.2, 12), (6, 0.6, 5), mat('#ffcf3a', ao=0.1), 0.1, R('Y', -8), '~stk')
    return m


def city_lamp(look):
    m = Model()
    st = steel('#5d6b80')
    m.cyl((0, 0, 0), (0, 0, 5), 4.6, 3.6, st, 0.8, 'ft')
    if look == 0:
        m.tube(curve([(0, 0, 4), (0, 0, 40), (0.6, 0, 62), (5, 0, 71), (14, 0, 74)], 5), [2.0] * 21, st, 'post')
        m.soft((18, 0, 73.4), (7.4, 3.8, 2.3), steel('#74849c'), 0.7, 0.7, line='hd')
        m.soft((18.4, 0, 71.6), (5.8, 3.0, 1.2), glow('#fff0b8', 2.0), 0.8, 0.8, line='~bulb')
    else:  # traffic lights stuck on red
        m.cyl((0, 0, 4), (0, 0, 44), 2.0, 1.8, st, 0.4, 'post')
        m.push(T(0, 0, 44) @ R('X', -16))
        m.box(V(0, 0, 14), (12.4, 7, 31), mat('#39404f', rough=0.5, ao=0.4, wear=0.4), 1.4, None, 'bx')
        for i, (c, on) in enumerate((('#ff4a3e', 1), ('#8a6a2c', 0), ('#2f6a48', 0))):
            m.ball(V(0, 3.4, 23.4 - i * 9.4), (3.7, 1.4, 3.7), glow(c, 2.2) if on else mat(c, rough=0.3, spec=0.5, ao=0.2), 'l%d' % i, n=3)
        m.pop()
    grass(m, -5, 4, 4.4, 0)
    return m


CITY_STYLE = [
    dict(clad='brick', window=None, wall='#9a4f42', bricks=['#b8604e', '#a85443', '#c46e5a', '#984a3c'], top='#d8d2c4', trim='#d9d2c2', floor=('#a89880', '#9a8a72', '#b4a58c'), rug='#3f6f8f', rug2='#d8e4ec', paper='#c9b88f'),
    dict(clad='concrete', window='shop', wall='#a9b2b8', top='#c6cdd2', trim='#4f8f92', frame='#4f8f92', awning=('#e8604a', '#fff3dc'), floor=('#c3c7c4', '#b3b8b6', '#d0d3cf'), rug='#e0a030', rug2='#5a4a7a', paper='#9fc4b8'),
    dict(clad='tiles', window='neon', wall='#e6ecec', tile2='#6fc0b0', top='#b9c6c6', trim='#7d8f98', floor=('#cfd9d9', '#bfcaca', '#dce4e4'), rug='#6fc0b0', rug2='#ffffff', paper='#dbe8e4'),
]


def city_roof(v, tw, th):
    st = CITY_STYLE[v]
    tar = mat(['#5d626f', '#666c78', '#6b7078'][v], rough=0.95, spec=0.1, mottle=0.28, mottle_scale=0.05, ao=0.45, ao_dist=10, bump=0.4, bump_scale=0.9)
    par = stone(['#a85443', '#a9b2b8', '#d6dddd'][v], mottle=0.4)
    m, w, h, z, rng = flat_roof(v, tw, th, st, tar, par, stone(['#d9d2c2', '#c6cdd2', '#8fa3a8'][v]), 11)
    pt = mat('#8a909c', rough=0.95, ao=0.3, mottle=0.5)
    for i in range(4):  # patched tar
        x, y = rng.uniform(-w / 2 + 30, w / 2 - 30), rng.uniform(-h / 2 + 22, h / 2 - 22)
        blk(m, x, y, z - 0.1, rng.uniform(16, 30), rng.uniform(9, 14), 0.5, pt, 0.2, '~pt%d' % i, R('Z', rng.uniform(-12, 12)))

    def ac(x, y, s=1.0, k=0):
        blk(m, x, y, z + 1.6, 23 * s, 18 * s, 13 * s, steel('#b4bfcc'), 1.2, 'ac%d' % k)
        m.cyl(P(x, y, z + 14 * s), P(x, y, z + 15.4 * s), 7.4 * s, 7.4 * s, ink_mat('#333b4a'), 0.4, 'fn%d' % k)
        for q in range(3):
            m.box(P(x, y, z + 15.8 * s), (13 * s, 2.0 * s, 0.8), steel('#8d9cb2'), 0.3, R('Z', q * 60 + k * 20), '~bl%d' % k)
        for q in range(4):
            blk(m, x, y + 9.1 * s, z + 3.6 + q * 2.4 * s, 16 * s, 0.8, 1.0, ink_mat('#4b566b'), 0.2, '~lv%d' % k)
        for sx in (-1, 1):
            blk(m, x + sx * 9 * s, y, z, 3, 16 * s, 2.2, ink_mat('#4b566b'), 0.3, 'lg%d%d' % (k, sx))

    def vent(x, y, hh, k):
        m.cyl(P(x, y, z), P(x, y, z + hh), 2.7, 2.7, steel('#9fb0c0'), 0.4, 'vt%d' % k)
        m.add(lathe_mesh([(0, 0), (4.8, 0), (4.2, 1.6), (0, 4.4)], 22), steel('#8d9cb2'), T(P(x, y, z + hh + 0.6)), 'vc%d' % k)
    if v == 0:  # a water tank on legs
        tx, ty = -w * 0.26, -h * 0.1
        for sx in (-1, 1):
            for sy in (-1, 1):
                m.limb(P(tx + sx * 13, ty + sy * 10, z), P(tx + sx * 11, ty + sy * 8.6, z + 13), 1.5, 1.4, steel('#5d6b80'), 'lg%d%d' % (sx, sy))
        m.cyl(P(tx, ty, z + 11), P(tx, ty, z + 34), 16.4, 15.4, wood('#a5754c', 'z'), 0.9, 'tank', 40)
        for u in (15, 23, 31):
            m.add(torus_mesh(16.3, 0.7, 48, 8), steel('#5d6b80'), T(P(tx, ty, z + u)), 'hp%d' % u)
        m.add(lathe_mesh([(0, 0), (18, 0), (17.4, 1.2), (0, 10.5)], 40), mat('#7b5a44', rough=0.8, ao=0.4, mottle=0.4), T(P(tx, ty, z + 34)), 'cone')
        ac(w * 0.27, -h * 0.26, 0.95, 1)
        vent(w * 0.05, -h * 0.3, 9, 0)
        vent(-w * 0.36, h * 0.3, 7, 1)
    elif v == 1:  # a skylight and a big fan box
        sx, sy = w * 0.2, h * 0.06
        blk(m, sx, sy, z, 46, 28, 5, stone('#c6cdd2'), 1.0, 'sk')
        for i in range(4):
            for k, rx in ((-1, -26), (1, 26)):
                m.box(P(sx - 16.5 + i * 11, sy + k * 6.2, z + 8.4), (10, 17, 1.0), mat('#5fa8c4', rough=0.08, spec=0.9, ao=0.2, emit=0.1, emit_color='#8fdcff') if (i, k) != (2, 1) else ink_mat('#1d2432'), 0.2, R('X', k * 26), 'sg%d%d' % (i, k))
        m.box(P(sx, sy, z + 12.4), (46, 2.4, 2.0), steel('#74849c'), 0.4, None, 'sr')
        ac(-w * 0.12, -h * 0.28, 1.05, 1)
        ac(w * 0.3, -h * 0.3, 0.85, 2)
        vent(w * 0.4, h * 0.3, 8, 0)
    else:  # a landing cross and an aerial
        gr = mat('#6fc0b0', rough=0.8, ao=0.2, mottle=0.4)
        lx, ly = -w * 0.22, -h * 0.04
        m.add(torus_mesh(29, 1.7, 64, 8), mat('#e6ecec', rough=0.8, ao=0.2, mottle=0.3), T(P(lx, ly, z)) @ S(1, 1, 0.35), '~hl')
        a, b = 17, 5.4
        m.prism([(-b, -a), (b, -a), (b, -b), (a, -b), (a, b), (b, b), (b, a), (-b, a), (-b, b), (-a, b), (-a, -b), (-b, -b)], 0.9, gr, T(P(lx, ly, z + 0.3)), 0.1, '~hc')
        ax, ay = w * 0.32, -h * 0.3
        m.cyl(P(ax, ay, z), P(ax, ay, z + 40), 1.4, 1.0, steel('#74849c'), 0.3, 'an')
        for i, L in enumerate((18, 13, 9)):
            m.limb(P(ax - L / 2, ay, z + 26 + i * 6), P(ax + L / 2, ay, z + 26 + i * 6), 0.7, 0.7, steel('#9fb0c0'), 'an%d' % i)
        m.ball(P(ax, ay, z + 41), 1.6, glow('#ff5a4a', 2), '~al', n=3)
        ac(w * 0.12, -h * 0.3, 0.9, 1)
        vent(w * 0.36, h * 0.28, 8, 0)
    for i in range(5):  # weeds on the roof
        x = rng.uniform(-w / 2 + 16, w / 2 - 16)
        m.push(T(0, 0, z))
        grass(m, x, h / 2 - 12, rng.uniform(4, 6.4), i)
        m.pop()
    return m


def city_front(v, n, door_right):
    m = W.house_front(v, n, door_right)
    w, s = n * 32, 1 if door_right else -1
    if v == 0:  # a drainpipe and a fire hydrant
        m.cyl(P(-s * (w / 2 - 5), 18, 0), P(-s * (w / 2 - 5), 18, 33), 1.6, 1.6, steel('#7d8f98'), 0.4, 'dp')
        hx = s * (w / 2 - 20)
        rd = mat('#d9403c', rough=0.4, spec=0.5, ao=0.4, wear=0.4)
        m.cyl(P(hx, 22, 0), P(hx, 22, 9), 3.2, 2.9, rd, 0.6, 'hy')
        m.ball(P(hx, 22, 9.4), 3.1, rd, 'hy', n=3)
        for sx in (-1, 1):
            m.cyl(P(hx, 22, 6.4), P(hx + sx * 4.8, 22, 6.4), 1.5, 1.5, rd, 0.3, 'hy')
        m.cyl(P(hx, 22, 11.6), P(hx, 22, 13.4), 1.2, 1.2, steel('#dfe7f2'), 0.3, 'hyt')
    return m


def city_ruin(look, tall):
    """The corner of a building that came down."""
    m = Model()
    w, h = (64, 128) if tall else (128, 64)
    rng = random.Random(look * 5 + tall)
    c = ['#a3a8b0', '#b39a88', '#8f9cae'][look]
    blk(m, 0, 0, 0, w - 2, h - 2, 3, stone(dark(c, 0.12)), 1.0, 'slab')
    n, k = int(w // 21), int(h // 21)
    for i in range(n):
        for j in range(k):
            if rng.random() < 0.7:
                blk(m, -w / 2 + (i + 0.5) * w / n, -h / 2 + (j + 0.5) * h / k, 2.4, w / n - 1.2, h / k - 1.2, 1.3, stone(rng.choice(['#8f959e', '#9ea3ab', '#7f8691'])), 0.4, '~ft%d%d' % (i, j))
    y = -h / 2 + 6
    q = int((w - 2) // 21)
    tops = ([44, 44, 40, 30, 18, 9] if look != 1 else [10, 20, 34, 44, 44, 40]) if q > 3 else ([42, 36, 20] if look != 1 else [20, 38, 42])
    for i in range(q):  # panels with window holes
        x, pw, t = -w / 2 + 1 + (i + 0.5) * (w - 2) / q, (w - 2) / q, tops[i % len(tops)]
        ma = stone(rng.choice([c, light(c, 0.1), dark(c, 0.06)]), mottle=0.6)
        if t > 30:
            blk(m, x, y, 2, pw - 0.4, 10, 13, ma, 0.8, 'pa%d' % i)
            for sx in (-1, 1):
                blk(m, x + sx * (pw / 2 - 2.6), y, 14, 5.0, 10, t - 24, ma, 0.7, 'pa%d' % i)
            blk(m, x, y, t - 10, pw - 0.4, 10, 11, ma, 0.8, 'pa%d' % i)
            blk(m, x, y - 1.6, 15, pw - 10, 2, t - 25, mat('#2c4658', rough=0.08, spec=0.9, ao=0.2) if (i + look) % 2 else ink_mat('#1f2533'), 0.2, 'gl%d' % i)
        else:
            blk(m, x, y, 2, pw - 0.4, 10, t, ma, 1.2, 'pa%d' % i)
            for z in range(3):
                rebar(m, P(x - pw / 3 + z * pw / 3, y, t + 1), (rng.uniform(-0.5, 0.5), -0.2, 1), rng.uniform(6, 10), i * 3 + z)
    side = -1 if look != 1 else 1
    sx = side * (w / 2 - 6)
    r = int((h - 14) // 21)
    for i in range(r):
        t = 40 - i * (34 / max(1, r)) + rng.uniform(-3, 3)
        blk(m, sx, -h / 2 + 12 + (i + 0.5) * (h - 14) / r, 2, 10, (h - 14) / r - 0.4, t, stone(rng.choice([c, light(c, 0.1)]), mottle=0.6), 1.0, 'sd%d' % i)
        if i:
            rebar(m, P(sx, -h / 2 + 12 + (i + 0.5) * (h - 14) / r, t + 2), (rng.uniform(-0.6, 0.6), 0, 1), 8, 20 + i)
    fx, fy = (side * w * 0.1, h * 0.04) if w > h else (side * -4, -h * 0.12)  # a floor that slid down
    M = T(P(fx, fy, 14)) @ R('Z', 8 * side) @ R('Y', side * -20)
    m.add(box_mesh(46 if w > h else 40, 34, 5, 1.0), stone(light(c, 0.1), mottle=0.6), M, 'fls')
    for z in range(5):
        e = M @ Vector((side * -23 if w > h else side * -20, -13 + z * 6.4, 0))
        rebar(m, e, (side * -1, 0, 0.3), 9, 40 + z)
    if look == 0:
        blk(m, w / 2 - 20, h / 2 - 15, 2, 15, 13, 9, mat('#6f8fae', rough=0.5, ao=0.4, wear=0.4), 1.0, 'ds')
    elif look == 1:  # a shop sign
        m.push(T(P(-w / 2 + (30 if w > h else 24), h / 2 - 18, 9)) @ R('Z', 14) @ R('X', 24))
        m.box((0, 0, 0), (34, 3.4, 13), mat('#d9403c', rough=0.4, ao=0.35, wear=0.4), 1.2, None, 'sg')
        for i in range(3):
            m.ball((-10 + i * 10, -2.2, 0), (3.0, 0.8, 3.0), glow('#ffe7a0', 0.8) if i != 1 else ink_mat('#5a2424'), '~sb%d' % i, n=3)
        m.pop()
    else:
        for i, (x, yy) in enumerate(((w / 2 - 17, h / 2 - 14), (w / 2 - 30, h / 2 - 10))):
            m.add(torus_mesh(6.8, 3.0, 34, 12), mat('#3a4052', rough=0.9, ao=0.5, wear=0.4), T(P(x, yy, 5.4 + i * 0)) @ R('X', i * 0), 'ty%d' % i)
    for i in range(12):
        x, yy, s = rng.uniform(-w / 2 + 12, w / 2 - 12), rng.uniform(-h / 2 + 18, h / 2 - 8), rng.uniform(2.4, 5.6)
        m.add(box_mesh(2, 1.6, 1.2, 0.15), stone(rng.choice([c, '#8f959e', '#c9785a'])), T(P(x, yy, 3 + s * 0.4)) @ R('Z', i * 50) @ R('X', rng.uniform(-30, 30)) @ S(s * 0.9), 'rb%d' % i)
    for i in range(6):
        grass(m, rng.uniform(-w / 2 + 4, w / 2 - 4), h / 2 + rng.uniform(-3, 2), rng.uniform(5, 8), i)
    return m


def city_wreck(kind, opened):
    m = W.wreck(kind, opened)
    if kind == 0:  # a taxi
        bl = ink_mat('#2b3142')
        for sx in (-1, 1):
            for i in range(9):
                m.box(V(sx * 18.7, -26 + i * 6, 13.4 + (i % 2) * 2.6), (0.7, 5.6, 2.6), bl, 0.1, None, '~ck%d' % sx)
        m.box(V(0, -2, 32.6), (15, 6.4, 4.6), glow('#fff0b8', 0.9), 1.2, None, 'tx')
        m.box(V(0, 1.4, 32.6), (9, 0.8, 2.2), bl, 0.3, None, '~txt')
    elif kind == 1:  # an ambulance
        rd = mat('#e0403a', rough=0.4, ao=0.2)
        m.box(V(0, -6, 35.4), (5.4, 18, 0.9), rd, 0.3, None, '~cr')
        m.box(V(0, -6, 35.4), (18, 5.4, 0.9), rd, 0.3, None, '~cr')
        for sx, c in ((-1, '#ff5a4a'), (1, '#4fa8ff')):
            m.box(V(sx * 7.4, 24, 36.4), (13, 5.4, 4.2), glow(c, 0.9), 1.4, None, 'lb%d' % sx)
        m.box(V(0, 24, 35.6), (31, 7, 1.8), steel('#4b566b'), 0.5, None, 'lbb')
    for i, (s, f) in enumerate(((21, 20), (-22, -24), (19, -36))):
        m.add(box_mesh(2, 1.6, 1.2, 0.15), stone(CON), T(V(s, f, 1.6)) @ R('Z', i * 50) @ S(2.6), 'rb%d' % i)
    return m


def city_nest():
    m = W.nest()
    for i, (x, y, rz, rx) in enumerate(((-39, 2, 10, -26), (-34, 19, 50, -24), (38, 4, -8, 24), (33, 21, -46, 22), (-14, -33, 90, 24), (16, -32, 80, 26), (0, 37, 4, 18))):  # it broke through the road
        m.add(box_mesh(20, 15, 4.4, 1.0), stone(['#6d7380', '#7d838f'][i % 2], mottle=0.6), T(P(x, y, 4.6)) @ R('Z', rz) @ R('Y', rx if i < 4 else 0) @ R('X', 0 if i < 4 else rx), 'as%d' % i)
    for i, (x, y) in enumerate(((-30, -20), (30, -18))):
        rebar(m, P(x, y, 6), (x * 0.02, 0, 1), 13, i)
    return m


def city_leftover(kind, look):
    if kind == 'pole':
        m = Model()
        m.cyl((0, 0, 0), (0, 0, 3), 7.4, 6.8, stone(CON), 0.8, 'ft')
        m.cyl((0, 0, 2), (0, 0, 9), 3.5, 3.4, wood('#8a6a50', 'z'), 0.5, 'st')
        m.cyl((0, 0, 8.6), (0, 0, 9.6), 3.1, 3.0, mat('#e6c08a', rough=0.75, ao=0.15), 0.2, '~cut')
        m.tube(curve([P(4, 5, 0.8), P(12, 9, 0.8), P(18, 6, 0.8), P(22, 9, 0.8)], 4), [0.7] * 13, ink_mat('#2b3142'), 'wr')
        grass(m, -9, 5, 5.4, 0)
        return m
    if kind in ('street', 'dead'):
        m = Model()
        planter(m)
        c = '#8a6a50' if kind == 'street' else '#6e6470'
        m.cyl((0, 0, 2), (0, 0, 10), 4.6, 3.9, wood(c, 'z'), 0.6, 'st')
        m.cyl((0, 0, 9.8), (0, 0, 10.6), 3.5, 3.4, mat('#f0cf96', rough=0.75, ao=0.15), 0.2, '~cut')
        m.cyl((0, 0, 10.4), (0, 0, 10.9), 1.8, 1.7, mat('#cf9d60', rough=0.8, ao=0.1), 0.1, '~cut')
        return m
    m = W.broken_rock(look, None if kind == 'rock' else kind)
    for i in range(3):
        rebar(m, P(-6 + i * 6, 1 + i, 3), (0.4 - i * 0.3, 0, 1), 6, i)
    return m


# ---- small things on the ground ---------------------------------------------------------------------------
DECALS = {
    'snow': ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'pebble0', 'pebble1', 'stone0', 'stone1', 'stone2', 'bone0', 'stick0', 'cone0', 'cone1', 'ice0', 'ice1', 'berry0', 'mound0', 'mound1', 'mound2', 'print0', 'print1'],
    'desert': ['tuft0', 'tuft1', 'tuft2', 'tuft3', 'pebble0', 'pebble1', 'stone0', 'stone1', 'stone2', 'bone0', 'stick0', 'skull0', 'cactus0', 'cactus1', 'scorpion0', 'shard0', 'mound0', 'mound1', 'mound2', 'crack0', 'crack1'],
    'city': ['tuft0', 'tuft1', 'pebble0', 'pebble1', 'stone0', 'stone1', 'stone2', 'bone0', 'leaf0', 'leaf1', 'paper0', 'paper1', 'can0', 'can1', 'bottle0', 'glass0', 'cone0', 'cone1', 'hydrant0', 'crack0', 'crack1', 'crack2', 'cover0', 'stain0', 'stain1'],
}
PAINTED = ('mound', 'print', 'crack', 'cover', 'stain', 'puddle')  # drawn flat by paint_decal, not modelled
EXTRA_DECALS = {}  # more kinds: name -> fn(number); see wilds.py


def decal(name):
    m = Model()
    k, i = name.rstrip('0123456789'), int(name[-1])
    if k in EXTRA_DECALS:
        return EXTRA_DECALS[k](i)
    if k in PAINTED:
        m.ball((0, 0, 1), 2, mat('#ffffff'))
    elif k == 'tuft':
        grass(m, 0, 0, 10 + i * 1.6, i)
        grass(m, 4.4, 1.0, 7, i + 1)
    elif k == 'pebble':
        pebbles_ring(m, i * 9 + 5, 3, 0, 6, (W.ROCK[None][0], W.ROCK[None][2]))
    elif k == 'stone':
        pebbles_ring(m, i * 9 + 1, 2 + i, 0, 5 + i, tuple(W.ROCK[None]))
    elif name in ('cone0', 'cone1') and W.GRASS is LOOK['snow']['GRASS']:  # pine cones
        for q, (x, y, s) in enumerate(((0, 0, 1), (6, 3, 0.8))[:1 + i]):
            for r in range(5):
                for z in range(7):
                    a = TAU * z / 7 + r * 0.45
                    rr = [2.0, 2.5, 2.2, 1.6, 0.8][r] * s
                    m.ball(P(x, y, 0) + Vector((rr * math.cos(a), rr * math.sin(a), (1.2 + r * 1.35) * s)), (0.95 * s, 0.95 * s, 0.7 * s), mat(['#8d5f3c', '#a5734a'][(r + z) % 2], rough=0.8, ao=0.4, ao_dist=2), '~pc%d' % q, n=2)
    elif k == 'ice':
        crystal_cluster(m, ((0, 0, 2.4, 9 + i * 2, -0.2, 0), (4.4, 2, 1.7, 6, 0.4, 0.1), (-4, 2.4, 1.5, 5, -0.6, 0.1))[:2 + i])
    elif k == 'berry':
        m.tube([P(-6, 2, 1), P(0, 0, 3), P(6, -1, 2)], [0.7, 0.6, 0.4], wood('#7a4e36', 'x'), 'tw')
        for q, (x, y, u) in enumerate(((-3, 1, 3.4), (0, 1.6, 4.4), (2.6, 0.6, 4.0), (5, 0, 3.2))):
            m.ball(P(x, y, u), 1.5, mat('#e8344a', rough=0.25, spec=0.6, ao=0.2), '~by%d' % q, n=3)
    elif k == 'skull':  # of a cow
        b = bone_mat()
        m.push(T(P(0, 0, 3)) @ R('X', -24))
        m.soft((0, 0, 1.6), (4.0, 3.0, 4.0), b, 0.8, 0.85, line='sk')
        m.soft((0, -1.0, -3.0), (2.4, 2.2, 3.4), b, 0.7, 0.8, line='sk')
        for sx in (-1, 1):
            horn(m, [(sx * 3.2, 0.4, 3.4), (sx * 7.0, 0, 4.0), (sx * 9.4, -0.4, 7.4)], 1.5, mat('#d9c39a', rough=0.5, ao=0.3), 'hn%d' % sx)
            m.ball((sx * 1.9, -2.5, 1.8), (1.0, 0.8, 1.2), ink_mat(), '~ey%d' % sx, n=2)
            m.ball((sx * 0.8, -3.0, -4.4), (0.5, 0.5, 0.8), ink_mat(), '~no%d' % sx, n=2)
        m.pop()
    elif k == 'cactus':
        for q, (x, y, r) in enumerate(((0, 0, 4.4), (6, 2.4, 3.0))[:1 + i]):
            ribbed(m, [P(x, y, -1), P(x, y, 3), P(x, y, r * 1.7)], r, ['#5fae5c', '#74b552'][q], 'cb%d' % q, 8)
            blossom(m, P(x, y, r * 1.7 + 1.4), 0.7, ['#ff7fae', '#ffb03a'][(q + i) % 2], q)
    elif k == 'scorpion':
        c = mat('#a8543a', rough=0.4, spec=0.5, ao=0.35)
        m.push(R('Z', 30))
        m.soft(V(0, 0, 1.6), (1.9, 3.0, 1.3), c, 0.9, 0.9, line='b')
        for q in range(5):
            m.ball(V(0, -3 - q * 1.2 * (1 - q * 0.12), 1.8 + q * q * 0.34), 1.15 - q * 0.1, c, 'b', n=2)
        m.add(lathe_mesh([(0, 0), (0.7, 0), (0, 2.0)], 8), ink_mat('#4a2420'), aim_matrix(V(0, -7.0, 7.4), V(0, -5.4, 8.4)), 'st')
        for sx in (-1, 1):
            m.tube([V(sx * 1.4, 2.0, 1.6), V(sx * 3.4, 3.6, 1.6), V(sx * 2.8, 5.6, 1.6)], [0.55, 0.5, 0.5], c, 'b')
            m.ball(V(sx * 2.6, 6.6, 1.6), (1.1, 1.5, 0.8), c, 'cl%d' % sx, n=2)
            for q in range(3):
                m.tube([V(sx * 1.4, 1.2 - q * 1.5, 1.4), V(sx * 3.4, 1.6 - q * 1.9, 2.2), V(sx * 4.6, 1.6 - q * 2.2, 0.2)], [0.4, 0.35, 0.25], c, '~lg')
        m.pop()
    elif k == 'shard':
        for q, (x, y, a, c) in enumerate(((0, 0, 20, '#c96f45'), (6, 2.6, 130, '#d99a5a'), (-5, 3, 250, '#c96f45'))):
            m.prism([(-2.6, -1.8), (2.4, -2.2), (3.2, 1.2), (0.4, 2.6), (-2.4, 1.0)], 1.0, mat(c, rough=0.7, ao=0.3, stripes=(light(c, 0.4), 0.4, 0.3, 'x')), T(P(x, y, 0.8)) @ R('Z', a) @ R('X', 12), 0.2, 'sh%d' % q)
    elif k == 'bone':
        return W.decal('bone0')
    elif k == 'stick':
        return W.decal('stick0')
    elif k == 'leaf':
        return W.decal(name)
    elif k == 'paper':
        for q, (x, y, a) in enumerate(((0, 0, 14), (7, 3, 60), (-5, 4, 110))[:1 + i * 2]):
            m.box(P(x, y, 0.5 + q * 0.2), (7.4, 9.4, 0.4), mat(['#fff6e2', '#e8edf4', '#ffe9b8'][q], rough=0.9, ao=0.15), 0.05, R('Z', a) @ R('X', 5), 'pp%d' % q)
            for z in range(3):
                m.box(T(P(x, y, 0.9 + q * 0.2)) @ R('Z', a) @ R('X', 5) @ Vector((0, 2.6 - z * 2.2, 0)), (4.6, 0.8, 0.2), mat('#9aa4b4', ao=0), 0.02, R('Z', a) @ R('X', 5), '~pl%d' % q)
    elif k == 'can':
        c = ['#d9403c', '#4fa3ff'][i]
        m.cyl(P(-3, 0, 1.9), P(3, -1, 1.9), 1.9, 1.9, mat(c, rough=0.3, spec=0.6, ao=0.3), 0.4, 'cn')
        m.cyl(P(3, -1, 1.9), P(3.5, -1.1, 1.9), 1.6, 1.6, steel('#dfe7f2'), 0.2, 'ct')
        m.box(P(0, -0.5, 3.4), (2.6, 2.4, 0.4), mat('#fff3dc', ao=0), 0.1, R('Z', 9), '~lb')
    elif k == 'bottle':
        g = mat('#5fb87a', rough=0.12, spec=0.8, ao=0.3)
        m.add(lathe_mesh([(0, 0), (1.9, 0), (1.9, 5.4), (0.8, 7.6), (0.8, 10), (0, 10)], 18), g, T(P(-4.6, 1, 2)) @ R('Y', 90) @ R('X', 14), 'bt')
    elif k == 'glass':
        rng = random.Random(5)
        for q in range(8):
            x, y = rng.uniform(-8, 8), rng.uniform(-5, 5)
            m.prism([(-1.4, -1.0), (1.6, -0.6), (0.4, 1.6)], 0.3, mat('#c9f0ff', rough=0.05, spec=0.95, ao=0, emit=0.15), T(P(x, y, 0.6)) @ R('Z', rng.uniform(0, 360)) @ R('X', 16) @ S(rng.uniform(0.8, 1.5)), 0.05, '~g%d' % q)
    elif k == 'cone':  # a traffic cone
        og, wh = mat('#ff7a2e', rough=0.5, ao=0.35), mat('#fff6ea', rough=0.6, ao=0.2)
        m.push(R('Z', 0) if not i else T(P(-3, 0, 3.4)) @ R('Y', 82) @ T(0, 0, -1))
        m.box((0, 0, 0.7), (9, 9, 1.4), og, 0.5, None, 'cb')
        m.add(lathe_mesh([(0, 0), (3.4, 0), (2.6, 3.4), (0, 3.4)], 22), og, T(0, 0, 1.2), 'c0')
        m.add(lathe_mesh([(0, 0), (2.6, 0), (1.9, 3.0), (0, 3.0)], 22), wh, T(0, 0, 4.6), 'c1')
        m.add(lathe_mesh([(0, 0), (1.9, 0), (0.9, 4.0), (0, 4.0)], 22), og, T(0, 0, 7.6), 'c2')
        m.pop()
    elif k == 'hydrant':
        rd = mat('#ffc52e', rough=0.4, spec=0.5, ao=0.4, wear=0.4)
        m.cyl((0, 0, 0), (0, 0, 1.4), 3.4, 3.4, rd, 0.4, 'hb')
        m.cyl((0, 0, 1), (0, 0, 8), 2.4, 2.2, rd, 0.4, 'hy')
        m.ball((0, 0, 8.2), 2.4, rd, 'hy', n=3)
        for sx in (-1, 1):
            m.cyl((0, 0, 5.4), (sx * 3.8, 0, 5.4), 1.2, 1.2, rd, 0.3, 'hy')
        m.cyl((0, 0, 10), (0, 0, 11.4), 0.9, 0.9, steel('#dfe7f2'), 0.2, 'ht')
    return m


# ---- what each map changes ----------------------------------------------------------------------------------
LOOK = {
    'snow': dict(GRASS=['#cdb981', '#e0cf9c'], ROCK={None: ['#7089ad', '#667ea3', '#7d94b4'], 'iron': '#485c80', 'gold': '#75604f'}, WRECK=['#c9483e', '#dfe6ec', '#4b8fc9'], IVY=('#8fb9b4', '#c4e0dc', '#5f8f90'), STYLE=SNOW_STYLE, cover=(SNOW, 0.97, 0.62, 0.86, 0.6, 9)),
    'desert': dict(GRASS=['#cfae58', '#e4c873'], ROCK={None: ['#d07a44', '#c46d3c', '#d98a52'], 'iron': '#8a5444', 'gold': '#b0783c'}, WRECK=['#e0a63c', '#8fc7c0', '#c96b48'], IVY=('#c9a24c', '#e6c86a', '#94702f'), STYLE=DESERT_STYLE, cover=(SAND, 0.36, 0.8, 1.0, 0.8, 14)),
    'city': dict(GRASS=['#8aa94e', '#a9c45e'], ROCK={None: ['#a3a8b0', '#949aa5', '#b0b3b8'], 'iron': '#6d7587', 'gold': '#8f8a80'}, WRECK=['#f0b62e', '#eef2f5', '#6d7a8c'], IVY=('#6f9a4a', '#a3c462', '#4a7038'), STYLE=CITY_STYLE, cover=None),
}


@contextmanager
def wearing(name):
    """World recipes used inside take the colours of this map."""
    look = LOOK[name]
    old = {k: getattr(W, k) for k in look if k != 'cover'}
    for k in old:
        setattr(W, k, look[k])
    try:
        with cover(look['cover']):
            yield
    finally:
        for k, v in old.items():
            setattr(W, k, v)


def bare(fn):
    """Indoors: nothing lies on it."""
    def go(*a):
        with cover(None):
            return fn(*a)
    return go


MAPS = {
    'snow': dict(trees=dict(pine=2, frost=2, bare=2), trunk=snow_trunk, canopy=snow_canopy, rock=snow_rock, bush=snow_bush, crate=bare(W.crate), lamp=snow_lamp, left=snow_leftover, stumps=('pine0', 'frost0', 'bare0'),
                 nest=snow_nest, wreck=snow_wreck, ruin=snow_ruin, base=snow_base, side=snow_side, front=snow_front, roof=snow_roof),
    'desert': dict(trees=dict(cactus=3, palm=2, dead=2), trunk=desert_trunk, canopy=desert_canopy, rock=desert_rock, bush=desert_bush, crate=bare(desert_crate), lamp=desert_lamp, left=desert_leftover, stumps=('cactus0', 'palm0', 'dead0'),
                   nest=desert_nest, wreck=desert_wreck, ruin=desert_ruin, base=desert_base, side=desert_side, front=desert_front, roof=desert_roof),
    'city': dict(trees=dict(street=2, dead=2, pole=2), trunk=city_trunk, canopy=city_canopy, rock=city_rock, bush=city_bush, crate=city_crate, lamp=city_lamp, left=city_leftover, stumps=('street0', 'dead0', 'pole0'),
                 nest=city_nest, wreck=city_wreck, ruin=city_ruin, base=W.house_base, side=W.house_side, front=city_front, roof=city_roof),
}
