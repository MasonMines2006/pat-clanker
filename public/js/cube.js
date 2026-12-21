/*
 * cube.js — Cube counting.
 * A stack of cubes is painted on every exposed side EXCEPT the bottom (it sits on the floor).
 * Question: how many cubes have exactly k painted sides? Answers are always 1–5 cubes, as on the DAT.
 *
 * Heights never increase toward the viewer, so every column top is visible and the figure is
 * unambiguous (hidden cubes only exist to hold up visible ones).
 */
(function (P) {
  'use strict';
  const U = P.U;
  const SIZE = { easy: [3, 3, 3], medium: [4, 3, 4], hard: [4, 4, 5] }; // [width, depth, max height]

  function heights(X, Y, H, diff) {
    const h = U.range(X).map(() => []);
    for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) {
      const lim = Math.min(x ? h[x - 1][y] : H, y ? h[x][y - 1] : H);
      let v = lim - (Math.random() < 0.45 ? 0 : U.randInt(1, diff === 'hard' ? 2 : 1));
      if (x + y > 1 && Math.random() < (diff === 'easy' ? 0.05 : 0.12)) v = 0; // occasional gap
      h[x][y] = Math.max(0, v);
    }
    h[0][0] = H;
    return h;
  }

  // Painted sides of the cube at (x,y,z): top if nothing above, each side if no neighbour there.
  function painted(h, x, y, z) {
    const col = (a, b) => (h[a] && h[a][b] !== undefined ? h[a][b] : 0);
    let n = z === h[x][y] - 1 ? 1 : 0;
    for (const [a, b] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (col(a, b) <= z) n++;
    return n;
  }

  function build(diff) {
    let [X, Y, H] = SIZE[diff];
    if (Math.random() < 0.5) [X, Y] = [Y, X];
    const h = heights(X, Y, H, diff);
    const vox = new U.Vox(X, Y, H);
    const tally = [0, 0, 0, 0, 0, 0];
    const faces = {};
    for (let x = 0; x < X; x++) for (let y = 0; y < Y; y++) for (let z = 0; z < h[x][y]; z++) {
      vox.set(x, y, z, 1);
      const n = painted(h, x, y, z);
      faces[[x, y, z].join()] = n;
      tally[n]++;
    }
    if (vox.count() < 8) return null;
    const ks = [1, 2, 3, 4, 5].filter((k) => tally[k] >= 1 && tally[k] <= 5);
    if (!ks.length) return null;
    return { vox, tally, faces, k: U.pick(ks) };
  }

  const HL = ['var(--hx)', 'var(--hy)', 'var(--hz)'];
  const WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];

  P.gen.cube = function (diff) {
    const b = U.retry(() => build(diff));
    const figure = `<div class="solo">${U.isoSvg(b.vox, { mode: 'cube', unit: 30 })}</div>`;
    const choices = [1, 2, 3, 4, 5].map((n) => (n === 1 ? '1 cube' : n + ' cubes'));
    const marked = U.isoSvg(b.vox, { mode: 'cube', unit: 24, fill: (x, y, z, a) => (b.faces[[x, y, z].join()] === b.k ? HL[a] : null) });
    const max = Math.max(...b.tally);
    const explain = `<p><b>${b.tally[b.k]}</b> (highlighted). Some may be hidden.</p>` +
      `<div class="split"><div class="solo sm">${marked}</div><div class="bars">${b.tally.map((n, k) => `<div class="bar${k === b.k ? ' on' : ''}"><span>${k} side${k === 1 ? "" : "s"}</span><i style="width:${max ? (n / max) * 100 : 0}%"></i><b>${n}</b></div>`).join('')}</div></div>` +
      `<p class="tip">Count the top and open sides. Never the bottom.</p>`;
    return {
      prompt: `How many cubes have exactly <b>${WORDS[b.k]}</b> painted side${b.k === 1 ? '' : 's'}? Bottoms aren't painted.`,
      figure, choices, answer: b.tally[b.k] - 1, explain, kind: 'text',
      meta: { vox: b.vox, k: b.k }, // used by tests
    };
  };
})(window.PAT);
