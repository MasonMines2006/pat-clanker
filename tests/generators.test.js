// Smoke test: runs every question generator 40 times per difficulty.
// Fails (exit code 1) if any question has a bad answer index or duplicate choices.
// Run with: npm test
const fs = require('fs');
const vm = require('vm');
const ctx = { window: {}, console, Math, Set, Map, Array, Uint8Array, Object, Number, String, JSON, Error };
vm.createContext(ctx);
for (const f of ['geom', 'shape2d', 'vox', 'angle', 'hole', 'cube', 'keyhole', 'tfe', 'solid', 'fold']) {
  vm.runInContext(fs.readFileSync(__dirname + '/../public/js/' + f + '.js', 'utf8'), ctx, { filename: f });
}
const P = ctx.window.PAT;
for (const sec of ['angle', 'hole', 'cube', 'keyhole', 'tfe', 'fold']) {
  for (const d of ['easy', 'medium', 'hard']) {
    const t = Date.now();
    let n = 0;
    for (let i = 0; i < 40; i++) {
      const q = P.gen[sec](d);
      if (q.answer < 0 || q.answer >= q.choices.length) throw new Error(sec + ' bad answer');
      if (new Set(q.choices).size !== q.choices.length) throw new Error(sec + ' duplicate choices');
      n++;
    }
    console.log(sec.padEnd(8), d.padEnd(7), n, 'ok', ((Date.now() - t) / n).toFixed(1) + 'ms/q');
  }
}
