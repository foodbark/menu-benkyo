'use strict';
/* Menu study app. No build step, no server state: progress lives in this browser's localStorage. */

// ---------- kana → romaji ----------
const BASE = 'あa いi うu えe おo かka きki くku けke こko さsa しshi すsu せse そso たta ちchi つtsu てte とto ' +
  'なna にni ぬnu ねne のno はha ひhi ふfu へhe ほho まma みmi むmu めme もmo やya ゆyu よyo らra りri るru れre ろro わwa をo んn ' +
  'がga ぎgi ぐgu げge ごgo ざza じji ずzu ぜze ぞzo だda ぢji づzu でde どdo ばba びbi ぶbu べbe ぼbo ぱpa ぴpi ぷpu ぺpe ぽpo ゔvu';
const R = {};
BASE.split(' ').forEach(p => { R[p[0]] = p.slice(1); });
const MACRON = { a: 'ā', i: 'ī', u: 'ū', e: 'ē', o: 'ō' };
const toHira = s => s.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const toKata = s => s.replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

function romaji(src) {
  const s = toHira(src);
  let out = '', dbl = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i], n = s[i + 1];
    if (c === 'っ') { dbl = true; continue; }
    if (c === 'ー') { const l = out.slice(-1); if (MACRON[l]) out = out.slice(0, -1) + MACRON[l]; continue; }
    let r = R[c];
    if (r === undefined) { out += c; dbl = false; continue; }
    if (n && 'ゃゅょ'.includes(n)) {
      const v = { ゃ: 'a', ゅ: 'u', ょ: 'o' }[n], b = r.slice(0, -1);
      r = (b === 'sh' || b === 'ch' || b === 'j') ? b + v : b + 'y' + v;
      i++;
    } else if (n && 'ぁぃぅぇぉ'.includes(n)) {
      const v = { ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' }[n];
      r = (c === 'う' ? 'w' : r.slice(0, -1)) + v;
      i++;
    } else if (c === 'ん' && n && R[n] && /^[aiueoy]/.test(R[n])) {
      r = "n'";
    }
    if (dbl) { r = (r.startsWith('ch') ? 't' : r[0]) + r; dbl = false; }
    out += r;
  }
  return out;
}

// ---------- data ----------
const DECKS = window.DECKS.map(d => ({
  ...d,
  items: d.items.map(([jp, kana, en, note, rom]) => ({
    id: d.id + ':' + jp, deck: d.id, jp, kana: kana || jp, en, note: note || '',
    romaji: rom || romaji(kana || jp),
  })),
}));
const ALL = {
  id: 'all', glyph: '全', name: 'Everything', blurb: 'All decks mixed together',
  items: DECKS.flatMap(d => d.items),
};
const getDeck = id => (id === 'all' ? ALL : DECKS.find(d => d.id === id));

// ---------- saved state ----------
const STORE = 'menuStudy.v1';
let state = { p: {}, romaji: true };
try { Object.assign(state, JSON.parse(localStorage.getItem(STORE)) || {}); } catch (e) { /* private mode etc. */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } };

// Spaced repetition: a right answer moves a card up a box and pushes it out by that box's interval.
const DAY = 864e5;
const INTERVAL = [0, 0.4, 1, 3, 7, 14, 30]; // days, by box
const LEARNED = 3;
function grade(it, ok) {
  const p = state.p[it.id] || { b: 0 };
  p.b = ok ? Math.min(p.b + 1, INTERVAL.length - 1) : 1;
  p.d = Date.now() + (ok ? INTERVAL[p.b] * DAY : 0);
  state.p[it.id] = p;
  save();
}
function stats(items) {
  const now = Date.now();
  let learned = 0, due = 0, seen = 0;
  for (const it of items) {
    const p = state.p[it.id];
    if (!p) continue;
    seen++;
    if (p.b >= LEARNED) learned++;
    if (p.d <= now) due++;
  }
  return { learned, due, seen, total: items.length, fresh: items.length - seen };
}
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
// Due cards first, then new ones in deck order, then (if everything is ahead of schedule) the weakest.
function pick(deck, n) {
  const now = Date.now();
  const seen = deck.items.filter(it => state.p[it.id]);
  const due = seen.filter(it => state.p[it.id].d <= now).sort((a, b) => state.p[a.id].d - state.p[b.id].d);
  let fresh = deck.items.filter(it => !state.p[it.id]);
  if (deck.id === 'all') fresh = shuffle(fresh);
  let out = due.slice(0, n);
  out = out.concat(fresh.slice(0, n - out.length));
  if (out.length < n) {
    const rest = shuffle(seen.filter(it => !out.includes(it))).sort((a, b) => state.p[a.id].b - state.p[b.id].b);
    out = out.concat(rest.slice(0, n - out.length));
  }
  return shuffle(out);
}

// ---------- helpers ----------
const app = document.getElementById('app');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
if (canSpeak) speechSynthesis.getVoices(); // the list loads lazily; ask early so it is there by the first tap
let toastTimer = null;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 6000);
}
let utterance = null; // held here so the browser cannot garbage-collect it mid-speech
let speakWatch = null;
function speak(text) {
  if (!canSpeak) return;
  const voices = speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang));
  if (!voices.length && speechSynthesis.getVoices().length) {
    toast('This browser has no Japanese voice. Chrome and Edge include one; for Firefox on Windows, add Japanese speech under Settings → Time & language → Speech.');
    return;
  }
  const u = utterance = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP';
  u.rate = 0.85;
  // Name the voice (lang alone is not always honoured on desktop), preferring one installed on the device.
  const voice = voices.find(v => v.localService) || voices[0];
  if (voice) u.voice = voice;
  clearTimeout(speakWatch);
  u.onstart = () => clearTimeout(speakWatch);
  u.onend = () => clearTimeout(speakWatch);
  u.onerror = e => {
    clearTimeout(speakWatch);
    if (e.error !== 'interrupted' && e.error !== 'canceled') toast('Audio failed: ' + e.error + (voice ? ' (voice: ' + voice.name + ')' : ''));
  };
  speechSynthesis.cancel();   // clears anything stuck in the queue
  speechSynthesis.resume();   // and a paused state, which otherwise swallows everything silently
  // Chrome can drop an utterance queued in the same tick as cancel().
  setTimeout(() => speechSynthesis.speak(u), 80);
  speakWatch = setTimeout(() => toast('Audio did not start' + (voice ? ' (voice: ' + voice.name + ')' : ' (no Japanese voice listed)') + '. Check the tab is not muted.'), 4000);
}
const sizeClass = s => (s.length <= 3 ? 'xl' : s.length <= 6 ? 'lg' : s.length <= 10 ? 'md' : 'sm');
const speakBtn = it => (canSpeak ? `<button class="icon" data-a="speak" data-t="${esc(it.kana)}" aria-label="Play audio"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></button>` : '');
const IMAGES = window.IMAGES || {};
const picHTML = it => (IMAGES[it.id] ? `<img class="pic" src="${esc(IMAGES[it.id].f)}" alt="" loading="lazy">` : '');
function answerHTML(it) {
  return `
    ${picHTML(it)}
    ${it.kana !== it.jp ? `<div class="kana" lang="ja">${esc(it.kana)}</div>` : ''}
    ${state.romaji ? `<div class="romaji">${esc(it.romaji)}</div>` : ''}
    <div class="en">${esc(it.en)}</div>
    ${it.note ? `<div class="note" lang="ja">${esc(it.note)}</div>` : ''}`;
}
const topbar = (back, title, right = '') => `
  <header class="bar">
    <a class="back" href="${back}" aria-label="Back">‹</a>
    <h1>${esc(title)}</h1>
    <span class="right">${right}</span>
  </header>`;
const meter = (n, total) => `<div class="meter"><i style="width:${total ? Math.round((n / total) * 100) : 0}%"></i></div>`;
const PRICES = window.PRICES || {};

// ---------- views ----------
let view = null;
const draw = () => { app.innerHTML = view.render(); };

function homeView() {
  const row = d => {
    const s = stats(d.items);
    return `
      <a class="deck" href="#/deck/${d.id}">
        <span class="glyph" lang="ja">${d.glyph}</span>
        <span class="body">
          <b>${esc(d.name)}</b>
          <small>${s.learned}/${s.total} learned${s.due ? ` · <em>${s.due} due</em>` : ''}</small>
          ${meter(s.learned, s.total)}
        </span>
      </a>`;
  };
  return {
    render: () => `
      <header class="hero">
        <div class="title" lang="ja">メニュー勉強</div>
        <p>Menu study for Tokyo and Nagano</p>
      </header>
      <nav class="decks">
        ${row(ALL)}
        ${DECKS.map(row).join('')}
        <a class="deck" href="#/kana">
          <span class="glyph" lang="ja">あ</span>
          <span class="body"><b>Kana drill</b><small>Hiragana and katakana speed practice</small></span>
        </a>
      </nav>
      <footer class="foot">
        <label class="switch"><input type="checkbox" data-c="romaji" ${state.romaji ? 'checked' : ''}> Show romaji in answers</label>
        <button class="link" data-a="reset">Reset progress</button>
      </footer>`,
    on: {
      reset() {
        if (confirm('Erase all study progress on this device?')) { state.p = {}; save(); draw(); }
      },
    },
    change: { romaji(el) { state.romaji = el.checked; save(); } },
  };
}

function deckView(id) {
  const d = getDeck(id);
  if (!d) return homeView();
  return {
    render() {
      const s = stats(d.items);
      return `
        ${topbar('#/', d.name)}
        <section class="deckhead">
          <div class="bigglyph" lang="ja">${d.glyph}</div>
          <p>${esc(d.blurb)}</p>
          ${meter(s.learned, s.total)}
          <p class="counts">${s.total} words · ${s.learned} learned · ${s.due} due · ${s.fresh} new</p>
        </section>
        <nav class="modes">
          <a class="btn primary" href="#/cards/${d.id}"><b>Flashcards</b><small>See it, recall it, check yourself</small></a>
          <a class="btn" href="#/quiz/${d.id}"><b>Quiz</b><small>Pick the meaning from four choices</small></a>
          <a class="btn" href="#/menu/${d.id}"><b>Read the menu</b><small>The whole list; tap a line to check it</small></a>
        </nav>`;
    },
    on: {},
  };
}

function cardsView(id) {
  const d = getDeck(id);
  if (!d) return homeView();
  let queue, total, done, shown, misses;
  const start = () => { queue = pick(d, 12); total = queue.length; done = 0; shown = false; misses = 0; };
  start();
  return {
    render() {
      if (!queue.length) {
        return `
          ${topbar('#/deck/' + d.id, d.name)}
          <section class="result">
            <div class="bigglyph" lang="ja">済</div>
            <h2>Round done</h2>
            <p>${total} cards${misses ? `, ${misses} repeated` : ', none missed'}.</p>
            <button class="btn primary" data-a="again-round"><b>Another round</b></button>
            <a class="btn" href="#/deck/${d.id}"><b>Back to deck</b></a>
          </section>`;
      }
      const it = queue[0];
      return `
        ${topbar('#/deck/' + d.id, d.name, `${done + 1}/${total}`)}
        ${meter(done, total)}
        <section class="card ${shown ? 'shown' : ''}" data-a="flip">
          <div class="jp ${sizeClass(it.jp)}" lang="ja">${esc(it.jp)}</div>
          ${shown ? `<div class="answer">${answerHTML(it)}${speakBtn(it)}</div>` : '<div class="hint">Tap to show the answer</div>'}
        </section>
        <div class="actions">
          ${shown
            ? '<button class="btn bad" data-a="miss"><b>Again</b></button><button class="btn good" data-a="hit"><b>Got it</b></button>'
            : '<button class="btn primary" data-a="flip"><b>Show answer</b></button>'}
        </div>`;
    },
    on: {
      flip() { if (!shown) { shown = true; draw(); } },
      hit() { grade(queue.shift(), true); done++; shown = false; draw(); },
      miss() {
        const it = queue.shift();
        grade(it, false);
        misses++;
        queue.splice(Math.min(3, queue.length), 0, it); // comes back a few cards later
        shown = false;
        draw();
      },
      'again-round'() { start(); draw(); },
      speak(el) { speak(el.dataset.t); },
    },
  };
}

function quizView(id) {
  const d = getDeck(id);
  if (!d) return homeView();
  let qs, i, picked, right, missed;
  const options = it => {
    const pool = d.items.length >= 8 ? d.items : ALL.items;
    const seen = new Set([it.en]);
    const wrong = [];
    for (const o of shuffle(pool)) {
      if (seen.has(o.en)) continue;
      seen.add(o.en);
      wrong.push(o.en);
      if (wrong.length === 3) break;
    }
    return shuffle([it.en, ...wrong]);
  };
  const start = () => {
    qs = pick(d, 10).map(it => ({ it, opts: options(it) }));
    i = 0; picked = null; right = 0; missed = [];
  };
  start();
  return {
    render() {
      if (i >= qs.length) {
        return `
          ${topbar('#/deck/' + d.id, d.name)}
          <section class="result">
            <div class="score">${right}<span>/${qs.length}</span></div>
            ${missed.length ? `<h2>Worth another look</h2>
              <ul class="missed">${missed.map(m => `<li><span lang="ja">${esc(m.jp)}</span><small>${esc(m.en)}</small></li>`).join('')}</ul>`
              : '<h2>All correct</h2>'}
            <button class="btn primary" data-a="again-round"><b>Another round</b></button>
            <a class="btn" href="#/deck/${d.id}"><b>Back to deck</b></a>
          </section>`;
      }
      const { it, opts } = qs[i];
      return `
        ${topbar('#/deck/' + d.id, d.name, `${i + 1}/${qs.length}`)}
        ${meter(i, qs.length)}
        <section class="card quiz">
          <div class="jp ${sizeClass(it.jp)}" lang="ja">${esc(it.jp)}</div>
          ${picked !== null ? `<div class="answer">
            ${picHTML(it)}
            ${it.kana !== it.jp ? `<div class="kana" lang="ja">${esc(it.kana)}</div>` : ''}
            ${state.romaji ? `<div class="romaji">${esc(it.romaji)}</div>` : ''}
            ${it.note ? `<div class="note" lang="ja">${esc(it.note)}</div>` : ''}
            ${speakBtn(it)}</div>` : ''}
        </section>
        <div class="opts">
          ${opts.map((o, k) => {
            const cls = picked === null ? '' : o === it.en ? 'good' : k === picked ? 'bad' : 'dim';
            return `<button class="btn opt ${cls}" data-a="choose" data-k="${k}" ${picked !== null ? 'disabled' : ''}>${esc(o)}</button>`;
          }).join('')}
        </div>
        ${picked !== null ? '<div class="actions"><button class="btn primary" data-a="next"><b>Next</b></button></div>' : ''}`;
    },
    on: {
      choose(el) {
        if (picked !== null) return;
        const { it, opts } = qs[i];
        picked = +el.dataset.k;
        const ok = opts[picked] === it.en;
        if (ok) right++; else missed.push(it);
        grade(it, ok);
        draw();
      },
      next() { i++; picked = null; draw(); window.scrollTo(0, 0); },
      'again-round'() { start(); draw(); },
      speak(el) { speak(el.dataset.t); },
    },
  };
}

function menuView(id) {
  const d = getDeck(id);
  if (!d) return homeView();
  const open = new Set();
  const groups = d.id === 'all' ? DECKS : [d];
  const row = it => `
    <li data-a="toggle" data-id="${esc(it.id)}" class="${open.has(it.id) ? 'open' : ''}">
      <div class="line">
        <span class="mjp" lang="ja">${esc(it.jp)}</span>
        ${PRICES[it.jp] ? `<span class="dots"></span><span class="yen" lang="ja">${PRICES[it.jp].toLocaleString('en')}円</span>` : ''}
      </div>
      ${open.has(it.id) ? `<div class="gloss">${answerHTML(it)}</div>` : ''}
    </li>`;
  return {
    render: () => `
      ${topbar('#/deck/' + d.id, d.name)}
      <div class="menutools">
        <button class="link" data-a="all">${open.size ? 'Hide all' : 'Reveal all'}</button>
      </div>
      <section class="paper">
        ${groups.map(g => {
          // Things you can order go first, with a price; general words follow without one.
          const priced = g.items.filter(it => PRICES[it.jp]);
          const plain = g.items.filter(it => !PRICES[it.jp]);
          return `
          <h2 lang="ja"><span>${g.glyph}</span> ${esc(g.name)}</h2>
          ${priced.length ? `<ul>${priced.map(row).join('')}</ul>` : ''}
          ${priced.length && plain.length ? '<h3>Words you will also see</h3>' : ''}
          ${plain.length ? `<ul>${plain.map(row).join('')}</ul>` : ''}`;
        }).join('')}
      </section>`,
    on: {
      toggle(el) {
        const k = el.dataset.id;
        if (open.has(k)) open.delete(k); else open.add(k);
        const y = window.scrollY;
        draw();
        window.scrollTo(0, y);
      },
      all() {
        if (open.size) open.clear(); else d.items.forEach(it => open.add(it.id));
        draw();
      },
    },
  };
}

function kanaView() {
  const hira = BASE.split(' ').map(p => ({ k: p[0], r: p[0] === 'を' ? 'wo' : p.slice(1) })).filter(x => !'ぢづゔ'.includes(x.k));
  const sets = { hira, kata: hira.map(x => ({ k: toKata(x.k), r: x.r })) };
  sets.both = sets.hira.concat(sets.kata);
  let set = state.kanaSet || 'kata';
  let q, opts, picked, streak = 0, best = 0, timer = null;
  const weak = new Map(); // kana → extra weight after a miss, this session
  const next = () => {
    const pool = sets[set];
    const bag = pool.flatMap(x => Array(1 + (weak.get(x.k) || 0)).fill(x));
    let c;
    do { c = bag[Math.floor(Math.random() * bag.length)]; } while (q && c.k === q.k);
    q = c;
    const wrong = [];
    for (const o of shuffle(pool)) {
      if (o.r === q.r || wrong.includes(o.r)) continue;
      wrong.push(o.r);
      if (wrong.length === 3) break;
    }
    opts = shuffle([q.r, ...wrong]);
    picked = null;
  };
  next();
  return {
    render: () => `
      ${topbar('#/', 'Kana drill', `streak ${streak}`)}
      <div class="seg">
        ${[['hira', 'ひらがな'], ['kata', 'カタカナ'], ['both', 'Both']].map(([k, label]) =>
          `<button data-a="set" data-k="${k}" class="${set === k ? 'on' : ''}" lang="ja">${label}</button>`).join('')}
      </div>
      <section class="card quiz"><div class="jp xl" lang="ja">${q.k}</div></section>
      <div class="opts grid">
        ${opts.map((o, k) => {
          const cls = picked === null ? '' : o === q.r ? 'good' : k === picked ? 'bad' : 'dim';
          return `<button class="btn opt ${cls}" data-a="choose" data-k="${k}">${o}</button>`;
        }).join('')}
      </div>
      <p class="counts center">Best streak this session: ${best}</p>`,
    on: {
      set(el) {
        set = state.kanaSet = el.dataset.k;
        save();
        clearTimeout(timer);
        next();
        draw();
      },
      choose(el) {
        if (picked !== null) return;
        picked = +el.dataset.k;
        const ok = opts[picked] === q.r;
        if (ok) {
          streak++;
          best = Math.max(best, streak);
          if (weak.get(q.k)) weak.set(q.k, weak.get(q.k) - 1);
        } else {
          streak = 0;
          weak.set(q.k, 3);
        }
        draw();
        timer = setTimeout(() => { next(); draw(); }, ok ? 450 : 1500);
      },
    },
    leave() { clearTimeout(timer); },
  };
}

// ---------- routing and events ----------
function route() {
  if (view && view.leave) view.leave();
  const [, name, arg] = location.hash.split('/');
  view = name === 'deck' ? deckView(arg)
    : name === 'cards' ? cardsView(arg)
    : name === 'quiz' ? quizView(arg)
    : name === 'menu' ? menuView(arg)
    : name === 'kana' ? kanaView()
    : homeView();
  draw();
  window.scrollTo(0, 0);
}
app.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (!el || !view.on) return;
  const fn = view.on[el.dataset.a];
  if (fn) fn(el);
});
app.addEventListener('change', e => {
  const el = e.target.closest('[data-c]');
  if (el && view.change && view.change[el.dataset.c]) view.change[el.dataset.c](el);
});
window.addEventListener('hashchange', route);
route();
