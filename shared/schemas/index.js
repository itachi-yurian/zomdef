import { z } from 'zod';
import { USERNAME_RE, ROOM_CODE_LENGTH, ROOM_CODE_ALPHABET, BIG_MAP_TILES } from '../constants/index.js';
import { THEME_CHOICES } from '../gameConfig/themes.js';
import { CLASS_IDS } from '../gameConfig/classes.js';
import { SKILL_IDS } from '../gameConfig/skills.js';
import { GOODS_IDS } from '../gameConfig/trade.js';
import { RULES } from '../gameConfig/rules.js';
import { BLOCK_MAX, REPORT_IDS, VERDICT_IDS } from '../gameConfig/fairPlay.js';

// All client -> server payloads are validated with these schemas before use.

export const usernameSchema = z.string().trim().regex(USERNAME_RE, 'Name must be 2-16 letters, numbers, space, _ or -');
export const modeSchema = z.enum(['coop', 'homes', 'competitive', 'brawl', 'bomb']);
export const roomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH)
  .refine((s) => [...s].every((c) => ROOM_CODE_ALPHABET.includes(c)), 'Invalid room code');

/** Who somebody is, for block lists and reports: always the same letters for the same person, readable only for the server (see ProgressTokens.who). */
export const whoSchema = z.string().regex(/^[ag][a-p]{32}$/);

export const handshakeAuthSchema = z.object({
  username: usernameSchema.optional(),
  reconnectToken: z.string().length(48).regex(/^[0-9a-f]+$/).optional(),
  accessToken: z.string().max(4096).optional(), // Supabase JWT (phase 7)
  progress: z.string().max(8000).optional(), // server-signed guest progress token (opaque to the client)
  challenges: z.string().max(400).optional(), // server-signed challenge progress (opaque to the client)
  maps: z.literal(1).optional(), // this client can draw the first four worlds; without it a match stays in the forest
  worlds: z.number().int().min(0).max(99).optional(), // ...and up to this version of them all (see WORLDS_VERSION)
  pack: z.number().int().min(0).max(99).optional(), // how a match may be packed for this page (see PACKING); without it everything is written out
  rules: z.number().int().min(0).max(999).optional(), // the rules they have said yes to (see FAIR_RULES)
  blocked: z.array(whoSchema).max(BLOCK_MAX).optional(), // whom a guest has blocked (accounts have their list in the database)
});

const stageSchema = z.number().int().min(1).max(200);
const themeSchema = z.enum(THEME_CHOICES);
export const createRoomSchema = z.object({ mode: modeSchema, isPrivate: z.boolean(), stage: stageSchema.optional(), bots: z.boolean().optional(), theme: themeSchema.optional() }).strict();
export const joinRoomSchema = z.object({ code: roomCodeSchema, move: z.boolean().optional() }).strict(); // `move`: out of the lobby you are in, if the other one has a place
export const quickMatchSchema = z.object({ mode: modeSchema, ranked: z.boolean().optional(), stage: stageSchema.optional(), bots: z.boolean().optional(), theme: themeSchema.optional() }).strict();
export const listRoomsSchema = z.object({ mode: modeSchema.optional() }).strict().nullish(); // socket.io turns `undefined` into `null`
export const readySchema = z.object({ ready: z.boolean() }).strict();
export const setModeSchema = z.object({ mode: modeSchema }).strict();
export const setStageSchema = z.object({ stage: stageSchema }).strict();
export const setThemeSchema = z.object({ theme: themeSchema }).strict();
export const setBotsSchema = z.object({ n: z.number().int().min(0).max(9), skill: z.enum(['easy', 'normal', 'hard']).optional() }).strict();

export const inputSchema = z
  .object({
    seq: z.number().int().min(0).max(2 ** 31),
    mx: z.number().min(-1).max(1),
    my: z.number().min(-1).max(1),
    aim: z.number().min(-Math.PI * 2).max(Math.PI * 2),
    fire: z.boolean().optional(), // primary action held (shoot / swing / chop)
    use: z.boolean().optional(), // interact held (revive, loot, gate)
    dash: z.boolean().optional(), // dash pressed (sent for a few commands in a row; the server dashes once)
  })
  .strict();

const id = z.number().int().min(0).max(1e9);
const tile = z.number().int().min(0).max(BIG_MAP_TILES - 1);
const buildType = z.string().regex(/^[a-z_]{3,32}$/);
// One-shot gameplay requests (answered with an ack). Everything is re-validated server-side.
export const actionSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('build'), type: buildType, tx: tile, ty: tile, rot: z.number().int().min(0).max(1).optional() }).strict(),
  z.object({ t: z.literal('row'), type: buildType, at: z.array(z.tuple([tile, tile])).min(1).max(RULES.rowMost) }).strict(), // several walls or traps with one stroke
  z.object({ t: z.literal('undo'), ids: z.array(id).min(1).max(RULES.rowMost) }).strict(), // take back what you have just built
  z.object({ t: z.literal('mend') }).strict(), // repair everything of ours around here
  z.object({ t: z.literal('upgrade'), id }).strict(),
  z.object({ t: z.literal('repair'), id }).strict(),
  z.object({ t: z.literal('demolish'), id }).strict(),
  z.object({ t: z.literal('gate'), id }).strict(),
  z.object({ t: z.literal('weapon'), w: buildType }).strict(),
  z.object({ t: z.literal('reload') }).strict(),
  z.object({ t: z.literal('buy'), what: z.enum(['weapon', 'ammo', 'gear']), item: buildType }).strict(),
  z.object({ t: z.literal('star'), w: buildType }).strict(), // one more star for a gun, at a Crafting Station
  z.object({ t: z.literal('cure') }).strict(),
  z.object({ t: z.literal('bag') }).strict(),
  z.object({ t: z.literal('start'), on: z.boolean() }).strict(), // the next wave may come now (or not yet, after all)
  z.object({ t: z.literal('special'), a: z.number().min(-10).max(10).optional(), d: z.number().min(0).max(2000).optional() }).strict(), // the special move of your class (a, d: throw it in this direction, this far)
  z.object({ t: z.literal('vehicle'), what: z.enum(['buy', 'ride']), item: buildType.optional() }).strict(),
  z.object({ t: z.literal('spectate'), p: z.string().min(1).max(64) }).strict(), // while dead: whose view to watch
]);
/** The class to play from the next match on ('none': without one). */
export const classSchema = z.object({ id: z.enum(['none', ...CLASS_IDS]) }).strict();
export const skillSchema = z.object({ id: z.enum(SKILL_IDS) }).strict();
/** Typed chat: short free text, filtered by the server before anyone sees it. */
export const saySchema = z.object({ text: z.string().trim().min(1).max(80) }).strict();
export const chatSchema = z.object({ i: z.number().int().min(0).max(63) }).strict();
const lookId = z.string().regex(/^[a-z_]{2,20}$/);
export const lookSchema = z.object({
  hat: lookId, color: lookId, skin: lookId, pet: lookId.optional(), trail: lookId.optional(), name: lookId.optional(),
  gender: lookId.optional(), tone: lookId.optional(), hair: lookId.optional(), dye: lookId.optional(), // who you are (see BODY_KINDS)
}).strict();

/** A gesture or a dance (null: stop). */
export const emoteSchema = z.object({ id: lookId.nullable() }).strict();
const playerId = z.string().min(1).max(64);
/** Trading with somebody who stands next to you (see gameConfig/trade.js). */
export const tradeSchema = z.discriminatedUnion('t', [
  z.object({ t: z.literal('ask'), p: playerId }).strict(),
  z.object({ t: z.literal('answer'), p: playerId, yes: z.boolean() }).strict(),
  z.object({ t: z.literal('set'), side: z.enum(['give', 'get']), good: z.enum(GOODS_IDS), n: z.number().int().min(0).max(9999) }).strict(),
  z.object({ t: z.literal('ok'), rev: z.number().int().min(0).max(1e6), on: z.boolean() }).strict(), // yes to exactly this version of the deal
  z.object({ t: z.literal('stop') }).strict(),
]);

// ---- accounts (phase 7) --------------------------------------------------------------------------
export const clanTagSchema = z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,4}$/, 'Tag must be 2-4 letters or numbers');
export const clanCreateSchema = z.object({ name: z.string().trim().regex(/^[A-Za-z0-9 _-]{3,20}$/, 'Clan name must be 3-20 letters, numbers, space, _ or -'), tag: clanTagSchema }).strict();
export const clanJoinSchema = z.object({ tag: clanTagSchema }).strict();
export const clanBoardSchema = z.object({ sort: z.enum(['highest_wave', 'kills', 'wins', 'members']).default('highest_wave') }).strict().nullish().transform((v) => v ?? { sort: 'highest_wave' });
export const leaderboardSchema = z.object({ sort: z.enum(['kills', 'wins', 'highest_wave', 'level', 'rank_points']).default('kills') }).strict().nullish().transform((v) => v ?? { sort: 'kills' });
export const friendNameSchema = z.object({ username: usernameSchema }).strict();
export const friendInviteSchema = friendNameSchema;
export const accountNameSchema = friendNameSchema;
export const accountDeleteSchema = z.object({ sure: z.literal(true) }).strict();
export const friendDeclineSchema = z.object({ code: roomCodeSchema }).strict();
export const clanChatSchema = z.object({ text: z.string().trim().min(1).max(100) }).strict();
export const shopBuySchema = z.object({ id: lookId }).strict();
export const equipSchema = z.object({ id: z.string().regex(/^[a-z_]{2,40}$/), equipped: z.boolean() }).strict();

// ---- playing fair (see gameConfig/fairPlay.js) ----------------------------------------------------
/** Somebody in your lobby or match (`id`), or somebody with an account (`name`). */
const somebody = { id: playerId.optional(), name: usernameSchema.optional() };
const oneOf = (...keys) => [(d) => keys.filter((k) => d[k] !== undefined).length === 1, `exactly one of ${keys.join(', ')}`];
export const reportSchema = z.object({ ...somebody, clan: clanTagSchema.optional(), why: z.enum(REPORT_IDS) }).strict().refine(...oneOf('id', 'name', 'clan'));
export const blockSchema = z.object({ ...somebody, who: whoSchema.optional(), on: z.boolean() }).strict().refine(...oneOf('id', 'name', 'who')).refine((d) => !d.who || !d.on, 'blocked by name');
export const ownerCodeSchema = z.object({ code: z.string().trim().toUpperCase().min(8).max(40).regex(/^[A-Z0-9-]+$/) }).strict();
const caseId = z.string().regex(/^(?:[ag][a-p]{32}|clan-[A-Z0-9]{2,4})$/);
export const ownerListSchema = z.object({ done: z.boolean().optional() }).strict().nullish();
export const ownerActSchema = z.object({ about: caseId, verdict: z.enum(VERDICT_IDS) }).strict();
export const ownerUndoSchema = z.object({ act: z.string().max(120).regex(/^[A-Za-z0-9-]+\.(?:quiet|out|name)\.[a-z0-9]+$/) }).strict();
export const anySchema = z.any();
