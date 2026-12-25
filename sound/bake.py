"""
Bakes the sounds and the music into MP3 files plus snd.json.   python bake.py <out dir> [sfx] [music] [dance]
Only some of them (the rest stays as it is):   bake.py <out dir> sfx:snow,amb_snow music:snow dance:funk   (packs and loops, tracks, dances)
  packs (ui, game, world, pets, moves, emotes, jingles, and one per map: snow, desert, city, swamp, volcano): sounds one after another; a click at 50 ms shows how far a decoder shifts them
  loops (those of the helicopter: sfx:rescue) and music: one file each with extra lead-in and lead-out of the same loop, so the seam is never near the file's ends
Needs ffmpeg (FFMPEG=path) and the instruments (SND_LIB, see sampler.py).
"""
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor

import numpy as np
import soundfile as sf

import dances
import kit
import music
import sfx_combat  # noqa: F401
import sfx_creatures  # noqa: F401
import sfx_emotes  # noqa: F401
import sfx_heli  # noqa: F401
import sfx_maps  # noqa: F401
import sfx_moves  # noqa: F401
import sfx_pets  # noqa: F401
import sfx_wilds  # noqa: F401
import sfx_world  # noqa: F401
from dsp import SR, db, limit, loud, secs
from sampler import Instrument

FF = os.environ.get('FFMPEG', 'ffmpeg')
MARK = 0.05  # where the click sits
GAP = 0.06  # silence between sounds
LEAD = 0.15  # lead-in and lead-out of a loop
PACKS = ('ui', 'game', 'world', 'pets', 'moves', 'emotes', 'snow', 'desert', 'city', 'swamp', 'volcano')
QUALITY = {'ui': 4}  # the others: 5


def effect(job):
    Instrument.rewind()
    name, i = job
    s = kit.SOUNDS[name]
    x = np.asarray(kit.make(name, i), np.float64)
    x = x * (0.86 / np.max(np.abs(x)))
    if not s['loop'] and s['lufs'] > -30:  # shave the highest peaks of spiky sounds, so the quiet body stays well above the coder's noise
        x = limit(x * db(4), -1.2, 0.05, 0.0015)
    return name, i, x.astype(np.float32), loud(x, 0.4 if s['loop'] else 0.1)


def tune(name):
    Instrument.rewind()
    if name in music.JINGLES:
        x = music.render_jingle(name)[1]
        return name, {'': (x.astype(np.float32), loud(x, 1.0))}
    return name, {k: (x.astype(np.float32), loud(x, 8.0)) for k, x in music.render(name)[1].items()}


def step(name):
    Instrument.rewind()
    x = dances.render(name)[1]
    return name, x.astype(np.float32), loud(x, 8.0)


def mp3(x, path, q=4):
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        sf.write(f.name, x, SR, subtype='FLOAT')
    subprocess.run([FF, '-y', '-v', 'error', '-i', f.name, '-c:a', 'libmp3lame', '-q:a', str(q), '-write_xing', '0', '-id3v2_version', '0', '-map_metadata', '-1', path], check=True)
    os.unlink(f.name)


class Pack:
    def __init__(self, name, ch=1):
        self.name, self.ch = name, ch
        head = np.zeros((secs(0.12), ch), np.float32)
        head[secs(MARK)], head[secs(MARK) + 1] = 0.95, -0.95
        self.parts, self.at, self.n0 = [head], len(head), len(head)

    def add(self, x):
        x = x if x.ndim == 2 else x[:, None]
        row = [round(self.at / SR, 5), round(len(x) / SR, 4)]
        self.parts += [np.repeat(x, self.ch // x.shape[1], 1), np.zeros((secs(GAP), self.ch), np.float32)]
        self.at += len(x) + secs(GAP)
        return row

    def save(self, out, man):
        if self.at > self.n0:
            mp3(np.concatenate(self.parts), os.path.join(out, self.name + '.mp3'), QUALITY.get(self.name, 5))
            man['packs'][self.name] = round(self.at / SR, 3)


def loop(x, path, q):
    k = secs(LEAD)
    mp3(np.concatenate([x[-k:], x, x[:k]]), path, q)
    return round(len(x) / SR, 6)


def sfx(out, man, only=()):
    jobs = [(n, i) for n, s in kit.SOUNDS.items() for i in range(s['n']) if not only or s['pack'] in only]
    jobs.sort(key=lambda j: -(kit.SOUNDS[j[0]]['loop'] * 10 + (j[0] in ('roar', 'boom', 'boss_die')) * 5))  # long ones first
    done = {}
    with ProcessPoolExecutor(4) as ex:
        for name, i, x, lv in ex.map(effect, jobs):
            done[(name, i)] = (x, lv)
    man['s'] = {n: v for n, v in man['s'].items() if v['p'] == 'jingles' or (only and v['p'] not in only)}
    for pack in only or PACKS:
        p = Pack(pack)
        for n, s in kit.SOUNDS.items():
            if s['pack'] == pack and not s['loop']:  # all takes share one gain, so the natural differences between them stay
                g = s['lufs'] - float(np.median([done[(n, i)][1] for i in range(s['n'])]))
                man['s'][n] = {'p': pack, 'g': round(float(db(g)), 4), 'v': [p.add(done[(n, i)][0]) for i in range(s['n'])]}
        p.save(out, man)
    man['loops'] = {n: v for n, v in man['loops'].items() if only or n.startswith('dance_')}
    for n, s in kit.SOUNDS.items():
        if s['loop'] and (n, 0) in done:
            x, lv = done[(n, 0)]
            man['loops'][n] = {'g': round(float(db(s['lufs'] - lv)), 4), 'd': loop(x, os.path.join(out, n + '.mp3'), 5 if s['st'] else 4)}


def tunes(out, man, only=()):
    names = [*(only or music.TRACKS), *([] if only else music.JINGLES)]
    with ProcessPoolExecutor(4) as ex:
        done = dict(ex.map(tune, names))
    man['music'] = {n: v for n, v in man['music'].items() if only}
    for n in only or music.TRACKS:
        man['music'][n] = {'d': 0, 'g': round(float(db(-16 - done[n]['main'][1])), 4)}
        for k, (x, lv) in done[n].items():
            f = 'mus_' + n + ('' if k == 'main' else '_' + k)
            man['music'][n]['d'] = loop(x, os.path.join(out, f + '.mp3'), 5)
            if k != 'main':
                man['music'][n][k] = 1
    if only:
        return
    p = Pack('jingles', 2)
    man['s'] = {n: v for n, v in man['s'].items() if v['p'] != 'jingles'}
    for n, j in music.JINGLES.items():
        x, lv = done[n]['']
        man['s'][n] = {'p': 'jingles', 'g': round(float(db(j['lufs'] - lv)), 4), 'v': [p.add(x)], 'cue': round(j['cue'] or 0, 4)}
    p.save(out, man)


def steps(out, man, only=()):
    """The loops people dance to, as loud as the music."""
    man['loops'] = {n: v for n, v in man['loops'].items() if only or not n.startswith('dance_')}
    with ProcessPoolExecutor(4) as ex:
        for n, x, lv in ex.map(step, only or dances.DANCES):
            man['loops']['dance_' + n] = {'g': round(float(db(-16 - lv)), 4), 'd': loop(x, os.path.join(out, f'dance_{n}.mp3'), 5)}


def main():
    out, what = sys.argv[1], sys.argv[2:] or ['sfx', 'music', 'dance']
    os.makedirs(out, exist_ok=True)
    path = os.path.join(out, 'snd.json')
    man = json.load(open(path)) if os.path.exists(path) else {'mark': MARK, 'lead': LEAD, 'packs': {}, 'loops': {}, 'music': {}, 's': {}}
    for w in what:
        kind, _, only = w.partition(':')
        {'sfx': sfx, 'music': tunes, 'dance': steps}[kind](out, man, only.split(',') if only else ())
    json.dump(man, open(path, 'w'), separators=(',', ':'))
    tot = 0
    for f in sorted(os.listdir(out)):
        b = os.path.getsize(os.path.join(out, f))
        tot += b
        print('%-18s %6.1f KB' % (f, b / 1024))
    print('total %.0f KB, %d sounds, packs %s s' % (tot / 1024, len(man['s']), man['packs']))


if __name__ == '__main__':
    main()
