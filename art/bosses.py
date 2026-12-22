"""
The seven bosses. Modelled at survivor scale and blown up by K. anim also takes 'cast' (t = 0..1):
the big wind-up before a slam, nova or dig.
"""
from bodies import *


def raise_arms(r, side, base, up, x=None):
    """Blend from a rest target to an overhead one while casting or winding up."""
    k = r.cast if r.cast else max(0, r.atk)
    return Vector(base) + (Vector(up) - Vector(base)) * k


# ---- 0: Plaguelord ---------------------------------------------------------------------------------
def plaguelord(anim, t):
    m = Model()
    m.push(S(2.0))
    r = Rig(m, anim, t, hip=10.5, hipw=3.6, footw=4.2, stride=4.2, lift=2.4, bob=1.0, sway=1.4, twist=5, lean=10, atk_lean=8)
    robe, trim = cloth('#8a45b8', mottle=0.5), mat('#ffc83d', metal=0.25, rough=0.35, spec=0.6, ao=0.4)
    dk, sk = cloth('#3a2350'), skin_mat('#a9d977')
    r.legs(dk, leather('#4a2f28'), r=(3.0, 2.6))
    r.torso()
    m.soft((0, 0, 18.4), (9.0, 7.6, 8.0), robe, 0.8, 0.85, line='robe')
    m.add(skirt_mesh(8.0, 11.6, 12.0, 12, 2.6, 61, 120, 0.8), robe, T(0, 0, 16.0) @ R('Y', 2 * r.s) @ S(1, 0.9, 1), 'robe')
    m.add(torus_mesh(8.6, 0.95, 48, 10), trim, T(0, 0, 13.0) @ S(1, 0.88, 1), 'sash')
    m.prism([(-1.7, 0), (1.7, 0), (2.4, -11.5), (0, -13.4), (-2.4, -11.5)], 0.8, dk, T(V(0, 7.4, 22.0)) @ R('X', 97), 0.3, 'stole')
    for z in (18.6, 14.4):
        m.ball(V(0, 8.6 + (18.6 - z) * 0.1, z), 1.0, glow('#9dff4a', 1.6), '~gem%d' % z)
    # feathered mantle
    fm = mat('#2b1d3f', rough=0.55, spec=0.4, ao=0.5, mottle=0.4)
    for ring, (rad, z, L, n) in enumerate(((8.6, 22.6, 7.6, 15), (6.4, 25.0, 6.4, 12))):
        for i in range(n):
            a = TAU * (i + 0.5 * ring) / n
            p = Vector((rad * 0.78 * math.cos(a), rad * 0.66 * math.sin(a), z))
            q = p + Vector((L * 0.72 * math.cos(a), L * 0.6 * math.sin(a), -L * 0.42))
            m.tube([p, p + (q - p) * 0.55 + Vector((0, 0, 0.8)), q], [1.5, 1.75, 0.2], fm, 'f%d_%d' % (ring, i), 10)
    # flasks on the back
    for x, h, col in ((-4.2, 9.5, '#8dff3c'), (4.2, 8.2, '#b56bff'), (0, 11.0, '#ffe14a')):
        g = mat(col, rough=0.1, spec=0.8, emit=1.1, ao=0.2)
        m.cyl(V(x, -7.2, 16.4), V(x, -8.6, 16.4 + h), 2.5, 2.5, g, 1.2, 'flask%d' % x)
        m.cyl(V(x, -8.5, 16.0 + h), V(x, -8.9, 18.8 + h), 1.5, 1.7, trim, 0.4, 'cork%d' % x)
        m.add(torus_mesh(2.6, 0.45, 28, 8), trim, T(V(x, -7.7, 19.6)) @ R('X', 9), '~fr%d' % x)
    # staff arm (right side)
    base = V(11.0, 7.0, 15.6 + 0.8 * r.c)
    tgt = raise_arms(r, 1, base, V(8.5, 6.0, 31.0))
    if r.atk < 0:
        tgt = V(8.0, 12.5, 14.0)
    if r.dead:
        tgt = V(13, -1, 27)
    arm(m, V(8.6, 0, 22.0), tgt, V(1, -0.4, -0.7), robe, sk, r=(2.7, 2.1), l1=7.2, l2=7.2, cuff=1.7, side=1, hsize=1.12, torn=True, grip='fist', hdir=V(-0.1, 1, 0))
    tip = 14 * (r.atk if r.atk < 0 else 0) * -1
    m.push(T(tgt) @ R('X', 8 + tip * 3.0 - 20 * (r.cast or max(0, r.atk)) + (70 if r.dead else 0)) @ R('Y', 8))
    wood = mat('#6b4a34', rough=0.6, grain=('#4a2f20', 0.6, 'z', 0.8), ao=0.4)
    m.limb((0, 0, -15.0), (0, 0, 17.0), 0.95, 1.05, wood, 'staff')
    m.add(torus_mesh(4.4, 0.8, 40, 10), trim, T(0, 0, 21.4) @ R('X', 90), 'staffring')
    for a in range(4):
        q = Vector((math.cos(TAU * a / 4 + 0.78), 0, math.sin(TAU * a / 4 + 0.78)))
        spike(m, Vector((0, 0, 21.4)) + q * 4.6, q, 1.0, 3.2, trim, 'staffring')
    m.ball((0, 0, 21.4), 2.7, glow('#9dff4a', 2.6), '~orb')
    m.pop()
    # clawed hand
    base = V(-10.5, 8.0 + 1.4 * r.s, 17.0)
    tgt = raise_arms(r, -1, base, V(-12.0, 3.0, 34.0))
    if r.dead:
        tgt = dead_reach(-1, 14)
    arm(m, V(-8.6, 0, 22.0), tgt, V(-1, -0.4, -0.7), robe, sk, r=(2.7, 2.0), l1=7.2, l2=7.2, cuff=1.55, side=-1, hsize=1.3, spread=0.5, curl=0.3, hdir=V(0.15, 1, 0.45 if not r.dead else 0), claws=ink_mat('#2b1d3f'), claw_len=2.6)
    # beaked mask under a wide hat
    r.head(V(0, 3.0, 24.6), up=30, tilt=-5, turn=5, nod=3, off=7.0)
    hide = leather('#f0dcae', mottle=0.5)
    m.soft((0, 0, 0), (7.6, 7.4, 8.0), hide, 0.86, 0.9, line='mask')

    def beak():
        return [(tube_mesh([(0, -3.5, -0.8), (0, -9.5, -1.8), (0, -14.5, -5.4), (0, -17.2, -9.8)], [5.0, 3.7, 2.2, 0.5], 18), Matrix.Identity(4))]
    m.add(fused('beak', beak, 0.5, 3), hide, None, 'beak')
    for sx in (-1, 1):
        m.tube([V(sx * 2.4, 6.2, -3.6), V(sx * 2.4, 11.2, -4.6), V(sx * 0.9, 15.6, -8.6)], [0.35, 0.3, 0.2], ink_mat('#7a4b2a'), '~stitch')
        m.add(torus_mesh(2.55, 0.75, 30, 10), trim, T(V(sx * 4.0, 5.9, 1.6)) @ R('Z', sx * 26) @ R('X', 84), '~lens%d' % sx)
        if r.dead:
            m.ball(V(sx * 4.0, 5.7, 1.6), 2.3, mat('#4b5a3a'), '~lens%d' % sx)
        else:
            m.ball(V(sx * 4.0, 5.6, 1.6), 2.4, glow('#a6ff3d', 3.0), '~lens%d' % sx)
    hat = cloth('#4b2d6b', mottle=0.2)
    m.add(lathe_mesh([(0, 0), (10.6, -0.2), (11.6, 0.6), (10.8, 1.3), (7.4, 1.6), (6.9, 3.0), (6.2, 8.6), (5.0, 10.2), (0, 10.6)], 52, 2), hat, T(V(0, -1.6, 5.4)) @ R('X', -12), 'hat')
    m.add(torus_mesh(7.1, 0.95, 44, 10), trim, T(V(0, -2.0, 7.7)) @ R('X', -12) @ S(1, 1, 1.3), 'hatband')
    for sx in (-1, 1):
        horn(m, [V(sx * 6.0, 0, 9.5), V(sx * 11.5, 0.4, 11.6), V(sx * 13.4, 1.0, 17.0), V(sx * 11.0, 1.6, 21.6)], 2.3, bone_mat(), 'horn%d' % sx)
    r.done(3)
    return m


# ---- 1: Juggernaut ---------------------------------------------------------------------------------
def juggernaut(anim, t):
    m = Model()
    m.push(S(2.05))
    charge = anim == 'charge'
    r = Rig(m, 'walk' if charge else anim, t, hip=11.0, hipw=5.0, footw=6.4, stride=7.5 if charge else 5.2, lift=4.4 if charge else 3.0, bob=1.7, sway=1.4 if charge else 2.2, twist=8, lean=34 if charge else 14, roll=4, atk_lean=14)
    red, st, gold = steel('#d2323f', metal=0.15, wear=0.8), steel('#7f8ba0'), steel('#ffc23d', metal=0.2)
    sk, pa = skin_mat('#b7c492'), cloth('#3c3f55')
    r.legs(pa, st, r=(4.4, 3.8), l=(5.4, 5.4), shoe_size=(4.2, 5.8, 2.9), yaw=12)
    for side in (-1, 1):
        p, u = r.foot(side)
        m.soft(V(side * 5.8, -p.y * 0.55 + 3.2, 6.6 + u * 0.8), (3.8, 2.6, 3.6), red, 0.7, 0.8, line='knee%d' % side)
        spike(m, V(side * 5.8, -p.y * 0.55 + 5.4, 6.8 + u * 0.8), V(0, 1, 0.15), 1.2, 3.0, steel('#e8eef6'), 'kspk')
    r.torso()
    m.soft((0, 0, 21.5), (12.4, 9.4, 10.2), pa, 0.75, 0.8, taper=0.12, line='body')
    m.soft(V(0, 1.4, 23.0), (12.0, 9.4, 8.2), red, 0.55, 0.62, taper=0.1, line='plate')
    m.soft(V(0, 1.0, 14.2), (9.6, 8.2, 3.6), st, 0.6, 0.7, line='waist')
    m.box(V(0, 9.6, 14.2), (6.6, 1.6, 4.6), gold, 0.7, None, 'buckle')
    m.prism([(-4.8, 5.0), (0, 1.8), (4.8, 5.0), (4.8, 1.2), (0, -2.4), (-4.8, 1.2)], 1.3, gold, T(V(0, 9.8, 22.4)) @ R('X', 88), 0.4, 'chev')
    for x in (-8.2, 8.2):
        for z in (18.4, 27.4):
            m.ball(V(x, 9.2, z), 1.05, gold, '~rivet', n=3)
    # boiler and smoke stacks
    m.cyl(V(-6.8, -10.2, 23.0), V(6.8, -10.2, 23.0), 4.9, 4.9, st, 1.2, 'boiler')
    for x in (-4.0, 0, 4.0):
        m.add(torus_mesh(4.95, 0.5, 34, 8), gold, T(V(x, -10.2, 23.0)) @ R('Y', 90), '~hoop%d' % x)
    m.ball(V(0, -14.6, 22.6), 2.1, glow('#ff8a1f', 3), '~fire')
    for x in (-5.0, 5.0):
        m.cyl(V(x, -10.6, 26.0), V(x * 1.12, -12.4, 38.0), 1.9, 2.1, st, 0.4, 'pipe%d' % x)
        m.add(torus_mesh(2.2, 0.7, 26, 8), gold, T(V(x * 1.11, -12.3, 37.2)) @ R('X', 9), 'pipe%dr' % x)
        m.ball(V(x * 1.12, -12.5, 38.0), 1.5, glow('#ff8a1f', 3), '~pf%d' % x)
    for side in (-1, 1):
        m.soft(V(side * 13.0, 0, 28.6), (7.0, 7.4, 6.4), red, 0.75, 0.8, flat=0.78, rot=R('Y', side * 22), line='pad%d' % side)
        m.add(torus_mesh(6.9, 0.9, 40, 10), gold, T(V(side * 12.6, 0, 27.3)) @ R('Y', side * 22), 'padr%d' % side)
        for dy in (-4.0, 0.2, 4.4):
            spike(m, V(side * 15.8, dy, 33.2 - abs(dy) * 0.25), V(side * 0.7, dy * 0.05, 0.9), 1.6, 5.4, steel('#e8eef6'), 'spk%d' % side)
        ph = r.c * side
        if charge:
            tgt = V(side * 14.5, 6.0 - 7 * ph, 13.0)
        else:
            tgt = raise_arms(r, side, V(side * 16.0, 4.6 - 5.4 * ph, 11.0 + 2 * max(0, r.s * side)), V(side * 9.0, 8.0, 43.0))
            if r.atk < 0:
                tgt = V(side * 7.0, 15.0, 12.0)
        if r.dead:
            tgt = V(side * 19, -2, 26)
        arm(m, V(side * 12.4, 0.6, 26.4), tgt, V(side * 0.9, -0.5, -0.2), pa, sk, r=(4.4, 4.0), l1=9.2, l2=9.4, cuff=0, side=side, grip=None)
        el, wr = ik2(V(side * 12.4, 0.6, 26.4), tgt, 9.2, 9.4, V(side * 0.9, -0.5, -0.2))
        d = (wr - el).normalized()
        m.cyl(el + d * 2.0, wr + d * 1.0, 4.6, 5.6, red, 1.0, 'gaunt%d' % side)
        m.add(torus_mesh(5.5, 0.8, 34, 8), gold, aim_matrix(wr + d * 0.2, wr + d * 3), 'gr%d' % side)
        fist(m, wr + d * 0.6, d, st, 2.3, side)
    r.head(V(0, 8.0, 27.6), up=2 if charge else 18, tilt=0, turn=4, nod=3, off=5.4)
    zombie_head(m, sk, 'jug', 6.6, 6.6, 6.4, jaw=1.4, brow=0, ears=False)
    m.soft(V(0, -0.8, 2.2), (7.9, 7.6, 7.2), red, 0.75, 0.85, flat=0.8, line='helm')
    m.box(V(0, 7.3, -0.4), (2.1, 2.2, 8.2), red, 0.7, R('X', 6), 'helmn')
    m.box(V(0, 0.4, 9.1), (2.4, 13.0, 2.0), gold, 0.7, None, 'crest')
    for sx in (-1, 1):
        if not r.dead:
            m.soft(V(sx * 3.3, 6.5, 0.2), (2.1, 1.0, 1.2), glow('#ffd23f', 3.2), 0.9, 0.9, rot=R('Y', sx * 16), line='~jeye%d' % sx)
        horn(m, [V(sx * 6.6, 0.4, 3.4), V(sx * 13.0, 1.0, 3.8), V(sx * 17.0, 4.6, 6.4), V(sx * 17.6, 9.8, 10.2)], 3.0, bone_mat(), 'horn%d' % sx)
        m.add(torus_mesh(3.0, 0.8, 26, 8), gold, T(V(sx * 8.0, 0.5, 3.5)) @ R('Y', 90), 'hornr%d' % sx)
    maw(m, 6.6, -4.8, 4.0, 1.7, 1.5, (4, 3), 'jmaw')
    r.done(3)
    return m


# ---- 2: Spitter Queen ------------------------------------------------------------------------------
def spitter_queen(anim, t):
    m = Model()
    m.push(S(1.95))
    r = Rig(m, anim, t, hip=12.0, bob=0.9, sway=0.6, twist=4, lean=6, roll=2, atk_lean=-14)
    sk = skin_mat('#59c26b', mottle=0.6)
    dk = skin_mat('#2f7f58', mottle=0.5)
    bl = skin_mat('#d8ef8a', mottle=0.4)
    acid = mat('#b6ff3f', rough=0.1, spec=0.85, emit=1.2, emit_color='#8bea22', ao=0.25)
    gold = mat('#ffd13d', metal=0.25, rough=0.3, spec=0.6, ao=0.3)
    z0 = 11.4 + r.bob - (6 if r.dead else 0)
    # six jointed legs, tripod gait
    for side in (-1, 1):
        for k in range(3):
            ph = t + (0.5 if (k + (side > 0)) % 2 else 0)
            f, u = gait(ph, 3.4 * r.walk, 3.0 * r.walk, 1)
            base = V(side * 4.6, 3.6 - k * 4.4, z0 - 0.6)
            foot = V(side * (15.0 - abs(k - 1) * 0.6), 8.6 - k * 8.6 + f, u)
            if r.dead:
                foot = V(side * (13 + k), 7 - k * 8, 13 + k)
            knee, end = ik2(base, foot, 8.6, 13.0, V(side * 0.6, 0, 1))
            m.limb(base, knee, 2.0, 1.7, sk, 'lg%d%d' % (side, k))
            m.limb(knee, end, 1.7, 0.45, dk, 'lg%d%db' % (side, k))
            spike(m, knee, (knee - base) + Vector((0, 0, 6)), 1.2, 3.2, bone_mat(), '~kn')
    # abdomen
    sw = 1 + 0.04 * r.s + 0.1 * (r.cast or max(0, r.atk))
    m.push(T(V(0, -12.4, z0 + 4.2)) @ R('X', 14) @ S(sw))
    m.soft((0, 0, 0), (9.6, 12.2, 9.0), sk, 0.95, 0.95, line='abd')
    for i in range(4):
        y = 7.2 - i * 4.6
        q = math.sqrt(max(0.05, 1 - (y / 12.2) ** 2))
        m.add(torus_mesh(9.65 * q, 0.7, 44, 8), dk, T(V(0, y, 0)) @ R('X', 90) @ S(1, 0.94, 1), 'abr%d' % i)
    for i, (x, f, u, q) in enumerate(((-4.4, 1.6, 7.0, 3.1), (4.0, 2.4, 7.2, 2.7), (0.2, -4.6, 7.8, 3.6), (-7.4, -4.0, 4.0, 2.6), (7.4, -3.6, 4.2, 2.8), (0, 6.0, 7.6, 2.0), (-3.6, -9.2, 4.4, 2.3), (4.0, -9.0, 4.6, 2.5))):
        n = Vector((x, -f, u)).normalized()
        p = V(x, f, u)
        m.ball(p, q, acid, 'asac%d' % i)
        m.add(torus_mesh(q * 0.98, 0.5, 26, 8), dk, aim_matrix(p - n * 0.2, p + n), '~asr%d' % i)
    m.pop()
    m.push(T(0, 0, z0 - 11.4))
    r.torso()
    m.soft(V(0, 1.0, 13.4), (6.6, 6.6, 4.6), sk, 0.85, 0.9, line='body')
    m.soft(V(0, 1.4, 20.0), (6.8, 5.4, 7.4), sk, 0.85, 0.85, taper=0.12, line='body')
    for i in range(4):
        m.soft(V(0, 5.2 + 0.4 * math.sin(i), 15.0 + i * 2.5), (4.2 - 0.2 * i, 1.8, 1.5), bl, 0.8, 0.85, line='~bl%d' % i)
    for side in (-1, 1):
        m.soft(V(side * 7.4, 0.6, 25.0), (3.6, 3.6, 2.8), dk, 0.8, 0.85, rot=R('Y', side * 24), line='sh%d' % side)
        spike(m, V(side * 9.0, 0.4, 26.6), V(side * 0.8, -0.2, 1), 1.4, 4.4, bone_mat(), 'shs%d' % side)
        tgt = raise_arms(r, side, V(side * 9.0, 10.6 + r.s * side, 19.0 + r.c * side), V(side * 13.0, 5.0, 35.0))
        if r.atk < 0:
            tgt = V(side * 7.0, 13.0, 22.0)
        if r.dead:
            tgt = V(side * 14, 3, 28)
        arm(m, V(side * 7.2, 0.8, 23.8), tgt, V(side * 1, -0.3, -0.5), None, sk, r=(2.2, 1.7), l1=7.4, l2=7.6, cuff=0, side=side, hsize=1.12, spread=0.45, curl=0.3, claws=bone_mat(), claw_len=3.4, hdir=None if r.dead else V(-side * 0.1, 1, 0.1))
    r.head(V(0, 3.2, 26.2), up=20, tilt=-3, turn=4, nod=3, atk=18, off=6.2)
    m.ball(V(0, 3.4, -5.6), (4.9 * sw, 4.3 * sw, 4.0 * sw), acid, 'throat')
    zombie_head(m, sk, 'queen', 7.6, 7.2, 6.4, jaw=1.1, brow=0.9, ears=False, jaw_drop=0.12)
    for sx in (-1, 1):
        eye(m, V(sx * 3.6, 5.9, 1.6), 2.5, look=(-sx * 0.15, 0.3), white='#fff06a', pupil='#7a1030', socket='#1d4a3a')
        m.ball(V(sx * 6.0, 4.0, 3.6), 1.1, glow('#fff06a', 1.6), '~sm%d' % sx)
        horn(m, [V(sx * 3.6, 7.4, -4.0), V(sx * 5.6, 10.4, -5.0), V(sx * 2.4, 13.0, -7.4)], 1.5, bone_mat(), 'mand%d' % sx)
    maw(m, 6.6, -3.4, 3.4, 2.0, 1.6, (0, 0), 'qmaw', col='#2f5a10')
    fangs(m, 8.0, -2.2, 2.2, n=3, size=0.7)
    # crown
    m.add(torus_mesh(5.6, 1.15, 40, 10), gold, T(V(0, -0.6, 6.0)) @ R('X', 6), 'crown')
    for i in range(7):
        a = TAU * i / 7 + math.pi / 2
        p = Vector((5.6 * math.cos(a), 0.6 - 5.6 * math.sin(a) * 1.0, 6.4))
        spike(m, p, Vector((math.cos(a) * 0.45, -math.sin(a) * 0.45, 1)), 1.35, 6.4 if i % 2 == 0 else 4.4, gold, 'crown')
        m.ball(p + Vector((math.cos(a) * 1.0, -math.sin(a) * 1.0, 0.2)), 0.8, glow('#ff4f8a', 1.4), '~cg%d' % i, n=3)
    r.done(2)
    m.pop()
    m.pop()
    return m


# ---- 3: Gravedigger --------------------------------------------------------------------------------
def gravedigger(anim, t):
    m = Model()
    m.push(S(2.05))
    r = Rig(m, anim, t, hip=11.0, hipw=3.8, footw=4.4, stride=5.0, lift=3.0, bob=1.1, sway=1.6, twist=6, lean=15, atk_lean=12)
    coat, inner = cloth('#9a6838', mottle=0.3), cloth('#4a3b52')
    sk, bn = skin_mat('#c7d59a'), bone_mat()
    wood = mat('#8d5a34', rough=0.65, grain=('#5a3520', 0.5, 'z', 0.9), ao=0.5, wear=0.3)
    st = steel('#b4c0d0')
    r.legs(cloth('#46506b'), leather('#3a2a26'), r=(3.1, 2.7), l=(5.6, 5.6), shoe_size=(3.1, 5.0, 2.4))
    r.torso()
    m.soft((0, 0, 18.4), (8.6, 6.4, 8.4), coat, 0.74, 0.8, taper=0.12, line='coat')
    m.add(skirt_mesh(7.7, 10.4, 10.6, 10, 3.4, 77, 110, 0.8), coat, T(0, -0.4, 15.4) @ R('Y', 2 * r.s) @ S(1, 0.86, 1), 'coat')
    m.soft(V(0, 1.5, 18.6), (4.2, 5.7, 8.0), inner, 0.6, 0.7, line='vest')
    for x in (-1, 1):
        m.tube([V(x * 5.0, 2.4, 26.2), V(x * 4.2, 6.6, 22.0), V(x * 4.8, 7.0, 14.0)], [1.5, 1.4, 0.9], coat, 'lapel%d' % x)
    m.add(torus_mesh(8.0, 0.95, 44, 10), leather('#4a2f20'), T(0, 0, 13.6) @ S(1, 0.82, 1), 'belt')
    # lantern on the belt
    m.push(T(V(-8.6, 4.4, 9.4)) @ R('Y', -8 + 6 * r.s))
    m.cyl((0, 0, -2.6), (0, 0, 2.2), 2.0, 2.0, glow('#ffd24a', 2.4), 0.5, '~lamp')
    m.cyl((0, 0, -3.4), (0, 0, -2.4), 2.6, 2.6, st, 0.3, 'lampb')
    m.add(lathe_mesh([(0, 0), (2.6, 0), (2.2, 1.2), (0.6, 2.4), (0, 2.4)], 20), st, T(0, 0, 2.0), 'lampt')
    m.pop()
    # coffin on the back
    pts = [(-3.6, -11.5), (3.6, -11.5), (6.4, 5.4), (3.8, 11.8), (-3.8, 11.8), (-6.4, 5.4)]
    m.push(T(V(0, -6.4, 22.6)) @ R('X', -96) @ R('Z', 8))
    M = R('X', 180) @ R('Z', 180)
    m.prism(pts, 5.4, wood, T(0, 0, 0) @ S(1, -1, 1), 0.7, 'coffin')
    m.prism([(x * 0.84, y * 0.88) for x, y in pts], 0.9, mat('#6f4326', rough=0.65, grain=('#4a2c1a', 0.5, 'y', 0.9), ao=0.5), T(0, 0, -0.7) @ S(1, -1, 1), 0.3, 'lid')
    m.box((0, -3.4, -1.1), (1.7, 11.0, 1.0), steel('#ffd257'), 0.3, None, '~cross')
    m.box((0, -5.6, -1.1), (6.4, 1.7, 1.0), steel('#ffd257'), 0.3, None, '~cross')
    m.pop()
    for x in (-1, 1):
        m.tube([V(x * 5.2, -4.6, 26.4), V(x * 5.4, 1.0, 27.2), V(x * 4.4, 6.0, 21.0)], [0.95, 1.0, 0.95], leather('#4a2f20'), 'strap%d' % x)
    # two-handed shovel
    k = r.cast or max(0, r.atk)
    s2 = -min(0, r.atk)
    c0 = V(1.5, 11.0, 17.0) + V(0, -3.0, 15.0) * k + V(0, 3.0, -3.0) * s2
    ang = 62 - 95 * k + 50 * s2  # 0 = upright, 90 = blade forward and level
    M = T(c0) @ R('Y', 26 * (1 - k)) @ R('X', ang)
    if r.dead:
        M = T(V(13, 0, 24)) @ R('X', 4)
    m.push(M)
    m.limb((0, 0, -13.0), (0, 0, 13.0), 1.0, 1.0, wood, 'shaft')
    m.box((0, 0, -13.6), (6.0, 1.9, 1.9), wood, 0.7, None, 'grip')
    blade = [(-4.4, 0), (4.4, 0), (4.9, 7.0), (3.0, 10.8), (0, 12.6), (-3.0, 10.8), (-4.9, 7.0)]
    m.prism(blade, 1.2, st, T(0, 0.6, 12.4) @ R('X', 90), 0.4, 'blade')
    m.cyl((0, 0, 9.6), (0, 0, 14.4), 1.5, 1.7, st, 0.4, 'blade')
    m.pop()
    for side in (-1, 1):
        tgt = M @ Vector((0, 0, -6.5 if side > 0 else 4.0))
        if r.dead:
            tgt = V(side * 13, -1, 28 if side > 0 else 14)
        arm(m, V(side * 8.6, 0.4, 22.8), tgt, V(side * 1, -0.2, -0.9), coat, sk, r=(2.8, 2.1), l1=7.6, l2=7.8, cuff=1.55, side=side, hsize=1.12, torn=True, grip='fist' if not r.dead else 'hand', hdir=None)
    r.head(V(0, 2.8, 25.0), up=32, tilt=-6, turn=5, nod=3, off=6.6)
    skull = lambda: [(soft_mesh(0.86, 0.9, 0.08), T(0, 0, 1.0) @ S(7.4, 7.2, 7.0)), (soft_mesh(0.65, 0.7), T(V(0, 3.2, -5.2)) @ S(4.6, 4.8, 3.4)),
                     (sphere_mesh(3), T(V(-4.6, 4.8, -1.6)) @ S(2.0, 1.8, 1.4)), (sphere_mesh(3), T(V(4.6, 4.8, -1.6)) @ S(2.0, 1.8, 1.4))]
    m.add(fused('gdskull', skull, 0.5, 3), bn, None, 'head')
    for sx in (-1, 1):
        m.soft(V(sx * 3.1, 6.0, 1.2), (2.3, 1.6, 2.5), ink_mat('#1c1220'), 0.9, 0.9, line='~sock%d' % sx)
        if not r.dead:
            m.ball(V(sx * 3.0, 7.0, 1.2), 1.15, glow('#ffcf3a', 3.4), '~sock%d' % sx, n=3)
    m.prism([(-1.0, 0), (1.0, 0), (0, 2.2)], 0.8, ink_mat('#1c1220'), T(V(0, 7.4, -2.6)) @ R('X', 90), 0.1, '~nose')
    maw(m, 6.4, -5.8, 3.6, 1.5, 1.5, (4, 3), 'gmaw', tooth='#fff8df')
    hat = cloth('#7a5230', mottle=0.2)
    m.add(lathe_mesh([(0, 0), (10.8, -0.5), (11.8, 0.3), (10.8, 1.1), (7.6, 1.5), (7.0, 2.6), (6.5, 7.6), (5.2, 9.2), (0, 8.6)], 52, 2), hat, T(V(0, -1.9, 4.9)) @ R('X', -13) @ R('Y', -4), 'hat')
    m.add(torus_mesh(7.15, 0.95, 44, 10), cloth('#c23a3a'), T(V(0, -2.4, 7.1)) @ R('X', -13) @ R('Y', -4) @ S(1, 1, 1.3), 'hatband')
    r.done(3)
    return m


# ---- 4: Inferno Titan ------------------------------------------------------------------------------
def inferno_titan(anim, t):
    m = Model()
    m.push(S(2.1))
    r = Rig(m, anim, t, hip=11.0, hipw=5.0, footw=6.4, stride=5.0, lift=3.2, bob=1.4, sway=2.2, twist=7, lean=11, roll=5, atk_lean=14)
    rock = crack_mat('#5a4650', '#ff7a1a', 0.095, 0.06, 3.0)
    rock2 = crack_mat('#46363f', '#ff8a22', 0.1, 0.05, 2.8, seed=5.0)
    lava = glow('#ff8a1f', 2.6)
    hot = glow('#ffd23f', 3.6)

    def boulder(key, p, rad, material, rot=None, line=None):
        me = fused(('rock', key), lambda: [(soft_mesh(0.55, 0.6), S(*rad)), (soft_mesh(0.5, 0.5), R('Z', 40) @ R('X', 25) @ S(*[q * 0.86 for q in rad]))], 0.8, 2, (min(rad) * 0.42, max(rad) * 0.6, 1))
        m.add(me, material, T(p) @ (rot or Matrix.Identity(4)), line)

    for i, side in enumerate((-1, 1)):
        p, u = r.foot(side)
        hip = V(side * r.hipw + r.sway * 0.5, 0, r.hip + r.bob * 0.6)
        knee, end = ik2(hip, p + Vector((0, 0, 2.4)), 5.4, 5.4, V(side * 0.4, 1, 0))
        m.limb(hip, end, 2.8, 2.8, lava, 'll%d' % i)
        boulder('thigh', hip + (knee - hip) * 0.6, (4.6, 4.6, 4.0), rock, R('Z', 30 * side), 'th%d' % i)
        boulder('foot', p + V(0, 1.2, 2.8), (5.0, 5.8, 3.2), rock2, R('Z', side * 10), 'ft%d' % i)
    r.torso()
    m.soft((0, 0, 21.0), (9.6, 7.4, 10.0), lava, 0.8, 0.85, line='core')
    boulder('chest', V(0, 1.0, 26.0), (12.6, 9.2, 7.4), rock, None, 'chest')
    boulder('belly', V(0, 0.8, 15.6), (9.6, 7.8, 4.8), rock2, R('Z', 20), 'belly')
    boulder('back', V(0, -6.6, 28.6), (9.2, 5.6, 6.4), rock2, R('Z', 60), 'back')
    fl = [(-5.4, -7.6, 33, 8.5), (5.4, -7.6, 33, 8.5), (0, -9.2, 34.4, 11), (-9.6, -4.2, 32, 6.4), (9.6, -4.2, 32, 6.4)]
    for i, (x, f, u, L) in enumerate(fl):  # flames burning off the back
        w = math.sin(TAU * t * 2 + i * 1.7) * 1.6
        m.tube([V(x, f, u - 2), V(x + w * 0.4, f - 1.0, u + L * 0.45), V(x - w, f - 1.6, u + L)], [3.2, 2.5, 0.2], glow('#ff6a14', 2.0), 'fl%d' % i, 12)
        m.tube([V(x, f + 1.2, u - 1), V(x + w * 0.4, f + 0.4, u + L * 0.35), V(x - w * 0.6, f, u + L * 0.72)], [2.0, 1.6, 0.2], hot, '~fl%d' % i, 12)
    for side in (-1, 1):
        boulder('shoulder', V(side * 13.4, 0, 29.6), (6.6, 6.6, 6.0), rock, R('Z', 50 * side), 'sh%d' % side)
        spike(m, V(side * 15.6, -0.4, 33.6), V(side * 0.6, -0.1, 1), 2.6, 7.4, rock2, 'shs%d' % side)
        ph = r.c * side
        tgt = raise_arms(r, side, V(side * 16.4, 5.0 - 5.6 * ph, 11.4 + 2 * max(0, r.s * side)), V(side * 11.0, 7.0, 44.0))
        if r.atk < 0:
            tgt = V(side * 7.0, 15.5, 12.0)
        if r.dead:
            tgt = V(side * 20, -2, 27)
        sh = V(side * 12.8, 0.6, 26.4)
        el, wr = ik2(sh, tgt, 9.4, 9.8, V(side * 0.9, -0.5, -0.2))
        m.limb(sh, el, 3.0, 2.8, lava, 'al%d' % side)
        m.limb(el, wr, 2.8, 3.0, lava, 'al%d' % side)
        q = (wr - el).to_track_quat('Z', 'Y').to_matrix().to_4x4()
        boulder('fore', el + (wr - el) * 0.55, (4.7, 4.7, 5.0), rock, q, 'fa%d' % side)
        boulder('fist', wr + (wr - el).normalized() * 3.6, (5.8, 5.8, 5.4), rock2, q, 'fs%d' % side)
        for a in range(3):
            d = q @ Vector((math.cos(a * 2.1) * 0.6, math.sin(a * 2.1) * 0.6, 1))
            m.ball(wr + (wr - el).normalized() * 5.2 + d * 2.6, 1.7, lava, '~kn%d%d' % (side, a), n=3)
    r.head(V(0, 6.6, 29.6), up=18, tilt=-3, turn=4, nod=3, off=5.6)
    boulder('head', (0, 0, 0), (7.6, 7.2, 6.8), rock, None, 'head')
    for sx in (-1, 1):
        m.prism([(-2.6, 0.9), (2.6, -1.0), (2.0, 1.6), (-2.0, 2.2)] if sx < 0 else [(-2.6, -1.0), (2.6, 0.9), (2.0, 2.2), (-2.0, 1.6)], 1.8, hot if not r.dead else ink_mat(), T(V(sx * 3.5, 6.4, 0.4)) @ R('X', 90), 0.3, '~ie%d' % sx)
        horn(m, [V(sx * 5.8, -0.4, 4.4), V(sx * 10.4, 0.4, 7.0), V(sx * 11.6, 2.4, 12.4)], 2.5, rock2, 'hn%d' % sx)
        m.ball(V(sx * 11.6, 2.4, 12.4), 1.0, hot, '~hnt%d' % sx, n=3)
    m.soft(V(0, 6.6, -3.8), (4.6, 1.8, 1.9), hot if not r.dead else ink_mat(), 0.6, 0.7, line='~im')
    for i in range(5):
        x = (i - 2) * 1.9
        spike(m, V(x, 8.0, -2.2 if i % 2 else -5.6), V(0, 0, -1 if i % 2 else 1), 0.95, 2.4, rock2, '~itooth')
    w = math.sin(TAU * t * 2) * 1.2
    for x, L, q in ((-3.4, 7.0, 2.4), (0, 10.5, 3.2), (3.4, 7.6, 2.5)):
        m.tube([V(x, -0.6, 4.6), V(x * 1.2 + w * 0.4, -1.4, 5 + L * 0.5), V(x * 1.1 - w, -2.4, 5 + L)], [q, q * 0.8, 0.2], glow('#ff6a14', 2.0), 'hf%.0f' % x, 12)
        m.tube([V(x, 0.8, 4.6), V(x * 1.2 + w * 0.4, 0.2, 5 + L * 0.38), V(x * 1.1 - w * 0.6, -0.8, 5 + L * 0.7)], [q * 0.62, q * 0.5, 0.2], hot, '~hf%.0f' % x, 12)
    r.done(3)
    return m


# ---- 5: Bone Colossus ------------------------------------------------------------------------------
def bone_colossus(anim, t):
    m = Model()
    m.push(S(2.1))
    r = Rig(m, anim, t, hip=12.0, hipw=4.6, footw=6.0, stride=5.6, lift=3.6, bob=1.5, sway=2.0, twist=9, lean=13, roll=5, atk_lean=14)
    bn, bd = bone_mat('#f6ecd2'), bone_mat('#d9c9a4')
    soul = glow('#8a5cff', 2.6)
    soul2 = glow('#d9c4ff', 4.0)
    cl = cloth('#5b3f8f')

    def longbone(a, b, q, line, knob=1.55):
        a, b = Vector(a), Vector(b)
        m.limb(a, b, q, q, bn, line)
        d = (b - a).normalized()
        sd = d.cross(Vector((0.2, 1, 0.1))).normalized()
        for e in (a, b):
            for k in (-1, 1):
                m.ball(e + sd * k * q * 0.75, q * knob * 0.86, bn, line, n=3)

    for i, side in enumerate((-1, 1)):
        p, u = r.foot(side)
        hip = V(side * r.hipw + r.sway * 0.5, 0, r.hip + r.bob * 0.6)
        knee, end = ik2(hip, p + Vector((0, 0, 2.2)), 6.4, 6.4, V(side * 0.4, 1, 0))
        longbone(hip, knee, 1.9, 'th%d' % i)
        longbone(knee, end, 1.7, 'sh%d' % i)
        m.soft(p + V(0, 1.6, 1.7), (3.6, 5.2, 1.9), bn, 0.6, 0.7, line='ft%d' % i)
        for k in (-1, 0, 1):
            spike(m, p + V(k * 2.0, 5.6, 1.2), V(k * 0.2, 1, -0.1), 1.0, 2.8, bd, 'fc%d' % i)
    r.torso()
    m.soft((0, 0, 12.6), (7.2, 5.4, 3.6), bn, 0.7, 0.8, line='pelvis')
    m.add(skirt_mesh(6.8, 8.2, 7.4, 7, 4.2, 15, 80, 0.7), cl, T(0, 0, 12.0) @ S(1, 0.8, 1), 'loin')
    for k in range(3):
        m.soft(V(0, -1.4, 15.8 + k * 2.4), (2.7, 2.6, 1.3), bd, 0.7, 0.8, line='vt%d' % k)
    m.ball(V(0, 0, 25.4), (6.6, 5.0, 6.2), soul, '~soul')
    m.ball(V(0, 1.4, 25.6), (3.6, 4.2, 3.4), soul2, '~soul')
    for k in range(5):  # rib cage
        z, w = 20.4 + k * 2.75, 10.2 + 1.4 * math.sin(k * 0.8) - (1.6 if k == 0 else 0)
        for side in (-1, 1):
            m.tube([V(0, -5.8, z + 1.2), V(side * w * 0.8, -4.8, z + 1.0), V(side * w, 1.2, z), V(side * w * 0.66, 7.0, z - 1.4), V(side * 1.2, 8.4, z - 1.2)], [1.25, 1.3, 1.3, 1.2, 1.0], bn, 'rib%d%d' % (side, k), 12)
    m.box(V(0, 8.6, 25.6), (3.4, 1.7, 13.0), bn, 0.8, R('X', 4), 'stern')
    for k in range(5):
        m.soft(V(0, -6.6, 20.0 + k * 2.9), (2.0, 2.0, 1.6), bd, 0.7, 0.8, line='sp%d' % k)
        spike(m, V(0, -7.6, 20.6 + k * 2.9), V(0, -1, 0.7), 1.3, 4.4, bn, 'spp%d' % k)
    k0 = r.cast or max(0, r.atk)
    for side in (-1, 1):
        # skull pauldrons
        q = V(side * 13.2, 0.4, 32.0)
        m.push(T(q) @ R('Y', side * 20) @ R('Z', side * 24))
        m.soft((0, 0, 0), (5.6, 5.8, 5.2), bd, 0.85, 0.9, line='ps%d' % side)
        for sx in (-1, 1):
            m.ball(V(sx * 2.2, 4.7, 0.4), (1.6, 1.0, 1.8), ink_mat('#241630'), '~pe%d%d' % (side, sx), n=3)
        m.pop()
        ph = r.c * side
        tgt = raise_arms(r, side, V(side * 15.0, 4.6 - 5.4 * ph, 12.4 + 2 * max(0, r.s * side)), V(side * 9.0, 5.0, 43.0))
        if r.atk < 0:
            tgt = V(side * 7.0, 15.0, 14.0)
        if r.dead:
            tgt = V(side * 19, -1, 28)
        sh = V(side * 12.0, 0.4, 28.6)
        el, wr = ik2(sh, tgt, 9.4, 9.6, V(side * 0.9, -0.5, -0.2))
        longbone(sh, el, 1.9, 'ua%d' % side)
        longbone(el, wr, 1.7, 'fa%d' % side)
        hand(m, wr, (wr - el), bn, 1.75, 0.4, 0.4, bd, side, claw_len=2.0)
        if side > 0:  # a giant femur as a club
            d = V(0.12, 0.9, 0.55) if not r.dead else V(0.3, 0, 1)
            if k0:
                d = V(-0.1, 0.9 - 1.5 * k0, 0.6 + 0.6 * k0)
            if r.atk < 0:
                d = V(-0.2, 1, -0.25)
            d = d.normalized()
            a = wr + (wr - el).normalized() * 3.0
            m.limb(a - d * 5, a + d * 14, 1.7, 2.3, bd, 'club')
            sd = d.cross(Vector((0, 0, 1))).normalized()
            for sx in (-1, 1):
                m.ball(a + d * 15.5 + sd * sx * 2.7, 3.7, bd, 'club')
                m.ball(a - d * 5.4 + sd * sx * 1.5, 2.0, bd, 'club')
            for j in range(4):
                an = TAU * j / 4 + 0.4
                n = (sd * math.cos(an) + d.cross(sd) * math.sin(an))
                spike(m, a + d * 11.0 + n * 1.9, n, 1.1, 3.4, steel('#c9d4e2'), 'cs%d' % j)
    r.head(V(0, 4.6, 32.6), up=20, tilt=-5, turn=5, nod=4, off=5.0)
    skull = lambda: [(soft_mesh(0.86, 0.9, 0.08), T(0, 0, 1.4) @ S(8.4, 8.2, 7.4)), (soft_mesh(0.62, 0.7), T(V(0, 4.4, -4.8)) @ S(5.2, 5.2, 3.4)),
                     (sphere_mesh(3), T(V(-5.4, 5.6, -1.4)) @ S(2.4, 2.2, 1.6)), (sphere_mesh(3), T(V(5.4, 5.6, -1.4)) @ S(2.4, 2.2, 1.6)),
                     (capsule_mesh(4.0, 1.7, 1.4), aim_matrix(V(-1.4, 7.8, 3.0), V(-5.6, 6.2, 5.2))), (capsule_mesh(4.0, 1.7, 1.4), aim_matrix(V(1.4, 7.8, 3.0), V(5.6, 6.2, 5.2)))]
    m.add(fused('bcskull', skull, 0.5, 3), bn, None, 'head')
    for sx in (-1, 1):
        m.soft(V(sx * 3.7, 6.6, 0.9), (2.7, 2.0, 2.4), ink_mat('#241630'), 0.9, 0.9, line='~be%d' % sx)
        if not r.dead:
            m.ball(V(sx * 3.6, 8.0, 0.9), 1.45, glow('#b48cff', 4), '~be%d' % sx, n=3)
        horn(m, [V(sx * 6.6, -1.0, 5.6), V(sx * 12.0, -2.4, 7.4), V(sx * 14.6, 0.4, 12.0), V(sx * 12.4, 3.6, 16.6)], 2.6, bd, 'hn%d' % sx)
    m.prism([(-1.2, 0), (1.2, 0), (0, 2.6)], 0.8, ink_mat('#241630'), T(V(0, 9.4, -2.6)) @ R('X', 90), 0.1, '~nose')
    m.soft(V(0, 8.0, -5.8), (4.4, 1.6, 1.7), ink_mat('#241630'), 0.6, 0.7, line='~bcm')
    for i in range(5):
        m.box(V((i - 2) * 1.75, 9.2, -5.0), (1.45, 1.1, 1.9), mat('#fffbe8', ao=0, emit=0.2), 0.3, None, '~bcm')
    r.done(3)
    return m


# ---- 6: Storm Howler -------------------------------------------------------------------------------
def storm_howler(anim, t):
    m = Model()
    m.push(S(2.0))
    r = Rig(m, anim, t, hip=11.6, hipw=4.2, footw=5.2, stride=6.4, lift=4.2, bob=1.7, sway=1.4, twist=9, lean=24, roll=4, atk_lean=10)
    fur, mane = hair_mat('#4f83dd', mottle=0.5), hair_mat('#dcecff', mottle=0.3)
    dk = hair_mat('#2c4f9e', mottle=0.4)
    bolt = glow('#6ff0ff', 3.0)
    bn = bone_mat()
    for i, side in enumerate((-1, 1)):  # wolf legs, bent backwards
        p, u = r.foot(side)
        hip = V(side * r.hipw + r.sway * 0.5, 0, r.hip + r.bob * 0.6)
        ank = p + V(0, -3.0, 5.0)
        knee, end = ik2(hip, ank, 6.0, 5.4, V(side * 0.35, 1, 0.1))
        m.limb(hip, knee, 4.4, 3.0, fur, 'lg%d' % i)
        m.limb(knee, end, 3.0, 2.0, fur, 'lg%d' % i)
        m.limb(end, p + V(0, 0, 1.6), 1.9, 1.9, dk, 'lgb%d' % i)
        m.soft(p + V(0, 1.6, 1.7), (3.2, 4.6, 1.9), dk, 0.7, 0.8, line='pw%d' % i)
        for k in (-1, 0, 1):
            spike(m, p + V(k * 1.9, 5.2, 1.3), V(k * 0.15, 1, -0.15), 0.9, 2.6, bn, 'pc%d' % i)
    r.torso()
    m.add(skirt_mesh(6.4, 7.8, 5.6, 8, 3.0, 51, 90, 0.7), cloth('#6b4a9a'), T(0, 0, 13.6) @ S(1, 0.85, 1), 'cloth')
    m.add(torus_mesh(6.6, 0.95, 40, 10), leather('#4a2f20'), T(0, 0, 13.4) @ S(1, 0.85, 1), 'belt')

    def body():
        return [(soft_mesh(0.85, 0.9, 0.2), T(V(0, 0.6, 22.6)) @ S(9.6, 7.4, 8.8)), (sphere_mesh(3), T(V(0, 0.4, 15.4)) @ S(6.6, 5.8, 4.6)), (sphere_mesh(3), T(V(-9.2, 0.4, 26.4)) @ S(5.0, 5.0, 4.6)), (sphere_mesh(3), T(V(9.2, 0.4, 26.4)) @ S(5.0, 5.0, 4.6))]
    m.add(fused('howlbody', body, 0.7, 4), fur, None, 'body')
    ch = []
    for k in range(4):
        for j in range(3 + (k % 2)):
            x = (j - (2 + (k % 2)) / 2) * 3.0
            ch.append((x, 5.6 - abs(x) * 0.12, 24.6 - k * 3.0, 3.6, x * 0.05, 0.35, 1.9))

    def chest():
        return [(tube_mesh([tuple(V(x, f, u + 1.6)), tuple(V(x, f + 1.4, u - 0.4)), tuple(V(x + lx, f + 1.2, u - L))], [q * 0.8, q, 0.25], 10), Matrix.Identity(4)) for x, f, u, L, lx, _, q in ch]
    m.add(fused('howlchest', chest, 0.55, 2), mane, None, 'chest')

    def ruff():
        out = [(soft_mesh(0.9, 0.95), T(V(0, -2.2, 29.0)) @ S(8.4, 6.4, 5.0))]
        for i in range(13):
            a = math.pi * (i / 12) * 1.36 - 0.56
            c, s = math.cos(a), math.sin(a)
            p = Vector((7.0 * c, 2.2 + 5.6 * s, 29.4))
            q = Vector((14.6 * c, 2.2 + 12.4 * s, 24.4 + 2.5 * math.sin(i * 2.3)))
            out.append((tube_mesh([tuple(p), tuple((p + q) * 0.5 + Vector((0, 0, 1.6))), tuple(q)], [2.8, 2.5, 0.3], 10), Matrix.Identity(4)))
        return out
    m.add(fused('howlruff', ruff, 0.65, 2), mane, None, 'ruff')
    # storm crystals along the back
    for i, (x, f, u, L, a) in enumerate(((0, -8.4, 27.4, 12, 0), (-4.6, -7.4, 26.0, 9.0, -22), (4.6, -7.4, 26.0, 9.0, 22), (0, -8.0, 21.4, 8.0, 0), (-8.8, -3.4, 29.6, 7.6, -44), (8.8, -3.4, 29.6, 7.6, 44))):
        d = V(math.sin(math.radians(a)), -0.75, 1).normalized()
        m.add(lathe_mesh([(0, 0), (1.9, 0), (2.4, L * 0.35), (0, L)], 6), bolt, aim_matrix(V(x, f, u), V(x, f, u) + d), 'cry%d' % i)
    for side in (-1, 1):
        ph = r.c * side
        tgt = raise_arms(r, side, V(side * 13.6, 6.0 - 6 * ph, 12.4 + 2.2 * max(0, r.s * side)), V(side * 16.0, 4.0, 36.0))
        if anim == 'attack':
            tgt = V(side * (12 - 7 * max(0, -r.atk)), 9.0 - 6 * r.atk, 22 + 15 * r.atk)
        if r.dead:
            tgt = V(side * 17, -1, 27)
        sh = V(side * 10.0, 0.6, 25.6)
        el, wr = ik2(sh, tgt, 8.8, 9.0, V(side * 0.9, -0.6, -0.1))
        m.limb(sh, el, 3.8, 3.1, fur, 'ar%d' % side)
        m.limb(el, wr, 3.3, 2.6, fur, 'ar%d' % side)
        d = (wr - el).normalized()
        for k in range(3):
            q = el + d * (2.0 + k * 2.4)
            n = (Vector((side * 0.5, 0.7, 0.25)) - d * 0.8).normalized()
            m.tube([q, q + n * 2.8, q + n * 5.2 - d * 1.0], [1.7, 1.2, 0.2], mane, 'tuft%d' % side, 10)
        hand(m, wr, d if not r.cast else V(side * 0.3, 0.3, 1), dk, 1.65, 0.48, 0.32, bn, side, claw_len=3.6)
    r.head(V(0, 5.6, 28.4), up=18 + 26 * r.cast, tilt=-3, turn=5, nod=4, off=5.0)

    def wolf():
        return [(soft_mesh(0.88, 0.92), T(0, 0, 0.6) @ S(7.4, 7.2, 6.6)), (tube_mesh([(0, -3, -0.6), (0, -9.4, -1.4), (0, -14.0, -2.4)], [4.8, 3.6, 2.5], 16), Matrix.Identity(4)),
                (sphere_mesh(3), T(V(-5.6, 2.4, -2.4)) @ S(3.0, 3.4, 3.0)), (sphere_mesh(3), T(V(5.6, 2.4, -2.4)) @ S(3.0, 3.4, 3.0)),
                (capsule_mesh(4.4, 1.6, 1.3), aim_matrix(V(-1.4, 7.2, 3.0), V(-5.6, 4.6, 4.9))), (capsule_mesh(4.4, 1.6, 1.3), aim_matrix(V(1.4, 7.2, 3.0), V(5.6, 4.6, 4.9)))]
    m.add(fused('wolf', wolf, 0.5, 3), fur, None, 'head')
    op = 8 + 26 * (r.cast or max(0, -r.atk) or 0.15)
    m.push(T(V(0, 4.0, -3.4)) @ R('X', op))
    m.tube([V(0, 0, 0), V(0, 5.0, -0.8), V(0, 9.2, -0.8)], [3.2, 2.6, 1.7], dk, 'jaw')
    m.soft(V(0, 5.8, 0.9), (2.2, 4.0, 0.9), mat('#e0566c', rough=0.3, spec=0.6, ao=0.1), 0.8, 0.8, line='~tong')
    for sx in (-1, 1):
        spike(m, V(sx * 1.9, 8.6, 0.6), V(0, 0.1, 1), 0.7, 2.6, mat(TOOTH, ao=0, emit=0.2), '~jf')
    m.pop()
    for sx in (-1, 1):
        for f, q in ((13.0, 0.85), (10.2, 0.65), (7.8, 0.65)):
            spike(m, V(sx * (1.6 + (13 - f) * 0.24), f, -3.2), V(0, 0, -1), q, 3.4 * q + 0.4, mat(TOOTH, ao=0, emit=0.2), '~uf')
        eye(m, V(sx * 3.5, 6.0, 2.0), 1.9, look=(-sx * 0.1, 0.1), white='#8ff6ff', pupil='#103a6b', socket='#1d2f66', glow_k=2.0)

        def ear(sx=sx):
            return [(tube_mesh([(sx * 4.0, 0.6, 4.6), (sx * 6.4, 1.6, 9.4), (sx * 7.6, 3.6, 14.4)], [2.8, 2.2, 0.3], 12), Matrix.Identity(4))]
        m.add(fused('wear%d' % sx, ear, 0.5, 2), fur, None, 'ear%d' % sx)
        m.tube([V(sx * 6.0, -0.6, 7.8), V(sx * 7.0, -1.8, 11.4)], [1.2, 0.3], mat('#f2a6c0', ao=0.2), '~eari%d' % sx)
    m.ball(V(0, 14.8, -1.2), (1.7, 1.2, 1.2), ink_mat('#1b2140'), '~nose', n=3)
    hair(m, 'howlhair', '#dcecff', (V(0, -3.0, 4.4), (5.4, 5.0, 4.0)), [(0, 2.6, 6.2, 5.0, 0, -0.5, 2.0), (-2.4, -1.0, 6.8, 5.6, -0.3, -0.9, 2.2), (2.4, -1.0, 6.8, 5.6, 0.3, -0.9, 2.2), (0, -4.6, 5.6, 6.2, 0, -1.0, 2.5)], material=mane)
    r.done(3)
    return m


ORDER = [plaguelord, juggernaut, spitter_queen, gravedigger, inferno_titan, bone_colossus, storm_howler]


def boss(look, anim, t):
    if anim == 'charge' and look != 1:
        anim = 'walk'
    return ORDER[look % 7](anim, t)


TYPES = {'boss': (boss, 7)}
