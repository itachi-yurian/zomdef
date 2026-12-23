"""
Dances and gestures. A survivor who dances turns to the viewer, so every emote is one strip of frames
(the game mirrors it for whoever was looking left). Each frame has two layers around the head, which the
game draws in between with its own face, hair and hat:
    b  the whole body without its head
    f  the parts of arms and props that are in front of the head
Where the head goes in each frame (moved, tilted, turned, with which face) travels along in the manifest.

A move is a function of t (0..1) that returns a pose; whatever it leaves out stays as in REST. All points
are (side, forward, up); hands are given relative to the chest, so they go along when it leans or turns.
"""
import os

from people import *

FPS = 12
REST = dict(
    hip=(0, 0, 0),  # the pelvis moves
    yaw=0, pel=0, twist=0,  # degrees: everything turns / just the pelvis / the chest on top of it
    lean=4, tilt=0,  # the chest: forward / to the side
    fr=(3.7, 1.0, 0), fl=(-3.7, -1.0, 0), tr=0, tl=0, yr=9, yl=-9,  # feet: where, toes up or down, turned out
    kr=(0.15, 1, 0), kl=(-0.15, 1, 0),  # which way the knees point
    hr=(9.8, 4.4, 13.0), hl=(-9.8, 4.4, 13.0),  # hands
    er=(0.9, -0.5, -0.7), el=(-0.9, -0.5, -0.7),  # which way the elbows point
    gr='fist', gl='fist', dr=None, dl=None,  # 'fist' or 'hand' (open), and where the fingers point
    sr=0, sl=0,  # shoulders up
    turn=0, roll=0, nod=(0, 0),  # head: turned (degrees), tilted (degrees), moved a little (side, down)
    mood='', prop=None, skates=False,
    stretch=1.42,  # how much longer than real an arm may get
)
MOODS = ['', 'happy', 'sad', 'wow', 'cool', 'dizzy']  # '' = the player's own face


# ---- timing --------------------------------------------------------------------------------------------
def sn(t, k=1, at=0.0):
    """A sine: k times per strip."""
    return math.sin(TAU * (t * k + at))


def ease(x):
    return x * x * (3 - 2 * x)


def lerp(a, b, k):
    if isinstance(a, (tuple, list)):
        return tuple(lerp(p, q, k) for p, q in zip(a, b))
    return a + (b - a) * k


def K(t, *keys, hold=0.0, loop=True):
    """Goes through `keys` at equal distances (or at the times given as (time, value) pairs, see KT); `hold`: share of the time it rests on each."""
    n = len(keys)
    x = (t % 1.0) * n if loop else min(max(t, 0.0), 1.0) * (n - 1)
    i = min(int(x), n - 1)
    k = min(1.0, max(0.0, (x - i) / max(1e-6, 1 - hold)))
    return lerp(keys[i], keys[(i + 1) % n if loop else min(i + 1, n - 1)], ease(k))


def KT(t, *keys):
    """The same with times: (time 0..1, value) pairs in order; stays on the first and last."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, a), (t1, b) in zip(keys, keys[1:]):
        if t <= t1:
            return lerp(a, b, ease((t - t0) / max(1e-6, t1 - t0)))
    return keys[-1][1]


def hop(t, k=1, h=5.0, at=0.0):
    """Height of k even hops."""
    return h * abs(math.sin(math.pi * (t * k + at)))


def P(**k):
    return {**REST, **k}


# ---- the dancer ----------------------------------------------------------------------------------------
SHO = (7.7, 0.3, 21.0)
NECK = V(0, 0.8, 23.4)
L1, L2 = 6.9, 7.2


def frames_of(p):
    """The matrices of pelvis and chest."""
    root = T(V(p['hip'][0], p['hip'][1], 0)) @ R('Z', p['yaw'])
    z = 10.0 + p['hip'][2]
    pel = root @ T(0, 0, p['hip'][2]) @ T(0, 0, 10) @ R('Z', p['pel']) @ R('Y', p['tilt'] * 0.25) @ T(0, 0, -10)
    chest = root @ T(0, 0, z) @ R('Z', p['twist']) @ R('Y', p['tilt']) @ R('X', p['lean']) @ T(0, 0, -10)
    return root, pel, chest


def dancer(p):
    """-> (body, arms): two models in the same space; props held in the hands belong to the arms."""
    body, arms = Model(), Model()
    root, pel, chest = frames_of(p)
    pa, boot = cloth('#4a5d92', mottle=0.3), leather('#8a5530', mottle=0.25)
    sole = leather(dark('#8a5530', 0.35))
    ri = root.inverted()
    pl = ri @ pel  # the pelvis inside the root frame, where the feet are
    body.push(root)
    for side, ft, toe, yw, kn in ((1, p['fr'], p['tr'], p['yr'], p['kr']), (-1, p['fl'], p['tl'], p['yl'], p['kl'])):
        hip = pl @ V(side * 3.2, 0, 10.6)
        ft = V(*ft)
        far = (ft + Vector((0, 0, 1.6)) - hip).length
        l = 5.6 * max(1.0, min(1.35, far / 11.1))  # a leg may stretch a little, as in any cartoon
        leg(body, hip, ft, V(*kn), pa, boot, r=(3.25, 2.75), l1=l, l2=l, shoe_size=(2.95, 4.5, 2.4), yaw=yw, toe=toe)
        if p['skates']:
            M = T(ft) @ R('Z', yw) @ R('X', toe)
            body.box(M @ V(0, 1.4, -0.9), (0.9, 9.0, 1.7), steel('#c9d6e6'), 0.3, R('Z', yw) @ R('X', toe), '~blade%d' % side)
        k, e = ik2(hip, ft + Vector((0, 0, 1.6)), l, l, V(*kn))
        body.cyl(e + (k - e) * 0.05, e + (k - e) * 0.5, 3.0, 3.35, sole, 0.5, 'cuff%d' % side)
    body.pop()
    body.push(pel)
    body.soft((0, 0, 11.4), (6.5, 4.9, 3.6), pa, 0.7, 0.8, line='hips')
    body.pop()
    body.push(chest)
    torso(body, 0, 0)
    body.pop()
    body.pop()
    arms.push(chest)
    sh, sk = shirt_t(), skin_t()
    inv = chest.inverted()
    for side, tgt, el, g, d, up in ((1, p['hr'], p['er'], p['gr'], p['dr'], p['sr']), (-1, p['hl'], p['el'], p['gl'], p['dl'], p['sl'])):
        if tgt is None:
            continue
        w = len(tgt) == 4  # (side, forward, up, 'w'): a point of the world, like the floor
        q = inv @ V(*tgt[:3]) if w else V(*tgt)
        sho = V(side * SHO[0], SHO[1], SHO[2] + up)
        k = max(1.0, min(p['stretch'], (q - sho).length / (0.985 * (L1 + L2))))
        l1, l2, b = L1 * k, L2 * k, V(*el)
        arm(arms, sho, q, b, sh, sk, side=side, hsize=1.06, grip=None, r=(2.7, 2.2), l1=l1, l2=l2, cuff=0.95, torn=False)
        e, wr = ik2(sho, q, l1, l2, b)
        arms.add(torus_mesh(2.75, 0.75, 26, 8), shirt_t(0.55), aim_matrix(sho + (e - sho) * 0.95, e + (e - sho)), 'cuff%d' % side)
        dd = V(*d) if d is not None else wr - e
        (hand if g == 'hand' else fist)(arms, wr, dd, sk, 1.05, side=side)
    if p['prop']:
        p['prop'](body, arms, p)
    arms.pop()
    return body, arms


def head_place(p):
    """Where the game puts the head: moved by (x, y) on the screen (world units), tilted (degrees), which way it looks (degrees)."""
    _, _, chest = frames_of(p)
    d = chest @ NECK - NECK
    x, y = d.x + p['nod'][0], -(d.y * SE + d.z * CE) + p['nod'][1]
    return x, y, p['tilt'] * 0.55 + p['roll'], p['yaw'] + p['twist'] + p['turn']


HOLD = None


def ghost(model):
    """The same model, but it only cuts away what is behind it."""
    h = mat('#000000', ao=0).copy()
    h.name = 'holdout'
    m = Model()
    m.parts = [(me, h, M, 'hold') for me, _, M, _ in model.parts]
    return m


def layer(p, which):
    body, arms = dancer(p)
    if which == 'b':
        body.merge(arms)
        return body
    m = Model()
    m.merge(ghost(body))
    x, y, roll, look = head_place(p)
    hd = Model()
    _, _, chest = frames_of(p)
    d = chest @ NECK - NECK
    hd.push(T(d) @ T(NECK) @ R('Y', p['tilt'] * 0.55 + p['roll']) @ T(-NECK) @ T(V(p['nod'][0], 0, -p['nod'][1] / CE)))
    head_frame(hd)
    hd.add(sphere_mesh(4), mat('#000000', ao=0), T(0, 0, 0.8) @ S(9.6, 9.2, 9.2), 'hold')
    hd.pop()
    hd.pop()
    m.merge(ghost(hd))
    m.merge(arms)
    return m


# ---- things to hold --------------------------------------------------------------------------------------
def frame(p, along, front=(0, 1, 0.5)):
    """A frame at p with +Z along `along` and its front (-Y, like all models) turned towards `front`."""
    z = V(*along).normalized()
    f = V(*front)
    f = (f - z * f.dot(z)).normalized()
    y = -f
    x = y.cross(z)
    M = Matrix((x, y, z)).transposed().to_4x4()
    M.translation = V(*p)
    return M


def grip(p, side=1, up=1.6):
    """Where something held in that hand sits: a little beyond the wrist."""
    q = p['hr' if side > 0 else 'hl']
    return (q[0], q[1] + 1.2, q[2] + up)


GOLD = dict(metal=0.3, rough=0.26, spec=0.7, ao=0.35)


def tears(t):
    def draw(body, arms, p):
        w = glow('#8fdcff', 1.1)
        for k in range(8):
            q, sd = (t * 2 + k / 4) % 1.0, 1 if k < 4 else -1
            if 0.04 < q < 0.96:
                arms.ball(V(sd * (7.4 + 10.5 * q), 8.6 + 2.5 * q, 33.5 + 15.0 * q - 32.0 * q * q), (1.35, 1.35, 1.9), w, '~tear%d' % k, n=3)
    return draw


def guitar(body, arms, p):
    at, to = V(4.6, 10.6, 13.0), V(-16.5, 9.6, 24.2)
    L = (to - at).length
    a = to - at
    arms.push(frame((4.6, 10.6, 13.0), (a.x, -a.y, a.z), (0, 1, 0.5)))
    red = mat('#e4323c', rough=0.25, spec=0.6, coat=0.6, ao=0.35)
    pts = [(1.24 * x, 1.2 * y) for x, y in ((-1.8, 4.4), (-4.6, 6.8), (-5.4, 3.0), (-3.7, 0.0), (-5.8, -3.6), (-3.4, -7.4), (1.6, -7.4), (5.0, -4.2), (3.6, 0.2), (4.9, 4.4), (3.0, 5.6), (1.8, 4.2))]
    arms.prism(pts, 2.2, red, R('X', 90) @ T(0, 0, -1.1), 0.7, 'guitar')
    arms.prism([(-3.2, 3.2), (1.7, 3.2), (4.0, -1.2), (3.0, -5.6), (-1.2, -4.2)], 0.5, mat('#fff4e0', rough=0.4, ao=0.2), T(0, -1.35, 0) @ R('X', 90) @ T(0, 0, -0.25), 0.15, '~plate')
    arms.box((0, -1.7, -1.6), (3.2, 0.6, 1.1), ink_mat(), 0.2, None, '~pick')
    arms.box((0, -1.7, 1.2), (3.2, 0.6, 1.1), ink_mat(), 0.2, None, '~pick2')
    arms.box((0, -0.7, L * 0.5 + 1.6), (1.9, 1.3, L - 3.0), leather('#8a5a34'), 0.35, None, 'neck')
    arms.prism([(-1.5, 0), (1.5, 0), (2.6, 4.2), (0.8, 5.4), (-1.7, 4.4)], 1.2, ink_mat('#2b2f42'), T(0, -0.6, L - 0.4) @ R('X', 90) @ T(0, 0, -0.6), 0.3, 'headst')
    arms.pop()


def ballpath(t, k):
    """Three-ball cascade: where ball k is."""
    q = (t + k / 3) % 1.0
    sd, u = (1, q * 2) if q < 0.5 else (-1, q * 2 - 1)
    D = 0.37
    if u < D:
        x = u / D
        return (sd * (10.6 - 6.2 * ease(x)), 11.6, 19.6 - 2.6 * math.sin(math.pi * x))
    x = (u - D) / (1 - D)
    return (sd * (4.4 - 15.0 * x), 11.6 - 1.4 * math.sin(math.pi * x), 19.6 + 122 * x * (1 - x))


def balls(t):
    def draw(body, arms, p):
        for k, c in enumerate(('#ff5a4e', '#ffd23e', '#3fb4ff')):
            arms.ball(V(*ballpath(t, k)), 2.5, mat(c, rough=0.3, spec=0.6, coat=0.4, ao=0.2), 'ball%d' % k, n=3)
    return draw


def desk(t):
    """Two decks and a mixer on a stand (it stays on the ground)."""
    def draw(body, arms, p):
        body.box(V(0, 15.5, 5.8), (25.0, 9.0, 11.6), mat('#3a3560', rough=0.5, ao=0.4), 1.2, None, 'desk')
        for i, c in enumerate(('#ff4f9a', '#42e0ff', '#ffe14d', '#42e0ff', '#ff4f9a')):
            body.box(V((i - 2) * 4.6, 20.1, 6.2), (3.0, 0.7, 2.2 + 5.2 * abs(sn(t, 2, i * 0.19))), glow(c, 1.6), 0.3, None, '~eq%d' % i)
        body.box(V(0, 15.0, 12.2), (26.6, 9.8, 1.4), mat('#5a549a', rough=0.4, ao=0.3), 0.5, None, 'top')
        for sx in (-1, 1):
            body.cyl(V(sx * 7.6, 15.0, 12.9), V(sx * 7.6, 15.0, 13.7), 4.4, 4.4, ink_mat('#23233a'), 0.2, 'disc%d' % sx)
            body.cyl(V(sx * 7.6, 15.0, 13.7), V(sx * 7.6, 15.0, 14.0), 1.5, 1.5, mat('#ffb52e' if sx > 0 else '#46d28c', ao=0), 0.1, '~lab%d' % sx)
            a = TAU * t * 2
            body.box(V(sx * 7.6 + 2.9 * math.cos(a), 15.0 + 2.9 * math.sin(a), 13.8), (0.9, 0.9, 0.4), mat('#ffffff', ao=0), 0.1, None, '~dot%d' % sx)
        for i in range(3):
            body.box(V((i - 1) * 1.5, 15.0 + (i % 2) * 1.5, 13.2), (0.7, 2.0, 0.9), mat('#ffffff', ao=0), 0.1, None, '~fad%d' % i)
    return draw


def trophy(body, arms, p):
    g = mat('#ffc93c', **GOLD)
    x, f, u = grip(p, 1, 2.4)
    arms.push(T(V(x, f, u)) @ R('Y', 7))
    arms.add(lathe_mesh([(0, 0), (3.0, 0), (3.1, 0.9), (1.5, 1.7), (1.0, 3.4), (1.5, 4.6), (4.4, 7.0), (5.2, 11.6), (5.4, 12.2), (4.7, 12.2), (4.2, 9.0), (0, 7.4)], 40, 1), g, None, 'cup')
    for sx in (-1, 1):
        arms.tube([(sx * 4.6, 0, 10.8), (sx * 8.0, 0, 11.0), (sx * 7.6, 0, 7.4), (sx * 3.6, 0, 6.2)], [0.75] * 4, g, 'cuph%d' % sx)
    star = [(math.cos(TAU * i / 10 + math.pi / 2) * (2.2 if i % 2 == 0 else 1.0), math.sin(TAU * i / 10 + math.pi / 2) * (2.2 if i % 2 == 0 else 1.0)) for i in range(10)]
    arms.prism(star, 0.8, mat('#ffffff', ao=0, emit=0.5), T(0, -4.9, 8.8) @ R('X', 80), 0.1, '~star')
    arms.pop()


def maraca(p, side, along, c):
    def draw(arms):
        arms.push(frame(grip(p, side, 0.6), along))
        arms.cyl((0, 0, -3.0), (0, 0, 4.4), 0.75, 0.85, leather('#b9793f'), 0.3, 'mh%d' % side)
        arms.ball((0, 0, 7.8), (3.4, 3.4, 4.3), mat(c, rough=0.35, spec=0.5, coat=0.3, ao=0.3, stripes=('#fff0b8', 1.15, 0.36, 'z')), 'mb%d' % side)
        arms.pop()
    return draw


def bucket(t, bit):
    def draw(body, arms, p):
        arms.push(T(V(-4.8, 10.8, 12.2)) @ R('Y', -6) @ S(1.14))
        arms.add(lathe_mesh([(0, 0), (3.9, 0), (5.3, 8.2), (4.7, 8.2), (0, 7.4)], 40), mat('#ffffff', rough=0.6, ao=0.3), None, 'bucket')
        for i in range(8):
            a = TAU * i / 8
            arms.limb((4.15 * math.cos(a), 4.15 * math.sin(a), 0.5), (5.3 * math.cos(a), 5.3 * math.sin(a), 7.6), 0.75, 0.95, mat('#e8323f', ao=0.2), '~st%d' % i)
        corn = mat('#fff0bd', rough=0.8, ao=0.4, bump=0.6, bump_scale=1.6)
        for i, (x, y, z) in enumerate(((0, 0, 9.6), (2.4, 1.0, 9.0), (-2.4, 0.6, 9.1), (0.8, -2.6, 9.0), (-1.2, 2.6, 9.2), (3.2, -1.8, 8.6), (-3.2, -1.7, 8.7))):
            arms.ball((x, y, z), 1.75, corn, 'corn', n=3)
        arms.pop()
        if bit:
            arms.ball(V(p['hr'][0] - 0.6, p['hr'][1] + 2.6, p['hr'][2] + 2.2), 1.5, corn, 'bit', n=3)
    return draw


def rope(pts, r=0.62, c='#e6c48a', line='rope'):
    """Through points of the chest's space, or of the world: (side, forward, up, 'w')."""
    def draw(arms):
        inv = arms.stack[-1].inverted()
        arms.tube([inv @ V(*q[:3]) if len(q) == 4 else V(*q) for q in pts], [r] * len(pts), leather(c, mottle=0.3), line, 8)
    return draw


def lasso_loop(t):
    def draw(body, arms, p):
        a = TAU * t * 2
        hx, hf, hu = p['hr']
        cx, cf, cu = 1.5 + 2.0 * math.cos(a), 1.0 + 2.0 * math.sin(a), 46.5
        R1, R2, n = 15.5, 13.5, 30
        pts = []
        for i in range(n + 1):
            b = TAU * i / n
            x, f = R1 * math.cos(b), R2 * math.sin(b)
            pts.append((cx + x, cf + f, cu + 0.13 * (x * math.cos(a) + f * math.sin(a))))
        rope(pts, 0.75, '#e9c37c', 'loop')(arms)
        k = min(range(n), key=lambda i: (pts[i][0] - (cx + R1 * math.cos(a))) ** 2 + (pts[i][1] - (cf + R2 * math.sin(a))) ** 2)
        rope([(hx, hf + 1.0, hu + 1.5), ((hx + pts[k][0]) / 2, (hf + pts[k][1]) / 2, (hu + pts[k][2]) / 2 + 2.0), pts[k]], 0.75, '#e9c37c', 'loop')(arms)
    return draw


def hearts(t):
    def draw(body, arms, p):
        n = 28
        pts = []
        for i in range(n):
            a = TAU * i / n
            pts.append((16 * math.sin(a) ** 3 / 16, (13 * math.cos(a) - 5 * math.cos(2 * a) - 2 * math.cos(3 * a) - math.cos(4 * a)) / 16))
        for k in range(5):
            q = (t + k / 5) % 1.0
            sc = 2.9 * math.sin(math.pi * min(1, q * 1.15)) ** 0.6 if q < 0.87 else 0
            if sc < 0.4:
                continue
            x = (-17, 16, -14, 19, 21)[k] + 2.0 * sn(t, 1, k * 0.3)
            arms.push(T(V(x, 4.0, 26.0 + 23.0 * q)) @ R('X', 50))
            arms.prism([(sc * a, sc * b) for a, b in pts], 1.4, mat(('#ff4f7d', '#ff86ad', '#ff2f63')[k % 3], rough=0.35, spec=0.5, emit=0.25, ao=0.1), None, 0.3, 'heart%d' % k)
            arms.pop()
    return draw


def surfboard(t):
    def draw(body, arms, p):
        w = 5.5 * sn(t, 1)
        body.push(T(V(p['hip'][0] * 0.55, 0, p['fr'][2] - 1.0)) @ R('Y', w * 0.9) @ R('Z', 0))
        n = 26
        pts = [(16.5 * math.cos(TAU * i / n) * (1 - 0.1 * math.sin(TAU * i / n) ** 2), 6.0 * math.sin(TAU * i / n) * (1 - 0.16 * math.cos(TAU * i / n))) for i in range(n)]
        body.prism(pts, 1.7, mat('#ffd23e', rough=0.25, coat=0.6, spec=0.6, ao=0.3), T(0, 0, -1.0), 0.6, 'board')
        body.box((0, 0, 0.75), (29.0, 1.7, 0.5), mat('#ff6f3c', ao=0.1), 0.2, None, '~bs')
        for x in (-8.5, 9.5):
            body.box((x, 0, 0.78), (1.7, 10.2, 0.5), mat('#2fb6d8', ao=0.1), 0.2, None, '~bs%d' % x)
        body.pop()
        foam = mat('#e9fbff', rough=0.5, ao=0.2, emit=0.35)
        for i in range(9):
            q = (t * 2 + i / 9) % 1.0
            sd = 1 if i % 2 else -1
            body.ball(V(-15.5 - 5.0 * q + 1.4 * (i % 3), sd * (2.0 + 5.0 * q), 0.6 + 7.0 * q * (1 - q) + 1.2), 2.5 * (1 - q) + 0.5, foam, 'foam%d' % i, n=3)
    return draw


def skiprope(t, k):
    """The rope of k skips per strip: a bow between the hands that goes around once per skip."""
    def draw(body, arms, p):
        a = TAU * (t * k + 0.25)  # under the feet at the top of each hop
        r, l = p['hr'], p['hl']
        pts = []
        n = 18
        for i in range(n + 1):
            x = i / n
            b = math.sin(math.pi * x) ** 0.62
            R0 = 17.5 if math.sin(a) < 0 else 26.0
            pts.append((l[0] + (r[0] - l[0]) * x + (3.0 * math.sin(TAU * x) * -1), 2.5 + R0 * 0.62 * b * math.cos(a), r[2] + R0 * b * math.sin(a) + 0.4))
        rope(pts, 0.7, '#ff6f61')(arms)
        for sd in (1, -1):
            q = r if sd > 0 else l
            arms.cyl(V(q[0] - sd * 1.5, q[1] + 1.4, q[2]), V(q[0] + sd * 3.0, q[1] + 1.4, q[2] - 0.6), 0.95, 1.05, mat('#3fa7e8', rough=0.4, ao=0.2), 0.3, 'grip%d' % sd)
    return draw


def anchor(x, f):
    def draw(arms):
        st = steel('#9fb0c8')
        arms.push(arms.stack[-1].inverted() @ T(V(x, f, 0)) @ R('X', -30) @ R('Y', 16))
        arms.add(torus_mesh(1.7, 0.6, 24, 8), st, T(0, 0, 8.8) @ R('X', 90), 'aring')
        arms.cyl((0, 0, 1.0), (0, 0, 7.4), 1.0, 0.85, st, 0.3, 'shank')
        arms.cyl((-3.3, 0, 5.8), (3.3, 0, 5.8), 0.8, 0.8, leather('#8a5a34'), 0.3, 'stock')
        arms.tube([(-5.2, 0, 4.4), (-4.2, 0, 1.6), (0, 0, 0.6), (4.2, 0, 1.6), (5.2, 0, 4.4)], [0.5, 1.05, 1.3, 1.05, 0.5], st, 'flukes')
        for sx in (-1, 1):
            arms.prism([(0, 0), (2.4, 0.4), (0.6, 2.8)] if sx > 0 else [(0, 0), (-0.6, 2.8), (-2.4, 0.4)], 1.1, st, T(sx * 4.2, 0, 2.8) @ R('X', 90) @ T(0, 0, -0.55), 0.2, 'tip%d' % sx)
        arms.pop()
    return draw


def rake(body, arms, p):
    x, f = 10.0, 9.6
    wood = leather('#b9824a')
    arms.cyl(V(x, f, 1.4), V(x, f, 33.0), 0.95, 0.95, wood, 0.3, 'pole')
    g = mat('#5fd068', rough=0.4, spec=0.4, ao=0.15)
    arms.cyl(V(x, f, 32.0), V(x, f, 34.4), 1.7, 1.7, g, 0.3, 'clamp')
    for i in range(5):
        a = (i - 2) * 0.4
        q = V(x + 11.0 * math.sin(a), f, 34.0 + 11.0 * math.cos(a))
        arms.tube([V(x, f, 34.0), q, q + V(0, 2.8, 0.6)], [0.85, 0.85, 0.6], g, 'tines', 8)
    arms.tube([V(x + 6.6 * math.sin((i - 2) * 0.4), f, 34.0 + 6.6 * math.cos((i - 2) * 0.4)) for i in range(5)], [0.75] * 5, g, 'tines', 8)


def bells(p, side, along):
    def draw(arms):
        arms.push(frame(grip(p, side, 0.4), along))
        arms.cyl((0, 0, -3.2), (0, 0, 10.0), 0.95, 0.95, mat('#d8232f', rough=0.4, spec=0.4, ao=0.3), 0.3, 'bh%d' % side)
        g = mat('#ffcf3f', **GOLD)
        for i, z in enumerate((3.4, 6.4, 9.4)):
            for j in range(4):
                a = TAU * j / 4 + i * 0.8
                arms.ball((2.1 * math.cos(a), 2.1 * math.sin(a), z), 1.45, g, 'bell%d%d%d' % (side, i, j), n=3)
        arms.pop()
    return draw


def several(*fns):
    def draw(body, arms, p):
        for fn in fns:
            fn(arms)
    return draw


# ---- the moves -------------------------------------------------------------------------------------------
MOVES = {}
HANG = (9.8, 4.4, 13.0)
HIPS = (9.2, 2.4, 13.4)  # a hand on the hip


def mir(v):
    """The same point on the other side."""
    return (-v[0],) + tuple(v[1:])


def move(n=24):
    """Registers a move of n frames. (Which ones the game plays a second time mirrored is said in its own list.)"""
    def reg(fn):
        MOVES[fn.__name__] = (fn, n)
        return fn
    return reg


def inout(t, a=0.12, b=0.88):
    """0 … 1 … 0: into a gesture and out of it again."""
    return KT(t, (0, 0), (a, 1), (b, 1), (1, 0))


# gestures: once
@move(20)
def wave(t):
    a = inout(t, 0.14, 0.86)
    s = sn(t, 3.0)
    return P(hr=lerp(HANG, (15.0 + 3.0 * s, 3.0, 33.5 - 0.6 * abs(s)), a), er=(1, -0.2, -0.6), gr='hand' if a > 0.3 else 'fist', dr=(0.3 + 0.5 * s, 0.1, 1) if a > 0.3 else None, sr=1.6 * a,
             hl=lerp(mir(HANG), (-9.4, 3.0, 12.6), a), tilt=-5 * a + 1.5 * a * s, roll=5 * a, hip=(0.8 * a, 0, -0.2 * a), mood='happy' if 0.1 < t < 0.92 else '')


@move(20)
def cheer(t):
    a = inout(t)
    u = hop(t, 3, 6.0)
    air = min(1, u / 3)
    crouch = -1.8 * max(0, 1 - u / 1.6) * a
    s = sn(t, 3)
    hand_up = (13.2, 2.4, 35.0 - 3.0 * (1 - air))
    return P(hip=(0, 0, u + crouch), fr=(4.4 + air, 0.6 - 2.2 * air, u), fl=(-4.4 - air, -0.6 - 2.2 * air, u), tr=-26 * air, tl=-26 * air,
             hr=lerp(HANG, (hand_up[0] + 0.8 * s,) + hand_up[1:], a), hl=lerp(mir(HANG), (-hand_up[0] + 0.8 * s,) + hand_up[1:], a),
             er=(1, 0, -0.4), el=(-1, 0, -0.4), sr=2 * a, sl=2 * a, lean=4 - 6 * a * air, mood='happy' if 0.08 < t < 0.94 else '')


@move(20)
def clap(t):
    a = inout(t, 0.1, 0.9)
    c = abs(sn(t, 2.5, 0.25)) ** 0.8  # 1: apart, 0: together
    h = (1.6 + 7.4 * c, 11.0, 27.0 + 1.0 * c)
    s = sn(t, 1.25)
    return P(hr=lerp(HANG, h, a), hl=lerp(mir(HANG), mir(h), a), gr='hand', gl='hand', dr=(-0.3 + 0.7 * c, 0.4, 1), dl=(0.3 - 0.7 * c, 0.4, 1), er=(1, -0.3, -0.6), el=(-1, -0.3, -0.6),
             hip=(0, 0, -0.9 * c * a), tilt=4 * s * a, roll=4 * s * a, lean=2, mood='happy')


@move(24)
def laugh(t):
    a = inout(t, 0.1, 0.92)
    j = abs(sn(t, 6))
    f = KT(t, (0, 0), (0.4, 0), (0.54, 1), (0.84, 1), (1, 0))  # bends over and slaps the knee
    slap = abs(sn(t, 4))
    return P(hip=(0, -2.0 * f, -0.9 * j * a - 1.6 * f), lean=4 + a * lerp(-15, 22, f), hr=lerp(HANG, lerp((4.6, 7.6, 15.5), (8.4, 10.0, 11.5 + 6.5 * slap), f), a), hl=lerp(mir(HANG), (-4.2, 7.6, 14.8), a),
             er=(1.2, -0.2, -0.3), el=(-1.2, -0.2, -0.3), sr=0.8 * j, sl=0.8 * j, nod=(0, 0.8 * j * a), roll=lerp(-8, 6, f) * a, fr=(5.0, 1.5, 0), fl=(-5.0, -0.5, 0), mood='happy')


@move(20)
def salute(t):
    a = KT(t, (0, 0), (0.18, 1), (0.8, 1), (0.95, 0), (1, 0))
    st = KT(t, (0, 0), (0.07, 1), (0.16, 0), (1, 0))
    return P(hr=lerp(HANG, (9.4, 6.4, 35.2), a), gr='hand' if a > 0.5 else 'fist', dr=(-1, 0.35, 0.28) if a > 0.5 else None, er=(1, 0.1, -0.25), hl=lerp(mir(HANG), (-8.8, 1.2, 12.0), a),
             fr=(3.0, 0.4, 3.4 * st), fl=(-3.0, 0.4, 0), yr=16, yl=-16, lean=4 - 6 * a, sr=1.4 * a, hip=(0, 0, 0.3 * a))


@move(24)
def cry(t):
    s = sn(t, 4)
    h = (4.6, 9.4, 31.8 + 0.7 * s)
    return P(hip=(0, 0, -1.4 + 0.5 * s), lean=5, hr=h, hl=mir(h), er=(1, 0.1, -0.7), el=(-1, 0.1, -0.7), sr=1.2 + 0.9 * s, sl=1.2 + 0.9 * s, nod=(0, 1.0 - 0.6 * s), roll=6 * sn(t, 1),
             fr=(2.9, 1.2, 0), fl=(-2.9, 1.2, 0), yr=-16, yl=16, mood='sad', prop=tears(t))


@move(24)
def flex(t):
    a = inout(t, 0.1, 0.92)
    b = KT(t, (0, 0), (0.46, 0), (0.56, 1), (0.9, 1), (1, 1))  # first both arms up, then low in front
    j = abs(sn(t, 4))
    up, low = (12.2, 1.0, 31.5 + 1.0 * j), (4.6 - 0.6 * j, 11.4, 14.8 + 0.8 * j)
    h = lerp(up, low, b)
    return P(hr=lerp(HANG, h, a), hl=lerp(mir(HANG), mir(h), a), er=lerp((1.2, 0.1, -0.15), (1.3, 0.1, 0.5), b), el=mir(lerp((1.2, 0.1, -0.15), (1.3, 0.1, 0.5), b)), sr=lerp(2.0, 2.6, b) * a, sl=lerp(2.0, 2.6, b) * a,
             lean=4 + a * lerp(-8, 14, b), hip=(0, 0, -a * (0.6 + 2.0 * b + 0.5 * j)), fr=(5.6, 1.4, 0), fl=(-5.6, 0.4, 0), yr=22, yl=-22, roll=a * lerp(6, -5, b), mood='' if b > 0.5 else 'happy')


@move(24)
def bow(t):
    a = KT(t, (0, 0), (0.3, 1), (0.62, 1), (0.92, 0), (1, 0))
    return P(lean=4 + 50 * a, hip=(0, -5.0 * a, -0.8 * a), hr=lerp(HANG, (-2.6, 8.0, 15.0), a), hl=lerp(mir(HANG), (-16.5, -4.5, 22.0), a), gl='hand', el=(-1, -0.4, 0.2), er=(1.2, 0, -0.2),
             fr=(3.4, 1 + 2.5 * a, 0), fl=(-3.6, -1 - 5.0 * a, 0), turn=180 if a > 0.72 else 0, nod=(0, 1.5 * a if a <= 0.72 else 0.6), mood='happy')


@move(20)
def shrug(t):
    a = KT(t, (0, 0), (0.2, 1), (0.74, 1), (0.95, 0), (1, 0))
    k = KT(t, (0, 1), (0.42, 1), (0.56, -1), (1, -1))
    h = (16.5, 7.5, 20.0 + 1.0 * abs(sn(t, 2)))
    return P(hr=lerp(HANG, h, a), hl=lerp(mir(HANG), mir(h), a), gr='hand' if a > 0.4 else 'fist', gl='hand' if a > 0.4 else 'fist', dr=(0.9, 0.5, 0.5) if a > 0.4 else None, dl=(-0.9, 0.5, 0.5) if a > 0.4 else None,
             er=(0.3, -0.8, -1), el=(-0.3, -0.8, -1), sr=3.6 * a, sl=3.6 * a, roll=10 * a * k, nod=(0, 1.0 * a), tilt=3 * a * k, mood='wow' if a > 0.6 else '')


# rests and exercise: until you move
@move(24)
def sit(t):
    w = sn(t, 1)
    return P(hip=(0, -4.5, -6.2), lean=-15, fr=(5.0, 9.5, 0.6), fl=(-5.0, 9.5, 0.6), tr=-60, tl=-60, yr=18 + 16 * w, yl=-18 + 16 * w, kr=(0.35, 0.2, 1), kl=(-0.35, 0.2, 1),
             hr=(12.4, -11.0, 1.6, 'w'), hl=(-12.4, -11.0, 1.6, 'w'), gr='hand', gl='hand', dr=(0.5, -0.8, 0), dl=(-0.5, -0.8, 0), er=(1, -0.7, 0.1), el=(-1, -0.7, 0.1), roll=5 * w, nod=(0, 0.4 * abs(w)), mood='happy')


@move(24)
def pushups(t):
    """Side on, head to the viewer's right."""
    d = K(t, 0, 1, 0, 1, hold=0.12)
    z = 9.4 - 5.2 * d
    return P(yaw=90, hip=(-6.0, 0, z - 10 + 1.4), lean=76 + 3 * d, fr=(3.0, -15.0, 1.4), fl=(-3.0, -15.0, 1.4), tr=62, tl=62, kr=(0.1, -0.1, -1), kl=(-0.1, -0.1, -1),
             hr=(5.5, -9.0, 0.9, 'w'), hl=(5.5, 9.0, 0.9, 'w'), er=(0.8, -0.6, 0.2), el=(-0.8, -0.6, 0.2), mood='wow' if d > 0.6 else '')


# dances: until you move
@move(24)
def groove(t):
    """Step, touch, step, touch, with swinging arms."""
    x = K(t, -4.6, 4.6, hold=0.15)
    beat = abs(sn(t, 2))
    k = x / 4.6  # -1 left … 1 right
    lift = 3.0 * abs(sn(t, 1, 0.25)) ** 0.7
    right = K(t, 1, 0) > 0.5
    fr = (4.6 + x * (0.5 if k > 0 else 0.05), 0.8, lift if right else 0)
    fl = (-4.6 + x * (0.5 if k < 0 else 0.05), 0.8, 0 if right else lift)
    return P(hip=(x * 0.75, 0, -1.7 * beat), fr=fr, fl=fl, pel=-14 * k, twist=16 * k, tilt=7 * k,
             hr=(10.0 + 2.6 * k, 7.0 + 4.0 * k, 19.0 + 5.0 * k), hl=(-10.0 + 2.6 * k, 7.0 - 4.0 * k, 19.0 - 5.0 * k), er=(1, -0.4, -0.5), el=(-1, -0.4, -0.5), roll=-4 * k, nod=(0, 0.8 * beat), mood='happy')


@move(24)
def twist(t):
    s, c = sn(t, 3), sn(t, 1)
    return P(hip=(2.4 * s + 1.6 * c, 0, -3.0 + 1.0 * c), pel=32 * s, twist=-26 * s, yr=10 + 36 * s, yl=-10 + 36 * s, lean=6 - 8 * c, hr=(10.5 - 4.5 * s, 10.5 + 2.5 * s, 19.0), hl=(-10.5 - 4.5 * s, 10.5 - 2.5 * s, 19.0),
             er=(1.1, -0.3, -0.4), el=(-1.1, -0.3, -0.4), fr=(5.6, 1.6, 0), fl=(-5.6, 0.6, 0), roll=-7 * s, turn=-8 * s, mood='happy')


@move(24)
def robot(t):
    h = 0.66
    up, dn, out = (14.0, 5.5, 32.0), (14.5, 5.5, 9.0), (19.0, 4.0, 22.0)
    return P(lean=0, hr=K(t, up, up, dn, out, hold=h), hl=K(t, mir(dn), mir(out), mir(up), mir(dn), hold=h), er=(1.3, -0.5, -0.05), el=(-1.3, -0.5, -0.05), gr='hand', gl='hand', dr=K(t, (0.1, 0.2, 1), (0.1, 0.2, 1), (0.1, 0.2, -1), (1, 0.3, 0), hold=0.9),
             dl=K(t, (-0.1, 0.2, -1), (-1, 0.3, 0), (-0.1, 0.2, 1), (-0.1, 0.2, -1), hold=0.9), twist=K(t, -24, 0, 24, 0, hold=h), turn=K(t, 46, 0, -46, 0, hold=0.7), tilt=K(t, 0, 7, 0, -7, hold=h), hip=(K(t, 0, 2.2, 0, -2.2, hold=h), 0, -1.2 * abs(sn(t, 2)) ** 3),
             fr=(4.4, 1, K(t, 0, 0, 2.4, 0, hold=0.4)), fl=(-4.4, -0.5, K(t, 2.4, 0, 0, 0, hold=0.4)))


@move(24)
def disco(t):
    """Up to the sky, down across: twice. Mirrored after that."""
    k = K(t, 1, 0, 1, 0, hold=0.35)
    return P(hr=lerp((-6.5, 11.0, 11.0), (17.0, 2.5, 36.0), k), er=lerp((1.2, -0.2, 0.2), (1, -0.2, -0.5), k), sr=2.4 * k, hl=(-9.6, 2.2, 13.6), el=(-1.6, -0.5, 0.1), hip=(-4.0 * k + 1.8, 0, -2.2 * (1 - k)), pel=16 * k - 8, twist=-18 + 32 * k,
             tilt=-9 * k + 7, fr=(6.6, 2.0, 0), fl=(-4.8, -0.6, 0), yr=26, tl=0, turn=26 * k - 12, roll=-6 * k, mood='cool')


@move(24)
def zombie_shuffle(t):
    s, d = sn(t, 1), sn(t, 2)
    return P(hr=(9.0 + 1.6 * s, 14.0, 28.5 + 3.4 * d), hl=(-9.0 + 1.6 * s, 14.0, 27.5 - 3.4 * d), gr='hand', gl='hand', dr=(-0.1, 1, -0.9), dl=(0.1, 1, -0.9), er=(0.8, -0.2, -0.8), el=(-0.8, -0.2, -0.8), tilt=11 * s, hip=(3.6 * s, 0, -1.6 - 1.0 * abs(d)),
             fr=(5.0 + 1.5 * s, 1.4 + 2.0 * s, 2.6 * max(0, -sn(t, 1, 0.2))), fl=(-5.0 + 1.5 * s, -0.4 - 2.0 * s, 2.6 * max(0, sn(t, 1, 0.2))), lean=11, twist=10 * d, roll=-15 * s, nod=(0, 0.8), mood='dizzy')


@move(24)
def guitar_solo(t):
    b = abs(sn(t, 2))
    back = KT(t, (0, 0), (0.44, 0), (0.56, 1), (0.88, 1), (1, 0))  # leans back for the high notes
    k = K(t, 0.86, 0.6, 0.76, 0.42)
    at, to = (4.6, 10.6, 13.0), (-16.5, 9.6, 24.2)
    s = sn(t, 6)
    return P(prop=guitar, hr=(5.6 + 0.8 * s, 12.4, 13.8 + 2.6 * s), hl=(lerp(at[0], to[0], k), lerp(at[1], to[1], k) + 1.0, lerp(at[2], to[2], k) - 0.6), er=(1.2, -0.4, -0.1), el=(-1, -0.2, -0.8), fr=(7.4, 2.4, 0), fl=(-7.0, -0.6, 0), yr=26, yl=-26,
             hip=(0, 1.5 * back, -2.6 - 1.2 * b * (1 - back)), lean=lerp(9, -15, back), tilt=lerp(0, 5, back), nod=(0, 2.8 * b * (1 - back) - 1.0 * back), roll=lerp(5 * sn(t, 1), 8, back), mood='happy' if back > 0.4 else '')


@move(24)
def kata(t):
    """Guard, punch, guard, kick: mirrored the second time."""
    p = KT(t, (0, 0), (0.05, 0), (0.12, 1), (0.28, 1), (0.36, 0), (1, 0))
    k = KT(t, (0, 0), (0.5, 0), (0.6, 1), (0.74, 1), (0.86, 0), (1, 0))
    hr = lerp(lerp((6.0, 11.0, 22.5), (2.0, 19.0, 22.0), p), (9.5, 9.5, 23.0), k)
    hl = lerp(lerp((-6.5, 9.0, 19.0), (-9.2, 0.5, 15.0), p), (-9.5, 7.5, 19.5), k)
    return P(hr=hr, hl=hl, er=(1, -0.3, -0.7), el=(-1, -0.6, -0.5), twist=-28 * p + 10 * k, hip=(1.0 * p + 3.4 * k, 1.5 * p, -2.8 + 1.8 * k), tilt=13 * k, fr=(5.6, 3.0, 0), fl=lerp((-5.6, -2.5, 0), (-19.0, 5.0, 15.5), k), tl=-34 * k, yl=-20 - 40 * k, yr=20,
             kl=(-0.6, 1, 0.3), lean=8, roll=-8 * k)


@move(24)
def squat_kicks(t):
    s = sn(t, 2)
    r, l = max(0, s) ** 0.6, max(0, -s) ** 0.6
    up = 1 - max(r, l)
    return P(hip=(0, -1.5, -5.4 + 3.4 * up), fr=lerp((4.4, 1.5, 0.8 * up), (7.5, 14.0, 4.0), r), fl=lerp((-4.4, 1.5, 0.8 * up), (-7.5, 14.0, 4.0), l), tr=-42 * r, tl=-42 * l, hr=(-4.0, 9.0, 18.4), hl=(4.2, 10.4, 20.0), er=(1.3, 0.4, -0.1), el=(-1.3, 0.4, -0.1),
             lean=1, roll=6 * s, kr=(0.7, 1, 0.3), kl=(-0.7, 1, 0.3), mood='happy')


@move(24)
def pirouette(t):
    y = KT(t, (0, 0), (0.17, -30), (0.84, 720), (1, 720))
    a = KT(t, (0, 0), (0.17, 0), (0.32, 1), (0.7, 1), (0.88, 0), (1, 0))
    v = KT(t, (0, 1), (0.1, 0), (0.86, 0), (0.95, 1), (1, 1))  # and up with them
    h = lerp(lerp((19.5, 3.0, 23.0), (14.0, 2.0, 35.0), v), (2.8, 9.0, 21.5), a)
    return P(yaw=y, hr=h, hl=mir(h), er=(1, -0.2, -0.2), el=(-1, -0.2, -0.2), sr=2.5 * v, sl=2.5 * v, lean=0, hip=(0, 0, -1.2 + 3.4 * a), fr=lerp((5.0, 2.0, 0), (3.6, 2.4, 9.5), a), kr=(1, 0.5, 0.2), tr=30 * a, fl=lerp((-4.6, 0, 0), (-0.8, 0, 1.6), a), tl=36 * a, gr='hand', gl='hand',
             mood='happy')


@move(24)
def juggle(t):
    def hand_at(sd):
        h = (3 * t + (0 if sd > 0 else 0.5)) % 1.0
        if h < 0.555:
            x = h / 0.555
            return (sd * (10.6 - 6.2 * ease(x)), 10.0, 16.6 - 2.6 * math.sin(math.pi * x))
        x = (h - 0.555) / 0.445
        return (sd * (4.4 + 6.2 * ease(x)), 10.0, 16.6 + 1.0 * math.sin(math.pi * x))
    r, l = hand_at(1), hand_at(-1)
    b = abs(sn(t, 3))
    return P(hr=r, hl=l, gr='hand', gl='hand', dr=(-0.1, 1, 0.5), dl=(0.1, 1, 0.5), er=(1, -0.4, -0.6), el=(-1, -0.4, -0.6), hip=(1.5 * sn(t, 1), 0, -0.9 * b), lean=-2, fr=(5.0, 1.5, 0), fl=(-5.0, -0.5, 0), roll=5 * sn(t, 1), nod=(0, -0.6), mood='wow', prop=balls(t))


@move(24)
def dj_set(t):
    b = abs(sn(t, 4))
    up = KT(t, (0, 0), (0.5, 0), (0.6, 1), (0.92, 1), (1, 0))  # one hand in the air
    s = sn(t, 6)
    return P(hr=lerp((8.4 + 2.2 * s, 14.4, 15.2), (13.5, 4.0, 33.0 + 2.4 * b), up), gr='hand' if up < 0.5 else 'fist', dr=(0, 1, -0.4) if up < 0.5 else None, hl=lerp((-12.4, 2.0, 29.5), (-7.6 - 1.5 * s, 14.4, 15.2), up), gl='hand', dl=lerp((0.5, 0.1, 1), (0, 1, -0.4), up),
             er=(1, -0.3, -0.4), el=(-1.1, 0, -0.4), hip=(1.4 * sn(t, 1), 0, -1.1 * b), lean=6, nod=(0, 1.8 * b), roll=lerp(-10, 6, up), fr=(5, 0, 0), fl=(-5, 0, 0), sr=1.5 * up, mood='cool', prop=desk(t))


@move(24)
def champion(t):
    """The gold cup, up in the air: for level 100."""
    u = hop(t, 4, 4.6)
    air = min(1, u / 2.5)
    k = KT(t, (0, 0), (0.42, 0), (0.54, 1), (0.8, 1), (0.94, 0), (1, 0))  # a kiss for the cup
    x = 3.0 * sn(t, 1)
    pump = abs(sn(t, 2))
    return P(hr=lerp((14.0, 3.6, 33.5 + 1.5 * air), (6.0, 11.4, 21.5), k), er=(1, -0.2, -0.5), hl=lerp((-13.4, 2.0, 30.0 + 4.0 * pump), (-8.0, 10.0, 21.0), k), el=(-1.1, 0, -0.4), sr=2.0 * (1 - k), sl=1.6 * (1 - k), hip=(x, 0, u * (1 - 0.7 * k) - 0.8), fr=(4.8 + x * 0.6, 0.6 - 2.0 * air, u * (1 - 0.7 * k)),
             fl=(-4.8 + x * 0.6, -0.6 - 2.0 * air, u * (1 - 0.7 * k)), tr=-20 * air, tl=-20 * air, lean=2 - 4 * air, tilt=-3 * sn(t, 1), turn=20 * (1 - k) + 14 * k, roll=6 * (1 - k), mood='happy', prop=trophy)


@move(24)
def maracas(t):
    s, c = sn(t, 2), sn(t, 1)
    p = P(hr=(12.0 + 1.0 * c, 9.0, 24.0 + 6.0 * s), hl=(-12.0 + 1.0 * c, 9.0, 24.0 - 6.0 * s), er=(1, -0.3, -0.6), el=(-1, -0.3, -0.6), hip=(3.6 * c, 0, -1.4 * abs(s)), pel=20 * c, twist=-12 * c, tilt=-7 * c, fr=(5.0 + 1.6 * c, 1.4, 2.4 * max(0, -c)), fl=(-5.0 + 1.6 * c, 0.2, 2.4 * max(0, c)),
          roll=7 * c, mood='happy')
    p['prop'] = several(maraca(p, 1, (0.45, 0.5, 1 - 0.5 * s), '#ff7a2f'), maraca(p, -1, (-0.45, 0.5, 1 + 0.5 * s), '#1fb6a6'))
    return p


@move(24)
def popcorn(t):
    m = K(t, 0, 1, 0, 1, hold=0.2)  # hand to the mouth, twice
    c = sn(t, 1)
    wow = t > 0.55
    p = P(hr=lerp((-1.0, 11.4, 21.0), (3.0, 11.4, 27.0), m), er=(1.1, 0, -0.5), hl=(-8.6, 9.4, 14.0), el=(-1.1, -0.2, -0.3), hip=(1.2 * c, 0, -0.5 * abs(c)), roll=4 * c + 3 * m, tilt=2 * c, nod=(0, 0.5 * m), fr=(4.6, 1.4, 0), fl=(-4.6, -0.4, 0), mood='wow' if wow else 'happy')
    p['prop'] = bucket(t, 0.12 < m < 0.95)
    return p


@move(24)
def lasso(t):
    a = TAU * t * 2
    u = hop(t, 4, 2.6)
    c = sn(t, 1)
    return P(hr=(9.0 + 2.0 * math.cos(a), 2.0 + 2.0 * math.sin(a), 36.0), er=(1, -0.2, -0.5), sr=2.6, hl=mir(HIPS), el=(-1.6, -0.5, 0.1), hip=(2.0 * c, 0, u - 0.6), fr=(5.4 + 1.2 * c, 1.6, u if c > 0 else 0), fl=(-5.4 + 1.2 * c, 0, 0 if c > 0 else u), yr=24, yl=-24, tilt=4 * c, roll=5 * c, pel=8 * c, mood='happy', prop=lasso_loop(t))


@move(24)
def chicken(t):
    f = sn(t, 4)
    x = K(t, -1, 1, hold=0.2)
    peck = K(t, 0, 1, 0, 1, 0, 1, 0, 1)
    el = (1.3, -0.3, 0.45 * f + 0.1)
    return P(hr=(8.8, 5.6, 19.5 + 0.6 * f), hl=(-8.8, 5.6, 19.5 + 0.6 * f), er=el, el=mir(el), sr=0.8 + 0.9 * f, sl=0.8 + 0.9 * f, hip=(3.0 * x, -1.5, -3.0 - 0.8 * abs(f)), yaw=26 * x, lean=16 + 6 * peck, kr=(0.7, 1, 0), kl=(-0.7, 1, 0),
             fr=(4.6 + 1.6 * x, 1.5, 3.6 * max(0, sn(t, 2))), fl=(-4.6 + 1.6 * x, 0.5, 3.6 * max(0, -sn(t, 2))), yr=24, yl=-24, nod=(1.2 * x * peck, 1.6 * peck), roll=0, mood='wow')


# the dance of each month's season
@move(24)
def ice_dance(t):
    """January: long strides on skates."""
    s, c = sn(t, 1), sn(t, 1, 0.25)
    r, l = max(0, s) ** 0.8, max(0, -s) ** 0.8  # which leg is stretched out behind
    return P(skates=True, hip=(4.6 * -s, 0, -1.2), yaw=-24 * s, lean=26, fr=lerp((3.6, 2.0, 1.4), (13.5, -8.5, 6.0), r), fl=lerp((-3.6, 2.0, 1.4), (-13.5, -8.5, 6.0), l), tr=34 * r, tl=34 * l, yr=9 + 30 * r, yl=-9 - 30 * l,
             hr=(15.5 - 9.0 * r, 3.0 + 9.0 * r, 21.0), hl=(-15.5 + 9.0 * l, 3.0 + 9.0 * l, 21.0), er=(1, -0.5, -0.2), el=(-1, -0.5, -0.2), gr='hand', gl='hand', roll=-7 * s, turn=10 * s, mood='happy')


@move(24)
def big_heart(t):
    """February: a heart above the head."""
    s = sn(t, 1)
    b = abs(sn(t, 2))
    return P(stretch=1.9, hr=(2.6, -1.0, 47.5 + 0.8 * b), hl=(-2.6, -1.0, 47.5 + 0.8 * b), er=(1.6, 0, 0.5), el=(-1.6, 0, 0.5), sr=3.5, sl=3.5, gr='hand', gl='hand', dr=(-0.7, 0.6, -0.5), dl=(0.7, 0.6, -0.5), hip=(3.4 * s, 0, -1.3 * b), tilt=8 * s, pel=-10 * s, roll=7 * s,
             fr=(4.6 + 1.4 * s, 1, 2.0 * max(0, -s)), fl=(-4.6 + 1.4 * s, 0, 2.0 * max(0, s)), mood='happy', prop=hearts(t))


@move(24)
def lucky_jig(t):
    """March: arms still, quick feet. Mirrored the second time."""
    u = hop(t, 6, 3.4)
    air = min(1, u / 2)
    k = K(t, 0, 1, 0, 1, 0, 1, hold=0.1)
    up, cross = (3.0, 7.5, 10.5), (-0.5, 7.0, 0.4)
    rf = lerp(cross, up, k) if t < 0.67 else lerp((5.5, 1.0, 0), (9.5, 6.5, 5.0), k)
    return P(hr=(8.9, 0.6, 12.4), hl=(-8.9, 0.6, 12.4), lean=-1, hip=(0, 0, u), fr=(rf[0], rf[1], rf[2] + u * 0.6), tr=36 * k, fl=(-2.4, -0.5, u), tl=26 * air, yr=26, yl=-20, kr=(0.4, 1, 0.4), roll=4 * sn(t, 1), nod=(0, 0.3 * air), mood='happy')


@move(24)
def bunny_hop(t):
    """April: paws up and four hops."""
    u = hop(t, 4, 7.0)
    air = min(1, u / 3)
    x = 5.0 * sn(t, 1)
    k = sn(t, 1, 0.25)
    return P(hr=(5.0, 9.8, 27.0 + 1.0 * air), hl=(-5.0, 9.8, 27.0 + 1.0 * air), gr='hand', gl='hand', dr=(0, 0.8, -1), dl=(0, 0.8, -1), er=(1, -0.2, -0.7), el=(-1, -0.2, -0.7), yaw=30 * k, hip=(x, 0, u - 2.4 * (1 - air)), fr=(3.4, 0.6 - 2.5 * air, u * 1.0), fl=(-3.4, 0.6 - 2.5 * air, u * 1.0),
             tr=30 * air, tl=30 * air, lean=9, roll=-6 * k, nod=(0, -0.8 * air), mood='happy')


@move(24)
def bee_dance(t):
    """May: little wings and a waggle."""
    f = sn(t, 8)
    w = sn(t, 4)
    x = sn(t, 1)
    return P(hr=(14.0, -1.0, 25.0 + 2.6 * f), hl=(-14.0, -1.0, 25.0 + 2.6 * f), er=(1, -0.5, -0.4), el=(-1, -0.5, -0.4), gr='hand', gl='hand', dr=(1, -0.2, 0.3 + 0.4 * f), dl=(-1, -0.2, 0.3 + 0.4 * f), yaw=K(t, 0, 38, 0, -38), pel=26 * w, twist=-14 * w, hip=(5.0 * x + 1.5 * w, 1.5 * sn(t, 2), -2.0),
             fr=(4.2, 1.0, 2.4 * max(0, w)), fl=(-4.2, 0, 2.4 * max(0, -w)), lean=12, roll=6 * w, mood='happy')


@move(24)
def surf(t):
    """June: riding a wave."""
    s, c = sn(t, 1), sn(t, 1, 0.25)
    z = 3.4 + 2.4 * sn(t, 2)
    return P(yaw=0, twist=30, turn=18, hip=(1.6 * s, -1.0, -3.6 + z + 0.8 * c), lean=12, tilt=-9 * s, fr=(9.0, 0.8, z + 1.3 * s), fl=(-8.4, 0.2, z - 1.3 * s), yr=64, yl=30, kr=(1, 0.8, 0), kl=(-1, 0.8, 0), hr=(18.5, 3.0, 23.0 + 5.0 * s), hl=(-18.0, 3.0, 24.0 - 5.0 * s), er=(1, -0.4, -0.3), el=(-1, -0.4, -0.3),
             gr='hand', gl='hand', roll=6 * s, mood='happy', prop=surfboard(t))


@move(24)
def heave_ho(t):
    """July: hand over hand on a thick rope."""
    a = K(t, 0, 1, hold=0.05)  # which hand reaches out
    pull = abs(sn(t, 2))
    far, near = (15.5, 8.6, 14.0), (3.0, 9.0, 16.0)
    drag = 2.2 * abs(sn(t, 2, 0.12)) ** 2
    r, l = lerp(far, near, a), lerp(near, far, a)
    p = P(hr=(r[0], r[1], r[2]), hl=(l[0], l[1] + 0.6, l[2]), er=(0.8, -0.3, -0.8), el=(-0.6, -0.4, -1), twist=26, turn=16, tilt=-13 + 7 * pull, hip=(-3.0 + 1.5 * pull, 0, -3.0 + 0.6 * pull), fr=(8.6, 2.0, 0), fl=(-7.4, -0.8, 0), yr=50, yl=20, kr=(1, 0.8, 0), lean=5, roll=-3, mood='wow' if pull < 0.4 else '')
    p['prop'] = several(anchor(27.0 - drag, 2.0), rope([(29.0 - drag, -1.6, 9.0, 'w'), (24.0 - drag, 2.0, 10.0, 'w'), (15.5, 9.8, 14.2), (9.5, 10.6, 15.4), (3.0, 10.4, 15.6), (-5.0, 10.0, 11.0), (-12.0, 6.0, 5.0, 'w'), (-15.0, 6.5, 1.3, 'w'), (-19.0, 9.5, 1.2, 'w'), (-16.0, 13.5, 1.2, 'w'), (-10.0, 13.0, 1.2, 'w'), (-9.5, 9.5, 1.2, 'w')], 1.3, '#dcb36f'))
    return p


@move(24)
def front_crawl(t):
    """August: swimming on dry land."""
    def stroke(sd):
        a = TAU * (t * 2 + (0 if sd > 0 else 0.5))
        return (sd * (9.0 - 3.0 * max(0, math.cos(a))), 6.0 + 12.0 * math.cos(a), 24.5 + 9.5 * math.sin(a))
    b = sn(t, 2)
    q = sn(t, 6)
    return P(hr=stroke(1), hl=stroke(-1), gr='hand', gl='hand', er=(1.1, -0.4, 0.2), el=(-1.1, -0.4, 0.2), lean=26, twist=-20 * b, hip=(1.4 * b, -2.0, -1.8), fr=(4.0, -1.0, 2.4 * max(0, q)), fl=(-4.0, -1.0, 2.4 * max(0, -q)), turn=30 * b, roll=9 * b, mood='wow' if abs(b) > 0.7 else '')


@move(24)
def rope_skip(t):
    """September: three skips."""
    u = 6.4 * max(0.0, math.sin(TAU * (t * 3 + 0.5) - math.pi / 2)) ** 0.8
    air = min(1, u / 3)
    s = sn(t, 3)
    p = P(hr=(13.5, 4.0 + 1.0 * s, 15.0), hl=(-13.5, 4.0 + 1.0 * s, 15.0), er=(1, -0.6, -0.5), el=(-1, -0.6, -0.5), hip=(0, 0, u - 1.4 * (1 - air)), fr=(3.6, 0.6 - 2.0 * air, u), fl=(-3.6, 0.4 - 2.0 * air, u), tr=24 * air, tl=24 * air, lean=3, roll=3 * sn(t, 1), mood='happy')
    p['prop'] = skiprope(t, 3)
    return p


@move(24)
def rattle_bones(t):
    """October: knees together, knees apart, and the hands change sides."""
    k = K(t, -1, 1, -1, 1, hold=0.2)  # 1: knees apart
    c = sn(t, 1)
    x = 5.0 * k
    return P(hip=(2.0 * c, -3.0, -3.6 - 0.8 * abs(sn(t, 2))), lean=22, hr=(x * 1.2, 11.0, 14.5 + 1.0 * abs(k)), hl=(-x * 1.2, 12.2, 13.5), er=(1.2, -0.2, 0.2), el=(-1.2, -0.2, 0.2), kr=(0.9 * k, 1, 0), kl=(-0.9 * k, 1, 0), fr=(5.0, 1.0, 0), fl=(-5.0, 1.0, 0), yr=30 * k, yl=-30 * k,
             gr='hand', gl='hand', dr=(0, 0.6, -1), dl=(0, 0.6, -1), roll=8 * c, nod=(0, -0.5), mood='wow')


@move(24)
def rake_waltz(t):
    """November: once around the room with the best partner of the season."""
    y = 360 * t
    b = abs(sn(t, 3))
    st = sn(t, 1.5)
    return P(yaw=y, hr=(12.6, 8.0, 24.0), hl=(4.6, 9.6, 15.0), er=(1.1, -0.2, -0.2), el=(-1.1, -0.2, -0.3), hip=(0, 0, -1.0 + 1.6 * b), tilt=6 * sn(t, 1), fr=(4.0, 1.0 + 3.0 * st, 1.6 * b), fl=(-4.0, 1.0 - 3.0 * st, 0), lean=2, roll=6 * sn(t, 1), mood='happy', prop=rake)


@move(24)
def sleigh_bells(t):
    """December: bells in both hands, two shakes to each side."""
    k = K(t, 1, 1, -1, -1, hold=0.35)
    q = sn(t, 8)
    u = hop(t, 4, 3.4)
    air = min(1, u / 2)
    hi, lo = (16.0, 4.0, 31.0), (6.0, 11.0, 20.0)
    a = (k + 1) / 2
    r, l = lerp(lo, hi, a), mir(lerp(hi, lo, a))
    p = P(hr=(r[0], r[1], r[2] + 1.8 * q), hl=(l[0], l[1], l[2] + 1.8 * q), er=(1, -0.2, -0.5), el=(-1, -0.2, -0.5), hip=(3.6 * k, 0, u - 1.0 * (1 - air)), pel=-10 * k, twist=10 * k, tilt=7 * k, fr=(4.6 + 1.8 * k, 1.0, u if k > 0 else u * 0.3), fl=(-4.6 + 1.8 * k, 0, u if k < 0 else u * 0.3), roll=8 * k, turn=16 * k, mood='happy')
    p['prop'] = several(bells(p, 1, (0.5, 0.3, 1)), bells(p, -1, (-0.5, 0.3, 1)))
    return p


# ---- baking ----------------------------------------------------------------------------------------------
CELL_W, CELL_H, BASE = 80, 76, 22
DRAFT = os.environ.get('ART_DRAFT')  # half the resolution and every other frame, for a quick look


def strip(name):
    """The frames of a move as a sheet for bake.py."""
    fn, n = MOVES[name]
    if DRAFT:
        n //= 2
    cells = []
    for which in 'bf':
        for i in range(n):
            def put(col, row, i=i, which=which):
                layer(fn(i / n), which).place(col, row, CELL_W, CELL_H, 0, base=BASE)
            cells.append(('%s/0/%d' % (which, i), put))
    pose = []
    for i in range(n):
        p = fn(i / n)
        x, y, roll, look = head_place(p)
        pose.append([x, y, roll, look, MOODS.index(p['mood'])])
    return dict(name='e_' + name, cells=cells, cw=CELL_W, ch=CELL_H, base=BASE, ppu=2.0, low=1.25, masks=tuple(AOVS), pose=pose, **(dict(render=2.0) if DRAFT else {}))
