/* ことばでおえかき（画面）
 *  説明する人だけに見本の図が見える → 文字で説明 → みんなは説明だけを見て描く → 見本とかさねて点数
 */
(function () {
  'use strict';
  const { $, el, esc, fmt, sfx, toast, confetti, armed } = Party;
  const K = { round: 0, padRound: 0, done: false, saveTimer: 0, saving: false, lines: -1, stage: '', resultRound: 0, resultSeen: 0, fbAsked: 0, final: false, galRound: 0, autoDone: 0 };
  let pad = null;

  Party.init({
    game: 'kotoba',
    title: 'ことばでおえかき',
    sub: 'DESCRIBE & DRAW',
    icon: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="5" y="7" width="20" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M10 21v5l5-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M29 14l6 6-11 11-7 2 2-7z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    eyebrow: 'ことばで伝えるゲーム',
    h1: 'ことばだけで、<br>図を伝えよう。',
    lead: '説明する人だけが、見本の図を見られるよ。\nほかのみんなは、説明の文だけを読んで同じ図を描く。\n見本にどれだけにているかで点数が決まる！',
    steps: [
      ['説明する', '見本の図を、文字だけで伝える。質問は受けられないよ。'],
      ['描く', '説明を読んで、自分のキャンバスに描く。'],
      ['くらべる', '見本とかさねて、にている度を点数に。'],
      ['ふり返る', 'AIが説明のよかったところとコツを教えてくれる。']
    ],
    createNote: '参加者が順番に説明する人になります。先生は見守り（見本の図と説明が見えます）。',
    settings: [{ id: 'seconds', label: '1回の時間', options: [[90, '90秒'], [120, '120秒'], [180, '180秒']], value: 120 }],
    hostPlaysLabel: '自分も説明・お絵かきする（テストプレイ向け）',
    waitingSub: (r) => '1回 ' + r.settings.seconds + '秒',
    playHtml: `
<div class="kb">
  <div class="topbar card">
    <div class="info" id="kbInfo"></div>
    <div class="mid"><span class="lbl">あなたの役</span><span class="big" id="kbRole"></span></div>
    <div class="timer" id="kbTimer">0:00</div>
  </div>
  <div class="kb-main" id="kbMain">
    <section class="card kb-lines">
      <h3 id="kbLinesTitle">説明</h3>
      <ol id="kbLines"></ol>
      <p class="kb-note" id="kbNote"></p>
      <form class="input-row" id="kbLineForm" autocomplete="off" hidden>
        <input id="kbLineIn" maxlength="80" placeholder="例：左上に、小さな赤い丸">
        <button class="primary acc" type="submit">送る</button>
      </form>
    </section>
    <section class="kb-center">
      <div class="kb-pad" id="kbPadBox" hidden></div>
      <div class="kb-done" id="kbDoneRow" hidden>
        <span class="msg" id="kbDoneMsg"></span>
        <button class="ghost" type="button" id="kbRedo" hidden>描きなおす</button>
        <button class="primary acc big" type="button" id="kbDone">できた！</button>
      </div>
      <div class="card kb-target" id="kbTarget" hidden>
        <div class="cap">見本の図 <span class="secret" id="kbSecret">みんなには見えていません</span></div>
        <div class="kb-tbox" id="kbTBox"><canvas class="thumb" id="kbTCanvas"></canvas></div>
      </div>
    </section>
    <aside class="kb-side">
      <div class="card panel"><h3>描いている人</h3><ul class="kb-drawers" id="kbDrawers"></ul></div>
      <div class="card panel"><h3>順位</h3><ol class="score" id="kbScore"></ol></div>
      <div class="card panel host-card" id="kbHost" hidden>
        <h3>先生の操作</h3>
        <button class="ghost" type="button" id="kbNext">説明の時間を終える</button>
        <button class="danger" type="button" id="kbEnd">ゲームを終える</button>
      </div>
    </aside>
  </div>
  <div class="kb-result" id="kbResult" hidden>
    <section class="card kb-rleft">
      <p class="eyebrow" id="kbRRound"></p>
      <h2>結果発表</h2>
      <div class="who" id="kbRWho"></div>
      <div class="kb-rnext"><span class="t" id="kbRNextT"></span><button class="primary acc" type="button" id="kbRNext" hidden>次へ</button><button class="danger" type="button" id="kbREnd" hidden>ゲームを終える</button></div>
      <canvas class="thumb" id="kbRTarget"></canvas>
      <div><b>説明</b><ol id="kbRLines"></ol></div>
      <div class="kb-advice wait" id="kbAdvice">AIが説明をふり返っています…</div>
    </section>
    <section class="kb-grid" id="kbGrid"></section>
  </div>
  <div class="kb-final" id="kbFinal" hidden>
    <section class="card kb-fleft">
      <p class="eyebrow">おつかれさま！</p>
      <h2>最終結果</h2>
      <ol class="score" id="kbFScore"></ol>
      <button class="primary acc" type="button" id="kbAgain" hidden>もう一度あそぶ</button>
    </section>
    <section class="card kb-fright">
      <div class="tabs" id="kbTabs"></div>
      <div class="kb-gal" id="kbGal"><p class="hint">ふり返りたい回を選んでね。</p></div>
    </section>
  </div>
</div>`,
    render,
    tick,
    onNewRid() { Object.assign(K, { round: 0, padRound: 0, done: false, lines: -1, stage: '', resultRound: 0, fbAsked: 0, final: false, galRound: 0 }); },
    pollPlay: 1500
  });

  // ------------------------------------------------------------ 表示
  function scoreList(box, room) {
    const ps = room.players.filter((p) => !p.watching).sort((a, b) => b.score - a.score);
    box.textContent = '';
    ps.forEach((p, i) => {
      const li = el('li', (p.me ? 'me ' : '') + (i === 0 && p.score > 0 ? 'r1' : ''));
      li.appendChild(el('span', 'no', String(i + 1)));
      li.appendChild(window.Extras.pill(el('span', 'nm', p.name), p.title));
      li.appendChild(el('span', 'pt', String(p.score)));
      box.appendChild(li);
    });
  }
  function drawTarget(g) {
    const box = $('kbTBox');
    const w = Math.min(box.clientWidth - 8, ((box.clientHeight - 8) * 1000) / 700);
    if (w > 50) Sketch.render($('kbTCanvas'), { shapes: g.target, width: w });
  }
  new ResizeObserver(() => { const r = Party.room(); if (r && r.g && r.g.target && !$('kbTarget').hidden) drawTarget(r.g); }).observe(document.body);

  function render(room) {
    const g = room.g;
    if (!g) return;
    if (room.phase === 'ended') { renderFinal(room, g); return; }
    $('kbFinal').hidden = true;
    K.final = false;
    $('kbInfo').innerHTML = `ラウンド <b>${g.round} / ${g.rounds}</b><br>説明する人：<b>${esc(g.explainer)}</b>`;
    $('kbRole').textContent = g.isExplainer ? '説明する人' : g.isDrawer ? '描く人' : '見守り';
    if (g.stage === 'result') { renderResult(room, g); return; }
    $('kbResult').hidden = true;
    $('kbMain').hidden = false;

    // 新しいラウンド
    if (g.round !== K.round) {
      K.round = g.round;
      K.lines = -1;
      K.done = false;
      if (g.isExplainer) { toast('あなたが説明する番です！', 'info'); sfx('myturn'); }
    }
    // 説明の行
    if (g.lines.length !== K.lines) {
      const box = $('kbLines');
      const more = K.lines >= 0 && g.lines.length > K.lines;
      box.textContent = '';
      if (!g.lines.length) box.appendChild(el('li', 'empty', g.isExplainer ? 'ここに、送った説明が出ます。' : '説明が届くのを待っています…'));
      g.lines.forEach((l, i) => {
        const li = el('li', more && i >= K.lines ? 'new' : '');
        li.appendChild(el('span', 'n', String(i + 1)));
        li.appendChild(el('span', '', l.text));
        box.appendChild(li);
      });
      box.scrollTop = box.scrollHeight;
      if (more && !g.isExplainer) sfx('notice');
      K.lines = g.lines.length;
    }
    $('kbLinesTitle').textContent = g.isExplainer ? 'あなたの説明' : g.explainer + ' さんの説明';
    $('kbLineForm').hidden = !g.isExplainer;
    $('kbNote').textContent = g.isExplainer ? '文字だけで伝えよう。「どこに」「どれくらいの大きさ」「何色」がポイント。' : g.isDrawer ? '質問はできないよ。説明をよく読んで描こう。' : '';

    // まん中：描く人はキャンバス、それ以外は見本
    $('kbPadBox').hidden = !g.isDrawer;
    $('kbDoneRow').hidden = !g.isDrawer;
    $('kbTarget').hidden = g.isDrawer;
    if (g.isDrawer) {
      if (!pad) pad = Sketch.pad($('kbPadBox'), { onChange: scheduleSave });
      if (K.padRound !== g.round) {
        K.padRound = g.round;
        pad.clear();
        if (g.mine) { pad.set(g.mine.strokes); K.done = !!g.mine.done; }
      }
      syncDone(g);
    } else if (g.target) {
      $('kbSecret').hidden = !g.isExplainer;
      drawTarget(g);
    }

    // 右がわ
    const dbox = $('kbDrawers');
    dbox.textContent = '';
    g.drawers.forEach((d) => {
      const li = el('li');
      li.appendChild(el('span', '', d.name));
      li.appendChild(el('span', 'badge ' + (d.done ? 'ok' : 'wait'), d.done ? 'できた' : '描いている'));
      dbox.appendChild(li);
    });
    scoreList($('kbScore'), room);
    $('kbHost').hidden = !room.isHost;
  }

  function syncDone(g) {
    const live = g.stage === 'play' && Party.now() >= g.startAt && Party.now() < g.endAt;
    if (pad) pad.enable(live && !K.done);
    $('kbDone').hidden = K.done;
    $('kbRedo').hidden = !K.done || !live;
    $('kbDone').disabled = !live;
    $('kbDoneMsg').textContent = K.done ? 'できた！ みんなを待っています' : Party.now() < g.startAt ? 'もうすぐスタート' : '';
  }

  // ------------------------------------------------------------ 絵の保存
  function scheduleSave() {
    if (K.saveTimer) return;
    K.saveTimer = setTimeout(() => { K.saveTimer = 0; save(false); }, 2500);
  }
  async function save(done) {
    if (!pad) return;
    if (done) { clearTimeout(K.saveTimer); K.saveTimer = 0; }
    const d = await Party.api('draw', { word: Party.room().word, strokes: pad.strokes(), done: !!done });
    if (!d.ok && done) toast(d.error, 'err');
    return d;
  }
  $('kbDone').addEventListener('click', async () => {
    K.done = true; syncDone(Party.room().g); sfx('send');
    await save(true);
  });
  $('kbRedo').addEventListener('click', async () => {
    K.done = false; syncDone(Party.room().g);
    await save(false);
  });

  // ------------------------------------------------------------ 説明を送る
  $('kbLineForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = $('kbLineIn').value.trim();
    if (!t) return;
    const btn = $('kbLineForm').querySelector('button');
    btn.disabled = true;
    const d = await Party.act('line', { text: t });
    btn.disabled = false;
    if (!d.ok) { toast(d.error, 'err'); return; }
    $('kbLineIn').value = '';
    sfx('send');
    $('kbLineIn').focus();
  });

  // ------------------------------------------------------------ 先生
  $('kbNext').addEventListener('click', () => Party.act('next'));
  $('kbRNext').addEventListener('click', () => Party.act('next'));
  armed($('kbEnd'), 'もう一度押すと終わります', () => Party.act('end'));
  armed($('kbREnd'), 'もう一度押すと終わります', () => Party.act('end'));
  $('kbAgain').addEventListener('click', () => Party.act('again'));

  // ------------------------------------------------------------ 結果発表
  function cards(box, results, target) {
    box.textContent = '';
    if (!results.length) { box.appendChild(el('p', 'hint', '描いた人がいませんでした。')); return; }
    results.forEach((x, i) => {
      const c = el('div', 'card kb-card' + (x.me ? ' me' : ''));
      const row = el('div', 'row');
      row.appendChild(el('span', 'nm', (i + 1) + '. ' + x.name));
      const sc = el('span', 'sc'); sc.innerHTML = x.score + '<small>点</small>';
      row.appendChild(sc);
      const cv = el('canvas', 'thumb');
      c.appendChild(cv); c.appendChild(row);
      box.appendChild(c);
      requestAnimationFrame(() => Sketch.render(cv, { strokes: x.strokes, shapes: target, under: true, width: c.clientWidth - 20 }));
    });
  }
  function advice(box, fb) {
    if (!fb) { box.className = 'kb-advice wait'; box.textContent = 'AIが説明をふり返っています…'; return; }
    box.className = 'kb-advice';
    box.innerHTML = `<div><b>よかったところ</b><br>${esc(fb.good)}</div><div><b>もっと伝わるコツ</b><br>${esc(fb.tip)}</div>`;
  }
  function renderResult(room, g) {
    $('kbMain').hidden = true;
    $('kbResult').hidden = false;
    if (K.resultRound !== g.round) {
      K.resultRound = g.round;
      K.resultSeen = Date.now();
      if (pad) pad.enable(false);
      sfx('reveal');
      $('kbRRound').textContent = 'ラウンド ' + g.round + ' / ' + g.rounds;
      $('kbRWho').textContent = '説明：' + g.explainer + ' さん（みんなの平均 ' + g.explainerPts + '点）';
      const lb = $('kbRLines');
      lb.textContent = '';
      if (!g.lines.length) lb.appendChild(el('li', '', '（説明なし）'));
      g.lines.forEach((l) => lb.appendChild(el('li', '', l.text)));
      requestAnimationFrame(() => Sketch.render($('kbRTarget'), { shapes: g.target, width: $('kbRTarget').parentElement.clientWidth - 36 }));
      cards($('kbGrid'), g.results, g.target);
      const mine = g.results.find((x) => x.me);
      if (mine && mine.score >= 80) confetti(50);
    }
    advice($('kbAdvice'), g.feedback);
    // AIのふり返りを頼む（説明した人・先生はすぐ、ほかの人は少し待ってから）
    if (!g.feedback && K.fbAsked !== g.round && (g.isExplainer || room.isHost || Date.now() - K.resultSeen > 5000)) {
      K.fbAsked = g.round;
      Party.act('feedback');
    }
    $('kbRNext').hidden = !room.isHost;
    $('kbREnd').hidden = !room.isHost;
    $('kbRNext').textContent = g.round >= g.rounds ? '最終結果へ' : '次のラウンドへ';
  }

  // ------------------------------------------------------------ 最後
  function renderFinal(room, g) {
    $('kbMain').hidden = true;
    $('kbResult').hidden = true;
    $('kbFinal').hidden = false;
    $('kbInfo').innerHTML = 'ゲーム終了';
    $('kbRole').textContent = 'ふり返り';
    $('kbTimer').textContent = '';
    scoreList($('kbFScore'), room);
    $('kbAgain').hidden = !room.isHost;
    if (K.final) return;
    K.final = true;
    sfx('fanfare');
    confetti(80);
    const tabs = $('kbTabs');
    tabs.textContent = '';
    (g.history || []).forEach((h) => {
      const b = el('button', 'wt', h.round + '. ' + h.explainer);
      b.type = 'button';
      b.addEventListener('click', () => gallery(h.round));
      tabs.appendChild(b);
    });
    if ((g.history || []).length) gallery(g.history[0].round);
    else $('kbGal').innerHTML = '<p class="hint">ふり返れる回がありません。</p>';
  }
  async function gallery(n) {
    K.galRound = n;
    [...$('kbTabs').children].forEach((b) => b.classList.toggle('on', b.textContent.startsWith(n + '.')));
    const box = $('kbGal');
    box.innerHTML = '<p class="hint">読みこみ中…</p>';
    const d = await Party.api('gallery', { word: Party.room().word, round: n });
    if (K.galRound !== n) return;
    if (!d.ok) { box.innerHTML = '<p class="err">' + esc(d.error) + '</p>'; return; }
    const x = d.gal;
    box.innerHTML = `<div class="kb-gal-l"><b>見本（説明：${esc(x.explainer)} さん・平均${x.avg}点）</b><canvas class="thumb" id="kbGT"></canvas><div><b>説明</b><ol>${x.lines.map((t) => '<li>' + esc(t) + '</li>').join('') || '<li>（説明なし）</li>'}</ol></div><div class="kb-advice" id="kbGA"></div></div><div class="kb-grid" id="kbGG"></div>`;
    Sketch.render($('kbGT'), { shapes: x.target, width: 270 });
    if (x.feedback) advice($('kbGA'), x.feedback); else $('kbGA').remove();
    cards($('kbGG'), x.results, x.target);
  }

  // ------------------------------------------------------------ 時計
  function tick(room, now) {
    const g = room.g;
    if (!g || room.phase === 'ended') return;
    if (g.stage === 'play') {
      Party.count(g.startAt, '説明する人：' + g.explainer + ' さん');
      const left = g.endAt - Math.max(now, g.startAt);
      $('kbTimer').textContent = fmt(left);
      $('kbTimer').classList.toggle('low', left < 15000);
      if (g.isDrawer) {
        syncDone(g);
        // 時間切れ：いまの絵を「できた」で送る
        if (now >= g.endAt && !K.done && K.autoDone !== g.round) { K.autoDone = g.round; K.done = true; save(true); }
      }
      const inp = $('kbLineIn');
      if (g.isExplainer) inp.disabled = now < g.startAt - 500 || now > g.endAt;
    } else if (g.stage === 'result') {
      $('kbTimer').textContent = '';
      const left = g.nextAt - now;
      $('kbRNextT').textContent = left > 0 ? (g.round >= g.rounds ? '最終結果まで ' : '次のラウンドまで ') + Math.ceil(left / 1000) + '秒' : 'まもなく…';
    }
  }
})();
