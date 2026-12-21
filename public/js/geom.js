/*
 * geom.js — shared helpers used by every question generator.
 *
 *   randomness  ->  rand, randInt, pick, shuffle
 *   SVG output  ->  svg(), pts()
 *   voxels      ->  Vox (a 3-D grid of filled/empty unit cubes)
 *   drawing     ->  isoSvg (3-D isometric picture), orthoLines (2-D engineering view)
 *   2-D grids   ->  grid symmetry helpers used by the keyhole section
 *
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

  // ---------- voxels: a 3-D grid of unit cubes ----------
  // x = left→right, y = front→back, z = bottom→top
  function Vox(X, Y, Z) {
    this.X = X; this.Y = Y; this.Z = Z;
    this.d = new Uint8Array(X * Y * Z); // 1 = cube present
  }
  Vox.prototype.inb = function (x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.X && y < this.Y && z < this.Z;
  };
  Vox.prototype.get = function (x, y, z) {
    return this.inb(x, y, z) ? this.d[x + this.X * (y + this.Y * z)] : 0;
  };
  Vox.prototype.set = function (x, y, z, v) { this.d[x + this.X * (y + this.Y * z)] = v ? 1 : 0; };
  Vox.prototype.clone = function () {
    const c = new Vox(this.X, this.Y, this.Z);
    c.d.set(this.d);
    return c;
  };
  Vox.prototype.each = function (fn) {
    for (let z = 0; z < this.Z; z++) for (let y = 0; y < this.Y; y++) for (let x = 0; x < this.X; x++) {
      if (this.get(x, y, z)) fn(x, y, z);
    }
  };
  Vox.prototype.count = function () { let n = 0; for (const v of this.d) n += v; return n; };
  // Is every cube reachable from every other through shared faces? (one solid piece)
  Vox.prototype.connected = function () {
    const all = [];
    this.each((x, y, z) => all.push([x, y, z]));
    if (!all.length) return false;
    const seen = new Set([all[0].join()]);
    const stack = [all[0]];
    const D = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    while (stack.length) {
      const [x, y, z] = stack.pop();
      for (const [dx, dy, dz] of D) {
        const n = [x + dx, y + dy, z + dz];
        if (this.get(n[0], n[1], n[2]) && !seen.has(n.join())) { seen.add(n.join()); stack.push(n); }
      }
    }
    return seen.size === all.length;
  };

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
  // Object = front profile pushed back ∩ side profile pushed across (∩ optional top profile).
  function blockObject(N, useTop, allowWindow) {
    // Only one profile may get a window, so the object stays one solid piece more often.
    const w = allowWindow ? randInt(0, 2) : -1;
    const F = profile(N, w === 0), S = profile(N, w === 1), T = useTop ? profile(N, w === 2) : null;
    const v = new Vox(N, N, N);
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
      if (F[x][z] && S[y][z] && (!T || T[x][y])) v.set(x, y, z, 1);
    }
    return v;
  }

  // ---------- isometric drawing ----------
  // Viewer looks from (+x,+y,+z) toward the origin, so the +x, +y and +z faces are visible.
  // Screen x uses (y - x) rather than (x - y) so the picture is a true view, not a mirror image
  // (that matters for the pattern-folding cubes, where left/right handedness is the whole point).
  const C30 = Math.cos(Math.PI / 6);
  const isoPt = (q, u) => [(q[1] - q[0]) * C30 * u, (q[0] + q[1]) * 0.5 * u - q[2] * u];
  const FACE_FILL = ['var(--fx)', 'var(--fy)', 'var(--fz)'];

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
    vox.each((x, y, z) => list.push([x, y, z]));
    // Painter's algorithm: far cubes first (small x+y+z), near cubes drawn over them.
    list.sort((a, b) => (a[0] + a[1] + a[2]) - (b[0] + b[1] + b[2]));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const P2 = (q) => {
      const p = isoPt(q, u);
      x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
      return p;
    };
    const out = [];
    for (const [x, y, z] of list) {
      let faces = '', edges = '';
      for (let a = 0; a < 3; a++) {
        const nb = [x, y, z]; nb[a]++;
        if (vox.get(nb[0], nb[1], nb[2])) continue; // touching another cube: face hidden
        const b = (a + 1) % 3, c = (a + 2) % 3;
        const base = [x, y, z]; base[a]++;
        const corner = (i, j) => { const q = base.slice(); q[b] += i; q[c] += j; return q; };
        const p = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)].map(P2);
        const fill = (o.fill && o.fill(x, y, z, a)) || FACE_FILL[a];
        faces += `<polygon points="${pts(p)}" fill="${fill}" stroke="${fill}" stroke-width="0.6"/>`;
        // Each face edge: [corner i, corner j, axis the neighbour lies along, direction]
        const E = [[0, 1, c, -1], [1, 2, b, 1], [2, 3, c, 1], [3, 0, b, -1]];
        for (const [i, j, ax, dir] of E) {
          if (mode === 'merged') {
            // Skip the edge if a flush neighbouring face continues the same flat surface.
            const m = [x, y, z]; m[ax] += dir;
            const above = m.slice(); above[a]++;
            if (vox.get(m[0], m[1], m[2]) && !vox.get(above[0], above[1], above[2])) continue;
          }
          edges += `<line x1="${r2(p[i][0])}" y1="${r2(p[i][1])}" x2="${r2(p[j][0])}" y2="${r2(p[j][1])}"/>`;
        }
      }
      out.push(faces + `<g class="edge">${edges}</g>`);
    }
    const pad = 4;
    return svg([x0 - pad, y0 - pad, x1 - x0 + 2 * pad, y1 - y0 + 2 * pad], out.join(''), 'iso ' + (o.cls || ''));
  }

  // ---------- orthographic views (top / front / end) ----------
  // Each view: u = across the drawing, w = up the drawing, d = depth away from the viewer.
  const VIEWS = {
    front: { dims: (v) => [v.X, v.Z, v.Y], occ: (v, u, w, d) => v.get(u, d, w) },
    top: { dims: (v) => [v.X, v.Y, v.Z], occ: (v, u, w, d) => v.get(u, w, v.Z - 1 - d) },
    end: { dims: (v) => [v.Y, v.Z, v.X], occ: (v, u, w, d) => v.get(v.X - 1 - d, u, w) }, // right side
  };

  // Join touching collinear unit segments so dashed lines look continuous.
  function mergeSegs(segs) {
    const groups = {};
    for (const s of segs) {
      const vert = s[0] === s[2];
      const k = (vert ? 'v' : 'h') + (vert ? s[0] : s[1]);
      (groups[k] = groups[k] || []).push(vert ? [s[1], s[3]] : [s[0], s[2]]);
    }
    const out = [];
    for (const k in groups) {
      const vert = k[0] === 'v', c = Number(k.slice(1));
      const iv = groups[k].map((p) => [Math.min(p[0], p[1]), Math.max(p[0], p[1])]).sort((a, b) => a[0] - b[0]);
      let cur = iv[0].slice();
      for (let i = 1; i <= iv.length; i++) {
        if (i < iv.length && iv[i][0] <= cur[1]) { cur[1] = Math.max(cur[1], iv[i][1]); continue; }
        out.push(vert ? [c, cur[0], c, cur[1]] : [cur[0], c, cur[1], c]);
        if (i < iv.length) cur = iv[i].slice();
      }
    }
    return out.sort();
  }
  const linesKey = (L) => L.solid.map(String).join(';') + '|' + L.hidden.map(String).join(';');

  /*
   * Visible (solid) line: the nearest surface jumps in depth between two neighbouring cells.
   * Hidden (dashed) line: nearest surfaces match, but somewhere deeper the object changes.
   */
  function orthoLines(vox, view) {
    const V = VIEWS[view];
    const [W, H, D] = V.dims(vox);
    const mask = (u, w) => {
      if (u < 0 || w < 0 || u >= W || w >= H) return 0;
      let m = 0;
      for (let d = 0; d < D; d++) if (V.occ(vox, u, w, d)) m |= 1 << d;
      return m;
    };
    const nearest = (m) => { if (!m) return Infinity; let d = 0; while (!(m & (1 << d))) d++; return d; };
    const solid = [], hidden = [];
    const classify = (ma, mb, seg) => {
      if (nearest(ma) !== nearest(mb)) solid.push(seg);
      else if (ma !== mb) hidden.push(seg);
    };
    for (let u = -1; u < W; u++) for (let w = 0; w < H; w++) classify(mask(u, w), mask(u + 1, w), [u + 1, w, u + 1, w + 1]);
    for (let u = 0; u < W; u++) for (let w = -1; w < H; w++) classify(mask(u, w), mask(u, w + 1), [u, w + 1, u + 1, w + 1]);
    const sil = range(W).map((u) => range(H).map((w) => mask(u, w) !== 0));
    const L = { W, H, solid: mergeSegs(solid), hidden: mergeSegs(hidden), sil };
    L.key = linesKey(L);
    return L;
  }
  // Mirror a view left↔right (a classic wrong answer: drawing the left side instead of the right).
  function flipLines(L) {
    const f = (s) => [L.W - s[0], s[1], L.W - s[2], s[3]];
    const unit = (segs) => {
      const o = [];
      for (const s of segs) {
        const [a, b, c, d] = f(s);
        if (a === c) for (let y = Math.min(b, d); y < Math.max(b, d); y++) o.push([a, y, a, y + 1]);
        else for (let x = Math.min(a, c); x < Math.max(a, c); x++) o.push([x, b, x + 1, b]);
      }
      return mergeSegs(o);
    };
    const M = { W: L.W, H: L.H, solid: unit(L.solid), hidden: unit(L.hidden), sil: L.sil.slice().reverse() };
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

  // ---------- 2-D grid helpers (keyhole openings) ----------
  const gridKey = (g) => g.map((c) => c.map((b) => (b ? 1 : 0)).join('')).join('/');
  // All 8 rotations/reflections of a square grid.
  function gridTransforms(g) {
    const N = g.length, out = [];
    for (let k = 0; k < 8; k++) {
      const h = range(N).map(() => range(N).map(() => false));
      for (let u = 0; u < N; u++) for (let w = 0; w < N; w++) {
        let a = u, b = w;
        if (k & 4) [a, b] = [b, a];
        if (k & 1) a = N - 1 - a;
        if (k & 2) b = N - 1 - b;
        h[a][b] = g[u][w];
      }
      out.push(h);
    }
    return out;
  }
  const canonKey = (g) => gridTransforms(g).map(gridKey).sort()[0];
  const gridCount = (g) => g.reduce((n, c) => n + c.filter(Boolean).length, 0);
  function gridConnected(g) {
    const N = g.length, cells = [];
    for (let u = 0; u < N; u++) for (let w = 0; w < g[u].length; w++) if (g[u][w]) cells.push([u, w]);
    if (!cells.length) return false;
    const seen = new Set([cells[0].join()]), st = [cells[0]];
    while (st.length) {
      const [u, w] = st.pop();
      for (const [a, b] of [[u + 1, w], [u - 1, w], [u, w + 1], [u, w - 1]]) {
        if (g[a] && g[a][b] && !seen.has(a + ',' + b)) { seen.add(a + ',' + b); st.push([a, b]); }
      }
    }
    return seen.size === cells.length;
  }
  // Draw a filled grid shape (w up) as an opening cut in a plate.
  // scale = [sx, sy] draws the shape slightly bigger/smaller/stretched in the same plate
  // (the classic "almost fits" trap on the DAT).
  function gridSvg(g, s, cls, scale) {
    const N = g.length, M = 6, H = g[0].length;
    const X = (u) => M + u * s, Y = (w) => M + (H - w) * s;
    const PW = N * s + 2 * M, PH = H * s + 2 * M;
    let body = `<rect class="plate" x="0" y="0" width="${PW}" height="${PH}" rx="3"/>`;
    const [sx, sy] = scale || [1, 1];
    body += `<g transform="translate(${PW / 2} ${PH / 2}) scale(${sx} ${sy}) translate(${-PW / 2} ${-PH / 2})">`;
    for (let u = 0; u < N; u++) for (let w = 0; w < H; w++) {
      if (g[u][w]) body += `<rect class="hole" x="${X(u)}" y="${Y(w + 1)}" width="${s + 0.4}" height="${s + 0.4}"/>`;
    }
    // outline where filled meets empty
    const on = (u, w) => !!(g[u] && g[u][w]);
    let path = '';
    for (let u = 0; u <= N; u++) for (let w = 0; w < H; w++) if (on(u - 1, w) !== on(u, w)) path += `M${X(u)} ${Y(w)}V${Y(w + 1)}`;
    for (let u = 0; u < N; u++) for (let w = 0; w <= H; w++) if (on(u, w - 1) !== on(u, w)) path += `M${X(u)} ${Y(w)}H${X(u + 1)}`;
    body += `<path class="rim" d="${path}"/></g>`;
    return svg([0, 0, PW, PH], body, 'grid ' + (cls || ''));
  }

  P.U = {
    rand, randInt, pick, shuffle, range, r2, pts, svg, choices, retry,
    Vox, blockObject, isoPt, isoSvg,
    orthoLines, flipLines, orthoBody,
    gridKey, gridTransforms, canonKey, gridCount, gridConnected, gridSvg,
  };
  P.gen = P.gen || {};
})(window.PAT);
