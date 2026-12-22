"""
Frames for the interface, rendered like everything else in the game: steel plates, glossy buttons,
weapon slots and bars. The stylesheet stretches them with `border-image` (nine slices), so every part
is even along its edges and keeps its details in the corners.
ui_kit.py <out dir> [name ...]   ->  <name>.webp, 3 pixels per CSS pixel

Here x is right, y up and z towards the viewer. One unit is one CSS pixel.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import buildings as B
import kit
import post
from kit import *

PPU, SS = 3, 2  # pixels per unit in the finished file, and how much finer it is rendered


def outline(w, h, r, n=10):
    pts = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((sx * (w / 2 - r) + r * math.cos(a), sy * (h / 2 - r) + r * math.sin(a)))
    return pts


def loft(w, h, r, prof, cap=True):
    """A rounded rectangle whose edge follows `prof`: (distance from the rim, height), from outside in."""
    def f():
        rings = [outline(w - 2 * d, h - 2 * d, max(r - d, 0.5)) for d, _ in prof]
        n = len(rings[0])
        vs = [(x, y, z) for ring, (_, z) in zip(rings, prof) for x, y in ring]
        fs = [(j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i) for j in range(len(prof) - 1) for i in range(n)]
        if cap:
            fs.append(tuple(range((len(prof) - 1) * n, len(prof) * n)))
        return kit._pydata(vs, fs)
    return kit._cache(('loft', w, h, r, tuple(prof), cap), f)


def bump(d0, z0, d1, z1, up, n=8):
    """Points of a rounded ridge from (d0, z0) to (d1, z1) that rises `up` above the line between them."""
    return [(d0 + (d1 - d0) * (0.5 - 0.5 * math.cos(math.pi * i / n)), z0 + (z1 - z0) * i / n + up * math.sin(math.pi * i / n)) for i in range(n + 1)]


def screw(m, x, y, z, r=2.5, a=35):
    m.cyl((x, y, z - 1), (x, y, z + 0.5), r + 1.1, r + 1.1, mat('#1d2738', ao=0.2), 0.2, '~hole', 24)
    m.ball((x, y, z + 0.4), (r, r, r * 0.62), mat('#a9bbd4', metal=0.4, rough=0.3, spec=0.6, ao=0.2), '~screw')
    m.box((x, y, z + r * 0.62 + 0.2), (r * 1.5, 0.75, 0.6), mat('#3a475e', ao=0), 0.1, R('Z', a), '~screw')


def plate(m, w, h, r, rim, screws=0, floor='#222d42', edge='#44587a', z=0.0):
    e = mat(edge, rough=0.42, metal=0.25, spec=0.5, ao=0.25, ao_dist=3)
    m.add(loft(w, h, r, [(0, -1), (0, 1.4)] + bump(0, 1.6, rim, 0.6, 2.3) + [(rim, -0.6), (rim + 0.3, -0.6)], cap=False), e, T(0, 0, z), 'rim')
    m.add(loft(w - 2 * rim + 1, h - 2 * rim + 1, max(r - rim, 1), [(0, -0.6), (0.6, -0.6)]), mat(floor, rough=0.7, spec=0.2, ao=0.35, ao_dist=5), T(0, 0, z), 'floor')
    if screws:
        for i, (sx, sy) in enumerate(((-1, 1), (1, 1), (-1, -1), (1, -1))):
            screw(m, sx * (w / 2 - screws), sy * (h / 2 - screws), z, 2.3, (35, 80, -20, 10)[i])


def button(m, w, h, r, color, deep=12, z=0.0, lip=0.62):
    """A fat key; `lip` is how much darker its side is. (`shine` paints the reflection on it.)"""
    side = mat(kit.dark(color, 1 - lip), rough=0.45, spec=0.4, ao=0)
    top = mat(color, rough=0.32, spec=0.55, coat=0.35, ao=0)
    m.add(loft(w, h, r, [(0, 0), (0, deep - 2.4), (0.15, deep - 1.6)], cap=False), side, T(0, 0, z), 'key')
    m.add(loft(w, h, r, [(0.1, deep - 1.7), (0.5, deep - 0.8), (1.3, deep), (2.6, deep + 0.6), (4.6, deep + 0.9), (7, deep + 1.0), (7.4, deep + 1.0)]), top, T(0, 0, z), 'key')


GREEN, GOLD, RED, BLUE, SLATE, IVORY = '#5fcb38', '#ffb91f', '#f0424e', '#3fa4f0', '#51688c', '#eef3fa'
KEYS = {'green': GREEN, 'gold': GOLD, 'red': RED, 'blue': BLUE, 'slate': SLATE}


def key(color):
    def f():
        m = Model()
        button(m, 68, 52, 14, color)
        return m
    return f


def round_key(color):
    def f():
        m = Model()
        button(m, 64, 64, 31.9, color, 11)
        return m
    return f


def panel():
    m = Model()
    plate(m, 104, 104, 18, 6.6, 14.5)
    return m


def card():
    m = Model()
    plate(m, 60, 60, 13, 4.2, 0, '#2a374f', '#465b7d')
    return m


def hud():
    m = Model()
    plate(m, 60, 60, 14, 4.0, 0, '#1f2a3d', '#3c4e6c')
    return m


def hud_boss():
    m = Model()
    plate(m, 60, 60, 14, 4.0, 0, '#31203f', '#b04cf0')
    return m


def card_on():
    m = Model()
    m.add(loft(60, 60, 13, [(0, -1), (0, 1.8)] + bump(0, 2.0, 4.6, 0.6, 2.6) + [(4.6, -0.6), (4.9, -0.6)], cap=False), mat('#ffc12e', rough=0.28, metal=0.15, spec=0.7, ao=0.1, coat=0.4), None, 'rim')
    m.add(loft(51.8, 51.8, 8.6, [(0, -0.6), (0.6, -0.6)]), mat('#3a5072', rough=0.7, ao=0.35, ao_dist=5), None, 'floor')
    return m


def sign():
    """Two planks held together by iron bands: the heading of a panel."""
    m = Model()
    for k, (y, dx, w) in enumerate(((11.4, 0.6, 178), (-11.4, -0.8, 175))):
        m.box((dx, y, 2.0), (w, 22.2, 6.0), B.wood('#b06a28' if k else '#c47c30', 'x'), 1.4, None, 'plank%d' % k)
    iron = B.stone('#56657c', metal=0.5, rough=0.36, wear=0.4)
    for s in (-1, 1):
        m.box((s * 77.0, 0, 3.4), (11.5, 49.5, 7.6), iron, 1.5, None, 'band%d' % s)
        for y in (14.6, -14.6):
            m.ball((s * 77.0, y, 7.2), (2.6, 2.6, 1.7), mat('#c9d5e6', metal=0.5, rough=0.25, ao=0.2), '~bolt')
    return m


def slot(edge='#4b6082', floor='#1b2434'):
    def f():
        m = Model()
        plate(m, 56, 56, 12, 4.4, 0, floor, edge)
        return m
    return f


def chosen():
    m = Model()
    m.add(loft(56, 56, 12, [(0, -1), (0, 1.8)] + bump(0, 2.0, 4.6, 0.6, 2.6) + [(4.6, -0.6), (4.9, -0.6)], cap=False), mat('#ffc12e', rough=0.28, metal=0.15, spec=0.7, ao=0.1, coat=0.4), None, 'rim')
    m.add(loft(47.8, 47.8, 7.6, [(0, -0.6), (0.6, -0.6)]), mat('#8a5a1c', rough=0.7, ao=0.4, ao_dist=5), None, 'floor')
    return m


def bar():
    m = Model()
    m.add(loft(52, 20, 9.9, [(0, -1), (0, 0.8)] + bump(0, 1.0, 3.0, 0.2, 1.5) + [(3.0, -1.6), (3.3, -1.6)], cap=False), mat('#4b6082', rough=0.4, metal=0.25, spec=0.5, ao=0.2), None, 'rim')
    m.add(loft(46.6, 14.6, 7.2, [(0, -1.6), (0.5, -1.6)]), mat('#141c2a', rough=0.8, ao=0.4, ao_dist=3), None, 'floor')
    return m


STRIPE = 24.0  # one yellow and one black stripe of the PLAY button's base, along x


def play(color=GREEN):
    """The big button on a hazard-striped steel base. Its long edges repeat every STRIPE units."""
    m = Model()
    w, h = 72 + STRIPE * 2, 84
    base = mat('#ffc22e', rough=0.45, metal=0.1, spec=0.45, ao=0.35, ao_dist=4, mask='metal')
    m.add(loft(w, h, 18, [(0, 0), (0, 4.0), (0.4, 5.0), (1.6, 5.6), (3.4, 5.8), (9, 5.8), (9.4, 5.8)]), base, None, 'base')
    button(m, w - 17, h - 21, 13, color, 13, 4.0)
    return m


def plane(img):
    """Unit coordinates of every pixel: x right and y down from the picture's middle."""
    yy, xx = np.mgrid[0:img.shape[0], 0:img.shape[1]].astype(np.float32)
    return (xx + 0.5 - img.shape[1] / 2) / (PPU * SS), (yy + 0.5 - img.shape[0] / 2) / (PPU * SS)


def box_mask(x, y, cx, cy, w, h, r, soft=0.35):
    """1 inside a rounded box, fading over `soft` units."""
    u, v = np.abs(x - cx) - w / 2 + r, np.abs(y - cy) - h / 2 + r
    d = np.minimum(np.maximum(u, v), 0) + np.hypot(np.maximum(u, 0), np.maximum(v, 0)) - r
    return np.clip(0.5 - d / soft, 0, 1)


def shine(img, tilt, w, h, z, band=11.0, r=5.5, inset=4.6, round_=False):
    """The key's face gets lighter towards its top, with a soft reflection along the upper edge."""
    x, y = plane(img)
    c, s = math.cos(math.radians(tilt)), math.sin(math.radians(tilt))
    top, low = -(h / 2 * c + z * s), h / 2 * c - z * s
    face = box_mask(x, y, 0, (top + low) / 2, w - 5, low - top - 5, (w - 5) / 2 if round_ else 11, 3.0)
    t = np.clip((y - top) / (low - top), 0, 1)
    k = (face * (0.09 - 0.17 * t))[..., None]
    img[..., :3] = np.where(k > 0, img[..., :3] + (1 - img[..., :3]) * k, img[..., :3] * (1 + k))
    if round_:  # an oval one on a round key
        g = np.clip((1 - np.hypot(x / (w * 0.35), (y - top - inset - band / 2) / (band / 2))) * band * 0.9, 0, 1)
    else:
        g = box_mask(x, y, 0, top + inset + band / 2, w - inset * 2 - 3, band, min(r, band / 2), 0.6)
    a = np.clip(1 - (y - top - inset) / band, 0, 1)
    k = (g * (0.10 + 0.42 * a))[..., None]
    img[..., :3] = img[..., :3] + (1 - img[..., :3]) * k
    return img


def hazard(img, masks):
    """Black stripes over the yellow base, seamless from one repeat to the next."""
    x, y = plane(img)
    t = ((x - y * 0.9) / STRIPE) % 1.0
    s = np.clip((0.25 - np.abs(t - 0.5)) * STRIPE / 0.4 + 0.5, 0, 1)[..., None] * masks['metal'][..., None]
    img[..., :3] = img[..., :3] * (1 - s) + (img[..., :3] * 0.10 + np.array([0.085, 0.095, 0.13], np.float32)) * s
    return img


def light():
    world_light(('#e6efff', 0.8), ('#9fb0c8', 0.55))
    sun((0.35, -0.75, -1.1), 2.2, '#fff4e0', 8)  # from above, a little left
    sun((-0.6, 0.7, -0.5), 0.5, '#bcd4ff', 12)


# name: (model, cell width, cell height, tilt, ink width)
JOBS = {
    'panel': (panel, 110, 110, 0, 1.9), 'sign': (sign, 188, 60, 8, 1.9), 'card': (card, 65, 65, 0, 1.7), 'card_on': (card_on, 65, 65, 0, 1.7), 'hud': (hud, 65, 65, 0, 1.7), 'hud_boss': (hud_boss, 65, 65, 0, 1.7),
    'slot': (slot(), 61, 61, 0, 1.6), 'slot_tool': (slot('#4f7a4a', '#1f3224'), 61, 61, 0, 1.6), 'slot_on': (chosen, 61, 61, 0, 1.7),
    'bar': (bar, 56, 24, 0, 1.4), 'play': (play, 126, 90, 18, 2.2), 'play_ranked': (lambda: play('#a052ee'), 126, 90, 18, 2.2),
    **{'btn_' + k: (key(c), 74, 60, 21, 1.8) for k, c in KEYS.items()},
    **{'round_' + k: (round_key(c), 70, 72, 21, 2.0) for k, c in {**KEYS, 'ivory': IVORY}.items()},
}

if __name__ == '__main__':
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    for name in sys.argv[2:] or JOBS:
        fn, cw, ch, tilt, ink = JOBS[name]
        kit.reset()
        light()
        fn().place(0, 0, cw, ch, 0, base=ch / 2, pre=R('X', 90 - kit.ELEV - tilt))
        p = os.path.join(out, '_%s.exr' % name)
        render_grid(p, 1, 1, cw, ch, PPU * SS, samples=12)
        img, masks = post.process(p, PPU * SS, inner=1.1, outer=ink, thin=0.5, crease=0, depth_edge=99, masks=('metal',), saturation=1.22 if name == 'sign' else 1.08, contrast=1.03)
        os.remove(p)
        if name.startswith('play'):
            img = shine(hazard(img, masks), tilt, 72 + STRIPE * 2 - 17, 63, 18, 15.0, 7)
        elif name.startswith('btn_'):
            img = shine(img, tilt, 68, 52, 13)
        elif name.startswith('round_'):
            img = shine(img, tilt, 64, 64, 12, 21.0, 8, 4.0, True)
        elif name.startswith('hud'):  # only the rim: the see-through floor is plain CSS, so it has no joints
            img[..., 3] *= 1 - box_mask(*plane(img), 0, 0, 50.6, 50.6, 9.4, 0.5)
        im = post.scale(post.to_image(img), 1 / SS)
        if name.startswith('play'):  # the part between the corners is exactly three repeats wide
            im = im.crop((im.width // 2 - 187, im.getbbox()[1], im.width // 2 + 187, im.getbbox()[3]))
        else:
            im = im.crop(im.getbbox())
        im.save(os.path.join(out, name + '.webp'), quality=90, alpha_quality=96, method=6)
        if name in ('panel', 'card'):  # for boxes that stand on the bottom of the screen: no lower edge
            im.crop((0, 0, im.width, im.height // 2 + 12)).save(os.path.join(out, name + '_top.webp'), quality=90, alpha_quality=96, method=6)
        print(name, im.size, '%.1f KB' % (os.path.getsize(os.path.join(out, name + '.webp')) / 1024), flush=True)
