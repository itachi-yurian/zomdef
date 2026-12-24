"""
The soundtrack. Everything grows out of one five-note motif: D F E G# A (a minor third up, a step down, a leap to the raised
fourth, home to the fifth): sly in the menu, gentle while you build, fast in battle, huge for the big bosses.
  python music.py <out dir> [name ...]
"""
import sys

import numpy as np

from dsp import *  # noqa: F403
from dsp import SR, Mix, curve, db, eq, fade, fit, glide, hp, loud, lp, phase, pink, rng, secs, sweep, white
from sampler import Instrument, hz, midi
from score import KIT, Bass, Choir, Clav, Combo, Guitar, Pad, Pluck, Song, Theremin, Twang, arp, bassline, comping, lint, seq, shift

TRACKS = {}


def track(name, **kw):
    def reg(f):
        TRACKS[name] = dict(f=f, **kw)
        return f
    return reg


# ---- menu: "Graveyard Shift" -------------------------------------------------------------------------------------------
@track('menu', lufs=-17, bright=2)
def menu():
    s = Song(108, 32, swing=0.64, seed=3)
    A = 'Dm A7/C# Dm7/C G7/B Bb7 A7 Dm A7 '
    A2 = 'Dm A7/C# Dm7/C G7/B Bb7 A7 Dm Dm '
    B = 'Bb F/A Gm Dm/F Eb Bb/D Em7b5 A7 '
    all_ = A + A2 + B + A2
    tune1 = '''D4! . F4 E4 . G#4 A4! - | . A4 G#4 A4 E4 . C#4 . | D4! . F4 E4 . G#4 A4! - | . B4 A4 B4 G4 . D4 . |
               Bb4! - A4 G#4 . F4 D4 - | A4! - G4 F4 . E4 C#4 - | D4! . F4 E4 . C#4 D4 . | . . . . . . . . |'''
    tune2 = '''D4! . F4 E4 . G#4 A4! - | . A4 G#4 A4 E4 . C#4 . | D4! . F4 E4 . G#4 A4! - | . B4 A4 B4 D5 . B4 . |
               Bb4! - A4 G#4 . F4 D4 - | A4! - G4 F4 . E4 C#4 - | D4! . F4 E4 . C#4 D4 . | . . . . . . . . |'''
    ghost = '''D5 - - - F5 - - - | C5 - - - A4 - C5 - | Bb4 - - - D5 - - - | A4 - - - - - F4 - |
               G4 - - - Bb4 - - - | F4 - - - D5 - - - | E5 - - - D5 - Bb4 - | A4 - - - C#5 - E5 - |'''
    s.part('bassoon', -18.5, -0.12, 0.14, [('peak', 900, 0.9, 2), ('hp', 110, 0.7)])
    s.part('clarinet', -18, 0.15, 0.16, [('hp', 180, 0.7)])
    s.part('xylo', -23.5, 0.3, 0.18, [('hp', 300, 0.7)])
    s.part('ghost', -21, 0.05, 0.4, [('hp', 200, 0.7)], rm='big')
    s.part('bass', -18.5, 0, 0.06, [('low', 90, 0.7, 2), ('lp', 3500, 0.7)])
    s.part('tuba', -23, -0.2, 0.15, [('hp', 45, 0.7)])
    s.part('pizz', -22, 0.1, 0.2, [('hp', 170, 0.7)], 1.15)
    s.part('harpsi', -26.5, -0.35, 0.2, [('hp', 260, 0.7), ('high', 6000, 0.7, -3)])
    s.part('strings', -26, 0, 0.35, [('hp', 200, 0.7), ('lp', 6000, 0.7)], 1.2)
    s.part('brass', -23, 0.12, 0.25, [('hp', 140, 0.7)])
    s.part('kick', -23, 0, 0.05, [('lp', 5000, 0.7)], rm='small')
    s.part('snare', -28, 0.05, 0.12, rm='small')
    s.part('hats', -33, 0.25, 0.08, rm='small')
    s.part('wood', -27, -0.3, 0.2, rm='small')
    s.part('snaps', -28, 0.1, 0.25, rm='small')
    s.part('fx', -28, 0, 0.3)
    s.part('timp', -25, 0.1, 0.3, rm='big')

    # the tune: a sneaky bassoon, then clarinet and xylophone, then everybody
    s.play('bassoon', 'bsn', seq(tune1), 0.8, maxlen=0.5)
    s.play('clarinet', 'cl', seq(tune2, at=32), 0.8, maxlen=0.45, up=12)
    s.play('xylo', 'xylo', seq(tune2, at=32), 0.9, up=24, gain=0.9)
    s.play('clarinet', 'cl', seq(tune2, at=96), 0.8, maxlen=0.45, up=12)
    s.play('xylo', 'xylo', seq(tune2, at=96), 0.9, up=24)
    s.play('bassoon', 'bsn', seq(tune2, at=96), 0.8, maxlen=0.45, vel=0.8)
    # answers in the gaps
    s.play('xylo', 'xylo', seq('. . A5 G#5 A5 . E5 C#5', at=28), 0.9)
    s.play('bassoon', 'bsn', seq('. . . . D3! . D2! .', at=60), 0.8, maxlen=0.4)
    s.play('xylo', 'xylo', seq('. . . . A5 Bb5 B5 C#6', at=124, vel=0.7), 0.9)
    s.play('bassoon', 'bsn', seq('''. . D3 . . . A2 . | . . C#3 . . . A2 . | . . C3 . . . A2 . | . . B2 . . . G2 . | . . Bb2 . . . F2 . | . . A2 . . . E2 . | . . D3 . . . A2 . | . . . . . . . .''', at=32, vel=0.6), 0.6, maxlen=0.3)
    # the middle: a ghost sings, harpsichord and strings underneath
    s.play('ghost', Theremin(0.012, 0.22, 0.06), seq(ghost, at=64), 0.98)
    s.play('harpsi', 'harpsi', arp(B, [0, 2, 3, 4, 5, 4, 3, 2], 'G3', 'G5', vel=0.6, at=16), 0.9)
    s.play('strings', ['vla_sus', 'vc_sus'], comping(B, 'x - - - - - - -', 'F3', 'D5', 4, vel=0.45, at=16), 1.0, rel=0.4)
    s.play('clarinet', 'cl_sus', shift(seq(ghost, at=64), up=-12 + 0, vel=0.55), 0.95, gain=0.5)
    # rhythm section
    s.play('bass', 'cb_pizz', bassline(A + A2, 'R! . . . 5 . . .', 'A1') + bassline(B, 'R! . . R 5 . . L', 'A1', at=16) + bassline(A2, 'R! . . . 5 . 5 L', 'A1', at=24), 1.6)
    s.play('tuba', 'tuba', bassline(A2, 'R . . . 5 . . .', 'A1', vel=0.55, at=8) + bassline(A2, 'R . . . 5 . . .', 'A1', vel=0.7, at=24), 0.6, maxlen=0.28)
    s.play('pizz', ['vln_pizz', 'vla_pizz'], comping(A + A2, '. . x . . . x .', 'F4', 'D5', 3, vel=0.65) + comping(B, '. . x . . . x o', 'D4', 'C5', 3, vel=0.55, at=16) + comping(A2, '. . X . . . X .', 'F4', 'D5', 3, vel=0.7, at=24), 0.5)
    s.play('harpsi', 'harpsi', comping(A2, '. . . x . . . x', 'D4', 'D5', 3, vel=0.5, at=8) + comping(A2, '. . . x . . . x', 'D4', 'D5', 3, vel=0.55, at=24), 0.5)
    s.play('brass', ['tpt', 'tbn'], comping('A7/C# Dm7/C G7/B', '. . . X . . . .', 'E4', 'E5', 3, vel=0.8, at=25) + seq('. . . . . . . . | . . . . D4+F4+A4! . D4+F4+A4! .', at=120, vel=0.9), 0.5, maxlen=0.22)
    s.play('timp', 'timp', seq('D3 . . . A2 . . .', vel=0.7, at=96) + seq('D3 . . . A2 . . .', vel=0.7, at=104) + seq('D3! . . . D3! . D3! .', at=124), 1.0, maxlen=1.2)
    r1, r2, r3, r4 = range(0, 8), range(8, 16), range(16, 24), range(24, 32)
    s.drum('kick', 'kick', 'o...|....|o...|....', bars=r1).drum('kick', 'kick', 'x...|....|x...|..o.', bars=[*r2, *r3, *r4])
    s.drum('snare', 'snare', '....|o...|..,.|o.,.', bars=[*r2, *r3, *r4])
    s.drum('hats', 'pedal', '....|x...|....|x...', vel=0.8).drum('hats', 'hat', 'x...|x.o.|x...|x.o.', bars=[*r2, *r3, *r4], vel=0.55)
    s.drum('wood', 'wood', '..x.|x...|..x.|x.x.', bars=r1, vel=0.8).drum('wood', 'claves', '....|..x.|....|x.x.', bars=r4, vel=0.6)
    s.drum('snaps', 'snap', '....|x...|....|x...', bars=[*r2, *r4]).drum('snaps', 'clap', '....|x...|....|x...', bars=r4, vel=0.6)
    s.drum('hats', 'shaker', 'o.o.|x.o.|o.o.|x.o.', bars=r3, vel=0.7)
    s.fx('fx', KIT['flexatone'](0.7, 0), 28.0, 0.5, -0.3).fx('fx', KIT['vibraslap'](0.8, 0), 63, 0.9, 0.3)
    s.fx('fx', KIT['swell2'](0.7, 0), 60.0, 0.5).fx('fx', KIT['swell2'](0.9, 0), 92.4, 0.8).fx('fx', KIT['splash'](0.6, 0), 96, 0.6).fx('fx', KIT['vibraslap'](0.7, 1), 127, 0.6, -0.3)
    return s


# ---- calm: "Campfire" -------------------------------------------------------------------------------------------------------
@track('calm', lufs=-18, bright=4)
def calm():
    s = Song(88, 24, seed=5)
    A = 'Dm7 Bbadd9 F/A C Dm7 Bbadd9 Gm7 A7 '
    B = 'Bbadd9 C Am7 Dm7 Gm7 C7 Fadd9 A7 '
    tune = '''. . A4 - D5 - E5 - | F5 - - - E5 - D5 - | C5 - - - A4 - C5 - | G4 - - - - - . . | . . A4 - D5 - E5 - | F5 - - - G5 - F5 - | D5 - - - Bb4 - D5 - | C#5 - - - E5 - - - |'''
    reply = '''D5 - - F5 - - A5 - | G5 - - E5 - - C5 - | E5 - - C5 - - A4 - | F5 - - - D5 - - - | Bb4 - - D5 - - F5 - | E5 - - D5 - - Bb4 - | A4 - - - C5 - - - | C#5 - - - - - - - |'''
    s.part('flute', -20.5, 0.12, 0.35, [('hp', 250, 0.7)])
    s.part('clar', -20.5, -0.15, 0.32, [('hp', 180, 0.7)])
    s.part('kal', -23, -0.25, 0.3, [('hp', 220, 0.7)])
    s.part('mar', -22.5, 0.25, 0.22, [('hp', 90, 0.7)])
    s.part('vib', -26, 0.35, 0.35, [('hp', 250, 0.7)])
    s.part('bass', -20.5, 0, 0.08, [('low', 90, 0.7, 2)])
    s.part('pad', -26, 0, 0.35, [('hp', 160, 0.7), ('lp', 4500, 0.7)], 1.3)
    s.part('strings', -25, 0, 0.4, [('hp', 180, 0.7), ('lp', 7000, 0.7)], 1.2)
    s.part('harp', -25, -0.1, 0.35, [('hp', 150, 0.7)])
    s.part('kick', -25, 0, 0.08, [('lp', 3000, 0.7)], rm='small')
    s.part('perc', -28, 0.15, 0.2, rm='small')
    s.part('shake', -34, -0.2, 0.15, rm='small')
    s.part('fx', -31, 0, 0.4)
    s.play('flute', 'fl_sus', seq(tune, vel=0.7), 0.95, rel=0.15)
    s.play('clar', 'cl_sus', seq(reply, at=32, vel=0.65), 0.95, rel=0.15)
    s.play('flute', 'fl_sus', seq(tune, at=64, vel=0.75), 0.95, rel=0.15)
    s.play('clar', 'cl_sus', seq('''A4 - - - - - - - | D5 - - - Bb4 - - - | A4 - - - F4 - - - | E4 - - - G4 - E4 - | F4 - - - A4 - - - | Bb4 - - - D5 - - - | Bb4 - - - G4 - - - | A4 - - - G4 - - -''', at=64, vel=0.45), 0.95, rel=0.15)
    s.play('kal', 'kalimba', arp(A + B + A, [0, 2, 3, 2, 4, 2, 3, 2], 'D4', 'D6', vel=0.6, accents=[1.2, .8, 1, .8]), 0.95, maxlen=1.0)
    s.play('mar', 'marimba', bassline(A + B + A, 'R . . 5 . . 8 .', 'A2', vel=0.6), 0.9, maxlen=0.8)
    s.play('vib', 'vibes_soft', comping(A + B + A, 'x - - - - - - -', 'F3', 'D5', 4, vel=0.45), 1.0, maxlen=2.6)
    s.play('bass', 'cb_pizz', bassline(A, 'R! . . . . . . 5?', 'A1') + bassline(B + A, 'R! . . R? . . 5 .', 'A1', at=8), 1.9)
    s.play('pad', Pad(1300, 0.5, 0.7), comping(A + B + A, 'x - - - - - - -', 'D3', 'A4', 3, vel=0.6), 1.0)
    s.play('strings', ['vla_sus', 'vc_sus'], comping(B + A, 'x - - - - - - -', 'D3', 'C5', 4, vel=0.4, at=8), 1.0, rel=0.5)
    s.play('harp', 'harp', arp('Bbadd9 C Am7 Dm7 Gm7 C7 Fadd9 A7', [0, 1, 2, 3, 4, 5, 6, 7], 'F3', 'A5', 0.25, 0.5, at=8), 1.0, maxlen=2.0)
    s.drum('kick', 'frame', 'x...|...o|..o.|....', bars=range(4, 24), vel=0.7)
    s.drum('perc', 'bongo_h', '....|..x.|....|x.x.', bars=range(4, 24), vel=0.5).drum('perc', 'bongo_l', '..o.|....|x...|....', bars=range(8, 24), vel=0.5)
    s.drum('perc', 'rim', '....|x...|....|x...', bars=range(16, 24), vel=0.4)
    s.drum('shake', 'shaker', 'x.o.|x.o.|x.o.|x.oo', vel=0.6)
    s.fx('fx', KIT['marks'](0.6, 0), 28, 0.5, 0.3).fx('fx', KIT['swell4'](0.5, 0), 56, 0.6).fx('fx', KIT['marks'](0.5, 1), 92, 0.4, -0.3)
    return s


# ---- battle: "Surf the Graveyard" -------------------------------------------------------------------------------------------
@track('battle', lufs=-16.5, bright=1, groups=('main', 'hot'), layer=-19)
def battle():
    s = Song(152, 32, seed=7)
    A = 'Dm Dm Bb7 A7 Dm Dm Gm,A7 Dm '
    B = 'Bb C Dm Dm Gm C F A7 '
    form = A + A + B + A
    riff = '''D4! D4 F4 E4 . G#4 A4! - | . A4 G#4 A4 F4 . D4 - | Bb4! Bb4 A4 G#4 . F4 D4 - | C#4! - E4 G4 . F4 E4 C#4 |
              D4! D4 F4 E4 . G#4 A4! - | . A4 C5 D5 . C5 A4 - | Bb4! - G4 D4 C#4! - E4 A4 | D4! - - - . . . . |'''
    air = '''D5 - - - F5 - D5 - | E5 - - - G5 - E5 - | F5 - - E5 - - D5 - | A4 - - - D5 - A4 - |
             Bb4 - - - D5 - G5 - | E5 - - - C5 - E5 - | F5 - - - A4 - C5 - | C#5 - - - E5 - G5 - |'''
    s.part('twang', -18, -0.1, 0.24, [('hp', 110, 0.7)], rm='small')
    s.part('lead', -20, 0.18, 0.2, [('hp', 200, 0.7)])
    s.part('air', -19.5, 0.0, 0.3, [('hp', 220, 0.7)], 1.2)
    s.part('combo', -25.5, 0.35, 0.14, [('hp', 260, 0.7)], rm='small')
    s.part('bass', -17.5, 0, 0.0, [('low', 85, 0.7, 1.5), ('peak', 900, 0.9, 2)], duck=0.45)
    s.part('kick', -19.5, 0, 0.03, rm='small')
    s.part('snare', -21, 0.04, 0.14, [('peak', 210, 1, 2)], rm='small')
    s.part('hats', -28, 0.25, 0.05, rm='small')
    s.part('toms', -23, -0.1, 0.2, rm='small')
    s.part('cym', -27, 0.1, 0.2)
    s.part('pizz', -25, -0.3, 0.2, [('hp', 200, 0.7)])
    # intensity layer: fades in when it gets crowded
    s.part('chug', -20, 0, 0.05, [('hp', 95, 0.7)], group='hot', duck=0.3)
    s.part('horns', -20, 0.1, 0.22, [('hp', 150, 0.7)], group='hot')
    s.part('spic', -23, -0.25, 0.2, [('hp', 250, 0.7)], group='hot')
    s.part('taiko', -21, 0, 0.2, [('hp', 45, 0.7)], group='hot')
    s.part('tamb', -29, 0.3, 0.1, group='hot', rm='small')

    s.play('twang', Twang(), seq(riff, at=0) + seq(riff, at=32) + seq(riff, at=96), 0.95, up=-12)
    s.play('twang', Twang(0.45), comping(B, 'X - - x - - x -', 'D3', 'C4', 3, vel=0.6, at=16), 0.9, strum=0.018, gain=0.6)
    s.play('lead', 'cl', seq(riff, at=32), 0.8, maxlen=0.4, gain=0.8)
    s.play('lead', 'xylo', seq(riff, at=32), 0.9, up=12, gain=0.8)
    s.play('lead', ['tpt', 'cl'], seq(riff, at=96), 0.75, maxlen=0.32)
    s.play('air', ['vln_sus', 'vla_sus'], seq(air, at=64), 0.98, rel=0.2)
    s.play('air', 'tpt_sus', seq(air, at=64), 0.95, gain=0.5, vel=0.8, rel=0.1)
    s.play('combo', Combo(), comping(A, '. x . x . x . x', 'D4', 'C5', 3, vel=0.6, at=0) + comping(A, '. x . x . x . x', 'D4', 'C5', 3, vel=0.7, at=8) + comping(B, 'x - - - - - - -', 'D4', 'C5', 3, vel=0.6, at=16)
           + comping(A, '. x . x . x . x', 'D4', 'C5', 3, vel=0.75, at=24), 0.55)
    s.play('bass', Bass(700, 1500, 2.0, 0.8), bassline(A + A, 'R! R 8? R 5 R 7? 8?', 'A1') + bassline(B, 'R! R R? R 5 5 R? L', 'A1', at=16) + bassline(A, 'R! R 8? R 5 R 7? 8?', 'A1', at=24), 0.8)
    s.play('pizz', ['vln_pizz', 'vla_pizz'], comping(A, '. . x . . . x .', 'F4', 'E5', 3, vel=0.7, at=0), 0.5)
    every = range(32)
    s.drum('kick', 'kick2', 'X...|..x.|x.x.|....', bars=[b for b in every if b % 8 != 7]).drum('kick', 'kick2', 'X...|x...|X...|x...', bars=[7, 15, 23, 31])
    s.drum('snare', 'snare', '....|X.x.|....|X...', bars=[b for b in every if b % 8 != 7]).drum('snare', 'snare', '....|X...|xoxo|XxXX', bars=[7, 23]).drum('snare', 'snare', 'x.xx|x.xx|xoxo|XXXX', bars=[15, 31], vel=0.9)
    s.drum('hats', 'hat', 'x.o.|x.o.|x.o.|x.o.', bars=[*range(0, 16), *range(24, 32)], vel=0.8).drum('hats', 'ohat', '..x.|..x.|..x.|..x.', bars=range(16, 24), vel=0.6)
    s.drum('toms', 'tom1', '....|....|x.x.|x...', bars=[3, 11, 27]).drum('toms', 'tom2', '....|....|....|..x.', bars=[3, 11, 27]).drum('toms', 'tom2', 'x..x|..x.|x..x|..x.', bars=range(16, 24), vel=0.6)
    s.drum('cym', 'crash', 'x...|....|....|....', bars=[0, 8, 16, 24]).drum('cym', 'splash', 'x...|....|....|....', bars=[4, 12, 20, 28], vel=0.7)
    # hot layer
    ch = 'x x x x x x x x'
    s.play('chug', Guitar(True, 10), bassline(A + A + B + A, 'R! R R R! R R R! R', 'D2'), 0.6)
    s.play('chug', Guitar(False, 8), bassline(B, 'R! - - - - - - -', 'D2', vel=0.7, at=16), 0.95, gain=0.7)
    s.play('horns', ['tbn', 'tpt'], comping(A + A, 'X . . x . . . .', 'D4', 'D5', 3, vel=0.85) + comping(B, 'X . . x . . x .', 'D4', 'D5', 3, vel=0.8, at=16) + comping(A, 'X . . x . . X .', 'D4', 'D5', 3, vel=0.9, at=24), 0.5, maxlen=0.2)
    s.play('spic', ['vln_spic', 'vla_spic'], arp(form, [0, 1, 2, 1, 3, 1, 2, 1, 0, 1, 2, 1, 3, 2, 1, 2], 'D4', 'D6', 0.25, 0.7, accents=[1.25, .8, .9, .8]), 0.7, maxlen=0.2)
    s.drum('taiko', 'taiko', 'X..x|..x.|X..x|..xx', vel=0.8)
    s.drum('tamb', 'tamb', 'x.ox|x.ox|x.ox|x.ox', vel=0.7)
    return s


# ---- boss: "Big Trouble" ------------------------------------------------------------------------------------------------------
@track('boss', lufs=-16, bright=3)
def boss():
    s = Song(144, 32, seed=11)
    A = 'Dm Dm Eb Dm Bb Gm G#dim7 A7 '
    B = 'Dm Bb Gm A7 Dm Bb Eb A7 '
    C = 'Dm Dm Gm Gm Bb Dm A7 A7 '
    form = A + B + C + A
    chug = '''D2! D2 . D2 F2! . E2 . | G#2! . A2 . D2 D2 C2 . | Eb2! Eb2 . Eb2 G2! . F2 . | D2! D2 . D2 A2! . G#2 . |
              Bb1! Bb1 . Bb1 D2! . C2 . | G2! G2 . G2 F2! . D2 . | G#2! G#2 . G#2 B2! . G#2 . | A2! . A2 A2 C#3! . E2 . |'''
    theme = '''D4! - - - F4 - E4 - | G#4! - - - A4 - - - | G4 - - - Bb4 - A4 - | F4! - - - D4 - - - |
               D4! - - - F4 - Bb4 - | D5! - - - Bb4 - G4 - | B4! - - - G#4 - F4 - | E4 - - - C#4 - - - |'''
    high = '''A4! - D5 - F5 - E5 - | D5 - - - Bb4 - - - | G4! - Bb4 - D5 - G5 - | E5 - - - C#5 - - - |
              A4! - D5 - F5 - A5 - | F5 - - - D5 - - - | G5! - F5 - Eb5 - Bb4 - | A4 - - - C#5 - E5 - |'''
    s.part('gtr', -17.5, 0, 0.06, [('hp', 80, 0.7)], 1.2, duck=0.3, rm='small')
    s.part('bass', -18.5, 0, 0.0, [('low', 80, 0.7, 2)], duck=0.45)
    s.part('low', -18.5, -0.1, 0.22, [('hp', 90, 0.7)])
    s.part('high', -19.5, 0.1, 0.28, [('hp', 200, 0.7)], 1.15)
    s.part('spic', -23.5, 0.25, 0.18, [('hp', 220, 0.7)])
    s.part('choir', -21, 0, 0.4, [('hp', 200, 0.7)], 1.2, rm='big')
    s.part('organ', -25, 0, 0.3, [('hp', 200, 0.7)])
    s.part('timp', -22, 0.05, 0.3, rm='big')
    s.part('kick', -19, 0, 0.03, rm='small')
    s.part('snare', -20.5, 0, 0.16, rm='small')
    s.part('hats', -28.5, 0.25, 0.05, rm='small')
    s.part('taiko', -22.5, -0.1, 0.25)
    s.part('cym', -26.5, 0.1, 0.25)
    s.part('fx', -27, 0, 0.35, rm='big')
    s.play('gtr', Guitar(True, 11), seq(chug) + seq(chug, at=96), 0.7)
    s.play('gtr', Guitar(False, 9), bassline(B, 'R! - - R - - R -', 'D2', at=8), 0.92)
    s.play('gtr', Guitar(False, 8), bassline(C, 'R! - - - - - - -', 'D2', vel=0.6, at=16), 0.98, gain=0.7)
    s.play('bass', Bass(600, 1300, 2.6, 0.9), seq(chug) + bassline(B, 'R! R R R R R R L', 'Bb1', at=8) + bassline(C, 'R! - - - - - R R', 'Bb1', at=16) + seq(chug, at=96), 0.75)
    s.play('low', ['tbn', 'horn'], seq(theme), 0.92, up=-12)
    s.play('low', ['tbn', 'horn'], seq(theme, at=96), 0.92, up=-12)
    s.play('high', ['tpt_sus', 'vln_sus'], seq(theme, at=96), 0.95, rel=0.12)
    s.play('high', ['tpt_sus', 'vln_sus'], seq(high, at=32), 0.95, rel=0.12)
    s.play('low', ['tbn', 'horn'], comping(B, 'X . . x . . x .', 'F3', 'E4', 3, vel=0.75, at=8), 0.5, maxlen=0.25, gain=0.7)
    s.play('spic', ['vln_spic', 'vla_spic'], arp(A + B, [0, 2, 1, 2, 3, 2, 1, 2] * 2, 'D4', 'F5', 0.25, 0.7, accents=[1.3, .8, .9, .8]) + arp(A, [0, 2, 1, 2, 3, 2, 1, 2] * 2, 'F4', 'A5', 0.25, 0.75, at=24, accents=[1.3, .8, .9, .8]), 0.7, maxlen=0.2)
    s.play('choir', Choir('a'), comping(B, 'X - - - - - - -', 'A3', 'F5', 4, vel=0.7, at=8), 0.96)
    s.play('choir', Choir('o', size=0.92, attack=0.3), comping(C, 'x - - - - - - -', 'D3', 'A4', 4, vel=0.7, at=16), 0.98)
    s.play('choir', Choir('a'), comping(A, 'X - - - - - - -', 'D4', 'F5', 3, vel=0.65, at=24), 0.95, gain=0.8)
    s.play('organ', 'organ', comping(C, 'x - - - - - - -', 'D3', 'A4', 4, vel=0.6, at=16) + comping(A, 'x - - - - - - -', 'D3', 'D5', 4, vel=0.6, at=24), 0.98, rel=0.2)
    s.play('low', 'horn', seq('A3 - - - - - G#3 - | A3 - - - F3 - - - | Bb3 - - - - - A3 - | G3 - - - D3 - - - | D3! - F3 - E3 - G#3 - | A3! - - - F3 - - - | A3 - - - G3 - - - | E3 - - - C#3 - - -', at=64, vel=0.8), 0.95)
    s.play('timp', 'timp', seq('D3! . . . . . D3 D3 | . . A2 . D3 . . . ' * 4 + 'D3! . . D3 . . A2 . | D3! . . D3 . . A2 . ' * 4, vel=0.7) + seq('D3! . . . . . D3 D3 | . . A2 . D3 . . . ' * 4, vel=0.75, at=96), 1.0, maxlen=0.9, check=False)
    m, h = [*range(0, 16), *range(24, 32)], range(16, 24)
    s.drum('kick', 'kick2', 'X..x|..x.|x.x.|..x.', bars=range(0, 8)).drum('kick', 'kick2', 'X.x.|..x.|X.x.|..xx', bars=[*range(8, 16), *range(24, 32)]).drum('kick', 'kick2', 'X...|....|..x.|....', bars=h)
    s.drum('snare', 'bigsnare', '....|X...|....|X...', bars=[b for b in m if b % 8 != 7]).drum('snare', 'bigsnare', '....|....|X...|....', bars=range(16, 23)).drum('snare', 'bigsnare', 'X...|x.x.|X.xx|XXXX', bars=[7, 15, 31]).drum('snare', 'bigsnare', 'x...|x...|x.x.|xxXX', bars=[23])
    s.drum('hats', 'hat', 'x.x.|x.x.|x.x.|x.x.', bars=range(0, 8)).drum('hats', 'ohat', 'x...|x...|x...|x...', bars=[*range(8, 16), *range(24, 32)], vel=0.8)
    s.drum('taiko', 'taiko', 'X...|..x.|x..x|..x.', bars=h).drum('taiko', 'taiko', 'X..x|..x.|x..x|..x.', bars=[*range(8, 16), *range(24, 32)], vel=0.8)
    s.drum('cym', 'crash', 'X...|....|....|....', bars=[0, 8, 12, 16, 24, 28]).drum('fx', 'gong', 'x...', bars=[16], vel=0.9).drum('fx', 'swell4', 'x...', bars=[21, 29], vel=0.7).drum('fx', 'anvil', '....|....|....|x...', bars=[1, 3, 5, 25, 27, 29], vel=0.7)
    return s


# ---- big boss: "It Rises" ---------------------------------------------------------------------------------------------------------
@track('bigboss', lufs=-16, bright=5)
def bigboss():
    s = Song(96, 24, seed=13)
    A = 'Dm Dm Bb Bb Gm Gm Em7b5 A7 '
    B = 'Dm C Bb Gm Dm/F Eb Bb A7 '
    C = 'Dm F Gm Bb Dm Eb Em7b5 A7 '
    form = A + B + C
    t1 = '''D4! - - - F4 - - - | E4 - - - G#4! - - - | F4 - - - D4 - - - | F4 - - - Bb4 - - - |
            G4! - - - Bb4 - - - | A4 - - - D4 - G4 - | G4 - - - Bb4 - E4 - | C#4! - - - - - - - |'''
    t2 = '''D5! - - A4 F4 - A4 - | G4 - - C5 E5 - C5 - | D5! - - F5 D5 - Bb4 - | G4 - - Bb4 D5 - G4 - |
            A4! - - D5 F5 - D5 - | Eb5! - - G5 Eb5 - Bb4 - | D5 - - - F5 - D5 - | C#5! - - - E5 - - - |'''
    t3 = '''D5! - F5 - E5 - G#4 - | A4! - - - C5 - F5 - | G5! - - - D5 - Bb4 - | F5 - - - D5 - Bb4 - |
            A5! - - - F5 - D5 - | G5! - - - Eb5 - Bb4 - | Bb4 - D5 - G5 - E5 - | E5 - - - C#5 - - - |'''
    s.part('horns', -18, -0.1, 0.3, [('hp', 80, 0.7)], rm='big')
    s.part('strings', -20.5, 0, 0.3, [('hp', 170, 0.7)], 1.2)
    s.part('ost', -23, 0.15, 0.2, [('hp', 160, 0.7)])
    s.part('choir', -19.5, 0, 0.42, [('hp', 170, 0.7)], 1.25, rm='big')
    s.part('organ', -23.5, 0, 0.35, [('hp', 60, 0.7)], 1.1, rm='big')
    s.part('bass', -19.5, 0, 0.05, [('low', 70, 0.7, 2)], duck=0.35)
    s.part('low', -21.5, 0, 0.2, [('hp', 40, 0.7)])
    s.part('taiko', -18, 0, 0.3, rm='big')
    s.part('timp', -22, 0.1, 0.3, rm='big')
    s.part('snare', -21, 0, 0.3, rm='big')
    s.part('hats', -30, 0.2, 0.1)
    s.part('cym', -25, 0.05, 0.3, rm='big')
    s.part('bells', -25, 0.3, 0.4, [('hp', 250, 0.7)], rm='big')
    s.part('gtr', -23, 0, 0.1, [('hp', 80, 0.7)], 1.2, duck=0.25)
    s.play('horns', ['horn', 'tbn'], seq(t1) + seq(t2, at=32) + seq(t3, at=64), 0.95, up=-12)
    s.play('strings', ['vln_sus', 'vla_sus'], seq(t2, at=32) + seq(t3, at=64), 0.97, rel=0.25)
    s.play('horns', 'tpt_sus', seq(t3, at=64), 0.95, gain=0.7)
    s.play('ost', ['vc_spic', 'vla_spic'], arp(form, [0, 0, 2, 0, 3, 0, 2, 0, 1, 0, 2, 0, 3, 2, 1, 0], 'D3', 'D5', 0.25, 0.75, accents=[1.3, .75, 1, .75]), 0.7, maxlen=0.22)
    s.play('choir', Choir('o', size=0.92, attack=0.25), comping(A, 'x - - - - - - -', 'D3', 'A4', 4, vel=0.75), 0.98)
    s.play('choir', Choir('a'), comping(B, 'X - - - - - - -', 'A3', 'F5', 4, vel=0.75, at=8) + comping(C, 'X - - - X - - -', 'A3', 'A5', 5, vel=0.8, at=16), 0.96)
    s.play('organ', 'organ', comping(A + B, 'x - - - - - - -', 'D3', 'D5', 4, vel=0.6) + comping(C, 'X - - - - - - -', 'D3', 'F5', 5, vel=0.75, at=16), 0.99, rel=0.3)
    s.play('low', ['tuba', 'cb_sus'], bassline(form, 'R! - - - - - - -', 'A1', vel=0.8), 0.95)
    s.play('bass', Bass(480, 900, 2.8, 1.0), bassline(A, 'R! - - . . . R R', 'A1') + bassline(B + C, 'R! . R R . R . L', 'A1', at=8), 0.85)
    s.play('gtr', Guitar(False, 9), bassline(C, 'R! - - - R! - R -', 'D2', at=16), 0.95)
    s.play('timp', 'timp', seq('D3! . . . . . . . | . . . . A2 . D3 . ' * 4 + 'D3! . . . A2 . . D3 | D3! . . . A2 . D3 D3 ' * 8, vel=0.75), 1.0, maxlen=1.2, check=False)
    s.play('bells', 'tubular', seq('D5 - - - - - - - | . . . . . . . . | F5 - - - - - - - | . . . . . . . . | D5 - - - - - - - | . . . . . . . . | E5 - - - - - - - | C#5 - - - - - - - ' + '| . . . . . . . . ' * 8 + '| D5! - - - - - - - | . . . . . . . . | G5 - - - - - - - | F5 - - - - - - - | D5! - - - - - - - | . . . . . . . . | E5 - - - - - - - | E5 - - - - - - -', vel=0.7), 1.0, maxlen=3.0)
    s.drum('taiko', 'taiko', 'X...|....|x..x|....', bars=range(0, 8)).drum('taiko', 'taiko', 'X..x|..x.|X.x.|x.xx', bars=range(8, 24)).drum('taiko', 'bdrum', 'X...|....|....|....', bars=range(0, 24, 2))
    s.drum('snare', 'bigsnare', '....|....|X...|....', bars=[*range(8, 15), *range(16, 23)]).drum('snare', 'bigsnare', '....|x...|X.x.|xxXX', bars=[7, 15, 23], vel=0.9).drum('snare', 'snare', '..oo|x.oo|..oo|x.oo', bars=range(16, 24), vel=0.6)
    s.drum('hats', 'shaker', 'x.o.|x.o.|x.o.|x.o.', bars=range(8, 24), vel=0.8)
    s.drum('cym', 'crash', 'X...', bars=[0, 8, 12, 16, 20]).drum('cym', 'gong', 'x...', bars=[0, 16]).drum('cym', 'swell4', '....|....|x...', bars=[6, 14, 22], vel=0.8)
    return s


# ---- versus: "Backstreet Brawl" ------------------------------------------------------------------------------------------------------
@track('versus', lufs=-16.5, bright=2)
def versus():
    s = Song(114, 32, swing=0.54, seed=17)
    A = 'Dm7 G7 Dm7 G7 Dm7 G7 Bb7 A7 '
    B = 'Gm7 C7 Fadd9 Bb7 Gm7 C7 A7 A7 '
    form = A + A + B + A
    bass = '''D2! . . D3 . . C3 D3 . . F2 . G2 . G#2 A2 | . . G2! . . G2 . B2 . . D3 . B2 . G2 . |'''
    bassE = '''Bb1! . . Bb2 . . G#2 Bb2 . . F2 . D2 . F2 . | A1! . . A2 . . G2 A2 . . C#3 . E2 . A2 . |'''
    hook = '''D5! . F5 E5 . G#5 A5! . . . F5 . D5 . . . | . . . . B4 . D5 . F5 . D5 . B4 . . . | D5! . F5 E5 . G#5 A5! . . . C6 . A5 . . . | . . . . . . . . G5! . F5 . D5 . . . |
              D5! . F5 E5 . G#5 A5! . . . F5 . D5 . . . | . . . . B4 . D5 . F5 . D5 . B4 . . . | D5! . . D5 . . F5 . G#5 . F5 . D5 . . . | C#5! . . E5 . . G5 . E5 . C#5 . A4 . . . |'''
    s.part('bass', -17.5, 0, 0.02, [('low', 80, 0.7, 2), ('peak', 1100, 0.8, 3)], duck=0.35)
    s.part('clav', -23.5, -0.3, 0.06, [('hp', 220, 0.7)], rm='small')
    s.part('horns', -20, 0.12, 0.16, [('hp', 180, 0.7)], rm='small')
    s.part('flute', -21.5, 0.2, 0.25, [('hp', 300, 0.7)])
    s.part('organ', -25.5, 0.3, 0.14, [('hp', 250, 0.7)], rm='small')
    s.part('strings', -23.5, 0, 0.3, [('hp', 250, 0.7)], 1.2)
    s.part('wah', -25, 0.35, 0.1, [('hp', 250, 0.7)], rm='small')
    s.part('kick', -19, 0, 0.02, rm='small')
    s.part('snare', -20.5, 0.03, 0.12, rm='small')
    s.part('hats', -27.5, 0.22, 0.04, rm='small')
    s.part('conga', -24.5, -0.25, 0.12, rm='small')
    s.part('perc', -29, 0.3, 0.12, rm='small')
    s.part('cym', -28, 0.1, 0.2)
    st = 0.25
    low = [n for r in range(3) for n in seq(bass, st, at=r * 8)] + seq(bassE, st, at=24)
    s.play('bass', Bass(520, 2400, 2.2, 0.8, sq=0.3), low + shift(low, 32) + bassline(B, 'R! . . R . . 8 . . . 5 . R . 5 L', 'G1', st, at=16) + shift(low, 96), 0.75)
    c1 = '. x . o x . . x . o x . . x . .'
    s.play('clav', Clav(), comping(A + A, c1, 'F3', 'E4', 3, st, 0.75) + comping(A, c1, 'F3', 'E4', 3, st, 0.8, at=24), 0.6, maxlen=0.14)
    s.play('wah', Clav(4200, 700, 3.6, 2.8, 0.16), comping(B, 'x . . x . . x . . . x . x . . .', 'D4', 'C5', 3, st, 0.75, at=16), 0.8, maxlen=0.25)
    s.play('horns', ['tpt', 'tbn'], seq(hook, st, at=32) + seq(hook, st, at=96), 0.6, maxlen=0.22, up=-12)
    s.play('horns', 'tpt', seq(hook, st, at=96), 0.6, maxlen=0.2, gain=0.6)
    s.play('horns', ['tpt', 'tbn'], comping(B, '. . . . . . X . . x . . . . . .', 'F4', 'E5', 3, st, 0.8, at=16), 0.6, maxlen=0.18)
    s.play('flute', ['fl', 'xylo'], seq(hook, st, at=32), 0.7, maxlen=0.3)
    s.play('organ', Combo((0.5, 0.3, 0.1), 3600), comping(A + A + B + A, 'x - - - - - - - - - - - - - . .', 'F3', 'E4', 3, st, 0.55), 0.95)
    s.play('strings', ['vln_sus', 'vla_sus'], seq('''D5 - - - F5 - G5 - | E5 - - - - - C5 - | A4 - - - C5 - F5 - | D5 - - - - - Ab4 - | Bb4 - - - D5 - G5 - | E5 - - - G5 - E5 - | C#5 - - - E5 - G5 - | A5 - - - G5 - E5 -''', at=64, vel=0.7), 0.97, rel=0.2)
    al = range(32)
    s.drum('kick', 'kick', 'X..x|....|..x.|.x..', bars=[b for b in al if b % 8 != 7]).drum('kick', 'kick', 'X..x|....|x.x.|x...', bars=[7, 15, 23, 31])
    s.drum('snare', 'snare', '....|X..o|.o..|X..o', bars=[b for b in al if b % 8 != 7]).drum('snare', 'snare', '....|X..o|.oxo|X.XX', bars=[7, 15, 23, 31]).drum('snare', 'clap', '....|x...|....|x...', bars=[*range(8, 16), *range(24, 32)], vel=0.8)
    s.drum('hats', 'hat', 'x.xo|x.x.|x.xo|x...', vel=0.8).drum('hats', 'ohat', '....|....|....|..x.', vel=0.7)
    s.drum('conga', 'conga', 'x..o|..x.|..x.|x...', bars=range(8, 32), vel=0.7).drum('conga', 'tumba', '....|x...|x..x|..x.', bars=range(8, 32), vel=0.6).drum('conga', 'quinto', '..o.|..o.|.o..|..xo', bars=range(16, 32), vel=0.6)
    s.drum('perc', 'cowbell', 'x...|x...|x...|x...', bars=range(16, 24), vel=0.6).drum('perc', 'tamb', '....|x...|....|x...', bars=[*range(8, 16), *range(24, 32)], vel=0.6).drum('perc', 'cabasa', 'x.xx|x.xx|x.xx|x.xx', bars=range(0, 16), vel=0.6)
    s.drum('cym', 'crash', 'x...', bars=[0, 8, 16, 24], vel=0.8).drum('perc', 'vibraslap', 'x...', bars=[15], vel=0.8)
    return s


# ---- snow: "Music Box in the Drifts" (a waltz) ---------------------------------------------------------------------------------
@track('snow', lufs=-18.5, bright=4)
def snow():
    s = Song(92, 32, meter=3, seed=23)
    A = 'Dm Am Bbadd9 F/A Gm7 Dm/F Em7b5 A7 '
    B = 'Bbadd9 C Am7 Dm7 Gm7 C7 Fadd9 A7 '
    w = dict(meter=3)
    tune = '''D5 - F5 - E5 - | A4 G#4 A4 - C5 - | Bb4 - D5 - F5 - | F5 - C5 - A4 - | Bb4 - D5 - G5 - | F5 - - - D5 - | E5 - G5 - Bb5 - | A5 - - - C#5 - |'''
    song = '''F5 - - - D5 - | E5 - - - G5 - | E5 - C5 - E5 - | D5 - F5 - A5 - | Bb5 - - A5 G5 - | E5 - G5 - C5 - | A5 - - - - - | G5 - E5 - C#5 - |'''
    s.part('box', -21, 0.12, 0.38, [('hp', 350, 0.7), ('high', 7000, 0.7, -2)])
    s.part('halo', -26, -0.25, 0.4, [('hp', 250, 0.7)], 1.2)
    s.part('flute', -21, -0.1, 0.36, [('hp', 250, 0.7)])
    s.part('clar', -22.5, 0.2, 0.32, [('hp', 180, 0.7)])
    s.part('harp', -24, -0.3, 0.34, [('hp', 150, 0.7)])
    s.part('choir', -26, 0, 0.45, [('hp', 200, 0.7), ('lp', 5000, 0.7)], 1.2, rm='big')
    s.part('ice', -28, 0, 0.45, [('hp', 500, 0.7)], 1.3)
    s.part('bass', -21.5, 0, 0.1, [('low', 90, 0.7, 2)])
    s.part('pizz', -25, 0.15, 0.24, [('hp', 170, 0.7)])
    s.part('bells', -33, 0.25, 0.2, [('hp', 2500, 0.7)], rm='small')
    s.part('kick', -27, 0, 0.1, [('lp', 2500, 0.7)], rm='small')
    s.part('fx', -31, 0, 0.45)
    s.play('box', ['glock', 'vibes_soft'], seq(tune, vel=0.6), 1.0, up=12, maxlen=1.4)
    s.play('box', ['glock', 'vibes_soft'], seq(song, at=72, vel=0.5), 1.0, up=12, maxlen=1.4)
    s.play('box', 'glock', seq('. . A6 G6 E6 C#6', at=45, vel=0.4) + seq('. . A6 E6 C#6 A5', at=93, vel=0.45), 1.0)
    s.play('flute', 'fl_sus', seq(song, at=24, vel=0.65), 0.96, rel=0.18)
    s.play('clar', 'cl_sus', seq(tune, at=48, vel=0.6), 0.96, rel=0.18)
    s.play('flute', 'fl_sus', seq(song, at=72, vel=0.7), 0.96, rel=0.18)
    s.play('clar', 'cl_sus', seq('''D5 - - - Bb4 - | C5 - - - E5 - | C5 - A4 - C5 - | A4 - D5 - F5 - | D5 - - - Bb4 - | C5 - E5 - G4 - | C5 - - - - - | E5 - C#5 - A4 -''', at=72, vel=0.42), 0.96, rel=0.18)
    s.play('halo', 'vibes_soft', arp(A + B + A + B, [0, None, 2, None, 3, None], 'D4', 'D6', vel=0.42, **w), 1.0, maxlen=2.4)
    s.play('harp', 'harp', arp(B, [0, 2, 3, 4, 3, 2], 'D3', 'A5', vel=0.5, at=8, **w) + arp(A, [0, 2, 3, 4, 5, 4], 'D3', 'A5', vel=0.45, at=16, **w) + arp(B, [0, 2, 3, 4, 5, 4], 'D3', 'C6', vel=0.55, at=24, **w), 1.0, maxlen=2.0)
    s.play('choir', Choir('u', 5, 0.9, 0.5), comping(A + B, 'x - - - - -', 'D4', 'D5', 3, vel=0.4, at=16, **w), 1.0)
    s.play('ice', ['vln_trem', 'vla_trem'], comping(B, 'x - - - - -', 'D5', 'D6', 3, vel=0.28, at=24, **w), 1.0, rel=0.4)
    s.play('ice', 'vibes_bow', seq('A4 - - - - - | . . . . . . | F4 - - - - - | . . . . . .', vel=0.4) + seq('E5 - - - - -', vel=0.4, at=69), 1.0)
    s.play('bass', 'cb_pizz', bassline(A, 'R . . . . .', 'A1', vel=0.6, **w) + bassline(B + A + B, 'R! . . . . 5?', 'A1', vel=0.7, at=8, **w), 1.9)
    s.play('pizz', ['vla_pizz', 'vln_pizz'], comping(B + A + B, '. . x . o .', 'F4', 'D5', 3, vel=0.42, at=8, **w), 0.6)
    s.drum('bells', 'tamb', 'x.o.o.', 0.5, bars=range(8, 32), vel=0.42).drum('bells', 'shaker', 'xooxoo', 0.5, bars=range(16, 32), vel=0.4)
    s.drum('kick', 'frame', 'x.....', 0.5, bars=range(8, 32), vel=0.55)
    s.fx('fx', KIT['marks'](0.6, 0), 21.5, 0.5, 0.3).fx('fx', KIT['swell4'](0.5, 0), 63.5, 0.55).fx('fx', KIT['marks'](0.5, 1), 92.5, 0.45, -0.3)
    return s


# ---- desert: "Caravan of Bones" ---------------------------------------------------------------------------------------------------
@track('desert', lufs=-18, bright=3)
def desert():
    s = Song(100, 32, seed=29)
    A = 'D D Eb D D Cm Eb D '
    B = 'Gm Gm D D Cm Eb D D '
    tune = '''D4! . F#4 Eb4 . G#4 A4! - | . . A4 Bb4 A4 G4 F#4 - | G4 - Bb4 A4 G4 . Eb4 - | D4 - - - . . . . |
              A4! . C5 Bb4 . A4 G4 F#4 | G4 - - Eb4 . F4 G4 - | Bb4 A4 G4 - F4 - Eb4 - | D4 - - - - - . . |'''
    song = '''Bb4 - - A4 G4 - Bb4 - | D5 - - - C5 Bb4 A4 G4 | A4 - - - F#4 - A4 - | C5 - Bb4 - A4 - - - | G4 - - Bb4 A4 G4 F4 Eb4 | G4 - - - Bb4 - - - | A4 - F#4 Eb4 D4 - F#4 - | D4 - - - - - - - |'''
    s.part('oud', -19, -0.12, 0.18, [('hp', 110, 0.7), ('peak', 700, 0.9, 2)])
    s.part('reed', -20, 0.15, 0.3, [('hp', 180, 0.7), ('peak', 1100, 0.8, 3)])
    s.part('zither', -24, 0.32, 0.28, [('hp', 250, 0.7)])
    s.part('drone', -25, 0, 0.3, [('hp', 80, 0.7), ('lp', 3500, 0.7)], 1.2)
    s.part('strings', -24.5, 0, 0.35, [('hp', 200, 0.7)], 1.2)
    s.part('bass', -20, 0, 0.06, [('low', 90, 0.7, 2)])
    s.part('drum', -20.5, 0, 0.12, rm='small')
    s.part('tek', -25, 0.2, 0.14, rm='small')
    s.part('jing', -31, -0.25, 0.14, [('hp', 1500, 0.7)], rm='small')
    s.part('fx', -30, 0, 0.35)
    s.play('oud', Pluck(1.3, 0.5, 0.22), seq(tune) + seq(tune, at=64), 0.95, maxlen=0.9)
    s.play('oud', 'strum', seq(tune, vel=0.55) + seq(tune, at=64, vel=0.6), 0.9, maxlen=0.7, gain=0.5, up=12)
    s.play('reed', 'cl_sus', seq(song, at=32, vel=0.7), 0.97, rel=0.12)
    s.play('reed', ['cl_sus', 'fl_sus'], seq(tune, at=96, vel=0.7), 0.94, rel=0.1, up=12)
    s.play('reed', 'cl_sus', seq('''F#4 - - - - - - - | A4 - - - - - - - | G4 - - - - - - - | F#4 - - - - - - - | A4 - - - - - - - | G4 - - - Eb4 - - - | G4 - - - - - - - | F#4 - - - - - - -''', at=64, vel=0.4), 0.98, rel=0.2)
    s.play('zither', 'tranh', arp(B, [0, 2, 3, 4, 3, 2, 4, 3], 'D4', 'D6', vel=0.5, at=8) + arp(A, [0, None, 3, 4, None, 3, 2, 4], 'D4', 'D6', vel=0.45, at=24), 0.9, maxlen=1.0)
    s.play('zither', 'tranh', seq('A5 Bb5 A5 G5 F#5 G5 F#5 Eb5', 0.25, vel=0.55, at=14) + seq('D5 Eb5 F#5 G5 A5 Bb5 C6 D6', 0.25, vel=0.55, at=30) + seq('A5 Bb5 A5 G5 F#5 G5 F#5 Eb5', 0.25, vel=0.55, at=78), 0.9)
    s.play('drone', ['vc_sus', 'vla_sus'], [(b * 8, 8.4, [midi('D3'), midi('A3')], 0.4) for b in range(16)], 1.0, rel=0.6, check=False)
    s.play('strings', ['vln_sus', 'vla_sus'], comping(B, 'x - - - - - - -', 'D4', 'D5', 3, vel=0.4, at=8) + comping(A, 'x - - - - - - -', 'D4', 'F5', 3, vel=0.45, at=24), 1.0, rel=0.4)
    s.play('bass', 'cb_pizz', bassline(A + B, 'R! . . R . . 5? .', 'A1', vel=0.75) + bassline(A + A, 'R! . . R . 5 8? .', 'A1', vel=0.78, at=16), 1.4)
    al = range(32)
    s.drum('drum', 'frame', 'X . . . X . . .', 0.5, bars=range(0, 4), vel=0.7).drum('drum', 'frame', 'X . . o X . . .', 0.5, bars=range(4, 32), vel=0.85)
    s.drum('tek', 'bongo_h', '. x . x . . x .', 0.5, bars=al, vel=0.6).drum('tek', 'bongo_m', '..o.|..oo|.o..|..oo', bars=range(8, 32), vel=0.5).drum('tek', 'bongo_l', '....|....|....|x.x.', bars=[7, 15, 23, 31], vel=0.7)
    s.drum('jing', 'tamb', '. . x . . . x .', 0.5, bars=range(4, 32), vel=0.5).drum('jing', 'shaker', 'x.oo|x.oo|x.oo|x.oo', bars=range(8, 32), vel=0.6)
    s.fx('fx', KIT['swell4'](0.5, 0), 26.5, 0.5).fx('fx', KIT['gong'](0.35, 0), 32, 0.35).fx('fx', KIT['swell4'](0.6, 0), 90.5, 0.55).fx('fx', KIT['vibraslap'](0.6, 0), 63, 0.5, 0.3)
    return s


# ---- city: "Last Bus Home" (late at night, nobody on it) ------------------------------------------------------------------------
@track('city', lufs=-18, bright=3)
def city():
    s = Song(84, 24, swing=0.64, seed=31)
    A = 'Dm9 Bb7 Em7b5 A7b9 Dm9 Gm7 Em7b5,A7b9 Dm6 '
    B = 'Gm9 C7 Fmaj7 Bbmaj7 Em7b5 A7b9 Dm9 A7b9 '
    upper = 'Bb Edim Am Dm Gm C#dim Am C#dim Am Ddim Gm C#dim Am Bb Gm,C#dim D5 '  # the same chords from the third up: room for the vibes
    tune = '''. . D5 F5 E5 - - - | G#4 - - - - - F4 - | G4 - - - Bb4 - D5 - | C#5 - - - - - E5 - | . . A4 D5 F5 - E5 - | D5 - - - Bb4 - G4 - | Bb4 - G4 - C#4 - E4 - | D4 - - - - - . . |'''
    song = '''G4 - Bb4 - D5 - F5 - | E5 - - - C5 - Bb4 - | A4 - C5 - E5 - G5 - | F5 - - - D5 - Bb4 - | G4 - Bb4 - D5 - E5 - | C#5 - - - A4 - G4 - | F4 - - - A4 - D5 - | E5 - C#5 - G4 - - - |'''
    s.part('horn', -19.5, 0.1, 0.34, [('hp', 320, 0.7), ('peak', 1700, 0.9, 7), ('lp', 5200, 0.7)])  # as if there were a mute in it
    s.part('clar', -20.5, -0.15, 0.3, [('hp', 170, 0.7)])
    s.part('vibes', -23.5, 0.25, 0.32, [('hp', 200, 0.7)], 1.2)
    s.part('guitar', -25, -0.3, 0.3, [('hp', 170, 0.7)])
    s.part('bass', -18.5, 0, 0.06, [('low', 90, 0.7, 2), ('lp', 3200, 0.7)])
    s.part('strings', -27, 0, 0.42, [('hp', 220, 0.7), ('lp', 6000, 0.7)], 1.3, rm='big')
    s.part('kick', -27, 0, 0.06, [('lp', 3000, 0.7)], rm='small')
    s.part('brush', -27.5, 0.08, 0.16, rm='small')
    s.part('ride', -32, 0.25, 0.14, rm='small')
    s.part('fx', -31, 0, 0.45, rm='big')
    s.play('horn', 'tpt_sus', seq(tune, vel=0.5), 0.96, rel=0.14)
    s.play('clar', 'cl_sus', seq(song, at=32, vel=0.62), 0.96, rel=0.14)
    s.play('horn', 'tpt_sus', seq(tune, at=64, vel=0.55), 0.96, rel=0.14)
    s.play('clar', 'cl_sus', seq('''A4 - - - - - - - | F4 - - - D4 - - - | D4 - - - G4 - - - | E4 - - - - - - - | F4 - - - A4 - - - | Bb4 - - - G4 - D4 - | G4 - - - E4 - G4 - | F4 - - - - - . .''', at=64, vel=0.42), 0.96, rel=0.16)
    s.play('vibes', 'vibes_soft', comping(A + B + A, '. . x . . x - -', 'F3', 'E5', 4, vel=0.48), 1.0, maxlen=2.2)
    s.play('vibes', 'vibes_soft', seq('A5 - F5 - E5 - G#4 -', at=28, vel=0.4) + seq('. . A5 E5 C#5 G4 E4 C#4', at=60, vel=0.42), 1.0, maxlen=1.6)
    s.play('guitar', Twang(0.45, 5.0, 1.5, 2.0, 0.6), comping(upper, 'x - - - x - . .', 'D3', 'A4', 3, vel=0.4, at=8), 0.95)
    s.play('bass', 'cb_pizz', bassline(A, 'R! . 3 . 5 . L .', 'E1', vel=0.72) + bassline(B, 'R! . 5 . 3 . L? .', 'E1', vel=0.75, at=8) + bassline(A, 'R! . 3 . 5 5? L .', 'E1', vel=0.78, at=16), 1.25)
    s.play('strings', ['vln_sus', 'vla_sus'], comping(upper, 'x - - - x - - -', 'G4', 'G5', 3, vel=0.3, at=8), 1.0, rel=0.6)
    al = range(24)
    s.drum('kick', 'kick', 'o.....o.', 0.5, bars=al, vel=0.55)
    s.drum('brush', 'cabasa', '..x...x.', 0.5, bars=al, vel=0.6).drum('brush', 'snare2', '..o...o,', 0.5, bars=range(8, 24), vel=0.42).drum('brush', 'snap', '..x...x.', 0.5, bars=range(0, 8), vel=0.6)
    s.drum('ride', 'hat', 'x.xxx.xx', 0.5, bars=al, vel=0.5).drum('ride', 'pedal', '..x...x.', 0.5, bars=al, vel=0.5)
    s.fx('fx', KIT['swell4'](0.45, 0), 26.2, 0.5).fx('fx', KIT['gong'](0.25, 0), 0, 0.3).fx('fx', KIT['swell4'](0.5, 0), 58.2, 0.5)
    return s


# ---- swamp: "Lanterns on the Water" (something with a bassoon is looking for its boat) ---------------------------------------------
@track('swamp', lufs=-18, bright=3)
def swamp():
    s = Song(96, 32, swing=0.62, seed=37)
    A = 'Dm7 Dm7 G7 G7 Dm7 Bb7 A7 Dm7 '
    B = 'Gm7 C7 F6 Bb6 Em7b5 A7 Dm7 A7 '
    tune = '''D4! . F4 D4 . C4 A3 - | . . C4 D4 - . . . | B3! . D4 B3 . A3 G3 - | . . A3 B3 - - D4 - | F4! - - D4 . A3 C4 - | D4 - Bb3 - Ab3 - F3 - | G3 - A3 C#4 E4 - C#4 - | D4 - - - . . . . |'''
    song = '''D5 - - Bb4 - - G4 - | E4 - G4 - Bb4 - C5 - | A4 - - - C5 - D5 - | F5 - - D5 - - G4 - | G4 - - Bb4 - - D5 - | C#5 - - - E5 - G4 - | F4 - A4 - C5 - A4 - | E4 - - - C#4 - E4 - |'''
    s.part('bsn', -19.5, -0.1, 0.26, [('hp', 90, 0.7), ('peak', 900, 0.8, 2.5)])
    s.part('wind', -20.5, 0.14, 0.34, [('hp', 220, 0.7)])
    s.part('banjo', -23, 0.3, 0.2, [('hp', 170, 0.7), ('peak', 1500, 0.9, 2)])
    s.part('mar', -23.5, -0.3, 0.22, [('hp', 80, 0.7)])
    s.part('mist', -27.5, 0, 0.5, [('hp', 280, 0.7), ('lp', 5200, 0.7)], 1.3, rm='big')
    s.part('choir', -27, 0, 0.45, [('hp', 200, 0.7), ('lp', 4200, 0.7)], 1.2, rm='big')
    s.part('bass', -19.5, 0, 0.07, [('low', 90, 0.7, 2)])
    s.part('kick', -25, 0, 0.1, [('lp', 2600, 0.7)], rm='small')
    s.part('frogs', -27, 0.22, 0.24, [('hp', 180, 0.7)], rm='small')
    s.part('perc', -28, -0.15, 0.2, rm='small')
    s.part('shake', -33, 0.1, 0.14, [('hp', 1500, 0.7)], rm='small')
    s.part('fx', -31, 0, 0.45)
    s.play('bsn', 'bsn_sus', seq(tune, vel=0.68), 0.9, rel=0.1)
    s.play('bsn', 'bsn_sus', seq(tune, at=64, vel=0.72), 0.9, rel=0.1)
    s.play('wind', 'cl_sus', seq(song, at=32, vel=0.62), 0.96, rel=0.14)
    s.play('wind', 'ocarina_sus', seq('''. . . . . . A5 G5 | F5 - - - . . . . | . . . . . . D5 F5 | G5 - - - . . . . | . . . . . . C6 A5 | F5 - - D5 - - . . | . . . . . . . . | . . A5 F5 D5 - - - |''', at=64, vel=0.42), 0.9, rel=0.1)
    s.play('wind', 'fl_sus', seq(song, at=96, vel=0.68), 0.96, rel=0.14, up=12)
    s.play('bsn', 'bsn_sus', seq('''Bb3 - - - G3 - - - | G3 - - - E3 - - - | F3 - - - A3 - - - | G3 - - - F3 - - - | E3 - - - G3 - - - | E3 - - - A3 - - - | D3 - - - F3 - - - | C#3 - - - E3 - A3 - |''', at=96, vel=0.42), 0.96, rel=0.14)
    s.play('banjo', Pluck(0.75, 0.72, 0.14), arp(A + B + A + B, [0, 2, 3, 2, 4, 2, 3, 1], 'D3', 'A4', vel=0.55, accents=[1.25, .75, 1, .8]), 0.95, maxlen=0.7)
    s.play('mar', 'marimba', comping(A + B + A + B, '. . x . . o . .', 'D3', 'A3', 2, vel=0.5), 0.9, maxlen=0.5)
    s.play('mist', 'vibes_bow', comping(A, 'x - - - - - - -', 'D4', 'C5', 2, vel=0.4) + comping(A, 'x - - - - - - -', 'D4', 'C5', 2, vel=0.42, at=16), 1.0)
    s.play('mist', ['vla_trem', 'vc_trem'], comping(B, 'x - - - - - - -', 'D3', 'D4', 3, vel=0.3, at=8) + comping(B, 'x - - - - - - -', 'D3', 'D4', 3, vel=0.34, at=24), 1.0, rel=0.4)
    s.play('choir', Choir('u', 5, 0.95, 0.5), comping(A + B, 'x - - - - - - -', 'A3', 'A4', 3, vel=0.36, at=16), 1.0)
    s.play('bass', 'cb_pizz', bassline(A + B, 'R! . . 5 . R? 8 .', 'A1', vel=0.74) + bassline(A + B, 'R! . . 5 . 5? L .', 'A1', vel=0.78, at=16), 1.35)
    al = range(32)
    s.drum('kick', 'frame', 'x . . . x . . o', 0.5, bars=al, vel=0.62)
    s.drum('frogs', 'guiro', '. . x . . . x .', 0.5, bars=range(4, 32), vel=0.5).drum('frogs', 'wood', '. . . . . . . . . . . x . x x .', 0.5, bars=range(0, 32, 2), vel=0.55)
    s.drum('perc', 'bongo_l', '. . . x . . x .', 0.5, bars=range(8, 32), vel=0.5).drum('perc', 'rim', '. . x . . . x .', 0.5, bars=[*range(8, 16), *range(24, 32)], vel=0.4)
    s.drum('shake', 'shaker', 'x o x o x o x o', 0.5, bars=range(4, 32), vel=0.55)
    s.fx('fx', KIT['marks'](0.5, 0), 30, 0.4, -0.3).fx('fx', KIT['vibraslap'](0.6, 0), 63, 0.45, 0.3).fx('fx', KIT['swell4'](0.5, 0), 90.6, 0.5).fx('fx', KIT['flexatone'](0.45, 0), 28.5, 0.22, 0.35)
    return s


# ---- volcano: "The Mountain's Forge" -------------------------------------------------------------------------------------------------
@track('volcano', lufs=-17.5, bright=4)
def volcano():
    s = Song(84, 24, seed=41)
    A = 'Dm Eb Dm Cm Dm Bb A7 Dm '
    B = 'Gm Dm/F Eb Bb/D Cm Gm/Bb A7 A7 '
    tune = '''D4! - - - A3 - - - | Bb3 - - - G3 - Eb3 - | F3 - - A3 - - D4 - | C4 - - - Eb4 - - - | D4! - - - F4 - - - | D4 - - Bb3 - - F3 - | G3 - E3 - A3 - C#4 - | D4 - - - - - . . |'''
    song = '''D4 - - - Bb3 - G3 - | A3 - - - D4 - F4 - | G4 - - Bb4 - - G4 - | F4 - - - D4 - - - | Eb4 - - G4 - - C4 - | D4 - - - Bb3 - - - | C#4 - E4 - G4 - E4 - | A4 - - - G4 - E4 - |'''
    s.part('horn', -19, 0.12, 0.36, [('hp', 110, 0.7)])
    s.part('low', -21, -0.12, 0.26, [('hp', 60, 0.7)])
    s.part('song', -20.5, -0.1, 0.34, [('hp', 140, 0.7)])
    s.part('ost', -21.5, 0, 0.14, [('hp', 70, 0.7)])
    s.part('choir', -23.5, 0, 0.45, [('hp', 110, 0.7), ('lp', 4200, 0.7)], 1.2, rm='big')
    s.part('glow', -24.5, 0.28, 0.38, [('hp', 250, 0.7)], 1.2)
    s.part('strings', -25.5, 0, 0.42, [('hp', 200, 0.7), ('lp', 6500, 0.7)], 1.3, rm='big')
    s.part('drum', -20, 0, 0.22, [('lp', 4200, 0.7)])
    s.part('forge', -26.5, 0.2, 0.34, [('hp', 500, 0.7)])
    s.part('tick', -31, -0.2, 0.2, [('hp', 900, 0.7)], rm='small')
    s.part('bell', -28, -0.1, 0.5, rm='big')
    s.part('fx', -30, 0, 0.45, rm='big')
    s.play('horn', 'horn_sus', seq(tune, vel=0.62), 0.97, rel=0.2)
    s.play('horn', ['horn_sus', 'tbn_sus'], seq(tune, at=64, vel=0.72), 0.97, rel=0.2)
    s.play('song', ['vc_sus', 'vla_sus'], seq(song, at=32, vel=0.66), 0.98, rel=0.25)
    s.play('low', ['tuba_sus', 'bsn_sus'], bassline(A, 'R - - - - - - -', 'A1', vel=0.5) + bassline(B, 'R - - - - - - -', 'A1', vel=0.42, at=8) + bassline(A, 'R - - - - - - -', 'A1', vel=0.6, at=16), 0.98, rel=0.3)
    s.play('ost', ['vc_spic', 'cb_spic'], bassline(A, 'R! . R? R . R? 5 .', 'A1', vel=0.6) + bassline(B, 'R! . R? . R . R? .', 'A1', vel=0.5, at=8) + bassline(A, 'R! . R? R . R? 5 .', 'A1', vel=0.7, at=16), 0.6)
    s.play('choir', Choir('o', 6, 1.05, 0.35), comping(A, 'x - - - - - - -', 'D3', 'D4', 3, vel=0.4) + comping(A, 'x - - - - - - -', 'D3', 'F4', 3, vel=0.55, at=16), 1.0)
    s.play('choir', Choir('u', 5, 0.95, 0.5), comping(B, 'x - - - - - - -', 'D3', 'D4', 3, vel=0.34, at=8), 1.0)
    s.play('glow', 'vibes_soft', arp(B, [0, 2, 3, 4, 3, 4, 2, 3], 'D4', 'D6', vel=0.42, at=8) + arp(A, [0, None, 3, None, 4, None, 2, None], 'D4', 'D6', vel=0.36, at=16), 1.0, maxlen=1.8)
    s.play('strings', ['vln_sus', 'vla_sus'], comping(B, 'x - - - - - - -', 'D4', 'D5', 3, vel=0.34, at=8) + comping(A, 'x - - - - - - -', 'D4', 'F5', 3, vel=0.44, at=16), 1.0, rel=0.5)
    al = range(24)
    s.drum('drum', 'taiko', 'X...|..o.|x...|....', bars=range(0, 8), vel=0.6).drum('drum', 'taiko', 'X...|....|..x.|....', bars=range(8, 16), vel=0.5).drum('drum', 'taiko', 'X...|..o.|x...|..oo', bars=range(16, 24), vel=0.72)
    s.drum('forge', 'anvil', '....|x...|....|x...', bars=range(0, 8), vel=0.42).drum('forge', 'anvil', '....|x...|....|x.o.', bars=range(16, 24), vel=0.55).drum('forge', 'brake', '....|....|....|x...', bars=range(8, 16), vel=0.3)
    s.drum('tick', 'cabasa', 'x.o.|x.o.|x.o.|x.o.', bars=al, vel=0.5)
    s.play('bell', 'tubular', seq('D4 - - - - - - -', vel=0.5) + seq('G4 - - - - - - -', at=32, vel=0.45) + seq('D4 - - - - - - -', at=64, vel=0.55), 1.0, maxlen=5.0)
    s.fx('fx', KIT['swell4'](0.5, 0), 26.2, 0.5).fx('fx', KIT['swell4'](0.6, 0), 58.2, 0.6).fx('fx', KIT['gong'](0.35, 0), 64, 0.4)
    return s


# ---- jingles: short stings between the tracks. cue = when the next track comes in ----------------------------------------------
JINGLES = {}


def jingle(name, d, lufs=-15, cue=None):
    def reg(f):
        JINGLES[name] = dict(f=f, d=d, lufs=lufs, cue=cue)
        return f
    return reg


def roll(s, part, a, b, piece='snare', lo=0.2, hi=0.95, per=8):
    """A roll that grows from beat a to beat b."""
    n = int((b - a) * per)
    for k in range(n):
        s.parts[part]['m'].add(KIT[piece](lo + (hi - lo) * (k / n) ** 1.6, k), s.time(a + k / per) + abs(s.r.normal(0, .003)), 1, s.parts[part]['pan'])


@jingle('j_wave', 3.6, cue=6 * 60 / 152)
def _():  # here they come: the motif shouted, a roll, and the battle track lands on the hit
    s = Song(152, 2, tail=2)
    s.part('brass', -17, 0, 0.25, [('hp', 120, 0.7)]).part('low', -20, 0, 0.2).part('drums', -19, 0, 0.15, rm='small').part('taiko', -20, 0, 0.25).part('cym', -23, 0, 0.3).part('xylo', -25, 0.2, 0.2)
    s.play('brass', ['tpt', 'tbn', 'horn'], seq('D4! F4 E4 G#4', vel=0.95), 0.7, maxlen=0.25)
    s.play('brass', ['tpt_sus', 'tbn_sus', 'horn_sus'], [(2, 3.6, [midi('A3'), midi('C#4'), midi('E4'), midi('A4')], 0.95)], 1.0, rel=0.1)
    s.play('xylo', 'xylo', seq('D5! F5 E5 G#5 A5!', vel=0.95), 0.8)
    s.play('low', ['cb_sus', 'tuba_sus'], [(0, 1.9, [midi('D2')], 0.9), (2, 3.6, [midi('A1')], 0.95)], 0.95, rel=0.1)
    s.play('low', 'timp_roll', [(2, 3.8, [midi('A2')], 0.8)], 1.0, check=False)
    roll(s, 'drums', 2, 6)
    s.drum('taiko', 'taiko', 'X.x.|x.x.|X...|X...|x.x.|x.xx', bars=[0])
    s.fx('cym', KIT['splash'](0.9, 0), 0, 0.8).fx('cym', KIT['swell2'](1, 0), 1.0, 0.9)
    return s


@jingle('j_boss', 4.2, cue=8 * 60 / 144)
def _():  # something heavy is coming
    s = Song(144, 2, tail=2)
    s.part('low', -16.5, 0, 0.3, [('hp', 45, 0.7)], rm='big').part('choir', -20, 0, 0.4, rm='big').part('drums', -18, 0, 0.3, rm='big').part('cym', -21, 0, 0.3).part('str', -21, 0, 0.3)
    s.play('low', ['tbn_sus', 'tuba_sus', 'horn_sus'], seq('D3! - F3! - E3! - G#3! - A3! - - - - - . .', vel=0.95), 0.92, rel=0.12)
    s.play('low', ['cb_sus', 'bsn_sus'], seq('D2! - F2! - E2! - G#2! - A2! - - - - - . .', vel=0.95), 0.92, rel=0.12)
    s.play('choir', Choir('a', attack=0.35), [(4, 3.6, [midi(n) for n in ('A3', 'C#4', 'G4', 'Bb4')], 0.95)], 1.0)
    s.play('str', ['vln_trem', 'vla_trem'], [(0, 7.6, [midi(n) for n in ('A4', 'Bb4', 'E5')], 0.75)], 1.0, check=False)
    s.drum('drums', 'taiko', 'X...|X...|X...|X...|X...|x.x.|x.x.|xxxx', bars=[0]).drum('drums', 'bdrum', 'X...|....|....|....|X...', bars=[0])
    s.fx('cym', KIT['gong'](1, 0), 0, 0.9).fx('cym', KIT['swell4'](1, 0), 0.6, 1)
    return s


@jingle('j_bigboss', 6.2, cue=8 * 60 / 96)
def _():  # the ground opens: organ, choir and drums climb the motif
    s = Song(96, 2, tail=2.5)
    s.part('organ', -19, 0, 0.35, rm='big').part('low', -17.5, 0, 0.3, rm='big').part('choir', -18.5, 0, 0.45, rm='big').part('drums', -18, 0, 0.3, rm='big').part('cym', -21, 0, 0.3)
    m = 'D3! - F3! - E3! - G#3! - A3! - - - - - - .'
    s.play('organ', 'organ', seq('D3+D4! - F3+F4! - E3+E4! - G#3+G#4! - A3+C#4+E4+A4! - - - - - - .'), 0.98, rel=0.25)
    s.play('low', ['tbn_sus', 'horn_sus'], seq(m, vel=0.95), 0.96, rel=0.2).play('low', ['cb_sus', 'tuba_sus'], seq(m, vel=0.95), 0.96, up=-12, rel=0.2)
    s.play('choir', Choir('a', attack=0.15), seq('D4+A4! - F4+A4! - E4+B4! - G#4+D5! - A4+C#5+E5! - - - - - - .', vel=0.95), 1.0)
    s.drum('drums', 'taiko', 'X...|X...|X...|X...|X..x|..x.|x.x.|xxxx', bars=[0]).drum('drums', 'bdrum', 'X...|....|....|....|X...', bars=[0])
    s.play('low', 'timp_roll', [(4, 3.7, [midi('A2')], 0.9)], 1.0, check=False)
    s.fx('cym', KIT['gong'](1, 0), 0, 0.9).fx('cym', KIT['swell4'](1, 0), 1.7, 1)
    return s


@jingle('j_clear', 4.4, cue=2.6)
def _():  # the same five notes in a major key: made it
    s = Song(126, 3, tail=2)
    s.part('brass', -18.5, 0, 0.25, [('hp', 150, 0.7)]).part('bells', -20, 0.2, 0.3).part('harp', -21, -0.2, 0.3).part('low', -21, 0, 0.2).part('drums', -23, 0, 0.2, rm='small').part('cym', -26, 0, 0.3)
    s.play('brass', ['tpt', 'cl'], seq('D4! F#4 E4 G#4 A4! . . .', vel=0.85), 0.75, maxlen=0.22)
    s.play('brass', ['tpt_sus', 'horn_sus'], [(2, 1.4, [midi(n) for n in ('D4', 'F#4', 'A4')], 0.85), (3.5, 0.4, [midi(n) for n in ('E4', 'G4', 'B4')], 0.8), (4, 2.6, [midi(n) for n in ('D4', 'F#4', 'A4', 'D5')], 0.9)], 0.95, rel=0.3)
    s.play('bells', ['glock'], seq('D6 F#6 E6 G#6 A6! . . B6 D7! . . .', vel=0.8), 1.0, maxlen=1.0)
    s.play('harp', 'harp', seq('D3 A3 D4 F#4 A4 D5 F#5 A5 D6 F#6 A6 . . .', 0.125, 0.7, at=3.0) + seq('D3+A3', at=0), 1.0, maxlen=1.6)
    s.play('low', ['cb_pizz', 'tuba'], seq('D2! . . . A2 . . A2 D2! . . .', vel=0.85), 0.8, maxlen=0.4).play('low', 'timp', seq('D3! . . . A2 . . A2 D3! . . .', vel=0.75), 1.0, maxlen=0.9)
    s.drum('drums', 'snare', 'x...|x.x.|X.x.|x.xx|X...', bars=[0], vel=0.7).fx('cym', KIT['crash'](0.8, 0), 4, 0.9)
    return s


@jingle('j_bossdown', 5.2, cue=3.6)
def _():
    s = Song(132, 3, tail=2.5)
    s.part('brass', -16.5, 0, 0.3, [('hp', 130, 0.7)], rm='big').part('choir', -21, 0, 0.4, rm='big').part('bells', -22, 0.2, 0.3).part('low', -19.5, 0, 0.25).part('drums', -19, 0, 0.25, rm='big').part('cym', -23, 0, 0.3)
    s.play('brass', ['tpt', 'tbn'], seq('D4! . D4 D4 F#4! . E4 . G#4! . G#4 .', vel=0.95), 0.7, maxlen=0.22)
    s.play('brass', ['tpt_sus', 'tbn_sus', 'horn_sus'], [(6, 1.8, [midi(n) for n in ('A3', 'E4', 'A4', 'C#5')], 0.95), (8, 3.4, [midi(n) for n in ('A3', 'D4', 'F#4', 'A4', 'D5')], 1.0)], 0.97, rel=0.35)
    s.play('choir', Choir('a', attack=0.12), [(6, 1.8, [midi(n) for n in ('A3', 'E4', 'A4', 'C#5')], 0.9), (8, 3.4, [midi(n) for n in ('D4', 'F#4', 'A4', 'D5')], 0.95)], 1.0)
    s.play('bells', 'tubular', seq('. . . . . . . . . . . . A5 - . . D6! - - - - -'), 1.0, maxlen=2.0).play('bells', 'glock', seq('D6 E6 F#6 G#6 A6 B6 C#7 D7', 0.25, 0.7, at=6), 1.0, maxlen=0.8)
    s.play('low', ['tuba', 'cb_sus'], seq('D2! . D2 D2 D2! . . . E2! . . . A1! - - . D2! - - - - -', vel=0.95), 0.9)
    s.play('low', 'timp', seq('D3! . D3 D3 D3! . . . D3! . D3 . A2! . A2 A2 D3! . . .', vel=0.85), 1.0, maxlen=1.0, check=False)
    s.drum('drums', 'bigsnare', 'X...|x.x.|X...|x...|X...|x.x.|x.xx|xxxx|X...', bars=[0], vel=0.8).drum('drums', 'taiko', 'X...|....|X...|....|X...|....|X...|....|X...', bars=[0])
    s.fx('cym', KIT['crash'](0.9, 0), 0, 0.8).fx('cym', KIT['swell2'](1, 0), 3.9, 0.9).fx('cym', KIT['crash'](1, 1), 8, 1)
    return s


@jingle('j_win', 7.4)
def _():  # the town still stands
    s = Song(132, 4, tail=2.5)
    s.part('brass', -16.5, 0, 0.28, [('hp', 130, 0.7)]).part('str', -21, 0, 0.3).part('bells', -22.5, 0.2, 0.3).part('low', -19.5, 0, 0.2).part('drums', -20, 0, 0.18, rm='small').part('cym', -24, 0, 0.3)
    s.play('brass', ['tpt', 'cl'], seq('D4! D4 F#4 E4 . G#4 A4! . . A4 B4 C#5 . D5 E5! . F#5! . . . . . . .', vel=0.9), 0.75, maxlen=0.26)
    s.play('brass', ['tbn', 'horn'], comping('D A,E D,G', 'X . x . . . X .', 'F#3', 'E4', 3, vel=0.85), 0.6, maxlen=0.22)
    s.play('brass', ['tpt_sus', 'horn_sus'], [(8, 1.9, [midi(n) for n in ('D4', 'F#4', 'A4')], 0.9), (10, 1.9, [midi(n) for n in ('E4', 'G4', 'C#5')], 0.9), (12, 3.6, [midi(n) for n in ('D4', 'F#4', 'A4', 'D5')], 1.0)], 0.96, rel=0.4)
    s.play('str', ['vln_sus', 'vla_sus'], comping('D A,E D,A7 D', 'x - - - x - - -', 'D4', 'A5', 4, vel=0.75), 0.95, rel=0.4)
    s.play('bells', 'glock', seq('D6 . F#6 E6 . G#6 A6 . . . . . . . . . F#6 A6 D7 . E6 G6 A6 C#7 D7! . . .', vel=0.8), 1.0, maxlen=0.9)
    s.play('low', ['tuba', 'cb_pizz'], seq('D2! . D2 . A2 . D2! . A1! . A1 . E2 . E2! . D2! . . . A1! . . . D2! . . . D2! . . .', vel=0.9), 0.7, maxlen=0.4)
    s.play('low', 'timp', seq('D3! . . . A2 . D3! . A2! . . . A2 . A2 . D3! . . . A2 A2 A2 A2 D3! . . . D3! . . .', vel=0.8), 1.0, maxlen=0.9, check=False)
    s.drum('drums', 'snare', 'x...|x.x.|x...|x.xx|x...|x.x.|x...|xxxx|X...|....|x.x.|xxxx|X...|....|X...', bars=[0], vel=0.8).drum('drums', 'kick', 'X...|....|X...|....|X...|....|X...|....|X...|....|X...|....|X...|....|X...', bars=[0])
    s.fx('cym', KIT['crash'](0.8, 0), 0, 0.7).fx('cym', KIT['swell2'](1, 0), 7.9, 0.8).fx('cym', KIT['crash'](1, 1), 12, 1).fx('cym', KIT['flexatone'](0.7, 2), 14, 0.5, 0.3)
    return s


@jingle('j_lose', 6.6, lufs=-17)
def _():  # the motif walks back down the stairs
    s = Song(84, 2, tail=2.5)
    s.part('ghost', -20, 0.1, 0.4, rm='big').part('wind', -18, -0.1, 0.3).part('low', -20, 0, 0.25).part('str', -22, 0, 0.35).part('fx', -25, 0, 0.3)
    s.play('ghost', Theremin(0.014, 0.25, 0.12), seq('A4! - G#4 - E4 - F4 - D4! - - - - - . .', vel=0.85), 1.0)
    s.play('wind', ['bsn', 'tbn_sus'], seq('A3! - G#3 - E3 - F3 - D3! - - - - - . .', vel=0.8), 0.9, rel=0.15)
    s.play('str', ['vla_sus', 'vc_sus'], [(0, 1.0, [midi(n) for n in ('D4', 'F4', 'A4')], 0.6), (1, 1.0, [midi(n) for n in ('D4', 'F4', 'G#4')], 0.6), (2, 2.0, [midi(n) for n in ('Bb3', 'D4', 'E4')], 0.6), (4, 3.0, [midi(n) for n in ('A3', 'D4', 'F4')], 0.7)], 1.0, rel=0.6)
    s.play('low', ['cb_pizz', 'tuba'], seq('D2! . B1 . Bb1 . A1 . D2! . . . . . . .', vel=0.85), 0.8, maxlen=0.5).play('low', 'timp', seq('. . . . . . . . D3! . D3 . D3? . . .', vel=0.7), 1.0, maxlen=1.2)
    s.fx('fx', KIT['gong'](0.6, 0), 4, 0.7).fx('fx', KIT['vibraslap'](0.8, 0), 6.5, 1, 0.3)
    return s


@jingle('j_round', 2.6, cue=4 * 60 / 114)
def _():
    s = Song(114, 1, tail=1.6)
    s.part('brass', -17, 0, 0.2, [('hp', 130, 0.7)], rm='small').part('low', -19, 0, 0.1).part('drums', -18.5, 0, 0.12, rm='small').part('cym', -24, 0, 0.2)
    s.play('brass', ['tpt', 'tbn'], seq('D4! . . D4 F4! . E4 . G#4! . . G#4 A4! . . .', 0.25, 0.95), 0.75, maxlen=0.2)
    s.play('low', Bass(520, 2400, 2.2, 0.8), seq('D2! . . D2 F2! . E2 . G#2! . . G#2 A2! - - .', 0.25, 0.95), 0.8)
    s.drum('drums', 'kick2', 'X..x|x.x.|X..x|X...', bars=[0]).drum('drums', 'snare', '....|X...|..xx|XxXX', bars=[0])
    s.fx('cym', KIT['splash'](0.9, 0), 0, 0.7).fx('cym', KIT['swell2'](0.8, 0), 0.0, 0.5)
    return s


@jingle('j_roundwon', 3.0)
def _():
    s = Song(126, 1, tail=2.4)
    s.part('brass', -16.5, 0, 0.22, [('hp', 140, 0.7)]).part('bells', -22, 0.2, 0.3).part('low', -20, 0, 0.15).part('drums', -21, 0, 0.12, rm='small').part('cym', -24, 0, 0.25)
    s.play('brass', ['tpt', 'cl'], seq('D4! F#4 E4 G#4', vel=0.9), 0.75, maxlen=0.2).play('brass', ['tpt_sus', 'tbn_sus'], [(2, 1.8, [midi(n) for n in ('A3', 'D4', 'F#4', 'A4')], 0.95)], 1, rel=0.35)
    s.play('bells', 'glock', seq('D6 F#6 E6 G#6 A6! . D7! .', vel=0.85), 1.0, maxlen=0.9).play('low', ['tuba', 'cb_pizz'], seq('D2! . A2 . D2! . . .', vel=0.9), 0.8, maxlen=0.4)
    s.drum('drums', 'snare', 'x...|x.xx|X...', bars=[0]).drum('drums', 'kick', 'X...|....|X...', bars=[0]).fx('cym', KIT['crash'](0.8, 0), 2, 0.9)
    return s


@jingle('j_roundlost', 3.0, lufs=-16.5)
def _():
    s = Song(108, 1, tail=2.2)
    s.part('brass', -17, 0, 0.25, [('hp', 90, 0.7)]).part('low', -20, 0, 0.2).part('ghost', -23, 0.1, 0.35, rm='big')
    s.play('brass', ['tbn', 'bsn'], seq('A3! G#3 E3 F3', vel=0.85), 0.85, maxlen=0.3).play('brass', ['tbn_sus', 'horn_sus'], [(2, 1.9, [midi(n) for n in ('D3', 'F3', 'B3')], 0.8)], 1, rel=0.4)
    s.play('ghost', Theremin(0.014, 0.25, 0.1), seq('A4 G#4 E4 F4 D4! - - -', vel=0.8), 1.0).play('low', ['tuba', 'cb_pizz'], seq('D2! . Bb1 . D2! . . .', vel=0.9), 0.8, maxlen=0.5).play('low', 'timp', seq('. . . . D3! . . .', vel=0.8), 1.0, maxlen=1.2)
    return s


def render_jingle(name):
    j = JINGLES[name]
    s = j['f']()
    x = s.master(s.mix(loop=False)['main'], j['lufs'], loop=False)
    return s, fade(fit(x, j['d']), 0.001, min(1.2, j['d'] * 0.4))


def render(name):
    t = TRACKS[name]
    s = t['f']()
    g = s.mix(tuple(t.get('groups', ('main',))))
    out = {}
    for k, x in g.items():
        out[k] = s.master(x, t['lufs'] if k == 'main' else t.get('layer', t['lufs'] - 3), t.get('bright', 0.0))
    return s, out


if __name__ == '__main__':
    import os

    import soundfile as sf
    d = sys.argv[1]
    os.makedirs(d, exist_ok=True)
    for n in sys.argv[2:] or [*TRACKS, *JINGLES]:
        if n in JINGLES:
            sf.write(os.path.join(d, n + '.wav'), render_jingle(n)[1], SR, subtype='FLOAT')
            continue
        s, out = render(n)
        for k, x in out.items():
            sf.write(os.path.join(d, n + ('' if k == 'main' else '_' + k) + '.wav'), x, SR, subtype='FLOAT')
