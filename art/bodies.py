"""
Shared anatomy for everything that walks: materials, heads, faces, hands, limbs and the walk rig.
"""
import math
import random

from kit import *

BONE = '#f1e7cb'
TOOTH = '#f9f2d8'
MAW = '#4a1226'
DARK = '#2a2634'


def skin_mat(c, **k):
    return mat(c, **{'mottle': 0.5, 'mottle_scale': 0.22, 'wear': 0.2, 'rough': 0.55, 'spec': 0.35, 'ao': 0.6, 'ao_dist': 4.5, **k})


def cloth(c, **k):
    return mat(c, **{'mottle': 0.35, 'mottle_scale': 0.3, 'rough': 0.8, 'spec': 0.15, 'wear': 0.15, 'ao': 0.55, 'ao_dist': 5, **k})


def steel(c='#97a4b5', **k):
    return mat(c, **{'rough': 0.34, 'metal': 0.35, 'spec': 0.6, 'wear': 0.6, 'mottle': 0.3, 'mottle_scale': 0.25, 'ao': 0.5, **k})


def bone_mat(c=BONE):
    return mat(c, rough=0.5, spec=0.35, ao=0.6, ao_dist=3, mottle=0.35, mottle_scale=0.4)


def leather(c='#7a4b2a', **k):
    return mat(c, **{'rough': 0.5, 'spec': 0.35, 'wear': 0.35, 'mottle': 0.4, 'mottle_scale': 0.3, 'ao': 0.5, 'ao_dist': 4, **k})


def hair_mat(c, **k):
    return mat(c, **{'rough': 0.5, 'spec': 0.35, 'ao': 0.5, 'ao_dist': 3, 'mottle': 0.25, 'mottle_scale': 0.5, **k})


def ink_mat(c=DARK):
    return mat(c, ao=0, rough=0.8, spec=0.1)


# ---- timing --------------------------------------------------------------------------------------
def gait(t, stride, lift, side):
    """Foot offset (forward, up) for one leg: planted while it moves back, lifted while it swings forward."""
    ph = TAU * t + (0 if side > 0 else math.pi)
    return stride * math.cos(ph), lift * max(0.0, -math.sin(ph))


def swing_curve(t):
    """Attack timing: 0 rest, rises to 1 (wind-up), snaps to -1 (strike) and settles."""
    if t < 0.3:
        return t / 0.3
    if t < 0.55:
        return 1 - 2 * (t - 0.3) / 0.25
    return -1 + (t - 0.55) / 0.45


class Rig:
    """Walk, attack and dead timing for a two-legged body, plus its hips, torso and head frames."""

    def __init__(self, m, anim, t, hip=10.2, hipw=3.5, footw=3.9, stride=4.4, lift=2.7, limp=0.0, bob=1.1, sway=1.3, twist=7, lean=13, roll=4, atk_lean=5):
        self.m, self.anim, self.t = m, anim, t
        self.c, self.s = math.cos(TAU * t), math.sin(TAU * t)
        self.walk = 1 if anim == 'walk' else 0
        self.dead = anim == 'dead'
        self.atk = swing_curve(t) if anim == 'attack' else 0
        self.cast = t if anim == 'cast' else 0  # bosses: 0..1 into a big wind-up
        if anim not in ('walk',):
            self.c, self.s = (0, 0)
        m.dead = self.dead
        self.bob = bob * abs(self.s) * self.walk
        self.sway = sway * self.s * self.walk
        self.hip, self.hipw, self.footw = hip, hipw, footw
        self.stride, self.lift, self.limp = stride, lift, limp
        self.twist, self.roll = twist, roll
        self.lean = -6 if self.dead else lean + atk_lean * self.atk - 16 * self.cast

    def foot(self, side):
        if self.walk:
            k = 1 if side > 0 else 1 - self.limp
            f, u = gait(self.t, self.stride * k, self.lift * (k ** 2), side)
        elif self.dead:
            f, u = (1.5 if side > 0 else -1.0), (0.6 if side > 0 else 0)
        else:
            f, u = side * self.stride * 0.62, 0
        w = self.footw * (1.5 if self.dead else 1)
        return V(side * w, f, u), u

    def legs(self, pants, shoe, r=(3.0, 2.5), l=(5.2, 5.4), shoe_size=(2.7, 4.3, 2.0), bare=(None, None), rag=None, yaw=10, knee=0.25):
        for i, side in enumerate((-1, 1)):
            p, u = self.foot(side)
            hip = V(side * self.hipw + self.sway * 0.5, 0, self.hip + self.bob * 0.6)
            leg(self.m, hip, p, V(side * knee, 1, 0), pants, shoe, r, l[0], l[1], shoe_size, yaw=side * yaw,
                toe=-14 if u > 0.6 else 0, bare=bare[i])
            if rag is not None:
                q = V(side * (self.hipw + self.footw) * 0.5 + self.sway * 0.3, -p.y * 0.35, self.hip * 0.53 + u * 0.7)
                self.m.add(skirt_mesh(r[1] * 1.22, r[1] * 1.42, 2.4, 6, 1.8, 3 + side + rag, 48, 0.5), pants, T(q + Vector((0, 0, 0.6))), 'leg%d' % (1 if side > 0 else 0))

    def torso(self, pivot=None):
        z = self.hip if pivot is None else pivot
        self.m.push(T(self.sway, 0, self.bob) @ T(0, 0, z) @ R('Z', self.twist * self.c * self.walk) @ R('Y', -self.roll * self.s * self.walk) @ R('X', self.lean) @ T(0, 0, -z))

    def head(self, p, up=26, tilt=-9, turn=6, nod=3, atk=6, off=7.6):
        """Pushes the head frame: `p` is the neck, `up` tips the face towards the camera."""
        if self.dead:
            up, tilt = 8, 14
        self.m.push(T(p) @ R('X', -up - atk * self.atk - 14 * self.cast - nod * self.c * self.walk) @ R('Y', tilt + 5 * self.s * self.walk) @ R('Z', turn * self.s * self.walk) @ T(0, 0, off))

    def done(self, n=2):
        for _ in range(n):
            self.m.pop()


# ---- heads ---------------------------------------------------------------------------------------
def zombie_head(m, skin, key, w=9.2, d=8.6, h=8.6, jaw=1.0, brow=1.0, nose=True, ears=True, jaw_drop=0.0, line='head'):
    """One melted skin: skull, jaw, brow, nose and ears. Local space, origin at the skull's centre."""
    def build():
        parts = [
            (soft_mesh(0.86, 0.9, 0.06), T(0, 0, 0.8) @ S(w, d, h)),
            (soft_mesh(0.7, 0.75, 0.1), T(V(0, d * 0.34, -h * (0.55 + jaw_drop))) @ S(w * 0.7 * jaw, d * 0.72, h * 0.52)),
        ]
        if brow:
            for sd in (-1, 1):
                parts.append((capsule_mesh(w * 0.5, 1.7 * brow, 1.5 * brow), aim_matrix(V(sd * w * 0.12, d * 0.95, h * 0.24), V(sd * w * 0.62, d * 0.78, h * 0.42))))
        if nose:
            parts.append((sphere_mesh(3), T(V(0, d * 1.04, -h * 0.1)) @ S(1.5, 1.4, 1.2)))
        if ears:
            for sd in (-1, 1):
                parts.append((sphere_mesh(3), T(V(sd * w * 1.02, -0.6, -h * 0.02)) @ R('Y', sd * 18) @ S(1.3, 2.1, 2.8)))
        return parts
    m.add(fused(('zhead', key, w, d, h, jaw, brow, nose, ears, jaw_drop), build, 0.5, 5), skin, None, line)


def fused(key, build, voxel=0.6, smooth=4, displace=None):
    """fused_mesh, but the parts are only modelled when the result is not cached yet."""
    import kit
    k = ('fused', key)
    if k in kit._mesh:
        return kit._mesh[k]
    return fused_mesh(key, build(), voxel, smooth, displace)


def eye(m, p, r, white='#fff3a6', pupil='#c4121f', socket='#4b2f55', look=(0.0, 0.25), glow_k=0.9, pr=0.42, normal=None):
    """Cartoon eyeball facing forward (or along `normal`) with a dark socket behind it; an X when dead."""
    p = Vector(p)
    n = Vector(normal).normalized() if normal is not None else V(0, 1, 0)
    k = '~eye%.1f%.1f' % (p.x, p.z)
    if socket:
        m.ball(p - n * (r * 0.42), (r * 1.34, r * 0.95, r * 1.32), mat(socket, ao=0, rough=0.8), '~socket')
    m.ball(p, r, mat(white, rough=0.25, emit=glow_k, spec=0.6, ao=0.25), k)
    if getattr(m, 'dead', False):
        x = ink_mat('#3a1420')
        for a in (-1, 1):
            u = Vector((0.6 * a, 0, 0.6)) * r
            m.limb(p + n * r * 0.78 - u, p + n * r * 0.78 + u, r * 0.2, r * 0.2, x, k)
        return
    q = (n + Vector((look[0], 0, look[1]))).normalized()
    m.ball(p + q * (r * 0.76), r * pr, mat(pupil, rough=0.3, emit=0.15, ao=0), k)


def maw(m, y, z, w, h, d, teeth=(3, 2), key='maw', col=MAW, tongue=None, tooth=TOOTH):
    """Open mouth on the front of a head: dark hollow with crooked teeth."""
    m.soft(V(0, y, z), (w, d, h), mat(col, ao=0.2, rough=0.7), 0.6, 0.7, line='~' + key)
    tm = mat(tooth, rough=0.4, ao=0, emit=0.25)
    rng = random.Random(sum(map(ord, key)))
    up, lo = teeth
    for i in range(up):
        x = (i - (up - 1) / 2) * (w * 1.5 / max(1, up))
        hh = min(3.2, h * rng.uniform(0.55, 0.95))
        m.box(V(x, y + d * 0.72, z + h * 0.78 - hh / 2), (w * 1.08 / up, 1.0, hh), tm, 0.3, R('Y', rng.uniform(-10, 10)), '~' + key)
    for i in range(lo):
        x = (i - (lo - 1) / 2) * (w * 1.3 / max(1, lo)) + w * 0.12
        hh = min(2.8, h * rng.uniform(0.5, 0.85))
        m.box(V(x, y + d * 0.72, z - h * 0.8 + hh / 2), (w * 0.72 / lo, 1.0, hh), tm, 0.3, R('Y', rng.uniform(-10, 10)), '~' + key)
    if tongue:
        m.soft(V(0, y + d * 0.55, z - h * 0.45), (w * 0.5, d * 0.8, h * 0.35), mat(tongue, rough=0.3, spec=0.6), 0.8, 0.8, line='~' + key)


def fangs(m, y, z, w, col=TOOTH, size=1.0, n=2, up=True, line='~fang'):
    """Pointed fangs hanging down (or standing up)."""
    tm = mat(col, rough=0.4, ao=0, emit=0.2)
    cone = lathe_mesh([(0, 0), (0.95 * size, 0), (0.75 * size, 1.4 * size), (0, 3.4 * size)], 12)
    for i in range(n):
        x = (i - (n - 1) / 2) * (2 * w / max(1, n - 1)) if n > 1 else 0
        m.add(cone, tm, T(V(x, y, z)) @ (R('X', 180) if up else Matrix.Identity(4)), line)


def hair(m, key, color, cap=None, tufts=(), voxel=0.55, line='hair', material=None):
    """
    One melted mass of hair. cap = (centre, radii); tufts = (side, forward, up, length, lean side,
    lean forward, thickness): each a tapering clump.
    """
    def build():
        parts = []
        if cap:
            parts.append((soft_mesh(0.85, 0.9), T(cap[0]) @ S(*cap[1])))
        for s, f, u, L, ls, lf, r in tufts:
            a = V(s, f, u)
            b = V(s + ls * L * 0.6, f + lf * L * 0.6, u + L * 0.55)
            c = V(s + ls * L * 1.35, f + lf * L * 1.35, u + L * 0.72)
            parts.append((tube_mesh([tuple(a), tuple(b), tuple(c)], [r, r * 0.85, 0.3], 12), Matrix.Identity(4)))
        return parts
    m.add(fused(('hair', key), build, voxel, 2), material or hair_mat(color), None, line)


def scar(m, a, b, n=3, w=0.3, col='#6d3a4a', normal=None):
    sm = mat(col, ao=0)
    a, b = Vector(a), Vector(b)
    m.limb(a, b, w, w, sm, '~scar')
    d = (b - a).normalized()
    up = Vector(normal) if normal is not None else V(0, 1, 0.4)
    side = d.cross(up).normalized() * 0.9
    for i in range(n):
        p = a + (b - a) * ((i + 0.5) / n)
        m.limb(p - side, p + side, w * 0.8, w * 0.8, sm, '~scar')


def horn(m, pts, r, material=None, line=None, seg=14):
    m.tube(pts, [r * (1 - i / (len(pts) - 1)) + 0.12 for i in range(len(pts))], material or bone_mat(), line, seg)


def spike(m, p, d, r, L, material, line='spike'):
    m.add(lathe_mesh([(0, 0), (r, 0), (r * 0.62, L * 0.4), (0, L)], 14), material, aim_matrix(p, Vector(p) + Vector(d)), line)


def ribs(m, x, y, z, n=3, w=3.0, gap=1.55, material=None, flip=1):
    """A rip in the clothes with ribs showing."""
    for k in range(n):
        m.limb(V(x - flip * w * 0.55, y - 0.35, z - k * gap), V(x + flip * w * 0.55, y + 0.35, z - k * gap), 0.45, 0.45, material or bone_mat(), '~rib')


# ---- limbs ---------------------------------------------------------------------------------------
def leg(m, hip, foot, bend, pants, shoe, r=(3.0, 2.5), l1=5.2, l2=5.4, shoe_size=(2.7, 4.3, 2.0), yaw=0.0, toe=0.0, bare=None, line=None):
    ankle = Vector(foot) + Vector((0, 0, 1.6))
    knee, end = ik2(hip, ankle, l1, l2, bend)
    k = line or ('leg%d' % (1 if hip[0] > 0 else 0))
    m.limb(hip, knee, r[0], (r[0] + r[1]) / 2, pants, k)
    m.limb(knee, end, (r[0] + r[1]) / 2, r[1], pants, k)
    M = R('Z', yaw) @ R('X', toe)
    M3 = M.to_3x3()
    if bare:
        m.soft(Vector(foot) + M3 @ V(0, 1.4, 1.4), (shoe_size[0] * 0.9, shoe_size[1] * 0.9, shoe_size[2] * 0.75), bare, 0.7, 0.75, rot=M, line=k + 'f')
        for i in (-1, 0, 1):
            m.ball(Vector(foot) + M3 @ V(i * shoe_size[0] * 0.5, shoe_size[1] * 0.95 + 1.2, 0.9), (shoe_size[0] * 0.31, 1.0, 0.8), bare, k + 'f', n=3)
    else:
        m.soft(Vector(foot) + M3 @ V(0, 1.3, shoe_size[2] * 0.82), shoe_size, shoe, 0.62, 0.72, taper=-0.12, rot=M, line=k + 's')
        m.box(Vector(foot) + M3 @ V(0, 1.3, 0.45), (shoe_size[0] * 1.9, shoe_size[1] * 1.95, 0.9), ink_mat(), 0.4, M, k + 's')


def hand(m, p, direction, skin, size=1.0, spread=0.32, curl=0.25, claws=None, side=1, line='hand', claw_len=2.8):
    """A chunky three-fingered cartoon hand pointing along `direction`."""
    p, d = Vector(p), Vector(direction).normalized()
    up = Vector((0, 0, 1))
    sd = d.cross(up)
    sd = sd.normalized() if sd.length > 0.2 else Vector((1, 0, 0))
    n = sd.cross(d).normalized()
    k = '%s%d' % (line, side)
    m.ball(p + d * 1.2 * size, (2.1 * size,) * 3, skin, k, n=3)
    for i in (-1, 0, 1):
        q = (d + sd * i * spread - n * curl * 0.4).normalized()
        a = p + d * 1.8 * size + sd * i * 1.35 * size
        b = a + q * 2.3 * size
        c = b + (q - n * curl * 1.6).normalized() * 1.7 * size
        m.limb(a, b, 0.95 * size, 0.85 * size, skin, k)
        m.limb(b, c, 0.85 * size, 0.62 * size, skin, k)
        if claws:
            m.add(lathe_mesh([(0, 0), (0.62 * size, 0), (0.42 * size, claw_len * 0.43 * size), (0, claw_len * size)], 10), claws, aim_matrix(c, c + (q - n * curl * 2).normalized()), k + 'c')
    t = p + d * 0.9 * size - sd * side * 1.6 * size
    m.limb(t, t + (d - sd * side * 0.9 - n * 0.2).normalized() * 2.3 * size, 0.9 * size, 0.7 * size, skin, k)


def fist(m, p, direction, skin, size=1.0, side=1, line='hand'):
    p, d = Vector(p), Vector(direction).normalized()
    sd = d.cross(Vector((0, 0, 1)))
    sd = sd.normalized() if sd.length > 0.2 else Vector((1, 0, 0))
    n = sd.cross(d).normalized()
    k = '%s%d' % (line, side)
    m.ball(p + d * 1.4 * size, (2.5 * size,) * 3, skin, k, n=3)
    for i in range(4):
        x = (i - 1.5) * 1.2 * size
        m.ball(p + d * 2.9 * size + sd * x + n * 0.1, (0.95 * size, 0.95 * size, 1.25 * size), skin, k, n=3)
    m.limb(p + d * 1.2 * size - sd * side * 2.0 * size, p + d * 3.0 * size - sd * side * 0.6 * size - n * 1.4 * size, 0.95 * size, 0.8 * size, skin, k)


def arm(m, sh, target, bend, sleeve, skin, r=(2.35, 1.9), l1=6.6, l2=6.8, cuff=0.8, hsize=1.0, hdir=None, claws=None, side=1,
        spread=0.32, curl=0.25, torn=True, grip='hand', claw_len=2.8, line='arm'):
    """Shoulder -> elbow -> wrist, with a (torn) sleeve down to `cuff` of the upper arm (1..2 = onto the forearm)."""
    el, wr = ik2(sh, target, l1, l2, bend)
    k = '%s%d' % (line, side)
    ks = '%ss%d' % (line, side)
    m.limb(sh, el, r[0], r[1] * 1.04, skin, k)
    m.limb(el, wr, r[1] * 1.04, r[1] * 0.92, skin, k)
    if cuff > 0:
        c = Vector(sh) + (el - Vector(sh)) * min(1, cuff)
        m.limb(sh, c, r[0] * 1.24, r[0] * 1.22, sleeve, ks)
        end, back = c, Vector(sh)
        if cuff > 1:
            c2 = el + (wr - el) * (cuff - 1)
            m.limb(el, c2, r[0] * 1.2, r[1] * 1.3, sleeve, ks)
            end, back = c2, el
        if torn:
            m.add(skirt_mesh(r[0] * 1.2, r[0] * 1.42, 2.6, 5, 1.9, 7 + side, 40, 0.5), sleeve, aim_matrix(end, back), ks)
    d = Vector(hdir) if hdir is not None else (wr - el)
    if grip == 'hand':
        hand(m, wr, d, skin, hsize, spread, curl, claws, side, claw_len=claw_len, line=line + 'h')
    elif grip == 'fist':
        fist(m, wr, d, skin, hsize, side, line=line + 'h')
    return el, wr


def dead_reach(side, x=11.5, z=25.0, f=-1.0):
    """Where a hand rests when the body lies on its back: out to the side, by the head."""
    return V(side * x, f, z + (2.5 if side > 0 else -7))
