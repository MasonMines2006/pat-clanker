/*
 * app.js — screens and state.
 *
 *   home ──start──> quiz ──finish──> results ──> home
 *
 * state.session holds one run: its questions, your picks, and time spent per question.
 * Practice mode checks each answer right away; test mode (full PAT) only scores at the end.
 */
(function (P) {
  'use strict';
  const U = P.U;
  const SECTIONS = [
    { id: 'keyhole', name: 'Keyholes', desc: 'Fit the object through a hole.' },
    { id: 'tfe', name: 'Top–front–end', desc: 'Find the missing view.' },
    { id: 'angle', name: 'Angle ranking', desc: 'Rank four angles.' },
    { id: 'hole', name: 'Hole punching', desc: 'Unfold the punched paper.' },
    { id: 'cube', name: 'Cube counting', desc: 'Count painted sides.' },
    { id: 'fold', name: 'Pattern folding', desc: 'Fold a flat pattern.' },
  ];
  const SEC = Object.fromEntries(SECTIONS.map((s) => [s.id, s]));
  const LETTERS = 'ABCDE';
  const KEY = 'patpractice.v1';
  const LOOK_KEY = 'patpractice.look';
  // Colour schemes. sw = the three swatch colours shown on the picker button.
  const SCHEMES = [
    { id: 'exam', name: 'Exam', sw: ['#ffffff', '#e9e9e9', '#000000'] }, // plain black on white, like the test
    { id: 'concrete', name: 'Concrete', sw: ['#ffffff', '#d8d8d4', '#ffe600'] },
    { id: 'blueprint', name: 'Blueprint', sw: ['#f2f6fb', '#0b2545', '#ffb020'] },
    { id: 'sunset', name: 'Sunset', sw: ['#fff8f2', '#f6d8c4', '#ff6b5b'] },
    { id: 'contrast', name: 'High contrast', sw: ['#ffffff', '#000000', '#00d1ff'] },
  ];
  const app = document.getElementById('app');

  // ---------- saved history (this browser only) ----------
  function loadStore() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { answers: [] }; } catch (e) { return { answers: [] }; }
  }
  function saveStore(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* storage blocked: the app still works, just forgets */ }
  }

  // ---------- look: colour scheme + light/dark (saved separately from scores) ----------
  const root = document.documentElement;
  const hostTheme = root.dataset.theme; // a host page (like Claude) may set this; "Auto" gives it back
  function loadLook() {
    // New visitors start on the Exam look; a saved choice wins.
    try { return { scheme: 'exam', mode: 'auto', ...JSON.parse(localStorage.getItem(LOOK_KEY)) }; } catch (e) { return { scheme: 'exam', mode: 'auto' }; }
  }
  let look = loadLook();
  function applyLook() {
    root.dataset.scheme = look.scheme;
    if (look.mode === 'auto') {
      if (hostTheme) root.dataset.theme = hostTheme; else delete root.dataset.theme;
    } else root.dataset.theme = look.mode;
  }
  function setLook(change) {
    look = { ...look, ...change };
    try { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); } catch (e) { /* storage blocked: still applies for this visit */ }
    applyLook();
  }
  applyLook();

  let state = { view: 'home', tab: 'practice', diff: 'medium', count: 10, timed: true, session: null };
  let timer = null;

  const fmtTime = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };

  function makeQuestion(sec, diff) {
    const q = P.gen[sec](diff);
    return { sec, diff, prompt: q.prompt, figure: q.figure, choices: q.choices, answer: q.answer, explain: q.explain, kind: q.kind };
  }

  // ---------- sessions ----------
  function start(mode, secs) {
    app.innerHTML = '<p class="loading band">Building questions…</p>';
    setTimeout(() => {
      const plan = [];
      if (mode === 'test') SECTIONS.forEach((s) => { for (let i = 0; i < 15; i++) plan.push(s.id); });
      else for (let i = 0; i < state.count; i++) plan.push(secs[i % secs.length]);
      const order = mode === 'mixed' ? U.shuffle(plan) : plan;
      const qs = order.map((sec) => makeQuestion(sec, state.diff));
      state = {
        ...state,
        view: 'quiz',
        session: {
          mode: mode === 'test' ? 'test' : 'practice',
          title: mode === 'test' ? 'Full PAT' : mode === 'mixed' ? 'Mixed practice' : SEC[secs[0]].name,
          qs, i: 0,
          picks: qs.map(() => null), checked: qs.map(() => false), flags: qs.map(() => false),
          times: qs.map(() => 0),
          limit: mode === 'test' ? 60 * 60000 : 0,
          used: 0, qStart: Date.now(), done: false,
        },
      };
      render();
    }, 30);
  }
  // A question counts as answered once checked (practice) or once a choice is picked (test).
  const answered = (s, i) => (s.mode === 'practice' ? s.checked[i] : s.picks[i] !== null);

  // Add the time spent since we last looked.
  // The question's own clock stops once it is answered; the session total keeps going.
  function tick() {
    const s = state.session;
    if (!s || s.done) return;
    const now = Date.now(), dt = now - s.qStart;
    if (!answered(s, s.i)) s.times[s.i] += dt;
    s.used += dt;
    s.qStart = now;
  }
  // Switch difficulty mid-run: every question not yet answered is replaced with a new one.
  function changeDiff(diff) {
    const s = state.session;
    tick();
    state = { ...state, diff };
    s.qs = s.qs.map((q, k) => (answered(s, k) ? q : makeQuestion(q.sec, diff)));
    s.picks = s.picks.map((p, k) => (answered(s, k) ? p : null));
    s.flags = s.flags.map((f, k) => (answered(s, k) ? f : false));
    s.times = s.times.map((t, k) => (answered(s, k) ? t : 0));
    render();
  }
  function go(i) {
    const s = state.session;
    tick();
    s.i = Math.max(0, Math.min(s.qs.length - 1, i));
    render();
  }
  function choose(k) {
    const s = state.session;
    if (s.checked[s.i]) return;
    tick(); // count time up to the moment of choosing
    s.picks[s.i] = k;
    render();
  }
  function check() {
    const s = state.session;
    if (s.picks[s.i] === null || s.checked[s.i]) return;
    tick();
    s.checked[s.i] = true;
    render();
  }
  function finish() {
    const s = state.session;
    tick();
    s.done = true;
    const store = loadStore();
    const now = Date.now();
    s.qs.forEach((q, i) => {
      if (s.mode === 'practice' && !s.checked[i]) return; // skipped practice questions don't count
      store.answers.push({ sec: q.sec, diff: q.diff, ok: s.picks[i] === q.answer, ms: Math.round(s.times[i]), at: now });
    });
    store.answers = store.answers.slice(-2000);
    saveStore(store);
    state = { ...state, view: 'results' };
    render();
  }

  // ---------- views ----------
  function stats() {
    const out = {};
    for (const s of SECTIONS) out[s.id] = { n: 0, ok: 0, ms: 0 };
    for (const a of loadStore().answers.slice(-600)) {
      const o = out[a.sec];
      if (!o) continue;
      o.n++; o.ok += a.ok ? 1 : 0; o.ms += a.ms;
    }
    return out;
  }
  let previews = null; // sample figures for the home cards, built once
  function homeView() {
    if (!previews) previews = Object.fromEntries(SECTIONS.map((s) => [s.id, P.gen[s.id]('easy').figure]));
    const st = stats();
    const seg = (id, val, label) => `<button class="seg${state.diff === val ? ' on' : ''}" data-diff="${val}" id="${id}">${label}</button>`;
    const TABS = [['practice', 'Practice'], ['progress', 'Progress'], ['look', 'Look']];
    const tab = state.tab || 'practice';
    const tabs = `<div class="tabs" role="tablist">${TABS.map(([id, label]) => `<button role="tab" class="tab${tab === id ? ' on' : ''}" data-tab="${id}" id="t-${id}" aria-selected="${tab === id}">${label}</button>`).join('')}</div>`;

    // ---- one panel per tab ----
    const practice = `
    <div class="controls">
      <div class="ctl"><span>Difficulty</span><div class="segs" role="group" aria-label="Difficulty">${seg('d-easy', 'easy', 'Easy')}${seg('d-medium', 'medium', 'Medium')}${seg('d-hard', 'hard', 'Hard')}</div></div>
      <label class="ctl" for="count"><span>Questions</span><select id="count">${[5, 10, 15, 30].map((n) => `<option value="${n}"${state.count === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="ctl chk" for="timed"><input type="checkbox" id="timed"${state.timed ? ' checked' : ''}><span>Show timer</span></label>
    </div>
    <div class="cards">
      ${SECTIONS.map((s) => {
        const o = st[s.id];
        const acc = o.n ? Math.round((o.ok / o.n) * 100) + '%' : '';
        return `<button class="card" data-sec="${s.id}"><div class="pv">${previews[s.id]}</div><h2>${s.name}</h2><p>${s.desc}</p><span class="meta">${acc}</span></button>`;
      }).join('')}
    </div>
    <div class="big">
      <div><h2>Mixed</h2><p>All sections, shuffled.</p><button class="btn" id="mixed">Start</button></div>
      <div class="test"><h2>Full test</h2><p>90 questions · 60 min</p><button class="btn acc" id="full">Start</button></div>
    </div>`;
    const progress = `
    <div class="bars wide">${SECTIONS.map((s) => {
      const o = st[s.id], pct = o.n ? Math.round((o.ok / o.n) * 100) : 0;
      return `<div class="bar"><span>${s.name}</span><i style="width:${pct}%"></i><b>${o.n ? pct + '% · ' + fmtTime(o.ms / o.n) : '–'}</b></div>`;
    }).join('')}</div>
    <p class="note">Saved in this browser. <button class="link" id="reset">Clear</button></p>`;
    const lookTab = `
    <div class="controls">
      <div class="ctl"><span>Colors</span><div class="swatches" role="group" aria-label="Color scheme">${SCHEMES.map((c) => `<button class="sw${look.scheme === c.id ? ' on' : ''}" data-scheme="${c.id}" id="s-${c.id}" aria-pressed="${look.scheme === c.id}"><i>${c.sw.map((x) => `<b style="background:${x}"></b>`).join('')}</i>${c.name}</button>`).join('')}</div></div>
      ${look.scheme === 'exam' ? '' : `<label class="ctl" for="mode"><span>Mode</span><select id="mode">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}"${look.mode === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`}
    </div>`;
    const panel = tab === 'progress' ? progress : tab === 'look' ? lookTab : practice;
    return `
<header class="band top">
  <div class="wrap">
    <h1>PAT clanker</h1>
    ${tabs}
  </div>
</header>
<main class="band" role="tabpanel" aria-labelledby="t-${tab}">
  <div class="wrap">${panel}</div>
</main>
<footer class="band low"><div class="wrap note">Not affiliated with the ADA. Official practice questions: <a href="https://www.ada.org/dat">ADA.org/DAT</a></div></footer>`;
  }

  function choiceBtn(q, k, s, i) {
    const picked = s.picks[i] === k, shown = s.mode === 'practice' && s.checked[i];
    let cls = 'choice ' + q.kind;
    if (picked) cls += ' picked';
    if (shown && k === q.answer) cls += ' right';
    if (shown && picked && k !== q.answer) cls += ' wrong';
    return `<button class="${cls}" data-k="${k}" id="c${k}" aria-pressed="${picked}"><b>${LETTERS[k]}</b><span>${q.choices[k]}</span></button>`;
  }

  function quizView() {
    const s = state.session, i = s.i, q = s.qs[i], shown = s.mode === 'practice' && s.checked[i];
    const last = i === s.qs.length - 1;
    const done = s.qs.filter((_, k) => answered(s, k)).length;
    let actions;
    if (s.mode === 'practice') {
      actions = shown
        ? `<button class="btn acc" id="next">${last ? 'See results' : 'Next'}</button>`
        : `<button class="btn" id="check"${s.picks[i] === null ? ' disabled' : ''}>Check</button><button class="link" id="skip">${last ? 'Finish' : 'Skip'}</button>`;
    } else {
      actions = `<button class="btn ghost" id="prev"${i === 0 ? ' disabled' : ''}>Previous</button>` +
        `<button class="btn ghost" id="flag">${s.flags[i] ? 'Unmark' : 'Mark'}</button>` +
        (last ? `<button class="btn acc" id="end">Finish test</button>` : `<button class="btn" id="next">Next</button>`);
    }
    const ok = s.picks[i] === q.answer;
    const feedback = shown ? `<section class="fb ${ok ? 'good' : 'bad'}"><h3>${ok ? 'Correct' : 'Answer: ' + LETTERS[q.answer]}</h3>${q.explain}</section>` : '';
    const nav = s.mode === 'test'
      ? `<nav class="qnav" aria-label="Questions">${s.qs.map((x, k) => `<button class="qn${k === i ? ' cur' : ''}${s.picks[k] !== null ? ' ans' : ''}${s.flags[k] ? ' flag' : ''}" data-go="${k}" aria-label="Question ${k + 1}">${k + 1}</button>`).join('')}</nav>`
      : '';
    return `
<header class="qbar">
  <button class="link" id="quit">Exit</button>
  <div class="qmeta"><b>${SEC[q.sec].name}</b><span>${s.title} · ${i + 1} of ${s.qs.length}</span></div>
  <label class="qdiff" for="qdiff"><span class="vh">Difficulty</span><select id="qdiff">${['easy', 'medium', 'hard'].map((d) => `<option value="${d}"${q.diff === d ? ' selected' : ''}>${d[0].toUpperCase() + d.slice(1)}</option>`).join('')}</select></label>
  <div class="clock" id="clock"></div>
</header>
<div class="prog"><i style="width:${(done / s.qs.length) * 100}%"></i></div>
<main class="band quiz">
  <div class="wrap">
    <p class="prompt">${q.prompt}</p>
    <div class="figure">${q.figure}</div>
    <div class="choices n${q.choices.length}">${q.choices.map((_, k) => choiceBtn(q, k, s, i)).join('')}</div>
    <div class="actions">${actions}</div>
    ${feedback}
    ${nav}
  </div>
</main>`;
  }

  function resultsView() {
    const s = state.session;
    const answered = s.qs.map((q, i) => ({ q, i, pick: s.picks[i] })).filter((r) => s.mode === 'test' || s.checked[r.i]);
    const right = answered.filter((r) => r.pick === r.q.answer).length;
    const pct = answered.length ? Math.round((right / answered.length) * 100) : 0;
    const per = {};
    for (const r of answered) { const o = per[r.q.sec] = per[r.q.sec] || { n: 0, ok: 0, ms: 0 }; o.n++; o.ok += r.pick === r.q.answer ? 1 : 0; o.ms += s.times[r.i]; }
    const review = answered.map((r) => {
      const ok = r.pick === r.q.answer;
      const marks = r.q.choices.map((c, k) => `<div class="choice ${r.q.kind}${k === r.q.answer ? ' right' : ''}${k === r.pick && !ok ? ' wrong' : ''}"><b>${LETTERS[k]}</b><span>${c}</span></div>`).join('');
      return `<details class="rv ${ok ? 'good' : 'bad'}"><summary><span class="tag">${ok ? 'Correct' : r.pick === null ? 'Blank' : 'Missed'}</span>Q${r.i + 1} · ${SEC[r.q.sec].name} <em>${fmtTime(s.times[r.i])}</em></summary>
        <p class="prompt">${r.q.prompt}</p><div class="figure">${r.q.figure}</div><div class="choices n${r.q.choices.length}">${marks}</div><section class="fb">${r.q.explain}</section></details>`;
    }).join('');
    return `
<header class="band top">
  <div class="wrap res">
    <div class="score"><b>${right}</b><span>of ${answered.length} correct · ${pct}%</span><span>Time ${fmtTime(s.used)}${answered.length ? ' · ' + fmtTime(s.used / answered.length) + ' per question' : ''}</span></div>
    <div class="bars">${Object.keys(per).map((k) => `<div class="bar"><span>${SEC[k].name}</span><i style="width:${(per[k].ok / per[k].n) * 100}%"></i><b>${per[k].ok}/${per[k].n} · ${fmtTime(per[k].ms / per[k].n)}</b></div>`).join('')}</div>
  </div>
  <div class="wrap"><button class="btn acc" id="again">Practice again</button> <button class="btn ghost" id="home">Home</button></div>
</header>
<main class="band"><div class="wrap"><h2>Review</h2>${review || '<p>No answered questions to review.</p>'}</div></main>`;
  }

  // ---------- render + events ----------
  let shownKey = ''; // which screen/question is on show, so we only jump to the top on a new one
  function render() {
    clearInterval(timer);
    const v = state.view;
    const s = state.session;
    app.innerHTML = v === 'home' ? homeView() : v === 'quiz' ? quizView() : resultsView();
    document.title = v === 'quiz' ? SEC[s.qs[s.i].sec].name + ' · PAT clanker' : 'PAT clanker';
    if (v === 'quiz') { updateClock(); timer = setInterval(updateClock, 500); }
    // Picking or checking an answer re-draws the same question: keep the scroll position then.
    const key = v + (v === 'quiz' ? ':' + s.i + ':' + s.qs[s.i].prompt : '');
    if (key !== shownKey) window.scrollTo(0, 0);
    shownKey = key;
  }
  function updateClock() {
    const s = state.session, el = document.getElementById('clock');
    if (!s || !el || s.done) return;
    const live = s.used + (Date.now() - s.qStart);
    if (s.mode === 'test') {
      // The test clock is the whole exam, like the real DAT, so it never pauses.
      const left = s.limit - live;
      el.textContent = fmtTime(left) + ' left';
      if (left <= 0) finish();
    } else if (state.timed) {
      // Practice: this question's clock freezes once you check your answer.
      const done = answered(s, s.i);
      const q = s.times[s.i] + (done ? 0 : Date.now() - s.qStart);
      el.textContent = done ? 'Answered in ' + fmtTime(q) : fmtTime(q);
    } else el.textContent = '';
  }
  // After checking, bring the explanation into view without jumping past the choices.
  function showFeedback() {
    const fb = document.querySelector('.fb');
    if (fb) fb.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function lastSecs() {
    const s = state.session;
    return Array.from(new Set(s.qs.map((q) => q.sec)));
  }

  app.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const s = state.session;
    if (t.dataset.tab) { state = { ...state, tab: t.dataset.tab }; render(); return; }
    if (t.dataset.scheme) { setLook({ scheme: t.dataset.scheme }); render(); return; }
    if (t.dataset.diff) { state = { ...state, diff: t.dataset.diff }; render(); return; }
    if (t.dataset.sec) { start('section', [t.dataset.sec]); return; }
    if (t.dataset.k !== undefined && state.view === 'quiz') { choose(Number(t.dataset.k)); return; }
    if (t.dataset.go !== undefined) { go(Number(t.dataset.go)); return; }
    switch (t.id) {
      case 'mixed': start('mixed', SECTIONS.map((x) => x.id)); break;
      case 'full': start('test'); break;
      case 'check': check(); showFeedback(); break;
      case 'skip': if (s.i === s.qs.length - 1) finish(); else go(s.i + 1); break;
      case 'next': if (s.mode === 'practice' && s.i === s.qs.length - 1) finish(); else go(s.i + 1); break;
      case 'prev': go(s.i - 1); break;
      case 'flag': s.flags[s.i] = !s.flags[s.i]; render(); break;
      case 'end': finish(); break;
      case 'quit': tick(); state = { ...state, view: 'home', session: null }; render(); break;
      case 'home': state = { ...state, view: 'home', session: null }; render(); break;
      case 'again': {
        const secs = lastSecs();
        start(s.mode === 'test' ? 'test' : secs.length > 1 ? 'mixed' : 'section', secs);
        break;
      }
      case 'reset': saveStore({ answers: [] }); render(); break;
      default: break;
    }
  });
  app.addEventListener('change', (e) => {
    if (e.target.id === 'count') state = { ...state, count: Number(e.target.value) };
    if (e.target.id === 'timed') state = { ...state, timed: e.target.checked };
    if (e.target.id === 'qdiff') changeDiff(e.target.value);
    if (e.target.id === 'mode') setLook({ mode: e.target.value });
  });
  // Keyboard: 1–5 or A–E picks, Enter checks / moves on, arrows move in test mode.
  document.addEventListener('keydown', (e) => {
    if (state.view !== 'quiz' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
    const s = state.session, q = s.qs[s.i];
    const n = '12345'.indexOf(e.key) >= 0 ? Number(e.key) - 1 : 'abcde'.indexOf(e.key.toLowerCase());
    if (e.key.length === 1 && n >= 0 && n < q.choices.length) { choose(n); return; }
    if (e.key === 'Enter') {
      if (e.target.tagName === 'BUTTON' && e.target.id !== '' && !/^c\d$/.test(e.target.id)) return; // let focused buttons act
      e.preventDefault();
      if (s.mode === 'practice') { if (!s.checked[s.i]) { check(); showFeedback(); } else if (s.i === s.qs.length - 1) finish(); else go(s.i + 1); }
      else if (s.i < s.qs.length - 1) go(s.i + 1);
    }
    if (s.mode === 'test' && e.key === 'ArrowRight') go(s.i + 1);
    if (s.mode === 'test' && e.key === 'ArrowLeft') go(s.i - 1);
  });

  // Keep the current run if the page reloads for a new version.
  function boot(data) {
    if (data && data.view) {
      state = data;
      if (state.session) state.session.qStart = Date.now();
    }
    render();
  }
  const hot = window.claude && window.claude.hot;
  if (hot) {
    hot.snapshot(() => { tick(); return state; });
    hot.ready(boot);
  } else boot(null);
})(window.PAT);
