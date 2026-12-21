// Correctness test: re-solves generated questions a SECOND, independent way and checks that
// the answer the app marks as right really is right, and that no wrong choice is also right.
// Run with: npm test
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

const ctx = { window: {}, console, Math, Set, Map, Array, Uint8Array, Object, Number, String, JSON, Error };
vm.createContext(ctx);
for (const f of ['geom', 'angle', 'hole', 'cube', 'keyhole', 'tfe', 'fold']) {
  vm.runInContext(fs.readFileSync(__dirname + '/../public/js/' + f + '.js', 'utf8'), ctx, { filename: f });
}
const P = ctx.window.PAT;
const U = P.U;
const DIFFS = ['easy', 'medium', 'hard'];
const RUNS = 60;
let checks = 0;

// ---------- angle: the marked order must be sorted by real size ----------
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
function silhouettes(o) {
  const N = o.X, grid = (f) => U.range(N).map((u) => U.range(N).map((w) => f(u, w)));
  const any = (f) => U.range(N).some(f);
  return [
    grid((x, z) => any((y) => o.get(x, y, z))), // front
    grid((y, z) => any((x) => o.get(x, y, z))), // side
    grid((x, y) => any((z) => o.get(x, y, z))), // top
  ];
}
function turns(g) { // 4 rotations x 2 mirror images, written independently of the app's version
  const rot = (h) => h[0].map((_, j) => h.map((row) => row[j]).reverse());
  const out = []; let h = g;
  for (let i = 0; i < 4; i++) { out.push(h, h.slice().reverse()); h = rot(h); }
  return out.map((t) => JSON.stringify(t));
}
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.keyhole(d);
  const sils = silhouettes(q.meta.obj);
  const all = new Set(sils.flatMap(turns));
  assert.ok(all.has(JSON.stringify(q.meta.correct)), 'keyhole answer is not a silhouette');
  for (const w of q.meta.wrong) for (const t of turns(w)) assert.ok(!all.has(t), 'a wrong keyhole also fits');
  assert.ok(q.meta.obj.connected(), 'keyhole object is in pieces');
  checks++;
}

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
for (const d of DIFFS) for (let r = 0; r < RUNS; r++) {
  const q = P.gen.fold(d);
  const { net, faces, view } = q.meta;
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
