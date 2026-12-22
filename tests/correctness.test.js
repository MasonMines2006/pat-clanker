// Correctness test: re-solves generated questions a SECOND, independent way and checks that
// the answer the app marks as right really is right, and that no wrong choice is also right.
// Run with: npm test
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = { window: {}, console, Math, Set, Map, Array, Uint8Array, Object, Number, String, JSON, Error };
vm.createContext(ctx);
for (const f of ['geom', 'shape2d', 'vox', 'angle', 'hole', 'cube', 'keyhole', 'tfe', 'solid', 'fold']) {
  vm.runInContext(fs.readFileSync(__dirname + '/../public/js/' + f + '.js', 'utf8'), ctx, { filename: f });
}
const P = ctx.window.PAT;
const U = P.U;
const DIFFS = ['easy', 'medium', 'hard'];
const RUNS = 60;
let checks = 0;

// ---------- angle: the marked order must be sorted by real size ----------
// ...and, like real questions, most should mix a close pair with clearly different angles.
for (const d of DIFFS) {
  let mixed = 0;
  for (let r = 0; r < RUNS; r++) {
    const s = Object.values(P.gen.angle(d).meta.byLabel).sort((a, b) => a - b);
    const gaps = [s[1] - s[0], s[2] - s[1], s[3] - s[2]];
    if (Math.max(...gaps) >= 1.4 * Math.min(...gaps)) mixed++; // a clear gap next to a close one
    assert.ok(s[3] < 180 && s[0] > 0, 'angle out of range');
  }
  assert.strictEqual(mixed, RUNS, `${d}: every question should mix a close pair with clear gaps`);
}
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.angle(d);
  const sorted = [1, 2, 3, 4].sort((a, b) => q.meta.byLabel[a] - q.meta.byLabel[b]).join(' – ');
  assert.strictEqual(q.choices[q.answer], sorted, 'angle answer is not the sorted order');
  checks++;
}

// ---------- hole: fold every square FORWARD and see which ones land on a punch ----------
// (the app works backwards from the punch; this works forwards from the paper)
function holesForward(m) {
  const side = (L, p) => L.a * p[0] + L.b * p[1] - L.c;
  const reflect = (L, p) => { const k = (2 * side(L, p)) / (L.a * L.a + L.b * L.b); return [p[0] - k * L.a, p[1] - k * L.b]; };
  const out = [];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let p = [i + 0.5, j + 0.5];
    m.lines.forEach((L, k) => { if (m.movers[k] * side(L, p) > 1e-9) p = reflect(L, p); });
    if (m.punches.some((q) => Math.abs(q[0] - p[0]) < 1e-6 && Math.abs(q[1] - p[1]) < 1e-6)) out.push(i + ',' + j);
  }
  return out.sort().join(' ');
}
// read the holes drawn in an answer picture (centre = 6 + (i + 0.5) * 20)
const drawnHoles = (svg) => Array.from(svg.matchAll(/class="punch" cx="([\d.]+)" cy="([\d.]+)"/g))
  .map((m) => Math.round((Number(m[1]) - 6) / 20 - 0.5) + ',' + Math.round((Number(m[2]) - 6) / 20 - 0.5)).sort().join(' ');
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.hole(d);
  const truth = holesForward(q.meta);
  assert.strictEqual(drawnHoles(q.choices[q.answer]), truth, 'hole answer does not match forward folding');
  q.choices.forEach((c, k) => { if (k !== q.answer) assert.notStrictEqual(drawnHoles(c), truth, 'a wrong hole choice is also right'); });
  checks++;
}

// ---------- cube: count painted sides straight from the cubes ----------
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.cube(d);
  const v = q.meta.vox;
  let n = 0;
  v.each((x, y, z) => {
    let sides = v.get(x, y, z + 1) ? 0 : 1; // top
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (!v.get(x + a, y + b, z)) sides++;
    if (sides === q.meta.k) n++;
  });
  assert.strictEqual(q.answer, n - 1, 'cube answer count is wrong');
  // no floating cubes (every cube sits on the floor or another cube)
  v.each((x, y, z) => assert.ok(z === 0 || v.get(x, y, z - 1), 'floating cube'));
  checks++;
}

// ---------- keyhole: correct = a real silhouette; wrong ones match none, in any turn ----------
// Written separately from the app. A flat shape = the list of quarter-centres it covers
// (×6 so they are whole numbers). A silhouette is found by walking along each line of sight.
const QPTS = [[3, 1], [5, 3], [3, 5], [1, 3]]; // centres of the S, E, N, W quarters of a 6×6 square
function insideObj(o, p) {
  const c = p.map(Math.floor), code = o.get(c[0], c[1], c[2]);
  if (!code) return false;
  if (code === 1) return true;
  const n = U.NORMALS[code - 2]; // a wedge keeps the half away from its slope direction
  return n[0] * (p[0] - c[0] - 0.5) + n[1] * (p[1] - c[1] - 0.5) + n[2] * (p[2] - c[2] - 0.5) < 0;
}
function silhouettes(o) {
  const N = o.X;
  const looks = [(a, b, t) => [a, t, b], (a, b, t) => [t, a, b], (a, b, t) => [a, b, t]]; // front, side, top
  return looks.map((at) => {
    const out = [];
    for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) for (const [qx, qy] of QPTS) {
      let hit = false;
      for (let t = 0.025; t < N && !hit; t += 0.05) hit = insideObj(o, at(u + qx / 6, w + qy / 6, t));
      if (hit) out.push([6 * u + qx, 6 * w + qy]);
    }
    return out;
  });
}
function maskPts(g) {
  const out = [];
  g.forEach((col, u) => col.forEach((m, w) => QPTS.forEach(([qx, qy], q) => { if ((m >> q) & 1) out.push([6 * u + qx, 6 * w + qy]); })));
  return out;
}
function turns(list, N) { // 4 rotations × 2 mirror images of a point list
  const S = 6 * N, out = [];
  let p = list;
  for (let i = 0; i < 4; i++) {
    out.push(p, p.map(([x, y]) => [S - x, y]));
    p = p.map(([x, y]) => [y, S - x]);
  }
  return out.map((q) => q.map(String).sort().join(';'));
}
let slopedKeyholes = 0;
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.keyhole(d);
  const N = q.meta.obj.X;
  const all = new Set(silhouettes(q.meta.obj).flatMap((s) => turns(s, N)));
  assert.ok(all.has(turns(maskPts(q.meta.correct), N)[0]), 'keyhole answer is not a silhouette');
  assert.strictEqual(q.choices.length, 1 + q.meta.wrong.length, 'a keyhole choice is not being checked');
  for (const w of q.meta.wrong) for (const t of turns(maskPts(w), N)) assert.ok(!all.has(t), 'a wrong keyhole also fits');
  assert.ok(q.meta.obj.connected(), 'keyhole object is in pieces');
  if (q.meta.obj.hasSlope()) slopedKeyholes++;
  checks++;
}
assert.ok(slopedKeyholes > RUNS / 2, 'medium/hard keyholes should often have slopes');

// ---------- top/front/end: hand-checked object, then generated ones ----------
{
  // 2×2×2 block with its back-right-top cube removed.
  const v = new U.Vox(2, 2, 2);
  for (let x = 0; x < 2; x++) for (let y = 0; y < 2; y++) for (let z = 0; z < 2; z++) v.set(x, y, z, 1);
  v.set(1, 1, 1, 0);
  const front = U.orthoLines(v, 'front');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(front.hidden)), [[1, 1, 1, 2], [1, 1, 2, 1]], 'front view should show the notch as dashed');
  const top = U.orthoLines(v, 'top');
  assert.strictEqual(top.hidden.length, 0, 'top view sees the notch directly: no dashed lines');
  assert.ok(top.solid.length > 4, 'top view should draw the notch edges as solid');
  const end = U.orthoLines(v, 'end');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(end.hidden)), [], 'end view: notch is at the back-top, visible from the right');
  checks++;
}
{
  // A cube with a wedge on top: its top-right edge bevelled at 45° (slope faces right and up).
  const J = (x) => JSON.parse(JSON.stringify(x));
  const v = new U.Vox(1, 1, 2);
  v.set(0, 0, 0, 1);
  v.set(0, 0, 1, U.wedgeCode([1, 0, 1]));
  const front = U.orthoLines(v, 'front');
  assert.deepStrictEqual(J(front.solid), [[0, 0, 0, 2], [0, 0, 1, 0], [0, 2, 1, 1], [1, 0, 1, 1]], 'front: the bevel is one diagonal');
  assert.deepStrictEqual(J(front.sil), [[15, 9]], 'front outline: full square, then the lower-left half');
  const top = U.orthoLines(v, 'top');
  assert.deepStrictEqual(J(top.solid), [[0, 0, 0, 1], [0, 0, 1, 0], [0, 1, 1, 1], [1, 0, 1, 1]], 'top: the slope fills the square, no inner line');
  const end = U.orthoLines(v, 'end');
  assert.deepStrictEqual(J(end.solid), [[0, 0, 0, 2], [0, 0, 1, 0], [0, 1, 1, 1], [0, 2, 1, 2], [1, 0, 1, 2]], 'end: the slope is a rectangle above a line');
  assert.deepStrictEqual(J(end.hidden), [], 'end: nothing hidden');
  assert.ok(U.isoSvg(v).includes('color-mix'), '3-D picture should shade the sloped face');
  // Same, but bevelled on the top-LEFT: from the right side the face is flat and the slope is hidden.
  const w = new U.Vox(1, 1, 2);
  w.set(0, 0, 0, 1);
  w.set(0, 0, 1, U.wedgeCode([-1, 0, 1]));
  const wend = U.orthoLines(w, 'end');
  assert.deepStrictEqual(J(wend.hidden), [[0, 1, 1, 1]], 'end: the far-side slope shows as one dashed line');
  assert.deepStrictEqual(J(wend.solid), [[0, 0, 0, 2], [0, 0, 1, 0], [0, 2, 1, 2], [1, 0, 1, 2]], 'end: plain outline');
  // A wedge only joins a neighbour through a real face, never through its sloped side.
  const x = new U.Vox(2, 1, 1);
  x.set(0, 0, 0, U.wedgeCode([1, 0, 1])); // slope faces the cube on its right: they meet along an edge only
  x.set(1, 0, 0, 1);
  assert.ok(!x.connected(), 'a slope facing a cube does not join it');
  x.set(0, 0, 0, U.wedgeCode([-1, 0, 1])); // now its flat side faces the cube
  assert.ok(x.connected(), 'a flat side joins the cube');
  checks++;
}
for (const d of DIFFS) for (let r = 0; r < RUNS / 3; r++) {
  const q = P.gen.tfe(d);
  const right = U.orthoLines(q.meta.obj, q.meta.missing).key;
  for (const w of q.meta.wrong) assert.notStrictEqual(w.key, right, 'a wrong view equals the right one');
  checks++;
}

// ---------- pattern folding: check the net and every figure a second, separate way ----------
// Nothing here uses solid.js. The net is checked edge by edge against the solid and for overlap on
// a fine grid; what a figure shows is found by casting rays toward the viewer; and the turns of the
// solid are found by trying to send 3 corners onto every 3 corners at the same distances.
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len3 = (a) => Math.sqrt(dot3(a, a));
const det3 = (a, b, c) => dot3(a, cross3(b, c)); // determinant with columns a, b, c
const close = (x, y) => Math.abs(x - y) < 1e-6;
// Half the sum of p × (next p): as long as the polygon's area, pointing out of the side where its
// corners run counter-clockwise.
function areaVec(pts) {
  let s = [0, 0, 0];
  pts.forEach((p, k) => { s = add3(s, cross3(p, pts[(k + 1) % pts.length])); });
  return mul3(s, 0.5);
}
const shoelace = (poly) => poly.reduce((s, a, k) => { const b = poly[(k + 1) % poly.length]; return s + (a[0] * b[1] - b[0] * a[1]) / 2; }, 0);
// Winding number test: is p inside the polygon?
function winds(poly, p) {
  let w = 0;
  poly.forEach((a, k) => {
    const b = poly[(k + 1) % poly.length];
    const side = (b[0] - a[0]) * (p[1] - a[1]) - (p[0] - a[0]) * (b[1] - a[1]);
    if (a[1] <= p[1]) { if (b[1] > p[1] && side > 0) w++; } else if (b[1] <= p[1] && side < 0) w--;
  });
  return w !== 0;
}
function segDist(a, b, p) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
}
const nearEdge = (poly, p, e) => poly.some((a, k) => segDist(a, poly[(k + 1) % poly.length], p) < e);
const same2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
// Do segments A1A2 and B1B2 lie on one line and share a piece of it?
function alongEachOther(A1, A2, B1, B2) {
  const L = Math.hypot(A2[0] - A1[0], A2[1] - A1[1]), ux = (A2[0] - A1[0]) / L, uy = (A2[1] - A1[1]) / L;
  const off = (p) => Math.abs((p[0] - A1[0]) * uy - (p[1] - A1[1]) * ux); // distance from the line
  if (off(B1) > 1e-6 || off(B2) > 1e-6) return false;
  const t1 = (B1[0] - A1[0]) * ux + (B1[1] - A1[1]) * uy, t2 = (B2[0] - A1[0]) * ux + (B2[1] - A1[1]) * uy;
  return Math.min(L, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)) > 1e-4;
}

// The solid is closed, every face is flat, and faces list their corners counter-clockwise from outside.
function checkSolid(V, F) {
  const used = new Set();
  F.forEach((f) => f.forEach((a, k) => {
    const key = a + '>' + f[(k + 1) % f.length];
    assert.ok(!used.has(key), 'solid: two faces run along an edge the same way');
    used.add(key);
  }));
  for (const key of used) { const [a, b] = key.split('>'); assert.ok(used.has(b + '>' + a), 'solid has a hole'); }
  F.forEach((f) => { const n = areaVec(f.map((i) => V[i])); f.forEach((i) => assert.ok(Math.abs(dot3(n, sub3(V[i], V[f[0]]))) < 1e-9, 'a face is not flat')); });
  const volume = F.reduce((s, f) => s + dot3(areaVec(f.map((i) => V[i])), V[f[0]]) / 3, 0);
  assert.ok(volume > 0.1, 'solid faces point inward');
}
// The pattern is a real net of the solid: same face shapes, printed side up, faces touch only along a
// shared edge with matching corners, one piece, and no paper lies on top of other paper.
function checkNet(V, F, pos) {
  assert.strictEqual(pos.length, F.length, 'net has the wrong number of faces');
  F.forEach((f, i) => {
    assert.ok(shoelace(pos[i]) > 0, 'a net face is printed side down (mirror image)');
    for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) {
      const flatLen = Math.hypot(pos[i][a][0] - pos[i][b][0], pos[i][a][1] - pos[i][b][1]);
      assert.ok(close(flatLen, len3(sub3(V[f[a]], V[f[b]]))), 'a net face is the wrong shape');
    }
  });
  const group = F.map((_, i) => i);
  const top = (i) => (group[i] === i ? i : (group[i] = top(group[i])));
  let folds = 0;
  for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) {
    const fi = F[i], fj = F[j];
    fi.forEach((a, k) => {
      const b = fi[(k + 1) % fi.length], A1 = pos[i][k], A2 = pos[i][(k + 1) % fi.length];
      fj.forEach((c, m) => {
        const e = fj[(m + 1) % fj.length], B1 = pos[j][m], B2 = pos[j][(m + 1) % fj.length];
        if (!alongEachOther(A1, A2, B1, B2)) return;
        assert.ok(a === e && b === c, 'net faces touch along a line that is not a shared edge');
        assert.ok(same2(A1, B2) && same2(A2, B1), 'a fold in the net does not line up');
        folds++;
        group[top(i)] = top(j);
      });
    });
  }
  assert.strictEqual(folds, F.length - 1, 'net folds do not make one tree');
  assert.ok(F.every((_, i) => top(i) === top(0)), 'net is in more than one piece');
  const boxes = pos.map((p) => [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))]);
  const X0 = Math.min(...boxes.map((b) => b[0])), Y0 = Math.min(...boxes.map((b) => b[1]));
  const X1 = Math.max(...boxes.map((b) => b[2])), Y1 = Math.max(...boxes.map((b) => b[3])), h = 0.05;
  for (let x = X0 + 0.29 * h; x < X1; x += h) for (let y = Y0 + 0.53 * h; y < Y1; y += h) {
    let n = 0;
    pos.forEach((p, i) => {
      const b = boxes[i];
      if (x > b[0] && x < b[2] && y > b[1] && y < b[3] && winds(p, [x, y]) && !nearEdge(p, [x, y], 1e-3)) n++;
    });
    assert.ok(n <= 1, 'net faces overlap');
  }
}
// How much of each face (screen area) you see looking from direction d: cast a ray from points on
// the face toward your eye and see if another face is in the way.
function visibleArea(V, F, dir) {
  const d = mul3(dir, 1 / len3(dir));
  const fs = F.map((f) => {
    const pts = f.map((i) => V[i]), av = areaVec(pts), n = mul3(av, 1 / len3(av));
    const e1 = mul3(sub3(pts[1], pts[0]), 1 / len3(sub3(pts[1], pts[0]))), e2 = cross3(n, e1);
    return { pts, n, e1, e2, area: len3(av), flat: pts.map((p) => [dot3(sub3(p, pts[0]), e1), dot3(sub3(p, pts[0]), e2)]) };
  });
  return fs.map((A, j) => {
    const facing = dot3(A.n, d);
    if (facing <= 0) return 0;
    const xs = A.flat.map((p) => p[0]), ys = A.flat.map((p) => p[1]), h = Math.min(0.1, Math.sqrt(A.area) / 8);
    let tot = 0, seen = 0;
    for (let x = Math.min(...xs) + 0.31 * h; x < Math.max(...xs); x += h) for (let y = Math.min(...ys) + 0.57 * h; y < Math.max(...ys); y += h) {
      if (!winds(A.flat, [x, y]) || nearEdge(A.flat, [x, y], 1e-3)) continue;
      tot++;
      const p = add3(A.pts[0], add3(mul3(A.e1, x), mul3(A.e2, y)));
      const blocked = fs.some((B, k) => {
        const den = dot3(B.n, d);
        if (k === j || Math.abs(den) < 1e-12) return false;
        const t = dot3(B.n, sub3(B.pts[0], p)) / den;
        if (t < 1e-7) return false;
        const r = sub3(add3(p, mul3(d, t)), B.pts[0]);
        return winds(B.flat, [dot3(r, B.e1), dot3(r, B.e2)]);
      });
      if (!blocked) seen++;
    }
    return tot ? (seen / tot) * A.area * facing : 0;
  });
}
// Every turn that puts corner set A exactly onto corner set B, as a corner map (A's i → B's vmap[i]).
function turnsOnto(A, B) {
  if (A.length !== B.length) return [];
  let tri = null;
  for (let i = 0; i < A.length && !tri; i++) for (let j = i + 1; j < A.length && !tri; j++) for (let k = j + 1; k < A.length && !tri; k++) {
    if (Math.abs(det3(A[i], A[j], A[k])) > 1e-3) tri = [A[i], A[j], A[k]];
  }
  const [a, b, c] = tri, D = det3(a, b, c), out = [];
  for (const p of B) for (const q of B) for (const r of B) {
    if (!close(len3(p), len3(a)) || !close(len3(q), len3(b)) || !close(len3(r), len3(c))) continue;
    if (!close(len3(sub3(p, q)), len3(sub3(a, b))) || !close(len3(sub3(q, r)), len3(sub3(b, c))) || !close(len3(sub3(p, r)), len3(sub3(a, c)))) continue;
    if (det3(p, q, r) * D < 0) continue; // a mirror image, not a turn
    // v = x·a + y·b + z·c (Cramer's rule)  →  turned v = x·p + y·q + z·r
    const T = (v) => add3(add3(mul3(p, det3(v, b, c) / D), mul3(q, det3(a, v, c) / D)), mul3(r, det3(a, b, v) / D));
    const vmap = A.map((v) => { const w = T(v); return B.findIndex((u) => len3(sub3(u, w)) < 1e-6); });
    if (!vmap.includes(-1)) out.push(vmap);
  }
  return out;
}
const faceKey = (f) => f.slice().sort((x, y) => x - y).join();
// After a turn, which shading lands on each face of the figure?
function shadingAfter(solid, shade, fig, vmap) {
  const at = new Map(fig.F.map((f, g) => [faceKey(f), g]));
  const out = new Array(fig.F.length);
  solid.F.forEach((f, i) => { out[at.get(faceKey(f.map((v) => vmap[v])))] = shade[i]; });
  return out;
}

for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.fold(d);
  const { solid, shade, net, shown } = q.meta;
  checkSolid(solid.V, solid.F);
  checkNet(solid.V, solid.F, net.pos);
  assert.strictEqual((q.figure.match(/class="sf sk"/g) || []).length, shade.filter((s) => s === 'k').length, 'pattern shows the wrong black faces');
  shown.forEach((fig, i) => {
    const seen = visibleArea(fig.V, fig.F, fig.d);
    const looks = turnsOnto(solid.V, fig.V).map((vmap) => shadingAfter(solid, shade, fig, vmap));
    if (i === q.answer) {
      // some turn of the real solid shows exactly this (every face you can see at all matches)
      assert.ok(looks.some((t) => seen.every((a, g) => a === 0 || t[g] === fig.shade[g])), 'right figure cannot be folded from the pattern');
    } else {
      // every turn of the real solid differs on a face you can clearly see (or the shape is different)
      assert.ok(looks.every((t) => seen.some((a, g) => a >= 0.06 && t[g] !== fig.shade[g])), 'a wrong figure could be folded from the pattern');
    }
  });
  checks++;
}

console.log('correctness: ' + checks + ' questions re-solved, all match');
