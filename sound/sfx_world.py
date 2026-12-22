"""Buildings and traps, gathering and loot, movement, vehicles, menus, small jingles and the sounds of day, night and rain."""
import numpy as np

import sampler as sp
from dsp import *  # noqa: F403
from dsp import SR, TAU, bar, bp, curve, db, decay, drive, eq, fade, fit, fm, glide, hp, lp, Mix, modal, norm, phase, pink, rng, room, saw, secs, sine, square, sweep, thump, tt, wet, wide, white
from kit import boomy, click, crunch, metal, outdoors, snd, squelch
from sampler import Instrument, midi
from sfx_combat import blast, explosion, whoosh
from sfx_creatures import arcs, groan, thunder


# ---- materials ----------------------------------------------------------------------------------------------------------
def wood(seed, f=420, t=.1, hard=1.0):
    r = rng(seed)
    f *= r.uniform(.93, 1.07)
    m = Mix().add(modal(t * 2, [(f, t, 1), (f * 2.27, t * .6, .75), (f * 3.9, t * .4, .45), (f * 6.1, t * .25, .25)], seed, .03) * .7)
    return m.add(bp(white(.03, seed) * decay(.03, .02), f * 4.5, .8), 0, 1.6 * hard).x


def stone(seed, f=1500, t=.045, hard=1.0):
    r = rng(seed)
    f *= r.uniform(.9, 1.1)
    m = Mix().add(modal(t * 2.5, [(f, t, 1), (f * 1.62, t * .8, .8), (f * 2.44, t * .6, .6), (f * 3.8, t * .4, .4)], seed, .04) * .7)
    m.add(bp(white(.05, seed) * decay(.05, .04), f * .55, .7), 0, 1.6 * hard)
    return m.add(crunch(.14, 500, 1400, 6500, seed + 3), .004, .6 * hard).x


def plank(seed, g=1.0):
    return Mix().add(wood(seed, 300, .13), 0, g).add(thump(160, 80, .12, .02, .09), 0, .8 * g).x


@snd('build_wood', 3, -16.5)
def _(i):  # planks down, two hammer blows
    m = Mix().add(plank(2000 + i)).add(plank(2005 + i, .8), .085)
    for k, t in enumerate((.2, .33)):
        m.add(wood(2010 + i * 5 + k, 620, .08, 1.3), t, 1).add(metal(2900, .05, i + k), t, .25)
    return outdoors(m.x, .12)


@snd('build_stone', 3, -16.5)
def _(i):  # a heavy block grinds into place
    d = .26
    m = Mix().add(sweep(white(d, 2020 + i), glide([(0, 700), (d, 1500)], d), .8, 'bp') * curve([(0, 0), (.06, 1), (d, .4)], d) * 1.1).add(crunch(d, 420, 700, 3600, 2022 + i, even=True), 0, .7)
    return outdoors(m.add(stone(2025 + i, 1050, .06, 1.4), d, 1.1).add(thump(150, 62, .22, .03, .17), d, 1.4).add(stone(2030 + i, 1500), d + .11, .6).x, .12)


@snd('build_metal', 3, -16.5)
def _(i):  # sheet metal, bolted on
    x = sp.hit('vcsl', 'Idiophones/*/Anvil/*v2*.wav', i, .5, mono=True)
    m = Mix().add(metal(640, .3, 2040 + i, .85), 0, .8).add(thump(170, 75, .16, .025, .12), 0, 1.1)
    for k in range(5):  # ratchet
        m.add(click(2600 + 120 * k, 2, 3, i + k), .17 + .035 * k, .6)
    return outdoors(m.add(lp(x, 7000), .37, .55).x, .12)


@snd('build_gun', 3, -16.5)
def _(i):  # a turret wakes up: clunk, servo, lock
    d = .3
    m = Mix().add(metal(520, .16, 2050 + i, .9), 0, 1).add(thump(160, 65, .16, .02, .12), 0, 1)
    f = glide([(0, 210), (.12, 520), (d, 470)], d)
    s = lp(saw(f), 2600) * .5 + np.sin(phase(f * 3)) * .2
    m.add(s * curve([(0, 0), (.03, .6), (d - .03, .5), (d, 0)], d), .1, .7).add(metal(1500, .08, 2055 + i), .42, .9).add(click(2600, 1.5, 5, i), .42, 1)
    return outdoors(m.x, .1)


@snd('build_tech', 2, -16.5)
def _(i):  # traps, frost tower, generator: a clunk and a hum that comes up
    d = .55
    f = glide([(0, 70), (.25, 118), (d, 120)], d)
    h = (saw(f) * .4 + np.sin(phase(f * 2)) * .4 + np.sin(phase(f * 6)) * .2) * curve([(0, 0), (.25, .6), (d, 0)], d)
    m = Mix().add(metal(700, .14, 2060 + i, .9), 0, 1).add(lp(h, 2400), .05, .7).add(arcs(.12, 25, 2062 + i), .1, .4)
    return outdoors(m.add(click(1900, 1.5, 6, i), .38, .9).x, .1)


@snd('upgrade', 2, -14.5)
def _(i):  # three quick hammer blows that climb, and a bright finish
    m = Mix()
    X, G = Instrument('xylo'), Instrument('glock')
    for k, (t, f, n) in enumerate(((0, 700, 'D5'), (.09, 850, 'A5'), (.18, 1000, 'D6'))):
        m.add(metal(f, .1, 2070 + i * 3 + k), t, .5).add(wood(2075 + i + k, 520 + 90 * k), t, .4).add(X.note(n, .7).mean(1) if X.note(n, .7).ndim == 2 else X.note(n, .7), t, 1.6)
    g = G.note('F#6' if i == 0 else 'A6', .8, .7)
    return outdoors(m.add(g if g.ndim == 1 else g.mean(1), .27, 1.7).x, .18)


@snd('repair', 3, -20)
def _(i):  # wrench clicks and a tap
    m = Mix()
    for k in range(4):
        m.add(click(2300 + 90 * k, 1.6, 4, 2080 + i * 5 + k), .045 * k, .8)
    return m.add(metal((900, 1050, 1200)[i], .12, 2085 + i), .22, 1).add(wood(2086 + i, 700), .22, .5).x


@snd('hit_wood', 5, -20.5)
def _(i):
    return Mix().add(plank(2100 + i, 1)).add(crunch(.16, 700, 800, 4200, 2105 + i), .004, .9).x


@snd('hit_stone', 5, -20.5)
def _(i):
    return Mix().add(stone(2110 + i, 900, .05, 1.2)).add(thump(170, 80, .12, .02, .09), 0, 1).x


@snd('hit_metalwall', 5, -20.5)
def _(i):
    return Mix().add(metal((430, 500, 390, 560, 470)[i], .28, 2120 + i, .85), 0, 1).add(thump(190, 85, .14, .02, .1), 0, 1).x


@snd('fall_wood', 3, -13.5)
def _(i):  # cracks, then planks tumble
    r = rng(2130 + i)
    m = Mix().add(crunch(.5, curve([(0, 2600), (.06, 900), (.5, 60)], .5), 600, 4200, 2131 + i), 0, 1.5).add(thump(130, 48, .35, .04, .28), .03, 1.3)
    for k in range(9):
        m.add(plank(2135 + i * 11 + k, r.uniform(.4, 1)), .05 + .6 * r.random() ** 1.3)
    return outdoors(m.x, .22)


@snd('fall_stone', 3, -13)
def _(i):
    r = rng(2150 + i)
    d = 1.0
    m = Mix().add(lp(pink(d, 2151 + i, -4), 420) * decay(d, .8, .01), 0, 1.9).add(boomy(.6, 120, 42, .4), 0, .9).add(crunch(d, curve([(0, 1500), (.2, 700), (d, 40)], d), 500, 4200, 2152 + i), 0, 1.2)
    for k in range(12):
        m.add(stone(2155 + i * 13 + k, r.uniform(700, 1500), .05, r.uniform(.5, 1)), .02 + .75 * r.random() ** 1.4, .8)
    return outdoors(m.x, .2)


@snd('fall_metal', 3, -13.5)
def _(i):
    r = rng(2170 + i)
    m = Mix().add(boomy(.5, 130, 45, .35), 0, .9).add(crunch(.5, 700, 1200, 6000, 2171 + i), 0, .7)
    for k in range(8):
        m.add(metal(r.uniform(280, 900), r.uniform(.18, .45), 2175 + i * 9 + k, .85), .01 + .6 * r.random() ** 1.3, r.uniform(.4, 1))
    return outdoors(m.x, .22)


@snd('fall_tech', 2, -13)
def _(i):  # turrets and machines: a blast, sparks, bits of metal
    r = rng(2190 + i)
    m = Mix().add(explosion(2191 + i, .6, 1.1, .25, 0), 0, 1).add(arcs(.7, 14, 2193 + i) * decay(.7, .7), .08, .5)
    for k in range(6):
        m.add(metal(r.uniform(500, 1500), .2, 2195 + i * 7 + k), .15 + .55 * r.random(), r.uniform(.25, .6))
    return m.x


@snd('gate_open', 2, -22)
def _(i):  # a latch, hinges, a soft stop
    d = .3
    f = glide([(0, 420), (.1, 620), (d, 500)], d) * (1 + .03 * np.sin(TAU * 17 * tt(d)))
    c = bp(dust_buzz(f, 2200 + i), 900, 1.2) + bp(dust_buzz(f, 2203 + i), 1900, 2) * .7
    return Mix().add(click(2100, 1.5, 5, i)).add(metal(1100, .06, i), 0, .5).add(c * curve([(0, 0), (.06, 1), (d, 0)], d), .03, .8).add(wood(2205 + i, 260, .12), .3, .7).x


@snd('gate_close', 2, -21)
def _(i):
    return Mix().add(plank(2210 + i, 1)).add(metal(900, .1, i), .01, .6).add(click(2300, 1.4, 6, i), .06, 1).x


def dust_buzz(f, seed):
    """Stick-slip friction (creaks): irregular pulses at frequency f."""
    r = rng(seed)
    ph = np.cumsum(np.asarray(f) / SR * r.uniform(.85, 1.15, len(f)))
    p = np.zeros(len(f))
    p[1:] = (np.floor(ph[1:]) > np.floor(ph[:-1])) * r.uniform(.4, 1, len(f) - 1)
    return p * 6


@snd('spike', 3, -20)
def _(i):  # spikes bite
    return Mix().add(sweep(white(.08, 2220 + i), glide([(0, 1800), (.08, 7000)]), 1.6, 'bp') * decay(.08, .07, .004) * 1.6).add(metal(2400, .12, i), .03, .6).add(squelch(.12, 1500, 450, 2222 + i, 4, .8), .035, .9).x


@snd('zap', 5, -18.5)
def _(i):
    d = (.26, .22, .3, .24, .28)[i]
    m = Mix().add(arcs(d, 40, 2230 + i) * decay(d, d * 1.1, .001), 0, 1).add(hp(white(.02, i) * decay(.02, .014), 1500), 0, 1.6)
    return m.add(square(glide([(0, 190), (d, 95)], d)) * decay(d, d) * .18, 0, 1).x


@snd('frost', 4, -18)
def _(i):  # ice crackles outwards
    r = rng(2240 + i)
    m = Mix().add(hp(sweep(white(.6, 2241 + i), glide([(0, 9000), (.6, 3000)]), .8, 'bp'), 1800) * decay(.6, .5, .015) * 1.1).add(crunch(.5, 420, 2200, 8000, 2242 + i, 5), .01, 1)
    for k in range(9):
        f = r.uniform(2300, 6200)
        m.add(modal(.3, [(f, .22, .5), (f * 2.32, .12, .3)], k, .01), .02 + .28 * r.random(), .4 * r.uniform(.4, 1))
    return m.add(thump(240, 110, .1, .02, .08), 0, .5).x


@snd('core_hit', 3, -15.5)
def _(i):  # the crystal is struck: glass and alarm in one
    f = (523.25, 493.88, 554.37)[i]
    m = Mix().add(modal(.9, [(f, .7, .6), (f * 1.5, .5, .4), (f * 2.76, .5, .5), (f * 4.2, .3, .4), (f * 5.9, .2, .3)], 2250 + i, .004), 0, .8)
    return m.add(crunch(.2, 700, 2500, 8000, 2251 + i, 4), 0, .8).add(thump(180, 70, .2, .03, .15), 0, 1.1).x


@snd('core_low', 1, -17)
def _(i):  # warning: two falling notes with a tremble
    m = Mix()
    for k, f in enumerate((740, 587.33)):
        d = .3
        m.add((square(np.full(secs(d), f), pw=.3) * .3 + np.sin(phase(np.full(secs(d), f))) * .6) * curve([(0, 0), (.01, 1), (d * .7, .7), (d, 0)], d), k * .26)
    return lp(m.x, 4200)


@snd('core_die', 1, -9.5, 'world')
def _(i):  # the crystal shatters
    r = rng(2260)
    m = Mix().add(explosion(2261, 1.5, 1.1, .5, .4), .04, 1)
    for k in range(6):
        g = sp.hit('vsco-2-ce', 'Miscellania Raw/Misc 1/glass_break[2-8].wav', k, .7, mono=True)
        m.add(hp(g, 500), .02 + .09 * k, .75 * .85 ** k)
    for k in range(26):
        f = r.uniform(1400, 6800)
        m.add(modal(.5, [(f, .4, .5), (f * 2.32, .2, .3)], k, .01), .05 + 1.3 * r.random() ** 1.4, .35 * r.uniform(.3, 1))
    d = 2.2
    return m.add(sum(np.sin(phase(glide([(0, f), (d, f * .25)], d))) for f in (523, 659, 784)) * decay(d, 2, .01) * .3, .02).x


@snd('hum', 1, -30, 'loops', loop=True)
def _(i):  # generator
    d = 2.0
    f = 50.0
    t = tt(d)
    x = sum(np.sin(TAU * f * k * t + k) * g for k, g in ((1, .4), (2, 1), (3, .5), (4, .6), (6, .5), (8, .3), (10, .25), (14, .15)))
    x *= 1 + .25 * np.sin(TAU * 12.5 * t) + .1 * np.sin(TAU * 3 * t)
    return drive(np.tile(x * .3, 3), 1.6)[secs(d):2 * secs(d)]


# ---- gathering, loot, economy ----------------------------------------------------------------------------------------------
@snd('chop', 5, -17)
def _(i):  # axe into a trunk
    m = Mix().add(wood(2300 + i, 260, .12, 1.4), 0, 1.1).add(thump(180, 72, .15, .02, .11), 0, 1.1).add(crunch(.12, 1300, 900, 5200, 2305 + i), .002, .9)
    return outdoors(m.x, .14)


@snd('mine', 5, -17)
def _(i):  # pickaxe on rock
    x = sp.hit('vcsl', 'Idiophones/*/Anvil/*v3*.wav', i, .3, mono=True)
    m = Mix().add(stone(2310 + i, 1700, .05, 1.3), 0, 1.1).add(hp(x, 900), 0, .16).add(thump(170, 80, .12, .02, .09), 0, .9)
    return outdoors(m.x, .14)


@snd('mine_metal', 4, -17)
def _(i):  # ore rings
    x = sp.hit('vcsl', 'Idiophones/*/Anvil/*v2*.wav', i, .5, mono=True)
    return outdoors(Mix().add(hp(x, 500), 0, .5).add(stone(2320 + i, 1900, .04), 0, .7).add(thump(170, 80, .12, .02, .09), 0, .8).x, .12)


@snd('forage', 4, -21)
def _(i):  # leaves and berries
    d = .32
    r = rng(2330 + i)
    e = np.clip(np.interp(tt(d), np.linspace(0, d, 12), r.uniform(-.2, 1, 12)), 0, 1)
    m = Mix().add(hp(white(d, 2331 + i), 2500) * e * curve([(0, 0), (.04, 1), (d, 0)], d) * 1.1).add(crunch(d, 500, 1800, 7000, 2332 + i), 0, .7)
    return m.add(modal(.06, [(760, .04, 1), (1500, .03, .5)], i, .05), .2, .5).x


@snd('tree_fall', 2, -14.5)
def _(i):  # creak, crack, rush of leaves, thud
    d = .6
    c = bp(dust_buzz(glide([(0, 60), (d, 150)], d), 2340 + i), 700, 1.5) * curve([(0, .2), (d, 1)], d)
    m = Mix().add(c, 0, 1.3).add(crunch(.2, 2400, 600, 4000, 2341 + i), .55, 1.5)
    w = hp(white(.8, 2342 + i), 1500) * curve([(0, 0), (.45, 1), (.8, 0)], .8)
    return outdoors(m.add(w, .55, .8).add(thump(95, 38, .4, .05, .32), 1.05, 1.6).add(lp(white(.2, i), 900) * decay(.2, .16), 1.05, 1.6).x, .2)


@snd('rock_break', 2, -15)
def _(i):
    m = Mix().add(stone(2350 + i, 800, .07, 1.5), 0, 1.2).add(crunch(.6, 1100, 600, 4500, 2351 + i), 0, 1.1).add(boomy(.4, 130, 50, .28), 0, .7)
    for k in range(5):
        m.add(stone(2355 + i * 6 + k, 1300 + 150 * k), .1 + .08 * k, .5)
    return m.x


def mono(x):
    return x if x.ndim == 1 else x.mean(1)


def pling(inst, notes, vel=.7, step=.06, d=None, gain=1.0, ring=1.1):
    """A few notes in a row; the last one rings for `ring` seconds at most."""
    I = Instrument(inst)
    m = Mix()
    for k, n in enumerate(notes):
        x = mono(I.note(n, vel, d))
        m.add(fade(x[:secs(ring)], 0, min(ring, len(x) / SR) * .6), k * step, gain)
    return m.x


@snd('pop', 6, -23)
def _(i):  # a resource jumps into the bag: a soft wooden note, a step up each time
    n = ('D5', 'E5', 'F#5', 'A5', 'B5', 'D6')[i]
    return Mix().add(fit(pling('marimba', [n], .8, d=.16), .25)).add(modal(.05, [(1500, .03, .4)], i), 0, .4).x


@snd('pickup', 3, -18.5)
def _(i):
    a = (('A5', 'D6'), ('B5', 'E6'), ('A5', 'E6'))[i]
    return Mix().add(pling('vibes', a, .7, .055, .35), 0, 1).add(pling('xylo', a, .6, .055), 0, .7).add(whoosh(2360 + i, .12, 900, 2400, 1500, 1.4), 0, .25).x


@snd('coin', 5, -20)
def _(i):  # small coins
    r = rng(2370 + i)
    m = Mix()
    for k in range(3):
        f = r.uniform(4200, 5200)
        m.add(modal(.25, [(f, .16, .7), (f * 1.41, .12, .6), (f * 2.13, .08, .4), (f * 2.9, .05, .3)], i * 7 + k, .01), .045 * k * r.uniform(.7, 1.3), .8 ** k)
    return m.x


@snd('buy', 2, -16.5, 'ui')
def _(i):  # till drawer, coins, a bell
    m = Mix().add(click(1800, 1.4, 6, i), 0, .9).add(metal(1300, .07, i), 0, .6)
    for k in range(5):
        f = 4300 + 260 * ((k * 7 + i) % 5)
        m.add(modal(.2, [(f, .13, .6), (f * 1.41, .1, .5), (f * 2.1, .06, .3)], k, .01), .07 + .035 * k, .5)
    return m.add(pling('glock', ('A6', 'D7') if i == 0 else ('B6', 'E7'), .8, .07, .6), .16, 1.5).x


@snd('loot', 3, -16)
def _(i):  # a crate opens: lid, straw, a little sparkle
    d = .22
    c = bp(dust_buzz(glide([(0, 90), (d, 190)], d), 2380 + i), 800, 1.4)
    m = Mix().add(c * curve([(0, .3), (d, 1)], d), 0, .9).add(plank(2381 + i, .9), .2).add(hp(white(.2, i), 2600) * decay(.2, .18, .03), .22, .4)
    return m.add(pling('vibes', (('D5', 'A5', 'F#6'), ('E5', 'B5', 'G6'), ('D5', 'B5', 'A6'))[i], .7, .06, .5), .3, 1.1).x


@snd('loot_rare', 1, -14)
def _(i):  # something good
    m = Mix().add(pling('harp', ('D4', 'A4', 'D5', 'F#5', 'A5', 'D6', 'F#6', 'A6'), .8, .042), 0, 1.5).add(pling('glock', ('A6', 'D7', 'F#7'), .8, .09, .9), .34, 1.5)
    return wet(m.add(hp(white(.9, 5), 6000) * curve([(0, 0), (.35, .5), (.9, 0)], .9), .05, .35).x, room(1.4, 1.6, .8, .01, 6, .03, 21, 1), .22, tail=.9)


@snd('heal', 2, -16)
def _(i):  # medkit, antidote, revive finish: warm and rising
    m = Mix().add(pling('vibes_soft', (('D5', 'F#5', 'A5', 'D6'), ('E5', 'G#5', 'B5', 'E6'))[i], .75, .075, .9), 0, 1.6).add(pling('harp', (('D5', 'A5', 'D6'), ('E5', 'B5', 'E6'))[i], .6, .1), .05, .9)
    return wet(m.x, room(1, 1.2, .6, .01, 6, .03, 22, 1), .25, tail=.8)


@snd('drink', 1, -18)
def _(i):  # an antidote: a syringe hiss and a bubble
    m = Mix().add(hp(white(.18, 2390), 3500) * decay(.18, .16, .02), 0, .9)
    for k in range(4):
        f = 500 + 170 * k
        w = secs(.05)
        m.add(np.sin(TAU * np.cumsum(np.linspace(f, f * 1.9, w)) / SR) * np.hanning(w), .1 + .06 * k, .7)
    return m.x


# ---- movement -----------------------------------------------------------------------------------------------------------------
@snd('step_grass', 6, -35)
def _(i):
    d = .13
    m = Mix().add(hp(white(d, 2400 + i), 1800) * curve([(0, 0), (.02, 1), (.05, .4), (.075, .7), (d, 0)], d) * .8).add(crunch(d, 420, 1500, 6000, 2406 + i), 0, .8)
    return m.add(lp(white(.05, i), 500) * decay(.05, .04), 0, 1.2).x


@snd('step_dirt', 6, -35)
def _(i):
    return Mix().add(bp(white(.1, 2412 + i), 700, .7) * decay(.1, .075, .004) * 1.6).add(crunch(.1, 420, 900, 4200, 2418 + i), .004, .7).x


@snd('step_wood', 5, -33)
def _(i):  # inside houses
    return Mix().add(wood(2424 + i, 210, .07, .5), 0, 1).add(lp(white(.04, i), 900) * decay(.04, .03), 0, .8).x


@snd('dash', 4, -19)
def _(i):
    return Mix().add(whoosh(2430 + i, .3, 350, 1900, 700, 1.0, 2.4), 0, 1).add(crunch(.14, 520, 900, 4200, 2434 + i), 0, .5).add(thump(170, 80, .09, .02, .07), 0, .5).x


def engine(f, d, seed, rough=.1, q=4.6, cy=1.0, nq=3.7, air=1.0, body=((200, 10.5), (640, 9.5), (1700, 11)), top=2950, grit=4.1):
    """An engine at a steady speed, seamless: f pushes per second (the numbers come from a search: it is heard as "engine, idling")."""
    n = secs(d)
    r = rng(seed)
    k = max(4, round(f * d / 4) * 4)
    ph = np.arange(n) / n * k
    env = r.uniform(1 - rough, 1 + rough, 4)[np.floor(ph).astype(int) % 4]
    u = ph % 1
    x = np.tile((np.exp(-u * q) * np.sin(TAU * u * cy + .3) + np.exp(-u * nq) * white(d, seed) * air) * env, 3)
    x = eq(x, ('peak', body[0][0], 1.2, body[0][1]), ('peak', body[1][0], 1.4, body[1][1]), ('peak', body[2][0], 1.5, body[2][1]), ('lp', top, .8), ('hp', 50, .7))
    return drive(x, grit)[n:2 * n]


@snd('engine_car', 1, -23, 'loops', loop=True)
def _(i):  # at a middling speed; the game changes its pitch
    return engine(38, 2.0, 2440, .03, air=1.4)


@snd('engine_moto', 1, -23, 'loops', loop=True)
def _(i):  # lumpier, with a harder edge
    return engine(28, 2.0, 2450, .16, 5.0, .82, 3.8, .7, ((200, 10), (680, 10), (1900, 12)), 4200, 4.4)


@snd('car_start', 2, -17, 'world')
def _(i):  # starter motor, then it catches
    d = .45
    m = Mix().add(metal(700, .1, i), 0, .6)
    f = 13.0
    t = tt(d)
    s = (np.maximum(0, np.sin(TAU * f * t)) ** .5) * bp(white(d, 2460 + i), 900, .7) + lp(saw(np.full(secs(d), 170.)), 1500) * .22 * (.6 + .4 * np.sin(TAU * f * t))
    m.add(s * curve([(0, 0), (.03, 1), (d, .8)], d), .05, 1)
    for k, sp_ in enumerate(np.linspace(.8, 1.5, 6)):
        m.add(fade(engine(24 * sp_, .22, 2462 + i * 7 + k), .03, .06), .48 + .15 * k, .7 * (1 - k * .1))
    return m.x


@snd('car_off', 1, -20, 'world')
def _(i):  # the door
    return Mix().add(metal(420, .1, 1, .8), 0, .7).add(thump(150, 70, .14, .02, .1), 0, 1.2).add(click(1500, 1.2, 6, 1), .05, .9).x


@snd('car_break', 1, -13, 'world')
def _(i):  # it gives up
    m = Mix().add(explosion(2470, .55, 1, .2, .4), 0, 1).add(hp(white(1.1, 1), 2500) * decay(1.1, 1.1, .05), .12, .5)
    for k in range(5):
        m.add(metal(420 + 130 * k, .3, 2471 + k), .1 + .13 * k, .6)
    return m.x


@snd('ram', 4, -16, 'world')
def _(i):  # bumper meets zombie
    return Mix().add(thump(140, 52, .24, .03, .18), 0, 1.3).add(metal(380, .16, 2480 + i, .8), 0, .7).add(squelch(.2, 1100, 280, 2484 + i, 4, 1), .005, .9).x


# ---- calls and small jingles (music lives in the score; these are the short ones) ------------------------------------------------
@snd('tick', 1, -20)
def _(i):
    return Mix().add(pling('xylo', ['D6'], .7, ring=.3), 0, 1).add(click(2200, 2, 4, 1), 0, .5).x


@snd('tick_hi', 1, -16.5)
def _(i):
    return Mix().add(pling('xylo', ['D6', 'D7'], .9, 0.0), 0, 1).add(pling('glock', ['A6'], .8, d=.5), 0, 1.2).x


@snd('combo', 6, -20)
def _(i):  # climbs with the count
    n = (('D5', 'F5'), ('F5', 'A5'), ('A5', 'C6'), ('C6', 'D6'), ('D6', 'F6'), ('F6', 'A6'))[i]
    return Mix().add(pling('xylo', n, .8, .05, ring=.4), 0, 1.2).add(pling('marimba', n, .8, .05, .2), 0, .7).x


@snd('callout', 3, -13.5)
def _(i):  # a combo or multi-kill call: a brass stab over a low hit
    ch = (('D3', 'A3', 'D4', 'F4', 'A4'), ('F3', 'C4', 'F4', 'A4', 'C5'), ('A3', 'E4', 'A4', 'C#5', 'E5'))[i]
    m = Mix()
    T, B, X = Instrument('tpt'), Instrument('tbn'), Instrument('xylo')
    for t, g in ((0, .75), (.13, 1)):
        for k, n in enumerate(ch):
            m.add(mono((B if midi(n) < 62 else T).note(n, .95, .1 if t == 0 else .3, .1)), t, g * .8)
    m.add(mono(X.note(midi(ch[-1]) + 12, .9)), .13, 1.4).add(boomy(.5, 130, 46, .35), .13, .9)
    return wet(m.x, room(1, 1.1, .5, .01, 6, .03, 23, 1), .2, tail=.7)


@snd('level', 1, -13)
def _(i):  # level up
    m = Mix()
    T, H = Instrument('tpt'), Instrument('horn')
    for t, ns, d in ((0, ('D4', 'A4'), .1), (.11, ('F#4', 'D5'), .1), (.22, ('A4', 'F#5'), .1), (.36, ('D4', 'A4', 'D5', 'F#5', 'A5'), .75)):
        for n in ns:
            m.add(mono((T if midi(n) > 66 else H).note(n, .85, d, .15)), t, .7)
    m.add(pling('glock', ('D6', 'F#6', 'A6', 'D7'), .8, .06, .9), .36, 1.3).add(pling('harp', ('D4', 'F#4', 'A4', 'D5', 'F#5', 'A5', 'D6'), .8, .03), .33, 1.1)
    c = sp.hit('vsco-2-ce', 'Percussion/*[Cc]ym*.wav', 0, 1.4, mono=True)
    return wet(m.add(c, .36, .22).x, room(1.3, 1.4, .6, .012, 6, .035, 24, 1), .25, tail=1)


@snd('perk', 1, -14)
def _(i):  # an ability is chosen
    m = Mix().add(pling('vibes', ('A4', 'D5', 'E5', 'A5', 'D6'), .8, .055, 1.0), 0, 1.5).add(pling('kalimba', ('D5', 'A5', 'D6'), .8, .11), .05, 1)
    return wet(m.add(fade(hp(pink(.8, 3, 2), 3000), .3, .4), 0, .35).x, room(1.5, 1.8, .9, .01, 6, .03, 25, 1), .3, tail=1)


@snd('revive', 1, -14)
def _(i):  # back on your feet: a heartbeat, then light
    m = Mix().add(thump(75, 42, .18, .03, .13), 0, .9).add(thump(80, 46, .16, .03, .12), .15, .6)
    m.add(pling('harp', ('G4', 'B4', 'D5', 'G5', 'B5', 'D6'), .8, .05), .24, 1.4).add(pling('vibes_soft', ('G5', 'D6'), .8, .14, 1.0), .36, 1.4)
    return wet(m.x, room(1.3, 1.5, .7, .012, 6, .03, 26, 1), .26, tail=.9)


@snd('respawn', 1, -17)
def _(i):
    m = Mix().add(sweep(white(.5, 9), glide([(0, 300), (.42, 4200), (.5, 2500)], .5), 1.3, 'bp') * curve([(0, 0), (.4, 1), (.5, 0)], .5) * 1.4)
    return wet(m.add(pling('vibes', ('D5', 'A5'), .8, .07, .7, ring=.9), .38, 1.4).x, room(1, 1.2, .6, .01, 6, .03, 27, 1), .25, tail=.7)


@snd('found', 1, -15)
def _(i):  # a survivor calls for help / joins: two horn calls
    H = Instrument('horn')
    m = Mix()
    for t, n, d in ((0, 'A3', .14), (.17, 'D4', .42)):
        m.add(mono(H.note(n, .9, d, .2)), t, 1.3).add(mono(H.note(midi(n) + 7, .8, d, .2)), t, .8)
    return wet(m.x, room(1.8, 2, .7, .03, 8, .05, 28, 1), .4, tail=1.2)


@snd('plant', 1, -16, 'world')
def _(i):  # arming the bomb: keypad and a rising beep
    m = Mix()
    for k, f in enumerate((1318, 1318, 1568, 2093)):
        d = .07 if k < 3 else .22
        m.add(square(np.full(secs(d), float(f)), pw=.35) * curve([(0, 0), (.004, 1), (d * .8, .8), (d, 0)], d) * .4, .1 * k)
    return lp(m.add(metal(900, .1, 5), .3, .6).x, 6500)


@snd('beep', 1, -19, 'world')
def _(i):  # the bomb counts down
    d = .09
    return lp(square(np.full(secs(d), 1975.53), pw=.4) * curve([(0, 0), (.003, 1), (d * .75, .9), (d, 0)], d) * .5, 7000)


@snd('defuse', 1, -16, 'world')
def _(i):  # wire snipped, power goes down
    d = .5
    m = Mix().add(click(3000, 1.4, 5, 1)).add(metal(2600, .06, 1), .002, .8)
    return m.add(lp(square(glide([(0, 1200), (d, 90)], d), pw=.4), 3600) * decay(d, .6, .004) * .5, .07).x


# ---- menus ------------------------------------------------------------------------------------------------------------------------
@snd('tap', 4, -25, 'ui')
def _(i):  # a soft wooden tap
    return Mix().add(modal(.09, [((880, 932, 831, 906)[i], .06, 1), (2210, .03, .45), (4100, .02, .2)], i, .004) * .8).add(click(2600, 1.2, 3, i), 0, .3).x


@snd('press', 3, -22, 'ui')
def _(i):  # the big buttons
    f = (587.33, 622.25, 554.37)[i]
    return Mix().add(modal(.16, [(f, .11, 1), (f * 2.57, .05, .4), (f * 4.6, .03, .2)], i, .003)).add(thump(230, 120, .07, .012, .055), 0, .6).add(click(2300, 1.2, 4, i), 0, .4).x


@snd('back', 2, -24, 'ui')
def _(i):
    return Mix().add(modal(.09, [(698.46, .06, 1), (1790, .03, .4)], i, .004)).add(modal(.1, [(523.25, .07, 1), (1340, .03, .4)], i + 3, .004), .055).x


@snd('toggle_on', 1, -23, 'ui')
def _(i):
    return Mix().add(modal(.07, [(740, .05, 1), (1900, .03, .4)], 1)).add(modal(.12, [(1108.73, .08, 1), (2850, .04, .4)], 2), .05).x


@snd('toggle_off', 1, -23, 'ui')
def _(i):
    return Mix().add(modal(.07, [(932.33, .05, 1), (2400, .03, .4)], 1)).add(modal(.12, [(622.25, .08, 1), (1600, .04, .4)], 2), .05).x


@snd('open', 2, -26, 'ui')
def _(i):  # a panel slides in
    return Mix().add(whoosh(2500 + i, .2, 500, 1900, 1300, 1.1), 0, .8).add(modal(.1, [(659.26, .07, 1), (1690, .03, .35)], i), .11, .7).x


@snd('close', 2, -27, 'ui')
def _(i):
    return Mix().add(whoosh(2505 + i, .17, 1500, 1100, 400, 1.1), 0, .8).add(modal(.09, [(493.88, .06, 1), (1270, .03, .3)], i), .02, .6).x


@snd('error', 2, -20, 'ui')
def _(i):  # a dull double knock: "no"
    m = Mix()
    for k in range(2):
        m.add(modal(.13, [(185, .09, 1), (466, .06, .7), (1180, .03, .25)], i + k, .01), .1 * k, 1)
    return drive(m.x, 1.8)


@snd('good', 1, -20, 'ui')
def _(i):  # a friendly message
    return pling('vibes', ('F#5', 'A5', 'D6'), .65, .06, .4)


@snd('bad', 1, -19, 'ui')
def _(i):
    return Mix().add(pling('marimba', ('F4', 'C4'), .9, .1, .3), 0, 1).add(pling('cb_pizz', ('F2', 'C2'), .9, .1, .3), 0, .8).x


@snd('info', 1, -23, 'ui')
def _(i):
    return pling('kalimba', ('A5', 'D6'), .7, .07, ring=.6)


@snd('chat', 2, -22, 'ui')
def _(i):  # a bubble
    r = Mix()
    for k, f in enumerate(((520, 700), (560, 640))[i]):
        w = secs(.055)
        r.add(np.sin(TAU * np.cumsum(np.linspace(f, f * 1.7, w)) / SR) * np.hanning(w), .06 * k, .8)
    return r.x


@snd('equip', 3, -23)
def _(i):  # another weapon in hand
    return Mix().add(whoosh(2510 + i, .12, 600, 1700, 1100, 1.2), 0, .5).add(metal((1500, 1300, 1700)[i], .05, i), .07, .8).add(click(2200, 1.5, 4, i), .07, .8).x


@snd('join', 1, -20, 'ui')
def _(i):  # a player enters the room
    return pling('marimba', ('D5', 'F#5', 'A5'), .8, .07, .3)


@snd('leave', 1, -21, 'ui')
def _(i):
    return pling('marimba', ('A4', 'F#4', 'D4'), .8, .08, .3)


@snd('ready', 1, -18, 'ui')
def _(i):
    return Mix().add(pling('xylo', ('A5', 'D6'), .8, .07), 0, 1).add(pling('cb_pizz', ('D2',), .9, d=.4), 0, 1).x


@snd('reward', 1, -15, 'ui')
def _(i):  # coins and unlocks after a match
    m = Mix().add(pling('glock', ('D6', 'F#6', 'A6', 'D7'), .8, .075, .8), 0, 1.4).add(pling('harp', ('D4', 'A4', 'D5', 'F#5', 'A5'), .7, .06), 0, 1)
    return wet(m.x, room(1.2, 1.4, .7, .01, 6, .03, 29, 1), .22, tail=.8)


# ---- the world around you (stereo, seamless) ---------------------------------------------------------------------------------------
def around(x, n):
    """Fold whatever rings past the end back to the start, so the loop has no seam."""
    y = np.zeros((n, 2))
    for k in range(0, len(x), n):
        s = x[k:k + n]
        y[:len(s)] += s
    return y


def swell(d, hz, amt, seed):
    n = secs(d)
    c = rng(seed).uniform(-1, 1, max(3, int(d * hz)))
    c = np.append(c, c[0])
    t = np.arange(n) / n * (len(c) - 1)
    i = np.floor(t).astype(int)
    u = (1 - np.cos(np.pi * (t - i))) / 2
    return 1 + amt * (c[i] * (1 - u) + c[np.minimum(i + 1, len(c) - 1)] * u)


def airy(d, seed, lo, hi, tilt=-3):
    """Stereo wind: a loop by construction."""
    ch = []
    for c in range(2):
        x = np.tile(pink(d, seed + c, tilt), 3)
        ch.append(eq(x, ('hp', lo, .7), ('lp', hi, .7))[secs(d):2 * secs(d)])
    return np.stack(ch, 1)


@snd('amb_day', 1, -34, 'amb_day', loop=True, st=True)
def _(i):  # leaves stirring and birds, none of them close
    d = 24.0
    n = secs(d)
    r = rng(2600)
    x = airy(d, 2601, 250, 700) * .16 + airy(d, 2603, 2200, 8000, -2) * (swell(d, .9, .3, 2) * swell(d, 6, .25, 3))[:, None] * .1
    m = Mix(d, 2)
    ir = room(1.2, 1.4, .8, .03, 8, .06, 31, 2, 8000)
    for b in range(7):  # seven birds, each with a song of its own
        kind, pan, f0, g = b % 4, r.uniform(-.9, .9), r.uniform(2500, 4300), r.uniform(.35, 1)
        t = r.uniform(0, 4)
        while t < d - 1:
            s = Mix(0)
            for k in range(int(r.integers(2, 7))):
                if kind == 0:  # sweet falling whistle
                    e = r.uniform(.10, .18)
                    f = glide([(0, f0 * r.uniform(1.0, 1.2)), (e, f0 * r.uniform(.72, .9))], e)
                elif kind == 1:  # trill
                    e = .045
                    f = glide([(0, f0), (.022, f0 * 1.35), (e, f0 * 1.02)], e)
                elif kind == 2:  # up-down chirp
                    e = r.uniform(.06, .1)
                    f = glide([(0, f0 * .8), (e * .5, f0 * 1.4), (e, f0 * .9)], e)
                else:  # two-note call
                    e = .16
                    f = np.full(secs(e), f0 * (1.0 if k % 2 == 0 else .79))
                c = np.sin(phase(f)) + .12 * np.sin(phase(f * 2))
                s.add(c * np.sin(np.linspace(0, np.pi, len(f))) ** 1.2, k * (e + r.uniform(.02, .06)))
            m.add(wet(s.x, ir, .4, .8), t, g * .3, pan)
            t += r.uniform(2.0, 6)
    return x + around(m.x, n)


@snd('amb_night', 1, -32, 'amb_night', loop=True, st=True)
def _(i):  # crickets, a thin wind, an owl far away
    d = 24.0
    n = secs(d)
    r = rng(2620)
    x = airy(d, 2621, 260, 900, -3) * swell(d, .35, .5, 3)[:, None] * .16
    t = tt(d)
    for c in range(6):
        f = 4050 + 190 * c + r.uniform(-40, 40)
        rate = round(r.uniform(1.6, 2.7) * d) / d  # chirps per second, a whole number per loop
        u = (t * rate + r.random()) % 1
        pulses = np.clip(np.sin(TAU * u * 11), 0, 1) ** 1.5 * (u < .32)
        w = round(f * d) / d
        s = (np.sin(TAU * w * t) + .3 * np.sin(TAU * 2 * w * t)) * pulses * np.clip(swell(d, .25, .8, 10 + c), 0, 2)
        a = (r.uniform(-.9, .9) + 1) * np.pi / 4
        x += np.stack([s * np.cos(a), s * np.sin(a)], 1) * r.uniform(.05, .13)
    m = Mix(d, 2)
    ir = room(2.4, 2.6, .9, .05, 8, .09, 32, 2, 2600)
    for at, pan in ((5.0, -.6), (16.5, .7)):
        for k, (dt, e) in enumerate(((0, .22), (.42, .16), (.62, .5))):
            f = glide([(0, 360), (e * .3, 392), (e, 350)], e)
            o = (np.sin(phase(f)) + .12 * np.sin(phase(f * 2)) + bp(white(e, k), 390, 3) * .25) * np.sin(np.linspace(0, np.pi, len(f))) ** .8
            m.add(wet(o, ir, .8, .4), at + dt, .13, pan)
    return x + around(m.x, n)


@snd('amb_rain', 1, -27, 'amb_rain', loop=True, st=True)
def _(i):
    d = 10.0
    n = secs(d)
    ch = []
    for c in range(2):
        x = np.tile(white(d, 2640 + c), 3)
        y = eq(x, ('hp', 900, .6), ('lp', 9500, .7)) * .5 + eq(x, ('bp', 420, .5)) * .25
        drops = sum(bp(np.tile(dust(d, 55, 2650 + c * 9 + k), 3), f, 5) for k, f in enumerate((1200, 2100, 3400, 5200))) * 5  # noqa: F405
        ch.append((y + drops)[n:2 * n])
    return np.stack(ch, 1) * swell(d, .5, .12, 5)[:, None]


@snd('thunder', 3, -14, 'world')
def _(i):
    return wet(thunder(2660 + i, (3.2, 2.6, 3.8)[i]), room(2.4, 2.8, .5, .04, 8, .08, 33, 1), .35, tail=1.5)


@snd('horde', 1, -26, 'horde', loop=True, st=True)
def _(i):  # throats somewhere in the dark: rises with the number of zombies around
    d = 12.0
    n = secs(d)
    r = rng(2680)
    m = Mix(d, 2)
    for k in range(44):
        x = groan(2681 + k, r.uniform(.8, 2.0), r.uniform(100, 225), size=r.uniform(.82, 1.28), rough=r.uniform(.45, .95), gur=r.uniform(0, .55), echo=0,
                  v=[[(0, 'u'), (.4, 'a'), (1, 'o')], [(0, 'o'), (.5, 'V'), (1, 'u')], [(0, 'V'), (1, 'o')], [(0, 'r'), (.5, 'A'), (1, 'o')]][k % 4])
        m.add(lp(x, r.uniform(1300, 2300)), r.uniform(0, d - .01), r.uniform(.03, 1) ** 1.3 * .3, r.uniform(-1, 1))
    return around(wet(m.x, room(1.2, 1.2, .5, .03, 8, .07, 34, 2, 3500), .16, 1), n)


@snd('fire', 1, -27, 'loops', loop=True)
def _(i):  # something burns nearby
    d = 3.0
    n = secs(d)
    x = np.tile(pink(d, 2700, -3), 3)
    y = eq(x, ('bp', 420, .6))[n:2 * n] * .5 * swell(d, 7, .5, 6) + eq(x, ('hp', 2200, .6))[n:2 * n] * .35 * swell(d, 11, .6, 7)
    c = np.tile(crunch(d, 34, 900, 5200, 2701, 3, even=True), 3)[n:2 * n] + np.tile(hp(dust(d, 26, 2702), 1500) * 1.4, 3)[n:2 * n]  # noqa: F405
    return y + c * 3.2
