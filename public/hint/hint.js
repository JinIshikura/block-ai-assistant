/* 協力ヒント（画面）
 *  当てる人以外に答えが見える → みんなが1語のヒント → 同じヒントは消える → 残ったヒントで当てる
 */
(function () {
  'use strict';
  const { $, el, esc, fmt, sfx, toast, confetti, armed } = Party;
  const H = { key: '', round: 0, stage: '', final: false };
  const RES = { correct: '正解！', wrong: 'ざんねん…', pass: 'パス' };

  Party.init({
    game: 'hint',
    title: '協力ヒント',
    sub: 'ONE WORD CLUES',
    icon: '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="4" y="9" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="22" y="9" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><rect x="13" y="24" width="14" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 14.5h6M26 14.5h6" stroke="currentColor" stroke-width="2"/><path d="M17 29.5l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    eyebrow: 'みんなで協力するゲーム',
    h1: '1語のヒントで、<br>心をつなげ。',
    lead: '当てる人以外には、答えのことばが見えるよ。\nみんなは相談せずに、1語だけのヒントを出す。\nでも、ほかの人と同じヒントは消えちゃう！',
    steps: [
      ['ヒントを出す', '答えを見て、1語だけのヒントを考える。相談はなし。'],
      ['チェック', '同じヒント・答えに近すぎるヒントは消える。'],
      ['当てる', '当てる人は、残ったヒントだけを見て答える。'],
      ['チームで得点', '正解でチームに1点。全問でいくつ当てられるかな？']
    ],
    createNote: '3人以上で遊べます。当てる人は順番に交代。先生は見守り（答えとヒントが見えます）。',
    settings: [{ id: 'total', label: '問題の数', options: [[8, '8問'], [10, '10問'], [13, '13問']], value: 10 }],
    hostPlaysLabel: '自分もヒントを出す・当てる（テストプレイ向け）',
    waitingSub: (r) => r.settings.total + '問',
    startingText: 'お題を準備しています…',
    playHtml: `
<div class="hn">
  <div class="topbar card">
    <div class="info" id="hnInfo"></div>
    <div class="mid"><span class="lbl">あなたの役</span><span class="big" id="hnRole"></span></div>
    <div class="timer" id="hnTimer"></div>
  </div>
  <div class="hn-main" id="hnMain">
    <section class="card hn-stage" id="hnStage"></section>
    <aside class="hn-side">
      <div class="card hn-team"><span class="lbl hn-label">チームの得点</span><div class="big" id="hnScore"></div></div>
      <div class="card panel"><h3>ヒントを出す人</h3><ul class="hn-givers" id="hnGivers"></ul></div>
      <div class="card panel host-card" id="hnHost" hidden>
        <h3>先生の操作</h3>
        <button class="ghost" type="button" id="hnNext">次へ進める</button>
        <button class="danger" type="button" id="hnEnd">ゲームを終える</button>
      </div>
    </aside>
  </div>
  <div class="hn-final" id="hnFinal" hidden>
    <section class="card hn-fl">
      <p class="eyebrow">おつかれさま！</p>
      <h2>チームの結果</h2>
      <div class="big" id="hnFScore"></div>
      <p class="rate" id="hnRate"></p>
      <button class="primary acc" type="button" id="hnAgain" hidden>もう一度あそぶ</button>
    </section>
    <section class="hn-hist" id="hnHist"></section>
  </div>
</div>`,
    render,
    tick,
    onNewRid() { Object.assign(H, { key: '', round: 0, stage: '', final: false }); },
    pollPlay: 1500
  });

  $('hnNext').addEventListener('click', () => Party.act('next'));
  armed($('hnEnd'), 'もう一度押すと終わります', () => Party.act('end'));
  $('hnAgain').addEventListener('click', () => Party.act('again'));

  function clueCard(c, showName) {
    const d = el('div', 'hn-clue' + (c.ok === false ? ' out' : '') + (c.me ? ' me' : ''));
    d.appendChild(el('span', 't', c.text));
    if (showName) d.appendChild(el('span', 'n', c.name));
    if (c.ok === false && c.why) d.appendChild(el('span', 'why', c.why));
    return d;
  }
  function clueList(list, showName) {
    const box = el('div', 'hn-clues');
    list.forEach((c) => box.appendChild(clueCard(c, showName)));
    return box;
  }

  function render(room) {
    const g = room.g;
    if (!g) return;
    if (room.phase === 'ended') { renderFinal(room, g); return; }
    $('hnFinal').hidden = true;
    $('hnMain').hidden = false;
    H.final = false;
    $('hnInfo').innerHTML = `問題 <b>${g.round} / ${g.total}</b><br>当てる人：<b>${esc(g.guesser)}</b>`;
    $('hnRole').textContent = g.isGuesser ? '当てる人' : g.isGiver ? 'ヒントを出す人' : '見守り';
    $('hnScore').innerHTML = g.score + '<small> / ' + g.total + '</small>';
    const gb = $('hnGivers');
    gb.textContent = '';
    g.givers.forEach((p) => {
      const li = el('li');
      li.appendChild(window.Extras.pill(el('span', '', p.name), p.title));
      li.appendChild(el('span', 'badge ' + (p.done ? 'ok' : 'wait'), p.done ? '出した' : '考え中'));
      gb.appendChild(li);
    });
    $('hnHost').hidden = !room.isHost;

    // 画面のまん中は、段階か中身が変わったときだけ作りなおす（入力中の文字を消さないため）
    const key = [g.round, g.stage, g.myClue, (g.clues || []).length, g.result || '', g.givers.filter((p) => p.done).length].join('|');
    if (key === H.key) return;
    const stageChanged = H.round !== g.round || H.stage !== g.stage;
    H.key = key;
    if (stageChanged) onStage(g);
    H.round = g.round;
    H.stage = g.stage;
    const box = $('hnStage');
    const keepInput = !stageChanged && $('hnIn') ? $('hnIn').value : '';
    box.textContent = '';

    if (g.stage === 'clue') {
      if (g.isGiver) {
        box.appendChild(el('span', 'hn-label', '答え（' + g.guesser + ' さんには見えていません）'));
        box.appendChild(el('div', 'hn-word', g.word));
        if (g.reading) box.appendChild(el('div', 'hn-reading', g.reading));
        const f = el('form', 'hn-form');
        f.autocomplete = 'off';
        f.innerHTML = '<input id="hnIn" maxlength="15" placeholder="ヒントを1語で"><button class="primary acc" type="submit">出す</button>';
        f.addEventListener('submit', sendClue);
        box.appendChild(f);
        if (g.myClue) box.appendChild(el('div', 'hn-mine', 'あなたのヒント：' + g.myClue + '（時間内なら変えられます）'));
        box.appendChild(el('p', 'hn-rule', '相談はなし。ほかの人と同じヒントや、答えに近すぎるヒントは消えるよ。'));
        $('hnIn').value = keepInput;
        if (stageChanged) setTimeout(() => $('hnIn') && $('hnIn').focus(), 50);
      } else if (g.isGuesser) {
        box.appendChild(el('span', 'hn-label', 'あなたが当てる番'));
        box.appendChild(el('div', 'hn-word secret', '？？？'));
        box.appendChild(el('p', 'hn-msg', 'みんなが1語のヒントを考えています。もうすぐヒントが届くよ。'));
      } else {
        box.appendChild(el('span', 'hn-label', '答え'));
        box.appendChild(el('div', 'hn-word', g.word || ''));
        box.appendChild(el('p', 'hn-msg', 'みんながヒントを考えています。'));
      }
    } else if (g.stage === 'check') {
      box.appendChild(el('div', 'hn-spin'));
      box.appendChild(el('p', 'hn-msg', 'ヒントをチェックしています…（同じヒント・答えに近すぎるヒントを消します）'));
    } else if (g.stage === 'guess') {
      if (g.isGuesser) {
        box.appendChild(el('span', 'hn-label', 'みんなからのヒント'));
        if (g.clues.length) box.appendChild(clueList(g.clues, true));
        else box.appendChild(el('p', 'hn-msg', 'ヒントが全部消えてしまった！ 勘で答えてみよう。'));
        if (g.removed) box.appendChild(el('div', 'hn-removed', g.removed + '個のヒントが消えました'));
        const f = el('form', 'hn-form');
        f.autocomplete = 'off';
        f.innerHTML = '<input id="hnIn" maxlength="20" placeholder="答えは？"><button class="primary acc" type="submit">答える</button>';
        f.addEventListener('submit', sendGuess);
        box.appendChild(f);
        const pass = el('button', 'ghost', 'パスする');
        pass.type = 'button';
        armed(pass, 'もう一度押すとパス', () => Party.act('guess', { pass: true }));
        box.appendChild(pass);
        $('hnIn').value = keepInput;
        if (stageChanged) setTimeout(() => $('hnIn') && $('hnIn').focus(), 50);
      } else {
        box.appendChild(el('span', 'hn-label', '答え'));
        box.appendChild(el('div', 'hn-word', g.word || ''));
        box.appendChild(clueList(g.clues, true));
        box.appendChild(el('p', 'hn-msg', g.guesser + ' さんが考えています…'));
      }
    } else if (g.stage === 'result') {
      box.appendChild(el('div', 'hn-banner ' + g.result, RES[g.result] || ''));
      box.appendChild(el('span', 'hn-label', '答え'));
      box.appendChild(el('div', 'hn-word', g.word || ''));
      box.appendChild(el('div', 'hn-guess', g.result === 'pass' ? g.guesser + ' さんはパスしました' : g.guesser + ' さんの答え：' + g.guess));
      box.appendChild(clueList(g.clues || [], true));
      const row = el('div', 'hn-row');
      row.appendChild(el('span', 'sub-msg', '')).id = 'hnNextT';
      if (room.isHost) { const b = el('button', 'primary acc', g.round >= g.total ? '結果を見る' : '次の問題へ'); b.type = 'button'; b.addEventListener('click', () => Party.act('next')); row.appendChild(b); }
      box.appendChild(row);
    }
  }
  function onStage(g) {
    if (g.stage === 'clue' && g.isGuesser) { toast('あなたが当てる番です！', 'info'); sfx('myturn'); }
    if (g.stage === 'guess' && g.isGuesser) sfx('notice');
    if (g.stage === 'guess' && !g.isGuesser) sfx('reveal');
    if (g.stage === 'result') { sfx(g.result === 'correct' ? 'correct' : 'wrong'); if (g.result === 'correct') confetti(40); }
  }
  async function sendClue(e) {
    e.preventDefault();
    const t = $('hnIn').value.trim();
    if (!t) return;
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    const d = await Party.act('clue', { text: t });
    if (!d.ok) { btn.disabled = false; toast(d.error, 'err'); return; }
    sfx('send');
  }
  async function sendGuess(e) {
    e.preventDefault();
    const t = $('hnIn').value.trim();
    if (!t) return;
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    btn.textContent = '判定中…';
    const d = await Party.act('guess', { text: t });
    if (!d.ok) { btn.disabled = false; btn.textContent = '答える'; toast(d.error, 'err'); }
  }

  function renderFinal(room, g) {
    $('hnMain').hidden = true;
    $('hnFinal').hidden = false;
    $('hnInfo').textContent = 'ゲーム終了';
    $('hnRole').textContent = 'ふり返り';
    $('hnTimer').textContent = '';
    $('hnAgain').hidden = !room.isHost;
    const played = (g.history || []).length;
    $('hnFScore').innerHTML = g.score + '<small> / ' + played + '問</small>';
    $('hnRate').textContent = g.rating || '';
    if (H.final) return;
    H.final = true;
    sfx('fanfare');
    if (g.score > 0) confetti(70);
    const box = $('hnHist');
    box.textContent = '';
    (g.history || []).forEach((h, i) => {
      const c = el('div', 'card hn-h');
      c.innerHTML = `<div><div class="w">${esc(h.word)}</div><div class="who">${i + 1}問目・当てる人：${esc(h.guesser)}</div></div>`;
      const cs = el('div', 'cs');
      if (!h.clues.length) cs.appendChild(el('span', 'who', 'ヒントなし'));
      h.clues.forEach((x) => { const s = el('span', 'c' + (x.ok ? '' : ' out'), x.text); s.title = x.name + (x.ok ? '' : '（' + x.why + '）'); cs.appendChild(s); });
      c.appendChild(cs);
      const r = el('div', 'res ' + h.result);
      r.innerHTML = esc(RES[h.result]) + (h.result !== 'pass' ? '<small>' + esc(h.guess) + '</small>' : '');
      c.appendChild(r);
      box.appendChild(c);
    });
  }

  function tick(room, now) {
    const g = room.g;
    if (!g || room.phase === 'ended') return;
    if (g.stage === 'clue') {
      Party.count(g.startAt, g.round === 1 ? 'まもなくスタート' : '次の問題');
      const left = g.endAt - Math.max(now, g.startAt);
      $('hnTimer').textContent = fmt(left);
      $('hnTimer').classList.toggle('low', left < 10000);
    } else if (g.stage === 'guess') {
      const left = g.endAt - now;
      $('hnTimer').textContent = fmt(left);
      $('hnTimer').classList.toggle('low', left < 10000);
    } else {
      $('hnTimer').textContent = '';
      if (g.stage === 'result' && $('hnNextT')) { const l = g.nextAt - now; $('hnNextT').textContent = l > 0 ? (g.round >= g.total ? '結果まで ' : '次の問題まで ') + Math.ceil(l / 1000) + '秒' : 'まもなく…'; }
    }
  }
})();
