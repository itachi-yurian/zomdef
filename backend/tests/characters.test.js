import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import {
  BODY_KINDS, GENDERS, TONES, HAIRS, DYES, HATS, LOOK_KINDS, bodyOf, randomBody, hairsFor, sanitizeLook, botRoster, createRng,
} from '@zd/shared';
import { lookSchema } from '@zd/shared/schemas';
import { startServer, TestClient } from './helpers.js';
import { botMembers } from '../src/game/bots/roster.js';
import { faceFor } from '../../frontend/src/entities/Player.js';
import { FULL_HATS, hairSprite } from '../../frontend/src/core/art/looks.js';

const CLOTHES = { hat: 'none', color: 'auto', skin: 'none' };
const BARE = { pet: 'none', trail: 'none', name: 'none' };
const ME = { gender: 'woman', tone: 'cocoa', hair: 'curly', dye: 'ginger' };
const valid = (b) => Object.keys(BODY_KINDS).every((k) => BODY_KINDS[k].some((it) => it.id === b[k]));

describe('who you are (gender, skin tone, hair)', () => {
  it('every choice can be sent, and none has the id of another in its list', () => {
    for (const [kind, list] of Object.entries(BODY_KINDS)) {
      expect(new Set(list.map((it) => it.id)).size, kind).toBe(list.length);
      for (const it of list) expect(lookSchema.safeParse({ ...CLOTHES, [kind]: it.id }).success, it.id).toBe(true);
    }
    expect(GENDERS.length).toBe(2);
    expect(TONES.length).toBeGreaterThanOrEqual(8);
    for (const it of [...TONES, ...DYES]) expect(it.value).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('is free for everybody, and only what exists is kept', () => {
    expect(sanitizeLook({ ...CLOTHES, ...ME }, 1)).toEqual({ ...CLOTHES, ...BARE, ...ME });
    expect(sanitizeLook({ ...CLOTHES, gender: 'robot', tone: 'cocoa', hair: '__proto__', dye: 7 }, 99, 99, true)).toEqual({ ...CLOTHES, ...BARE, tone: 'cocoa' });
    expect(bodyOf(null)).toEqual({});
    expect(Object.keys(LOOK_KINDS)).toEqual(['hat', 'color', 'skin', 'pet', 'trail', 'name']); // nothing of it is unlocked, sold or given
  });

  it('whoever has not chosen gets a character by chance that keeps what they did choose', () => {
    const rand = createRng(5).next, seen = { gender: new Set(), tone: new Set(), hair: new Set(), dye: new Set() };
    for (let i = 0; i < 400; i++) {
      const b = randomBody(rand);
      expect(valid(b)).toBe(true);
      const h = HAIRS.find((x) => x.id === b.hair), d = DYES.find((x) => x.id === b.dye);
      expect((h.for ?? b.gender) === b.gender && !h.rare && !d.rare).toBe(true);
      for (const k in seen) seen[k].add(b[k]);
    }
    expect(seen.gender.size).toBe(2);
    expect(seen.tone.size).toBe(TONES.length);
    expect(randomBody(() => 0.999, { gender: 'woman', hair: 'beard' })).toMatchObject({ gender: 'woman', hair: 'beard' });
    expect(valid(randomBody(() => 1))).toBe(true);
  });

  it('lists the hairdos that go best with a gender first, but all of them', () => {
    expect(hairsFor('man')[0].id).toBe('short');
    expect(hairsFor('woman')[0].id).toBe('long');
    for (const g of ['man', 'woman']) expect(new Set(hairsFor(g))).toEqual(new Set(HAIRS));
  });

  it('there is a picture for every face and hairdo, with and without a hat that presses it flat', () => {
    for (const tier of ['h', 'l']) {
      const sheets = JSON.parse(readFileSync(new URL(`../../frontend/src/assets/art/${tier}.json`, import.meta.url)));
      const { p_head: head, p_hero: hero } = sheets.sheets ?? sheets;
      const small = head.a.map(([name]) => name), big = new Set(hero.n);
      for (const f of ['brave', 'brave_f', 'dizzy', 'zombie']) { expect(small).toContain(f); expect(big.has(`head/${f}`)).toBe(true); }
      for (const { id } of HAIRS) for (const flat of [false, true]) {
        const s = hairSprite(id, flat);
        if (id === 'bald') { expect(s).toBe(''); continue; }
        expect(small, `${id} ${flat}`).toContain(s);
        expect(big.has(`hair/${s}`), `${id} ${flat}`).toBe(true);
      }
    }
    for (const h of FULL_HATS) expect(HATS.some((x) => x.id === h)).toBe(true);
    expect(hairSprite('beard', true)).toBe('beard_under'); // a hat does not shave you
  });

  it('a face shows what was chosen; what is unknown comes with the seat', () => {
    expect(faceFor(3, ME)).toEqual({ hair: '#d3702f', skin: '#6f4630', style: 'curly', woman: true });
    const old = faceFor(3);
    expect(old).toEqual(faceFor(3, { skin: 'gold', hair: 'nonsense' }));
    expect(old.woman).toBe(false);
    expect(faceFor(3, { tone: 'cocoa' })).toEqual({ ...old, skin: '#6f4630' });
  });

  it('bots have one too, the same in the lobby and in the match', () => {
    const lobby = botRoster('ABCDEF', 9), match = botMembers('ABCDEF', 9, 77);
    for (const [i, b] of lobby.entries()) { expect(valid(b.look)).toBe(true); expect(match[i].look).toMatchObject(b.look); }
    expect(new Set(lobby.map((b) => b.look.gender)).size).toBe(2);
    expect(botRoster('ABCDEF', 3)).toEqual(lobby.slice(0, 3)); // one more bot does not change the others
  });
});

describe('who you are, over the network', () => {
  let server;
  const clients = [];
  beforeAll(async () => { server = await startServer(); });
  afterAll(async () => { await server.close(); });
  afterEach(() => { for (const c of clients.splice(0)) c.close(); });
  const join = async (name) => { const c = await TestClient.connect(server.url, name); clients.push(c); return c; };

  it('the others in the lobby see it, also when it changes there, and so does the match', async () => {
    const a = await join('Ann'), b = await join('Ben');
    expect(await a.call('look:set', { ...CLOTHES, ...ME })).toMatchObject({ ok: true, look: ME });
    const { room } = await a.call('lobby:create', { mode: 'coop', isPrivate: true });
    expect(room.members[0].look).toMatchObject(ME);
    const r = await b.call('lobby:join', { code: room.code });
    expect(r.room.members.find((m) => m.id === a.session.id).look).toMatchObject(ME);
    expect(r.room.members.find((m) => m.id === b.session.id).look).toBeUndefined(); // (an old version of the game says nothing)

    const seen = a.waitFor('room:state', (st) => st.members.some((m) => m.id === b.session.id && m.look?.hair === 'beard'));
    await b.call('look:set', { ...CLOTHES, gender: 'man', tone: 'light', hair: 'beard', dye: 'black' });
    await seen;

    await b.call('lobby:ready', { ready: true });
    await a.call('lobby:start');
    const init = await b.waitFor('match:init');
    expect(init.players.find((p) => p.id === a.session.id)).toMatchObject({ ...ME, skin: 'none' });
    expect(init.players.find((p) => p.id === b.session.id)).toMatchObject({ gender: 'man', tone: 'light', hair: 'beard', dye: 'black' });
  });

  it('refuses what is not a look at all, and leaves out what does not exist', async () => {
    const a = await join('Cat');
    expect((await a.call('look:set', { ...CLOTHES, tone: { $ne: 1 } })).error).toBe('invalid_request');
    expect((await a.call('look:set', { ...CLOTHES, shoes: 'red' })).error).toBe('invalid_request');
    expect((await a.call('look:set', { ...CLOTHES, tone: 'plaid', gender: 'woman' })).look).toEqual({ ...CLOTHES, ...BARE, gender: 'woman' });
  });
});
