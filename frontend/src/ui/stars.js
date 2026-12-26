import { MAX_STARS } from '@zd/shared';
import { el } from './dom.js';

/** The stars of a gun (see shared/gunStars). `all`: the ones it has not got yet, too, but dark. `fresh`: the last one has only just been added. */
export function starRow(n, { all = false, fresh = false } = {}) {
  return el('span', { class: 'stars', role: 'img', 'aria-label': `${n} of ${MAX_STARS} stars` },
    Array.from({ length: all ? MAX_STARS : n }, (_, i) => el('i', { class: i >= n ? 'off' : fresh && i === n - 1 ? 'fresh' : '' })));
}
