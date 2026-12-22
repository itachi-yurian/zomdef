"""
Seamless ground textures (grass, dirt), painted with wrap-around strokes, and the stone plaza around the core.
terrain_art.py <out dir> grass dirt   ->  grass.png, dirt.png  (512 units at 2 px per unit)
terrain_art.py <raw dir> plaza        ->  w_plaza.npz, a sheet with one frame (see pack.py)
"""
import math
import os
import random
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

N = 512  # units
SS = 4  # painted at 4 px per unit, stored at 2


def noise(wl, seed, size=N * 2, octaves=2):
    """Periodic smooth noise in 0..1 with features of about `wl` units."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size), np.float32)
    amp = 1.0
    for o in range(octaves):
        n = max(2, int(round(N / (wl / 2 ** o))))
        g = rng.random((n, n)).astype(np.float32)
        out += amp * ndi.zoom(np.pad(g, 4, mode='wrap'), size / n, order=3, grid_mode=True, mode='grid-wrap')[round(4 * size / n):, round(4 * size / n):][:size, :size]
        amp *= 0.5
    out -= out.min()
    return out / out.max()


def hexc(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)


def ramp(t, cols):
    c = np.stack([hexc(x) for x in cols])
    x = np.clip(t, 0, 1) * (len(cols) - 1)
    i = np.minimum(x.astype(int), len(cols) - 2)
    f = (x - i)[..., None]
    return c[i] * (1 - f) + c[i + 1] * f


def wrap(draw_fn, x, y, r):
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            if -r < x + ox < N + r and -r < y + oy < N + r:
                draw_fn((x + ox) * SS, (y + oy) * SS)


def grass():
    f = 0.55 * noise(150, 1) + 0.3 * noise(46, 2) + 0.15 * noise(16, 3)
    f = (f - f.min()) / (f.max() - f.min())
    base = ramp(f, ['#57a53f', '#63b347', '#6cbd4c', '#7ac656'])
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).resize((N * SS, N * SS), Image.BICUBIC)
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(5)
    clumps = []
    for i in range(3300):
        clumps.append((rng.uniform(0, N), rng.uniform(0, N), rng.random()))
    clumps.sort(key=lambda c: c[1])
    for x, y, q in clumps:
        c = base[int(y * 2) % (N * 2), int(x * 2) % (N * 2)]
        big = q > 0.86
        n = rng.randint(4, 6) if big else rng.randint(2, 4)
        L = rng.uniform(7.0, 10) if big else rng.uniform(3.6, 6.6)
        for k in range(n):
            a = -math.pi / 2 + (k - (n - 1) / 2) * rng.uniform(0.32, 0.5) + rng.uniform(-0.15, 0.15)
            ll = L * rng.uniform(0.75, 1.1) * (1 - 0.18 * abs(k - (n - 1) / 2))
            w = 0.62 + ll * 0.05
            tone = rng.choice([0.86, 0.92, 1.07, 1.13, 1.18]) if not big else rng.choice([0.84, 1.1, 1.18, 1.24])
            col = tuple(int(v) for v in np.clip(c * tone + (6 if tone > 1 else 0), 0, 255)) + (190 if big else 135,)
            bx = x + (k - (n - 1) / 2) * 0.8
            bend = math.cos(a) * ll * 0.28

            def blade(X, Y, a=a, ll=ll, w=w, col=col, bend=bend):
                px, py = -math.sin(a) * w * SS, math.cos(a) * w * SS
                mx, my = X + math.cos(a) * ll * 0.55 * SS, Y + math.sin(a) * ll * 0.55 * SS
                tx, ty = X + (math.cos(a) * ll + bend) * SS, Y + math.sin(a) * ll * 0.96 * SS
                d.polygon([(X - px, Y - py), (mx - px * 0.8, my - py * 0.8), (tx, ty), (mx + px * 0.8, my + py * 0.8), (X + px, Y + py)], fill=col)
            wrap(blade, bx, y, 14)
    return img.resize((N * 2, N * 2), Image.LANCZOS)


def dirt():
    f = 0.5 * noise(130, 11) + 0.3 * noise(40, 12) + 0.2 * noise(12, 13)
    f = (f - f.min()) / (f.max() - f.min())
    base = ramp(f, ['#b98d5b', '#c79a66', '#d0a570', '#d9b17d'])
    grain = noise(3.2, 14, octaves=2) - 0.5
    base = base * (1 + grain[..., None] * 0.10)
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8)).resize((N * SS, N * SS), Image.BICUBIC)
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(9)
    for i in range(900):  # crumbs
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.5, 1.5)
        dk = rng.random() < 0.55
        col = (134, 96, 56, 90) if dk else (236, 204, 154, 110)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.7 * SS], fill=col), x, y, 4)
    for i in range(150):  # half-buried pebbles
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(1.6, 3.6)
        g = rng.choice([(176, 158, 134), (190, 170, 142), (160, 146, 128), (199, 176, 140)])
        e = rng.uniform(0.62, 0.82)

        def peb(X, Y, r=r, g=g, e=e):
            d.ellipse([X - (r + 0.5) * SS, Y - (r * e - 0.1) * SS, X + (r + 0.7) * SS, Y + (r * e + 0.9) * SS], fill=(116, 82, 50, 110))
            d.ellipse([X - r * SS, Y - r * e * SS, X + r * SS, Y + r * e * SS], fill=tuple(int(v * 0.86) for v in g) + (255,))
            d.ellipse([X - r * 0.92 * SS, Y - r * e * 0.98 * SS, X + r * 0.72 * SS, Y + r * e * 0.5 * SS], fill=g + (255,))
            d.ellipse([X - r * 0.6 * SS, Y - r * e * 0.74 * SS, X + r * 0.05 * SS, Y - r * e * 0.12 * SS], fill=tuple(min(255, int(v * 1.16)) for v in g) + (255,))
        wrap(peb, x, y, 6)
    for i in range(46):  # hairline cracks
        x, y, a = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, math.pi)
        pts = [(0, 0)]
        for k in range(rng.randint(3, 5)):
            a += rng.uniform(-0.8, 0.8)
            L = rng.uniform(3, 6)
            pts.append((pts[-1][0] + math.cos(a) * L, pts[-1][1] + math.sin(a) * L * 0.75))
        wrap(lambda X, Y: (d.line([(X + p[0] * SS, Y + (p[1] + 0.5) * SS) for p in pts], fill=(240, 212, 166, 100), width=int(0.8 * SS)), d.line([(X + p[0] * SS, Y + p[1] * SS) for p in pts], fill=(128, 90, 52, 130), width=int(0.8 * SS))), x, y, 30)
    return img.resize((N * 2, N * 2), Image.LANCZOS)


def plaza():
    """Rings of old paving stones around the core; the outer ones are breaking up and overgrown."""
    P, SZ = 4, 252  # px per unit, units across
    S = SZ * P
    rng = np.random.default_rng(12)
    yy, xx = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / P - SZ / 2
    big = lambda wl, seed: ndi.zoom(noise(wl, seed), S / (N * 2), order=1)[:S, :S]
    wx, wy = (big(24, 51) - 0.5) * 4.5, (big(24, 52) - 0.5) * 4.5
    X, Y = xx + wx, yy + wy
    r, ang = np.hypot(X, Y), np.arctan2(Y, X)
    sd = np.full((S, S), 99.0, np.float32)  # distance to the nearest stone (negative inside)
    tone, warm = np.zeros((S, S), np.float32), np.zeros((S, S), np.float32)
    tilt = np.zeros((2, S, S), np.float32)
    rings = [0, 9, 23, 38, 53, 68, 84, 100, 117]
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        rc, hv = (r0 + r1) / 2, (r1 - r0) / 2 - 0.75
        n = 1 if k == 0 else max(5, int(round(2 * math.pi * rc / (18 if k != 4 else 13))))
        off = rng.uniform(0, 6.28)
        cuts = np.sort((np.arange(n) + rng.uniform(-0.13, 0.13, n)) / n * 2 * math.pi)
        for i in range(n):
            a0, a1 = cuts[i], cuts[(i + 1) % n] + (2 * math.pi if i == n - 1 else 0)
            if k == 7 and rng.random() < 0.5 or k == 6 and rng.random() < 0.1:
                continue
            ac, hu = off + (a0 + a1) / 2, (a1 - a0) / 2 * rc - 0.75
            loose = k >= 6
            jr, ja = (rng.uniform(-2, 2.4), rng.uniform(-1.6, 1.6)) if loose else (0, 0)
            da = np.abs((ang - ac + math.pi) % (2 * math.pi) - math.pi)
            sel = (np.abs(r - rc - jr) < hv + 7) & (da * rc < hu + 9) if n > 1 else r < r1 + 6
            u = ((ang[sel] - ac + math.pi) % (2 * math.pi) - math.pi) * r[sel] - ja
            v = r[sel] - rc - jr
            q = (rng.uniform(0.9, 1.0), rng.uniform(0.92, 1.0))
            if n == 1:
                d = r[sel] - (r1 - 0.75)
            else:
                ro = 2.6
                qx, qy = np.abs(u) - hu * q[0] * np.clip(r[sel] / rc, 0.6, 1.4) + ro, np.abs(v) - hv * q[1] + ro
                d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - ro
            cur = sd[sel]
            win = d < cur
            cur[win] = d[win]
            sd[sel] = cur
            for arr, val in ((tone, rng.random()), (warm, 1.0 if k == 4 else 0.0), (tilt[0], rng.uniform(-1, 1)), (tilt[1], rng.uniform(-1, 1))):
                w = arr[sel]
                w[win] = val
                arr[sel] = w
    edge = -sd
    grey = ramp(tone, ['#8f949f', '#a0a4ad', '#adafb5', '#bab8b8'])
    sand = ramp(tone, ['#c3ab7d', '#cdb78b', '#d6c298', '#dccba6'])
    base = grey * (1 - warm[..., None]) + sand * warm[..., None]
    base *= (0.9 + 0.2 * big(26, 53) + 0.09 * (big(3.4, 54) - 0.5))[..., None]
    h = np.clip(edge / 2.6, 0, 1) ** 0.55 * 2.2 + (tilt[0] * xx + tilt[1] * yy) * 0.012 + big(9, 55) * 0.5
    gy, gx = np.gradient(ndi.gaussian_filter(h, 1.6))
    lit = np.clip((-gx * 0.75 - gy) * 1.5, -0.34, 0.3)
    col = base * (1 + lit[..., None])
    pit = np.clip((big(5, 56) - 0.8) / 0.06, 0, 1) * (edge > 2)  # chips
    col *= (1 - 0.16 * pit)[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img, 'RGBA')
    pr = random.Random(3)
    for i in range(34):  # cracked stones
        a, rr = pr.uniform(0, 6.28), pr.uniform(40, 108)
        x, y, t = rr * math.cos(a), rr * math.sin(a), pr.uniform(0, 6.28)
        pts = [(x, y)]
        for k in range(pr.randint(3, 5)):
            t += pr.uniform(-0.8, 0.8)
            pts.append((pts[-1][0] + math.cos(t) * 3.4, pts[-1][1] + math.sin(t) * 3.4))
        for o, c, w in ((0.55, (236, 236, 232, 120), 0.7), (0, (66, 64, 74, 190), 0.75)):
            d.line([((p + SZ / 2 + o * 0.5) * P, (q + SZ / 2 + o) * P) for p, q in pts], fill=c, width=max(1, int(w * P)), joint='curve')
    col = np.asarray(img, np.float32)
    inside = np.clip(edge / 0.35 + 0.5, 0, 1)[..., None]
    moss = ramp(big(46, 57) * 1.3 - 0.15, ['#5f5143', '#6d5c45', '#64863f', '#5fa03f'])
    joint = moss * (0.72 + 0.3 * big(4, 58))[..., None]
    rim = np.clip((edge + 0.2) / 1.0, 0, 1)[..., None]  # a darker line where a stone meets its joint
    col = joint * (1 - inside) + col * (0.62 + 0.38 * rim) * inside
    shadow = ndi.shift(np.clip(edge / 0.5 + 0.5, 0, 1), (1.8 * P, 1.1 * P), order=1)  # stones stand a little proud of the soil
    alpha = np.maximum(inside[..., 0], np.clip((3.2 - sd) / 1.7, 0, 1) * 0.96)
    soft = np.maximum(ndi.gaussian_filter(shadow, 1.2 * P) * 0.5, 0) * (1 - alpha)
    a = alpha + soft
    rgb = np.where(a[..., None] > 0, (col * alpha[..., None] + np.array([52, 36, 24], np.float32) * soft[..., None]) / np.maximum(a[..., None], 1e-4), 0)
    full = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA')
    out = {}
    for tag, ppu in (('h', 2.0), ('l', 1.25)):
        w = round(SZ * ppu)
        out[tag + '|plaza'] = np.asarray(full.convert('RGBa').resize((w, w), Image.LANCZOS).convert('RGBA'))
        out[tag + '|plaza|a'] = np.array([w / 2, w / 2], np.float32)
    return out


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    which = sys.argv[2:] or ['grass', 'dirt']
    for w in which:
        if w == 'plaza':
            np.savez_compressed(os.path.join(out, 'w_plaza.npz'), index=np.array(['plaza']), hi=2.0, lo=1.25, **plaza())
        else:
            globals()[w]().save(os.path.join(out, w + '.png'))
        print(w)
