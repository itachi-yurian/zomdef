import { RULES, isBossWave, skippedAbilities } from '@zd/shared';
import { el } from './dom.js';

/** What a match that starts at a later wave gives you ('' for wave 1). */
export function lateStart(stage) {
  const n = skippedAbilities(stage);
  return stage > 1 ? `${RULES.latePrepSeconds / 60} min to build, materials${n ? `, ${n} abilit${n > 1 ? 'ies' : 'y'}` : ''}` : '';
}

/**
 * "Start at wave" picker: a row of the waves you have cleared, scrolling sideways when there are
 * many. Waves past your best are not offered (the server checks again anyway).
 */
export function stagePicker({ stage, max, disabled = false, onPick }) {
  const row = el('div', { class: 'stage-row', role: 'radiogroup', 'aria-label': 'Start at wave' });
  for (let n = 1; n <= max; n++) {
    row.append(el('button', {
      class: `stage-chip${n === stage ? ' on' : ''}${isBossWave(n) ? ' boss' : ''}`, role: 'radio', 'aria-checked': String(n === stage), 'data-stage': n,
      disabled, text: String(n), title: `Start at wave ${n}${isBossWave(n) ? ' (boss wave)' : ''}`, onClick: () => onPick(n),
    }));
  }
  // keep the chosen wave in view
  // (only the row scrolls: scrollIntoView would also slide the whole page sideways on a phone)
  requestAnimationFrame(() => {
    const on = row.querySelector('.on');
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2;
  });
  return row;
}
