/**
 * Small player-name filter. Names are normalised first (lower case, look-alike digits and
 * symbols to letters, separators removed, repeated letters collapsed) so "F_u_u_ck" or "5h1t"
 * are caught too. Words that are also common inside harmless words only match whole words.
 */
const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '!': 'i', '|': 'i' };
const ANYWHERE = [
  'fuck', 'fuk', 'fck', 'shit', 'cunt', 'nigger', 'nigga', 'niga', 'faggot', 'fagot', 'bitch', 'whore', 'slut',
  'retard', 'nazi', 'hitler', 'pussy', 'penis', 'vagina', 'porn', 'twat', 'bastard', 'asshole', 'dildo', 'kike', 'chink',
  'molest', 'jizz', 'wanker',
];
const WHOLE = ['ass', 'fag', 'dick', 'sex', 'cum', 'tit', 'tits', 'kys', 'spic', 'nig', 'hoe', 'cock', 'boob', 'boobs', 'anal', 'rape', 'rapist', 'raped', 'heil', 'kkk', 'semen', 'pedo', 'wank'];
const collapse = (s) => s.replace(/(.)\1+/g, '$1');
// Collapsed forms catch "fuuuck"; skip words whose collapsed form is an innocent word (nigger -> niger).
const ANY_C = ANYWHERE.filter((w) => !['nigger'].includes(w)).map(collapse);
const WHOLE_SET = new Set(WHOLE);

const leet = (s) => [...s.toLowerCase()].map((c) => LEET[c] ?? c).join('');

/** A name the way the filter reads it: "B_0_b" and "bob" are the same. */
export const plainName = (name) => collapse(leet(String(name)).replace(/[^a-z]/g, ''));

/** The name an account gets that came without one (Google, Apple, Facebook): see handle_new_user() in the database. */
export const isAutoName = (name) => /^player_[0-9a-f]{6}$/.test(name);

export function isNameAllowed(name) {
  if (typeof name !== 'string') return false;
  const base = leet(name);
  const joined = base.replace(/[^a-z]/g, '');
  const c = collapse(joined);
  if (ANYWHERE.some((w) => joined.includes(w)) || ANY_C.some((w) => c.includes(w))) return false;
  for (const tok of base.split(/[^a-z]+/)) if (tok && (WHOLE_SET.has(tok) || WHOLE_SET.has(collapse(tok)))) return false;
  return !WHOLE_SET.has(joined) && !WHOLE_SET.has(c);
}

/**
 * Typed chat filter: blocked words become stars, everything else stays as typed. Only printable
 * text survives (no control characters), trimmed to 80 characters.
 */
export function filterChat(text) {
  if (typeof text !== 'string') return '';
  const clean = text.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return clean.replace(/[^\s]+/g, (word) => (isNameAllowed(word) ? word : '*'.repeat(Math.min(8, word.length))));
}
