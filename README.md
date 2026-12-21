# PAT clanker

Practice for the DAT Perceptual Ability Test. Six sections, three difficulty levels, and a new question every time.

Sections: keyholes, top-front-end, angle ranking, hole punching, cube counting, pattern folding.

## Run it on your computer

```bash
npm start
```

Then open http://localhost:8000.

## Test it

```bash
npm test
```

This makes 40 questions per section per difficulty and checks each one.

## Live site

https://masonmines2006.github.io/pat-clanker/

Every push to `main` runs the tests, then deploys `public/` with GitHub Pages
(see `.github/workflows/pages.yml`). If the tests fail, the old version stays live.

`render.yaml` is also included if you'd rather host on Render (New → Blueprint).

## Files

| Path | What it is |
|---|---|
| `public/index.html` | The page and its styles |
| `public/js/geom.js` | Shared helpers: random picks, SVG, line merging |
| `public/js/vox.js` | 3D objects (cubes and 45° wedges), the 3D picture, top/front/end views |
| `public/js/shape2d.js` | Flat shapes for keyhole openings, including half-squares |
| `public/js/<section>.js` | One question generator per section |
| `public/js/app.js` | Screens, timer, scores |
| `tests/generators.test.js` | Smoke test for all generators |
| `tests/correctness.test.js` | Re-solves questions a second way to check every answer |
| `render.yaml` | Render deploy settings |
