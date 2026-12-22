"""
Seamless ground textures (grass, dirt, cobbles), painted with wrap-around strokes.
terrain_art.py <out dir>  ->  grass.png, dirt.png, cobble.png  (512 units at 2 px per unit)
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


def cobble():
    """Weathered paving stones: a jittered hexagonal Voronoi pattern with bevelled light."""
    n, m = 22, 24
    rng = np.random.default_rng(4)
    pts, tone = [], []
    for j in range(m):
        for i in range(n):
            x = (i + 0.5 * (j % 2) + 0.5 + rng.uniform(-0.17, 0.17)) * N / n
            y = (j + 0.5 + rng.uniform(-0.15, 0.15)) * N / m
            pts.append((x % N, y % N))
            tone.append(rng.uniform(0, 1))
    from scipy.spatial import cKDTree
    P = np.array(pts)
    A = np.concatenate([P + np.array([ox, oy]) * N for ox in (-1, 0, 1) for oy in (-1, 0, 1)])
    ids = np.tile(np.arange(len(P)), 9)
    S = N * 2
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / 2 + 0.25
    wob = (noise(9, 31) - 0.5) * 3.0, (noise(9, 32) - 0.5) * 3.0
    dist, idx = cKDTree(A).query(np.stack([xx + wob[0], (yy + wob[1])], -1).reshape(-1, 2), k=2)
    edge = ((dist[:, 1] - dist[:, 0]) / 2).reshape(S, S)
    cid = ids[idx[:, 0]].reshape(S, S)
    t = np.array(tone)[cid]
    base = ramp(t, ['#9a9ca3', '#aaaab0', '#b7b5b6', '#c1bcb6'])
    base *= (0.95 + 0.1 * noise(7, 33))[..., None]
    h = np.clip(edge / 3.2, 0, 1) ** 0.6
    gy, gx = np.gradient(ndi.gaussian_filter(h, 1.0, mode='wrap'))
    shade = np.clip((-gx * 0.7 - gy * 1.0) * 3.4, -0.3, 0.26)
    col = base * (1 - shade[..., None] * -1 * 0.9)
    gap = np.clip(1 - (edge - 0.9) / 0.8, 0, 1)[..., None]
    moss = ramp(noise(40, 34), ['#6a5c4a', '#7a6a4f', '#6f9a4a', '#69a546'])
    col = col * (1 - gap) + moss * 0.82 * gap
    return Image.fromarray(np.clip(col, 0, 255).astype(np.uint8))


if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    which = sys.argv[2:] or ['grass', 'dirt', 'cobble']
    for w in which:
        globals()[w]().save(os.path.join(out, w + '.png'))
        print(w)
