// Global constants shared by client and server. Changing these changes the simulation
// for both sides, which is exactly what we want (single source of truth).

export const TILE_SIZE = 32;
/** The small map (Brawl, Bomb, the training match) has this many tiles on each side... */
export const MAP_TILES = 150;
export const WORLD_SIZE = TILE_SIZE * MAP_TILES; // 4800
/** ...and the big one, with the small one in its middle, this many: ten times the ground. A map knows its own (`n`, `size`). */
export const BIG_MAP_TILES = 480;

export const TICK_RATE = 20; // server simulation ticks per second
export const TICK_MS = 1000 / TICK_RATE;
export const TICK_DT = 1 / TICK_RATE;

export const PLAYER = Object.freeze({
  radius: 12,
  speed: 170, // world units / second
  maxHealth: 100,
});

export const GAME_MODES = Object.freeze({
  COOP: 'coop',
  COMPETITIVE: 'competitive',
  HOMES: 'homes',
  BRAWL: 'brawl',
  BOMB: 'bomb',
});

// Capacity / minimum players to start per mode. `short` is the name on buttons; `desc` the line under it.
export const MODE_RULES = Object.freeze({
  coop: { min: 1, max: 6, label: 'Cooperative Survival', short: 'Co-op', desc: '1–6 players · hold your base, escape by helicopter', icon: 'shield' },
  homes: { min: 1, max: 6, label: 'Home Defense', short: 'Homes', desc: '1–6 players · guard your own house, escape by helicopter', icon: 'home' },
  competitive: { min: 2, max: 6, label: 'Competitive Survival', short: 'Versus', desc: '2–6 players · last base standing', icon: 'swords' },
  brawl: { min: 2, max: 8, label: 'Zombie Brawl', short: 'Brawl', desc: '2–8 players · fight everyone and the zombies, most points wins', icon: 'skull' },
  bomb: { min: 2, max: 10, label: 'Bomb Defusal', short: 'Bomb', desc: '2–10 players · no zombies, attackers vs defenders', icon: 'bomb' },
});
/** Modes with zombies in them (infection, waves, building...). */
export const ZOMBIE_MODES = new Set(['coop', 'homes', 'competitive', 'brawl']);

export const ROOM_STATUS = Object.freeze({ LOBBY: 'lobby', STARTING: 'starting', PLAYING: 'playing', ENDED: 'ended' }); // (starting: its land is being made, while others are playing)

export const NET = Object.freeze({
  // Max unprocessed movement commands the server keeps per player.
  maxInputQueue: 6,
  // Seconds a disconnected player may come back before being removed.
  reconnectGraceMs: 30000,
  // ...and in a lobby among friends: long enough to send the invite link from another app and wait for them.
  lobbyGraceMs: 10 * 60e3,
  // Client renders remote entities this far in the past (interpolation buffer).
  interpDelayMs: 100,
});

export const PLAYER_COLORS = ['#ff5a5f', '#3ea6ff', '#ffc233', '#7bd957', '#c77dff', '#ff8c42'];

export const USERNAME_RE = /^[A-Za-z0-9 _-]{2,16}$/;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
export const ROOM_CODE_LENGTH = 6;
