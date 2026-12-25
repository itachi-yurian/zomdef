import { describe, expect, it } from 'vitest';
import config from '../vite.config.js';

const plugin = config.plugins.flat().find((p) => p.name === 'zd-service-worker');
/** The service worker that a build with these files gets. */
const build = (files) => { let out; plugin.generateBundle.call({ emitFile: (f) => { out = f.source; } }, {}, Object.fromEntries(files)); return out; };
const code = (name, c) => [name, { type: 'chunk', code: c }], file = (name, c) => [name, { type: 'asset', source: c }];
const FILES = [code('assets/index-1.js', 'play()'), file('assets/index-1.css', 'body{}'), file('assets/icons-1.webp', 'icons'), file('assets/zombies-1.webp', 'zombies'), file('assets/roar-1.mp3', 'roar')];
const version = (sw) => sw.match(/VERSION = '([0-9a-f]{10})'/)[1];

describe('the version of the page that players have on their device', () => {
  it('is the same for the same files, in whatever order they come out of the build: nobody is asked to reload for nothing', () => {
    expect(build([...FILES].reverse())).toBe(build(FILES));
    expect(build([...FILES.slice(2), ...FILES.slice(0, 2)])).toBe(build(FILES));
  });

  it('is another one as soon as anything in them is different', () => {
    const was = version(build(FILES));
    for (const i of FILES.keys()) {
      const changed = FILES.map(([name, x], k) => (k === i ? [name, { ...x, code: 'other', source: 'other' }] : [name, x]));
      expect(version(build(changed)), FILES[i][0]).not.toBe(was);
    }
    expect(version(build(FILES.slice(1)))).not.toBe(was);
  });
});
