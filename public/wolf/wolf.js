/* ワードウルフ（画面）… 話し合いは声で。画面は自分のことば・タイマー・投票だけ */
(function () {
  'use strict';
  const { $, el, esc, fmt, sfx, toast, confetti, armed } = Party;
  const F = { key: '', stage: '', game: 0, hide: false, obsShow: false };

  Party.init({
    game: 'wolf',
    title: 'ワードウルフ',
    sub: 'WORD WOLF',
    icon: '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M8 30l2-17 6 6h8l6-6 2 17-12 6z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="16" cy="24" r="1.6" fill="currentColor"/><circle cx="24" cy="24" r="1.6" fill="currentColor"/><path d="M18 29h4" stroke="currentColor" stroke-width="2"/></svg>',
    eyebrow: '話し合いのゲーム',
    h1: 'ひとりだけ、<br>ちがうことば。',
    lead: 'みんなにことばが配られるけど、少数派（ウルフ）だけ、にているけど少しちがうことば。\n自分がウルフかどうかはわからない！\n声で話し合って、ウルフを見つけよう。',
    steps: [
      ['ことばを見る', '自分のことばをこっそり確認。まわりに見せないでね。'],
      ['声で話し合う', 'ことばを言わずに、質問や説明でさぐり合う。'],
      ['投票', 'ウルフだと思う人に投票する。'],
      ['逆転のチャンス', '選ばれたウルフが多数派のことばを当てたら、ウルフの勝ち。']
    ],
    createNote: '3人以上で遊べます（4〜8人がおすすめ）。話し合いは声で。先生は見守り（答えは「表示」を押したときだけ見えます）。',
    settings: [
      { id: 'talkSec', label: '話し合いの時間', options: [[120, '2分'], [180, '3分'], [300, '5分']], value: 180 },
      { id: 'wolves', label: 'ウルフの人数', options: [[1, '1人'], [2, '2人（6人以上のとき）']], value: 1 }
    ],
    hostPlaysLabel: '自分も参加する（テストプレイ向け）',
    waitingSub: (r) => '話し合い' + Math.round(r.settings.talkSec / 60) + '分・ウルフ' + r.settings.wolves + '人',
    startingText: 'ことばを配っています…',
    playHtml: `
<div class="wf">
  <div class="topbar card">
    <div class="info" id="wfInfo"></div>
    <div class="mid"><span class="lbl">いま</span><span class="big" id="wfStageName"></span></div>
    <div class="timer" id="wfTimer"></div>
  </div>
  <div class="wf-main">
    <section class="card wf-stage" id="wfStage"></section>
    <aside class="wf-side">
      <div class="card panel host-card" id="wfHost" hidden>
        <h3>先生の操作</h3>
        <button class="primary acc" type="button" id="wfNext"></button>
        <button class="danger" type="button" id="wfEnd">ゲームを終える</button>
      </div>
      <div class="card panel" id="wfObs" hidden>
        <h3>答え（先生だけ）</h3>
        <div class="wf-obs" id="wfObsBody"></div>
        <button class="ghost sm" type="button" id="wfObsBtn">表示する</button>
      </div>
      <div class="card panel"><h3 id="wfPTitle">参加者</h3><ul class="wf-plist" id="wfPlist"></ul></div>
      <div class="card panel"><h3>勝ち数</h3><ol class="score" id="wfScore"></ol></div>
    </aside>
  </div>
</div>`,
    render,
    tick,
    onNewRid() { Object.assign(F, { key: '', stage: '', game: 0, obsShow: false }); },
    pollPlay: 1500
  });

  const STAGE = { talk: '話し合い', vote: '投票', chance: '逆転のチャンス', result: '結果', done: '終了' };
  $('wfObsBtn').addEventListener('click', () => { F.obsShow = !F.obsShow; F.key = ''; render(Party.room()); });
  $('wfNext').addEventListener('click', () => { const g = Party.room().g; Party.act(g.stage === 'result' ? 'nextgame' : 'next'); });
  armed($('wfEnd'), 'もう一度押すと終わります', () => Party.act('end'));

  function sideLists(room, g) {
    const pl = $('wfPlist');
    pl.textContent = '';
    $('wfPTitle').textContent = g.stage === 'vote' ? '投票（' + g.people.filter((p) => p.voted).length + ' / ' + g.people.length + '人）' : '参加者';
    g.people.forEach((p) => {
      const li = el('li');
      li.appendChild(el('span', '', p.name + (p.me ? '（あなた）' : '')));
      if (g.stage === 'vote') li.appendChild(el('span', 'badge ' + (p.voted ? 'ok' : 'wait'), p.voted ? '投票した' : 'まだ'));
      pl.appendChild(li);
    });
    const sc = $('wfScore');
    sc.textContent = '';
    room.players.filter((p) => !p.watching).sort((a, b) => b.score - a.score).forEach((p, i) => {
      const li = el('li', (p.me ? 'me ' : '') + (i === 0 && p.score > 0 ? 'r1' : ''));
      li.appendChild(el('span', 'no', String(i + 1)));
      li.appendChild(window.Extras.pill(el('span', 'nm', p.name), p.title));
      li.appendChild(el('span', 'pt', String(p.score)));
      sc.appendChild(li);
    });
    // 先生だけの答え
    $('wfObs').hidden = !g.majority || g.stage === 'result' || room.phase === 'ended';
    if (g.majority) {
      const wn = g.people.filter((p) => (g.wolves || []).includes(p.pid)).map((p) => p.name).join('、');
      $('wfObsBody').innerHTML = F.obsShow ? `<div class="row"><span>多数派</span><b>${esc(g.majority)}</b></div><div class="row"><span>ウルフ</span><b>${esc(g.minority)}</b></div><div class="row"><span>ウルフの人</span><b>${esc(wn)}</b></div>` : '<p class="hint">画面をうつしているときは、押さないでね。</p>';
      $('wfObsBtn').textContent = F.obsShow ? 'かくす' : '表示する';
    }
    $('wfHost').hidden = !room.isHost || room.phase === 'ended';
    $('wfNext').textContent = { talk: '話し合いを終えて投票へ', vote: '投票をしめきる', chance: '答えを待たずに結果へ', result: '次のゲームへ' }[g.stage] || '';
    $('wfNext').hidden = !$('wfNext').textContent;
  }

  function render(room) {
    const g = room.g;
    if (!g) return;
    $('wfInfo').innerHTML = `ゲーム <b>${g.game}</b>回目<br>ウルフ：<b>${g.wolvesN}人</b>`;
    $('wfStageName').textContent = room.phase === 'ended' ? '終了' : STAGE[g.stage] || '';
    sideLists(room, g);
    const key = [room.phase, g.game, g.stage, g.revote, g.myVote, g.people.filter((p) => p.voted).length, F.hide].join('|');
    if (key === F.key) return;
    const changed = F.stage !== g.stage || F.game !== g.game;
    F.key = key;
    F.stage = g.stage;
    F.game = g.game;
    if (changed) onStage(g, room);
    const box = $('wfStage');
    box.textContent = '';

    if (g.stage === 'talk') {
      if (g.inGame) {
        box.appendChild(el('span', 'wf-label', 'あなたのことば'));
        box.appendChild(el('div', 'wf-word' + (F.hide ? ' hid' : ''), g.myWord));
        const hb = el('button', 'ghost sm', F.hide ? 'ことばを見る' : 'ことばをかくす');
        hb.type = 'button';
        hb.addEventListener('click', () => { F.hide = !F.hide; render(Party.room()); });
        box.appendChild(hb);
        box.appendChild(el('p', 'wf-msg', 'あなたがウルフ（少数派）かもしれない！ ことばそのものは言わずに、声で話し合ってさぐろう。'));
      } else {
        box.appendChild(el('div', 'big-msg', '話し合い中'));
        box.appendChild(el('p', 'wf-msg', g.majority ? 'みんなが声で話し合っています。答えは右の「表示する」で見られます。' : '次のゲームから参加できます。'));
      }
      box.appendChild(el('span', 'wf-voice', '🎤 話し合いは声で'));
      const tips = el('div', 'wf-tips');
      [['質問してみよう', '「毎日つかう？」「どこで見る？」「何色？」'], ['ぼんやり答える', 'はっきり言いすぎると、ウルフにばれるかも。'], ['反応を見る', '話がかみ合わない人がウルフかも？']].forEach(([a, b]) => { const t = el('div', 'wf-tip'); t.innerHTML = '<b>' + esc(a) + '</b>' + esc(b); tips.appendChild(t); });
      box.appendChild(tips);
    } else if (g.stage === 'vote') {
      box.appendChild(el('div', 'big-msg', g.revote ? '決選投票' : 'ウルフはだれ？'));
      box.appendChild(el('p', 'wf-msg', !g.inGame ? 'みんなが投票しています。' : g.revote ? '同じ票数の人の中から、もう一度選んでね。' : 'ウルフだと思う人をクリック。しめきりまでは変えられます。'));
      const grid = el('div', 'wf-people');
      g.people.forEach((p) => {
        const off = !p.candidate;
        const c = el('button', 'wf-p' + (p.me ? ' me' : '') + (off ? ' off' : '') + (g.myVote === p.pid ? ' sel' : ''));
        c.type = 'button';
        c.appendChild(el('span', 'av', (p.name || '?').slice(0, 1)));
        c.appendChild(el('span', '', p.name));
        c.appendChild(el('span', 's', p.me ? 'あなた' : g.myVote === p.pid ? '投票中' : off ? '対象外' : ''));
        if (g.inGame && !p.me && !off) c.addEventListener('click', async () => { const d = await Party.act('vote', { pid: p.pid }); if (!d.ok) toast(d.error, 'err'); else sfx('send'); });
        grid.appendChild(c);
      });
      box.appendChild(grid);
      if (g.inGame) box.appendChild(el('p', 'hint', 'あなたのことば：' + g.myWord));
    } else if (g.stage === 'chance') {
      box.appendChild(el('div', 'big-msg', g.outName + ' さんは ウルフでした！'));
      if (g.amOut) {
        box.appendChild(el('p', 'wf-msg', '最後のチャンス！ 多数派のことばを当てたら逆転勝ち。'));
        const f = el('form', 'wf-in');
        f.autocomplete = 'off';
        f.innerHTML = '<input id="wfIn" maxlength="20" placeholder="多数派のことばは？"><button class="primary acc" type="submit">答える</button>';
        f.addEventListener('submit', async (e) => {
          e.preventDefault();
          const t = $('wfIn').value.trim();
          if (!t) return;
          f.querySelector('button').disabled = true;
          const d = await Party.act('guess', { text: t });
          if (!d.ok) { f.querySelector('button').disabled = false; toast(d.error, 'err'); }
        });
        box.appendChild(f);
        box.appendChild(el('p', 'hint', 'あなたのことば：' + g.myWord));
        setTimeout(() => $('wfIn') && $('wfIn').focus(), 50);
      } else {
        box.appendChild(el('p', 'wf-msg', 'ウルフが多数派のことばを当てたら、ウルフの逆転勝ち。答えを待っています…'));
      }
    } else if (g.stage === 'result' || room.phase === 'ended') {
      if (!g.winner) { box.appendChild(el('div', 'big-msg', 'ゲームを終えました')); return; }
      box.appendChild(el('div', 'wf-banner ' + g.winner, g.winner === 'village' ? '多数派の勝ち！' : 'ウルフの勝ち！'));
      box.appendChild(el('p', 'wf-msg', g.why + (g.guess ? '（ウルフの答え：' + g.guess + '）' : '')));
      if (g.inGame) box.appendChild(el('div', 'wf-me ' + (g.iWon ? 'win' : 'lose'), g.iWon ? 'あなたの勝ち！' : 'あなたの負け'));
      const wn = g.people.filter((p) => g.wolves.includes(p.pid)).map((p) => p.name).join('、');
      const ws = el('div', 'wf-words');
      ws.innerHTML = `<div class="wf-wc"><div class="l">多数派のことば</div><div class="w">${esc(g.majority)}</div></div><div class="wf-wc wolf"><div class="l">ウルフのことば</div><div class="w">${esc(g.minority)}</div><div class="n">ウルフ：${esc(wn)}</div></div>`;
      box.appendChild(ws);
      if (g.votes && g.votes.length) {
        const v = el('div', 'wf-votes');
        v.innerHTML = '<span>投票：</span>' + g.votes.map((x) => `<span>${esc(x.from)} → <b>${esc(x.to)}</b></span>`).join('');
        box.appendChild(v);
      }
      if (room.phase === 'ended' && room.isHost) { const b = el('button', 'primary acc', 'もう一度あそぶ'); b.type = 'button'; b.addEventListener('click', () => Party.act('again')); box.appendChild(b); }
      else if (room.phase !== 'ended' && !room.isHost) box.appendChild(el('p', 'hint', '先生が次のゲームを始めるのを待っています。'));
    }
  }
  function onStage(g) {
    if (g.stage === 'talk') { F.hide = false; }
    if (g.stage === 'vote') sfx('notice');
    if (g.stage === 'chance') sfx('important');
    if (g.stage === 'result' && g.winner) { sfx(g.iWon ? 'fanfare' : 'reveal'); if (g.iWon) confetti(60); }
  }

  function tick(room, now) {
    const g = room.g;
    if (!g || room.phase === 'ended') { $('wfTimer').textContent = ''; return; }
    if (g.stage === 'talk') Party.count(g.startAt, 'ことばを配ります');
    if (['talk', 'vote', 'chance'].includes(g.stage)) {
      const left = g.endAt - Math.max(now, g.stage === 'talk' ? g.startAt : 0);
      $('wfTimer').textContent = fmt(left);
      $('wfTimer').classList.toggle('low', left < 15000);
    } else $('wfTimer').textContent = '';
  }
})();
