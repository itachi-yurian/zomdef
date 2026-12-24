/**
 * HOW EACH WORLD LOOKS (what stands where and which zombie lives there is in shared: themes.js and mapGenerator.js)
 *
 *  sheets   the forest's sheets have plain names (w_nature, w_house0...); the other worlds have their own with `_<id>` behind
 *  ground   texture, a wash over it, soft tints, flat colour until the art is there; road and pavement textures and their edges
 *  decals   which little things lie about: on the road, along its edge, in the open (h, h2: two random numbers 0..1)
 *  trees    the frames of the three kinds of tree (`k` on the map object) and how many looks each has
 *  leaves   what flies when you chop a tree, brush through a bush, or walk by
 *  sky      cloud shadows, mist and glow bugs by day and night; weather while waves run and between them
 *  pond     what is in the ponds: ice, water, bog (black water you get stuck in) or lava (see PONDS in shared)
 */

const pick = (list, r) => list[Math.min(list.length - 1, (r * list.length) | 0)];

const FOREST = {
  id: 'forest', suffix: '',
  ground: { tex: 't_grass', base: '#66a83c', wash: null, tints: [['214,226,92', 0.2], ['24,104,70', 0.2], ['240,214,104', 0.14], ['16,92,54', 0.17], ['150,222,96', 0.2], ['60,140,120', 0.13]] },
  road: { tex: 't_dirt', rag: 0.24, dark: [74, 44, 22], light: [255, 236, 190], hug: [26, 62, 22] },
  stains: { tree: ['58,64,22', 0.34], rock: ['92,72,40', 0.4], wreck: ['74,58,36', 0.42], house: ['104,82,44', 0.36] },
  decals: {
    plaza: (h, h2) => `tuft${(h2 * 4) | 0}`,
    road: (h, h2) => (h < 0.02 ? `pebble${(h2 * 2) | 0}` : h < 0.028 ? `stone${(h2 * 3) | 0}` : h < 0.031 ? (h2 < 0.4 ? 'bone0' : 'stick0') : null),
    edge: (h, h2) => (h < 0.62 ? `tuft${(h2 * 4) | 0}` : null),
    // tall grass and flowers grow in patches, with open lawn between them
    open: (h, h2, tall, bloom, patch) => {
      if (h < 0.009 + tall * 0.13) return `tuft${(h2 * 4) | 0}`;
      if (h > 0.9975 - bloom * 0.075) return `flower${(patch * 4) | 0}`;
      if (h > 0.972 && h < 0.9745) return `stone${(h2 * 3) | 0}`;
      if (h > 0.968 && h < 0.971) return 'clover0';
      if (h > 0.9655 && h < 0.967) return h2 < 0.5 ? 'leaf0' : 'leaf1';
      if (h > 0.9648 && h < 0.9655) return `mush${(h2 * 2) | 0}`;
      if (h > 0.9641 && h < 0.9648) return 'stick0';
      return null;
    },
  },
  leaves: { pine: ['#4c8a3a', '#3f7d3c'], autumn: ['#e8912e', '#d9772c', '#eaa93f'], leafy: ['#7cb83e', '#8cc94c', '#68a336'] },
  falls: { autumn: 1, leafy: 1 }, bush: ['#6fb53a', '#4f9a34'],
  curtain: ['#4d7f45', '#1b2b25'], weather: { air: null, storm: 'rain' }, amb: 'amb_day', ambNight: 'amb_night',
  step: 'step_grass', dust: '#b89468',
  beyond: '#26352a', moon: [76, 92, 158], mist: '#a9c4f0', fireflies: true,
  map: { ground: '#63b544', ink: '#1f3a26', rim: '#4a8a33', road: '#d6ab74', tree: '#2f8f3f', top: '#66c04a' }, // the minimap
};

const SNOW = {
  id: 'snow', suffix: '_snow',
  ground: { tex: 't_snow', base: '#d5e2f2', wash: null, tints: [['150,184,226', 0.24], ['255,255,255', 0.3], ['176,196,232', 0.24], ['246,232,226', 0.2], ['132,170,214', 0.2], ['255,255,255', 0.26]] },
  road: { tex: 't_dirt', rag: 0.26, dark: [70, 84, 122], light: [255, 255, 255], hug: [150, 172, 208], wash: 'rgba(206,220,242,0.4)' },
  stains: { tree: ['116,140,182', 0.42], rock: ['120,142,182', 0.4], wreck: ['112,122,152', 0.46], house: ['140,152,184', 0.42] },
  pond: 'ice',
  decals: {
    plaza: (h, h2) => (h2 < 0.6 ? `mound${(h2 * 5) | 0}` : `tuft${(h2 * 4) | 0}`),
    road: (h, h2) => (h < 0.02 ? `pebble${(h2 * 2) | 0}` : h < 0.027 ? `stone${(h2 * 3) | 0}` : h < 0.031 ? (h2 < 0.4 ? 'bone0' : 'stick0') : h > 0.988 ? `print${(h2 * 2) | 0}` : null),
    edge: (h, h2) => (h < 0.2 ? `tuft${(h2 * 4) | 0}` : h < 0.3 ? `mound${(h2 * 3) | 0}` : null),
    open: (h, h2, tall, bloom) => {
      if (h < 0.004 + tall * 0.05) return `tuft${(h2 * 4) | 0}`;
      if (h > 0.9955 - bloom * 0.02) return `mound${(h2 * 3) | 0}`;
      if (h > 0.972 && h < 0.9738) return `stone${(h2 * 3) | 0}`;
      if (h > 0.969 && h < 0.9702) return `ice${(h2 * 2) | 0}`;
      if (h > 0.966 && h < 0.9672) return `cone${(h2 * 2) | 0}`;
      if (h > 0.9648 && h < 0.9655) return 'berry0';
      if (h > 0.96 && h < 0.963) return `print${(h2 * 2) | 0}`;
      if (h > 0.9641 && h < 0.9648) return 'stick0';
      return null;
    },
  },
  trees: [['pine', 2], ['frost', 2], ['bare', 2]],
  leaves: { pine: ['#3f7f6a', '#57977f', '#e6f0fb'], frost: ['#dcecfd', '#b4d2f2', '#8fb6e2'], bare: [] },
  falls: { pine: 'snow', frost: 'snow', bare: 'snow' }, bush: ['#e8f1fb', '#7fb0a0'], soil: 'snow',
  curtain: ['#7fa8d6', '#233a5c'], weather: { air: 'snow', storm: 'snow' }, amb: 'amb_snow', ambNight: 'amb_snow', music: 'snow', pack: 'snow', prints: 'rgba(96,126,176,0.5)',
  step: 'step_snow', dust: '#eef4fc',
  beyond: '#8fa3c0', moon: [98, 118, 186], mist: '#c4d8f6',
  lamps: [{ x: 12.6, h: 32, r: 165, glow: 26, color: '#ffc46a', day: 0.25 }, null],
  map: { ground: '#d3e1f3', ink: '#2c3f58', rim: '#a3b8d6', road: '#a99a90', tree: '#3f8074', top: '#f2f8ff', pond: '#86c6ee', shore: '#ffffff', roofs: ['#e9f1fb', '#dce8f7', '#f4f8fd'] },
};

const DESERT = {
  id: 'desert', suffix: '_desert',
  ground: { tex: 't_sand', base: '#e3ba74', wash: null, tints: [['255,226,150', 0.24], ['196,124,60', 0.2], ['255,240,196', 0.2], ['206,142,74', 0.2], ['240,176,96', 0.2], ['170,116,72', 0.16]] },
  road: { tex: 't_clay', rag: 0.24, dark: [112, 58, 22], light: [255, 232, 176], hug: [168, 108, 50] },
  stains: { tree: ['150,92,40', 0.36], rock: ['150,92,46', 0.42], wreck: ['124,78,42', 0.44], house: ['166,112,58', 0.4] },
  pond: 'water',
  decals: {
    plaza: (h, h2) => (h2 < 0.5 ? `mound${(h2 * 6) | 0}` : `tuft${(h2 * 4) | 0}`),
    road: (h, h2) => (h < 0.02 ? `pebble${(h2 * 2) | 0}` : h < 0.028 ? `stone${(h2 * 3) | 0}` : h < 0.031 ? (h2 < 0.6 ? 'bone0' : 'shard0') : h > 0.991 ? `crack${(h2 * 2) | 0}` : null),
    edge: (h, h2) => (h < 0.13 ? `tuft${(h2 * 4) | 0}` : h < 0.2 ? `mound${(h2 * 3) | 0}` : h < 0.25 ? `pebble${(h2 * 2) | 0}` : null),
    open: (h, h2, tall, bloom) => {
      if (h < 0.004 + tall * 0.05) return `tuft${(h2 * 4) | 0}`;
      if (h > 0.996 - bloom * 0.018) return `mound${(h2 * 3) | 0}`;
      if (h > 0.972 && h < 0.9748) return `stone${(h2 * 3) | 0}`;
      if (h > 0.969 && h < 0.9707) return `cactus${(h2 * 2) | 0}`;
      if (h > 0.966 && h < 0.9676) return `crack${(h2 * 2) | 0}`;
      if (h > 0.9648 && h < 0.9653) return 'skull0';
      if (h > 0.9641 && h < 0.9646) return 'bone0';
      if (h > 0.9634 && h < 0.9638) return 'scorpion0';
      if (h > 0.9626 && h < 0.9631) return 'shard0';
      if (h > 0.9618 && h < 0.9624) return 'stick0';
      return null;
    },
    shore: (h, h2) => (h < 0.5 ? `tuft${(h2 * 4) | 0}` : h < 0.56 ? `stone${(h2 * 3) | 0}` : null),
  },
  trees: [['cactus', 3], ['palm', 2], ['dead', 2]],
  leaves: { cactus: ['#7fae4e', '#5c8f3f'], palm: ['#6fae3a', '#95c24a', '#c9b45a'], dead: [] },
  falls: { palm: 1 }, bush: ['#c9b06a', '#a7ad5a'],
  curtain: ['#d99a55', '#5a3218'], weather: { air: 'dust', storm: 'dust' }, amb: 'amb_desert', ambNight: 'amb_desert', music: 'desert', pack: 'desert', prints: 'rgba(150,92,40,0.42)',
  step: 'step_sand', dust: '#e8c484',
  beyond: '#8a6236', moon: [104, 88, 146], mist: '#e0c4b0',
  lamps: [{ x: 0, h: 31, r: 180, glow: 30, color: '#ff9f45', day: 0.35, fire: true }, null],
  map: { ground: '#e6bd77', ink: '#4a3018', rim: '#c4935a', road: '#b87848', tree: '#5a8a38', top: '#94bf4e', pond: '#35b5b0', shore: '#a8743a', roofs: ['#d99a5e', '#c9835a', '#e2b478'] },
};

const CITY = {
  id: 'city', suffix: '_city',
  ground: { tex: 't_grass', base: '#7d8a55', wash: 'rgba(120,104,74,0.42)', tints: [['150,132,84', 0.34], ['86,82,58', 0.3], ['132,140,70', 0.26], ['106,92,70', 0.34], ['70,96,54', 0.22], ['160,146,112', 0.24]] },
  road: { tex: 't_asphalt', rag: 0.12, dark: [30, 30, 36], light: [206, 202, 190], hug: [66, 62, 54] },
  pave: { tex: 't_slabs', rag: 0.3, dark: [52, 50, 38], light: [240, 234, 212], hug: [52, 58, 30] },
  stains: { tree: ['64,66,34', 0.36], rock: ['80,76,68', 0.42], wreck: ['44,40,38', 0.44], house: ['88,82,68', 0.4] },
  decals: {
    plaza: (h, h2) => `tuft${(h2 * 2) | 0}`,
    road: (h, h2) => (h < 0.011 ? `pebble${(h2 * 2) | 0}` : h < 0.015 ? `stone${(h2 * 3) | 0}` : h < 0.024 ? `crack${(h2 * 3) | 0}` : h < 0.0285 ? `stain${(h2 * 2) | 0}`
      : h < 0.0305 ? 'glass0' : h < 0.033 ? pick(['paper0', 'can0', 'can1', 'paper1'], h2) : h < 0.0342 ? 'cover0' : h < 0.0352 ? `cone${(h2 * 2) | 0}` : null),
    edge: (h, h2) => (h < 0.07 ? `tuft${(h2 * 2) | 0}` : h < 0.105 ? pick(['paper0', 'leaf0', 'can0', 'pebble1', 'leaf1', 'bottle0'], h2) : null),
    pave: (h, h2) => (h < 0.045 ? `tuft${(h2 * 2) | 0}` : h < 0.055 ? `pebble${(h2 * 2) | 0}` : h < 0.061 ? `stone${(h2 * 3) | 0}` : h < 0.068 ? `crack${(h2 * 3) | 0}`
      : h < 0.077 ? pick(['paper0', 'paper1', 'can0', 'can1', 'bottle0', 'glass0', 'leaf0', 'leaf1'], h2) : h < 0.0785 ? 'hydrant0' : h < 0.08 ? 'cone0' : null),
    open: (h, h2, tall) => {
      if (h < 0.02 + tall * 0.14) return `tuft${(h2 * 2) | 0}`;
      if (h > 0.972 && h < 0.9762) return `stone${(h2 * 3) | 0}`;
      if (h > 0.968 && h < 0.971) return `leaf${(h2 * 2) | 0}`;
      if (h > 0.9655 && h < 0.967) return pick(['paper0', 'paper1', 'can0', 'can1', 'bottle0'], h2);
      if (h > 0.9641 && h < 0.9648) return 'bone0';
      return null;
    },
  },
  trees: [['street', 2], ['dead', 2], ['pole', 2]],
  leaves: { street: ['#8fae4a', '#c9a13e', '#6f8f3c'], dead: [], pole: [] },
  falls: { street: 1 }, bush: ['#9aa05a', '#7f8f4a'],
  curtain: ['#7c7f86', '#23262e'], weather: { air: 'ash', storm: 'rain' }, amb: 'amb_city', ambNight: 'amb_city', music: 'city', pack: 'city',
  step: 'step_grass', stepRoad: 'step_road', dust: '#a8a298',
  beyond: '#2e2e2c', moon: [76, 84, 130], mist: '#b4bcc4',
  lamps: [{ x: 18, h: 72, r: 185, glow: 24, color: '#ffdf9a' }, { x: 0, h: 65, r: 70, glow: 15, color: '#ff4a3a', day: 0.55 }],
  map: { ground: '#8b8a68', ink: '#26261f', rim: '#b4ae9c', road: '#4a4b54', tree: '#5a7238', top: '#94a64c', roofs: ['#8a8e98', '#a5785f', '#74808c'] },
};

const SWAMP = {
  id: 'swamp', suffix: '_swamp',
  ground: { tex: 't_moss', base: '#4c6246', wash: null, tints: [['132,150,70', 0.2], ['30,52,44', 0.26], ['150,132,74', 0.15], ['26,60,56', 0.2], ['112,146,72', 0.2], ['58,46,34', 0.2]] },
  road: { tex: 't_mud', rag: 0.3, dark: [34, 25, 16], light: [206, 190, 138], hug: [26, 38, 24] },
  stains: { tree: ['26,34,20', 0.42], rock: ['36,38,26', 0.42], wreck: ['38,30,20', 0.5], house: ['50,40,26', 0.42] },
  pond: 'bog',
  decals: {
    plaza: (h, h2) => (h2 < 0.35 ? `mound${(h2 * 8) | 0}` : `tuft${(h2 * 4) | 0}`),
    road: (h, h2) => (h < 0.018 ? `pebble${(h2 * 2) | 0}` : h < 0.025 ? `stone${(h2 * 3) | 0}` : h < 0.029 ? (h2 < 0.5 ? 'bone0' : 'stick0') : h > 0.9935 ? `puddle${(h2 * 2) | 0}` : null),
    edge: (h, h2) => (h < 0.42 ? `tuft${(h2 * 4) | 0}` : h < 0.47 ? `fern${(h2 * 2) | 0}` : h < 0.49 ? `mound${(h2 * 3) | 0}` : null),
    open: (h, h2, tall, bloom, patch) => {
      if (h < 0.008 + tall * 0.11) return `tuft${(h2 * 4) | 0}`;
      if (h > 0.9975 - bloom * 0.05) return patch < 0.5 ? `fern${(h2 * 2) | 0}` : `shroom${(h2 * 3) | 0}`;
      if (h > 0.972 && h < 0.9742) return `stone${(h2 * 3) | 0}`;
      if (h > 0.968 && h < 0.9702) return `puddle${(h2 * 2) | 0}`;
      if (h > 0.9655 && h < 0.9668) return `fern${(h2 * 2) | 0}`;
      if (h > 0.9648 && h < 0.9654) return 'stick0';
      if (h > 0.9641 && h < 0.9645) return 'log0';
      if (h > 0.9634 && h < 0.9638) return h2 < 0.5 ? 'skull0' : 'bone0';
      if (h > 0.9626 && h < 0.9631) return `grave${(h2 * 2) | 0}`;
      if (h > 0.9618 && h < 0.9621) return 'frog0';
      return null;
    },
    shore: (h, h2) => (h < 0.3 ? `reeds${(h2 * 2) | 0}` : h < 0.62 ? `tuft${(h2 * 4) | 0}` : h < 0.65 ? `fern${(h2 * 2) | 0}` : h < 0.664 ? 'frog0' : h < 0.68 ? 'log0' : null),
  },
  trees: [['willow', 2], ['gnarl', 2], ['shroom', 2]],
  leaves: { willow: ['#8bb35c', '#5c8a4e', '#a3b84e'], gnarl: ['#6f8a4a', '#54703c'], shroom: ['#2fa79a', '#9a55c4', '#e8dcc0'] },
  falls: { willow: 1 }, bush: ['#7f9a4a', '#5a7a3e'],
  curtain: ['#5f7a4e', '#14201c'], weather: { air: 'mist', storm: 'rain' }, amb: 'amb_swamp', ambNight: 'amb_swamp', music: 'swamp', pack: 'swamp', prints: 'rgba(30,24,14,0.4)',
  step: 'step_mud', dust: '#8b8560',
  beyond: '#141d18', moon: [62, 92, 104], mist: '#a8d8b8', fireflies: true,
  lamps: [{ x: 12.6, h: 35, r: 165, glow: 24, color: '#c8f56a', day: 0.4 }, null],
  map: { ground: '#5d7848', ink: '#17231c', rim: '#3d5236', road: '#8b7452', tree: '#35603c', top: '#86ad58', pond: '#26392c', shore: '#7f9d3d', roofs: ['#6f7a5e', '#8a7a5c', '#5f7268'] },
};

const VOLCANO = {
  id: 'volcano', suffix: '_volcano',
  ground: { tex: 't_ash', base: '#796d74', wash: null, tints: [['150,132,132', 0.2], ['52,38,48', 0.28], ['170,110,84', 0.13], ['60,46,56', 0.24], ['142,126,130', 0.2], ['96,52,46', 0.16]] },
  road: { tex: 't_basalt', rag: 0.2, dark: [24, 16, 22], light: [188, 172, 172], hug: [40, 28, 34] },
  stains: { tree: ['34,24,28', 0.44], rock: ['34,26,32', 0.44], wreck: ['26,18,22', 0.52], house: ['40,30,36', 0.42] },
  pond: 'lava',
  decals: {
    plaza: (h, h2) => (h2 < 0.6 ? `mound${(h2 * 5) | 0}` : `tuft${(h2 * 4) | 0}`),
    road: (h, h2) => (h < 0.02 ? `pebble${(h2 * 2) | 0}` : h < 0.028 ? `stone${(h2 * 3) | 0}` : h < 0.031 ? (h2 < 0.6 ? 'bone0' : 'stick0') : h > 0.993 ? `ember${(h2 * 2) | 0}` : null),
    edge: (h, h2) => (h < 0.12 ? `tuft${(h2 * 4) | 0}` : h < 0.19 ? `mound${(h2 * 3) | 0}` : h < 0.25 ? `pebble${(h2 * 2) | 0}` : h < 0.27 ? `shard${(h2 * 2) | 0}` : null),
    open: (h, h2, tall, bloom) => {
      if (h < 0.003 + tall * 0.05) return `tuft${(h2 * 4) | 0}`;
      if (h > 0.9965 - bloom * 0.018) return `mound${(h2 * 3) | 0}`;
      if (h > 0.972 && h < 0.9748) return `stone${(h2 * 3) | 0}`;
      if (h > 0.968 && h < 0.9702) return `crack${(h2 * 3) | 0}`;
      if (h > 0.9655 && h < 0.9668) return `ember${(h2 * 2) | 0}`;
      if (h > 0.9648 && h < 0.9654) return `shard${(h2 * 2) | 0}`;
      if (h > 0.9641 && h < 0.9646) return `lily${(h2 * 2) | 0}`;
      if (h > 0.9634 && h < 0.9638) return 'skull0';
      if (h > 0.9626 && h < 0.963) return 'bone0';
      if (h > 0.9618 && h < 0.9621) return 'vent0';
      if (h > 0.961 && h < 0.9613) return 'horn0';
      return null;
    },
    shore: (h, h2) => (h < 0.16 ? `stone${(h2 * 3) | 0}` : h < 0.24 ? `pebble${(h2 * 2) | 0}` : h < 0.32 ? `shard${(h2 * 2) | 0}` : h < 0.38 ? `ember${(h2 * 2) | 0}` : null),
  },
  trees: [['char', 2], ['ember', 2], ['thorn', 2]],
  leaves: { char: ['#3a2c30', '#ff8a2a'], ember: ['#ec7a2e', '#c03a2c', '#e0563e'], thorn: ['#3f3440', '#5a4a58'] },
  falls: { ember: 1 }, bush: ['#c0463a', '#6a3436'], soil: 'smoke',
  curtain: ['#a8482c', '#1c1216'], weather: { air: 'embers', storm: 'ash' }, amb: 'amb_volcano', ambNight: 'amb_volcano', music: 'volcano', pack: 'volcano', prints: 'rgba(34,24,30,0.4)',
  step: 'step_ash', dust: '#a0929a',
  beyond: '#1a1216', moon: [112, 84, 116], mist: '#c08a7c',
  lamps: [{ x: 0, h: 40, r: 185, glow: 30, color: '#ff8a3a', day: 0.35, fire: true }, null],
  map: { ground: '#7c6d72', ink: '#1f1519', rim: '#4a3a42', road: '#4b4049', tree: '#54313a', top: '#e0663a', pond: '#ff7a1f', shore: '#3a1d1c', roofs: ['#5d525c', '#7a4a3e', '#6d6068'] },
};

export const WORLDS = { forest: FOREST, snow: SNOW, desert: DESERT, city: CITY, swamp: SWAMP, volcano: VOLCANO };
/** The texture of a world's ponds. (The water of an oasis is painted without one.) */
export const pondTex = (w) => ({ ice: 't_ice', bog: 't_bog', lava: 't_lava' })[w.pond] ?? null;
export const worldOf = (theme) => WORLDS[theme] ?? FOREST;

/** The frame of a tree and of its stump: { canopy, trunk, kind, stump }. */
export function treeLook(world, o) {
  if (!world.trees) { // the forest: by the object's number, as it has always been
    const kind = o.id % 13 === 0 ? 'autumn' : o.id % 3 === 0 ? 'pine' : 'leafy', trunk = kind === 'pine' ? 'pine' : 'leafy';
    return { kind, canopy: `canopy/${kind}${o.variant % (kind === 'leafy' ? 3 : 2)}`, trunk: `trunk/${trunk}`, stump: trunk === 'pine' ? 'tree/pine0' : `tree/leafy${o.id % 2}` };
  }
  const [kind, looks] = world.trees[o.k ?? (o.id % 5 < 3 ? 0 : o.id % 5 === 3 ? 1 : 2)];
  return { kind, canopy: `canopy/${kind}${o.variant % looks}`, trunk: `trunk/${kind}`, stump: `tree/${kind}0` };
}

/** The sheets a match in this world needs besides the ones every match has. */
export function worldSheets(theme, { houses = true, arena = false } = {}) {
  const w = worldOf(theme), s = w.suffix;
  const tex = [w.ground.tex, w.road.tex, w.pave?.tex, pondTex(w)].filter(Boolean);
  return [...new Set([...tex, `w_nature${s}`, `w_left${s}`, `w_decal${s}`, `w_big${s}`, ...(arena ? [] : [`w_plaza${s}`]), ...(houses ? [0, 1, 2].map((i) => `w_house${i}${s}`) : [])])];
}
