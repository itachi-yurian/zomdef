"""
Zombies. Every type is a function (look, anim, t) -> Model.
anim: 'walk' (t = 0..1 around the cycle), 'attack' (t = 0..1 through one swing) or 'dead' (lying pose).
"""
from bodies import *

# ---- walker ----------------------------------------------------------------------------------------
WALKERS = [
    dict(skin='#a3d99a', shirt='#4a7fd6', pants='#3c4564', hair='#5a3a22', kind='office'),
    dict(skin='#b4d98a', shirt='#d1473c', pants='#4470b8', hair='#7a3f1e', kind='lumber'),
    dict(skin='#93d1b0', shirt='#e8eef5', pants='#5f86ad', hair=None, kind='brain'),
    dict(skin='#c0d98a', shirt='#8f5fd0', pants='#4f4350', hair='#ff4f9e', kind='punk'),
]


def walker(look, anim, t):
    o = WALKERS[look % len(WALKERS)]
    m = Model()
    sk, sh, pa = skin_mat(o['skin']), cloth(o['shirt']), cloth(o['pants'])
    if o['kind'] == 'lumber':
        sh = cloth(o['shirt'], stripes=('#7a2226', 0.32, 0.34, 'z'))
    r = Rig(m, anim, t, limp=0.3)
    # the left foot is bare and drags a little, which makes the shamble
    r.legs(pa, mat('#5a4030', rough=0.5), bare=(sk if look != 2 else None, None), rag=look)
    r.torso()
    m.soft((0, 0, 17.2), (7.7, 5.6, 7.4), sh, 0.72, 0.78, taper=0.1, line='body')
    m.add(skirt_mesh(7.1, 8.0, 4.8, 9, 2.6, 11 + look, 90, 0.7), sh, T(0, 0, 13.4) @ S(1, 0.76, 1), 'body')
    if o['kind'] == 'office':
        m.soft(V(0, 1.2, 23.2), (4.2, 4.0, 1.5), cloth('#f3f5fa'), 0.6, 0.8, line='collar')
        m.prism([(-1.3, 0), (1.3, 0), (2.0, -7), (0, -9.4), (-2.0, -7)], 0.9, cloth('#e03a40'), T(V(0.5, 5.1, 22.4)) @ R('X', 96) @ R('Z', 7), 0.3, 'tie')
        m.soft(V(0.5, 5.4, 22.3), (1.5, 1.0, 1.2), cloth('#e03a40'), line='tie')
    elif o['kind'] == 'lumber':
        for x in (-3.6, 3.6):
            for f in (4.9, -4.9):
                m.box(V(x, f, 17.5), (1.7, 1.1, 11.5), pa, 0.4, None, 'strap')
            m.ball(V(x, 5.6, 20.2), 0.75, mat('#ffd257', metal=0.4, rough=0.3), '~btn', n=3)
        m.soft(V(0, 1.0, 12.4), (7.4, 5.7, 3.6), pa, 0.6, 0.75, line='bib')
        m.box(V(0, 5.1, 15.6), (6.6, 1.1, 5.2), pa, 0.6, None, 'bib')
    elif o['kind'] == 'brain':  # a hospital patient with a cross on the gown
        cr = mat('#e2484f', ao=0.2)
        m.box(V(3.6, 5.2, 19.4), (3.4, 0.8, 1.2), cr, 0.25, R('X', -8), '~x')
        m.box(V(3.6, 5.2, 19.4), (1.2, 0.8, 3.4), cr, 0.25, R('X', -8), '~x')
    else:  # studded punk vest with a chain
        for x in (-5.6, 5.6):
            for k in range(3):
                spike(m, V(x, 2.6 - k * 2.6, 23.0), (0, 0, 1), 0.85, 1.9, steel('#dfe6ee'), '~stud')
        m.add(torus_mesh(2.4, 0.42, 26, 8), steel('#e8c14a'), T(V(-3.6, 5.4, 13.2)) @ R('X', 72) @ S(1.2, 1, 1), '~chain')
    if o['kind'] != 'lumber':
        m.soft(V(-3.7, 4.35, 15.4), (2.7, 1.5, 3.3), skin_mat(dark(o['skin'], 0.2)), 0.8, 0.8, line='~rip')
        ribs(m, -3.9, 5.35, 17.0)
    for side in (-1, 1):
        ph = r.s * side
        reach = 11.8 + 1.3 * ph
        hi = 20.6 + 1.6 * r.c * side + (3.5 if side > 0 else 0.5)
        x = side * 6.2
        if anim == 'attack':
            reach = 9.5 - 5.0 * r.atk * (0.8 if side > 0 else 0.6)
            hi = 21 + 9.5 * r.atk * (1 if side > 0 else 0.8)
            x = side * (6.2 - 0.8 * (r.atk < 0))
        tgt = dead_reach(side) if r.dead else V(x, reach, hi)
        arm(m, V(side * 8.0, 0.4, 21.4), tgt, V(side * 0.7, -0.2, -1), sh, sk, cuff=0.85, side=side, hsize=1.06,
            spread=0.38, curl=0.12 + 0.35 * max(0, -r.atk), hdir=None if r.dead else V(-side * 0.1, 1, -0.18))
    r.head(V(0, 2.4, 24.4))
    zombie_head(m, sk, 'w')
    eye(m, V(-4.0, 7.3, 1.2), 3.15, look=(0.18, 0.36))
    eye(m, V(3.9, 7.6, 1.0), 2.6, look=(-0.1, 0.4))
    if o['kind'] == 'lumber':
        hair(m, 'lumbeard', o['hair'], (V(0, 6.4, -7.4), (6.6, 3.6, 3.6)), [(-3.4, 7.4, -8.6, 2.6, -0.3, 0.5, 1.8), (0, 8.2, -9.6, 2.4, 0, 0.5, 2.0), (3.4, 7.4, -8.6, 2.6, 0.3, 0.5, 1.8)], line='beard')
        maw(m, 9.0, -5.4, 3.7, 1.6, 1.5, (2, 2), 'mawb')
        hair(m, 'lum', o['hair'], (V(0, -1.4, 3.8), (9.8, 8.4, 6.8)), [(-4.4, 4.4, 6.0, 3.8, -0.5, 0.7, 2.9), (0, 5.4, 6.6, 3.8, 0.15, 0.8, 3.1), (4.4, 4.4, 6.0, 3.8, 0.6, 0.6, 2.9), (-7.6, 0, 3.4, 3.6, -0.9, 0.2, 2.7),
                                                                     (7.6, 0, 3.4, 3.6, 0.9, 0.2, 2.7), (-3, -6.4, 5.0, 3.8, -0.3, -0.9, 3.0), (3, -6.4, 5.0, 3.8, 0.3, -0.9, 3.0)])
    else:
        maw(m, 8.0, -4.7, 4.3, 2.3, 1.7, (3, 2), 'maw%d' % look)
    if o['kind'] == 'office':
        hair(m, 'office', o['hair'], (V(0, -3.0, 2.4), (9.6, 7.5, 7.0)), [(-5.5, 0, 5.6, 4.6, -0.75, 0.25, 2.8), (-1.6, 1.4, 7.2, 4.8, -0.2, 0.55, 2.9), (3.0, 1.0, 7.0, 4.6, 0.4, 0.5, 2.8), (6.4, -1.4, 5.0, 4.2, 0.85, 0.1, 2.6),
                                                                        (-7.8, -4, 1.0, 4.2, -0.8, -0.7, 2.5), (7.8, -4, 1.0, 4.2, 0.8, -0.7, 2.5), (0, -8.0, 0.0, 4.2, 0.0, -0.9, 2.8)])
        scar(m, V(3.4, 7.7, 5.7), V(7.0, 5.0, 4.9))
    elif o['kind'] == 'brain':
        bm = mat('#ff9dbb', rough=0.35, spec=0.6, mottle=0.3, ao=0.8, ao_dist=2)
        m.add(torus_mesh(6.3, 1.0, 40, 10), skin_mat(dark(o['skin'], 0.25)), T(V(0, -1, 7.0)) @ R('X', 10) @ S(1, 0.95, 1), '~rimh')
        m.add(fused('brain', lambda: [(sphere_mesh(3), T(V(sx * 2.5 + 1.0 * math.sin(k * 2.1), -1 + 4.1 * math.cos(k * 1.05), 8.4 + 1.5 * math.sin(k * 1.7))) @ S(2.4)) for sx in (-1, 1) for k in range(6)], 0.4, 2), bm, None, '~brain')
        m.limb(V(0, 3.6, 9.6), V(0, -5.6, 9.6), 0.6, 0.6, mat('#c9557c', ao=0), '~brain')
    elif o['kind'] == 'punk':
        hair(m, 'punk', o['hair'], None, [(0, 6.4 - k * 2.6, 6.2 + 1.5 * math.sin(k * 0.62 + 0.3), 8.4 - 0.5 * abs(k - 2), 0.03 * (-1) ** k, -0.22 - 0.05 * k, 2.5) for k in range(6)], voxel=0.45)
        m.add(torus_mesh(1.5, 0.4, 20, 8), steel('#e8c14a'), T(V(-9.7, 0.4, -2.4)) @ R('Y', 90), '~ring')
        scar(m, V(3.6, 7.7, 5.9), V(7.2, 5.0, 5.1))
    r.done()
    return m


# ---- runner ----------------------------------------------------------------------------------------
RUNNERS = [
    dict(skin='#b9de8c', top='#ff8a2a', pants='#4a5570', kind='hood'),
    dict(skin='#9fd6a4', top='#ffc62e', pants='#2f5fb0', kind='jersey', hair='#3a2a20'),
    dict(skin='#cfe08a', top='#ef4f45', pants='#39404f', kind='band', hair='#e8762b'),
]


def runner(look, anim, t):
    o = RUNNERS[look % 3]
    m = Model()
    sk, top, pa = skin_mat(o['skin']), cloth(o['top']), cloth(o['pants'])
    if o['kind'] == 'band':
        top = cloth(o['top'], stripes=('#ffe9c9', 0.17, 0.3, 'z'))
    r = Rig(m, anim, t, hip=11.2, hipw=2.9, footw=2.9, stride=8.2, lift=5.4, bob=2.0, sway=0.7, twist=15, lean=30, atk_lean=12)
    r.legs(pa if o['kind'] != 'band' else sk, mat('#f2f2f2' if look == 1 else '#c8393d', rough=0.4), r=(2.7, 2.1), l=(6.0, 6.0), shoe_size=(2.4, 4.2, 1.9), bare=(sk, None) if look == 0 else (None, None), yaw=4)
    if o['kind'] == 'band':
        m.soft((r.sway, 0, 11.6 + r.bob * 0.7), (5.0, 4.4, 3.6), pa, 0.6, 0.8, line='shorts')
    r.torso()
    m.soft((0, 0, 17.2), (6.4, 4.8, 7.0), top, 0.74, 0.8, taper=0.14, line='body')
    m.add(skirt_mesh(5.7, 6.7, 3.8, 8, 2.2, 31 + look, 80, 0.6), top, T(0, 0, 13.0) @ S(1, 0.8, 1), 'body')
    if o['kind'] == 'hood':
        m.box(V(0, 4.55, 14.6), (6.2, 1.0, 3.6), cloth(dark(o['top'], 0.2)), 0.7, R('X', -4), '~pocket')
        for x in (-1.4, 1.4):
            m.limb(V(x, 4.7, 22.0), V(x * 1.4, 5.4, 17.8), 0.35, 0.35, cloth('#fff1dc'), '~cord')
    elif o['kind'] == 'jersey':
        wh = mat('#ffffff', ao=0.1, rough=0.7)
        for f, y in ((1, 4.75), (-1, -4.75)):  # a big number one, front and back
            m.box(V(0.2, y, 17.0), (1.9, 0.8, 6.0), wh, 0.2, None, '~num')
            m.box(V(-1.2 * f + 0.2, y, 18.9), (1.9, 0.8, 1.5), wh, 0.2, R('Y', -30 * f), '~num')
    else:
        m.soft(V(3.0, 3.6, 19.0), (2.2, 1.6, 2.8), skin_mat(dark(o['skin'], 0.2)), 0.8, 0.8, line='~rip')
        ribs(m, 3.2, 4.75, 20.2, 3, 2.6, 1.4, flip=-1)
    for side in (-1, 1):
        ph = r.c * side
        if anim == 'attack':
            tgt = V(side * 5.0, 9.5 - 5.5 * r.atk, 23.5 + 9.0 * r.atk)
        else:
            tgt = V(side * 7.6, 1.6 - 8.2 * ph, 15.4 + 5.0 * max(0, -ph))
        if r.dead:
            tgt = dead_reach(side, 11)
        arm(m, V(side * 6.8, 0, 21.6), tgt, V(side * 0.6, -1, -0.5), top, sk, r=(2.0, 1.65), l1=6.2, l2=6.4, cuff=1.55 if o['kind'] == 'hood' else 0.7,
            side=side, hsize=0.95, torn=o['kind'] == 'hood', claws=bone_mat() if look == 2 else None, claw_len=2.0)
    r.head(V(0, 2.2, 24.0), up=34, tilt=5 if look == 1 else -7, turn=5, nod=5, off=6.8)
    zombie_head(m, sk, 'r', 7.9, 7.6, 7.8, jaw=1.1, jaw_drop=0.12, ears=o['kind'] != 'hood')
    eye(m, V(-3.3, 6.5, 1.3), 2.5, look=(0.15, 0.3), white='#fff06a')
    eye(m, V(3.3, 6.5, 1.3), 2.5, look=(-0.15, 0.3), white='#fff06a')
    maw(m, 6.9, -4.9, 3.9, 2.9, 1.7, (4, 3), 'rmaw%d' % look, tongue='#e0606c')
    if o['kind'] == 'hood':
        def hood():
            return [(soft_mesh(0.86, 0.9), T(V(0, -2.2, 1.6)) @ S(9.4, 8.0, 9.4)), (torus_mesh(7.6, 1.7, 40, 10), T(V(0, 3.3, 1.2)) @ R('X', 78) @ S(1, 1.05, 1)),
                    (sphere_mesh(3), T(V(0, -7.6, -5.0)) @ S(4.6, 3.6, 3.6)), (tube_mesh([(0, 6.0, 8.5), (0, 9.0, 9.5), (0, 11.5, 8.2)], [3.4, 2.2, 0.4], 12), Matrix.Identity(4))]
        m.add(fused('hood', hood, 0.6, 5), top, None, 'hood')
    elif o['kind'] == 'jersey':
        hair(m, 'jers', o['hair'], (V(0, -2.2, 3.0), (8.4, 7.0, 6.2)), [(x, -2.5, 6.0, 5.0, x * 0.09, -1.0, 2.4) for x in (-5, -1.8, 1.8, 5)] + [(-2, 2.0, 6.6, 3.6, -0.2, -0.3, 2.3), (2.4, 2.0, 6.6, 3.6, 0.2, -0.3, 2.3)])
    else:
        m.add(torus_mesh(8.15, 1.15, 44, 10), cloth('#ffffff'), T(V(0, 0, 4.2)) @ R('X', -8) @ S(1, 0.97, 1.35), 'band')
        hair(m, 'bandh', o['hair'], (V(0, -0.9, 6.2), (6.8, 6.2, 3.4)), [(x, y, 8.0, 4.6, x * 0.12, y * 0.1 - 0.3, 2.2) for x, y in ((-3.4, 2), (0, 3), (3.4, 2), (-3.4, -3), (0.2, -2), (3.4, -3))])
    r.done()
    return m


# ---- brute -----------------------------------------------------------------------------------------
BRUTES = [dict(skin='#b18be0', pants='#4c5a78', kind='pads'), dict(skin='#8fa2dd', pants='#8a5a34', kind='bones')]


def brute(look, anim, t):
    o = BRUTES[look % 2]
    m = Model()
    sk, pa = skin_mat(o['skin'], mottle=0.6), cloth(o['pants'])
    r = Rig(m, anim, t, hip=11.5, hipw=5.4, footw=6.6, stride=5.4, lift=3.4, bob=1.6, sway=2.2, twist=9, lean=17, roll=5, atk_lean=14)
    r.legs(pa, mat('#3f3440', rough=0.5), r=(4.7, 3.9), l=(5.6, 5.6), shoe_size=(4.2, 5.6, 2.6), bare=(sk, sk), rag=7, yaw=16, knee=0.5)
    r.torso()

    def body():
        return [(soft_mesh(0.8, 0.85, 0.12), T(V(0, 0.5, 22.5)) @ S(13.2, 9.6, 11.0)), (soft_mesh(0.8, 0.9), T(V(0, 2.6, 15.0)) @ S(10.4, 8.6, 6.6)),
                (sphere_mesh(3), T(V(-9.6, 0, 27.5)) @ S(6.6, 6.2, 5.8)), (sphere_mesh(3), T(V(9.6, 0, 27.5)) @ S(6.6, 6.2, 5.8)), (sphere_mesh(3), T(V(0, -5.5, 29.0)) @ S(8.0, 5.4, 5.2)),
                (sphere_mesh(3), T(V(-4.8, 7.2, 24.6)) @ S(4.9, 3.0, 3.8)), (sphere_mesh(3), T(V(4.8, 7.2, 24.6)) @ S(4.9, 3.0, 3.8))]
    m.add(fused('brutebody', body, 0.8, 4), sk, None, 'body')
    m.add(skirt_mesh(10.2, 11.2, 6.0, 9, 2.6, 5, 90, 0.8), pa, T(V(0, 1.4, 13.6)) @ S(1, 0.86, 1), 'pants')
    m.add(torus_mesh(10.3, 1.3, 48, 10), leather('#6b4226'), T(V(0, 1.6, 13.4)) @ S(1, 0.86, 1), 'belt')
    m.box(V(0, 10.4, 13.4), (5.4, 1.6, 4.2), steel('#e6b83f'), 0.6, None, 'buckle')
    st = steel('#8b97aa')
    if o['kind'] == 'pads':
        for side in (-1, 1):
            m.soft(V(side * 12.4, -0.2, 30.4), (7.0, 7.2, 5.4), st, 0.8, 0.85, flat=0.75, rot=R('Y', side * 24), line='pad%d' % side)
            m.add(torus_mesh(6.7, 0.95, 40, 10), steel('#e6b83f'), T(V(side * 12.0, -0.2, 28.9)) @ R('Y', side * 24) @ S(1, 1.03, 1), 'rim%d' % side)
            for dx, dy, dz, a in ((0.5, 0, 5.0, 18), (4.6, 2.0, 2.6, 52), (4.2, -3.4, 2.8, 50)):
                spike(m, V(side * (12.6 + dx), dy, 30.4 + dz - 0.6), V(side * math.sin(math.radians(a)), dy * 0.1, math.cos(math.radians(a))), 1.9, 5.6, steel('#dbe4ee'), 'spk%d' % side)
        for a in (-1, 1):  # crossed chest straps
            m.tube([V(-a * 9.0, 5.8, 30), V(-a * 1.5, 10.6, 23.5), V(a * 7.8, 9.0, 15.5)], [1.25, 1.35, 1.25], leather('#5b3720'), 'strap')
        m.soft(V(0, 11.0, 22.4), (2.9, 1.3, 2.9), steel('#e6b83f'), 0.8, 0.9, line='medal')
    else:
        bn = bone_mat()
        for side in (-1, 1):
            for dx, dy, dz, L, a in ((0, -1, 5.0, 8.5, 20), (4.6, 0.5, 2.8, 7.4, 52), (-3.0, -4.5, 4.0, 7.4, 2)):
                spike(m, V(side * (10.6 + dx), dy, 27.6 + dz), V(side * math.sin(math.radians(a)), dy * 0.12, math.cos(math.radians(a))), 2.2, L, bn, 'spk%d' % side)
        for k in range(4):
            spike(m, V(0, -8.6 + k * 0.4, 31.5 - k * 4.6), V(0, -1, 0.9 - k * 0.25), 2.1, 7.0 - k * 0.7, bn, 'spine')
        scar(m, V(-7.0, 9.6, 26.5), V(2.0, 11.2, 20.5), 5, 0.5, '#4d2c5a', (0, -1, 0.3))
    for side in (-1, 1):
        ph = r.c * side
        if anim == 'attack':
            tgt = V(side * (9.5 - 4 * max(0, -r.atk)), 9.0 - 6 * r.atk, 24 + 18 * r.atk)
        else:
            tgt = V(side * 16.0, 4.0 - 6.4 * ph, 10.5 + 2.4 * max(0, r.s * side))
        if r.dead:
            tgt = V(side * 19, -2, 27)
        arm(m, V(side * 12.6, 0.5, 27.4), tgt, V(side * 0.9, -0.5, -0.1), pa, sk, r=(4.7, 4.6), l1=9.6, l2=9.8, cuff=0, side=side, hsize=1.95, grip='fist', hdir=V(0, 0.75, -0.65) if anim != 'attack' else None)
        el, wr = ik2(V(side * 12.6, 0.5, 27.4), tgt, 9.6, 9.8, V(side * 0.9, -0.5, -0.1))
        m.cyl(wr + (el - wr) * 0.12, wr + (el - wr) * 0.42, 5.2, 5.4, st if o['kind'] == 'pads' else leather('#6b4226'), 0.8, 'cuff%d' % side)
    r.head(V(0, 7.2, 29.0), up=20, tilt=-5, turn=4, nod=3, off=4.6)
    zombie_head(m, sk, 'b', 7.6, 7.4, 6.8, jaw=1.35, brow=1.25, ears=True)
    eye(m, V(-3.1, 6.9, 1.4), 1.95, look=(0.15, 0.2), white='#ffd23f')
    eye(m, V(3.1, 6.9, 1.4), 1.95, look=(-0.15, 0.2), white='#ffd23f')
    maw(m, 7.4, -4.4, 4.9, 1.9, 1.6, (4, 0), 'bmaw')
    for x in (-3.3, 3.3):
        spike(m, V(x, 9.2, -5.6), V(x * 0.05, 0.2, 1), 1.0, 4.2, bone_mat(), 'tusk')
    if o['kind'] == 'pads':
        m.soft(V(0, -0.8, 3.6), (8.2, 7.8, 5.8), st, 0.8, 0.9, flat=0.92, line='helm')
        m.box(V(0, 0, 8.6), (1.9, 13.6, 2.2), steel('#e6b83f'), 0.6, None, 'crest')
    else:
        hair(m, 'brh', '#3c2f55', (V(0, -2, 4.4), (6.2, 5.4, 4.2)), [(0, 3.2, 6.4, 5.0, 0, -0.5, 2.0), (0, 0, 7.0, 5.0, 0, -0.7, 2.2), (0, -3.4, 6.0, 5.0, 0, -0.9, 2.2)])
    r.done()
    return m


# ---- exploder --------------------------------------------------------------------------------------
EXPLODERS = [dict(skin='#ffa347', kind='boils'), dict(skin='#ff8354', kind='dynamite')]


def exploder(look, anim, t):
    o = EXPLODERS[look % 2]
    m = Model()
    sk = skin_mat(o['skin'], mottle=0.45, spec=0.5, rough=0.4)
    pa = cloth('#5b4a7a' if look == 0 else '#3f6d8f')
    r = Rig(m, anim, t, hip=8.4, hipw=4.2, footw=4.9, stride=4.4, lift=2.6, bob=1.4, sway=2.0, twist=8, lean=4, roll=8, atk_lean=4)
    r.legs(pa, mat('#5a4030'), r=(3.1, 2.7), l=(4.4, 4.4), shoe_size=(2.8, 4.0, 1.9), bare=(sk, sk), rag=3, yaw=20)
    r.torso()
    puff = 1 + (0.05 * r.s if r.walk else 0.09 * max(0, r.atk))

    def body():
        return [(soft_mesh(0.95, 0.95, -0.08), T(V(0, 1.0, 18.6)) @ S(12.4, 11.6, 11.8)), (sphere_mesh(3), T(V(0, 2.0, 27.0)) @ S(7.6, 7.2, 5.6))]
    m.add(fused('expbody', body, 0.7, 5), sk, T(0, 0, 18) @ S(puff) @ T(0, 0, -18), 'body')
    m.add(skirt_mesh(11.2, 11.0, 5.4, 9, 2.0, 5, 90, 0.8), pa, T(V(0, 1.0, 13.0)) @ S(1, 0.95, 1), 'pants')
    gl = glow('#ffe75a', 2.2)
    rim = mat('#c2452a', ao=0.2, rough=0.5)
    spots = [(-5.0, 10.6, 21.0, 2.7), (4.4, 11.4, 17.2, 3.2), (-0.6, 12.3, 23.6, 1.8), (9.6, 5.8, 22.6, 2.4), (-10.6, 4.2, 18.2, 2.6), (6.4, -8.6, 22.8, 2.8), (-5.8, -9.4, 19.0, 3.0), (0.4, -10.0, 25.0, 2.1), (-9.0, -3.2, 25.4, 2.0)]
    if o['kind'] == 'dynamite':
        spots = [spots[2], spots[3], spots[5], spots[7], spots[8]]
    for i, (x, f, u, q) in enumerate(spots):
        p = V(x, f, u)
        n = (p - V(0, 1.0, 18.6)).normalized()
        p = V(0, 1, 18.6) + (p - V(0, 1.0, 18.6)) * puff
        m.ball(p - n * 0.9, (q * 1.32,) * 3, rim, '~boil%d' % i, n=3)
        m.ball(p + n * 0.25, (q,) * 3, gl, '~boil%d' % i, n=3)
    if o['kind'] == 'dynamite':
        m.add(torus_mesh(12.1, 1.15, 48, 10), leather('#5b3720'), T(V(0, 1.0, 17.6)) @ S(1, 0.95, 1), 'belt')
        red = mat('#e2323a', rough=0.45, ao=0.4)
        for i in range(5):
            a = math.radians(-62 + i * 31)
            p = V(12.6 * math.sin(a), 1 + 12.0 * math.cos(a), 17.6)
            m.cyl(p - Vector((0, 0, 3.6)), p + Vector((0, 0, 3.6)), 1.9, 1.9, red, 0.4, 'dyn%d' % i)
            m.cyl(p - Vector((0, 0, 0.9)), p + Vector((0, 0, 0.9)), 2.15, 2.15, mat('#fff0c8', ao=0.2), 0.2, '~dynb%d' % i)
            m.limb(p + Vector((0, 0, 3.6)), p + Vector((0.4, 0, 5.2)), 0.35, 0.35, mat('#d8c08a', ao=0), '~fuse')
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 16.2, 5.0 + 3 * ph, 21.0 + 2.5 * r.c * side)
        if anim == 'attack':
            tgt = V(side * (15 - 3 * r.atk), 5, 24 + 9 * max(0, r.atk))
        if r.dead:
            tgt = V(side * 17, 0, 27)
        arm(m, V(side * 10.0, 1.0, 24.0), tgt, V(side * 0.3, -0.6, -1), pa, sk, r=(2.5, 2.1), l1=5.2, l2=5.4, cuff=0, side=side, hsize=1.05, spread=0.45)
    r.head(V(0, 4.4, 28.2), up=22, tilt=-6, turn=6, nod=3, off=4.4)
    zombie_head(m, sk, 'x', 7.4, 7.0, 6.6, jaw=1.25, brow=1.0)
    eye(m, V(-3.2, 6.2, 1.8), 2.6, look=(0.1, 0.4), white='#fff7c4', pupil='#7a1a10')
    eye(m, V(3.2, 6.2, 1.8), 2.1, look=(-0.2, 0.3), white='#fff7c4', pupil='#7a1a10')
    maw(m, 6.6, -3.4, 4.7, 1.9, 1.6, (3, 3), 'xmaw')
    if o['kind'] == 'dynamite':
        m.tube([V(0, -1, 7.0), V(1.4, -2, 10.4), V(-0.6, -2.4, 13.2)], [0.7, 0.6, 0.55], mat('#d8c08a', ao=0.2), '~fuse2')
        m.ball(V(-0.6, -2.4, 13.6), 1.7, glow('#ffd84a', 4), '~spark', n=3)
        for i in range(6):
            a = TAU * i / 6 + t * 3
            m.limb(V(-0.6, -2.4, 13.6), V(-0.6 + 3.4 * math.cos(a), -2.4, 13.6 + 3.4 * math.sin(a)), 0.5, 0.1, glow('#fff1a0', 5), '~spark')
    else:
        hair(m, 'exh', '#7a2f1c', None, [(-1.6, 0.6, 5.0, 4.0, -0.4, 0.1, 1.5), (0.6, 0.2, 5.4, 4.6, 0.1, -0.1, 1.5), (2.6, 0.6, 4.8, 3.8, 0.5, 0.1, 1.4)], voxel=0.4)
    r.done()
    return m


# ---- crawler ---------------------------------------------------------------------------------------
CRAWLERS = [dict(skin='#a9d68e', shirt='#e0604a', hair='#3b2c22'), dict(skin='#8fcfb4', shirt='#f0b23c', hair=None)]


def crawler(look, anim, t):
    o = CRAWLERS[look % 2]
    m = Model()
    sk, sh = skin_mat(o['skin']), cloth(o['shirt'])
    r = Rig(m, anim, t, lean=0)
    c, s = math.cos(TAU * t) * r.walk, math.sin(TAU * t) * r.walk
    yawb = 9 * c
    m.push(T(0, 0, 0.8 * abs(s)) @ R('Z', yawb) @ R('Y', -7 * s))
    # torso along the ground: chest forward, waist torn off behind
    m.soft(V(0, 1.0, 6.6), (6.6, 7.4, 4.9), sh, 0.8, 0.8, line='body')
    m.add(skirt_mesh(5.0, 5.9, 4.4, 8, 3.0, 9 + look, 80, 0.6), sh, T(V(0, -4.6, 5.8)) @ R('X', -86) @ S(1.1, 0.78, 1), 'body')
    m.soft(V(0, -5.2, 5.2), (4.6, 2.6, 3.4), mat('#a8303c', rough=0.35, spec=0.5), 0.8, 0.8, line='meat')
    bn = bone_mat()
    for k in range(5):  # a wagging cartoon backbone
        x = math.sin(k * 0.55 + TAU * t) * k * 0.55 * r.walk
        q = V(x, -7.4 - k * 2.3, 4.2 - k * 0.42)
        m.soft(q, (1.75 - k * 0.12, 1.25, 1.5), bn, 0.7, 0.7, line='sp%d' % k)
        for a in (-1, 1):
            m.limb(q, q + V(a * (2.4 - k * 0.25), -0.5, 0.4), 0.55, 0.35, bn, 'sp%d' % k)
    for side in (-1, 1):
        ph = TAU * t + (0 if side > 0 else math.pi)
        f = 12.0 + 4.6 * math.cos(ph) * r.walk
        u = 1.6 + 5.4 * max(0, -math.sin(ph)) * r.walk
        tgt = V(side * 8.4, f, u)
        if anim == 'attack':
            k = r.atk if side > 0 else r.atk * 0.4
            tgt = V(side * (7.5 - 2 * max(0, -k)), 11.5 - 3.0 * k, 5.5 + 10 * max(-0.4, k))
        if r.dead:
            tgt = V(side * 13, 6 + side * 5, 2)
        arm(m, V(side * 6.4, 3.6, 7.6), tgt, V(side * 1.0, -0.4, 0.9), sh, sk, r=(2.3, 1.9), l1=6.0, l2=6.4, cuff=0.6, side=side, hsize=1.12, spread=0.42, curl=0.3,
            hdir=V(-side * 0.12, 1, -0.35), claws=bn, claw_len=1.8)
    m.push(T(V(0, 6.6, 9.6)) @ R('X', (-6 if r.dead else -26) - 8 * r.atk - 4 * c) @ R('Y', 10 * s - 6) @ T(0, 0, 4.4))
    zombie_head(m, sk, 'c', 7.6, 7.2, 7.0, jaw=1.1, jaw_drop=0.05)
    eye(m, V(-3.1, 6.4, 1.4), 2.45, look=(0.15, 0.3))
    eye(m, V(3.1, 6.4, 1.4), 2.75, look=(-0.15, 0.35))
    maw(m, 7.0, -4.2, 3.7, 2.1, 1.6, (3, 2), 'cmaw')
    if o['hair']:
        hair(m, 'crh', o['hair'], (V(0, -3.0, 2.6), (7.9, 6.0, 5.6)), [(-4, -5, 3.6, 5.2, -0.4, -1.0, 2.4), (0, -6, 3.8, 5.6, 0, -1.0, 2.6), (4, -5, 3.6, 5.2, 0.4, -1.0, 2.4), (-2.6, 1.4, 6.0, 3.4, -0.2, 0.8, 2.0), (2.2, 1.4, 6.0, 3.4, 0.3, 0.8, 2.0)])
    else:
        scar(m, V(-4.0, 2.8, 7.4), V(3.8, 3.6, 7.0), 5, 0.4, '#3f6b5e', (0, 0, 1))
        m.soft(V(4.2, -2.6, 5.8), (2.6, 2.4, 1.4), mat('#ff9dbb', rough=0.35, spec=0.6), 0.9, 0.9, line='~brain')
    m.pop()
    m.pop()
    return m


# ---- shielder --------------------------------------------------------------------------------------
def shielder(look, anim, t):
    m = Model()
    sk = skin_mat('#a5d09a' if look == 0 else '#c4d68a')
    navy = cloth('#2f4a7d' if look == 0 else '#7b4b32')
    pa = cloth('#2b3550' if look == 0 else '#46617f')
    r = Rig(m, anim, t, hip=10.6, hipw=3.9, footw=4.7, stride=4.4, lift=2.6, bob=1.0, sway=1.0, twist=4, lean=10, atk_lean=-8)
    r.legs(pa, mat('#23283a', rough=0.45), r=(3.5, 3.0), l=(5.4, 5.4), shoe_size=(3.2, 4.8, 2.3))
    r.torso()
    m.soft((0, 0, 17.8), (8.7, 6.4, 7.8), navy, 0.7, 0.76, taper=0.1, line='body')
    if look == 0:  # riot vest
        v = mat('#3b4354', rough=0.6, wear=0.4)
        m.soft(V(0, 0.3, 18.0), (8.0, 7.0, 6.2), v, 0.5, 0.6, taper=0.06, line='vest')
        for x in (-3.9, 0, 3.9):
            m.box(V(x, 6.9, 13.8), (3.0, 1.8, 3.4), v, 0.5, None, 'pch%d' % x)
        m.box(V(3.6, 6.9, 20.6), (3.0, 0.9, 1.7), mat('#ffd257', metal=0.2), 0.3, None, '~badge')
    else:
        m.soft(V(0, 0.4, 13.0), (8.4, 6.6, 4.4), pa, 0.6, 0.75, line='bib')
        m.box(V(0, 6.0, 17.0), (8, 1.2, 5.6), pa, 0.6, None, 'bib')
    # free hand
    ph = r.c
    tgt = V(-12.2, 2.0 - 4 * ph, 13.5) if anim == 'walk' else V(-11 + 3 * r.atk, 8 - 5 * r.atk, 20 + 8 * r.atk)
    if r.dead:
        tgt = dead_reach(-1, 13)
    arm(m, V(-9.0, 0.4, 22.4), tgt, V(-0.7, -0.6, -0.8), navy, sk, r=(2.8, 2.3), l1=6.6, l2=6.8, cuff=1.4, side=-1, hsize=1.12, torn=look == 1)
    # shield arm
    push = 11.0 + 0.8 * r.s - 3.0 * max(0, r.atk) + 6.0 * max(0, -r.atk)
    sc = V(5.0, push, 16.6 + 0.6 * r.s)
    tilt = -7
    if r.dead:
        sc, tilt = V(12.5, 5, 21), 60
    arm(m, V(9.0, 0.4, 22.4), sc + V(0.5, -1.6, 1.0), V(1, -0.6, -0.6), navy, sk, r=(2.8, 2.3), l1=6.6, l2=6.8, cuff=1.4, side=1, hsize=1.1, torn=look == 1)
    m.push(T(sc) @ R('Z', 12) @ R('X', tilt))
    if look == 0:
        st = steel('#a9b6c9')
        pts = [(-8.2, -11), (8.2, -11), (9.2, -8), (9.2, 9), (6.5, 12.4), (-6.5, 12.4), (-9.2, 9), (-9.2, -8)]
        m.prism(pts, 1.7, st, T(V(0, 0, 0)) @ R('X', 90), 0.6, 'shield')
        for z, hh in ((-7.6, 1.6), (0.4, 1.4)):
            m.box(V(0, 1.6, z), (17.4, 1.2, hh), steel('#7d8aa0'), 0.4, None, 'bar%d' % z)
        m.box(V(0, 1.7, 7.0), (12.4, 1.1, 3.4), mat('#24344f', rough=0.15, spec=0.8, ao=0.1), 0.6, None, 'slit')
        m.box(V(-3.2, 2.2, 7.6), (3.6, 0.6, 0.7), glow('#bfe4ff', 0.9), 0.2, R('Y', -24), '~gl')
        for x in (-7.2, 7.2):
            for z in (-9.4, 3.4, 10.0):
                m.ball(V(x, 1.8, z), 0.85, steel('#dfe7f2'), '~bolt', n=3)
        m.soft(V(3.6, 1.4, -3.8), (2.6, 0.7, 2.0), steel('#6e7a8e'), 0.9, 0.9, line='~dent')
        m.prism([(-5.6, -5.2), (-3.4, -5.2), (-0.6, -1.2), (-2.8, -1.2)], 0.6, mat('#ffd257', ao=0), T(V(0, 1.7, 0)) @ R('X', 90), 0.1, '~stripe')
    else:  # a torn-off car door
        red = mat('#e5473d', rough=0.25, spec=0.6, coat=0.5, wear=0.5, ao=0.4)
        m.prism([(-9.6, -11), (8.6, -11), (9.8, -8), (9.8, 1.6), (-9.8, 1.6), (-9.8, -10)], 2.1, red, R('X', 90), 0.7, 'door')
        for a, b in (((-9.0, 1.0), (-6.8, 11.6)), ((-6.8, 11.6), (5.6, 11.6)), ((5.6, 11.6), (9.0, 1.0))):
            m.limb(V(a[0], 1.0, a[1]), V(b[0], 1.0, b[1]), 1.15, 1.15, red, 'door')
        m.prism([(-7.8, 1.4), (-6.2, 10.6), (5.0, 10.6), (7.8, 1.4)], 0.6, mat('#a8dcf2', rough=0.1, spec=0.9, ao=0, alpha=0.62), T(V(0, 0.7, 0)) @ R('X', 90), 0.1, 'glass')
        m.box(V(-5.4, 2.7, -1.2), (4.4, 1.2, 1.3), steel('#dfe7f2'), 0.4, None, 'handle')
        m.box(V(0, 2.3, -6.0), (19.0, 0.9, 1.4), mat('#fff3dc', ao=0.2), 0.3, None, '~trim')
    m.pop()
    r.head(V(0, 2.0, 25.0), up=22, tilt=-5, turn=4)
    zombie_head(m, sk, 's', 8.0, 7.6, 7.6)
    eye(m, V(-3.4, 6.7, 1.2), 2.4, look=(0.15, 0.3))
    eye(m, V(3.4, 6.7, 1.2), 2.4, look=(-0.15, 0.3))
    maw(m, 7.0, -4.4, 3.8, 1.8, 1.6, (3, 2), 'smaw')
    if look == 0:
        hm = mat('#2f3b56', rough=0.3, spec=0.6, coat=0.4, wear=0.3)
        m.soft(V(0, -0.8, 2.6), (9.6, 9.0, 8.2), hm, 0.85, 0.92, flat=0.86, line='helm')
        m.soft(V(0, 1.4, 5.0), (9.2, 8.6, 3.0), mat('#9fd4f5', rough=0.08, spec=0.9, ao=0, alpha=0.75), 0.7, 0.9, rot=R('X', 16), line='visor')
        m.box(V(0, -0.5, 10.6), (2.2, 10.5, 1.3), mat('#ffd257'), 0.4, None, '~stripeh')
    else:  # a cooking pot does the job too
        st = steel('#b7c1cf')
        m.add(cyl_mesh(8.9, 8.4, 7.2, 0.9, 40), st, T(V(0, -0.6, 2.4)), 'helm')
        m.add(torus_mesh(8.9, 0.8, 44, 10), st, T(V(0, -0.6, 3.0)), 'rim')
        m.limb(V(8.4, -1.2, 7.4), V(16.0, -4.2, 8.6), 1.1, 1.3, mat('#3a3340'), 'pothandle')
    r.done()
    return m


# ---- splitter --------------------------------------------------------------------------------------
def splitter(look, anim, t):
    m = Model()
    base = '#e59ad0' if look == 0 else '#f0a08a'
    sk = skin_mat(base, mottle=0.6, spec=0.5, rough=0.42)
    pa = cloth('#5b5f8f' if look == 0 else '#5f7a4a')
    r = Rig(m, anim, t, hip=9.4, hipw=4.8, footw=5.8, stride=4.6, lift=2.6, bob=1.4, sway=2.4, twist=7, lean=8, roll=7, atk_lean=8)
    r.legs(pa, mat('#4a3a40'), r=(3.9, 3.3), l=(4.8, 4.8), shoe_size=(3.4, 4.6, 2.1), bare=(sk, sk), rag=4, yaw=18)
    r.torso()
    wob = 0.6 * r.s

    def body():
        return [(soft_mesh(0.92, 0.95, -0.05), T(V(0, 1.4, 20.4)) @ S(12.6, 10.8, 12.0)), (sphere_mesh(3), T(V(-8.0, 5.4, 26.0)) @ S(5.6, 5.2, 5.2)), (sphere_mesh(3), T(V(9.2, 3.6, 20.4)) @ S(5.8, 5.8, 5.8)),
                (sphere_mesh(3), T(V(-5.2, 8.6, 15.8)) @ S(6.0, 5.0, 5.4)), (sphere_mesh(3), T(V(3.0, -7.0, 27.4)) @ S(7.0, 5.6, 5.8)), (sphere_mesh(3), T(V(-6.4, -6.6, 19.8)) @ S(5.8, 5.2, 5.6))]
    m.add(fused('splitbody%d' % look, body, 0.75, 3), sk, T(wob, 0, 0), 'body')
    m.add(skirt_mesh(10.8, 10.8, 5.2, 9, 2.2, 5, 90, 0.8), pa, T(V(0, 1.2, 13.4)) @ S(1, 0.9, 1), 'pants')
    # little ones pushing out from under the skin
    dk = skin_mat(dark(base, 0.12))
    for i, (x, f, u, q, n) in enumerate(((-5.4, 13.2, 16.2, 1.0, V(-0.25, 1, 0.12)), (9.8, 9.0, 21.2, 0.95, V(0.75, 0.9, 0.2)), (4.6, -12.4, 27.4, 0.9, V(0.25, -1, 0.3)), (-10.0, 9.4, 27.0, 0.8, V(-0.8, 0.9, 0.35)))):
        n = n.normalized()
        p = V(x + wob, f, u)
        m.push(T(p) @ Vector((0, -1, 0)).rotation_difference(n).to_matrix().to_4x4() @ S(q))
        m.soft((0, 0, 0), (4.3, 2.4, 4.0), dk, 0.9, 0.9, line='bud%d' % i)
        eye(m, V(-1.6, 1.9, 0.9), 1.3, look=(0.1, 0.2), socket='#7a3560', white='#fff06a')
        eye(m, V(1.6, 1.9, 0.9), 1.3, look=(-0.1, 0.2), socket='#7a3560', white='#fff06a')
        m.soft(V(0, 2.2, -1.7), (1.9, 0.8, 0.9), mat(MAW, ao=0), 0.7, 0.8, line='~bm%d' % i)
        m.pop()
    for sx in (-1, 1):  # stretched seams about to burst
        m.tube([V(1.2 + sx * 0.4, 12.2, 26.4), V(1.6 - sx * 0.4, 13.0, 22.6), V(1.0 + sx * 0.3, 12.6, 18.6)], [0.45] * 3, mat('#a3265c', ao=0, emit=0.2), '~seam')
    for k in range(4):
        m.limb(V(-0.4, 12.6 - 0.1 * k, 25.6 - k * 2.0), V(3.0, 12.6 - 0.1 * k, 25.2 - k * 2.0), 0.35, 0.35, ink_mat('#5b2346'), '~seam')
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 11.0, 11.5 + 2 * ph, 21.0 + 2 * r.c * side)
        if anim == 'attack':
            tgt = V(side * 8.0, 12.5 - 7 * r.atk, 23 + 11 * r.atk)
        if r.dead:
            tgt = V(side * 18, 0, 30 + side * 3)
        arm(m, V(side * 11.4, 1.6, 26.4), tgt, V(side * 0.9, -0.4, -0.7), pa, sk, r=(3.3, 2.7), l1=6.8, l2=7.0, cuff=0, side=side, hsize=1.35, spread=0.4)
    r.head(V(0, 5.2, 30.2), up=20, tilt=7, turn=5, off=4.8)
    zombie_head(m, sk, 'sp', 7.8, 7.2, 6.9, jaw=1.15)
    eye(m, V(-3.3, 6.4, 1.4), 2.7, look=(0.15, 0.35))
    eye(m, V(3.4, 6.5, 1.2), 2.0, look=(-0.1, 0.35))
    maw(m, 6.9, -3.9, 4.2, 2.1, 1.6, (3, 2), 'spmaw')
    if look == 0:
        hair(m, 'sph', '#5a2d6e', (V(0, -3, 3.0), (7.6, 5.2, 5.0)), [(-5, -2, 4.6, 4.4, -0.8, -0.2, 2.1), (0, 0, 6.4, 4.4, 0.1, 0.3, 2.2), (5, -2, 4.6, 4.4, 0.8, -0.2, 2.1)])
    else:
        m.soft(V(0, -0.6, 4.4), (8.2, 7.8, 4.6), cloth('#4f7fae'), 0.8, 0.9, flat=0.95, line='cap')
        m.soft(V(0, 7.2, 4.6), (5.6, 4.6, 0.9), cloth('#3a6290'), 0.7, 0.9, rot=R('X', 8), line='brim')
    r.done()
    return m


# ---- spitter ---------------------------------------------------------------------------------------
def spitter(look, anim, t):
    m = Model()
    base = '#c9e04f' if look == 0 else '#7fd98a'
    sk = skin_mat(base, mottle=0.6)
    sh = cloth('#6d7f3a' if look == 0 else '#c46a3a')
    pa = cloth('#5a5040')
    r = Rig(m, anim, t, hip=9.8, hipw=3.4, footw=4.0, stride=4.8, lift=2.8, bob=1.1, sway=1.5, twist=7, lean=25, atk_lean=-16)
    r.legs(pa, mat('#4a3a30'), r=(2.8, 2.3), l=(5.2, 5.2), bare=(sk, sk), rag=5)
    r.torso()
    m.soft((0, 0, 16.8), (6.9, 5.4, 6.8), sh, 0.74, 0.8, taper=0.06, line='body')
    m.add(skirt_mesh(6.4, 7.3, 4.2, 8, 2.4, 41 + look, 80, 0.6), sh, T(0, 0, 12.8) @ S(1, 0.78, 1), 'body')
    acid = mat('#a8ff3a', rough=0.12, spec=0.8, emit=1.0, emit_color='#7fe01f', ao=0.3)
    # tanks of acid swelling out of the back
    for i, (x, f, u, q) in enumerate(((-3.2, -5.2, 20.6, 3.9), (3.4, -4.8, 19.2, 3.5), (0.2, -6.0, 15.2, 3.3))):
        m.ball(V(x, f, u), q, acid, 'sac%d' % i)
        m.add(torus_mesh(q * 0.96, 0.55, 28, 8), sk, T(V(x, f + 1.0, u)) @ R('X', 70), '~sr%d' % i)
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 7.4, 8.6 + 2 * ph, 15.4 + 2.4 * r.c * side)
        if anim == 'attack':
            tgt = V(side * (10 + 2 * r.atk), 3 - 5 * r.atk, 17 + 3 * r.atk)
        if r.dead:
            tgt = dead_reach(side, 11)
        arm(m, V(side * 7.0, 0.4, 20.8), tgt, V(side * 0.8, -0.5, -0.6), sh, sk, r=(2.1, 1.7), l1=6.2, l2=6.2, cuff=0.5, side=side, hsize=0.98, spread=0.4)
    sw = 1 + (0.22 * max(0, r.atk) - 0.18 * max(0, -r.atk) if anim == 'attack' else 0.05 * r.s)
    r.head(V(0, 4.6, 22.8), up=30, tilt=-6, turn=6, nod=4, atk=24, off=6.6)
    # throat sac
    m.ball(V(0, 4.6, -7.4), (6.0 * sw, 5.0 * sw, 5.4 * sw), acid, 'throat')
    for a in (-1, 0, 1):
        m.tube([V(a * 2.6 * sw, 4.6 + 4.2 * sw, -4.6), V(a * 3.1 * sw, 4.6 + 5.1 * sw, -7.4), V(a * 2.2 * sw, 4.6 + 3.9 * sw, -10.8)], [0.4, 0.5, 0.3], mat('#5da81e', ao=0), '~vein')
    drop = 0.12 + 0.35 * max(0, -r.atk)
    zombie_head(m, sk, 'spt', 8.0, 7.6, 6.8, jaw=1.3, jaw_drop=0.12)
    eye(m, V(-4.4, 5.0, 4.2), 2.9, look=(0.15, 0.15), socket=base, white='#fff3a6', pupil='#2b1d10')
    eye(m, V(4.4, 5.0, 4.2), 2.9, look=(-0.15, 0.15), socket=base, white='#fff3a6', pupil='#2b1d10')
    maw(m, 7.0, -3.4 - drop * 4, 5.2, 2.2 + drop * 5, 1.8, (4, 0), 'spit', col='#2f5a10')
    m.soft(V(0, 8.0, -4.8 - drop * 6), (3.4, 1.4, 1.3), acid, 0.9, 0.9, line='~drool')
    for x, L in ((-2.4, 3.4), (0.6, 5.0), (2.9, 2.6)):
        m.tube([V(x, 8.9, -5.0 - drop * 6), V(x, 9.2, -5.0 - drop * 6 - L * 0.6), V(x, 9.2, -5.0 - drop * 6 - L)], [0.7, 0.45, 0.85], acid, '~drool')
    if look == 1:
        for x in (-2.6, 0, 2.6):
            spike(m, V(x, -2, 6.0), V(x * 0.12, -0.6, 1), 1.5, 4.6, mat('#e8593f'), 'crest')
    r.done()
    return m


# ---- screamer --------------------------------------------------------------------------------------
def screamer(look, anim, t):
    m = Model()
    sk = skin_mat('#cfe0f5' if look == 0 else '#e6d3f0', mottle=0.3)
    dr = cloth('#f4f1fa' if look == 0 else '#c9485e')
    r = Rig(m, anim, t, hip=10.2, hipw=2.7, footw=2.9, stride=3.6, lift=2.2, bob=1.4, sway=1.2, twist=6, lean=7, atk_lean=-10)
    r.legs(sk, None, r=(2.1, 1.7), l=(5.2, 5.2), shoe_size=(2.1, 3.6, 1.8), bare=(sk, sk))
    r.torso()
    m.soft((0, 0, 18.6), (5.8, 4.4, 6.2), dr, 0.76, 0.85, taper=0.08, line='dress')
    m.add(skirt_mesh(4.7, 9.4, 12.2, 11, 4.2, 21 + look, 110, 0.7), dr, T(0, 0, 17.6) @ R('Y', 2.5 * r.s) @ S(1, 0.86, 1), 'dress')
    m.add(torus_mesh(4.9, 0.85, 36, 8), cloth('#8fa7d8' if look == 0 else '#3a2438'), T(0, 0, 16.4) @ S(1, 0.86, 1), 'sash')
    for side in (-1, 1):
        ph = r.s * side
        tgt = V(side * 9.4, 4.4 + 2.4 * ph, 12.6)
        hd = V(side * 0.2, 0.5, -1)
        if anim == 'attack':  # hands thrown up beside the head
            k = max(0, 1 - abs(t - 0.5) * 1.6)
            tgt = V(side * (9.4 + 1.6 * k), 4.4 + 1.5 * k, 12.6 + 21 * k)
            hd = V(side * 0.35, 0.3, -1 + 2.2 * k)
        if r.dead:
            tgt, hd = dead_reach(side, 11), None
        arm(m, V(side * 6.0, 0, 22.8), tgt, V(side * 1, -0.5, -0.3), dr, sk, r=(1.8, 1.45), l1=6.4, l2=6.6, cuff=0.7, side=side, hsize=0.95, spread=0.42, curl=0.18, hdir=hd, claws=mat('#2f2540'), claw_len=2.6)
    scream = max(0, 1 - abs(t - 0.5) * 1.7) if anim == 'attack' else 0.16
    hc = '#2b2140' if look == 0 else '#1e2f3a'
    sway = 2.0 * r.s
    r.head(V(0, 1.4, 25.4), up=22, tilt=-6, turn=5, atk=-12, off=7.0)
    zombie_head(m, sk, 'scr%d' % round(scream * 4), 7.7, 7.2, 8.0, jaw=0.95, brow=0.7, ears=False, jaw_drop=0.05 + 0.3 * scream)
    for x in (-3.3, 3.3):  # hollow eyes with pin-prick glows
        m.soft(V(x, 6.0, 2.1), (2.9, 1.7, 3.3), mat('#1f1430', ao=0), 0.9, 0.9, line='~hollow')
        if r.dead:
            for a in (-1, 1):
                m.limb(V(x - 1.2 * a, 7.6, 1.0), V(x + 1.2 * a, 7.6, 3.4), 0.4, 0.4, mat('#cfe0f5', ao=0), '~pin')
        else:
            m.ball(V(x * 0.94, 7.5, 2.0), 1.05, glow('#ff4f6d' if look else '#7fe9ff', 3), '~pin', n=3)
    maw(m, 6.6, -4.4 - 2.4 * scream, 2.9 + 1.2 * scream, 2.6 + 4.2 * scream, 1.8, (2, 2), 'scrm', col='#2a0f28')
    # long hair: a cap and heavy strands
    strands = [(-6.6, -1.6, 3.0), (-5.0, -5.0, 3.4), (-1.8, -6.6, 3.8), (1.8, -6.6, 3.8), (5.0, -5.0, 3.4), (6.6, -1.6, 3.0)]
    hm = hair_mat(hc)

    def cap():
        parts = [(soft_mesh(0.86, 0.92), T(V(0, -1.4, 2.6)) @ S(8.8, 7.8, 8.0))]
        for x in (-1, 1):
            parts.append((tube_mesh([(x * 0.6, -6.6, 9.0), (x * 4.6, -7.2, 7.2), (x * 7.8, -4.6, 1.2), (x * 7.6, -3.6, -7.0)], [2.0, 2.5, 2.5, 0.8], 12), Matrix.Identity(4)))
        return parts
    m.add(fused('scrcap', cap, 0.6, 4), hm, None, 'hair')
    for i, (x, f, q) in enumerate(strands):
        k = math.sin(TAU * t + i) * 1.2 * r.walk
        L = 17 if look == 0 else 12
        m.tube([V(x, f, 2), V(x * 1.12 - sway * 0.2, f - 1.4, -L * 0.4), V(x * 1.05 - sway * 0.5 + k * 0.4, f - 1.6, -L * 0.75), V(x * 0.95 - sway + k, f - 1.0, -L)], [q, q * 0.95, q * 0.75, 0.3], hm, 'hair')
    if look == 1:
        fl = mat('#ffd257', ao=0.2)
        for i in range(5):
            a = TAU * i / 5
            m.ball(V(6.4 + 1.5 * math.cos(a), 4.4, 6.0 + 1.5 * math.sin(a)), 1.1, mat('#ff7fa8', ao=0.2), '~flower', n=3)
        m.ball(V(6.4, 5.2, 6.0), 1.0, fl, '~flower', n=3)
    r.done()
    return m


# ---- leaper ----------------------------------------------------------------------------------------
def leaper(look, anim, t):
    m = Model()
    base = '#6fc7c2' if look == 0 else '#d8a45a'
    sk = skin_mat(base, mottle=0.7)
    bk = skin_mat(dark(base, 0.22), mottle=0.5)
    r = Rig(m, anim, t, lean=0)
    c, s = math.cos(TAU * t) * r.walk, math.sin(TAU * t) * r.walk
    leap = 0
    if anim == 'attack':
        leap = [0, 0][0] + max(0, min(1, (t - 0.25) / 0.3)) * (1 if t < 0.75 else (1 - t) / 0.25)
    pitch = 8 * s - 12 * leap + (10 if anim == 'attack' and t < 0.3 else 0)
    z = 9.4 + 2.2 * max(0, c) + 8 * leap - (2.0 if anim == 'attack' and t < 0.3 else 0)
    m.push(T(0, 0, z) @ R('X', pitch))

    def body():
        return [(soft_mesh(0.85, 0.9), T(V(0, 4.0, 3.6)) @ S(6.4, 6.6, 5.4)), (soft_mesh(0.85, 0.9), T(V(0, -5.0, 2.4)) @ S(5.0, 6.0, 4.6)), (sphere_mesh(3), T(V(-5.4, 5.6, 4.4)) @ S(3.4, 3.4, 3.2)), (sphere_mesh(3), T(V(5.4, 5.6, 4.4)) @ S(3.4, 3.4, 3.2))]
    m.add(fused('leapbody', body, 0.6, 4), sk, None, 'body')
    m.add(skirt_mesh(4.9, 5.8, 3.6, 7, 2.0, 3, 80, 0.6), cloth('#4a3f63' if look == 0 else '#3f5a63'), T(V(0, -7.6, 1.6)) @ R('X', -38) @ S(1.05, 0.95, 1), 'cloth')
    bn = bone_mat()
    for k in range(5):
        spike(m, V(0, 7.4 - k * 3.8, 8.2 - abs(k - 1.4) * 0.5), V(0, -0.75, 1), 1.5, 5.6 - abs(k - 1.5) * 0.6, bn, 'spine')
    ap = z
    for side in (-1, 1):
        # front limbs reach together, the back ones push
        f = 13.5 + 6.0 * c + 7 * leap
        u = -ap + 1.6 + 4.6 * max(0, s) + 7 * leap
        tgt = V(side * (8.6 - 1.5 * leap), f, u)
        if anim == 'attack' and t < 0.3:
            tgt = V(side * 9.5, 9.5, -ap + 1.6)
        if r.dead:
            tgt = V(side * 14, 8 + side * 3, -ap + 2)
        arm(m, V(side * 6.0, 6.2, 4.6), tgt, V(side * 1, -0.6, 0.6), None, sk, r=(2.5, 1.9), l1=7.6, l2=7.8, cuff=0, side=side, hsize=1.12, spread=0.45, curl=0.2, hdir=V(-side * 0.05, 1, -0.3 + 0.3 * leap), claws=bn, claw_len=3.8)
        bf = -4.0 - 7.0 * c - 8 * leap
        bu = -ap + 0.4 + 3.6 * max(0, -s) + 3 * leap
        ft = V(side * 7.4, bf, bu)
        if r.dead:
            ft = V(side * 9, -12, -ap + 0.4)
        leg(m, V(side * 4.0, -7.0, 2.0), ft, V(side * 0.9, 1, 0.9), sk, None, (3.4, 2.0), 7.4, 7.6, (2.3, 4.4, 1.9), yaw=side * 12, bare=sk)
    m.push(T(V(0, 9.4, 6.2)) @ R('X', -20 - 10 * leap - 4 * s) @ T(V(0, 2.0, 2.6)))
    zombie_head(m, sk, 'lp', 7.0, 7.2, 5.9, jaw=1.3, brow=1.2, ears=False, jaw_drop=0.1 + 0.15 * (leap > 0.5))
    for sd in (-1, 1):
        horn(m, [V(sd * 6.0, -1.0, 1.6), V(sd * 9.4, -3.6, 4.0), V(sd * 10.6, -7.4, 7.4)], 1.7, bk, 'ear%d' % sd)
    eye(m, V(-3.0, 5.8, 1.9), 2.2, look=(0.2, 0.15), white='#ffe14a', pupil='#1b1220')
    eye(m, V(3.0, 5.8, 1.9), 2.2, look=(-0.2, 0.15), white='#ffe14a', pupil='#1b1220')
    maw(m, 6.6, -3.0, 4.6, 1.9, 1.7, (0, 0), 'lpm')
    fangs(m, 8.2, -1.8, 3.2, n=4, size=0.75)
    fangs(m, 8.0, -4.8, 2.6, n=3, size=0.65, up=False)
    m.pop()
    m.pop()
    return m


TYPES = {
    'walker': (walker, 4), 'runner': (runner, 3), 'brute': (brute, 2), 'exploder': (exploder, 2), 'crawler': (crawler, 2), 'shielder': (shielder, 2),
    'splitter': (splitter, 2), 'spitter': (spitter, 2), 'screamer': (screamer, 2), 'leaper': (leaper, 2),
}

import natives  # the special ones of the snow, desert and city maps
TYPES.update(natives.TYPES)
