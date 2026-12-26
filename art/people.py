"""
Survivors in layers: legs, upper body with arms and weapon, head, hair and hats. Shirt, skin, hair and
weapon parts are recolourable (neutral grey plus a mask); the game composes them per player.

On a phone a survivor is about 30 points high, so they are made of few, big shapes in clear colours: a large
face with white eyes that looks up at the viewer, round hands, a plain shirt, a chunky weapon and a bold outline.
"""
from bodies import *
from weapons import WEAPONS, rubber
import hats

WARD = None  # raiders dress in fixed colours: dict(shirt=, skin=, hair=)
PANTS, BOOTS = '#5480d6', '#b06a38'
ARM = (7.0, 7.4)  # upper arm, forearm

# ink lines for survivors: a bold outline, and inside it only what matters
POST = dict(inner=0.8, outer=1.5, thin=0.42, crease=0, depth_edge=4.4, scrap=5.0, saturation=1.1, contrast=1.05)


def player_light():
    """Brighter and softer than the light on creatures: a colour stays itself in the shade too, and edges shine."""
    world_light(('#e4edff', 0.8), ('#cdbd96', 0.6), 0.85)
    sun((0.32, 0.64, -0.95), 2.0, '#fff4e0', 14)
    sun((-0.75, -0.75, -0.35), 1.2, '#cfe0ff', 10)  # rim from behind, right
    sun((0.75, -0.75, -0.35), 1.2, '#ffecc8', 10)  # rim from behind, left


def skin_t(**k):
    if WARD:
        return skin_mat(WARD['skin'], mottle=0.2)
    return mat('t', tint='skin', **{'rough': 0.6, 'spec': 0.25, 'ao': 0.35, 'ao_dist': 3, **k})


def shirt_t(level=0.66, **k):
    if WARD:
        return cloth(dark(WARD['shirt'], (0.66 - level) * 0.95) if level < 0.65 else WARD['shirt'], mottle=0.25)
    return mat((level,) * 3, tint='cloth', **{'rough': 0.8, 'spec': 0.12, 'ao': 0.38, 'ao_dist': 4, **k})


def hair_t(**k):
    if WARD:
        return hair_mat(WARD['hair'])
    return mat('t', tint='hair', **{'rough': 0.42, 'spec': 0.4, 'ao': 0.4, 'ao_dist': 3, **k})


# ---- legs ------------------------------------------------------------------------------------------
def one_leg(m, hip, ft, bend, pa, boot, side, yaw=0, toe=0, l1=5.6, l2=5.6, shaft=True):
    """A trouser leg that ends in a big boot."""
    leg(m, hip, ft, bend, pa, boot, r=(3.5, 3.1), l1=l1, l2=l2, shoe_size=(3.4, 4.9, 2.7), yaw=yaw, toe=toe)
    if shaft:
        k, e = ik2(hip, Vector(ft) + Vector((0, 0, 1.6)), l1, l2, bend)
        m.cyl(e + (k - e) * 0.05, e + (k - e) * 0.42, 3.35, 3.7, boot, 0.6, 'leg%ds' % (1 if hip[0] > 0 else 0))


def trousers(pants=PANTS, boots=BOOTS):
    return cloth(pants, mottle=0, wear=0, ao=0.45), leather(boots, mottle=0, wear=0.2)


def legs(anim, t, pants=PANTS, boots=BOOTS):
    """anim: 'run' (8 frames), 'idle', 'sit' (downed: legs stretched out), 'ride' (on a motorcycle) or 'flat' (dead)."""
    m = Model()
    pa, boot = trousers(pants, boots)
    if anim == 'ride':
        m.soft((0, 0, 13.0), (6.4, 5.4, 3.8), pa, 0.75, 0.82, line='hips')
        for side in (-1, 1):
            one_leg(m, V(side * 3.6, 1, 13.0), V(side * 8.2, 3.6, 4.6), V(side * 0.6, 1, 0.5), pa, boot, side, side * 6, 0, 7.0, 7.0, False)
        return m
    if anim == 'sit':
        m.soft((0, 0, 4.6), (6.4, 5.0, 4.0), pa, 0.75, 0.82, line='hips')
        for side, (f, x, u) in ((-1, (13.0, -6.0, 0)), (1, (9.0, 7.4, 0))):
            one_leg(m, V(side * 3.2, 1, 4.4), V(x, f, u), V(side * 0.2, 0.1, 1), pa, boot, side, side * 18, -58, 6.4, 6.4, False)
        return m
    run = anim == 'run'
    s = math.sin(TAU * t)
    hipz = 10.6 + (0.9 * abs(s) if run else 0)
    for side in (-1, 1):
        if run:
            f, u = gait(t, 6.4, 4.2, side)
            toe = -22 * (u / 4.2) + (10 if f > 3 and u < 0.5 else 0)
        elif anim == 'flat':
            f, u, toe = side * 0.8, 0.5 * (side > 0), 0
        else:  # wide, and one foot a little in front: two boots from every side
            f, u, toe = side * -1.5 + 0.3, 0, 0
        one_leg(m, V(side * 3.3, 0, hipz), V(side * (6.4 if anim == 'flat' else 4.1 if run else 4.8), f, u), V(side * 0.15, 1, 0), pa, boot, side, side * 9, toe)
    m.soft((0, 0, hipz + 0.8), (6.9, 5.2, 3.6), pa, 0.7, 0.8, line='hips')
    return m


# ---- upper body ------------------------------------------------------------------------------------
SLASH = [  # (grip position, weapon axis, torso twist)
    (V(10.4, 5.6, 14.6), V(0.30, 0.55, 0.80), -8),
    (V(11.4, -2.4, 19.4), V(0.75, -0.75, 0.50), 34),
    (V(11.6, 6.6, 18.4), V(0.80, 0.62, 0.10), 20),
    (V(4.0, 13.4, 17.6), V(0.0, 1.0, 0.02), -6),
    (V(-5.0, 11.6, 16.8), V(-0.86, 0.52, 0.0), -34),
    (V(-3.0, 9.4, 15.0), V(-0.70, 0.55, 0.45), -22),
]
CHOP = [
    (V(6.4, 7.4, 13.0), V(-0.34, 0.42, 0.84), -4),
    (V(5.4, 0.6, 27.0), V(0.18, -0.80, 0.58), 16),
    (V(4.6, 8.4, 27.0), V(0.05, 0.50, 0.86), 8),
    (V(2.6, 13.2, 19.0), V(0.0, 0.97, 0.22), -2),
    (V(1.6, 12.4, 12.4), V(-0.05, 0.90, -0.42), -10),
    (V(3.4, 9.0, 12.4), V(-0.20, 0.72, 0.55), -8),
]


def weapon_matrix(p, axis, roll=0.0):
    """Weapon space (forward = -Y) onto position p with the barrel along `axis`."""
    a = Vector(axis).normalized()
    up = Vector((0, 0, 1))
    side = a.cross(up)
    side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
    up = side.cross(a).normalized()
    M = Matrix((side, -a, up)).transposed().to_4x4()  # columns: x = side, -y = forward, z = up
    M.translation = Vector(p)
    return M @ R('Y', roll)


def torso(m, twist=0.0, lean=4, armor=False, pack=True):
    """Chest, collar and backpack. Leaves the twisted torso frame pushed."""
    m.push(T(0, 0, 10) @ R('Z', twist) @ R('X', lean) @ T(0, 0, -10))
    m.soft((0, 0, 17.0), (8.3, 5.9, 7.8), shirt_t(), 0.72, 0.78, taper=0.1, line='body')
    m.soft(V(0, 0.4, 23.8), (4.9, 4.4, 1.6), shirt_t(0.6), 0.6, 0.85, line='collar')
    m.add(torus_mesh(7.2, 1.2, 44, 10), leather('#8a5228', mottle=0), T(0, 0, 11.2) @ S(1, 0.78, 1.3), 'belt')
    m.box(V(0, 6.0, 11.2), (4.2, 1.5, 3.5), steel('#ffd34d', metal=0.2, mottle=0), 0.6, None, '~buckle')
    if pack:
        m.soft(V(0, -8.0, 17.2), (6.8, 4.4, 7.2), shirt_t(0.6), 0.62, 0.72, line='pack')
        m.soft(V(0, -8.9, 22.0), (6.7, 4.3, 3.0), shirt_t(0.84), 0.65, 0.72, line='flap')
        m.box(V(0, -13.0, 19.6), (2.6, 1.2, 4.0), leather('#ffd34d', mottle=0, wear=0), 0.5, None, '~pstrap')
        for x in (-1, 1):  # over the shoulders
            m.tube([V(x * 5.0, -4.4, 24.2), V(x * 5.4, 0.6, 25.0), V(x * 5.6, 5.2, 21.6), V(x * 6.4, 5.0, 16.0)], [1.1, 1.15, 1.1, 0.9], shirt_t(0.6), '~str%d' % x)


def vest(m):
    """Body armour over the shirt (its own layer)."""
    v, plate = mat('#5f7196', rough=0.55, spec=0.3, ao=0.4, ao_dist=3), mat('#a9bbdc', rough=0.4, spec=0.5, ao=0.35, ao_dist=3, wear=0.4)
    m.soft((0, 0.2, 17.4), (8.9, 6.7, 6.6), v, 0.55, 0.62, taper=0.08, line='vest')
    m.box(V(0, 6.6, 18.6), (10.4, 1.9, 6.2), plate, 0.9, None, 'vplate')
    m.box(V(0, 6.8, 13.2), (10.4, 1.7, 3.0), plate, 0.7, None, 'vplate2')


# how much thicker (and longer) than real a weapon is in the hands: (across, along, up)
CHUNKY = dict(pistol=(1.4, 1.24, 1.34), smg=(1.34, 1.12, 1.26), shotgun=(1.3, 1.0, 1.26), assault_rifle=(1.34, 1.02, 1.26), sniper_rifle=(1.4, 0.94, 1.3), crossbow=(1.1, 1.06, 1.24),
              flamethrower=(1.18, 1.04, 1.18), rocket_launcher=(1.14, 1.0, 1.14), grenade=(1.35, 1.35, 1.35), bat=(1.35, 1.06, 1.35), crowbar=(1.55, 1.08, 1.3), machete=(1.7, 1.12, 1.3), axe=(1.4, 1.06, 1.2), pickaxe=(1.45, 1.06, 1.16))


SHOULDER = (8.2, 0.3, 21.0)


def one_arm(m, q, bend, side, g='fist', d=None, sho=None, l1=ARM[0], l2=ARM[1]):
    """Shoulder to hand: a short sleeve, a strong arm and a big round hand ('fist' or an open 'hand' that points along `d`)."""
    sho = V(side * SHOULDER[0], *SHOULDER[1:]) if sho is None else sho
    arm(m, sho, q, bend, shirt_t(), skin_t(), side=side, grip=None, r=(3.0, 2.6), l1=l1, l2=l2, cuff=1.0, torn=False)
    el, wr = ik2(sho, q, l1, l2, bend)
    (hand if g == 'hand' else fist)(m, wr, d if d is not None else (wr - el), skin_t(), 1.26 if g == 'hand' else 1.3, side=side)


def upper(weapon, frame=0, armor=False, kick=0.0, pack=True):
    """Torso, arms and weapon. `kick` pushes a gun back (recoil)."""
    m = Model()
    sh, sk = shirt_t(), skin_t()
    w = WEAPONS.get(weapon)
    hold = w['hold'] if w else weapon
    big = S(*CHUNKY[weapon]) if w else None

    def arms(rt, lt, twist, rg='fist', lg='fist', rdir=None, ldir=None, rb=V(0.9, -0.5, -0.7), lb=V(-0.8, -0.2, -0.9)):
        # targets are in body space; shoulders sit in the twisted torso
        inv = m.stack[-1].inverted()
        for side, tgt, g, d, b in ((1, rt, rg, rdir, rb), (-1, lt, lg, ldir, lb)):
            if tgt is None:
                continue
            q = inv @ Vector(tgt)
            dd = (inv.to_3x3() @ Vector(d)) if d is not None else None
            one_arm(m, q, inv.to_3x3() @ b, side, g, dd)

    if hold in ('rifle', 'pistol', 'shoulder'):
        twist = {'rifle': -24, 'pistol': -6, 'shoulder': -14}[hold]
        torso(m, twist, pack=pack)
        if armor:
            vest(m)
        at = V(*w['at']) + V(0, -kick, kick * 0.35)
        W = T(at) @ big
        fwd = V(0, 1, 0)
        rt = W @ V(0.3, -2.6, -2.2)
        lt = W @ V(*w['lh']) + V(-0.4, -2.0, -1.4)
        if hold == 'pistol':
            rt, lt = W @ V(0.7, -2.6, -1.7), W @ V(-1.5, -2.4, -2.2)
        arms(rt, lt, twist, rdir=V(-0.1, 1, 0.25), ldir=V(0.25, 1, 0.35) if hold != 'pistol' else V(0.45, 1, 0.2), rb=V(1.0, -0.3, -0.6), lb=V(-0.6, -0.1, -1))
        m.pop()
        m.push(W)
        w['build'](m)
        m.pop()
    elif hold in ('slash', 'chop'):
        p, axis, twist = (SLASH if hold == 'slash' else CHOP)[frame]
        torso(m, twist, pack=pack)
        if armor:
            vest(m)
        W = weapon_matrix(p, axis, 0) @ big
        lt, lg = V(-9.2, 7.6, 14.6), 'fist'
        if hold == 'slash' and frame in (1, 2):
            lt = V(-9.0, 9.5, 16.0)
        if hold == 'slash' and frame in (4, 5):
            lt = V(-10.5, 0.5, 14.0)
        if hold == 'chop':
            lt = W @ V(0, 7.4, 0)
        back = -(Vector(axis).normalized()) * 1.0
        arms(Vector(p) + back * 0.4, lt, twist, rg='fist', lg=lg, rdir=Vector((-0.1, -0.7, 0.1)) + Vector(axis) * 0.5)
        m.pop()
        m.push(W)
        w['build'](m)
        m.pop()
    elif hold == 'throw':
        hp, lt, twist, show = [(V(10.2, 3.6, 22.6), V(-6.0, 11.0, 17.0), 14, True), (V(10.6, -5.0, 27.0), V(-5.0, 13.0, 19.0), 34, True), (V(5.0, 13.6, 22.0), V(-10.0, 1.0, 14.0), -26, False), (V(6.0, 9.4, 14.0), V(-9.4, 5.0, 14.0), -12, False)][frame]
        torso(m, twist, pack=pack)
        if armor:
            vest(m)
        arms(hp, lt, twist, rg='hand', lg='hand', rdir=V(0, 0.5, 1) if show else V(0, 1, -0.2), ldir=V(0.1, 1, 0.1))
        m.pop()
        if show:
            m.push(T(hp + V(0, 1.9, 4.6)) @ big)
            w['build'](m)
            m.pop()
    elif hold == 'claws':  # turned by the infection: reaching, then swiping left and right
        P = [((7.0, 13.0, 19.4), (-6.4, 13.4, 21.0), 0), ((9.8, 3.5, 28.0), (-7.0, 12.0, 18.0), 22), ((3.0, 15.0, 16.0), (-8.0, 9.5, 17.0), -22), ((6.6, 11.5, 17.0), (-9.8, 3.5, 28.0), -20), ((8.0, 9.5, 17.0), (-3.0, 15.0, 16.0), 22), ((7.0, 12.0, 18.4), (-6.4, 12.4, 19.4), 6)][frame]
        torso(m, P[2], 10, pack=pack)
        if armor:
            vest(m)
        inv = m.stack[-1].inverted()
        for side, q in ((1, P[0]), (-1, P[1])):
            arm(m, V(side * SHOULDER[0], *SHOULDER[1:]), inv @ V(*q), V(side * 0.8, -0.3, -0.8), sh, sk, side=side, hsize=1.3, claws=bone_mat(), claw_len=2.8, spread=0.42, curl=0.2, r=(2.9, 2.5), l1=ARM[0], l2=ARM[1], cuff=0.95, torn=True)
        m.pop()
    elif hold == 'drive':  # hands on a wheel or handlebar
        torso(m, 0, 8, pack=pack)
        if armor:
            vest(m)
        arms(V(5.0, 11.4, 16.4), V(-5.0, 11.4, 16.4), 0, rdir=V(-0.2, 1, 0.1), ldir=V(0.2, 1, 0.1))
        m.pop()
    elif hold == 'flat':  # dead: arms thrown wide
        torso(m, 0, -4, pack=pack)
        arms(V(14.0, -1.0, 27.0), V(-14.4, -1.0, 15.0), 0, rg='hand', lg='hand')
        m.pop()
    elif hold == 'hurt':  # downed: one hand propping up, the other on the belly
        torso(m, 10, -12, pack=pack)
        arms(V(11.4, -6.0, 6.4), V(-1.0, 7.4, 13.0), 10, rg='hand', lg='hand', rdir=V(0.3, 0.2, -1), ldir=V(1, 0.2, 0), rb=V(1, -0.6, 0.2))
        m.pop()
    else:  # empty hands
        torso(m, 0, pack=pack)
        if armor:
            vest(m)
        arms(V(9.8, 4.4, 13.0), V(-9.8, 4.4, 13.0), 0)
        m.pop()
    return m


# ---- heads -----------------------------------------------------------------------------------------
HEAD_AT = (0, 0.8, 24.4)
HEAD_UP = 23  # faces look up at the viewer
HEAD_BIG = 1.0


def glance(deg):
    """Which way the head looks when the body faces `deg`: a little towards the viewer, so that a face can be seen from the side, too."""
    return deg + 20 * math.cos(math.radians(deg))


def head_frame(m):
    m.push(T(V(*HEAD_AT)) @ R('X', -HEAD_UP) @ T(0, 0, 8.0) @ S(HEAD_BIG))


def skull(m, material, line='head'):
    def build():
        return [(soft_mesh(0.9, 0.94, 0.03), T(0, 0, 0.8) @ S(8.9, 8.4, 8.4)), (soft_mesh(0.85, 0.9), T(V(0, 1.8, -3.4)) @ S(7.6, 6.7, 5.0)),
                (sphere_mesh(3), T(V(0, 8.3, -2.7)) @ S(1.3, 1.1, 1.0)),
                (sphere_mesh(3), T(V(-8.8, -0.4, -0.6)) @ S(1.5, 2.2, 2.6)), (sphere_mesh(3), T(V(8.8, -0.4, -0.6)) @ S(1.5, 2.2, 2.6))]
    m.add(fused('manskull', build, 0.5, 5), material, None, line)


MOODS = ('happy', 'sad', 'wow', 'cool')


def feeling(m, mood, woman, ink, brow):
    """The faces people make when they dance, laugh or cry."""
    lip = mat('#d8435a', ao=0, rough=0.45, spec=0.4) if woman else ink
    for sx in (-1, 1):
        if mood in ('happy', 'sad'):  # eyes shut: an arch upwards or downwards
            u = 1 if mood == 'happy' else -1
            m.tube([V(sx * 1.3, 8.45, -1.0 * u), V(sx * 2.5, 8.4, 1.3 * u), V(sx * 4.4, 7.7, 1.4 * u), V(sx * 6.0, 6.8, -1.0 * u)], [0.6, 0.9, 0.9, 0.6], ink, '~eye')
            if woman:
                m.limb(V(sx * 5.7, 7.0, 0.2), V(sx * 7.6, 5.9, 1.0 if u > 0 else -0.6), 0.5, 0.22, ink, '~eye')
        elif mood == 'wow':
            m.soft(V(sx * 3.75, 7.35, 0.1), (2.75, 1.25, 3.3), mat('#ffffff', rough=0.35, spec=0.4, ao=0.1, emit=0.35), 0.95, 0.95, rot=R('Z', sx * 22), line='~eyew%d' % sx)
            m.soft(V(sx * 3.5, 8.45, 0.1), (1.2, 0.65, 1.5), ink, 0.95, 0.95, rot=R('Z', sx * 18), line='~eye%d' % sx)
            if woman:
                m.limb(V(sx * 5.5, 7.2, 2.3), V(sx * 7.6, 6.0, 3.6), 0.55, 0.25, ink, '~lash%d' % sx)
        if mood == 'happy':
            m.limb(V(sx * 2.0, 7.9, 4.0), V(sx * 5.6, 6.6, 4.3), 0.65, 0.5, ink_mat(brow), '~brow')
        elif mood == 'sad':
            m.limb(V(sx * 1.6, 8.0, 4.4), V(sx * 5.8, 6.6, 2.7), 0.7, 0.5, ink_mat(brow), '~brow')
        elif mood == 'wow':
            m.limb(V(sx * 2.0, 7.7, 5.0), V(sx * 5.4, 6.5, 5.0), 0.6, 0.45, ink_mat(brow), '~brow')
        m.soft(V(sx * 6.1, 6.0, -3.4), (1.9, 0.7, 1.2), mat('#ff8f8f' if woman else '#ff9a8a', ao=0, rough=0.8), 0.95, 0.95, rot=R('Z', sx * 42), line='~cheek')
    if mood == 'cool':  # sunglasses
        for sx in (-1, 1):
            m.soft(V(sx * 3.75, 8.3, 0.2), (3.2, 0.95, 2.5), mat('#20253a', rough=0.12, spec=0.8, coat=0.8, ao=0), 0.6, 0.65, taper=-0.15, rot=R('Z', sx * 16), line='shades')
            m.limb(V(sx * 2.2, 9.35, 1.5), V(sx * 3.8, 9.0, -0.1), 0.5, 0.3, glow('#ffffff', 1.0), '~glint')
            m.limb(V(sx * 6.4, 7.3, 1.2), V(sx * 9.0, 2.0, 1.2), 0.5, 0.45, ink, '~arm')
        m.limb(V(-1.4, 8.9, 1.3), V(1.4, 8.9, 1.3), 0.5, 0.5, ink, 'shades')
        m.tube([V(-1.9, 7.9, -4.8), V(0.2, 8.3, -5.4), V(2.5, 7.6, -4.2)], [0.5, 0.65, 0.5], lip, '~mouth')
    elif mood == 'happy':  # an open laugh
        m.soft(V(0, 7.75, -4.5), (2.9, 1.0, 2.0), mat('#7a1f33', ao=0, rough=0.6), 0.9, 0.95, taper=0.35, line='~mouth')
        m.soft(V(0, 8.45, -3.3), (2.2, 0.5, 0.7), mat('#ffffff', ao=0, emit=0.2), 0.7, 0.7, line='~teeth')
        m.soft(V(0, 8.3, -5.6), (1.5, 0.5, 0.7), mat('#ff7d86', ao=0), 0.9, 0.9, line='~tongue')
    elif mood == 'sad':
        m.soft(V(0, 7.8, -5.0), (2.2, 0.9, 1.4), mat('#7a1f33', ao=0, rough=0.6), 0.9, 0.95, taper=-0.4, line='~mouth')
        for sx in (-1, 1):
            m.limb(V(sx * 4.4, 8.1, -1.6), V(sx * 5.0, 7.6, -4.6), 0.6, 1.1, glow('#8fdcff', 1.0), '~tear%d' % sx)
    else:
        m.soft(V(0, 7.8, -4.9), (1.5, 0.9, 1.9), mat('#7a1f33', ao=0, rough=0.6), 0.95, 0.95, line='~mouth')


def eyes(m, ink, woman=False):
    """Big white eyes: they can be read on any skin, however small the picture is."""
    white = mat('#ffffff', rough=0.35, spec=0.4, ao=0.1, emit=0.35)
    for sx in (-1, 1):
        m.soft(V(sx * 3.75, 7.35, -0.1), (2.6, 1.25, 3.0), white, 0.95, 0.95, rot=R('Z', sx * 22), line='~eyew%d' % sx)
        m.soft(V(sx * 3.35, 8.45, -0.2), (1.8, 0.65, 2.4), ink, 0.95, 0.95, rot=R('Z', sx * 18), line='~eye%d' % sx)
        m.ball(V(sx * 3.35 - 0.6, 9.1, 0.95), 0.85, glow('#ffffff', 1.4), '~eye%d' % sx, n=3)
        if woman:
            for (x0, f0, u0), (x1, f1, u1) in (((5.4, 7.2, 1.9), (7.6, 6.0, 3.2)), ((5.9, 6.9, 0.7), (8.0, 5.6, 1.4))):
                m.limb(V(sx * x0, f0, u0), V(sx * x1, f1, u1), 0.55, 0.25, ink, '~lash%d' % sx)


def face(m, mood='brave', brow='#4a3222'):
    """'brave', 'brave_f' (a woman's: lashes, finer brows, lips), 'dizzy' or 'zombie'; for dances MOODS, also with '_f'."""
    ink = ink_mat('#1d2233')
    if mood.partition('_')[0] in MOODS:
        return feeling(m, mood.partition('_')[0], mood.endswith('_f'), ink, brow)
    if mood == 'zombie':
        for sx in (-1, 1):
            eye(m, V(sx * 3.8, 7.0, 0.4), 2.9, look=(-sx * 0.15, 0.2), white='#fff3a6', pupil='#c4121f')
            m.limb(V(sx * 1.4, 8.6, 3.2), V(sx * 6.6, 6.6, 5.2), 0.9, 0.7, ink_mat('#2f3a2a'), '~brow')
        maw(m, 7.4, -4.6, 3.8, 1.9, 1.6, (3, 2), 'pzmaw')
        return
    if mood == 'dizzy':
        for sx in (-1, 1):
            for a in (-1, 1):
                m.limb(V(sx * 3.7 - 1.9 * a, 8.2, -1.9), V(sx * 3.7 + 1.9 * a, 7.8, 1.9), 0.72, 0.72, ink, '~eye')
        m.tube([V(-2.2, 8.0, -5.2), V(-0.7, 8.4, -4.4), V(0.7, 8.4, -5.3), V(2.2, 8.0, -4.5)], [0.58] * 4, ink, '~mouth')
        return
    woman = mood == 'brave_f'
    eyes(m, ink, woman)
    for sx in (-1, 1):
        if woman:
            m.tube([V(sx * 2.2, 8.0, 4.0), V(sx * 4.2, 7.3, 4.8), V(sx * 6.4, 6.0, 4.0)], [0.35, 0.5, 0.25], ink_mat(brow), '~brow')
        else:
            m.limb(V(sx * 1.6, 8.4, 3.3), V(sx * 6.0, 6.6, 4.5), 0.85, 0.65, ink_mat(brow), '~brow')
        m.soft(V(sx * 6.1, 6.0, -3.7), (1.7, 0.7, 1.05), mat('#ff8f8f' if woman else '#ff9a8a', ao=0, rough=0.8), 0.95, 0.95, rot=R('Z', sx * 42), line='~cheek')
    if woman:
        m.tube([V(-1.9, 7.9, -4.7), V(-0.7, 8.35, -5.4), V(0.7, 8.35, -5.4), V(1.9, 7.9, -4.7)], [0.42, 0.88, 0.88, 0.42], mat('#d8435a', ao=0, rough=0.45, spec=0.4), '~mouth')
    else:
        m.tube([V(-2.1, 7.8, -4.7), V(-0.8, 8.3, -5.5), V(0.8, 8.3, -5.5), V(2.1, 7.8, -4.7)], [0.52] * 4, ink, '~mouth')


def head(kind='base', mood='brave'):
    """The bare head with its face."""
    m = Model()
    head_frame(m)
    skull(m, skin_t())
    face(m, mood)
    m.pop()
    return m


def holdout():
    """An invisible head and torso that cut away whatever hides behind them."""
    m = Model()
    h = mat('#000000', ao=0)
    h = h.copy()
    h.name = 'holdout'
    torso_m = Model()
    head_frame(m)
    skull(m, h, 'hold')
    m.pop()
    m.soft((0, 0, 17.0), (7.4, 5.2, 7.4), h, 0.72, 0.78, taper=0.12, line='hold')
    m.soft(V(0, -7.6, 18.0), (5.6, 3.4, 7.4), h, 0.6, 0.7, line='hold')
    return m


HAIRS = ['short', 'spiky', 'ponytail', 'beanie', 'long', 'bun', 'bob', 'pigtails', 'curly', 'buzz', 'beard']
UNDER = ['short', 'ponytail', 'long', 'bob', 'pigtails', 'curly', 'beard']  # what shows below a hat (the others look like 'short' there)
FRINGE = [([(-1.6, 3.6, 9.4), (-4.6, 6.6, 7.0), (-7.9, 5.4, 3.0), (-9.2, 3.0, -1.0)], [2.6, 2.6, 2.0, 0.4]), ([(-2.4, 3.6, 9.6), (1.6, 7.0, 7.7), (6.2, 6.6, 4.4), (8.9, 3.6, 0.2)], [2.4, 2.7, 2.3, 0.4])]  # parted, to both sides
CAP = (V(0, -1.6, 2.6), (9.7, 8.6, 7.6))


def strand(pts, radii, seg=12):
    """A tapering lock of hair through (side, forward, up) points, ready to be melted into the rest."""
    return tube_mesh([tuple(V(*q)) for q in pts], radii, seg), Matrix.Identity(4)


def locks(style, under=False):
    """The parts of a hairdo that hang down or stick out."""
    p = []
    if style == 'long':
        p = [(soft_mesh(0.8, 0.86, 0.1), T(V(0, -5.8, -5.0)) @ S(9.4, 4.2, 10.6)), strand([(0, -7.4, -9.0), (0, -9.0, -14.6), (0.6, -9.2, -18.6)], [3.6, 3.0, 0.4])]
        for x in (-1, 1):
            p.append(strand([(x * 8.4, 0.8, 3.6), (x * 10.0, 1.6, -3.4), (x * 9.7, 2.8, -9.6), (x * 8.4, 3.2, -14.4)], [2.2, 2.5, 2.1, 0.4]))
            p.append(strand([(x * 5.0, -6.4, -8.0), (x * 5.6, -8.2, -13.4), (x * 4.4, -8.6, -17.4)], [3.4, 2.8, 0.4]))
    elif style == 'bob':
        p = [(soft_mesh(0.7, 0.86), T(V(0, -3.0, -2.4)) @ S(10.2, 7.0, 7.0))]
        for x in (-1, 1):
            p.append(strand([(x * 8.8, 2.0, 3.4), (x * 10.0, 3.0, -2.8), (x * 8.8, 5.4, -7.8)], [2.2, 2.6, 0.6]))
    elif style == 'pigtails':
        p = [strand([(x * 8.6, -3.0, 5.0), (x * 13.2, -3.4, 5.6), (x * 15.4, -3.2, 0.0), (x * 13.8, -2.2, -7.4)], [1.9, 3.3, 3.1, 0.4], 14) for x in (-1, 1)]
    elif style == 'curly':
        for r, n, u in ((9.4, 9, -3.4), (9.9, 11, 0.6), (9.6, 11, 4.8)) if under else ((9.4, 9, -3.0), (9.9, 11, 1.2), (9.7, 11, 5.6), (7.6, 9, 9.6), (3.4, 4, 12.4)):
            for i in range(n):
                a = TAU * (i + 0.5 * (n % 2)) / n
                x, f = r * math.sin(a), r * 0.9 * math.cos(a) - 2.0
                if f > 3.0 and (under or u < 6):
                    continue
                p.append((sphere_mesh(3), T(V(x, f, u + (0.9 if f > 5 else 0))) @ S(3.5, 3.5, 3.3)))
    elif style == 'beard':
        p = [(soft_mesh(0.8, 0.9), T(V(0, 5.4, -9.4)) @ S(6.0, 3.2, 2.7)), strand([(0, 6.9, -10.0), (0, 7.8, -13.0), (0, 7.2, -15.4)], [3.6, 2.6, 0.4])]
        for x in (-1, 1):  # clear of the eyes and the cheeks
            p.append(strand([(x * 9.0, -0.6, 1.4), (x * 9.3, 0.8, -4.2), (x * 6.8, 4.6, -9.0), (0, 6.8, -10.4)], [0.9, 1.6, 2.5, 2.7]))
            p.append(strand([(0, 8.2, -4.9), (x * 2.2, 8.0, -5.2), (x * 4.6, 6.9, -7.0)], [0.8, 1.05, 0.5], 10))
    return p


def hair_layer(style, under=False):
    """Hair on its own (with the head cut out). `under`: what still shows below a hat."""
    m = holdout()
    head_frame(m)
    if not under:
        m.push(T(V(0, -0.5, 0.8)))  # clear of the eyes
    h = hair_t()
    if under:
        def low():
            p = [(soft_mesh(0.8, 0.92), T(V(0, -2.6, -0.4)) @ S(9.7, 7.6, 5.4))]
            for x in (-8.6, 8.6):
                p.append((tube_mesh([(x, -0.6, 1.0), (x * 1.03, -1.6, -2.4), (x * 0.98, -1.4, -5.0)], [1.8, 1.6, 0.4], 10), Matrix.Identity(4)))
            for x in (-5, 0, 5):
                p.append((tube_mesh([(x, 7.0, 0), (x * 1.05, 8.6, -4.0), (x * 1.1, 8.8, -6.6)], [2.4, 2.0, 0.4], 10), Matrix.Identity(4)))
            return p + locks(style, True)
        m.add(fused('manunder' + ('' if style in ('short', 'ponytail') else style), low, 0.55, 3), h, None, 'hair')
        if style == 'ponytail':
            pony(m, h)
        elif style == 'pigtails':
            ties(m)
    elif style == 'short':
        hair(m, 'manshort', None, (V(0, -1.6, 2.6), (9.7, 8.6, 7.6)), [(-5.4, 5.6, 4.2, 4.4, 0.7, 0.5, 2.7), (-1.4, 6.8, 5.0, 4.8, 0.8, 0.6, 2.9), (3.0, 6.4, 4.8, 4.6, 0.9, 0.5, 2.7), (6.6, 3.6, 3.4, 4.0, 0.7, 0.4, 2.4), (-7.4, 1.4, 3.0, 3.6, -0.6, 0.3, 2.2),
                                                                                   (2.0, -6.2, 6.4, 3.8, 0.3, -0.8, 2.6), (-3.4, -5.8, 6.2, 3.8, -0.4, -0.8, 2.6)], material=h)
    elif style == 'spiky':
        hair(m, 'manspiky', None, (V(0, -1.8, 2.6), (9.6, 8.2, 7.2)), [(x, f, 5.4 - abs(x) * 0.18, L, x * 0.09, lf, 2.6) for x, f, L, lf in ((-6, 3.4, 7, 0.4), (-2, 5.6, 7.6, 0.5), (2.4, 5.4, 7.6, 0.5), (6.2, 3.2, 7, 0.4), (-4.4, -0.6, 8, -0.1), (0, 0.4, 8.6, 0), (4.4, -0.6, 8, -0.1),
                                                                                                                    (-5.4, -5.0, 7, -0.8), (0, -5.6, 7.6, -0.8), (5.4, -5.0, 7, -0.8))], material=h)
    elif style == 'buzz':
        m.add(soft_mesh(0.9, 0.94), h, T(V(0, -0.95, 2.05)) @ S(9.15, 8.45, 8.1), 'hair')
    elif style in ('long', 'ponytail', 'bun', 'bob', 'pigtails', 'curly', 'beard'):
        tufts = {
            'beard': [(-5.4, 5.6, 4.2, 4.4, 0.7, 0.5, 2.7), (-1.4, 6.8, 5.0, 4.8, 0.8, 0.6, 2.9), (3.0, 6.4, 4.8, 4.6, 0.9, 0.5, 2.7), (6.6, 3.6, 3.4, 3.6, 0.8, 0.2, 2.4), (0, -3.0, 8.6, 4.0, 0.5, -0.3, 3.0)],
        }.get(style, [])

        def whole():
            c, r = (V(0, -2.4, 4.8), (9.8, 8.4, 8.6)) if style == 'curly' else CAP
            p = [(soft_mesh(0.85, 0.9), T(c) @ S(*r))] + locks(style)
            for s, f, u, L, ls, lf, w in tufts:
                p.append(strand([(s, f, u), (s + ls * L * 0.6, f + lf * L * 0.6, u + L * 0.55), (s + ls * L * 1.35, f + lf * L * 1.35, u + L * 0.72)], [w, w * 0.85, 0.3]))
            if style in ('long', 'ponytail', 'bun', 'pigtails'):
                p += [strand(*q) for q in FRINGE]
            if style == 'bob':  # a straight fringe
                p += [strand([(x, 4.6, 8.2 - abs(x) * 0.25), (x * 1.04, 7.9 - abs(x) * 0.22, 6.2), (x * 1.06, 8.9 - abs(x) * 0.3, 3.4)], [2.4, 2.1, 1.0]) for x in (-6.4, -3.3, 0, 3.3, 6.4)]
            if style == 'bun':
                p.append((sphere_mesh(3), T(V(0, -6.4, 11.6)) @ S(5.2, 5.0, 4.6)))
            return p
        m.add(fused('manhair_' + style, whole, 0.55, 2), h, None, 'hair')
        if style == 'bun':
            m.add(torus_mesh(3.6, 1.0, 30, 10), mat('#ffc93c', ao=0.2), T(V(0, -4.6, 9.0)) @ R('X', 28), '~tie')
        if style == 'ponytail':
            pony(m, h)
        if style in ('bun', 'pigtails', 'ponytail'):
            for sx in (-1, 1):
                m.tube([V(sx * 8.4, 2.6, 3.0), V(sx * 9.5, 2.4, -1.4), V(sx * 8.6, 2.6, -5.0)], [1.6, 1.3, 0.3], h, 'hair')
        if style == 'pigtails':
            ties(m)
    else:  # beanie in the shirt colour, hair peeking out below
        b, bd = shirt_t(0.62), shirt_t(0.36)
        m.soft(V(0, -1.0, 3.4), (9.8, 9.2, 8.4), b, 0.85, 0.94, flat=0.94, line='beanie')
        m.add(torus_mesh(9.35, 1.75, 48, 12), bd, T(V(0, -0.6, 3.4)) @ R('X', -4) @ S(1, 0.96, 1.15), 'bband')
        m.ball(V(0, -1.6, 12.4), 3.0, mat('#fff6e6', rough=0.8, ao=0.4, bump=0.6, bump_scale=1.2), 'pom')
        for x in (-1, 1):
            m.tube([V(x * 5.0, 7.4, 2.6), V(x * 6.6, 7.4, 0.0), V(x * 8.0, 5.2, -1.6)], [1.4, 1.2, 0.3], h, 'hair')
    if not under:
        m.pop()
    m.pop()
    return m


def ties(m):
    for sx in (-1, 1):
        m.add(torus_mesh(2.1, 0.85, 24, 8), mat('#ff5a7a', ao=0.2), T(V(sx * 9.9, -3.1, 5.3)) @ R('Y', 90), '~tie%d' % sx)


def pony(m, h):
    m.add(torus_mesh(2.0, 0.8, 24, 8), mat('#ff5a7a', ao=0.2), T(V(0, -9.6, 4.0)) @ R('X', 62), '~tie')
    def tail():
        return [(tube_mesh([(0, 9.0, 4.0), (0, 13.4, 4.4), (0, 15.8, -0.4), (0, 14.4, -7.0)], [2.0, 3.4, 3.2, 0.4], 14), Matrix.Identity(4))]
    m.add(fused('ptail', tail, 0.5, 2), h, None, 'tail')


FULL = {'helmet', 'viking', 'miner', 'cowboy', 'chef_hat', 'pirate_hat', 'wizard_hat', 'cap', 'bandana'} | hats.FULL  # hats that press the hair down


BRIMS = {'cap', 'cadet', 'captain_hat', 'cowboy', 'straw_hat', 'helmet', 'miner', 'viking', 'bandana', 'pirate_hat', 'wizard_hat', 'lucky_hat', 'santa_hat', 'grad_cap', 'propeller_cap', 'top_hat', 'jester', 'chef_hat',
         'traffic_cone'}  # worn a little higher, so that they do not hide the eyes


def hat_layer(name):
    m = holdout()
    head_frame(m)
    m.push(T(V(0, -0.9, 1.1)) @ R('X', -5) if name in BRIMS else Matrix.Identity(4))
    gold = mat('#ffc93c', metal=0.3, rough=0.28, spec=0.7, ao=0.35)
    if name == 'cap':
        b, bd = shirt_t(0.7), shirt_t(0.4)
        m.soft(V(0, -0.8, 3.4), (9.8, 9.2, 7.4), b, 0.85, 0.94, flat=0.95, line='cap')
        m.prism([(-7.4, 0), (7.4, 0), (6.8, -5.6), (3.6, -8.0), (-3.6, -8.0), (-6.8, -5.6)], 1.3, bd, T(V(0, 7.0, 3.6)) @ R('X', -4), 0.5, 'brim')
        m.ball(V(0, -0.8, 11.0), 1.2, bd, '~btn', n=3)
        for sx in (-1, 1):
            m.tube([V(sx * 1.6, 7.8, 5.4), V(sx * 2.6, 4.0, 9.6), V(0, -0.8, 11.0)], [0.35] * 3, bd, '~seam')
    elif name == 'bandana':
        r = cloth('#e23b42', mottle=0.2)
        m.soft(V(0, -1.0, 3.2), (9.7, 9.0, 7.0), r, 0.85, 0.94, flat=0.93, line='band')
        m.add(torus_mesh(9.3, 1.25, 46, 10), cloth('#b8262f'), T(V(0, -0.4, 3.0)) @ R('X', -5) @ S(1, 0.95, 1.3), 'bandr')
        for x, f, u in ((-5, 5.6, 6.4), (0, 7.4, 6.8), (5, 5.6, 6.4), (-7.4, 0, 6.6), (7.4, 0, 6.6), (-3, 1, 9.8), (3, 1, 9.8), (0, -5, 8.6), (-5, -5, 7.0), (5, -5, 7.0)):
            m.ball(V(x, f, u), 0.85, mat('#ffffff', ao=0), '~dot', n=3)
        for sx in (-1, 1):
            m.tube([V(sx * 0.6, -9.0, 2.6), V(sx * 3.4, -11.8, 1.6), V(sx * 5.4, -13.6, -2.6)], [1.3, 1.7, 0.5], r, 'knot%d' % sx)
        m.ball(V(0, -9.4, 2.8), 1.7, r, 'knot')
    elif name == 'headphones':
        bk = rubber('#343b50')
        m.tube([V(-9.6, -0.8, 0.0), V(-9.9, -0.8, 6.0), V(-6.0, -0.8, 11.4), V(0, -0.8, 13.0), V(6.0, -0.8, 11.4), V(9.9, -0.8, 6.0), V(9.6, -0.8, 0.0)], [1.25] * 7, bk, 'arc')
        for sx in (-1, 1):
            m.cyl(V(sx * 8.4, -0.6, -0.6), V(sx * 12.0, -0.6, -0.6), 4.0, 3.5, mat('#ff5a5f', rough=0.3, spec=0.6, coat=0.4, ao=0.35), 1.0, 'cup%d' % sx)
            m.cyl(V(sx * 11.6, -0.6, -0.6), V(sx * 12.5, -0.6, -0.6), 1.9, 1.7, mat('#ffffff', ao=0.1), 0.3, '~cc%d' % sx)
            m.add(torus_mesh(3.4, 1.1, 28, 10), bk, T(V(sx * 8.8, -0.6, -0.6)) @ R('Y', 90), 'pad%d' % sx)
    elif name == 'helmet':
        g = mat('#7d9150', rough=0.6, spec=0.3, mottle=0.5, mottle_scale=0.3, ao=0.5, wear=0.4)
        m.soft(V(0, -0.8, 2.6), (10.5, 10.0, 8.8), g, 0.85, 0.94, flat=0.9, line='helm')
        m.add(torus_mesh(10.0, 0.9, 48, 10), mat('#5f7038', rough=0.6), T(V(0, -0.7, 2.3)) @ S(1, 0.96, 1), 'rim')
        m.add(torus_mesh(9.0, 0.8, 46, 8), leather('#4b3a28'), T(V(0, -0.8, 6.4)) @ S(1, 0.96, 1), 'strap')
        m.soft(V(0, 7.6, 7.6), (3.2, 1.2, 2.2), rubber('#39412a'), 0.6, 0.7, rot=R('X', -30), line='mount')
        for sx in (-1, 1):
            m.tube([V(sx * 8.8, 1.6, 1.0), V(sx * 7.6, 4.4, -5.0), V(sx * 2.6, 6.4, -7.6)], [0.6] * 3, leather('#4b3a28'), 'chin')
    elif name == 'cowboy':
        h = leather('#c98a4a', mottle=0.3)
        m.add(lathe_mesh([(0, 0), (12.6, 0.2), (14.6, 1.6), (13.6, 2.2), (8.6, 1.4), (8.0, 2.2), (7.6, 8.4), (6.4, 10.2), (3.0, 9.2), (0, 8.6)], 56, 2), h, T(V(0, -0.9, 3.4)) @ R('X', -8) @ S(1, 0.92, 1), 'hat')
        m.add(torus_mesh(8.1, 0.95, 44, 10), leather('#6b3f22'), T(V(0, -1.2, 5.8)) @ R('X', -8) @ S(1, 0.92, 1.4), 'hatband')
        m.box(V(0, 6.6, 6.2), (2.6, 1.2, 2.4), gold, 0.4, R('X', -12), '~hb')
    elif name == 'viking':
        st = steel('#b4c2d4')
        m.soft(V(0, -0.8, 2.8), (10.0, 9.6, 8.6), st, 0.86, 0.94, flat=0.92, line='helm')
        m.add(torus_mesh(9.7, 1.25, 48, 10), gold, T(V(0, -0.7, 3.2)) @ S(1, 0.96, 1.2), 'rim')
        m.add(torus_mesh(9.8, 1.05, 48, 10), gold, T(V(0, -0.8, 2.8)) @ R('Y', 90) @ S(0.88, 0.96, 1.3), 'ridge')
        m.box(V(0, 9.2, 0.6), (2.2, 1.4, 5.6), gold, 0.5, None, 'nose')
        for sx in (-1, 1):
            horn(m, [V(sx * 9.0, -0.6, 5.0), V(sx * 14.4, 0.2, 6.2), V(sx * 16.4, 1.0, 11.6), V(sx * 14.4, 1.6, 16.4)], 2.6, bone_mat(), 'horn%d' % sx)
            m.add(torus_mesh(2.6, 0.75, 26, 8), gold, T(V(sx * 10.0, -0.5, 5.2)) @ R('Y', 82), 'hr%d' % sx)
    elif name == 'crown':
        m.push(T(V(0, -0.8, 9.0)) @ R('X', 4))
        m.add(torus_mesh(6.2, 1.2, 46, 10), gold, S(1, 1, 1.5), 'crown')
        for i in range(8):
            a = TAU * i / 8 + math.pi / 8
            p = Vector((6.2 * math.cos(a), 6.2 * math.sin(a), 0.4))
            spike(m, p, Vector((math.cos(a) * 0.2, math.sin(a) * 0.2, 1)), 1.7, 5.8, gold, 'crown')
            m.ball(p + Vector((math.cos(a), math.sin(a), 6.0)), 0.95, mat('#ff4f8a' if i % 2 else '#57c8ff', rough=0.15, spec=0.8, emit=0.4, ao=0), '~jw%d' % i, n=3)
        m.pop()
    elif name == 'miner':
        y = mat('#ffc62e', rough=0.35, spec=0.5, coat=0.4, ao=0.4, wear=0.4)
        m.soft(V(0, -0.8, 2.8), (10.2, 9.8, 8.4), y, 0.86, 0.94, flat=0.92, line='helm')
        m.add(torus_mesh(10.0, 1.05, 48, 10), y, T(V(0, -0.5, 2.6)) @ S(1.02, 1.0, 0.9), 'rim')
        for x in (-3.2, 0, 3.2):
            m.tube([V(x, 7.6, 7.0), V(x, 3.0, 10.8), V(x, -4.0, 10.8), V(x, -8.6, 6.6)], [0.7] * 4, mat('#e0a018', ao=0.2), '~rdg%d' % x)
        m.cyl(V(0, 7.4, 7.2), V(0, 11.4, 6.6), 3.0, 3.4, rubber(), 0.6, 'lamp')
        m.ball(V(0, 11.4, 6.6), (2.7, 0.8, 2.7), glow('#fff6c4', 4), '~lampg', n=3)
    elif name == 'horns':
        hm = mat('#a3242f', rough=0.4, spec=0.5, ao=0.4, wear=0.5)
        for sx in (-1, 1):
            horn(m, [V(sx * 5.6, 0.6, 6.6), V(sx * 10.8, -0.4, 9.6), V(sx * 13.6, -1.8, 14.6), V(sx * 11.4, -3.0, 20.0)], 3.0, hm, 'horn%d' % sx)
            for k, (q, rr) in enumerate(((0.28, 2.7), (0.52, 2.2))):
                p = V(sx * 5.6, 0.6, 6.6).lerp(V(sx * 13.2, -1.2, 13.6), q + 0.1)
                m.add(torus_mesh(rr, 0.4, 22, 8), ink_mat('#5a1420'), aim_matrix(p, p + V(sx * 1, -0.2, 0.8)), '~hrg%d%d' % (sx, k))
    elif name == 'halo':
        m.add(torus_mesh(7.4, 1.15, 52, 12), glow('#ffe27a', 2.6), T(V(0, -0.6, 17.4)) @ R('X', 10), 'halo')
    elif name == 'party_hat':
        c = mat('#ff6fae', rough=0.6, ao=0.35, stripes=('#ffe14d', 0.21, 0.42, 'z'))
        m.add(lathe_mesh([(0, 0), (6.6, 0), (6.8, 0.6), (3.4, 9.0), (0.4, 16.4), (0, 16.4)], 36), c, T(V(0, -0.8, 7.4)) @ R('X', 4) @ R('Y', 7), 'cone')
        m.ball(V(2.0, -2.0, 23.6), 2.5, mat('#7be8ff', rough=0.9, ao=0.4, bump=0.8, bump_scale=1.4), 'pom')
    elif name == 'chef_hat':
        w = cloth('#ffffff', mottle=0.1)
        m.add(lathe_mesh([(0, 0), (8.6, 0), (8.8, 0.6), (8.6, 6.6), (0, 6.6)], 44), w, T(V(0, -0.8, 4.4)) @ R('X', -4), 'hband')
        m.add(fused('toque', lambda: [(sphere_mesh(3), T(V(5.6 * math.cos(a), -1.2 + 5.0 * math.sin(a), 13.4)) @ S(5.2, 5.2, 5.0)) for a in [TAU * i / 6 for i in range(6)]] + [(sphere_mesh(3), T(V(0, -1.2, 16.0)) @ S(6.4, 6.0, 4.6))], 0.6, 2), w, None, 'puff')
    elif name == 'pirate_hat':
        b = cloth('#3a3550', mottle=0.2)
        m.soft(V(0, -0.8, 6.6), (8.0, 7.6, 6.4), b, 0.85, 0.94, line='crown')
        for sx, a in ((-1, 60), (1, -60), (0, 180)):
            M = R('Z', a if sx else 180)
            pts = [(-12.0, 0), (12.0, 0), (8.0, 6.2), (0, 9.4), (-8.0, 6.2)]
            m.prism(pts, 1.3, b, T(V(0, -0.8, 3.6)) @ M @ T(0, -7.6, 0) @ R('X', 74), 0.5, 'flap%d' % sx)
            m.tube([(T(V(0, -0.8, 3.6)) @ M @ T(0, -7.6, 0) @ R('X', 74)) @ Vector((x, y, 0.6)) for x, y in ((-12, 0), (-8, 6.2), (0, 9.4), (8, 6.2), (12, 0))], [0.8] * 5, gold, '~trim%d' % sx)
        q = T(V(0, 8.0, 7.6)) @ R('X', -14)
        m.push(q)
        m.ball((0, 0, 0.4), (2.6, 1.1, 2.3), bone_mat('#ffffff'), '~sk', n=3)
        m.box((0, 0, -2.2), (2.4, 1.3, 1.6), bone_mat('#ffffff'), 0.4, None, '~sk')
        for sx in (-1, 1):
            m.ball(V(sx * 1.0, 1.0, 0.4), 0.65, ink_mat(), '~ske', n=3)
        m.pop()
    elif name == 'wizard_hat':
        p = cloth('#7a4fe0', mottle=0.25)
        m.add(lathe_mesh([(0, 0), (12.6, -0.4), (13.8, 0.4), (12.8, 1.2), (8.0, 1.8), (7.2, 4.4)], 52, 2), p, T(V(0, -1.0, 3.4)) @ R('X', -7), 'brim')
        m.add(fused('wizcone', lambda: [(tube_mesh([(0, 1.0, 4.0), (0.4, 1.8, 11.0), (1.8, 4.4, 17.4), (4.8, 8.0, 21.6)], [7.8, 5.6, 3.2, 0.5], 22), Matrix.Identity(4))], 0.5, 2), p, None, 'cone')
        m.add(torus_mesh(7.7, 1.05, 44, 10), gold, T(V(0, -1.3, 5.6)) @ R('X', -7) @ S(1, 1, 1.4), 'wband')
        star = [(math.cos(TAU * i / 10 + math.pi / 2) * (2.2 if i % 2 == 0 else 0.95), math.sin(TAU * i / 10 + math.pi / 2) * (2.2 if i % 2 == 0 else 0.95)) for i in range(10)]
        for x, f, u, sc, a in ((0.2, 5.0, 10.6, 1.0, 0), (-4.4, 2.2, 13.0, 0.7, -50), (4.6, 1.6, 11.4, 0.7, 50), (0, -7.4, 11.0, 1.0, 180)):
            m.prism(star, 0.8, glow('#ffe14d', 1.2), T(V(x, f, u)) @ R('Z', a) @ R('X', 72) @ S(sc), 0.1, '~star')
    else:
        hats.MORE[name](m, gold)
    m.pop()
    m.pop()
    return m


HATS = ['cap', 'bandana', 'headphones', 'helmet', 'cowboy', 'viking', 'crown', 'miner', 'horns', 'halo', 'party_hat', 'chef_hat', 'pirate_hat', 'wizard_hat', *hats.MORE]


def whole(weapon='assault_rifle', frame=0, t=None, hairdo='short', hat=None, mood='brave', armor=False):
    """Everything in one model, for icons and key art."""
    m = Model()
    m.merge(legs('run' if t is not None else 'idle', t or 0))
    m.merge(upper(weapon, frame, armor))
    m.merge(head(mood=mood))
    return m
