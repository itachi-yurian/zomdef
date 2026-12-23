"""
The training cap, the twelve hats of the seasons (one for every month, see shared/gameConfig/seasons.js) and the hats
of the levels from 10 on (see shared/gameConfig/cosmetics.js).
Called by people.hat_layer inside the head's frame: V(side, forward, up), the head is a ball of about 9 around 0.
"""
import math

import kit
from bodies import *
from weapons import rubber

HEART = [(0, -5.0), (-3.6, -1.6), (-5.0, 1.2), (-4.6, 3.4), (-2.9, 4.6), (-1.1, 4.0), (0, 2.6), (1.1, 4.0), (2.9, 4.6), (4.6, 3.4), (5.0, 1.2), (3.6, -1.6)]
STAR = [(math.cos(TAU * i / 10 + math.pi / 2) * (1 if i % 2 == 0 else 0.46), math.sin(TAU * i / 10 + math.pi / 2) * (1 if i % 2 == 0 else 0.46)) for i in range(10)]


def dome(m, c, r=(9.9, 9.3, 7.8), line='hat', **k):
    m.soft(V(0, -0.9, 3.2), r, c, 0.85, 0.94, flat=0.94, line=line, **k)


def ring(m, c, r, thick, u, tilt=-5, tall=1.4, line='hband', f=-0.7):
    m.add(torus_mesh(r, thick, 48, 12), c, T(V(0, f, u)) @ R('X', tilt) @ S(1, 0.96, tall), line)


def arc(m, c, thick=1.0, r=9.9, line='arc'):
    """A thin band over the head from ear to ear."""
    m.tube([V(r * math.sin(a), -0.6, 0.6 + r * 1.06 * math.cos(a)) for a in [math.radians(d) for d in range(-88, 89, 22)]], [thick] * 9, c, line)


def visor(m, c, wide=7.4, long=8.0, u=3.0, tilt=12):
    m.prism([(-wide, 0), (wide, 0), (wide * 0.92, -long * 0.6), (wide * 0.5, -long), (-wide * 0.5, -long), (-wide * 0.92, -long * 0.6)], 1.3, c, T(V(0, 6.6, u)) @ R('X', tilt), 0.55, 'brim')


def cadet(m, gold):
    g, gd = cloth('#8a9a4e', mottle=0.2), cloth('#5d6c33')
    m.add(lathe_mesh([(0, 0), (9.6, 0), (9.9, 0.8), (9.7, 6.2), (9.0, 7.6), (7.6, 8.2), (0, 8.3)], 44, 1), g, T(V(0, -0.8, 2.6)) @ R('X', -5) @ S(1, 0.96, 1), 'hat')
    ring(m, gd, 9.6, 1.0, 4.2, tall=1.7)
    visor(m, gd, 7.2, 7.4, 3.0)
    m.prism(STAR, 0.5, gold, T(V(0, 9.0, 7.4)) @ R('X', 80) @ S(3.1, 3.1, 2.4), 0.12, 'badge')


def frost_crown(m, gold):
    ice, deep = mat('#8fd6ff', rough=0.12, spec=0.8, coat=0.7, ao=0.25, emit=0.28, emit_color='#3aa4f0'), mat('#4aa8ec', rough=0.15, spec=0.8, coat=0.6, ao=0.3, emit=0.2)
    m.push(T(V(0, -0.8, 7.4)) @ R('X', 3))
    m.add(torus_mesh(7.3, 1.5, 9, 6), deep, S(1, 1, 1.25), 'crown')
    for i in range(9):
        a = TAU * i / 9 + TAU / 4 * 3
        h = (11.6, 6.4, 8.6, 5.8, 8.0, 8.0, 5.8, 8.6, 6.4)[i]
        o = Vector((math.cos(a), math.sin(a), 0))
        m.add(lathe_mesh([(0, 0), (1.5, 0), (2.0, h * 0.62), (0, h)], 6), ice, aim_matrix(o * 7.2, o * 7.2 + Vector((o.x * 0.22, o.y * 0.22, 1))), 'c%d' % i)
    m.pop()


def heart_band(m, gold):
    p, r = mat('#ff7fb0', rough=0.35, spec=0.5, coat=0.4, ao=0.3), mat('#f02c5c', rough=0.2, spec=0.7, coat=0.7, ao=0.25)
    arc(m, p, 1.15)
    for sx in (-1, 1):
        a, b = V(sx * 4.6, -0.6, 9.6), V(sx * 8.4, 0.4, 17.6)
        n = 26
        m.tube([a.lerp(b, i / n) + Vector((math.cos(i * 1.5) * 0.85, math.sin(i * 1.5) * 0.85, 0)) for i in range(n + 1)], [0.42] * (n + 1), steel('#c9d4e2'), 'spring%d' % sx, 8)
        m.prism(HEART, 2.8, r, T(V(sx * 9.4, 1.6, 21.2)) @ R('Y', sx * 14) @ R('X', 82) @ S(1.02), 1.1, 'heart%d' % sx)


def lucky_hat(m, gold):
    g, gd = cloth('#2fa84f', mottle=0.2), cloth('#1d6b34')
    m.push(T(V(0, -0.9, 4.0)) @ R('X', -6))
    m.add(lathe_mesh([(0, 0), (12.4, 0), (13.4, 0.7), (12.8, 1.6), (8.6, 1.8), (8.0, 3.2), (8.4, 12.6), (8.8, 14.0), (8.0, 15.0), (0, 14.8)], 52, 1), g, S(1, 0.95, 1), 'hat')
    m.add(torus_mesh(8.15, 1.0, 46, 10), gd, T(0, 0, 4.2) @ S(1, 0.95, 2.1), 'hatband')
    m.add(prism_mesh([(-2.9, -2.4), (2.9, -2.4), (2.9, 2.4), (-2.9, 2.4)], 1.2, 0.4), gold, T(V(0, 7.4, 4.2)) @ R('X', 90), 'buckle')
    m.add(prism_mesh([(-1.4, -1.0), (1.4, -1.0), (1.4, 1.0), (-1.4, 1.0)], 1.5, 0.2), gd, T(V(0, 7.4, 4.2)) @ R('X', 90), 'bucklein')
    m.push(T(V(5.0, 6.6, 8.6)) @ R('Z', 34) @ R('X', 76))
    leaf = mat('#8fe85a', rough=0.4, spec=0.4, ao=0.2)
    for k in range(4):
        m.prism(HEART, 1.6, leaf, R('Z', 90 * k + 45) @ T(0, 3.0, 0) @ S(0.56, 0.56, 1), 0.4, 'leaf%d' % (k % 2))
    m.pop()
    m.pop()


def bunny_ears(m, gold):
    w, p = cloth('#ffffff', mottle=0.06), cloth('#ff9dbd', mottle=0.1)
    arc(m, cloth('#ff9dbd'), 1.1)
    for sx, pts in ((-1, [V(-4.0, -0.6, 9.4), V(-5.4, -0.8, 16.0), V(-6.0, -0.8, 22.4), V(-5.6, -0.6, 26.6)]), (1, [V(4.0, -0.6, 9.4), V(5.6, -0.4, 16.4), V(8.6, 1.2, 20.6), V(13.6, 3.4, 18.8)])):
        m.push(T(0, 0, 0))
        m.tube(pts, [2.0, 3.5, 3.3, 0.9], w, 'ear%d' % sx)
        d = V(0, 1.7, 0.1) if sx < 0 else V(-0.5, 1.8, -0.2)
        m.tube([q + d for q in pts[:-1]] + [pts[-1].lerp(pts[-2], 0.3) + d], [0.8, 2.0, 1.9, 0.5], p, 'in%d' % sx)
        m.pop()


def flower_crown(m, gold):
    v = mat('#4f9a3c', rough=0.7, ao=0.4)
    m.push(T(V(0, -0.8, 5.4)) @ R('X', -5))
    m.add(torus_mesh(9.2, 1.1, 48, 10), v, S(1, 0.96, 1.1), 'vine')
    cols = ('#ff6f9f', '#ffffff', '#ffc531', '#b07cff', '#ff8a4a', '#ffffff')
    for i in range(12):
        a = TAU * i / 12 + TAU * 0.75
        big = i % 2 == 0
        o = Vector((math.cos(a), math.sin(a) * 0.96, 0))
        q = T(o * 9.6 + Vector((0, 0, 0.8 if big else -0.4))) @ aim_matrix(Vector((0, 0, 0)), Vector((o.x, o.y, 0.85)))
        r = 3.1 if big else 1.9
        c = cloth(cols[(i // 2) % 6] if big else cols[(i // 2 + 3) % 6], mottle=0.08, ao=0.3)
        for k in range(5):
            b = TAU * k / 5 + i
            m.ball(q @ Vector((math.cos(b) * r * 0.62, math.sin(b) * r * 0.62, 0.9)), (r * 0.52, r * 0.52, r * 0.42), c, 'fl%d' % i, q.to_3x3().to_4x4(), 3)
        m.ball(q @ Vector((0, 0, 1.6)), r * 0.36, mat('#ffd23f' if c != cols[2] else '#a65a1c', ao=0.1), '~fc%d' % i, n=3)
        if not big:
            for sx in (-1, 1):
                m.ball(q @ Vector((sx * 2.0, 0, 0.1)), (1.7, 0.8, 0.4), mat('#6cc04a', rough=0.6, ao=0.2), 'lf%d' % i, q.to_3x3().to_4x4(), 3)
    m.pop()


def straw_hat(m, gold):
    s = mat('#efc566', rough=0.85, spec=0.1, ao=0.5, mottle=0.35, mottle_scale=0.5, stripes=('#d29f3e', 1.15, 0.3, 'z'))
    b = mat('#efc566', rough=0.85, spec=0.1, ao=0.45, mottle=0.3, mottle_scale=0.4)
    m.push(T(V(0, -0.9, 4.0)) @ R('X', -8))
    m.add(lathe_mesh([(0, -0.6), (13.6, -1.0), (15.4, 0.0), (15.0, 0.9), (12.0, 0.7), (8.6, 0.9), (0, 0.9)], 56, 1), b, S(1, 0.95, 1), 'brim')
    for r in (10.4, 12.4, 14.2):
        m.add(torus_mesh(r, 0.3, 56, 6), mat('#c98f35', ao=0.1), T(0, 0, 0.75) @ S(1, 0.95, 1), '~st%d' % r)
    m.add(lathe_mesh([(8.7, 0.4), (8.6, 4.6), (7.8, 7.4), (5.2, 9.4), (0, 10.0)], 46, 1), s, S(1, 0.95, 1), 'top')
    m.add(torus_mesh(8.5, 0.95, 46, 10), cloth('#e5423f'), T(0, 0, 2.4) @ S(1, 0.95, 1.9), 'band')
    for sx in (-1, 1):
        m.tube([V(-7.6, 3.8, 2.4), V(-9.6, 5.2 + sx, 1.8), V(-11.6 - sx * 0.6, 6.4 + sx * 2.2, 1.6)], [1.1, 1.5, 0.7], cloth('#e5423f'), 'bow%d' % sx)
    m.pop()


def captain_hat(m, gold):
    w, n = cloth('#dfe5ee', mottle=0.25), cloth('#27406f', mottle=0.15)
    m.push(T(V(0, -0.8, 3.0)) @ R('X', -7))
    m.add(lathe_mesh([(0, 0), (9.5, 0), (9.8, 0.7), (9.6, 4.0), (0, 4.0)], 46, 1), n, S(1, 0.96, 1), 'hband')
    m.add(lathe_mesh([(9.0, 3.6), (11.6, 6.0), (12.2, 7.8), (11.0, 9.4), (6.0, 10.4), (0, 10.4)], 50, 2), w, T(0, 0.4, 0) @ S(1, 0.95, 1), 'crown')
    m.add(torus_mesh(8.6, 0.32, 50, 6), mat('#a9b6c9', ao=0), T(V(0, -0.4, 10.1)) @ S(1, 0.95, 1), '~seam')
    for k in range(8):
        a = TAU * k / 8 + 0.2
        m.tube([Vector((8.6 * math.cos(a), 0.4 + 8.2 * math.sin(a), 10.1)), Vector((11.4 * math.cos(a), 0.4 + 10.8 * math.sin(a), 8.9))], [0.24, 0.24], mat('#a9b6c9', ao=0), '~pl%d' % k, 6)
    m.pop()
    visor(m, rubber('#1d2536'), 7.2, 6.6, 2.4, 16)
    m.tube([V(-6.8, 6.6, 4.0), V(-3.6, 9.0, 3.9), V(0, 9.8, 3.9), V(3.6, 9.0, 3.9), V(6.8, 6.6, 4.0)], [0.7] * 5, gold, '~cord')
    q = T(V(0, 9.9, 7.6)) @ R('X', -12)
    m.push(q)  # an anchor
    m.tube([V(0, 0, 2.6), V(0, 0, -2.4)], [0.62, 0.62], gold, 'anchor')
    m.tube([V(-2.5, 0, -0.6), V(-1.6, 0, -2.2), V(0, 0, -2.7), V(1.6, 0, -2.2), V(2.5, 0, -0.6)], [0.5, 0.62, 0.62, 0.62, 0.5], gold, 'anchor')
    m.tube([V(-1.5, 0, 1.5), V(1.5, 0, 1.5)], [0.5, 0.5], gold, 'anchor')
    m.pop()


def snorkel(m, gold):
    y, k = mat('#ffb21f', rough=0.3, spec=0.6, coat=0.5, ao=0.3), rubber('#2b3142')
    ring(m, k, 9.7, 0.8, 5.0, -10, 1.7, 'strap')
    m.push(T(V(0, 6.6, 7.4)) @ R('X', -38))
    m.soft((0, 0, 0), (7.0, 2.3, 4.3), y, 0.55, 0.62, line='mask')
    m.soft(V(0, 1.4, 0), (5.7, 1.5, 3.1), mat('#6fd4f7', rough=0.08, spec=0.9, coat=1.0, ao=0.1, emit=0.25), 0.55, 0.6, line='glass')
    m.box(V(-2.4, 2.8, 0.9), (1.0, 0.3, 2.6), mat('#ffffff', ao=0, emit=0.4), 0.15, R('Y', 24), '~gl')
    m.pop()
    m.tube([V(9.8, 2.6, -5.0), V(10.9, 1.4, -2.0), V(11.3, -1.0, 4.0), V(11.4, -2.4, 11.0), V(11.2, -3.2, 17.0)], [1.25] * 5, mat('#ff6a3c', rough=0.35, spec=0.5, coat=0.4, ao=0.3), 'pipe')
    m.cyl(V(11.25, -2.9, 14.6), V(11.2, -3.3, 18.4), 1.7, 1.7, mat('#ffe14d', ao=0.2), 0.4, 'tip')


def grad_cap(m, gold):
    c, cd = cloth('#33416b', mottle=0.15), cloth('#26304f')
    m.add(lathe_mesh([(0, 0), (9.3, 0), (9.6, 0.8), (9.0, 6.0), (0, 7.0)], 44, 1), cd, T(V(0, -0.8, 2.8)) @ R('X', -5) @ S(1, 0.96, 1), 'skull')
    m.push(T(V(0, -0.9, 10.0)) @ R('X', -5) @ R('Z', 45))
    m.box((0, 0, 0), (19.5, 19.5, 1.7), c, 0.5, None, 'board')
    m.pop()
    m.ball(V(0, -0.9, 11.2), 1.1, gold, 'knob', n=3)
    e = V(11.6, 2.8, 9.6)
    m.tube([V(0, -0.9, 11.4), V(6.0, 1.2, 11.3), V(10.6, 2.6, 11.2), e, e + V(0.2, 0.2, -4.4)], [0.55] * 5, gold, 'cord')
    m.add(lathe_mesh([(0, 0), (1.9, 0.2), (1.3, 3.8), (0.8, 4.6), (0, 4.8)], 16), gold, T(e + V(0.2, 0.2, -8.4)), 'tassel')


def pumpkin_head(m, gold):
    o, od = mat('#f2801f', rough=0.45, spec=0.4, coat=0.25, ao=0.55, mottle=0.3, mottle_scale=0.2), mat('#c55a10', rough=0.6, ao=0.3)
    def shell():
        out = [(sphere_mesh(4), T(V(0, -0.3, 1.0)) @ S(9.8, 9.2, 9.2))]
        for i in range(9):
            a = TAU * i / 9 + TAU / 4 * 3
            out.append((sphere_mesh(4), T(V(5.0 * math.cos(a), -0.3 - 4.6 * math.sin(a), 0.8)) @ R('Z', math.degrees(a)) @ S(7.4, 4.3, 9.9)))
        return out
    m.add(fused('jack', shell, 0.55, 2), o, None, 'jack')
    m.tube([V(0, -0.4, 9.4), V(0.6, -0.8, 12.6), V(2.8, -1.2, 15.0)], [2.4, 1.5, 1.7], mat('#6b8a34', rough=0.7, ao=0.4), 'stem')
    fire = glow('#ffcf3a', 1.7)

    def cut(key, pts, x, f, u, s, yaw=0.0, up=88.0):
        """One hole in the shell: a dark rim and the light behind it."""
        M = T(V(x, f, u)) @ R('Z', yaw) @ R('X', up) @ S(s, s, 1)
        cx, cy = sum(a for a, _ in pts) / len(pts), sum(b for _, b in pts) / len(pts)
        m.prism([(cx + (a - cx) * 1.2, cy + (b - cy) * 1.26) for a, b in pts], 1.9, od, M, 0.25, '~rim' + key)
        m.prism(pts, 2.35, fire, M, 0.1, '~cut' + key)
    for sx in (-1, 1):
        cut('e%d' % sx, [(-1.05, -0.75), (1.05, -0.75), (-0.35 * sx, 1.05)], sx * 4.5, 8.1, 3.2, 2.3, sx * 24, 74)
    cut('n', [(-0.75, -0.6), (0.75, -0.6), (0, 0.75)], 0, 9.4, 0.4, 1.35)
    cut('m', [(-2.8, 1.0), (-1.75, 0.25), (-1.5, -0.45), (-0.75, -0.5), (-0.6, 0.0), (0.75, 0.0), (0.9, -0.4), (1.6, -0.3), (1.8, 0.3), (2.8, 1.0), (2.1, -0.75), (1.0, -1.5), (0.3, -1.6), (0.15, -1.0), (-0.55, -1.0), (-0.7, -1.6), (-1.2, -1.45), (-2.1, -0.75)],
        0, 8.4, -3.3, 2.1, 0, 101)


def fox_hat(m, gold):
    o, w = cloth('#f07f2e', mottle=0.15), cloth('#fff3e2', mottle=0.08)
    dome(m, o, (10.0, 9.5, 8.2), 'hood')
    ring(m, w, 9.5, 1.5, 3.0, tall=1.35)
    for sx in (-1, 1):
        m.push(T(V(sx * 5.7, -1.8, 8.4)) @ R('Y', sx * 17) @ R('X', 84))
        m.prism([(-4.2, -1.6), (4.2, -1.6), (3.6, 2.6), (0.6 * sx, 10.4), (-0.6 + 0.6 * sx, 10.2), (-3.6, 2.6)], 3.0, o, None, 1.2, 'ear%d' % sx)
        m.prism([(-2.5, -0.6), (2.5, -0.6), (2.0, 2.4), (0.5 * sx, 7.2), (-2.0, 2.4)], 0.9, cloth('#5a2c1c'), T(0, 0, 2.6), 0.35, 'in%d' % sx)
        m.pop()
        m.add(torus_mesh(1.7, 0.42, 18, 6), ink_mat(), T(V(sx * 4.0, 8.0, 6.6)) @ R('X', -36) @ R('Y', sx * -8) @ S(1, 1, 1) @ R('X', 90) @ T(0, 0, 0), '~eye%d' % sx)
        m.soft(V(sx * 4.0, 8.7, 5.9), (2.6, 1.0, 1.2), o, 0.8, 0.8, rot=R('X', -36), line='hood')
        m.soft(V(sx * 8.4, 3.4, -3.6), (1.7, 2.6, 4.6), o, 0.8, 0.8, line='flap%d' % sx)
    m.ball(V(0, 9.9, 4.6), (1.5, 1.2, 1.1), ink_mat(), '~nose', n=3)


def santa_hat(m, gold):
    r, w = cloth('#d92b34', mottle=0.18), mat('#ffffff', rough=0.95, spec=0.05, ao=0.4, bump=0.7, bump_scale=1.1)
    m.add(fused('santa', lambda: [(tube_mesh([(0, 0.8, 3.0), (0.4, 1.2, 9.0), (3.6, 1.6, 14.6), (9.4, 0.6, 15.4), (13.2, -0.6, 10.6)], [8.8, 7.4, 4.8, 2.7, 1.2], 24), Matrix.Identity(4))], 0.5, 2), r, None, 'cone')
    m.add(torus_mesh(9.3, 2.0, 48, 12), w, T(V(0, -0.7, 3.4)) @ R('X', -5) @ S(1, 0.96, 1.25), 'fur')
    m.ball(V(13.4, 0.9, 8.6), 3.0, w, 'pom')


# ---- for reaching a level -------------------------------------------------------------------------
def glass(c='#7fd8f7', emit=0.22):
    return mat(c, rough=0.08, spec=0.9, coat=1.0, ao=0.1, emit=emit)


def gleam(m, s, f, u, long=2.6, tilt=24):
    """A white streak of light on something shiny."""
    m.box(V(s, f, u), (long * 0.36, 0.3, long), mat('#ffffff', ao=0, emit=0.4), 0.14, R('Y', tilt), '~gl')


def pilot_cap(m, gold):
    l, ld = leather('#a06a3c', mottle=0.3), leather('#5f3b22')
    dome(m, l, (10.0, 9.5, 8.0), 'cap')
    for sx in (-1, 1):
        m.tube([V(sx * 3.3, 6.0, 8.4), V(sx * 3.5, 2.6, 10.6), V(sx * 3.5, -2.4, 10.9), V(sx * 3.3, -6.4, 9.4), V(sx * 2.9, -9.6, 5.2)], [0.42] * 5, ld, '~seam%d' % sx, 8)
        m.soft(V(sx * 9.1, 0.2, -2.8), (2.0, 4.3, 5.6), l, 0.8, 0.8, line='flap%d' % sx)
        m.ball(V(sx * 11.0, 0.4, -4.4), (0.7, 1.3, 1.3), gold, '~stud%d' % sx, n=3)
        m.tube([V(sx * 9.0, 1.6, -7.2), V(sx * 8.2, 3.0, -11.4)], [1.2, 0.9], ld, 'strap%d' % sx)
    ring(m, mat('#f3e6cc', rough=0.95, spec=0.05, ao=0.4, bump=0.7, bump_scale=1.1), 9.5, 1.3, 2.4, tall=1.3)
    ring(m, rubber('#33303a'), 9.8, 0.7, 6.4, -14, 1.9, 'gstrap')
    for sx in (-1, 1):  # goggles, pushed up
        m.push(T(V(sx * 4.1, 7.0, 8.6)) @ R('Z', -sx * 16) @ R('X', -44))
        m.add(torus_mesh(3.4, 1.15, 34, 12), gold, R('X', 90), 'gog%d' % sx)
        m.soft((0, 0, 0), (3.2, 1.4, 3.2), glass(), 0.95, 1.0, line='~lens%d' % sx)
        gleam(m, -0.8, 1.5, 0.7, 2.4)
        m.pop()
    m.tube([V(-1.4, 8.6, 9.0), V(1.4, 8.6, 9.0)], [0.8, 0.8], gold, 'gog1')


def gore_mesh(k, n, steps=8, rows=14):
    """Panel k of the n that make a round cap (a slice of a ball, from just below its middle to the top)."""
    def f():
        vs, fs = [], []
        for j in range(rows + 1):
            ph = math.radians(-6 + 96 * j / rows)
            for i in range(steps + 1):
                th = TAU * (k + i / steps) / n
                vs.append((math.cos(th) * math.cos(ph), math.sin(th) * math.cos(ph), math.sin(ph)))
        for j in range(rows):
            for i in range(steps):
                a = j * (steps + 1) + i
                fs.append((a, a + 1, a + steps + 2, a + steps + 1))
        return kit._pydata(vs, fs)
    return kit._cache(('gore', k, n), f)


def propeller_cap(m, gold):
    cols = [cloth(c, mottle=0.12) for c in ('#f0463f', '#ffd23f', '#3f8dff', '#48c56c')]
    m.push(T(V(0, -0.9, 2.8)) @ R('X', -4))
    for k in range(8):
        m.add(gore_mesh(k, 8), cols[k % 4], S(10.0, 9.4, 8.6), 'hat')
        a = TAU * k / 8
        m.tube([Vector((10.0 * math.cos(a) * math.cos(p), 9.4 * math.sin(a) * math.cos(p), 8.6 * math.sin(p))) for p in (0, 0.5, 1.0, 1.45)], [0.24] * 4, ink_mat('#7a3040'), '~seam%d' % k, 6)
    m.pop()
    visor(m, cols[2], 7.2, 6.6, 2.8, 10)
    m.cyl(V(0, -0.7, 10.6), V(0, -0.9, 14.6), 1.0, 0.7, steel('#c9d4e2'), 0.2, 'post')
    for k in range(2):
        m.prism([(0.6, -0.9), (4.6, -1.9), (8.8, -2.0), (10.6, -0.6), (10.2, 1.0), (7.4, 1.9), (3.4, 1.5), (0.6, 0.9)], 0.8, cols[k], T(V(0, -0.9, 14.6)) @ R('Z', 24 + 180 * k) @ R('X', 26), 0.28, 'blade%d' % k)
    m.ball(V(0, -0.9, 14.8), 1.7, cols[0], 'hub', n=3)


def traffic_cone(m, gold):
    o, w = mat('#ff7420', rough=0.5, spec=0.35, coat=0.15, ao=0.5, mottle=0.2), mat('#ffffff', rough=0.35, spec=0.5, ao=0.35, emit=0.06)
    m.push(T(V(0, -0.8, 5.4)) @ R('X', 3) @ R('Y', 7))
    m.box((0, 0, 0), (19.6, 19.0, 2.4), o, 1.1, R('Z', 7), 'plate')
    r = lambda z: 7.8 - (z - 1.4) * 0.325
    m.add(lathe_mesh([(0, 0.8), (8.8, 0.8), (7.8, 1.6), (r(18.6), 18.6), (1.6, 19.6), (0, 19.7)], 46), o, None, 'cone')
    for a, b in ((4.6, 8.4), (11.4, 14.2)):
        m.add(lathe_mesh([(r(a) - 0.4, a), (r(a) + 0.35, a + 0.2), (r(b) + 0.35, b - 0.2), (r(b) - 0.4, b)], 46), w, None, 'band%d' % a)
    m.pop()


def knight_helmet(m, gold):
    st, li, red = steel('#aebccf'), steel('#cbd7e6'), cloth('#d9303a', mottle=0.2)
    m.soft(V(0, -0.6, 1.0), (10.3, 9.9, 10.8), st, 0.9, 0.96, flat=0.24, line='helm')
    m.add(torus_mesh(10.5, 0.85, 52, 10), gold, T(V(0, -0.6, 1.0)) @ R('Y', 90) @ S(1.02, 0.95, 1.5), 'ridge')
    m.soft(V(0, 4.0, -0.4), (9.2, 7.2, 7.2), li, 0.74, 0.86, line='visor')
    m.soft(V(0, 10.1, 2.2), (6.9, 1.7, 1.35), ink_mat(), 0.6, 0.6, line='~slit')
    for sx in (-1, 1):
        m.ball(V(sx * 2.9, 11.5, 2.2), (1.0, 0.5, 0.85), glow('#ffe27a', 1.6), '~eye%d' % sx, n=3)
        m.cyl(V(sx * 9.0, 1.6, 2.0), V(sx * 11.2, 1.6, 2.0), 2.5, 2.2, gold, 0.6, 'hinge%d' % sx)
    for u in (-1.6, -3.8):
        for s in (-3.9, -1.3, 1.3, 3.9):
            m.ball(V(s, 11.2 - abs(s) * 0.16, u), (0.62, 0.5, 0.62), ink_mat(), '~hole', n=3)
    m.add(torus_mesh(9.4, 1.15, 50, 10), gold, T(V(0, 0.2, -6.9)) @ S(1, 1.04, 1.2), 'rim')
    m.add(fused('plume', lambda: [(tube_mesh([(0, 0.4, 11.0), (0, 2.4, 16.4), (0, 7.6, 19.4), (0, 13.2, 17.4), (0, 16.4, 11.6), (0, 17.0, 6.0)], [1.5, 3.0, 3.7, 3.6, 2.6, 0.7], 18), Matrix.Identity(4))]
                + [(sphere_mesh(3), T(0, y, z) @ S(2.0, 2.4, 2.4)) for y, z in ((4.0, 20.6), (9.0, 21.8), (14.0, 20.2), (17.6, 15.0))], 0.6, 2), red, T(0, 0.1, 2.0) @ S(0.94, 0.82, 0.82), 'plume')


def space_helmet(m, gold):
    w, g, o = mat('#f1f5fb', rough=0.3, spec=0.5, coat=0.5, ao=0.45), mat('#9fb0c6', rough=0.4, spec=0.5, ao=0.4), mat('#ff7a2a', rough=0.35, spec=0.5, coat=0.4, ao=0.3)
    m.ball(V(0, -0.8, 1.2), (11.5, 10.9, 11.2), w, 'shell')
    m.soft(V(0, 3.2, 1.0), (9.9, 7.8, 8.4), g, 0.8, 0.86, line='frame')
    m.soft(V(0, 4.0, 1.0), (8.7, 8.0, 7.2), mat('#ffab2e', metal=0.35, rough=0.12, spec=0.9, coat=1.0, ao=0.15, emit=0.12), 0.8, 0.86, line='visor')
    gleam(m, -4.6, 11.0, 3.4, 5.2, 26)
    gleam(m, -2.0, 11.9, 3.9, 3.2, 26)
    m.add(torus_mesh(11.3, 1.0, 60, 8), o, T(V(0, -0.8, 1.2)) @ R('Y', 90) @ S(0.99, 0.965, 1.2), '~stripe')
    for sx in (-1, 1):
        m.cyl(V(sx * 10.0, -0.8, 0.6), V(sx * 13.0, -0.8, 0.6), 3.5, 3.0, o, 0.8, 'ear%d' % sx)
        m.cyl(V(sx * 12.8, -0.8, 0.6), V(sx * 13.5, -0.8, 0.6), 1.6, 1.4, w, 0.3, '~ec%d' % sx)
    m.tube([V(12.0, -1.2, 3.0), V(12.8, -1.8, 9.0), V(12.6, -2.2, 14.4)], [0.55, 0.45, 0.4], g, 'mast', 8)
    m.ball(V(12.6, -2.2, 15.4), 1.5, mat('#ff4a4a', ao=0, emit=1.0), 'lamp', n=3)
    m.add(torus_mesh(9.0, 1.4, 50, 10), g, T(V(0, -0.4, -7.6)) @ S(1, 0.97, 1.1), 'collar')


def fire_crown(m, gold):
    out, mid = glow('#ff5a1a', 1.35), glow('#ffcf3a', 1.8)
    m.push(T(V(0, -0.8, 6.4)) @ R('X', 2))
    m.add(torus_mesh(8.5, 1.35, 50, 10), gold, S(1, 0.97, 1.6), 'crown')
    for i in range(9):
        a = TAU * i / 9 + TAU / 4 * 3
        h = (16.5, 9.0, 12.4, 8.4, 11.6, 11.6, 8.4, 12.4, 9.0)[i]
        o, q, s = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0)), 1 if i % 2 else -1
        w = 1.12 if i == 0 else 0.92
        at = lambda r, k, z: o * r + q * (s * k) + Vector((0, 0, z))
        m.tube([at(8.2, 0, 0.8), at(9.3, 1.1, h * 0.34), at(8.7, -0.7, h * 0.7), at(9.2, 1.0, h)], [2.6 * w, 3.1 * w, 1.6 * w, 0.2], out, 'fl%d' % i)
        m.tube([at(10.2, 0, 1.4), at(11.4, 0.9, h * 0.32), at(10.2, -0.5, h * 0.7)], [1.8 * w, 2.0 * w, 0.2], mid, '~in%d' % i)
        m.tube([at(6.6, 0, 1.4), at(7.4, 0.9, h * 0.32), at(7.4, -0.5, h * 0.72)], [1.8 * w, 2.0 * w, 0.2], mid, '~on%d' % i)
        m.ball(at(9.7, 0, 0.1), 0.95, mat('#ff3b4a', rough=0.15, spec=0.8, emit=0.5, ao=0), '~jw%d' % i, n=3)
    m.pop()


MORE = {'cadet': cadet, 'frost_crown': frost_crown, 'heart_band': heart_band, 'lucky_hat': lucky_hat, 'bunny_ears': bunny_ears, 'flower_crown': flower_crown, 'straw_hat': straw_hat,
        'captain_hat': captain_hat, 'snorkel': snorkel, 'grad_cap': grad_cap, 'pumpkin_head': pumpkin_head, 'fox_hat': fox_hat, 'santa_hat': santa_hat,
        'pilot_cap': pilot_cap, 'propeller_cap': propeller_cap, 'traffic_cone': traffic_cone, 'knight_helmet': knight_helmet, 'space_helmet': space_helmet, 'fire_crown': fire_crown}
FULL = {'cadet', 'lucky_hat', 'straw_hat', 'captain_hat', 'grad_cap', 'pumpkin_head', 'fox_hat', 'santa_hat',
        'pilot_cap', 'propeller_cap', 'traffic_cone', 'knight_helmet', 'space_helmet'}  # these press the hair down
