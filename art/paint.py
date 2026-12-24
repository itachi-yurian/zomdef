"""Small flat marks on the ground (snow mounds, footprints, cracks, stains, manhole covers), painted instead of modelled."""
import math
import random

import numpy as np
from PIL import Image, ImageDraw


def rgba(c, a):
    return tuple(int(c[i:i + 2], 16) for i in (1, 3, 5)) + (int(255 * a),)


def soften(a, s):
    """Gaussian blur of an array (rows, columns, channels) with a reach of s px."""
    r = max(1, int(s * 3))
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / max(s, 1e-3)) ** 2)
    k /= k.sum()
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in range(3)])
        n = a.shape[ax]
        a = sum(w * np.take(p, np.arange(i, i + n), axis=ax) for i, w in enumerate(k))
    return a


def decal(where, key, cell, R0):
    """A cell like `cell` with the mark `key` in it. Drawn at R0 px per unit around the ground point."""
    h, w = cell.shape[:2]
    cx, cy = w / 2, h - 12 * R0
    img = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    k, i = key.rstrip('0123456789'), int(key[-1])
    rng = random.Random(sum(map(ord, where + key)))

    def layer(draw, blur=0.0):
        nonlocal img
        la = Image.new('RGBA', (w, h), (0, 0, 0, 0))
        draw(ImageDraw.Draw(la))
        if blur:
            a = np.asarray(la, np.float32) / 255
            pm = np.dstack([a[..., :3] * a[..., 3:], a[..., 3]])
            pm = soften(pm, blur * R0)
            la = Image.fromarray((np.clip(np.dstack([pm[..., :3] / np.maximum(pm[..., 3:], 1e-4), pm[..., 3]]), 0, 1) * 255).astype(np.uint8), 'RGBA')
        img = Image.alpha_composite(img, la)

    def ell(d, x, y, rx, ry, c):
        d.ellipse([cx + (x - rx) * R0, cy + (y - ry) * R0, cx + (x + rx) * R0, cy + (y + ry) * R0], fill=c)
    if k == 'mound':
        rx, ry = 8 + i * 2.2, 3.6 + i * 0.7
        sh, hi, mid = {'snow': ('#8fb2dc', '#ffffff', '#e2eefb'), 'desert': ('#b98a52', '#fbe7bd', '#eccb95'),
                       'swamp': ('#2f4436', '#8fb05e', '#6b8d4e'), 'volcano': ('#4c424c', '#b7a9aa', '#988b8f')}[where]
        layer(lambda d: ell(d, 1.0, 1.8, rx, ry, rgba(sh, 0.75)), 1.1)
        layer(lambda d: ell(d, 0, 0, rx, ry, rgba(mid, 1)), 0.7)
        layer(lambda d: ell(d, -rx * 0.2, -ry * 0.36, rx * 0.66, ry * 0.5, rgba(hi, 1)), 0.8)
    elif k == 'print':  # paw prints or boots
        for q in range(3):
            x, y = -9 + q * 8.4, (2.6 if q % 2 else -2.6) + rng.uniform(-0.6, 0.6)
            if i:
                layer(lambda d: (ell(d, x, y + 0.7, 2.5, 1.7, rgba('#ffffff', 0.9)), ell(d, x, y, 2.3, 1.5, rgba('#9dbbdf', 0.95)), [ell(d, x + 2.6 + (z == 1) * 0.6, y - 1.9 + z * 1.9, 0.8, 0.7, rgba('#9dbbdf', 0.95)) for z in range(3)]), 0.18)
            else:
                layer(lambda d: (ell(d, x, y + 0.7, 3.2, 1.9, rgba('#ffffff', 0.9)), ell(d, x - 0.4, y, 2.9, 1.6, rgba('#9dbbdf', 0.95)), ell(d, x - 3.4, y, 1.3, 1.3, rgba('#9dbbdf', 0.95))), 0.18)
    elif k == 'crack':
        dk, hi = {'desert': ('#8a5a34', '#ffe3b0'), 'city': ('#3a3f4a', '#d2d6dc'), 'volcano': ('#b8482e', '#3b3038')}[where]

        def walk(x, y, a, n, wd, out):
            pts = [(x, y)]
            for z in range(n):
                a += rng.uniform(-0.7, 0.7)
                L = rng.uniform(2.6, 4.6)
                x, y = x + math.cos(a) * L, y + math.sin(a) * L * 0.72
                pts.append((x, y))
                if z and rng.random() < 0.4 and wd > 0.6:
                    walk(x, y, a + rng.choice((-1, 1)) * rng.uniform(0.6, 1.2), 2, wd * 0.6, out)
            out.append((pts, wd))
        lines = []
        for z in range(2 + i % 2):
            walk(rng.uniform(-3, 3), rng.uniform(-2, 2), z * 2.6 + rng.uniform(0, 0.8) + i, 4, 1.15, lines)
        for off, c, a, k_ in ((0.55, hi, 0.75, 1.0), (0, dk, 0.95, 1.0)) if where != 'volcano' else ((0.1, hi, 0.85, 2.5), (0, dk, 0.9, 0.8)):  # (there: a dull glow in a dark gap)
            layer(lambda d: [d.line([(cx + p * R0, cy + (q + off) * R0) for p, q in pts], fill=rgba(c, a), width=max(1, round(wd * k_ * R0)), joint='curve') for pts, wd in lines], 0.12)
    elif k == 'puddle':  # still water with the sky in it
        rx, ry = 9 + i * 2.6, 4.2 + i * 1.1
        blob = [(math.cos(z * 0.7) * rx * 0.42, math.sin(z * 0.7) * ry * 0.4, rng.uniform(0.62, 0.86)) for z in range(9)]
        layer(lambda d: [ell(d, x, y - 0.2, rx * q + 1.3, ry * q + 1.2, rgba('#33291f', 0.62)) for x, y, q in blob], 0.7)
        layer(lambda d: [ell(d, x, y, rx * q, ry * q, rgba('#3c5a55', 1)) for x, y, q in blob], 0.25)
        layer(lambda d: [ell(d, x * 0.8 - 1.2, y * 0.8 - 0.8, rx * q * 0.7, ry * q * 0.6, rgba('#52756c', 0.9)) for x, y, q in blob], 1.0)
        layer(lambda d: (ell(d, -rx * 0.3, -ry * 0.42, rx * 0.3, 0.55, rgba('#cfe6d4', 0.8)), ell(d, rx * 0.26, ry * 0.3, rx * 0.17, 0.4, rgba('#cfe6d4', 0.55))), 0.2)
    elif k == 'stain':
        c = ['#33363f', '#5a4632'][i]
        layer(lambda d: [ell(d, rng.uniform(-6, 6), rng.uniform(-3, 3), rng.uniform(3, 8), rng.uniform(2, 4.4), rgba(c, 0.55)) for _ in range(5)], 1.4)
    elif k == 'cover':  # a manhole
        layer(lambda d: ell(d, 0, 0.9, 11, 8.3, rgba('#23262e', 0.8)), 0.5)
        layer(lambda d: (ell(d, 0, 0, 10.6, 8.0, rgba('#3d434f', 1)), ell(d, 0, -0.3, 9.7, 7.2, rgba('#7b8493', 1)), ell(d, 0, 0.1, 9.0, 6.6, rgba('#666e7d', 1))))
        layer(lambda d: [d.rounded_rectangle([cx + (x - 1.5) * R0, cy + (y - 0.8) * R0, cx + (x + 1.5) * R0, cy + (y + 0.8) * R0], 0.6 * R0, fill=rgba('#4d5564', 1)) for y in (-4.2, -1.4, 1.4, 4.2) for x in (-5.2, 0, 5.2) if (x / 9) ** 2 + (y / 6.6) ** 2 < 0.72], 0.1)
    return np.asarray(img, np.float32) / 255
