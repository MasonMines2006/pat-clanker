/*
 * keyhole.js — Keyholes (apertures).
 * Which opening could the 3-D object pass completely through, moving in a straight line?
 * The right opening is exactly one of the object's silhouettes (front, side or top), possibly turned.
 * Wrong openings are that silhouette with 1–2 squares (or half-squares, for sloped objects) added,
 * removed or turned, checked so they never match ANY silhouette of the object, in any rotation or flip.
 */
(function (P) {
  'use strict';
  const U = P.U;

  const silhouette = (vox, view) => U.orthoLines(vox, view).sil;

  // Change the shape a little: add or remove one square on its edge. With halves = true
  // (objects with slopes) also add, remove or turn a half-square, the near-identical trap.
  // Shapes are quarter masks (see shape2d.js); the checks after this keep only valid ones.
  function mutate(g, times, halves) {
    const N = g.length;
    let h = g.map((c) => c.slice());
    for (let t = 0; t < times; t++) {
      const at = (u, w) => (h[u] && h[u][w]) || 0; // outside the grid counts as empty
      const opts = [];
      for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) {
        const m = h[u][w];
        const nbs = [at(u + 1, w), at(u - 1, w), at(u, w + 1), at(u, w - 1)];
        const onEdge = nbs.some((n) => n !== U.FULL), touches = nbs.some((n) => n !== 0);
        const to = [];
        if (m === U.FULL && onEdge) to.push(0, ...(halves ? U.HALVES : [])); // remove or bevel an edge square
        if (m === 0 && touches) to.push(U.FULL, ...(halves ? U.HALVES : [])); // add a square or a half
        if (m !== 0 && m !== U.FULL) to.push(0, U.FULL, ...U.HALVES.filter((x) => x !== m)); // change a half
        to.forEach((x) => opts.push([u, w, x]));
      }
      const [u, w, x] = U.pick(opts);
      h = h.map((c, a) => c.map((v, b) => (a === u && b === w ? x : v)));
    }
    return h;
  }

  function build(diff) {
    const N = diff === 'easy' ? 4 : 5;
    // Medium/hard objects often get 45° slopes. The 3-D picture looks from (+x,+y,+z).
    const sloped = diff !== 'easy' && Math.random() < (diff === 'hard' ? 0.8 : 0.5);
    const slope = sloped ? { view: [1, 1, 1], count: diff === 'hard' ? U.randInt(2, 3) : U.randInt(1, 2) } : null;
    const obj = U.blockObject(N, diff !== 'easy' && Math.random() < 0.6, false, slope);
    if (!obj.connected() || obj.count() < N * 2) return null;
    if (sloped && !obj.hasSlope()) return null;
    const views = { front: silhouette(obj, 'front'), side: silhouette(obj, 'end'), top: silhouette(obj, 'top') };
    const names = Object.keys(views).filter((k) => U.gridCount(views[k]) < N * N); // skip plain squares
    if (names.length < 2) return null;
    // With slopes, usually ask for the view that shows them: the hardest outline to match.
    const slanted = names.filter((k) => U.hasHalf(views[k]));
    const which = slanted.length && Math.random() < 0.7 ? U.pick(slanted) : U.pick(names);
    const correct = views[which];
    const banned = new Set(Object.values(views).map(U.canonKey));
    const wrong = [];
    for (let t = 0; t < 300 && wrong.length < 4; t++) {
      const times = diff === 'easy' ? 2 : diff === 'medium' ? U.randInt(1, 2) : 1;
      const m = mutate(correct, times, obj.hasSlope());
      const ck = U.canonKey(m);
      if (banned.has(ck) || !U.gridConnected(m) || U.gridCount(m) < 3) continue;
      banned.add(ck);
      wrong.push(m);
    }
    if (wrong.length < 4) return null;
    return { obj, views, which, correct, wrong, N };
  }

  const LABEL = { front: 'front view', side: 'side view', top: 'top view' };

  P.gen.keyhole = function (diff) {
    const b = U.retry(() => build(diff));
    // On medium/hard the openings are shown turned or flipped, so you must rotate them mentally.
    const orient = (g) => (diff === 'easy' ? g : U.pick(U.gridTransforms(g)));
    const s = 15;
    // Medium/hard: one wrong opening is the RIGHT shape drawn a little too big, small or stretched.
    const near = diff === 'easy' ? 0 : diff === 'medium' ? 1 : 2;
    const amt = diff === 'hard' ? 0.1 : 0.16;
    const SCALES = [[1 + amt, 1 + amt], [1 - amt, 1 - amt], [1 + amt, 1], [1, 1 + amt], [1 - amt, 1], [1, 1 - amt]];
    const scaled = U.shuffle(SCALES).slice(0, near).map((sc) => U.gridSvg(orient(b.correct), s, '', sc));
    const others = b.wrong.slice(0, 4 - near).map((g) => U.gridSvg(orient(g), s));
    const { choices, answer } = U.choices(U.gridSvg(orient(b.correct), s), scaled.concat(others));
    const explain = `<p>It fits through its <b>${LABEL[b.which]}</b>.</p>` +
      `<div class="views">${['front', 'side', 'top'].map((k) => `<figure class="${k === b.which ? 'on' : ''}">${U.gridSvg(b.views[k], 11)}<figcaption>${k}</figcaption></figure>`).join('')}</div>`;
    return {
      prompt: 'Which opening fits the object? It can be turned.',
      figure: `<div class="solo">${U.isoSvg(b.obj, { mode: 'merged', unit: 30 })}</div>`,
      choices, answer, explain, kind: 'fig',
      meta: { obj: b.obj, correct: b.correct, wrong: b.wrong.slice(0, 4 - (diff === 'easy' ? 0 : diff === 'medium' ? 1 : 2)) }, // used by tests
    };
  };
})(window.PAT);
