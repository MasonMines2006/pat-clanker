/*
 * angle.js — Angle ranking.
 * Four angles; rank them smallest → largest.
 * Most questions draw the angles "lined up" (same flat bottom arm, same corner spot), like the DAT.
 * Difficulty = how many degrees apart neighbouring angles are (and, on hard, random turning).
 */
(function (P) {
  'use strict';
  const U = P.U;
  const GAP = { easy: [4, 7], medium: [2, 4], hard: [1, 2] }; // degrees between neighbours
  const LINED_UP = { easy: 1, medium: 0.8, hard: 0.6 }; // chance the four angles share one baseline
  const COLORS = ['#e4572e', '#2e86de', '#17a673', '#b05cd6']; // one per label in the overlay
  const rad = (d) => (d * Math.PI) / 180;
  const S = 150; // panel size

  // A point at distance r and angle a (degrees, counter-clockwise) from (cx, cy). SVG y points down.
  const at = (cx, cy, r, a) => [cx + r * Math.cos(rad(a)), cy - r * Math.sin(rad(a))];

  // Lined up: corner at the same spot, bottom arm flat, equal arms.
  function linedUp(deg) {
    const v = [S / 2, S * 0.78], r = S * 0.44;
    return { pts: [at(v[0], v[1], r, 0), v, at(v[0], v[1], r, deg)], v };
  }
  // Free: random turn and unequal arms, centred in the panel.
  function free(deg, diff) {
    const rot = U.rand(0, 360);
    const lo = diff === 'hard' ? 34 : 42, hi = 66;
    const a = at(0, 0, U.rand(lo, hi), rot), b = at(0, 0, U.rand(lo, hi), rot + deg);
    const xs = [0, a[0], b[0]], ys = [0, a[1], b[1]];
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const t = (p) => [p[0] - cx + S / 2, p[1] - cy + S / 2];
    return { pts: [t(a), t([0, 0]), t(b)] };
  }
  function panel(shape, label, extra) {
    const body = `<polyline class="ang" points="${U.pts(shape.pts)}"/>` + (extra || '') +
      `<text class="lbl" x="${S / 2}" y="${S + 20}" text-anchor="middle">${label}</text>`;
    return U.svg([0, 0, S, S + 28], body, 'angle');
  }

  // Explanation 1: all four on one corner, long arms so 1° gaps show. Labels sit at different
  // distances along their own arm so they never sit on top of each other.
  function overlay(byLabel, order) {
    const R = 300;
    let body = `<line class="ang" x1="0" y1="0" x2="${R}" y2="0"/>`;
    const pts = [[0, 0], [R, 0]];
    order.forEach((lab, rank) => {
      const end = at(0, 0, R, byLabel[lab]);
      const tag = at(0, 0, R * (0.45 + 0.17 * rank), byLabel[lab]);
      pts.push(end);
      body += `<line x1="0" y1="0" x2="${U.r2(end[0])}" y2="${U.r2(end[1])}" stroke="${COLORS[lab - 1]}" stroke-width="2.2"/>` +
        `<circle cx="${U.r2(tag[0])}" cy="${U.r2(tag[1])}" r="12" fill="var(--bg)" stroke="${COLORS[lab - 1]}" stroke-width="2"/>` +
        `<text class="lbl" x="${U.r2(tag[0])}" y="${U.r2(tag[1] + 5)}" text-anchor="middle">${lab}</text>`;
    });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs) - 16, y0 = Math.min(...ys) - 16;
    return U.svg([x0, y0, Math.max(...xs) - x0 + 16, Math.max(...ys) - y0 + 16], body, 'overlay');
  }
  // Explanation 2: each angle lined up on its own, with an arc and its size.
  function separate(deg, lab) {
    const { v } = linedUp(deg);
    const a0 = at(v[0], v[1], 18, 0), a1 = at(v[0], v[1], 18, deg);
    const arc = `<path d="M${U.r2(a0[0])} ${U.r2(a0[1])}A18 18 0 0 0 ${U.r2(a1[0])} ${U.r2(a1[1])}" fill="none" stroke="${COLORS[lab - 1]}" stroke-width="3"/>`;
    return panel(linedUp(deg), `${lab}: ${deg.toFixed(1)}°`, arc);
  }

  // Swap two neighbours in an ordering, returning a new array.
  const swapAt = (arr, i) => { const c = arr.slice(); [c[i], c[i + 1]] = [c[i + 1], c[i]]; return c; };

  P.gen.angle = function (diff) {
    const [g0, g1] = GAP[diff];
    // Four increasing sizes, then handed out to labels 1–4 at random.
    const sizes = [U.rand(25, 120)];
    for (let i = 1; i < 4; i++) sizes.push(sizes[i - 1] + U.rand(g0, g1));
    const labels = U.shuffle([1, 2, 3, 4]); // labels[k] = label of the k-th smallest angle
    const byLabel = {};
    labels.forEach((lab, k) => { byLabel[lab] = sizes[k]; });
    const correct = labels.slice();

    // Choices = one "centre" order plus its three neighbour swaps. The centre is right only
    // 1 time in 4, so the shape of the choice list gives nothing away.
    const centre = Math.random() < 0.25 ? correct : swapAt(correct, U.randInt(0, 2));
    const set = [centre, swapAt(centre, 0), swapAt(centre, 1), swapAt(centre, 2)];
    const asText = (o) => o.join(' – ');
    const others = set.filter((o) => asText(o) !== asText(correct)).map(asText);
    const { choices, answer } = U.choices(asText(correct), others);

    const lined = Math.random() < LINED_UP[diff];
    const figure = `<div class="row4">${[1, 2, 3, 4].map((l) => panel(lined ? linedUp(byLabel[l]) : free(byLabel[l], diff), l)).join('')}</div>`;
    const explain = `<p><b>${asText(correct)}</b></p>` +
      `<div class="solo">${overlay(byLabel, correct)}</div>` +
      `<div class="row4">${correct.map((l) => separate(byLabel[l], l)).join('')}</div>`;
    return { meta: { byLabel, order: correct }, prompt: 'Smallest to largest?', figure, choices, answer, explain, kind: 'text' };
  };
})(window.PAT);
