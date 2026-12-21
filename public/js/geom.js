/*
 * geom.js — small helpers shared by every question generator.
 *
 *   randomness  ->  rand, randInt, pick, shuffle, range
 *   SVG output  ->  svg(), pts(), r2()
 *   questions   ->  choices(), retry()
 *   lines       ->  mergeSegs(): joins touching pieces of one straight line
 *   quarters    ->  QC, QCORNER: a square cut by its diagonals into 4 triangles
 *
 * 3-D objects live in vox.js, flat keyhole shapes in shape2d.js.
 * Everything hangs off one global, window.PAT, so plain <script> tags can share it.
 */
window.PAT = window.PAT || {};
(function (P) {
  'use strict';

  // ---------- randomness ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1)); // inclusive on both ends
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function shuffle(arr) {
    const a = arr.slice(); // copy, so the caller's array is never changed
    for (let i = a.length - 1; i > 0; i--) {
      const j = randInt(0, i);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const range = (n) => Array.from({ length: n }, (_, i) => i);

  // ---------- SVG helpers ----------
  const r2 = (n) => Math.round(n * 100) / 100;
  const pts = (list) => list.map((p) => r2(p[0]) + ',' + r2(p[1])).join(' ');
  function svg(box, body, cls) {
    const b = box.map(r2).join(' ');
    // width/height give the drawing a natural size; CSS can still shrink it (max-width:100%).
    return `<svg class="fig ${cls || ''}" viewBox="${b}" width="${r2(box[2])}" height="${r2(box[3])}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
  }

  // Shuffle the right answer in with the wrong ones and remember where it landed.
  function choices(correct, distractors) {
    const items = shuffle([{ v: correct, ok: true }].concat(distractors.map((v) => ({ v, ok: false }))));
    return { choices: items.map((i) => i.v), answer: items.findIndex((i) => i.ok) };
  }

  // Generators return null when a random attempt is unusable; retry() just tries again.
  function retry(fn, tries) {
    for (let i = 0; i < (tries || 80); i++) {
      const r = fn();
      if (r) return r;
    }
    throw new Error('generator gave up');
  }

  // ---------- lines ----------
  // Join touching pieces that lie on one straight line (flat, upright or 45°), so a dashed
  // line looks like one line. A segment is [x1, y1, x2, y2].
  function mergeSegs(segs) {
    const groups = new Map();
    for (const s of segs) {
      let [x1, y1, x2, y2] = s;
      if (x2 < x1 || (x2 === x1 && y2 < y1)) [x1, y1, x2, y2] = [x2, y2, x1, y1]; // point it left→right (or up)
      const dx = Math.sign(x2 - x1), dy = Math.sign(y2 - y1);
      // Name the line: its direction plus a number shared by every point on it.
      const key = dx === 0 ? 'v' + x1 : dy === 0 ? 'h' + y1 : dy > 0 ? 'd' + (y1 - x1) : 'a' + (y1 + x1);
      const along = dx === 0 ? [y1, y2] : [x1, x2]; // where the piece sits along that line
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(along);
    }
    const out = [];
    for (const [key, list] of groups) {
      const kind = key[0], c = Number(key.slice(1));
      const point = (t) => (kind === 'v' ? [c, t] : kind === 'h' ? [t, c] : kind === 'd' ? [t, t + c] : [t, c - t]);
      list.sort((a, b) => a[0] - b[0]);
      let cur = list[0].slice();
      for (let i = 1; i <= list.length; i++) {
        if (i < list.length && list[i][0] <= cur[1]) { cur[1] = Math.max(cur[1], list[i][1]); continue; }
        out.push(point(cur[0]).concat(point(cur[1])));
        if (i < list.length) cur = list[i].slice();
      }
    }
    return out.sort();
  }

  // ---------- quarters ----------
  // A unit square cut by both diagonals gives 4 triangles, numbered S, E, N, W (bits 1, 2, 4, 8).
  // QC = a point in the middle of each triangle. The border between triangle q and q+1 runs from
  // the centre of the square to corner QCORNER[q].
  //       +-------+
  //       |\  N  /|
  //       | \   / |
  //       |W  x  E|
  //       | /   \ |
  //       |/  S  \|
  //       +-------+
  const QC = [[0.5, 1 / 6], [5 / 6, 0.5], [0.5, 5 / 6], [1 / 6, 0.5]];
  const QCORNER = [[1, 0], [1, 1], [0, 1], [0, 0]];

  P.U = { rand, randInt, pick, shuffle, range, r2, pts, svg, choices, retry, mergeSegs, QC, QCORNER };
  P.gen = P.gen || {};
})(window.PAT);
