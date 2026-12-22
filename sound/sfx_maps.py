"""The sounds of the snow, desert and city maps: their special zombies, what you walk on, and the air (see art/worlds.js in the frontend)."""
import numpy as np

import sampler as sp
from dsp import *  # noqa: F403
from dsp import SR, TAU, Mix, bp, curve, decay, eq, fit, glide, hp, lp, modal, norm, phase, pink, rng, room, secs, sweep, throat, thump, tract, tt, voice, wet, white
from kit import click, crunch, metal, outdoors, snd, squelch
from sfx_combat import whoosh
from sfx_creatures import DEAD, groan, growl
from sfx_world import airy, around, stone, swell, wood


def ice(d, k, seed, lo=2300, hi=6400, t60=.2):
    """Splinters of ice: `k` tiny glassy rings, most of them early."""
    r = rng(seed)
    m = Mix(d)
    for j in range(k):
        f = lo * (hi / lo) ** r.random()
        m.add(modal(t60 * 1.6, [(f, t60, .6), (f * 2.32, t60 * .55, .35), (f * 3.9, t60 * .3, .2)], seed + j, .01), d * .7 * r.random() ** 1.7, r.uniform(.35, 1))
    return m.x


# ---- snow ------------------------------------------------------------------------------------------------------------------------
@snd('z_freezer', 4, -25, 'snow')
def _(i):  # shivering: the breath comes in shudders, and ice cracks on it
    d = (1.3, 1.05, 1.5, 1.2)[i]
    x = groan(960 + i, d, (138, 150, 126, 132)[i], .9, .78, .98, .66, .5, .36, .74, .16, .5, .86, 2300, 2.0, DEAD if i % 2 else [(0, 'u'), (.4, 'o'), (1, 'V')])
    t = tt(len(x) / SR)[:len(x)]
    x = x[:len(t)] * (.62 + .38 * np.clip(np.sin(phase(glide([(0, 6.0 + i * .4), (len(t) / SR, 9.5)], len(t) / SR))[:len(t)]) * 1.6 + .5, 0, 1))
    air = tract(pink(d, 961 + i, -1) * curve([(0, 0), (d * .2, 1), (d * .7, .6), (d, 0)], d), 'i', d, .9, 2)
    return Mix().add(x).add(norm(hp(air, 900), .22)).add(ice(d, 7, 962 + i, 2600, 7200, .1), .05, .16).x


@snd('step_snow', 6, -31, 'snow')
def _(i):  # dry snow being pressed together: a short creaking crunch
    d = .19
    r = rng(2500 + i)
    g = np.clip(np.interp(tt(d), np.linspace(0, d, 16), r.uniform(.25, 1, 16)), 0, 1)
    m = Mix().add(bp(white(d, 2501 + i), 1500 * r.uniform(.9, 1.1), .9) * g * curve([(0, 0), (.02, 1), (.09, .7), (d, 0)], d) * 1.5)
    m.add(crunch(d, 1500, 900, 4200, 2506 + i, 3, even=True) * curve([(0, 0), (.015, 1), (.11, .8), (d, 0)], d), 0, 1.0)
    return m.add(lp(white(.07, i), 420) * decay(.07, .06, .006), 0, 1.0).x


@snd('chilled', 2, -17, 'snow')
def _(i):  # frost runs up your legs
    m = Mix()
    for k in range(9):
        f = (1975, 2217, 1760, 2637, 2093, 1568, 1865, 1397, 1245)[k] * (1, .944)[i]
        m.add(modal(.6, [(f, .5, .5), (f * 2.76, .3, .3), (f * 5.4, .12, .16)], 2520 + k, .004), .035 * k, .5 * .93 ** k)
    m.add(hp(sweep(white(.5, 2521 + i), glide([(0, 9000), (.5, 2600)]), 1.1, 'bp'), 1500) * decay(.5, .42, .02), 0, .8).add(crunch(.34, 520, 2200, 8000, 2522 + i, 5), .02, .8)
    return wet(m.x, room(1.0, 1.2, .8, .01, 6, .03, 26, 1), .25, tail=.7)


@snd('frostburst', 3, -14.5, 'snow')
def _(i):  # it bursts into splinters
    m = Mix().add(thump(210, 62, .3, .03, .22), 0, 1.2).add(crunch(.55, 1500, 1500, 8000, 2530 + i, 4), 0, 1.2)
    g = sp.hit('vsco-2-ce', 'Miscellania Raw/Misc 1/glass_break[2-8].wav', i + 1, .55, mono=True)
    m.add(hp(g, 900), .004, .42).add(ice(.8, 26, 2533 + i), .02, .42)
    m.add(hp(sweep(white(.7, 2536 + i), glide([(0, 6500), (.7, 1500)]), .8, 'bp'), 700) * decay(.7, .55, .012), 0, .95)
    return outdoors(m.x, .24)


# ---- desert -------------------------------------------------------------------------------------------------------------------------
@snd('z_digger', 4, -25, 'desert')
def _(i):  # muttering with a mouth full of sand
    d = (.95, .75, 1.15, .85)[i]
    x = growl(970 + i, d, (112, 126, 101, 118)[i], 1.3, .74, .62, .85, .35, .62, .12, .8, .8, 3600, 2.8, ((0, 'm'), (.25, 'o'), (.6, 'u'), (1, 'm')), .16)
    return Mix().add(x).add(crunch(d, 210, 700, 3600, 971 + i, 2.5, even=True) * curve([(0, 0), (d * .3, 1), (d, 0)], d), 0, .42).x


@snd('step_sand', 6, -33, 'desert')
def _(i):  # it gives way: a soft hiss, no knock
    d = .2
    r = rng(2540 + i)
    m = Mix().add(bp(white(d, 2541 + i), 2500 * r.uniform(.88, 1.12), .6) * curve([(0, 0), (.035, 1), (.09, .45), (d, 0)], d) * 1.2)
    return m.add(crunch(d, 460, 1800, 6500, 2546 + i, 2), .01, .4).add(lp(white(.09, i), 380) * decay(.09, .08, .012), 0, 1.3).x


@snd('step_water', 5, -28, 'desert')
def _(i):  # wading through an oasis
    d = .34
    r = rng(2550 + i)
    m = Mix().add(sweep(white(d, 2551 + i), glide([(0, 900 * r.uniform(.85, 1.15)), (.07, 2600), (d, 1100)], d), 1.1, 'bp') * curve([(0, 0), (.03, 1), (.12, .5), (d, 0)], d) * 1.6)
    for k in range(5):  # drops falling back
        f = r.uniform(480, 1500)
        w = secs(r.uniform(.03, .06))
        m.add(np.sin(TAU * np.cumsum(np.linspace(f, f * r.uniform(1.5, 2.2), w)) / SR) * np.hanning(w), .05 + .2 * r.random(), .42 * r.uniform(.4, 1))
    return m.add(lp(white(.1, i), 500) * decay(.1, .09, .008), 0, .9).x


# ---- city ------------------------------------------------------------------------------------------------------------------------------
@snd('z_toxic', 4, -24.5, 'city')
def _(i):  # breathing through a gas mask, and a groan behind the rubber
    d = (1.7, 1.45, 1.9, 1.55)[i]
    r = rng(980 + i)
    a, b = d * .44, d * .5
    pull = eq(white(a, 981 + i) * curve([(0, 0), (a * .35, 1), (a * .85, .7), (a, 0)], a), ('bp', 1150 * r.uniform(.92, 1.08), 2.2)) * 2.1 + eq(white(a, 982 + i), ('bp', 2700, 3)) * curve([(0, 0), (a * .5, .5), (a, 0)], a)
    push = eq(white(b, 983 + i) * curve([(0, 0), (b * .15, 1), (b * .5, .55), (b, 0)], b), ('bp', 520 * r.uniform(.92, 1.08), 1.8)) * 2.4
    m = Mix().add(pull, 0, .8).add(click(900, 2, 5, 984 + i, .6), a * .97, .5).add(push, d * .47, 1.0)
    x = groan(985 + i, d * .55, (124, 136, 114, 130)[i], size=1.1, rough=.7)
    return outdoors(m.add(eq(x, ('lp', 900, .8), ('peak', 380, 1.8, 7)), d * .42, .75).x, .14, i % 3)


@snd('step_road', 6, -33, 'city')
def _(i):  # a boot on asphalt, with some grit under it
    r = rng(2560 + i)
    m = Mix().add(bp(white(.05, 2561 + i), 1250 * r.uniform(.85, 1.15), 1.0) * decay(.05, .035, .001) * 1.7).add(thump(150, 86, .07, .012, .05), 0, .6)
    return m.add(crunch(.09, 330, 1800, 6200, 2566 + i, 3), .008, .55).add(bp(white(.05, i + 7), 1700, 1) * decay(.05, .03, .004), .055, .45).x


@snd('gas', 2, -16.5, 'city')
def _(i):  # the suit tears and it hisses out
    d = 1.5
    e = curve([(0, 0), (.02, 1), (.35, .62), (d, 0)], d)
    m = Mix().add(sweep(white(d, 2570 + i), glide([(0, 6200), (.25, 4200), (d, 2300)], d), .9, 'bp') * e * 1.3).add(bp(white(d, 2572 + i), 900, .7) * e * .5)
    m.add(squelch(.24, 1300, 380, 2574 + i, 4, 1.2), 0, 1.1).add(thump(150, 60, .16, .03, .12), 0, .8)
    for k in range(9):  # bubbling
        m.add(squelch(.1, 500 + 70 * k, 900 + 60 * k, 2580 + i * 10 + k, 6, 1.6), .12 + .12 * k, .34 * .9 ** k)
    return outdoors(m.x, .16)


# ---- the air (stereo, seamless) ---------------------------------------------------------------------------------------------------------
def howl(d, seed, lo, hi, q=9, hz=.4):
    """Wind whistling around corners: a narrow band that wanders up and down, a loop by construction."""
    ch = []
    f = lo * (hi / lo) ** np.clip(swell(d, hz, .5, seed) - .5, 0, 1)
    for c in range(2):
        x = np.tile(pink(d, seed + 1 + c, -2), 3)
        ch.append(sweep(x, np.tile(f * (1, 1.035)[c], 3), q, 'bp')[secs(d):2 * secs(d)])
    return np.stack(ch, 1)


def wind(d, seed, lo=390, hi=2170, k=1.37, q=2.04, sing=.48, a=570, b=1110, hq=7.5, hiss=.02, hz=.54, amt=.57):
    """Gusts: louder ones are brighter, and they sing around the corners (the settings come from a search with a sound recogniser)."""
    g = np.clip(swell(d, hz, amt, seed) * swell(d, hz * 4, .25, seed + 7), .05, 3)
    f = np.clip(lo * (hi / lo) ** np.clip(g / 2, 0, 1), 60, 9000)
    ch = [sweep(np.tile(pink(d, seed + 1 + c, -3), 3), np.tile(f * (1, 1.03)[c], 3), q, 'lp')[secs(d):2 * secs(d)] * g ** k for c in range(2)]
    x, h, s = np.stack(ch, 1), howl(d, seed + 20, a, b, hq, hz * 1.3), airy(d, seed + 30, 1800, 6000) * g[:, None]
    return x / np.abs(x).max() + h / np.abs(h).max() * g[:, None] ** 1.5 * sing + s / np.abs(s).max() * hiss


@snd('amb_snow', 1, -32, 'amb_snow', loop=True, st=True)
def _(i):  # a cold wind over open snow
    return wind(22.0, 2611, sing=.6) * .5


@snd('amb_desert', 1, -33, 'amb_desert', loop=True, st=True)
def _(i):  # hot air, sand hissing over the dunes, insects, and a hawk far up
    d = 24.0
    n = secs(d)
    r = rng(2630)
    x = wind(d, 2631, 200, 1250, 1.4, .8, .3, 260, 560, 5, .1, .4, .8) * .3 + airy(d, 2633, 2600, 6500, -3) * (np.clip(swell(d, .5, 1.3, 2634) - .3, 0, 2) * swell(d, 7, .3, 2635))[:, None] * .02
    t = tt(d)
    for c in range(4):  # cicadas: a buzz that swells and dies away
        f = round((4700 + 420 * c + r.uniform(-80, 80)) * d) / d
        rate = round((92 + 13 * c) * d) / d
        s = np.sin(TAU * f * t) * np.clip(np.sin(TAU * rate * t), 0, 1) ** 2 * np.clip(swell(d, .18, 1.7, 2636 + c) - .75, 0, 1.5)
        a = (r.uniform(-.9, .9) + 1) * np.pi / 4
        x += np.stack([s * np.cos(a), s * np.sin(a)], 1) * .05
    m = Mix(d, 2)
    ir = room(2.2, 2.4, 1.2, .05, 8, .09, 36, 2, 6500)
    for at, pan, k in ((6.5, .5, 1.0), (17.2, -.55, .9)):
        e = .95
        f = glide([(0, 2050 * k), (.07, 2950 * k), (.4, 2600 * k), (e, 1750 * k)], e)
        c = (np.sin(phase(f)) + .35 * np.sin(phase(f * 2)) + .18 * np.sin(phase(f * 3)) + bp(white(e, int(at)), 2700, 3) * .5) * curve([(0, 0), (.05, 1), (.5, .7), (e, 0)], e)
        m.add(wet(c, ir, .7, .35), at, .1, pan)
    return x + around(m.x, n)


@snd('amb_city', 1, -32, 'amb_city', loop=True, st=True)
def _(i):  # wind between empty houses, loose sheet metal, crows
    d = 26.0
    n = secs(d)
    r = rng(2645)
    x = wind(d, 2646, 240, 1300, 1.3, 1.6, .55, 260, 620, 9, .01, .4, .8) * .32 + airy(d, 2648, 45, 170) * .2
    m = Mix(d, 2)
    ir = room(2.0, 2.4, .8, .04, 10, .08, 37, 2, 4200)
    for k in range(7):  # something metal swings and creaks
        e = r.uniform(.5, 1.0)
        f = glide([(0, r.uniform(420, 560)), (e * .5, r.uniform(560, 760)), (e, r.uniform(380, 520))], e)
        c = sum(np.sin(phase(f * h) + h) * g for h, g in ((1, .5), (2.02, .5), (3.05, .4), (4.1, .2))) * np.clip(swell(e, 34, .9, 2653 + k)[:secs(e)], 0, 2) * np.hanning(secs(e))
        m.add(wet(c, ir, .55, .4), 1 + k * 3.5 + r.uniform(0, 2), .035 * r.uniform(.5, 1), r.uniform(-.8, .8))
    for k in range(4):  # a sheet knocks against a wall
        m.add(wet(metal(310 * r.uniform(.8, 1.3), .22, 2660 + k, .8, .3), ir, .6, .4), 3 + k * 6 + r.uniform(0, 2), .05, r.uniform(-.9, .9))
    for at, pan, c in ((8.0, -.7, 3), (19.5, .6, 2)):  # crows
        for k in range(c):
            e = .3
            v = voice(e, [(0, 470), (e * .3, 540), (e, 400)], [(0, 'A'), (e * .5, 'a'), (e, 'V')], .52, .95, .7, .5, .7, [(0, 0), (.03, 1), (e * .7, .8), (e, 0)], 2670 + k, .7, 0, .9, 5200)
            m.add(wet(hp(throat(v, 3, .6), 600), ir, .75, .3), at + k * .5, .07, pan)
    return x + around(m.x, n)
