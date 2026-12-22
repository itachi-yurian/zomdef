"""Zombies, bosses and people: idle groans by type, attacks, pain, deaths, screams, roars and every boss attack."""
import numpy as np

import sampler as sp
from dsp import *  # noqa: F403
from dsp import bp, curve, db, decay, drive, eq, fade, fit, glide, hp, limit, lp, Mix, modal, norm, phase, pink, rng, room, secs, sine, sweep, throat, thump, tract, tt, voice, wet, white
from kit import boomy, click, crunch, metal, outdoors, snd, squelch
from sfx_combat import blast, explosion, whoosh

DEAD = [(0, 'u'), (.35, 'a'), (1, 'o')]


def groan(seed, d=1.5, f=162, a=.87, b=.79, size=.85, rough=.56, sub=.46, br=.17, oq=.73, gur=.18, tre=.98, tight=.86, soft=1700, drv=2.0, v=DEAD, env=None, echo=.17):
    """The settings come from a search judged by a sound recogniser (it hears "groan" and "grunt")."""
    r = rng(seed)
    f *= r.uniform(.93, 1.08)
    d *= r.uniform(.88, 1.12)
    env = env or [(0, 0), (.12, .7), (.4, 1), (.75, .6), (1, 0)]
    x = voice(d, [(0, f * a), (d * .35, f), (d, f * b)], [(t * d, q) for t, q in v], size * r.uniform(.96, 1.05), rough, sub, br, oq, [(t * d, g) for t, g in env], seed, gur, tre, tight, soft)
    return outdoors(norm(throat(x, drv, size)), echo, seed % 3)


def growl(seed, d=.96, f=90, size=1.88, a=.69, b=.57, rough=.9, sub=.28, gur=.7, br=.05, oq=.82, tight=.7, soft=4800, drv=3.5, v=((0, 'o'), (.35, 'a'), (1, 'u')), echo=.3, env=None):
    return groan(seed, d, f, a, b, size, rough, sub, br, oq, gur, .45, tight, soft, drv, list(v), env, echo)


def roar(seed, d=1.75, f=150, size=2.0, rough=.48, sub=.2, br=.7, oq=.74, gur=.3, tight=1.3, soft=7200, drv=4, mix=.42, air=.35, tail=.27, v=((0, 'o'), (.2, 'a'), (.7, 'a'), (1, 'u')), up=1.15):
    r = rng(seed)
    f *= r.uniform(.95, 1.05)
    vw = [(t * d, q) for t, q in v]
    a = voice(d, [(0, f * .7), (d * .18, f * up), (d * .6, f), (d, f * .5)], vw, size, rough, sub, br, oq, [(0, 0), (d * .1, .9), (d * .3, 1), (d * .7, .7), (d, 0)], seed, gur, 0, tight, soft)
    b = voice(d, [(0, f * 1.1), (d * .18, f * 1.65 * up), (d * .6, f * 1.6), (d, f * .8)], vw, size * .8, 1, sub, br, oq, [(0, 0), (d * .14, .8), (d * .3, 1), (d * .6, .6), (d, 0)], seed + 50, gur, 0, tight, soft)
    n = tract(pink(d, seed, -3) * curve([(0, 0), (d * .1, 1), (d * .6, .7), (d, 0)], d), vw, d, size, 2)
    y = throat(norm(a, 1) + norm(b, 1) * mix + norm(n, 1) * air, drv, size)
    return wet(norm(y), room(1.4, 1.6, .4, .03, 8, .05, 9, 1), tail, tail=1.2)


def body(x, seed, at, heavy=1.0):
    """The corpse drops: a soft double thud with a splat."""
    m = Mix().add(x)
    m.add(thump(120 / heavy ** .5, 48, .22, .03, .17), at, .75 * heavy).add(lp(white(.09, seed), 900) * decay(.09, .07), at, .9 * heavy)
    return m.add(squelch(.16, 900, 260, seed + 3, 4, .8), at + .01, .5).add(thump(105, 52, .14, .03, .1), at + .13, .35 * heavy).x


# ---- idle: heard now and then from the nearest ones -------------------------------------------------------------------
@snd('z_walker', 7, -26)
def _(i):
    v = [DEAD, [(0, 'o'), (.5, 'V'), (1, 'u')], [(0, 'm'), (.3, 'a'), (1, 'o')], [(0, 'V'), (.6, 'o'), (1, 'u')]][i % 4]
    return groan(800 + i, (1.5, 1.1, 1.7, 1.25, 1.4, 1.0, 1.6)[i], (150, 172, 138, 165, 128, 180, 146)[i], size=(.9, .85, 1.0, .88, 1.05, .82, .95)[i], v=v)


@snd('z_runner', 5, -26)
def _(i):  # quick, raspy, hungry
    return groan(820 + i, (.7, .5, .8, .6, .55)[i], (228, 250, 205, 240, 218)[i], .7, .62, .8, .85, .3, .5, .7, .45, .5, .9, 4200, 2.8, [(0, 'V'), (.3, 'A'), (1, 'V')], [(0, 0), (.08, 1), (.4, .85), (1, 0)])


@snd('z_brute', 5, -23.5)
def _(i):
    return growl(840 + i, (1.2, .95, 1.4, 1.1, 1.0)[i], (78, 88, 70, 84, 94)[i], (1.95, 1.85, 2.1, 1.9, 1.8)[i])


@snd('z_crawler', 4, -27)
def _(i):  # a rattling breath close to the ground
    d = (.9, .7, 1.0, .8)[i]
    x = growl(860 + i, d, (105, 120, 95, 112)[i], .95, .8, .75, 1, .2, .7, .8, .6, 1.1, 6000, 2.2, ((0, 'r'), (.5, 'A'), (1, 'r')), .12)
    t = tract(pink(d, i, -1) * curve([(0, 0), (d * .3, 1), (d, 0)], d), 'A', d, .9, 2)
    return fit(x, d + .4) + fit(t / (np.abs(t).max() + 1e-9) * .35, d + .4)


@snd('z_shielder', 3, -26)
def _(i):  # groaning behind a riot helmet
    x = groan(870 + i, (1.2, 1.4, 1.0)[i], (118, 108, 126)[i], size=1.12)
    return eq(x, ('lp', 1500, .8), ('peak', 420, 1.6, 6)) + eq(x, ('bp', 2600, 1)) * .15


@snd('z_exploder', 4, -25)
def _(i):  # bloated: every breath bubbles
    x = groan(880 + i, (1.1, .9, 1.3, 1.0)[i], (112, 126, 102, 118)[i], size=1.25, gur=.6, rough=.8)
    m = Mix().add(x)
    r = rng(i + 5)
    for k in range(6):
        m.add(squelch(.14, r.uniform(420, 900), r.uniform(500, 1400), 881 + i * 9 + k, 6, 1.4), r.uniform(.05, .8), .5)
    return m.x


@snd('z_spitter', 4, -25)
def _(i):  # gargling
    x = groan(890 + i, (.9, 1.1, .8, 1.0)[i], (190, 175, 205, 182)[i], .85, .9, .9, .7, .3, .4, .7, .7, .3, .9, 3400, 2.4, [(0, 'u'), (.4, 'o'), (1, 'V')])
    return Mix().add(x).add(squelch(.8, 700, 1500, 892 + i, 5, 4), .05, .9).x


@snd('z_splitter', 3, -25)
def _(i):  # two throats in one body
    a = groan(900 + i, 1.2, 150, size=1.05)
    return Mix().add(a).add(groan(910 + i, 1.0, 213, size=.86), .06, .8).x


@snd('z_screamer', 3, -25)
def _(i):  # a thin wail before the scream
    return groan(920 + i, (1.3, 1.1, 1.5)[i], (390, 430, 360)[i], .8, .72, .78, .35, .1, .7, .75, 0, 2.2, .9, 4200, 1.4, [(0, 'u'), (.5, 'o'), (1, 'u')])


@snd('z_leaper', 4, -25)
def _(i):  # a clicking, birdlike chatter
    d = (.55, .7, .5, .62)[i]
    f = (300, 270, 330, 285)[i]
    x = voice(d, [(0, f), (d * .4, f * 1.3), (d, f * .8)], [(0, 'e'), (d, 'A')], .75, .7, .3, .5, .7, [(0, 0), (.05, 1), (d * .7, .8), (d, 0)], 930 + i, 0, 0, .9, 6000)
    x = x * (.12 + .88 * (np.sin(phase(np.linspace(24, 13, len(x)))) > -.1))
    return outdoors(throat(x, 2.4, .8), .2, i % 3)


@snd('z_raider', 4, -25)
def _(i):  # raiders are people: short barks
    return groan(940 + i, (.32, .26, .4, .3)[i], (165, 185, 150, 175)[i], .95, .7, .95, .25, .05, .2, .6, 0, 0, .8, 4200, 1.8, [[(0, 'e'), (1, 'e')], [(0, 'o'), (1, 'o')], [(0, 'a'), (.5, 'e'), (1, 'i')], [(0, 'V'), (1, 'V')]][i], [(0, 0), (.06, 1), (.5, .8), (1, 0)])


# ---- attacks, pain, death -----------------------------------------------------------------------------------------------
@snd('z_attack', 7, -21)
def _(i):  # a snarl and snapping teeth
    d = (.42, .36, .5, .4, .46, .38, .44)[i]
    x = groan(1000 + i, d, (205, 235, 180, 220, 196, 245, 210)[i], .75, .7, (.92, .85, 1.02, .9, .98, .82, .94)[i], .9, .35, .5, .7, .4, .2, .9, 5000, 3, [(0, 'V'), (.4, 'A'), (1, 'e')], [(0, 0), (.12, 1), (.6, .8), (1, 0)])
    m = Mix().add(x).add(whoosh(1010 + i, .18, 700, 2400, 900, 1.6), d * .35, .5)
    c = modal(.05, [(1450, .03, 1), (3100, .02, .7), (5200, .015, .4)], i, .06)
    return m.add(c, d * .72, .6).add(squelch(.1, 1200, 500, 1020 + i, 4, .6), d * .74, .5).x


@snd('z_attack_big', 4, -18)
def _(i):
    x = growl(1030 + i, (.75, .65, .85, .7)[i], (98, 110, 90, 104)[i], 1.85)
    return Mix().add(x).add(whoosh(1040 + i, .3, 200, 900, 300, 1.1, 2.6), .16, .9).add(thump(110, 42, .3, .04, .24), .36, .8).x


@snd('z_hit_wall', 5, -21)
def _(i):  # fists on a building (the material's own sound is added)
    m = Mix().add(drive(thump(190, 74, .16, .025, .12), 2.6), 0, .5).add(bp(white(.09, 1050 + i), 620, .8) * decay(.09, .07), 0, 1.9)
    return m.add(squelch(.08, 800, 350, 1055 + i, 3, .4), .003, .4).x


@snd('z_hurt', 7, -24)
def _(i):
    return groan(1060 + i, (.26, .3, .22, .34, .28, .24, .32)[i], (196, 178, 215, 170, 188, 225, 182)[i], 1.1, .72, (.92, .98, .85, 1.02, .95, .82, 1.0)[i], .7, .3, .35, .7, .25, 0, .9, 3200, 2.4, [(0, 'V'), (1, 'o')], [(0, 0), (.08, 1), (.5, .7), (1, 0)], .1)


@snd('z_die', 8, -19.5)
def _(i):  # the last groan slides down, then the body drops
    d = (.75, .6, .9, .65, .8, .7, .85, .55)[i]
    x = groan(1080 + i, d, (190, 215, 165, 205, 178, 198, 172, 225)[i], 1.05, .42, (.92, .86, 1.02, .88, .98, .9, 1.0, .82)[i], .7, .45, .35, .72, .35, .6, .9, 2800, 2.6, [[(0, 'a'), (.4, 'V'), (1, 'u')], [(0, 'V'), (1, 'o')], [(0, 'A'), (.5, 'a'), (1, 'u')]][i % 3], [(0, 0), (.06, 1), (.45, .8), (1, 0)])
    m = Mix().add(squelch(.22, 1300, 260, 1090 + i, 4, 1.2), 0, .8).add(body(x * .9, i, d * .72, .8))
    return m.x


@snd('z_die_big', 4, -15.5)
def _(i):
    x = growl(1100 + i, (1.3, 1.1, 1.5, 1.2)[i], (110, 122, 100, 115)[i], 1.8, 1.1, .4)
    return Mix().add(squelch(.35, 1000, 180, 1110 + i, 4, 2), 0, 1).add(body(x, i, .75, 1.7)).x


@snd('z_die_small', 4, -21)
def _(i):
    x = groan(1120 + i, .42, (300, 340, 270, 320)[i], 1.1, .5, .72, .8, .3, .5, .7, .3, 0, .9, 5200, 2.4, [(0, 'A'), (1, 'V')], [(0, 0), (.08, 1), (.4, .7), (1, 0)])
    return Mix().add(x).add(squelch(.2, 1700, 420, 1125 + i, 4, 1.4), 0, 1).x


@snd('gore', 6, -21)
def _(i):  # bits land
    r = rng(1130 + i)
    m = Mix().add(squelch(.26, 1400, 260, 1131 + i, 4, 1.6), 0, 1).add(crunch(.12, 900, 700, 3400, 1140 + i), 0, .6)
    for k in range(3):
        m.add(squelch(.1, r.uniform(700, 1500), 350, 1150 + i * 5 + k, 4, .6), .12 + .06 * k * r.uniform(.6, 1.4), .45)
    return m.x


@snd('scream', 3, -13.5)
def _(i):  # the screamer: two voices a rough second apart
    d = 1.5
    f = (820, 900, 760)[i]
    p = [(0, f * .55), (.12, f * 1.1), (.8, f), (d, f * .5)]
    v = [(0, 'a'), (.4, 'A'), (d, 'a')]
    e = [(0, 0), (.06, 1), (.9, .9), (d, 0)]
    a = voice(d, p, v, .82, .55, .15, .4, .68, e, 1160 + i, 0, 1.2, .8, 7000)
    b = voice(d, [(t, q * 1.09) for t, q in p], v, .78, .8, .3, .6, .7, e, 1165 + i, 0, 1.4, .8, 7000)
    return wet(norm(throat(norm(a, 1) + norm(b, 1) * .7, 2.6, .8)), room(1.6, 1.8, .7, .03, 8, .05, 12, 1), .3, tail=1.2)


@snd('leap', 3, -20)
def _(i):
    x = groan(1170 + i, .45, (330, 370, 300)[i], .6, .9, .76, .8, .3, .6, .7, .2, 0, .9, 6500, 2.8, [(0, 'V'), (.5, 'A'), (1, 'i')], [(0, 0), (.3, .7), (.6, 1), (1, 0)])
    return Mix().add(x).add(whoosh(1180 + i, .34, 300, 1500, 600, 1.2), .08, .8).x


# ---- bosses -------------------------------------------------------------------------------------------------------------
@snd('roar', 4, -11, 'world')
def _(i):  # Plaguelord, Juggernaut, Spitter Queen, and a spare
    r = (dict(d=1.7, f=128, size=1.98), dict(d=1.5, f=112, size=2.25, drv=5, rough=.6), dict(d=1.8, f=235, size=1.35, gur=.5, br=.9, up=1.35), dict(d=1.6, f=138, size=1.9))[i]
    m = Mix().add(roar(1200 + i, **r)).add(boomy(1.2, 70, 34, .9, 0, 2.2), .05, .35)
    if i == 2:
        m.add(squelch(1.2, 900, 1500, 1208, 5, 9), .1, .5)
    return m.x


@snd('roar_dig', 1, -10, 'world')
def _(i):  # Gravedigger: it comes up through soil
    m = Mix().add(roar(1220, 2.1, 92, 2.3, .6, .4, .8, gur=.5), .25)
    d = 2.2
    m.add(lp(pink(d, 1221, -4), 420) * curve([(0, 0), (.25, 1), (1.2, .5), (d, 0)], d) * 1.8)
    return m.add(crunch(d, curve([(0, 60), (.3, 500), (1.4, 120), (d, 0)], d), 350, 2400, 1222), 0, .8).x


@snd('roar_fire', 1, -10, 'world')
def _(i):  # Inferno Titan: the roar of a furnace
    d = 2.4
    f = sweep(white(d, 1231), glide([(0, 250), (.4, 1700), (1.4, 900), (d, 260)], d), .6, 'bp') * curve([(0, 0), (.35, 1), (1.4, .7), (d, 0)], d) * 2.2
    f *= 1 + .4 * np.interp(np.arange(secs(d)), np.linspace(0, secs(d), 40), rng(1).uniform(-1, 1, 40))
    return Mix().add(roar(1230, 2.0, 104, 2.4, .55, .3, 1.0, drv=5, air=.6), .1).add(drive(f, 1.6), 0, .75).add(crunch(d, 70, 600, 3200, 1232), .3, .7).x


@snd('roar_bone', 1, -10, 'world')
def _(i):  # Bone Colossus: hollow, with rattling bones
    r = rng(1240)
    m = Mix().add(eq(roar(1240, 2.1, 84, 2.6, .7, .3, .6, gur=.55), ('peak', 300, 1.2, 5)))
    for k in range(34):
        f = r.uniform(420, 1500)
        m.add(modal(.12, [(f, .08, 1), (f * 2.4, .05, .6), (f * 4.3, .03, .3)], k, .02), .15 + 1.9 * r.random() ** 1.3, r.uniform(.12, .42))
    return m.x


@snd('roar_storm', 1, -10, 'world')
def _(i):  # Storm Howler: a wolfish howl with thunder in it
    d = 2.3
    p = [(0, 150), (.35, 330), (1.3, 350), (d, 190)]
    a = voice(d, p, [(0, 'u'), (.4, 'o'), (1.5, 'o'), (d, 'u')], 1.35, .3, .1, .4, .74, [(0, 0), (.2, .9), (1.5, .9), (d, 0)], 1250, .1, .8, .7, 5200)
    m = Mix().add(wet(norm(throat(a, 1.8, 1.3)), room(2, 2.2, .7, .04, 8, .06, 15, 1), .4, tail=1.4))
    return m.add(thunder(1251, 2.6), .1, .55).x


def thunder(seed, d=3.2):
    n = secs(d)
    r = rng(seed)
    e = np.zeros(n)
    t = tt(d)
    for k in range(7):
        a = r.uniform(0, d * .4) if k else 0
        e += np.where(t > a, np.exp(-np.maximum(0, t - a) / r.uniform(.15, .5)), 0) * r.uniform(.4, 1)
    x = sweep(pink(d, seed, -4), glide([(0, 3000), (.2, 700), (d, 120)], d), .6, 'lp') * e * 1.6
    c = hp(white(.25, seed + 1) * (rng(seed).random(secs(.25)) < .3), 1500) * decay(.25, .2)
    return drive(Mix().add(x).add(c, 0, .9).x, 1.8)


@snd('boss_step', 4, -22, 'world')
def _(i):
    m = Mix().add(drive(thump(96, 38, .35, .04, .28), 3), 0, .5).add(bp(white(.2, 1260 + i), 380, .7) * decay(.2, .16), 0, 2.4)
    return m.add(crunch(.22, 420, 400, 2200, 1265 + i), .02, .9).x


@snd('boss_die', 3, -11, 'world')
def _(i):  # a long falling roar, the ground shakes, everything bursts
    m = Mix().add(roar(1270 + i, 2.3, (118, 104, 132)[i], (2.0, 2.3, 1.8)[i], .7, .4, .9, up=1.25), 0, .9)
    m.add(squelch(.6, 900, 160, 1275 + i, 4, 4), 1.25, 1).add(explosion(1276 + i, 1.1, .7, .4, .8), 1.3, .8).add(thump(70, 30, .6, .07, .5), 1.95, 1)
    for k in range(6):
        m.add(squelch(.16, 1000 + 130 * k, 260, 1280 + i * 9 + k, 5, 1), 1.55 + .11 * k, .4)
    return m.x


@snd('windup', 2, -17, 'world')
def _(i):  # drawing breath for a slam
    d = .85
    x = growl(1290 + i, d, 70, 2.2, .7, 1.5, env=[(0, 0), (.5, .5), (.92, 1), (1, 0)])
    return Mix().add(x, 0, .8).add(sweep(pink(d, 1295 + i, -1), glide([(0, 250), (d, 1800)], d), 1.2, 'bp') * curve([(0, 0), (d * .9, 1), (d, 0)], d) * 1.6).x


@snd('slam', 3, -11.5, 'world')
def _(i):  # fists into the ground
    m = Mix().add(boomy(1.1, 105, 30, .75, 0, 2.8), 0, 1.3).add(blast(1300 + i, .3, 5000, 300, 300, 1.8, (110, 40), 1.2, 2, 3, .3, True), 0, .9)
    d = 1.1
    return m.add(crunch(d, curve([(0, 900), (.15, 420), (d, 0)], d), 350, 3000, 1305 + i), .02, .8).add(lp(pink(d, 1310 + i, -5), 260) * decay(d, .9), 0, 1.8).x


@snd('charge', 2, -15, 'world')
def _(i):  # it lowers its head: a grunt, then thundering feet
    m = Mix().add(growl(1320 + i, .8, 104, 1.95))
    for k in range(7):
        m.add(thump(90, 40, .2, .03, .16), .3 + .15 * k * (1 - .02 * k), .5 + .06 * k).add(lp(white(.08, k + i), 700) * decay(.08, .06), .3 + .15 * k * (1 - .02 * k), .7)
    return m.x


@snd('summon', 2, -15, 'world')
def _(i):  # an unnatural chord swells out of the ground
    d = 1.5
    t = tt(d)
    e = curve([(0, 0), (.7, 1), (1.0, .8), (d, 0)], d)
    base = 73.42 * (1, 1.0595)[i]
    x = sum(np.sin(phase(np.full(secs(d), base * k) * (1 + .012 * np.sin(TAU * t * (3 + k * .3) + k)))) * g for k, g in ((1, .5), (1.5, .5), (2.12, .55), (3.0, .5), (4.24, .5), (6.36, .4), (8.5, .25)))  # noqa: F405
    v = tract(pink(d, 1330 + i, -2), [(0, 'u'), (.7, 'o'), (d, 'u')], d, 1.4, .7)
    y = drive(x * .5, 2) * e * .6 + v / (np.abs(v).max() + 1e-9) * 1.1 * e
    return wet(Mix().add(y).add(crunch(d, curve([(0, 20), (.8, 300), (d, 0)], d), 350, 1800, 1335 + i), .2, .6).x, room(1.4, 1.6, .6, .02, 8, .05, 16, 1), .35, tail=1)


@snd('dig', 3, -18, 'world')
def _(i):  # claws and soil
    d = .9
    m = Mix().add(lp(pink(d, 1340 + i, -3), 700) * curve([(0, 0), (.1, 1), (d, 0)], d) * 1.2)
    for k in range(5):
        m.add(sweep(white(.16, 1345 + i * 7 + k), glide([(0, 500), (.05, 1600), (.16, 500)]), .9, 'bp') * decay(.16, .13, .02) * 2, .05 + .15 * k, .8)
    return m.add(crunch(d, curve([(0, 500), (d, 60)], d), 350, 2600, 1350 + i), 0, .9).x


@snd('erupt', 2, -11.5, 'world')
def _(i):  # out of the earth
    m = Mix().add(explosion(1360 + i, .85, .55, .3, 2.4)).add(growl(1365 + i, .9, 100, 2.1, .7, .9), .08, .8)
    return m.add(crunch(1.1, 520, 300, 2400, 1366 + i), .05, 1).x


@snd('firering', 2, -13, 'world')
def _(i):  # a ring of fire rushes outwards
    d = 1.2
    x = sweep(white(d, 1370 + i), glide([(0, 180), (.18, 1900), (.6, 1100), (d, 300)], d), .55, 'bp') * curve([(0, 0), (.12, 1), (.5, .7), (d, 0)], d) * 2.4
    return outdoors(Mix().add(drive(x, 1.8)).add(boomy(.8, 110, 38, .5), .02, .7).add(crunch(d, 90, 700, 3400, 1375 + i), .1, .8).x, .3, i, True)


@snd('rock_throw', 2, -18, 'world')
def _(i):
    return Mix().add(growl(1380 + i, .6, 112, 2.0, .7, .9)).add(whoosh(1385 + i, .5, 150, 620, 240, 1.0, 3), .22, 1.2).x


@snd('rock_land', 3, -13, 'world')
def _(i):  # a boulder comes down and breaks
    m = Mix().add(boomy(.7, 120, 38, .4, 0, 2.6), 0, 1).add(blast(1390 + i, .22, 6000, 500, 420, 1.6, (130, 50), 1, 1.6, 2.6, .25), 0, .8)
    r = rng(1390 + i)
    for k in range(9):
        f = r.uniform(900, 2600)
        m.add(modal(.09, [(f, .04, 1), (f * 1.8, .03, .8), (f * 3.1, .02, .5)], k, .03), .02 + .5 * r.random() ** 1.6, .5 * r.uniform(.3, 1))
    return m.add(crunch(.8, 800, 600, 4000, 1395 + i), .01, .9).x


def arcs(d, density, seed, lo=1500, hi=7000):
    """Electricity: buzzing 100 Hz arcs that snap on and off."""
    r = rng(seed)
    n = secs(d)
    gate = np.zeros(n)
    t = 0.0
    while t < d:
        w = r.uniform(.006, .05)
        gate[secs(t):secs(t + w)] = r.uniform(.4, 1)
        t += w + r.exponential(1 / density)
    buzz = np.clip(np.sin(phase(100 * (1 + .02 * white(d, seed + 2)))) * 6, -1, 1) * .5 + .5
    x = white(d, seed) * gate * (.35 + .65 * buzz)
    y = bp(x, lo * 1.4, .7) * 1.6 + hp(x, hi * .5) * 1.2
    snap = hp(dust(d, density * 1.5, seed + 3), 1200) * 2.2  # noqa: F405
    return drive(y * 1.5 + snap * gate.max(), 2.2)


@snd('nova_charge', 1, -15, 'world')
def _(i):  # the storm gathers
    d = 1.35
    m = Mix().add(arcs(d, curve([(0, 14), (d, 14)], d)[0], 1400) * curve([(0, .15), (d, 1)], d))
    f = glide([(0, 110), (d, 880)], d)
    return m.add((np.sin(phase(f)) * .5 + np.sin(phase(f * 1.503)) * .35 + np.sin(phase(f * 2.01)) * .25) * curve([(0, .05), (d * .95, 1), (d, 0)], d, 1.5), 0, .7).x


@snd('nova', 2, -10.5, 'world')
def _(i):  # and lets go
    m = Mix().add(blast(1410 + i, .4, 15000, 900, 900, 1.2, (150, 40), 1.2, 4, 4, .5, True)).add(arcs(.9, 30, 1415 + i) * decay(.9, .8), .01, .9)
    return m.add(boomy(1.2, 130, 32, .8, 0, 2.6), 0, .9).add(thunder(1418 + i, 1.8), .05, .5).x


# ---- people ---------------------------------------------------------------------------------------------------------------
@snd('hurt', 7, -17.5)
def _(i):  # a thud and a short breath out: "uh!"
    v = [[(0, 'V'), (1, 'V')], [(0, 'a'), (1, 'V')], [(0, 'o'), (1, 'u')], [(0, 'V'), (1, 'o')]][i % 4]
    r = rng(1430 + i)
    x = groan(1430 + i, (.36, .3, .4, .33, .38, .28, .34)[i], (250, 270, 232, 258, 240, 285, 262)[i], 1.0, .73, (.96, .9, 1.02, .93, .98, .87, .92)[i], .35, .58, .12, .52, .35, .5, 1.6, 2600, 2.8, v, [(0, 0), (.16, 1), (.6, .85), (1, 0)], .1)
    m = Mix().add(x, .015, .8).add(bp(white(.1, 1437 + i), 520 * r.uniform(.9, 1.1), .7) * decay(.1, .08), 0, 1.9)  # the blow, then the breath
    return drive(m.add(thump(150, 70, .12, .03, .1), 0, .45).add(hp(white(.02, i) * decay(.02, .014), 1800), 0, .9).x, 1.3)


@snd('down', 2, -14)
def _(i):  # knocked down: a low falling cry and the body hits the ground
    x = groan(1440 + i, .7, (230, 200)[i], 1.1, .5, (.88, .95)[i], .35, .05, .35, .62, 0, .4, .85, 3800, 1.6, [(0, 'a'), (.4, 'V'), (1, 'u')], [(0, 0), (.05, 1), (.5, .7), (1, 0)], .2)
    return Mix().add(x, 0, .8).add(thump(130, 44, .4, .05, .32), .42, 1.2).add(lp(white(.14, i), 700) * decay(.14, .11), .42, 1.4).add(thump(100, 48, .2, .03, .14), .58, .6).x


@snd('bitten', 2, -15)
def _(i):  # infected: teeth, blood, and something wrong in the ears
    m = Mix().add(squelch(.3, 1500, 300, 1450 + i, 4.5, 2), 0, 1).add(crunch(.08, 2200, 800, 3600, 1452 + i), 0, 1).add(groan(1453 + i, .5, 240, size=.9, rough=.4, v=[(0, 'a'), (1, 'V')], env=[(0, 0), (.05, 1), (1, 0)]), .03, .5)
    d = 1.5
    t = tt(d)
    w = sum(np.sin(phase(glide([(0, f), (d, f * .7)], d) * (1 + .01 * np.sin(TAU * 5.5 * t)))) for f in (740, 784, 1110))  # noqa: F405
    return m.add(w * curve([(0, 0), (.2, .16), (d, 0)], d), .05).x


@snd('turn', 1, -13, 'world')
def _(i):  # someone becomes one of them
    m = Mix()
    for k, t in enumerate((0, .16, .55, .69)):
        m.add(thump(70, 40, .2, .03, .15), t, 1.0 if k % 2 == 0 else .7)
    m.add(squelch(.7, 500, 1300, 1460, 5, 5), .45, .9).add(crunch(.5, 380, 500, 2600, 1461), .55, .9)
    return m.add(growl(1462, 1.3, 150, 1.25, .5, .7, .8), .8, 1.0).x


@snd('heartbeat', 1, -20, 'loops', loop=True)
def _(i):  # one beat of a frightened heart per loop
    d = .9
    m = Mix(d)
    for t, g, f in ((.02, 1, 62), (.2, .72, 74)):
        m.add(drive(thump(f * 2.2, f * .8, .2, .03, .15), 4), t, g * .5).add(bp(white(.09, int(f)), 340, .9) * decay(.09, .07, .004), t, g * 2.2)
    return fit(m.x, d)
