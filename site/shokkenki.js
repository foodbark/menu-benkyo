'use strict';
/* Ticket-machine (食券機, shokkenki) game: one player buys ramen tickets from the machine with coins, the other
   reads the tickets and builds the order. Loaded before app.js and uses its helpers at call time.
   An order is a plain object, { tickets: [item ids], prefs: { men, aji, abura } | null }, so that it can later be
   sent from one phone to another instead of being handed over. */

const SK_GROUPS = [
  { jp: 'ラーメン', en: 'Ramen', items: [
    ['shoyu', '醤油ラーメン', 'しょうゆラーメン', 'soy sauce ramen', 850],
    ['miso', '味噌ラーメン', 'みそラーメン', 'miso ramen', 900],
    ['shio', '塩ラーメン', 'しおラーメン', 'salt ramen', 850],
    ['tonkotsu', '豚骨ラーメン', 'とんこつラーメン', 'pork-bone ramen', 900],
    ['tsukemen', 'つけ麺', 'つけめん', 'dipping noodles', 950],
    ['tantan', '担々麺', 'たんたんめん', 'spicy sesame noodles', 980],
    ['chashumen', 'チャーシュー麺', 'チャーシューめん', 'ramen with extra pork', 1150],
  ] },
  { jp: 'トッピング', en: 'Toppings and extras', items: [
    ['omori', '大盛', 'おおもり', 'large portion', 150],
    ['kaedama', '替玉', 'かえだま', 'noodle refill', 150],
    ['ajitama', '味玉', 'あじたま', 'seasoned egg', 150],
    ['chashu', 'チャーシュー', '', 'roast pork slices', 300],
    ['negi', 'ねぎ', '', 'green onion', 100],
    ['nori', 'のり', '', 'seaweed', 100],
    ['menma', 'メンマ', '', 'bamboo shoots', 150],
    ['moyashi', 'もやし', '', 'bean sprouts', 100],
    ['corn', 'コーン', '', 'corn', 100],
    ['butter', 'バター', '', 'butter', 100],
  ] },
  { jp: 'サイドメニュー', en: 'Sides', items: [
    ['gyoza', '餃子', 'ぎょうざ', 'gyoza dumplings', 400],
    ['rice', 'ライス', '', 'rice', 150],
    ['chahan', '半チャーハン', 'はんチャーハン', 'half fried rice', 400],
  ] },
  { jp: 'ドリンク', en: 'Drinks', items: [
    ['nama', '生ビール', 'なまビール', 'draft beer', 600],
    ['bin', '瓶ビール', 'びんビール', 'bottled beer', 650],
    ['oolong', 'ウーロン茶', 'ウーロンちゃ', 'oolong tea', 250],
    ['cola', 'コーラ', '', 'cola', 250],
  ] },
].map(g => ({ ...g, items: g.items.map(([id, jp, kana, en, price]) => ({ id, jp, kana: kana || jp, en, price })) }));
const SK_ITEMS = {};
SK_GROUPS.forEach(g => g.items.forEach(it => { SK_ITEMS[it.id] = it; }));

// Coins show their kanji face, as the real ones do (the 5-yen coin has no numeral on either side).
// This machine, like many, refuses 1- and 5-yen coins and large notes.
const SK_MONEY = [
  { v: 1, jp: '一円', ok: false }, { v: 5, jp: '五円', ok: false, hole: true }, { v: 10, jp: '十円', ok: true },
  { v: 50, jp: '五十円', ok: true, hole: true }, { v: 100, jp: '百円', ok: true }, { v: 500, jp: '五百円', ok: true },
  { v: 1000, jp: '千円', ok: true, note: true }, { v: 10000, jp: '一万円', ok: false, note: true },
];
// What the chef asks at shops that cook to taste. Index 1 is always "regular".
const SK_PREFS = [
  { k: 'men', q: '麺の硬さ', pre: '麺', preKana: 'めん', en: 'Noodles',
    opts: [['かため', 'かため', 'firm'], ['ふつう', 'ふつう', 'regular'], ['やわらかめ', 'やわらかめ', 'soft']] },
  { k: 'aji', q: '味の濃さ', pre: '味', preKana: 'あじ', en: 'Flavour',
    opts: [['濃いめ', 'こいめ', 'strong'], ['ふつう', 'ふつう', 'regular'], ['薄め', 'うすめ', 'light']] },
  { k: 'abura', q: '油の量', pre: '油', preKana: 'あぶら', en: 'Oil',
    opts: [['多め', 'おおめ', 'extra'], ['ふつう', 'ふつう', 'regular'], ['少なめ', 'すくなめ', 'less']] },
];

function shokkenkiView() {
  if (!state.shok) state.shok = { level: 'easy', prefs: true };
  const opt = state.shok;
  const easy = () => opt.level === 'easy';
  const rnd = n => Math.floor(Math.random() * n);
  const one = a => a[rnd(a.length)];
  const yen = n => n.toLocaleString('en') + '円';
  const tally = ids => ids.reduce((m, id) => { m[id] = (m[id] || 0) + 1; return m; }, {});
  const sum = ids => ids.reduce((n, id) => n + SK_ITEMS[id].price, 0);

  // The wallet lasts for the whole visit, so change piles up the way it does on a real trip.
  const wallet = { 1: 1 + rnd(4), 5: rnd(3), 10: 2 + rnd(4), 50: rnd(3), 100: 2 + rnd(4), 500: rnd(2), 1000: 0, 10000: 1 };
  const usable = () => SK_MONEY.filter(m => m.ok).reduce((n, m) => n + m.v * wallet[m.v], 0);
  const coinCount = () => SK_MONEY.filter(m => !m.note).reduce((n, m) => n + wallet[m.v], 0);

  let phase = 'lobby', mode = 'duo';
  let want = null;      // customer practice: the order the app asks for
  let order = null;     // what the customer actually bought and asked for
  let tickets = [], credit = 0, lastChange = null, note = '', prefs = null, forgot = 0, coinsBefore = 0, coinsAfter = 0;
  let built = [], heard = null, serial = 100 + rnd(800);

  const randomOrder = () => {
    const [ramen, tops, sides, drinks] = SK_GROUPS.map(g => g.items.map(it => it.id));
    const t = [one(ramen)];
    if (Math.random() < 0.3) t.push('omori');
    shuffle(tops.filter(id => id !== 'omori' && id !== 'kaedama')).slice(0, one([0, 1, 1, 2])).forEach(id => t.push(id));
    if (Math.random() < 0.35) t.push(one(sides));
    if (Math.random() < 0.4) t.push(one(drinks));
    const p = {};
    SK_PREFS.forEach(q => { p[q.k] = Math.random() < 0.5 ? 1 : one([0, 2]); });
    return { tickets: t, prefs: opt.prefs ? p : null };
  };
  const phrase = p => {
    const parts = SK_PREFS.filter(q => p[q.k] !== 1);
    if (!parts.length) return { jp: '全部ふつうでお願いします。', kana: 'ぜんぶ ふつうで おねがいします' };
    return {
      jp: parts.map(q => q.pre + q.opts[p[q.k]][0]).join('、') + 'でお願いします。',
      kana: parts.map(q => q.preKana + ' ' + q.opts[p[q.k]][1]).join('、') + ' で おねがいします',
    };
  };
  const prefsEnglish = p => SK_PREFS.map(q => `${q.en.toLowerCase()} ${q.opts[p[q.k]][2]}`).join(' · ');

  const go = p => { phase = p; draw(); window.scrollTo(0, 0); };
  const startOrder = () => {
    while (usable() < 3000) wallet[1000]++;
    tickets = []; credit = 0; lastChange = null; note = ''; forgot = 0; prefs = { men: 1, aji: 1, abura: 1 };
    coinsBefore = coinCount();
    want = mode === 'cust' ? randomOrder() : null;
    go('order');
  };
  const startCook = () => { built = []; heard = { men: 1, aji: 1, abura: 1 }; serial += 1 + rnd(5); go('cook'); };
  const giveChange = () => {
    const out = [];
    for (const v of [1000, 500, 100, 50, 10]) {
      const n = Math.floor(credit / v);
      if (n) { wallet[v] += n; credit -= n * v; out.push([v, n]); }
    }
    return out;
  };

  // ---------- pieces ----------
  const bar = title => topbar('#/shokkenki', title).replace('class="back"', 'class="back" data-a="lobby"');
  const coinFace = m => m.hole
    ? `<i>${m.jp.slice(0, -1)}</i><u></u><i>円</i>`
    : m.jp;
  const moneyHTML = m => m.note ? `
    <button class="sk-bill y${m.v}" data-a="pay" data-v="${m.v}" ${wallet[m.v] ? '' : 'disabled'} aria-label="${m.v} yen note, ${wallet[m.v]} left">
      <span lang="ja">${m.jp}</span><small>×${wallet[m.v]}</small>${easy() ? `<small class="num">¥${m.v.toLocaleString('en')}</small>` : ''}
    </button>` : `
    <button class="sk-slot" data-a="pay" data-v="${m.v}" ${wallet[m.v] ? '' : 'disabled'} aria-label="${m.v} yen, ${wallet[m.v]} left">
      <span class="sk-coin${m.hole ? ' holed' : ''} y${m.v}" lang="ja">${coinFace(m)}</span>
      <small>${easy() ? `¥${m.v}<br>` : ''}×${wallet[m.v]}</small>
    </button>`;
  const ticketHTML = id => {
    const it = SK_ITEMS[id];
    return `<div class="sk-ticket">
      <small lang="ja">勉強軒 No.${serial}</small>
      <b lang="ja">${it.jp}</b>
      ${easy() && it.kana !== it.jp ? `<small lang="ja">${it.kana}</small>` : ''}
      <span lang="ja">${yen(it.price)}</span>
    </div>`;
  };
  const prefSeg = (q, cur, action, japanese) => `
    <div class="seg sk-seg">
      ${q.opts.map(([jp, , en], i) => `<button data-a="${action}" data-k="${q.k}" data-i="${i}" class="${cur === i ? 'on' : ''}">
        ${japanese ? `<span lang="ja">${jp}</span>${easy() ? `<small>${en}</small>` : ''}` : en}</button>`).join('')}
    </div>`;

  // ---------- screens ----------
  const lobbyHTML = () => `
    ${topbar('#/', 'Ticket machine')}
    <section class="deckhead">
      <div class="bigglyph" lang="ja">食券機</div>
      <p>Shokkenki: buy your ramen tickets from the machine, then hand them to the chef.</p>
    </section>
    <nav class="modes">
      <button class="btn primary" data-a="start" data-m="duo"><b>Two players, one phone</b><small>One orders, pass the phone, the other cooks</small></button>
      <button class="btn" data-a="start" data-m="cust"><b>Customer practice</b><small>Buy the right tickets and handle the coins</small></button>
      <button class="btn" data-a="start" data-m="chef"><b>Chef practice</b><small>Read the tickets and build the order</small></button>
    </nav>
    <section class="sk-box sk-opts">
      <div class="seg">
        <button data-a="level" data-k="easy" class="${easy() ? 'on' : ''}">Easy: readings shown</button>
        <button data-a="level" data-k="real" class="${easy() ? '' : 'on'}">Real: as printed</button>
      </div>
      <label class="switch"><input type="checkbox" data-c="prefs" ${opt.prefs ? 'checked' : ''}>
        <span>Chef asks how you like it (<span lang="ja">お好み</span>)</span></label>
    </section>`;

  const orderHTML = () => `
    ${bar(mode === 'duo' ? 'Customer' : 'Customer practice')}
    <section class="sk-box">
      ${want ? `<b>You feel like:</b>
        <ul class="sk-want">${Object.entries(tally(want.tickets)).map(([id, n]) => `<li>${esc(SK_ITEMS[id].en)}${n > 1 ? ` ×${n}` : ''}</li>`).join('')}</ul>
        ${want.prefs ? `<small>How you like it: ${prefsEnglish(want.prefs)}</small>` : ''}`
      : '<b>Order whatever you fancy.</b><small>Money in first, then press the buttons. The chef only gets your tickets.</small>'}
    </section>
    <section class="sk-machine">
      <p class="sk-sign" lang="ja">千円札のみ ・ １円 ５円は使えません${easy() ? '<small lang="en">¥1,000 notes only · no ¥1 or ¥5 coins</small>' : ''}</p>
      ${SK_GROUPS.map(g => `
        <h3><span lang="ja">${g.jp}</span>${easy() ? `<small>${g.en}</small>` : ''}</h3>
        <div class="sk-grid">
          ${g.items.map(it => `<button class="sk-btn ${credit >= it.price ? 'lit' : ''}" data-a="buy" data-id="${it.id}">
            <i class="lamp"></i>
            <span lang="ja">${it.jp}</span>
            ${easy() && it.kana !== it.jp ? `<small lang="ja">${it.kana}</small>` : ''}
            <span class="yen" lang="ja">${yen(it.price)}</span>
          </button>`).join('')}
        </div>`).join('')}
    </section>
    <section class="sk-panel">
      <div class="sk-tray">
        ${tickets.length
          ? tickets.map((id, i) => `<button class="sk-ticket mini" data-a="unbuy" data-i="${i}" lang="ja">${SK_ITEMS[id].jp}</button>`).join('')
          : '<span>Tickets come out here. Tap one to give it back.</span>'}
      </div>
      ${note ? `<div class="sk-change" role="status">${esc(note)}</div>` : ''}
      ${lastChange ? `<div class="sk-change" lang="ja">おつり ${yen(lastChange.reduce((n, [v, k]) => n + v * k, 0))}：${
        lastChange.map(([v, k]) => `${SK_MONEY.find(m => m.v === v).jp}×${k}`).join(' ')}</div>` : ''}
      <div class="sk-display">
        <div class="sk-lcd"><small lang="ja">投入金額${easy() ? ' <span lang="en">money in</span>' : ''}</small>${yen(credit)}</div>
        <button class="sk-key" data-a="change"><span lang="ja">おつり</span>${easy() ? '<small>change</small>' : ''}</button>
        <button class="sk-key go" data-a="done">Done ›</button>
      </div>
      <div class="sk-wallet">
        <div class="sk-coins">${SK_MONEY.filter(m => !m.note).map(moneyHTML).join('')}</div>
        <div class="sk-bills">${SK_MONEY.filter(m => m.note).map(moneyHTML).join('')}</div>
      </div>
    </section>`;

  const prefsHTML = () => `
    ${bar('Customer')}
    <section class="sk-box">
      <div class="sk-q" lang="ja">お好みは？</div>
      <small>Okonomi wa? The chef asks how you would like it.</small>
      ${want && want.prefs ? `<small>You wanted: ${prefsEnglish(want.prefs)}</small>` : ''}
      ${SK_PREFS.map(q => `
        <h3><span lang="ja">${q.q}</span>${easy() ? ` <small>${q.en}</small>` : ''}</h3>
        ${prefSeg(q, prefs[q.k], 'pref', true)}`).join('')}
    </section>
    <div class="actions"><button class="btn primary" data-a="prefs-done"><b>That is my order</b></button></div>`;

  const handoffHTML = () => {
    const say = order.prefs && phrase(order.prefs);
    return `
      ${bar('Hand over')}
      <section class="sk-box sk-center">
        <div class="bigglyph" lang="ja">券</div>
        <h2>Pass the phone to the chef</h2>
        ${say ? `<p>When the chef asks <span lang="ja">お好みは？</span> say it out loud:</p>
          <div class="sk-say" lang="ja">${say.jp}</div>
          <div class="romaji">${esc(romaji(say.kana).replace(/、/g, ', '))}</div>
          ${canSpeak ? `<button class="link" data-a="speak" data-t="${say.kana}">🔊 Hear it</button>` : ''}` : ''}
      </section>
      <div class="actions"><button class="btn primary" data-a="cook"><b>I am the chef: show me the tickets</b></button></div>`;
  };

  const cookHTML = () => {
    const n = tally(built);
    return `
      ${bar(mode === 'duo' ? 'Chef' : 'Chef practice')}
      <section class="sk-box">
        <b>Tickets</b>
        <div class="sk-tickets">${order.tickets.map(ticketHTML).join('')}</div>
      </section>
      ${order.prefs ? `<section class="sk-box">
        <b><span lang="ja">お好みは？</span> How do they like it?</b>
        ${mode === 'duo' ? '<small>Ask the customer, then mark what you heard.</small>'
          : canSpeak ? `<button class="btn" data-a="speak" data-t="${phrase(order.prefs).kana}"><b>🔊 Hear the customer</b></button>`
          : `<div class="sk-say" lang="ja">${phrase(order.prefs).jp}</div>`}
        ${SK_PREFS.map(q => `<h3>${q.en}</h3>${prefSeg(q, heard[q.k], 'heard', false)}`).join('')}
      </section>` : ''}
      <section class="sk-box sk-build">
        <b>Build the order</b>
        ${SK_GROUPS.map(g => `
          <h3>${g.en}</h3>
          <div class="sk-choices">
            ${g.items.map(it => `<button class="btn ${n[it.id] ? 'on' : ''}" data-a="add" data-id="${it.id}">${esc(it.en)}${n[it.id] ? ` <b>×${n[it.id]}</b>` : ''}</button>`).join('')}
          </div>`).join('')}
      </section>
      <section class="sk-box">
        <b>On the tray</b>
        <div class="sk-chips">${built.length
          ? Object.entries(n).map(([id, k]) => `<button data-a="remove" data-id="${id}">${esc(SK_ITEMS[id].en)}${k > 1 ? ` ×${k}` : ''} <b>−</b></button>`).join('')
          : '<small>Nothing yet. Tap what the tickets ask for.</small>'}</div>
      </section>
      <div class="actions"><button class="btn primary" data-a="serve"><b>Serve ›</b></button></div>`;
  };

  const resultHTML = () => {
    // Customer practice checks the tickets against what was asked for; the other modes check the bowl against the tickets.
    const shop = mode === 'cust';
    const a = shop ? want : order;
    const got = shop ? order.tickets : built;
    const gotPrefs = shop ? order.prefs : heard;
    const [wl, gl] = shop ? ['wanted', 'bought'] : ['ordered', 'served'];
    const ta = tally(a.tickets), tg = tally(got);
    let wrong = 0;
    const rows = [...new Set([...a.tickets, ...got])].map(id => {
      const it = SK_ITEMS[id], w = ta[id] || 0, g = tg[id] || 0, ok = w === g;
      if (!ok) wrong++;
      return `<li class="${ok ? 'ok' : 'no'}"><b class="mark">${ok ? '✓' : '✗'}</b>
        <span class="rj"><span lang="ja">${it.jp}</span><small>${it.kana !== it.jp ? it.kana + ' · ' : ''}${esc(romaji(it.kana))}</small></span>
        <span class="re">${esc(it.en)}<small>${ok ? '×' + w : `${wl} ${w}, ${gl} ${g}`}</small></span></li>`;
    });
    if (a.prefs && gotPrefs) {
      SK_PREFS.forEach(q => {
        const w = q.opts[a.prefs[q.k]], g = q.opts[gotPrefs[q.k]], ok = w === g;
        if (!ok) wrong++;
        rows.push(`<li class="${ok ? 'ok' : 'no'}"><b class="mark">${ok ? '✓' : '✗'}</b>
          <span class="rj"><span lang="ja">${q.pre}${w[0]}</span><small>${q.preKana}${w[1]} · ${esc(romaji(q.preKana + w[1]))}</small></span>
          <span class="re">${q.en.toLowerCase()} ${w[2]}<small>${ok ? '' : `${gl} ${g[2]}`}</small></span></li>`);
      });
    }
    if (forgot) wrong++;
    const paid = mode !== 'chef';
    return `
      ${bar('How did it go?')}
      <section class="result">
        <div class="bigglyph" lang="ja">${wrong ? '惜しい' : '完璧'}</div>
        <h2>${wrong ? `Oshii! Close: ${wrong} thing${wrong > 1 ? 's' : ''} off.` : 'Kanpeki! Exactly right.'}</h2>
        <ul class="sk-rows">${rows.join('')}</ul>
        ${paid ? `<p class="sk-money">Tickets came to <span lang="ja">${yen(sum(order.tickets))}</span>.
          Coins in your wallet: ${coinsBefore} → ${coinsAfter}${coinsAfter < coinsBefore ? ' (lighter, nice)' : coinsAfter > coinsBefore ? ' (heavier: try paying with coins first)' : ''}.</p>` : ''}
        ${forgot ? `<p class="verdict no">✗ You left <span lang="ja">${yen(forgot)}</span> in the machine. Press <span lang="ja">おつり</span> before you walk away.</p>` : ''}
        <button class="btn primary" data-a="again"><b>${mode === 'duo' ? 'Swap roles: next order' : mode === 'cust' ? 'Another order' : 'Next customer'}</b></button>
        <button class="btn" data-a="lobby"><b>Change mode</b></button>
      </section>`;
  };

  const begin = () => {
    if (mode === 'chef') { order = randomOrder(); startCook(); } else startOrder();
  };
  const finishOrder = () => {
    order = { tickets: tickets.slice(), prefs: opt.prefs ? { ...prefs } : null };
    if (mode === 'duo') go('handoff'); else go('result');
  };

  return {
    render: () => ({ lobby: lobbyHTML, order: orderHTML, prefs: prefsHTML, handoff: handoffHTML, cook: cookHTML, result: resultHTML }[phase]()),
    on: {
      lobby() { go('lobby'); },
      start(el) { mode = el.dataset.m; begin(); },
      again() { begin(); },
      level(el) { opt.level = el.dataset.k; save(); draw(); },
      pay(el) {
        const m = SK_MONEY.find(x => x.v === +el.dataset.v);
        if (!wallet[m.v]) return;
        if (!m.ok) {
          note = m.note ? 'The machine pushes the note back out: it only takes ¥1,000 notes (千円札のみ).'
            : `The ${m.jp} coin drops straight through: this machine takes no ¥1 or ¥5 coins.`;
          draw();
          return;
        }
        wallet[m.v]--; credit += m.v; lastChange = null; note = '';
        draw();
      },
      buy(el) {
        const it = SK_ITEMS[el.dataset.id];
        if (credit < it.price) {
          note = credit ? `Its lamp is off: you are ${it.price - credit} yen short for ${it.jp}.` : 'お金を入れてください。Put money in first; the buttons light up when you have enough.';
          draw();
          return;
        }
        credit -= it.price; tickets.push(it.id); lastChange = null; note = '';
        draw();
      },
      unbuy(el) { const [id] = tickets.splice(+el.dataset.i, 1); credit += SK_ITEMS[id].price; note = ''; draw(); },
      change() {
        if (!credit) { note = 'There is no money in the machine.'; draw(); return; }
        lastChange = giveChange(); note = '';
        draw();
      },
      done() {
        if (!tickets.length) { note = 'Buy at least one ticket first.'; draw(); return; }
        forgot = credit;
        if (credit) giveChange(); // the chef runs after you with it, but it counts against you
        coinsAfter = coinCount();
        if (opt.prefs) go('prefs'); else finishOrder();
      },
      pref(el) { prefs[el.dataset.k] = +el.dataset.i; draw(); },
      'prefs-done'() { finishOrder(); },
      cook() { startCook(); },
      heard(el) { heard[el.dataset.k] = +el.dataset.i; draw(); },
      add(el) { built.push(el.dataset.id); draw(); },
      remove(el) { built.splice(built.lastIndexOf(el.dataset.id), 1); draw(); },
      serve() {
        if (!built.length) { toast('The tray is empty.'); return; }
        go('result');
      },
      speak(el) { speak(el.dataset.t); },
    },
    change: {
      prefs(el) { opt.prefs = el.checked; save(); },
    },
  };
}
