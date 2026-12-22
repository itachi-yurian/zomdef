import { GameRoom } from '../src/game/GameRoom.js';
import { TILE_SIZE, MAP_TILES } from '@zd/shared';

/** `who`: more about each player, such as [{ cls: 'medic' }, { xp: 5600 }]. */
export function makeRoom(mode = 'coop', n = 2, config = {}, seed = 42, who = [], opts = {}) {
  const events = [];
  const room = new GameRoom({
    code: 'TEST22', mode, seed, config: { firstPrepSeconds: 9999, prepSeconds: 9999, ease: {}, ...config }, // (the plain numbers; co-op's easing has its own tests)
    members: Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}`, ...who[i] })),
    ...opts,
    emit: (ev, payload) => { if (ev === 'match:events') events.push(...payload); else events.push({ k: ev, payload }); },
  });
  room.events = events;
  return room;
}
export const P = (room, i = 0) => room.players.get(`p${i}`);
export const seqs = new Map();
/** Enqueue one command and run one tick. */
export function step(room, id, cmd = {}) {
  const key = room.code + room.seed + id;
  const seq = (seqs.get(key) ?? room.players.get(id)?.lastReceivedSeq ?? -1) + 1;
  seqs.set(key, seq);
  room.handleInput(id, { seq, mx: 0, my: 0, aim: 0, ...cmd });
  room.tick();
}
export const run = (room, ticks, id = 'p0', cmd = {}) => { for (let i = 0; i < ticks; i++) step(room, id, cmd); };
export const idle = (room, ticks) => { for (let i = 0; i < ticks; i++) room.tick(); };
export const place = (room, i, x, y) => { const p = P(room, i); p.x = x; p.y = y; };
/** Tile of the world position. */
export const tile = (v) => Math.floor(v / TILE_SIZE);
/** Test helper: put resources straight into a player's bag (and make the bag big enough to hold them). */
export const give = (room, i, res) => { const pool = room.poolOf(P(room, i)); pool.slots = Math.max(pool.slots, 999); for (const [k, v] of Object.entries(res)) pool.res[k] += v; };
export const core = (room, team = 'coop') => room.buildings.coreOf(team);
/** A walkable open spot near the base: east of the core. */
export const BASE_TILE = { tx: MAP_TILES / 2 + 6, ty: MAP_TILES / 2 };
export const act = (room, i, a) => room.handleAction(`p${i}`, a);
export const zombieOf = (room, type, x, y, team = 'coop', opts) => room.zsys.spawn(type, team, x, y, opts);
