import { CLASSES, CLASS_IDS, CLASS_LEVEL, PATHS, pathOf, spentPoints } from '@zd/shared';
import { el, modal } from './dom.js';
import { icon } from './icons.js';

/** The class picked last, remembered on this device (the server is told, and checks the level). */
export const classStore = {
  get id() { const id = localStorage.getItem('zd.class'); return CLASS_IDS.includes(id) ? id : null; },
  set(id) { localStorage.setItem('zd.class', id); },
};

/** The sign of a class: its picture on its colour (a lock or a star while there is none). */
export const classSign = (id, none = 'star') => el('span', { class: 'cls-sign', style: `--tint: ${CLASSES[id]?.tint ?? '#8a97ad'}` }, icon(CLASSES[id]?.icon ?? none));

/** Shows your class in the menu; pressing it opens the choice. */
export function classButton({ id, cls, level, ranked = false, onClick }) {
  const open = level >= CLASS_LEVEL, c = open ? CLASSES[cls] : null;
  const text = !open ? `From level ${CLASS_LEVEL}` : ranked ? 'Not in Ranked' : c?.name ?? 'Pick one!';
  return el('button', { class: `map-btn cls-btn can${open && !ranked ? '' : ' off'}${open && !ranked && !c ? ' new' : ''}`, id, 'aria-label': `Class: ${text}`, onClick },
    classSign(open ? cls : null, open ? 'star' : 'lock'), el('span', { class: 'col' }, el('small', { text: 'Class' }), el('b', { text })));
}

/** In the lobby: what everybody plays. Your own is a button. */
export function classChip(cls, onClick = null) {
  const c = CLASSES[cls], inside = [icon(c?.icon ?? 'star'), el('span', { text: c?.name ?? 'Pick a class' })], style = `--tint: ${c?.tint ?? '#ffc233'}`;
  if (!onClick) return c ? el('span', { class: 'cls-chip', style, title: c.name }, inside) : null;
  return el('button', { class: `cls-chip can${c ? '' : ' new'}`, id: 'btn-my-class', style, title: 'Your class', 'aria-label': c ? `Your class: ${c.name}. Change` : 'Pick a class', onClick }, inside);
}

/** The window with all classes. Below the level they can be looked at, not picked. `onSkills(cls)` opens the skill tree at a class (null: there is none), `skills` is what is in it. */
export function openClasses({ cls, level, skills = {}, onPick, onSkills = null }) {
  const open = level >= CLASS_LEVEL;
  const cards = CLASS_IDS.map((id) => {
    const c = CLASSES[id], m = c.move, on = open && id === cls, path = PATHS[id].find((p) => p.id === pathOf(skills, id));
    const inside = [
      classSign(id),
      el('span', { class: 'col' },
        el('b', {}, c.name, path ? el('span', { class: 'cls-path', title: 'Your path in the skill tree' }, icon('tree'), `${path.name} ${spentPoints(skills, path.skills)}`) : null),
        el('span', { class: 'cls-line' }, el('em', { text: 'Always' }), c.text),
        el('span', { class: 'cls-line move' }, el('em', { text: m.name }), m.text, el('small', { text: ` · every ${m.cooldown}\u00a0s` }))),
      el('span', { class: 'cls-move', 'aria-hidden': 'true' }, icon(m.icon)),
    ];
    const attrs = { class: `cls-card${on ? ' on' : ''}${open ? '' : ' locked'}`, 'data-class': id, style: `--tint: ${c.tint}` };
    return open ? el('button', { ...attrs, 'aria-pressed': String(on), onClick: () => { dlg.close(); if (!on) onPick(id); } }, inside) : el('div', attrs, inside);
  });
  const dlg = modal('Choose your class', [
    el('p', { class: `cls-hint${open ? '' : ' lock'}` }, icon(open ? 'star' : 'lock'), el('span', { text: open ? 'You can change it before every match. Against players everybody has the same health, speed and damage. There are no classes in Ranked.' : `Classes open at level ${CLASS_LEVEL}. You are level ${level}: play a few more matches!` })),
    el('div', { class: 'cls-cards', role: 'group', 'aria-label': 'Classes' }, cards),
    onSkills ? el('div', { class: 'row lv-end' }, el('button', { class: 'btn small', id: 'btn-class-tree', onClick: () => { dlg.close(); onSkills(open ? cls ?? CLASS_IDS[0] : null); } }, icon('tree'), 'Skill tree')) : null,
  ], { wide: true });
  return dlg;
}
