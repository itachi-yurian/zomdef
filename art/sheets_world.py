"""Sheet definitions for buildings and the world. Most sprites come with a shadow sprite ('<key>#s')."""
import math

import buildings as B
import world as W
from kit import *

D17 = [90 - i * 11.25 for i in range(17)]


def sheet(name, C, base, shadow=None, **k):
    cw, ch = C if isinstance(C, tuple) else (C, C)
    return dict(name=name, cells=[], cw=cw, ch=ch, base=base, ppu=2.0, low=1.25, light=world_object_light, shadow=shadow, **k)


def put(s, key, fn, yaw=0.0):
    s['cells'].append((key, lambda col, row: fn().place(col, row, s['cw'], s['ch'], yaw, base=s['base'])))


def wall_piece(kind, lv, mask):
    """mask: 1 = joined on the left, 2 = on the right. Joined sides run on under the neighbour and get cropped away."""
    m = Model()
    fn = B.WALLS[kind]
    for dx, bit in ((-32, 1), (32, 2)):
        if mask & bit:
            m.push(T(B.P(dx, 0, 0)))
            m.merge(fn(lv, 1))
            m.pop()
    m.merge(fn(lv, 0))
    return m


def crop_joined(key, cell, R0, cw):
    """Cut the neighbours off again at the tile border."""
    mask = int(key.rsplit('/', 1)[1])
    mid, half = cell.shape[1] / 2, 16 * R0
    if mask & 1:
        cell[:, :round(mid - half)] = 0
    if mask & 2:
        cell[:, round(mid + half):] = 0
    return cell


def walls():
    s = sheet('b_walls', (100, 84), 28, shadow=(110, 100, 40), finish=crop_joined, noshadow=lambda k: not k.endswith('/0'))
    for k in B.WALLS:
        for lv in (1, 2, 3):
            for mask in range(4):
                put(s, '%s/%d/%d' % (k, lv, mask), lambda k=k, lv=lv, mask=mask: wall_piece(k, lv, mask))
    return s


def gates():
    s = sheet('b_gates', (92, 120), 50, shadow=(140, 130, 60))
    for k in ('wood_gate', 'reinforced_gate'):
        for lv in (1, 2, 3):
            for v in (0, 1):
                for o in (0, 1):
                    put(s, '%s/%d/%s%d' % (k, lv, 'v' if v else 'h', o), lambda k=k, lv=lv, v=v, o=o: B.gate(k, lv, v, o))
    return s


def structures():
    s = sheet('b_struct', (88, 108), 42, shadow=(150, 124, 56))
    for k in ('spike_trap', 'electric_trap', 'landmine'):
        for lv in (1, 2, 3):
            put(s, '%s/%d' % (k, lv), lambda k=k, lv=lv: B.SIMPLE[k](lv))
    for k in B.TURRETS:
        for lv in (1, 2, 3):
            put(s, '%s/%d' % (k, lv), lambda k=k, lv=lv: B.turret_base(k, lv))
    for k in ('frost_tower', 'generator', 'storage', 'crafting_station', 'repair_station'):
        for lv in (1, 2, 3):
            put(s, '%s/%d' % (k, lv), lambda k=k, lv=lv: B.SIMPLE[k](lv))
    put(s, 'core/1', B.core)
    put(s, 'crystal', B.core_crystal)
    put(s, 'fan', B.fan_blades)
    return s


def heads(kind):
    C = 96 if kind == 'sniper_turret' else 80
    s = sheet('b_head_%s' % kind, C, C * 0.36)
    s['light'] = character_light  # turned heads are mirrored, so they need the symmetric light
    for lv in (1, 2, 3):
        for i, d in enumerate(D17):
            put(s, '%d/%d' % (lv, i), lambda lv=lv: B.turret_head(kind, lv), yaw_for_screen_angle(math.radians(d)))
    return s


def nature():
    s = sheet('w_nature', (92, 96), 28, shadow=(190, 150, 60), noshadow=lambda k: k.startswith('trunk'))
    put(s, 'trunk/leafy', lambda: W.trunk('leafy'))
    put(s, 'trunk/pine', lambda: W.trunk('pine'))
    for n in W.LEAF:
        put(s, 'canopy/' + n, lambda n=n: W.canopy(n))
    for i in range(3):
        put(s, 'rock/%d' % i, lambda i=i: W.rock(i))
        put(s, 'iron/%d' % i, lambda i=i: W.rock(i, 'iron'))
        put(s, 'gold/%d' % i, lambda i=i: W.rock(i, 'gold'))
        put(s, 'bush/%d' % i, lambda i=i: W.bush(i))
        put(s, 'crate/%d' % i, lambda i=i: W.crate(i, 0))
        put(s, 'crate/%do' % i, lambda i=i: W.crate(i, 1))
    return s


def leftovers():
    """Stumps and rubble: shown where a tree or rock was, until it is back."""
    s = sheet('w_left', (64, 52), 19, shadow=(84, 64, 24))
    put(s, 'tree/leafy0', lambda: W.stump('leafy', 0))
    put(s, 'tree/leafy1', lambda: W.stump('leafy', 1))
    put(s, 'tree/pine0', lambda: W.stump('pine', 0))
    put(s, 'rock/0', lambda: W.broken_rock(0))
    put(s, 'rock/1', lambda: W.broken_rock(1))
    put(s, 'iron/0', lambda: W.broken_rock(0, 'iron'))
    put(s, 'gold/0', lambda: W.broken_rock(1, 'gold'))
    return s


def big():
    s = sheet('w_big', (150, 176), 78, shadow=(210, 190, 84))
    put(s, 'nest', W.nest)
    for i in range(3):
        for o in (0, 1):
            put(s, 'wreck/%dh%s' % (i, 'o' if o else ''), lambda i=i, o=o: W.wreck(i, o), 90)
            put(s, 'wreck/%dv%s' % (i, 'o' if o else ''), lambda i=i, o=o: W.wreck(i, o), 0)
        put(s, 'ruin/%dh' % i, lambda i=i: W.ruin(i, 0))
        put(s, 'ruin/%dv' % i, lambda i=i: W.ruin(i, 1))
    return s


def gas():
    """What stands around the gas (see frontend: core/art/heli.js)."""
    s = sheet('w_gas', (100, 104), 34, shadow=(150, 124, 44))
    for v in (0, 1):
        put(s, 'sign/%d' % v, lambda v=v: W.gas_sign(v))
        put(s, 'drum/%d' % v, lambda v=v: W.gas_drum(v))
    return s


def fences():
    s = sheet('w_fence', (56, 80), 30, shadow=(110, 100, 40))
    for p in ('h', 'v', 'post'):
        put(s, p, lambda p=p: W.fence(p))
    return s


def houses(v):
    s = sheet('w_house%d' % v, (246, 260), 110, shadow=(330, 280, 120), noshadow=lambda k: not k.startswith('roof'))
    for tw in (6, 7):
        for th in (5, 6):
            put(s, 'base/%dx%d' % (tw, th), lambda tw=tw, th=th: W.house_base(v, tw, th))
            put(s, 'roof/%dx%d' % (tw, th), lambda tw=tw, th=th: W.house_roof(v, tw, th))
    for n in (1, 3, 4):
        put(s, 'side/%d' % n, lambda n=n: W.house_side(v, n))
    for n, r in ((2, 1), (2, 0), (3, 0)):
        put(s, 'front/%d%s' % (n, 'l' if r else 'r'), lambda n=n, r=r: W.house_front(v, n, bool(r)))
    return s


def decals():
    s = sheet('w_decal', (34, 34), 12, post=dict(outer=0.5, inner=0.45, thin=0.26))
    for n in W.DECALS:
        put(s, n, lambda n=n: W.decal(n))
    return s


def objects():
    """Shells, chips, projectiles and the bomb."""
    import objects as O
    s = sheet('fx_obj', 34, 17, post=dict(outer=0.8, inner=0.5, thin=0.28))
    s['light'] = character_light
    M = lambda i, n, tilt: R('Z', i * 360 / n) @ R('X', tilt)

    def spin(key, fn, n, tilt, roll=0.0):
        for i in range(n):
            s['cells'].append(('%s/0/%d' % (key, i), lambda col, row, i=i: fn().place(col, row, 34, 34, 0, base=17, pre=R('Z', i * 360 / n) @ R('X', tilt + math.sin(i * 1.7) * roll) @ R('Y', i * roll))))
    spin('casing', lambda: O.casing(), 6, 20)
    spin('shell', lambda: O.casing(True), 6, 20)
    for k in ('wood', 'stone', 'metal', 'dirt'):
        for v in (0, 1):
            spin('%s%d' % (k, v), lambda k=k, v=v: O.chip(k, v), 6, 24, 37)
    spin('grenade', lambda: grenade_model(O), 8, 35, 20)
    for k, fn in (('bolt', O.bolt), ('rocket', O.rocket)):
        for i, d in enumerate(D17):
            put(s, '%s/%d/0' % (k, i), fn, yaw_for_screen_angle(math.radians(d)))
    for i in range(9):
        s['cells'].append(('pack/%d/0' % i, lambda col, row, i=i: O.c4().place(col, row, 34, 34, yaw_for_screen_angle(math.radians(90 - i * 22.5)), base=17, pre=T(V(0, -3, 0)) @ R('X', 90) @ S(0.62))))
    s['cells'].append(('c4/0/0', lambda col, row: O.c4().place(col, row, 34, 34, 24, base=15)))
    return s


def grenade_model(O):
    m = Model()
    O.grenade(m)
    return m


def rubble():
    import objects as O
    s = sheet('fx_rubble', (92, 80), 38, post=dict(outer=0.8, inner=0.5, thin=0.28))
    for k in ('wood', 'stone', 'metal'):
        for b in (0, 1):
            put(s, '%s/%d/0' % (k, b), lambda k=k, b=b: O.rubble(k, b))
    return s


def icons():
    import objects as O
    s = sheet('ui_icons', 64, 32, post=dict(outer=1.5, inner=0.8, thin=0.42))
    s['light'], s['low'] = character_light, None

    def go(col, row, fn):
        m, pre = fn()
        m.place(col, row, 64, 64, 0, base=32, pre=O.fit(m, pre))
    for n, fn in O.icons().items():
        s['cells'].append((n, lambda col, row, fn=fn: go(col, row, fn)))
    return s


def sheets():
    s = {'b_walls': walls, 'b_gates': gates, 'b_struct': structures, 'w_nature': nature, 'w_left': leftovers, 'w_big': big, 'w_fence': fences, 'w_gas': gas, 'w_decal': decals, 'fx_obj': objects, 'fx_rubble': rubble, 'ui_icons': icons}
    for k in B.TURRETS:
        s['b_head_' + k] = lambda k=k: heads(k)
    for v in range(3):
        s['w_house%d' % v] = lambda v=v: houses(v)
    return s
