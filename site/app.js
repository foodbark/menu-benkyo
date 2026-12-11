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

// Background themes. A pack (site/themes/<id>/, listed in themes.js) has a picture per section; sakura and
// matsuri are drawn in CSS; "custom" is a picture the user picked, kept only in this browser.
const PACKS = window.THEME_PACKS || [];
const THEMES = [['', 'Plain'], ...PACKS.map(p => [p.id, p.name]), ['sakura', 'Sakura'], ['matsuri', 'Matsuri'], ['custom', 'My picture…']];
const BG_STORE = 'menuStudy.bg';
function applyTheme() {
  const root = document.documentElement;
  if (state.theme && !THEMES.some(([k]) => k === state.theme)) state.theme = '';
  if (state.theme) root.dataset.theme = state.theme; else delete root.dataset.theme;
  const set = { '--bgimg': '', '--teal': '', '--teal-soft': '' };
  const pack = PACKS.find(p => p.id === state.theme);
  if (pack) {
    const [, name, arg] = location.hash.split('/');
    const section = name === 'kana' || name === 'kanasteps' ? 'kana' : name === 'shokkenki' ? 'noodle' : name === 'izakaya' ? 'dish' : !name ? 'home' : arg;
    const file = pack.files[section] || pack.files.home;
    set['--bgimg'] = [file && `url("themes/${pack.id}/${file}")`, pack.fallback].filter(Boolean).join(', ');
    set['--teal'] = pack.accent;
    set['--teal-soft'] = pack.soft;
  } else if (state.theme === 'custom') {
    let data = null;
    try { data = localStorage.getItem(BG_STORE); } catch (e) { /* ignore */ }
    if (data) set['--bgimg'] = `url(${data})`;
  }
  for (const [k, v] of Object.entries(set)) { if (v) root.style.setProperty(k, v); else root.style.removeProperty(k); }
}
// Shrink a chosen photo so it fits in localStorage, then use it as the background.
function pickBackground(file) {
  const url = URL.createObjectURL(file);
  const im = new Image();
  im.onload = () => {
    const k = Math.min(1, 1600 / Math.max(im.width, im.height));
    const c = document.createElement('canvas');
    c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    try {
      localStorage.setItem(BG_STORE, c.toDataURL('image/jpeg', 0.82));
      state.theme = 'custom'; save(); applyTheme(); draw();
    } catch (e) { toast('That picture is too large to store in this browser. Try a smaller one.'); }
  };
  im.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that file as a picture.'); };
  im.src = url;
}
applyTheme();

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
  // iPhone and iPad only speak when speak() runs directly inside the tap, so the normal path must not be deferred.
  // Only when something is already queued do we cancel it first; Chrome can drop an utterance queued in the same
  // tick as cancel(), so that one case waits a moment.
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  if (busy) speechSynthesis.cancel();
  speechSynthesis.resume();   // a paused state otherwise swallows everything silently
  if (busy) setTimeout(() => speechSynthesis.speak(u), 80); else speechSynthesis.speak(u);
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  speakWatch = setTimeout(() => toast('Audio did not start' + (voice ? ' (voice: ' + voice.name + ')' : ' (no Japanese voice listed)')
    + (apple ? '. Check the volume and that the silent switch is off.' : '. Check the tab is not muted.')), 4000);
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
// Shown only with a background theme: hold it (or tap it, then tap anywhere) to hide the app and see the picture.
const peekBtn = () => state.theme
  ? '<button class="peekbtn" aria-label="Show the background picture" title="Hold to see the picture"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg></button>'
  : '';
const topbar = (back, title, right = '') => `
  <header class="bar">
    <a class="back" href="${back}" aria-label="Back">‹</a>
    <h1>${esc(title)}</h1>
    <span class="right">${right}</span>
    ${peekBtn()}
  </header>`;
// Quiz options say right or wrong with a mark and a shape as well as a colour, for colour-blind readers.
const optLabel = (html, cls) => cls === 'right' ? `<span><b class="mark">✓</b> ${html}</span>`
  : cls === 'wrong' ? `<span><b class="mark">✗</b> <s>${html}</s></span>` : html;
const meter = (n, total) => `<div class="meter"><i style="width:${total ? Math.round((n / total) * 100) : 0}%"></i></div>`;
const PRICES = window.PRICES || {};

// ---------- offline copy ----------
// sw.js (written by tools/build-sw.mjs at deploy time) saves the whole app on the phone. It needs HTTPS, so the
// plain-HTTP copy on the home network and a local dev server go without; add ?sw to the address to test locally.
let offlineNote = '';
if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) {
  navigator.serviceWorker.addEventListener('message', e => {
    const o = e.data && e.data.offline;
    if (!o) return;
    offlineNote = o.done >= o.total ? '✓ Saved on this phone: works with no signal'
      : o.failed ? `Saved ${o.done} of ${o.total} for offline use. Open again with a signal to finish.`
      : `Saving for offline use… ${o.done} of ${o.total}`;
    const el = document.getElementById('offline');
    if (el) el.textContent = offlineNote;
  });
  // Each time the app opens, ask the worker to fetch whatever is still missing and say where it stands.
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active.postMessage('fill')).catch(() => {});
}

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
        ${peekBtn()}
        <div class="title" lang="ja">メニュー勉強</div>
        <p>Menu study for Tokyo and Nagano</p>
      </header>
      <nav class="decks">
        ${row(ALL)}
        ${DECKS.map(row).join('')}
        <a class="deck" href="#/kanasteps">
          <span class="glyph" lang="ja">い</span>
          <span class="body"><b>Kana steps</b><small>Easy katakana and hiragana: one row per level, with everyday words${
            state.kanaLv ? ` · ひ ${Math.min(state.kanaLv.hira, KANA_ROWS)}/${KANA_ROWS} · カ ${Math.min(state.kanaLv.kata, KANA_ROWS)}/${KANA_ROWS}` : ''}</small></span>
        </a>
        <a class="deck" href="#/kana">
          <span class="glyph" lang="ja">あ</span>
          <span class="body"><b>Kana drill</b><small>Hiragana and katakana speed practice</small></span>
        </a>
        <a class="deck" href="#/shokkenki">
          <span class="glyph" lang="ja">券</span>
          <span class="body"><b>Ticket machine game</b><small>Order ramen at the 食券機: one of you pays and orders, the other cooks</small></span>
        </a>
        <a class="deck" href="#/izakaya">
          <span class="glyph" lang="ja">杯</span>
          <span class="body"><b>At the izakaya</b><small>Read the wall and order out loud: 生ビール二杯, 瓶ビール一本. One orders, the other tends bar</small></span>
        </a>
      </nav>
      <footer class="foot">
        <label class="switch"><input type="checkbox" data-c="romaji" ${state.romaji ? 'checked' : ''}> Show romaji in answers</label>
        <button class="link" data-a="reset">Reset progress</button>
      </footer>
      <div class="themes">
        <span>Theme</span>
        <input type="file" id="bgfile" data-c="bgfile" accept="image/*" hidden>
        ${THEMES.map(([k, label]) => `<button data-a="theme" data-k="${k}" class="${(state.theme || '') === k ? 'on' : ''}">${label}</button>`).join('')}
      </div>
      <p class="offline" id="offline">${esc(offlineNote)}</p>`,
    on: {
      theme(el) {
        if (el.dataset.k === 'custom') { document.getElementById('bgfile').click(); return; }
        state.theme = el.dataset.k; save(); applyTheme(); draw();
      },
      reset() {
        if (confirm('Erase all study progress on this device?')) { state.p = {}; save(); draw(); }
      },
    },
    change: {
      romaji(el) { state.romaji = el.checked; save(); },
      bgfile(el) { if (el.files[0]) pickBackground(el.files[0]); el.value = ''; },
    },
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
  let anim = '', flipTimer = null; // anim: class for the next drawn card; flipTimer: set while a card is turning away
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
      const cls = anim; anim = '';
      if (!shown && IMAGES[it.id]) new Image().src = IMAGES[it.id].f; // fetch the answer photo early so the flip is not held up
      return `
        ${topbar('#/deck/' + d.id, d.name, `${done + 1}/${total}`)}
        ${meter(done, total)}
        <section class="card ${shown ? 'shown' : ''} ${cls}" data-a="flip">
          <div class="jp ${sizeClass(it.jp)}" lang="ja">${esc(it.jp)}</div>
          ${shown ? `<div class="answer">${answerHTML(it)}${speakBtn(it)}</div><div class="hint">↻ Missed it? Tap the card to see it again</div>` : '<div class="hint">Tap to show the answer</div>'}
        </section>
        <div class="actions">
          ${shown
            ? '<button class="btn good" data-a="hit"><b>✓ Got it</b></button>'
            : '<button class="btn primary" data-a="flip"><b>Show answer</b></button>'}
        </div>`;
    },
    on: {
      // The card turns edge-on, the background shows through for an instant, then the answer side turns in.
      // Tapping the card again once the answer is showing means "missed it": the card comes back shortly.
      flip(el) {
        if (flipTimer) return;
        if (shown) { if (el.classList.contains('card')) view.on.miss(); return; }
        const card = app.querySelector('.card');
        const still = !card || matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (still) { shown = true; draw(); return; }
        card.classList.remove('flip-in'); // left over from this card's arrival; it would override the turn-away
        card.classList.add('flip-out');
        flipTimer = setTimeout(() => { flipTimer = null; shown = true; anim = 'flip-in'; draw(); }, state.theme ? 420 : 230);
      },
      hit() { grade(queue.shift(), true); done++; shown = false; anim = 'flip-in'; draw(); },
      miss() {
        const it = queue.shift();
        grade(it, false);
        misses++;
        queue.splice(Math.min(3, queue.length), 0, it); // comes back a few cards later
        shown = false;
        anim = 'flip-in';
        draw();
      },
      'again-round'() { start(); draw(); },
      speak(el) { speak(el.dataset.t); },
    },
    leave() { clearTimeout(flipTimer); },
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
        ${picked === null ? '' : opts[picked] === it.en
          ? '<p class="verdict ok" role="status">✓ Correct</p>'
          : `<p class="verdict no" role="status">✗ Not quite. The answer is <b>${esc(it.en)}</b></p>`}
        <div class="opts">
          ${opts.map((o, k) => {
            const cls = picked === null ? '' : o === it.en ? 'right' : k === picked ? 'wrong' : 'dim';
            return `<button class="btn opt ${cls}" data-a="choose" data-k="${k}" ${picked !== null ? 'disabled' : ''}>${optLabel(esc(o), cls)}</button>`;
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

// ---------- kana, shared by the drill and the steps ----------
// Each kana knows its row of the table: あ か さ た な は ま や ら わ, then the voiced が ざ だ ば and ぱ.
const KANA_HIRA = BASE.split(' ').map(p => ({ k: p[0], r: p[0] === 'を' ? 'wo' : p.slice(1) })).filter(x => !'ぢづゔ'.includes(x.k));
[5, 5, 5, 5, 5, 5, 5, 3, 5, 3, 5, 5, 3, 5, 5].reduce((at, size, row) => {
  for (let i = 0; i < size; i++) KANA_HIRA[at + i].row = row;
  return at + size;
}, 0);
const KANA_KATA = KANA_HIRA.map(x => ({ ...x, k: toKata(x.k) }));
const KANA_ROWS = 15;
// Everyday words (kanawords.js): things met outside a menu, each with an emoji standing in for a photo.
const KANA_WORDS = (window.KANA_WORDS || []).map(([jp, kana, en, emoji]) => ({
  id: 'kw:' + jp, deck: 'everyday', jp, kana: kana || jp, en, emoji, note: '', romaji: romaji(kana || jp),
}));
// Picture book: a word that uses the kana, like "A is for apple", drawn from the everyday words and the food decks.
// Everyday words, words that start with the kana, and deck words part-way learned in the flashcards are likelier
// to be picked; a word with a photo or an emoji always beats one without. A katakana with no word of its own
// borrows one from its hiragana twin. The ordering-phrases deck is left out: phrases are too long for this.
function kanaWord(k) {
  const pick = ch => {
    let c = KANA_WORDS.concat(ALL.items.filter(it => it.deck !== 'talk')).filter(it => it.kana.includes(ch));
    if (c.some(it => it.emoji || IMAGES[it.id])) c = c.filter(it => it.emoji || IMAGES[it.id]);
    const bag = c.flatMap(it => {
      const p = state.p[it.id];
      return Array((it.kana.startsWith(ch) ? 4 : 1) * (it.emoji ? 2 : p && p.b < 3 ? 3 : 1)).fill(it);
    });
    return bag.length ? { it: bag[Math.floor(Math.random() * bag.length)], ch } : null;
  };
  return pick(k) || (toHira(k) !== k ? pick(toHira(k)) : null);
}
// Everyday words that can be read with the rows learned so far (long marks and small kana come for free).
function kanaReadable(table, rows) {
  const known = new Set(table.filter(x => x.row < rows).map(x => x.k));
  const fresh = new Set(table.filter(x => x.row === rows - 1).map(x => x.k));
  const base = c => ({ ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ' }[c] || c);
  return KANA_WORDS.filter(w => [...w.kana].every(c => c === 'ー' || known.has(base(c))) && [...w.kana].some(c => fresh.has(base(c))));
}
function kanaPageHTML(q, page) {
  const { it, ch } = page;
  const lit = esc(it.kana).split(ch).join(`<mark>${ch}</mark>`);
  return `
    <div class="abc">
      ${it.emoji ? `<div class="abc-emoji" aria-hidden="true">${it.emoji}</div>` : picHTML(it)}
      <div class="abc-for"><b lang="ja">${q.k}</b>${ch !== q.k ? ` = <b lang="ja">${ch}</b>` : ''} <span>${esc(q.r)}</span> ${it.kana.startsWith(ch) ? 'is for' : 'is in'}</div>
      <div class="abc-word" lang="ja">${lit}${it.jp !== it.kana ? `<small>${esc(it.jp)}</small>` : ''}</div>
      <div class="abc-en">${state.romaji ? `<i>${esc(it.romaji)}</i> · ` : ''}${esc(it.en)} ${speakBtn(it)}</div>
    </div>`;
}

/* Kana steps: the gentle way in. One row of the kana table per level. A new kana starts with two answers to choose
   from and gains one each time you get it right; three right answers each and the level is passed, which unlocks
   the next row. Earlier rows keep turning up as review. state.kanaLv holds the levels passed for each script. */
function kanaStepsView() {
  const TARGET = 3;
  if (!state.kanaLv) state.kanaLv = { hira: 0, kata: 0 };
  let script = state.kanaStepSet || 'kata';
  const all = () => (script === 'hira' ? KANA_HIRA : KANA_KATA);
  const row = i => all().filter(x => x.row === i);
  const rnd = n => Math.floor(Math.random() * n);
  let phase = 'map', lv = 0, hits = {}, q = null, opts = [], picked = null, page = null, timer = null;
  const score = () => row(lv).reduce((n, x) => n + hits[x.k], 0);
  const passed = () => row(lv).every(x => hits[x.k] >= TARGET);

  const next = () => {
    // Mostly the new row, weighted to the kana still short of the target, with a little review of earlier rows.
    const bag = row(lv).flatMap(x => Array(hits[x.k] < TARGET ? 4 : 1).fill(x))
      .concat(shuffle(all().filter(x => x.row < lv)).slice(0, 4));
    let c;
    do { c = bag[rnd(bag.length)]; } while (q && c.k === q.k);
    q = c;
    const want = c.row === lv ? Math.min(4, 2 + hits[c.k]) : 4;
    const wrong = [];
    for (const o of shuffle(all().filter(x => x.row <= lv))) {
      if (o.r === q.r || wrong.includes(o.r)) continue;
      wrong.push(o.r);
      if (wrong.length === want - 1) break;
    }
    opts = shuffle([q.r, ...wrong]);
    picked = null; page = null;
  };
  const go = p => { clearTimeout(timer); phase = p; draw(); window.scrollTo(0, 0); };
  const open = i => { lv = i; hits = {}; row(lv).forEach(x => { hits[x.k] = 0; }); q = null; go('intro'); };
  const advance = () => {
    if (!passed()) { next(); draw(); return; }
    state.kanaLv[script] = Math.max(state.kanaLv[script], lv + 1);
    save();
    go('up');
  };

  const bar = (title, right = '') => topbar('#/kanasteps', title, right).replace('class="back"', 'class="back" data-a="map"');
  const mapHTML = () => {
    const done = state.kanaLv[script];
    return `
      ${topbar('#/', 'Kana steps', `${Math.min(done, KANA_ROWS)}/${KANA_ROWS}`)}
      <div class="seg">
        ${[['kata', 'カタカナ'], ['hira', 'ひらがな']].map(([k, label]) =>
          `<button data-a="script" data-k="${k}" class="${script === k ? 'on' : ''}" lang="ja">${label}</button>`).join('')}
      </div>
      <nav class="decks steps">
        ${Array.from({ length: KANA_ROWS }, (_, i) => {
          const r = row(i), st = i < done ? 'done' : i === done ? 'now' : 'locked';
          return `<button class="deck ${st}" data-a="lv" data-i="${i}" ${st === 'locked' ? 'disabled' : ''}>
            <span class="glyph" lang="ja">${st === 'done' ? '✓' : r[0].k}</span>
            <span class="body"><b>Level ${i + 1} · <span lang="ja">${r.map(x => x.k).join(' ')}</span></b>
              <small>${st === 'done' ? 'Passed. Tap to practise it again' : st === 'now' ? '<em>Next up</em>' : `Pass level ${i} first`}</small></span>
          </button>`;
        }).join('')}
      </nav>
      ${done < KANA_ROWS ? '<p class="center"><button class="link" data-a="skip">I know some already: unlock every level</button></p>' : ''}`;
  };
  const introHTML = () => `
    ${bar(`Level ${lv + 1}`)}
    <section class="sk-box">
      <b>${lv ? 'New this level' : 'Start here'}</b>
      <div class="step-row">
        ${row(lv).map(x => `<div class="step-kana">
            <b lang="ja">${x.k}</b><span>${x.r}</span>
            ${canSpeak ? `<button class="link" data-a="speak" data-t="${x.k}" aria-label="Hear ${x.r}">🔊</button>` : ''}
          </div>`).join('')}
      </div>
      <small>Get each one right ${TARGET} times to pass. They start with two answers to choose from, then three, then four.</small>
    </section>
    <div class="actions"><button class="btn primary" data-a="begin"><b>Start</b></button></div>`;
  const quizHTML = () => `
    ${bar(`Level ${lv + 1}`, `${score()}/${TARGET * row(lv).length}`)}
    ${meter(score(), TARGET * row(lv).length)}
    <div class="step-dots" lang="ja">${row(lv).map(x => `<span class="${hits[x.k] >= TARGET ? 'full' : ''}">${x.k}<i>${'●'.repeat(hits[x.k])}${'○'.repeat(TARGET - hits[x.k])}</i></span>`).join('')}</div>
    <section class="card quiz">${page ? kanaPageHTML(q, page) : `<div class="jp xl" lang="ja">${q.k}</div>`}</section>
    <div class="opts grid">
      ${opts.map((o, k) => {
        const cls = picked === null ? '' : o === q.r ? 'right' : k === picked ? 'wrong' : 'dim';
        return `<button class="btn opt ${cls}" data-a="choose" data-k="${k}">${optLabel(o, cls)}</button>`;
      }).join('')}
    </div>
    ${page ? '<div class="actions"><button class="btn primary" data-a="next"><b>Next</b></button></div>' : ''}`;
  const upHTML = () => {
    const done = state.kanaLv[script], more = lv + 1 < KANA_ROWS;
    const can = shuffle(kanaReadable(all(), lv + 1)).slice(0, 6);
    return `
      ${bar('Level passed')}
      <section class="result">
        <div class="bigglyph" lang="ja">合格</div>
        <h2>Gōkaku! Level ${lv + 1} passed.</h2>
        <p class="step-learned" lang="ja">${row(lv).map(x => x.k).join(' ')}</p>
        ${can.length ? `<section class="sk-box step-can">
          <b>You can now read:</b>
          ${can.map(w => `<div><span aria-hidden="true">${w.emoji}</span><b lang="ja">${esc(w.kana)}</b><small>${state.romaji ? `<i>${esc(w.romaji)}</i> · ` : ''}${esc(w.en)}</small></div>`).join('')}
        </section>` : ''}
        <p>${done >= KANA_ROWS ? `That is every ${script === 'hira' ? 'hiragana' : 'katakana'}. The kana drill mixes them all for speed.` : `${done} of ${KANA_ROWS} levels done.`}</p>
        ${more ? `<button class="btn primary" data-a="lv" data-i="${lv + 1}"><b>Level ${lv + 2}: <span lang="ja">${row(lv + 1).map(x => x.k).join(' ')}</span></b></button>` : ''}
        <button class="btn" data-a="map"><b>All levels</b></button>
      </section>`;
  };

  return {
    render: () => ({ map: mapHTML, intro: introHTML, quiz: quizHTML, up: upHTML }[phase]()),
    on: {
      map() { go('map'); },
      script(el) { script = state.kanaStepSet = el.dataset.k; save(); draw(); },
      lv(el) { open(+el.dataset.i); },
      skip() { state.kanaLv[script] = KANA_ROWS; save(); draw(); },
      begin() { next(); go('quiz'); },
      choose(el) {
        if (picked !== null) return;
        picked = +el.dataset.k;
        const ok = opts[picked] === q.r;
        if (q.row === lv) hits[q.k] = ok ? Math.min(TARGET, hits[q.k] + 1) : Math.max(0, hits[q.k] - 1);
        page = kanaWord(q.k);
        draw();
        if (!page) timer = setTimeout(advance, ok ? 600 : 1500);
      },
      next() { advance(); },
      speak(el) { speak(el.dataset.t); },
    },
    leave() { clearTimeout(timer); },
  };
}

function kanaView() {
  const sets = { hira: KANA_HIRA, kata: KANA_KATA };
  sets.both = sets.hira.concat(sets.kata);
  let set = state.kanaSet || 'kata';
  let q, opts, picked, streak = 0, best = 0, timer = null;
  const weak = new Map(); // kana → extra weight after a miss, this session
  let page = null;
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
    page = null;
  };
  next();
  return {
    render: () => `
      ${topbar('#/', 'Kana drill', `streak ${streak}`)}
      <div class="seg">
        ${[['hira', 'ひらがな'], ['kata', 'カタカナ'], ['both', 'Both']].map(([k, label]) =>
          `<button data-a="set" data-k="${k}" class="${set === k ? 'on' : ''}" lang="ja">${label}</button>`).join('')}
      </div>
      <section class="card quiz">${page ? kanaPageHTML(q, page) : `<div class="jp xl" lang="ja">${q.k}</div>`}</section>
      <div class="opts grid">
        ${opts.map((o, k) => {
          const cls = picked === null ? '' : o === q.r ? 'right' : k === picked ? 'wrong' : 'dim';
          return `<button class="btn opt ${cls}" data-a="choose" data-k="${k}">${optLabel(o, cls)}</button>`;
        }).join('')}
      </div>
      ${page ? '<div class="actions"><button class="btn primary" data-a="next"><b>Next</b></button></div>' : ''}
      <label class="switch abc-switch"><input type="checkbox" data-c="book" ${state.kanaBook !== false ? 'checked' : ''}> Picture book: show a word with each answer</label>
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
        // With the picture book on, the page stays up until Next; without it the drill hurries on by itself.
        page = state.kanaBook !== false ? kanaWord(q.k) : null;
        draw();
        if (!page) timer = setTimeout(() => { next(); draw(); }, ok ? 450 : 1500);
      },
      next() { next(); draw(); },
      speak(el) { speak(el.dataset.t); },
    },
    change: {
      book(el) { state.kanaBook = el.checked; save(); },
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
    : name === 'kanasteps' ? kanaStepsView()
    : name === 'shokkenki' ? shokkenkiView()
    : name === 'izakaya' ? izakayaView()
    : homeView();
  applyTheme();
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
// Peek: holding the eye button hides the app until release; a quick tap keeps it hidden until the next tap.
let peekAt = 0;
const peeking = () => document.documentElement.classList.contains('peek');
const endPeek = () => document.documentElement.classList.remove('peek');
document.addEventListener('pointerdown', e => {
  if (peeking()) { endPeek(); return; }
  if (e.target.closest && e.target.closest('.peekbtn')) { peekAt = Date.now(); document.documentElement.classList.add('peek'); }
}, true);
for (const ev of ['pointerup', 'pointercancel']) {
  window.addEventListener(ev, () => { if (peeking() && Date.now() - peekAt > 350) endPeek(); });
}
document.addEventListener('contextmenu', e => { if (peeking() || (e.target.closest && e.target.closest('.peekbtn'))) e.preventDefault(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') endPeek(); });
window.addEventListener('hashchange', () => { endPeek(); route(); });
route();
