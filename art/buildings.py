"""
Everything players build. Models are centred on their footprint; `P(x, y, u)` takes ground positions in
game units (y grows towards the viewer) and undoes the camera's squash, so footprints match the grid.
"""
from bodies import *

KY = 1 / SE


def P(x, y, u=0.0):
    return Vector((x, -y * KY, u))


def blk(m, x, y, u, w, d, h, material, bev=1.2, line=None, rot=None, tx=1.0, ty=1.0):
    """A block with footprint w×d (game units) centred at (x, y), standing on height u."""
    m.box(P(x, y, u + h / 2), (w, d * KY, h), material, bev, rot, line, tx, ty)


def wood(c='#b57a45', axis='z', k=0.75):
    return mat(c, rough=0.68, spec=0.2, grain=(dark(c, 0.4), 0.42, axis, k), ao=0.55, ao_dist=5, wear=0.3)


def stone(c='#a7b0c0', **k):
    return mat(dark(c, 0.13), **{'rough': 0.8, 'spec': 0.2, 'mottle': 0.55, 'mottle_scale': 0.16, 'ao': 0.55, 'ao_dist': 5, 'wear': 0.45, 'bump': 0.25, 'bump_scale': 0.35, **k})


GOLD = dict(metal=0.25, rough=0.28, spec=0.7, ao=0.35, wear=0.5)


def gold(c='#ffc73a'):
    return mat(c, **GOLD)


def rivets(m, pts, material, r=0.9, line='~rv'):
    for p in pts:
        m.ball(p, r, material, line, n=3)


# ---- walls -----------------------------------------------------------------------------------------
def wood_wall(lv, seed=0):
    m = Model()
    rng = random.Random(7 + seed)
    barks = [wood(c) for c in ('#b87d47', '#a87040', '#c4894f')]
    cut, ring = mat('#f3cf92', rough=0.6, ao=0.35, ao_dist=3), mat('#d9a562', rough=0.6, ao=0.2)
    st, gd = steel('#a9b8cc'), gold()
    m.box(P(0, 0, 8), (30, 30 * KY, 16), wood('#6b4427'), 1.0, None, 'fill')
    for i in range(3):  # walkway
        blk(m, (i - 1) * 10.67, -0.6, 14.6, 10.3, 14, 2.6, wood(['#c98f55', '#bb8049', '#d49b60'][(i + seed) % 3], 'y'), 0.7, 'wk%d' % i)
    for r, y in ((0, -11.6), (1, 11.0)):
        for c in range(3):
            h = 24.5 + rng.uniform(-1.4, 1.4) + r * 0.6
            p = P((c - 1) * 10.67, y)
            k = 'log%d%d' % (r, c)
            m.add(lathe_mesh([(0, 0), (5.2, 0), (5.3, h - 7), (5.0, h - 6), (0, h - 6)], 20), barks[(c + r + seed) % 3], T(p) @ S(1, 1.12, 1), k)
            tip = st if lv == 3 else cut
            m.add(lathe_mesh([(0, 0), (4.7, 0), (4.4, 1.0), (0.9, 9.4 if tip is cut else 11.4), (0, 9.8 if tip is cut else 12.4)], 7 if tip is cut else 20), tip, T(p + Vector((0, 0, h - 6.2))) @ S(1, 1.12, 1) @ R('Z', 25 * c), k + 't')
    y = 16.9
    if lv == 1:
        blk(m, 0, y, 9.0, 32.02, 2.2, 4.8, wood('#8d5a31', 'x'), 0.7, 'beam')
        rivets(m, [P(x, y + 1.2, 11.4) for x in (-10.7, 0, 10.7)], steel('#d5deea'), 0.9)
        for x in (-10.7, 0, 10.7):
            m.limb(P(x - 3, y + 1.0, 13.8), P(x + 3, y + 1.0, 9.0), 0.75, 0.75, mat('#e6cf9a', rough=0.9, ao=0.3), '~rope')
    else:
        for u in (3.6, 12.6):
            blk(m, 0, y, u, 32.02, 2.0, 3.8, st if lv == 2 else gd, 0.5, 'band%d' % u)
            rivets(m, [P(x, y + 1.1, u + 1.9) for x in (-10.7, 0, 10.7)], steel('#eef4fb') if lv == 2 else mat('#e2453a', ao=0.1), 1.0)
    return m


def stone_wall(lv, seed=0):
    m = Model()
    rng = random.Random(3 + seed)
    cs = ['#a9b3c4', '#9ba6b8', '#b6bfcd', '#929db0']
    m.box(P(0, 0, 11), (31, 31 * KY, 21), stone('#77829a'), 1.0, None, 'fill')
    H = 25
    for (x, w, u) in ((-8.1, 15.6, 0), (8.1, 15.6, 0), (-12.2, 7.4, 8.4), (0, 15.6, 8.4), (12.2, 7.4, 8.4), (-8.1, 15.6, 16.8), (8.1, 15.6, 16.8)):
        blk(m, x, 14.2, u, w, 5.2, 8.0, stone(rng.choice(cs)), 1.5, 'st%.0f%.0f' % (x, u))
    for i, (x, y) in enumerate(((-8.05, -10.2), (8.05, -10.2), (-8.05, 3.0), (8.05, 3.0), (-8.05, 12.4), (8.05, 12.4))):
        d = 12.6 if y < 5 else 7.0
        blk(m, x, y, H - 5.0, 15.7, d, 5.4, stone(rng.choice(cs)), 1.5, 'cap%d' % i)
    if lv >= 2:
        blk(m, 0, -1.0, H, 20, 19, 7.0, stone('#bcc6d4'), 1.9, 'merlon', tx=0.94, ty=0.94)
        blk(m, 0, 17.2, 8.6, 32.02, 1.4, 3.4, steel('#8b9ab0') if lv == 2 else gold(), 0.4, 'band')
        rivets(m, [P(x, 18.1, 10.3) for x in (-12, -4, 4, 12)], steel('#e8eff8') if lv == 2 else gold('#fff0b0'), 0.8)
    if lv == 3:
        blk(m, 0, -1.0, H + 6.6, 15, 14.4, 2.0, gold(), 0.7, 'crown')
        for x in (-7.2, 7.2):
            for y in (-7.4, 5.4):
                spike(m, P(x, y, H + 6.4), (0, 0, 1), 1.8, 6.4, steel('#e8eff8'), 'spk')
    return m


def metal_wall(lv, seed=0):
    m = Model()
    H = 27
    base, plate, dk = steel('#7889a3', metal=0.2), steel('#9fb0c8', metal=0.2), steel('#54637d', metal=0.2)
    blk(m, 0, 0, 0, 31.6, 31.6, H - 2, base, 1.6, 'core')
    blk(m, 0, -0.2, H - 3.4, 32.02, 31.4, 3.6, dk, 0.9, 'rim')
    blk(m, 0, -0.4, H - 1.2, 25, 24, 2.4, plate, 1.1, 'top')
    rivets(m, [P(x, y, H + 1.3) for x in (-10, 10) for y in (-9.6, 8.8)], steel('#e6eef9'), 1.15)
    for x in (-10.7, 10.7):
        blk(m, x, 15.6, 1.6, 6.4, 3.0, H - 7, plate, 1.0, 'rib%d' % x)
        rivets(m, [P(x, 17.2, u) for u in (5.0, 18.4)], steel('#e6eef9'), 1.0)
    if lv == 1:
        blk(m, 0, 15.4, 8.0, 13.4, 1.8, 7.4, mat('#ffcb3a', rough=0.5, ao=0.3, wear=0.4), 0.7, 'haz')
        for x in (-4.4, 0, 4.4):
            m.prism([(x - 2.6, -3.3), (x - 0.6, -3.3), (x + 2.2, 3.3), (x + 0.2, 3.3)], 0.5, ink_mat('#2b3142'), T(P(0, 16.3, 11.7)) @ R('X', 90), 0.05, '~hz')
    else:
        c = steel('#c3d1e4') if lv == 2 else gold()
        for a in (-1, 1):
            m.limb(P(a * 6.4, 16.2, 4.0), P(-a * 6.4, 16.2, H - 7.0), 1.35, 1.35, c, 'x%d' % a)
        m.ball(P(0, 16.8, 12.2), 2.4, c, 'xc', n=3)
        blk(m, 0, -0.4, H + 1.0, 14, 13.4, 1.8, c, 0.8, 'hatch')
    if lv == 3:
        for x in (-11.4, 0, 11.4):
            spike(m, P(x, 13.6, H + 0.2), V(0, 0.25, 1), 2.3, 9.0, steel('#eef4fc'), 'spk%d' % x)
        m.ball(P(0, -0.4, H + 3.2), (3.2, 3.2, 1.7), glow('#57c8ff', 1.8), '~core')
    return m


WALLS = {'wood_wall': wood_wall, 'stone_wall': stone_wall, 'metal_wall': metal_wall}


# ---- gates -----------------------------------------------------------------------------------------
def gate(kind, lv, vertical, is_open):
    m = Model()
    H = 27 if kind == 'wood_gate' else 30
    if kind == 'wood_gate':
        post, plank, dk = wood('#a56c3a'), [wood('#d39a58'), wood('#c78c4c')], wood('#7f5029', 'x')
        band = steel('#8b9ab0') if lv < 3 else gold()
    else:
        post, plank, dk = steel('#6d7e99', metal=0.2), [steel('#a7b7cd', metal=0.2), steel('#9aabc3', metal=0.2)], steel('#54637d', metal=0.2)
        band = mat('#ffcb3a', rough=0.45, ao=0.3, wear=0.4) if lv < 3 else gold()

    def posts(pts):
        for i, (x, y) in enumerate(pts):
            blk(m, x, y, 0, 11.4, 11.4 if not vertical else 12.4, H, post, 1.6, 'post%d' % i)
            blk(m, x, y, H - 0.4, 13.2, 13.2, 3.2, band if lv > 1 else dk, 1.0, 'cap%d' % i)
            if lv == 3:
                spike(m, P(x, y, H + 2.2), (0, 0, 1), 3.6, 11.0, steel('#e8eff8'), 'tip%d' % i)
            else:
                m.ball(P(x, y, H + 3.6), 3.1, band if lv == 2 else dk, 'knob%d' % i)

    def leaf(L, hh):
        """A door leaf in its own space: hinge at the origin, spanning +x, front towards the viewer."""
        n = 4
        w = L / n
        for i in range(n):
            m.box((w * (i + 0.5), 0, 2 + hh / 2), (w - 0.25, 5.4, hh + (0 if i % 2 else 1.2)), plank[i % 2], 0.9, None, 'pl%d' % i)
        for u in (6.5, hh - 3.0):
            m.box((L / 2, -3.0, 2 + u), (L - 1.6, 1.5, 3.4), dk if lv == 1 and kind == 'wood_gate' else band, 0.5, None, 'bnd%d' % u)
            for x in (2.4, L / 2, L - 2.4):
                m.ball((x, -3.9, 2 + u), 0.85, steel('#eef4fb'), '~rv', n=3)
        if kind != 'wood_gate':
            m.box((L / 2, -3.0, 2 + hh * 0.52), (L * 0.42, 1.2, 4.2), ink_mat('#26324a'), 0.6, None, 'slit')

    if not vertical:
        posts([(-26, 0), (26, 0)])
        L = 20.4
        for s in (-1, 1):
            a = 0 if not is_open else 96
            m.push(T(P(s * 20.4, 1.5, 0)) @ R('Z', (180 if s > 0 else 0) + (-s) * (a if s < 0 else a) * (1 if s < 0 else 1)))
            if s > 0:  # mirror the right leaf so its front still faces the viewer
                m.stack[-1] = m.stack[-2] @ T(P(20.4, 1.5, 0)) @ R('Z', -a if not is_open else -a) @ S(-1, 1, 1)
            else:
                m.stack[-1] = m.stack[-2] @ T(P(-20.4, 1.5, 0)) @ R('Z', a)
            leaf(L, H - 6)
            m.pop()
        if not is_open:
            m.box(P(0, 4.8, 13.2), (22, 2.6, 4.0), wood('#8d5a31', 'x') if kind == 'wood_gate' else steel('#d3deec'), 0.8, None, 'bar')
    else:
        posts([(0, -26), (0, 26)])
        L = 20.4 * KY
        for s in (-1, 1):
            a = -90 if s < 0 else 90  # hinge on the far (s<0) or near post
            if is_open:
                a += 100 * (1 if s < 0 else -1)
            m.push(T(P(0, s * 20.4, 0)) @ R('Z', a) @ (S(1, 1, 1) if s < 0 else S(1, -1, 1)))
            leaf(L if not is_open else 20.4, H - 6)
            m.pop()
    return m


# ---- traps -----------------------------------------------------------------------------------------
def spike_trap(lv):
    m = Model()
    fr = [wood('#a56c3a', 'x'), steel('#7889a3', metal=0.2), gold()][lv - 1]
    blk(m, 0, 0, 0, 29, 29, 1.6, mat('#4a3f45', rough=0.9, ao=0.5), 0.6, 'pit')
    for s in (-1, 1):
        blk(m, 0, s * 13.6, 0, 31, 3.6, 3.0, fr, 0.9, 'fx%d' % s)
        blk(m, s * 13.6, 0, 0, 3.6, 24, 2.8, fr, 0.9, 'fy%d' % s)
    rivets(m, [P(x, y, 3.0) for x in (-13.4, 13.4) for y in (-13.4, 13.4)], steel('#e6eef9'), 1.1)
    n = 3
    sp = steel('#d8e3f1')
    h = (9.5, 12.0, 14.0)[lv - 1]
    for i in range(n):
        for j in range(n):
            p = P((i - 1) * 8.0, (j - 1) * 8.0, 1.2)
            m.add(lathe_mesh([(0, 0), (2.7, 0), (2.2, 1.2), (0, h)], 16), sp, T(p) @ R('Y', (i - 1) * 7) @ R('X', (j - 1) * 6), 'sp%d%d' % (i, j))
            if lv > 1:
                q = 0.62
                m.add(lathe_mesh([(0, 0), (2.25 * (1 - q) + 0.35, 0), (0, h * (1 - q))], 14), mat('#d9303c', rough=0.3, ao=0), T(p) @ R('Y', (i - 1) * 7) @ R('X', (j - 1) * 6) @ T(0, 0, h * q + 0.1), '~bl%d%d' % (i, j))
    return m


def electric_trap(lv):
    m = Model()
    fr = [steel('#6d7e99', metal=0.2), steel('#8fa3c0', metal=0.2), gold()][lv - 1]
    blk(m, 0, 0, 0, 30.5, 30.5, 3.2, fr, 1.4, 'plate')
    blk(m, 0, 0, 2.6, 24, 24, 1.4, mat('#26324a', rough=0.4, ao=0.4), 0.8, 'inner')
    cu = mat('#f0883c', metal=0.3, rough=0.35, spec=0.6, ao=0.4)
    for i in range(3 + (lv > 1)):
        m.add(torus_mesh(3.0 + i * 2.7, 0.7, 36, 8), cu, T(P(0, 0, 4.2)), '~coil%d' % i)
    m.add(lathe_mesh([(0, 0), (2.6, 0), (2.0, 4.6), (3.0, 5.4), (0, 6.0)], 20), steel('#c9d6e6'), T(P(0, 0, 3.6)), 'rod')
    m.ball(P(0, 0, 10.6), 2.6, glow('#6fe0ff', 2.6), '~ball')
    for x in (-11.4, 11.4):
        for y in (-11.4, 11.4):
            m.cyl(P(x, y, 2.8), P(x, y, 7.0 + lv), 1.7, 1.4, cu, 0.3, 'el%d%d' % (x, y))
            m.ball(P(x, y, 8.0 + lv), 1.75, glow('#8fe9ff', 2.0), '~eb%d%d' % (x, y), n=3)
    return m


def landmine(lv):
    m = Model()
    c = ['#7d8f55', '#5f6f86', '#b8453d'][lv - 1]
    g = mat(c, rough=0.5, spec=0.35, ao=0.5, wear=0.5, mottle=0.3)
    m.add(lathe_mesh([(0, 0), (12.4, 0), (13.0, 1.0), (12.6, 3.4), (10.6, 4.8), (0, 5.0)], 44, 1), g, None, 'disc')
    m.add(lathe_mesh([(0, 0), (6.4, 0), (6.2, 1.6), (4.6, 2.6), (0, 2.8)], 36, 1), steel('#97a7bd') if lv < 3 else gold(), T(0, 0, 4.4), 'top')
    m.ball((0, 0, 7.4), (2.5, 2.5, 1.7), glow('#ff4a3c', 1.8), '~lamp')
    for i in range(4 + 2 * (lv > 1)):
        a = TAU * i / (4 + 2 * (lv > 1)) + 0.4
        p = Vector((9.4 * math.cos(a), 9.4 * math.sin(a), 4.4))
        m.cyl(p, p + Vector((0, 0, 2.4)), 1.25, 1.0, steel('#d8e3f1'), 0.3, 'prong%d' % i)
    return m


# ---- turrets ---------------------------------------------------------------------------------------
ACCENT = {'basic_turret': '#57b86a', 'machine_gun_turret': '#ff9a2e', 'sniper_turret': '#6b7dff', 'flame_turret': '#ef4438', 'frost_tower': '#54c8ff'}
HEAD_Z = 15.0


def turret_base(kind, lv):
    m = Model()
    ac = mat(ACCENT[kind], rough=0.35, spec=0.5, coat=0.3, ao=0.4, wear=0.45)
    if lv == 1:
        w1, w2 = wood('#b87d47', 'x'), wood('#8d5a31', 'x')
        for i in range(5):
            blk(m, 0, -22.4 + i * 11.2, 0, 58, 10.9, 6.4, w1 if i % 2 else wood('#c68a50', 'x'), 1.2, 'pl%d' % i)
        for x in (-25.5, 25.5):
            blk(m, x, 0, 4.6, 5.6, 58, 3.6, w2, 1.0, 'bt%d' % x)
        bag = cloth('#e0cc98', mottle=0.4)
        for x in (-1, 1):
            for i, a in enumerate((28, 62)):
                q = math.radians(a)
                p = P(x * 24.0 * math.cos(q), 23.5 * math.sin(q), 9.0)
                m.soft(p, (6.6, 4.8, 3.4), bag, 0.75, 0.75, rot=R('Z', -x * (90 - a)), line='bag%d%d' % (x, i))
    else:
        st = stone('#a7b1c2') if lv == 2 else steel('#7d8ea9', metal=0.2)
        blk(m, 0, 0, 0, 59, 59, 6.0, stone('#8893a8') if lv == 2 else steel('#54637d', metal=0.2), 3.2, 'slab')
        blk(m, 0, 0, 5.4, 51, 51, 3.6, st, 2.6, 'slab2')
        for x in (-23.5, 23.5):
            for y in (-23.5, 23.5):
                blk(m, x, y, 4.0, 9.5, 9.0, 8.6, steel('#8fa3c0', metal=0.2) if lv == 2 else gold(), 1.8, 'cn%d%d' % (x, y))
                m.ball(P(x, y, 13.0), (2.1, 2.1, 1.3), ac, '~cb%d%d' % (x, y), n=3)
    m.add(lathe_mesh([(0, 0), (19.0, 0), (19.6, 1.2), (18.6, 6.0), (16.0, 7.4), (0, 7.4)], 48, 1), steel('#6d7e99', metal=0.2) if lv < 3 else steel('#5a6a86', metal=0.2), T(0, 0, 6.6), 'ring')
    m.add(torus_mesh(17.6, 1.3, 52, 10), ac, T(0, 0, 12.4), 'accent')
    if lv == 3:
        m.add(torus_mesh(19.4, 1.0, 52, 8), gold(), T(0, 0, 8.4), 'gr')
    return m


def turret_head(kind, lv):
    """Faces the viewer; sits on the base's ring (z = 0 is the ring's top)."""
    m = Model()
    ac = mat(ACCENT[kind], rough=0.35, spec=0.5, coat=0.3, ao=0.4, wear=0.45)
    st, dk, lt = steel('#8c9cb6', metal=0.2), steel('#4c5a74', metal=0.2), steel('#cfdbea')
    trim = gold() if lv == 3 else (steel('#b9c7da') if lv == 2 else dk)
    m.cyl((0, 0, -1), (0, 0, 5.0), 9.0, 7.6, dk, 0.8, 'neck')
    if kind == 'basic_turret':
        m.soft(V(0, -1.0, 11.0), (11.4, 11.4, 8.4), ac, 0.72, 0.78, flat=0.72, line='dome')
        m.add(torus_mesh(11.4, 1.3, 46, 10), trim, T(V(0, -1.0, 6.4)), 'rim')
        for sx in ((0,) if lv == 1 else (-4.4, 4.4)):
            q = 3.6 if lv == 1 else 2.8
            m.cyl(V(sx, 6, 11.4), V(sx, 25, 11.4), q, q, st, 0.5, 'br%d' % sx)
            m.cyl(V(sx, 21.6, 11.4), V(sx, 27.4, 11.4), q + 1.1, q + 1.1, trim if lv > 1 else dk, 0.7, 'mz%d' % sx)
            m.cyl(V(sx, 26.6, 11.4), V(sx, 27.7, 11.4), q - 0.9, q - 0.9, ink_mat(), 0.1, '~bo%d' % sx)
        m.box(V(0, -9.4, 10.6), (9.4, 5.4, 8.4), st, 1.2, None, 'pack')
        m.box(V(0, 1.4, 19.0), (3.4, 8.0, 2.0), lt, 0.7, None, 'hatch')
        if lv == 3:
            for sx in (-1, 1):
                m.soft(V(sx * 11.6, 1.0, 11.0), (2.8, 8.6, 6.2), gold(), 0.6, 0.65, line='arm%d' % sx)
    elif kind == 'machine_gun_turret':
        m.soft(V(0, -2.0, 9.6), (10.0, 9.4, 7.2), st, 0.65, 0.7, line='body')
        m.box(V(0, 4.6, 12.0), (19 + lv * 1.5, 2.6, 13.4), ac, 1.1, R('X', 12), 'shield')
        m.box(V(0, 5.4, 12.6), (5.0, 3.6, 5.4), dk, 0.8, R('X', 12), 'slot')
        n = 3 + lv
        for i in range(n):
            a = TAU * i / n + 0.3
            m.cyl(V(2.7 * math.cos(a), 5, 11.8 + 2.7 * math.sin(a)), V(2.7 * math.cos(a), 27, 11.8 + 2.7 * math.sin(a)), 1.3, 1.3, lt, 0.3, 'b%d' % i)
        for f in (13.0, 23.6):
            m.cyl(V(0, f, 11.8), V(0, f + 2.2, 11.8), 4.7, 4.7, trim, 0.5, 'clamp%d' % f)
        m.cyl(V(-14.4, -2.4, 9.6), V(-8.4, -2.4, 9.6), 6.4, 6.4, mat('#7d8f55', rough=0.5, ao=0.4, wear=0.4), 0.9, 'drum')
        m.cyl(V(-14.9, -2.4, 9.6), V(-13.9, -2.4, 9.6), 2.6, 2.6, trim, 0.3, '~drc')
        m.tube([V(-8.4, 0, 15.0), V(-5.4, 2.4, 16.8), V(-2.4, 3.2, 14.6)], [1.6, 1.6, 1.5], gold('#f3b63a'), 'belt')
        if lv == 3:
            m.cyl(V(14.4, -2.4, 9.6), V(8.4, -2.4, 9.6), 6.4, 6.4, mat('#7d8f55', rough=0.5, ao=0.4, wear=0.4), 0.9, 'drum2')
            m.tube([V(8.4, 0, 15.0), V(5.4, 2.4, 16.8), V(2.4, 3.2, 14.6)], [1.6, 1.6, 1.5], gold('#f3b63a'), 'belt2')
    elif kind == 'sniper_turret':
        m.soft(V(0, -3.6, 9.4), (8.2, 11.4, 7.0), ac, 0.65, 0.7, line='body')
        m.box(V(0, -3.6, 15.6), (6.4, 15, 2.4), trim, 0.8, None, 'top')
        m.cyl(V(0, 6, 10.6), V(0, 36, 10.6), 2.5, 1.9, st, 0.4, 'barrel')
        m.cyl(V(0, 32.6, 10.6), V(0, 39.4, 10.6), 3.2, 3.0, trim if lv > 1 else dk, 0.7, 'brake')
        for f in (34.6, 37.0):
            m.box(V(0, f, 10.6), (7.0, 1.0, 2.2), ink_mat('#2b3142'), 0.2, None, '~vent')
        m.cyl(V(0, 6, 10.6), V(0, 14, 10.6), 3.9, 3.1, dk, 0.7, 'sleeve')
        m.cyl(V(0, -8.0, 20.6), V(0, 6.0, 20.6), 2.5, 2.5, dk, 0.5, 'scope')
        m.cyl(V(0, 4.6, 20.6), V(0, 9.0, 20.6), 2.8, 3.8, dk, 0.5, 'scope')
        m.ball(V(0, 9.0, 20.6), (3.2, 0.8, 3.2), glow('#7fdcff', 1.6), '~lens', n=3)
        for f in (-4, 2):
            m.box(V(0, f, 17.6), (2.4, 2.0, 3.4), trim, 0.4, None, 'mt%d' % f)
        for sx in (-1, 1):
            m.limb(V(sx * 7.4, -9.0, 7.0), V(sx * 12.4, -15.0, 2.0), 1.6, 1.2, st, 'leg%d' % sx)
            if lv > 1:
                m.soft(V(sx * 8.8, 0, 9.4), (2.2, 7.4, 5.4), trim, 0.6, 0.65, line='pl%d' % sx)
    else:  # flame
        m.soft(V(0, -1.0, 9.0), (9.4, 9.4, 6.6), dk, 0.7, 0.75, line='body')
        for sx in (-1, 1):
            m.cyl(V(sx * 8.4, -10.4, 11.4), V(sx * 8.4, 5.4, 11.4), 5.4, 5.4, ac, 2.0, 'tank%d' % sx)
            m.add(torus_mesh(5.45, 0.7, 34, 8), trim, T(V(sx * 8.4, -2.4, 11.4)) @ R('X', 90), 'tb%d' % sx)
            m.tube([V(sx * 8.4, 5.0, 12.0), V(sx * 6.4, 10.4, 13.6), V(sx * 1.6, 12.4, 12.0)], [1.4] * 3, trim, 'hose%d' % sx)
        m.cyl(V(0, 4, 11.0), V(0, 21, 11.0), 3.4, 3.2, st, 0.6, 'pipe')
        for i in range(3):
            m.add(torus_mesh(3.7, 0.7, 30, 8), dk, T(V(0, 10.6 + i * 3.2, 11.0)) @ R('X', 90), '~fin%d' % i)
        m.cyl(V(0, 19.6, 11.0), V(0, 28.4, 11.0), 3.6, 5.6 + 0.4 * lv, trim if lv > 1 else dk, 0.7, 'nozzle')
        m.ball(V(0, 28.0, 11.0), (4.0, 1.0, 4.0), glow('#ff8a1f', 2.4), '~hot')
        m.add(lathe_mesh([(0, 0), (1.7, 0.6), (1.4, 2.4), (0, 6.0)], 14), glow('#ffd23f', 3), aim_matrix(V(0, 28.4, 6.4), V(0, 31, 5.6)), '~pilot')
        m.soft(V(0, -5.0, 17.4), (3.8, 3.8, 3.0), trim, 0.8, 0.8, line='cap')
        if lv == 3:
            for sx in (-1, 1):
                spike(m, V(sx * 8.4, -9.6, 14.8), V(sx * 0.3, -0.5, 1), 1.8, 7.0, gold(), 'hz%d' % sx)
    return m


def crystal(m, p, d, r, L, material, line):
    p, d = Vector(p), Vector(d).normalized()
    m.add(lathe_mesh([(0, 0), (r * 0.8, 0), (r, L * 0.62), (0, L)], 6), material, aim_matrix(p, p + d), line)


def frost_tower(lv):
    m = turret_base('frost_tower', lv)
    ice = mat('#8fe2ff', rough=0.08, spec=0.9, emit=0.5, emit_color='#4fc0ff', ao=0.35, ao_dist=6)
    ice2 = mat('#d5f6ff', rough=0.08, spec=0.9, emit=0.55, emit_color='#9fe6ff', ao=0.3)
    snow = mat('#ffffff', rough=0.9, ao=0.35, mottle=0.15)
    m.soft((0, 0, 14.6), (15.4, 15.4, 4.2), snow, 0.9, 0.95, line='snow')
    crystal(m, (0, 0, 13), (0.05, 0.02, 1), 8.0, 38 + lv * 3, ice, 'c0')
    k = [((-9, -4), (-0.42, 0.1, 1), 5.0, 23, ice2), ((9, -2), (0.45, 0.05, 1), 5.2, 25, ice2), ((-4, 9), (-0.18, -0.5, 1), 4.6, 17, ice), ((7, 8), (0.32, -0.42, 1), 4.0, 14, ice2)]
    if lv > 1:
        k += [((-12, 6), (-0.7, -0.35, 1), 3.8, 15, ice), ((13, 4), (0.8, -0.1, 1), 3.4, 14, ice)]
    for i, ((x, y), d, r, L, ma) in enumerate(k):
        crystal(m, P(x, y, 13), d, r, L + lv * 1.6, ma, 'c%d' % (i + 1))
    if lv == 3:
        m.add(torus_mesh(17.5, 1.4, 56, 10), gold(), T(0, 0, 30) @ R('X', 14), 'halo')
        for i in range(6):
            a = TAU * i / 6
            crystal(m, (T(0, 0, 30) @ R('X', 14)) @ Vector((17.5 * math.cos(a), 17.5 * math.sin(a), -2.4)), (0, 0, 1), 1.9, 6.2, ice2, '~hc%d' % i)
    return m


# ---- utility ---------------------------------------------------------------------------------------
def generator(lv):
    m = Model()
    st, dk, lt = steel('#8c9cb6', metal=0.2), steel('#4c5a74', metal=0.2), steel('#cfdbea')
    yl = mat('#ffc52e', rough=0.35, spec=0.5, coat=0.3, ao=0.4, wear=0.45)
    trim = gold() if lv == 3 else st
    blk(m, 0, 0, 0, 58, 56, 5.0, dk, 2.0, 'skid')
    blk(m, -4, -3, 4.6, 44, 38, 22, yl, 3.0, 'case')
    blk(m, -4, -3, 26.0, 34, 28, 2.6, dk, 1.0, 'topp')
    # fan recess in the top; the spinning blades are a sprite of their own
    m.cyl(P(-8, -4, 26), P(-8, -4, 30.4), 11.4, 11.4, trim, 1.0, 'fanring')
    m.cyl(P(-8, -4, 30.0), P(-8, -4, 30.8), 9.4, 9.4, ink_mat('#26324a'), 0.1, 'fanhole')
    for i in range(4):
        blk(m, -16 + i * 6.4, 16.8, 9.0, 3.4, 1.6, 12.4, ink_mat('#6b4a10'), 0.6, '~vent%d' % i)
    m.prism([(-1.0, 0), (3.4, 0), (0.8, -5.4), (4.2, -5.4), (-2.8, -14.4), (-0.6, -7.4), (-3.8, -7.4)], 1.0, ink_mat('#2b3142'), T(P(12.6, 16.6, 23.6)) @ R('X', 90) @ S(0.95, 0.95, 1), 0.1, '~bolt')
    # battery and pipes
    for i in range(lv):
        y = 14 - i * 13
        blk(m, 23.6, y, 4.6, 9.6, 10.6, 15, mat('#3f4a63', rough=0.4, ao=0.4), 1.2, 'bat%d' % i)
        blk(m, 23.6, y, 19.0, 7.4, 8.4, 2.2, glow('#7bff5a', 1.5), 0.7, '~btop%d' % i)
        blk(m, 23.6, y + 5.4, 8.0, 5.4, 0.8, 7.4, glow('#7bff5a', 1.2), 0.3, '~bs%d' % i)
    m.tube([P(8, -14, 24), P(10, -16, 34), P(16, -18, 40)], [3.0, 3.0, 3.4], lt, 'pipe')
    m.cyl(P(16, -18, 39), P(17.4, -18.6, 43), 4.0, 4.4, dk, 0.5, 'cap')
    if lv > 1:
        m.tube([P(-22, 13, 8), P(-28, 15, 10), P(-27, 8, 18), P(-24, 0, 22)], [1.5] * 4, mat('#ef4438', ao=0.3), 'cable')
    return m


def fan_blades():
    m = Model()
    bl = steel('#dfe8f4')
    for i in range(5):
        a = 360 * i / 5
        m.prism([(-1.0, 0.6), (1.0, 0.6), (3.4, 8.4), (-0.4, 9.0)], 0.9, bl, R('Z', a) @ R('Y', 20), 0.3, 'bl%d' % i)
    m.cyl((0, 0, 0), (0, 0, 2.2), 2.5, 2.1, mat('#ef4438', rough=0.35, ao=0.2), 0.5, 'hub')
    return m


def storage(lv):
    m = Model()
    w1, w2 = wood('#c98d4f', 'x'), wood('#9a6435', 'x')
    band = [steel('#8b9ab0'), steel('#b9c7da'), gold()][lv - 1]
    blk(m, 0, 2, 0, 56, 50, 4, wood('#8d5a31', 'x'), 1.4, 'pallet')
    # a big chest
    blk(m, 0, -1, 3.6, 50, 38, 20, w1, 2.2, 'box')
    for i in range(3):
        blk(m, 0, 18.4, 5.6 + i * 6.0, 47, 1.0, 5.4, w1 if i % 2 else wood('#d79a5a', 'x'), 0.6, '~pl%d' % i)
    m.cyl(P(-24.4, -1, 21.6), P(24.4, -1, 21.6), 23.4, 23.4, w2, 1.6, 'lid')
    m.stack[-1] = m.stack[-1]
    for x in (-18, 18):
        m.cyl(P(x - 2.6, -1, 21.6), P(x + 2.6, -1, 21.6), 24.4, 24.4, band, 0.8, 'lb%d' % x)
        blk(m, x, 18.6, 3.6, 5.4, 2.0, 19, band, 0.8, 'fb%d' % x)
        rivets(m, [P(x, 19.8, u) for u in (7, 18)], steel('#eef4fb'), 1.0)
    blk(m, 0, 20.6, 15.6, 10.4, 3.0, 11.0, gold(), 1.3, 'lock')
    m.box(P(0, 22.4, 21.0), (2.4, 1.0, 4.4), ink_mat(), 0.4, None, '~key')
    if lv > 1:
        m.cyl(P(-25.5, 21, 0), P(-25.5, 21, 14), 6.2, 6.2, wood('#b87d47'), 1.2, 'barrel')
        for u in (3.0, 10.6):
            m.add(torus_mesh(6.4, 0.7, 34, 8), band, T(P(-25.5, 21, u)), 'bh%d' % u)
    if lv == 3:
        blk(m, 25.4, 21.4, 0, 12.4, 11.4, 11.4, wood('#d79a5a', 'x'), 1.2, 'crate')
        for a in (-1, 1):
            m.limb(P(25.4 + a * 5.0, 27.4, 1.4), P(25.4 - a * 5.0, 27.4, 10.0), 0.9, 0.9, w2, '~cx')
    return m


def crafting_station(lv):
    m = Model()
    top, leg = wood('#d39a58', 'x'), wood('#9a6435')
    st, lt = steel('#7d8ea9', metal=0.2), steel('#d5e0ee')
    trim = [wood('#8d5a31', 'x'), steel('#9fb0c8'), gold()][lv - 1]
    blk(m, 0, 0, 0, 58, 54, 3.0, stone('#8f99aa'), 1.6, 'floor')
    for x in (-22, 22):
        for y in (-8, 15):
            blk(m, x, y, 2.6, 6.0, 5.4, 14, leg, 1.1, 'lg%d%d' % (x, y))
    for i in range(3):
        blk(m, 0, -5.4 + i * 9.4, 16.0, 54, 9.2, 4.4, top if i % 2 else wood('#c78c4c', 'x'), 1.0, 'tp%d' % i)
    blk(m, 0, 18.6, 15.0, 55, 2.0, 4.4, trim, 0.7, 'edge')
    # tool board
    blk(m, 0, -20, 2.6, 54, 4.0, 40, wood('#b87d47', 'x'), 1.4, 'board')
    blk(m, 0, -20, 41.6, 57, 5.6, 3.2, trim, 0.9, 'btop')
    fy = -17.2
    m.limb(P(-18, fy, 25), P(-18, fy, 36), 1.1, 1.1, wood('#e8b878'), 'hm')
    m.box(P(-18, fy + 0.4, 37), (9.4, 3.4, 4.0), lt, 0.7, None, 'hmh')
    m.prism([(-7, 0), (7, 2.4), (7, 5.8), (-7, 4.6)], 0.9, lt, T(P(0, fy + 0.6, 29)) @ R('X', 90), 0.2, 'saw')
    m.box(P(9, fy + 0.4, 32), (5.0, 2.4, 6.4), mat('#ef4438', rough=0.4, ao=0.3), 1.0, None, 'sawh')
    m.add(torus_mesh(3.2, 1.0, 26, 8), steel('#ffb03a', metal=0.2), T(P(20, fy + 0.4, 35.4)) @ R('X', 90), 'wr')
    m.limb(P(20, fy + 0.4, 25), P(20, fy + 0.4, 32.4), 1.2, 1.2, steel('#ffb03a', metal=0.2), 'wr')
    # anvil, vice and a blueprint
    m.prism([(-9, 0), (9, 0), (13.5, 4.6), (9, 5.6), (-9, 5.6), (-10, 3.0)], 8.0, st, T(P(-13, 7.6, 24.4)) @ R('X', 90), 0.9, 'anvil')
    blk(m, -13, 4.6, 20.2, 9.0, 6.4, 4.6, st, 1.0, 'anvilb')
    m.box(P(10, 5, 20.8), (17, 15, 0.7), mat('#4f9bff', rough=0.7, ao=0.2), 0.2, R('Z', -8), 'plan')
    for i in range(3):
        m.box(P(10 + (i - 1) * 1.0, 1.4 + i * 3.2, 21.3), (12 - i * 2.4, 0.7, 0.3), mat('#eaf4ff', ao=0), 0.05, R('Z', -8), '~pl')
    if lv > 1:
        m.cyl(P(23, 0, 20.4), P(23, 0, 26), 3.4, 3.4, mat('#ef4438', rough=0.4, ao=0.3), 0.7, 'pot')
        for a in (-1, 0, 1):
            m.limb(P(23 + a * 1.2, 0, 25), P(23 + a * 3.0, -1, 33), 0.8, 0.8, mat(['#ffd23f', '#7be8ff', '#b67cff'][a + 1], ao=0.1), '~pn%d' % a)
    if lv == 3:
        m.ball(P(-13, 5.6, 32.4), (3.0, 3.0, 1.4), glow('#ff8a1f', 2.0), '~ingot', n=3)
    return m


def repair_station(lv):
    m = Model()
    st, dk = steel('#9fb0c8', metal=0.2), steel('#54637d', metal=0.2)
    gr = mat('#4fc98a', rough=0.35, spec=0.5, coat=0.3, ao=0.4, wear=0.45)
    trim = [st, steel('#d5e0ee'), gold()][lv - 1]
    wh = mat('#ffffff', rough=0.4, ao=0.25)
    m.add(lathe_mesh([(0, 0), (28, 0), (29, 1.6), (28, 5.0), (25, 6.6), (0, 6.6)], 8, 0), dk, R('Z', 22.5) @ S(1.04, 1.22, 1), 'pad')
    m.add(torus_mesh(23.0, 1.5, 8, 8), gr, T(0, 0, 6.6) @ R('Z', 22.5) @ S(1.04, 1.22, 1), 'line')
    # a tower with a green cross
    m.cyl((0, 0, 5), (0, 0, 27), 12.0, 10.0, st, 1.6, 'tower')
    m.add(torus_mesh(11.4, 1.4, 44, 10), trim, T(0, 0, 11), 'tr1')
    m.soft((0, 0, 30), (12.6, 12.6, 7.4), gr, 0.85, 0.95, line='dome')
    m.add(torus_mesh(11.8, 1.4, 44, 10), trim, T(0, 0, 26.4), 'tr2')
    m.box(P(0, 1.0, 37.6), (13.4, 4.4, 2.2), wh, 0.7, R('X', 24), 'cross')
    m.box(P(0, 1.0, 37.6), (4.4, 13.4, 2.2), wh, 0.7, R('X', 24), 'cross')
    # robot arms
    for s in ((1,) if lv == 1 else (-1, 1)):
        a, b, c = P(s * 11, 6, 20), P(s * 24, 8, 31), P(s * 23.5, 18, 15)
        m.limb(a, b, 2.8, 2.4, trim, 'ra%d' % s)
        m.limb(b, c, 2.4, 1.8, st, 'rb%d' % s)
        m.ball(b, 3.6, gr, 'rj%d' % s, n=3)
        for q in (-1, 1):
            m.tube([c, c + Vector((q * 3.2, 0, -2.6)), c + Vector((q * 1.6, 0, -6.6))], [1.3, 1.3, 0.7], dk, 'rc%d%d' % (s, q))
        m.ball(c + Vector((0, 0, -6.4)), 1.5, glow('#8dffb8', 2.6), '~rs%d' % s, n=3)
    blk(m, -19, 18, 5.6, 14, 8.0, 7.0, mat('#ef4438', rough=0.35, spec=0.5, ao=0.35, wear=0.4), 1.2, 'tbox')
    m.tube([P(-23, 18, 12.6), P(-19, 18, 16.4), P(-15, 18, 12.6)], [0.9] * 3, st, 'tboxh')
    return m


def core():
    """The base core without its crystal (that one floats, so it is a sprite of its own)."""
    m = Model()
    st, st2, gd = stone('#97a4bb'), stone('#b7c2d4'), gold()
    blk(m, 0, 0, 0, 62, 62, 5.0, st, 3.0, 's1')
    m.add(lathe_mesh([(0, 0), (28, 0), (28, 4.6), (26, 6.0), (0, 6.0)], 8), st2, T(0, 0, 4.6) @ R('Z', 22.5) @ S(1, 1.15, 1), 's2')
    m.add(torus_mesh(20.5, 1.5, 52, 10), glow('#4fb8ff', 2.4), T(0, 0, 10.8) @ S(1, 1.12, 1), '~rune')
    m.add(lathe_mesh([(0, 0), (14, 0), (13, 3.0), (10, 5.0), (9.4, 8.4), (11, 10), (0, 10)], 44, 1), st, T(0, 0, 10), 'ped')
    m.add(torus_mesh(11.0, 1.3, 44, 10), gd, T(0, 0, 19.6), 'pring')
    m.ball((0, 0, 19.8), (8.4, 8.4, 1.6), glow('#8fd8ff', 2.6), '~pglow')
    for sx in (-1, 1):
        for sy in (-1, 1):
            x, y = sx * 24.5, sy * 23.5
            blk(m, x, y, 4.0, 10.5, 9.4, 14, st2, 1.8, 'py%d%d' % (sx, sy), tx=0.84, ty=0.84)
            blk(m, x, y, 17.4, 10.6, 9.4, 2.4, gd, 0.8, 'pc%d%d' % (sx, sy))
            m.add(lathe_mesh([(0, 0), (3.6, 3.4), (0, 10.5)], 4), glow('#6fd0ff', 1.6), T(P(x, y, 20.0)) @ R('Z', 45), '~pcr%d%d' % (sx, sy))
            m.tube([P(x * 0.86, y * 0.86, 17), P(x * 0.62, y * 0.62, 24), P(x * 0.44, y * 0.44, 22)], [1.7, 1.4, 0.4], gd, 'claw%d%d' % (sx, sy))
    return m


def core_crystal():
    m = Model()
    m.push(S(1.32))
    c = mat('#5fbcff', rough=0.06, spec=0.95, emit=0.75, emit_color='#3ea6ff', ao=0.2)
    c2 = mat('#b9e8ff', rough=0.06, spec=0.95, emit=0.8, emit_color='#8fd8ff', ao=0.2)
    m.add(lathe_mesh([(0, 0), (9.4, 15.0), (0, 38.0)], 6), c, R('Z', 14), 'cr')
    for i in range(3):
        a = TAU * i / 3 + 0.6
        m.add(lathe_mesh([(0, 0), (2.9, 4.6), (0, 11.6)], 5), c2, T(14.5 * math.cos(a), 14.5 * math.sin(a), 10 + 3 * i) @ R('Y', 12 * math.cos(a)), 'sh%d' % i)
    m.pop()
    return m


SIMPLE = {'spike_trap': spike_trap, 'electric_trap': electric_trap, 'landmine': landmine, 'frost_tower': frost_tower, 'generator': generator, 'storage': storage, 'crafting_station': crafting_station, 'repair_station': repair_station}
TURRETS = ['basic_turret', 'machine_gun_turret', 'sniper_turret', 'flame_turret']
