import { seasonal } from './seasons.js';

/**
 * EMOTES: gestures (played once or twice) and dances (they go on until you move, shoot, are hit or stop).
 * They are only for fun: whoever dances is as easy to hit as anybody who stands still. The server knows who may
 * play which one and tells everybody; the moves themselves are drawn by the client (its sheets are called e_<id>).
 *
 * `tune` is the music (or the sound of a gesture) and `beats` how many beats one round of the move takes: a dance
 * keeps time with its music, so everybody who dances the same one moves in step. `pair`: every other round is the
 * mirror image. A gesture has `secs` for one round and is played `times` times.
 */
export const EMOTES = [
  // everybody has these
  { id: 'wave', name: 'Wave', level: 1, secs: 1.7, times: 1, tune: 'hey' },
  { id: 'cheer', name: 'Cheer', level: 1, secs: 1.4, times: 2, tune: 'cheer' },
  { id: 'groove', name: 'Groove', level: 1, tune: 'funk', beats: 4 },
  // up to level 30: gestures, and something to do while you wait
  { id: 'laugh', name: 'Laugh', level: 2, secs: 1.6, times: 2, tune: 'laugh' },
  { id: 'clap', name: 'Clap', level: 4, secs: 1.5, times: 2, tune: 'claps' },
  { id: 'salute', name: 'Salute', level: 6, secs: 1.9, times: 1, tune: 'salute' },
  { id: 'shrug', name: 'Shrug', level: 8, secs: 1.9, times: 1, tune: 'hm' },
  { id: 'cry', name: 'Cry', level: 9, secs: 2, times: 2, tune: 'sob' },
  { id: 'flex', name: 'Flex', level: 11, secs: 2.4, times: 1, tune: 'flex' },
  { id: 'bow', name: 'Bow', level: 13, secs: 2.4, times: 1, tune: 'bow' },
  { id: 'sit', name: 'Take a Seat', level: 15, tune: 'lofi', beats: 4 },
  { id: 'twist', name: 'Twist', level: 18, tune: 'roll', beats: 4 },
  // the long way to level 100
  { id: 'pushups', name: 'Push-ups', level: 31, tune: 'drums', beats: 4 },
  { id: 'robot', name: 'Robot', level: 37, tune: 'electro', beats: 4 },
  { id: 'zombie_shuffle', name: 'Zombie Shuffle', level: 44, tune: 'spooky', beats: 4 },
  { id: 'squat_kicks', name: 'Squat Kicks', level: 51, tune: 'folk', beats: 4 },
  { id: 'disco', name: 'Disco', level: 57, tune: 'disco', beats: 4, pair: true },
  { id: 'juggle', name: 'Juggler', level: 64, tune: 'circus', beats: 4 },
  { id: 'kata', name: 'Kata', level: 71, tune: 'drums', beats: 8, pair: true },
  { id: 'guitar_solo', name: 'Guitar Solo', level: 77, tune: 'rock', beats: 4 },
  { id: 'pirouette', name: 'Pirouette', level: 86, tune: 'waltz', beats: 6 },
  { id: 'dj_set', name: 'DJ Set', level: 94, tune: 'electro', beats: 4 },
  { id: 'champion', name: 'Champion', level: 100, tune: 'fanfare', beats: 4, pair: true },
  // coin shop
  { id: 'popcorn', name: 'Popcorn', level: 1, price: 400, tune: 'lofi', beats: 4 },
  { id: 'maracas', name: 'Maracas', level: 1, price: 600, tune: 'latin', beats: 4 },
  { id: 'lasso', name: 'Lasso', level: 1, price: 800, tune: 'folk', beats: 4 },
  { id: 'chicken', name: 'Chicken Dance', level: 1, price: 1000, tune: 'circus', beats: 4 },
  // the last reward of every season
  ...[
    { id: 'ice_dance', name: 'Ice Dance', tune: 'waltz', beats: 6 }, { id: 'big_heart', name: 'Big Heart', tune: 'lofi', beats: 4 }, { id: 'lucky_jig', name: 'Lucky Jig', tune: 'folk', beats: 4, pair: true },
    { id: 'bunny_hop', name: 'Bunny Hop', tune: 'circus', beats: 4 }, { id: 'bee_dance', name: 'Bee Dance', tune: 'circus', beats: 4 }, { id: 'surf', name: 'Surfer', tune: 'roll', beats: 4 },
    { id: 'heave_ho', name: 'Heave-Ho', tune: 'folk', beats: 4 }, { id: 'front_crawl', name: 'Front Crawl', tune: 'roll', beats: 4 }, { id: 'rope_skip', name: 'Rope Skip', tune: 'circus', beats: 4 },
    { id: 'rattle_bones', name: 'Rattle Bones', tune: 'spooky', beats: 4 }, { id: 'rake_waltz', name: 'Rake Waltz', tune: 'waltz', beats: 6 }, { id: 'sleigh_bells', name: 'Sleigh Bells', tune: 'bells', beats: 4 },
  ].map(seasonal),
];
const BY_ID = new Map(EMOTES.map((e) => [e.id, e]));
export const emoteInfo = (id) => BY_ID.get(id) ?? null;
/** Dances go on until something ends them; everything else is a gesture and ends by itself. */
export const isDance = (e) => !!e.beats;
/** How long a gesture takes (seconds). */
export const gestureTime = (e) => e.secs * e.times;

/** Seconds between two emotes of one player. */
export const EMOTE_COOLDOWN = 0.8;
/** What nobody can do and dance on (game actions; moving, shooting, using and riding end it too). */
export const EMOTE_ENDS = new Set(['weapon', 'reload', 'build', 'special', 'vehicle']);

/** The music dances are danced to, in beats a minute. */
export const TUNES = {
  funk: 110, lofi: 84, roll: 150, drums: 96, electro: 126, spooky: 104, folk: 132, disco: 118, circus: 138, rock: 140, waltz: 144, latin: 112, fanfare: 120, bells: 126,
};
/** Seconds one round of a dance takes. */
export const danceTime = (e) => (e.beats * 60) / TUNES[e.tune];
