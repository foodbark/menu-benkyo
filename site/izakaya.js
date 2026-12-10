'use strict';
/* Izakaya (居酒屋) game: one player reads the paper strips on the wall and orders out loud, with a number and the
   right counter (生ビール二杯, 瓶ビール一本, 枝豆一つ); the other is the bartender and serves what they heard.
   Loaded before app.js and uses its helpers at call time.
   An order is a plain object, { wall: [item ids], lines: [{ id, n, c }] } with c a counter key, so that it can
   later be sent from one phone to another instead of being handed over. */

// Counters. つ works for anything; 杯 counts glasses and cups; 本 counts long thin things: bottles, sake flasks, skewers.
const IZ_COUNTERS = {
  tsu: { jp: 'つ', en: 'anything', write: ['一つ', '二つ', '三つ', '四つ', '五つ'], read: ['ひとつ', 'ふたつ', 'みっつ', 'よっつ', 'いつつ'] },
  hai: { jp: '杯', en: 'glasses', write: ['一杯', '二杯', '三杯', '四杯', '五杯'], read: ['いっぱい', 'にはい', 'さんばい', 'よんはい', 'ごはい'] },
  hon: { jp: '本', en: 'bottles, skewers', write: ['一本', '二本', '三本', '四本', '五本'], read: ['いっぽん', 'にほん', 'さんぼん', 'よんほん', 'ごほん'] },
};
const IZ_KANJI = ['一', '二', '三', '四', '五'];

// Each item: [id, japanese, reading, english, price, counter]. Reading '' when the name is already all kana.
const IZ_GROUPS = [
  { id: 'drink', jp: '飲み物', kana: 'のみもの', en: 'Drinks', items: [
    ['nama', '生ビール', 'なまビール', 'draft beer', 600, 'hai'],
    ['bin', '瓶ビール', 'びんビール', 'bottled beer', 700, 'hon'],
    ['highball', 'ハイボール', '', 'whisky highball', 480, 'hai'],
    ['lemon', 'レモンサワー', '', 'lemon sour', 450, 'hai'],
    ['umeshu', '梅酒', 'うめしゅ', 'plum liqueur', 500, 'hai'],
    ['atsukan', '熱燗', 'あつかん', 'hot sake (a flask)', 550, 'hon'],
    ['shochu', '焼酎', 'しょうちゅう', 'shochu', 500, 'hai'],
    ['oolong', 'ウーロン茶', 'ウーロンちゃ', 'oolong tea', 350, 'hai'],
  ] },
  { id: 'kushi', jp: '串焼き', kana: 'くしやき', en: 'Skewers', items: [
    ['momo', 'もも', '', 'chicken thigh skewer', 180, 'hon'],
    ['negima', 'ねぎま', '', 'chicken and leek skewer', 180, 'hon'],
    ['tsukune', 'つくね', '', 'chicken meatball skewer', 200, 'hon'],
    ['kawa', '皮', 'かわ', 'chicken skin skewer', 160, 'hon'],
    ['sunagimo', '砂肝', 'すなぎも', 'gizzard skewer', 180, 'hon'],
    ['hatsu', 'ハツ', '', 'chicken heart skewer', 180, 'hon'],
    ['butabara', '豚バラ', 'ぶたバラ', 'pork belly skewer', 220, 'hon'],
    ['shiitake', 'しいたけ', '', 'shiitake skewer', 200, 'hon'],
    ['kushikatsu', '串カツ', 'くしカツ', 'deep-fried skewer', 150, 'hon'],
  ] },
  { id: 'ippin', jp: '一品', kana: 'いっぴん', en: 'Small dishes', items: [
    ['edamame', '枝豆', 'えだまめ', 'edamame', 380, 'tsu'],
    ['hiyayakko', '冷奴', 'ひややっこ', 'chilled tofu', 350, 'tsu'],
    ['dashimaki', 'だし巻き玉子', 'だしまきたまご', 'rolled omelette', 580, 'tsu'],
    ['potesara', 'ポテトサラダ', '', 'potato salad', 450, 'tsu'],
    ['motsuni', 'もつ煮', 'もつに', 'stewed offal', 520, 'tsu'],
    ['tsukemono', '漬物', 'つけもの', 'pickles', 380, 'tsu'],
    ['kyuri', 'たたききゅうり', '', 'smashed cucumber', 380, 'tsu'],
    ['chawanmushi', '茶碗蒸し', 'ちゃわんむし', 'steamed egg custard', 450, 'tsu'],
  ] },
  { id: 'age', jp: '揚げ物', kana: 'あげもの', en: 'Fried', items: [
    ['karaage', '唐揚げ', 'からあげ', 'fried chicken', 580, 'tsu'],
    ['agedashi', '揚げ出し豆腐', 'あげだしどうふ', 'fried tofu in broth', 480, 'tsu'],
    ['korokke', 'コロッケ', '', 'croquette', 250, 'tsu'],
    ['potato', 'フライドポテト', '', 'french fries', 450, 'tsu'],
    ['tebasaki', '手羽先', 'てばさき', 'chicken wings', 480, 'tsu'],
  ] },
  { id: 'sashimi', jp: '刺身', kana: 'さしみ', en: 'Sashimi', items: [
    ['maguro', 'まぐろ刺身', 'まぐろさしみ', 'tuna sashimi', 780, 'tsu'],
    ['salmon', 'サーモン刺身', 'サーモンさしみ', 'salmon sashimi', 720, 'tsu'],
    ['mori', '刺身盛り合わせ', 'さしみもりあわせ', 'sashimi platter', 1480, 'tsu'],
    ['shimesaba', 'しめ鯖', 'しめさば', 'cured mackerel', 680, 'tsu'],
    ['takowasa', 'たこわさ', '', 'octopus with wasabi', 450, 'tsu'],
  ] },
  { id: 'shime', jp: '〆', kana: 'しめ', en: 'To finish', items: [
    ['yakionigiri', '焼きおにぎり', 'やきおにぎり', 'grilled rice ball', 300, 'tsu'],
    ['ochazuke', 'お茶漬け', 'おちゃづけ', 'rice with tea poured over', 500, 'tsu'],
    ['yakisoba', '焼きそば', 'やきそば', 'fried noodles', 700, 'tsu'],
    ['misoshiru', '味噌汁', 'みそしる', 'miso soup', 200, 'tsu'],
  ] },
  // Never on the wall and never on the bill: you just ask.
  { id: 'ask', jp: 'お願い', kana: 'おねがい', en: 'Just ask', items: [
    ['mizu', 'お水', 'おみず', 'water', 0, 'hai'],
    ['oshibori', 'おしぼり', '', 'wet towel', 0, 'tsu'],
  ] },
].map(g => ({ ...g, items: g.items.map(([id, jp, kana, en, price, c]) => ({ id, jp, kana: kana || jp, en, price, c, group: g.id })) }));
const IZ_ITEMS = {};
IZ_GROUPS.forEach(g => g.items.forEach(it => { IZ_ITEMS[it.id] = it; }));
const IZ_ASK = IZ_GROUPS.find(g => g.id === 'ask').items.map(it => it.id);

function izakayaView() {
  if (!state.iz) state.iz = { level: 'easy', proper: true };
  const opt = state.iz;
  const easy = () => opt.level === 'easy';
  const rnd = n => Math.floor(Math.random() * n);
  const one = a => a[rnd(a.length)];
  const yen = n => n.toLocaleString('en') + '円';

  let phase = 'lobby', mode = 'duo';
  let wall = [];        // item ids hanging on the wall this round
  let want = null;      // customer practice: [{ id, n }] the app asks for
  let lines = [];       // the order being built: [{ id, n, c }]
  let order = null;     // the finished order
  let sel = null, n = 1, c = 'tsu';
  let served = {}, shown = false;

  // ---------- language ----------
  const counterOk = l => l.c === IZ_ITEMS[l.id].c || (l.c === 'tsu' && !opt.proper);
  const lineJp = l => IZ_ITEMS[l.id].jp + IZ_COUNTERS[l.c].write[l.n - 1];
  const lineKana = l => IZ_ITEMS[l.id].kana + ' ' + IZ_COUNTERS[l.c].read[l.n - 1];
  const sentence = ls => ({
    jp: 'すみません！' + ls.map(lineJp).join('と、') + '、お願いします。',
    kana: 'すみません。' + ls.map(lineKana).join(' と、') + '、おねがいします',
  });
  // What the bartender says back, always with the proper counter. 生ビール is just 生 behind the bar.
  const readBack = ls => ({
    jp: 'はい、' + ls.map(l => (l.id === 'nama' ? '生' : IZ_ITEMS[l.id].jp) + IZ_COUNTERS[IZ_ITEMS[l.id].c].write[l.n - 1]).join('、') + 'ですね。',
    kana: 'はい、' + ls.map(l => (l.id === 'nama' ? 'なま' : IZ_ITEMS[l.id].kana) + ' ' + IZ_COUNTERS[IZ_ITEMS[l.id].c].read[l.n - 1]).join('、') + ' ですね',
  });
  const rom = kana => romaji(kana).replace(/、/g, ', ').replace(/。/g, '. ');

  // ---------- a round ----------
  // The two beers always hang there; the rest of the wall changes every round.
  const newWall = () => {
    const pool = g => IZ_GROUPS.find(x => x.id === g).items.map(it => it.id);
    const drinks = shuffle(pool('drink').filter(id => id !== 'nama' && id !== 'bin')).slice(0, 3);
    const food = shuffle(['kushi', 'ippin', 'age', 'sashimi', 'shime'].flatMap(pool));
    const picked = [...shuffle(pool('kushi')).slice(0, 3), ...food].filter((id, i, a) => a.indexOf(id) === i).slice(0, 11);
    wall = ['nama', 'bin', ...drinks, ...picked];
  };
  const randomWant = () => {
    const food = wall.filter(id => IZ_ITEMS[id].group !== 'drink');
    const w = [];
    const beer = one(['nama', 'bin', 'both', 'both', 'other']);
    if (beer === 'nama' || beer === 'both') w.push({ id: 'nama', n: 1 + rnd(4) });
    if (beer === 'bin' || beer === 'both') w.push({ id: 'bin', n: 1 + rnd(3) });
    if (beer === 'other') w.push({ id: one(wall.filter(id => IZ_ITEMS[id].group === 'drink' && id !== 'nama' && id !== 'bin')), n: 1 + rnd(3) });
    shuffle(food).slice(0, 1 + rnd(3)).forEach(id => w.push({ id, n: IZ_ITEMS[id].c === 'hon' ? 1 + rnd(5) : 1 + rnd(2) }));
    if (Math.random() < 0.4) w.push({ id: 'mizu', n: 1 + rnd(3) });
    return w;
  };
  // The customer the app plays uses the proper counter, except that 生 often gets a plain つ, as in real life.
  const robotOrder = () => randomWant().map(l => ({ ...l, c: !opt.proper && l.id === 'nama' && Math.random() < 0.4 ? 'tsu' : IZ_ITEMS[l.id].c }));

  const go = p => { phase = p; draw(); window.scrollTo(0, 0); };
  const startServe = () => { served = {}; shown = false; go('serve'); };
  const begin = () => {
    newWall();
    lines = []; sel = null; order = null; want = null;
    if (mode === 'bar') { order = { wall: wall.slice(), lines: robotOrder() }; startServe(); return; }
    if (mode === 'cust') want = randomWant();
    go('order');
  };

  // ---------- pieces ----------
  const bar = title => topbar('#/izakaya', title).replace('class="back"', 'class="back" data-a="lobby"');
  const sizeOf = s => (s.length >= 7 ? ' long' : s.length >= 6 ? ' mid' : '');
  const stripHTML = id => {
    const it = IZ_ITEMS[id], l = lines.find(x => x.id === id);
    return `<button class="iz-strip${sel === id ? ' sel' : ''}${sizeOf(it.jp)}" data-a="pick" data-id="${id}" aria-label="${esc(it.jp)}, ${it.price} yen">
      <span class="nm" lang="ja">${it.jp}</span><span class="yen">${it.price}</span>${l ? `<i class="n">${l.n}</i>` : ''}
    </button>`;
  };
  const wallHTML = () => {
    let last = null;
    return `<section class="iz-wall">
      ${wall.map(id => {
        const g = IZ_GROUPS.find(x => x.id === IZ_ITEMS[id].group);
        const head = g.id !== last ? `<div class="iz-board" lang="ja" title="${g.en}">${g.jp}</div>` : '';
        last = g.id;
        return head + stripHTML(id);
      }).join('')}
    </section>`;
  };
  const sayHTML = s => `
    <div class="sk-say" lang="ja">${s.jp}</div>
    ${easy() ? `<div class="romaji">${esc(rom(s.kana))}</div>` : ''}
    ${canSpeak ? `<button class="link" data-a="speak" data-t="${s.kana}">🔊 Hear it</button>` : ''}`;

  // ---------- screens ----------
  const lobbyHTML = () => `
    ${topbar('#/', 'At the izakaya')}
    <section class="deckhead">
      <div class="bigglyph" lang="ja">居酒屋</div>
      <p>Izakaya: read the strips on the wall, then order out loud with a number and the right counter.</p>
    </section>
    <nav class="modes">
      <button class="btn primary" data-a="start" data-m="duo"><b>Two players, one phone</b><small>One orders out loud, the other is the bartender</small></button>
      <button class="btn" data-a="start" data-m="cust"><b>Customer practice</b><small>Find it on the wall and count it properly</small></button>
      <button class="btn" data-a="start" data-m="bar"><b>Bartender practice</b><small>Listen to the order and serve it</small></button>
    </nav>
    <section class="sk-box sk-opts">
      <div class="seg">
        <button data-a="level" data-k="easy" class="${easy() ? 'on' : ''}">Easy: readings shown</button>
        <button data-a="level" data-k="real" class="${easy() ? '' : 'on'}">Real: as written</button>
      </div>
      <label class="switch"><input type="checkbox" data-c="proper" ${opt.proper ? 'checked' : ''}>
        <span>Insist on <span lang="ja">杯</span> and <span lang="ja">本</span> (plain <span lang="ja">つ</span> is fine in real life)</span></label>
    </section>
    <section class="sk-box">
      <b>Counting things</b>
      <table class="iz-table" lang="ja">
        <tr><th></th>${[1, 2, 3, 4, 5].map(i => `<th>${i}</th>`).join('')}</tr>
        ${Object.values(IZ_COUNTERS).map(k => `<tr><th><b>${k.jp}</b><small lang="en">${k.en}</small></th>${k.read.map(r => `<td>${r}<small lang="en">${romaji(r)}</small></td>`).join('')}</tr>`).join('')}
      </table>
    </section>`;

  const pickerHTML = () => {
    const it = IZ_ITEMS[sel], l = { id: sel, n, c };
    return `
      <div class="iz-pick">
        <div class="iz-name"><b lang="ja">${it.jp}</b>${easy() ? `<small>${it.kana !== it.jp ? `<span lang="ja">${it.kana}</span> · ` : ''}${esc(it.en)}</small>` : ''}
          <button class="iz-x" data-a="unpick" aria-label="Close">×</button></div>
        <div class="seg sk-seg">${IZ_KANJI.map((k, i) => `<button data-a="n" data-n="${i + 1}" class="${n === i + 1 ? 'on' : ''}"><span lang="ja">${k}</span>${easy() ? `<small>${i + 1}</small>` : ''}</button>`).join('')}</div>
        <div class="seg sk-seg">${Object.entries(IZ_COUNTERS).map(([k, v]) => `<button data-a="c" data-k="${k}" class="${c === k ? 'on' : ''}"><span lang="ja">${v.jp}</span>${easy() ? `<small>${v.en}</small>` : ''}</button>`).join('')}</div>
        <div class="iz-preview"><span lang="ja">${lineJp(l)}</span>${easy() ? `<small>${esc(rom(lineKana(l)))}</small>` : ''}
          ${canSpeak ? `<button class="link" data-a="speak" data-t="${lineKana(l)}" aria-label="Hear it">🔊</button>` : ''}</div>
        <button class="sk-key go" data-a="add">${lines.some(x => x.id === sel) ? 'Change it' : 'Add to the order'}</button>
      </div>`;
  };
  const orderHTML = () => `
    ${bar(mode === 'duo' ? 'Customer' : 'Customer practice')}
    <section class="sk-box">
      ${want ? `<b>The table wants:</b>
        <ul class="sk-want">${want.map(l => `<li>${l.n} × ${esc(IZ_ITEMS[l.id].en)}</li>`).join('')}</ul>`
      : '<b>Order whatever you fancy.</b><small>Tap a strip, choose how many and which counter, then say the whole order out loud.</small>'}
    </section>
    ${wallHTML()}
    <section class="sk-box iz-ask">
      <small>Not on the wall, you just ask:</small>
      <div class="sk-chips">${IZ_ASK.map(id => `<button data-a="pick" data-id="${id}" lang="ja">${IZ_ITEMS[id].jp}${easy() ? ` <small lang="en">${IZ_ITEMS[id].en}</small>` : ''}</button>`).join('')}</div>
    </section>
    <section class="sk-panel iz-panel">
      ${sel ? pickerHTML() : ''}
      <div class="sk-tray">
        ${lines.length
          ? lines.map((l, i) => `<button class="sk-ticket mini" data-a="drop" data-i="${i}" lang="ja">${lineJp(l)} ×</button>`).join('')
          : '<span>Tap a strip on the wall to order it. Tap an order line to take it off.</span>'}
      </div>
      ${sel ? '' : '<div class="sk-display"><button class="sk-key go" data-a="done">Order: すみません！ ›</button></div>'}
    </section>`;

  const handoffHTML = () => `
    ${bar('Order out loud')}
    <section class="sk-box sk-center">
      <div class="bigglyph" lang="ja">注文</div>
      <h2>Call the bartender and say it</h2>
      ${sayHTML(sentence(order.lines))}
    </section>
    <div class="actions"><button class="btn primary" data-a="serve-start"><b>I am the bartender: I heard it</b></button></div>`;

  const serveHTML = () => {
    const s = sentence(order.lines);
    const groups = IZ_GROUPS.map(g => ({ ...g, items: g.items.filter(it => order.wall.includes(it.id) || g.id === 'ask') })).filter(g => g.items.length);
    return `
      ${bar(mode === 'duo' ? 'Bartender' : 'Bartender practice')}
      <section class="sk-box">
        <b><span lang="ja">いらっしゃいませ！</span> What did they order?</b>
        ${mode === 'duo' ? '<small>Listen to the customer, then put it on the tray. Ask them to say it again: もう一度お願いします。</small>' : ''}
        ${canSpeak ? `<button class="btn" data-a="speak" data-t="${s.kana}"><b>🔊 ${mode === 'duo' ? 'Hear the phone say it' : 'Hear the customer'}</b></button>` : ''}
        ${shown || !canSpeak ? `<div class="sk-say" lang="ja">${s.jp}</div>${easy() ? `<div class="romaji">${esc(rom(s.kana))}</div>` : ''}`
          : '<button class="link" data-a="show">Show it written down</button>'}
      </section>
      <section class="sk-box">
        <b>On the tray</b>
        ${groups.map(g => `
          <h3>${g.en}</h3>
          <div class="iz-steps">
            ${g.items.map(it => `<div class="iz-step${served[it.id] ? ' on' : ''}">
              <span>${esc(it.en)}</span>
              <button data-a="less" data-id="${it.id}" aria-label="One fewer ${esc(it.en)}" ${served[it.id] ? '' : 'disabled'}>−</button>
              <b>${served[it.id] || 0}</b>
              <button data-a="more" data-id="${it.id}" aria-label="One more ${esc(it.en)}">+</button>
            </div>`).join('')}
          </div>`).join('')}
      </section>
      <div class="actions"><button class="btn primary" data-a="serve"><b>はい、どうぞ！ Serve ›</b></button></div>`;
  };

  const resultHTML = () => {
    // Customer practice checks the order against what the table wanted; the other modes check the tray against the order.
    const shop = mode === 'cust';
    const a = shop ? want : order.lines;
    const got = shop ? Object.fromEntries(order.lines.map(l => [l.id, l.n])) : served;
    const [wl, gl] = shop ? ['wanted', 'ordered'] : ['ordered', 'served'];
    const wantN = Object.fromEntries(a.map(l => [l.id, l.n]));
    let wrong = 0;
    const rows = [...new Set([...Object.keys(wantN), ...Object.keys(got).filter(id => got[id])])].map(id => {
      const it = IZ_ITEMS[id], w = wantN[id] || 0, g = got[id] || 0, ok = w === g;
      if (!ok) wrong++;
      const k = IZ_COUNTERS[it.c];
      const best = w ? `${it.jp}${k.write[w - 1]}` : it.jp, bestKana = w ? `${it.kana} ${k.read[w - 1]}` : it.kana;
      return `<li class="${ok ? 'ok' : 'no'}"><b class="mark">${ok ? '✓' : '✗'}</b>
        <span class="rj"><span lang="ja">${best}</span><small>${esc(rom(bestKana))}</small></span>
        <span class="re">${esc(it.en)}<small>${ok ? '×' + w : `${wl} ${w}, ${gl} ${g}`}</small></span></li>`;
    });
    // Counter slips by a human customer.
    const slips = mode === 'bar' ? [] : order.lines.filter(l => !counterOk(l)).map(l => {
      const it = IZ_ITEMS[l.id], k = IZ_COUNTERS[it.c];
      wrong++;
      const why = l.c === 'tsu' ? `plain つ is understood, but ${k.jp} is the counter for ${k.en}`
        : `${IZ_COUNTERS[l.c].jp} counts ${IZ_COUNTERS[l.c].en}`;
      return `<p class="verdict no">✗ <span lang="ja">${lineJp(l)}</span>: ${why}. Say <span lang="ja">${it.jp}${k.write[l.n - 1]}</span> (${esc(rom(k.read[l.n - 1]))}).</p>`;
    });
    const total = order.lines.reduce((t, l) => t + IZ_ITEMS[l.id].price * l.n, 0);
    const back = readBack(order.lines);
    return `
      ${bar('How did it go?')}
      <section class="result">
        <div class="bigglyph" lang="ja">${wrong ? '惜しい' : '完璧'}</div>
        <h2>${wrong ? `Oshii! Close: ${wrong} thing${wrong > 1 ? 's' : ''} off.` : 'Kanpeki! Exactly right.'}</h2>
        <ul class="sk-rows">${rows.join('')}</ul>
        ${slips.join('')}
        <section class="sk-box">
          <small>The bartender repeats it back:</small>
          ${sayHTML(back)}
          <small>When you are done: <span lang="ja">お会計お願いします</span> (okaikei onegai shimasu). This round comes to <span lang="ja">${yen(total)}</span>.</small>
        </section>
        <button class="btn primary" data-a="again"><b>${mode === 'duo' ? 'Swap roles: next round' : mode === 'cust' ? 'Another round' : 'Next customer'}</b></button>
        <button class="btn" data-a="lobby"><b>Change mode</b></button>
      </section>`;
  };

  return {
    render: () => ({ lobby: lobbyHTML, order: orderHTML, handoff: handoffHTML, serve: serveHTML, result: resultHTML }[phase]()),
    on: {
      lobby() { go('lobby'); },
      start(el) { mode = el.dataset.m; begin(); },
      again() { begin(); },
      level(el) { opt.level = el.dataset.k; save(); draw(); },
      pick(el) {
        sel = el.dataset.id;
        const l = lines.find(x => x.id === sel);
        n = l ? l.n : 1; c = l ? l.c : 'tsu';
        draw();
      },
      unpick() { sel = null; draw(); },
      n(el) { n = +el.dataset.n; draw(); },
      c(el) { c = el.dataset.k; draw(); },
      add() {
        const l = { id: sel, n, c }, i = lines.findIndex(x => x.id === sel);
        if (i >= 0) lines[i] = l; else lines.push(l);
        sel = null;
        draw();
      },
      drop(el) { lines.splice(+el.dataset.i, 1); draw(); },
      done() {
        if (!lines.length) { toast('Nothing ordered yet. Tap a strip on the wall.'); return; }
        order = { wall: wall.slice(), lines: lines.map(l => ({ ...l })) };
        go(mode === 'duo' ? 'handoff' : 'result');
      },
      'serve-start'() { startServe(); },
      show() { shown = true; draw(); },
      more(el) { served[el.dataset.id] = Math.min(9, (served[el.dataset.id] || 0) + 1); draw(); },
      less(el) { served[el.dataset.id] = Math.max(0, (served[el.dataset.id] || 0) - 1); draw(); },
      serve() {
        if (!Object.values(served).some(Boolean)) { toast('The tray is empty.'); return; }
        go('result');
      },
      speak(el) { speak(el.dataset.t); },
    },
    change: {
      proper(el) { opt.proper = el.checked; save(); },
    },
  };
}
