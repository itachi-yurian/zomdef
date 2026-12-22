"""Guns, reloading, bullets hitting things, blades and clubs, explosions."""
import numpy as np

import sampler as sp
from dsp import *  # noqa: F403
from dsp import SR, bp, curve, db, decay, drive, eq, fade, fit, glide, hp, limit, lp, Mix, modal, norm, pink, punch, rng, secs, sine, sweep, thump, tt, white
from kit import boomy, click, crunch, metal, outdoors, snd, squelch


# ---- guns -----------------------------------------------------------------------------------------------------------
def blast(seed, t=0.28, bright=11000, dark=900, mid=620, mid_g=1.1, low=(220, 72), low_g=0.6, spike=3.0, grit=3.4, tail=0.35, big=False):
    """
    A muzzle blast: the pressure spike of the shot (a Friedlander wave), turbulent gas that darkens as it opens, a punch
    underneath and the echo of the yard. The numbers come from a search judged by a sound recogniser.
    """
    r = rng(seed)
    k = r.uniform(0.93, 1.08)
    d = t * 2.2 + 0.15
    n, a = white(d, seed), tt(d)
    x = np.where(a < 0.0036, (1 - a / 0.0009) * np.exp(-1.4 * a / 0.0009), 0) * spike
    x += sweep(n, glide([(0, bright), (t * 0.25, bright * 0.5), (t, dark * k), (d, dark * 0.5)], d), 0.6, 'lp') * decay(d, t, 0.0003) * 2.2
    x += bp(n, mid * k, 0.7) * decay(d, t * 1.3, 0.0005) * mid_g * 2
    x += thump(low[0] * k, low[1] * k, d, 0.02, 0.12 + t * 0.2) * low_g
    x = eq(drive(x, grit, 0.05), ('low', 160, 0.7, -3))
    return outdoors(x, tail, seed % 3, big)


@snd('shot_pistol', 5, -14.5)
def _(i):
    m = Mix().add(blast(100 + i, 0.23, 11000, 1000, 780, 1.0, (250, 84), 0.6, 3.0, 3.0, 0.28))
    return m.add(metal(2300, 0.045, i, 0.9), 0.05, 0.12).add(click(3600, 2, 3, i), 0.08, 0.12).x


@snd('shot_rifle', 5, -14.5)
def _(i):
    m = Mix().add(blast(120 + i, 0.27, 13000, 1250, 640, 1.2, (210, 66), 0.6, 3.6, 3.8, 0.4))
    return m.add(metal(1900, 0.04, i, 1), 0.045, 0.1).x


@snd('shot_smg', 6, -17)
def _(i):
    m = Mix().add(blast(140 + i, 0.15, 12000, 1500, 950, 0.9, (280, 110), 0.45, 2.6, 3.2, 0.2))
    return m.add(metal(2900, 0.03, i, 0.8), 0.03, 0.12).x


@snd('shot_shotgun', 4, -11.5)
def _(i):
    m = Mix().add(blast(160 + i, 0.42, 9000, 520, 500, 1.8, (165, 50), 1.2, 3.8, 3.4, 0.45, True))
    m.add(blast(170 + i, 0.2, 7000, 700, 420, 1.2, (140, 52), 0.8, 1.5, 2.4, 0.1), 0.012, 0.5)  # the pellets leave a moment apart
    m.add(metal(900, 0.06, i, 0.8), 0.38, 0.14).add(sweep(white(0.09, i), glide([(0, 1500), (0.09, 3200)]), 1.4, 'bp') * decay(0.09, 0.08, 0.02), 0.37, 0.25)  # pump back ...
    return m.add(metal(1200, 0.07, i + 5, 1), 0.52, 0.17).add(click(2100, 1.6, 5, i), 0.52, 0.2).x  # ... and forward


@snd('shot_sniper', 3, -11.5)
def _(i):
    m = Mix().add(blast(180 + i, 0.4, 15000, 900, 560, 1.3, (180, 46), 1.0, 4.0, 4.0, 0.6, True))
    for k, (t, g) in enumerate(((0.16, 0.3), (0.31, 0.17), (0.5, 0.1))):  # the report rolls around the hills
        m.add(lp(blast(190 + i * 4 + k, 0.35, 4000, 400, 420, 1.4, (120, 50), 0.6, 0.4, 1.6, 0.5, True), 1700 - k * 350), t, g)
    return m.add(click(2600, 2, 4, i), 0.62, 0.1).add(metal(1500, 0.07, i), 0.66, 0.1).add(metal(1750, 0.08, i + 3), 0.82, 0.12).x  # bolt


@snd('shot_bow', 3, -17)
def _(i):  # string twang, limbs slap, the bolt leaves
    r = rng(200 + i)
    d = 0.42
    t = tt(d)
    f = 176 * r.uniform(0.97, 1.03) * (1 + 0.09 * np.exp(-t / 0.018))
    s = sum(np.sin(phase(f * k * (1 + 0.0009 * k * k))) * np.exp(-6.9 * t / (0.3 / k ** 0.7)) * (0.9 / k) * abs(np.sin(k * 0.62)) for k in range(1, 11))  # noqa: F405
    m = Mix().add(drive(s * 0.8, 1.6)).add(modal(0.12, [(420, 0.07, 1), (930, 0.045, .7), (1720, 0.03, .4)], i) * 0.5)
    m.add(sweep(white(0.2, i), glide([(0, 3800), (0.2, 900)]), 1.2, 'bp') * decay(0.2, 0.16, 0.004), 0.004, 0.8).add(click(2300, 1, 4, i), 0, 0.6)
    return outdoors(m.x, 0.12)


@snd('shot_rocket', 2, -12)
def _(i):  # ignition thump, then the motor tears away
    d = 1.05
    n = white(d, 210 + i)
    w = sweep(n, glide([(0, 500), (0.09, 3300), (0.4, 1900), (d, 480)], d), 0.8, 'bp') * curve([(0, 0), (0.03, 1), (0.25, 0.8), (d, 0)], d, 1.5) * 1.8
    w += lp(n, 260) * curve([(0, 0), (0.05, 1), (0.5, 0.4), (d, 0)], d) * 2.4
    w *= 1 + 0.35 * np.sign(np.sin(phase(glide([(0, 62), (d, 34)], d)))) * 0.7  # noqa: F405
    m = Mix().add(drive(w, 1.7), 0.02).add(blast(215 + i, 0.3, 8000, 500, 480, 1.5, (160, 50), 1.0, 2.5, 2.8, 0.2), 0, 0.9)
    return outdoors(m.x, 0.25, 1, True)


@snd('shot_mg', 5, -16.5)
def _(i):  # machine-gun turret: heavier than the smg, a metal frame that rattles
    m = Mix().add(blast(230 + i, 0.18, 11000, 1000, 560, 1.4, (190, 72), 0.8, 3.2, 3.8, 0.25))
    return m.add(metal(1100, 0.07, i, 0.9), 0.006, 0.16).add(metal(2600, 0.03, i + 7), 0.035, 0.1).x


@snd('shot_turret', 4, -16.5)
def _(i):  # basic turret: a springy little cannon
    m = Mix().add(blast(240 + i, 0.2, 7500, 700, 480, 1.6, (250, 90), 0.9, 2.4, 2.8, 0.25))
    return m.add(metal(1650, 0.1, i, 0.7), 0.012, 0.18).x


@snd('shot_spit', 3, -18)
def _(i):  # an acid spitter lets go
    d = 0.3
    v = squelch(d, 900, 1900, 245 + i, 3.5, 1.6) + sweep(white(d, 248 + i), glide([(0, 700), (0.07, 2600), (d, 900)], d), 1.8, 'bp') * decay(d, 0.22, 0.02) * 1.3
    return Mix().add(v).add(thump(330, 120, 0.12, 0.03, 0.1), 0, 0.7).x


@snd('flame', 1, -19, 'loops', loop=True)
def _(i):  # flamethrower: a roaring jet, seamless
    d = 3.0
    n = secs(d)

    def wander(hz, amt, seed):  # a random swell that repeats exactly after d seconds
        c = rng(seed).uniform(-1, 1, int(d * hz))
        return 1 + amt * np.interp(np.arange(n) / n * len(c), np.arange(len(c) + 1), np.append(c, c[0]))
    tile = lambda x: np.tile(x, 3)  # noqa: E731
    mid = lambda x: x[n:2 * n]  # noqa: E731
    y = mid(eq(tile(pink(d, 250, -4)), ('bp', 330, 0.45))) * 1.8 * wander(9, 0.5, 1) + mid(eq(tile(pink(d, 253, -3)), ('bp', 1100, 0.5))) * 1.3 * wander(14, 0.45, 2)
    y += mid(eq(tile(white(d, 251)), ('hp', 3000, 0.6), ('lp', 9000, 0.7))) * 0.42 * wander(20, 0.4, 3)
    return drive(y * wander(5, 0.25, 4), 1.4) + mid(tile(crunch(d, 45, 600, 3000, 252, even=True))) * 0.8


@snd('flame_on', 2, -17)
def _(i):  # whoomp
    d = 0.42
    return drive(sweep(white(d, 260 + i), glide([(0, 200), (0.1, 1800), (d, 500)], d), 0.7, 'bp') * decay(d, 0.45, 0.05) * 2.6 + thump(120, 60, d, 0.05, 0.25) * 0.5, 1.6)


# ---- handling ---------------------------------------------------------------------------------------------------------
@snd('empty', 2, -22)
def _(i):
    return Mix().add(click(2700, 2, 3, i)).add(metal(2100, 0.03, i, 0.7), 0.004, 0.5).add(click(1500, 2, 4, i + 3), 0.055, 0.55).x


@snd('mag_out', 3, -23)
def _(i):  # latch, slide, a hollow knock
    m = Mix().add(click(3100, 2, 3, i), 0, 0.8).add(sweep(white(0.1, i), glide([(0, 2600), (0.1, 1300)]), 1.6, 'bp') * decay(0.1, 0.1, 0.02), 0.015, 0.55)
    return m.add(modal(0.09, [(520, 0.05, 1), (1180, 0.035, .7), (2350, 0.03, .5)], i, 0.03) * 0.6, 0.085).x


@snd('mag_in', 3, -21)
def _(i):
    m = Mix().add(sweep(white(0.07, i + 20), glide([(0, 1200), (0.07, 2800)]), 1.6, 'bp') * decay(0.07, 0.07, 0.02), 0, 0.4)
    return m.add(modal(0.1, [(380, 0.06, 1.1), (860, 0.045, .9), (1900, 0.035, .6), (3300, 0.03, .4)], i, 0.03) * 0.8, 0.06).add(click(3400, 2, 4, i), 0.062, 1).x


@snd('rack', 3, -20)
def _(i):  # slide back and home
    m = Mix().add(click(2500, 1.5, 4, i), 0, 0.7).add(metal(1700, 0.05, i), 0.002, 0.5).add(sweep(white(0.06, i + 30), glide([(0, 1800), (0.06, 3200)]), 1.8, 'bp') * decay(0.06, 0.06, 0.015), 0.005, 0.4)
    return m.add(metal(1350, 0.07, i + 4, 1.05), 0.095, 0.95).add(click(3000, 1.4, 5, i + 4), 0.095, 0.9).x


@snd('shell_in', 4, -22)
def _(i):  # a shell pushed into the tube
    m = Mix().add(modal(0.07, [(640, 0.04, 1), (1420, 0.03, .7), (2900, 0.02, .4)], i, 0.05) * 0.6).add(sweep(white(0.06, i + 40), glide([(0, 1500), (0.06, 2600)]), 2, 'bp') * decay(0.06, 0.05, 0.01), 0.01, 0.5)
    return m.add(click(2900, 2, 4, i), 0.062, 0.8).x


@snd('pump', 2, -18)
def _(i):
    m = Mix().add(metal(850, 0.07, i, 0.9), 0, 0.8).add(sweep(white(0.1, i), glide([(0, 1300), (0.1, 2900)]), 1.3, 'bp') * decay(0.1, 0.09, 0.02), 0, 0.6)
    return m.add(metal(1150, 0.08, i + 5, 1), 0.14, 1).add(click(2100, 1.5, 6, i), 0.14, 1).x


@snd('string', 2, -21)
def _(i):  # crossbow drawn: wood creaks, then the string catches
    d = 0.34
    c = sum(bp(dust(d, curve([(0, 40), (d, 150)], d), 60 + i + k), f, 9) for k, f in enumerate((520, 870, 1350))) * 5  # noqa: F405
    return Mix().add(c * curve([(0, 0.2), (d, 1)], d)).add(click(2000, 1.4, 5, i), d, 1).add(modal(0.12, [(310, 0.08, 1), (760, 0.05, .6)], i) * 0.7, d).x


@snd('casing', 5, -31)
def _(i):  # brass on the ground
    r = rng(300 + i)
    m, t, g = Mix(), 0.0, 1.0
    f = r.uniform(4300, 5600)
    for k in range(4):
        m.add(modal(0.12, [(f, 0.09, 1), (f * 1.63, 0.06, .6), (f * 2.41, 0.04, .35)], i * 9 + k, 0.02), t, g)
        t += r.uniform(0.05, 0.11) * 0.75 ** k
        g *= 0.55
    return m.x


@snd('shell_drop', 3, -30)
def _(i):  # a plastic shotgun shell
    r = rng(320 + i)
    m, t, g = Mix(), 0.0, 1.0
    for k in range(3):
        m.add(modal(0.06, [(1150 * r.uniform(.9, 1.1), 0.035, 1), (2500, 0.02, .6), (5200, 0.03, .3)], i * 7 + k, 0.05), t, g)
        t += r.uniform(0.06, 0.12) * 0.8 ** k
        g *= 0.5
    return m.x


@snd('throw', 3, -22)
def _(i):
    d = 0.26
    f = glide([(0, 500), (0.1, 1500), (d, 700)], d)
    return sweep(white(d, 330 + i), f, 1.6, 'bp') * decay(d, 0.3, 0.07) * 2


@snd('pin', 2, -25)
def _(i):  # grenade pin and spoon
    return Mix().add(metal(3900, 0.06, i, 0.9), 0, 0.7).add(metal(2700, 0.12, i + 2, 1), 0.07, 0.9).add(metal(3300, 0.08, i + 3), 0.13, 0.4).x


@snd('bounce', 3, -25)
def _(i):  # a grenade hits the ground
    return Mix().add(modal(0.12, [(700, 0.06, 1), (1650, 0.05, .7), (3300, 0.04, .4)], i, 0.05) * 0.7).add(thump(160, 80, 0.1, 0.02, 0.08), 0, 0.6).x


# ---- bullets reach something ----------------------------------------------------------------------------------------------
@snd('imp_flesh', 6, -22)
def _(i):
    m = Mix().add(squelch(0.13, 1500, 420, 400 + i, 3.5, 0.7), 0, 0.9).add(thump(210, 85, 0.12, 0.02, 0.1), 0, 0.9)
    return drive(m.add(hp(white(0.01, i) * decay(0.01, 0.006), 1500), 0, 0.8).x, 1.5)


@snd('imp_wood', 4, -24)
def _(i):
    r = rng(420 + i)
    f = r.uniform(380, 560)
    m = Mix().add(modal(0.14, [(f, 0.08, 1), (f * 2.3, 0.05, .8), (f * 4.1, 0.03, .5)], i, 0.04) * 0.7).add(hp(white(0.012, i) * decay(0.012, 0.008), 1200), 0, 0.9)
    return m.add(crunch(0.14, curve([(0, 900), (0.14, 30)], 0.14), 900, 5200, 430 + i), 0.004, 0.7).x


@snd('imp_stone', 4, -24)
def _(i):
    r = rng(440 + i)
    f = r.uniform(1700, 2300)
    m = Mix().add(modal(0.08, [(f, 0.035, 1), (f * 1.8, 0.025, .8), (f * 3.1, 0.02, .5)], i, 0.05) * 0.7).add(hp(white(0.015, i) * decay(0.015, 0.012), 2200), 0, 1.2)
    return m.add(crunch(0.2, curve([(0, 700), (0.2, 20)], 0.2), 1500, 7000, 450 + i), 0.006, 0.6).add(thump(190, 90, 0.07, 0.01, 0.05), 0, 0.5).x


@snd('imp_metal', 4, -24)
def _(i):
    r = rng(460 + i)
    return Mix().add(metal(r.uniform(900, 1300), 0.22, i, 1.05), 0, 1).add(hp(white(0.01, i) * decay(0.01, 0.006), 3000), 0, 0.9).x


@snd('imp_dirt', 3, -27)
def _(i):
    m = Mix().add(lp(white(0.1, 470 + i), 1500) * decay(0.1, 0.07) * 1.5).add(thump(150, 70, 0.08, 0.015, 0.06), 0, 0.8)
    return m.add(crunch(0.16, curve([(0, 400), (0.16, 20)], 0.16), 700, 3000, 480 + i), 0.01, 0.5).x


@snd('ricochet', 5, -25)
def _(i):  # the whine of a bullet that glances off
    r = rng(490 + i)
    d = r.uniform(0.34, 0.6)
    a = r.uniform(2600, 4200)
    f = glide([(0, a), (d * 0.25, a * 1.06), (d, a * r.uniform(0.42, 0.6))], d) * (1 + 0.012 * np.sin(phase(r.uniform(28, 46), d)))  # noqa: F405
    w = np.sin(phase(f)) * 0.7 + bp(white(d, i), a * 0.8, 3) * 0.4  # noqa: F405
    return Mix().add(w * decay(d, d * 1.1, 0.012) * 0.6, 0.004).add(metal(1800, 0.05, i), 0, 0.9).x


@snd('block', 4, -19)
def _(i):  # a shield takes the hit: a dull clang
    x = sp.hit('vcsl', 'Idiophones/*/Brake Drum/*Hammer*.wav', i * 2, 0.4, mono=True)
    return Mix().add(lp(x, 5200), 0, 0.8).add(thump(240, 110, 0.12, 0.02, 0.1), 0, 0.6).add(metal(760, 0.16, i), 0, 0.5).x


# ---- your hits, crits and kills (these sit on top of everything) ---------------------------------------------------------------
@snd('hitme', 5, -21.5)
def _(i):  # a dry knock with a tick on top: reads as "it landed"
    r = rng(500 + i)
    m = Mix().add(modal(0.07, [(1180 * r.uniform(.97, 1.03), 0.045, 1), (2790, 0.03, .65), (4600, 0.02, .3)], i, 0.01) * 0.75)
    return m.add(hp(white(0.006, i) * decay(0.006, 0.004), 2500), 0, 0.9).add(thump(260, 120, 0.07, 0.012, 0.055), 0, 0.6).x


@snd('crit', 4, -18.5)
def _(i):  # the same knock with a bright ring and a crunch
    r = rng(510 + i)
    f = 1567.98 * (1, 1.0595, 1, 0.9439)[i]
    m = Mix().add(modal(0.34, [(f, 0.26, .8), (f * 2.0, 0.2, .5), (f * 3.01, 0.12, .4), (f * 5.4, 0.06, .25)], i, 0.002) * 0.7)
    m.add(crunch(0.09, 1500, 1500, 6000, 512 + i), 0, 0.8).add(thump(300, 90, 0.12, 0.018, 0.1), 0, 1)
    return drive(m.add(hp(white(0.008, i) * decay(0.008, 0.005), 2500), 0, 1.1 * r.uniform(.9, 1.1)).x, 1.4)


@snd('kill', 5, -17.5)
def _(i):  # crunch, splat, and a small wooden "tock" of satisfaction
    m = Mix().add(squelch(0.24, 1300, 260, 520 + i, 4, 1.1), 0, 0.95).add(thump(190, 58, 0.22, 0.03, 0.18), 0, 1.15)
    m.add(crunch(0.1, curve([(0, 1800), (0.1, 200)], 0.1), 700, 3600, 530 + i), 0.004, 0.8)
    m.add(modal(0.16, [(880, 0.11, 1), (2260, 0.06, .5), (4700, 0.03, .25)], i, 0.004) * 0.42, 0.012)
    return drive(m.x, 1.7, 0.05)


# ---- melee --------------------------------------------------------------------------------------------------------------------
def whoosh(seed, d, f0, f1, f2, q=1.3, g=2.0, flutter=0.0):
    f = glide([(0, f0), (d * 0.45, f1), (d, f2)], d)
    x = sweep(white(d, seed), f, q, 'bp') * g + sweep(white(d, seed + 1), f * 2.2, q, 'bp') * g * 0.3
    if flutter:
        x *= 1 + flutter * np.sin(phase(np.linspace(38, 24, secs(d))))  # noqa: F405
    return x * curve([(0, 0), (d * 0.42, 1), (d * 0.6, 0.7), (d, 0)], d, 1.4)


@snd('swing_blade', 4, -23)
def _(i):  # a thin, fast cut
    return whoosh(600 + i, 0.2 + 0.02 * (i % 2), 900, 4300, 1700, 2.2) + fit(modal(0.2, [(5200, 0.16, .05), (7400, 0.12, .04)], i), 0.2 + 0.02 * (i % 2))


@snd('swing_club', 4, -22)
def _(i):  # a heavy, slower sweep
    return whoosh(610 + i, 0.27 + 0.02 * (i % 2), 260, 1050, 420, 1.2, 2.4, 0.18)


@snd('hit_club', 5, -16)
def _(i):  # wood on skull: bonk, thud, a little squelch
    r = rng(620 + i)
    f = r.uniform(330, 420)
    m = Mix().add(modal(0.2, [(f, 0.12, 1), (f * 2.05, 0.08, .7), (f * 3.9, 0.04, .4)], i, 0.03) * 0.95).add(thump(200, 62, 0.2, 0.025, 0.16), 0, 1.2)
    return drive(m.add(squelch(0.14, 1000, 330, 625 + i, 3, 0.6), 0.004, 0.6).add(lp(white(0.02, i) * decay(0.02, 0.012), 3500), 0, 1).x, 1.7)


@snd('hit_blade', 5, -17)
def _(i):  # slice: a metallic zing opening into a wet cut
    m = Mix().add(sweep(white(0.12, 630 + i), glide([(0, 6500), (0.12, 1500)]), 1.4, 'bp') * decay(0.12, 0.1, 0.001) * 1.6).add(squelch(0.2, 1900, 380, 635 + i, 4.5, 1.2), 0.012, 1)
    return drive(m.add(modal(0.25, [(3650, 0.2, .3), (5900, 0.15, .2)], i, 0.02), 0, 0.5).add(thump(170, 70, 0.12, 0.02, 0.1), 0.004, 0.8).x, 1.4)


@snd('hit_metal', 5, -16.5)
def _(i):  # crowbar and pickaxe
    x = sp.hit('vcsl', 'Idiophones/*/Anvil/*.wav', i, 0.3, mono=True)
    m = Mix().add(lp(x, 6500) * 0.4).add(thump(210, 66, 0.18, 0.025, 0.15), 0, 1.2).add(squelch(0.14, 1100, 330, 645 + i, 3, 0.7), 0.004, 0.7)
    return drive(m.add(metal(1250, 0.06, i, 0.9), 0, 0.5).x, 1.6)


# ---- explosions ------------------------------------------------------------------------------------------------------------------
def explosion(seed, size=1.0, bright=1.0, wet_=0.4, debris=1.0, d=None):
    r = rng(seed)
    d = d or 1.3 * size + 0.5
    n = secs(d)
    x = np.zeros(n)
    c = hp(white(0.02, seed) * decay(0.02, 0.012, 0.0001), 1800) * 3
    x[:len(c)] += c * bright
    w = white(d, seed + 1)
    e = decay(d, 0.95 * size, 0.0015)
    for k in range(3):  # it goes off in a few overlapping bursts
        a = 0.03 + 0.075 * k * size * r.uniform(0.7, 1.2)
        e += np.where(tt(d) > a, np.exp(-np.maximum(0, tt(d) - a) / (0.07 * size)), 0) * (0.45 - 0.1 * k)
    x += sweep(w, glide([(0, 7500 * bright), (0.05, 2600), (0.35 * size, 700), (d, 110)], d), 0.7, 'lp') * e * 2.3
    slow = np.interp(np.arange(n), np.linspace(0, n, int(d * 22) + 2), r.uniform(0.35, 1.3, int(d * 22) + 2))
    x += lp(pink(d, seed + 2, -6), 170) * slow * decay(d, 1.35 * size, 0.01) * 2.6
    x += thump(120 / size ** 0.4, 30, d, 0.07 * size, 0.8 * size) * 1.7
    x = drive(x, 2.4, 0.06)
    if debris:
        a = 0.22 * size
        x += crunch(d, curve([(0, 0), (a, 0), (a + 0.1, 240), (d * 0.7, 60), (d, 0)], d), 500, 3800, seed + 3) * 0.5 * debris * curve([(0, 0), (a, 1), (d, 0.2)], d)
    return outdoors(fade(x, 0, 0.2), wet_, seed % 3, True)


@snd('boom', 4, -10.5)
def _(i):
    return explosion(700 + i, 1.0)


@snd('boom_big', 1, -8.5, 'world')
def _(i):  # the bomb: a flash, a breath, then everything
    m = Mix().add(explosion(720, 1.9, 1.1, 0.6, 1.4, 3.6), 0.05).add(hp(white(0.05, 1) * decay(0.05, 0.04), 2500), 0, 1.4)
    m.add(boomy(2.6, 95, 26, 2.0, 0, 2.6), 0.05, 1.1).add(explosion(725, 1.2, 0.5, 0.5, 0.6), 0.42, 0.45)
    return m.x


@snd('boom_goo', 4, -13)
def _(i):  # an exploder bursts: a wet balloon, then splats rain down
    r = rng(740 + i)
    m = Mix().add(explosion(740 + i, 0.6, 0.8, 0.2, 0), 0, 0.75).add(squelch(0.4, 1300, 170, 745 + i, 4, 2), 0, 1.5)
    for k in range(7):
        m.add(squelch(0.12, r.uniform(700, 1700), 300, 750 + i * 9 + k, 5, 0.8), 0.16 + 0.07 * k * r.uniform(0.6, 1.3), 0.5 * 0.85 ** k)
    return m.x


@snd('boom_mine', 2, -11.5)
def _(i):  # landmine: the click, then a short hard blast full of dirt
    m = Mix().add(click(2200, 2, 5, i), 0, 0.5).add(explosion(760 + i, 0.75, 1.25, 0.35, 1.8), 0.05)
    return m.x


@snd('fuse', 2, -21)
def _(i):  # an exploder is about to go: it swells, gurgles and hisses
    d = 0.95
    m = Mix().add(sweep(white(d, 770 + i), glide([(0, 900), (d, 5200)], d), 2.5, 'bp') * curve([(0, 0.1), (d, 1)], d, 1.6) * 1.2)
    rate = glide([(0, 9), (d, 38)], d)
    g = 0.5 + 0.5 * np.sin(phase(rate))  # noqa: F405
    return m.add(sweep(white(d, 780 + i), glide([(0, 260), (d, 820)], d), 5, 'bp') * g * 2.4 * curve([(0, 0.4), (d, 1)], d)).add(np.sin(phase(glide([(0, 190), (d, 620)], d))) * g * curve([(0, 0.05), (d, 0.4)], d)).x  # noqa: F405
