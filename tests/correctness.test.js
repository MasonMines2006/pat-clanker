// Correctness test: re-solves generated questions a SECOND, independent way and checks that
// the answer the app marks as right really is right, and that no wrong choice is also right.
// Run with: npm test
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = { window: {}, console, Math, Set, Map, Array, Uint8Array, Object, Number, String, JSON, Error };
vm.createContext(ctx);
for (const f of ['geom', 'shape2d', 'vox', 'angle', 'hole', 'cube', 'keyhole', 'tfe', 'fold']) {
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

// ---------- pattern folding: roll a die across the net to find opposite faces ----------
// Independent of the app's frame maths: rolling a cube over each square prints the net onto it.
function opposites(cells) {
  const idx = new Map(cells.map((c, i) => [c.join(), i]));
  const ground = new Array(cells.length);
  // cube state: which body face is down / up / east / west / north / south
  const visit = (i, st) => {
    if (ground[i] !== undefined) return;
    ground[i] = st.d;
    const [u, v] = cells[i];
    const roll = {
      '1,0': { d: st.e, u: st.w, e: st.u, w: st.d, n: st.n, s: st.s },
      '-1,0': { d: st.w, u: st.e, w: st.u, e: st.d, n: st.n, s: st.s },
      '0,1': { d: st.n, u: st.s, n: st.u, s: st.d, e: st.e, w: st.w },
      '0,-1': { d: st.s, u: st.n, s: st.u, n: st.d, e: st.e, w: st.w },
    };
    for (const k in roll) { const [a, b] = k.split(',').map(Number); const j = idx.get([u + a, v + b].join()); if (j !== undefined) visit(j, roll[k]); }
  };
  visit(0, { d: 'D', u: 'U', e: 'E', w: 'W', n: 'N', s: 'S' });
  const opp = { D: 'U', U: 'D', E: 'W', W: 'E', N: 'S', S: 'N' };
  return { ground, isOpp: (i, j) => opp[ground[i]] === ground[j] };
}
// Can some turn of the folded cube show exactly this view? Tries all 24 turns (rotation matrices
// with determinant +1). A printed pattern may look the same after a quarter or half turn (SYM).
const ROTS24 = [];
for (const p of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) for (let s = 0; s < 8; s++) {
  const R = [0, 1, 2].map((i) => { const row = [0, 0, 0]; row[p[i]] = s & (1 << i) ? -1 : 1; return row; });
  const det = R[0][0] * (R[1][1] * R[2][2] - R[1][2] * R[2][1]) - R[0][1] * (R[1][0] * R[2][2] - R[1][2] * R[2][0]) + R[0][2] * (R[1][0] * R[2][1] - R[1][1] * R[2][0]);
  if (det === 1) ROTS24.push(R);
}
const SYM = { blank: 4, solid: 4, gray: 4, dot: 4, ring: 4, cross: 4, plus: 4, stripe: 2, diag: 2, tri: 1, corner: 1, arrow: 1, half: 1 };
const mulV = (R, a) => R.map((row) => row[0] * a[0] + row[1] * a[1] + row[2] * a[2]);
const crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function samePrint(pid, N, Ua, Ub) { // same pattern direction, allowing the pattern's own symmetry
  assert.ok(SYM[pid] !== undefined, 'test does not know pattern ' + pid);
  let u = Ua;
  for (let k = 0; k < 4; k++) { if (k % (4 / SYM[pid]) === 0 && u.join() === Ub.join()) return true; u = crossV(N, u); }
  return false;
}
const cubeShows = (faces, view) => ROTS24.some((R) => view.every((v) => {
  const g = faces.find((f) => mulV(R, f.N).join() === v.N.join());
  return g && g.pid === v.pid && samePrint(v.pid, v.N, mulV(R, g.U), v.U);
}));

for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.fold(d);
  const { net, faces, view } = q.meta;
  // the right cube is some turn of the folded net; no wrong cube is (or it would be right too)
  assert.ok(cubeShows(faces, view), 'right cube cannot be made from the pattern');
  for (const w of q.meta.wrong) assert.ok(!cubeShows(faces, w), 'a wrong cube is just the right one turned');
  const o = opposites(net.cells);
  assert.strictEqual(new Set(o.ground).size, 6, 'net does not fold into a cube');
  // the app's opposite pairs must agree with the rolling method
  faces.forEach((f, i) => faces.forEach((g, j) => {
    if (i < j) assert.strictEqual(f.N.join() === g.N.map((n) => -n).join(), o.isOpp(i, j), 'opposite faces disagree');
  }));
  // the right cube never shows two faces that are opposite each other
  const pidOf = faces.map((f) => f.pid);
  const shown = view.map((f) => pidOf.indexOf(f.pid));
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) assert.ok(!o.isOpp(shown[a], shown[b]), 'right cube shows opposite faces');
  checks++;
}

console.log('correctness: ' + checks + ' questions re-solved, all match');
