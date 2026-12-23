import {
  CLASSES, CLASS_IDS, CLASS_LEVEL, LAST_POINT_LEVEL, PATHS, RESET_PRICE, SKILLS, TRUNK, freePoints, pathOf, skillBlocked, skillPoints, skillText, spentPoints,
} from '@zd/shared';
import { el, errorText, modal } from './dom.js';
import { icon } from './icons.js';
import { classSign } from './ClassPicker.js';

/** "1 skill point", "7 skill points" */
export const pointsText = (n, what = 'skill point') => `${n} ${what}${n === 1 ? '' : 's'}`;

const TINTS = { fight: '#ff7d62', survive: '#62d68c', loot: '#ffc64a' };
const SHUT = new Set(['level_too_low', 'other_path', 'above_empty', 'above_not_full']); // reasons that keep a skill closed even with points left

/** Why no point can go into this skill, in words. */
function reason(why, s, { skills, level }) {
  switch (why) {
    case 'level_too_low': return `Opens at level ${CLASS_LEVEL}.`;
    case 'other_path': return `You have taken the ${PATHS[s.cls].find((p) => p.id === pathOf(skills, s.cls)).name} path. A reset opens both again.`;
    case 'above_empty': return `Put a point into ${SKILLS[s.above.at(-1)].name} first.`;
    case 'above_not_full': return `Fill ${s.above.slice(0, -1).map((id) => SKILLS[id].name).join(', ')} and ${SKILLS[s.above.at(-1)].name} first.`;
    case 'no_points': return level < LAST_POINT_LEVEL ? `No points left. Level ${level + 1} brings the next one.` : 'No points left.';
    default: return '';
  }
}

/**
 * The window with the whole tree: tap a skill to read about it, and "Learn" to put a point into it.
 * `now()`: {skills, level, coins, cls} as they are at the moment; the window follows them while it is open (a new level,
 * another device). `onLearn(id)` and `onReset()` ask the server and give back {ok, error}; without `onReset` (in a match)
 * points can't be taken back. `onClass(id)`: play this class (not in a match either). `cls`: the class to show first.
 */
export function openSkills({ now, onLearn, onReset = null, onClass = null, onClose = null, cls = null }) {
  const nodes = new Map(); // skill -> its button
  let me = now(), at = null, busy = false, asking = false, said = '';
  let shown = cls ?? me.cls ?? CLASS_IDS.find((c) => pathOf(me.skills, c)) ?? CLASS_IDS[0];

  const node = (id) => {
    const s = SKILLS[id];
    const b = el('button', { class: 'sk-node', 'data-skill': id, onClick: () => pick(id) },
      el('span', { class: 'sk-pic' }, icon(s.icon)), el('b', { text: s.name }), el('span', { class: 'sk-pips', 'aria-hidden': 'true' }, Array.from({ length: s.max }, () => el('i'))));
    nodes.set(id, b);
    return b;
  };

  const head = el('div', { class: 'sk-head' });
  const signs = CLASS_IDS.map((id) => el('button', { class: 'sk-cls', 'data-cls': id, style: `--tint: ${CLASSES[id].tint}`, onClick: () => show(id) }, classSign(id), el('span', { text: CLASSES[id].name }), el('b', { class: 'sk-n' })));
  const say = el('div', { class: 'sk-say' }), fork = el('div', { class: 'sk-fork', 'aria-hidden': 'true' }, el('i'), el('i')), paths = el('div', { class: 'sk-paths' });
  const branch = el('section', { class: 'sk-branch', 'aria-label': 'Your class' }, el('div', { class: 'sk-classes', role: 'group', 'aria-label': 'Classes' }, signs), say, fork, paths);
  const map = el('div', { class: 'sk-map' },
    el('section', { class: 'sk-trunk', 'aria-label': 'For everybody' }, TRUNK.map((c) => el('div', { class: 'sk-col', style: `--tint: ${TINTS[c.id]}` }, el('h3', { text: c.name }), c.skills.map(node)))),
    branch,
    el('p', { class: 'hint sk-note', text: 'In Ranked, Versus, Brawl and Bomb everybody is equally strong: skills do nothing there.' }));
  const info = el('div', { class: 'sk-info', 'aria-live': 'polite' });
  const dlg = modal('Skill tree', [head, map, info], { bodyClass: 'sk-body', onClose: () => { clearInterval(watch); onClose?.(); } });
  dlg.overlay.firstChild.classList.add('sk-dialog');

  /** The two paths of a class (`look`: and its first skill that is open, or simply its first). */
  function show(id, look = true) {
    for (const c of CLASS_IDS) for (const p of PATHS[c]) for (const s of p.skills) nodes.delete(s);
    shown = id;
    if (look) { const all = PATHS[id].flatMap((p) => p.skills); at = all.find((s) => !skillBlocked(now().skills, s, now().level)) ?? all[0]; asking = false; said = ''; }
    branch.style.setProperty('--tint', CLASSES[id].tint);
    paths.replaceChildren(...PATHS[id].map((p) => el('div', { class: 'sk-col', 'data-path': p.id }, el('div', { class: 'sk-path' }, el('h3', {}, icon('lock'), p.name), el('small', { text: p.text })), p.skills.map(node))));
    paint();
  }

  function pick(id) { at = id; asking = false; said = ''; paint(); }

  /** Everything the way it is right now. */
  function paint() {
    me = now();
    const { skills, level, cls: mine } = me;
    at ??= [...nodes.keys()].find((id) => !skillBlocked(skills, id, level)) ?? 'sharp';
    for (const [id, b] of nodes) {
      const s = SKILLS[id], n = skills[id] ?? 0, why = skillBlocked(skills, id, level), shut = SHUT.has(why);
      b.className = ['sk-node', s.big && 'big', n && 'has', n >= s.max && 'full', !why && 'can', shut && 'shut', s.above.length && !shut && 'lit', id === at && 'on'].filter(Boolean).join(' ');
      b.setAttribute('aria-pressed', String(id === at));
      b.setAttribute('aria-label', `${s.name}, ${n} of ${s.max}`);
      [...b.lastChild.children].forEach((pip, i) => pip.classList.toggle('on', i < n));
    }
    const path = pathOf(skills, shown), open = level >= CLASS_LEVEL;
    for (const b of signs) {
      const c = b.dataset.cls, on = c === shown;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      const n = spentPoints(skills, PATHS[c].flatMap((p) => p.skills)); // (how many points this class has got)
      b.lastChild.hidden = !n; b.lastChild.textContent = String(n);
      b.setAttribute('aria-label', `${CLASSES[c].name}${c === mine ? ', your class' : ''}${n ? `, ${pointsText(n, 'point')}` : ''}`);
    }
    branch.classList.toggle('closed', !open);
    [...paths.children].forEach((col, i) => { const p = col.dataset.path; col.classList.toggle('other', !!path && p !== path); fork.children[i].className = path === p ? 'lit' : ''; });
    const name = CLASSES[shown].name;
    say.replaceChildren(el('span', {}, ...(!open ? [icon('lock'), `From level ${CLASS_LEVEL} on: two paths for your class`] : [path ? `Your ${name} path: ${PATHS[shown].find((p) => p.id === path).name}` : 'Two paths: pick one'])),
      ...(open && shown !== mine && onClass ? [el('button', { class: 'btn small', id: 'btn-play-class', onClick: () => { onClass(shown); paint(); } }, `Pick ${name}`)] : []));
    drawHead();
    drawInfo();
  }

  function drawHead() {
    const { skills, level } = me, free = freePoints(skills, level), spent = spentPoints(skills);
    head.replaceChildren(
      el('span', { class: `sk-free${free ? '' : ' none'}`, id: 'sk-free' }, icon('tree'), el('b', { text: String(free) })),
      el('span', { class: 'col' }, el('b', { text: `${free === 1 ? 'point' : 'points'} to spend` }),
        el('small', { text: level < 2 ? 'Every level gives you one' : `${spent} of ${skillPoints(level)} used${level < LAST_POINT_LEVEL ? `, next at level ${level + 1}` : ''}` })),
      ...(onReset && spent ? [el('button', { class: 'btn small', id: 'btn-reset-skills', title: `Take all points back for ${RESET_PRICE} coins`, onClick: () => { asking = true; said = ''; drawInfo(); } }, icon('refresh'), 'Reset')] : []));
  }

  /** What the chosen skill does, now and with the next point (or the question whether you really want to start over). */
  function drawInfo() {
    if (asking) { drawQuestion(); return; }
    const { skills, level, cls: mine } = me, s = SKILLS[at], n = skills[at] ?? 0, why = skillBlocked(skills, at, level);
    const line = (when, k) => el('p', {}, when ? el('em', { text: when }) : null, skillText(at, k));
    const texts = n >= s.max ? [line(s.max > 1 ? 'Now' : '', n)] : n ? [line('Now', n), line('Next', n + 1)] : s.max > 1 ? [line('1 point', 1), line(`${s.max} points`, s.max)] : [line('', 1)];
    const ways = PATHS[s.cls] ?? [], way = (its) => ways.find((p) => (p.id === s.path) === its).name;
    const hint = said || reason(why, s, me)
      || (s.cls && !why && !pathOf(skills, s.cls) ? `This takes the ${way(true)} path and closes the ${way(false)} path.` : s.cls && s.cls !== mine ? `Works when you play ${CLASSES[s.cls].name}.` : '');
    const typing = document.activeElement?.id === 'btn-learn'; // (whoever uses the keyboard stays on the button)
    info.style.setProperty('--tint', s.cls ? CLASSES[s.cls].tint : TINTS[TRUNK.find((c) => c.skills.includes(at)).id]);
    info.className = `sk-info${s.big ? ' big' : ''}`;
    info.replaceChildren(
      el('span', { class: 'sk-pic' }, icon(s.icon)),
      el('span', { class: 'sk-name' }, el('b', { text: s.name }), el('small', { text: n >= s.max ? 'Full' : `${n} of ${s.max}` })),
      el('div', { class: 'sk-text' }, texts, hint ? el('p', { class: `sk-hint${said ? ' bad' : ''}` }, icon(why && why !== 'no_points' ? 'lock' : 'info'), hint) : null),
      n < s.max ? el('button', { class: `btn primary${busy ? ' loading' : ''}`, id: 'btn-learn', disabled: !!why && !busy, onClick: learn }, 'Learn') : el('span', { class: 'sk-done' }, icon('check')));
    if (typing) info.querySelector('#btn-learn')?.focus({ preventScroll: true });
  }

  function drawQuestion() {
    const { skills, coins } = me, spent = spentPoints(skills), poor = coins < RESET_PRICE, no = () => { asking = false; drawInfo(); };
    info.className = 'sk-info ask';
    info.replaceChildren(
      el('span', { class: 'sk-pic' }, icon('refresh')),
      el('span', { class: 'sk-name' }, el('b', { text: 'Start over?' }), el('small', {}, icon('coin'), `${coins.toLocaleString()} coins`)),
      el('div', { class: 'sk-text' }, el('p', { text: poor ? `Taking your points back costs ${RESET_PRICE} coins. Matches, levels and challenges bring more.` : `You get ${spent === 1 ? 'your point' : `all ${spent} points`} back for ${RESET_PRICE} coins, and can pick other paths.` }),
        said ? el('p', { class: 'sk-hint bad' }, icon('info'), said) : null),
      el('span', { class: 'sk-acts' }, el('button', { class: 'btn', id: 'btn-reset-no', onClick: no }, poor ? 'OK' : 'Keep'),
        poor ? null : el('button', { class: `btn accent${busy ? ' loading' : ''}`, id: 'btn-reset-yes', onClick: reset }, 'Reset', icon('coin'), String(RESET_PRICE))));
  }

  /** Asks the server; what it doesn't allow is said right where you look. */
  async function ask(fn) {
    if (busy) return false;
    busy = true; said = '';
    drawInfo();
    const r = await fn().catch(() => null);
    busy = false;
    if (!r?.ok) said = errorText(r?.error ?? 'offline');
    return !!r?.ok;
  }

  async function learn() {
    const id = at;
    if (await ask(() => onLearn(id))) { const b = nodes.get(id); b?.classList.remove('got'); paint(); void b?.offsetWidth; b?.classList.add('got'); } else paint();
  }

  async function reset() {
    if (await ask(onReset)) asking = false;
    paint();
  }

  const key = () => { const { skills, level, coins, cls: c } = now(); return JSON.stringify([skills, level, coins, c]); };
  let last = key();
  const watch = setInterval(() => { const k = key(); if (k !== last && !busy) { last = k; paint(); } }, 400);
  show(shown, !!cls);
  if (cls) map.scrollTop = branch.offsetTop - 8; // (somebody who comes from the classes wants to see their class)
  return dlg;
}
