"""Sheet definitions for survivors and vehicles (creatures live in bake.py)."""
import math

import people
import pets
import vehicles
from kit import *
from weapons import WEAPONS

D9 = [90 - i * 22.5 for i in range(9)]
D17 = [90 - i * 11.25 for i in range(17)]
MASKS = tuple(AOVS)
GUNS = [w for w, d in WEAPONS.items() if d['hold'] in ('rifle', 'pistol', 'shoulder')]
MELEE = [w for w, d in WEAPONS.items() if d['hold'] in ('slash', 'chop')]


def put(cells, key, fn, deg, C, base):
    def go(col, row):
        fn().place(col, row, C, C, yaw_for_screen_angle(math.radians(deg)), base=base)
    cells.append((key, go))


def sheet(name, C, base, **k):
    return {**dict(name=name, cells=[], cw=C, ch=C, base=base, ppu=2.0, low=1.25), **k}


def player(name, C, base, **k):
    """A sheet of (parts of) survivors: in their own light and lines, and finer than the rest, because that is where everybody looks."""
    return sheet(name, C, base, **{**dict(masks=MASKS, light=people.player_light, post=people.POST, ppu=2.5, render=4.5, samples=10), **k})


def legs_sheet():
    s = player('p_legs', 54, 19, masks=())
    for i, d in enumerate(D9):
        for f in range(8):
            put(s['cells'], 'run/%d/%d' % (i, f), lambda f=f: people.legs('run', f / 8), d, 54, 19)
    for a in ('idle', 'sit', 'ride'):
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (a, i), lambda a=a: people.legs(a, 0), d, 54, 19)
    return s


def head_sheet():
    s = player('p_head', 60, 16)
    for mood in ('brave', 'brave_f', 'zombie', 'dizzy'):
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (mood, i), lambda mood=mood: people.head(mood=mood), people.glance(d), 60, 16)
    for st in people.HAIRS:
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (st, i), lambda st=st: people.hair_layer(st), people.glance(d), 60, 16)
    for st in people.UNDER:
        for i, d in enumerate(D9):
            put(s['cells'], '%s_under/%d/0' % (st, i), lambda st=st: people.hair_layer(st, True), people.glance(d), 60, 16)
    return s


def mood_sheet():
    """The faces for dances (only loaded once somebody dances)."""
    s = player('p_mood', 60, 16)
    for mood in people.MOODS:
        for f in ('', '_f'):
            for i, d in enumerate(D9[:6]):  # from behind there is nothing to see
                put(s['cells'], '%s%s/%d/0' % (mood, f, i), lambda mood=mood, f=f: people.head(mood=mood + f), people.glance(d), 60, 16)
    return s


def hats_sheet():
    s = player('p_hats', 88, 22, ppu=2.0, render=4.0)  # (feelers and horns reach far up; what stays empty is cut off)
    for h in people.HATS:
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (h, i), lambda h=h: people.hat_layer(h), people.glance(d), 88, 22)
    return s


def upper_sheet(w, armor):
    C = 96 if w in ('sniper_rifle', 'axe', 'bat', 'crowbar', 'machete') else 84  # long things need a wider cell
    s = player('p_u_%s%s' % (w, '_a' if armor else ''), C, C * 0.36)
    hold = WEAPONS[w]['hold'] if w in WEAPONS else w
    B = C * 0.36
    if hold in ('rifle', 'pistol', 'shoulder'):
        for i, d in enumerate(D17):
            put(s['cells'], 'hold/%d/0' % i, lambda: people.upper(w, 0, armor), d, C, B)
    else:
        n = {'slash': 6, 'chop': 6, 'throw': 4, 'claws': 6}[hold]
        for i, d in enumerate(D9):
            for f in range(n):
                put(s['cells'], 'hold/%d/%d' % (i, f), lambda f=f: people.upper(w, f, armor), d, C, B)
    return s


def misc_sheet(armor):
    s = player('p_u_misc%s' % ('_a' if armor else ''), 64, 22)
    for a in ('drive', 'hurt', 'empty'):
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (a, i), lambda a=a: people.upper(a, 0, armor), d, 64, 22)
    return s


def hero_sheet():
    """One survivor from close by, looking a little to the right: portraits and the wardrobe."""
    C, B, d = 84, 24, D9[1]
    s = player('p_hero', C, B, ppu=6.0, low=5.0, render=9.0, post={**people.POST, 'inner': 0.66, 'outer': 1.25, 'thin': 0.36})
    put(s['cells'], 'legs', lambda: people.legs('idle', 0), d, C, B)
    for w in ('empty', 'assault_rifle', 'claws'):
        put(s['cells'], 'body/' + w, lambda w=w: people.upper(w), d, C, B)
    for mood in ('brave', 'brave_f', 'zombie', 'dizzy'):
        put(s['cells'], 'head/' + mood, lambda mood=mood: people.head(mood=mood), d, C, B)
    for st in people.HAIRS:
        put(s['cells'], 'hair/' + st, lambda st=st: people.hair_layer(st), d, C, B)
    for st in people.UNDER:
        put(s['cells'], 'hair/%s_under' % st, lambda st=st: people.hair_layer(st, True), d, C, B)
    for h in people.HATS:
        put(s['cells'], 'hat/' + h, lambda h=h: people.hat_layer(h), d, C, B)

    put(s['cells'], 'pet/dog', lambda: big(pets.dog('sit', 0.2), 1.9), d, C, B)
    put(s['cells'], 'pet/drone', lambda: big(pets.drone(1), 1.75, 24), d, C, B)

    def gun(col, row):  # what the weapon skins are shown on
        import objects
        m, pre = objects.gun('assault_rifle', 24)
        m.place(col, row, C, C, 0, base=C / 2, pre=S(0.55) @ objects.fit(m, pre))
    s['cells'].append(('gun', gun))
    return s


def big(m, k, up=0):
    out = Model()
    out.merge(m, T(0, 0, up) @ S(k))
    return out


def dog_sheet():
    s = sheet('pet_dog', 56, 18, masks=MASKS)
    for kind, n in (('run', 8), ('sit', 4), ('bite', 3)):
        for i, d in enumerate(D9):
            for f in range(n):
                put(s['cells'], '%s/%d/%d' % (kind, i, f), lambda kind=kind, f=f, n=n: pets.dog(kind, (f + (0.5 if kind == 'bite' else 0)) / n), d, 56, 18)
    return s


def drone_sheet():
    s = sheet('pet_drone', 48, 24, masks=MASKS)
    for i, d in enumerate(D9):
        for f in range(4):
            put(s['cells'], 'fly/%d/%d' % (i, f), lambda f=f: pets.drone(f), d, 48, 24)
    return s


def vehicle_sheet(kind):
    fn, C = (vehicles.car, 104) if kind == 'car' else (vehicles.motorcycle, 84)
    s = sheet('v_' + kind, C, C * 0.42, masks=('blade',), glass='front')
    for layer in ('back', 'front'):
        for i, d in enumerate(D9):
            put(s['cells'], '%s/%d/0' % (layer, i), lambda d=d, layer=layer: fn(d, layer), d, C, C * 0.42)
    return s


def heli_sheet(k):
    """The helicopter flies towards one of the four corners of the map, and a match needs only that one: a sheet for each (0 right and down, 1 left and down, 2 left and up, 3 right and up)."""
    deg = (45, 135, -135, -45)[k]
    s = sheet('v_heli%d' % k, 0, 0, shadow=(300, 270, 110), post=dict(inner=0.95, outer=1.5, thin=0.5), light=world_object_light)
    s.update(cw=240, ch=250, base=100)
    s['cells'].append(('body', lambda col, row: vehicles.helicopter(-1 if k in (0, 3) else 1).place(col, row, 240, 250, yaw_for_screen_angle(math.radians(deg)), base=100)))
    return s


def sheets():
    s = {**{'v_heli%d' % k: (lambda k=k: heli_sheet(k)) for k in range(4)}, 'p_legs': legs_sheet, 'p_head': head_sheet, 'p_mood': mood_sheet, 'p_hats': hats_sheet, 'p_hero': hero_sheet, 'pet_dog': dog_sheet, 'pet_drone': drone_sheet, 'v_car': lambda: vehicle_sheet('car'), 'v_motorcycle': lambda: vehicle_sheet('motorcycle')}
    for a in (False, True):
        s['p_u_misc' + ('_a' if a else '')] = lambda a=a: misc_sheet(a)
        for w in GUNS + MELEE + ['grenade', 'claws']:
            s['p_u_%s%s' % (w, '_a' if a else '')] = lambda w=w, a=a: upper_sheet(w, a)
    return s
