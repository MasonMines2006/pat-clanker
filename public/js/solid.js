/*
 * solid.js — flat-faced solids for pattern folding.
 *
 * A solid is { V, F, convex }:
 *   V = corner points [x, y, z]
 *   F = faces; each face lists its corner numbers counter-clockwise as seen from OUTSIDE
 *   convex = true when it has no dents (every face can be seen whole or not at all)
 *
 *   make      ->  prism, slantPrism, pyramid, frustum, stretch
 *   symmetry  ->  symmetries(): the turns (or mirror flips) that land the solid on itself
 *   net       ->  unfold(): cut along a random tree of edges and lay every face flat
 *   view      ->  look(): turn it, look from one side, work out what you can see
 *   draw      ->  netSvg(), solidSvg()
 */
(function (P) {
  'use strict';
  const U = P.U;

  // ---------- 3-D vectors ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => scale(a, 1 / len(a));
  const turn = (M, a) => M.map((row) => dot(row, a)); // matrix (a list of rows) times a vector

  // Outward direction of a face. Newell's method: works for any flat polygon, even an L shape.
  function normalOf(V, f) {
    const n = [0, 0, 0];
    f.forEach((vi, k) => {
      const a = V[vi], b = V[f[(k + 1) % f.length]];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]);
      n[1] += (a[2] - b[2]) * (a[0] + b[0]);
      n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    });
    return unit(n);
  }

  // ---------- 2-D helpers (points are [x, y]) ----------
  // > 0 when o → a → b turns left (counter-clockwise).
  const cross2 = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const area2 = (poly) => poly.reduce((s, a, k) => { const b = poly[(k + 1) % poly.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
  function box(pts) {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }
  // Is point p inside the polygon? (Count how many edges a ray going right from p crosses.)
  function inside(poly, p) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  }
  // Distance from p to the nearest edge of the polygon.
  // (A plain loop with squared distances: this runs thousands of times per question.)
  function edgeDist(poly, p) {
    let best = Infinity;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
      const ex = p[0] - a[0] - t * dx, ey = p[1] - a[1] - t * dy;
      best = Math.min(best, ex * ex + ey * ey);
    }
    return Math.sqrt(best);
  }
  // Grid points (spacing h) that fall inside the polygon. The odd offsets keep them off the edges.
  function gridIn(poly, h) {
    const [x0, y0, x1, y1] = box(poly), out = [];
    for (let x = x0 + 0.37 * h; x < x1; x += h) for (let y = y0 + 0.61 * h; y < y1; y += h) if (inside(poly, [x, y])) out.push([x, y]);
    return out;
  }

  // ---------- making solids ----------
  // Every corner on the inner side of every face = no dents.
  function isConvex(V, F) {
    return F.every((f) => { const n = normalOf(V, f), p0 = V[f[0]]; return V.every((p) => dot(n, sub(p, p0)) < 1e-9); });
  }
  // Move the solid so the middle of its corners is at (0,0,0). Every turn that fits the solid back
  // into its own space is then a turn about (0,0,0), which keeps the maths simple.
  function centred(V, F) {
    const c = [0, 1, 2].map((k) => V.reduce((s, p) => s + p[k], 0) / V.length);
    const W = V.map((p) => sub(p, c));
    return { V: W, F, convex: isConvex(W, F) };
  }
  const ring = (n, first) => U.range(n).map((i) => i + first);
  // Bottom = the 2-D shape `poly` (corners counter-clockwise) at height 0; top = 3-D points above
  // it in the same order. Faces: bottom, top, then one 4-sided face for each edge.
  function joinEnds(poly, top) {
    const n = poly.length;
    const V = poly.map(([x, y]) => [x, y, 0]).concat(top);
    const F = [ring(n, 0).reverse(), ring(n, n)]; // the bottom is seen from below, so its order flips
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([i, j, j + n, i + n]); }
    return centred(V, F);
  }
  // A prism: the end shape pulled straight up by h.
  const prism = (poly, h) => joinEnds(poly, poly.map(([x, y]) => [x, y, h]));
  // A prism whose top is cut at a slope: top height = h + tilt × x.
  const slantPrism = (poly, h, tilt) => joinEnds(poly, poly.map(([x, y]) => [x, y, h + tilt * x]));
  // A pyramid with its top cut off flat: the top is the base shrunk by k (0..1) about its middle.
  function frustum(poly, h, k) {
    const c = [0, 1].map((a) => poly.reduce((s, p) => s + p[a], 0) / poly.length);
    return joinEnds(poly, poly.map(([x, y]) => [c[0] + (x - c[0]) * k, c[1] + (y - c[1]) * k, h]));
  }
  // A pyramid: the base shape, with every side rising to one tip at `tip` = [x, y], height h.
  function pyramid(poly, h, tip) {
    const n = poly.length;
    const V = poly.map(([x, y]) => [x, y, 0]).concat([[tip[0], tip[1], h]]);
    const F = [ring(n, 0).reverse()];
    for (let i = 0; i < n; i++) F.push([i, (i + 1) % n, n]);
    return centred(V, F);
  }
  // The same solid made taller (k > 1) or flatter (k < 1): a "wrong proportions" answer.
  const stretch = (S, k) => centred(S.V.map(([x, y, z]) => [x, y, z * k]), S.F);

  // nbr[f] = [{ g, a, b }]: face g shares the edge between corners a and b with face f.
  function neighbours(S) {
    const byEdge = new Map();
    S.F.forEach((f, fi) => f.forEach((a, k) => {
      const b = f[(k + 1) % f.length], key = Math.min(a, b) + ',' + Math.max(a, b);
      if (!byEdge.has(key)) byEdge.set(key, []);
      byEdge.get(key).push(fi);
    }));
    const nbr = S.F.map(() => []);
    for (const [key, [f, g]] of byEdge) {
      const [a, b] = key.split(',').map(Number);
      nbr[f].push({ g, a, b });
      nbr[g].push({ g: f, a, b });
    }
    return nbr;
  }

  // ---------- symmetry ----------
  // Every turn (mirror = false) or mirror flip (mirror = true) that lands the solid exactly on
  // itself, given as a face map: map[f] = the face whose place f takes.
  // How: send two fixed corners a, b onto every pair of corners p, q at the same distances, then
  // check that ALL corners land on corners.
  function symmetries(S, mirror) {
    const V = S.V, a = V[0], b = V.find((p) => len(cross(a, p)) > 1e-6);
    // three square-on axes built from two points (the third flipped for a mirror image)
    const frame = (p, q, s) => { const e1 = unit(p), e3 = unit(cross(p, q)); return [e1, cross(e3, e1), scale(e3, s)]; };
    const A = frame(a, b, 1);
    const faceKey = (f) => f.slice().sort((x, y) => x - y).join(',');
    const faceAt = new Map(S.F.map((f, fi) => [faceKey(f), fi]));
    const out = [], seen = new Set();
    for (const p of V) for (const q of V) {
      if (p === q || Math.abs(len(p) - len(a)) > 1e-6 || Math.abs(len(q) - len(b)) > 1e-6 || Math.abs(dot(p, q) - dot(a, b)) > 1e-6) continue;
      const B = frame(p, q, mirror ? -1 : 1);
      // M carries A's axes onto B's: M = sum over k of (B_k as a column) × (A_k as a row)
      const M = [0, 1, 2].map((r) => [0, 1, 2].map((c) => B[0][r] * A[0][c] + B[1][r] * A[1][c] + B[2][r] * A[2][c]));
      const vmap = V.map((v) => { const w = turn(M, v); return V.findIndex((x) => len(sub(x, w)) < 1e-6); });
      if (vmap.includes(-1)) continue;
      const map = S.F.map((f) => faceAt.get(faceKey(f.map((vi) => vmap[vi]))));
      if (map.includes(undefined) || seen.has(map.join())) continue;
      seen.add(map.join());
      out.push(map);
    }
    return out;
  }

  // All 24 square turns = signed permutation matrices with determinant +1.
  const ROTS = (() => {
    const out = [];
    for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (let s = 0; s < 8; s++) {
      const R = [0, 1, 2].map((i) => { const row = [0, 0, 0]; row[p[i]] = s & (1 << i) ? -1 : 1; return row; });
      if (dot(R[0], cross(R[1], R[2])) === 1) out.push(R);
    }
    return out;
  })();

  // ---------- nets ----------
  // Face fi laid flat in its own 2-D coordinates. Counter-clockwise stays counter-clockwise, so the
  // printed (outside) side faces up.
  function flat(S, fi) {
    const f = S.F[fi], p0 = S.V[f[0]], n = normalOf(S.V, f);
    const e1 = unit(sub(S.V[f[1]], p0)), e2 = cross(n, e1);
    return f.map((vi) => { const d = sub(S.V[vi], p0); return [dot(d, e1), dot(d, e2)]; });
  }
  // Put face g down against face `from` along their shared edge a-b: turn and slide g's flat shape
  // so its corners a and b land exactly on from's corners a and b. It ends up on the far side.
  function attach(S, pos, from, g, a, b) {
    const loc = flat(S, g), fg = S.F[g], ff = S.F[from];
    const la = loc[fg.indexOf(a)], lb = loc[fg.indexOf(b)];
    const A = pos[from][ff.indexOf(a)], B = pos[from][ff.indexOf(b)];
    const t = Math.atan2(B[1] - A[1], B[0] - A[0]) - Math.atan2(lb[1] - la[1], lb[0] - la[0]);
    const c = Math.cos(t), s = Math.sin(t);
    return loc.map(([x, y]) => { const dx = x - la[0], dy = y - la[1]; return [A[0] + c * dx - s * dy, A[1] + s * dx + c * dy]; });
  }
  // Do two flat faces cover any of the same paper? (Touching along an edge or at a corner is fine.)
  // gridA() = sample points inside Pa (made once per face and reused, since each face meets many others).
  function overlap(Pa, Pb, gridA) {
    for (let i = 0; i < Pa.length; i++) for (let j = 0; j < Pb.length; j++) {
      const a1 = Pa[i], a2 = Pa[(i + 1) % Pa.length], b1 = Pb[j], b2 = Pb[(j + 1) % Pb.length];
      if (cross2(b1, b2, a1) * cross2(b1, b2, a2) < -1e-9 && cross2(a1, a2, b1) * cross2(a1, a2, b2) < -1e-9) return true; // edges cross
    }
    return gridA().some((p) => inside(Pb, p) && edgeDist(Pb, p) > 1e-3);
  }
  // How many edge pairs of two flat faces lie along each other (share a piece of one line)?
  function touchCount(Pa, Pb) {
    let n = 0;
    Pa.forEach((a1, i) => {
      const a2 = Pa[(i + 1) % Pa.length], dx = a2[0] - a1[0], dy = a2[1] - a1[1], L2 = dx * dx + dy * dy;
      Pb.forEach((b1, j) => {
        const b2 = Pb[(j + 1) % Pb.length];
        if (Math.abs(cross2(a1, a2, b1)) > 1e-6 || Math.abs(cross2(a1, a2, b2)) > 1e-6) return; // not on one line
        const t1 = ((b1[0] - a1[0]) * dx + (b1[1] - a1[1]) * dy) / L2, t2 = ((b2[0] - a1[0]) * dx + (b2[1] - a1[1]) * dy) / L2;
        if (Math.min(1, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)) > 1e-4) n++;
      });
    });
    return n;
  }
  // A good net: no two faces overlap, and faces touch only where they fold (exactly one shared
  // edge between a face and the face it hangs from, none anywhere else).
  function netOK(pos, parent) {
    const boxes = pos.map(box), grids = [];
    const gridOf = (i) => grids[i] || (grids[i] = gridIn(pos[i], 0.1)); // only made when needed
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
      const A = boxes[i], B = boxes[j];
      if (A[0] > B[2] + 1e-6 || B[0] > A[2] + 1e-6 || A[1] > B[3] + 1e-6 || B[1] > A[3] + 1e-6) continue; // far apart
      if (overlap(pos[i], pos[j], () => gridOf(i))) return false;
      const hinge = parent[i] === j || parent[j] === i;
      if (touchCount(pos[i], pos[j]) !== (hinge ? 1 : 0)) return false;
    }
    return true;
  }
  // Turn the whole pattern so it sits square on the page: line one of its edges up with the x or y
  // axis, keeping the turn with the smallest bounding box (wide beats tall). Then start it at (0,0).
  function squareUp(pos) {
    const pts = pos.flat();
    let best = null;
    for (const poly of pos) poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length], t0 = Math.atan2(b[1] - a[1], b[0] - a[0]);
      for (const t of [t0, t0 + Math.PI / 2]) {
        const c = Math.cos(-t), s = Math.sin(-t);
        const rot = (p) => [c * p[0] - s * p[1], s * p[0] + c * p[1]];
        const [x0, y0, x1, y1] = box(pts.map(rot));
        const score = (x1 - x0) * (y1 - y0) * (y1 - y0 > x1 - x0 ? 1.3 : 1);
        if (!best || score < best.score - 1e-9) best = { score, rot, x0, y0 };
      }
    });
    return pos.map((poly) => poly.map((p) => { const q = best.rot(p); return [q[0] - best.x0, q[1] - best.y0]; }));
  }
  // Cut along a random tree of edges and lay the faces out one by one, each hanging from a face
  // already placed. pos[f] = face f's flat corners (same order as S.F[f]); parent[f] = the face it
  // folds from (-1 for the first). Returns null if the result isn't a good net.
  function tryUnfold(S, nbr) {
    const k = S.F.length, pos = new Array(k), parent = new Array(k).fill(-1);
    const root = U.randInt(0, k - 1);
    pos[root] = flat(S, root);
    let open = nbr[root].map((e) => ({ from: root, ...e }));
    for (let placed = 1; placed < k; placed++) {
      open = open.filter((e) => !pos[e.g]);
      const e = U.pick(open);
      pos[e.g] = attach(S, pos, e.from, e.g, e.a, e.b);
      parent[e.g] = e.from;
      open = open.concat(nbr[e.g].map((x) => ({ from: e.g, ...x })));
    }
    return netOK(pos, parent) ? { pos: squareUp(pos), parent } : null;
  }
  // A net for the solid: try random cuts, keep the tidiest (smallest box) of the first 3 good ones.
  function unfold(S) {
    const nbr = neighbours(S);
    let best = null, good = 0;
    for (let t = 0; t < 40 && good < 3; t++) {
      const net = tryUnfold(S, nbr);
      if (!net) continue;
      good++;
      const [, , w, h] = box(net.pos.flat());
      if (!best || w * h < best.size) best = { pos: net.pos, parent: net.parent, size: w * h };
    }
    return best;
  }

  // ---------- looking at a solid ----------
  // Turn the solid by R, then look from direction d (pointing from the solid to your eye).
  // Screen x runs along r, screen y runs down (along -u), and r × u = d, so the picture is a true
  // view, not a mirror image. For every face: where it lands on screen, how squarely it faces you
  // and how much of it shows (a dent can hide part of a face). Faces that show are listed in
  // `order`, back to front. ok = false if a face is nearly edge-on or only a sliver of it shows:
  // then it's hard to tell what you see, so pick another view.
  function look(S, R, dir) {
    const d = unit(dir), V = S.V.map((p) => turn(R, p));
    const r = unit(cross([0, 0, 1], d)), u = cross(d, r);
    const scr = V.map((p) => [dot(p, r), -dot(p, u)]);
    const faces = S.F.map((f, fi) => {
      const n = normalOf(V, f);
      return { fi, n, facing: dot(n, d), poly: f.map((vi) => scr[vi]), p0: V[f[0]], area: 0 };
    });
    const res = { V, F: S.F, d, scr, faces, order: [], ok: false };
    if (faces.some((F) => F.facing > -0.15 && F.facing < 0.2)) return res;
    const front = faces.filter((F) => F.facing > 0);
    if (S.convex) {
      front.forEach((F) => { F.area = Math.abs(area2(F.poly)); });
      res.order = front;
    } else {
      // How far toward your eye face F's plane is at screen point p (bigger = nearer).
      const depth = (F, p) => (dot(F.n, F.p0) - p[0] * dot(F.n, r) + p[1] * dot(F.n, u)) / F.facing;
      const covers = (G, F, p) => G !== F && inside(G.poly, p) && depth(G, p) > depth(F, p) + 1e-6;
      const [x0, y0, x1, y1] = box(scr), h = Math.max(x1 - x0, y1 - y0) / 40;
      front.forEach((F) => {
        F.samples = gridIn(F.poly, h);
        F.seen = F.samples.filter((p) => !front.some((G) => covers(G, F, p)));
        F.area = F.seen.length * h * h;
      });
      // Draw order: if G covers part of F, F must be drawn first. Sort with Kahn's method.
      const later = new Map(front.map((F) => [F, front.filter((G) => F.samples.some((p) => covers(G, F, p)))]));
      const waiting = new Map(front.map((F) => [F, 0]));
      later.forEach((list) => list.forEach((G) => waiting.set(G, waiting.get(G) + 1)));
      const ready = front.filter((F) => waiting.get(F) === 0), order = [];
      while (ready.length) {
        const F = ready.shift();
        order.push(F);
        later.get(F).forEach((G) => { waiting.set(G, waiting.get(G) - 1); if (waiting.get(G) === 0) ready.push(G); });
      }
      if (order.length < front.length) return res; // faces cover each other in a loop: skip this view
      res.order = order.filter((F) => F.area > 0);
    }
    res.ok = !front.some((F) => F.area > 0 && F.area < 0.12);
    return res;
  }

  // ---------- drawing ----------
  const FILL = { w: '', g: ' sg', k: ' sk' }; // plain, grey, black
  // Where a face's number goes: the sample point farthest from the face's edges.
  // pts = points to choose from (default: a grid about 16 steps across the face).
  function labelAt(poly, pts) {
    const [x0, y0, x1, y1] = box(poly);
    let best = null, far = -1;
    for (const p of pts || gridIn(poly, Math.max(x1 - x0, y1 - y0) / 16)) {
      const e = edgeDist(poly, p);
      if (e > far) { far = e; best = p; }
    }
    return best;
  }
  const text = (p, n) => `<text x="${U.r2(p[0])}" y="${U.r2(p[1])}" class="fn">${n}</text>`;
  // Two black faces side by side would melt into one black blob (their shared edge is drawn in
  // black too), so that edge gets a thin light line instead (class "se").
  const split = (a, b) => `<line x1="${U.r2(a[0])}" y1="${U.r2(a[1])}" x2="${U.r2(b[0])}" y2="${U.r2(b[1])}" class="se"/>`;
  // The edge two faces share, as [corner, corner], or null. (Shared edges run opposite ways.)
  function sharedEdge(f, g) {
    for (let k = 0; k < f.length; k++) {
      const a = f[k], b = f[(k + 1) % f.length], j = g.indexOf(b);
      if (j >= 0 && g[(j + 1) % g.length] === a) return [a, b];
    }
    return null;
  }

  // The solid as seen in `view`, each face filled by shade[f] ('w', 'g' or 'k'), fitted into
  // `size` px. nums = true writes each face's number on it (for the explanation).
  function solidSvg(view, shade, size, nums) {
    const [x0, y0, x1, y1] = box(view.scr), m = 4, s = size / Math.max(x1 - x0, y1 - y0);
    const at = (p) => [m + (p[0] - x0) * s, m + (p[1] - y0) * s];
    let body = '';
    view.order.forEach((F, i) => {
      body += `<polygon points="${U.pts(F.poly.map(at))}" class="sf${FILL[shade[F.fi]]}"/>`;
      if (shade[F.fi] !== 'k') return;
      // Right after this face (so nearer faces drawn later still cover it): split it from
      // black faces already drawn next to it.
      view.order.slice(0, i).filter((G) => shade[G.fi] === 'k').forEach((G) => {
        const e = sharedEdge(view.F[F.fi], view.F[G.fi]);
        if (e) body += split(at(view.scr[e[0]]), at(view.scr[e[1]]));
      });
    });
    if (nums) body += view.order.map((F) => text(at(labelAt(F.poly, F.seen)), F.fi + 1)).join('');
    return U.svg([0, 0, (x1 - x0) * s + 2 * m, (y1 - y0) * s + 2 * m], body, 'solid3');
  }
  // The flat pattern, printed side up. pos has y pointing up, so it's flipped for the screen
  // (whose y points down): that keeps it a true picture, not a mirror image.
  function netSvg(pos, shade, maxW, maxH, nums) {
    const flip = pos.map((poly) => poly.map(([x, y]) => [x, -y]));
    const [x0, y0, x1, y1] = box(flip.flat()), m = 6;
    const s = Math.min(46, maxW / (x1 - x0), maxH / (y1 - y0));
    const at = (p) => [m + (p[0] - x0) * s, m + (p[1] - y0) * s];
    let body = flip.map((poly, f) => `<polygon points="${U.pts(poly.map(at))}" class="sf${FILL[shade[f]]}"/>`).join('');
    // folds between two black faces: the edge where both faces have the same two corners
    const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-6;
    flip.forEach((P1, i) => flip.forEach((P2, j) => {
      if (j <= i || shade[i] !== 'k' || shade[j] !== 'k') return;
      P1.forEach((a, k) => {
        const b = P1[(k + 1) % P1.length];
        if (P2.some((c, n) => same(c, b) && same(P2[(n + 1) % P2.length], a))) body += split(at(a), at(b));
      });
    }));
    if (nums) body += flip.map((poly, f) => text(at(labelAt(poly)), f + 1)).join('');
    return U.svg([0, 0, (x1 - x0) * s + 2 * m, (y1 - y0) * s + 2 * m], body, 'net');
  }

  P.solid = { prism, slantPrism, pyramid, frustum, stretch, neighbours, symmetries, unfold, look, ROTS, solidSvg, netSvg };
})(window.PAT);
