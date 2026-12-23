"""
Packs baked cells into WebP atlases.   pack.py <raw dir> <out dir> [sheet ... | icons | keys]    pack.py <png dir> <out dir> textures
For each sheet and resolution (h = 2 px per unit, l = phones):  <out>/<h|l>/<sheet>.webp  (+ <sheet>.m.webp with region ids)
and an entry in <out>/<h|l>.json:  { s: px per unit, a: [[anim, dirs, frames]...] or n: [names], f: [x, y, w, h, ax*8, ay*8, ...] }
Moves (e_<name>, see emotes.py) also have p: [x, y, roll, look, mood ...], where the head goes in every frame.
`keys`: the sheet e_key, one frame of every move for the buttons and lists, made from the strips.
"""
import glob
import json
import os
import re
import sys

import numpy as np
from PIL import Image

PAD = 2
QUALITY = {'h': 82, 'l': 82}
IDS = 40  # region id 1..6 is stored as red = id * 40
SHADOW = (10, 24, 40)
ICON, ICON_COLS = 112, 9  # the UI icons are a plain grid, so CSS can use them too


# the frame of every move that says most
KEYS = dict(wave=8, cheer=8, groove=0, laugh=2, clap=2, salute=6, shrug=8, cry=3, flex=6, bow=4, sit=0, twist=2, pushups=0, robot=2, zombie_shuffle=8, squat_kicks=2, disco=0, juggle=2, kata=16,
            guitar_solo=16, pirouette=4, dj_set=0, champion=2, popcorn=0, maracas=0, lasso=0, chicken=6, ice_dance=6, big_heart=0, lucky_jig=4, bunny_hop=8, bee_dance=4, surf=4, heave_ho=0,
            front_crawl=6, rope_skip=0, rattle_bones=0, rake_waltz=2, sleigh_bells=2)


def shelves(sizes, W):
    """Skyline packing: returns positions and the used height."""
    order = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0]))
    sky = [(0, 0, W)]  # x, y, width
    pos = [None] * len(sizes)
    H = 0
    for i in order:
        w, h = sizes[i][0] + PAD, sizes[i][1] + PAD
        best = None
        for k in range(len(sky)):
            x = sky[k][0]
            if x + w > W:
                break
            y, left, j = 0, w, k
            while left > 0:
                y = max(y, sky[j][1])
                left -= sky[j][2]
                j += 1
            if best is None or y + h < best[0] or (y + h == best[0] and x < best[1]):
                best = (y + h, x, y, k)
        _, x, y, k = best
        pos[i] = (x, y)
        H = max(H, y + h)
        new, end = [(x, y + h, w)], x + w
        rest = []
        for (sx, sy, sw) in sky:
            if sx + sw <= x or sx >= end:
                rest.append((sx, sy, sw))
                continue
            if sx < x:
                rest.append((sx, sy, x - sx))
            if sx + sw > end:
                rest.append((end, sy, sx + sw - end))
        sky = sorted(rest + new)
        merged = [sky[0]]
        for s in sky[1:]:
            p = merged[-1]
            if p[1] == s[1] and p[0] + p[2] == s[0]:
                merged[-1] = (p[0], p[1], p[2] + s[2])
            else:
                merged.append(s)
        sky = merged
    return pos, H


def pack(sizes):
    area = sum((w + PAD) * (h + PAD) for w, h in sizes)
    best = None
    lo = max(w for w, _ in sizes) + PAD
    for W in sorted({max(lo, int(area ** 0.5 * k)) for k in (0.9, 1.0, 1.1, 1.25, 1.4)}):
        W = min(4096, (W + 7) // 8 * 8)
        pos, H = shelves(sizes, W)
        if best is None or W * H < best[0]:
            best = (W * H, W, H, pos)
    return best[1], best[2], best[3]


def anims(index):
    """['walk/0/0', 'walk/0/1', ...] -> [['walk', 9, 8], ...] when the keys are complete runs, else None."""
    out, i = [], 0
    while i < len(index):
        m = re.fullmatch(r'(\w+)/(\d+)/(\d+)', index[i])
        if not m or m[2] != '0' or m[3] != '0':
            return None
        name, j = m[1], i
        dirs = frames = 0
        while j < len(index) and (q := re.fullmatch(r'(\w+)/(\d+)/(\d+)', index[j])) and q[1] == name:
            dirs, frames = max(dirs, int(q[2]) + 1), max(frames, int(q[3]) + 1)
            j += 1
        if dirs * frames != j - i:
            return None
        out.append([name, dirs, frames])
        i = j
    return out


def poses(d):
    """Rounded, whole numbers without a point: this goes to every phone."""
    out = [round(float(v), 1) for v in np.asarray(d['pose']).reshape(-1)]
    return [int(v) if v == int(v) else v for v in out]


def keys(raw):
    """The key frame of every move as one sheet: b/<name> and f/<name>, and where the head goes."""
    out, index, pose = {}, [], []
    for name, i in KEYS.items():
        d = np.load(os.path.join(raw, 'e_%s.npz' % name))
        pose.append(d['pose'][i])
        out['hi'], out['lo'] = d['hi'], d['lo']
        for part in 'bf':
            index.append('%s/%s' % (part, name))
            for tag in 'hl':
                for x in ('', '|m', '|a'):
                    if '%s|%s/0/%d%s' % (tag, part, i, x) in d:
                        out['%s|%s%s' % (tag, index[-1], x)] = d['%s|%s/0/%d%s' % (tag, part, i, x)]
    return {**out, 'index': index, 'pose': np.array(pose)}


def run(raw, out, name):
    d = keys(raw) if name == 'e_key' else np.load(os.path.join(raw, name + '.npz'))
    index = [str(k) for k in d['index']]
    index += [k + '#s' for k in index if 'h|' + k + '#s' in d]
    res = {}
    for tag in ('h', 'l'):
        cells = [d['%s|%s' % (tag, k)] for k in index]
        W, H, pos = pack([(c.shape[1], c.shape[0]) for c in cells])
        img = np.zeros((H, W, 4), np.uint8)
        masked = '%s|%s|m' % (tag, index[0]) in d
        ids = np.zeros((H, W), np.uint8)
        f = []
        for k, c, (x, y) in zip(index, cells, pos):
            h, w = c.shape[:2]
            if k.endswith('#s'):  # shadows: one flat colour, only their alpha matters
                c = c.copy()
                c[..., :3] = SHADOW
            img[y:y + h, x:x + w] = c
            ax, ay = d['%s|%s|a' % (tag, k)]
            f += [x, y, w, h, int(round(float(ax) * 8)), int(round(float(ay) * 8))]
            if masked and '%s|%s|m' % (tag, k) in d:
                ids[y:y + h, x:x + w] = d['%s|%s|m' % (tag, k)]
        os.makedirs(os.path.join(out, tag), exist_ok=True)
        p = os.path.join(out, tag, name + '.webp')
        Image.fromarray(img, 'RGBA').save(p, quality=QUALITY[tag], alpha_quality=88, method=6)
        size = os.path.getsize(p)
        e = {'s': float(d['hi'] if tag == 'h' else d['lo'])}
        e['s'] = int(e['s']) if e['s'] == int(e['s']) else e['s']
        a = anims(index)
        if a:
            e['a'] = a
        else:
            e['n'] = index
        e['f'] = f
        if 'pose' in d:
            e['p'] = poses(d)
        if masked:
            e['m'] = 1
            q = os.path.join(out, tag, name + '.m.webp')
            Image.fromarray(ids * IDS, 'L').convert('RGB').save(q, lossless=True, method=6)
            size += os.path.getsize(q)
        res[tag] = e
        print('%s %s %dx%d  %.0f KB  %.1f MB decoded  fill %.0f%%' % (name, tag, W, H, size / 1024, W * H * 4 / 1e6, 100 * sum(c.shape[0] * c.shape[1] for c in cells) / W / H), flush=True)
    return res


def icon_grid(raw, out):
    """ui_icons -> <out>/icons.webp (a grid) and <out>/icons.json (names in grid order)."""
    d = np.load(os.path.join(raw, 'ui_icons.npz'))
    index = [str(k) for k in d['index']]
    rows = -(-len(index) // ICON_COLS)
    grid = Image.new('RGBA', (ICON_COLS * ICON, rows * ICON))
    for i, k in enumerate(index):
        im = Image.fromarray(d['h|' + k])
        f = min(1, (ICON - 4) / max(im.size))
        im = im.resize((max(1, round(im.width * f)), max(1, round(im.height * f))), Image.LANCZOS)
        grid.alpha_composite(im, (i % ICON_COLS * ICON + (ICON - im.width) // 2, i // ICON_COLS * ICON + (ICON - im.height) // 2))
    p = os.path.join(out, 'icons.webp')
    grid.save(p, quality=86, alpha_quality=92, method=6)
    json.dump({'cols': ICON_COLS, 'rows': rows, 'names': index}, open(os.path.join(out, 'icons.json'), 'w'), separators=(',', ':'))
    print('icons %dx%d  %.0f KB' % (grid.width, grid.height, os.path.getsize(p) / 1024))


def textures(src, out):
    """Seamless ground textures (1024 px = 512 units) -> <out>/<h|l>/t_<name>.webp"""
    for p in sorted(glob.glob(os.path.join(src, '*.png'))):
        im, name = Image.open(p).convert('RGB'), os.path.basename(p)[:-4]
        for tag, size in (('h', 1024), ('l', 640)):
            os.makedirs(os.path.join(out, tag), exist_ok=True)
            q = os.path.join(out, tag, 't_%s.webp' % name)
            im.resize((size, size), Image.LANCZOS).save(q, quality=80 if tag == 'h' else 78, method=6)
            print('t_%s %s %.0f KB' % (name, tag, os.path.getsize(q) / 1024))


if __name__ == '__main__':
    raw, out = sys.argv[1:3]
    if len(sys.argv) > 3 and sys.argv[3] == 'icons':
        icon_grid(raw, out)
        sys.exit()
    if len(sys.argv) > 3 and sys.argv[3] == 'textures':  # <raw dir> is the folder with the PNGs here
        textures(raw, out)
        sys.exit()
    names = ['e_key' if n == 'keys' else n for n in sys.argv[3:]] or sorted(os.path.basename(p)[:-4] for p in glob.glob(os.path.join(raw, '*.npz')) if 'ui_icons' not in p) + ['e_key']
    man = {}
    for tag in ('h', 'l'):
        p = os.path.join(out, tag + '.json')
        man[tag] = json.load(open(p)) if os.path.exists(p) else {}
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as ex:
        for n, r in zip(names, ex.map(run, [raw] * len(names), [out] * len(names), names)):
            for tag in r:
                man[tag][n] = r[tag]
    for tag in man:
        with open(os.path.join(out, tag + '.json'), 'w') as f:
            json.dump(dict(sorted(man[tag].items())), f, separators=(',', ':'))
