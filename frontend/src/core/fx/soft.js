/**
 * Shapes made of light and mist, painted once at the start (white: `AssetManager.tint` colours them).
 * They are soft, so a small picture stretched large looks the same as a big one.
 */
const TAU = Math.PI * 2;

export function softShapes(canvas) {
  return {
    // a pillar of light: bright in the middle and at the foot, fading out upwards (64×128, foot at the bottom)
    beam: canvas(64, 128, (g, w, h) => {
      const across = g.createLinearGradient(0, 0, w, 0);
      for (const [t, a] of [[0, 0], [0.22, 0.16], [0.38, 0.5], [0.5, 1], [0.62, 0.5], [0.78, 0.16], [1, 0]]) across.addColorStop(t, `rgba(255,255,255,${a})`);
      g.fillStyle = across; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const up = g.createLinearGradient(0, h, 0, 0); // (the foot is soft too: it stands on the ground, it is not cut off there)
      for (const [t, a] of [[0, 0], [0.05, 0.4], [0.12, 0.92], [0.18, 1], [0.42, 0.7], [0.72, 0.27], [1, 0]]) up.addColorStop(t, `rgba(255,255,255,${a})`);
      g.fillStyle = up; g.fillRect(0, 0, w, h);
    }),
    // rays shining out of the centre
    rays: canvas(160, 160, (g) => {
      const n = 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, r = i % 2 ? 58 : 78, d = i % 2 ? 0.1 : 0.15, gr = g.createRadialGradient(80, 80, 6, 80, 80, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.32)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.beginPath(); g.moveTo(80, 80); g.lineTo(80 + Math.cos(a - d) * r, 80 + Math.sin(a - d) * r); g.lineTo(80 + Math.cos(a + d) * r, 80 + Math.sin(a + d) * r); g.fill();
      }
    }),
    // a four-pointed twinkle with a small halo (64×64)
    sparkle: canvas(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 18);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#fff';
      for (const [r, q] of [[31, 3.1], [15, 2.4]]) {
        g.beginPath();
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + (r < 20 ? TAU / 8 : 0), d = i % 2 ? q : r; g.lineTo(32 + Math.cos(a) * d, 32 + Math.sin(a) * d); }
        g.fill();
      }
    }),
    // a drifting bank of mist
    fog: canvas(256, 128, (g) => {
      for (let i = 0; i < 22; i++) {
        const x = 34 + ((i * 97) % 188), y = 40 + ((i * 53) % 48), r = 20 + ((i * 31) % 26), gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }),
    // the light of a headlamp: a cone to the right (its tip at the left edge, 128×96)
    cone: canvas(128, 96, (g) => {
      const im = g.createImageData(128, 96);
      for (let y = 0; y < 96; y++) for (let x = 0; x < 128; x++) {
        const u = (x + 0.5) / 128, v = Math.abs(y - 47.5) / (6 + u * 40), a = v < 1 ? (1 - v * v) * (1 - u) ** 1.3 * Math.min(1, u * 14) : 0, q = (y * 128 + x) * 4;
        im.data[q] = im.data[q + 1] = im.data[q + 2] = 255; im.data[q + 3] = a * 255;
      }
      g.putImageData(im, 0, 0);
    }),
    // a magic circle (256×256): two rings, a star and signs between them
    rune: canvas(256, 256, (g) => {
      g.translate(128, 128); g.strokeStyle = g.fillStyle = '#fff'; g.lineJoin = 'round';
      const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); };
      ring(122, 5); ring(112, 1.8); ring(84, 3.4); ring(28, 3);
      g.lineWidth = 3;
      for (const o of [0, TAU / 10]) { g.beginPath(); for (let i = 0; i <= 5; i++) { const a = o + (i * 2 * TAU) / 5; g.lineTo(Math.cos(a) * 84, Math.sin(a) * 84); } g.stroke(); }
      for (let i = 0; i < 12; i++) { // the signs
        g.save(); g.rotate((i / 12) * TAU); g.translate(0, -98); g.lineWidth = 3;
        g.beginPath();
        if (i % 3 === 0) { g.arc(0, 0, 6, 0, TAU); g.moveTo(0, -9); g.lineTo(0, 9); } else if (i % 3 === 1) { g.moveTo(-6, 8); g.lineTo(0, -8); g.lineTo(6, 8); g.moveTo(-4, 2); g.lineTo(4, 2); } else { g.moveTo(-6, -7); g.lineTo(6, -7); g.lineTo(-6, 7); g.lineTo(6, 7); }
        g.stroke(); g.restore();
      }
    }),
  };
}
