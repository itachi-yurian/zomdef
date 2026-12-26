"""
Turns raw multilayer renders into finished sprites: grading, comic ink lines, outline, slicing.
"""
import numpy as np
import OpenEXR
from PIL import Image
from scipy import ndimage as ndi

INK = np.array([0x1a, 0x20, 0x33], dtype=np.float32) / 255


def load(path):
    with OpenEXR.File(path, separate_channels=True) as f:
        ch = f.channels()
        out = {k.split('.', 1)[1] if '.' in k else k: np.asarray(c.pixels, dtype=np.float32) for k, c in ch.items()}
    return out


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def grade(rgb, exposure=1.0, saturation=1.14, contrast=1.06, shoulder=0.72):
    x = rgb * exposure
    hi = x > shoulder  # roll off highlights instead of clipping them
    x = np.where(hi, shoulder + (1 - shoulder) * (1 - np.exp(-(x - shoulder) / (1 - shoulder))), x)
    s = to_srgb(x)
    luma = (s @ np.array([0.299, 0.587, 0.114], dtype=np.float32))[..., None]
    s = luma + (s - luma) * saturation
    s = 0.5 + (s - 0.5) * contrast
    return np.clip(s, 0, 1)


def process(path, ppu, inner=0.7, outer=1.15, thin=0.34, crease=0.42, depth_edge=2.2, ink=1.0, exposure=1.0, saturation=1.14,
            contrast=1.06, soft_ink=0.42, masks=(), line_noise=0.0, glow=None, outline=True, scrap=0.0):
    """
    -> (H×W×4 straight-alpha sRGB floats, {mask: H×W}). Widths are in world units.
    `glow`: optional dict id->colour, unused here. `scrap`: lines inside a part that are shorter than this are left out.
    """
    ch = load(path)
    rgb = np.dstack([ch['Combined.R'], ch['Combined.G'], ch['Combined.B']])
    a = np.clip(ch['Combined.A'], 0, 1)
    idx = np.rint(ch['Object Index.X'] if 'Object Index.X' in ch else ch['IndexOB.X']).astype(np.int32)
    z = ch['Depth.Z'] if 'Depth.Z' in ch else ch['Depth.V']
    nrm = np.dstack([ch['Normal.X'], ch['Normal.Y'], ch['Normal.Z']])
    col = rgb / np.maximum(a, 1e-4)[..., None]
    solid = (a > 0.5) & (idx > 0)

    col = grade(col, exposure, saturation, contrast)
    # carry colour outwards so antialiased edge pixels blend into the outline, not into black
    if solid.any():
        i = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        col = np.where(solid[..., None], col, col[i[0], i[1]])

    edge = np.zeros_like(solid)
    fine = np.zeros_like(solid)
    zz = np.where(solid, z, 0)
    for ax in (0, 1):
        s2 = np.roll(solid, 1, ax) & solid
        cut = (idx != np.roll(idx, 1, ax)) & s2
        small = (idx >= 15000) | (np.roll(idx, 1, ax) >= 15000)
        edge |= cut & ~small
        fine |= cut & small
        # a part folding in front of itself: the depth jumps (compared with the local slope)
        d1 = np.abs(zz - np.roll(zz, 1, ax))
        d0 = np.abs(np.roll(zz, 1, ax) - np.roll(zz, 2, ax))
        d2 = np.abs(np.roll(zz, -1, ax) - zz)
        small = idx >= 15000
        edge |= ~small & s2 & (d1 > depth_edge) & (d1 > 3.2 * np.minimum(d0, d2)) & np.roll(solid, 2, ax) & np.roll(solid, -1, ax)
        if crease:
            dot = (nrm * np.roll(nrm, 1, ax)).sum(-1)
            edge |= ~small & s2 & (dot < crease)
    if scrap and edge.any():  # little loose lines in hair and folds only look like dirt
        lab, n = ndi.label(edge, np.ones((3, 3)))
        edge &= np.isin(lab, 1 + np.flatnonzero(ndi.sum_labels(edge, lab, np.arange(1, n + 1)) >= scrap * ppu))
    aa = 0.75 / ppu
    line = np.zeros_like(a)
    for e, w, strength in ((edge, inner / 2, 1.0), (fine, thin / 2, 0.8)):
        if e.any():
            d_in = ndi.distance_transform_edt(~e) / ppu
            line = np.maximum(line, strength * (1 - smoothstep(w - aa, w + aa * 1.6, d_in)) * solid)
    # inked lines take a darkened version of the local colour: softer than flat black
    base = np.dstack([ndi.gaussian_filter(col[..., k], ppu * 0.5) for k in range(3)])
    lc = base * 0.26 * (1 - soft_ink) + INK * soft_ink
    k = (line * ink)[..., None]
    col = col * (1 - k) + lc * k

    if outline:
        d_out = ndi.distance_transform_edt(~solid) / ppu
        d_ins = ndi.distance_transform_edt(solid) / ppu
        rim = 1 - smoothstep(0.25 - aa, 0.25 + aa * 2, d_ins)  # a thin inner part anchors the outline
        k = np.where(solid, rim * 0.9, 1)[..., None]
        ol = base * 0.10 + INK * 0.82
        col = col * (1 - k) + ol * k
        alpha = 1 - smoothstep(outer - aa, outer + aa, d_out)
        alpha = np.where(solid, 1, alpha)
        alpha = np.maximum(alpha, np.where(d_out < outer, a, 0))
    else:
        alpha = a
    out = np.dstack([col, alpha]).astype(np.float32)
    ms = {}
    for m in masks:
        k = m + '.X' if m + '.X' in ch else m + '.V'
        v = np.clip(ch[k] / np.maximum(a, 1e-4), 0, 1) if k in ch else np.zeros_like(a)
        ms[m] = v
    return out, ms


def to_image(arr):
    return Image.fromarray((np.clip(arr, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGBA')


def scale(img, f):
    """Resize an RGBA PIL image (Pillow premultiplies internally)."""
    if f == 1:
        return img
    w, h = max(1, round(img.width * f)), max(1, round(img.height * f))
    return img.resize((w, h), Image.LANCZOS if f > 0.4 else Image.BOX, reducing_gap=3.0)


def sheet_preview(img, bg=(118, 178, 84)):
    b = Image.new('RGBA', img.size, (*bg, 255))
    b.alpha_composite(img)
    return b.convert('RGB')
