"""
Modelling and rendering kit for the game's spritesheets (Blender's Python module, `bpy`).

Units: 1 Blender unit = 1 world unit of the game (a tile is 32). Models stand on z = 0 around the
origin and face the viewer. `V(s, f, u)` builds a point from side (+ = viewer's right when the model
faces us), forward and up, so models never deal with Blender axes directly.

Camera: orthographic, looking north and down at `ELEV` degrees above the horizon. A point (x, y, z)
lands on screen at (x, y*sin(E) + z*cos(E)).
"""
import math
import random
from contextlib import contextmanager

import bpy  # must come before bmesh and mathutils
import bmesh
from mathutils import Matrix, Vector

TAU = math.pi * 2
ELEV = 50.0
SE, CE = math.sin(math.radians(ELEV)), math.cos(math.radians(ELEV))
CAM_RIGHT = Vector((1, 0, 0))
CAM_UP = Vector((0, SE, CE))
CAM_FWD = Vector((0, CE, -SE))  # viewing direction

_mesh, _mats = {}, {}
THIN = 15000  # ink groups from here on are drawn with a finer line


def V(s, f, u):
    return Vector((s, -f, u))


def srgb(hexcol):
    """'#rrggbb' -> linear RGB."""
    if not isinstance(hexcol, str):
        return tuple(hexcol)
    n = int(hexcol[1:], 16)
    out = []
    for c in ((n >> 16) & 255, (n >> 8) & 255, n & 255):
        c /= 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return tuple(out)


def mix(a, b, t):
    a, b = srgb(a), srgb(b)
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def dark(c, t=0.35):
    return mix(c, '#161c2c', t)


def light(c, t=0.3):
    return mix(c, '#fffbe8', t)


# ---------------------------------------------------------------------------------------------
# scene
# ---------------------------------------------------------------------------------------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mesh.clear()
    _mats.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    c = sc.cycles
    c.device = 'CPU'
    c.samples = 24
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.03
    c.use_denoising = True
    c.denoiser = 'OPENIMAGEDENOISE'
    c.denoising_input_passes = 'RGB_ALBEDO_NORMAL'
    c.max_bounces = 4
    c.diffuse_bounces = 2
    c.glossy_bounces = 2
    c.transmission_bounces = 2
    c.transparent_max_bounces = 8
    c.caustics_reflective = c.caustics_refractive = False
    c.sample_clamp_indirect = 3
    r = sc.render
    r.film_transparent = True
    r.resolution_percentage = 100
    r.use_persistent_data = False
    r.image_settings.file_format = 'OPEN_EXR_MULTILAYER'
    r.image_settings.color_depth = '32'
    r.image_settings.exr_codec = 'ZIP'
    vs = sc.view_settings
    vs.view_transform = 'Standard'
    vl = sc.view_layers[0]
    vl.use_pass_z = True
    vl.use_pass_normal = True
    vl.use_pass_object_index = True
    for n in AOVS:
        a = vl.aovs.add()
        a.name = n
        a.type = 'VALUE'
    return sc


# Recolourable regions: a material with `tint=` writes 1 into its mask and is painted neutral grey.
AOVS = ['cloth', 'skin', 'hair', 'metal', 'wood', 'blade']


def world_light(sky=('#dfeaff', 1.0), ground=('#8a8f6a', 0.55), horizon=0.75):
    """Soft hemisphere light: cool sky above, warm bounce from the ground below."""
    w = bpy.data.worlds.new('w')
    bpy.context.scene.world = w
    w.use_nodes = True
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1
    mr.inputs['From Max'].default_value = 1
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    s, g = srgb(sky[0]), srgb(ground[0])
    ramp.color_ramp.elements[0].color = (*[c * ground[1] for c in g], 1)
    ramp.color_ramp.elements[1].color = (*[c * sky[1] for c in s], 1)
    mid = ramp.color_ramp.elements.new(0.52)
    mid.color = (*[(s[i] * sky[1] + g[i] * ground[1]) * 0.5 * horizon * 1.2 for i in range(3)], 1)
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])
    nt.links.new(mr.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], bg.inputs[0])
    nt.links.new(bg.outputs[0], out.inputs[0])
    return w


def sun(direction, strength, color='#ffffff', angle=12):
    """Directional light travelling along `direction`."""
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy = strength
    d.color = srgb(color)
    d.angle = math.radians(angle)
    o = bpy.data.objects.new('sun', d)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector(direction).normalized().to_track_quat('-Z', 'Y')
    bpy.context.collection.objects.link(o)
    return o


def character_light():
    """Key from the front-left above (nearly symmetric, so mirrored sprites still look right) and two rims."""
    world_light(('#cfe0ff', 0.72), ('#9aa06a', 0.42))
    sun((0.34, 0.62, -0.95), 3.1, '#fff2dc', 14)
    sun((-0.75, -0.75, -0.35), 1.15, '#bcd4ff', 10)  # rim from behind, right
    sun((0.75, -0.75, -0.35), 1.15, '#ffe3b8', 10)  # rim from behind, left


def world_object_light():
    """Structures and nature: sun from the upper left, so tops are bright and right sides fall into shade."""
    world_light(('#d3e2ff', 0.8), ('#8d9660', 0.42))
    sun((0.62, 0.2, -0.86), 3.5, '#fff0d2', 8)
    sun((-0.7, -0.8, -0.4), 0.55, '#bcd4ff', 14)


# ---------------------------------------------------------------------------------------------
# materials
# ---------------------------------------------------------------------------------------------
COVER = None  # what lies on everything that faces up: (colour, share of it, normal z where it starts, where it is full, patchiness, size of the patches); see themes.py


@contextmanager
def cover(c):
    """`with cover(None):` for what stands indoors."""
    global COVER
    old, COVER = COVER, c
    try:
        yield
    finally:
        COVER = old


def mat(color, rough=0.62, metal=0.0, emit=0.0, spec=0.3, mottle=0.0, mottle_scale=0.18, wear=0.0, ao=0.55, ao_dist=5.0,
        tint=None, stripes=None, grain=None, alpha=1.0, subsurface=0.0, coat=0.0, grad=None, bump=0.0, bump_scale=0.6, emit_color=None, mask=None):
    """
    A painted-toy material. `ao` darkens creases, `wear` lightens edges, `mottle` adds soft blotches,
    `stripes=(color, scale, width, axis)` paints bands, `grain=(color, scale, axis, amount)` wood-like streaks,
    `grad=(z0, z1, factor)` multiplies the colour towards `factor` at z0 (grounds a model at its feet).
    """
    lies = None if emit or alpha < 1 else COVER
    key = (str(color), rough, metal, emit, spec, mottle, mottle_scale, wear, ao, ao_dist, tint, str(stripes), str(grain), alpha, subsurface, coat, str(grad), bump, bump_scale, str(emit_color), mask, lies)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m%d' % len(_mats))
    m.use_nodes = True
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    N.clear()
    out = N.new('ShaderNodeOutputMaterial')
    bsdf = N.new('ShaderNodeBsdfPrincipled')
    Lk.new(bsdf.outputs[0], out.inputs[0])
    base = ((0.8, 0.8, 0.8) if isinstance(color, str) else tuple(color)) if tint else srgb(color)

    def rgb(c):
        n = N.new('ShaderNodeRGB')
        n.outputs[0].default_value = (*srgb(c), 1)
        return n.outputs[0]

    def mixc(a, b, fac, mode='MIX'):
        n = N.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = mode
        if isinstance(fac, float):
            n.inputs[0].default_value = fac
        else:
            Lk.new(fac, n.inputs[0])
        Lk.new(a, n.inputs[6])
        Lk.new(b, n.inputs[7])
        return n.outputs[2]

    def maprange(v, a, b, c, d):
        n = N.new('ShaderNodeMapRange')
        n.clamp = True
        for i, x in zip((1, 2, 3, 4), (a, b, c, d)):
            n.inputs[i].default_value = x
        Lk.new(v, n.inputs[0])
        return n.outputs[0]

    col = rgb(base)
    tc = N.new('ShaderNodeTexCoord')
    if mottle:
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = mottle_scale
        nz.inputs['Detail'].default_value = 3
        Lk.new(tc.outputs['Object'], nz.inputs['Vector'])
        f = maprange(nz.outputs[0], 0.38, 0.66, 0, 1)
        col = mixc(mixc(col, rgb(mix(base, '#fff3c8', 0.35 * mottle)), 1.0), rgb(mix(base, '#1c2236', 0.55 * mottle)), f)
    if grain:
        gcol, gsc, gax, gam = grain
        mp = N.new('ShaderNodeMapping')
        sc = [gsc, gsc, gsc]
        sc['xyz'.index(gax)] = gsc * 0.08
        mp.inputs['Scale'].default_value = sc
        Lk.new(tc.outputs['Object'], mp.inputs[0])
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 1
        nz.inputs['Detail'].default_value = 4
        nz.inputs['Distortion'].default_value = 0.6
        Lk.new(mp.outputs[0], nz.inputs['Vector'])
        col = mixc(col, rgb(gcol), maprange(nz.outputs[0], 0.5, 0.62, 0, gam))
    if stripes:
        scol, ssc, sw, sax = stripes
        mp = N.new('ShaderNodeSeparateXYZ')
        Lk.new(tc.outputs['Object'], mp.inputs[0])
        mm = N.new('ShaderNodeMath')
        mm.operation = 'MULTIPLY'
        mm.inputs[1].default_value = ssc
        Lk.new(mp.outputs['XYZ'.index(sax.upper())], mm.inputs[0])
        fr = N.new('ShaderNodeMath')
        fr.operation = 'FRACT'
        Lk.new(mm.outputs[0], fr.inputs[0])
        lt = N.new('ShaderNodeMath')
        lt.operation = 'LESS_THAN'
        lt.inputs[1].default_value = sw
        Lk.new(fr.outputs[0], lt.inputs[0])
        col = mixc(col, rgb(scol), lt.outputs[0])
    if wear:
        geo = N.new('ShaderNodeNewGeometry')
        f = maprange(geo.outputs['Pointiness'], 0.5, 0.56, 0, wear)
        col = mixc(col, rgb(mix(base, '#fffbe8', 0.55)), f)
    if lies:
        ccol, share, lo, hi, patchy, size = lies
        gn = N.new('ShaderNodeNewGeometry')
        nx = N.new('ShaderNodeSeparateXYZ')
        Lk.new(gn.outputs['Normal'], nx.inputs[0])
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = 1 / size
        nz.inputs['Detail'].default_value = 3
        Lk.new(gn.outputs['Position'], nz.inputs['Vector'])
        ad = N.new('ShaderNodeMath')
        ad.operation = 'MULTIPLY_ADD'
        ad.inputs[1].default_value = patchy
        Lk.new(nz.outputs[0], ad.inputs[0])
        Lk.new(nx.outputs['Z'], ad.inputs[2])
        col = mixc(col, rgb(ccol), maprange(ad.outputs[0], lo + patchy * 0.5, hi + patchy * 0.5, 0, share))
    if ao:
        an = N.new('ShaderNodeAmbientOcclusion')
        an.inputs['Distance'].default_value = ao_dist
        an.samples = 6
        f = maprange(an.outputs['AO'], 0.35, 0.95, ao, 0)
        col = mixc(col, mixc(col, rgb('#2a2140'), 0.72), f)
    if grad:
        z0, z1, fz = grad
        geo2 = N.new('ShaderNodeNewGeometry')
        sp = N.new('ShaderNodeSeparateXYZ')
        info = N.new('ShaderNodeObjectInfo')
        # height above the model's own ground: the grid offset is stored in the object's colour alpha
        Lk.new(geo2.outputs['Position'], sp.inputs[0])
        sub = N.new('ShaderNodeMath')
        sub.operation = 'SUBTRACT'
        Lk.new(sp.outputs['Z'], sub.inputs[0])
        at = N.new('ShaderNodeAttribute')
        at.attribute_type = 'OBJECT'
        at.attribute_name = 'z0'
        Lk.new(at.outputs['Fac'], sub.inputs[1])
        N.remove(info)
        f = maprange(sub.outputs[0], z0, z1, 1, 0)
        col = mixc(col, mixc(col, rgb((fz, fz, fz * 1.12)), 1.0, 'MULTIPLY'), f)
    Lk.new(col, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    bsdf.inputs['Specular IOR Level'].default_value = spec
    if subsurface:
        bsdf.inputs['Subsurface Weight'].default_value = subsurface
        bsdf.inputs['Subsurface Radius'].default_value = (2.2, 1.0, 0.6)
        bsdf.inputs['Subsurface Scale'].default_value = 1.0
    if coat:
        bsdf.inputs['Coat Weight'].default_value = coat
        bsdf.inputs['Coat Roughness'].default_value = 0.12
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*srgb(emit_color or color), 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    if bump:
        nz = N.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = bump_scale
        nz.inputs['Detail'].default_value = 4
        Lk.new(tc.outputs['Object'], nz.inputs['Vector'])
        bp = N.new('ShaderNodeBump')
        bp.inputs['Strength'].default_value = bump
        bp.inputs['Distance'].default_value = 1.0
        Lk.new(nz.outputs[0], bp.inputs['Height'])
        Lk.new(bp.outputs[0], bsdf.inputs['Normal'])
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
    if tint or mask:  # `tint` regions are neutral grey, `mask` ones keep their own colour; both can be recoloured
        a = N.new('ShaderNodeOutputAOV')
        a.aov_name = tint or mask
        a.inputs['Value'].default_value = 1.0
    _mats[key] = m
    return m


def crack_mat(base, crack, scale=0.16, width=0.07, strength=3.0, rough=0.85, seed=0.0, hot=None):
    """Dark crust with glowing cracks (lava, storm crystal, cursed stone)."""
    key = ('crack', base, crack, scale, width, strength, rough, seed)
    if key in _mats:
        return _mats[key]
    m = mat(base, rough=rough, mottle=0.5, mottle_scale=0.25, ao=0.5, ao_dist=4, spec=0.2, tint=None).copy()
    nt = m.node_tree
    N, Lk = nt.nodes, nt.links
    bsdf = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    tc = N.new('ShaderNodeTexCoord')
    mp = N.new('ShaderNodeMapping')
    mp.inputs['Location'].default_value = (seed, seed * 1.7, seed * 0.6)
    nz = N.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale * 2.2
    addv = N.new('ShaderNodeVectorMath')
    addv.operation = 'MULTIPLY_ADD'
    addv.inputs[1].default_value = (1.4 / scale * 0.16,) * 3
    vo = N.new('ShaderNodeTexVoronoi')
    vo.feature = 'DISTANCE_TO_EDGE'
    vo.inputs['Scale'].default_value = scale
    Lk.new(tc.outputs['Object'], mp.inputs[0])
    Lk.new(mp.outputs[0], nz.inputs['Vector'])
    Lk.new(nz.outputs['Color'], addv.inputs[0])
    Lk.new(mp.outputs[0], addv.inputs[2])
    Lk.new(addv.outputs[0], vo.inputs['Vector'])
    mr = N.new('ShaderNodeMapRange')
    mr.inputs[1].default_value = width * 0.35
    mr.inputs[2].default_value = width
    mr.inputs[3].default_value = 1
    mr.inputs[4].default_value = 0
    Lk.new(vo.outputs['Distance'], mr.inputs[0])
    mul = N.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.inputs[1].default_value = strength
    Lk.new(mr.outputs[0], mul.inputs[0])
    bsdf.inputs['Emission Color'].default_value = (*srgb(crack), 1)
    Lk.new(mul.outputs[0], bsdf.inputs['Emission Strength'])
    _mats[key] = m
    return m


def glow(color, strength=3.0):
    """Self-lit material (eyes, lava, lamps)."""
    return mat(color, rough=0.4, emit=strength, ao=0)


# ---------------------------------------------------------------------------------------------
# mesh builders (cached by their parameters)
# ---------------------------------------------------------------------------------------------
def _cache(key, fn):
    if key not in _mesh:
        me = fn()
        for p in me.polygons:
            p.use_smooth = True
        _mesh[key] = me
    return _mesh[key]


def _from_bm(bm, name='g'):
    me = bpy.data.meshes.new(name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me


def _pydata(verts, faces, name='g'):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return me


def sphere_mesh(n=4):
    def f():
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=n, radius=1)
        return _from_bm(bm)
    return _cache(('sph', n), f)


def sq(v, e):
    return math.copysign(abs(v) ** e, v)


def soft_mesh(ez=0.8, exy=0.8, taper=0.0, flat=0.0, bulge=0.0, nu=40, nv=24):
    """A unit super-ellipsoid: ez/exy 1 = ball, 0.3 = nearly a box. taper > 0 widens the top."""
    def f():
        vs, fs = [], []
        for j in range(nv + 1):
            ph = -math.pi / 2 + math.pi * j / nv
            z = sq(math.sin(ph), ez)
            rr = abs(math.cos(ph)) ** ez
            w = rr * (1 + taper * z) * (1 + bulge * (1 - z * z))
            for i in range(nu):
                th = TAU * i / nu
                vs.append((w * sq(math.cos(th), exy), w * sq(math.sin(th), exy), z if z > -1 + flat else -1 + flat))
        for j in range(nv):
            for i in range(nu):
                a, b = j * nu + i, j * nu + (i + 1) % nu
                fs.append((a, b, b + nu, a + nu))
        return _pydata(vs, fs)
    return _cache(('soft', ez, exy, taper, flat, bulge), f)


def capsule_mesh(L, r0, r1, seg=20):
    def f():
        prof = []
        for i in range(7):
            a = -math.pi / 2 + (math.pi / 2) * i / 6
            prof.append((math.cos(a) * r0, math.sin(a) * r0))
        for i in range(7):
            a = (math.pi / 2) * i / 6
            prof.append((math.cos(a) * r1, L + math.sin(a) * r1))
        return _lathe(prof, seg)
    return _cache(('cap', round(L, 2), round(r0, 2), round(r1, 2)), f)


def _lathe(prof, seg=32):
    vs, fs = [], []
    n = len(prof)
    for j, (r, z) in enumerate(prof):
        for i in range(seg):
            a = TAU * i / seg
            vs.append((max(r, 0) * math.cos(a), max(r, 0) * math.sin(a), z))
    for j in range(n - 1):
        for i in range(seg):
            a, b = j * seg + i, j * seg + (i + 1) % seg
            fs.append((a, b, b + seg, a + seg))
    fs.append(tuple(range(seg - 1, -1, -1)))
    fs.append(tuple((n - 1) * seg + i for i in range(seg)))
    return _pydata(vs, fs)


def smooth_profile(prof, n=5):
    """Chaikin smoothing of an open profile (keeps the ends)."""
    for _ in range(n):
        out = [prof[0]]
        for a, b in zip(prof, prof[1:]):
            out.append((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25))
            out.append((a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))
        out.append(prof[-1])
        prof = out
    return prof


def lathe_mesh(prof, seg=36, smooth=0):
    prof = tuple((round(a, 3), round(b, 3)) for a, b in prof)
    return _cache(('lathe', prof, seg, smooth), lambda: _lathe(smooth_profile(list(prof), smooth) if smooth else list(prof), seg))


def cyl_mesh(r0, r1, h, bev=0.6, seg=32):
    bev = min(bev, h * 0.45, max(r0, r1) * 0.45)
    k = bev * 0.29
    prof = [(0, 0), (r0 - bev, 0), (r0 - k, k), (r0, bev), (r1, h - bev), (r1 - k, h - k), (r1 - bev, h), (0, h)]
    return lathe_mesh(prof, seg)


def box_mesh(x, y, z, bev=0.8, seg=3, tx=1.0, ty=1.0):
    """Rounded box centred on the origin; tx/ty scale the top face (a taper)."""
    def f():
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            top = v.co.z > 0
            v.co = Vector((v.co.x * x * (tx if top else 1), v.co.y * y * (ty if top else 1), v.co.z * z))
        b = min(bev, min(x, y, z) * 0.49)
        if b > 0.01:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=b, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
        return _from_bm(bm)
    return _cache(('box', round(x, 2), round(y, 2), round(z, 2), round(bev, 2), seg, tx, ty), f)


def tube_mesh(pts, radii, seg=14, closed_ends=True):
    """Sweep a circle along a smooth curve through `pts`; radii are interpolated along it."""
    key = ('tube', tuple(tuple(round(c, 2) for c in p) for p in pts), tuple(round(r, 2) for r in radii), seg)

    def f():
        P = [Vector(p) for p in pts]
        curve, rad = [], []
        steps = 6
        for i in range(len(P) - 1):
            p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
            for k in range(steps):
                t = k / steps
                t2, t3 = t * t, t * t * t
                curve.append(0.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3))
                rad.append(radii[i] + (radii[i + 1] - radii[i]) * t)
        curve.append(P[-1])
        rad.append(radii[-1])
        vs, fs = [], []
        up = Vector((0.31, 0.17, 0.93))
        prev = None
        for i, c in enumerate(curve):
            d = (curve[min(i + 1, len(curve) - 1)] - curve[max(i - 1, 0)]).normalized()
            if prev is None:
                n = d.cross(up).normalized()
            else:
                n = (prev - d * prev.dot(d)).normalized()
            prev = n
            b = d.cross(n)
            for k in range(seg):
                a = TAU * k / seg
                vs.append(c + (n * math.cos(a) + b * math.sin(a)) * rad[i])
        for i in range(len(curve) - 1):
            for k in range(seg):
                a, b = i * seg + k, i * seg + (k + 1) % seg
                fs.append((a, b, b + seg, a + seg))
        fs.append(tuple(range(seg - 1, -1, -1)))
        fs.append(tuple((len(curve) - 1) * seg + k for k in range(seg)))
        return _pydata(vs, fs)
    return _cache(key, f)


def prism_mesh(pts, h, bev=0.3, seg=2):
    """A flat polygon (x, y) extruded along z from 0 to h, with rounded edges."""
    key = ('prism', tuple((round(a, 2), round(b, 2)) for a, b in pts), round(h, 2), bev)

    def f():
        bm = bmesh.new()
        vs = [bm.verts.new((x, y, 0)) for x, y in pts]
        face = bm.faces.new(vs)
        r = bmesh.ops.extrude_face_region(bm, geom=[face])
        for g in r['geom']:
            if isinstance(g, bmesh.types.BMVert):
                g.co.z += h
        if bev:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
        return _from_bm(bm)
    me = _cache(key, f)
    return me


def torus_mesh(R, r, seg=40, rs=12):
    def f():
        vs, fs = [], []
        for i in range(seg):
            a = TAU * i / seg
            for k in range(rs):
                b = TAU * k / rs
                q = R + r * math.cos(b)
                vs.append((q * math.cos(a), q * math.sin(a), r * math.sin(b)))
        for i in range(seg):
            for k in range(rs):
                a, b = i * rs + k, i * rs + (k + 1) % rs
                c, d = ((i + 1) % seg) * rs + k, ((i + 1) % seg) * rs + (k + 1) % rs
                fs.append((a, c, d, b))
        return _pydata(vs, fs)
    return _cache(('torus', round(R, 2), round(r, 2), seg, rs), f)


def skirt_mesh(r_top, r_bot, h, teeth=9, depth=2.0, seed=1, seg=72, thick=0.7):
    """A ragged cloth tube hanging from z = 0 down to -h with a torn hem."""
    def f():
        rng = random.Random(seed)
        cuts = [rng.uniform(0.2, 1) for _ in range(teeth)]
        vs, fs = [], []
        rows = 5
        for shell in (0, 1):
            for j in range(rows + 1):
                t = j / rows
                for i in range(seg):
                    a = TAU * i / seg
                    q = i / seg * teeth
                    k = int(q) % teeth
                    fr = q - int(q)
                    tooth = cuts[k] * (1 - abs(fr * 2 - 1))
                    hh = h - depth * tooth
                    r = r_top + (r_bot - r_top) * t - shell * thick
                    vs.append((r * math.cos(a), r * math.sin(a), -hh * t))
        for shell in (0, 1):
            o = shell * (rows + 1) * seg
            for j in range(rows):
                for i in range(seg):
                    a, b = o + j * seg + i, o + j * seg + (i + 1) % seg
                    fs.append((a, b, b + seg, a + seg))
        o2 = (rows + 1) * seg
        for i in range(seg):
            a, b = rows * seg + i, rows * seg + (i + 1) % seg
            fs.append((a, b, o2 + b, o2 + a))
        return _pydata(vs, fs)
    return _cache(('skirt', r_top, r_bot, h, teeth, depth, seed), f)


def fused_mesh(key, parts, voxel=0.6, smooth=4, displace=None):
    """
    Melt several shapes into one smooth organic skin. parts: [(mesh, Matrix)].
    displace=(strength, scale, seed) roughens the surface afterwards.
    """
    def f():
        bm = bmesh.new()
        for me, M in parts:
            t = me.copy()
            t.transform(M)
            bm.from_mesh(t)
            bpy.data.meshes.remove(t)
        me = bpy.data.meshes.new('f')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new('f', me)
        bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new('r', 'REMESH')
        m.mode = 'VOXEL'
        m.voxel_size = voxel
        if smooth:
            s = ob.modifiers.new('s', 'SMOOTH')
            s.iterations = smooth
            s.factor = 0.5
        if displace:
            tx = bpy.data.textures.new('d', 'CLOUDS')
            tx.noise_scale = displace[1]
            tx.noise_depth = 2
            d = ob.modifiers.new('d', 'DISPLACE')
            d.texture = tx
            d.strength = displace[0]
            d.mid_level = 0.5
        dg = bpy.context.evaluated_depsgraph_get()
        res = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        return res
    return _cache(('fused', key), f)


def hull_mesh(seed, n=22, bev=0.09, squash=(1, 1, 1), flat=0.0, rough=0.16):
    """A chunky boulder: convex hull of points on a ball with chamfered edges. Unit sized."""
    def f():
        rng = random.Random(seed)
        bm = bmesh.new()
        for i in range(n):
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.399963 + seed
            q = math.sqrt(max(0, 1 - z * z))
            k = 1 + rng.uniform(-rough, rough)
            bm.verts.new((q * math.cos(a) * k * squash[0], q * math.sin(a) * k * squash[1], max(z, -1 + flat) * k * squash[2]))
        r = bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.delete(bm, geom=list({v for v in r['geom_interior'] if isinstance(v, bmesh.types.BMVert)}), context='VERTS')
        bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(13), verts=bm.verts, edges=bm.edges)
        if bev:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=2, profile=0.6, affect='EDGES', clamp_overlap=True)
        return _from_bm(bm)
    key = ('hull', seed, n, bev, squash, flat, rough)
    if key not in _mesh:  # facets stay flat, only the chamfers are smoothed
        me = f()
        for p in me.polygons:
            p.use_smooth = p.area < 0.05
        _mesh[key] = me
    return _mesh[key]


def leaves_mesh(seed, n=120, L=0.42, w=0.17, tilt=0.42, part=0, parts=(0.62, 0.26, 0.12), up=-1.0, jitter=0.6):
    """Leaves covering a unit ball like shingles. The set is split into `parts` so each can get its own shade."""
    def f():
        rng = random.Random(seed)
        vs, fs = [], []
        for i in range(n):
            z = 1 - 2 * (i + 0.5) / n
            a = i * 2.399963
            q = math.sqrt(max(0, 1 - z * z))
            nrm = Vector((q * math.cos(a), q * math.sin(a), z)) + Vector([rng.uniform(-0.12, 0.12) for _ in range(3)])
            nrm.normalize()
            pick, r = 0, rng.random()
            for k, fr in enumerate(parts):
                if r < fr:
                    pick = k
                    break
                r -= fr
                pick = k
            g = Vector([rng.uniform(-jitter, jitter) for _ in range(3)]) + Vector((0, 0, up))
            size = rng.uniform(0.8, 1.2)
            tl = tilt + rng.uniform(-0.15, 0.25)
            if pick != part:
                continue
            d = g - nrm * g.dot(nrm)
            if d.length < 1e-3:
                d = Vector((1, 0, 0)) - nrm * nrm.x
            d = (d.normalized() * math.cos(tl) + nrm * math.sin(tl)).normalized()
            s = d.cross(nrm).normalized()
            nn = s.cross(d).normalized()
            if nn.dot(nrm) < 0:
                nn = -nn
            o = nrm * 0.93 - d * L * 0.3 * size
            b = len(vs)
            ll, ww = L * size, w * size
            for (u, v, h) in ((0, 0, 0), (-ww * 0.8, ll * 0.3, -0.03), (-ww, ll * 0.58, -0.035), (0, ll, -0.05), (ww, ll * 0.58, -0.035), (ww * 0.8, ll * 0.3, -0.03), (0, ll * 0.5, 0.035)):
                vs.append(o + s * u + d * v + nn * h)
            for (x, y) in ((0, 1), (1, 2), (2, 3), (3, 4), (4, 5), (5, 0)):
                fs.append((b + x, b + y, b + 6))
        me = bpy.data.meshes.new('leaves')
        me.from_pydata(vs, [], fs)
        return me
    return _cache(('leaves', seed, n, L, w, tilt, part, parts, up, jitter), f)


def needles_mesh(seed, n=170, L=0.34, w=0.075, tilt=0.35, part=0, parts=(0.6, 0.27, 0.13), top=0.0, even=False):
    """Drooping needle bunches covering a unit cone (radius 1 at z = 0, tip at z = 1)."""
    def f():
        rng = random.Random(seed)
        vs, fs = [], []
        for i in range(n):
            q = (i + 0.5) / n
            t = q * 0.97 if even else 1 - math.sqrt(1 - q * (1 - top))
            a = i * 2.399963 + rng.uniform(-0.1, 0.1)
            pick, r = len(parts) - 1, rng.random()
            for k, fr in enumerate(parts):
                if r < fr:
                    pick = k
                    break
                r -= fr
            size, tl = rng.uniform(0.75, 1.2), tilt + rng.uniform(-0.12, 0.2)
            if pick != part:
                continue
            out = Vector((math.cos(a), math.sin(a), 0))
            nrm = (out + Vector((0, 0, 1))).normalized()
            d = (out - Vector((0, 0, 1))).normalized()
            d = (d * math.cos(tl) + nrm * math.sin(tl)).normalized()
            sd = Vector((-out.y, out.x, 0))
            nn = sd.cross(d).normalized()
            if nn.dot(nrm) < 0:
                nn = -nn
            o = out * (1 - t) * 0.93 + Vector((0, 0, t)) - d * L * 0.25 * size
            ll, ww, b = L * size, w * size, len(vs)
            for (u, v, h) in ((-ww * 0.7, 0, 0), (-ww, ll * 0.5, -0.02), (0, ll, -0.05), (ww, ll * 0.5, -0.02), (ww * 0.7, 0, 0), (0, ll * 0.45, 0.04)):
                vs.append(o + sd * u + d * v + nn * h)
            for (x, y) in ((0, 1), (1, 2), (2, 3), (3, 4), (4, 0)):
                fs.append((b + x, b + y, b + 5))
        me = bpy.data.meshes.new('needles')
        me.from_pydata(vs, [], fs)
        return me
    return _cache(('needles', seed, n, L, w, tilt, part, parts, top, even), f)


def tuft_mesh(seed, n=7, h=1.0, spread=0.55, w=0.17, bend=0.5, radius=0.22):
    """A clump of grass blades, unit height."""
    def f():
        rng = random.Random(seed)
        vs, fs = [], []
        for i in range(n):
            a = TAU * i / n + rng.uniform(-0.4, 0.4)
            r = radius * math.sqrt(rng.random())
            p = Vector((r * math.cos(a), r * math.sin(a), 0))
            out = Vector((math.cos(a), math.sin(a), 0))
            side = Vector((-out.y, out.x, 0))
            hh = h * rng.uniform(0.65, 1.1)
            lean = spread * rng.uniform(0.5, 1.2)
            b = len(vs)
            for k in range(4):
                t = k / 3
                c = p + out * (lean * hh * t ** (1 + bend)) + Vector((0, 0, hh * t * (1 - 0.25 * lean * t)))
                ww = w * (1 - t) ** 0.7
                vs.append(c - side * ww)
                vs.append(c + side * ww)
            for k in range(3):
                q = b + k * 2
                fs.append((q, q + 1, q + 3, q + 2))
        me = bpy.data.meshes.new('tuft')
        me.from_pydata(vs, [], fs)
        return me
    return _cache(('tuft', seed, n, h, spread, w, bend, radius), f)


# ---------------------------------------------------------------------------------------------
# placing parts
# ---------------------------------------------------------------------------------------------
def T(x, y=None, z=None):
    return Matrix.Translation(x if y is None else Vector((x, y, z)))


def S(x, y=None, z=None):
    y = x if y is None else y
    z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1))


def R(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def aim_matrix(a, b, roll=0.0):
    """Places local +Z along a -> b, with the origin at a."""
    a, b = Vector(a), Vector(b)
    q = (b - a).to_track_quat('Z', 'Y')
    return T(a) @ q.to_matrix().to_4x4() @ R('Z', roll)


CELL = []  # [cw, ch, base] while the shadow pass lays the same models out on a wider grid


class Model:
    """Collects parts in model space; `place` puts the finished model into the render grid."""
    _pid = 1

    def __init__(self):
        self.parts = []
        self.stack = [Matrix.Identity(4)]

    # transform stack, for heads, vehicles and anything that moves as one
    def push(self, M):
        self.stack.append(self.stack[-1] @ M)

    def pop(self):
        self.stack.pop()

    def add(self, mesh, material, M=None, line=None):
        """`line`: parts with the same line key get no ink line between them."""
        self.parts.append((mesh, material, self.stack[-1] @ (M or Matrix.Identity(4)), line))

    def ball(self, p, r, material, line=None, rot=None, n=4):
        r = (r, r, r) if isinstance(r, (int, float)) else r
        self.add(sphere_mesh(n), material, T(p) @ (rot or Matrix.Identity(4)) @ S(*r), line)

    def soft(self, p, r, material, ez=0.8, exy=0.8, taper=0.0, flat=0.0, bulge=0.0, rot=None, line=None):
        self.add(soft_mesh(ez, exy, taper, flat, bulge), material, T(p) @ (rot or Matrix.Identity(4)) @ S(*r), line)

    def limb(self, a, b, r0, r1, material, line=None):
        a, b = Vector(a), Vector(b)
        L = max(0.05, round((b - a).length, 1))
        self.add(capsule_mesh(L, r0, r1), material, aim_matrix(a, b), line)

    def box(self, p, size, material, bev=0.8, rot=None, line=None, tx=1.0, ty=1.0):
        self.add(box_mesh(*size, bev, 3, tx, ty), material, T(p) @ (rot or Matrix.Identity(4)), line)

    def cyl(self, a, b, r0, r1, material, bev=0.5, line=None, seg=28):
        a, b = Vector(a), Vector(b)
        L = max(0.05, round((b - a).length, 2))
        self.add(cyl_mesh(r0, r1, L, bev, seg), material, aim_matrix(a, b), line)

    def tube(self, pts, radii, material, line=None, seg=14):
        self.add(tube_mesh([tuple(p) for p in pts], radii, seg), material, None, line)

    def prism(self, pts, h, material, M=None, bev=0.3, line=None):
        self.add(prism_mesh(pts, h, bev), material, M, line)

    def merge(self, other, M=None):
        for me, ma, X, line in other.parts:
            self.parts.append((me, ma, self.stack[-1] @ (M or Matrix.Identity(4)) @ X, line))

    def place(self, col, row, cw, ch, yaw=0.0, base=0.0, pre=None):
        """Instance the model in grid cell (col, row) of cw×ch world units; its ground point sits `base` above the cell's bottom."""
        if CELL:
            cw, ch, base = CELL
        h = (row + 1) * ch - base
        off = Vector(((col + 0.5) * cw, -h / SE, 0))  # all cells stand on one ground plane, so they never shade each other from above
        root = T(off) @ R('Z', yaw)
        if pre is not None:
            root = root @ pre
        lines = {}
        coll = bpy.context.collection
        for me, ma, M, line in self.parts:
            o = bpy.data.objects.new('p', me)
            coll.objects.link(o)
            o.matrix_world = root @ M
            if ma is not None:
                if len(me.materials) == 0:
                    me.materials.append(None)
                o.material_slots[0].link = 'OBJECT'
                o.material_slots[0].material = ma
            # pass index = ink group; groups whose name starts with '~' (small features) get finer lines
            if line is None or line not in lines:
                Model._pid += 1
                pid = 1 + Model._pid % 14000 + (THIN if line and line[0] == '~' else 0)
                if line is not None:
                    lines[line] = pid
            else:
                pid = lines[line]
            o.pass_index = pid
            o['z0'] = off.z
            if ma is not None and ma.name.startswith('holdout'):
                o.is_holdout = True


def ik2(a, t, l1, l2, bend):
    """Two-bone reach: returns (joint, end) from root `a` towards target `t`, bending towards `bend`."""
    a, t, bend = Vector(a), Vector(t), Vector(bend)
    d = t - a
    L = d.length
    if L > (l1 + l2) * 0.999:
        t = a + d.normalized() * (l1 + l2) * 0.999
        d = t - a
        L = d.length
    if L < 1e-4:
        return a + bend.normalized() * l1, t
    x = (l1 * l1 - l2 * l2 + L * L) / (2 * L)
    h = math.sqrt(max(0, l1 * l1 - x * x))
    u = d / L
    b = bend - u * bend.dot(u)
    b = b.normalized() if b.length > 1e-5 else Vector((0, 0, 1))
    return a + u * x + b * h, t


# ---------------------------------------------------------------------------------------------
# rendering a grid of cells
# ---------------------------------------------------------------------------------------------
def _camera(cols, rows, cw, ch, ppu):
    sc = bpy.context.scene
    W, H = cols * cw, rows * ch
    cam = bpy.data.cameras.new('cam')
    cam.type = 'ORTHO'
    cam.ortho_scale = max(W, H)
    cam.clip_end = 100000
    co = bpy.data.objects.new('cam', cam)
    sc.collection.objects.link(co)
    centre = Vector((W / 2, -H / 2 / SE, 0))
    co.location = centre - CAM_FWD * 6000
    co.rotation_euler = (math.radians(90 - ELEV), 0, 0)
    sc.camera = co
    r = sc.render
    r.resolution_x, r.resolution_y = round(W * ppu), round(H * ppu)
    return W, H


def render_grid(path, cols, rows, cw, ch, ppu, samples=None):
    """Render cols×rows cells of cw×ch world units at `ppu` pixels per unit to a multilayer EXR."""
    _camera(cols, rows, cw, ch, ppu)
    sc = bpy.context.scene
    if samples:
        sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def render_shadows(path, cols, rows, cw, ch, ppu, samples=16):
    """Only the shadows (sun and sky) the models drop on the ground, as alpha."""
    sc = bpy.context.scene
    W, H = _camera(cols, rows, cw, ch, ppu)
    for o in sc.objects:
        if o.type == 'MESH':
            o.visible_camera = False
    bpy.ops.mesh.primitive_plane_add(size=1, location=(W / 2, -H / 2 / SE, -0.06))
    pl = bpy.context.object
    pl.scale = (W * 1.4, H / SE * 1.4, 1)
    pl.is_shadow_catcher = True
    sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def yaw_for_screen_angle(theta):
    """
    Model yaw (degrees) that makes a model look along the on-screen angle `theta` (radians, game
    convention: 0 = right, positive = clockwise/down). Undoes the camera's vertical squash, so a gun
    points exactly where its bullets go.
    """
    x, y = math.cos(theta), -math.sin(theta) / SE  # ground direction in Blender axes (y up/north)
    # model front is -Y: rotating by yaw sends it to (sin yaw, -cos yaw)
    return math.degrees(math.atan2(x, -y))
