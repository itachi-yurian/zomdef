"""
The title logo and the app icon, built from the same models as the game.
logo.py <font.ttf> <out dir> [logo|icon ...]   ->  logo.png, icon.png (straight alpha)

The font is Lilita One (SIL Open Font License), the interface's display font, converted to .ttf.
Here x is right, y up and z towards the viewer; `FACE` turns that plane to the camera.
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from scipy import ndimage as ndi

import kit
import post
from kit import *
import buildings as B
import weapons as W
import zombies as Z
from bodies import *

TILT = 13  # looking down onto the letters a little, so their thick lower sides show
HEAD_UP = R('X', -90)  # a head modelled as in the game -> looking out of the letters' plane


def surface(d, h, origin):
    """Mesh of the zero level of a distance field sampled every `h` units (naive surface nets)."""
    n = tuple(x - 1 for x in d.shape)
    pos, cnt = np.zeros((*n, 3), np.float32), np.zeros(n, np.float32)
    box = lambda c: d[c[0]:c[0] + n[0], c[1]:c[1] + n[1], c[2]:c[2] + n[2]]
    for ax in range(3):
        for u in (0, 1):
            for v in (0, 1):
                a = [u, v]
                a.insert(ax, 0)
                e = list(a)
                e[ax] = 1
                da, db = box(a), box(e)
                cut = (da < 0) != (db < 0)
                t = np.where(cut, da / np.where(da == db, 1, da - db), 0)
                for k in range(3):
                    pos[..., k] += cut * (a[k] + (t if k == ax else 0))
                cnt += cut
    on = cnt > 0
    vid = np.full(n, -1, np.int64)
    vid[on] = np.arange(on.sum())
    verts = (np.argwhere(on) + pos[on] / cnt[on][:, None]) * h + np.array(origin)
    faces = []
    for ax in range(3):
        p, q = (ax + 1) % 3, (ax + 2) % 3
        lo, hi = [slice(None)] * 3, [slice(None)] * 3
        lo[ax], hi[ax] = slice(None, -1), slice(1, None)
        a, b = d[tuple(lo)] < 0, d[tuple(hi)] < 0
        for flip, hit in ((False, a & ~b), (True, ~a & b)):
            i = np.argwhere(hit)
            i = i[(i[:, p] > 0) & (i[:, q] > 0) & (i[:, p] < n[p]) & (i[:, q] < n[q])]
            ring = []
            for dp, dq in ((1, 1), (0, 1), (0, 0), (1, 0)):
                c = i.copy()
                c[:, p] -= dp
                c[:, q] -= dq
                ring.append(vid[c[:, 0], c[:, 1], c[:, 2]])
            faces.append(np.stack(ring[::-1] if flip else ring, 1))
    me = bpy.data.meshes.new('s')
    me.from_pydata(verts.tolist(), [], np.concatenate(faces).tolist())
    me.shade_smooth()
    return me


def melt(a, b, k):
    """Union of two distance fields with a soft seam."""
    t = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * t - k * t * (1 - t)


class Glyph:
    """A solid letter with rounded edges, its ink centred on x, standing on y = 0."""
    PX = 10  # pixels per unit of the drawn letter

    def __init__(self, ttf, ch, size):
        f = ImageFont.truetype(ttf, round(size * self.PX))
        x0, y0, x1, y1 = f.getbbox(ch, anchor='ls')
        self.w, self.h = (x1 - x0) / self.PX, -y0 / self.PX
        pad = 60
        im = Image.new('L', (x1 - x0 + 2 * pad, -y0 + 2 * pad))
        ImageDraw.Draw(im).text((pad - x0, pad - y0), ch, 255, font=f, anchor='ls')
        a = np.asarray(im) > 127
        self.d = ndi.gaussian_filter((ndi.distance_transform_edt(~a) - ndi.distance_transform_edt(a)) / self.PX, 2)
        self.ox, self.oy = -self.w / 2 - pad / self.PX, self.h + pad / self.PX  # of the picture's top left corner

    def inside(self, x, y, r):
        return self.d[int((self.oy - y) * self.PX), int((x - self.ox) * self.PX)] < -r

    def mesh(self, depth, r, h=0.3, drips=(), lumps=(), bites=(), fat=0.0):
        """`r`: how round the edges are; drips = (x, radius, length); lumps = (x, y, radius); bites = (x, y, radius)."""
        low = min([0] + [-L - R * 2 for _, R, L in drips]) - 2
        X, Y, Zz = (np.arange(a, b, h, np.float32) for a, b in ((-self.w / 2 - 3, self.w / 2 + 3), (low, self.h + 3), (-depth / 2 - 2, depth / 2 + 3)))
        gx, gy = np.meshgrid(X, Y, indexing='ij')
        d2 = ndi.map_coordinates(self.d, [(self.oy - gy) * self.PX, (gx - self.ox) * self.PX], order=1, mode='nearest') - fat
        P = np.stack(np.meshgrid(X, Y, Zz, indexing='ij'), -1)
        u, v = d2[..., None] + r, np.abs(Zz)[None, None] - depth / 2 + r
        d = np.minimum(np.maximum(u, v), 0) + np.hypot(np.maximum(u, 0), np.maximum(v, 0)) - r
        for x, R, L in drips:  # a tapering string of slime with a drop at its end
            t = np.clip((2.5 - P[..., 1]) / (L + 2.5), 0, 1)
            axis = np.stack([np.full_like(t, x), 2.5 - t * (L + 2.5), depth * 0.16 + 0 * t], -1)
            d = melt(d, np.linalg.norm(P - axis, axis=-1) - R * (1 - 0.5 * np.sin(np.minimum(t * 1.15, 1) * math.pi / 2)), 1.6)
            d = melt(d, np.linalg.norm(P - np.array([x, -L, depth * 0.18], np.float32), axis=-1) - R * 0.78, 1.2)
        for x, y, R in lumps:
            d = melt(d, np.linalg.norm((P - np.array([x, y, depth / 2 - 0.4], np.float32)) / np.array([1, 1, 0.62], np.float32), axis=-1) * 0.8 - R * 0.8, 1.0)
        for x, y, R in bites:
            d = -melt(-d, np.hypot(P[..., 0] - x, P[..., 1] - y) - R, 0.7)
        return surface(d, h, (X[0], Y[0], Zz[0]))


def head(kind='office'):
    """The walker's face, as an object of its own."""
    m = Model()
    sk = skin_mat('#a4e06c')
    zombie_head(m, sk, 'logo')
    eye(m, V(-4.0, 7.3, 1.4), 3.5, look=(0.1, 0.1), pr=0.4)
    eye(m, V(4.0, 7.6, 1.2), 2.8, look=(-0.12, 0.12), pr=0.42)
    maw(m, 8.0, -4.9, 5.0, 2.5, 1.7, (4, 2), 'mawlogo', tongue='#e0637e')
    hair(m, 'logo', '#5a3a26', (V(0, -1.6, 4.4), (9.9, 8.6, 6.6)), [(-5.6, 3.4, 7.0, 4.6, -0.55, 0.75, 3.0), (-1.2, 4.6, 8.0, 5.0, -0.1, 0.8, 3.2), (3.6, 4.0, 7.6, 4.8, 0.4, 0.75, 3.0), (7.0, 1.6, 5.6, 4.4, 0.95, 0.35, 2.7),
                                                             (-8.2, 0.4, 4.4, 4.4, -0.95, 0.2, 2.7), (-3.4, 0, 9.4, 4.6, -0.5, 0.2, 3.0), (2.2, 0.4, 9.8, 5.0, 0.25, 0.2, 3.1), (6.0, -1.0, 8.0, 4.4, 0.8, 0.1, 2.8)])
    scar(m, V(4.4, 7.9, 6.6), V(8.2, 5.4, 4.6), 3, 0.34)
    return m


def side_view(a, k, x, y, z, mirror=False):
    """A weapon (forward = barrel) seen from the side, pointing at angle `a`, `k` times its size."""
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    M = Matrix(((0, -c, -s, 0), (0, -s, c, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))
    return T(x, y, z) @ (Matrix.Diagonal((-1, 1, 1, 1)) if mirror else Matrix.Identity(4)) @ M @ S(k)


def logo(ttf):
    m = Model()
    rng = random.Random(4)
    # weapons crossed behind the title
    bat, axe = Model(), Model()
    W.bat(bat)
    W.axe(axe)
    m.merge(bat, side_view(58, 3.1, 14, -1, -15, True))
    m.merge(axe, side_view(57, 3.0, 5, 6, -13))

    # ZOMBIE: rotting, dripping letters with a head for the O
    skin = mat('#8fd84a', rough=0.36, spec=0.55, mottle=0.35, mottle_scale=0.12, ao=0.5, ao_dist=5, wear=0.25)
    word, gap = 'ZOMBIE', -0.9
    glyphs = [Glyph(ttf, c, 39) for c in word]
    widths = [22.4 if c == 'O' else g.w for c, g in zip(word, glyphs)]
    x = -(sum(widths) + gap * (len(word) - 1)) / 2
    turn = [5, 0, 2.5, -2, 3, -6]
    lift = [-2.2, 1.2, 1.8, 2.2, 0.6, -2.4]
    bites = {0: [(9.8, 28.4, 3.6), (6.0, 30.4, 2.6)], 5: [(9.4, 1.0, 3.3), (9.8, 5.2, 2.0)], 3: [(-11.4, 15.0, 2.6)]}
    drips = {0: [(-7, 2.6, 7), (1.5, 1.9, 3.4)], 2: [(-10.4, 2.3, 5), (10.4, 2.6, 8)], 3: [(-4, 2.2, 6), (3.5, 1.7, 2.6)], 4: [(0, 2.6, 7.5)], 5: [(-5.5, 2.3, 5.5)]}
    for i, c in enumerate(word):
        w, g = widths[i], glyphs[i]
        M = T(x + w / 2, 12 + lift[i], 0.9 * (i % 2)) @ R('Z', turn[i])
        x += w + gap
        if c == 'O':
            m.merge(head(), M @ T(0, 13.2, 1.5) @ S(1.4) @ HEAD_UP @ R('X', -4))
            continue
        lumps = [(rng.uniform(-g.w / 2 + 3, g.w / 2 - 3), rng.uniform(5, g.h - 4), rng.uniform(1.0, 1.9)) for k in range(4)]
        m.add(g.mesh(9.5, 2.2, 0.3, drips.get(i, ()), [q for q in lumps if g.inside(*q)], bites.get(i, ())), skin, M, 'Z%d' % i)
    # stitches across the M and the first Z
    for (cx, cy, a, n) in ((0.6, 32.4, 14, 4), (-46.0, 24.0, 40, 3)):
        d, q = Vector((math.cos(math.radians(a)), math.sin(math.radians(a)), 0)), Vector((-math.sin(math.radians(a)), math.cos(math.radians(a)), 0))
        c0 = Vector((cx, cy, 5.2))
        ink = mat('#3b2c33', ao=0, rough=0.7)
        m.limb(c0 - d * (n * 1.35), c0 + d * (n * 1.35), 0.42, 0.42, ink, '~st')
        for k in range(n):
            p = c0 + d * ((k - (n - 1) / 2) * 2.3)
            m.limb(p - q * 1.7, p + q * 1.7, 0.42, 0.42, ink, '~st')

    # DEFENSE: golden letters on a sign of planks
    m.push(T(0, -8.6, -4) @ R('Z', -1.5))
    for k, (y, dx) in enumerate(((8.0, 0.8), (-0.4, -1.2))):
        m.box((dx, y, -4.5), (112 - k * 3, 8.6, 4.0), B.wood('#a8703c' if k else '#b87d45', 'x'), 1.0, None, 'plank%d' % k)
    iron = B.stone('#5b687c', metal=0.5, rough=0.35, wear=0.5)
    for s in (-1, 1):
        m.box((s * 51.5, 3.8, -3.6), (6.4, 20.5, 5.2), iron, 0.9, None, 'band%d' % s)
        for y in (11.0, -3.6):
            m.ball((s * 51.5, y, -0.7), (1.5, 1.5, 0.9), mat('#c9d5e6', metal=0.5, rough=0.25), '~bolt')
    gold = mat('#ffc935', rough=0.28, metal=0.15, spec=0.75, ao=0.45, ao_dist=3.5, wear=0.3)
    word, gap = 'DEFENSE', 0.7
    glyphs = [Glyph(ttf, c, 23) for c in word]
    x = -(sum(g.w for g in glyphs) + gap * (len(word) - 1)) / 2
    for i, g in enumerate(glyphs):
        m.add(g.mesh(5.6, 1.15, 0.2), gold, T(x + g.w / 2, -4.6, 0.6) @ R('Z', (1.5, -1, 1, -1.5, 1, -1, 1.5)[i]), 'D%d' % i)
        x += g.w + gap
    m.pop()
    return m


def icon(font):
    m = Model()
    m.merge(head(), S(1.0) @ HEAD_UP @ R('X', -5))
    return m


def burst(n):
    """The burst of light behind the head."""
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float32) / n - 0.5
    r, a = np.hypot(xx, yy - 0.04), np.arctan2(yy - 0.04, xx)
    c = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32)
    t = np.clip(r / 0.7, 0, 1)[..., None]
    col = c('#ffd45a') * (1 - t) ** 2 + c('#ff8a2e') * 2 * t * (1 - t) + c('#c9303c') * t ** 2
    ray = np.clip(np.sin(a * 11 + 0.4) * 6 * np.clip(r * 3, 0.2, 1) + 0.5, 0, 1)[..., None]
    return Image.fromarray(np.clip(col * (1 + 0.10 * ray - 0.03), 0, 255).astype(np.uint8)).convert('RGBA')


def put_head(img, head, part):
    """The head with its shadow in the middle of a square picture, `part` of its width."""
    n = img.width
    h = head.crop(head.getbbox())
    w = round(n * part)
    h = h.resize((w, round(h.height * w / h.width)), Image.LANCZOS)
    sh = Image.new('RGBA', img.size)
    at = ((n - w) // 2, round(n * 0.53 - h.height / 2))
    sh.paste((60, 10, 20, 150), (at[0], at[1] + round(n * 0.03)), h.getchannel('A'))
    img.alpha_composite(sh.filter(ImageFilter.GaussianBlur(n * 0.014)))
    img.alpha_composite(h, at)
    return img


def app_icon(head, size, margin=0.0):
    """The app icon: the head in front of a burst of light. `margin`: extra room for launchers that crop to a shape."""
    return put_head(burst(size * 2), head, 0.92 - margin).convert('RGB').resize((size, size), Image.LANCZOS)


def light():
    world_light(('#dbe8ff', 0.85), ('#a9b07a', 0.5))
    sun((0.42, 0.55, -0.95), 3.0, '#fff2dc', 9)
    sun((-0.7, -0.75, -0.35), 1.2, '#bcd4ff', 10)
    sun((0.75, -0.75, -0.35), 0.9, '#ffe3b8', 10)


JOBS = {'logo': (logo, 144, 92, 8.0, 24, dict(inner=0.95, outer=2.0, thin=0.55, crease=0)), 'icon': (icon, 34, 34, 34.0, 32, dict(inner=0.42, outer=0.72, thin=0.24, crease=0))}

if __name__ == '__main__':
    ttf, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    for name in sys.argv[3:] or JOBS:
        fn, cw, ch, ppu, samples, ink = JOBS[name]
        kit.reset()
        light()
        fn(ttf).place(0, 0, cw, ch, 0, base=ch / 2, pre=R('X', 90 - ELEV - TILT) @ T(0, -20 if name == 'logo' else 0, 0))
        p = os.path.join(out, '_%s.exr' % name)
        render_grid(p, 1, 1, cw, ch, ppu, samples=samples)
        img, _ = post.process(p, ppu, **ink)
        os.remove(p)
        post.to_image(img).save(os.path.join(out, name + '.png'))
        print(name, img.shape, flush=True)
    h = Image.open(os.path.join(out, 'icon.png'))
    for f, size, margin in (('icon-512', 512, 0), ('icon-192', 192, 0), ('maskable-512', 512, 0.2), ('maskable-192', 192, 0.2), ('apple-touch-icon', 180, 0.06)):
        app_icon(h, size, margin).save(os.path.join(out, f + '.png'), optimize=True)
