import { petInfo } from '@zd/shared';
import { dir16, row16, flip16 } from './sheets.js';
import { inks } from './dye.js';

/** PETS: a dog or a drone, baked in neutral grey and coloured like the survivors (see PETS in shared). */

/** How high the drone flies above the ground (screen units). */
export const HOVER = 26;

/** The close-up of a pet for the menus, as big as it is in the game when `size` is 1 (it is baked bigger, so it stays sharp). */
export function drawPetPicture(pen, ctx, art, it, x, y, t = 0, size = 1) {
  const sh = art.sheet('p_hero', 1), dog = it.body === 'dog', k = size / (dog ? 1.9 : 1.75);
  if (sh.ready) pen.cell(ctx, art.dye.cell(sh, sh.id(`pet/${it.body}`), inks(it.coat)), x, dog ? y : y - 8 + Math.sin(t * 3.1) * 1.2, false, 0, 0, 0, k, dog ? k * (1 + 0.012 * Math.sin(t * 3)) : k);
}

/**
 * Draw a pet standing at (x, y). `q`: {pet: id, aim, moving, gait 0…1, bite 0…1 (time left of a snap), sit, t (seconds)}.
 * A dog stands on that spot, a drone flies above it (the shadow is drawn by whoever calls this).
 */
export function drawPet(pen, ctx, art, q, x, y) {
  const it = petInfo(q.pet);
  if (!it) return;
  const d = (q._pd = dir16(q.aim, q._pd ?? -1)), row = row16(d), flip = flip16(d), ink = (q._ink = q._inkOf === it.id ? q._ink : inks(it.coat));
  q._inkOf = it.id;
  if (it.body === 'drone') {
    const sh = art.sheet('pet_drone'), kick = q.bite > 0 ? q.bite * 2.4 : 0;
    if (sh.ready) pen.cell(ctx, art.dye.cell(sh, sh.at('fly', row, Math.floor((q.t ?? 0) * 26) & 3), ink), x - Math.cos(q.aim) * kick, y - HOVER - Math.sin(q.aim) * kick + Math.sin((q.t ?? 0) * 3.1) * 1.5, flip, q.lean ?? 0);
    return;
  }
  const sh = art.sheet('pet_dog');
  if (!sh.ready) return;
  const [anim, f] = q.bite > 0 ? ['bite', Math.min(2, Math.floor((1 - q.bite) * 3))] : q.moving ? ['run', Math.floor((q.gait ?? 0) * 8) & 7] : ['sit', Math.floor((q.t ?? 0) * 5) & 3];
  pen.cell(ctx, art.dye.cell(sh, sh.at(anim, row, f), ink), x, y, flip);
}
