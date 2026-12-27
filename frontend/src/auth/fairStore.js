import { BLOCK_MAX, FAIR_RULES } from '@zd/shared';

const RULES = 'zd.rules', LIST = 'zd.blocked';
const WORD = /^[ag][a-p]{32}$/; // (anything else would make the server refuse the connection)

/** Has somebody on this device said yes to the rules of the game, the way they are now? */
export const rulesAgreed = () => Number(localStorage.getItem(RULES)) >= FAIR_RULES;
export const agreeToRules = () => localStorage.setItem(RULES, String(FAIR_RULES));

function load() {
  try { return JSON.parse(localStorage.getItem(LIST)).filter((b) => WORD.test(b?.k)).map(({ k, n, g }) => ({ k, n: String(n ?? ''), ...(g ? { g: 1 } : null) })); } catch { return []; }
}

/**
 * Whom this player has blocked: [{k: the word the server knows them by, n: the name they had, g: 1 if a guest blocked them}].
 * A guest's list lives here, and the server is told when they connect. An account's list lives in the database; here are
 * only the names that belong to it. Whom somebody has blocked as a guest goes along when they log in.
 */
export const blockStore = {
  list: load(),

  _save() { try { localStorage.setItem(LIST, JSON.stringify(this.list)); } catch { /* storage full or blocked: it holds until the page is closed */ } },

  /** What the server has to hear when we connect (nothing: undefined). */
  words(signedIn) {
    const all = this.list.filter((b) => !signedIn || b.g).map((b) => b.k).slice(0, BLOCK_MAX);
    return all.length ? all : undefined;
  },

  set(k, n, on, guest) {
    this.list = this.list.filter((b) => b.k !== k);
    if (on) this.list.unshift({ k, n, ...(guest ? { g: 1 } : null) });
    this._save();
  },

  /** The list of the account, from the server. (What could not be taken over yet stays, for the next time.) */
  sync(words) {
    const had = new Map(this.list.map((b) => [b.k, b]));
    this.list = [...words.map((k) => ({ k, n: had.get(k)?.n ?? '' })), ...this.list.filter((b) => b.g && !words.includes(b.k))];
    this._save();
  },

  /** An account by its name, as in a list where nobody has met them. */
  named(name) { const n = name.toLowerCase(); return this.list.some((b) => b.k[0] === 'a' && b.n.toLowerCase() === n); },
};
