"""
What people dance to: short loops, one for each kind of dance (the numbers of beats a minute stand in shared/gameConfig/emotes.js,
TUNES). A dance takes 4 beats (or 8; the waltzes 6), so a loop always holds a whole number of rounds and starts on the first beat.
All of them are mono: they come from somebody who stands somewhere.
  python dances.py <out dir> [name ...]
"""
import sys

import numpy as np

from dsp import SR, bp, curve, drive, dust, eq, fade, fit, hp, phase, saw, secs, square, sweep, tt, white
from sampler import hz, midi
from score import KIT, Bass, Clav, Combo, Guitar, Pad, Pluck, Song, Synth, Theremin, Twang, arp, bass_note, bassline, comping, seq, shift

DANCES = {}
S16 = 0.25


def dance(name, bright=0.0, allow=()):
    def reg(f):
        DANCES[name] = dict(f=f, bright=bright, allow=allow)
        return f
    return reg


class Blip(Synth):
    """A small electronic voice: a square and a saw behind a filter that snaps shut."""

    def __init__(self, cut=1200, env=4200, t=0.11, q=2.2, pw=0.3, oct_=0.25, hold=0.55):
        self.p = (cut, env, t, q, pw, oct_, hold)

    def note(self, m, vel=0.8, d=0.2, rel=0.05):
        cut, env, k, q, pw, o, hold = self.p
        L = d + rel
        f = hz(m)
        x = square(f, L, pw) * .55 + saw(f * 1.004, L) * .45 + square(f * 2, L, .5) * o
        x = sweep(x, cut + env * vel * np.exp(-tt(L) / k), q)
        return fade(x * (hold + (1 - hold) * np.exp(-tt(L) / (k * 1.6))), .002, rel) * (.3 + .7 * vel) * .3


class Solo(Synth):
    """A guitar that sings: two strings (a fourth apart) in one hot amplifier, a pick that scratches, long notes that shake."""

    def __init__(self, grit=9.0, t60=2.4):
        self.s, self.g = Pluck(t60, .8, .1), grit

    def note(self, m, vel=0.8, d=0.3, rel=0.05):
        L = d + rel
        t = tt(L)
        p = np.cumsum(2 ** ((-.2 * np.exp(-t / .02) + .16 * np.sin(phase(np.full(len(t), 5.4))) * np.clip((t - .28) / .25, 0, 1)) / 12))
        out = 0
        for k in (0, .03):  # played twice, never quite the same
            x = self.s.raw(m + k, vel, L + .4) + self.s.raw(m - 5 + k, vel, L + .4) * .7
            x = fit(np.interp(p[p < len(x) - 2], np.arange(len(x)), x), L)
            n = secs(.012)
            x[:n] += bp(white(.012, int(m) * 7 + int(k * 100)), 2300, .8) * np.linspace(1, 0, n) * .5
            y = drive(hp(x, 90) * 1.8, self.g, .1)
            out = out + eq(y, ('hp', 100, .8), ('peak', 480, .8, -4), ('peak', 2300, 1.0, 6), (2, 'lp', 4600, .8), ('peak', 140, 1.1, 3))
        return fade(out, .0005, rel) * (.5 + .5 * vel) * .2


def pattern(chords, steps, lo, step=0.5, vel=0.85, at=0, meter=4, acc=()):
    """A bass figure from semitones above the root of each bar's chord (None rests); several figures take turns."""
    out = []
    figs = steps if isinstance(steps[0], (list, tuple)) else [steps]
    for bar, c in enumerate(chords.split()):
        r = bass_note(c, lo)
        for i, s in enumerate(figs[bar % len(figs)]):
            if s is not None:
                out.append(((bar + at) * meter + i * step, step, [r + s], min(1, vel * (1.15 if i in acc else 1))))
    return out


# ---- funk: "Loose Boards" ---------------------------------------------------------------------------------------------
@dance('funk', 2, ('F#-G',))
def funk():
    s = Song(110, 8, swing=.5, seed=41)
    ch = 'D7 D7 G7 G7 D7 Bb7 A7 D7 '
    d1, g1 = 'D2! . D2 . . . F2 F#2 . . A2 . B2 . C3 .', 'G2! . G2 . . . F2 G2 . . D2 . E2 . F2 .'
    bass = seq(f'''{d1} | D2! . D2 . . . F2 F#2 . . A2 . C3 . A2 . | {g1} | G2! . G2 . . . D3 F3 . . D3 . B2 . G2 . | {d1} |
                   Bb1! . Bb1 . . . D2 F2 . . G2 . Ab2 . F2 . | A1! . A1 . . . C#2 E2 . . G2 . E2 . C#2 . | D2! . D2 . . . F2 F#2 . . A2 . C3 . C#3 .''', S16, .85)
    hook = '''. . . . F#4! . A4 . C5! . . A4 . . B4 . | . . A4! . . . F#4 . . . . . . . . . | . . . . B4! . D5 . F5! . . D5 . . E5 . | . . D5! . . . B4 . . . . . . . . . |
              C5! . . A4 . . F#4 . A4! . . . . . . . | D5! . . Bb4 . . F4 . Ab4! . . . . . . . | C#5! . . A4 . . E4 . G4! . . . A4 . C#5 . | D5! . . . . . . . F#4+C5! . . F#4+D5! . . . .'''
    s.part('bass', -17, 0, .02, [('low', 80, .7, 2), ('peak', 1100, .8, 3)], duck=.3)
    s.part('clav', -22.5, 0, .06, [('hp', 230, .7)], rm='small')
    s.part('horns', -18.5, 0, .14, [('hp', 180, .7)], rm='small')
    s.part('organ', -25.5, 0, .14, [('hp', 250, .7)], rm='small')
    s.part('kick', -18.5, 0, .02, rm='small').part('snare', -20, 0, .12, rm='small').part('hats', -27, 0, .04, rm='small').part('perc', -26.5, 0, .1, rm='small')
    s.play('bass', Bass(560, 2500, 2.2, .8, sq=.3), bass, .75)
    s.play('clav', Clav(), comping(ch, 'x . o x . x . . o x . x . o x .', 'F3', 'E4', 3, S16, .75), .6, maxlen=.13)
    s.play('horns', ['tpt', 'tbn'], seq(hook, S16), .6, maxlen=.24).play('horns', 'cl', seq(hook, S16), .6, maxlen=.24, up=12, gain=.4)
    s.play('organ', Combo((.5, .3, .1), 3600), comping(ch, 'x - - - - - - - - - - - . . x .', 'F3', 'E4', 3, S16, .55), .95)
    s.drum('kick', 'kick', 'X...|..x.|..xx|....', bars=range(0, 7)).drum('kick', 'kick', 'X...|..x.|x..x|....', bars=[7])
    s.drum('snare', 'snare', '....|X..o|.o..|X...', bars=range(0, 7)).drum('snare', 'snare', '....|X..o|.oxo|X.XX', bars=[7]).drum('snare', 'clap', '....|x...|....|x...', vel=.7)
    s.drum('hats', 'hat', 'x.xo|x.x.|x.xo|x...', vel=.8).drum('hats', 'ohat', '....|....|....|..x.', vel=.7)
    s.drum('perc', 'cowbell', 'x...|x...|x...|x...', vel=.55).drum('perc', 'tamb', '..x.|..x.|..x.|..x.', bars=range(4, 8), vel=.6).drum('perc', 'conga', '...x|..x.|...x|x.x.', vel=.5)
    return s


# ---- lofi: "Nobody at the Door" -------------------------------------------------------------------------------------
@dance('lofi', 0, ('C#-D', 'F#-G'))
def lofi():
    s = Song(84, 8, swing=.6, seed=43)
    ch = 'Gmaj7 F#m7 Bm7 E7 Gmaj7 A7 Dmaj7 D7 '
    tune = '''. . B4 D5 F#5 - D5 - | E5 - C#5 - A4 - - - | . . D5 F#5 A5 - F#5 - | G#5 - E5 - D5 - B4 - | . . B4 D5 F#5 - G5 F#5 | E5 - C#5 - G5 - E5 - | F#5 - - - E5 D5 A4 - | C5 - - - A4 - . . |'''
    s.part('keys', -20, 0, .22, [('hp', 170, .7), ('lp', 3600, .7)], rm='small')
    s.part('tune', -19.5, 0, .28, [('hp', 250, .7), ('lp', 6500, .7)])
    s.part('gtr', -24.5, 0, .2, [('hp', 200, .7)], rm='small')
    s.part('bass', -18.5, 0, .05, [('low', 90, .7, 2), ('lp', 2600, .7)], duck=.3)
    s.part('kick', -20, 0, .05, [('lp', 2600, .7)], rm='small').part('snare', -23, 0, .16, [('lp', 6000, .7)], rm='small').part('hats', -30, 0, .08, [('lp', 9000, .7)], rm='small').part('dust', -41, 0, 0)
    s.play('keys', 'vibes_soft', comping(ch, 'x - - . . x - .', 'F#3', 'E5', 4, vel=.6), 1.0, maxlen=1.9)
    s.play('tune', ['kalimba', 'fl_sus'], seq(tune, vel=.65), .95, rel=.12)
    s.play('gtr', Pluck(1.2, .35, .3), arp(ch, [None, 1, 2, 3, None, 3, 2, 1], 'D3', 'A4', vel=.5), .95)
    s.play('bass', 'cb_pizz', bassline(ch, 'R! . . R? . 5 . L', 'E1', vel=.8), 1.3)
    s.drum('kick', 'kick', 'X...|...o|..x.|....', vel=.9).drum('snare', 'snare2', '....|x...|....|x..,', vel=.8).drum('snare', 'snap', '....|x...|....|x...', vel=.7)
    s.drum('hats', 'hat', 'x.o.|x.o.|x.o.|x.oo', vel=.6)
    n = s.length
    s.fx('dust', bp(dust(n, 9, 5) * 6, 3200, .8) + bp(white(n, 6), 5200, .5) * .012, 0)  # an old record
    return s


# ---- roll: "Shake the Fence" ------------------------------------------------------------------------------------------
@dance('roll', 2, ('F#-G', 'C#-D'))
def roll():
    s = Song(150, 16, swing=.57, seed=47)
    ch = 'D D D D7 G G D D A7 G D D G A7 D A7 '
    tune = '''A4! . A4 F#4 . D4 F#4 . | A4! . B4 A4 . F#4 . . | A4! . A4 F#4 . D4 F#4 . | C5! . B4 A4 . F#4 . . | B4! . B4 G4 . D4 G4 . | B4! . D5 B4 . G4 . . | A4! . A4 F#4 . D4 F#4 . | A4! . . . . . . . |
              C#5! . C#5 A4 . E4 A4 . | B4! . B4 G4 . D4 G4 . | A4! . F#4 A4 . B4 C5 . | D5! . . . . . . . | G4 . B4 . D5! - B4 . | A4 . C#5 . E5! - C#5 . | F#5! . D5 . A4! . F#4 . | E4! . A4 . C#5 . E5 . |'''
    s.part('lead', -18.5, 0, .16, [('hp', 180, .7)], rm='small')
    s.part('gtr', -21.5, 0, .18, [('hp', 150, .7)], rm='small')
    s.part('fill', -22, 0, .2, [('hp', 180, .7)], rm='small')
    s.part('organ', -25.5, 0, .12, [('hp', 260, .7)], rm='small')
    s.part('bass', -17.5, 0, .05, [('low', 90, .7, 2)], duck=.25)
    s.part('kick', -19.5, 0, .03, rm='small').part('snare', -19.5, 0, .14, rm='small').part('hats', -27, 0, .06, rm='small').part('claps', -24, 0, .16, rm='small').part('toms', -23, 0, .16, rm='small')
    s.play('lead', ['tpt', 'cl', 'tbn'], seq(tune), .62, maxlen=.26)
    s.play('gtr', Twang(.15, 5.6, 2.2, 1.4, .3), comping(ch, '. x . x . x . x', 'D3', 'C4', 3, vel=.62), .5, strum=.006)
    s.play('fill', Twang(.2, 5.6, 2.4, 2.2, 1), seq('. . . . A4 C5 D5 F5', at=28) + seq('. . D5 F5 F#5 D5 A4 .', at=44) + seq('E5 . C#5 . A4 G4 E4 .', at=60), .8)
    s.play('organ', Combo(), comping(ch, 'x - - . x . x .', 'F#3', 'E4', 3, vel=.5), .8)
    s.play('bass', ['cb_pizz', Bass(620, 1300, 1.8, .7)], pattern(ch, ([0, 0, 4, 4, 7, 7, 9, 9], [10, 10, 9, 9, 7, 7, 4, 4]), 'A1', vel=.82, acc=(0, 4)), .85)
    s.drum('kick', 'kick', 'X...|..o.|x.x.|....').drum('snare', 'snare', '....|X...|....|X.o.', bars=[b for b in range(16) if b not in (7, 15)]).drum('snare', 'snare', '....|X...|x.x.|XxXx', bars=[7, 15])
    s.drum('hats', 'hat', 'x.o.|x.o.|x.o.|x.o.', vel=.8).drum('hats', 'ohat', '..x.|..x.|..x.|..x.', bars=range(8, 16), vel=.55)
    s.drum('claps', 'clap', '....|x...|....|x.x.', vel=.85).drum('toms', 'tom1', '....|....|x.x.|x...', bars=[7, 15]).drum('toms', 'tom2', '....|....|....|..x.', bars=[7, 15]).drum('claps', 'splash', 'x...', bars=[0, 8], vel=.6)
    return s


# ---- drums: "Hold the Line" ---------------------------------------------------------------------------------------------
@dance('drums', 3)
def drums():
    s = Song(96, 8, seed=53)
    s.part('low', -16.5, 0, .22, rm='big').part('skin', -20, 0, .16).part('wood', -24.5, 0, .2, rm='small').part('metal', -27, 0, .3, rm='big')
    s.part('string', -20, 0, .26, [('hp', 180, .7)]).part('blow', -22, 0, .32, [('hp', 220, .7)]).part('brass', -20.5, 0, .25, [('hp', 60, .7)])
    s.drum('low', 'taiko', 'X...|x...|X..x|x...', bars=range(0, 4)).drum('low', 'taiko', 'X..x|x...|X..x|x.x.', bars=range(4, 7)).drum('low', 'taiko', 'X..x|x.x.|X.x.|xxxx', bars=[7]).drum('low', 'bdrum', 'X...|....|X...|....', vel=.8)
    s.drum('skin', 'frame', '..x.|..xo|..x.|..xo', vel=.75).drum('skin', 'tom2', '....|x..x|....|x..x', bars=range(4, 8), vel=.7).drum('skin', 'bongo_l', 'x.oo|x.oo|x.oo|x.oo', bars=range(2, 8), vel=.5)
    s.drum('wood', 'wood', 'x...|x...|x...|x.x.', vel=.8).drum('wood', 'claves', '..x.|....|..x.|....', bars=range(4, 8), vel=.6).drum('wood', 'whip', '....|....|....|x...', bars=[3, 7], vel=.6)
    s.drum('metal', 'gong', 'x...', bars=[0, 4], vel=.6).drum('metal', 'brake', '....|x...|....|x...', bars=range(4, 8), vel=.5)
    a = 'D4! . . F4 G4 . A4 . . . G4 . F4 . D4 . | . . . . C5! . A4 . G4 . . . A4 . . . |'
    b = 'D5! . . C5 A4 . G4 . . . A4 . C5 . A4 . | G4! . . F4 D4 . C4 . D4! . . . . . . . |'
    s.play('string', 'tranh', seq(a + b + a + b, S16, .75), .9, maxlen=.8).play('string', Pluck(1.0, .5, .2), seq(a + b + a + b, S16, .7), .9, up=-12, gain=.8)
    s.play('blow', 'ocarina_sus', seq('. . . . . . . . | A4 - - - G4 - F4 - | G4 - - - - - - - | . . . . . . . . | D5 - - - C5 - A4 - | G4 - A4 - F4 - - - | D4 - - - - - - - | . . . . . . . .', vel=.6), .96, rel=.15)
    s.play('brass', ['tbn', 'tuba'], seq('D2+D3! . . . . . . . | . . . . . . . . | D2+D3! . . . . . . . | . . . . C2+C3! . . . ' * 2, vel=.8), .7, maxlen=.4, check=False)
    return s


# ---- electro: "Night Shift Robots" --------------------------------------------------------------------------------------
@dance('electro', 1)
def electro():
    s = Song(126, 16, seed=59)
    ch = 'Dm Dm Bb Bb F F C C Dm Dm Bb Bb Gm Gm A7 A7 '
    lead = '''D5! . . F5 . . E5 . . . G#5 . A5! . . . | . . . . A5 . G5 . F5 . . E5 . . D5 . | D5! . . F5 . . D5 . . . Bb4 . F5! . . . | . . . . G5 . F5 . D5 . . C5 . . Bb4 . |
              C5! . . F5 . . C5 . . . A4 . A5! . . . | . . . . C6 . A5 . G5 . . F5 . . E5 . | E5! . . G5 . . E5 . . . C5 . G5! . . . | . . . . E5 . F5 . G5 . . E5 . . C5 . |
              D5! . . F5 . . E5 . . . G#5 . A5! . . . | . . . . A5 . G5 . F5 . . E5 . . D5 . | D5! . . F5 . . D5 . . . Bb4 . F5! . . . | . . . . G5 . F5 . D5 . . C5 . . Bb4 . |
              D5! . . G5 . . D5 . . . Bb4 . Bb5! . . . | . . . . A5 . G5 . F5 . . G5 . . D5 . | C#5! . . E5 . . G5 . . . A5 . C#6! . . . | . . . . A5 . G5 . E5 . . C#5 . . A4 . |'''
    s.part('lead', -18.5, 0, .2, [('hp', 250, .7)], rm='small')
    s.part('arp', -23.5, 0, .22, [('hp', 300, .7)], duck=.4)
    s.part('pad', -24.5, 0, .25, [('hp', 200, .7)], duck=.6)
    s.part('bass', -17, 0, .0, [('low', 80, .7, 2)], duck=.65)
    s.part('kick', -16.5, 0, .0, rm='small').part('clap', -20.5, 0, .16, rm='small').part('hats', -26, 0, .04, rm='small').part('zap', -28, 0, .25)
    s.play('lead', Blip(), seq(lead, S16, .75), .85)
    s.play('arp', Blip(700, 2600, .07, 1.6, .5, .1, .2), arp(ch, [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 4, 3, 1], 'D4', 'D6', S16, .55, accents=[1.2, .8, .9, .8]), .6)
    s.play('pad', Pad(1500, .06, .15), comping(ch, 'x - - - - - - -', 'D3', 'C5', 4, vel=.6), .96)
    s.play('bass', Bass(420, 1500, 2.4, .9), bassline(ch, '. R . R! . R . 8', 'A1', vel=.85), .8)
    s.drum('kick', 'kick2', 'X...|X...|X...|X...').drum('clap', 'clap', '....|X...|....|X...').drum('clap', 'snare2', '....|x...|....|x...', vel=.6).drum('clap', 'snare2', '....|....|..x.|x.xx', bars=[7, 15], vel=.6)
    s.drum('hats', 'ohat', '..x.|..x.|..x.|..x.', vel=.8).drum('hats', 'hat', 'xoxo|xoxo|xoxo|xoxo', vel=.55).drum('hats', 'tick', '....|...x|.x..|....', bars=range(8, 16))
    for bar in (7, 15):  # a sweep into the next half
        s.fx('zap', sweep(white(4 * s.spb, bar), curve([(0, 300), (4 * s.spb, 6000)]), 2.5, 'bp') * curve([(0, 0), (4 * s.spb * .95, 1), (4 * s.spb, 0)]), bar * 4)
    return s


# ---- spooky: "Left Foot, Other Left Foot" -----------------------------------------------------------------------------------
@dance('spooky', 3, ('C#-D', 'D-Eb', 'G#-A'))
def spooky():
    s = Song(104, 8, swing=.62, seed=61)
    ch = 'Dm Dm Eb Dm Dm Gm A7 Dm '
    tune = '''A4! - G#4 A4 F4 - D4 - | . F4 E4 F4 D4 . A3 . | Bb4! - A4 Bb4 G4 - Eb4 - | A4! . F4 . D4 . . . | A4! - G#4 A4 D5 - A4 - | Bb4! - A4 G4 D4 - G4 - | C#5! . E5 . G5 . E5 . | D5! . . . D4 . . . |'''
    walk = '''D2! . C#2 . C2 . B1 . | D2! . F2 . E2 . C#2 . | Eb2! . D2 . Db2 . C2 . | D2! . A1 . D2 . C#2 . | D2! . C#2 . C2 . B1 . | G2! . F2 . D2 . Bb1 . | A1! . C#2 . E2 . G2 . | D2! . A1 . D2 . A1 . |'''
    s.part('reeds', -18, 0, .16, [('peak', 900, .9, 2), ('hp', 110, .7)])
    s.part('bones', -20.5, 0, .16, [('hp', 300, .7)], rm='small')
    s.part('ghost', -22, 0, .4, [('hp', 250, .7)], rm='big')
    s.part('pizz', -23.5, 0, .18, [('hp', 170, .7)])
    s.part('bass', -17.5, 0, .06, [('low', 90, .7, 2)]).part('kick', -20.5, 0, .05, rm='small').part('snaps', -23, 0, .22, rm='small').part('rattle', -26.5, 0, .2, rm='small')
    s.play('reeds', ['bsn', 'cl'], seq(tune), .8, maxlen=.5).play('bones', 'xylo', seq(tune), .9, up=12)
    s.play('bones', 'xylo', seq('. . . . . A5 G#5 F5', at=4, vel=.6) + seq('. . . . . D6 A5 F5', at=12, vel=.65) + seq('. . D5 F5 G#5 B5 D6 .', at=28, vel=.7), .9)
    s.play('ghost', Theremin(.013, .24, .08), seq('A5 - - - F5 - - - | D5 - - - - - . . | Bb5 - - - G5 - - - | A5 - - - - - . . | D5 - - - F5 - A5 - | Bb5 - - - G5 - - - | E5 - - - G5 - - - | F5 - - - D5 - . .', vel=.55), .98)
    s.play('pizz', ['vln_pizz', 'vla_pizz'], comping(ch, '. . x . . . x .', 'F4', 'D5', 3, vel=.7), .5)
    s.play('bass', ['tuba', 'cb_pizz'], seq(walk), .7, maxlen=.4, check=False)
    s.drum('kick', 'kick', 'X...|..o.|x...|....').drum('snaps', 'snap', '....|x...|....|x...').drum('snaps', 'clap', '....|x...|....|x...', bars=range(4, 8), vel=.7)
    s.drum('rattle', 'claves', 'x.x.|..x.|x.x.|..xx', vel=.6).drum('rattle', 'wood', '..x.|x...|..x.|x...', bars=range(4, 8), vel=.6).drum('rattle', 'guiro', '....|....|....|x...', bars=[1, 5], vel=.7).drum('rattle', 'hat', 'x.o.|x.o.|x.o.|x.o.', vel=.35)
    s.fx('rattle', KIT['vibraslap'](.8, 0), 14.5, .7).fx('rattle', KIT['vibraslap'](.8, 1), 30.5, .7)
    return s


# ---- folk: "Three Goats and a Barn" ---------------------------------------------------------------------------------------
@dance('folk', 2, ('C#-D', 'E-F'))
def folk():
    s = Song(132, 16, seed=67)
    ch = 'Dm Dm Gm Dm A7 A7 Dm A7,Dm F F C C Gm Dm A7 Dm '
    tune = '''D5! E5 F5 D5 A4 D5 F5 A5 | G5! F5 E5 F5 D5 - A4 - | Bb4! C5 D5 Bb4 G4 Bb4 D5 G5 | F5! E5 D5 E5 F5 - D5 - | E5! F5 G5 E5 C#5 E5 A4 C#5 | E5! G5 F5 E5 C#5 - A4 - | D5! E5 F5 G5 A5 F5 D5 F5 | E5! D5 C#5 E5 D5 - . . |
              A5! - F5 A5 C6 - A5 - | G5 A5 G5 F5 C5 - F5 - | G5! - E5 G5 C6 - G5 - | F5 G5 F5 E5 C5 - E5 - | D5! - Bb4 D5 G5 - D5 - | F5 G5 F5 E5 D5 - A4 - | C#5! E5 A5 G5 F5 E5 D5 C#5 | D5! - A4 - D5! - . . |'''
    low = '''F4 - - - A4 - - - | D4 - - - F4 - - - | D4 - - - Bb4 - - - | A4 - - - A4 - F4 - | C#4 - - - E4 - - - | G4 - - - E4 - - - | F4 - - - A4 - - - | G4 - E4 - F4 - . . |'''
    s.part('fiddle', -18, 0, .16, [('hp', 200, .7), ('peak', 2400, 1, 2)], rm='small')
    s.part('banjo', -21, 0, .1, [('hp', 200, .7)], rm='small')
    s.part('box', -22.5, 0, .12, [('hp', 220, .7)], rm='small')
    s.part('pipe', -21.5, 0, .22, [('hp', 300, .7)])
    s.part('bass', -18, 0, .06, [('low', 90, .7, 2)]).part('kick', -20, 0, .05, rm='small').part('claps', -22, 0, .18, rm='small').part('tamb', -27, 0, .08, rm='small')
    s.play('fiddle', ['vln_spic', 'vln_sus'], seq(tune), .8, rel=.04)
    s.play('fiddle', 'vla_sus', seq(low, vel=.5), .95, rel=.08, gain=.6)
    s.play('banjo', 'strum', arp(ch, [0, 2, 1, 3, 2, 3, 1, 2] * 2, 'D4', 'F5', S16, .6, accents=[1.3, .7, .9, .7]), .8, maxlen=.35)
    s.play('box', Combo((.45, .4, .2), 4200, .009), comping(ch, '. . x . . . x .', 'F4', 'E5', 3, vel=.75), .7).play('box', Combo((.45, .4, .2), 4200, .009), comping(ch, 'x - - - - - - -', 'D3', 'C4', 2, vel=.4), .95)
    s.play('pipe', ['picc', 'fl'], shift(seq(tune), vel=.8)[56:], .8, maxlen=.35)
    s.play('bass', ['tuba', 'cb_pizz'], bassline(ch, 'R! . . . 5 . . .', 'A1', vel=.85), .7, maxlen=.4)
    s.drum('kick', 'frame', 'X...|....|x...|..o.').drum('kick', 'kick', 'x...|....|x...|....', vel=.8)
    s.drum('claps', 'clap', '....|x...|....|x...', bars=range(8, 16)).drum('claps', 'wood', '....|x...|....|x...', bars=range(0, 8), vel=.8).drum('claps', 'snap', '....|....|....|..x.', bars=[7], vel=.8)
    s.drum('tamb', 'tamb', 'x.oo|x.oo|x.oo|x.oo', vel=.7)
    return s


# ---- disco: "Mirror Ball over the Barricade" ---------------------------------------------------------------------------------
@dance('disco', 2, ('E-F', 'A-Bb'))
def disco():
    s = Song(118, 16, seed=71)
    ch = 'Gm7 C7 Am7 Dm7 Gm7 C7 Fmaj7 Fmaj7 Gm7 C7 Am7 Dm7 Bbmaj7 C7 Dm7 A7 '
    tune = '''D5! - - Bb4 D5 - F5 - | E5! - - C5 E5 - G5 - | E5! - C5 - A4 - C5 - | D5! - - - A4 - . . | D5! - - Bb4 D5 - G5 - | Bb5! - - G5 E5 - C5 - | A5! - - - G5 - F5 - | C5 - - - - - . . |
              F5! - - D5 F5 - G5 - | E5! - - C5 G5 - Bb5 - | C6! - A5 - E5 - G5 - | F5! - - - D5 - . . | D5! - F5 - A5 - F5 - | E5! - G5 - Bb5 - G5 - | A5! - F5 - D5 - F5 - | E5! - C#5 - A4 - . . |'''
    s.part('strings', -18.5, 0, .28, [('hp', 230, .7)])
    s.part('horns', -21, 0, .16, [('hp', 180, .7)], rm='small')
    s.part('wah', -23, 0, .08, [('hp', 250, .7)], rm='small')
    s.part('keys', -25, 0, .16, [('hp', 220, .7)])
    s.part('bass', -17, 0, .02, [('low', 85, .7, 2), ('peak', 1000, .8, 2)], duck=.4)
    s.part('kick', -17.5, 0, .02, rm='small').part('snare', -20.5, 0, .14, rm='small').part('hats', -24.5, 0, .05, rm='small').part('perc', -27, 0, .1, rm='small')
    s.play('strings', ['vln_sus', 'vla_sus'], seq(tune), .96, rel=.12)
    s.play('strings', ['vln_spic'], seq('. . . . . . . . A4 C5 D5 E5 F5 G5 A5 C6', S16, .7, 12) + seq('. . . . . . . . C5 D5 E5 F5 G5 A5 Bb5 C6', S16, .7, 28) + seq('. . . . . . . . C#5 E5 G5 A5 C#6 A5 G5 E5', S16, .7, 60), .8, gain=.8)
    s.play('horns', ['tpt', 'tbn'], comping(ch, '. . . x . . X .', 'F4', 'E5', 3, vel=.8), .55, maxlen=.18)
    s.play('wah', Clav(4000, 650, 3.4, 2.4, .1), comping(ch, 'x . x x . x x . x . x x . x o .', 'D4', 'C5', 3, S16, .7), .6, maxlen=.14)
    s.play('keys', 'vibes', comping(ch, 'x - - x - - - -', 'F3', 'E5', 4, vel=.5), 1.0, maxlen=1.4)
    s.play('bass', Bass(560, 2100, 2.0, .8, sq=.25), pattern(ch, [0, 12, 0, 12, 0, 12, 0, 12], 'F1', vel=.82, acc=(0, 4)), .62)
    s.drum('kick', 'kick', 'X...|X...|X...|X...').drum('snare', 'snare', '....|X...|....|X...', bars=[b for b in range(16) if b not in (7, 15)]).drum('snare', 'snare', '....|X...|..xx|XxXx', bars=[7, 15]).drum('snare', 'clap', '....|x...|....|x...')
    s.drum('hats', 'ohat', '..x.|..x.|..x.|..x.').drum('hats', 'hat', 'x.oo|x.oo|x.oo|x.oo', vel=.6).drum('perc', 'tamb', '..x.|..x.|..x.|..x.', vel=.7).drum('perc', 'conga', '...x|..x.|...x|..xo', vel=.6)
    s.fx('hats', KIT['splash'](.7, 0), 0, .5).fx('hats', KIT['splash'](.7, 1), 32, .5)
    return s


# ---- circus: "Elephant on a Bicycle" -------------------------------------------------------------------------------------------
@dance('circus', 2, ('B-C', 'E-F', 'G#-A', 'D#-E', 'C#-D', 'D-Eb', 'A-Bb', 'F-F#', 'C-Db'))
def circus():
    s = Song(138, 16, swing=.54, seed=73)
    ch = 'F F C7 F F F G7 C7 F F7 Bb Bbm F C7 F F,C7 '
    tune = '''C5! B4 C5 D5 C5 . A4 . | F5! E5 F5 G5 F5 . C5 . | E5! D#5 E5 F5 E5 . C5 . | A5! . F5 . C5 . . . | C5! B4 C5 D5 C5 . A4 . | F5! E5 F5 G5 A5 . F5 . | D5! G5 B5 A5 G5 . F5 . | E5! . G5 . C6 . . . |
              A5! G#5 A5 Bb5 A5 . F5 . | Eb5! D5 Eb5 F5 Eb5 . C5 . | D5! C#5 D5 F5 Bb5 . F5 . | Db5! C5 Db5 F5 Bb5 . F5 . | A5! F5 C5 F5 A5 C6 A5 F5 | G5! E5 C5 E5 G5 Bb5 G5 E5 | F5! . A5 . F5 . C5 . | F5! . . . C5 D5 E5 . |'''
    s.part('wind', -18.5, 0, .14, [('hp', 250, .7)], rm='small')
    s.part('bars', -21.5, 0, .14, [('hp', 300, .7)], rm='small')
    s.part('answer', -21.5, 0, .16, [('hp', 110, .7)])
    s.part('pah', -21.5, 0, .12, [('hp', 170, .7)], rm='small')
    s.part('organ', -26, 0, .16, [('hp', 260, .7)])
    s.part('oom', -17.5, 0, .1, [('hp', 45, .7), ('low', 90, .7, 1.5)]).part('snare', -23.5, 0, .12, rm='small').part('kick', -20, 0, .05, rm='small').part('toys', -24.5, 0, .2, rm='small').part('cym', -29, 0, .16)
    s.play('wind', ['picc', 'cl'], seq(tune), .7, maxlen=.24).play('bars', 'xylo', seq(tune), .9, up=12)
    s.play('answer', ['bsn', 'tbn'], seq('. . . . C3 D3 E3 F3', at=12) + seq('. . . . G3 F3 E3 D3', at=28) + seq('. . . . Bb3 Ab3 F3 Db3', at=44) + seq('. . . . . . C3! .', at=60), .7, maxlen=.24)
    s.play('pah', ['horn', 'tpt'], comping(ch, '. . x . . . x .', 'A3', 'A4', 3, vel=.7), .5, maxlen=.18)
    s.play('organ', Combo((.35, .4, .3), 5200, .01), comping(ch, '. . x . . . x .', 'A4', 'A5', 3, vel=.6), .6)
    s.play('oom', ['tuba', 'cb_pizz'], bassline(ch, 'R! . . . 5 . . .', 'A1', vel=.88), .6, maxlen=.32)
    s.drum('snare', 'snare', '....|x...|....|x.oo', vel=.7).drum('snare', 'snare', '....|x...|xoxo|xxxx', bars=[7, 15], vel=.7).drum('kick', 'bdrum', 'X...|....|x...|....', vel=.8).drum('cym', 'pedal', '....|x...|....|x...').drum('cym', 'crash', 'x...', bars=[0, 8], vel=.6)
    s.drum('toys', 'wood', 'x.x.|..x.|x.x.|..x.', vel=.55).fx('toys', KIT['flexatone'](.7, 2), 14, .6).fx('toys', KIT['whip'](.8, 0), 30, .8).fx('toys', KIT['vibraslap'](.8, 0), 46, .7).fx('toys', KIT['cowbell'](.9, 0), 31, .7).fx('toys', KIT['cowbell'](.9, 1), 62, .7)
    return s


# ---- rock: "Six Strings, One Fuse" ----------------------------------------------------------------------------------------------
@dance('rock', 0, ('E-F', 'C#-D', 'F#-G'))
def rock():
    s = Song(140, 16, seed=79)
    ch = 'D5 D5 D5 D5 G5 G5 D5 D5 A5 A5 G5 G5 D5 D5 A5 A5 '
    riff = {'D5': 'D2! D2 F2 D2 G2! - F2 - |', 'G5': 'G2! G2 Bb2 G2 C3! - Bb2 - |', 'A5': 'A2! A2 C3 A2 D3! - C3 - |'}
    # fast while the fingers run, then a long high one while the player leans back
    solo = '''D4 F4 G4 A4 C5! - - - | D5 C5 A4 G4 A4! - - - | D4 F4 G4 A4 D5! - - - | F5 D5 C5 A4 C5 D5 - - | G4 Bb4 C5 D5 G5! - - - | F5 D5 C5 Bb4 D5! - - - | D5 F5 D5 C5 A4! - - - | C5 A4 G4 F4 D4 - - - |
              A4 C5 D5 E5 A5! - - - | G5 E5 D5 C5 E5! - - - | D5 F5 G5 F5 D5! - - - | Bb4 C5 D5 F5 G5! - - - | A5 G5 F5 D5 A5! - - - | F5 D5 C5 A4 D5! - - - | A4 D5 E5 G5 A5! - - - | G5 E5 D5 C5 A4 C5 D5 E5 |'''
    s.part('solo', -17.5, 0, .2, [('hp', 200, .7)])
    s.part('gtr', -19, 0, .06, [('hp', 80, .7)], duck=.2, rm='small')
    s.part('bass', -18, 0, 0, [('low', 85, .7, 2)], duck=.4)
    s.part('kick', -18, 0, .03, rm='small').part('snare', -18.5, 0, .16, rm='small').part('hats', -25.5, 0, .05, rm='small').part('cym', -24.5, 0, .16).part('toms', -22, 0, .16, rm='small')
    r = [n for i, c in enumerate(ch.split()) for n in seq(riff[c], at=i * 4)]
    notes = seq(solo, vel=.8)
    s.play('solo', Solo(), [(b, d, [m - 12 * (b < 32) for m in ms], v) for b, d, ms, v in notes], .97, human=.003)  # the first half an octave lower
    s.play('gtr', Guitar(False, 9), r, .86, check=False).play('bass', Bass(560, 1400, 2.4, .8), r, .8, check=False)
    n = [b for b in range(16) if b not in (7, 15)]
    s.drum('kick', 'kick2', 'X...|..x.|x.x.|....', bars=n).drum('kick', 'kick2', 'X...|x...|X...|x...', bars=[7, 15]).drum('snare', 'bigsnare', '....|X...|....|X...', bars=n).drum('snare', 'bigsnare', '....|X...|x.xx|XxXX', bars=[7, 15], vel=.9)
    s.drum('hats', 'hat', 'x.x.|x.x.|x.x.|x.x.', bars=range(0, 8)).drum('hats', 'ohat', 'x...|x...|x...|x...', bars=range(8, 16), vel=.8).drum('cym', 'crash', 'X...', bars=[0, 4, 8, 12]).drum('toms', 'tom1', '....|....|x.x.|x...', bars=[7, 15]).drum('toms', 'tom2', '....|....|....|..xx', bars=[7, 15])
    return s


# ---- waltz: "The Last Two on the Ice" -----------------------------------------------------------------------------------------
@dance('waltz', 3, ('F#-G', 'C#-D'))
def waltz():
    s = Song(144, 16, meter=3, seed=83)
    w = dict(meter=3)
    ch = 'D Bm G A7 D F#m G A7 Bm F#m G D Em7 A7 D A7 '
    tune = '''F#5! - - - A5 - | F#5 - - - D5 - | B4 - D5 - G5 - | E5 - - - - - | F#5! - - - A5 - | C#6 - - - A5 - | B5 - G5 - D5 - | C#5 - E5 - - - |
              D5! - - - F#5 - | A5 - - - C#5 - | B4 - D5 - B5 - | A5 - - - F#5 - | G5 - F#5 - E5 - | C#5 - E5 - G5 - | D5! - - - - - | . . A4 B4 C#5 E5 |'''
    under = '''A4 - - - - - | B4 - - - - - | G4 - - - B4 - | C#5 - - - A4 - | A4 - - - - - | A4 - - - - - | D5 - B4 - - - | A4 - - - G4 - | F#4 - - - B4 - | C#5 - - - A4 - | G4 - - - D5 - | F#5 - D5 - - - | B4 - - - G4 - | G4 - - - E4 - | F#4 - - - A4 - | G4 - - - - - |'''
    s.part('song', -18, 0, .3, [('hp', 220, .7)])
    s.part('under', -23, 0, .3, [('hp', 180, .7)])
    s.part('bells', -23, 0, .34, [('hp', 350, .7)])
    s.part('harp', -23, 0, .28, [('hp', 150, .7)])
    s.part('pizz', -21, 0, .18, [('hp', 170, .7)])
    s.part('bass', -18.5, 0, .1, [('low', 90, .7, 2)]).part('drum', -24, 0, .16, rm='small').part('tamb', -30, 0, .14, [('hp', 2000, .7)], rm='small')
    s.play('song', ['vln_sus', 'fl_sus'], seq(tune, vel=.75), .97, rel=.16)
    s.play('under', ['vla_sus', 'cl_sus'], seq(under, vel=.5), .97, rel=.18)
    s.play('bells', ['glock', 'vibes_soft'], seq(tune, vel=.5), 1.0, up=12, maxlen=1.0)
    s.play('harp', 'harp', arp(ch, [0, 1, 2, 3, 4, 3], 'D3', 'A5', vel=.55, **w), 1.0, maxlen=1.4)
    s.play('pizz', ['vln_pizz', 'vla_pizz'], comping(ch, '. . x . x .', 'F#4', 'E5', 3, vel=.65, **w), .5)
    s.play('bass', ['cb_pizz', 'tuba'], bassline(ch, 'R! . . . . .', 'A1', vel=.75, **w), 1.6, maxlen=.9)
    s.drum('drum', 'frame', 'x.....', .5, vel=.8).drum('drum', 'snare2', '..o.o.', .5, vel=.45).drum('tamb', 'tamb', '..x.x.', .5, vel=.6)
    return s


# ---- latin: "Hot Asphalt" ---------------------------------------------------------------------------------------------------------
@dance('latin', 1, ('C-B', 'B-C', 'C#-D'))
def latin():
    s = Song(112, 8, seed=89)
    ch = 'Dm7 G7 Cmaj7 A7 Dm7 G7 C,A7 Dm7 '
    tune = '''A4! . . F4 . . A4 . D5! . . . C5 . A4 . | B4! . . G4 . . B4 . D5 . . . . . . . | E5! . . C5 . . G4 . B4! . . . A4 . G4 . | C#5! . . A4 . . E4 . G4 . . . . . . . |
              A4! . . F4 . . A4 . D5! . . . F5 . D5 . | G5! . . F5 . . D5 . B4 . . . . . . . | C5! . E5 . G5 . . E5 . . C#5 . E5 . G5 . | D5! . . . . . . . A4+C5+F5! . . A4+C5+F5! . . . . |'''
    s.part('brass', -18.5, 0, .16, [('hp', 180, .7)], rm='small')
    s.part('mont', -21, 0, .12, [('hp', 200, .7)], rm='small')
    s.part('gtr', -25, 0, .14, [('hp', 200, .7)], rm='small')
    s.part('flute', -24, 0, .22, [('hp', 300, .7)])
    s.part('bass', -17, 0, .05, [('low', 90, .7, 2)]).part('hands', -20.5, 0, .12, rm='small').part('shake', -21.5, 0, .06, rm='small').part('bell', -25, 0, .12, rm='small').part('kick', -21, 0, .05, rm='small')
    s.play('brass', ['tpt', 'tbn'], seq(tune, S16), .6, maxlen=.24)
    s.play('flute', 'fl', seq('. . . . . . . . . . A5 . B5 . D6 .', S16, .6, 4) + seq('. . . . . . . . . . E5 . G5 . A5 .', S16, .6, 12) + seq('. . . . . . . . D6 . B5 . G5 . F5 .', S16, .6, 20), .7, maxlen=.2)
    s.play('mont', ['marimba', 'vibes'], comping(ch, 'x . x x . x x . x . x x . x x .', 'F4', 'E5', 3, S16, .7), .7, maxlen=.24)
    s.play('gtr', Pluck(.7, .5, .2), comping(ch, '. . x . . . x . . . x . . . x .', 'D3', 'C4', 3, S16, .6), .6, strum=.006)
    s.play('bass', ['cb_pizz', Bass(500, 900, 1.6, .8)], bassline(ch, 'R! . . 5 . . 8 . . . . 5 . . R .', 'G1', S16, .85), 1.0)
    s.drum('shake', 'shaker', 'Xoxo|xoxo|Xoxo|xoxo').drum('shake', 'cabasa', 'x.xx|x.xx|x.xx|x.xx', vel=.6)
    s.drum('hands', 'conga', 'x..o|..x.|..x.|x...', vel=.8).drum('hands', 'tumba', '....|....|x..x|..x.', vel=.7).drum('hands', 'quinto', '..o.|x...|.o..|..xo', bars=range(4, 8), vel=.7).drum('hands', 'bongo_h', '....|....|....|x.xx', bars=[3, 7], vel=.8)
    s.drum('bell', 'claves', '....|x...|x...|....', bars=range(0, 8, 2)).drum('bell', 'claves', 'x..x|....|x...|....', bars=range(1, 8, 2)).drum('bell', 'cowbell', 'x...|x.x.|x...|x.x.', bars=range(4, 8), vel=.6).drum('bell', 'guiro', 'x...|....|x...|....', vel=.45)
    s.drum('kick', 'kick', 'X...|..x.|x...|..x.', vel=.8)
    return s


# ---- fanfare: "Still Standing" -----------------------------------------------------------------------------------------------------
@dance('fanfare', 3, ('G-G#', 'G#-A', 'C#-D', 'F#-G'))
def fanfare():
    s = Song(120, 8, seed=97)
    ch = 'D D G A Bm G A D '
    tune = '''D4! - F#4 E4 - G#4 A4! - | - - A4 . D5! - A4 - | B4! - D5 B4 - G4 B4 - | C#5! - - - E4 F#4 G#4 A4 | D5! - F#5 E5 - D5 C#5 - | B4! - D5 - G5! - D5 - | E5! - C#5 - A4 - E5 - | D5! - - - D4 F#4 A4 . |'''
    s.part('brass', -16.5, 0, .22, [('hp', 140, .7)])
    s.part('harm', -21, 0, .22, [('hp', 120, .7)])
    s.part('strings', -22.5, 0, .28, [('hp', 230, .7)])
    s.part('bells', -23.5, 0, .28, [('hp', 350, .7)])
    s.part('low', -19, 0, .14, [('hp', 45, .7)]).part('timp', -21.5, 0, .22, rm='big').part('snare', -21, 0, .14, rm='small').part('kick', -20, 0, .08).part('cym', -24.5, 0, .22)
    s.play('brass', ['tpt_sus', 'tpt', 'horn'], seq(tune, vel=.85), .8, rel=.05).play('harm', ['tbn', 'horn'], comping(ch, 'X . x x . x X .', 'F#3', 'E4', 3, vel=.8), .55, maxlen=.24)
    s.play('strings', ['vln_sus', 'vla_sus'], comping(ch, 'x - - - x - - -', 'D4', 'A5', 4, vel=.65), .95, rel=.12)
    s.play('strings', 'vln_spic', arp(ch, [0, 1, 2, 3, 2, 1, 2, 3] * 2, 'D5', 'D6', S16, .6), .7, gain=.6)
    s.play('bells', 'glock', seq(tune, vel=.65), 1.0, up=12, maxlen=.8)
    s.play('low', ['tuba', 'cb_sus'], bassline(ch, 'R! . R . 5 . R .', 'A1', vel=.85), .7, maxlen=.42)
    s.play('timp', 'timp', seq('D3! . . D3 A2 . D3 . | D3! . . . A2 . A2 A2 | D3! . . D3 D3 . A2 . | A2! . . . A2 A2 A2 A2 | D3! . . D3 A2 . D3 . | D3! . . . D3 . D3 . | A2! . . A2 A2 . A2 . | D3! . . . D3 . A2 A2', vel=.8), 1.0, maxlen=.8, check=False)
    s.drum('snare', 'snare', 'X.xx|x.x.|X.xx|x.xx', vel=.75).drum('snare', 'snare', 'X.xx|x.xx|xxxx|xxxx', bars=[3, 7], vel=.75).drum('kick', 'bdrum', 'X...|....|X...|....').drum('cym', 'crash', 'X...', bars=[0, 4]).drum('cym', 'splash', 'x...', bars=[2, 6], vel=.7).drum('cym', 'swell2', 'x...', bars=[3], vel=.7)
    return s


# ---- bells: "Sledge Downhill" --------------------------------------------------------------------------------------------------------
@dance('bells', 4, ('F#-G', 'C#-D'))
def bells():
    s = Song(126, 16, seed=101)
    ch = 'D D G D Bm G A7 D G A7 F#m Bm Em7 A7 D A7 '
    tune = '''F#5! . A5 . D5 . F#5 . | E5 . F#5 G5 A5 . . . | B5! . G5 . D5 . G5 . | F#5 . E5 F#5 A4 . . . | D5! . F#5 . B5 . F#5 . | G5 . A5 B5 D5 . . . | C#5! . E5 . G5 . E5 . | D5! . A4 . D5 . . . |
              G5! - B5 - A5 - G5 - | E5 - G5 - E5 - C#5 - | C#5! - F#5 - A5 - F#5 - | D5 - F#5 - B4 - - - | G5! . E5 . B4 . E5 . | A5! . G5 . E5 . C#5 . | D5! . F#5 A5 D6! . A5 . | . . A4 B4 C#5 D5 E5 . |'''
    warm = '''A4 - - - F#4 - - - | A4 - - - - - - - | B4 - - - G4 - - - | A4 - - - F#4 - - - | F#4 - - - B4 - - - | B4 - - - G4 - - - | A4 - - - G4 - - - | F#4 - - - - - - - |
              D4 - - - G4 - - - | C#4 - - - G4 - - - | F#4 - - - A4 - - - | F#4 - - - D4 - - - | E4 - - - G4 - - - | G4 - - - E4 - - - | F#4 - - - A4 - - - | G4 - - - - - - - |'''
    s.part('glock', -19, 0, .28, [('hp', 350, .7)])
    s.part('wind', -20, 0, .2, [('hp', 250, .7)])
    s.part('horn', -22, 0, .28, [('hp', 120, .7)])
    s.part('pizz', -21.5, 0, .18, [('hp', 170, .7)])
    s.part('harp', -25, 0, .28, [('hp', 180, .7)])
    s.part('bass', -18.5, 0, .08, [('low', 90, .7, 2)]).part('sleigh', -21.5, 0, .1, [('hp', 2200, .7)], rm='small').part('drum', -22, 0, .12, rm='small').part('cym', -29, 0, .2)
    s.play('glock', ['glock', 'xylo'], seq(tune, vel=.65), 1.0, up=12, maxlen=.7).play('wind', ['cl', 'fl'], seq(tune, vel=.75), .8, maxlen=.42)
    s.play('horn', 'horn_sus', seq(warm, vel=.6), .96, rel=.12)
    s.play('pizz', ['vln_pizz', 'vla_pizz'], comping(ch, '. . x . . . x .', 'F#4', 'E5', 3, vel=.7), .5)
    s.play('harp', 'harp', arp('G A7 F#m Bm Em7 A7 D A7', [0, 1, 2, 3, 4, 3, 2, 1], 'D4', 'D6', vel=.5, at=8), 1.0, maxlen=1.0)
    s.play('bass', ['cb_pizz', 'tuba'], bassline(ch, 'R! . . . 5 . . .', 'A1', vel=.8), .9, maxlen=.5)
    s.drum('sleigh', 'tamb', 'X.o.|x.o.|X.o.|x.o.').drum('sleigh', 'shaker', 'x.oo|x.oo|x.oo|x.oo', vel=.6)
    s.drum('drum', 'frame', 'x...|....|x...|....').drum('drum', 'snare2', '....|o...|....|o.,,', vel=.7).drum('drum', 'wood', '..x.|..x.|..x.|..x.', vel=.45).drum('cym', 'splash', 'x...', bars=[0, 8], vel=.5)
    s.fx('cym', KIT['marks'](.6, 0), 29, .5)
    return s


def render(name):
    """-> (the song, its sound: one channel, a seamless loop)"""
    d = DANCES[name]
    s = d['f']()
    return s, s.master(s.mix()['main'], -17, d['bright']).mean(1)


if __name__ == '__main__':
    import os

    import soundfile as sf
    os.makedirs(sys.argv[1], exist_ok=True)
    for n in sys.argv[2:] or DANCES:
        sf.write(os.path.join(sys.argv[1], n + '.wav'), render(n)[1], SR, subtype='FLOAT')
