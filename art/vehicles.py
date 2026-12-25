"""
Open-topped car and motorcycle. Two layers per direction: 'back' is the whole vehicle, 'front' only
the parts nearer to the viewer than the people sitting in it (drawn over them again).
"""
from bodies import *

CAR_SEATS = [(8.4, 1.0), (-8.4, 1.0), (8.4, -16.0), (-8.4, -16.0)]  # (side, forward): driver first
BIKE_SEATS = [(0, -2.0), (0, -14.0)]


class Parts(Model):
    """A model whose parts carry a group centre, so the front layer can be picked per direction."""

    def __init__(self, deg, layer):
        super().__init__()
        self.yaw, self.layer, self.on = math.radians(yaw_for_screen_angle(math.radians(deg))), layer, True

    def group(self, s, f, limit=-7.0):
        p = V(s, f, 0)
        y = p.x * math.sin(self.yaw) + p.y * math.cos(self.yaw)
        self.on = self.layer == 'back' or y < limit

    def add(self, *a, **k):
        if self.on:
            super().add(*a, **k)


def wheel(m, s, f, r=8.8, w=7.4, u=None):
    u = r if u is None else u
    ty = mat('#343a4c', rough=0.85, spec=0.2, ao=0.5, wear=0.5, bump=0.3, bump_scale=0.9)
    sd = 1 if s >= 0 else -1
    m.add(torus_mesh(r - 2.7, 2.7, 40, 14), ty, T(V(s, f, u)) @ R('Y', 90) @ S(1, 1, w / 5.0), 'w%d%d' % (s, f))
    for i in range(12):
        a = TAU * i / 12
        m.box(V(s, f + (r - 0.3) * math.cos(a), u + (r - 0.3) * math.sin(a)), (w * 0.9, 2.0, 1.5), ty, 0.3, R('X', -math.degrees(a) + 90), 'w%d%d' % (s, f))
    m.cyl(V(s - sd * 2, f, u), V(s + sd * (w / 2 + 0.2), f, u), 4.2, 3.7, steel('#e4ebf5'), 0.7, 'h%d%d' % (s, f))
    m.ball(V(s + sd * (w / 2 + 0.4), f, u), 1.4, steel('#ffcf4a'), '~hc', n=3)


def car(deg, layer='back'):
    m = Parts(deg, layer)
    body = mat('#3f8df0', rough=0.25, spec=0.6, coat=0.6, wear=0.45, ao=0.45, mottle=0.1)
    white = mat('#ffffff', rough=0.3, spec=0.5, coat=0.4, ao=0.3)
    dk, st = mat('#3a4256', rough=0.6, ao=0.5, wear=0.3), steel('#c5d1e0')
    lea = leather('#a8623a')
    m.group(0, 0, -999)
    m.box(V(0, -2, 7.4), (35, 60, 6), dk, 1.6, None, 'floor')
    for i, (s, f) in enumerate(CAR_SEATS):
        m.soft(V(s, f, 11.0), (6.6, 6.0, 2.4), lea, 0.6, 0.7, line='st%d' % i)
        m.soft(V(s, f - 6.4, 16.6), (6.6, 2.2, 6.4), lea, 0.6, 0.7, rot=R('X', 8), line='sb%d' % i)
    m.box(V(0, 12.6, 14.6), (33, 4.4, 6.0), dk, 1.2, None, 'dash')
    m.add(torus_mesh(3.6, 0.75, 30, 8), mat('#2b3142', rough=0.5), T(V(8.4, 9.4, 17.0)) @ R('X', 58), 'wheel')
    # sides
    for sx in (-1, 1):
        m.group(sx * 18, -4)
        m.box(V(sx * 18.4, -5, 13.2), (3.8, 41, 9.4), body, 1.7, None, 'side%d' % sx)
        m.box(V(sx * 20.4, -5, 13.0), (0.7, 38, 2.4), white, 0.3, None, '~strp%d' % sx)
        for f in (10.6, -7.4):
            m.box(V(sx * 20.5, f, 13.4), (0.5, 0.7, 8.6), ink_mat('#1f4a8a'), 0.1, None, '~line')
        m.box(V(sx * 20.8, 2.4, 15.6), (1.0, 4.2, 1.3), st, 0.4, None, '~hd')
        m.box(V(sx * 18.4, -3, 18.0), (4.2, 32, 1.5), dk, 0.6, None, 'rail%d' % sx)
        m.box(V(sx * 21.0, -4, 6.4), (3.4, 26, 2.0), st, 0.7, None, 'step%d' % sx)
        for f in (19.5, -22.5):
            m.group(sx * 18, f)
            wheel(m, sx * 19.0, f)
            m.soft(V(sx * 18.4, f, 14.6), (5.4, 10.6, 4.4), body, 0.6, 0.65, flat=0.95, line='fend%d%d' % (sx, f))
    # nose
    m.group(0, 26)
    m.box(V(0, 23.0, 13.2), (30, 21, 9.4), body, 2.6, None, 'hood', tx=0.94, ty=0.9)
    m.box(V(0, 22.6, 18.0), (7.0, 18, 0.9), white, 0.4, None, '~hstr')
    m.box(V(0, 33.4, 11.6), (24, 2.4, 6.4), dk, 0.8, None, 'grille')
    for x in (-6, -3, 0, 3, 6):
        m.box(V(x, 34.6, 11.6), (1.1, 1.0, 5.0), st, 0.3, None, '~gr')
    for sx in (-1, 1):
        m.cyl(V(sx * 11.2, 32.4, 13.2), V(sx * 11.2, 35.4, 13.2), 3.4, 3.6, st, 0.6, 'hl%d' % sx)
        m.ball(V(sx * 11.2, 35.4, 13.2), (2.9, 0.9, 2.9), glow('#fff3b8', 2.4), '~hlg%d' % sx, n=3)
    m.limb(V(-17, 36.4, 6.6), V(17, 36.4, 6.6), 1.9, 1.9, st, 'bump')
    for sx in (-1, 1):
        m.tube([V(sx * 6.4, 36.6, 6.6), V(sx * 6.4, 38.2, 13.0), V(sx * 5.0, 36.6, 18.6), V(0, 36.4, 19.2)], [1.05] * 4, st, 'bull')
    # windscreen
    m.group(0, 14, -5)
    for a, b in (((-15.6, 13.4, 17.0), (-14.2, 9.6, 28.0)), ((15.6, 13.4, 17.0), (14.2, 9.6, 28.0)), ((-14.2, 9.6, 28.0), (14.2, 9.6, 28.0)), ((-15.6, 13.4, 17.4), (15.6, 13.4, 17.4))):
        m.limb(V(*a), V(*b), 1.0, 1.0, dk, 'frame')
    G = T(V(0, 13.2, 17.4)) @ R('X', 71)  # the 'blade' mask marks glass: see-through in the front layer
    m.prism([(-14.8, 0), (14.8, 0), (13.6, 11.2), (-13.6, 11.2)], 0.4, mat('#a9e2f8', rough=0.1, spec=0.8, ao=0.1, emit=0.12, mask='blade'), G, 0, '~glass')
    for x, w in ((-7.5, 4.2), (-1.4, 1.8)):
        m.prism([(x - 1.5, 0.6), (x - 1.5 + w, 0.6), (x + 2.6 + w, 10.6), (x + 2.6, 10.6)], 0.5, mat('#e9fbff', rough=0.2, ao=0, emit=0.25, mask='blade'), G, 0, '~glass')
    # tail
    m.group(0, -32)
    m.box(V(0, -31.0, 12.8), (33, 7.0, 10.0), body, 1.9, None, 'tail')
    m.add(torus_mesh(5.4, 2.6, 36, 12), mat('#343a4c', rough=0.85, ao=0.5, wear=0.5), T(V(-5.6, -36.6, 14.6)) @ R('X', 90), 'spare')
    m.cyl(V(-5.6, -35.0, 14.6), V(-5.6, -37.8, 14.6), 3.0, 2.7, steel('#e4ebf5'), 0.5, 'spareh')
    m.box(V(8.6, -36.6, 14.0), (8.0, 4.2, 9.6), mat('#e8433a', rough=0.35, spec=0.5, ao=0.4, wear=0.5), 1.0, None, 'can')
    m.box(V(8.6, -38.8, 14.0), (5.4, 0.6, 1.2), mat('#b8262f', ao=0), 0.2, R('Y', 45), '~cx')
    m.box(V(8.6, -38.8, 14.0), (5.4, 0.6, 1.2), mat('#b8262f', ao=0), 0.2, R('Y', -45), '~cx')
    for sx in (-1, 1):
        m.box(V(sx * 14.6, -34.8, 13.6), (3.4, 1.0, 3.4), glow('#ff4a3c', 1.3), 0.5, None, '~tl%d' % sx)
    # roll bar
    m.group(0, -25, -10)
    m.tube([V(-15.8, -25.4, 14), V(-15.6, -26.0, 24), V(-12.0, -26.6, 31.6), V(0, -26.8, 32.4), V(12.0, -26.6, 31.6), V(15.6, -26.0, 24), V(15.8, -25.4, 14)], [1.45] * 7, dk, 'roll')
    for x in (-7, 7):
        m.cyl(V(x, -26.4, 34.2), V(x, -22.8, 34.6), 2.5, 2.8, dk, 0.5, 'spot%d' % x)
        m.ball(V(x, -22.8, 34.6), (2.2, 0.8, 2.2), glow('#fff3b8', 2.0), '~spg%d' % x, n=3)
    return m


def motorcycle(deg, layer='back'):
    m = Parts(deg, layer)
    red = mat('#ee4438', rough=0.22, spec=0.6, coat=0.6, wear=0.45, ao=0.45)
    st, dk = steel('#cdd8e6'), mat('#3a4256', rough=0.55, ao=0.5, wear=0.35)
    m.group(0, 0, -999)
    m.box(V(0, 0.5, 8.4), (8.0, 15, 8.4), st, 2.0, None, 'engine')
    for i in range(3):
        m.box(V(0, 0.5, 6.4 + i * 2.0), (9.0, 13, 0.7), dk, 0.2, None, '~fin')
    m.soft(V(0, 6.6, 15.8), (5.0, 8.4, 4.4), red, 0.8, 0.8, taper=0.05, line='tank')
    m.box(V(0, 6.4, 20.0), (2.2, 11, 0.8), mat('#ffffff', ao=0.1), 0.3, None, '~tstr')
    m.soft(V(0, -9.4, 14.6), (4.9, 11.0, 2.5), leather('#5b3a28'), 0.6, 0.7, line='seat')
    m.limb(V(0, -14, 10), V(0, 9, 12), 1.8, 1.8, dk, 'frame')
    for sx in (-1, 1):
        m.tube([V(sx * 4.4, 4, 6.0), V(sx * 6.4, -5, 4.2), V(sx * 6.8, -16, 5.6), V(sx * 6.8, -23, 7.2)], [1.4, 1.6, 1.9, 2.0], st, 'pipe%d' % sx)
    m.group(0, 17)
    wheel(m, 0, 18.5, 8.8, 5.4)
    for sx in (-1, 1):
        m.limb(V(sx * 3.6, 18.5, 8.8), V(sx * 3.4, 11.6, 21.6), 1.15, 1.15, st, 'fork%d' % sx)
    m.soft(V(0, 18.6, 15.0), (3.4, 9.4, 3.2), red, 0.7, 0.75, flat=0.9, line='mud')
    m.cyl(V(0, 12.6, 20.6), V(0, 17.4, 20.6), 3.6, 4.0, st, 0.7, 'lamp')
    m.ball(V(0, 17.4, 20.6), (3.3, 0.9, 3.3), glow('#fff3b8', 2.6), '~lampg', n=3)
    m.group(0, 10, -4)
    m.tube([V(-11.6, 7.0, 23.4), V(-7.0, 10.6, 24.0), V(0, 11.4, 22.6), V(7.0, 10.6, 24.0), V(11.6, 7.0, 23.4)], [0.95] * 5, st, 'bar')
    for sx in (-1, 1):
        m.limb(V(sx * 9.6, 8.6, 23.7), V(sx * 13.0, 5.9, 23.2), 1.45, 1.45, dk, 'gr%d' % sx)
        m.limb(V(sx * 7.6, 10.4, 24.2), V(sx * 9.6, 10.8, 28.4), 0.45, 0.45, st, '~mir%d' % sx)
        m.ball(V(sx * 9.9, 10.8, 29.6), (2.3, 0.9, 1.7), dk, 'mir%d' % sx, n=3)
    m.group(0, -18)
    wheel(m, 0, -18.5, 8.8, 6.2)
    m.soft(V(0, -20.0, 14.6), (3.9, 9.6, 3.6), red, 0.7, 0.75, flat=0.9, line='rmud')
    m.ball(V(0, -29.0, 14.0), (2.2, 1.0, 1.7), glow('#ff4a3c', 1.6), '~tl', n=3)
    for sx in (-1, 1):
        m.group(sx * 7, -17, -4)
        m.soft(V(sx * 6.8, -15.6, 13.2), (2.5, 5.0, 4.0), leather('#8a5a34'), 0.55, 0.6, line='bag%d' % sx)
        m.box(V(sx * 9.0, -15.6, 12.8), (0.9, 1.5, 5.0), leather('#ffcf8a'), 0.3, None, '~bs%d' % sx)
    return m


HUB = (0, -4, 81)  # where the rotor sits (side, forward, up); the blades are drawn by the game (frontend: core/art/heli.js)
TAIL = (5.2, -104, 63)  # ...and the small one at the tail, on the side that is seen


def helicopter(seen=-1):
    """The rescue helicopter, side doors open, without its blades. `seen`: the side that is towards the viewer (-1 its right one), there the tail rotor sits."""
    m = Model()
    red = mat('#f2512d', rough=0.24, spec=0.6, coat=0.6, wear=0.45, ao=0.5, mottle=0.1)
    white = mat('#ffffff', rough=0.28, spec=0.5, coat=0.5, ao=0.4, wear=0.2)
    yel = mat('#ffc93c', rough=0.3, spec=0.5, coat=0.4, ao=0.35, wear=0.4)
    dk, st = mat('#3a4256', rough=0.6, ao=0.5, wear=0.3), steel('#c5d1e0')
    inside = mat('#2b3245', rough=0.85, ao=0.7)
    glass = mat('#6fc3ea', rough=0.08, spec=0.9, coat=0.8, ao=0.12, emit=0.08)
    shine = mat('#e4f8ff', rough=0.2, ao=0, emit=0.4)
    lea = leather('#a8623a')
    # skids
    for sx in (-1, 1):
        m.tube([V(sx * 25, -36, 2.6), V(sx * 25, 28, 2.4), V(sx * 25, 40, 4.2), V(sx * 25, 48, 10)], [2.3, 2.4, 2.3, 1.9], st, 'skid%d' % sx)
        for f in (-20, 18):
            m.tube([V(sx * 25, f, 3), V(sx * 22, f, 10), V(sx * 13, f, 18)], [2.0, 1.9, 1.9], dk, 'strut%d%d' % (sx, f))
        m.box(V(sx * 27.5, -1, 11.5), (9, 34, 2.0), st, 0.7, None, 'step%d' % sx)
    # tail boom, fin and stabilisers
    m.limb(V(0, -28, 47), V(0, -103, 53), 12.5, 5.0, red, 'boom')
    m.limb(V(0, -60, 49.4), V(0, -72, 50.4), 10.1, 9.1, white, '~band')
    m.box(V(0, -84, 51.5), (44, 11, 2.6), white, 1.0, None, 'stab', ty=0.9)
    for sx in (-1, 1):
        m.box(V(sx * 22, -84, 54), (2.4, 13, 11), red, 0.9, None, 'end%d' % sx)
    G = T(V(-1.7, 0, 0)) @ R('Z', 90) @ R('X', 90)  # drawn in the plane of (back, up)
    m.prism([(88, 50), (112, 48), (124, 82), (110, 84)], 3.4, red, G, 1.0, 'fin')
    m.prism([(104.6, 72), (120.6, 71), (124, 82), (110, 84)], 4.4, white, T(V(0.5 * seen, 0, 0)) @ G, 0.8, '~fint')
    m.cyl(V(-seen, -104, 63), V(seen * 5.4, -104, 63), 3.0, 2.4, st, 0.6, 'thub')
    # hull: red below, white above, a yellow line between them
    m.soft(V(0, 3, 35), (28.5, 46, 21), red, 0.68, 0.7, line='hull')
    m.soft(V(0, -8, 48), (26.0, 34, 17), white, 0.7, 0.72, line='top')
    m.soft(V(0, 1.6, 40.5), (28.9, 45.6, 2.7), yel, 0.4, 0.7, line='~line')
    # windscreen: two panes and a post, and the small window below it for the pilot's feet
    m.soft(V(0, 17, 46.5), (25.4, 30, 17.4), glass, 0.8, 0.8, line='wind')
    m.tube([V(0, 47.6, 38), V(0, 47.4, 48), V(0, 43.4, 56.4), V(0, 35, 62), V(0, 24, 64.4), V(0, 14, 65)], [1.6, 1.8, 1.9, 1.9, 1.9, 1.8], white, 'post')
    m.tube([V(-24.6, 14, 38), V(-25.6, 14, 48), V(-21.4, 14, 58), V(-11, 14, 63.4), V(0, 14, 64.4), V(11, 14, 63.4), V(21.4, 14, 58), V(25.6, 14, 48), V(24.6, 14, 38)], [1.7] * 9, white, 'arch')
    for sx in (-1, 1):
        m.soft(V(sx * 10.4, 36.4, 57.2), (1.7, 5.4, 1.0), shine, 0.8, 0.8, rot=R('X', 40), line='~sh%d' % sx)
        m.soft(V(sx * 14.6, 33.6, 56.8), (0.9, 3.8, 0.8), shine, 0.8, 0.8, rot=R('X', 40), line='~sg%d' % sx)
    # nose: lamp and bumper
    m.soft(V(0, 45.4, 29.4), (11, 4.6, 5.4), dk, 0.6, 0.7, line='nose')
    for sx in (-1, 1):
        m.ball(V(sx * 5.2, 49.2, 29.6), (3.4, 1.6, 3.4), glow('#fff3b8', 2.6), '~lamp%d' % sx, n=3)
    # doors: the way in is open, the door is pushed back along the hull
    for sx in (-1, 1):
        m.box(V(sx * 24.6, -5, 34.6), (9.2, 32, 33), inside, 3.4, None, 'way%d' % sx)
        m.soft(V(sx * 28.2, -5, 22.6), (2.6, 14.5, 2.6), lea, 0.6, 0.6, line='seat%d' % sx)
        for f in (-21.6, 11.6):
            m.tube([V(sx * 28.6, f, 19), V(sx * 29.6, f, 36), V(sx * 26.2, f, 52)], [1.5, 1.6, 1.5], yel, 'jamb%d%d' % (sx, f))
        m.tube([V(sx * 26.2, -22, 52), V(sx * 26.2, 12, 52)], [1.5, 1.5], yel, 'jamb%d' % sx)
        m.box(V(sx * 28.4, -5, 18.4), (3.6, 36, 2.6), yel, 0.8, None, 'sill%d' % sx)
        m.box(V(sx * 25.6, -35, 36), (3.0, 24, 28), white, 2.4, R('Z', sx * -13), 'door%d' % sx)
        m.box(V(sx * 26.4, -35.4, 41.5), (2.8, 15, 11), glass, 2.2, R('Z', sx * -13), '~dw%d' % sx)
        m.box(V(sx * 26.4, -35.2, 28.6), (2.8, 24, 4.4), red, 0.6, R('Z', sx * -13), '~ds%d' % sx)
    # engine on top, exhausts, and the mast
    m.soft(V(0, -9, 63), (14.0, 25, 8.4), red, 0.7, 0.75, line='engine')
    m.soft(V(0, 14.8, 64.4), (8.0, 4.0, 4.4), inside, 0.7, 0.8, line='intake')
    for sx in (-1, 1):
        m.tube([V(sx * 9, -24, 63), V(sx * 12, -32, 64), V(sx * 14.6, -38, 65.6)], [3.6, 3.7, 3.9], st, 'exh%d' % sx)
        m.ball(V(sx * 15.0, -38.9, 65.8), (3.0, 1.2, 3.0), inside, '~exo%d' % sx, n=3)
        m.box(V(sx * 13.8, -10, 64), (1.4, 16, 3.0), dk, 0.4, None, '~vent%d' % sx)
    m.cyl(V(0, -4, 68), V(0, -4, 80), 3.8, 2.8, st, 0.6, 'mast')
    m.ball(V(0, -4, 80.4), (5.4, 5.4, 2.8), dk, 'hub', n=3)
    m.ball(V(0, -30, 66.4), (2.0, 2.0, 1.7), glow('#ff4a3c', 1.8), '~beacon', n=3)
    return m
