"""Raiders: hostile survivors with rifles, dressed in fixed colours."""
import people
from bodies import *

LOOKS = [
    dict(shirt='#7c6a4a', skin='#e8b68a', hair='#2f2a33', pants='#4c4436', boots='#3a2c24'),
    dict(shirt='#3d3a48', skin='#c98f5f', hair='#ff4b3e', pants='#5b4a3a', boots='#3a2c24'),
    dict(shirt='#6b3f3a', skin='#f0c79c', hair='#3a2a20', pants='#3f4a52', boots='#2e2622'),
]


def raider(look, anim, t):
    o = LOOKS[look % 3]
    m = Model()
    people.WARD = o
    try:
        red = cloth('#e2383f', mottle=0.2)
        dead = anim == 'dead'
        m.dead = dead
        s = math.sin(TAU * t) if anim == 'walk' else 0
        kick = {0.18: 0.0, 0.4: 3.2, 0.56: 1.8, 0.8: 0.6}.get(t, 0.0) if anim == 'attack' else 0
        m.merge(people.legs('run' if anim == 'walk' else 'flat' if dead else 'idle', t, o['pants'], o['boots']))
        m.push(T(0, 0, 0.9 * abs(s)) @ R('Y', -2.5 * s))
        m.merge(people.upper('flat' if dead else 'assault_rifle', 0, kick=kick, pack=look != 1))
        if look == 0:  # bandolier
            m.tube([V(-6.2, 4.6, 23.0), V(-0.6, 7.0, 18.0), V(5.8, 5.0, 12.6)], [1.35, 1.45, 1.35], leather('#6b4226'), 'bando')
            for i in range(4):
                p = V(-4.6, 6.0, 21.6).lerp(V(4.4, 6.2, 13.8), i / 3) + V(0, 1.2, 0)
                m.limb(p + V(0.7, 0, 0.9), p - V(0.7, 0, 0.9), 0.75, 0.75, steel('#ffcf4a'), '~shell')
        elif look == 1:  # a car tyre as a shoulder pad
            m.add(torus_mesh(4.4, 2.3, 34, 14), mat('#2f3340', rough=0.8, ao=0.4, wear=0.5), T(V(9.0, 0, 23.4)) @ R('Y', 38), 'tyre')
            for a in range(5):
                q = R('Y', 38) @ Vector((4.4 * math.cos(TAU * a / 5), 4.4 * math.sin(TAU * a / 5), 1.8))
                spike(m, V(9.0, 0, 23.4) + q, q + Vector((0, 0, 3)), 1.0, 3.0, steel('#dfe8f4'), 'tspk')
        else:
            m.soft(V(0, 0.8, 23.4), (9.2, 7.0, 3.2), cloth('#8a4a40'), 0.75, 0.85, line='cape')
        people.head_frame(m)
        if dead:
            m.stack[-1] = m.stack[-1] @ R('X', 16)
        people.skull(m, people.skin_t())
        for sx in (-1, 1):
            if look != 2:
                eye(m, V(sx * 3.5, 7.1, 1.3), 2.2, look=(-sx * 0.15, 0.15), white='#ffffff', pupil='#2a1a14', socket=None, glow_k=0.35)
                m.limb(V(sx * 1.2, 9.0, 2.6), V(sx * 5.8, 7.0, 4.8), 0.85, 0.7, ink_mat('#2f2a33'), '~brow')
        if look == 0:
            m.soft(V(0, 1.8, -4.0), (8.3, 7.7, 4.6), red, 0.75, 0.88, line='mask')
            m.prism([(-5.4, 0), (5.4, 0), (0, -6.4)], 1.2, red, T(V(0, 8.4, -5.4)) @ R('X', 82), 0.4, 'maskt')
            cp = cloth('#4f5a3c', mottle=0.3)
            m.soft(V(0, -0.8, 3.8), (9.8, 9.2, 7.0), cp, 0.85, 0.94, flat=0.95, line='cap')
            m.prism([(-7.4, 0), (7.4, 0), (6.4, -5.2), (3.6, -7.2), (-3.6, -7.2), (-6.4, -5.2)], 1.3, cloth('#3a4430'), T(V(0, 7.0, 3.6)) @ R('X', 6), 0.5, 'brim')
        elif look == 1:
            m.soft(V(0, 1.8, -4.0), (8.3, 7.7, 4.4), red, 0.75, 0.88, line='mask')
            hair(m, 'raidmo', o['hair'], None, [(0, 5.6 - k * 2.7, 6.6 + 1.4 * math.sin(k * 0.62 + 0.3), 8.6 - 0.5 * abs(k - 2), 0, -0.2 - 0.05 * k, 2.6) for k in range(6)], voxel=0.45)
            m.add(torus_mesh(8.9, 0.8, 46, 8), leather('#3a2c24'), T(V(0, -0.2, 5.4)) @ R('X', -12) @ S(1, 0.95, 1), 'gstrap')
            for sx in (-1, 1):  # goggles pushed up on the forehead
                m.cyl(V(sx * 3.3, 6.0, 6.8), V(sx * 3.5, 8.6, 7.4), 2.7, 2.7, leather('#3a2c24'), 0.5, 'gog%d' % sx)
                m.ball(V(sx * 3.5, 8.7, 7.4), (2.0, 0.5, 2.0), glow('#ffb03a', 0.9), '~gl%d' % sx, n=3)
        else:
            hd = cloth('#8a4a40', mottle=0.3)

            def hood():
                return [(soft_mesh(0.86, 0.9), T(V(0, -2.0, 1.6)) @ S(10.2, 8.8, 10.0)), (torus_mesh(8.2, 1.9, 40, 10), T(V(0, 3.6, 1.2)) @ R('X', 78) @ S(1, 1.05, 1)), (sphere_mesh(3), T(V(0, -7.6, -5.4)) @ S(5.4, 4.0, 3.8))]
            m.add(fused('raidhood', hood, 0.6, 5), hd, None, 'hood')
            gm = mat('#4b5563', rough=0.5, spec=0.5, wear=0.4, ao=0.5)
            m.soft(V(0, 5.6, -1.8), (6.6, 4.4, 6.2), gm, 0.8, 0.85, line='gas')
            for sx in (-1, 1):
                m.add(torus_mesh(2.3, 0.65, 26, 8), steel('#aab6c6'), T(V(sx * 3.2, 9.0, 1.6)) @ R('Z', sx * 18) @ R('X', 84), '~gr%d' % sx)
                m.ball(V(sx * 3.2, 9.0, 1.6), (2.1, 0.8, 2.1), glow('#ff5a3c', 1.6) if not dead else ink_mat(), '~ge%d' % sx, n=3)
            m.cyl(V(0, 8.4, -4.4), V(0, 12.4, -5.8), 2.8, 3.0, steel('#7a8698'), 0.6, 'filter')
            m.cyl(V(0, 12.2, -5.7), V(0, 12.8, -5.9), 2.0, 2.0, ink_mat(), 0.1, '~filt')
        m.pop()
        m.pop()
    finally:
        people.WARD = None
    return m


TYPES = {'raider': (raider, 3)}
