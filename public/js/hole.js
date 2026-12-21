/*
 * hole.js — Hole punching.
 * A 4×4 square of paper is folded 1–3 times, punched, then unfolded.
 *
 * Model: the paper is a stack of polygon "layers". A fold line splits each layer into a part that
 * stays and a part that flips over (reflected across the line). To unfold a punch we walk the folds
 * backwards: every hole point stays, and also gets a mirror copy across that fold if paper was there.
 *
 *   fold:    [layer] --clip--> stays + (moves --reflect--> flap)
 *   unfold:  holes  ----------> holes ∪ reflect(holes)   (only where paper existed)
 */
(function (P) {
  'use strict';
  const U = P.U, EPS = 1e-6, SZ = 4;

  // A line is { a, b, c } meaning a·x + b·y = c. side() > 0 on one side, < 0 on the other.
  const side = (L, p) => L.a * p[0] + L.b * p[1] - L.c;
  function reflect(L, p) {
    const k = (2 * side(L, p)) / (L.a * L.a + L.b * L.b);
    return [p[0] - k * L.a, p[1] - k * L.b];
  }
  // Keep the part of a polygon where sgn·side <= 0 (Sutherland–Hodgman clipping against one line).
  function clip(poly, L, sgn) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const sp = sgn * side(L, p), sq = sgn * side(L, q);
      if (sp <= EPS) out.push(p);
      if ((sp < -EPS && sq > EPS) || (sp > EPS && sq < -EPS)) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
    return out;
  }
  function area(poly) {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      s += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(s) / 2;
  }
  const centroid = (poly) => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
  function inside(poly, p) {
    let inn = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inn = !inn;
    }
    return inn;
  }
  function distSeg(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
  }
  const edgeDist = (poly, p) => Math.min(...poly.map((a, i) => distSeg(p, a, poly[(i + 1) % poly.length])));
  const onPaper = (layers, p) => layers.some((ly) => inside(ly.poly, p) || edgeDist(ly.poly, p) < 1e-4);

  // Fold: mv is the sign of the side that flips over. Returns a NEW layer list.
  function foldLayers(layers, L, mv) {
    const stay = [], moved = [];
    for (const ly of layers) {
      const s = clip(ly.poly, L, mv);
      if (area(s) > EPS) stay.push({ poly: s, flip: ly.flip });
      const m = clip(ly.poly, L, -mv);
      if (area(m) > EPS) moved.push({ poly: m.map((p) => reflect(L, p)), flip: !ly.flip });
    }
    return stay.concat(moved.reverse()); // flipped stack lands on top, upside down
  }
  // A fold is allowed if the flap is a real chunk (≥20%), no bigger than what stays, and stays on the sheet.
  function tryFold(layers, L, mv) {
    let am = 0, as = 0;
    for (const ly of layers) { as += area(clip(ly.poly, L, mv)); am += area(clip(ly.poly, L, -mv)); }
    if (am < 0.2 * (am + as) - EPS || am > as + EPS) return null;
    const next = foldLayers(layers, L, mv);
    for (const ly of next) for (const p of ly.poly) {
      if (p[0] < -EPS || p[1] < -EPS || p[0] > SZ + EPS || p[1] > SZ + EPS) return null;
    }
    return next;
  }
  // Fold lines that keep hole centres on hole centres: x=c, y=c, and 45° diagonals.
  function lineCandidates(diff) {
    const L = [];
    for (const c of [1, 2, 3]) { L.push({ a: 1, b: 0, c }); L.push({ a: 0, b: 1, c }); }
    if (diff !== 'easy') {
      for (let k = -2; k <= 2; k++) L.push({ a: -1, b: 1, c: k }); // y = x + k
      for (let k = 2; k <= 6; k++) L.push({ a: 1, b: 1, c: k }); //  x + y = k
    }
    return L;
  }

  // Walk the folds backwards. stages[k] = hole points while the paper is in state k.
  function unfold(states, lines, punches, skip) {
    const stages = [punches];
    let S = punches;
    for (let k = lines.length - 1; k >= 0; k--) {
      const prev = states[k], next = [];
      for (const q of S) {
        if (onPaper(prev, q)) next.push(q);
        if (k !== skip) { const r = reflect(lines[k], q); if (onPaper(prev, r)) next.push(r); }
      }
      const seen = new Set();
      S = next.filter((p) => { const key = p.map((v) => v.toFixed(2)).join(); if (seen.has(key)) return false; seen.add(key); return true; });
      stages.unshift(S);
    }
    return stages;
  }
  const toCells = (points) => {
    const keys = new Set(points.map((p) => Math.floor(p[0] + EPS) + ',' + Math.floor(p[1] + EPS)));
    return Array.from(keys).sort();
  };

  function build(diff) {
    const nF = diff === 'easy' ? U.randInt(1, 2) : diff === 'medium' ? U.randInt(2, 3) : 3;
    const cands = lineCandidates(diff);
    const states = [[{ poly: [[0, 0], [SZ, 0], [SZ, SZ], [0, SZ]], flip: false }]];
    const lines = [], movers = [];
    for (let k = 0; k < nF; k++) {
      const opts = [];
      for (const L of cands) for (const mv of [1, -1]) {
        const next = tryFold(states[k], L, mv);
        if (next) opts.push({ L, mv, next });
      }
      if (!opts.length) return null;
      const o = U.pick(opts);
      lines.push(o.L); movers.push(o.mv); states.push(o.next);
    }
    const fin = states[nF];
    // Punch only at hole centres clearly inside the folded paper (never on an edge or crease).
    const spots = [];
    for (let i = 0; i < SZ; i++) for (let j = 0; j < SZ; j++) {
      const p = [i + 0.5, j + 0.5];
      if (fin.some((ly) => inside(ly.poly, p)) && fin.every((ly) => edgeDist(ly.poly, p) > 0.15)) spots.push(p);
    }
    if (!spots.length) return null;
    const nP = diff === 'hard' && spots.length > 1 && Math.random() < 0.5 ? 2 : 1;
    const punches = U.shuffle(spots).slice(0, nP);
    const stages = unfold(states, lines, punches, -1);
    const holes = toCells(stages[0]);
    if (holes.length < 2 || holes.length > 10) return null;
    return { states, lines, movers, punches, stages, holes };
  }

  // ---- wrong answers ----
  function distractors(F, b) {
    const key = (cells) => cells.slice().sort().join(' ');
    const parse = (c) => c.split(',').map(Number);
    const fromXY = (list) => Array.from(new Set(list.map((p) => p.join(',')))).sort();
    const cells = F.map(parse);
    const pool = [];
    // forgot to unfold one of the folds
    for (let k = 0; k < b.lines.length; k++) pool.push(toCells(unfold(b.states, b.lines, b.punches, k)[0]));
    // mirrored / rotated patterns
    pool.push(fromXY(cells.map(([i, j]) => [3 - i, j])));
    pool.push(fromXY(cells.map(([i, j]) => [i, 3 - j])));
    pool.push(fromXY(cells.map(([i, j]) => [3 - j, i])));
    // one hole nudged to a neighbouring square
    for (let t = 0; t < 6; t++) {
      const n = U.randInt(0, cells.length - 1);
      const [i, j] = cells[n];
      const [di, dj] = U.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]);
      const moved = [i + di, j + dj];
      if (moved[0] < 0 || moved[1] < 0 || moved[0] > 3 || moved[1] > 3) continue;
      pool.push(fromXY(cells.map((c, m) => (m === n ? moved : c))));
    }
    // one hole too many
    for (let t = 0; t < 4; t++) pool.push(fromXY(cells.concat([[U.randInt(0, 3), U.randInt(0, 3)]])));
    const seen = new Set([key(F)]), out = [];
    // keep "forgot a fold" and "nudged" options first, then fill the rest at random
    const ordered = pool.slice(0, b.lines.length).concat(U.shuffle(pool.slice(b.lines.length)));
    for (const c of ordered) {
      if (!c.length || seen.has(key(c))) continue;
      seen.add(key(c));
      out.push(c);
      if (out.length === 4) break;
    }
    return out.length === 4 ? out : null;
  }

  // ---- drawing ----
  const S = 22, M = 9, BOX = SZ * S + 2 * M;
  const T = (p) => [M + p[0] * S, M + p[1] * S];
  function paper(layers, prev) {
    let b = `<rect class="ghost" x="${M}" y="${M}" width="${SZ * S}" height="${SZ * S}"/>`;
    if (prev) b += prev.map((ly) => `<polygon class="prev" points="${U.pts(ly.poly.map(T))}"/>`).join('');
    b += layers.map((ly) => `<polygon class="${ly.flip ? 'flap' : 'sheet'}" points="${U.pts(ly.poly.map(T))}"/>`).join('');
    return b;
  }
  // Curved arrow from the middle of the flap to where it lands.
  function arrow(prevLayers, L, mv) {
    let best = null, bestA = 0;
    for (const ly of prevLayers) { const m = clip(ly.poly, L, -mv); const a = area(m); if (a > bestA) { bestA = a; best = m; } }
    if (!best) return '';
    const A = T(centroid(best)), B = T(reflect(L, centroid(best)));
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, dx = B[0] - A[0], dy = B[1] - A[1];
    const len = Math.hypot(dx, dy) || 1;
    const C = [mx - (dy / len) * len * 0.3, my + (dx / len) * len * 0.3];
    const tx = B[0] - C[0], ty = B[1] - C[1], tl = Math.hypot(tx, ty) || 1;
    const ux = tx / tl, uy = ty / tl, h = 7;
    const head = [B, [B[0] - ux * h - uy * h * 0.6, B[1] - uy * h + ux * h * 0.6], [B[0] - ux * h + uy * h * 0.6, B[1] - uy * h - ux * h * 0.6]];
    return `<path class="arr" d="M${U.r2(A[0])} ${U.r2(A[1])}Q${U.r2(C[0])} ${U.r2(C[1])} ${U.r2(B[0])} ${U.r2(B[1])}"/><polygon class="arrh" points="${U.pts(head)}"/>`;
  }
  const dots = (points) => points.map((p) => { const [x, y] = T(p); return `<circle class="punch" cx="${x}" cy="${y}" r="${S * 0.2}"/>`; }).join('');
  function gridChoice(cells) {
    const s = 20, m = 6, n = SZ * s + 2 * m;
    let b = `<rect class="sheet" x="${m}" y="${m}" width="${SZ * s}" height="${SZ * s}"/>`;
    for (let i = 1; i < SZ; i++) b += `<line class="gl" x1="${m + i * s}" y1="${m}" x2="${m + i * s}" y2="${m + SZ * s}"/><line class="gl" x1="${m}" y1="${m + i * s}" x2="${m + SZ * s}" y2="${m + i * s}"/>`;
    for (const c of cells) {
      const [i, j] = c.split(',').map(Number);
      b += `<circle class="punch" cx="${m + (i + 0.5) * s}" cy="${m + (j + 0.5) * s}" r="${s * 0.26}"/>`;
    }
    return U.svg([0, 0, n, n], b, 'holes');
  }

  P.gen.hole = function (diff) {
    let b, wrong;
    U.retry(() => { b = build(diff); if (!b) return null; wrong = distractors(b.holes, b); return wrong; });
    const n = b.lines.length;
    const panels = [];
    for (let k = 1; k <= n; k++) {
      const body = paper(b.states[k], b.states[k - 1]) + arrow(b.states[k - 1], b.lines[k - 1], b.movers[k - 1]) + (k === n ? dots(b.punches) : '');
      panels.push(U.svg([0, 0, BOX, BOX], body, 'fold'));
    }
    const { choices, answer } = U.choices(gridChoice(b.holes), wrong.map(gridChoice));
    const steps = [];
    for (let k = n; k >= 0; k--) steps.push(U.svg([0, 0, BOX, BOX], paper(b.states[k]) + dots(b.stages[k]), 'fold'));
    const explain = `<p>Unfold last fold first. Each fold mirrors the holes.</p>` +
      `<div class="steps">${steps.join('<span class="to">→</span>')}</div>`;
    return {
      prompt: `Folded ${n === 1 ? 'once' : n + ' times'}, then punched. Which is the unfolded paper?`,
      figure: `<div class="row4">${panels.join('')}</div>`,
      choices, answer, explain, kind: 'fig',
      meta: { lines: b.lines, movers: b.movers, punches: b.punches, holes: b.holes }, // used by tests
    };
  };
})(window.PAT);
