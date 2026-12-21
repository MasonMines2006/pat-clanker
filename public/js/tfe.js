/*
 * tfe.js — Top / Front / End (orthographic projection).
 * Two views of an object are given; pick the missing one. Solid lines are visible edges,
 * dashed lines are hidden edges. Layout follows the DAT (third-angle projection):
 *
 *      [ TOP ]
 *      [FRONT] [END]      (END = seen from the right-hand side)
 *
 * Wrong answers come from objects one cell different from the real one (a cube or a 45° slope
 * added, removed or turned). Any such object that would ALSO match the two given views makes the
 * question ambiguous, so it is thrown away.
 */
(function (P) {
  'use strict';
  const U = P.U;
  const VIEWS = ['top', 'front', 'end'];
  const NAME = { top: 'top', front: 'front', end: 'end' };

  function viewsOf(v) { return { top: U.orthoLines(v, 'top'), front: U.orthoLines(v, 'front'), end: U.orthoLines(v, 'end') }; }

  function build(diff) {
    const N = diff === 'easy' ? 3 : 4;
    // Medium/hard objects often get 45° slopes. The 3-D answer picture looks from front-right-top,
    // which is (+x, -y, +z) in object terms (see forPreview).
    const sloped = diff !== 'easy' && Math.random() < (diff === 'hard' ? 0.85 : 0.5);
    const slope = sloped ? { view: [1, -1, 1], count: diff === 'hard' ? U.randInt(1, 3) : 1 } : null;
    const obj = U.blockObject(N, diff !== 'easy', diff !== 'easy', slope);
    if (!obj.connected() || obj.count() < N + 2 || obj.count() === N * N * N) return null;
    if (sloped && !obj.hasSlope()) return null;
    const V = viewsOf(obj);
    const missing = diff === 'easy' ? 'end' : Math.random() < 0.6 ? 'end' : U.pick(['top', 'front']);
    const given = VIEWS.filter((k) => k !== missing);
    if (V[missing].solid.length + V[missing].hidden.length < 5) return null; // too plain to be a question

    // Try every single-cell change: add or remove a cube, and for sloped objects also
    // add, remove or turn a slope (any of the 4 directions in the slopes' plane).
    const alts = [0, 1].concat(slopeFamily(obj));
    const near = [], far = []; // changes that touch a slope make the trickiest wrong answers
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) for (let z = 0; z < N; z++) {
      const cur = obj.get(x, y, z);
      for (const alt of alts) {
        if (alt === cur) continue;
        const m = obj.clone();
        m.set(x, y, z, alt);
        if (!m.count() || !m.connected()) continue;
        if (given.every((k) => U.viewSig(m, k) === V[k].sig)) {
          // Another object fits both given views. If its missing view differs, the question is ambiguous.
          if (U.viewSig(m, missing) !== V[missing].sig) return null;
          continue;
        }
        (cur >= 2 || alt >= 2 ? near : far).push(m);
      }
    }
    const flipped = U.flipLines(V[missing]);
    const seen = new Set([V[missing].key]), wrong = [];
    if (!seen.has(flipped.key)) { seen.add(flipped.key); wrong.push(flipped); }
    for (const m of U.shuffle(near).concat(U.shuffle(far))) {
      if (wrong.length === 3) break;
      const L = U.orthoLines(m, missing);
      if (seen.has(L.key)) continue;
      seen.add(L.key);
      wrong.push(L);
    }
    if (wrong.length < 3) return null;
    return { obj, V, missing, given, wrong, N };
  }

  // The 4 slope codes that lie in the same plane as the object's slopes (none if it has no slopes).
  function slopeFamily(obj) {
    let code = 0;
    obj.each((x, y, z, c) => { if (c >= 2) code = c; });
    if (!code) return [];
    const flat = U.NORMALS[code - 2].indexOf(0); // the axis the slopes run along
    return U.NORMALS.map((n, i) => (n[flat] === 0 ? 2 + i : 0)).filter(Boolean);
  }

  // Turn 90° about the vertical so the isometric preview shows front, top and right side.
  const forPreview = (v) => U.turnVox(v, [[0, -1, 0], [1, 0, 0], [0, 0, 1]]);

  // reveal = also draw the missing view, on a highlighted background (used in the answer)
  function layout(b, s, reveal) {
    const box = b.N * s, gap = 22, pad = 8, lab = 20;
    const pos = { top: [pad, pad], front: [pad, pad + box + lab + gap], end: [pad + box + gap * 1.6, pad + box + lab + gap] };
    let body = '';
    for (const k of VIEWS) {
      const [x, y] = pos[k];
      if (k === b.missing && reveal) {
        body += `<rect class="revealbg" x="${x - 4}" y="${y - 4}" width="${box + 8}" height="${box + 8}" rx="4"/>` + U.orthoBody(b.V[k], s, x, y);
      } else if (k === b.missing) {
        body += `<rect class="qbox" x="${x}" y="${y}" width="${box}" height="${box}"/><text class="qmark" x="${x + box / 2}" y="${y + box / 2 + 12}" text-anchor="middle">?</text>`;
      } else {
        body += U.orthoBody(b.V[k], s, x, y);
      }
      body += `<text class="lbl" x="${x + box / 2}" y="${y + box + 16}" text-anchor="middle">${NAME[k]}</text>`;
    }
    return U.svg([0, 0, pad * 2 + box * 2 + gap * 1.6, pad * 2 + box * 2 + lab * 2 + gap], body, 'tfe');
  }
  const single = (L, s) => U.svg([-6, -6, L.W * s + 12, L.H * s + 12], U.orthoBody(L, s, 0, 0), 'tfe');

  P.gen.tfe = function (diff) {
    const b = U.retry(() => build(diff), 150);
    const s = 26;
    const { choices, answer } = U.choices(single(b.V[b.missing], s), b.wrong.map((L) => single(L, s)));
    const explain = `<div class="split"><div class="solo sm">${U.isoSvg(forPreview(b.obj), { mode: 'merged', unit: 26 })}</div><div class="solo">${layout(b, 22, true)}</div></div>` +
      `<p class="tip">Front and top share width. Front and end share height.${b.missing === 'end' ? ' The end view shows the front on its left.' : ''}` +
      `${b.obj.hasSlope() ? ' A slope is a diagonal in one view and a rectangle in the others.' : ''}</p>`;
    return {
      prompt: `Find the missing <b>${NAME[b.missing]}</b> view. Dashed = hidden edge.`,
      figure: `<div class="solo">${layout(b, 26)}</div>`,
      choices, answer, explain, kind: 'fig',
      meta: { obj: b.obj, missing: b.missing, wrong: b.wrong }, // used by tests
    };
  };
})(window.PAT);
