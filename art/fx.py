"""
Cartoon explosions, fire, smoke, dust, goo and ice, painted with shaded sphere clusters ("puffs").
No 3D renderer needed: fx.py <raw dir> [sheet ...]  writes the same .npz layout as bake.py.

Units are world units, y points up the screen, z towards the viewer. Greyscale effects (goo) are
stored neutral (0.8 = the pure colour, brighter = highlight) and coloured by the game.
"""
import math
import os
import random
import sys
import time

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

SS = 3  # supersampling on top of the high resolution
LIGHT = np.array([-0.46, 0.66, 0.59])
TAU = math.tau


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def ramp(t, stops):
    """stops: [(position, '#rrggbb'), ...]"""
    xs = np.array([s[0] for s in stops], np.float32)
    cs = np.stack([rgb(s[1]) for s in stops])
    return np.stack([np.interp(t, xs, cs[:, k]) for k in range(3)], -1).astype(np.float32)


def noise(shape, wl, seed, octaves=2):
    rng = np.random.default_rng(seed)
    out, amp, tot = np.zeros(shape, np.float32), 1.0, 0
    for o in range(octaves):
        n = (max(2, int(shape[0] / wl * 2 ** o)) + 3, max(2, int(shape[1] / wl * 2 ** o)) + 3)
        g = rng.random(n).astype(np.float32)
        out += amp * ndi.zoom(g, (shape[0] / (n[0] - 2), shape[1] / (n[1] - 2)), order=3)[:shape[0], :shape[1]]
        tot += amp
        amp *= 0.5
    return out / tot


class Field:
    """Depth-buffered sphere impostors."""

    def __init__(self, w, h, ax, ay, ppu):
        self.k = ppu
        self.W, self.H = round(w * ppu), round(h * ppu)
        self.ax, self.ay = ax * ppu, (h - ay) * ppu  # `ay` is measured from the bottom
        self.z = np.full((self.H, self.W), -1e9, np.float32)
        self.n = np.zeros((self.H, self.W, 3), np.float32)
        self.heat = np.zeros((self.H, self.W), np.float32)
        self.grp = np.zeros((self.H, self.W), np.int32)

    def ball(self, x, y, z, r, heat=0.0, grp=1, sy=1.0):
        k = self.k
        R = r * k
        if R < 0.7:
            return
        cx, cy = self.ax + x * k, self.ay - y * k
        x0, x1 = max(0, int(cx - R)), min(self.W, int(cx + R) + 2)
        y0, y1 = max(0, int(cy - R * sy)), min(self.H, int(cy + R * sy) + 2)
        if x0 >= x1 or y0 >= y1:
            return
        yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
        dx, dy = (xx + 0.5 - cx) / R, -(yy + 0.5 - cy) / R / sy
        d2 = dx * dx + dy * dy
        inside = d2 < 1
        dz = np.sqrt(np.maximum(0, 1 - d2))
        zz = z * k + dz * R
        s = np.s_[y0:y1, x0:x1]
        w = inside & (zz > self.z[s])
        self.z[s][w] = zz[w]
        self.n[s][w] = np.stack([dx, dy, dz], -1)[w]
        self.heat[s][w] = np.broadcast_to(np.float32(heat), w.shape)[w]
        self.grp[s][w] = grp

    def puff(self, x, y, z, r, heat, grp, rng, kids=11, size=(0.40, 0.62), bite=0.0):
        """A billow: one big ball covered with smaller ones. `bite` 0..1: it shrinks away, so that a cloud falls apart into small round ones."""
        k, m = self.k, 1.35
        r *= max(0, 1 - bite) ** 0.62
        x0, y0 = max(0, int(self.ax + (x - r * m) * k)), max(0, int(self.ay - (y + r * m) * k))
        x1, y1 = min(self.W, int(self.ax + (x + r * m) * k) + 1), min(self.H, int(self.ay - (y - r * m) * k) + 1)
        if x1 - x0 < 2 or y1 - y0 < 2 or r < 0.7:
            return
        F = Field((x1 - x0) / k, (y1 - y0) / k, (self.ax - x0) / k, (y1 - self.ay) / k, k)
        F.ball(x, y, z, r * 0.9, heat, grp)
        a0 = rng.uniform(0, TAU)
        for i in range(kids):
            t = (i + 0.5) / kids
            ph = math.acos(1 - 1.3 * t)  # over the front and round the rim
            a = a0 + i * 2.399963
            rr = r * rng.uniform(*size)
            d = r * 0.60
            F.ball(x + math.sin(ph) * math.cos(a) * d, y + math.sin(ph) * math.sin(a) * d, z + math.cos(ph) * d * 0.8, rr, heat + rng.uniform(-0.05, 0.05), grp)
        w = F.mask
        s = np.s_[y0:y0 + F.H, x0:x0 + F.W]
        w = w[:self.z[s].shape[0], :self.z[s].shape[1]]
        w = w & (F.z[:w.shape[0], :w.shape[1]] > self.z[s])
        for A, B in ((self.z, F.z), (self.n, F.n), (self.heat, F.heat), (self.grp, F.grp)):
            A[s][w] = B[:w.shape[0], :w.shape[1]][w]

    @property
    def mask(self):
        return self.z > -1e8

    def shade(self, wrap=0.35, ao=9.0, soft=0.45):
        """Painted light: soft key light, sky from above and darker creases. About 0.45 .. 1.15."""
        k = self.k
        m = self.mask
        n = self.n + (np.stack([noise(m.shape, 5 * k, 3), noise(m.shape, 5 * k, 4), np.zeros(m.shape)], -1).astype(np.float32) - 0.5) * np.array([0.5, 0.5, 0], np.float32)
        n = np.stack([ndi.gaussian_filter(n[..., i], soft * k) for i in range(3)], -1)
        l = np.clip((n @ LIGHT.astype(np.float32) + wrap) / (1 + wrap), 0, 1)
        z = np.where(m, self.z, np.nan)
        zf = np.where(m, self.z, self.z[m].min() if m.any() else 0)
        crease = np.clip((ndi.gaussian_filter(zf, 2.2 * k) - zf) / (ao * k), 0, 1)
        return 0.42 + 0.72 * l - 0.55 * crease + 0.10 * np.clip(n[..., 1], 0, 1)

    def lines(self, inner=0.55, depth=5.0):
        """0..1 mask of the ink between billows (group borders and big depth steps)."""
        k, m = self.k, self.mask
        z = np.where(m, self.z, -1e6)
        e = np.zeros(m.shape, bool)
        for ax in (0, 1):
            zz = np.roll(z, 1, ax)
            gg = np.roll(self.grp, 1, ax)
            mm = m & np.roll(m, 1, ax)
            e |= mm & (((gg != self.grp) & (np.abs(zz - z) > 0.7 * k)) | (np.abs(zz - z) > depth * k))
        d = ndi.distance_transform_edt(~e)
        return np.clip(inner * k * 0.5 + 0.8 - d, 0, 1) * m


def finish(col, m, ink, k, line, outer=1.15, alpha=None):
    """Colour + ink lines + outline -> premultiplied-free RGBA float."""
    c = col * (1 - line[..., None]) + ink * line[..., None]
    a = m.astype(np.float32)
    if outer:
        d = ndi.distance_transform_edt(~m)
        o = np.clip(outer * k + 0.5 - d, 0, 1) * (~m)
        idx = ndi.distance_transform_edt(~m, return_distances=False, return_indices=True)
        inkw = ink if ink.ndim == 1 else ink[idx[0], idx[1]]
        c = np.where(m[..., None], c, inkw)
        a = np.maximum(a, o)
    if alpha is not None:
        a = a * alpha
    return np.dstack([np.clip(c, 0, 1), np.clip(a, 0, 1)]).astype(np.float32)


FIRE = [(0.0, '#3a3440'), (0.16, '#5d3a3c'), (0.3, '#a8331c'), (0.44, '#e85a1a'), (0.6, '#ff8f1f'), (0.76, '#ffc02e'), (0.9, '#ffe66b'), (1.05, '#fffbdf')]
SMOKE = [(0.0, '#2c2a36'), (0.45, '#4d4a58'), (0.8, '#747180'), (1.15, '#a7a4af')]
DUST = [(0.0, '#7c5f42'), (0.45, '#b08e64'), (0.8, '#d9bb8d'), (1.15, '#f7e6c2')]
SNOW = [(0.0, '#4f8fb8'), (0.45, '#8fcdea'), (0.8, '#cfeefb'), (1.15, '#ffffff')]
INK_COLD, INK_HOT = rgb('#1f1a26'), rgb('#5e1410')


def fire_paint(F, noise_seed=1, inner=0.6, outer=1.15):
    """Hot parts glow by themselves, cold parts are lit smoke."""
    k, m = F.k, F.mask
    sh = F.shade()
    h = F.heat + 0.62 * (sh - 0.80) + 0.16 * (F.n[..., 2] - 0.62) + (noise(m.shape, 9 * k, noise_seed) - 0.5) * 0.20
    glow = ramp(h, FIRE)
    smoke = ramp(sh, SMOKE)
    w = np.clip((h - 0.10) / 0.22, 0, 1)[..., None]
    col = smoke * (1 - w) + glow * w
    hot = np.clip((ndi.gaussian_filter(np.where(m, F.heat, 0), 2 * k) - 0.15) / 0.3, 0, 1)[..., None]
    ink = INK_COLD * (1 - hot) + INK_HOT * hot
    return finish(col, m, ink, k, F.lines(inner) * 0.85, outer)


def lit_paint(F, stops, ink='#1f1a26', inner=0.6, outer=1.0, tint=None):
    sh = F.shade()
    return finish(ramp(sh, stops), F.mask, rgb(ink), F.k, F.lines(inner) * 0.7, outer)


def ease(t, p=2):
    return 1 - (1 - min(1, max(0, t))) ** p


# ---- explosion ----
BOOM_R = 60


def boom(f, n=16):
    """One frame of the explosion (radius 60)."""
    R, box = BOOM_R, (190, 220, 95, 90, 2 * SS)
    F = Field(*box)
    rng = random.Random(11)
    P = [(i / 7 * TAU + rng.uniform(-0.25, 0.25), 1.0, rng.uniform(0.85, 1.25)) for i in range(7)]  # big billows
    P += [((i + 0.5) / 6 * TAU + rng.uniform(-0.3, 0.3), 1.42, rng.uniform(0.42, 0.62)) for i in range(6)]  # small ones at the rim
    P += [(0.9, 0.32, 1.12), (3.0, 0.40, 1.0), (5.2, 0.34, 0.9)]  # on top
    k = (f - 1) / (n - 2)
    if f < 2:
        for i in range(7):
            a, r = i / 7 * TAU, R * (0.17 + 0.10 * f)
            F.puff(math.cos(a) * r * 0.8, math.sin(a) * r * 0.7 + R * 0.08, 0, r * 1.1, 1.22, 1, random.Random(i), kids=8)
        F.puff(0, R * 0.08, R * 0.2, R * (0.24 + 0.14 * f), 1.3, 1, random.Random(3), kids=8)
    else:
        for i, (a, dist, size) in enumerate(P):
            q = random.Random(i + 60).random()
            top = dist < 0.9
            out = ease(k * 2.2, 3)
            d = R * (0.14 + 0.46 * out) * dist
            r = R * (0.23 + 0.16 * out) * size * (1 - 0.38 * max(0, k - 0.35))
            heat = 1.20 - (2.35 + 0.5 * q) * max(0, k - 0.01) ** 0.86 + (0.14 if top else -0.10 if dist > 1.2 else 0)
            rise = R * 0.62 * max(0, k - 0.10) ** 1.15 * (0.7 + 0.7 * q)
            x, y = math.cos(a) * d * (1 + 0.22 * k), math.sin(a) * d * 0.78 + rise + R * 0.10
            z = -math.sin(a) * d * 0.5 + (R * 0.30 if top else 0)
            start = 0.40 + 0.22 * q - (0.06 if dist > 1.2 else 0)
            F.puff(x, y, z, r, max(0, heat), i + 1, random.Random(i * 7 + 1), kids=9 if dist > 1.2 else 13, bite=max(0, (k - start) / (0.985 - start)) ** 0.85)
    if F.mask.any():
        img = fire_paint(F, 5)
        if k > 0.7:
            img[..., 3] *= 1 - 0.55 * (k - 0.7) / 0.3
    else:
        img = np.zeros((F.H, F.W, 4), np.float32)
    E = Field(*box)  # glowing embers thrown out from behind the cloud, with short tails
    for i in range(26):
        q = random.Random(100 + i)
        a, sp, li = i / 26 * TAU + q.uniform(-0.2, 0.2), q.uniform(0.95, 1.5), q.uniform(0.40, 0.9)
        if not 0.06 < k < li:
            continue
        for j in range(8):
            u = max(0, k - j * 0.014) / li
            d = R * sp * ease(u, 2.0)
            y = math.sin(a) * d * 0.766 + math.sin(min(1, u) * math.pi) * R * 0.22 * q.uniform(0.2, 1)
            E.ball(math.cos(a) * d, y, 0, (2.5 - 1.9 * k / li) * (1 - j / 9), 1.02 - 0.42 * k / li - j * 0.05, 1)
    if E.mask.any():
        m = E.mask
        img = over(img, np.dstack([ramp(E.heat, FIRE), m.astype(np.float32)]).astype(np.float32))
    if f < 3:  # a white-hot star behind everything
        img = over(img, star(F, R * (0.95, 1.30, 1.12)[f], 11, 0.42, ('#fff3b8', '#ffc53d', '#ff8a1f'), 0.4 + f, alpha=(1, 1, 0.6)[f], cy=R * 0.08))
    return img


def over(a, b):
    """a over b (straight alpha)."""
    aa, ba = a[..., 3:], b[..., 3:]
    o = aa + ba * (1 - aa)
    c = (a[..., :3] * aa + b[..., :3] * ba * (1 - aa)) / np.maximum(o, 1e-6)
    return np.dstack([c, o])


def star(F, r, spikes, inner, cols, seed, alpha=1.0, cy=0.0, squash=0.85):
    """A flat cartoon burst: nested spiky shapes, hottest in the middle."""
    img = Image.new('RGBA', (F.W, F.H))
    d = ImageDraw.Draw(img)
    rng = random.Random(seed)
    L = [(rng.uniform(0.72, 1.12), rng.uniform(-0.12, 0.12)) for _ in range(spikes)]
    for s, c in zip((1.0, 0.74, 0.46), cols[::-1]):
        pts = []
        for i in range(spikes * 2):
            l, da = L[i // 2]
            a = i / (spikes * 2) * TAU + seed + (da if i % 2 == 0 else 0)
            rr = r * s * (l if i % 2 == 0 else inner + (1 - s) * 0.12) * F.k
            pts.append((F.ax + math.cos(a) * rr, F.ay - cy * F.k + math.sin(a) * rr * squash))
        d.polygon(pts, fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
    a = np.asarray(img).astype(np.float32) / 255
    a = a.copy()
    a[..., 3] *= alpha
    return a


# ---- small clouds: dust, smoke, snow (10 frames, about 26 units wide) ----
def cloud(f, stops, seed, n=9, ink='#3a3038', rise=8.0):
    t = (f + 0.5) / n
    F = Field(56, 58, 28, 22, 2 * SS)
    rng = random.Random(seed)
    for i in range(6):
        a = i / 6 * TAU + rng.uniform(-0.35, 0.35)
        q, w = rng.uniform(0.7, 1.25), rng.random()
        r = 8.2 * q * (0.42 + 0.58 * ease(t * 2.8, 2)) * (1 - 0.35 * max(0, t - 0.4))
        d = 3.0 + 8.0 * ease(t, 1.5)
        start = 0.26 + 0.22 * w
        F.puff(math.cos(a) * d, math.sin(a) * d * 0.62 + rise * t ** 1.2 * (0.7 + 0.6 * w), -math.sin(a) * 4, r, 0, i + 1, random.Random(seed * 10 + i), kids=8, bite=max(0, (t - start) / (1.0 - start)) ** 0.9)
    if not F.mask.any():
        return np.zeros((F.H, F.W, 4), np.float32)
    return lit_paint(F, stops, ink, 0.5, 0.8)


# ---- flames ----
def flame(f, seed, n=9):
    """One puff of the flamethrower: a hot bud that swells, turns orange and ends as a wisp of smoke."""
    t = f / (n - 1)
    F = Field(56, 60, 28, 26, 2 * SS)
    rng = random.Random(seed)
    for i in range(6):
        a = i / 6 * TAU + rng.uniform(-0.4, 0.4)
        q, w = rng.uniform(0.75, 1.2), rng.random()
        r = (2.8 + 7.6 * ease(t * 1.5, 1.6)) * q
        d = 1.0 + 8.0 * ease(t, 1.4)
        start = 0.52 + 0.16 * w
        F.puff(math.cos(a) * d, math.sin(a) * d * 0.7 + 8 * t * t, -math.sin(a) * 3, r, max(0.02, 1.16 - 1.12 * t ** 1.1 + rng.uniform(-0.08, 0.08)), i + 1, random.Random(seed * 9 + i), kids=8, bite=max(0, (t - start) / (1.02 - start)) ** 0.85)
    if not F.mask.any():
        return np.zeros((F.H, F.W, 4), np.float32)
    return fire_paint(F, seed, 0.45, 0.7)


def loop_noise(shape, wl, seed, shift):
    """Noise that repeats vertically, moved up by `shift` (0..1 of its height)."""
    n = (max(3, round(shape[0] / wl)), max(3, round(shape[1] / wl)) + 3)
    g = np.random.default_rng(seed).random(n).astype(np.float32)
    g = np.concatenate([g, g, g])
    big = ndi.zoom(g, (shape[0] * 3 / (n[0] * 3), shape[1] / (n[1] - 3)), order=3)[:, :shape[1]]
    o = int(shape[0] + shift * shape[0])
    return big[o:o + shape[0]]


def fire_loop(f, n=8, w=20, h=34, seed=3):
    """A small standing fire that loops: licking tongues with a white-hot heart."""
    W, H, k = 44, 50, 2 * SS
    F = Field(W, H, 22, 9, k)
    yy, xx = np.mgrid[0:F.H, 0:F.W].astype(np.float32)
    x, y = (xx - F.ax) / k, (F.ay - yy) / k
    nz = 0.62 * loop_noise(x.shape, 11 * k, seed, f / n) + 0.38 * loop_noise(x.shape, 5.5 * k, seed + 1, (2 * f / n) % 1)
    sway = (loop_noise(x.shape, 16 * k, seed + 2, f / n) - 0.5) * np.clip(y, 0, 30) * 0.45
    u = np.clip(y / h, -0.3, 1.4)
    wid = w * 0.5 * np.sqrt(np.clip(1 - np.where(u > 0.10, (u - 0.10) / 0.94, (0.10 - u) / 0.26) ** 2, 0, 1))
    core = 1 - np.abs(x + sway) / np.maximum(wid, 0.01)
    q = core * 0.95 - np.clip(u, 0, 2) * 0.62 + (nz - 0.5) * 1.5 * (0.35 + np.clip(u, 0, 1)) + 0.12
    m = (q > 0) & (wid > 0.5)
    m = ndi.binary_opening(m, iterations=int(0.4 * k))
    heat = np.clip(0.42 + q * 0.95, 0, 1.08)
    col = ramp(np.where(heat > 0.95, 1.05, np.where(heat > 0.78, 0.88, np.where(heat > 0.58, 0.68, 0.46))), FIRE)
    col = np.stack([ndi.gaussian_filter(col[..., i], 0.18 * k) for i in range(3)], -1)
    return finish(col, m, INK_HOT, k, np.zeros(m.shape, np.float32), 0.7)


def ring_noise(r, a, wl_r, na, seed, shift, nr=8):
    """Noise around a centre, flowing outwards by `shift` periods (0..1 loops)."""
    g = np.random.default_rng(seed).random((nr, na)).astype(np.float32)
    return ndi.map_coordinates(g, [(r / wl_r - shift * nr) % nr, (a / TAU * na) % na], order=3, mode='grid-wrap')


def fireball(f, n=8):
    """The boss's fireball: a burning core with licking flames, looping."""
    k = 2 * SS
    F = Field(56, 56, 28, 28, k)
    yy, xx = np.mgrid[0:F.H, 0:F.W].astype(np.float32)
    x, y = (xx - F.ax) / k, (F.ay - yy) / k
    r, a = np.hypot(x, y), np.arctan2(y, x)
    nz = 0.6 * ring_noise(r, a, 5.0, 11, 4, f / n) + 0.4 * ring_noise(r, a, 2.8, 19, 5, f / n)
    q = 1 - r / 13.0 + (nz - 0.5) * 1.35 * np.clip(r / 11 - 0.25, 0, 1.3)
    m = ndi.binary_opening(q > 0, iterations=int(0.35 * k))
    sh = (-x * 0.46 + y * 0.66) / 13.5
    h = 0.40 + np.clip(q, 0, 1) ** 0.75 * 0.80 + sh * 0.17
    return finish(ramp(h, FIRE), m, INK_HOT, k, np.zeros(m.shape, np.float32), 0.9)


def acid(f, n=6):
    """Acid spit: a wobbling, shining green blob."""
    F = Field(26, 26, 13, 13, 2 * SS)
    w = f / n * TAU
    for i in range(7):
        a = i / 7 * TAU
        F.ball(math.cos(a) * (3.0 + 0.9 * math.sin(w + i * 2)), math.sin(a) * (3.0 + 0.9 * math.cos(w + i * 3)), 0, 3.3 + 0.5 * math.sin(w * 1 + i), 0, 1)
    F.ball(0, 0, 1.6, 5.4, 0, 1)
    sh = F.shade(0.3, 14)
    col = ramp(sh, [(0.3, '#2f7a1c'), (0.6, '#62c92a'), (0.9, '#a5f04a'), (1.15, '#e6ffb0')])
    img = finish(col, F.mask, rgb('#173a12'), F.k, F.lines(0) * 0, 1.0)
    return gloss(img, F, -2.0, 2.6, 1.7, 1.0)


def gloss(img, F, x, y, rx, ry, a=0.95):
    k = F.k
    yy, xx = np.mgrid[0:F.H, 0:F.W].astype(np.float32)
    d = np.sqrt(((xx - F.ax - x * k) / (rx * k)) ** 2 + ((yy - F.ay + y * k) / (ry * k)) ** 2)
    w = np.clip((1 - d) * rx * k * 0.6, 0, 1)[..., None] * a * (img[..., 3:] > 0.5)
    img[..., :3] = img[..., :3] * (1 - w) + w
    return img


# ---- muzzle flashes (point to the right; the anchor is the muzzle) ----
def muzzle(kind, f):
    big = {'small': 1.0, 'wide': 1.25, 'long': 1.5}[kind]
    F = Field(68, 48, 12, 24, 2 * SS)
    rng = random.Random({'small': 1, 'wide': 2, 'long': 3}[kind] * 10 + f)
    k = (1.0, 0.82, 0.5)[f]
    img = Image.new('RGBA', (F.W, F.H))
    d = ImageDraw.Draw(img)
    tongues = {'small': [(0, 20), (0.6, 10), (-0.6, 10), (1.5, 6), (-1.5, 6)],
               'wide': [(0, 21), (0.34, 19), (-0.34, 19), (0.75, 14), (-0.75, 14), (1.5, 7), (-1.5, 7)],
               'long': [(0, 34), (0.3, 14), (-0.3, 14), (1.2, 13), (-1.2, 13), (2.0, 6), (-2.0, 6)]}[kind]
    tongues = [(a + rng.uniform(-0.1, 0.1), L * rng.uniform(0.85, 1.12) * k) for a, L in tongues]
    for s, c in ((1.0, '#ff7a1a'), (0.78, '#ffb52e'), (0.55, '#ffe873'), (0.34, '#fffdf0')):
        for a, L in tongues:
            L2, w = L * (s if s > 0.4 else s * 0.8), (2.2 + L * 0.16) * s * (1.1 if kind == 'wide' else 1)
            ca, sa = math.cos(a), math.sin(a)
            pts = []
            for u, v in ((-1.5, 0), (L2 * 0.22, w), (L2 * 0.55, w * 0.62), (L2, 0), (L2 * 0.55, -w * 0.62), (L2 * 0.22, -w)):
                pts.append((F.ax + (u * ca - v * sa) * F.k, F.ay - (u * sa + v * ca) * F.k))
            d.polygon(pts, fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
        r = 4.6 * big * s * k
        d.ellipse([F.ax + (2 - r) * F.k, F.ay - r * F.k, F.ax + (2 + r) * F.k, F.ay + r * F.k], fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
    a = np.asarray(img).astype(np.float32) / 255
    return soften(a, 0.25 * F.k)


def soften(a, s):
    p = a[..., :3] * a[..., 3:]
    al = ndi.gaussian_filter(a[..., 3], s)
    c = np.stack([ndi.gaussian_filter(p[..., i], s) for i in range(3)], -1) / np.maximum(al, 1e-5)[..., None]
    return np.dstack([c, al])


def impact(f, n=5):
    """Bullet hit: a white-yellow star that opens into flying sparks. Neutral, so it can take any colour."""
    t = f / (n - 1)
    F = Field(44, 44, 22, 22, 2 * SS)
    img = Image.new('RGBA', (F.W, F.H))
    d = ImageDraw.Draw(img)
    rng = random.Random(4)
    for i in range(9):
        a = i / 9 * TAU + rng.uniform(-0.2, 0.2)
        L = rng.uniform(12, 20)
        r0, r1 = L * max(0, ease(t * 1.1) - 0.38), L * ease(0.35 + t * 0.9, 2)
        w = 2.5 * (1 - t * 0.6)
        ca, sa = math.cos(a), math.sin(a) * 0.86
        for s, c in ((1.0, '#ffb43a'), (0.55, '#fffbe6')):
            pts = [(r0, 0), ((r0 * 0.4 + r1 * 0.6), w * s), (r1 * (0.92 if s < 1 else 1), 0), ((r0 * 0.4 + r1 * 0.6), -w * s)]
            d.polygon([(F.ax + (u * ca - v * sa) * F.k, F.ay - (u * sa + v * ca) * F.k) for u, v in pts], fill=tuple(int(v * 255) for v in rgb(c)) + (255,))
    if t < 0.5:
        r = 5.2 * (1 - t * 1.7)
        d.ellipse([F.ax - r * F.k, F.ay - r * F.k, F.ax + r * F.k, F.ay + r * F.k], fill=(255, 253, 240, 255))
    return soften(np.asarray(img).astype(np.float32) / 255, 0.2 * F.k)


# ---- goo (neutral grey: coloured in the game) ----
GREY = [(0.0, '#4a4a4a'), (0.35, '#8a8a8a'), (0.7, '#cccccc'), (1.0, '#e6e6e6'), (1.2, '#ffffff')]


def goo_burst(f, n=7, seed=2):
    """Droplets thrown up and out from a hit."""
    t = (f + 0.4) / n
    F = Field(68, 64, 34, 30, 2 * SS)
    rng = random.Random(seed)
    for i in range(16):
        a, sp, li, r = i / 16 * TAU + rng.uniform(-0.25, 0.25), rng.uniform(0.35, 1.0), rng.uniform(0.62, 1.08), rng.uniform(1.7, 4.0)
        if t > li:
            continue
        u, L = t / li, 0.17 * (1 - t * 0.5)
        for j in range(14):  # a stretched drop: a round head with a thinning tail along its path
            v = max(0, u - j / 13 * L)
            d = 27 * sp * ease(v, 1.6)
            y = math.sin(a) * d * 0.766 + 16 * sp * math.sin(v * math.pi * 0.95)
            F.ball(math.cos(a) * d, y, -j * 0.05, r * (1 - u) ** 0.5 * (1 - (j / 14) ** 1.3 * 0.85), 0, i + 1)
    if t < 0.45:
        for i in range(6):
            a = i / 6 * TAU
            F.puff(math.cos(a) * 9 * ease(t * 2.5), math.sin(a) * 7 * ease(t * 2.5), 2, 6.2 * (1 - t * 0.6), 0, 50, random.Random(i), kids=6, bite=max(0, (t - 0.12) / 0.33))
    if not F.mask.any():
        return np.zeros((F.H, F.W, 4), np.float32)
    img = finish(ramp(F.shade(0.3), GREY), F.mask, rgb('#262626'), F.k, F.lines(0.4) * 0.5, 0.75)
    n2 = np.stack([ndi.gaussian_filter(F.n[..., i], 0.3 * F.k) for i in range(3)], -1)
    sp = np.clip(n2 @ np.array([-0.30, 0.52, 0.80], np.float32), 0, 1) ** 22 * F.mask
    img[..., :3] = img[..., :3] * (1 - sp[..., None] * 0.8) + sp[..., None] * 0.8
    return img


def splat(i):
    """A goo puddle on the ground (about 48 units wide before the camera's squash)."""
    k = 2 * SS
    W, H = 72 * k, 58 * k
    rng = random.Random(i * 17 + 5)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = (xx / k - 36), (yy / k - 29) / 0.766
    f = np.zeros((H, W), np.float32)
    K = 1.55  # how far blobs melt into each other

    def add(bx, by, r):
        nonlocal f
        f += np.exp(-(np.hypot(x - bx, y - by) - r) / K)
    add(0, 0, 9.5)
    n = rng.randint(8, 10)
    for j in range(n):
        a = j / n * TAU + rng.uniform(-0.24, 0.24)
        d = rng.uniform(8.5, 11.5)
        add(math.cos(a) * d, math.sin(a) * d, rng.uniform(2.4, 4.6))
        if rng.random() < 0.72:  # a finger of goo with a drop at its end, sometimes torn off
            e = d + rng.uniform(5, 13)
            steps = 7
            for q in range(steps):
                u = q / (steps - 1)
                add(math.cos(a) * (d + (e - d) * u), math.sin(a) * (d + (e - d) * u), 0.9 - 0.9 * math.sin(u * math.pi))
            add(math.cos(a) * e, math.sin(a) * e, rng.uniform(1.5, 3.0))
        if rng.random() < 0.6:
            e = d + rng.uniform(9, 16)
            b = a + rng.uniform(-0.3, 0.3)
            add(math.cos(b) * e, math.sin(b) * e, rng.uniform(0.7, 1.5))
    m = f > 1.0
    d = ndi.distance_transform_edt(m) / k
    h = np.sqrt(np.clip(d / 3.4, 0, 1)) * 2.8
    h = ndi.gaussian_filter(h, 0.45 * k)
    gy, gx = np.gradient(h * k)
    nz = 1 / np.sqrt(1 + (gx * 1.5) ** 2 + (gy * 1.5) ** 2)
    N = np.stack([-gx * 1.5 * nz, gy * 1.5 * nz, nz], -1)
    v = 0.40 + 0.58 * np.clip(N @ LIGHT.astype(np.float32), 0, 1) + (noise((H, W), 9 * k, i) - 0.5) * 0.12
    spec = np.clip(N @ np.array([-0.36, 0.56, 0.745], np.float32), 0, 1) ** 40
    col = ramp(v, GREY)
    col = col * (1 - spec[..., None] * 0.9) + spec[..., None] * 0.9
    return finish(col, m, rgb('#2a2a2a'), k, np.zeros((H, W), np.float32), 0.65)


def scorch(i):
    """Burnt ground: a soft sooty star with ash and cracks."""
    k = 2 * SS
    W, H = 96 * k, 76 * k
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = (xx / k - 48), (yy / k - 38) / 0.766
    r = np.hypot(x, y)
    a = np.arctan2(y, x)
    rng = np.random.default_rng(i + 3)
    ray = sum(rng.uniform(0.4, 1) * np.cos(a * q + rng.uniform(0, 6.3)) for q in (3, 5, 7, 11, 17)) / 3
    edge = 30 + ray * 6.5 + (noise((H, W), 8 * k, i + 9) - 0.5) * 16
    t = np.clip((edge - r) / 13, 0, 1)
    al = 0.86 * t ** 1.3
    n2 = noise((H, W), 4 * k, i + 20)
    col = ramp(np.clip(r / 34 + (n2 - 0.5) * 0.5, 0, 1), [(0, '#1b1716'), (0.5, '#2b2320'), (1, '#4a3a2e')])
    ash = np.clip((noise((H, W), 3 * k, i + 40) - 0.62) * 8, 0, 1) * np.clip(1 - r / 26, 0, 1)
    col = col * (1 - ash[..., None] * 0.5) + rgb('#8a8078') * ash[..., None] * 0.5
    return np.dstack([col, al]).astype(np.float32)


def crack(i):
    """Broken ground from a boss's slam."""
    k = 2 * SS
    W, H = 128 * k, 100 * k
    img = Image.new('L', (W, H))
    lite = Image.new('L', (W, H))
    d, d2 = ImageDraw.Draw(img), ImageDraw.Draw(lite)
    rng = random.Random(i + 2)

    def walk(x, y, a, L, w, lv):
        for s in range(int(L / 5)):
            nx, ny = x + math.cos(a) * 5, y + math.sin(a) * 5
            w2 = w * (1 - s / (L / 5)) + 0.25
            p = lambda X, Y: ((64 + X) * k, (50 + Y * 0.766) * k)
            q = [p(x - math.sin(a) * w, y + math.cos(a) * w), p(nx - math.sin(a) * w2, ny + math.cos(a) * w2), p(nx + math.sin(a) * w2, ny - math.cos(a) * w2), p(x + math.sin(a) * w, y - math.cos(a) * w)]
            d.polygon(q, fill=255)
            d2.polygon([(X, Y + 1.1 * k) for X, Y in q], fill=255)
            if lv < 2 and rng.random() < 0.34:
                walk(nx, ny, a + rng.choice((-1, 1)) * rng.uniform(0.5, 1.0), L * 0.42, w2 * 0.7, lv + 1)
            x, y, w = nx, ny, w2
            a += rng.uniform(-0.38, 0.38)
    for j in range(9):
        walk(math.cos(j / 9 * TAU) * 4, math.sin(j / 9 * TAU) * 4, j / 9 * TAU + rng.uniform(-0.2, 0.2), rng.uniform(30, 54), 1.7, 0)
    a, b = np.asarray(img).astype(np.float32) / 255, np.asarray(lite).astype(np.float32) / 255
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot(xx / k - 64, (yy / k - 50) / 0.766)
    dust = np.clip(1 - r / 44, 0, 1) ** 1.2 * 0.42
    col = np.broadcast_to(rgb('#5c4530'), (H, W, 3)).copy()
    al = dust
    hl = b * (1 - a) * 0.55
    col = np.where((hl > 0.02)[..., None], rgb('#e4c79a'), col)
    al = np.maximum(al, hl)
    col = col * (1 - a[..., None]) + rgb('#2a1d16') * a[..., None]
    al = np.maximum(al, a * 0.95)
    return np.dstack([col, al]).astype(np.float32)


def hurt(stage, v):
    """Damage laid over a building (the game clips it to the building's shape): dents, tapering cracks, soot."""
    k, S = 2 * SS, 92
    n = S * k
    layers = [Image.new('L', (n, n)) for _ in range(3)]  # crack, its lit lower lip, the floor of a dent
    d = [ImageDraw.Draw(i) for i in layers]
    rng = random.Random(stage * 10 + v + 41)

    def crackline(x, y, a, L, w, lv):
        step = 3.2
        m = max(2, int(L / step))
        for s in range(m):
            nx, ny = x + math.cos(a) * step, y + math.sin(a) * step
            w2 = max(0.16, w * (1 - (s + 1) / m))
            c, z = math.cos(a), math.sin(a)
            q = [((X + S / 2) * k, (Y + S / 2) * k) for X, Y in ((x - z * w, y + c * w), (nx - z * w2, ny + c * w2), (nx + z * w2, ny - c * w2), (x + z * w, y - c * w))]
            d[0].polygon(q, fill=255)
            d[1].polygon([(X + 0.35 * k, Y + 0.75 * k) for X, Y in q], fill=255)
            if lv < 2 and s > 0 and rng.random() < 0.3:
                crackline(nx, ny, a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.1), L * 0.42, w2 * 0.75, lv + 1)
            x, y = nx, ny
            a += rng.uniform(-0.55, 0.55)

    spots = [(-13, -9), (12, 8), (15, -17), (-15, 15), (0, -26), (1, 0)] if stage else [(-10, 6), (13, -10), (6, 21)]
    if v:
        spots = [(-x, y + 4) for x, y in spots]
    for j, (cx, cy) in enumerate(spots):
        cx, cy = cx + rng.uniform(-3, 3), cy + rng.uniform(-3, 3)
        r = rng.uniform(2.3, 3.6) if stage else rng.uniform(1.4, 2.0)
        m = rng.randint(5, 7)
        a0 = rng.uniform(0, TAU)
        pts = [(cx + math.cos(a0 + i / m * TAU) * r * rng.uniform(0.75, 1.25), cy + math.sin(a0 + i / m * TAU) * r * 0.85 * rng.uniform(0.75, 1.25)) for i in range(m)]
        P = lambda dx, dy, f: [((cx + (X - cx) * f + S / 2 + dx) * k, (cy + (Y - cy) * f + S / 2 + dy) * k) for X, Y in pts]
        d[1].polygon(P(0.35, 0.9, 1.02), fill=255)
        d[0].polygon(P(0, 0, 1), fill=255)
        d[2].polygon(P(0.3, 0.55, 0.72), fill=255)
        arms = rng.randint(4, 5) if stage else rng.randint(3, 4)
        for i in range(arms):
            a = a0 + (i + rng.uniform(-0.25, 0.25)) / arms * TAU
            crackline(cx + math.cos(a) * r * 0.7, cy + math.sin(a) * r * 0.6, a, rng.uniform(13, 22) if stage else rng.uniform(8, 15), 0.95 if stage else 0.75, 0)
    c, l, f = (np.asarray(i).astype(np.float32) / 255 for i in layers)
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32)
    soot = np.zeros((n, n), np.float32)
    if stage:
        for cx, cy in spots:
            soot = np.maximum(soot, np.clip(1 - np.hypot(xx / k - S / 2 - cx, yy / k - S / 2 - cy) / 15, 0, 1))
        soot = soot ** 1.3 * (0.42 + 0.5 * (noise((n, n), 7 * k, v + 5) - 0.5))
    col = np.broadcast_to(rgb('#231c1f'), (n, n, 3)).copy()
    al = np.clip(soot, 0, 1)
    hi = l * (1 - c) * 0.6
    al2 = hi + al * (1 - hi)
    col = np.where((hi > 0.01)[..., None], (rgb('#fff6e2') * hi[..., None] + col * (al * (1 - hi))[..., None]) / np.maximum(al2, 1e-4)[..., None], col)
    dark = rgb('#1b1a26') * (1 - f[..., None]) + rgb('#4a3f42') * f[..., None]
    col = col * (1 - c[..., None]) + dark * c[..., None]
    return np.dstack([col, np.maximum(al2, c * 0.94)]).astype(np.float32)


# ---- big smoke: rolls up out of an explosion, still glowing at first (12 frames, about 50 units wide) ----
def big_smoke(f, seed, n=12):
    t = (f + 0.5) / n
    F = Field(96, 104, 48, 36, 2 * SS)
    rng = random.Random(seed)
    for i in range(9):
        a = i / 9 * TAU + rng.uniform(-0.3, 0.3)
        q, w = rng.uniform(0.75, 1.25), rng.random()
        ring = 0.35 if i % 3 == 0 else 1.0
        d = (7 + 13 * ease(t, 1.6)) * ring
        r = 13.0 * q * (0.50 + 0.50 * ease(t * 2.4, 2)) * (1.15 if i % 3 == 0 else 0.92)
        roll = math.sin(t * 5 + i * 1.7) * 2.2
        start = 0.30 + 0.24 * w
        heat = max(0, 0.52 - 2.3 * t) * (1.0 if ring < 1 else 0.55)
        F.puff(math.cos(a) * d + roll, math.sin(a) * d * 0.7 + 17 * t ** 1.1 * (0.6 + 0.7 * w), -math.sin(a) * 7 + (9 if ring < 1 else 0), r, heat, i + 1, random.Random(seed * 13 + i), kids=11, bite=max(0, (t - start) / (1.01 - start)) ** 0.9)
    if not F.mask.any():
        return np.zeros((F.H, F.W, 4), np.float32)
    cold, w = lit_paint(F, SMOKE, '#1f1a26', 0.5, 0.9), min(1, max(0, (t - 0.12) / 0.16))
    return cold if w >= 1 else fire_paint(F, seed, 0.5, 0.9) * (1 - w) + cold * w  # the glow goes out


# ---- a creature full of goo blows up (neutral grey, radius 44) ----
SPLASH_R = 44


def big_splash(f, n=12):
    R, t = SPLASH_R, (f + 0.6) / n
    F = Field(136, 132, 68, 50, 2 * SS)
    rng = random.Random(21)
    for i in range(24):  # jets of goo with a heavy head and a thinning tail
        a = i / 24 * TAU + rng.uniform(-0.12, 0.12)
        sp, hh, li, r = rng.uniform(0.55, 1.15), rng.uniform(16, 58), rng.uniform(0.62, 1.0), rng.uniform(2.6, 5.4)
        if t > li:
            continue
        u, L = t / li, 0.27 * (1 - t * 0.78)
        for j in range(46):
            v = max(0, u - j / 45 * L)
            d = R * sp * ease(v, 1.55)
            z = hh * 4 * v * (1 - v)
            F.ball(math.cos(a) * d, math.sin(a) * d * 0.766 + z * 0.643, -math.sin(a) * d * 0.5 - j * 0.02, r * (1 - u) ** 0.32 * (1 - (j / 46) ** 1.2 * 0.80), 0, i + 1)
    for i in range(14):  # the wall of the crown
        a = i / 14 * TAU + 0.1
        k = min(1, t / 0.62)
        if k >= 1:
            break
        d, z = R * 0.62 * ease(k, 1.7), 26 * math.sin(k * math.pi) * (0.8 + 0.4 * ((i * 7) % 5) / 5)
        for j in range(18):
            q = j / 17
            F.ball(math.cos(a) * d * (0.72 + 0.34 * q), math.sin(a) * d * (0.72 + 0.34 * q) * 0.766 + z * q * 0.643, -math.sin(a) * d * 0.5, 7.4 * (1 - k) ** 0.45 * (1 - 0.42 * q), 0, 40)
    if t < 0.42:  # the body bursting
        for i in range(8):
            a = i / 8 * TAU
            F.puff(math.cos(a) * 17 * ease(t * 2.6), math.sin(a) * 13 * ease(t * 2.6) + 9, 3, 12.5 * (1 - t * 0.7), 0, 60, random.Random(i), kids=8, bite=max(0, (t - 0.10) / 0.32) ** 0.9)
    if not F.mask.any():
        return np.zeros((F.H, F.W, 4), np.float32)
    return wet(F, 0.9)


def wet(F, outer):
    """Thick, shining goo in neutral grey."""
    img = finish(ramp(F.shade(0.3), GREY), F.mask, rgb('#262626'), F.k, F.lines(0.45) * 0.5, outer)
    n2 = np.stack([ndi.gaussian_filter(F.n[..., i], 0.35 * F.k) for i in range(3)], -1)
    sp = np.clip(n2 @ np.array([-0.30, 0.52, 0.80], np.float32), 0, 1) ** 24 * F.mask
    img[..., :3] = img[..., :3] * (1 - sp[..., None] * 0.85) + sp[..., None] * 0.85
    return img


def pool(i, f, n=8):
    """A puddle of something nasty that keeps bubbling (neutral grey, about 26 units in radius, looping)."""
    k = 2 * SS
    W, H = 66 * k, 54 * k
    rng = random.Random(i * 11 + 3)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = (xx / k - 33), (yy / k - 28) / 0.766
    f0 = np.zeros((H, W), np.float32)
    for j in range(11):
        a = j / 11 * TAU + rng.uniform(-0.2, 0.2)
        d = rng.uniform(12, 17) + 0.5 * math.sin(f / n * TAU + j * 2.1)
        f0 += np.exp(-(np.hypot(x - math.cos(a) * d, y - math.sin(a) * d) - rng.uniform(4.5, 7.5)) / 1.9)
    f0 += np.exp(-(np.hypot(x, y) - 14) / 1.9)
    m = f0 > 1.0
    d = ndi.distance_transform_edt(m) / k
    h = np.sqrt(np.clip(d / 4.2, 0, 1)) * 2.6 + (noise((H, W), 10 * k, i + 2) - 0.5) * 1.6
    ringm = np.zeros((H, W), np.float32)
    for j in range(7):  # bubbles swell, burst and leave a ring
        a, q, ph, r = j * 2.4 + i, 17.5 * math.sqrt((j + 0.4) / 7), rng.random(), rng.uniform(2.6, 5.0)
        u = (f / n + ph) % 1
        bx, by = math.cos(a) * q, math.sin(a) * q
        dd = np.hypot(x - bx, y - by)
        if u < 0.72:
            rr = r * (u / 0.72) ** 0.6
            h = np.maximum(h, np.where(dd < rr, 2.0 + np.sqrt(np.clip(rr * rr - dd * dd, 0, None)) * 1.25, 0))
        else:
            v = (u - 0.72) / 0.28
            ringm = np.maximum(ringm, np.clip(1 - np.abs(dd - r * (1 + v * 0.6)) / 0.7, 0, 1) * (1 - v))
    h = ndi.gaussian_filter(np.where(m, h, 0), 0.35 * k)
    gy, gx = np.gradient(h * k)
    nz = 1 / np.sqrt(1 + (gx * 1.3) ** 2 + (gy * 1.3) ** 2)
    N = np.stack([-gx * 1.3 * nz, gy * 1.3 * nz, nz], -1)
    v = 0.36 + 0.62 * np.clip(N @ LIGHT.astype(np.float32), 0, 1)
    spec = np.clip(N @ np.array([-0.36, 0.56, 0.745], np.float32), 0, 1) ** 46
    col = ramp(v + ringm * 0.35, GREY)
    col = col * (1 - spec[..., None] * 0.95) + spec[..., None] * 0.95
    img = finish(col, m, rgb('#2a2a2a'), k, np.zeros((H, W), np.float32), 0.7)
    img[..., 3] *= np.where(m, 0.82 + 0.18 * np.clip(spec + 0.3, 0, 1), 1)
    return img


# ---- ice ----
def crystal(i):
    """A cluster of ice crystals pushing out of the ground (about 34 units tall)."""
    k = 2 * SS
    W, H = 44, 50
    img = Image.new('RGBA', (W * k, H * k))
    d = ImageDraw.Draw(img)
    rng = random.Random(i * 5 + 2)
    n = (5, 4, 6, 3)[i]
    spikes = []
    for j in range(n):
        u = (j - (n - 1) / 2) / max(1, (n - 1) / 2)
        spikes.append((u, abs(u)))
    spikes.sort(key=lambda s: -s[1])  # the outer ones stand behind
    P = lambda x, y: ((W / 2 + x) * k, (H - 7 - y) * k)
    c = lambda h, a=235: tuple(int(v * 255) for v in rgb(h)) + (a,)
    shapes = []
    for u, au in spikes:
        L, w, lean = (33 - 15 * au) * rng.uniform(0.86, 1.1), rng.uniform(4.2, 5.8) * (1 - 0.2 * au), u * 0.62 + rng.uniform(-0.08, 0.08)
        x0 = u * 8.5
        dx, dy = math.sin(lean), math.cos(lean)
        nx, ny = dy, -dx
        q = lambda along, side, x0=x0, dx=dx, dy=dy, nx=nx, ny=ny: P(x0 + dx * along + nx * side, dy * along + ny * side)
        shapes.append((q, L * 0.74, L, w))
    for q, s, t, w in shapes:  # ink behind everything
        d.polygon([q(-3.4, -w * 0.72 - 0.9), q(s, -w - 1.0), q(t + 1.6, -w * 0.1), q(s, w + 1.0), q(-3.4, w * 0.72 + 0.9)], fill=c('#1d4a6e', 255))
        d.polygon([q(-3, -w * 0.72), q(s, -w), q(t, -w * 0.12), q(s * 0.98, -w * 0.18), q(-3, -w * 0.12)], fill=c('#e9fbff'))
        d.polygon([q(-3, -w * 0.12), q(s * 0.98, -w * 0.18), q(t, -w * 0.12), q(s, w * 0.42), q(-3, w * 0.34)], fill=c('#a5e4fb'))
        d.polygon([q(-3, w * 0.34), q(s, w * 0.42), q(t, -w * 0.12), q(s, w), q(-3, w * 0.72)], fill=c('#5db4e4'))
        d.line([q(s * 0.28, -w * 0.5), q(s * 0.86, -w * 0.62)], fill=(255, 255, 255, 255), width=int(0.8 * k))
    a = soften(np.asarray(img).astype(np.float32) / 255, 0.16 * k)
    yy = np.mgrid[0:H * k, 0:W * k][0].astype(np.float32)
    a[..., 3] *= np.clip((H - 4.4 - yy / k) / 3.0, 0, 1)  # grows out of frosted ground
    return a


def frost(i):
    """Frozen ground: a cracked sheet of ice with a jagged rim (radius 60)."""
    k = 2 * SS
    W, H = 132 * k, 104 * k
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    x, y = (xx / k - 66), (yy / k - 52) / 0.766
    r, a = np.hypot(x, y), np.arctan2(y, x)
    rng = np.random.default_rng(i + 7)
    n = 13 + 2 * i  # tongues of ice around it
    cut = np.sort((np.arange(n) + rng.uniform(-0.3, 0.3, n)) / n * TAU - math.pi)
    ang = cut[0] + (a - cut[0]) % TAU
    j = np.clip(np.searchsorted(cut, ang, 'right') - 1, 0, n - 1)
    v = (ang - cut[j]) / (np.append(cut[1:], cut[0] + TAU)[j] - cut[j])
    edge = 41 + rng.uniform(7, 18, n)[j] * (1 - np.abs(2 * v - 1)) ** 1.15
    # plates: the nearest and second nearest of some points, closer together in the middle
    m = 30
    pr, pa = 54 * np.sqrt((np.arange(m) + 0.5) / m) ** 1.25, np.arange(m) * 2.399 + rng.uniform(-0.4, 0.4, m)
    d = np.stack([np.hypot(x - math.cos(q) * w, y - math.sin(q) * w) for w, q in zip(pr, pa)])
    near = np.argmin(d, 0)
    d = np.partition(d, 1, 0)
    crack = np.clip(1.15 - (d[1] - d[0]) * 1.1, 0, 1) * np.clip((edge - r) / 5, 0, 1) * np.clip(noise((H, W), 11 * k, i + 40) * 2.2 - 0.35, 0, 1)
    rim = np.clip(1.5 - np.abs(edge - 1.3 - r) * 0.9, 0, 1)
    shade = 0.62 - 0.45 * (r / 60) + rng.uniform(-0.16, 0.16, m)[near] + 0.12 * (noise((H, W), 9 * k, i + 20) - 0.5)
    col = ramp(np.clip(shade, 0, 1), [(0, '#4fb6f0'), (0.45, '#93d9fa'), (1, '#e6f9ff')])
    line = np.maximum(crack * 0.75, rim)[..., None]
    col = col * (1 - line) + line
    inside = np.clip((edge - r) * k * 0.5, 0, 1)
    mist = 0.26 * np.clip((edge + 7 - r) / 7, 0, 1)
    return np.dstack([col, np.maximum(inside * np.maximum(0.72, np.maximum(crack * 0.85, rim * 0.95)), mist)]).astype(np.float32)


# ---- bits that fly ----
def bit(size, draw, k=2 * SS):
    img = Image.new('RGBA', (size * k, size * k))
    draw(ImageDraw.Draw(img), size * k / 2, k)
    return img


def outline(img, k, ink, w=0.75, soft=0.14):
    a = np.asarray(img).astype(np.float32) / 255
    m = a[..., 3] > 0.5
    d = ndi.distance_transform_edt(~m)
    o = np.clip(w * k + 0.5 - d, 0, 1) * (~m)
    c = np.where(m[..., None], a[..., :3], rgb(ink))
    return soften(np.dstack([c, np.maximum(a[..., 3] * m, o)]).astype(np.float32), soft * k)


def shard(v, f, n=6):
    """A splinter of glass or crystal, turning over (neutral grey)."""
    k = 2 * SS
    th = f / n * TAU
    flat = 0.35 + 0.65 * abs(math.cos(th))
    base = [[(-5, 2.2), (0.6, -2.8), (5.4, -0.8), (0.4, 2.6)], [(-3.6, -2.6), (3.8, -2.2), (0.6, 4.6)], [(-4.4, 0.2), (-0.4, -3.4), (4, -1.2), (2.4, 3), (-1.8, 2.8)]][v]
    rot = f / n * TAU * 0.5 + v

    def draw(d, c, k):
        pts = [(x, y * flat) for x, y in base]
        q = [(c + (x * math.cos(rot) - y * math.sin(rot)) * k, c + (x * math.sin(rot) + y * math.cos(rot)) * k) for x, y in pts]
        m = (sum(p[0] for p in q) / len(q), sum(p[1] for p in q) / len(q))
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            g = 0.62 + 0.38 * math.cos(math.atan2(b[1] - a[1], b[0] - a[0]) - 0.8 + th)
            g = int(255 * min(1, max(0.42, g)))
            d.polygon([a, b, m], fill=(g, g, g, 255))
    return outline(bit(16, draw), k, '#3a3a3a', 0.6)


def leaf(v, f, n=6):
    """A leaf turning over as it falls (neutral grey)."""
    k = 2 * SS
    flat = math.cos(f / n * TAU)
    side = 1 if flat >= 0 else 0.72
    flat = max(0.22, abs(flat))

    def draw(d, c, k):
        L, w = (5.4, 2.6) if v == 0 else (4.4, 3.3)
        pts = []
        for i in range(25):
            u = i / 24
            pts.append((-L + 2 * L * u, w * math.sin(math.pi * u ** 0.85)))
        for i in range(25):
            u = 1 - i / 24
            pts.append((-L + 2 * L * u, -w * math.sin(math.pi * u ** 0.85)))
        q = [(c + x * k, c + y * flat * k) for x, y in pts]
        g = int(205 * side)
        d.polygon(q, fill=(g, g, g, 255))
        g2 = int(150 * side)
        d.polygon([(X, Y) for X, Y in q[25:]] + [(c + L * k, c), (c - L * k, c)], fill=(g2, g2, g2, 255))
        d.line([(c - (L + 1.6) * k, c), (c + L * 0.8 * k, c)], fill=(90, 90, 90, 255), width=int(0.55 * k))
    return outline(bit(18, draw), k, '#333333', 0.5)


def bone(v, f, n=8):
    """A cartoon bone (0), a rib (1) or a broken end (2), tumbling."""
    k = 2 * SS
    a = f / n * TAU
    ca, sa = math.cos(a), math.sin(a) * 0.86

    def draw(d, c, k):
        def ball(x, y, r, col):
            X, Y = c + (x * ca - y * sa) * k, c + (x * sa + y * ca) * k
            d.ellipse([X - r * k, Y - r * k, X + r * k, Y + r * k], fill=col)

        def stick(L0, L1, w, col, off=0.0, bend=0.0):
            for i in range(26):
                u = i / 25
                x = L0 + (L1 - L0) * u
                ball(x, off + bend * (1 - (2 * u - 1) ** 2), w, col)
        lo, mid, hi = (178, 160, 128, 255), (236, 224, 196, 255), (255, 252, 238, 255)
        for col, o in ((lo, 0.45), (mid, 0.0)):
            if v == 0:
                stick(-4.6, 4.6, 1.5, col, o)
                for e in (-1, 1):
                    ball(e * 5.2, -1.6 + o, 2.1, col)
                    ball(e * 5.2, 1.6 + o, 2.1, col)
            elif v == 1:
                stick(-5.4, 5.4, 1.35, col, o - 1.6, 3.6)
                ball(-5.6, -1.4 + o, 1.9, col)
            else:
                stick(-1.6, 3.2, 1.6, col, o)
                ball(3.8, -1.6 + o, 2.2, col)
                ball(3.8, 1.6 + o, 2.2, col)
                ball(-2.2, 0.5 + o, 1.0, col)
        stick(-3.4 if v != 2 else -0.8, 2.6, 0.42, hi, -0.6 if v != 1 else 1.0)
    return outline(bit(24, draw), k, '#2a2026', 0.8)


def soul(f, n=8):
    """A wisp drifting up: a round head with hollow eyes and a waving tail (neutral grey)."""
    k = 2 * SS
    F = Field(30, 44, 15, 14, k)
    w = f / n * TAU
    for j in range(24):  # the tail, up is forward
        u = j / 23
        F.ball(math.sin(w + u * 5.2) * 4.6 * u, 6 - u * 17, -u * 3, 6.4 * (1 - u) ** 0.8 + 0.5, 0, 1)
    F.ball(0, 8, 2, 7.6, 0, 1)
    sh = F.shade(0.5, 20)
    img = finish(ramp(sh + 0.1, [(0.3, '#9a9a9a'), (0.7, '#dcdcdc'), (1.1, '#ffffff')]), F.mask, rgb('#5a5a5a'), k, np.zeros(F.mask.shape, np.float32), 0.7)
    yy, xx = np.mgrid[0:F.H, 0:F.W].astype(np.float32)
    x, y = (xx - F.ax) / k, (F.ay - yy) / k
    for ex in (-2.7, 2.7):
        e = np.clip((1 - np.hypot((x - ex) / 1.5, (y - 8.6) / 2.3)) * 6, 0, 1)[..., None]
        img[..., :3] = img[..., :3] * (1 - e) + rgb('#2a2a2a') * e
    mo = np.clip((1 - np.hypot(x / 1.6, (y - 3.8) / 1.5)) * 5, 0, 1)[..., None]
    img[..., :3] = img[..., :3] * (1 - mo) + rgb('#2a2a2a') * mo
    img[..., 3] *= np.clip(0.25 + (y + 12) / 14, 0.15, 0.95)
    return img


# ---- sheets ----
def sheets():
    s = {}
    s['fx_boom'] = [('boom/0/%d' % f, lambda f=f: boom(f), (95, 130)) for f in range(16)]
    c = []
    for name, stops, ink, rise in (('dust', DUST, '#5a4430', 7), ('smoke', SMOKE, '#1b1822', 14), ('snow', SNOW, '#2f6f96', 6)):
        for v in (0, 1):
            c += [('%s/%d/%d' % (name, v, f), lambda f=f, v=v, st=stops, ink=ink, rise=rise: cloud(f, st, v * 5 + 3, ink=ink, rise=rise), (28, 36)) for f in range(9)]
    c += [('flame/%d/%d' % (v, f), lambda f=f, v=v: flame(f, v + 2), (28, 34)) for v in (0, 1) for f in range(9)]
    c += [('fire/0/%d' % f, lambda f=f: fire_loop(f), (22, 41)) for f in range(8)]
    c += [('fireball/0/%d' % f, lambda f=f: fireball(f), (28, 28)) for f in range(8)]
    c += [('acid/0/%d' % f, lambda f=f: acid(f), (13, 13)) for f in range(6)]
    for kind in ('small', 'wide', 'long'):
        c += [('muzzle_%s/0/%d' % (kind, f), lambda f=f, kind=kind: muzzle(kind, f), (12, 24)) for f in range(3)]
    c += [('impact/0/%d' % f, lambda f=f: impact(f), (22, 22)) for f in range(5)]
    s['fx_small'] = c
    s['fx_goo'] = [('burst/%d/%d' % (v, f), lambda f=f, v=v: goo_burst(f, seed=v + 2), (34, 34)) for v in (0, 1) for f in range(7)] + [('splat/%d/0' % i, lambda i=i: splat(i), (36, 29)) for i in range(8)]
    s['fx_ground'] = [('scorch/%d/0' % i, lambda i=i: scorch(i), (48, 38)) for i in range(3)] + [('crack/%d/0' % i, lambda i=i: crack(i), (64, 50)) for i in range(2)]
    s['fx_hurt'] = [('hurt/%d/%d' % (st, v), lambda st=st, v=v: hurt(st, v), (46, 46)) for st in (0, 1) for v in (0, 1)]
    s['fx_smoke'] = [('smoke/%d/%d' % (v, f), lambda f=f, v=v: big_smoke(f, v * 4 + 6), (48, 68)) for v in (0, 1) for f in range(12)]
    s['fx_splash'] = [('splash/0/%d' % f, lambda f=f: big_splash(f), (68, 82)) for f in range(12)] + [('pool/%d/%d' % (v, f), lambda f=f, v=v: pool(v, f), (33, 28)) for v in (0, 1) for f in range(8)]
    s['fx_ice'] = [('crystal/%d/0' % i, lambda i=i: crystal(i), (22, 43)) for i in range(4)] + [('frost/%d/0' % i, lambda i=i: frost(i), (66, 52)) for i in range(2)]
    s['fx_bits'] = [('shard/%d/%d' % (v, f), lambda f=f, v=v: shard(v, f), (8, 8)) for v in range(3) for f in range(6)] + [('leaf/%d/%d' % (v, f), lambda f=f, v=v: leaf(v, f), (9, 9)) for v in (0, 1) for f in range(6)]
    s['fx_bits'] += [('bone/%d/%d' % (v, f), lambda f=f, v=v: bone(v, f), (12, 12)) for v in range(3) for f in range(8)] + [('soul/0/%d' % f, lambda f=f: soul(f), (15, 30)) for f in range(8)]
    return s


def resize(img, f):
    p = np.dstack([img[..., :3] * img[..., 3:], img[..., 3:]])
    w, h = max(1, round(img.shape[1] * f)), max(1, round(img.shape[0] * f))
    c = [np.asarray(Image.fromarray(p[..., i].astype(np.float32), 'F').resize((w, h), Image.LANCZOS if f < 0.7 else Image.BICUBIC)) for i in range(4)]
    a = np.clip(c[3], 0, 1)
    rgbv = np.stack(c[:3], -1) / np.maximum(a, 1e-4)[..., None]
    return (np.clip(np.dstack([rgbv, a]), 0, 1) * 255 + 0.5).astype(np.uint8)


def make(job):
    key, fn, (ax, ay) = job  # the anchor, in units from the cell's top left corner
    img = fn()
    H = img.shape[0] / (2 * SS)
    out = {}
    for tag, ppu in (('h', 2.0), ('l', 1.25)):
        a = resize(img, ppu / (2 * SS))
        yy, xx = np.nonzero(a[..., 3] > 4)
        x0, x1, y0, y1 = (xx.min(), xx.max() + 1, yy.min(), yy.max() + 1) if len(xx) else (0, 1, 0, 1)
        out['%s|%s' % (tag, key)] = a[y0:y1, x0:x1]
        out['%s|%s|a' % (tag, key)] = np.array([ax * ppu - x0, ay * ppu - y0], np.float32)
    return out


def main():
    out = sys.argv[1]
    S = sheets()
    from multiprocessing import get_context
    for name in sys.argv[2:] or list(S):
        t0 = time.time()
        global JOBS
        JOBS = S[name]
        with get_context('fork').Pool(2) as p:
            parts = p.map(run_one, range(len(JOBS)))
        d = {'index': np.array([j[0] for j in JOBS]), 'hi': 2.0, 'lo': 1.25}
        for q in parts:
            d.update(q)
        np.savez(os.path.join(out, name + '.npz'), **d)
        print(name, len(JOBS), '%.0fs' % (time.time() - t0), flush=True)


def run_one(i):
    return make(JOBS[i])


if __name__ == '__main__':
    main()
