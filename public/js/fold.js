/*
 * fold.js — Pattern folding.
 * A flat pattern folds into a solid, printed side out. Pick the figure it makes.
 *
 * Solids come from solid.js: boxes, prisms (3, 4, 5, 6-sided ends, plus L, T, U and step shapes),
 * pyramids, cut-off pyramids and slanted boxes. Some faces are black or grey, like the exam.
 *
 * Every answer is drawn from its own angle, so you have to turn it in your head. A wrong answer
 * is checked against every way the real solid can turn: if any turn shows the same faces with
 * the same shading, it's thrown away (it would be right too).
 */
(function (P) {
  'use strict';
  const U = P.U, S = P.solid;

  const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
  const scaled = (poly, k) => poly.map(([x, y]) => [x * k, y * k]);
  const hexagon = U.range(6).map((i) => [0.8 * Math.cos((i * Math.PI) / 3), 0.8 * Math.sin((i * Math.PI) / 3)]);

  // name: [kind (picks the tip in the explanation), how to make it]
  const SHAPES = {
    cube: ['prism', () => S.prism(rect(1, 1), 1)],
    box: ['prism', () => S.prism(rect(1, 1.8), 1.2)],
    tri: ['prism', () => S.prism([[0, 0], [1.3, 0], [0, 1.3]], U.pick([1.3, 1.9]))],
    wedge: ['prism', () => S.prism([[0, 0], [1.5, 0], [0.75, 1.1]], U.pick([1.2, 1.8]))],
    trap: ['prism', () => S.prism([[0, 0], [2, 0], [1.5, 1], [0.5, 1]], 1.3)],
    house: ['prism', () => S.prism([[0, 0], [1.2, 0], [1.2, 0.9], [0.6, 1.5], [0, 0.9]], 1.5)],
    hex: ['prism', () => S.prism(hexagon, 1.4)],
    slant: ['prism', () => S.slantPrism(rect(1.3, 1.3), 0.9, 0.6)],
    L: ['prism', () => S.prism(scaled([[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]], 0.9), 0.9)],
    T: ['prism', () => S.prism(scaled([[0, 0], [3, 0], [3, 1], [2, 1], [2, 2], [1, 2], [1, 1], [0, 1]], 0.75), 0.9)],
    U: ['prism', () => S.prism(scaled([[0, 0], [3, 0], [3, 2], [2, 2], [2, 1], [1, 1], [1, 2], [0, 2]], 0.75), 0.9)],
    step: ['prism', () => S.prism(scaled([[0, 0], [3, 0], [3, 1], [2, 1], [2, 2], [1, 2], [1, 3], [0, 3]], 0.7), 0.9)],
    pyr4: ['pyramid', () => S.pyramid(rect(1.5, 1.5), 1.4, [0.75, 0.75])],
    pyr3: ['pyramid', () => S.pyramid([[0, 0], [1.7, 0], [0.85, 1.4]], 1.4, [0.85, 0.5])],
    frust: ['frustum', () => S.frustum(rect(1.7, 1.7), 1, 0.5)],
  };
  // Which solids each level uses. Cubes and boxes only show up on easy.
  const MIX = {
    easy: ['cube', 'box', 'tri', 'wedge', 'trap', 'house', 'pyr4'],
    medium: ['wedge', 'trap', 'house', 'hex', 'slant', 'L', 'pyr4', 'pyr3', 'frust'],
    hard: ['hex', 'slant', 'L', 'T', 'U', 'step', 'house', 'frust'],
  };
  // How many faces are [black, grey].
  const SHADES = { easy: () => [1, 1], medium: () => [U.pick([1, 2]), 1], hard: () => [2, U.pick([1, 2])] };
  // Ways to make a wrong answer (a repeat = more likely):
  //   far    = move a shaded face to a face it doesn't touch
  //   slide  = move a shaded face onto a face next to it
  //   swap   = black and grey trade places
  //   mirror = the mirror image of the right answer
  const EDITS = {
    easy: ['far', 'far', 'slide', 'swap'],
    medium: ['slide', 'slide', 'swap', 'mirror', 'far'],
    hard: ['slide', 'mirror', 'mirror', 'swap'],
  };
  // Chance that one wrong answer has the right shading but the wrong proportions.
  const STRETCH = { easy: 0, medium: 0.3, hard: 0.5 };
  const TIP = {
    prism: 'The two end faces are opposite. The sides wrap around between them.',
    pyramid: 'Every triangle meets at the tip. The base touches them all.',
    frustum: 'The big and small ends are opposite. Each side joins both.',
  };

  // shade[f] = 'w' (plain), 'g' (grey) or 'k' (black). Keep at least 2 faces plain.
  function shadeFaces(n, diff) {
    const [k, g0] = SHADES[diff]();
    const g = Math.min(g0, Math.max(0, n - 2 - k));
    const order = U.shuffle(U.range(n)), s = new Array(n).fill('w');
    order.slice(0, k).forEach((f) => { s[f] = 'k'; });
    order.slice(k, k + g).forEach((f) => { s[f] = 'g'; });
    return s;
  }
  // Carry shading along a face map (map[f] = the place face f moves to). Returns a new array.
  function moved(s, map) {
    const t = new Array(s.length);
    map.forEach((g, f) => { t[g] = s[f]; });
    return t;
  }
  // One name for a shading and all its turned copies (the smallest of their spellings).
  const nameOf = (s, turns) => turns.map((m) => moved(s, m).join('')).sort()[0];
  // Could the real solid, turned some way, show exactly the faces this view shows?
  const canShow = (shade, turns, view, s2) =>
    turns.some((m) => { const t = moved(shade, m); return view.faces.every((F) => F.area === 0 || t[F.fi] === s2[F.fi]); });

  // A changed copy of the shading (see EDITS), or null if that change isn't possible here.
  function edit(shade, how, nbr, mirrors) {
    const s = shade.slice(), all = U.range(s.length);
    const marked = all.filter((f) => s[f] !== 'w');
    if (how === 'far' || how === 'slide') {
      const f = U.pick(marked), touching = nbr[f].map((e) => e.g);
      const g = U.pick(all.filter((x) => s[x] === 'w' && touching.includes(x) === (how === 'slide')));
      if (g === undefined) return null;
      s[g] = s[f];
      s[f] = 'w';
      return s;
    }
    if (how === 'swap') {
      const k = U.pick(marked.filter((x) => s[x] === 'k')), g = U.pick(marked.filter((x) => s[x] === 'g'));
      if (k === undefined || g === undefined) return null;
      s[k] = 'g';
      s[g] = 'k';
      return s;
    }
    return mirrors.length ? moved(shade, U.pick(mirrors)) : null;
  }

  // A random way to show the solid: one of the 24 square turns, seen from above at a slightly
  // random angle. It must show at least one shaded face, or there's nothing to check, and enough
  // faces (2, or 3 for solids with 6+ faces): a view of just one face fits almost anything, so it
  // would give the right answer away.
  function pose(solid, shade) {
    const need = solid.F.length >= 6 ? 3 : 2;
    for (let t = 0; t < 60; t++) {
      const v = S.look(solid, U.pick(S.ROTS), [U.rand(0.55, 1.25), U.rand(0.55, 1.25), U.rand(0.7, 1.3)]);
      const shows = v.faces.filter((F) => F.area > 0);
      if (v.ok && shows.length >= need && shows.some((F) => shade[F.fi] !== 'w')) return v;
    }
    return null;
  }

  function build(diff) {
    const [kind, make] = SHAPES[U.pick(MIX[diff])];
    const solid = make();
    const net = S.unfold(solid);
    if (!net) return null;
    const nbr = S.neighbours(solid), turns = S.symmetries(solid, false), mirrors = S.symmetries(solid, true);
    const shade = shadeFaces(solid.F.length, diff);
    const view = pose(solid, shade);
    if (!view) return null;
    const right = { solid, shade, view };
    const wrong = [], names = new Set([nameOf(shade, turns)]);
    let stretched = false;
    if (Math.random() < STRETCH[diff]) {
      const st = S.stretch(solid, U.pick([0.55, 1.7]));
      const v = pose(st, shade);
      if (v) { wrong.push({ solid: st, shade, view: v }); stretched = true; }
    }
    for (let t = 0; t < 200 && wrong.length < 3; t++) {
      const s2 = edit(shade, U.pick(EDITS[diff]), nbr, mirrors);
      if (!s2) continue;
      const nm = nameOf(s2, turns);
      if (names.has(nm)) continue; // same as the right answer, or another wrong one, just turned
      const v = pose(solid, s2);
      if (!v || canShow(shade, turns, v, s2)) continue; // from this angle it could be the real solid
      names.add(nm);
      wrong.push({ solid, shade: s2, view: v });
    }
    return wrong.length === 3 ? { kind, solid, net, shade, right, wrong, stretched } : null;
  }

  P.gen.fold = function (diff) {
    const b = U.retry(() => build(diff));
    const items = U.shuffle([b.right].concat(b.wrong));
    const explain = '<p>Same number, same face.</p>' +
      `<div class="split"><div class="solo">${S.netSvg(b.net.pos, b.shade, 300, 240, true)}</div>` +
      `<div class="solo sm">${S.solidSvg(b.right.view, b.shade, 170, true)}</div></div>` +
      `<p class="tip">${TIP[b.kind]}${b.stretched ? ' One figure has the wrong proportions.' : ''}</p>`;
    return {
      prompt: 'Which figure does this pattern fold into?',
      figure: `<div class="solo">${S.netSvg(b.net.pos, b.shade, 340, 300, false)}</div>`,
      choices: items.map((c) => S.solidSvg(c.view, c.shade, 118, false)),
      answer: items.indexOf(b.right),
      explain, kind: 'fig',
      // used by tests: the solid, its shading, the net, and what each choice shows
      meta: {
        solid: b.solid, shade: b.shade, net: b.net,
        shown: items.map((c) => ({ V: c.view.V, F: c.solid.F, shade: c.shade, d: c.view.d })),
      },
    };
  };
})(window.PAT);
