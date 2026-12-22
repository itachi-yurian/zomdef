"""
Weapons, modelled along the forward axis with the right hand's grip at the origin.
Metal, wood and blades carry masks, so weapon skins can recolour them at runtime.
"""
from bodies import *


def gun_metal(c='#56627a', **k):
    return steel(c, mask='metal', **{'ao_dist': 2.5, 'mottle': 0.15, **k})


def light_metal(c='#aebdd2', **k):
    return steel(c, mask='metal', **{'ao_dist': 2.5, 'mottle': 0.15, **k})


def gun_wood(c='#b8733c', **k):
    return mat(c, mask='wood', **{'rough': 0.5, 'spec': 0.35, 'grain': (dark(c, 0.35), 0.7, 'y', 0.7), 'ao': 0.5, 'ao_dist': 2.5, 'wear': 0.3, **k})


def polymer(c='#6d7f4a'):
    return mat(c, mask='wood', rough=0.55, spec=0.35, ao=0.5, ao_dist=2.5, wear=0.35)


def blade_mat(c='#d5e0ee'):
    return steel(c, mask='blade', ao_dist=2.5, mottle=0.12, wear=0.8)


BLACK = '#30374a'


def rubber(c=BLACK):
    return mat(c, rough=0.6, spec=0.3, ao=0.4, ao_dist=2.5, wear=0.3)


def grip(m, material, f=-0.3, tilt=14, h=5.4, w=2.3, d=3.1):
    m.box(V(0, f, -2.0), (w, d, h), material, 0.7, R('X', -tilt), 'wgrip')


def guard(m, f=2.4, r=1.7):
    m.add(torus_mesh(r, 0.42, 22, 8), gun_metal(), T(V(0, f, -0.9)) @ R('Y', 90), '~guard')


def pistol(m):
    m.box(V(0, 3.4, 2.4), (3.1, 12.4, 3.0), light_metal(), 0.55, None, 'slide')
    for i in range(3):
        m.box(V(0, -1.6 + i * 0.95, 2.5), (3.3, 0.42, 2.2), gun_metal(), 0.1, None, '~ser')
    m.box(V(0, 2.6, 0.5), (2.6, 9.6, 1.9), gun_metal(), 0.5, None, 'frame')
    grip(m, gun_wood(), -0.6, 14, 5.8, 2.5, 3.5)
    guard(m, 2.7)
    m.cyl(V(0, 9.2, 2.4), V(0, 10.6, 2.4), 0.95, 0.95, gun_metal(), 0.2, '~bar')
    m.box(V(0, 8.8, 4.2), (0.7, 1.1, 0.9), mat('#ff5a3c', ao=0, emit=0.5), 0.2, None, '~sight')
    m.box(V(0, -2.0, 4.2), (2.0, 0.9, 0.9), gun_metal(), 0.2, None, '~sight2')


def smg(m):
    m.box(V(0, 3.4, 1.6), (3.5, 13.0, 4.0), gun_metal(), 0.8, None, 'body')
    m.box(V(0, 3.6, 4.0), (1.9, 11.5, 0.9), light_metal(), 0.3, None, 'rail')
    m.cyl(V(0, 9.6, 1.6), V(0, 15.0, 1.6), 1.25, 1.25, light_metal(), 0.3, 'barrel')
    m.add(torus_mesh(1.5, 0.45, 20, 8), gun_metal(), T(V(0, 14.4, 1.6)) @ R('X', 90), 'barrel')
    grip(m, rubber(), -0.6, 12, 5.2)
    guard(m, 2.4)
    m.box(V(0, 5.8, -4.2), (2.2, 2.9, 9.0), light_metal(), 0.5, R('X', 6), 'mag')
    m.box(V(0, 9.4, -1.0), (2.5, 2.2, 2.6), polymer('#e8a13a'), 0.7, None, 'fgrip')
    for sx in (-0.9, 0.9):
        m.limb(V(sx, -3.0, 2.4), V(sx, -8.6, 2.0), 0.5, 0.5, light_metal(), 'stock')
    m.box(V(0, -9.0, 0.6), (2.6, 1.1, 5.0), rubber(), 0.4, None, 'butt')
    m.cyl(V(0, 1.4, 5.3), V(0, 4.0, 5.3), 1.3, 1.3, rubber(), 0.3, 'dot')
    m.ball(V(0, 4.0, 5.3), (0.95, 0.3, 0.95), glow('#ff4a3c', 1.5), '~lens', n=3)


def shotgun(m):
    for sx in (-1.25, 1.25):
        m.cyl(V(sx, 3.0, 2.0), V(sx, 22.0, 2.0), 1.45, 1.45, light_metal(), 0.35, 'bar%d' % (sx > 0))
        m.cyl(V(sx, 21.6, 2.0), V(sx, 22.3, 2.0), 0.9, 0.9, ink_mat(), 0.05, '~bore')
    m.add(torus_mesh(2.3, 0.6, 24, 8), gun_metal(), T(V(0, 18.4, 2.0)) @ R('X', 90) @ S(1.32, 0.85, 1), 'band')
    m.box(V(0, 1.6, 1.5), (3.8, 7.4, 4.0), gun_metal(), 0.8, None, 'recv')
    m.box(V(0, 9.8, 0.4), (4.4, 7.4, 3.0), gun_wood(), 1.1, None, 'pump')
    for i in range(3):
        m.box(V(0, 7.8 + i * 2.0, 0.2), (4.6, 0.5, 2.6), gun_wood('#8a4f26'), 0.1, None, '~pl')
    m.prism([(-2.6, 2.2), (2.0, 2.6), (2.0, -1.0), (-2.0, -1.8), (-8.4, -4.4), (-9.6, -0.4), (-6.0, 1.2)], 3.0, gun_wood(), T(1.5, 0, 0.4) @ Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), 0.8, 'stock')
    guard(m, 0.8, 1.5)


def assault_rifle(m):
    m.box(V(0, 2.8, 1.7), (3.5, 11.4, 4.2), gun_metal(), 0.8, None, 'recv')
    m.box(V(0, 12.4, 1.9), (3.6, 8.2, 3.6), polymer(), 0.9, None, 'hand')
    for i in range(3):
        m.box(V(0, 10.2 + i * 2.2, 2.1), (3.8, 0.9, 1.4), rubber(), 0.2, None, '~vent')
    m.cyl(V(0, 16.4, 2.0), V(0, 22.6, 2.0), 1.0, 1.0, light_metal(), 0.2, 'barrel')
    m.cyl(V(0, 21.2, 2.0), V(0, 24.4, 2.0), 1.6, 1.45, gun_metal(), 0.35, 'brake')
    m.tube([V(0, 5.0, 0.2), V(0, 5.9, -4.0), V(0, 8.2, -7.6)], [1.7, 1.7, 1.6], polymer('#7d8f55'), 'mag', 10)
    grip(m, rubber(), -1.6, 16, 5.4)
    guard(m, 1.6, 1.5)
    m.prism([(-2.8, 1.8), (-3.0, -0.8), (-8.4, -3.2), (-10.2, -3.0), (-10.0, 2.2), (-6, 2.4)], 3.0, polymer(), T(1.5, 0, 1.0) @ Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), 0.7, 'stock')
    m.box(V(0, 3.4, 4.3), (1.7, 7.0, 1.2), light_metal(), 0.3, None, 'rail')
    m.cyl(V(0, 1.2, 6.0), V(0, 6.4, 6.0), 1.5, 1.7, gun_metal(), 0.4, 'scope')
    m.ball(V(0, 6.5, 6.0), (1.25, 0.35, 1.25), glow('#57e0ff', 1.0), '~lens', n=3)
    m.box(V(0, 19.6, 3.6), (0.8, 1.0, 2.0), gun_metal(), 0.2, None, '~fs')


def sniper_rifle(m):
    m.box(V(0, 3.2, 1.4), (3.4, 14.0, 3.4), gun_wood('#a5642f'), 1.0, None, 'body')
    m.box(V(0, 12.2, 1.0), (3.0, 7.0, 2.8), gun_wood('#a5642f'), 1.0, None, 'body')
    m.prism([(-3.0, 1.6), (-3.2, -1.0), (-9.0, -3.8), (-12.2, -3.8), (-12.0, 2.6), (-6, 2.6)], 3.1, gun_wood('#a5642f'), T(1.55, 0, 0.8) @ Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), 0.8, 'body')
    m.box(V(0, -11.6, 0.2), (3.3, 1.2, 6.4), rubber(), 0.4, None, 'butt')
    m.box(V(0, 3.6, 3.0), (2.6, 9.0, 1.8), light_metal(), 0.5, None, 'recv')
    m.cyl(V(0, 8.0, 2.8), V(0, 30.0, 2.8), 1.25, 0.95, light_metal(), 0.2, 'barrel')
    m.cyl(V(0, 28.6, 2.8), V(0, 32.6, 2.8), 1.75, 1.6, gun_metal(), 0.35, 'brake')
    m.cyl(V(0, -1.4, 6.4), V(0, 9.4, 6.4), 1.35, 1.35, gun_metal(), 0.3, 'scope')
    m.cyl(V(0, 8.0, 6.4), V(0, 12.0, 6.4), 1.5, 2.3, gun_metal(), 0.4, 'scope')
    m.cyl(V(0, -3.4, 6.4), V(0, -0.8, 6.4), 1.9, 1.5, gun_metal(), 0.4, 'scope')
    m.ball(V(0, 12.0, 6.4), (1.85, 0.4, 1.85), glow('#6fd6ff', 1.0), '~lens', n=3)
    for f in (1.4, 6.0):
        m.box(V(0, f, 4.8), (1.6, 1.2, 1.8), gun_metal(), 0.3, None, 'mnt')
    m.limb(V(1.4, 0.4, 3.2), V(4.2, -0.4, 2.2), 0.5, 0.5, light_metal(), 'bolt')
    m.ball(V(4.4, -0.4, 2.0), 1.0, rubber(), 'bolt', n=3)
    m.box(V(0, 4.4, -1.4), (2.2, 3.4, 3.2), gun_metal(), 0.4, None, 'mag')
    grip(m, gun_wood('#a5642f'), -1.4, 24, 4.6)
    for sx in (-1, 1):
        m.limb(V(sx * 0.9, 18.0, 1.6), V(sx * 2.4, 12.0, -1.0), 0.45, 0.45, gun_metal(), 'bipod')


def crossbow(m):
    w = gun_wood('#a5642f')
    m.box(V(0, 4.6, 1.2), (3.2, 19.0, 3.0), w, 0.9, None, 'body')
    m.prism([(-3.4, 1.4), (-3.4, -1.0), (-8.6, -3.8), (-10.0, -0.6), (-7, 1.6)], 2.8, w, T(1.4, 0, 0.8) @ Matrix(((0, 0, -1, 0), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), 0.8, 'body')
    grip(m, w, -0.8, 18, 4.8)
    guard(m, 1.6, 1.4)
    lm = light_metal()
    for sx in (-1, 1):
        m.tube([V(0, 13.6, 2.2), V(sx * 5.0, 14.2, 2.2), V(sx * 9.8, 11.4, 2.2), V(sx * 12.4, 7.6, 2.2)], [1.45, 1.35, 1.05, 0.55], lm, 'bow')
        m.limb(V(sx * 12.2, 7.8, 2.2), V(0, 3.2, 2.8), 0.32, 0.32, mat('#fff3d6', ao=0, emit=0.2), '~string')
    m.box(V(0, 13.4, 1.8), (4.4, 3.4, 3.8), gun_metal(), 0.7, None, 'riser')
    m.add(torus_mesh(2.0, 0.55, 24, 8), gun_metal(), T(V(0, 16.6, 1.4)) @ R('X', 90) @ S(1.2, 1, 1), 'stirrup')
    m.limb(V(0, 3.0, 3.2), V(0, 16.2, 3.2), 0.6, 0.6, mat('#f0d9a4', ao=0.2), '~bolt')
    m.add(lathe_mesh([(0, 0), (1.25, 0), (0, 3.6)], 10), blade_mat(), aim_matrix(V(0, 15.6, 3.2), V(0, 17, 3.2)), '~tip')
    for a in (0, 120, 240):
        m.box(V(0, 4.4, 3.2), (0.4, 2.6, 2.2), mat('#e2433a', ao=0), 0.1, R('Y', a) @ T(0, 0, 0.9), '~fletch')


def flamethrower(m):
    red = mat('#ea3a2e', rough=0.3, spec=0.6, coat=0.4, ao=0.45, ao_dist=3, wear=0.12, mask='wood')
    for sx in (-2.3, 2.3):
        m.cyl(V(sx, -7.6, -1.0), V(sx, 2.6, -1.0), 2.5, 2.5, red, 1.1, 'tank%d' % (sx > 0))
        m.add(torus_mesh(2.55, 0.42, 26, 8), light_metal(), T(V(sx, -2.4, -1.0)) @ R('X', 90), '~tb')
    m.box(V(0, 2.6, 2.4), (3.4, 12.0, 3.0), gun_metal(), 0.8, None, 'body')
    m.cyl(V(0, 7.6, 2.4), V(0, 18.6, 2.4), 1.6, 1.6, light_metal(), 0.4, 'pipe')
    for i in range(4):
        m.add(torus_mesh(1.8, 0.42, 24, 8), gun_metal(), T(V(0, 9.4 + i * 2.0, 2.4)) @ R('X', 90), '~fin%d' % i)
    m.cyl(V(0, 17.6, 2.4), V(0, 23.4, 2.4), 1.8, 3.0, gun_metal(), 0.4, 'nozzle')
    m.ball(V(0, 23.2, 2.4), (2.1, 0.5, 2.1), glow('#ff9a2a', 2.2), '~hot', n=3)
    m.limb(V(0, 15.0, 0.2), V(0, 21.6, -0.4), 0.5, 0.5, light_metal(), 'pilot')
    m.add(lathe_mesh([(0, 0), (0.95, 0.4), (0.8, 1.4), (0, 3.4)], 12), glow('#57c8ff', 3), aim_matrix(V(0, 21.6, -0.4), V(0, 24, -0.2)), '~pf')
    m.tube([V(2.3, 2.6, -1.0), V(3.4, 5.6, 0.0), V(1.6, 8.4, 1.6)], [0.75] * 3, rubber(), 'hose')
    grip(m, rubber(), -0.4, 12, 5.0)
    m.box(V(0, 11.4, -0.6), (2.4, 2.4, 3.6), rubber(), 0.7, None, 'fgrip')


def rocket_launcher(m):
    olive = mat('#7f8f4a', mask='metal', rough=0.5, spec=0.35, ao=0.45, ao_dist=3, wear=0.45, mottle=0.2)
    m.cyl(V(0, -14.0, 3.6), V(0, 14.0, 3.6), 3.3, 3.3, olive, 0.6, 'tube')
    m.cyl(V(0, -17.6, 3.6), V(0, -12.6, 3.6), 4.6, 3.2, gun_metal(), 0.5, 'flare')
    for f in (-8.0, 2.0, 11.0):
        m.add(torus_mesh(3.4, 0.6, 32, 8), mat('#ffc63a', ao=0.2, mask='wood'), T(V(0, f, 3.6)) @ R('X', 90), 'band%d' % f)
    red = mat('#ea3a2e', rough=0.35, spec=0.6, coat=0.3, ao=0.35, wear=0.1, mask='blade')
    m.add(lathe_mesh([(0, 0), (2.5, 0), (3.5, 1.2), (3.4, 3.4), (2.2, 6.4), (0.9, 8.6), (0, 9.0)], 32, 2), red, aim_matrix(V(0, 13.6, 3.6), V(0, 20, 3.6)), 'warhead')
    grip(m, rubber(), -0.2, 10, 5.2)
    m.box(V(0, 7.2, -0.8), (2.3, 2.6, 4.6), rubber(), 0.7, None, 'fgrip')
    m.box(V(-3.8, 3.6, 5.6), (1.7, 5.0, 3.0), gun_metal(), 0.5, None, 'sight')
    m.ball(V(-3.8, 6.2, 5.8), (0.9, 0.3, 1.0), glow('#57e0ff', 1.0), '~lens', n=3)


def grenade(m):
    g = mat('#6f9440', mask='metal', rough=0.5, spec=0.4, ao=0.5, ao_dist=2, wear=0.5)
    m.soft((0, 0, 0), (3.1, 3.1, 3.9), g, 0.95, 0.95, line='gr')
    for z in (-1.7, 0, 1.7):
        q = math.sqrt(1 - (z / 3.9) ** 2)
        m.add(torus_mesh(3.12 * q, 0.22, 28, 6), ink_mat('#38501f'), T(0, 0, z), '~grl')
    for a in range(4):
        m.add(torus_mesh(3.5, 0.2, 28, 6), ink_mat('#38501f'), R('Z', a * 45) @ R('X', 90) @ S(0.9, 1.12, 1), '~grl')
    m.cyl((0, 0, 3.4), (0, 0, 5.4), 1.4, 1.3, light_metal(), 0.3, 'fuse')
    m.tube([V(0, 0.4, 5.6), V(0, 2.6, 5.0), V(0, 3.9, 1.4)], [0.55, 0.6, 0.5], light_metal(), 'lever')
    m.add(torus_mesh(1.5, 0.35, 22, 8), mat('#ffc63a', metal=0.3, ao=0), T(V(2.4, 0, 5.2)) @ R('X', 70), '~pin')


def bat(m):
    w = gun_wood('#d9a05a')
    m.add(lathe_mesh([(0, 0), (1.7, 0), (1.7, 0.9), (1.05, 1.6), (1.05, 8.0), (1.7, 15.0), (2.5, 22.0), (2.5, 26.0), (1.7, 27.6), (0, 27.8)], 24, 1), w, aim_matrix(V(0, -3.6, 0), V(0, 1, 0)), 'bat')
    for i in range(4):
        m.add(torus_mesh(1.25, 0.4, 20, 8), mat('#e2433a', ao=0.2), T(V(0, -0.8 + i * 1.3, 0)) @ R('X', 90), '~wrap')
    nail = light_metal('#dfe8f4')
    for i, (f, a) in enumerate(((13.5, 20), (15.6, 140), (17.6, 260), (19.6, 60), (21.4, 190), (22.2, 320), (16.6, 350), (20.6, 110))):
        n = Vector((math.cos(math.radians(a)), 0, math.sin(math.radians(a))))
        q = V(0, f, 0) + n * 2.0
        m.limb(q, q + n * 2.2, 0.38, 0.12, nail, '~nail')


def crowbar(m):
    red = gun_metal('#e2362c', metal=0.1, wear=0.12)
    m.tube([V(0, -5.0, 0), V(0, 6, 0), V(0, 16.0, 0), V(0, 19.4, 0.8), V(0, 21.0, 3.6), V(0, 19.6, 6.2)], [1.05, 1.05, 1.05, 1.1, 1.15, 0.5], red, 'bar', 8)
    m.tube([V(0, -4.6, 0), V(0, -7.4, -0.9), V(0, -9.2, -2.8)], [1.05, 1.0, 0.5], red, 'bar', 8)
    m.box(V(0, 19.2, 6.8), (2.4, 1.2, 1.5), light_metal(), 0.3, R('X', 30), 'claw')


def axe(m):
    w = gun_wood('#c98a4a')
    m.tube([V(0, -5.4, 0), V(0, 4, 0.2), V(0, 13, 0), V(0, 21.6, 0)], [1.25, 1.0, 1.0, 1.15], w, 'handle', 12)
    red = mat('#e2362c', mask='metal', rough=0.4, spec=0.5, ao=0.4, ao_dist=2.5, wear=0.12)
    m.box(V(0, 19.2, -0.6), (2.9, 4.4, 4.8), red, 0.6, None, 'back')
    # blade hangs below the handle, so it leads the swing
    pts = [(-2.0, -1.6), (2.0, -1.6), (4.6, -8.2), (2.6, -9.6), (0, -10.0), (-2.6, -9.6), (-4.6, -8.2)]
    M = T(0, 0, 0) @ Matrix(((0, 0, 1, -0.8), (-1, 0, 0, -19.2), (0, 1, 0, 0), (0, 0, 0, 1)))
    m.prism([(a, b * 0.55) for a, b in pts], 1.6, red, M, 0.3, 'back')
    m.prism([(-3.7, -5.0), (3.7, -5.0), (5.0, -8.6), (2.8, -10.0), (0, -10.5), (-2.8, -10.0), (-5.0, -8.6)], 1.3, blade_mat(), M @ T(0, 0, 0.15), 0.35, 'blade')


def pickaxe(m):
    w = gun_wood('#c98a4a')
    m.tube([V(0, -5.4, 0), V(0, 4, 0.2), V(0, 13, 0), V(0, 21.4, 0)], [1.25, 1.0, 1.0, 1.2], w, 'handle', 12)
    b = blade_mat('#c3d0e2')
    m.box(V(0, 19.6, 0), (3.0, 3.8, 4.0), gun_metal(), 0.6, None, 'eye')
    for s in (-1, 1):
        m.tube([V(0, 19.6, s * 1.4), V(0, 19.0, s * 6.0), V(0, 16.4, s * 11.0)], [1.6, 1.35, 0.25], b, 'pick', 10)


def machete(m):
    m.box(V(0, 0, 0), (2.1, 7.4, 2.7), gun_wood('#7a4b2a'), 0.8, None, 'grip')
    for f in (-1.8, 0.8):
        m.ball(V(1.1, f, 0), 0.5, light_metal(), '~rv', n=3)
    m.box(V(0, 4.2, 0), (2.7, 1.1, 4.4), gun_metal(), 0.4, None, 'guard')
    pts = [(4.6, 1.3), (17.0, 1.9), (22.6, 0.6), (22.0, -2.2), (18.4, -3.9), (12.0, -3.2), (4.6, -1.7)]
    m.prism(pts, 1.1, blade_mat(), Matrix(((0, 0, 1, -0.55), (-1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1))), 0.35, 'blade')


# hold, where the grip sits on the body, where the left hand goes (weapon space), muzzle (weapon space)
WEAPONS = {
    'pistol': dict(build=pistol, hold='pistol', at=(0.6, 11.0, 16.3), lh=(-1.0, 0.4, -1.8), muzzle=(0, 10.8, 2.4)),
    'smg': dict(build=smg, hold='rifle', at=(1.6, 7.0, 17.0), lh=(0, 9.6, -1.2), muzzle=(0, 15.4, 1.6)),
    'shotgun': dict(build=shotgun, hold='rifle', at=(1.8, 5.2, 16.9), lh=(0, 9.6, -0.2), muzzle=(0, 22.4, 2.0)),
    'assault_rifle': dict(build=assault_rifle, hold='rifle', at=(1.6, 5.4, 16.8), lh=(0, 10.6, 0.4), muzzle=(0, 24.6, 2.0)),
    'sniper_rifle': dict(build=sniper_rifle, hold='rifle', at=(1.6, 5.4, 16.2), lh=(0, 10.8, 0.2), muzzle=(0, 32.8, 2.8)),
    'crossbow': dict(build=crossbow, hold='rifle', at=(1.4, 6.0, 16.6), lh=(0, 9.6, 0.0), muzzle=(0, 17.6, 3.0)),
    'flamethrower': dict(build=flamethrower, hold='rifle', at=(2.4, 6.0, 16.2), lh=(0, 11.0, -0.4), muzzle=(0, 23.8, 2.4)),
    'rocket_launcher': dict(build=rocket_launcher, hold='shoulder', at=(6.4, 7.0, 20.6), lh=(0, 7.4, -0.6), muzzle=(0, 23.0, 3.6)),
    'grenade': dict(build=grenade, hold='throw', at=(0, 0, 0), lh=None, muzzle=(0, 0, 0)),
    'bat': dict(build=bat, hold='slash', at=(0, 0, 0), lh=None, muzzle=(0, 24, 0)),
    'crowbar': dict(build=crowbar, hold='slash', at=(0, 0, 0), lh=None, muzzle=(0, 20, 0)),
    'machete': dict(build=machete, hold='slash', at=(0, 0, 0), lh=None, muzzle=(0, 22, 0)),
    'axe': dict(build=axe, hold='chop', at=(0, 0, 0), lh=(0, 8.0, 0), muzzle=(0, 20, 0)),
    'pickaxe': dict(build=pickaxe, hold='chop', at=(0, 0, 0), lh=(0, 8.0, 0), muzzle=(0, 20, 0)),
}
