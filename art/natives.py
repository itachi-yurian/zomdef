"""The special zombies of the other maps: Frostbiter (snow), Burrower (desert), Hazmat (city), Drowned (swamp) and Cinder (Burning Lands). See zombies.py."""
from bodies import *


def crystal(m, p, d, r, L, line='ice', c='#a8e6ff'):
    """A six-sided spike of ice from `p` along `d`."""
    ic = mat(c, rough=0.07, spec=0.95, coat=0.6, emit=0.3, emit_color='#3fb4f5', ao=0.35, ao_dist=4)
    p, d = Vector(p), Vector(d).normalized()
    m.add(lathe_mesh([(0, 0), (0.8, 0), (1, 0.6), (0, 1)], 6), ic, aim_matrix(p, p + d) @ S(r, r, L), line)


def fur_ring(m, M, R0, r, c, n=15, line='fur', squash=(1, 1)):
    """A rolled rim of fur in the plane of M (its axis is local z)."""
    fu = cloth(c, mottle=0.5, mottle_scale=0.5)
    m.add(torus_mesh(R0, r * 0.86, 40, 10), fu, M @ S(squash[0], squash[1], 1), line)
    for i in range(n):
        a = TAU * i / n
        m.ball(M @ Vector((R0 * squash[0] * math.cos(a), R0 * squash[1] * math.sin(a), 0)), r * (1.08 + 0.12 * math.sin(i * 2.3)), fu, line, n=3)


# ---- snow: Frostbiter ------------------------------------------------------------------------------
def freezer(look, anim, t):
    m = Model()
    sk = skin_mat('#8fd0ec' if look == 0 else '#a5dcd8')
    co = cloth('#3a74c9') if look == 0 else cloth('#d9413c', stripes=('#fff1e6', 0.34, 0.36, 'z'))
    pa = cloth('#33415f' if look == 0 else '#3f4f7a')
    r = Rig(m, anim, t, hip=10.2, hipw=3.6, footw=4.5, stride=4.8, lift=2.9, bob=1.1, sway=1.7, twist=7, lean=13, atk_lean=-14)
    r.legs(pa, mat('#5b4238', rough=0.6), r=(3.2, 2.8), l=(5.2, 5.2), shoe_size=(3.1, 4.7, 2.3))
    r.torso()
    m.soft((0, 0, 17.4), (8.6, 6.7, 8.0), co, 0.72, 0.78, taper=0.08, line='body')
    m.add(skirt_mesh(8.0, 9.3, 5.0, 9, 1.2 if look == 0 else 2.2, 61 + look, 90, 0.9), co, T(0, 0, 13.4) @ S(1, 0.8, 1), 'body')
    if look == 0:
        fur_ring(m, T(0, 0, 9.0), 8.9, 1.5, '#fff4e4', 18, 'hem', (1, 0.8))
        m.box(V(0, 7.0, 16.4), (1.5, 1.4, 13), cloth('#fff4e4'), 0.5, R('X', 6), 'zip')
        for u in (12.6, 16.4, 20.2):
            m.limb(V(-1.9, 7.7, u), V(1.9, 7.7, u + 0.5), 0.75, 0.75, wood_('#c98a4a'), '~tg')
        for sx in (-1, 1):
            m.box(V(sx * 4.9, 6.0, 12.4), (4.0, 1.5, 3.6), cloth('#2f5fa8'), 0.7, R('Z', -sx * 24), 'pk%d' % sx)
    else:
        sc = cloth('#ffd24a')  # scarf
        m.add(torus_mesh(5.6, 1.9, 36, 12), sc, T(V(0, 1.6, 23.6)) @ R('X', 10) @ S(1, 0.86, 1), 'scf')
        m.box(V(-3.6, 7.0, 17.6), (3.6, 1.5, 9.4), sc, 0.6, R('Y', 8), 'scf')
        for k in range(3):
            m.box(V(-3.0 + k * -0.9, 7.2, 12.4), (0.7, 0.9, 2.2), sc, 0.2, R('Y', 8), '~fr')
        m.push(T(V(1.6, -6.2, 19.0)) @ R('Y', -28))  # half a ski
        m.box((0, 0, 1.0), (3.2, 1.0, 24), mat('#ff8a2e', rough=0.35, spec=0.5, ao=0.3), 0.4, None, 'ski')
        m.box((0, -0.6, 5.0), (3.3, 0.6, 3.0), mat('#fff6ea', ao=0.1), 0.2, None, '~sks')
        m.box((0, 0.5, 14.4), (3.2, 0.9, 5.0), mat('#ff8a2e', rough=0.35, spec=0.5, ao=0.3), 0.4, R('X', 26), 'ski')
        m.pop()
    # ice growing out of the back
    for i, (x, f, u, dx, df, rr, L) in enumerate(((-3.6, -4.6, 21.0, -0.5, -0.7, 2.3, 11), (2.6, -5.0, 20.0, 0.25, -0.9, 2.7, 13), (-0.6, -5.4, 15.6, -0.15, -1.2, 2.1, 9), (6.8, -1.4, 22.8, 0.9, -0.3, 2.0, 8.5))):
        crystal(m, V(x, f, u), V(dx, df, 0.8), rr, L, 'ice%d' % i)
    # left hand claws, the right one is a club of ice
    for side in (-1, 1):
        ph = r.s * side
        if side < 0:
            tgt = V(-9.6, 9.4 + 2.6 * ph, 17.6 + 1.6 * r.c)
            if anim == 'attack':
                tgt = V(-11 - 1.5 * r.atk, 6 - 3 * r.atk, 18 + 3 * r.atk)
        else:
            tgt = V(10.4, 5.4 + 3.4 * ph, 11.6 + 1.0 * r.c)
            if anim == 'attack':
                tgt = V(8.2 + 1.8 * r.atk, 8.6 - 7.0 * r.atk, 20.5 + 11.5 * r.atk)
        if r.dead:
            tgt = dead_reach(side, 12.5)
        el, wr = arm(m, V(side * 8.4, 0.2, 22.0), tgt, V(side * 0.9, -0.5, -0.5), co, sk, r=(2.7, 2.2), l1=6.7, l2=6.8, cuff=1.55 if look == 0 else 1.3, side=side, hsize=1.08, spread=0.42,
                     torn=look == 1, claws=mat('#d8f4ff', rough=0.1, spec=0.9, emit=0.2, emit_color='#7fd0ff') if side < 0 else None, claw_len=2.4, grip='hand' if side < 0 else None)
        if look == 0:
            fur_ring(m, aim_matrix(el + (wr - el) * 0.5, wr), 2.6, 0.95, '#fff4e4', 9, 'cf%d' % side)
        if side > 0:
            d = (wr - el).normalized()
            u = d.cross(Vector((0, 0, 1))).normalized() if abs(d.z) < 0.95 else Vector((1, 0, 0))
            v = d.cross(u)
            crystal(m, wr - d * 2.4, d, 4.0, 14.5, 'club')
            for i, (a, k, L) in enumerate(((0.4, 0.75, 9.5), (2.0, 0.85, 8.0), (3.7, 0.7, 10.0), (5.2, 0.9, 7.6))):
                crystal(m, wr - d * 1.2, d + (u * math.cos(a) + v * math.sin(a)) * k, 2.2, L, 'cl%d' % i)
    r.head(V(0, 3.0, 25.4), up=22, tilt=5, turn=6, nod=4, atk=14)
    zombie_head(m, sk, 'fz', 8.2, 7.8, 7.8, ears=False, brow=1.2)
    for sx in (-1, 1):
        eye(m, V(sx * 3.4, 6.9, 1.4), 2.5, white='#e6ffff', pupil='#1689e0', socket='#2a5f8f', look=(-0.12 * sx, 0.1))
    maw(m, 7.1, -3.6, 3.9, 2.0, 1.6, (4, 2), 'fmaw', col='#1f3f68')
    be = mat('#d8f3ff', rough=0.1, spec=0.9, emit=0.22, emit_color='#7fd0ff', ao=0.25)
    for x, L in ((-4.4, 4.0), (-2.4, 6.4), (0, 8.0), (2.4, 5.8), (4.4, 4.4)):  # frozen beard
        m.add(lathe_mesh([(0, 0), (1, 0), (0.62, 0.45), (0, 1)], 10), be, aim_matrix(V(x, 6.6, -5.4), V(x * 1.05, 7.4, -6.4)) @ S(1.35, 1.35, L), '~brd')
    if look == 0:
        m.soft(V(0, -2.0, 2.6), (10.4, 8.4, 9.6), co, 0.86, 0.94, line='hood')
        fur_ring(m, T(V(0, 3.4, 1.8)) @ R('X', 100), 9.0, 2.0, '#fff4e4', 17, 'fur')
    else:
        cp = cloth('#2f6fc0')
        m.soft(V(0, -0.8, 4.6), (9.0, 8.6, 6.4), cp, 0.86, 0.95, flat=0.8, line='cap')
        m.add(torus_mesh(8.7, 1.9, 44, 12), cloth('#fff3e4'), T(V(0, -0.6, 3.6)) @ R('X', 7) @ S(1, 0.95, 1), 'rim')
        m.ball(V(0, -1.2, 12.0), 3.0, cloth('#fff3e4', mottle=0.6), 'pom', n=4)
        m.box(V(0, 7.6, 6.4), (11.6, 2.4, 4.6), mat('#2b3142', rough=0.4), 1.4, R('X', 16), 'gog')
        m.box(V(0, 8.7, 6.4), (9.6, 1.4, 3.2), mat('#ff9a3a', rough=0.08, spec=0.9, coat=0.6, emit=0.2, ao=0.1), 1.0, R('X', 16), '~gl')
    crystal(m, V(6.6, -1.0, 7.0), V(0.7, -0.2, 0.9), 1.7, 6.4, 'hic')
    r.done()
    return m


def wood_(c):
    return mat(c, rough=0.75, spec=0.2, ao=0.4)


# ---- desert: Burrower ------------------------------------------------------------------------------
def scoop(m, wr, d, side, material, line, k=1.0):
    """A digging paw: four long flat claws, spread like a fork."""
    d = d.normalized()
    u = Vector((1, 0, 0)) - d * d.x
    u = u.normalized() if u.length > 0.2 else Vector((0, 0, 1))
    n = u.cross(d).normalized()
    if n.z < 0:
        n = -n
    for i in range(4):
        a = (i - 1.5) * 0.34
        q = (d * math.cos(a) + u * math.sin(a)).normalized()
        b = wr + u * (i - 1.5) * 1.5 * k + d * 1.2
        L = (9.4 - abs(i - 1.4) * 1.1) * k
        m.tube([b, b + q * L * 0.45 + n * 0.9 * k, b + q * L * 0.8 + n * 0.3 * k, b + q * L - n * 1.6 * k], [1.35 * k, 1.3 * k, 0.9 * k, 0.12], material, '%s%d' % (line, i))


def digger(look, anim, t):
    m = Model()
    sk = skin_mat('#d8a867' if look == 0 else '#c9b48a')
    r = Rig(m, anim, t, hip=8.8, hipw=3.7, footw=4.7, stride=4.6, lift=3.0, bob=1.3, sway=2.0, twist=9, lean=30, roll=2, atk_lean=-10)
    band = cloth('#efe0be', grain=('#b99f70', 0.5, 'z', 0.55), mottle=0.4)
    if look == 0:
        ov, sh = cloth('#3f6db0'), cloth('#e8dcc4', stripes=('#c9584a', 0.36, 0.32, 'z'))
        r.legs(ov, mat('#5a4030', rough=0.6), r=(3.3, 2.8), l=(4.6, 4.6), shoe_size=(3.1, 4.8, 2.3))
    else:
        r.legs(band, band, r=(3.1, 2.7), l=(4.6, 4.6), shoe_size=(2.9, 4.5, 2.1))
    r.torso()
    if look == 0:
        m.soft((0, 0, 16.0), (9.0, 7.0, 7.8), sh, 0.74, 0.8, taper=-0.08, line='body')
        m.soft(V(0, 0.5, 11.6), (8.8, 7.0, 4.8), ov, 0.62, 0.76, line='bib')
        m.box(V(0, 6.6, 15.4), (8.4, 1.5, 6.4), ov, 0.7, R('X', 8), 'bib')
        for sx in (-1, 1):
            m.tube([V(sx * 3.7, 7.2, 18.0), V(sx * 4.6, 4.2, 22.6), V(sx * 4.4, -2.6, 23.0), V(sx * 3.0, -6.6, 17.4)], [1.05] * 4, ov, 'st%d' % sx)
            m.ball(V(sx * 3.7, 7.6, 18.0), 0.95, gold_(), '~bt', n=3)
        for i in range(3):  # dynamite on the belt
            m.cyl(V(5.0 + i * 1.9, 5.8 - i * 1.7, 9.0), V(5.0 + i * 1.9, 5.8 - i * 1.7, 14.4), 1.1, 1.1, mat('#e0453a', rough=0.5, ao=0.3), 0.3, 'dy%d' % i)
            m.tube([V(5.0 + i * 1.9, 5.8 - i * 1.7, 14.4), V(5.4 + i * 1.9, 6.2 - i * 1.7, 16.0)], [0.3, 0.2], ink_mat(), '~fu')
    else:
        m.soft((0, 0, 16.0), (8.6, 6.7, 7.8), band, 0.74, 0.8, taper=-0.06, line='body')
        for i, (u, ti, wd) in enumerate(((10.2, 6, 8.1), (12.8, -8, 8.7), (15.4, 9, 9.0), (18.2, -7, 8.8), (20.8, 8, 7.9))):  # wrappings
            m.add(torus_mesh(wd, 0.85, 44, 8), cloth(['#f6e9cb', '#e2d0a8'][i % 2]), T(0, 0, u) @ R('Y', ti) @ R('X', -ti * 0.6) @ S(1, 0.8, 1), '~wr%d' % i)
        go, tu = gold_(), mat('#2f9ea6', rough=0.3, spec=0.5, ao=0.25)
        for i, rr in enumerate((6.4, 7.8, 9.0)):  # broad collar
            m.add(torus_mesh(rr, 1.05, 44, 8), [go, tu, go][i], T(V(0, 0.8, 22.8 - i * 1.0)) @ R('X', 8) @ S(1, 0.86, 1), 'col%d' % i)
        m.tube([V(-6.4, -5.0, 14), V(-9.0, -8.4 - r.s, 11.4), V(-8.6, -11.4 - r.s * 1.6, 9.0), V(-10.4, -14 - r.s * 2, 8.4)], [1.1, 1.2, 1.1, 0.8], cloth('#f6e9cb'), 'tail')
    cl = steel('#b9c6d6') if look == 0 else mat('#f0dfb4', rough=0.35, spec=0.5, ao=0.4, wear=0.3)
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 11.0, 9.6 + 4.2 * ph, 11.6 + 2.6 * r.c * side)
        if anim == 'attack':
            k = r.atk if side > 0 else r.atk * 0.7 + 0.1
            tgt = V(side * (8.6 + 4.6 * k), 9.4 - 5.4 * k, 14.0 + 11.0 * k)
        if r.dead:
            tgt = dead_reach(side, 13, 24)
        el, wr = arm(m, V(side * 8.6, 0.8, 20.8), tgt, V(side * 1.0, -0.6, 0.2), sh if look == 0 else band, sk if look == 0 else band, r=(3.0, 2.8), l1=6.9, l2=7.0, cuff=0.9 if look == 0 else 0, side=side, grip=None)
        d = (wr - el).normalized()
        m.ball(wr + d * 1.0, (3.5, 3.5, 3.1), leather('#8a5530') if look == 0 else band, 'pw%d' % side, n=3)
        if look:
            for q in (0.25, 0.6, 0.95):
                m.add(torus_mesh(2.8, 0.55, 24, 6), cloth('#f6e9cb'), aim_matrix(el + (wr - el) * q, wr + d) @ R('X', 12), '~aw%d%d' % (side, q * 10))
        scoop(m, wr + d * 1.6, d + V(0, 0.25, -0.25), side, cl, 'cw%d' % side, 1.12)
    r.head(V(0, 6.6, 21.8), up=50, tilt=-3, turn=8, nod=5, atk=16, off=5.8)
    if look == 0:
        zombie_head(m, sk, 'dg', 7.8, 7.8, 7.0, nose=False, ears=True, jaw=1.05)
        m.soft(V(0, 8.4, -0.6), (2.6, 4.0, 2.1), sk, 0.9, 0.9, taper=0.1, line='snout')  # mole's nose
        m.ball(V(0, 12.0, -0.2), 1.7, mat('#ff7f9a', rough=0.3, spec=0.6, ao=0.2), 'nose', n=3)
        for sx in (-1, 1):
            m.cyl(V(sx * 3.3, 5.6, 2.4), V(sx * 3.5, 8.6, 2.6), 3.0, 2.9, leather('#6a4526'), 0.5, 'gg%d' % sx)
            m.ball(V(sx * 3.5, 8.5, 2.6), (2.2, 0.9, 2.2), glow('#ffe27a', 0.95) if not r.dead else ink_mat('#4a3520'), '~gl%d' % sx, n=3)
            for k in range(3):
                m.limb(V(sx * 1.7, 10.4, -1.0 - k * 0.3), V(sx * 6.2, 11.4, 0.8 - k * 1.7), 0.2, 0.12, ink_mat(), '~wh')
        fangs(m, 8.6, -3.6, 1.5, n=2, size=1.35, up=True)
        hm = mat('#ffc52a', rough=0.35, spec=0.5, coat=0.4, ao=0.4, wear=0.5)
        m.soft(V(0, -0.8, 4.4), (8.9, 8.8, 6.4), hm, 0.88, 0.95, flat=0.8, line='helm')
        m.add(torus_mesh(8.8, 1.0, 44, 8), hm, T(V(0, 0.2, 3.4)) @ R('X', 5) @ S(1.04, 1.08, 0.8), 'brim')
        m.box(V(0, -1.0, 10.4), (2.4, 13, 1.6), mat('#e0a21a', rough=0.4, ao=0.3), 0.6, None, '~rg')
        m.cyl(V(0, 7.6, 7.2), V(0, 9.4, 7.7), 2.6, 2.8, steel('#5d6b80'), 0.4, 'lmp')
        m.ball(V(0, 9.6, 7.7), (2.1, 0.9, 2.1), glow('#fff6c0', 1.6), '~lm', n=3)
    else:
        zombie_head(m, band, 'mm', 7.9, 7.7, 7.6, nose=False, ears=False)
        m.soft(V(0, 6.2, 1.6), (6.4, 2.4, 2.7), ink_mat('#2a1c2c'), 0.7, 0.8, line='~slit')
        for sx in (-1, 1):
            m.ball(V(sx * 3.0, 8.0, 1.7), (1.9, 1.1, 1.9), glow('#5ff5e2', 1.5) if not r.dead else ink_mat('#1f4a50'), '~ey%d' % sx, n=3)
        for i, (u, ti) in enumerate(((5.4, 7), (7.4, -9), (-2.6, -8), (-5.0, 7))):
            rr = math.sqrt(max(0.1, 1 - (u / 9.4) ** 2)) * 8.3
            m.add(torus_mesh(rr, 0.8, 40, 8), cloth(['#f6e9cb', '#e2d0a8'][i % 2]), T(0, 0.0, u) @ R('Y', ti) @ S(1, 0.98, 1), '~hw%d' % i)
        m.tube([V(6.0, -3.0, 5.0), V(9.0, -5.6, 5.6 + r.c), V(11.4, -7.0, 3.4 + r.c * 1.5)], [0.95, 1.0, 0.6], cloth('#f6e9cb'), 'hl')
        maw(m, 7.0, -3.4, 3.2, 1.5, 1.5, (3, 0), 'mmaw')
    r.done()
    return m


def gold_():
    return mat('#ffc93a', metal=0.35, rough=0.3, spec=0.7, ao=0.3, wear=0.4)


# ---- city: Hazmat ----------------------------------------------------------------------------------
def toxic(look, anim, t):
    m = Model()
    base = '#ffd02e' if look == 0 else '#ff8038'
    su = mat(base, rough=0.42, spec=0.45, ao=0.5, ao_dist=5, wear=0.25, mottle=0.35)
    bk = mat('#323849', rough=0.5, spec=0.4, ao=0.4, wear=0.3)
    go = mat('#9bff3a', rough=0.12, spec=0.8, emit=1.0, emit_color='#6fe01f', ao=0.25)
    r = Rig(m, anim, t, hip=10.0, hipw=3.7, footw=4.6, stride=4.7, lift=2.7, bob=1.2, sway=2.0, twist=7, lean=12, roll=2, atk_lean=-12)
    r.legs(su, bk, r=(3.5, 3.1), l=(5.1, 5.1), shoe_size=(3.2, 4.8, 2.4))
    r.torso()
    m.soft((0, 0, 17.0), (9.0, 7.2, 8.2), su, 0.76, 0.82, taper=0.02, line='body')
    m.add(torus_mesh(8.4, 1.0, 44, 8), bk, T(0, 0, 11.6) @ S(1, 0.84, 1), 'belt')
    m.box(V(0, 7.1, 16.8), (1.5, 1.3, 11), bk, 0.4, R('X', 3), 'zip')
    # the warning sign
    m.push(T(V(-4.5, 6.7, 18.4)) @ R('Z', 20) @ R('X', 90))
    m.cyl((0, 0, -0.3), (0, 0, 0.7), 3.0, 3.0, ink_mat() if look else mat('#fff3dc', ao=0.1), 0.2, 'sgn')
    for k in range(3):
        a = math.radians(90 + k * 120)
        m.prism([(0.75 * math.cos(a - 0.5), 0.75 * math.sin(a - 0.5)), (2.5 * math.cos(a - 0.5), 2.5 * math.sin(a - 0.5)), (2.6 * math.cos(a), 2.6 * math.sin(a)), (2.5 * math.cos(a + 0.5), 2.5 * math.sin(a + 0.5)), (0.75 * math.cos(a + 0.5), 0.75 * math.sin(a + 0.5))], 0.5, mat('#ffd02e', ao=0) if look else ink_mat(), T(0, 0, 0.75), 0.05, '~tre')
    m.pop()
    # tanks of something green on the back
    tanks = ((0, -7.6, 4.3, 14),) if look == 0 else ((-3.6, -7.0, 3.2, 12), (3.6, -7.0, 3.2, 12))
    for i, (x, f, rr, h) in enumerate(tanks):
        a, b = V(x, f, 10.2), V(x, f, 10.2 + h)
        m.cyl(a, b, rr, rr, go, rr * 0.4, 'tank%d' % i)
        for q in (0.04, 0.5, 0.96):
            c = a + (b - a) * q
            m.cyl(c - Vector((0, 0, 0.8)), c + Vector((0, 0, 0.8)), rr * 1.12, rr * 1.12, steel('#74849c'), 0.4, 'tb%d%d' % (i, q * 10))
        m.cyl(b, b + Vector((0, 0, 2.2)), 1.3, 1.1, steel('#dfe7f2'), 0.3, 'tv%d' % i)
        for k, (dx, du) in enumerate(((0.4, 0.3), (-0.35, 0.62), (0.1, 0.8))):
            m.ball(a + Vector((dx * rr, rr * 0.92, du * h)), rr * 0.16, mat('#e2ffb0', ao=0, emit=0.6), '~bub', n=2)
        m.tube([b + Vector((0, 0, 1.6)), V(x + (5 if x >= 0 else -5), f + 1.5, 26.4), V((x or 1) * 1.6 + (3 if x >= 0 else -3), 2.4, 25.6), V(3.2 if x >= 0 else -3.2, 7.0, 23.0)], [1.15] * 4, bk, 'hose%d' % i)
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 9.6, 10.6 + 2.4 * ph, 20.0 + 2.0 * r.c * side)
        if anim == 'attack':
            tgt = V(side * (7.4 + 3.4 * r.atk), 11.0 - 6.0 * r.atk, 19.0 + 8.0 * r.atk)
        if r.dead:
            tgt = dead_reach(side, 12)
        el, wr = arm(m, V(side * 8.8, 0.3, 21.8), tgt, V(side * 0.9, -0.4, -0.6), su, bk, r=(2.7, 2.3), l1=6.5, l2=6.6, cuff=1.7, side=side, hsize=1.12, spread=0.4, torn=False)
        m.add(torus_mesh(2.7, 0.8, 26, 8), bk, aim_matrix(el + (wr - el) * 0.72, wr), 'gt%d' % side)
    r.head(V(0, 2.8, 25.6), up=22, tilt=-5, turn=6, nod=4, atk=14)
    if look == 0:  # a hood with a big window
        m.soft(V(0, -0.6, 1.6), (9.8, 9.2, 10.0), su, 0.84, 0.92, line='hood')
        m.soft(V(0, 5.4, 1.4), (7.8, 5.0, 5.6), bk, 0.66, 0.8, line='fr')
        m.soft(V(0, 6.6, 1.5), (6.7, 4.5, 4.6), mat('#7fbf4a', rough=0.08, spec=0.95, coat=0.7, emit=0.3, emit_color='#5fa02a', ao=0.2), 0.66, 0.8, line='visor')
        for sx in (-1, 1):
            eye(m, V(sx * 2.8, 10.2, 2.2), 2.0, socket=None, look=(-0.1 * sx, 0.1), pupil='#a01830')
        m.soft(V(0, 10.6, -1.4), (3.0, 0.8, 1.0), ink_mat('#2b3f1c'), 0.6, 0.7, line='~mth')
        for x in (-1.6, 0, 1.6):
            m.box(V(x, 11.3, -1.0), (1.1, 0.5, 0.9), mat('#fff6d8', ao=0, emit=0.2), 0.15, None, '~mth')
        m.box(V(-3.6, 10.3, 4.0), (3.4, 0.5, 0.8), mat('#ffffff', ao=0, emit=0.7), 0.2, R('Y', -20), '~sh')
        m.cyl(V(0, 7.6, -5.2), V(0, 11.0, -5.8), 2.7, 2.4, bk, 0.5, 'flt')
        m.cyl(V(0, 11.0, -5.8), V(0, 11.8, -5.9), 1.7, 1.7, steel('#9fb0c0'), 0.2, '~flt')
    else:  # a gas mask
        m.soft(V(0, -0.8, 1.6), (9.4, 8.8, 9.6), su, 0.84, 0.92, line='hood')
        m.soft(V(0, 3.6, -0.6), (7.0, 5.6, 6.8), bk, 0.8, 0.86, line='mask')
        for sx in (-1, 1):
            m.cyl(V(sx * 3.3, 6.8, 1.8), V(sx * 3.7, 9.4, 2.0), 3.1, 3.0, steel('#74849c'), 0.5, 'ln%d' % sx)
            m.ball(V(sx * 3.7, 9.3, 2.0), (2.4, 0.9, 2.4), glow('#a8ff4a', 1.3) if not r.dead else ink_mat('#2f4a24'), '~lg%d' % sx, n=3)
            m.cyl(V(sx * 4.2, 7.4, -4.4), V(sx * 7.0, 10.0, -5.6), 2.6, 2.5, bk, 0.5, 'fl%d' % sx)
            m.cyl(V(sx * 7.0, 10.0, -5.6), V(sx * 7.5, 10.5, -5.8), 1.8, 1.8, mat('#d8413c', ao=0.2), 0.2, '~fc%d' % sx)
        m.soft(V(0, 8.8, -3.8), (2.3, 2.0, 2.3), bk, 0.8, 0.8, line='vl')
        for sx in (-1, 1):  # straps over the hood
            m.tube([V(sx * 6.6, 5.6, 3.0), V(sx * 7.6, 0, 8.0), V(sx * 3.4, -5.0, 10.2)], [0.8] * 3, bk, '~stp%d' % sx)
    r.done()
    return m


# ---- swamp: Drowned --------------------------------------------------------------------------------
WEED = ('#4f7d3a', '#6b9a45', '#3c6a44')


def weed(m, p, L, k=0, w=1.0, line='wd', out=(0, 0, 0)):
    """A wet string of waterweed hanging down from `p`."""
    p, o = Vector(p), Vector(out)
    s = 1 if k % 2 else -1
    m.tube([p, p + o * 0.7 + Vector((0.7 * s, 0, -0.3 * L)), p + o + Vector((-0.5 * s, 0, -0.7 * L)), p + o + Vector((0.4 * s, 0, -L))], [1.0 * w, 1.25 * w, 1.0 * w, 0.15], mat(WEED[k % 3], rough=0.3, spec=0.6, ao=0.35), '%s%d' % (line, k), 8)


def barnacles(m, p, n, k=1.0, line='~bn'):
    c = mat('#e6dcc4', rough=0.7, ao=0.35)
    for i, (dx, dz) in enumerate(((0, 0), (2.2, 0.7), (-1.9, 1.3), (0.6, 2.4), (-0.8, -2.0))[:n]):
        q = Vector(p) + Vector((dx * k, 0, dz * k))
        m.add(lathe_mesh([(0, 0), (1.25, 0), (0.75, 1.3), (0.45, 1.3), (0, 0.7)], 10), c, aim_matrix(q, q + V(dx * 0.12, 1, 0.25)) @ S(k * (1.1 - 0.12 * i)), line)


def drowned(look, anim, t):
    m = Model()
    sk = skin_mat('#7fb8a4' if look == 0 else '#8fae9a')
    co = mat('#d8b53c', rough=0.38, spec=0.5, ao=0.5, ao_dist=5, wear=0.2, mottle=0.7, mottle_scale=0.22) if look == 0 else cloth('#a9764a', mottle=0.6)
    pa = cloth('#3f5a66' if look == 0 else '#8a5f3d')
    cu = mat('#c9793f', metal=0.45, rough=0.3, spec=0.7, ao=0.45, wear=0.45, mottle=0.6, mottle_scale=0.3)
    vd = mat('#5fae92', rough=0.6, ao=0.3)  # verdigris
    r = Rig(m, anim, t, hip=10.0, hipw=3.8, footw=4.8, stride=4.4, lift=2.2, bob=1.3, sway=2.4, twist=8, lean=14, roll=3, atk_lean=-13)
    r.legs(pa, mat('#4a6a52', rough=0.4, spec=0.5, ao=0.45) if look == 0 else mat('#6a5a4e', rough=0.5, metal=0.2, ao=0.45), r=(3.6, 3.2), l=(5.1, 5.1), shoe_size=(3.4, 5.0, 2.7))
    r.torso()
    m.soft((0, 0, 16.8), (9.8, 8.0, 8.4), co, 0.78, 0.84, taper=-0.03, line='body')  # swollen with water
    if look == 0:
        m.add(skirt_mesh(9.3, 11.0, 6.4, 9, 2.4, 71, 90, 0.9), co, T(0, 0, 13.6) @ S(1, 0.84, 1), 'body')
        m.soft(V(0.6, 7.2, 14.4), (4.2, 1.8, 4.8), sk, 0.9, 0.9, line='bel')  # the belly shows
        for u in (19.6, 22.2):
            m.ball(V(0.2, 8.0, u), 0.9, mat('#3b4a52', ao=0.2), '~bt', n=2)
        m.box(V(-3.6, 7.5, 20.6), (4.6, 1.0, 4.0), co, 0.5, R('Y', -24), 'lap')
        m.push(T(V(6.4, 5.6, 12.6)) @ R('Y', 24))  # a fish hangs out of the pocket
        fi = mat('#9fc4d8', rough=0.25, spec=0.7, ao=0.3)
        m.soft((0, 0, -2.0), (1.7, 1.2, 3.6), fi, 0.9, 0.9, line='fsh')
        m.prism([(-2.2, -7.2), (2.2, -7.2), (0, -4.6)], 0.8, fi, R('X', 90), 0.1, 'fsh')
        m.pop()
    else:
        m.add(torus_mesh(8.6, 1.3, 44, 8), leather('#5a4032'), T(0, 0, 11.4) @ S(1, 0.86, 1), 'belt')
        for sx in (-1, 1):  # weights of lead
            m.box(V(sx * 4.6, 7.4, 11.4), (4.0, 2.0, 4.0), mat('#7d8794', rough=0.5, metal=0.3, ao=0.4), 0.7, R('Z', -sx * 22), 'pb%d' % sx)
        m.add(lathe_mesh([(0, 0), (9.6, 0), (9.0, 2.0), (6.6, 4.2), (0, 4.4)], 40, 3), cu, T(0, 0, 20.6) @ S(1, 0.86, 1), 'col')
        for i in range(8):
            a = TAU * i / 8 + 0.2
            m.ball((8.0 * math.cos(a), 6.9 * math.sin(a), 22.9), 0.8, vd if i % 3 == 0 else cu, '~nt', n=2)
        m.tube([V(-3, -6.6, 22), V(-7, -9.4, 18), V(-6.4, -10, 12), V(-9, -9, 7)], [1.3, 1.3, 1.3, 1.3], mat('#4a3f3a', rough=0.7, ao=0.4), 'hose')  # the air pipe is cut
    barnacles(m, V(-5.4, 6.6 if look == 0 else 7.0, 16.6), 4, 0.95)
    for i, (x, f, u, L) in enumerate(((-7.6, 3.6, 23.4, 11), (6.6, 4.6, 23.0, 8), (-2.6, -7.4, 23, 13), (4.4, -6.8, 23, 10))):
        weed(m, V(x, f, u), L, i, 1.15, 'wb', V(0.25 * x, 0.35 * f, 0))
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 9.4, 11.0 + 2.6 * ph, 20.4 + 2.2 * r.c * side)
        if anim == 'attack':
            tgt = V(side * (7.4 + 3.4 * r.atk), 11.2 - 6.4 * r.atk, 18.6 + 9.0 * r.atk)
        if r.dead:
            tgt = dead_reach(side, 12)
        el, wr = arm(m, V(side * 9.0, 0.3, 21.8), tgt, V(side * 0.9, -0.4, -0.6), co, sk, r=(2.8, 2.4), l1=6.5, l2=6.6, cuff=1.35 if look == 0 else 1.6, side=side, hsize=1.2, spread=0.46, torn=True,
                     claws=mat('#d9e6c8', rough=0.4, ao=0.2), claw_len=1.9)
        for i, q in enumerate((0.2, 0.75)):
            weed(m, el + (wr - el) * q, 6.4 - 2 * i if not r.dead else 2.5, i + (side > 0), 0.85, 'wa%d' % side)
        if look == 1:
            m.add(torus_mesh(2.7, 0.9, 26, 8), cu, aim_matrix(el + (wr - el) * 0.62, wr), 'cf%d' % side)
    r.head(V(0, 2.9, 25.4), up=22, tilt=-7 if look == 0 else 4, turn=6, nod=5, atk=14)
    if look == 0:
        zombie_head(m, sk, 'drw', 9.0, 8.4, 8.4, jaw=1.08, brow=0.8, jaw_drop=0.12)
        for sx in (-1, 1):
            eye(m, V(sx * 3.7, 7.4, 1.0), 2.7, white='#eaffd8', pupil='#2f7f6a', socket='#2f5a55', look=(-0.1 * sx, -0.05), pr=0.34)
        maw(m, 7.6, -5.0, 4.4, 2.6, 1.8, (3, 2), 'dmaw', col='#24403f', tongue=WEED[1])
        weed(m, V(-1.6, 9.2, -6.0), 7.4, 1, 0.9, 'wm')  # it still spits weed
        weed(m, V(1.2, 9.3, -6.2), 5.0, 2, 0.8, 'wm')
        m.push(R('X', -17))  # a rain hat, its brim long at the back
        m.soft(V(0, -1.6, 5.8), (9.0, 8.4, 6.0), co, 0.86, 0.95, flat=0.75, line='hat')
        m.add(lathe_mesh([(8.0, 0), (11.4, -1.9), (11.9, -1.2), (8.4, 1.4)], 44, 2), co, T(V(0, -2.3, 5.0)) @ S(1, 1.1, 1), 'hat')
        m.pop()
        weed(m, V(-7.6, 5.4, 4.6), 9.4, 0, 1.0, 'wh')
        weed(m, V(8.2, 2.4, 4.4), 8.0, 1, 1.0, 'wh')
        m.push(T(V(4.4, 1.6, 11.8)) @ R('X', 40) @ R('Y', 26))  # a starfish
        st = mat('#ff7f5a', rough=0.6, ao=0.3, mottle=0.4)
        for i in range(5):
            a = TAU * i / 5
            m.limb((0, 0, 0.4), (3.5 * math.cos(a), 3.5 * math.sin(a), 0), 1.3, 0.7, st, 'star')
        m.pop()
    else:
        m.ball(V(0, 0, 1.6), (10.0, 9.6, 9.8), cu, 'helm', n=5)
        m.add(torus_mesh(7.4, 1.3, 44, 10), cu, T(0, 0, -6.4), 'helm')
        gl = mat('#2f6a62', rough=0.06, spec=0.95, coat=0.5, ao=0.2, emit=0.12, emit_color='#5fe0b8')
        m.push(T(V(0, 7.2, 1.8)) @ R('X', 90))
        m.cyl((0, 0, 0), (0, 0, 2.4), 6.4, 6.2, cu, 0.7, 'port', 40)
        m.cyl((0, 0, 2.2), (0, 0, 2.7), 5.2, 5.2, gl, 0.3, 'pgl', 40)
        m.pop()
        for sx in (-1, 1):
            eye(m, V(sx * 2.3, 9.3, 2.0), 1.75, white='#eaffd8', pupil='#2f7f6a', socket=None, look=(-0.1 * sx, 0.0), pr=0.38)
            m.push(T(V(sx * 8.6, 2.4, 2.4)) @ R('Y', sx * 90))
            m.cyl((0, 0, 0), (0, 0, 1.8), 3.6, 3.4, cu, 0.5, 'sp%d' % sx)
            m.cyl((0, 0, 1.6), (0, 0, 2.0), 2.6, 2.6, gl, 0.2, '~sg%d' % sx)
            m.pop()
        for i, (x, u) in enumerate(((-3.4, 5.4), (0.4, 3.0), (2.8, -1.8))):  # cracks in the window
            m.limb(V(x, 10.1, u), V(x + 2.2, 10.1, u - 2.6), 0.25, 0.2, mat('#eafff6', ao=0, emit=0.4), '~crk')
        m.box(V(0, 10.4, -1.9), (0.9, 0.7, 1.8), mat('#fff6d8', ao=0, emit=0.2), 0.15, None, '~tth')
        m.box(V(-1.6, 10.4, -1.7), (0.9, 0.7, 1.4), mat('#fff6d8', ao=0, emit=0.2), 0.15, None, '~tth')
        for i, (x, f, u, rr) in enumerate(((-6.0, 4.0, 7.2, 2.0), (4.4, -4.6, 8.4, 2.6), (7.6, -2.6, 5.4, 1.8))):
            m.ball(V(x, f, u), (rr, rr, rr * 0.7), vd, '~vd%d' % i, n=3)
        for i, (x, f, u, L) in enumerate(((-7.6, 5.0, 6.4, 11), (-4.4, 7.4, 8.0, 5), (7.0, 4.4, 7.4, 8), (1, -8.8, 6, 11))):
            weed(m, V(x, f, u), L, i, 1.05, 'wh', V(0.12 * x, 0.15 * f, 0))
        m.soft(V(-2.6, 1.0, 10.6), (5.4, 4.4, 1.6), mat(WEED[0], rough=0.3, spec=0.6, ao=0.35), 0.9, 0.9, line='wt')
        barnacles(m, V(5.0, 8.0, 6.2), 3, 0.8, '~bh')
    r.done()
    return m


# ---- Burning Lands: Cinder ---------------------------------------------------------------------------
def fire(m, p, s, t, k=0, cols=('#d8372a', '#ff7f2a', '#ffd257')):
    """A tongue of fire, about 9 s high; it dances with `t`."""
    a = TAU * (t + k * 0.37)
    for i, (c, q) in enumerate(zip(cols, (1.0, 0.68, 0.38))):
        for z, (dx, w, h) in enumerate(((0.1, 1.0, 1.0), (-1.9, 0.68, 0.64), (2.0, 0.62, 0.74))[:3 if i < 2 else 1]):
            for f in (-1, 1)[:1 + (i > 0)]:  # the hot middle shows from the front and from behind
                b = Vector(p) + Vector((dx * s * (1 - 0.12 * i), f * 1.5 * i * s, 0.25 * i * s))
                H = 9.4 * s * h * q * (1 + 0.16 * math.sin(a + z * 2.1))
                sw = s * math.sin(a + z * 1.7 + i * 0.4)
                m.tube([b, b + Vector((sw * 0.3, 0, H * 0.26)), b + Vector((-sw * 0.5, 0.12 * H, H * 0.62)), b + Vector((sw * 0.9, 0.34 * H, H))], [1.9 * s * w * q, 2.6 * s * w * q, 1.3 * s * w * q, 0.08], glow(c, (0.8, 1.0, 1.3)[i]), '~fr%d%d' % (k, i) if i else 'fr%d' % k, 10)


def cinder(look, anim, t):
    m = Model()
    char = lambda scale: crack_mat('#33272e', '#ff5a1c', scale, 0.07, 1.9, seed=1.0 + look)
    sk = char(0.25)
    r = Rig(m, anim, t, hip=10.2, hipw=3.6, footw=4.4, stride=5.0, lift=2.9, bob=1.2, sway=1.6, twist=8, lean=13, atk_lean=-14)
    pa = cloth('#5a3a34' if look == 0 else '#4a3f4f', mottle=0.6)
    lies = 0.35 if r.dead else 1.0
    r.legs(pa, sk if look == 0 else mat('#2f2a33', rough=0.45, spec=0.5, ao=0.45), r=(3.2, 2.8), l=(5.2, 5.2), shoe_size=(3.0, 4.6, 2.2))
    r.torso()
    if look == 0:  # a smith: bare chest, a scorched apron
        m.soft((0, 0, 17.2), (8.8, 6.8, 8.2), char(1.9), 0.76, 0.8, taper=0.1, line='body')
        ap = leather('#8a4f32')
        m.soft(V(0, 5.6, 14.6), (6.6, 2.4, 7.6), ap, 0.6, 0.7, line='apr')
        m.add(skirt_mesh(6.6, 7.6, 5.6, 7, 2.4, 81, 90, 0.9), ap, T(V(0, 2.2, 9.6)) @ S(1, 0.72, 1), 'apr')
        for sx in (-1, 1):
            m.tube([V(sx * 5.0, 6.6, 20.0), V(sx * 5.4, 3.4, 24.4), V(sx * 4.4, -2.4, 24.8)], [0.9] * 3, ap, 'stp%d' % sx)
        m.box(V(-2.6, 8.0, 12.4), (4.6, 1.0, 4.2), leather('#6d3c26'), 0.5, None, 'pck')
        m.limb(V(-3.4, 8.4, 13.6), V(-3.6, 8.8, 17.6), 0.7, 0.7, wood_('#c98a4a'), '~pen')
    else:  # a firefighter, of all people
        co = cloth('#8a3b34', mottle=0.6)
        m.soft((0, 0, 17.2), (9.0, 7.0, 8.2), co, 0.76, 0.8, taper=0.06, line='body')
        m.add(skirt_mesh(8.4, 9.8, 5.4, 9, 2.2, 83, 90, 0.9), co, T(0, 0, 13.6) @ S(1, 0.82, 1), 'body')
        for u, q in ((13.0, 1.02), (18.6, 1.0)):
            m.add(torus_mesh(9.0 * q, 1.1, 44, 8), mat('#f2e36a', rough=0.4, emit=0.3, ao=0.25), T(0, 0, u) @ S(1, 0.8, 1), 'rf%d' % u)
        m.soft(V(3.4, 6.6, 21.0), (3.0, 1.6, 2.6), char(0.8), 0.85, 0.85, line='hol')  # a hole: the glow shows through
    for i, (x, f, u, s) in enumerate(((-6.8, -2.4, 23.4, 0.95), (6.6, -3.0, 23.2, 0.85), (0.4, -6.4, 21.0, 1.1))):  # its back burns
        fire(m, V(x, f, u), s * lies, t, i)
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 8.8, 10.8 + 2.4 * ph, 20.4 + 1.6 * r.c * side)
        if anim == 'attack':
            tgt = V(side * (7.0 + 3.6 * r.atk), 11.4 - 6.6 * r.atk, 18.8 + 9.6 * r.atk)
        if r.dead:
            tgt = dead_reach(side, 12)
        el, wr = arm(m, V(side * 8.4, 0.2, 22.0), tgt, V(side * 0.9, -0.5, -0.5), sk if look == 0 else cloth('#8a3b34', mottle=0.6), sk, r=(2.7, 2.3), l1=6.6, l2=6.7, cuff=0 if look == 0 else 1.2, side=side, hsize=1.16, spread=0.44, torn=look == 1,
                     claws=glow('#ff9a3a', 1.2), claw_len=2.6)
        if not r.dead:
            fire(m, wr + Vector((0, 0, 1.4)), 0.62, t, 3 + side)
    r.head(V(0, 3.0, 25.4), up=22, tilt=5, turn=6, nod=4, atk=14)
    zombie_head(m, sk, 'cnd', 8.4, 8.0, 8.0, ears=False, brow=1.3)
    for sx in (-1, 1):
        eye(m, V(sx * 3.4, 7.1, 1.3), 2.5, white='#fff0a0', pupil='#e8421a', socket='#2a1a20', look=(-0.12 * sx, 0.1), glow_k=1.3)
    maw(m, 7.2, -3.9, 4.0, 2.3, 1.6, (4, 3), 'cmaw', col='#ff8a2a', tooth='#fff3d0')
    if look == 0:
        for i, (x, f, u, s) in enumerate(((0, 0.6, 7.4, 1.5), (-4.6, -1.4, 6.0, 1.05), (4.8, -1.2, 6.0, 1.1), (0, -5.2, 4.6, 1.1))):
            fire(m, V(x, f, u), s * lies, t, 6 + i)
    else:
        he = mat('#6a2f2c', rough=0.4, spec=0.5, ao=0.45, wear=0.2, mottle=0.5)
        m.soft(V(0, -0.8, 5.0), (9.4, 9.0, 6.2), he, 0.86, 0.95, flat=0.75, line='hel')
        m.add(lathe_mesh([(8.0, 0), (12.6, -2.0), (13.0, -1.2), (8.6, 1.6)], 44, 2), he, T(V(0, -1.8, 4.4)) @ S(1, 1.14, 1), 'hel')
        m.box(V(0, -0.8, 11.2), (2.0, 13.6, 1.8), he, 0.7, None, 'crt')
        m.prism([(-3.2, 0), (3.2, 0), (2.8, 5.0), (0, 6.6), (-2.8, 5.0)], 1.0, mat('#f2c23a', rough=0.35, metal=0.2, ao=0.25), T(V(0, 8.2, 5.4)) @ R('X', 72), 0.3, 'bdg')
        for i, (x, f, u, s) in enumerate(((5.6, -3.8, 8.6, 1.15), (-5.4, -4.6, 8.0, 0.95), (0.4, -7.4, 6.4, 1.1))):
            fire(m, V(x, f, u), s * lies, t, 6 + i)
    r.done()
    return m


TYPES = {'freezer': (freezer, 2), 'digger': (digger, 2), 'toxic': (toxic, 2), 'drowned': (drowned, 2), 'cinder': (cinder, 2)}
