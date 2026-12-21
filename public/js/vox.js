/*
 * vox.js — 3-D objects built from unit cells, and how to draw them.
 *
 * Every cell holds a code:
 *   0      empty
 *   1      full cube
 *   2..13  WEDGE: a cube cut in half along a diagonal, which gives the object a 45° slope.
 *          Code 2 + i means the sloped face points along NORMALS[i]
 *          (the half of the cube on that side is cut away).
 *
 *     full cube (1)        wedge with NORMALS = [1, 0, 1]  (seen from the front)
 *      +------+             +
 *      |      |             |\
 *      |      |             |  \   <- sloped face, pointing right and up
 *      +------+             +----+
 *
 *   blockObject  random objects for keyholes and top-front-end (optionally with slopes)
 *   isoSvg       3-D picture, painter's algorithm (far cells first, near cells drawn over them)
 *   orthoLines   top / front / end drawing: solid lines for visible edges, dashed for hidden
 *
 * Axes: x = left→right, y = front→back, z = bottom→top.
 */
(function (P) {
  'use strict';
  const U = P.U;
  const { range, randInt, pick, shuffle, r2, pts, svg, mergeSegs, QC, QCORNER } = U;

  // ---------- vector helpers ----------
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const fromCentre = (l) => [l[0] - 0.5, l[1] - 0.5, l[2] - 0.5];

  // ---------- cell shapes ----------
  // The 12 slope directions: two axes at +1 or -1, the third 0.
  const NORMALS = [];
  for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) for (const sa of [1, -1]) for (const sb of [1, -1]) {
    const n = [0, 0, 0];
    n[a] = sa; n[b] = sb;
    NORMALS.push(n);
  }
  const wedgeCode = (n) => 2 + NORMALS.findIndex((m) => m[0] === n[0] && m[1] === n[1] && m[2] === n[2]);

  // Is point l inside a cell? l = position within the cell, each coordinate 0..1.
  function inCell(code, l) {
    if (code === 0) return false;
    if (code === 1) return true;
    return dot(NORMALS[code - 2], fromCentre(l)) < 0; // the kept half is on the far side of the cut
  }

  // OTHER[a] = the two axes lying flat on a face that is square-on to axis a.
  const OTHER = [[1, 2], [0, 2], [0, 1]];
  // FACE[code][axis][side] = the quarters of that cube face the cell covers (side 0 = low, 1 = high).
  // Two neighbouring cells only touch if their facing masks overlap: a sloped side touches nothing.
  const FACE = range(14).map((code) => [0, 1, 2].map((a) => [0, 1].map((side) => {
    let m = 0;
    QC.forEach((q, bit) => {
      const l = [0, 0, 0];
      l[a] = side ? 0.999 : 0.001;
      l[OTHER[a][0]] = q[0]; l[OTHER[a][1]] = q[1];
      if (inCell(code, l)) m |= 1 << bit;
    });
    return m;
  })));

  // ---------- Vox: a 3-D grid of cells ----------
  function Vox(X, Y, Z) {
    this.X = X; this.Y = Y; this.Z = Z;
    this.d = new Uint8Array(X * Y * Z); // one cell code each
  }
  Vox.prototype.inb = function (x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.X && y < this.Y && z < this.Z;
  };
  Vox.prototype.get = function (x, y, z) {
    return this.inb(x, y, z) ? this.d[x + this.X * (y + this.Y * z)] : 0;
  };
  // v: true / false (cube or nothing) or a cell code number
  Vox.prototype.set = function (x, y, z, v) {
    this.d[x + this.X * (y + this.Y * z)] = typeof v === 'number' ? v : v ? 1 : 0;
  };
  Vox.prototype.clone = function () {
    const c = new Vox(this.X, this.Y, this.Z);
    c.d.set(this.d);
    return c;
  };
  Vox.prototype.each = function (fn) {
    for (let z = 0; z < this.Z; z++) for (let y = 0; y < this.Y; y++) for (let x = 0; x < this.X; x++) {
      const code = this.get(x, y, z);
      if (code) fn(x, y, z, code);
    }
  };
  Vox.prototype.count = function () { let n = 0; for (const v of this.d) if (v) n++; return n; };
  Vox.prototype.hasSlope = function () { return this.d.some((v) => v >= 2); };
  // Is a point (in object coordinates) inside the solid?
  Vox.prototype.inside = function (p) {
    const c = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
    const code = this.get(c[0], c[1], c[2]);
    return code !== 0 && inCell(code, [p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  };
  // Is the object one solid piece? Cells count as joined only through faces they really share.
  Vox.prototype.connected = function () {
    const all = [];
    this.each((x, y, z) => all.push([x, y, z]));
    if (!all.length) return false;
    const seen = new Set([all[0].join()]);
    const stack = [all[0]];
    while (stack.length) {
      const p = stack.pop(), code = this.get(p[0], p[1], p[2]);
      for (let a = 0; a < 3; a++) for (const dir of [1, -1]) {
        const q = p.slice();
        q[a] += dir;
        const other = this.get(q[0], q[1], q[2]);
        if (!other || seen.has(q.join())) continue;
        if (FACE[code][a][dir > 0 ? 1 : 0] & FACE[other][a][dir > 0 ? 0 : 1]) { seen.add(q.join()); stack.push(q); }
      }
    }
    return seen.size === all.length;
  };
  /*
   * Is p on a real edge of the solid (a crease or corner), rather than inside a flat face?
   * Look at 16 points on a tiny circle around p, square-on to the edge direction:
   *   none or all inside        -> p is not on the surface at all
   *   exactly half, a clean half -> p sits on one flat face (no edge)
   *   anything else             -> a real edge
   * The circle points sit between the 45° directions, so they never land exactly on a face.
   */
  Vox.prototype.isEdge = function (p, dir) {
    const d = unit(dir);
    const a = unit(cross(d, Math.abs(d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const b = cross(d, a);
    const r = 0.01, ins = [];
    for (let k = 0; k < 16; k++) {
      const t = ((k + 0.5) * Math.PI) / 8;
      const c = Math.cos(t) * r, s = Math.sin(t) * r;
      ins.push(this.inside([p[0] + c * a[0] + s * b[0], p[1] + c * a[1] + s * b[1], p[2] + c * a[2] + s * b[2]]));
    }
    const n = ins.filter(Boolean).length;
    if (n === 0 || n === 16) return false;
    if (n === 8 && ins.every((v, k) => k >= 8 || v !== ins[k + 8])) return false;
    return true;
  };

  // Turn or mirror an object. M = 3x3 matrix of 0 / ±1 (one non-zero per row), e.g.
  // [[0,-1,0],[1,0,0],[0,0,1]] turns it a quarter turn about the upright axis.
  function turnVox(v, M) {
    const dims = [v.X, v.Y, v.Z];
    const mul = (p) => M.map((row) => row[0] * p[0] + row[1] * p[1] + row[2] * p[2]);
    const size = mul(dims).map(Math.abs);
    const r = new Vox(size[0], size[1], size[2]);
    v.each((x, y, z, code) => {
      // turn the cell's centre, then slide negative coordinates back into the box
      const c = mul([x + 0.5, y + 0.5, z + 0.5]).map((t, i) => (t < 0 ? t + size[i] : t) - 0.5);
      r.set(c[0], c[1], c[2], code >= 2 ? wedgeCode(mul(NORMALS[code - 2])) : code);
    });
    return r;
  }

  // ---------- random blocky objects (keyholes + top/front/end) ----------
  // A "skyline": N column heights made of 2–3 flat runs, at least one run full height.
  function skyline(N) {
    const runs = randInt(2, Math.min(3, N));
    const cuts = shuffle(range(N - 1).map((i) => i + 1)).slice(0, runs - 1).sort((a, b) => a - b);
    const bounds = [0].concat(cuts, [N]);
    const full = randInt(0, runs - 1);
    const hs = [];
    for (let r = 0; r < runs; r++) {
      const h = r === full ? N : randInt(1, N - 1);
      for (let u = bounds[r]; u < bounds[r + 1]; u++) hs[u] = h;
    }
    return hs;
  }
  // A 2-D profile g[u][w] (w points up): steps, an overhang, a notch cut from the top,
  // or (if allowed) a window: a hole cut right through the middle.
  function profile(N, allowWindow) {
    const style = Math.random();
    const g = range(N).map(() => range(N).map(() => true));
    if (allowWindow && N >= 4 && style < 0.25) {
      const a = randInt(1, N - 3), b = randInt(a, N - 2); // never touches the outer edge
      const c = randInt(1, N - 3), d = randInt(c, N - 2);
      for (let u = a; u <= b; u++) for (let w = c; w <= d; w++) g[u][w] = false;
      if (Math.random() < 0.5) { const hs = skyline(N); for (let u = 0; u < N; u++) for (let w = hs[u]; w < N; w++) g[u][w] = false; }
    } else if (style < 0.5) {
      const hs = skyline(N);
      for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) g[u][w] = w < hs[u];
    } else if (style < 0.7) {
      const hs = skyline(N);
      for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) g[u][w] = w >= N - hs[u];
    } else {
      const a = randInt(0, N - 2), b = randInt(a, Math.min(N - 1, a + N - 3));
      const depth = randInt(1, N - 2);
      for (let u = a; u <= b; u++) for (let w = N - depth; w < N; w++) g[u][w] = false;
    }
    return g;
  }
  /*
   * Cut up to `count` 45° slopes into a profile. Each slope turns one square into a half-square:
   *   - trim an outside corner of a filled square (a bevel), or
   *   - fill an inside corner of an empty square (a ramp).
   * dirs = the slope directions allowed, as [du, dw] pairs. Returns codes: 0, 1 or [du, dw].
   */
  function slopeProfile(g, count, dirs) {
    const N = g.length, H = g[0].length;
    let c = g.map((col) => col.map((on) => (on ? 1 : 0)));
    const at = (u, w) => (u >= 0 && w >= 0 && u < N && w < H ? c[u][w] : 0);
    for (let k = 0; k < count; k++) {
      const opts = [];
      for (let u = 0; u < N; u++) for (let w = 0; w < H; w++) for (const [du, dw] of dirs) {
        const ahead = [at(u + du, w), at(u, w + dw)], behind = [at(u - du, w), at(u, w - dw)];
        if (c[u][w] === 1 && ahead.every((v) => v === 0)) opts.push([u, w, du, dw]); // bevel an outside corner
        if (c[u][w] === 0 && behind.every((v) => v === 1)) opts.push([u, w, du, dw]); // ramp an inside corner
      }
      if (!opts.length) break;
      const [u, w, du, dw] = pick(opts);
      c = c.map((col, i) => col.map((v, j) => (i === u && j === w ? [du, dw] : v)));
    }
    return c;
  }
  /*
   * Object = front profile pushed back ∩ side profile pushed across (∩ optional top profile).
   * slope = { view, count }: cut `count` slopes into one profile. `view` is the direction the
   * 3-D picture is seen from; slopes are chosen so none is seen exactly edge-on (as a line).
   */
  const PLANE = [[0, 2], [1, 2], [0, 1]]; // the axes of the front (x,z), side (y,z) and top (x,y) profiles
  function blockObject(N, useTop, allowWindow, slope) {
    // Only one profile may get a window, so the object stays one solid piece more often.
    const w = allowWindow ? randInt(0, 2) : -1;
    const prof = [profile(N, w === 0), profile(N, w === 1), useTop ? profile(N, w === 2) : null];
    const codes = prof.map((g) => g && g.map((col) => col.map((on) => (on ? 1 : 0))));
    if (slope) {
      const k = pick(useTop ? [0, 1, 2] : [0, 1]);
      const [i, j] = PLANE[k];
      // A slope pointing [view_i, view_j] faces the viewer; the opposite one faces away.
      // (Pointing any other way it would be seen exactly edge-on, as a single line.)
      const toward = [slope.view[i], slope.view[j]], away = [-slope.view[i], -slope.view[j]];
      // Mostly slopes you can see in the 3-D picture; sometimes one on the hidden side as well.
      const dirs = Math.random() < 0.8 ? [toward] : [toward, away];
      codes[k] = slopeProfile(prof[k], slope.count, dirs);
    }
    const v = new Vox(N, N, N);
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
      const cs = [codes[0][x][z], codes[1][y][z], codes[2] ? codes[2][x][y] : 1];
      if (cs.some((c) => c === 0)) continue;
      const k = cs.findIndex((c) => Array.isArray(c));
      if (k < 0) { v.set(x, y, z, 1); continue; }
      const n = [0, 0, 0];
      n[PLANE[k][0]] = cs[k][0]; n[PLANE[k][1]] = cs[k][1];
      v.set(x, y, z, wedgeCode(n));
    }
    return v;
  }

  // ---------- isometric drawing ----------
  // Viewer looks from (+x,+y,+z) toward the origin, so faces pointing +x, +y and +z are visible.
  // Screen x uses (y - x) rather than (x - y) so the picture is a true view, not a mirror image
  // (that matters for the pattern-folding cubes, where left/right handedness is the whole point).
  const C30 = Math.cos(Math.PI / 6);
  const isoPt = (q, u) => [(q[1] - q[0]) * C30 * u, (q[0] + q[1]) * 0.5 * u - q[2] * u];
  const FACE_FILL = ['var(--fx)', 'var(--fy)', 'var(--fz)'];
  // A sloped face is shaded halfway between the two flat faces it leans between.
  function faceFill(n) {
    const up = [0, 1, 2].filter((a) => n[a] > 0);
    return up.length === 1 ? FACE_FILL[up[0]] : `color-mix(in srgb, ${FACE_FILL[up[0]]}, ${FACE_FILL[up[1]]})`;
  }

  // The faces of each kind of cell: { n: outward direction, axis (3 = sloped), p: corners in order }.
  function ringOrder(ps) { // put 4 corners of a rectangle in order around it
    const out = [ps[0]], rest = ps.slice(1);
    while (rest.length) {
      const last = out[out.length - 1];
      const i = rest.findIndex((q) => Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]) < 1.6); // not the far corner
      out.push(rest.splice(i, 1)[0]);
    }
    return out;
  }
  const SHAPES = range(14).map((code) => {
    if (code === 0) return [];
    const faces = [];
    const cut = code >= 2 ? NORMALS[code - 2] : null;
    const keep = (p) => !cut || dot(cut, fromCentre(p)) <= 1e-9;
    for (let a = 0; a < 3; a++) for (const side of [0, 1]) {
      const [b, c] = OTHER[a];
      const corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([s, t]) => { const p = [0, 0, 0]; p[a] = side; p[b] = s; p[c] = t; return p; });
      const poly = corners.filter(keep); // a cut face keeps 3 corners (a triangle); a sloped-away side keeps 2 (only an edge)
      if (poly.length < 3) continue;
      const n = [0, 0, 0];
      n[a] = side ? 1 : -1;
      faces.push({ n, axis: a, p: poly });
    }
    if (cut) {
      const on = [];
      for (let i = 0; i < 8; i++) { const p = [i & 1, (i >> 1) & 1, (i >> 2) & 1]; if (Math.abs(dot(cut, fromCentre(p))) < 1e-9) on.push(p); }
      faces.push({ n: cut, axis: 3, p: ringOrder(on) });
    }
    return faces;
  });

  /*
   * mode 'cube'   -> outline every cube (cube counting)
   * mode 'merged' -> only outline real edges of the solid (keyholes, 3-D previews)
   * opt.fill(x,y,z,axis) can override a face colour (used for highlighting answers)
   */
  function isoSvg(vox, opt) {
    const o = opt || {};
    const u = o.unit || 24;
    const mode = o.mode || 'merged';
    const list = [];
    vox.each((x, y, z, code) => list.push([x, y, z, code]));
    // Painter's algorithm: far cells first (small x+y+z), near cells drawn over them.
    list.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const P2 = (q) => {
      const p = isoPt(q, u);
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
      return p;
    };
    const line = (A, B) => { const a = P2(A), b = P2(B); return `<line x1="${r2(a[0])}" y1="${r2(a[1])}" x2="${r2(b[0])}" y2="${r2(b[1])}"/>`; };
    const out = [];
    for (const [x, y, z, code] of list) {
      let faces = '', edges = '';
      for (const f of SHAPES[code]) {
        if (f.n[0] + f.n[1] + f.n[2] <= 0) continue; // turned away from the viewer
        if (f.axis < 3) {
          // Hidden if the next cell along covers this whole face.
          const nb = [x, y, z];
          nb[f.axis]++;
          if ((FACE[code][f.axis][1] & ~FACE[vox.get(nb[0], nb[1], nb[2])][f.axis][0]) === 0) continue;
        }
        const P3 = f.p.map((q) => [x + q[0], y + q[1], z + q[2]]);
        const fill = (f.axis < 3 && o.fill && o.fill(x, y, z, f.axis)) || faceFill(f.n);
        faces += `<polygon points="${pts(P3.map(P2))}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`;
        for (let i = 0; i < P3.length; i++) {
          const A = P3[i], B = P3[(i + 1) % P3.length], D = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
          // Where two slopes meet, an edge can be real for one half only, so check each half.
          const h0 = mode === 'cube' || vox.isEdge(lerp(A, B, 0.25), D);
          const h1 = mode === 'cube' || vox.isEdge(lerp(A, B, 0.75), D);
          const mid = lerp(A, B, 0.5);
          if (h0 && h1) edges += line(A, B);
          else { if (h0) edges += line(A, mid); if (h1) edges += line(mid, B); }
        }
      }
      out.push(faces + `<g class="edge">${edges}</g>`);
    }
    const pad = 4;
    return svg([x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], out.join(''), 'iso ' + (o.cls || ''));
  }

  // ---------- orthographic views (top / front / end) ----------
  // In a view, u runs across the drawing, w up it, and d is depth (0 = nearest the viewer).
  // at() turns (u, w, d) into a 3-D point. The end view looks from the right-hand (+x) side.
  const VIEWS = {
    front: { dims: (v) => [v.X, v.Z, v.Y], at: (v, u, w, d) => [u, d, w] },
    top: { dims: (v) => [v.X, v.Y, v.Z], at: (v, u, w, d) => [u, w, v.Z - d] },
    end: { dims: (v) => [v.Y, v.Z, v.X], at: (v, u, w, d) => [v.X - d, u, w] },
  };

  // A number naming a sloped plane, the same for every cell that lies on it (n and -n count as one).
  function planeKey(n, c) {
    const flip = (n[0] || n[1] || n[2]) < 0 ? -1 : 1;
    const m = [n[0] * flip, n[1] * flip, n[2] * flip];
    const offset = flip * (2 * dot(n, c) + n[0] + n[1] + n[2]); // 2 × (n·point) for points on the plane
    return 1000 + (wedgeCode(m) - 2) * 100 + offset + 50;
  }
  /*
   * Follow one line of sight from the viewer through the object and list each surface it crosses.
   * A flat surface is named by its depth (0..D), a sloped one by planeKey (1000+).
   * Two regions of a drawing look the same exactly when these lists match.
   */
  function raySeq(vox, V, pu, pw, D) {
    const seq = [];
    let inside = false; // is the line still inside material from the cell in front?
    for (let k = 0; k < D; k++) {
      const c = V.at(vox, pu, pw, k + 0.5).map(Math.floor);
      const code = vox.get(c[0], c[1], c[2]);
      let solid = code === 1, slopeIn = false, slopeOut = false, plane = 0;
      if (code >= 2) {
        // Which side of the cut is each end of this stretch on? (negative = the solid side)
        const n = NORMALS[code - 2];
        const f = (t) => { const q = V.at(vox, pu, pw, k + t); return dot(n, [q[0] - c[0] - 0.5, q[1] - c[1] - 0.5, q[2] - c[2] - 0.5]); };
        const f0 = f(0), f1 = f(1);
        solid = f0 < 0 || f1 < 0;
        slopeOut = f0 < 0 && f1 >= 0; // starts solid, leaves through the slope
        slopeIn = f0 >= 0 && f1 < 0; // enters through the slope
        plane = planeKey(n, c);
      }
      if (!solid) { if (inside) { seq.push(k); inside = false; } continue; }
      if (inside && slopeIn) { seq.push(k); inside = false; } // a gap before the slope: we left at this cell's front
      if (!inside) seq.push(slopeIn ? plane : k);
      if (slopeOut) seq.push(plane);
      inside = !slopeOut;
    }
    if (inside) seq.push(D);
    return seq;
  }

  /*
   * Split every square of the view into 4 quarters (see geom.js). Two touching regions get a
   * line between them when their surface lists differ:
   *   solid  (kind 1) = the nearest surface differs, so you can see the edge
   *   dashed (kind 2) = only surfaces further back differ, so the edge is hidden
   */
  function viewSlots(vox, view) {
    const V = VIEWS[view];
    const [W, H, D] = V.dims(vox);
    const seq = [], first = [];
    for (let u = 0; u < W; u++) for (let w = 0; w < H; w++) for (let q = 0; q < 4; q++) {
      const s = raySeq(vox, V, u + QC[q][0], w + QC[q][1], D);
      seq.push(s.join(','));
      first.push(s.length ? s[0] : -1);
    }
    const id = (u, w, q) => (u < 0 || w < 0 || u >= W || w >= H ? -1 : (u * H + w) * 4 + q);
    const kind = (a, b) => {
      const sa = a < 0 ? '' : seq[a], sb = b < 0 ? '' : seq[b];
      if (sa === sb) return 0;
      return (a < 0 ? -1 : first[a]) !== (b < 0 ? -1 : first[b]) ? 1 : 2;
    };
    const slots = []; // [kind, segment]
    for (let u = 0; u < W; u++) for (let w = 0; w < H; w++) for (let q = 0; q < 4; q++) {
      slots.push([kind(id(u, w, q), id(u, w, (q + 1) % 4)), [u + 0.5, w + 0.5, u + QCORNER[q][0], w + QCORNER[q][1]]]);
    }
    for (let u = -1; u < W; u++) for (let w = 0; w < H; w++) slots.push([kind(id(u, w, 1), id(u + 1, w, 3)), [u + 1, w, u + 1, w + 1]]);
    for (let u = 0; u < W; u++) for (let w = -1; w < H; w++) slots.push([kind(id(u, w, 2), id(u, w + 1, 0)), [u, w + 1, u + 1, w + 1]]);
    // silhouette: quarters where the line of sight hits anything
    const sil = range(W).map((u) => range(H).map((w) => [0, 1, 2, 3].reduce((m, q) => (seq[id(u, w, q)] ? m | (1 << q) : m), 0)));
    return { W, H, slots, sil, sig: slots.map((s) => s[0]).join('') };
  }
  // Quick fingerprint of a view: equal fingerprints mean identical drawings.
  const viewSig = (vox, view) => viewSlots(vox, view).sig;
  const linesKey = (L) => L.solid.map(String).join(';') + '|' + L.hidden.map(String).join(';');
  function orthoLines(vox, view) {
    const r = viewSlots(vox, view);
    const segs = (k) => mergeSegs(r.slots.filter((s) => s[0] === k).map((s) => s[1]));
    const L = { W: r.W, H: r.H, solid: segs(1), hidden: segs(2), sil: r.sil, sig: r.sig };
    L.key = linesKey(L);
    return L;
  }
  // Mirror a view left↔right (a classic wrong answer: drawing the left side instead of the right).
  function flipLines(L) {
    const f = (segs) => mergeSegs(segs.map((s) => [L.W - s[0], s[1], L.W - s[2], s[3]]));
    const M = { W: L.W, H: L.H, solid: f(L.solid), hidden: f(L.hidden), sil: L.sil.slice().reverse().map((c) => c.map(U.mirrorU)) };
    M.key = linesKey(M);
    return M;
  }
  // Line drawing body for a view, placed with its bottom-left at (ox, oy + H*s).
  function orthoBody(L, s, ox, oy) {
    const T = (x, y) => [ox + x * s, oy + (L.H - y) * s];
    const seg = (q, cls) => {
      const [a, b] = T(q[0], q[1]), [c, d] = T(q[2], q[3]);
      return `<line class="${cls}" x1="${r2(a)}" y1="${r2(b)}" x2="${r2(c)}" y2="${r2(d)}"/>`;
    };
    return L.hidden.map((q) => seg(q, 'hid')).join('') + L.solid.map((q) => seg(q, 'vis')).join('');
  }

  Object.assign(U, {
    NORMALS, wedgeCode, Vox, turnVox, blockObject, isoPt, isoSvg,
    orthoLines, viewSig, flipLines, orthoBody,
  });
})(window.PAT);
