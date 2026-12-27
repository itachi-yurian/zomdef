/**
 * Playing fair: the rules everybody says yes to before they pick a name or write in the chat, and what players can do
 * about somebody who breaks them. The rules themselves are on a page of their own: frontend/public/rules.html.
 */

/** Which rules somebody has said yes to. Changed the page in a way that matters? One more, and everybody is asked again. */
export const FAIR_RULES = 1;
/** The game is for players of this age and up. */
export const MIN_AGE = 13;

/** What somebody can be reported for: [what it is called, what is meant]. */
export const REPORTS = {
  chat: ['Bad chat', 'Insults, threats, hate, anything sexual, private data, ads'],
  name: ['Bad name', 'The name itself is an insult, or worse'],
  cheat: ['Cheating', 'They do things that cannot be done in the game'],
  other: ['Something else', 'They spoil the game for others on purpose'],
};
export const REPORT_IDS = Object.keys(REPORTS);
/** A clan has only its name. */
export const CLAN_REPORTS = ['name'];

/** What the owner of the game can decide about somebody: [what the button says, how many days it holds (0: for good)]. */
export const VERDICTS = {
  fine: ['Nothing wrong', null],
  quiet: ['Chat off for 7 days', 7],
  mute: ['Chat off for good', 0],
  name: ['Take the name away', null],
  out: ['Never play again', 0],
};
export const VERDICT_IDS = Object.keys(VERDICTS);

/** This many different players report what somebody writes: they can't type for a day, until the owner has looked at it. */
export const AUTO_QUIET = { reports: 3, hours: 24 };
/** How many players one player can block. */
export const BLOCK_MAX = 100;
/** Reports are deleted after this many days, whether anybody has looked at them or not. */
export const REPORT_DAYS = 90;
