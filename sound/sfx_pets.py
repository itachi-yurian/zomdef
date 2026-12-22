"""The dog and the drone that follow players, and the loot zombies leave behind for them to fetch."""
from dsp import *  # noqa: F403
from dsp import Mix, curve, decay, glide, hp, lp, modal, norm, pink, rng, sine, square, sweep, thump, throat, tract, voice, white
from kit import click, metal, outdoors, snd, squelch
from sfx_creatures import growl
from sfx_world import arcs, pling


def bark(seed, k=1.0, d=.237, a=.41, b=.88, air=.73, v=('V', 'a', 'u'), rough=.957):
    """The settings come from a search judged by a sound recogniser (it hears "bow-wow", "dog" and "bark")."""
    f = 503 * k
    size = 1.12 / k ** .35
    x = voice(d, [(0, f * a), (d * .22, f), (d * .55, f * .92), (d, f * b)], [(0, v[0]), (d * .3, v[1]), (d, v[2])], size, rough, .175, .487, .70,
              [(0, 0), (.006, 1), (d * .45, .85), (d * .8, .25), (d, 0)], seed, .288, 0, .939, 4422)
    n = tract(pink(d, seed + 3, -1) * curve([(0, 0), (.005, 1), (d * .5, .45), (d, 0)], d), [(0, 'a'), (d, 'o')], d, size, 1.2)
    return Mix().add(norm(throat(x, 4.34, size), 1)).add(norm(n, 1), 0, air).add(thump(f * .7, f * .3, .08, .02, .06), 0, .12).x


@snd('pet_bark', 4, -21, 'pets')
def _(i):  # one or two short barks
    m = Mix().add(bark(3000 + i, (1, 1.12, .94, 1.06)[i]))
    if i in (1, 2):
        m.add(bark(3010 + i, (1, 1.07, 1.0, 1)[i], .2), .235 + .02 * i, .85)
    return outdoors(m.x, .16, i % 3)


@snd('pet_growl', 4, -23, 'pets')
def _(i):  # a snarl, and the teeth snap shut
    d = (.32, .28, .36, .3)[i]
    x = growl(3020 + i, d, (178, 200, 164, 188)[i], 1.39, .84, .73, .89, .445, .317, .431, .59, .79, 2565, 5, ((0, 'V'), (.5, 'r'), (1, 'u')), .06, [(0, 0), (.1, .8), (.7, 1), (1, 0)])
    m = Mix().add(x).add(modal(.05, [(1450, .025, 1), (3100, .018, .7), (5200, .012, .4)], 3025 + i, .06), d * .8, .4)
    return m.add(squelch(.08, 1200, 500, 3030 + i, 4, .6), d * .82, .35).x


@snd('pet_yip', 3, -25, 'pets')
def _(i):  # off to fetch something: a bright little yip
    return outdoors(bark(3040 + i, (1.62, 1.5, 1.74)[i], (.13, .15, .12)[i], .72, 1.12, .3, ('e', 'a', 'e'), .4), .14, i % 3)


@snd('pet_zap', 4, -23, 'pets')
def _(i):  # the drone's spark: a chirp of charge and a crackle
    r = rng(3050 + i)
    f = (1500, 1700, 1380, 1580)[i]
    d = r.uniform(.2, .24)
    m = Mix().add(sine(glide([(0, f * 1.4), (.03, f * 2.2)], .03)) * curve([(0, 0), (.02, 1), (.03, 0)], .03), 0, .1)
    m.add(arcs(d, 75, 3052 + i) * decay(d, d * 1.4, .001), .025, 1).add(arcs(d, 60, 3062 + i) * decay(d, d * 1.2, .001), .03, .7)
    return hp(m.add(square(glide([(0, 240), (d, 170)], d)) * decay(d, d * 1.3) * .2, .025).x, 220)


@snd('pet_chirp', 3, -28, 'pets')
def _(i):  # the drone has seen something
    a, b = ((1760, 2637), (1976, 2960), (1760, 2349))[i]
    m = Mix()
    for k, f in enumerate((a, b)):
        m.add(lp(square(glide([(0, f * .97), (.05, f)], .055), .055, .5), 5200) * curve([(0, 0), (.004, 1), (.035, .8), (.055, 0)], .055), .07 * k, .6)
    return m.add(hp(sweep(white(.12, 3060 + i), glide([(0, 3000), (.12, 6000)]), 1.4, 'bp'), 1800) * decay(.12, .1, .02), .01, .1).x


@snd('drop', 4, -24, 'pets')
def _(i):  # something falls out of a zombie: a rattle, a bounce and a glint
    m = Mix().add(click(1500 + 160 * i, 1.6, 7, 3070 + i, .5), 0, .8).add(thump(230, 120, .07, .02, .05), 0, .7)
    m.add(metal(1900 + 170 * i, .06, 3074 + i, .7), .1, .45).add(thump(260, 150, .05, .015, .04), .1, .4)
    return m.add(pling('glock', (('F#6',), ('A6',), ('D6',), ('B5',))[i], .45, .05, .5), .05, .55).x
