"""The sounds of the swamp and the lava land: their special zombies, what you walk on, fire and mud, and the air (see art/worlds.js in the frontend)."""
import numpy as np

from dsp import *  # noqa: F403
from dsp import SR, TAU, Mix, bp, curve, decay, drive, eq, fit, glide, hp, lp, modal, norm, phase, pink, rng, room, secs, sweep, thump, tract, tt, voice, wet, white
from kit import click, crunch, outdoors, snd, squelch
from sfx_combat import blast
from sfx_creatures import groan, growl
from sfx_maps import wind
from sfx_world import airy, around, swell


def blip(f, up=1.8, d=.05):
    """One bubble: a short sine that rises as the bubble gets smaller."""
    w = secs(d)
    return np.sin(TAU * np.cumsum(np.linspace(f, f * up, w)) / SR) * np.hanning(w)


def bubbles(d, k, seed, lo=260, hi=900, late=1.0, size=.06):
    """`k` bubbles somewhere in `d` seconds, big ones low and slow."""
    r = rng(seed)
    m = Mix(d)
    for _ in range(k):
        f = lo * (hi / lo) ** r.random()
        m.add(blip(f, r.uniform(1.5, 2.3), size * (lo / f) ** .35 * r.uniform(.8, 1.3)), (d - .1) * r.random() ** late, r.uniform(.35, 1))
    return m.x


def crackle(d, k, seed, lo=1400, hi=6500):
    """Burning wood: single dry snaps of very different strength."""
    r = rng(seed)
    m = Mix(d)
    for j in range(k):
        m.add(click(lo * (hi / lo) ** r.random(), r.uniform(1.2, 3.5), r.uniform(1.5, 5), seed + j, .5), (d - .05) * r.random(), r.random() ** 2.2 + .08)
    return m.x


# ---- the swamp ----------------------------------------------------------------------------------------------------------------------
@snd('z_drowned', 4, -25, 'swamp')
def _(i):  # lungs full of water: the voice gurgles up through it
    d = (1.5, 1.2, 1.75, 1.35)[i]
    x = groan(1000 + i, d, (118, 132, 106, 124)[i], .9, .74, 1.1, .7, .4, .3, .74, .85, .8, .9, 2100, 2.2, [(0, 'u'), (.45, 'o'), (1, 'u')])
    n = len(x) / SR
    x = sweep(x, 950 + 520 * np.sin(phase(glide([(0, 4.2 + i * .3), (n, 7.5)], n))[:len(x)]), 1.3, 'lp')  # the water moves in front of its mouth
    return Mix().add(norm(x, .9)).add(norm(bubbles(d, 15, 1005 + i, 210, 760), .5), .06).add(squelch(d * .7, 620, 1150, 1010 + i, 6, 3), .1, .3).x


@snd('step_mud', 6, -30.5, 'swamp')
def _(i):  # a boot goes in, and the mud does not want to give it back
    r = rng(2700 + i)
    m = Mix().add(thump(118 * r.uniform(.9, 1.1), 58, .11, .02, .08), 0, 1.0).add(squelch(.13, 760 * r.uniform(.85, 1.15), 280, 2701 + i, 4, 1), 0, .75)
    m.add(squelch(.1, 420, 1050 * r.uniform(.85, 1.15), 2708 + i, 7, .8), .125, .5)
    return m.add(bubbles(.16, 2, 2715 + i, 420, 900), .12, .3).x


@snd('step_wade', 5, -27, 'swamp')
def _(i):  # thick water, up to the knees
    d = .42
    r = rng(2720 + i)
    m = Mix().add(sweep(white(d, 2721 + i), glide([(0, 420 * r.uniform(.85, 1.15)), (.1, 1300), (d, 520)], d), 1.0, 'bp') * curve([(0, 0), (.05, 1), (.18, .5), (d, 0)], d) * 1.5)
    return m.add(lp(white(.16, 2726 + i), 420) * decay(.16, .14, .012), 0, 1.3).add(bubbles(.32, 6, 2731 + i, 300, 1000), .08, .5).add(squelch(.16, 520, 900, 2736 + i, 5, 1), .16, .35).x


@snd('mud_fall', 3, -18.5, 'swamp')
def _(i):  # a body drops into the mud
    m = Mix().add(thump(112, 42, .3, .035, .24), 0, 1.2).add(squelch(.34, 1050, 240, 2740 + i, 3.4, 1.4), 0, 1.3).add(lp(white(.2, 2743 + i), 900) * decay(.2, .16, .004), 0, 1.1)
    for k in range(7):  # it rains down again
        m.add(squelch(.07, 900, 420, 2746 + i * 9 + k, 5, .5), .16 + .3 * rng(2750 + i * 9 + k).random(), .3)
    return outdoors(m.add(bubbles(.7, 9, 2760 + i, 180, 520), .25, .55).x, .14)


@snd('mud_rise', 3, -17.5, 'swamp')
def _(i):  # the mud lets go of it with a long suck, and it draws breath
    d = .5
    m = Mix().add(sweep(white(d, 2770 + i), glide([(0, 210), (d * .8, 1150), (d, 1500)], d), 4.5, 'bp') * curve([(0, 0), (d * .3, .6), (d * .82, 1), (d, 0)], d) * 2.4)
    m.add(squelch(.42, 300, 1250, 2773 + i, 6, 3), .04, .9).add(bubbles(.45, 9, 2776 + i, 200, 700), 0, .5).add(thump(90, 150, .1, .05, .09), .44, .9).add(squelch(.16, 1300, 380, 2779 + i, 3.5, 1.2), .45, 1.1)
    x = growl(2782 + i, .75, (112, 104, 120)[i], 1.15, .7, .8, .85, .35, .85, .3, .78, .8, 3000, 2.6, ((0, 'u'), (.35, 'a'), (1, 'o')), .12)
    return outdoors(m.add(x, .42, .95).x, .16)


# ---- the lava land --------------------------------------------------------------------------------------------------------------------
@snd('z_cinder', 4, -25, 'volcano')
def _(i):  # a burnt throat: dry, hot breath, and it crackles
    d = (1.25, 1.0, 1.45, 1.1)[i]
    x = groan(1020 + i, d, (138, 154, 124, 146)[i], .84, .72, .95, 1.0, .25, .75, .82, .25, .4, .85, 4600, 3.0, [(0, 'V'), (.4, 'A'), (1, 'V')])
    air = tract(pink(d, 1021 + i, -1.5) * curve([(0, 0), (d * .25, 1), (d * .7, .7), (d, 0)], d), 'A', d, .95, 2)
    return Mix().add(x).add(norm(air, .42)).add(norm(crackle(d, 24, 1030 + i * 30), .55), .03).add(lp(pink(d, 1025 + i, -3), 300) * curve([(0, 0), (d * .3, 1), (d, 0)], d), 0, .8).x


@snd('step_ash', 6, -32, 'volcano')
def _(i):  # soft as powder, with cinders in it
    d = .18
    r = rng(2800 + i)
    m = Mix().add(bp(white(d, 2801 + i), 1050 * r.uniform(.88, 1.12), .6) * curve([(0, 0), (.02, 1), (.07, .5), (d, 0)], d) * 1.3)
    return m.add(crunch(d, 620, 1500, 5200, 2806 + i, 2.2), .008, .7).add(lp(white(.09, i + 40), 330) * decay(.09, .07, .008), 0, 1.4).x


@snd('ignited', 2, -16.5, 'volcano')
def _(i):  # whoomp: you are on fire
    d = .75
    e = curve([(0, 0), (.045, 1), (.2, .6), (d, 0)], d)
    m = Mix().add(sweep(white(d, 2820 + i), glide([(0, 260), (.09, 2100), (.3, 900), (d, 520)], d), .7, 'bp') * e * 2.2).add(thump(150, 58, .3, .05, .24), 0, .9)
    m.add(eq(pink(d, 2822 + i, -3), ('bp', 420, .6)) * e * swell(d, 16, .5, 2824 + i), .04, .9)
    return outdoors(m.add(crackle(.6, 18, 2826 + i * 20), .1, .7).x, .1)


@snd('doused', 2, -19, 'volcano')
def _(i):  # it goes out: a hiss of steam that dies away
    d = .8
    m = Mix().add(sweep(white(d, 2840 + i), glide([(0, 6800), (.2, 5200), (d, 2400)], d), .8, 'bp') * curve([(0, 0), (.02, 1), (.16, .55), (d, 0)], d) * 1.5)
    return m.add(lp(white(.14, 2842 + i), 700) * decay(.14, .12, .01), 0, .9).add(crackle(.4, 7, 2844 + i * 9, 2200, 7000), .05, .3).x


@snd('fireburst', 3, -14, 'volcano')
def _(i):  # it bursts, and the fire jumps out of it
    d = .95
    m = Mix().add(blast(2860 + i, .34, 7000, 600, 430, 1.2, (170, 55), 1.0, 2.0, 2.8, .3), 0, 1.0).add(squelch(.2, 1200, 320, 2863 + i, 3.6, 1.1), 0, .7)
    m.add(drive(sweep(white(d, 2866 + i), glide([(0, 300), (.12, 2300), (.4, 900), (d, 380)], d), .7, 'bp') * curve([(0, 0), (.07, 1), (.3, .6), (d, 0)], d) * 2.4, 1.5), .02, 1.0)
    return outdoors(m.add(crackle(.9, 30, 2869 + i * 40), .12, .75).x, .22)


# ---- the air (stereo, seamless) ---------------------------------------------------------------------------------------------------------
@snd('amb_swamp', 1, -31.5, 'amb_swamp', loop=True, st=True)
def _(i):  # frogs answer each other, gnats, drops, something calls over the water
    d = 26.0
    n = secs(d)
    r = rng(2900)
    t = tt(d)
    x = airy(d, 2901, 160, 620) * swell(d, .3, .5, 2902)[:, None] * .13 + airy(d, 2903, 2600, 7500, -2) * .018
    for c in range(3):  # gnats and crickets
        f, rate = round((5200 + 460 * c) * d) / d, round((23 + 5 * c) * d) / d
        s = np.sin(TAU * f * t) * np.clip(np.sin(TAU * rate * t), 0, 1) ** 1.5 * np.clip(swell(d, .22, 1.4, 2905 + c) - .45, 0, 1.6)
        a = (r.uniform(-.9, .9) + 1) * np.pi / 4
        x += np.stack([s * np.cos(a), s * np.sin(a)], 1) * .03
    m = Mix(d, 2)
    ir = room(1.9, 2.1, .8, .04, 8, .08, 38, 2, 4200)
    for f in range(7):  # every frog has its own voice, place and patience
        f0, pan, g, kind, at = r.uniform(210, 520), r.uniform(-.95, .95), r.uniform(.3, 1), f % 3, r.uniform(0, 4)
        while at < d - 1.2:
            s = Mix(0)
            if kind == 0:  # ribbit: two pulsed notes, the second one higher
                for k, (dt, e, up) in enumerate(((0, .11, 1.0), (.15, .17, 1.28))):
                    w = tt(e)
                    s.add((np.sin(phase(np.linspace(f0 * up, f0 * up * 1.18, len(w)))) + .5 * np.sin(phase(np.linspace(f0 * up * 2, f0 * up * 2.36, len(w))))) * np.clip(np.sin(TAU * 46 * w), 0, 1) ** .7 * np.sin(np.linspace(0, np.pi, len(w))) ** .6, dt)
            elif kind == 1:  # a long low croak
                e = r.uniform(.3, .5)
                w = tt(e)
                s.add((np.sin(phase(np.full(len(w), f0 * .55))) + .7 * np.sin(phase(np.full(len(w), f0 * 1.1))) + .4 * np.sin(phase(np.full(len(w), f0 * 1.65)))) * np.clip(np.sin(TAU * 27 * w), 0, 1) * np.sin(np.linspace(0, np.pi, len(w))) ** .5)
            else:  # peepers: short whistles
                for k in range(int(r.integers(2, 6))):
                    s.add(np.sin(phase(glide([(0, f0 * 4.2), (.05, f0 * 5), (.09, f0 * 4.9)], .09))) * np.hanning(secs(.09))[:secs(.09)], k * .19, .6)
            m.add(wet(s.x, ir, .45, .75), at, g * .16, pan)
            at += r.uniform(1.6, 6.5)
    for k in range(16):  # drops from the trees, and bubbles that come up
        m.add(wet(blip(r.uniform(700, 1500), 1.7, .035) if k % 2 else bubbles(.5, 4, 2920 + k, 190, 420), ir, .6, .7), r.uniform(0, d - .6), .09, r.uniform(-.9, .9))
    for at, pan in ((8.5, .6), (21.0, -.7)):  # a bird far out over the water
        for k, (dt, e, f, g) in enumerate(((0, .5, 620, 700), (.62, .95, 760, 560))):
            fr = glide([(0, f), (e * .35, g * 1.12), (e, g * .92)], e)
            m.add(wet((np.sin(phase(fr)) + .15 * np.sin(phase(fr * 2))) * np.sin(np.linspace(0, np.pi, len(fr))) ** .7, ir, .9, .25), at + dt, .06, pan)
    return x + around(m.x, n)


@snd('amb_volcano', 1, -31, 'amb_volcano', loop=True, st=True)
def _(i):  # the ground rumbles, lava blubbers, steam hisses out of a crack
    d = 26.0
    n = secs(d)
    r = rng(2950)
    x = airy(d, 2951, 38, 150, -4) * swell(d, .45, .55, 2952)[:, None] * .5 + wind(d, 2953, 170, 900, 1.3, 1.1, .2, 210, 430, 5, .015, .35, .7) * .16
    m = Mix(d, 2)
    ir = room(2.2, 2.8, .6, .04, 9, .09, 39, 2, 3200)
    for k in range(34):  # thick bubbles rise, swell and burst
        f = r.uniform(70, 190)
        e = r.uniform(.12, .24)
        w = tt(e)
        b = np.sin(phase(np.linspace(f, f * r.uniform(1.5, 2.1), len(w)))) * np.sin(np.linspace(0, np.pi, len(w))) ** .7
        s = Mix().add(b).add(squelch(.12, 620, 260, 2960 + k, 4, .6), e * .8, .45)
        m.add(wet(lp(s.x, 1500), ir, .3, .8), r.uniform(0, d - .5), .22 * r.uniform(.3, 1), r.uniform(-.9, .9))
    for k in range(4):  # steam
        e = r.uniform(1.6, 2.8)
        m.add(wet(eq(white(e, 3000 + k), ('hp', 2300, .7), ('lp', 7500, .7)) * curve([(0, 0), (e * .25, 1), (e * .6, .6), (e, 0)], e), ir, .4, .6), 2 + k * 6.2 + r.uniform(0, 2), .022, r.uniform(-.9, .9))
    for k in range(26):  # a fire somewhere
        m.add(click(r.uniform(1300, 4800), 2.5, r.uniform(2, 5), 3010 + k, .5), r.uniform(0, d - .1), .05 * r.random() ** 1.5, r.uniform(-.9, .9))
    for at, pan in ((5.5, -.5), (18.0, .6)):  # far away, the mountain coughs
        e = 2.6
        b = lp(pink(e, int(at * 10), -5), 170) * curve([(0, 0), (.05, 1), (.5, .5), (e, 0)], e)
        m.add(wet(norm(b, 1), ir, .6, .6), at, .32, pan)
        for k in range(6):  # stones roll down
            m.add(wet(fit(modal(.1, [(420 * r.uniform(.7, 1.6), .05, 1), (900 * r.uniform(.8, 1.3), .03, .6)], 3040 + k), .2), ir, .7, .4), at + .7 + .22 * k + r.uniform(0, .1), .035, pan)
    return x + around(m.x, n)
