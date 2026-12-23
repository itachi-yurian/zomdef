"""
What gestures sound like. Nobody speaks in this game: instruments do the waving, laughing and sobbing. Each one is as long
as the gesture is (all its rounds) and keeps to its movements, see art/emotes.py. Plus the sound of a trade that is agreed.
"""
import numpy as np

from dsp import Mix, bend, curve, db, decay, fade, glide, hp, lp, secs, sweep, white
from kit import click, metal, outdoors, snd
from sampler import Instrument, midi
from score import KIT, Theremin
from sfx_world import pling


def mono(x):
    return x.mean(1) if x.ndim == 2 else x


def note(inst, n, d, vel=.8, bend_=None, rel=.06):
    """One note. bend_: [(seconds, semitones)] slides it about."""
    x = mono(Instrument(inst).note(midi(n), vel, d + (.3 if bend_ else 0), rel=rel))
    if bend_:
        r = 2 ** (curve(bend_, len(x) / 44100) / 12)
        x = fade(bend(x, r)[:secs(d + rel)], 0, rel)
    return x


def hit(piece, vel=.8, k=0):
    return mono(KIT[piece](vel, k))


def timed(x, low=28):
    """Only the end is cut off: what is silent before the first note belongs to the movement."""
    x = hp(x, low)
    end = np.nonzero(np.abs(x) > np.abs(x).max() * db(-44))[0][-1]
    return fade(x[:end + secs(.03)], 0, .03)


@snd('em_hey', 1, -21, 'emotes', keep=True)
def _(i):  # over here! two whistled notes, and once more, friendlier
    m = Mix()
    for t, n, d, v, b in ((.1, 'A5', .16, .85, [(0, -2), (.05, 0), (.5, 0)]), (.3, 'D6', .3, .9, [(0, -3), (.07, 0), (.22, .4), (.5, -2)]), (.82, 'F#5', .13, .6, [(0, -1.5), (.05, 0), (.5, 0)]), (.98, 'A5', .3, .65, [(0, -2), (.07, 0), (.2, .3), (.5, -1.5)])):
        m.add(note('ocarina', n, d, v, b), t, 1)
    return timed(outdoors(m.x, .22, 1))


@snd('em_cheer', 1, -18, 'emotes', keep=True)
def _(i):  # hooray: brass and drum on every landing (three hops a round, two rounds)
    hop, m = 1.4 / 3, Mix()
    for k, (chord, v) in enumerate(((('D4', 'F#4', 'A4'), .7), (('E4', 'G4', 'B4'), .75), (('F#4', 'A4', 'D5'), .9), (('D4', 'F#4', 'A4'), .7), (('E4', 'A4', 'C#5'), .8), (('F#4', 'A4', 'D5', 'F#5'), 1.0))):
        t = k * hop + .06
        for j, n in enumerate(chord):
            m.add(note('tpt' if j else 'tbn', n, .4 if k in (2, 5) else .16, v), t + .004 * j, .6)
        m.add(hit('snare', .6 + .06 * k, k), t, .5).add(hit('tamb', .8, k), t, .5).add(hit('clap', .8, k), t, .45)
        if k in (2, 5):
            m.add(pling('glock', ('A5', 'D6', 'F#6'), .7, .05, None, 1, .8), t, .5)
        else:
            m.add(hit('snare', .35, k + 7), t + hop * .72, .4)
    return timed(outdoors(m.x, .2, 2))


@snd('em_laugh', 1, -19.5, 'emotes', keep=True)
def _(i):  # ha ha ha: a bassoon and a clarinet, twelve laughs a round; bent over they slap the knee
    step, m = 1.6 / 12, Mix()
    tunes = ('C4 Bb3 A3 G3 A3 . F3 E3 D3 C3 D3 .', 'D4 C4 Bb3 A3 Bb3 . G3 F3 E3 D3 C3 .')
    for r, line in enumerate(tunes):
        for k, n in enumerate(line.split()):
            t = r * 1.6 + k * step + .03
            if n != '.':
                v = .95 - .035 * k
                m.add(note('bsn', n, .085, v, [(0, 1.2), (.07, -.6), (.4, -.6)], .03), t, 1).add(note('cl', midi(n) + 12, .07, v * .8, [(0, 1), (.06, -.5), (.4, -.5)], .03), t + .004, .5)
        for k in range(3):  # the hand on the knee
            m.add(hit('snap', .8, r * 3 + k), r * 1.6 + .96 + k * .2, .8)
    return timed(outdoors(m.x, .14, 3))


@snd('em_claps', 1, -19, 'emotes', keep=True)
def _(i):  # five claps a round, one every .3 seconds, exactly when the hands meet
    m = Mix()
    for k in range(10):
        m.add(hit('clap', .75 + .2 * (k % 2), k), .15 + .3 * k, .75).add(hit('snap', .8, k), .15 + .3 * k, 1)
    return timed(outdoors(m.x, .2, 4))


@snd('em_salute', 1, -18.5, 'emotes', keep=True)
def _(i):  # the heel comes down, a short roll, two notes of a bugle
    m = Mix().add(hit('rim', .9), .29, .9).add(click(1500, 1.4, 8, 5, .6), .29, .8)
    for k in range(5):
        m.add(hit('snare', .28 + .1 * k, k), .06 + .046 * k, .6)
    m.add(hit('snare', 1, 8), .3, .9)
    m.add(note('tpt', 'A4', .1, .8), .42, .8).add(note('tpt', 'A4', .1, .8), .57, .75).add(note('tpt_sus', 'D5', .62, .8, None, .12), .72, .8).add(note('horn_sus', 'F#4', .62, .7, None, .12), .72, .5)
    return timed(outdoors(m.x, .24, 5))


@snd('em_hm', 1, -20, 'emotes', keep=True)
def _(i):  # who knows? a low hum that ends in a question, then the head goes to the other side
    m = Mix().add(note('bsn_sus', 'E3', .2, .7, [(0, -1), (.08, 0), (.6, 0)]), .16, 1).add(note('bsn_sus', 'G3', .34, .8, [(0, -3), (.1, 0), (.2, 0), (.36, 4.5), (.8, 4.5)]), .42, 1)
    m.add(note('cl', 'E4', .1, .55), .16, .3).add(pling('vln_pizz', ('B4', 'F5'), .7, .17, None, 1, .5), 1.02, .8).add(hit('wood', .5), 1.02, .3)
    return timed(outdoors(m.x, .16, 6))


@snd('em_sob', 1, -21, 'emotes', keep=True)
def _(i):  # boo-hoo: two notes that sink, one every half second, each round a little lower
    m, v = Mix(), Theremin(.02, .35, .045)
    top = (('D5', 'C#5'), ('C5', 'B4'), ('Bb4', 'A4'), ('A4', 'F4'), ('C5', 'B4'), ('Bb4', 'A4'), ('G#4', 'G4'), ('F4', 'D4'))
    for k, (a, b) in enumerate(top):
        t, last = .5 * k + .03, k % 4 == 3
        m.add(v.note(midi(a), .85, .15, .05, t), t, .8)
        m.add(v.note(midi(b), .6, .3 if last else .16, .12, t + .16), t + .16, .8)
        m.add(mono(note('vla_trem', midi(b) - 12, .3, .5)), t + .05, .5)
        if not last:  # a sniff
            m.add(hp(sweep(white(.09, 80 + k), glide([(0, 1800), (.09, 4200)], .09), 1.4, 'bp'), 900) * curve([(0, 0), (.07, 1), (.09, 0)], .09), t + .38, .16)
    return timed(outdoors(lp(m.x, 7000), .25, 7))


@snd('em_flex', 1, -17.5, 'emotes', keep=True)
def _(i):  # arms up: ta-daa. Then low in front, everything tight: TA-DAAA, and a rope creaks
    m = Mix()
    for t, d, chord, v in ((.16, .09, ('D3', 'A3', 'D4'), .8), (.3, .62, ('D3', 'A3', 'F#4', 'A4'), .9), (1.18, .09, ('E3', 'B3', 'E4'), .85), (1.32, .8, ('D3', 'A3', 'F#4', 'D5'), 1.0)):
        for j, n in enumerate(chord):
            m.add(note('tbn' if d < .2 else 'tbn_sus' if j < 2 else 'tpt_sus', n, d, v, None, .1), t + .005 * j, .5)
    m.add(hit('taiko', .7), .3, .9).add(hit('taiko', 1, 1), 1.32, 1.2).add(hit('splash', .7), 1.32, .4)
    for k in range(4):  # the muscles jump
        m.add(hit('guiro', .4, k)[:secs(.09)] * decay(.09, .08), 1.62 + .15 * k, .3)
    return timed(outdoors(m.x, .2, 8))


@snd('em_bow', 1, -20, 'emotes', keep=True)
def _(i):  # down with the hat: a harpsichord runs down the stairs, waits, and walks up again
    m = Mix().add(pling('harpsi', ('D6', 'B5', 'A5', 'F#5', 'D5', 'B4', 'A4', 'F#4'), .7, .075, .1, 1, .3), .1, .8)
    m.add(pling('harpsi', ('D4',), .8, .1, .5, 1, .7), .72, .8).add(pling('harpsi', ('F#4',), .7, .1, .5, 1, .7), .74, .6).add(pling('harpsi', ('A4',), .7, .1, .5, 1, .7), .76, .6)
    m.add(pling('harpsi', ('A4', 'C#5', 'E5', 'A5', 'D6'), .75, .11, .14, 1, .6), 1.5, .8).add(pling('glock', ('D6',), .5, .1, None, 1, .8), 1.95, .35)
    return timed(outdoors(m.x, .18, 9), 150)


@snd('deal', 1, -18, 'emotes')
def _(i):  # agreed: hands clap together, things change bags, two bright notes on top
    m = Mix().add(hit('clap', .9, 2), 0, .8).add(hit('conga', .8), 0, .5)
    for k, (f, t) in enumerate(((3100, .1), (4100, .17), (3600, .25), (4700, .3))):
        m.add(metal(f, .09, 60 + k, .9, .3), t, .34)
    m.add(pling('marimba', ('D5', 'F#5', 'A5'), .8, .075, None, 1, .4), .08, .7).add(pling('glock', ('A5', 'D6'), .7, .12, None, 1, .9), .3, .6).add(pling('vibes_soft', ('D5', 'F#5'), .6, .01, None, 1, .9), .42, .4)
    return outdoors(m.x, .15, 10)
