"""
Pets: a dog and a little drone. Baked in neutral grey like the survivors and recoloured by the game (see pets in
frontend/src/core/art/looks.js): hair = coat or shell, skin = belly, muzzle and paws or the lower shell, cloth = collar or rotor guards.
"""
import math

from bodies import *
from people import hair_t, shirt_t, skin_t
from weapons import rubber


def paw(m, hip, foot, r, key, up=0.0):
    """One leg from the hip to the foot, bent at the knee, with a light paw."""
    a, b = Vector(hip), Vector(foot)
    knee = a.lerp(b, 0.52) + V(0, -1.1, 0.5 + up)
    m.tube([a, knee, b + V(0, 0, 1.2)], [r * 1.25, r, r * 0.82], hair_t(), key)
    m.soft(b + V(0, 0.8, 0.9), (r * 1.05, r * 1.35, 1.15), skin_t(), 0.8, 0.85, line='~p' + key)


def dog(kind='run', t=0.0):
    """kind: run (t = 0…1 of a bound), sit (t = wag of the tail), bite (t = 0…1 of a snap)."""
    m = Model()
    c, l = hair_t(), skin_t()
    w = TAU * t
    if kind == 'run':  # a bouncy gallop: front and back legs swing against each other
        bob, pitch = 1.7 * max(0, math.sin(w + 0.6)), 7 * math.sin(w)
        fr = [(sx, 4.6 + 5.2 * math.sin(w + sx * 0.28), max(0, 3.2 * math.cos(w + sx * 0.28))) for sx in (-1, 1)]
        bk = [(sx, -6.6 - 5.2 * math.sin(w + sx * 0.28 + 0.35), max(0, 3.0 * -math.cos(w + sx * 0.28 + 0.35))) for sx in (-1, 1)]
        head, nod, jaw, wag = V(0, 10.6, 14.6 + bob * 0.7), 4 - 5 * math.sin(w), 0.22, 14 * math.sin(w)
    elif kind == 'bite':
        k = math.sin(math.pi * min(1, t * 1.15))
        bob, pitch = 1.4 * k, -9 * k
        fr, bk = [(sx, 5.6 + 3.4 * k, 1.2 * k) for sx in (-1, 1)], [(sx, -7.0 - 1.4 * k, 0) for sx in (-1, 1)]
        head, nod, jaw, wag = V(0, 11.0 + 4.6 * k, 14.2 + 0.6 * k), 8 * k, 0.5 + 0.4 * (1 - k) if t < 0.55 else 0.1, 0
    else:
        bob, pitch, head, nod, jaw, wag = 0, 0, V(0, 2.6, 21.0), 4, 0.16, 34 * math.sin(w)
    if kind == 'sit':
        m.push(T(V(0, -1.6, 0)))
        m.add(fused('dogsit2', lambda: [(sphere_mesh(4), T(V(0, -3.2, 5.0)) @ S(5.5, 5.4, 5.2)), (sphere_mesh(4), T(V(0, -1.6, 9.8)) @ S(4.7, 4.5, 5.6)), (sphere_mesh(4), T(V(0, 0.2, 14.2)) @ S(4.3, 4.0, 4.4))], 0.5, 3), c, None, 'body')
        m.soft(V(0, 2.2, 11.8), (3.2, 2.4, 5.4), l, 0.9, 0.9, line='~chest')
        for sx in (-1, 1):
            m.soft(V(sx * 4.7, -1.4, 3.9), (2.7, 4.3, 3.9), c, 0.9, 0.9, line='thigh%d' % sx)
            m.soft(V(sx * 5.0, 3.4, 1.1), (1.7, 3.0, 1.25), l, 0.8, 0.85, line='~hp%d' % sx)
            paw(m, V(sx * 2.7, 1.8, 10.6), V(sx * 2.7, 4.4, 0), 1.7, 'fl%d' % sx, 0)
            m.push(T(V(0, -3.4, 10.4)) @ R('X', -66))
            m.box(V(sx * 5.3, 0, 0), (2.8, 6.2, 5.0), leather('#a5673a'), 0.8, None, 'bag%d' % sx)
            m.box(V(sx * 5.7, 0, 1.6), (2.9, 6.5, 2.0), leather('#7d4826'), 0.6, None, 'flap%d' % sx)
            m.ball(V(sx * 7.1, 0, 0.7), 0.6, mat('#ffc93c', metal=0.3, rough=0.3, ao=0.1), '~bt%d' % sx, n=3)
            m.pop()
        m.add(torus_mesh(4.9, 0.7, 34, 8), leather('#7d4826'), T(V(0, -2.2, 10.0)) @ R('X', 18) @ S(1.02, 1.0, 1.9), 'strap')
        m.pop()
        back, neck = V(0, -9.4, 3.8), V(0, -0.6, 16.6)
    else:
        m.push(T(V(0, 0, 8.6 + bob)) @ R('X', pitch))
        m.add(fused('dogrun', lambda: [(sphere_mesh(4), T(V(0, -5.4, 0.2)) @ S(4.6, 5.0, 4.5)), (sphere_mesh(4), T(V(0, -0.8, 0.3)) @ S(4.3, 6.0, 4.2)), (sphere_mesh(4), T(V(0, 4.4, 0.7)) @ S(4.9, 5.0, 5.0))], 0.5, 3), c, None, 'body')
        m.soft(V(0, 5.4, -0.6), (3.6, 4.6, 4.6), l, 0.9, 0.9, line='~chest')
        m.soft(V(0, -2.0, -2.6), (3.0, 5.0, 2.2), l, 0.9, 0.9, line='~belly')
        for sx in (-1, 1):  # little saddle bags for what it finds
            m.box(V(sx * 5.3, -2.0, 0.2), (2.8, 6.2, 5.0), leather('#a5673a'), 0.8, None, 'bag%d' % sx)
            m.box(V(sx * 5.7, -2.0, 1.8), (2.9, 6.5, 2.0), leather('#7d4826'), 0.6, None, 'flap%d' % sx)
            m.ball(V(sx * 7.1, -2.0, 0.9), 0.6, mat('#ffc93c', metal=0.3, rough=0.3, ao=0.1), '~bt%d' % sx, n=3)
        m.add(torus_mesh(4.6, 0.7, 34, 8), leather('#7d4826'), T(V(0, -2.0, 0.4)) @ R('X', 90) @ S(1.02, 1.02, 1.9), 'strap')
        for i, (sx, f, up) in enumerate(bk):
            paw(m, V(sx * 3.0, -6.0, -1.0), V(sx * 3.3, f + 0.6, -8.6 - bob + up), 1.75, 'bl%d' % sx, 0.4)
            m.soft(V(sx * 3.4, -5.6, -0.6), (2.2, 3.6, 3.4), c, 0.9, 0.9, line='body')
        for i, (sx, f, up) in enumerate(fr):
            paw(m, V(sx * 2.8, 5.2, -1.4), V(sx * 3.0, f + 0.8, -8.6 - bob + up), 1.65, 'fl%d' % sx, 0)
        m.pop()
        back, neck = V(0, -9.0, 10.8 + bob), V(0, 7.6, 11.6 + bob * 0.8)
    # tail: curled over the back
    m.push(T(back) @ R('Y', wag * 0.6) @ R('Z', wag * 0.5))
    m.tube([V(0, 1.4, -0.8), V(0, -2.4, 1.6), V(0, -3.6, 5.4), V(0, -1.4, 8.2), V(0, 0.8, 7.6)], [1.5, 2.0, 2.4, 2.0, 0.9], c, 'tail')
    m.ball(V(0, 0.4, 7.7), (1.5, 1.7, 1.4), l, '~ttip', n=3)
    m.pop()
    # collar with a tag
    m.add(torus_mesh(4.3, 1.15, 34, 10), shirt_t(0.8), T(neck) @ R('X', -48 if kind != 'sit' else -14) @ S(1, 1, 1.25), 'collar')
    m.ball(neck + (V(0, 3.4, -3.4) if kind != 'sit' else V(0, 4.7, -1.6)), 1.3, mat('#ffc93c', metal=0.3, rough=0.25, spec=0.7, ao=0.1), 'tag', n=3)
    # head: big and round, ears up
    m.push(T(head) @ R('X', -nod))
    m.add(fused('doghead', lambda: [(sphere_mesh(4), T(0, 0, 0.4) @ S(6.3, 5.7, 5.5)), (sphere_mesh(4), T(V(-3.2, 1.0, -1.2)) @ S(3.2, 3.2, 3.2)), (sphere_mesh(4), T(V(3.2, 1.0, -1.2)) @ S(3.2, 3.2, 3.2))], 0.45, 3), c, None, 'head')
    m.add(fused('dogmuz2', lambda: [(sphere_mesh(4), T(V(0, 5.2, -1.4)) @ S(2.9, 3.5, 2.1)), (sphere_mesh(4), T(V(-2.4, 3.8, -1.8)) @ S(2.5, 2.6, 2.4)), (sphere_mesh(4), T(V(2.4, 3.8, -1.8)) @ S(2.5, 2.6, 2.4))], 0.4, 3), l, None, 'muzzle')
    m.push(T(V(0, 2.4, -2.6)) @ R('X', 62 * jaw))
    m.soft(V(0, 2.8, -0.9), (2.1, 3.3, 1.0), l, 0.8, 0.85, line='jaw')
    m.soft(V(0, 3.2, -0.1), (1.4, 2.9, 0.55), mat('#ff7f93', rough=0.3, spec=0.5, ao=0.1), 0.8, 0.85, line='~tongue')
    m.pop()
    m.ball(V(0, 8.3, -0.2), (1.55, 1.05, 1.15), ink_mat('#20242f'), 'nose', n=3)
    m.ball(V(-0.4, 9.1, 0.35), 0.35, mat('#ffffff', ao=0), '~ng', n=3)
    for sx in (-1, 1):
        m.ball(V(sx * 2.9, 5.0, 1.9), (1.35, 0.8, 1.6), ink_mat('#20242f'), 'head', n=3)
        m.ball(V(sx * 2.9 - 0.4, 5.75, 2.55), 0.6, glow('#ffffff', 1.4), '~eg%d' % sx, n=3)
        m.ball(V(sx * 3.1, 4.1, 4.3), (1.25, 0.8, 0.75), l, 'head', n=3)
        flop = 10 * math.sin(w) if kind == 'run' else 0
        m.push(T(V(sx * 3.7, -0.8, 4.2)) @ R('Y', sx * (20 + flop)) @ R('X', 78))
        m.prism([(-2.5, -1.2), (2.5, -1.2), (2.4, 2.0), (0.7 * sx, 6.4), (-0.4 + 0.7 * sx, 6.3), (-2.4, 2.0)], 1.9, c, None, 0.8, 'ear%d' % sx)
        m.prism([(-1.4, -0.4), (1.4, -0.4), (1.3, 1.8), (0.5 * sx, 4.3), (-1.3, 1.8)], 0.7, l, T(0, 0, 1.55), 0.25, '~in%d' % sx)
        m.pop()
    m.pop()
    return m


def drone(frame=0, frames=4):
    """A flying eye with four rotors. Hovers around its own middle (0, 0, 0); the game lifts it off the ground."""
    m = Model()
    c, l, g = hair_t(), skin_t(), shirt_t(0.8)
    dk = rubber('#333b50')
    m.soft((0, 0, 0.6), (7.6, 7.6, 6.4), c, 0.92, 0.94, line='body')
    m.soft((0, 0, -2.4), (6.7, 6.7, 4.6), l, 0.9, 0.94, line='belly')
    m.add(torus_mesh(7.35, 0.62, 44, 8), dk, T(0, 0, -1.0), '~seam')
    # one big friendly eye, looking a little up
    m.push(T(V(0, 4.4, 2.8)) @ R('X', -36))
    m.cyl(V(0, 0, 0), V(0, 3.4, 0), 4.9, 4.7, dk, 0.7, 'eye')
    m.ball(V(0, 3.0, 0), (3.9, 1.5, 3.9), mat('#f4fbff', rough=0.12, spec=0.8, coat=0.8, ao=0.1, emit=0.25), '~white', n=4)
    m.ball(V(0, 4.1, 0), (2.5, 0.75, 2.5), glow('#36c5ff', 0.9), '~iris', n=4)
    m.ball(V(0, 4.75, 0), (1.35, 0.4, 1.35), ink_mat('#0f2436'), '~pupil', n=3)
    m.ball(V(-1.25, 4.95, 1.3), (0.8, 0.35, 0.8), glow('#ffffff', 1.6), '~gl', n=3)
    m.pop()
    m.soft(V(0, -3.6, 5.6), (3.2, 2.8, 1.3), l, 0.7, 0.8, rot=R('X', -24), line='hatch')
    m.tube([V(0, -4.4, 6.0), V(0, -6.0, 9.2), V(0, -7.0, 12.4)], [0.5, 0.42, 0.42], dk, 'ant')
    m.ball(V(0, -7.1, 12.9), 1.25, glow('#ff5a4a', 1.5), 'led', n=3)
    # a dart gun below
    m.cyl(V(0, 2.0, -6.6), V(0, 10.4, -5.4), 1.15, 1.0, steel('#8d9bb0'), 0.25, 'gun')
    m.box(V(0, 2.4, -6.2), (3.0, 4.6, 2.6), dk, 0.6, None, 'gunbox')
    for i, a in enumerate((40, 140, 220, 320)):
        r = math.radians(a)
        p = V(12.2 * math.cos(r), 11.4 * math.sin(r), 3.6)
        m.limb(V(6.0 * math.cos(r), 6.0 * math.sin(r), 1.6), p + V(0, 0, -0.6), 1.35, 1.05, dk, 'arm%d' % i)
        m.cyl(p + V(0, 0, -1.6), p + V(0, 0, 1.4), 1.5, 1.25, dk, 0.4, 'motor%d' % i)
        m.add(torus_mesh(4.5, 0.85, 34, 8), g, T(p + V(0, 0, 0.4)) @ S(1, 1, 1.5), 'guard%d' % i)
        s = 1 if i % 2 else -1
        for k in (0, 180):
            m.push(T(p + V(0, 0, 1.5)) @ R('Z', s * 180 * frame / frames + 37 * i + k))
            m.prism([(0.3, -0.75), (3.7, -1.1), (4.0, 0.2), (0.3, 0.75)], 0.3, mat('#eef4ff', rough=0.4, ao=0), None, 0.08, '~blade%d' % i)
            m.pop()
        m.ball(p + V(0, 0, 2.0), 0.9, g, '~cap%d' % i, n=3)
    return m
