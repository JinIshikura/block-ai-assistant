/* 絵と文の伝言ゲーム（画面）
 *  文を書く → となりの人が絵に → 次の人が文に → … → 最後に発表会で「どう変わったか」を見る
 */
(function () {
  'use strict';
  const { $, el, esc, fmt, sfx, toast, confetti, armed } = Party;
  const K = { step: -1, prevStep: -1, prev: null, done: false, saveTimer: 0, auto: -1, draftText: '', books: {}, showKey: '', final: false, galBook: -1, stage: '' };
  let pad = null;

  Party.init({
    game: 'relay',
    title: '絵と文の伝言ゲーム',
    sub: 'DRAW & WRITE RELAY',
    icon: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="4" y="6" width="15" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 11h7M8 14h5" stroke="currentColor" stroke-width="1.8"/><rect x="21" y="22" width="15" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M24 31l3.5-4 3 3 2.5-2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M22 10c6 0 9 3 9 9" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2 3"/><path d="M28 17l3 3 3-3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    eyebrow: '伝える・読みとるゲーム',
    h1: '文が絵に、<br>絵が文に。',
    lead: '最初に、おもしろい文を書こう。\nとなりの人がそれを絵にして、次の人がその絵を文にする…。\n最後に、どう変わったかをみんなで見る発表会！',
    steps: [
      ['文を書く', '絵に描けそうな、おもしろい文を書く。'],
      ['絵にする', '前の人の文だけを見て、絵を描く。'],
      ['文にする', '前の人の絵だけを見て、何の絵か文で書く。'],
      ['発表会', 'みんなの作品がどう変わったかを見る。']
    ],
    createNote: '3人以上で遊べます。人数ぶん、文と絵を交互にくり返します。先生は見守り（発表会を進めます）。',
    settings: [{ id: 'drawSec', label: '絵を描く時間', options: [[60, '60秒'], [90, '90秒'], [120, '120秒']], value: 90 }],
    hostPlaysLabel: '自分も書く・描く（テストプレイ向け）',
    waitingSub: (r) => '絵は' + r.settings.drawSec + '秒・文は45秒',
    playHtml: `
<div class="rl">
  <div class="topbar card">
    <div class="info" id="rlInfo"></div>
    <div class="mid"><span class="lbl" id="rlLbl">いまのお題</span><span class="big" id="rlRole"></span></div>
    <div class="timer" id="rlTimer"></div>
  </div>
  <div class="rl-main" id="rlMain">
    <section class="rl-work">
      <div class="card rl-task" id="rlTask" hidden><span class="k" id="rlTaskK"></span><span class="q" id="rlTaskQ"></span></div>
      <div class="card rl-write" id="rlWrite" hidden>
        <h2 id="rlWriteH"></h2>
        <div class="prevbox" id="rlPrevBox" hidden><canvas class="thumb" id="rlPrevCv"></canvas></div>
        <form class="rl-in" id="rlForm" autocomplete="off"><input id="rlIn" maxlength="40" placeholder=""><button class="primary acc" type="submit" id="rlSend">できた！</button></form>
        <div class="rl-ideas" id="rlIdeas"></div>
        <button class="ghost sm" type="button" id="rlIdea" hidden>AIにアイデアをもらう</button>
        <p class="hint" id="rlWriteNote"></p>
      </div>
      <div class="rl-pad" id="rlPadBox" hidden></div>
      <div class="rl-done" id="rlDoneRow" hidden>
        <span class="msg" id="rlDoneMsg"></span>
        <button class="ghost" type="button" id="rlRedo" hidden>なおす</button>
        <button class="primary acc big" type="button" id="rlDone">できた！</button>
      </div>
      <div class="card rl-wait" id="rlWatch" hidden><div class="big-msg">みんなが取り組み中</div><p class="sub-msg">全員が終わるか時間になると、次へ進みます。最後に発表会があるよ。</p></div>
    </section>
    <aside class="rl-side">
      <div class="card panel"><h3>進み具合</h3><div class="rl-chain-dots" id="rlDots"></div></div>
      <div class="card panel"><h3>みんな</h3><ul class="rl-status" id="rlStatus"></ul></div>
      <div class="card panel host-card" id="rlHost" hidden>
        <h3>先生の操作</h3>
        <button class="ghost" type="button" id="rlNext">このステップを終える</button>
        <button class="danger" type="button" id="rlEnd">ゲームを終える</button>
      </div>
    </aside>
  </div>
  <div class="rl-show" id="rlShow" hidden>
    <section class="card rl-book" id="rlBook"></section>
    <aside class="card rl-ctrl">
      <p class="eyebrow">発表会</p>
      <div class="pos" id="rlPos"></div>
      <div class="row" id="rlShowBtns" hidden><button class="ghost" type="button" id="rlPrev">◀ もどる</button><button class="primary acc" type="button" id="rlFwd">次へ ▶</button></div>
      <p class="hint" id="rlShowNote">先生が1つずつ進めます。どう変わったかな？</p>
      <button class="danger" type="button" id="rlShowEnd" hidden>発表会を終える</button>
    </aside>
  </div>
  <div class="card rl-final" id="rlFinal" hidden>
    <div class="tabs" id="rlTabs"></div>
    <section class="rl-book" id="rlGal"></section>
    <div class="host-only" style="padding:12px" id="rlAgainRow" hidden><button class="primary acc" type="button" id="rlAgain">もう一度あそぶ</button></div>
  </div>
</div>`,
    render,
    tick,
    pollData: () => (K.prev && K.prevStep === K.step ? { have: K.step } : {}),
    onNewRid() { Object.assign(K, { step: -1, prevStep: -1, prev: null, done: false, auto: -1, books: {}, showKey: '', final: false, galBook: -1, stage: '' }); },
    pollPlay: 1500
  });

  // ------------------------------------------------------------ 作業中
  function render(room) {
    const g = room.g;
    if (!g) return;
    if (room.phase === 'ended') { renderFinal(room, g); return; }
    $('rlFinal').hidden = true;
    K.final = false;
    if (g.stage === 'show') { renderShow(room, g); return; }
    $('rlShow').hidden = true;
    $('rlMain').hidden = false;
    K.stage = 'play';
    $('rlLbl').textContent = 'いまのお題';
    $('rlInfo').innerHTML = `ステップ <b>${g.step + 1} / ${g.steps}</b><br>${g.kind === 'write' ? '文を書く番' : '絵を描く番'}`;
    $('rlRole').textContent = !g.inGame ? '見守り' : g.step === 0 ? '最初の文を書く' : g.kind === 'draw' ? '文を絵にする' : '絵を文にする';
    // 進み具合とみんな
    const dots = $('rlDots');
    dots.textContent = '';
    for (let i = 0; i < g.steps; i++) { const d = el('i', i < g.step ? 'past' : i === g.step ? 'on' : '', i % 2 === 0 ? '文' : '絵'); dots.appendChild(d); }
    const sb = $('rlStatus');
    sb.textContent = '';
    (g.status || []).forEach((p) => { const li = el('li'); li.appendChild(el('span', '', p.name)); li.appendChild(el('span', 'badge ' + (p.done ? 'ok' : 'wait'), p.done ? 'できた' : '取り組み中')); sb.appendChild(li); });
    $('rlHost').hidden = !room.isHost;

    if (g.prev) { K.prev = g.prev; K.prevStep = g.step; }
    const newStep = g.step !== K.step;
    if (newStep) {
      K.step = g.step;
      K.done = !!(g.mine && g.mine.done);
      K.draftText = '';
      if (g.step > 0 && g.inGame) sfx('notice');
    }
    $('rlWatch').hidden = g.inGame;
    if (!g.inGame) { ['rlTask', 'rlWrite', 'rlPadBox', 'rlDoneRow'].forEach((id) => { $(id).hidden = true; }); return; }
    const prev = K.prevStep === g.step ? K.prev : null;

    if (g.kind === 'write') {
      $('rlTask').hidden = true;
      $('rlPadBox').hidden = true;
      $('rlDoneRow').hidden = true;
      $('rlWrite').hidden = false;
      $('rlIdea').hidden = g.step !== 0 || !(g.ideasLeft > 0);
      $('rlIdea').textContent = 'AIにアイデアをもらう（あと' + g.ideasLeft + '回）';
      if (g.step === 0) {
        $('rlWriteH').textContent = 'おもしろい文を書こう！';
        $('rlPrevBox').hidden = true;
        $('rlIn').placeholder = '例：宇宙で ラーメンを 食べる ねこ';
        $('rlWriteNote').textContent = '次の人がこの文を絵にするよ。絵に描けそうな場面がおすすめ。';
      } else {
        $('rlWriteH').textContent = 'この絵は、何をしているところ？';
        $('rlPrevBox').hidden = false;
        $('rlIn').placeholder = '絵を見て、文で書こう';
        $('rlWriteNote').textContent = prev && prev.empty ? '前の人は時間内に描けなかったみたい。想像して書いてみよう！' : '次の人がこの文を絵にするよ。';
        if (newStep || !$('rlPrevCv').dataset.step || $('rlPrevCv').dataset.step !== String(g.step)) drawPrev(prev, g.step);
      }
      if (newStep) {
        $('rlIdeas').textContent = '';
        $('rlIn').value = g.mine ? g.mine.text || '' : '';
        setTimeout(() => $('rlIn').focus(), 50);
      }
      syncWrite(g);
    } else {
      $('rlWrite').hidden = true;
      $('rlTask').hidden = false;
      $('rlPadBox').hidden = false;
      $('rlDoneRow').hidden = false;
      $('rlTaskK').textContent = 'この文を絵にしよう';
      const q = $('rlTaskQ');
      q.textContent = prev ? (prev.empty || !prev.text ? '（前の人は書けなかったみたい。自由に描いてみよう！）' : prev.text) : '読みこみ中…';
      q.classList.toggle('empty', !prev || prev.empty || !prev.text);
      if (!pad) pad = Sketch.pad($('rlPadBox'), { onChange: scheduleSave });
      if (newStep) { pad.clear(); if (g.mine && g.mine.strokes) pad.set(g.mine.strokes); }
      syncDraw(g);
    }
  }
  function drawPrev(prev, step) {
    const box = $('rlPrevBox');
    const cv = $('rlPrevCv');
    cv.dataset.step = String(step);
    requestAnimationFrame(() => {
      const w = Math.min(box.clientWidth - 8, ((box.clientHeight - 8) * 1000) / 700, 900);
      Sketch.render(cv, { strokes: prev ? prev.strokes || [] : [], width: Math.max(240, w) });
    });
  }
  new ResizeObserver(() => { const r = Party.room(); if (r && r.g && r.g.stage === 'play' && r.g.kind === 'write' && r.g.step > 0 && !$('rlWrite').hidden) drawPrev(K.prev, r.g.step); }).observe($('rlPrevBox'));

  const live = (g) => g.stage === 'play' && Party.now() >= g.startAt && Party.now() < g.endAt;
  function syncWrite(g) {
    const on = live(g);
    $('rlIn').disabled = K.done || !on;
    $('rlSend').textContent = K.done ? 'なおす' : 'できた！';
    $('rlSend').disabled = !on;
    $('rlIdea').disabled = K.done || !on;
  }
  function syncDraw(g) {
    const on = live(g);
    if (pad) pad.enable(on && !K.done);
    $('rlDone').hidden = K.done;
    $('rlRedo').hidden = !K.done || !on;
    $('rlDone').disabled = !on;
    $('rlDoneMsg').textContent = K.done ? 'できた！ みんなを待っています' : Party.now() < g.startAt ? 'もうすぐスタート' : '';
  }

  // ------------------------------------------------------------ 出す
  async function submit(data) {
    const r = Party.room();
    return Party.api('submit', Object.assign({ word: r.word, step: r.g.step }, data));
  }
  $('rlForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const g = Party.room().g;
    if (K.done) { K.done = false; syncWrite(g); await submit({ text: $('rlIn').value, done: false }); $('rlIn').focus(); return; }
    const t = $('rlIn').value.trim();
    if (!t) { toast('文を書いてね', 'warn'); return; }
    K.done = true; syncWrite(g); sfx('send');
    const d = await submit({ text: t, done: true });
    if (!d.ok) { K.done = false; syncWrite(g); toast(d.error, 'err'); }
  });
  // 書きかけの文も、ときどき保存（時間切れのときに使われる）
  $('rlIn').addEventListener('input', () => {
    clearTimeout(K.saveTimer);
    K.saveTimer = setTimeout(() => { if (!K.done) submit({ text: $('rlIn').value, done: false }); }, 1500);
  });
  $('rlIdea').addEventListener('click', async () => {
    const b = $('rlIdea');
    b.disabled = true;
    b.textContent = 'アイデアを考えています…';
    const d = await Party.act('idea');
    if (!d.ok) { toast(d.error, 'err'); return; }
    const box = $('rlIdeas');
    box.textContent = '';
    (d.ideas || []).forEach((t) => { const c = el('button', 'rl-idea', t); c.type = 'button'; c.addEventListener('click', () => { $('rlIn').value = t; $('rlIn').dispatchEvent(new Event('input')); $('rlIn').focus(); }); box.appendChild(c); });
  });
  function scheduleSave() {
    clearTimeout(K.saveTimer);
    K.saveTimer = setTimeout(() => { if (pad && !K.done) submit({ strokes: pad.strokes(), done: false }); }, 2500);
  }
  $('rlDone').addEventListener('click', async () => {
    K.done = true; syncDraw(Party.room().g); sfx('send');
    clearTimeout(K.saveTimer);
    const d = await submit({ strokes: pad.strokes(), done: true });
    if (!d.ok) toast(d.error, 'err');
  });
  $('rlRedo').addEventListener('click', async () => { K.done = false; syncDraw(Party.room().g); await submit({ strokes: pad.strokes(), done: false }); });
  $('rlNext').addEventListener('click', () => Party.act('next'));
  armed($('rlEnd'), 'もう一度押すと終わります', () => Party.act('end'));

  // ------------------------------------------------------------ 発表会
  async function getBook(b) {
    if (K.books[b]) return K.books[b];
    const d = await Party.api('book', { word: Party.room().word, book: b });
    if (!d.ok) return null;
    K.books[b] = d.bookData;
    return d.bookData;
  }
  function entryEl(e, i, now) {
    const row = el('div', 'rl-entry' + (now ? ' now' : ''));
    const who = el('div', 'who');
    who.innerHTML = esc(e.name) + '<small>' + (i === 0 ? '最初の文' : e.kind === 'draw' ? '絵にした' : '文にした') + '</small>';
    row.appendChild(who);
    if (e.kind === 'write') {
      row.appendChild(el('div', 'rl-bubble' + (e.empty || !e.text ? ' empty' : ''), e.empty || !e.text ? '（時間内に書けませんでした）' : e.text));
    } else {
      const cv = el('canvas', 'thumb');
      row.appendChild(cv);
      requestAnimationFrame(() => Sketch.render(cv, { strokes: e.strokes, width: Math.min(640, row.clientWidth - 140) }));
    }
    return row;
  }
  async function renderShow(room, g) {
    $('rlMain').hidden = true;
    $('rlShow').hidden = false;
    $('rlInfo').innerHTML = '発表会<br><b>' + (g.show.book + 1) + ' / ' + g.books.length + '冊目</b>';
    $('rlLbl').textContent = 'いまの本';
    $('rlRole').textContent = g.books[g.show.book] + ' さんの本';
    $('rlTimer').textContent = '';
    $('rlShowBtns').hidden = !room.isHost;
    $('rlShowEnd').hidden = !room.isHost;
    $('rlShowNote').hidden = room.isHost;
    const last = g.show.book === g.books.length - 1 && g.show.idx === g.steps - 1;
    $('rlFwd').textContent = last ? 'おわり ▶' : g.show.idx === g.steps - 1 ? '次の本へ ▶' : '次へ ▶';
    $('rlPos').textContent = (g.show.book + 1) + '冊目・' + (g.show.idx + 1) + ' / ' + g.steps;
    const key = g.show.book + ':' + g.show.idx;
    if (key === K.showKey) return;
    const first = K.stage !== 'show';
    K.stage = 'show';
    K.showKey = key;
    const bd = await getBook(g.show.book);
    if (!bd || K.showKey !== key) return;
    const box = $('rlBook');
    box.textContent = '';
    box.appendChild(el('h2', '', bd.owner + ' さんの本'));
    bd.entries.slice(0, g.show.idx + 1).forEach((e, i) => box.appendChild(entryEl(e, i, i === g.show.idx)));
    requestAnimationFrame(() => { box.scrollTop = box.scrollHeight; });
    sfx(first ? 'reveal' : g.show.idx === g.steps - 1 ? 'fanfare' : 'neutral');
  }
  $('rlFwd').addEventListener('click', () => Party.act('shownext'));
  $('rlPrev').addEventListener('click', () => Party.act('showprev'));
  armed($('rlShowEnd'), 'もう一度押すと終わります', () => Party.act('end'));

  // ------------------------------------------------------------ 最後（自由にふり返り）
  function renderFinal(room, g) {
    ['rlMain', 'rlShow'].forEach((id) => { $(id).hidden = true; });
    $('rlFinal').hidden = false;
    $('rlInfo').textContent = 'ゲーム終了';
    $('rlLbl').textContent = '';
    $('rlRole').textContent = 'みんなの本';
    $('rlTimer').textContent = '';
    $('rlAgainRow').hidden = !room.isHost;
    if (K.final) return;
    K.final = true;
    confetti(60);
    const tabs = $('rlTabs');
    tabs.textContent = '';
    g.books.forEach((name, b) => { const t = el('button', 'wt', name + ' さんの本'); t.type = 'button'; t.addEventListener('click', () => gallery(b)); tabs.appendChild(t); });
    gallery(0);
  }
  async function gallery(b) {
    K.galBook = b;
    [...$('rlTabs').children].forEach((t, i) => t.classList.toggle('on', i === b));
    const box = $('rlGal');
    box.innerHTML = '<p class="hint">読みこみ中…</p>';
    const bd = await getBook(b);
    if (K.galBook !== b) return;
    box.textContent = '';
    if (!bd) { box.appendChild(el('p', 'err', '読みこめませんでした')); return; }
    bd.entries.forEach((e, i) => box.appendChild(entryEl(e, i, false)));
  }
  $('rlAgain').addEventListener('click', () => Party.act('again'));

  // ------------------------------------------------------------ 時計
  function tick(room, now) {
    const g = room.g;
    if (!g || room.phase === 'ended' || g.stage !== 'play') return;
    Party.count(g.startAt, g.step === 0 ? 'まもなくスタート' : g.kind === 'draw' ? '次は 絵を描く番' : '次は 文を書く番');
    const left = g.endAt - Math.max(now, g.startAt);
    $('rlTimer').textContent = fmt(left);
    $('rlTimer').classList.toggle('low', left < 10000);
    if (!g.inGame) return;
    if (g.kind === 'write') syncWrite(g); else syncDraw(g);
    // 時間切れ：いまの作品を下書きとして出しておく
    if (now >= g.endAt && K.auto !== g.step && !K.done) {
      K.auto = g.step;
      if (g.kind === 'write') submit({ text: $('rlIn').value, done: false }); else if (pad) submit({ strokes: pad.strokes(), done: false });
    }
  }
})();
