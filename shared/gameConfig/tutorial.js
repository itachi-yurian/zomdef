/**
 * The training match: what a new player learns, one step after the other. The server checks every step
 * (TutorialRules), the client explains it (ui/Tutorial.js). It always takes place on the same map.
 */
export const TUTORIAL = Object.freeze({
  seed: 17, // (a tree and a rock next to each other, close to home)
  steps: [
    { id: 'move' }, // walk to the marked spot
    { id: 'chop', need: 18 }, // wood, with the axe
    { id: 'mine', need: 9 }, // stone, with the pickaxe
    { id: 'build' }, // a turret
    { id: 'fight', need: 8 }, // the first wave, a gentle one
  ],
  start: { wood: 14, stone: 18, iron: 0, gold: 0 }, // with what gets gathered: just enough for a turret
  waveIn: 9, // seconds before the wave
  reward: { coins: 100, item: 'cadet' }, // given once
});
