/*
 * fold.js — Pattern folding (cube nets).
 * A flat pattern of 6 squares folds into a cube; the printed side ends up outside.
 * Pick the cube that could be made from it.
 *
 * Each square gets a 3-D "frame": U (its net-right direction), V (its net-up direction) and
 * N (its outward normal). Folding across an edge rotates the neighbour's frame 90° about that edge.
 * A cube shown in the answers is the folded cube turned by one of the 24 rotations.
 */
(function (P) {
  'use strict';
  const U = P.U;

  // --- tiny integer vector helpers ---
  const neg = (a) => a.map((v) => -v);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vk = (a) => a.join(',');
  const mul = (R, a) => R.map((row) => row[0] * a[0] + row[1] * a[1] + row[2] * a[2]);

  // All 24 ways to turn a cube = signed permutation matrices with determinant +1.
  const ROTS = (() => {
    const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
    const out = [];
    for (const p of perms) for (let s = 0; s < 8; s++) {
      const R = [0, 1, 2].map((i) => { const row = [0, 0, 0]; row[p[i]] = s & (1 << i) ? -1 : 1; return row; });
      const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
      if (det === 1) out.push(R);
    }
    return out;
  })();

  // --- face patterns, drawn in a unit square with v pointing UP ---
  // sym = quarter-turns that leave the pattern looking the same.
  const PATS = {
    blank: { sym: [0, 1, 2, 3], d: '' },
    solid: { sym: [0, 1, 2, 3], d: '<rect width="1" height="1" class="pk"/>' },
    gray: { sym: [0, 1, 2, 3], d: '<rect width="1" height="1" class="pg"/>' },
    dot: { sym: [0, 1, 2, 3], d: '<circle cx=".5" cy=".5" r=".17" class="pk"/>' },
    ring: { sym: [0, 1, 2, 3], d: '<circle cx=".5" cy=".5" r=".28" class="pl"/>' },
    cross: { sym: [0, 1, 2, 3], d: '<path d="M.14 .14L.86 .86M.14 .86L.86 .14" class="pl"/>' },
    plus: { sym: [0, 1, 2, 3], d: '<path d="M.5 .14V.86M.14 .5H.86" class="pl"/>' },
    stripe: { sym: [0, 2], d: '<rect y=".37" width="1" height=".26" class="pk"/>' },
    diag: { sym: [0, 2], d: '<path d="M0 0L1 1" class="pl"/>' },
    tri: { sym: [0], d: '<path d="M0 0H1L0 1Z" class="pk"/>' },
    corner: { sym: [0], d: '<circle cx=".26" cy=".74" r=".13" class="pk"/>' },
    arrow: { sym: [0], d: '<path d="M.5 .88L.82 .5H.62V.12H.38V.5H.18Z" class="pk"/>' },
    half: { sym: [0], d: '<rect width=".5" height="1" class="pg"/>' },
  };
  const FULL = ['blank', 'solid', 'gray', 'dot', 'ring', 'cross', 'plus'];
  const DIR = ['stripe', 'diag', 'tri', 'corner', 'arrow', 'half'];

  // Fold a 6-square net. Returns one frame per square, or null if it does not make a cube.
  function foldNet(cells) {
    const idx = new Map(cells.map((c, i) => [vk(c), i]));
    const frames = new Array(cells.length);
    const link = new Array(cells.length); // link[j] = [parent index, step from parent] (the hinge used)
    frames[0] = { U: [1, 0, 0], V: [0, 1, 0], N: [0, 0, 1] };
    const queue = [0];
    while (queue.length) {
      const i = queue.shift(), f = frames[i], [cu, cv] = cells[i];
      const steps = [
        [[1, 0], () => ({ U: neg(f.N), V: f.V, N: f.U })], // neighbour to the right folds down
        [[-1, 0], () => ({ U: f.N, V: f.V, N: neg(f.U) })],
        [[0, 1], () => ({ U: f.U, V: neg(f.N), N: f.V })],
        [[0, -1], () => ({ U: f.U, V: f.N, N: neg(f.V) })],
      ];
      for (const [d, make] of steps) {
        const j = idx.get(vk([cu + d[0], cv + d[1]]));
        if (j === undefined || frames[j]) continue;
        frames[j] = make();
        link[j] = [i, d];
        queue.push(j);
      }
    }
    return new Set(frames.map((f) => vk(f.N))).size === 6 ? { frames, link } : null;
  }
  function randomNet() {
    for (;;) {
      const cells = [[0, 0]], has = new Set(['0,0']);
      while (cells.length < 6) {
        const c = U.pick(cells), d = U.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
        const n = [c[0] + d[0], c[1] + d[1]];
        if (!has.has(vk(n))) { has.add(vk(n)); cells.push(n); }
      }
      const f = foldNet(cells);
      if (f) return { cells, frames: f.frames, link: f.link };
    }
  }

  // ---- boxes: same folding, but faces are rectangles ----
  // dims = box size along x, y, z (in the folded frame). A face's width runs along its U axis,
  // its height along its V axis, so its size is just dims read along those axes.
  const along = (dims, axis) => Math.abs(axis[0]) * dims[0] + Math.abs(axis[1]) * dims[1] + Math.abs(axis[2]) * dims[2];
  // Lay the rectangles out flat: each face sits against the edge of the face it hinges on.
  // Returns null if two rectangles would overlap (that pattern can't be cut from one sheet).
  function layoutNet(net, dims) {
    const rects = new Array(net.cells.length);
    const size = (i) => [along(dims, net.frames[i].U), along(dims, cross(net.frames[i].N, net.frames[i].U))];
    rects[0] = { x: 0, y: 0, w: size(0)[0], h: size(0)[1] };
    const order = [0];
    for (let k = 0; k < order.length; k++) {
      net.link.forEach((l, j) => {
        if (!l || l[0] !== order[k]) return;
        const p = rects[l[0]], [w, h] = size(j), [du, dv] = l[1];
        const x = du > 0 ? p.x + p.w : du < 0 ? p.x - w : p.x;
        const y = dv > 0 ? p.y + p.h : dv < 0 ? p.y - h : p.y;
        rects[j] = { x, y, w, h };
        order.push(j);
      });
    }
    const E = 1e-6;
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      if (a.x < b.x + b.w - E && b.x < a.x + a.w - E && a.y < b.y + b.h - E && b.y < a.y + a.h - E) return null;
    }
    return rects;
  }

  // Describe what a turned cube shows on its +x, +y, +z faces, ignoring pattern symmetry.
  function canonU(pid, Uv, N) {
    const V = cross(N, Uv);
    const turns = [Uv, V, neg(Uv), neg(V)];
    return PATS[pid].sym.map((k) => vk(turns[k])).sort()[0];
  }
  const descr = (view) => view.map((f) => f.pid + ':' + canonU(f.pid, f.U, f.N)).join('|');
  function viewOf(faces, R) {
    const turned = faces.map((f) => ({ pid: f.pid, U: mul(R, f.U), N: mul(R, f.N) }));
    return { turned, view: [0, 1, 2].map((a) => turned.find((f) => f.N[a] === 1)) };
  }

  // --- drawing ---
  // Affine map from the unit square (v up) onto a parallelogram: SVG matrix(a b c d e f).
  const mat = (P0, PU, PV) => `matrix(${[PU[0], PU[1], PV[0], PV[1], P0[0], P0[1]].map(U.r2).join(' ')})`;
  const SLOT = ['var(--fx)', 'var(--fy)', 'var(--fz)'];
  // Draw a box (dims = its size after turning) showing its +x, +y, +z faces.
  function boxSvg(view, dims, u) {
    let body = '';
    view.forEach((f, a) => {
      const N = f.N, V = cross(N, f.U);
      const lu = along(dims, f.U), lv = along(dims, V);
      const c = dims.map((d, k) => d / 2 + (N[k] * d) / 2); // centre of this face
      const at = (s, t) => c.map((ck, k) => ck + (s - 0.5) * lu * f.U[k] + (t - 0.5) * lv * V[k]);
      const quad = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)].map((q) => U.isoPt(q, u));
      body += `<polygon points="${U.pts(quad)}" fill="${SLOT[a]}" class="cf"/>`;
      body += `<g transform="${mat(U.isoPt(at(0, 0), u), U.isoPt(f.U.map((x) => x * lu), u), U.isoPt(V.map((x) => x * lv), u))}">${PATS[f.pid].d}</g>`;
      body += `<polygon points="${U.pts(quad)}" class="ce"/>`;
    });
    // fit the view box around the 8 corners
    const corners = [];
    for (let i = 0; i < 8; i++) corners.push(U.isoPt([i & 1 ? dims[0] : 0, i & 2 ? dims[1] : 0, i & 4 ? dims[2] : 0], u));
    const xs = corners.map((q) => q[0]), ys = corners.map((q) => q[1]);
    const x0 = Math.min(...xs) - 4, y0 = Math.min(...ys) - 4;
    return U.svg([x0, y0, Math.max(...xs) - x0 + 4, Math.max(...ys) - y0 + 4], body, 'cube3');
  }
  function netSvg(rects, faces, s) {
    const x0 = Math.min(...rects.map((r) => r.x)), y1 = Math.max(...rects.map((r) => r.y + r.h));
    const W = Math.max(...rects.map((r) => r.x + r.w)) - x0, H = y1 - Math.min(...rects.map((r) => r.y));
    const m = 6;
    let body = '';
    rects.forEach((r, i) => {
      const x = m + (r.x - x0) * s, y = m + (y1 - r.y - r.h) * s, w = r.w * s, h = r.h * s; // flip: v points up
      body += `<rect x="${U.r2(x)}" y="${U.r2(y)}" width="${U.r2(w)}" height="${U.r2(h)}" class="nf"/>`;
      body += `<g transform="matrix(${U.r2(w)} 0 0 ${U.r2(-h)} ${U.r2(x)} ${U.r2(y + h)})">${PATS[faces[i].pid].d}</g>`;
      body += `<rect x="${U.r2(x)}" y="${U.r2(y)}" width="${U.r2(w)}" height="${U.r2(h)}" class="ne"/>`;
    });
    return U.svg([0, 0, W * s + 2 * m, H * s + 2 * m], body, 'net');
  }
  // Small face picture for the explanation, drawn 40px wide so line widths match the other drawings.
  const icon = (pid) => U.svg([-2, -2, 44, 44], `<rect width="40" height="40" class="nf"/><g transform="matrix(40 0 0 -40 0 40)">${PATS[pid].d}</g><rect width="40" height="40" class="ne"/>`, 'icon');

  // Box shapes per difficulty. [1,1,1] is a cube.
  const SHAPES = {
    easy: [[1, 1, 1]],
    medium: [[1, 1, 1], [1, 1, 2], [2, 2, 1]],
    hard: [[1, 1, 2], [2, 2, 1], [1, 2, 3], [1, 2, 2], [2, 3, 3]],
  };
  function build(diff) {
    const net = randomNet();
    const dims = U.shuffle(U.pick(SHAPES[diff]));
    const rects = layoutNet(net, dims);
    if (!rects) return null;
    const nDir = { easy: 0, medium: 2, hard: 4 }[diff];
    const pids = U.shuffle(U.shuffle(FULL).slice(0, 6 - nDir).concat(U.shuffle(DIR).slice(0, nDir)));
    const faces = net.frames.map((f, i) => ({ pid: pids[i], U: f.U, N: f.N }));
    const valid = new Set(ROTS.map((R) => descr(viewOf(faces, R).view)));
    const pickR = U.pick(ROTS);
    const { turned, view } = viewOf(faces, pickR);
    // Wrong cubes: small edits to the right one, kept only if NO rotation of the real cube shows them.
    const wrong = [], seen = new Set([descr(view)]);
    for (let t = 0; t < 300 && wrong.length < 3; t++) {
      const v = view.map((f) => ({ pid: f.pid, U: f.U, N: f.N }));
      const op = U.randInt(0, 3), a = U.randInt(0, 2), bIdx = (a + U.randInt(1, 2)) % 3;
      if (op === 0) { const V = cross(v[a].N, v[a].U); v[a] = { ...v[a], U: Math.random() < 0.5 ? V : neg(v[a].U) }; } // turn one face
      if (op === 1) { const pa = v[a].pid; v[a] = { ...v[a], pid: v[bIdx].pid }; v[bIdx] = { ...v[bIdx], pid: pa }; } // swap two faces
      if (op === 2) { const opp = turned.find((f) => f.N[a] === -1); v[a] = { ...v[a], pid: opp.pid }; } // show the opposite face
      if (op === 3) { const hid = U.pick(turned.filter((f) => f.N.some((n) => n === -1) && f.N[a] !== -1)); v[a] = { ...v[a], pid: hid.pid }; }
      const d = descr(v);
      if (valid.has(d) || seen.has(d)) continue;
      seen.add(d);
      wrong.push(v);
    }
    if (wrong.length < 3) return null;
    const shown = mul(pickR, dims).map(Math.abs); // box size after turning
    return { net, faces, view, wrong, rects, dims, shown };
  }

  P.gen.fold = function (diff) {
    const b = U.retry(() => build(diff));
    const u = 46 / Math.max(1, Math.max(...b.dims) * 0.7); // keep long boxes a similar size to cubes
    const { choices, answer } = U.choices(boxSvg(b.view, b.shown, u), b.wrong.map((v) => boxSvg(v, b.shown, u)));
    const isCube = b.dims.every((d) => d === 1);
    // net scale: fit the flat pattern in about 340px wide
    const netW = Math.max(...b.rects.map((r) => r.x + r.w)) - Math.min(...b.rects.map((r) => r.x));
    const ns = Math.min(44, 340 / netW);
    // Opposite pairs: faces whose outward normals point in opposite directions.
    const pairs = [];
    b.faces.forEach((f, i) => b.faces.forEach((g, j) => { if (i < j && vk(f.N) === vk(neg(g.N))) pairs.push([f.pid, g.pid]); }));
    const explain = `<p>Opposite faces, never seen together:</p>` +
      `<div class="pairs">${pairs.map(([p, q]) => `<span>${icon(p)}<i>opposite</i>${icon(q)}</span>`).join('')}</div>` +
      `<p class="tip">In a straight row of faces, every other one is opposite.${isCube ? '' : ' Match face sizes too.'}</p>`;
    return {
      prompt: isCube ? 'Which cube does this pattern make?' : 'Which box does this pattern make?',
      figure: `<div class="solo">${netSvg(b.rects, b.faces, ns)}</div>`,
      choices, answer, explain, kind: 'fig',
      meta: { net: b.net, faces: b.faces, view: b.view, wrong: b.wrong }, // used by tests
    };
  };
})(window.PAT);
