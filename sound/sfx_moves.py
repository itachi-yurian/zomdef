"""The special moves of the classes: a healing circle, a mini turret, the shield, the rage and the sticky bomb."""
import numpy as np

from dsp import Mix, curve, decay, glide, hp, lp, modal, norm, phase, pink, room, saw, sine, sweep, thump, wet, white
from kit import click, crunch, metal, outdoors, snd, squelch
from sfx_creatures import growl
from sfx_world import pling


@snd('mv_heal', 1, -17, 'moves')
def _(i):  # a circle of light opens: a harp runs up into something warm that breathes
    d = 1.5
    m = Mix().add(pling('harp', ('G4', 'B4', 'D5', 'G5', 'B5', 'D6'), .7, .055), 0, 1.3).add(pling('glock', ('D6', 'G6', 'B6'), .55, .11, .9), .3, .7)
    pad = sum(sine(np.full(int(d * 44100), f * (1 + .0025 * k))) for k, f in enumerate((392, 493.9, 587.3, 784))) / 4
    m.add(pad * curve([(0, 0), (.25, 1), (.8, .7), (d, 0)], d), 0, .6)
    air = sweep(white(d, 4001), glide([(0, 900), (.5, 3800), (d, 2600)], d), 1.1, 'bp')
    return wet(m.add(hp(air, 600) * curve([(0, 0), (.35, 1), (d, 0)], d), 0, .3).x, room(1.1, 1.3, .6, .01, 6, .03, 23, 1), .28, tail=.9)


@snd('mv_turret', 2, -16.5, 'moves')
def _(i):  # it whistles down, lands after .24 s, and wakes up: servo, lock
    fall, d = .24, .26
    f = glide([(0, 1500 + 120 * i), (fall, 600)], fall)
    m = Mix().add(sine(f) * curve([(0, 0), (.05, .5), (fall * .9, 1), (fall, 0)], fall), 0, .2)
    m.add(sweep(white(fall, 4008 + i), glide([(0, 2600), (fall, 700)], fall), 1.2, 'bp') * curve([(0, 0), (fall * .9, 1), (fall, .2)], fall), 0, .7)
    m.add(thump(190, 62, .2, .02, .15), fall, 1.2).add(metal(480, .2, 4010 + i, .9), fall, 1).add(crunch(.16, 420, 700, 3600, 4012 + i), fall, .5)
    g = glide([(0, 260), (.1, 640), (d, 590)], d)
    m.add((lp(saw(g), 3000) * .5 + np.sin(phase(g * 3)) * .2) * curve([(0, 0), (.03, .6), (d - .03, .5), (d, 0)], d), fall + .12, .6)
    return outdoors(m.add(metal(1700, .07, 4014 + i), fall + .38, .8).add(click(2900, 1.5, 5, i), fall + .38, .8).x, .12, i)


@snd('mv_shield', 1, -16, 'moves')
def _(i):  # a field of force snaps shut: a surge, a ring like struck glass, a hum that fades
    d = 1.1
    f = glide([(0, 84), (.12, 300), (d, 226)], d)
    surge = sweep(saw(f) + .7 * saw(f * 1.503), glide([(0, 300), (.1, 3600), (.4, 1500), (d, 500)], d), 1.6)
    m = Mix().add(surge * curve([(0, 0), (.09, 1), (.35, .45), (d, 0)], d), 0, .5).add(thump(160, 46, .35, .05, .28), .07, 1.2)
    m.add(modal(.95, [(622, .75, .8), (933, .65, .6), (1397, .5, .5), (2093, .42, .35), (3136, .3, .25)], 4020, .004), .09, .75)
    return wet(m.add(hp(white(.3, 4021), 2600) * decay(.3, .22, .02), .04, .45).x, room(.9, .9, .5, .012, 6, .03, 24, 1), .22, tail=.7)


@snd('mv_rage', 1, -14.5, 'moves')
def _(i):  # the blood boils: a snarl, a flare of fire, and the heart beats twice
    d = .95
    m = Mix().add(norm(growl(4030, .82, 132, 1.2, .8, .72, .8, .3, .4, .22, .6, 1.0, 5200, 4.2, ((0, 'V'), (.4, 'a'), (1, 'r')), .12, [(0, 0), (.08, .9), (.35, 1), (.75, .6), (1, 0)]), 1), 0, .75)
    fire = sweep(pink(d, 4031, -2), glide([(0, 260), (.14, 2900), (.45, 1300), (d, 420)], d), .9, 'bp') * curve([(0, 0), (.09, 1), (.3, .55), (d, 0)], d)
    m.add(norm(fire, 1), .02, .85).add(thump(130, 44, .3, .05, .24), .05, 1.3).add(crunch(.6, 90, 900, 4200, 4032), .12, .35)
    return outdoors(m.add(thump(86, 42, .16, .03, .12), .5, .8).add(thump(82, 40, .18, .03, .14), .66, .9).x, .16, 1)


@snd('mv_ready', 1, -26, 'moves')
def _(i):  # yours again: two small bright notes
    return pling('vibes_soft', ('D6', 'A6'), .75, .085, .5, 1, .7)


@snd('stick', 3, -18, 'moves')
def _(i):  # a bomb slaps onto something and holds: a wet smack, a catch snaps shut
    m = Mix().add(squelch(.14, 1500, 420, 4040 + i, 4, .8), 0, 1).add(thump(240, 110, .08, .02, .06), 0, .9)
    return m.add(click(2100 + 150 * i, 1.5, 5, 4044 + i, .4), .075, .8).add(metal(2300 + 140 * i, .04, 4048 + i), .078, .35).x
