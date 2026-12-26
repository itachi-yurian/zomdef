"""
Bakes spritesheets.   bake.py <sheet> [<sheet> ...]      raw cells -> $ART_OUT/<sheet>.npz
Run pack.py afterwards to build the WebP atlases and their manifests.
"""
import math
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np

import kit
import post
from kit import *

OUT = os.environ.get('ART_OUT', '/tmp/art')
SAMPLES = int(os.environ.get('ART_SAMPLES', '16'))
PAGE_W, PAGE_H = (int(v) for v in os.environ.get('ART_PAGE', '1500x1200').split('x'))  # smaller pages take less memory
D9 = [90 - i * 22.5 for i in range(9)]  # facing the viewer, turning to the right, up to facing away; the rest is mirrored
D5 = D9[::2]


def trim(a, pad=1):
    ys, xs = np.where(a[..., 3] > 0.02)
    if len(ys) == 0:
        return 0, 0, 1, 1
    h, w = a.shape[:2]
    return max(0, xs.min() - pad), max(0, ys.min() - pad), min(w, xs.max() + 1 + pad), min(h, ys.max() + 1 + pad)


def bake(sheet):
    """
    sheet: dict(name, cells=[(key, fn(place))], cw, ch, base, ppu (final, high), low (final, low),
                light, masks, post={}), where fn(col, row) puts the model into the grid.
    """
    t0 = time.time()
    cw, ch, base = sheet['cw'], sheet['ch'], sheet['base']
    hi, lo = sheet.get('ppu', 2.0), sheet.get('low', 1.25)
    R0 = sheet.get('render', hi * 2)
    cells = sheet['cells']
    max_cols = max(1, int(PAGE_W // (cw * R0)))
    max_rows = max(1, int(PAGE_H // (ch * R0)))
    per = max_cols * max_rows
    out = {}
    index = []
    for b in range(0, len(cells), per):
        part = cells[b:b + per]
        cols = min(max_cols, len(part))
        rows = (len(part) + cols - 1) // cols
        kit.reset()
        sheet.get('light', character_light)()
        for i, (key, put) in enumerate(part):
            put(i % cols, i // cols)
        path = os.path.join(OUT, '_%s_%d.exr' % (sheet['name'], b))
        render_grid(path, cols, rows, cw, ch, R0, samples=sheet.get('samples', SAMPLES))
        img, masks = post.process(path, R0, masks=sheet.get('masks', ()), **sheet.get('post', {}))
        os.remove(path)
        CW, CH = round(cw * R0), round(ch * R0)
        for i, (key, put) in enumerate(part):
            x, y = (i % cols) * CW, (i // cols) * CH
            cell = img[y:y + CH, x:x + CW]
            if sheet.get('finish'):
                cell = sheet['finish'](key, cell.copy(), R0, cw)
            if sheet.get('glass') and key.startswith(sheet['glass']):
                cell = cell.copy()
                cell[..., 3] *= 1 - 0.62 * masks['blade'][y:y + CH, x:x + CW]
            rim = np.concatenate([cell[0, :, 3], cell[-1, :, 3], cell[:, 0, 3], cell[:, -1, 3]])
            if rim.max() > 0.2:
                print('CLIPPED', sheet['name'], key, flush=True)
            for tag, ppu in (('h', hi), ('l', lo)):
                if not ppu:
                    continue
                f = ppu / R0
                small = np.asarray(post.scale(post.to_image(cell), f), dtype=np.uint8)
                x0, y0, x1, y1 = trim(small.astype(np.float32) / 255)
                k = '%s|%s' % (tag, key)
                out[k] = small[y0:y1, x0:x1]
                out[k + '|a'] = np.array([cw / 2 * ppu - x0, (ch - base) * ppu - y0], dtype=np.float32)
                if masks and not sheet.get('glass'):
                    ids = np.zeros((CH, CW), dtype=np.float32)
                    best = np.full((CH, CW), 0.35, dtype=np.float32)
                    for mi, mn in enumerate(sheet['masks']):
                        mv = masks[mn][y:y + CH, x:x + CW]
                        hit = mv > best
                        ids[hit] = mi + 1
                        best = np.maximum(best, mv)
                    step = 1 / f
                    sy = np.clip(((np.arange(small.shape[0]) + 0.5) * step).astype(int), 0, CH - 1)
                    sx = np.clip(((np.arange(small.shape[1]) + 0.5) * step).astype(int), 0, CW - 1)
                    out[k + '|m'] = ids[np.ix_(sy, sx)][y0:y1, x0:x1].astype(np.uint8)
            index.append(key)
        print('%s %d/%d  %.0fs' % (sheet['name'], min(b + per, len(cells)), len(cells), time.time() - t0), flush=True)
    if sheet.get('shadow'):
        shadows(sheet, out)
    if sheet.get('pose'):
        out['pose'] = np.array(sheet['pose'], dtype=np.float32)
    dst = os.path.join(OUT, sheet['name'] + '.npz')
    np.savez_compressed(dst[:-4] + '.part.npz', index=np.array(index), hi=hi, lo=lo or 0, **out)
    os.replace(dst[:-4] + '.part.npz', dst)  # a killed bake never leaves half a file


def shadows(sheet, out):
    """What each model casts on the ground (sun and sky), as soft low-resolution alpha: '<key>#s'."""
    cw, ch, base = sheet['shadow']
    hi, lo = sheet.get('ppu', 2.0), sheet.get('low', 1.25)
    cells = [c for c in sheet['cells'] if not sheet.get('noshadow', lambda k: False)(c[0])]
    P1 = 2.0  # rendered at 2 px per unit, stored at half the sprite resolution
    cols = max(1, int(2600 // (cw * P1)))
    rows_max = max(1, int(2200 // (ch * P1)))
    per = cols * rows_max
    for b in range(0, len(cells), per):
        part = cells[b:b + per]
        n = min(cols, len(part))
        rows = (len(part) + n - 1) // n
        kit.reset()
        sheet.get('light', character_light)()
        kit.CELL[:] = [cw, ch, base]
        for i, (key, put) in enumerate(part):
            put(i % n, i // n)
        kit.CELL[:] = []
        path = os.path.join(OUT, '_%s_s%d.exr' % (sheet['name'], b))
        render_shadows(path, n, rows, cw, ch, P1, samples=20)
        A = np.clip(post.load(path)['Combined.A'], 0, 1)
        os.remove(path)
        CW, CH = round(cw * P1), round(ch * P1)
        for i, (key, put) in enumerate(part):
            x, y = (i % n) * CW, (i // n) * CH
            a = np.clip((A[y:y + CH, x:x + CW] - 0.03) / 0.9, 0, 1)
            cell = np.dstack([np.zeros((CH, CW, 3), np.float32), a])
            for tag, ppu in (('h', hi / 2), ('l', lo / 2)):
                small = np.asarray(post.scale(post.to_image(cell), ppu / P1), dtype=np.uint8)
                x0, y0, x1, y1 = trim(small.astype(np.float32) / 255, 1)
                k = '%s|%s#s' % (tag, key)
                out[k] = small[y0:y1, x0:x1]
                out[k + '|a'] = np.array([cw / 2 * ppu - x0, (ch - base) * ppu - y0], dtype=np.float32)


# ---- creatures -------------------------------------------------------------------------------------
SIZE = {'walker': 56, 'runner': 56, 'brute': 80, 'exploder': 64, 'crawler': 80, 'shielder': 64, 'splitter': 72, 'spitter': 60, 'screamer': 60, 'leaper': 94, 'raider': 64, 'boss': 152, 'freezer': 76, 'digger': 76, 'toxic': 68, 'drowned': 76, 'cinder': 80}
LOW = {'crawler': 0.38, 'leaper': 0.38, 'boss': 0.38}  # share of the cell below the ground point: long and lying bodies need more
ROOM = float(os.environ.get('ART_ROOM', '1'))  # more space around each body (cells are trimmed when packed, so it only costs time)
ATK_T = (0.18, 0.4, 0.56, 0.8)


def lying(name, C, k=1.0):
    """Falling and lying matrices for a body that tips over backwards."""
    if name == 'crawler':
        return [T(0, 0, 9) @ R('Y', 80) @ T(0, 0, -5), R('Y', 180) @ T(0, 0, -11)]
    if name == 'leaper':
        return [T(0, 0, 13) @ R('Y', 80) @ T(0, 0, -7), R('Y', 180) @ T(0, 0, -17)]
    back = {'brute': 9, 'exploder': 10, 'splitter': 10, 'boss': 17}.get(name, 6)
    half = {'brute': 17, 'boss': 45}.get(name, 15)
    return [T(0, -half * 0.55, back * 0.9) @ R('X', -48), T(0, -half, back) @ R('X', -84)]


def creature(name, look):
    if name == 'boss':
        import bosses as mod
    elif name == 'raider':
        import raiders as mod
    else:
        import zombies as mod
    fn = mod.TYPES[name][0]
    C = SIZE[name] * ROOM
    base = C * (max(0.36, LOW.get(name, 0.25)) if ROOM > 1 else LOW.get(name, 0.25))
    cells = []

    def add(key, anim, t, deg, pre=None):
        def put(col, row):
            fn(look, anim, t).place(col, row, C, C, yaw_for_screen_angle(math.radians(deg)), base=base, pre=pre)
        cells.append((key, put))
    for i, d in enumerate(D9):
        for f in range(8):
            add('walk/%d/%d' % (i, f), 'walk', f / 8, d)
    for i, d in enumerate(D9):
        for f, t in enumerate(ATK_T):
            add('attack/%d/%d' % (i, f), 'attack', t, d)
    if name == 'boss':
        for i, d in enumerate(D9):
            for f, t in enumerate((0.35, 0.8, 1.0)):
                add('cast/%d/%d' % (i, f), 'cast', t, d)
        if look == 1:
            for i, d in enumerate(D9):
                for f in range(8):
                    add('charge/%d/%d' % (i, f), 'charge', f / 8, d)
    for i, d in enumerate(D5):
        for f, pre in enumerate(lying(name, C)):
            add('dead/%d/%d' % (i, f), 'dead', 0, d, pre)
    s = dict(name='z_%s_%d' % (name, look), cells=cells, cw=C, ch=C, base=base, ppu=2.0, low=1.25)
    if name == 'boss':
        s.update(ppu=1.5, low=1.0, render=3.0, post=dict(inner=0.95, outer=1.5, thin=0.5))
    return s


LOOKS = {'walker': 4, 'runner': 3, 'brute': 2, 'exploder': 2, 'crawler': 2, 'shielder': 2, 'splitter': 2, 'spitter': 2, 'screamer': 2, 'leaper': 2, 'raider': 3, 'boss': 7, 'freezer': 2, 'digger': 2, 'toxic': 2, 'drowned': 2, 'cinder': 2}


def sheets():
    s = {}
    for n, c in LOOKS.items():
        for i in range(c):
            s['z_%s_%d' % (n, i)] = lambda n=n, i=i: creature(n, i)
    import emotes
    import sheets_extra
    import sheets_themes
    import sheets_world
    import trails
    s.update(sheets_extra.sheets())
    s.update(sheets_world.sheets())
    s.update(sheets_themes.sheets())
    s.update({'e_' + n: lambda n=n: emotes.strip(n) for n in emotes.MOVES})
    s['fx_trail'] = trails.sheet
    return s


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    S = sheets()
    for n in sys.argv[1:]:
        merge = '!' in n  # sheet!key,key bakes those cells again and puts them into the finished sheet
        n, _, only = n.replace('!', ':').partition(':')  # sheet:key,key bakes just those cells (for a quick look)
        names = [k for k in S if k == n or (n.endswith('*') and k.startswith(n[:-1]))]
        if not names:
            print('no such sheet:', n)
        for k in names:
            s = S[k]()
            if only:
                want = only.split(',')  # 'dead', 'walk/2' or 'attack/5/3'
                s['cells'] = [c for c in s['cells'] if any((c[0] + '/').startswith(w + '/') for w in want)]
                s['name'] += '_part'
            bake(s)
            if merge:
                part, whole = (os.path.join(OUT, x + '.npz') for x in (s['name'], k))
                old, new = dict(np.load(whole)), np.load(part)
                old.update({x: new[x] for x in new.files if '|' in x})
                old['index'] = np.array(list(old['index']) + [x for x in new['index'] if x not in old['index']])
                np.savez_compressed(whole[:-4] + '.part.npz', **old)
                os.replace(whole[:-4] + '.part.npz', whole)
                os.remove(part)
