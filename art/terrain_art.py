"""
Seamless ground textures (grass, dirt ...), painted with wrap-around strokes, and the stone plaza around the core.
terrain_art.py <out dir> grass dirt snow ice sand clay slabs asphalt moss mud bog ash basalt lava  ->  grass.png ...  (512 units at 2 px per unit)
terrain_art.py <raw dir> plaza plaza_snow plaza_desert plaza_city plaza_swamp plaza_volcano pad  ->  w_plaza.npz ..., sheets with one frame (see pack.py)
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


def lit(h, k=1.0, top=0.3, low=-0.34):
    """Light from the top left on a periodic height field: a factor for the colours."""
    gx, gy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    return (1 + np.clip((-gx * 0.75 - gy) * k, low, top))[..., None]


def picture(a):
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def grown(img):
    return img.resize((N * SS, N * SS), Image.BICUBIC)


def shrunk(img):
    return img.resize((N * 2, N * 2), Image.LANCZOS)


def crack_lines(d, rng, n, dark, bright, w=0.8, steps=(3, 6), size=(3, 7), fork=0.35):
    for _ in range(n):
        x, y, a = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * math.pi)
        lines = []

        def grow(p, a, k, w):
            pts = [p]
            for _ in range(k):
                a += rng.uniform(-0.75, 0.75)
                L = rng.uniform(*size)
                pts.append((pts[-1][0] + math.cos(a) * L, pts[-1][1] + math.sin(a) * L * 0.78))
                if k > 2 and rng.random() < fork:
                    grow(pts[-1], a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.2), k // 2, w * 0.7)
            lines.append((pts, w))
        grow((0, 0), a, rng.randint(*steps), w)
        for off, col in ((0.6, bright), (0, dark)):
            wrap(lambda X, Y: [d.line([(X + p * SS, Y + (q + off) * SS) for p, q in pts], fill=col, width=max(1, int(ww * SS)), joint='curve') for pts, ww in lines], x, y, 60)


def pebbles(d, rng, n, greys, shade, r0=1.4, r1=3.2):
    for _ in range(n):
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(r0, r1)
        g, e = rng.choice(greys), rng.uniform(0.62, 0.82)

        def peb(X, Y):
            d.ellipse([X - (r + 0.5) * SS, Y - (r * e - 0.1) * SS, X + (r + 0.7) * SS, Y + (r * e + 0.9) * SS], fill=shade)
            d.ellipse([X - r * SS, Y - r * e * SS, X + r * SS, Y + r * e * SS], fill=tuple(int(v * 0.86) for v in g) + (255,))
            d.ellipse([X - r * 0.92 * SS, Y - r * e * 0.98 * SS, X + r * 0.72 * SS, Y + r * e * 0.5 * SS], fill=g + (255,))
        wrap(peb, x, y, 6)


def waves(wl, seed, bend, tilt=3):
    """Wind ripples about `wl` units apart, 0..1."""
    y, x = np.mgrid[0:N * 2, 0:N * 2].astype(np.float32) / (N * 2)
    ph = 2 * math.pi * (x * tilt + y * round(N / wl)) + (noise(110, seed) - 0.5) * bend + (noise(38, seed + 1) - 0.5) * bend * 0.45
    return (np.sin(ph) + 0.28 * np.sin(2 * ph + 0.9)) * 0.39 + 0.5


def snow():
    """Fresh snow with soft drifts, ripples and a few glints."""
    h = noise(86, 21) * 20 + noise(30, 22) * 5.5 + waves(17, 23, 26) * np.clip(noise(120, 25) * 2.4 - 1.1, 0, 1) * 1.5
    f = 0.6 * noise(150, 26) + 0.4 * noise(44, 27)
    base = ramp((f - f.min()) / (f.max() - f.min()), ['#c9daef', '#d5e3f4', '#dfebf8', '#e9f2fb'])
    base = base * lit(h, 0.62, 0.09, -0.16) * (1 + (noise(2.4, 28) - 0.5)[..., None] * 0.028)
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(6)
    for _ in range(420):  # little dents
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.8, 2.4)
        wrap(lambda X, Y: (d.ellipse([X - r * SS, Y - r * 0.6 * SS, X + r * SS, Y + r * 0.6 * SS], fill=(158, 186, 222, 74)), d.ellipse([X - r * 0.8 * SS, Y - r * 0.1 * SS, X + r * 0.9 * SS, Y + r * 0.72 * SS], fill=(250, 253, 255, 110))), x, y, 4)
    for _ in range(300):  # glints
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.5, 1.15)
        wrap(lambda X, Y: d.polygon([(X, Y - r * SS), (X + r * 0.3 * SS, Y - r * 0.3 * SS), (X + r * SS, Y), (X + r * 0.3 * SS, Y + r * 0.3 * SS), (X, Y + r * SS), (X - r * 0.3 * SS, Y + r * 0.3 * SS), (X - r * SS, Y), (X - r * 0.3 * SS, Y - r * 0.3 * SS)], fill=(255, 255, 255, 235)), x, y, 3)
    return shrunk(img)


def ice():
    """Trodden snow and bare ice on the paths."""
    f = 0.55 * noise(120, 31) + 0.3 * noise(36, 32) + 0.15 * noise(12, 33)
    f = (f - f.min()) / (f.max() - f.min())
    h = noise(20, 34) * 5 + noise(8, 35) * 2.4
    base = ramp(f, ['#8fabcb', '#9db7d3', '#aec5dc', '#bfd2e5'])
    clear = np.clip((noise(64, 36) - 0.6) / 0.07, 0, 1)[..., None]  # frozen puddles
    rim = np.clip(1 - np.abs(noise(64, 36) - 0.6) / 0.016, 0, 1)[..., None]
    base = base * lit(h, 0.9, 0.12, -0.17) * (1 - clear) + ramp(noise(50, 37), ['#7fb2de', '#93c3ea', '#a9d3f2']) * clear
    base = base * (1 - rim * 0.55) + np.array([232, 243, 253]) * rim * 0.55
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(8)
    crack_lines(d, rng, 34, (236, 246, 255, 170), (104, 138, 180, 90), 0.7, (3, 6), (4, 8))
    pebbles(d, rng, 90, [(122, 138, 162), (138, 152, 174), (108, 124, 150)], (86, 110, 146, 110))
    for _ in range(330):  # crumbs of snow
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.7, 2.2)
        wrap(lambda X, Y: (d.ellipse([X - r * SS, Y - r * 0.5 * SS, X + r * SS, Y + r * 0.86 * SS], fill=(108, 140, 182, 80)), d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.6 * SS], fill=(228, 239, 251, 225))), x, y, 4)
    return shrunk(img)


def sand():
    """Dunes with wind ripples."""
    f = 0.62 * noise(160, 41) + 0.38 * noise(48, 42)
    f = (f - f.min()) / (f.max() - f.min())
    amp = np.clip(noise(120, 43) * 2.3 - 0.55, 0.12, 1)
    h = waves(12.8, 44, 30) * amp * 2.1 + noise(90, 46) * 14
    base = ramp(f, ['#dcb272', '#e3bd80', '#eac88e', '#f0d39d'])
    base = base * lit(h, 0.68, 0.12, -0.17) * (1 + (noise(2.2, 47) - 0.5)[..., None] * 0.07)
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(12)
    for _ in range(1300):  # grains
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.35, 0.95)
        c = (164, 116, 62, 100) if rng.random() < 0.5 else (255, 240, 204, 130)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.7 * SS], fill=c), x, y, 3)
    pebbles(d, rng, 60, [(203, 148, 98), (190, 134, 88), (214, 166, 116)], (150, 102, 56, 110), 1.2, 2.6)
    return shrunk(img)


def cells(wl, seed, jitter=0.42):
    """Periodic Voronoi cells about `wl` units across: distance to the nearest border (units) and the number of the cell."""
    n = int(round(N / wl))
    rng = np.random.default_rng(seed)
    pts = (np.stack(np.meshgrid(np.arange(n), np.arange(n)), -1).reshape(-1, 2) + 0.5 + rng.uniform(-jitter, jitter, (n * n, 2))) * N / n
    from scipy.spatial import cKDTree
    tree = cKDTree(np.concatenate([pts + np.array([ox, oy]) * N for ox in (-1, 0, 1) for oy in (-1, 0, 1)]))
    y, x = np.mgrid[0:N * 2, 0:N * 2].astype(np.float32) / 2
    q = np.stack([x + (noise(16, seed + 1) - 0.5) * wl * 0.3, y + (noise(16, seed + 2) - 0.5) * wl * 0.3], -1).reshape(-1, 2)
    dist, idx = tree.query(q, k=2, workers=2)
    a, b = tree.data[idx[:, 0]], tree.data[idx[:, 1]]
    edge = ((dist[:, 1] ** 2 - dist[:, 0] ** 2) / 2 / np.maximum(np.linalg.norm(b - a, axis=1), 1e-3)).reshape(N * 2, N * 2)
    return edge.astype(np.float32), (idx[:, 0] % len(pts)).reshape(N * 2, N * 2)


def clay():
    """Dried mud, cracked into plates, half under sand."""
    e, i = cells(24, 51)
    rng = np.random.default_rng(3)
    tone, tx, ty = rng.random(i.max() + 1)[i], rng.uniform(-1, 1, i.max() + 1)[i], rng.uniform(-1, 1, i.max() + 1)[i]
    f = 0.5 * noise(120, 52) + 0.25 * noise(30, 53) + 0.25 * tone
    base = ramp(f, ['#b87f4c', '#c58d58', '#d09b66', '#daaa75'])
    y, x = np.mgrid[0:N * 2, 0:N * 2].astype(np.float32) / 2
    up = np.clip(e / 3.2, 0, 1) ** 0.6
    base = base * lit(up * 2.6 + noise(9, 54) * 1.0, 0.66, 0.16, -0.26) * (1 + (noise(2.6, 55) - 0.5)[..., None] * 0.08)
    wide = 0.55 + 0.75 * noise(60, 56)
    gap = np.clip((wide - e) / 0.5 + 0.5, 0, 1)[..., None]
    base = base * (1 - gap) + np.array([118, 72, 40]) * gap
    over = np.clip((noise(76, 57) - 0.6) / 0.16, 0, 1)[..., None]  # blown over
    base = base * (1 - over) + ramp(noise(40, 58), ['#dcb272', '#e6c286', '#eecf98']) * lit(waves(12.8, 59, 22) * 1.2, 0.6, 0.1, -0.12) * over
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(4)
    pebbles(d, rng, 110, [(196, 138, 90), (180, 122, 78), (210, 158, 108)], (112, 70, 38, 120), 1.2, 3.0)
    return shrunk(img)


def slabs():
    """Pavement: slabs with cracks, moss in the joints, a few missing."""
    y, x = (np.mgrid[0:N * 2, 0:N * 2].astype(np.float32) + 0.5) / 2
    q = 16
    X, Y = x + (noise(20, 61) - 0.5) * 1.1, y + (noise(20, 62) - 0.5) * 1.1
    rng = np.random.default_rng(7)
    n = N // q
    big = np.zeros((n, n), bool)  # corners of slabs that are twice as large
    used = np.zeros((n, n), bool)
    for j in range(0, n, 2):
        for i in range(0, n, 2):
            if rng.random() < 0.6:
                big[j, i] = True
                used[j:j + 2, i:i + 2] = True
    ci, cj = np.floor(X / q).astype(int) % n, np.floor(Y / q).astype(int) % n
    two = used[cj, ci]
    size = np.where(two, 2 * q, q)
    lx, ly = np.mod(X, size), np.mod(Y, size)
    cid = np.where(two, (cj // 2 * 2) * n + ci // 2 * 2, cj * n + ci)
    e = np.minimum(np.minimum(lx, size - lx), np.minimum(ly, size - ly)) - 0.5
    val = rng.random((5, n * n))
    tone, warm, tx, ty = val[0][cid], val[1][cid], val[2][cid] * 2 - 1, val[3][cid] * 2 - 1
    gone = (val[4][cid] < 0.035) & ~two
    base = ramp(tone * 0.75 + 0.25 * noise(90, 63), ['#8b9099', '#979ba3', '#a2a5ab', '#adafb3'])
    base = base * (1 - (warm > 0.86)[..., None] * 0.12) + np.array([176, 152, 128]) * (warm > 0.86)[..., None] * 0.12
    h = np.clip(e / 1.8, 0, 1) ** 0.6 * 1.7 + (tx * lx + ty * ly) * 0.018 + noise(7, 64) * 0.6
    base = base * lit(h, 0.62, 0.15, -0.2) * (1 + (noise(2.4, 65) - 0.5)[..., None] * 0.09) * (0.9 + 0.17 * noise(60, 66))[..., None]
    moss = ramp(noise(54, 67) * 1.25 - 0.1, ['#55565d', '#5f5f5e', '#646d48', '#6f9446']) * (0.76 + 0.3 * noise(5, 68))[..., None]
    joint = np.clip((0.15 - e) / 0.5 + 0.5, 0, 1)
    joint = np.maximum(joint, gone * np.clip((e + 1) / 1.5, 0, 1))[..., None]
    base = base * (1 - joint) + moss * joint
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(14)
    crack_lines(d, rng, 60, (58, 62, 74, 170), (214, 218, 224, 120), 0.62, (3, 6), (3, 7))
    pebbles(d, rng, 80, [(150, 154, 162), (136, 140, 150), (184, 128, 104)], (62, 66, 78, 110), 1.0, 2.4)
    for _ in range(150):  # blades of grass in the joints
        gx, gy = rng.randrange(n) * q + (0 if rng.random() < 0.5 else rng.uniform(0, q)), rng.randrange(n) * q
        for k in range(3):
            a, L = -math.pi / 2 + (k - 1) * 0.5 + rng.uniform(-0.2, 0.2), rng.uniform(2.6, 5)
            c = rng.choice([(98, 146, 62, 220), (122, 170, 74, 220), (84, 126, 56, 220)])
            wrap(lambda PX, PY: d.polygon([(PX - 0.6 * SS, PY), (PX + 0.6 * SS, PY), (PX + math.cos(a) * L * SS, PY + math.sin(a) * L * SS)], fill=c), gx + k, gy + 0.6, 7)
    return shrunk(img)


def asphalt():
    """A worn street."""
    f = 0.55 * noise(140, 71) + 0.45 * noise(38, 72)
    f = (f - f.min()) / (f.max() - f.min())
    base = ramp(f, ['#565b66', '#5f646f', '#686d78', '#717681'])
    rng = np.random.default_rng(5)
    grit = ndi.gaussian_filter(rng.random((N * 2, N * 2)).astype(np.float32) - 0.5, 0.7, mode='wrap')
    base = base * lit(noise(6, 73) * 1.0 + grit * 4.0, 0.36, 0.13, -0.15)
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(21)
    for _ in range(15):  # mended spots
        x, y, w, h_ = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(10, 26), rng.uniform(8, 18)
        wrap(lambda X, Y: (d.rounded_rectangle([X, Y, X + w * SS, Y + h_ * SS], 1.4 * SS, fill=(66, 70, 82, 150)), d.rounded_rectangle([X, Y, X + w * SS, Y + h_ * SS], 1.4 * SS, outline=(48, 51, 62, 190), width=int(0.8 * SS))), x, y, 40)
    crack_lines(d, rng, 30, (44, 47, 58, 215), (140, 146, 158, 120), 1.0, (5, 9), (5, 11), 0.42)
    for _ in range(700):  # chips of stone
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.35, 0.95)
        c = (150, 156, 168, 150) if rng.random() < 0.6 else (58, 62, 72, 150)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.75 * SS, X + r * SS, Y + r * 0.75 * SS], fill=c), x, y, 3)
    pebbles(d, rng, 46, [(142, 147, 157), (126, 131, 142)], (46, 49, 60, 120), 1.0, 2.2)
    return shrunk(img)


def moss():
    """The floor of the swamp: black soil under cushions of moss, fallen leaves and roots."""
    f = 0.5 * noise(140, 91) + 0.32 * noise(44, 92) + 0.18 * noise(15, 93)
    f = (f - f.min()) / (f.max() - f.min())
    soil = ramp(noise(30, 94) * 0.7 + noise(7, 95) * 0.3, ['#3f3a30', '#4a4335', '#564c3b', '#5f5440'])
    green = ramp(f, ['#374f43', '#435f48', '#526f4c', '#667f50'])
    puff = noise(9, 96) * 3.4 + noise(4.2, 97) * 1.7  # cushions
    bare = np.clip((noise(70, 98) * 0.6 + noise(24, 99) * 0.4 - 0.56) / 0.09, 0, 1)
    k = (1 - bare)[..., None]
    base = soil * lit(noise(6, 100) * 1.6, 0.8, 0.12, -0.2) * (1 - k) + green * lit(puff, 0.7, 0.14, -0.24) * k
    rim = np.clip(1 - np.abs(bare - 0.35) / 0.3, 0, 1)[..., None]  # the moss stands a little above the soil
    base = base * (1 - rim * 0.17) * (1 + (noise(2.6, 101) - 0.5)[..., None] * 0.09)
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(31)
    for _ in range(64):  # roots just under the ground
        x, y, a, w = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * math.pi), rng.uniform(1.1, 2.1)
        pts = [(0, 0)]
        for _k in range(rng.randint(4, 7)):
            a += rng.uniform(-0.6, 0.6)
            L = rng.uniform(5, 9)
            pts.append((pts[-1][0] + math.cos(a) * L, pts[-1][1] + math.sin(a) * L * 0.75))
        n = len(pts) - 1

        def root(X, Y, pts=pts, w=w, n=n):
            for off, col, q in ((0.9, (30, 28, 26, 95), 1.5), (0, (92, 74, 56, 235), 1.0), (-0.35, (138, 114, 84, 150), 0.4)):
                for i in range(n):
                    a_, b_ = pts[i], pts[i + 1]
                    d.line([(X + a_[0] * SS, Y + (a_[1] + off * w * 0.6) * SS), (X + b_[0] * SS, Y + (b_[1] + off * w * 0.6) * SS)], fill=col, width=max(1, int(w * q * (1.15 - i / n) * SS)), joint='curve')
        wrap(root, x, y, 60)
    for _ in range(620):  # leaves lying about, most of them rotten
        x, y, a, L = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0, 2 * math.pi), rng.uniform(2.2, 4.4)
        c = rng.choice([(110, 92, 54), (128, 104, 58), (88, 78, 52), (142, 128, 66), (78, 98, 58), (104, 74, 52)])

        def leaf(X, Y, a=a, L=L, c=c):
            u, v = (math.cos(a), math.sin(a) * 0.8), (-math.sin(a), math.cos(a) * 0.8)
            pt = lambda s, t, o=0: (X + (u[0] * s + v[0] * t) * L * SS, Y + ((u[1] * s + v[1] * t) * L + o) * SS)
            d.polygon([pt(-0.5, 0, 0.6), pt(-0.1, 0.27, 0.6), pt(0.5, 0, 0.6), pt(-0.1, -0.27, 0.6)], fill=(24, 26, 24, 90))
            d.polygon([pt(-0.5, 0), pt(-0.1, 0.27), pt(0.5, 0), pt(-0.1, -0.27)], fill=c + (225,))
            d.line([pt(-0.5, 0), pt(0.42, 0)], fill=tuple(int(q * 0.72) for q in c) + (200,), width=max(1, int(0.3 * SS)))
        wrap(leaf, x, y, 6)
    for _ in range(900):  # little sprouts
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.5, 1.15)
        if bare[int(y * 2) % (N * 2), int(x * 2) % (N * 2)] > 0.4:
            continue
        c = rng.choice([(138, 168, 96, 190), (116, 150, 84, 190), (158, 180, 104, 170)])
        wrap(lambda X, Y: (d.ellipse([X - r * SS, Y - r * 0.4 * SS, X + r * SS, Y + r * 1.1 * SS], fill=(30, 50, 36, 90)), d.ellipse([X - r * SS, Y - r * 0.8 * SS, X + r * SS, Y + r * 0.6 * SS], fill=c)), x, y, 3)
    return shrunk(img)


def mud():
    """A wet path through the swamp: ruts, puddles and sunken planks."""
    f = 0.55 * noise(120, 111) + 0.3 * noise(36, 112) + 0.15 * noise(12, 113)
    f = (f - f.min()) / (f.max() - f.min())
    h = noise(18, 114) * 5 + noise(7, 115) * 2.2
    base = ramp(f, ['#6a5140', '#785d49', '#876a52', '#96785c'])
    pool = noise(27, 116)
    wet = np.clip((pool - 0.7) / 0.05, 0, 1)[..., None]
    rim = np.clip(1 - np.abs(pool - 0.68) / 0.04, 0, 1)[..., None]
    base = base * lit(h, 0.85, 0.16, -0.22) * (1 + (noise(2.4, 117) - 0.5)[..., None] * 0.08)
    base = base * (1 - rim * 0.26)
    water = ramp(noise(46, 118), ['#3e4a45', '#4a5a50', '#5b6f5e'])
    base = base * (1 - wet) + water * wet
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(17)
    for _ in range(330):  # the sky in the puddles
        x, y, L = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(1.5, 5)
        if wet[int(y * 2) % (N * 2), int(x * 2) % (N * 2), 0] < 0.95:
            continue
        wrap(lambda X, Y: d.line([(X - L * SS, Y), (X + L * SS, Y)], fill=(172, 196, 170, 96), width=max(1, int(0.55 * SS))), x, y, 8)
    for _ in range(38):  # planks laid across the mud, half sunk
        x, y, a, L, w = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(-0.5, 0.5) + rng.choice((0, 0, math.pi / 2)), rng.uniform(9, 16), rng.uniform(1.9, 2.7)
        c = rng.choice([(126, 100, 72), (112, 90, 68), (140, 112, 78)])

        def plank(X, Y, a=a, L=L, w=w, c=c):
            u, v = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))
            pt = lambda s, t, o=0: (X + (u[0] * s * L + v[0] * t * w) * SS, Y + ((u[1] * s * L + v[1] * t * w) * 0.86 + o) * SS)
            d.polygon([pt(-1.03, -1.3, 1), pt(1.02, -1.3, 1), pt(1.03, 1.35, 1), pt(-1.02, 1.3, 1)], fill=(48, 36, 30, 130))
            d.polygon([pt(-1, -1), pt(0.97, -1), pt(1, 1), pt(-0.96, 1)], fill=c + (255,))
            d.polygon([pt(-1, -1), pt(0.97, -1), pt(0.98, -0.55), pt(-0.99, -0.5)], fill=tuple(min(255, int(q * 1.2)) for q in c) + (255,))
            for t in (-0.1, 0.45):
                d.line([pt(-0.9, t), pt(0.9, t + 0.08)], fill=tuple(int(q * 0.74) for q in c) + (220,), width=max(1, int(0.35 * SS)))
            for s in (-0.84, 0.84):
                q = pt(s, 0)
                d.ellipse([q[0] - 0.5 * SS, q[1] - 0.45 * SS, q[0] + 0.5 * SS, q[1] + 0.45 * SS], fill=(62, 54, 52, 255))
        wrap(plank, x, y, 20)
    pebbles(d, rng, 120, [(134, 118, 98), (120, 108, 92), (146, 130, 106)], (58, 44, 36, 120), 1.1, 2.7)
    for _ in range(420):  # crumbs
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.4, 1.2)
        c = (70, 52, 42, 110) if rng.random() < 0.6 else (170, 142, 112, 110)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.7 * SS], fill=c), x, y, 3)
    return shrunk(img)


def ash():
    """Grey ash over black rock, blown into low ripples, with a few embers that still glow."""
    f = 0.6 * noise(150, 121) + 0.4 * noise(46, 122)
    f = (f - f.min()) / (f.max() - f.min())
    amp = np.clip(noise(120, 123) * 2.2 - 0.6, 0.1, 1)
    h = waves(14.6, 124, 30) * amp * 1.7 + noise(26, 126) * 6
    base = ramp(f, ['#6e636c', '#7b6f77', '#897c82', '#98898c'])
    base = base * lit(h, 0.7, 0.13, -0.18) * (1 + (noise(2.3, 127) - 0.5)[..., None] * 0.08)
    out = noise(64, 128) * 0.65 + noise(17, 129) * 0.35  # rock that the wind has laid bare
    k = np.clip((out - 0.62) / 0.05, 0, 1)[..., None]
    rock = ramp(noise(20, 130), ['#443c48', '#4f4652', '#5b515c']) * lit(noise(10, 131) * 4 + noise(4, 132) * 1.4, 0.9, 0.2, -0.26)
    edge = np.clip(1 - np.abs(out - 0.61) / 0.025, 0, 1)[..., None]
    base = base * (1 - k) * (1 - edge * 0.14) + rock * k
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(41)
    crack_lines(d, rng, 26, (44, 36, 44, 170), (178, 164, 164, 90), 0.75, (3, 6), (4, 8))
    for _ in range(1100):  # cinders and flakes
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.35, 1.05)
        c = (52, 44, 52, 130) if rng.random() < 0.55 else (196, 184, 182, 130)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.7 * SS], fill=c), x, y, 3)
    pebbles(d, rng, 110, [(88, 78, 90), (74, 66, 78), (104, 92, 100)], (48, 40, 48, 130), 1.2, 3.0)
    for _ in range(46):  # embers
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.6, 1.15)
        wrap(lambda X, Y: (d.ellipse([X - r * 2.6 * SS, Y - r * 2 * SS, X + r * 2.6 * SS, Y + r * 2 * SS], fill=(226, 92, 40, 40)), d.ellipse([X - r * 1.4 * SS, Y - r * SS, X + r * 1.4 * SS, Y + r * SS], fill=(222, 88, 38, 170)),
                           d.ellipse([X - r * 0.7 * SS, Y - r * 0.55 * SS, X + r * 0.7 * SS, Y + r * 0.45 * SS], fill=(255, 190, 96, 235))), x, y, 5)
    return shrunk(img)


def basalt():
    """The roads of the Burning Lands: the heads of basalt columns, a dull glow between some of them."""
    e, i = cells(15.5, 141, 0.3)
    rng = np.random.default_rng(9)
    m = i.max() + 1
    tone, tx, ty = rng.random(m)[i], rng.uniform(-1, 1, m)[i], rng.uniform(-1, 1, m)[i]
    f = 0.45 * noise(110, 142) + 0.2 * noise(28, 143) + 0.35 * tone
    base = ramp(f, ['#463f4b', '#524a57', '#5f5662', '#6d636d'])
    y, x = np.mgrid[0:N * 2, 0:N * 2].astype(np.float32) / 2
    up = np.clip(e / 2.4, 0, 1) ** 0.6
    base = base * lit(up * 2.8 + noise(7, 144) * 0.9 + (tx * x + ty * y) * 0.0, 0.72, 0.2, -0.28) * (1 + (noise(2.4, 145) - 0.5)[..., None] * 0.09)
    gap = np.clip((0.62 - e) / 0.45 + 0.5, 0, 1)[..., None]
    base = base * (1 - gap) + np.array([34, 27, 36]) * gap
    warm = np.clip((noise(58, 146) - 0.66) / 0.14, 0, 1)[..., None]  # here the heat comes through
    hot = np.clip((0.85 - e) / 0.6 + 0.35, 0, 1)[..., None] * warm
    base = base * (1 - hot * 0.8) + np.array([172, 60, 38]) * hot * 0.8
    halo = np.clip((4.2 - e) / 4.2, 0, 1)[..., None] ** 2 * warm
    base = base + np.array([62, 18, 4]) * halo * 0.6
    over = np.clip((noise(72, 147) - 0.62) / 0.12, 0, 1)[..., None] * (1 - warm)  # ash lies on the rest
    base = base * (1 - over * 0.62) + ramp(noise(40, 148), ['#7b6f77', '#897c82', '#98898c']) * over * 0.62
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(23)
    pebbles(d, rng, 110, [(96, 86, 98), (82, 73, 86), (112, 100, 108)], (36, 28, 36, 130), 1.1, 2.6)
    for _ in range(420):
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.35, 0.95)
        c = (40, 33, 42, 130) if rng.random() < 0.5 else (170, 156, 158, 110)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.7 * SS, X + r * SS, Y + r * 0.7 * SS], fill=c), x, y, 3)
    return shrunk(img)


def bog():
    """The ponds of the swamp: thick black water with a skin of duckweed."""
    f = 0.5 * noise(140, 151) + 0.35 * noise(44, 152) + 0.15 * noise(15, 153)
    f = (f - f.min()) / (f.max() - f.min())
    h = waves(26, 154, 34) * 1.1 + noise(30, 155) * 3
    base = ramp(f, ['#26331f', '#2f3d25', '#3a492b', '#475632']) * lit(h, 0.8, 0.16, -0.16)
    q = 0.62 * noise(84, 156) + 0.26 * noise(22, 157) + 0.12 * noise(6, 158)
    q = (q - q.min()) / (q.max() - q.min())
    skin = np.clip((q - 0.6) / 0.025, 0, 1)[..., None]
    rim = np.clip(1 - np.abs(q - 0.595) / 0.02, 0, 1)[..., None]
    base = base * (1 - rim * 0.45) + np.array([20, 28, 16]) * rim * 0.45
    base = base * (1 - skin * 0.93) + ramp(noise(26, 159), ['#5d7a2e', '#6d8b34', '#7f9d3d', '#93ae49']) * lit(noise(9, 160) * 2.4, 0.9, 0.16, -0.18) * skin * 0.93
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    rng = random.Random(31)
    for _ in range(5200):  # duckweed: thousands of tiny leaves, thick where the skin is and loose around it
        x, y, r = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(0.6, 1.35)
        v = q[int(y * 2) % (N * 2), int(x * 2) % (N * 2)]
        if v < 0.6 and rng.random() > max(0, (v - 0.44) / 0.16) ** 2 * 0.6:
            continue
        g = rng.choice([(158, 186, 78), (132, 164, 62), (108, 140, 50), (178, 200, 96)])
        wrap(lambda X, Y: (d.ellipse([X - (r + 0.3) * SS, Y - r * 0.6 * SS, X + (r + 0.3) * SS, Y + (r * 0.8 + 0.4) * SS], fill=(30, 40, 20, 120)), d.ellipse([X - r * SS, Y - r * 0.72 * SS, X + r * SS, Y + r * 0.72 * SS], fill=g + (235,))), x, y, 3)
    for _ in range(70):  # light on the water
        x, y, w = rng.uniform(0, N), rng.uniform(0, N), rng.uniform(5, 15)
        if q[int(y * 2) % (N * 2), int(x * 2) % (N * 2)] > 0.55:
            continue
        wrap(lambda X, Y: d.arc([X - w * SS, Y - w * 0.32 * SS, X + w * SS, Y + w * 0.32 * SS], 200, 340, fill=(150, 176, 120, 90), width=int(1.1 * SS)), x, y, 18)
    return shrunk(img)


def lava():
    """The lakes of the Burning Lands: molten rock between plates of black crust."""
    e, i = cells(58, 161, 0.47)
    e2, i2 = cells(21, 162, 0.46)
    rng = np.random.default_rng(33)
    m, m2 = i.max() + 1, i2.max() + 1
    big, small = np.where(rng.random(m) < 0.62, rng.uniform(3, 15, m), 99)[i], np.where(rng.random(m2) < 0.2, rng.uniform(2, 5.5, m2), 99)[i2]
    rough = (noise(13, 163) - 0.5) * 5 + (noise(4.4, 164) - 0.5) * 2.4
    a, b = e + rough - big, e2 + rough * 0.7 - small  # how far inside a plate, in units
    b = np.where(a > -5, -9, b)  # no crumbs right at the big ones
    crust = np.maximum(a, b)
    flow = waves(30, 167, 62)
    heat = 0.56 * noise(80, 165) + 0.28 * noise(27, 166) + 0.16 * flow
    heat = (heat - heat.min()) / (heat.max() - heat.min())
    base = ramp(heat, ['#cf360e', '#e85012', '#f87318', '#ff9826', '#ffc046']) * lit(flow * 2 + noise(16, 171) * 1.4, 0.6, 0.12, -0.14)
    near = np.clip(1 + crust / 4.2, 0, 1)[..., None] ** 2  # hottest where a plate has just broken
    base = base * (1 - near * 0.6) + np.array([255, 214, 104]) * near * 0.6
    on = np.clip(crust / 0.8, 0, 1)[..., None]
    tone = rng.random(m)[i] * 0.4 + noise(24, 168) * 0.6
    plate = ramp(tone, ['#2a1c22', '#38262a', '#473031', '#573a38']) * lit(np.clip(crust / 3.4, 0, 1) ** 0.6 * 3.4 + noise(8, 169) * 2.2, 0.85, 0.34, -0.36)
    edge = np.clip(1 - crust / 2.6, 0, 1)[..., None]  # its rim still glows
    plate = plate * (1 - edge * 0.62) + np.array([206, 62, 22]) * edge * 0.62
    veins = np.clip((0.045 - np.abs(noise(21, 170) - 0.5)) / 0.03, 0, 1)[..., None] * np.clip((crust - 2) / 3, 0, 1)[..., None]
    plate = plate * (1 - veins * 0.72) + np.array([226, 84, 26]) * veins * 0.72
    base = base * (1 - on) + plate * on
    img = grown(picture(base))
    d = ImageDraw.Draw(img, 'RGBA')
    r2 = random.Random(37)
    for _ in range(520):  # crumbs of crust drifting in it, and sparks on it
        x, y, r = r2.uniform(0, N), r2.uniform(0, N), r2.uniform(0.5, 1.7)
        if crust[int(y * 2) % (N * 2), int(x * 2) % (N * 2)] > -1.5:
            continue
        c = (74, 32, 28, 200) if r2.random() < 0.5 else (255, 240, 170, 170)
        wrap(lambda X, Y: d.ellipse([X - r * SS, Y - r * 0.66 * SS, X + r * SS, Y + r * 0.66 * SS], fill=c), x, y, 4)
    return shrunk(img)


PAVED = {  # colours of the plaza: stones, the ring, what fills the joints
    'plaza': (['#8f949f', '#a0a4ad', '#adafb5', '#bab8b8'], ['#c3ab7d', '#cdb78b', '#d6c298', '#dccba6'], ['#5f5143', '#6d5c45', '#64863f', '#5fa03f']),
    'plaza_snow': (['#7e90ad', '#8c9db9', '#9aabc4', '#a8b6cb'], ['#5f86b8', '#6b93c4', '#7aa1cf', '#8badd6'], ['#b9cde6', '#cfdef1', '#dfeaf7', '#ebf3fb']),
    'plaza_desert': (['#c08a56', '#cb9762', '#d6a46f', '#dfb17d'], ['#3f8f94', '#4b9c9e', '#5aa9a8', '#6cb5b0'], ['#c99d62', '#d6ac70', '#e2bd82', '#ebca92']),
    'plaza_city': (['#7f848f', '#8d929c', '#9a9ea7', '#a7aab1'], ['#c9a63a', '#d4b244', '#dfbe52', '#e6c862'], ['#4f525c', '#5a5c62', '#5f7a3f', '#6b9440']),
    'plaza_swamp': (['#6d786c', '#7a8577', '#889281', '#959d8b'], ['#4f7f86', '#5b8d92', '#699a9c', '#79a7a6'], ['#3f3a30', '#4a4a35', '#4f6f45', '#64884f']),
    'plaza_volcano': (['#5a515e', '#675d69', '#746974', '#82767e'], ['#a5553a', '#b36144', '#c06d4d', '#cd7b59'], ['#4a2a2c', '#6e6068', '#7d7077', '#8d8085']),
}


def plaza(look='plaza'):
    """Rings of old paving stones around the core; the outer ones are breaking up and overgrown."""
    stones, ring, fill = PAVED[look]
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
    base = ramp(tone, stones) * (1 - warm[..., None]) + ramp(tone, ring) * warm[..., None]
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
    moss = ramp(big(46, 57) * 1.3 - 0.15, fill)
    joint = moss * (0.72 + 0.3 * big(4, 58))[..., None]
    rim = np.clip((edge + 0.2) / 1.0, 0, 1)[..., None]  # a darker line where a stone meets its joint
    col = joint * (1 - inside) + col * (0.62 + 0.38 * rim) * inside
    if look in ('plaza_snow', 'plaza_desert'):  # snow or sand lies on some of the stones, more of it further out
        lie = 0.62 * big(30, 81) + 0.38 * big(11, 82) + np.clip((np.hypot(xx, yy) - 34) / 260, 0, 0.3)
        cut = 0.7 if look == 'plaza_snow' else 0.74
        k = np.clip((lie - cut) / 0.02, 0, 1)[..., None]
        gy, gx = np.gradient(ndi.gaussian_filter(np.clip((lie - cut) * 9, 0, 1) * 4 + big(16, 83) * 5, 2))
        heap = ramp(0.35 + 0.65 * big(24, 84), fill) * (1 + np.clip((-gx * 0.75 - gy) * 1.1, -0.2, 0.12))[..., None]
        dim = ndi.shift(k[..., 0], (1.4 * P, 0.8 * P), order=1)[..., None] * (1 - k) * 0.24
        col = (col * (1 - dim)) * (1 - k) + heap * k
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


def pad():
    """The helicopter's landing pad: a round slab of concrete with a big H, a ring of worn paint and lamps set into its edge."""
    P, SZ = 4, 240
    S = SZ * P
    yy, xx = (np.mgrid[0:S, 0:S].astype(np.float32) + 0.5) / P - SZ / 2
    big = lambda wl, seed: ndi.zoom(noise(wl, seed), S / (N * 2), order=1)[:S, :S]
    r, ang = np.hypot(xx, yy), np.arctan2(yy, xx)
    edge = 110 + (big(34, 61) - 0.5) * 5 + (big(9, 62) - 0.5) * 4.4 - r  # a crumbling edge, positive inside
    col = ramp(0.55 * big(60, 63) + 0.3 * big(17, 64) + 0.15 * big(5, 65), ['#7f8791', '#8f979f', '#9ea5ab', '#aeb3b6'])
    # joints: a ring and twelve lines, each slab a little lighter or darker
    k = np.floor((ang + math.pi) / (math.pi / 6)).astype(int) % 12
    tone = np.random.default_rng(9).uniform(-1, 1, (2, 12))
    col *= (1 + 0.045 * np.where(r > 60, tone[1][k], tone[0][k // 2]))[..., None]
    off = np.abs((ang + math.pi) % (math.pi / 6) - math.pi / 12)
    line = (math.pi / 12 - off) * r
    line = np.where((r < 60) & (k % 2 == 0) & (((ang + math.pi) % (math.pi / 6)) > math.pi / 12), 99, line)
    line = np.where((r < 60) & (k % 2 == 1) & (((ang + math.pi) % (math.pi / 6)) < math.pi / 12), 99, line)
    joint = np.minimum(line, np.abs(r - 60))
    # paint: yellow ring, white ring, the H. It has worn off in places
    wear = 0.5 * big(11, 66) + 0.3 * big(3.4, 67) + 0.2 * big(40, 68)

    def paint(sd, c, keep):
        nonlocal col
        a = np.clip(0.5 - sd / 0.5, 0, 1) * np.clip((keep - wear) / 0.05, 0, 1) * np.clip((joint - 0.35) / 0.5, 0.25, 1)
        col = col * (1 - a[..., None] * 0.94) + hexc(c) * (0.93 + 0.12 * big(7, 69))[..., None] * a[..., None] * 0.94
    paint(np.abs(r - 95) - 4.2, '#f5bd2e', 0.62)
    paint(np.abs(r - 70) - 3.2, '#f4f1e6', 0.6)
    box = lambda cx, cy, hw, hh: np.maximum(np.abs(xx - cx) - hw, np.abs(yy - cy) - hh)
    paint(np.minimum(np.minimum(box(-21, 0, 6.6, 33), box(21, 0, 6.6, 33)), box(0, 0, 21, 6.4)), '#f8f5ec', 0.66)
    # light from the upper left on the edge, the joints and the grain
    h = np.clip(edge / 3.2, 0, 1) ** 0.6 * 3.0 + np.clip(joint / 1.1, 0, 1) * 1.3 + big(4, 70) * 0.5 + big(12, 71) * 0.6
    gy, gx = np.gradient(ndi.gaussian_filter(h, 1.3))
    col *= (1 + np.clip((-gx * 0.75 - gy) * 1.5, -0.36, 0.3))[..., None]
    col *= (1 - 0.42 * np.clip(1 - joint / 0.75, 0, 1))[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img, 'RGBA')
    at = lambda x, y: ((x + SZ / 2) * P, (y + SZ / 2) * P)
    pr = random.Random(8)
    for i in range(17):  # cracks
        a, q, t = pr.uniform(0, 6.28), pr.uniform(18, 104), pr.uniform(0, 6.28)
        pts = [(q * math.cos(a), q * math.sin(a))]
        for j in range(pr.randint(4, 9)):
            t += pr.uniform(-0.8, 0.8)
            pts.append((pts[-1][0] + math.cos(t) * 3.6, pts[-1][1] + math.sin(t) * 3.6))
        for o, c, w in ((0.5, (240, 240, 236, 100), 0.6), (0, (52, 54, 66, 190), 0.8)):
            d.line([at(x + o * 0.5, y + o) for x, y in pts], fill=c, width=max(1, int(w * P)), joint='curve')
    spots = Image.new('L', (S, S), 0)
    e = ImageDraw.Draw(spots)
    for i in range(15):  # oil, and the black of many landings
        x, y, q = pr.uniform(-60, 60), pr.uniform(-60, 60), pr.uniform(4, 13)
        e.ellipse([*at(x - q, y - q * 0.7), *at(x + q, y + q * 0.7)], fill=pr.randint(40, 92))
    dirt = np.asarray(spots.resize((S // 8, S // 8)).resize((S, S), Image.BICUBIC), np.float32) / 255
    col = np.asarray(img, np.float32) * (1 - 0.8 * ndi.gaussian_filter(dirt, 5) * (0.6 + 0.8 * big(8, 72)))[..., None]
    img = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img, 'RGBA')
    for i in range(8):  # lamps, every other one still works (the game lights them)
        x, y = 104 * math.cos(math.pi * (i / 4 + 0.125)), 104 * math.sin(math.pi * (i / 4 + 0.125))
        for q, dy, c in ((4.3, 0.8, (30, 34, 48, 235)), (3.7, 0, (74, 82, 98, 255)), (2.7, -0.2, (255, 214, 92, 255) if i % 4 != 3 else (96, 100, 112, 255)), (1.2, -0.9, (255, 250, 220, 255) if i % 4 != 3 else (128, 132, 142, 255))):
            d.ellipse([*at(x - q, y - q + dy), *at(x + q, y + q + dy)], fill=c)
    col = np.asarray(img, np.float32)
    alpha = np.clip(edge / 0.6 + 0.5, 0, 1)
    rim = np.clip(1 - np.abs(edge) / 0.9, 0, 1) * 0.55
    col = col * (1 - rim[..., None]) + np.array([46, 44, 50], np.float32) * rim[..., None]
    soft = np.maximum(ndi.gaussian_filter(ndi.shift(alpha, (2.6 * P, 1.6 * P), order=1), 1.8 * P) * 0.5, 0) * (1 - alpha)
    a = alpha + soft
    rgb = np.where(a[..., None] > 0, (col * alpha[..., None] + np.array([36, 32, 30], np.float32) * soft[..., None]) / np.maximum(a[..., None], 1e-4), 0)
    full = Image.fromarray(np.dstack([np.clip(rgb, 0, 255), np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA')
    out = {}
    for tag, ppu in (('h', 2.0), ('l', 1.25)):
        w = round(SZ * ppu)
        out[tag + '|pad'] = np.asarray(full.convert('RGBa').resize((w, w), Image.LANCZOS).convert('RGBA'))
        out[tag + '|pad|a'] = np.array([w / 2, w / 2], np.float32)
    return out


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    which = sys.argv[2:] or ['grass', 'dirt']
    for w in which:
        if w in PAVED:
            np.savez_compressed(os.path.join(out, 'w_%s.npz' % w), index=np.array(['plaza']), hi=2.0, lo=1.25, **plaza(w))
        elif w == 'pad':
            np.savez_compressed(os.path.join(out, 'w_pad.npz'), index=np.array(['pad']), hi=2.0, lo=1.25, **pad())
        else:
            globals()[w]().save(os.path.join(out, w + '.png'))
        print(w)
