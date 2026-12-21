/*
 * shape2d.js — flat shapes on a square grid: keyhole openings and object outlines.
 *
 * g[u][w] holds one number per grid square, u running left→right and w bottom→top.
 * The number is a "quarter mask": the square is cut by its diagonals into 4 triangles,
 * and each bit says whether that triangle is filled. A 45° half-square is two quarters.
 *
 *   +-------+     S = 1 (bottom)   E = 2 (right)
 *   |\  N  /|     N = 4 (top)      W = 8 (left)
 *   | \   / |
 *   |W  x  E|     15 = whole square        0 = empty
 *   | /   \ |      9 = S+W = lower-left half
 *   |/  S  \|      6 = N+E = upper-right half
 *   +-------+
 */
(function (P) {
  'use strict';
  const U = P.U;
  const { range, svg, mergeSegs, QCORNER } = U;

  const FULL = 15;
  const HALVES = [9, 3, 6, 12]; // lower-left, lower-right, upper-right, upper-left
  const bitCount = (m) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
  // How the quarters move when a square is mirrored or turned on its diagonal.
  const mirrorU = (m) => (m & 5) | ((m & 2) << 2) | ((m & 8) >> 2); // left↔right: E and W swap
  const mirrorW = (m) => (m & 10) | ((m & 1) << 2) | ((m & 4) >> 2); // up↔down: S and N swap
  const swapUW = (m) => ((m & 1) << 3) | ((m & 8) >> 3) | ((m & 2) << 1) | ((m & 4) >> 1); // S↔W, E↔N

  const gridKey = (g) => g.map((c) => c.map((m) => m.toString(16)).join('')).join('/');
  // All 8 turns and flips of a square grid. Each square's quarters turn with it.
  function gridTransforms(g) {
    const N = g.length, out = [];
    for (let k = 0; k < 8; k++) {
      const h = range(N).map(() => range(N).map(() => 0));
      for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) {
        let a = u, b = w, m = g[u][w];
        if (k & 4) { [a, b] = [b, a]; m = swapUW(m); }
        if (k & 1) { a = N - 1 - a; m = mirrorU(m); }
        if (k & 2) { b = N - 1 - b; m = mirrorW(m); }
        h[a][b] = m;
      }
      out.push(h);
    }
    return out;
  }
  // The same name for a shape however it is turned or flipped.
  const canonKey = (g) => gridTransforms(g).map(gridKey).sort()[0];
  // Area in whole squares.
  const gridCount = (g) => g.reduce((n, c) => n + c.reduce((s, m) => s + bitCount(m), 0), 0) / 4;
  // Does the shape use any half-square (a 45° edge)?
  const hasHalf = (g) => g.some((c) => c.some((m) => m !== 0 && m !== FULL));

  // One piece? Quarters touch the two quarters beside them in their square,
  // and the facing quarter of the next square (E touches the W of the square to its right).
  function gridConnected(g) {
    const N = g.length, H = g[0].length;
    const on = (u, w, q) => u >= 0 && w >= 0 && u < N && w < H && ((g[u][w] >> q) & 1) === 1;
    const ACROSS = [[0, -1, 2], [1, 0, 3], [0, 1, 0], [-1, 0, 1]]; // S→N below, E→W right, N→S above, W→E left
    const all = [];
    for (let u = 0; u < N; u++) for (let w = 0; w < H; w++) for (let q = 0; q < 4; q++) if (on(u, w, q)) all.push([u, w, q]);
    if (!all.length) return false;
    const seen = new Set([all[0].join()]), stack = [all[0]];
    while (stack.length) {
      const [u, w, q] = stack.pop();
      const [du, dw, q2] = ACROSS[q];
      for (const n of [[u, w, (q + 1) % 4], [u, w, (q + 3) % 4], [u + du, w + dw, q2]]) {
        if (on(n[0], n[1], n[2]) && !seen.has(n.join())) { seen.add(n.join()); stack.push(n); }
      }
    }
    return seen.size === all.length;
  }

  // The outline: every border between a filled quarter and an empty one, joined into long lines.
  function outline(g) {
    const N = g.length, H = g[0].length;
    const on = (u, w, q) => u >= 0 && w >= 0 && u < N && w < H && ((g[u][w] >> q) & 1) === 1;
    const segs = [];
    for (let u = 0; u < N; u++) for (let w = 0; w < H; w++) for (let q = 0; q < 4; q++) {
      if (on(u, w, q) !== on(u, w, (q + 1) % 4)) segs.push([u + 0.5, w + 0.5, u + QCORNER[q][0], w + QCORNER[q][1]]);
    }
    for (let u = -1; u < N; u++) for (let w = 0; w < H; w++) if (on(u, w, 1) !== on(u + 1, w, 3)) segs.push([u + 1, w, u + 1, w + 1]);
    for (let u = 0; u < N; u++) for (let w = -1; w < H; w++) if (on(u, w, 2) !== on(u, w + 1, 0)) segs.push([u, w + 1, u + 1, w + 1]);
    return mergeSegs(segs);
  }

  // Draw a shape as an opening cut in a plate.
  // scale = [sx, sy] draws it slightly bigger/smaller/stretched in the same plate
  // (the classic "almost fits" trap on the DAT).
  const QTRI = [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]]]; // outer corners of S, E, N, W
  function gridSvg(g, s, cls, scale) {
    const N = g.length, M = 6, H = g[0].length;
    const X = (u) => M + u * s, Y = (w) => M + (H - w) * s;
    const PW = N * s + 2 * M, PH = H * s + 2 * M;
    let body = `<rect class="plate" x="0" y="0" width="${PW}" height="${PH}" rx="3"/>`;
    const [sx, sy] = scale || [1, 1];
    body += `<g transform="translate(${PW / 2} ${PH / 2}) scale(${sx} ${sy}) translate(${-PW / 2} ${-PH / 2})">`;
    for (let u = 0; u < N; u++) for (let w = 0; w < H; w++) {
      const m = g[u][w];
      if (m === FULL) { body += `<rect class="hole" x="${X(u)}" y="${Y(w + 1)}" width="${s + 0.4}" height="${s + 0.4}"/>`; continue; }
      for (let q = 0; q < 4; q++) {
        if (!((m >> q) & 1)) continue;
        const p = QTRI[q].concat([[0.5, 0.5]]).map(([a, b]) => `${U.r2(X(u + a))},${U.r2(Y(w + b))}`).join(' ');
        body += `<polygon class="hole q" points="${p}"/>`;
      }
    }
    const path = outline(g).map((l) => `M${U.r2(X(l[0]))} ${U.r2(Y(l[1]))}L${U.r2(X(l[2]))} ${U.r2(Y(l[3]))}`).join('');
    body += `<path class="rim" d="${path}"/></g>`;
    return svg([0, 0, PW, PH], body, 'grid ' + (cls || ''));
  }

  Object.assign(U, { FULL, HALVES, mirrorU, gridKey, gridTransforms, canonKey, gridCount, hasHalf, gridConnected, outline, gridSvg });
})(window.PAT);
