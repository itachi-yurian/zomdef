import { describe, it, expect } from 'vitest';
import { AMMO, DROP, DROPS, DROP_KINDS, PET, PETS, ZOMBIES, petDamage, rollDrop, petInfo } from '@zd/shared';
import { GameRoom } from '../src/game/GameRoom.js';
import { makeRoom, P, idle, place, give, core, zombieOf } from './gameplay.helpers.js';

const TPS = 20;
/** A room with one player on open ground next to the core, facing nothing. */
function field(mode = 'coop', n = 1, pet = 'dog') {
  const room = makeRoom(mode, n, {}, 42);
  const c = core(room, room.players.get('p0').team) ?? { x: 2400, y: 2400 };
  for (let i = 0; i < n; i++) { place(room, i, c.x + 170, c.y + i * 60); P(room, i).pet = pet; P(room, i).petCd = 0; }
  room.events.length = 0;
  return { room, p: P(room), x: c.x + 170, y: c.y };
}
const of = (room, k) => room.events.filter((e) => e.k === k);
/** A zombie that stands still and does nothing. */
const dummy = (room, type, x, y) => { const z = zombieOf(room, type, x, y, P(room).team); room.zsys.update = () => {}; return z; };

describe('loot from zombies', () => {
  it('the odds: every kind can come, rarely gold, and only sometimes', () => {
    const n = {};
    for (let i = 0; i < 1000; i++) { const k = rollDrop(i / 1000); n[k] = (n[k] ?? 0) + 1; }
    expect(Object.keys(n).sort()).toEqual([...DROP_KINDS].sort());
    expect(n.gold).toBeLessThan(50);
    expect(n.ammo).toBeGreaterThan(300);
    expect(rollDrop(0.99999)).toBeTruthy();
    const { room, p, x, y } = field('coop', 1, 'none');
    for (let i = 0; i < 400; i++) { const z = zombieOf(room, 'walker', x + 600, y, p.team); room.killZombie(z, p); }
    idle(room, 1);
    const share = of(room, 'drop').length / 400;
    expect(share).toBeGreaterThan(DROP.chance * 0.5);
    expect(share).toBeLessThan(DROP.chance * 1.6);
    expect(room.pets.drops.size).toBeLessThanOrEqual(DROP.most);
  });

  it('a boss leaves a ring of it; nothing drops when nobody killed the zombie', () => {
    const { room, p, x, y } = field('coop', 1, 'none');
    room.killZombie(zombieOf(room, 'boss', x + 500, y, p.team), p);
    expect(room.pets.drops.size).toBe(DROP.boss);
    room.pets.drops.clear();
    for (let i = 0; i < 100; i++) room.killZombie(zombieOf(room, 'brute', x + 500, y, p.team), null);
    expect(room.pets.drops.size).toBe(0);
  });

  it('you take it by walking over it, and it is gone after a while', () => {
    const { room, p, x, y } = field('coop', 1, 'none');
    give(room, 0, {});
    const wood = room.poolOf(p).res.wood;
    room.pets.drop('wood', x + 20, y);
    room.pets.drop('stone', x + 90, y);
    idle(room, 1);
    expect(room.poolOf(p).res.wood).toBe(wood + DROPS.wood.n);
    expect(of(room, 'dropx')).toEqual([expect.objectContaining({ p: 'p0', r: 'wood', n: DROPS.wood.n })]);
    expect(room.pets.drops.size).toBe(1); // the other one is out of reach
    idle(room, DROP.seconds * TPS + 2);
    expect(room.pets.drops.size).toBe(0);
    expect(of(room, 'dropx').at(-1).p).toBeUndefined();
  });

  it('what you cannot use stays where it is', () => {
    const { room, p, x, y } = field('coop', 1, 'none');
    p.health = p.maxHealth;
    p.reserve.pistol = AMMO.pistol.max;
    room.poolOf(p).slots = 0;
    for (const k of ['medkit', 'ammo', 'wood']) room.pets.drop(k, x, y);
    idle(room, 3);
    expect(room.pets.drops.size).toBe(3);
    p.health = 50;
    idle(room, 1);
    expect(p.health).toBe(50 + DROPS.medkit.n);
    p.reserve.pistol = 3;
    idle(room, 1);
    expect(p.reserve.pistol).toBe(3 + DROPS.ammo.n);
    expect([...room.pets.drops.values()].map((d) => d.d)).toEqual(['wood']);
    const gold = room.poolOf(p).res.gold;
    room.pets.drop('gold', x, y); // a full bag has room for gold
    idle(room, 1);
    expect(room.poolOf(p).res.gold).toBe(gold + DROPS.gold.n);
  });

  it('ammo fits the gun in your hand', () => {
    const { room, p, x, y } = field('coop', 1, 'none');
    p.giveWeapon('shotgun'); p.cur = 'shotgun';
    room.pets.drop('ammo', x, y);
    idle(room, 1);
    expect(p.reserve.shell).toBe(AMMO.shell.pack / 4);
    expect(of(room, 'dropx')[0]).toMatchObject({ r: 'shell', n: 3 });
  });

  it('no loot in the training match or without zombies', () => {
    for (const o of [{ mode: 'bomb' }, { mode: 'coop', tutorial: true }]) {
      const room = new GameRoom({ code: 'T', seed: 3, members: [{ id: 'p0', name: 'A' }, { id: 'p1', name: 'B' }], emit: () => {}, ...o });
      expect(room.pets.on).toBe(false);
    }
  });

  it('someone who joins later sees what lies around, and who has which pet', () => {
    const { room, x, y } = field();
    room.pets.drop('medkit', x + 700, y);
    idle(room, TPS * 5);
    const init = room.initPayload('p0');
    expect(init.drops).toEqual([[expect.any(Number), 'medkit', x + 700, y, DROP.seconds - 5]]);
    expect(init.players[0].pet).toBe('dog');
  });
});

describe('pets', () => {
  it('fetches loot nearby: it takes the time to run there and back, and nobody else can take it meanwhile', () => {
    const { room, p, x, y } = field('coop', 2, 'none');
    p.pet = 'dog'; p.petCd = 0;
    const iron = room.poolOf(p).res.iron;
    place(room, 1, x + 150, y + 400);
    const d = room.pets.drop('iron', x + 150, y);
    idle(room, 1);
    const go = of(room, 'petgo')[0];
    expect(go).toMatchObject({ p: 'p0', d: d.id });
    expect(go.t).toBeCloseTo(0.25 + 300 / PET.speed, 1);
    place(room, 1, x + 150, y); // a friend stands on it now
    idle(room, 5);
    expect(room.pets.drops.size).toBe(1);
    idle(room, Math.ceil(go.t * TPS));
    expect(room.poolOf(p).res.iron).toBe(iron + DROPS.iron.n);
    expect(of(room, 'dropx')[0]).toMatchObject({ p: 'p0', r: 'iron', pet: 1 });
  });

  it('leaves loot that is too far away, and stays home without a pet', () => {
    const far = field();
    far.room.pets.drop('wood', far.x + PET.fetch + 20, far.y);
    idle(far.room, 40);
    expect(of(far.room, 'petgo')).toHaveLength(0);
    const none = field('coop', 1, 'none');
    none.room.pets.drop('wood', none.x + 100, none.y);
    idle(none.room, 40);
    expect(of(none.room, 'petgo')).toHaveLength(0);
  });

  it('loot on the way is lost when its owner dies or leaves', () => {
    for (const how of ['die', 'leave']) {
      const { room, p, x, y } = field('coop', 2);
      P(room, 1).pet = 'none';
      room.pets.drop('wood', x + 200, y);
      idle(room, 2);
      expect(of(room, 'petgo')).toHaveLength(1);
      if (how === 'die') { p.state = 2; p.respawnLeft = 30; } else room.removePlayer('p0');
      idle(room, 40);
      expect(room.pets.drops.size).toBe(0);
      expect(of(room, 'dropx')[0].p).toBeUndefined();
    }
  });

  it('bites the nearest zombie in sight: after a moment, a little, and it holds it back', () => {
    const { room, p, x, y } = field();
    const near = dummy(room, 'walker', x + 60, y), far = dummy(room, 'walker', x + 110, y), hp = near.hp;
    idle(room, 1);
    expect(of(room, 'fx').filter((e) => e.f === 'pet')).toEqual([expect.objectContaining({ p: 'p0', z: near.id })]);
    expect(near.hp).toBe(hp);
    idle(room, Math.ceil(PET.strikeDelay * TPS) + 1);
    expect(near.hp).toBeCloseTo(hp - petDamage(near.maxHp), 5);
    expect(near.slowUntil).toBeGreaterThan(room.time);
    expect(far.hp).toBe(far.maxHp);
    expect(p.damageDealt).toBeGreaterThan(0);
    idle(room, Math.ceil(PET.strikeEvery * TPS));
    expect(near.hp).toBeCloseTo(hp - 2 * petDamage(near.maxHp), 5); // and again
  });

  it('is a small help: far weaker than a pistol, also against bosses and in late waves', () => {
    const pistol = 16 / 0.35;
    expect(petDamage(ZOMBIES.walker.hp) / PET.strikeEvery).toBeLessThan(pistol * 0.25);
    expect(petDamage(1e6)).toBe(PET.most);
    expect(PET.most / PET.strikeEvery).toBeLessThan(pistol * 0.5);
  });

  it('its kills count for its owner, without a combo', () => {
    const { room, p, x, y } = field();
    const z = dummy(room, 'walker', x + 60, y);
    z.hp = 3;
    idle(room, 12);
    expect(room.zombies.size).toBe(0);
    expect(p.kills).toBe(1);
    expect(p.combo).toBe(0);
  });

  it('does not bite through walls or what digs under the ground', () => {
    const { room, p, x, y } = field();
    const z = dummy(room, 'walker', x + 60, y);
    room.lineClear = () => false;
    idle(room, 30);
    expect(z.hp).toBe(z.maxHp);
    delete room.lineClear;
    p.petCd = 0;
    z.under = true;
    idle(room, 30);
    expect(z.hp).toBe(z.maxHp);
  });

  it('stands by you while you are down, rests while you drive, and never touches people', () => {
    const { room, p, x, y } = field('coop', 2);
    P(room, 1).pet = 'none';
    const z = dummy(room, 'walker', x + 60, y);
    p.state = 1; p.downedLeft = 30;
    idle(room, 12);
    expect(z.hp).toBeLessThan(z.maxHp);
    p.state = 0; p.vehicles = { car: 300 }; p.riding = 'car'; p.petCd = 0; z.hp = z.maxHp;
    idle(room, 30);
    expect(z.hp).toBe(z.maxHp);

    const brawl = field('brawl', 2);
    place(brawl.room, 1, brawl.x + 40, brawl.y);
    const foe = P(brawl.room, 1), hp = foe.health;
    foe.invuln = 0;
    idle(brawl.room, 60);
    expect(foe.health).toBe(hp);
  });

  it('every pet is equally strong: only their looks differ', () => {
    const hurt = (pet) => { const { room, x, y } = field('coop', 1, pet); const z = dummy(room, 'brute', x + 60, y); idle(room, 60); return z.maxHp - z.hp; };
    const each = PETS.filter((q) => petInfo(q.id)).map((q) => hurt(q.id));
    expect(each.length).toBeGreaterThan(10);
    expect(new Set(each).size).toBe(1);
    expect(each[0]).toBeGreaterThan(0);
    expect(hurt('none')).toBe(0);
  });
});
