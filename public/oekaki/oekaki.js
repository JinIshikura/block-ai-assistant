/* おえかきあてっこ（画面）
 *  - ログインは /app/login.js（教室のID）。ログインしていないと使えない。サーバーは /api/oekaki
 *  - 描く人：線を少しずつ（0.25秒ごと）サーバーに送る。当てる人：1秒ごとに新しい線だけ受けとって描く
 *  - 座標は横1000×縦700 にそろえて送る（画面の大きさがちがっても同じ絵になる）
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const W = 1000;
  const H = 700;
  const POLL_PLAY = 1000;
  const POLL_IDLE = 2000;
  const COLORS = ['#0D1B2A', '#6B7785', '#B42318', '#E8590C', '#E0A800', '#15803D', '#0E7490', '#1D4ED8', '#7C3AED', '#9C4A1A'];
  const WIDTHS = [4, 10, 22];
  const WORDS_A = ['あおい', 'あかい', 'ふしぎな', 'げんきな', 'ちいさな', 'おおきな', 'ねむい', 'ひかる', 'はやい', 'まるい'];
  const WORDS_B = ['くじら', 'えんぴつ', 'ぱれっと', 'くれよん', 'ふうせん', 'ねこ', 'ろけっと', 'にじ', 'たいよう', 'きりん'];

  const S = {
    user: null, word: '', room: null, ranking: [], offset: 0, rid: '', round: -1,
    ops: [], opsSince: 0, strokes: [], chatSince: -1, chatIds: new Set(), poll: 0, inflight: false,
    syncedRound: -1, k: 0, color: COLORS[0], width: WIDTHS[1], eraser: false, fill: false, cur: null, pend: [], lastSent: null,
    queue: [], sending: false, cheeredRound: -1
  };

  // ------------------------------------------------------------ 共通
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id) { ['lobby', 'waiting', 'play', 'guestjoin'].forEach((x) => { $(x).hidden = x !== id; }); $('boot').hidden = true; }
  const now = () => Date.now() + S.offset;
  function fmt(ms) { const t = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); }
  async function api(action, data) {
    const token = window.BlockAuth && window.BlockAuth.token();
    let r;
    try {
      r = await fetch('/api/oekaki', {
        method: 'POST', credentials: 'same-origin',
        headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : GUEST ? { 'x-guest': GUEST.token } : {}),
        body: JSON.stringify(Object.assign({ action }, data || {}))
      });
    } catch (e) { return { ok: false, error: 'サーバーにつながりませんでした。インターネットを確かめてね。', net: true }; }
    let d = {};
    try { d = await r.json(); } catch (e) { d = { ok: false, error: 'サーバーの返事が読めませんでした' }; }
    d.status = r.status;
    if (r.status === 401) {
      stopPoll();
      if (!token && GUEST) guestLeave('参加の時間が切れました。もう一度ニックネームを入れてね。');
      else window.BlockAuth.require('ログインが切れました。もう一度ログインしてね。');
    }
    return d;
  }
  function roomApi(action, data) {
    const r = S.room;
    const drawerSynced = r && r.isDrawer && S.syncedRound === r.round;
    return api(action, Object.assign({
      word: S.word, chatSince: S.chatSince,
      opsRound: S.round, opsSince: S.opsSince, noOps: !!drawerSynced
    }, data || {}));
  }
  let toastTimer = 0;
  function toast(text, cls) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast ' + (cls || '');
    t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2200);
  }
  function confetti(count) {
    const box = $('confetti');
    const colors = ['#0F5C63', '#B7862C', '#15803D', '#0D1B2A', '#0E7490', '#B42318'];
    for (let i = 0; i < count; i++) {
      const c = el('i');
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.5 + 's';
      c.style.animationDuration = 2 + Math.random() * 1.5 + 's';
      box.appendChild(c);
      setTimeout(() => c.remove(), 4500);
    }
  }

  // ------------------------------------------------------------ 招待リンク（ログインなしのゲスト）
  //  ?join=あいことば&key=招待キー で開いた人は、ニックネームだけで参加できる。ゲストのトークンはこのタブにだけ残す
  const GKEY = 'ok:guest';
  const INV = (() => { const q = new URLSearchParams(location.search); return q.get('join') && q.get('key') ? { word: q.get('join'), key: q.get('key') } : null; })();
  let GUEST = null;
  try { GUEST = JSON.parse(sessionStorage.getItem(GKEY) || 'null'); } catch (e) { GUEST = null; }
  if (INV && GUEST && GUEST.key !== INV.key) GUEST = null;
  const isGuest = () => !!GUEST && !(window.BlockAuth && window.BlockAuth.token());
  function saveGuest() { try { if (GUEST) sessionStorage.setItem(GKEY, JSON.stringify(GUEST)); else sessionStorage.removeItem(GKEY); } catch (e) { /* noop */ } }
  function cleanUrl() { if (location.search) history.replaceState(null, '', location.pathname); }
  function guestHeader() { $('userName').textContent = GUEST.name + ' さん（ゲスト）'; $('logoutBtn').hidden = false; $('logoutBtn').textContent = '退出'; $('createBox').hidden = true; }
  function showGuest(msg) {
    S.room = null; stopPoll();
    show('guestjoin');
    $('gjWord').textContent = INV ? INV.word : '';
    $('gjErr').textContent = msg || '';
    $('userName').textContent = ''; $('logoutBtn').hidden = true; $('leaveBtn').hidden = true; $('roomTag').hidden = true;
    setTimeout(() => $('gjName').focus(), 30);
  }
  function onGuest() { guestHeader(); enterRoom(GUEST.word); }
  function guestLeave(msg) {
    GUEST = null; saveGuest();
    if (INV) { showGuest(msg); return; }
    S.room = null; stopPoll();
    show('');
    $('userName').textContent = ''; $('logoutBtn').hidden = true; $('leaveBtn').hidden = true; $('roomTag').hidden = true;
    $('boot').hidden = false;
    $('bootMsg').textContent = msg || 'ゲームから退出しました。また招待リンクから参加できます。';
  }
  function inviteUrl(r) { return location.origin + location.pathname + '?join=' + encodeURIComponent(r.word) + '&key=' + r.invite; }
  async function copyInvite(btn) {
    if (!S.room || !S.room.invite) return;
    const url = inviteUrl(S.room);
    try { await navigator.clipboard.writeText(url); } catch (e) { const i = $('inviteUrl'); i.value = url; i.select(); try { document.execCommand('copy'); } catch (e2) { /* noop */ } }
    const t = btn.textContent; btn.textContent = 'コピーしました'; setTimeout(() => { btn.textContent = t; }, 1800);
  }
  $('inviteCopy').addEventListener('click', () => copyInvite($('inviteCopy')));
  $('inviteCopy2').addEventListener('click', () => copyInvite($('inviteCopy2')));
  $('inviteUrl').addEventListener('focus', () => $('inviteUrl').select());
  $('guestForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('gjName').value.trim();
    if (!name) { $('gjErr').textContent = 'ニックネームを入れてね'; return; }
    const btn = $('guestForm').querySelector('.primary');
    btn.disabled = true;
    resetRoomState();
    const d = await api('guestJoin', { word: INV.word, key: INV.key, name, chatSince: -1, opsRound: -1, opsSince: 0 });
    btn.disabled = false;
    if (!d.ok) { $('gjErr').textContent = d.error; return; }
    GUEST = { token: d.guest, word: INV.word, key: INV.key, name: d.room.players.find((p) => p.me).name };
    saveGuest(); cleanUrl(); guestHeader();
    apply(d, INV.word);
  });
  $('gjLogin').addEventListener('click', () => window.BlockAuth.require('教室のIDでログインしてね。'));

  // ------------------------------------------------------------ 効果音（/app/sfx.js）
  const sfx = (name) => { if (window.Sfx) window.Sfx.play(name); };
  if (window.Sfx) window.Sfx.bind($('soundBtn'));
  let lastBeep = '';
  function beep(key, name) { if (lastBeep === key) return; lastBeep = key; sfx(name); }

  // ------------------------------------------------------------ ログイン・ロビー
  function onAuth(user) {
    S.user = user;
    $('userName').textContent = user ? (user.role === 'teacher' ? user.name : user.name + ' さん') : '';
    $('logoutBtn').hidden = !user;
    $('logoutBtn').textContent = 'ログアウト';
    if (!user) {
      if (GUEST) { onGuest(); return; }
      if (INV) { showGuest(); return; }
      stopPoll(); ['lobby', 'waiting', 'play', 'guestjoin'].forEach((x) => { $(x).hidden = true; }); $('boot').hidden = false; $('bootMsg').textContent = 'ログインしてね'; return;
    }
    if (GUEST) { GUEST = null; saveGuest(); }
    $('createBox').hidden = user.role !== 'teacher';
    let w = '';
    try { w = sessionStorage.getItem('ok:word') || ''; } catch (e) { w = ''; }
    if (INV) { w = INV.word; cleanUrl(); }
    if (w) enterRoom(w); else toLobby();
  }
  function toLobby(msg) {
    if (isGuest()) { guestLeave(msg); return; }
    S.room = null; S.word = ''; S.rid = '';
    stopPoll();
    try { sessionStorage.removeItem('ok:word'); } catch (e) { /* noop */ }
    $('roomTag').hidden = true;
    $('leaveBtn').hidden = true;
    show('lobby');
    $('joinErr').textContent = msg || '';
    setTimeout(() => $('joinWord').focus(), 30);
  }
  function dice() { const r = (a) => a[Math.floor(Math.random() * a.length)]; $('createWord').value = r(WORDS_A) + r(WORDS_B); }
  $('diceBtn').addEventListener('click', dice);
  $('createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('createWord').value.trim()) dice();
    const btn = $('createForm').querySelector('.primary');
    btn.disabled = true;
    resetRoomState();
    const d = await api('create', { word: $('createWord').value, seconds: Number($('seconds').value), laps: Number($('laps').value), hostPlays: $('hostPlays').checked, chatSince: -1 });
    btn.disabled = false;
    if (!d.ok) { $('createErr').textContent = d.error; return; }
    $('createErr').textContent = '';
    apply(d, $('createWord').value);
  });
  $('createWord').addEventListener('input', () => { $('createErr').textContent = ''; });
  $('joinWord').addEventListener('input', () => { $('joinErr').textContent = ''; });
  $('joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const w = $('joinWord').value.trim();
    if (!w) { $('joinErr').textContent = 'あいことばを入れてね'; return; }
    enterRoom(w);
  });
  function resetRoomState() {
    S.rid = ''; S.round = -1; S.ops = []; S.opsSince = 0; S.strokes = []; S.chatSince = -1; S.chatIds = new Set(); S.syncedRound = -1; S.chatReady = false; S.room = null;
    $('chat').textContent = '';
  }
  async function enterRoom(word) {
    const btn = $('joinForm').querySelector('.primary');
    btn.disabled = true;
    resetRoomState();
    const d = await api('join', { word, chatSince: -1, opsRound: -1, opsSince: 0 });
    btn.disabled = false;
    if (!d.ok) { if (d.status !== 401) toLobby(d.error); return; }
    apply(d, word);
  }
  $('leaveBtn').addEventListener('click', () => toLobby());
  $('logoutBtn').addEventListener('click', () => { if (isGuest()) { guestLeave(); return; } toLobby(); window.BlockAuth.logout(); });

  // ------------------------------------------------------------ 受けとったデータを反映
  function apply(d, word) {
    if (d.now) S.offset = d.now - Date.now();
    const r = d.room;
    if (word) { S.word = word; try { sessionStorage.setItem('ok:word', word); } catch (e) { /* noop */ } }
    if (r.rid !== S.rid) { if (S.rid) { $('chat').textContent = ''; S.chatIds = new Set(); } S.rid = r.rid; S.round = -1; }
    // ラウンドが変わったら、絵をまっさらにする
    if (r.round !== S.round) {
      S.round = r.round; S.ops = []; S.opsSince = 0; S.strokes = []; S.cur = null; S.pend = []; S.queue = []; S.k = 0;
      redraw();
    }
    const fresh = (d.ops || []).filter((x) => x.id > S.opsSince);
    if (fresh.length) {
      S.opsSince = fresh[fresh.length - 1].id;
      fresh.forEach((x) => S.ops.push(x.op));
      if (r.isDrawer && S.syncedRound !== r.round) {
        // 描く人が読みこみなおしたとき：これまでの線から続きを描けるようにする
        rebuildStrokes();
        S.k = S.strokes.reduce((m, s) => Math.max(m, s.k), 0);
        redraw();
      } else if (!r.isDrawer) {
        if (fresh.every((x) => x.op.t === 'l')) fresh.forEach((x) => { const s = addSeg(S.strokes, x.op); drawSeg(s, x.op); });
        else { rebuildStrokes(); redraw(); }
      }
    }
    if (r.isDrawer && S.syncedRound !== r.round && r.phase === 'playing') S.syncedRound = r.round;
    const prev = S.room;
    if (prev && prev.rid === r.rid) {
      if (prev.phase === 'playing' && r.phase === 'ended') sfx('fanfare');
      else if (prev.state === 'drawing' && r.state === 'reveal' && prev.round === r.round) sfx('reveal');
    }
    S.room = r;
    S.ranking = d.ranking || [];
    S.answers = d.answers || null;
    addChat(d.chat || []);
    $('roomTag').hidden = false;
    $('roomTag').textContent = 'あいことば：' + r.word;
    $('leaveBtn').hidden = isGuest();
    render();
    window.Extras.update({ word: r.word, rid: r.rid, phase: r.phase, finished: r.phase === 'ended', isHost: r.isHost, rosterAfter: $('waitPlayers') });
    startPoll();
  }
  function startPoll() {
    const want = S.room && S.room.phase === 'playing' ? POLL_PLAY : POLL_IDLE;
    if (S.poll && S.pollMs === want) return;
    stopPoll();
    S.pollMs = want;
    S.poll = setInterval(async () => {
      if (!S.word || S.inflight) return;
      S.inflight = true;
      const d = await roomApi('state');
      S.inflight = false;
      if (d.ok) apply(d);
      else if (d.status === 404) toLobby('部屋が見つからなくなりました（時間が切れたかもしれません）');
    }, want);
  }
  function stopPoll() { if (S.poll) clearInterval(S.poll); S.poll = 0; if (!S.room) window.Extras.leave(); }

  // ------------------------------------------------------------ 表示
  function render() {
    const r = S.room;
    if (r.phase === 'waiting') return renderWaiting();
    show('play');
    renderScore();
    renderTop();
    renderTools();
    renderHost();
    updateComposer();
    tick();
  }
  function renderWaiting() {
    const r = S.room;
    show('waiting');
    $('waitWord').textContent = r.word;
    const kids = r.players.filter((p) => p.role !== 'teacher' || r.hostPlays).length;
    $('waitSub').textContent = '1ラウンド' + r.seconds + '秒 ・ 参加者' + kids + '人（全員が' + (r.laps || 1) + '回ずつ描きます。全' + kids * (r.laps || 1) + 'ラウンド）';
    const box = $('waitPlayers');
    box.textContent = '';
    r.players.forEach((p) => {
      const c = el('span', 'chip' + (p.me ? ' me' : '') + (p.role === 'teacher' ? ' teacher' : ''));
      c.appendChild(el('span', 'av', (p.name || '?').slice(0, 1)));
      c.appendChild(el('span', '', p.name + (p.role === 'teacher' && p.name !== '先生' ? '（先生）' : '')));
      window.Extras.pill(c, p.title);
      box.appendChild(c);
    });
    $('waitHost').hidden = !r.isHost;
    $('waitMsg').hidden = r.isHost;
    $('inviteBox').hidden = !(r.isHost && r.invite);
    if (r.isHost && r.invite) $('inviteUrl').value = inviteUrl(r);
  }
  $('startBtn').addEventListener('click', async () => {
    $('startBtn').disabled = true;
    $('startBtn').textContent = 'お題を作っています…';
    const d = await roomApi('start');
    $('startBtn').disabled = false;
    $('startBtn').textContent = 'スタート';
    if (!d.ok) { $('waitErr').textContent = d.error; return; }
    $('waitErr').textContent = '';
    apply(d);
  });
  function renderScore() {
    const ol = $('score');
    ol.textContent = '';
    S.ranking.forEach((p) => {
      const li = el('li', (p.me ? 'me ' : '') + (p.rank === 1 && p.score > 0 ? 'r1' : ''));
      li.appendChild(el('span', 'no', String(p.rank)));
      const nm = el('span', 'nm', p.name);
      window.Extras.pill(nm, p.title);
      if (p.drawer && S.room.phase === 'playing') nm.appendChild(el('span', 'badge draw', '描く人'));
      if (p.correct && S.room.phase === 'playing') nm.appendChild(el('span', 'badge ok', '正解'));
      li.appendChild(nm);
      const pt = el('span', 'pt', p.score + '点');
      if (p.gained && S.room.phase === 'playing') pt.appendChild(el('span', 'gain', '+' + p.gained));
      li.appendChild(pt);
      ol.appendChild(li);
    });
  }
  function renderTop() {
    const r = S.room;
    const info = $('roundInfo');
    info.textContent = '';
    if (r.phase === 'ended') { info.appendChild(el('b', '', 'ゲーム終了')); }
    else {
      info.appendChild(document.createTextNode('第' + r.round + ' / ' + r.rounds + 'ラウンド'));
      info.appendChild(el('br'));
      info.appendChild(el('b', '', r.isDrawer ? 'あなた' : r.drawer + 'さん'));
      info.appendChild(document.createTextNode(r.isDrawer ? 'が描く番' : 'が描いています'));
    }
    const box = $('topicBox');
    box.textContent = '';
    box.className = 'topic' + (r.isDrawer ? ' mine' : '');
    if (r.topic) {
      const lbl = r.phase === 'ended' || r.state === 'reveal' ? '答え' : r.isDrawer ? 'お題（あなただけに見えます）' : r.observer ? 'お題（先生）' : '正解！ お題は';
      box.appendChild(el('span', 'lbl', lbl));
      box.appendChild(el('span', 'word', r.topic));
    } else if (r.hidden) {
      // 文字数は見せない。時間の半分をすぎたら最初の1文字だけ出る
      box.appendChild(el('span', 'lbl', 'お題'));
      box.appendChild(el('span', 'mask', r.first ? '「' + r.first + '」ではじまる' : '？？？'));
    }
  }
  function renderHost() {
    const r = S.room;
    $('hostBox').hidden = !r.isHost;
    $('inviteCopy2').hidden = !r.invite || r.phase === 'ended';
    $('skipBtn').hidden = r.phase !== 'playing';
    $('endBtn').hidden = r.phase !== 'playing';
    $('againBtn').hidden = r.phase !== 'ended';
    $('galleryBtn2').hidden = r.phase !== 'ended';
  }
  $('skipBtn').addEventListener('click', async () => { const d = await roomApi('skip'); if (d.ok) apply(d); else $('playErr').textContent = d.error; });
  (function () {
    let t = 0;
    $('endBtn').addEventListener('click', async () => {
      if (Date.now() - t > 3000) { t = Date.now(); $('endBtn').textContent = 'もう一度押すと終わります'; setTimeout(() => { $('endBtn').textContent = 'ゲームを終わる'; }, 3000); return; }
      t = 0; $('endBtn').textContent = 'ゲームを終わる';
      const d = await roomApi('end'); if (d.ok) apply(d); else $('playErr').textContent = d.error;
    });
  })();
  $('againBtn').addEventListener('click', async () => { const d = await roomApi('again'); if (d.ok) apply(d); else $('playErr').textContent = d.error; });

  // 1秒より細かく、タイマーと重ね表示を動かす
  // 重ね表示：中身が変わったときだけ作りなおす（ボタンが押せるように）
  let ovKey = '';
  function setOverlay(key, build) {
    const ov = $('overlay');
    if (key === ovKey) return;
    ovKey = key;
    ov.textContent = '';
    ov.hidden = !build;
    if (build) build(ov);
  }
  // みんなの回答（答え発表・ふり返りで使う）
  function answersEl(list) {
    const box = el('div', 'ans-list');
    list.forEach((a) => {
      const row = el('div', 'ans-row');
      row.appendChild(el('span', 'ans-name', a.name));
      const chips = el('span', 'ans-chips');
      if (!a.guesses.length) chips.appendChild(el('span', 'ans-none', '（回答なし）'));
      a.guesses.forEach((g) => chips.appendChild(el('span', 'ans-chip ' + g.kind, g.text || (g.kind === 'close' ? 'おしい' : g.kind === 'correct' ? '正解' : ''))));
      row.appendChild(chips);
      row.appendChild(el('span', 'ans-pt', a.points ? '+' + a.points : ''));
      box.appendChild(row);
    });
    return box;
  }
  function tick() {
    const r = S.room;
    if (!r || r.phase === 'waiting') return;
    const t = now();
    const timer = $('timer');
    timer.classList.remove('low');
    if (r.phase === 'ended') {
      timer.textContent = '';
      setOverlay('ended:' + S.rid + ':' + S.ranking.map((p) => p.name + p.score).join(','), (ov) => {
        ov.appendChild(el('div', 'big', '結果発表'));
        const pod = el('div', 'podium');
        const top = S.ranking.slice(0, 3);
        [1, 0, 2].forEach((i) => {
          const p = top[i];
          if (!p) return;
          const d = el('div', 'p' + (i + 1));
          d.appendChild(el('span', 'pn', p.rank + '位 ' + p.name));
          d.appendChild(el('span', 'ps', p.score + '点'));
          pod.appendChild(d);
        });
        ov.appendChild(pod);
        ov.appendChild(el('p', 'sub', 'おつかれさまでした！'));
        const gb = el('button', 'primary', 'みんなの絵と回答を見る');
        gb.type = 'button';
        gb.addEventListener('click', openGallery);
        ov.appendChild(gb);
      });
    } else if (r.state === 'drawing' && t < r.roundStart) {
      timer.textContent = fmt(r.seconds * 1000);
      const n = Math.ceil((r.roundStart - t) / 1000);
      setOverlay('ready:' + r.round + ':' + n, (ov) => {
        ov.appendChild(el('div', 'sub', '第' + r.round + 'ラウンド'));
        ov.appendChild(el('div', 'big', r.isDrawer ? 'あなたの番！' : r.drawer + 'さんの番'));
        if (r.isDrawer && r.topic) ov.appendChild(el('div', 'sub', 'お題は「' + r.topic + '」 文字は書かないでね'));
        ov.appendChild(el('div', 'n', String(n)));
      });
      beep('r' + r.round + ':' + n, 'tick');
    } else if (r.state === 'drawing') {
      setOverlay('', null);
      const left = r.roundEnd - t;
      timer.textContent = fmt(left);
      if (left < 10000) timer.classList.add('low');
      if (t - r.roundStart < 1500) beep('g' + r.round, r.isDrawer ? 'myturn' : 'go');
      else if (left <= 5000 && left > 0) beep('l' + r.round + ':' + Math.ceil(left / 1000), 'tick');
    } else if (r.state === 'reveal') {
      timer.textContent = '';
      const ans = S.answers || [];
      setOverlay('reveal:' + r.round + ':' + JSON.stringify(ans).length + ':' + r.nextDrawer, (ov) => {
        ov.appendChild(el('div', 'sub', '答えは'));
        ov.appendChild(el('div', 'big', '「' + (r.topic || '') + '」'));
        if (!ans.some((a) => a.points)) ov.appendChild(el('div', 'sub', 'だれも当てられなかった…'));
        if (ans.length) { ov.appendChild(el('div', 'ans-title', 'みんなの回答')); ov.appendChild(answersEl(ans)); }
        ov.appendChild(el('div', 'sub', r.nextDrawer ? '次は ' + r.nextDrawer + 'さんの番' : 'もうすぐ結果発表'));
      });
    } else setOverlay('', null);
    updateComposer();
    $('stage').classList.toggle('can', canDraw());
    if (!canDraw()) $('brush').hidden = true;
  }
  setInterval(tick, 200);

  // ------------------------------------------------------------ ふり返り（終わったあと：全ラウンドの絵とみんなの回答）
  async function openGallery() {
    const d = await roomApi('gallery');
    if (!d.ok) { $('playErr').textContent = d.error; return; }
    S.gallery = d.rounds;
    S.galPick = 0;
    $('gallery').hidden = false;
    renderGallery();
  }
  function renderGallery() {
    const tabs = $('galTabs');
    tabs.textContent = '';
    S.gallery.forEach((g, i) => {
      const b = el('button', 'wt' + (i === S.galPick ? ' on' : ''));
      b.type = 'button';
      b.appendChild(document.createTextNode('第' + g.round + '回 ' + g.drawer));
      b.addEventListener('click', () => { S.galPick = i; renderGallery(); });
      tabs.appendChild(b);
    });
    const g = S.gallery[S.galPick];
    if (!g) return;
    $('galTopic').textContent = 'お題「' + g.topic + '」 ・ 描いた人：' + g.drawer;
    const ans = $('galAnswers');
    ans.textContent = '';
    ans.appendChild(answersEl(g.answers));
    // 絵を描きなおす
    const c = $('galCanvas');
    const box = c.parentElement;
    const w = Math.max(200, Math.min(box.clientWidth - 24, ((box.clientHeight - 24) * W) / H)) || 600;
    const dpr = window.devicePixelRatio || 1;
    c.style.width = w + 'px';
    c.style.height = (w * H) / W + 'px';
    c.width = Math.round(w * dpr);
    c.height = Math.round(((w * H) / W) * dpr);
    const x = c.getContext('2d');
    const sc = c.width / W;
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    let strokes = [];
    g.ops.forEach((op) => {
      if (op.t === 'clear') strokes = [];
      else if (op.t === 'undo') strokes = strokes.filter((q) => q.k !== op.k);
      else if (op.t === 'l' || op.t === 'f') addSeg(strokes, op);
    });
    strokes.forEach((q) => {
      if (q.f) { if (window.FloodFill) window.FloodFill(x, q.p[0][0] * sc, q.p[0][1] * sc, q.c); return; }
      x.strokeStyle = q.c; x.fillStyle = q.c; x.lineWidth = q.w * sc; x.lineCap = 'round'; x.lineJoin = 'round';
      if (q.p.length === 1) { x.beginPath(); x.arc(q.p[0][0] * sc, q.p[0][1] * sc, (q.w * sc) / 2, 0, Math.PI * 2); x.fill(); return; }
      x.beginPath(); x.moveTo(q.p[0][0] * sc, q.p[0][1] * sc);
      for (let i = 1; i < q.p.length; i++) x.lineTo(q.p[i][0] * sc, q.p[i][1] * sc);
      x.stroke();
    });
  }
  const closeGal = () => { $('gallery').hidden = true; };
  $('galClose').addEventListener('click', closeGal);
  $('gallery').addEventListener('click', (e) => { if (e.target === $('gallery')) closeGal(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGal(); });
  $('galleryBtn2').addEventListener('click', openGallery);

  // ------------------------------------------------------------ チャット
  function addChat(list) {
    const box = $('chat');
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    list.forEach((m) => {
      if (S.chatIds.has(m.id)) return;
      S.chatIds.add(m.id);
      if (S.chatReady && m.kind === 'correct' && !m.mine) sfx('other');
      if (S.chatReady && (m.kind === 'guess' || m.kind === 'close' || m.kind === 'correct')) flowComment(m);
      S.chatSince = Math.max(S.chatSince, m.id);
      let e;
      if (m.kind === 'sys') e = el('div', 'cm sys', m.text);
      else if (m.kind === 'correct') e = el('div', 'cm correct', m.name + ' が正解！ +' + m.points);
      else {
        e = el('div', 'cm ' + m.kind + (m.mine ? ' mine' : ''));
        e.appendChild(el('b', '', m.name));
        e.appendChild(document.createTextNode(m.kind === 'close' ? 'おしい！' : m.text));
      }
      box.appendChild(e);
    });
    if (list.length && (atBottom || list.some((m) => m.mine))) box.scrollTop = box.scrollHeight;
    S.chatReady = true;
  }
  // みんなの回答を、絵の上に右から左へ流す（動画サイトのコメントのように）。正解・おしいは中身を出さない
  const laneUntil = [];
  function flowComment(m) {
    const stage = $('stage');
    const h = stage.clientHeight;
    if (!h) return;
    const text = m.kind === 'correct' ? m.name + ' 正解！' : m.kind === 'close' ? m.name + ' おしい！' : m.text;
    const span = el('span', 'cm-flow ' + m.kind, text);
    const lanes = Math.max(3, Math.floor((h - 60) / 62));
    const t = Date.now();
    let lane = 0;
    for (let i = 0; i < lanes; i++) { if (!laneUntil[i] || laneUntil[i] < t) { lane = i; break; } if (laneUntil[i] < laneUntil[lane]) lane = i; }
    laneUntil[lane] = t + 1800;
    span.style.top = (14 + lane * 62) + 'px';
    span.style.animationDuration = (6 + Math.random() * 1.5) + 's';
    span.addEventListener('animationend', () => span.remove());
    stage.appendChild(span);
  }
  function canGuess() {
    const r = S.room;
    return r && r.phase === 'playing' && r.state === 'drawing' && now() >= r.roundStart && !r.isDrawer && !r.observer && r.myCorrect == null;
  }
  function updateComposer() {
    const r = S.room;
    const ok = canGuess();
    const inp = $('input');
    inp.disabled = !ok;
    $('sendBtn').disabled = !ok;
    let ph = '答えを入力（Enterで送る）';
    if (!r || r.phase !== 'playing') ph = 'ゲームは終わりました';
    else if (r.observer) ph = '先生は見守り中です';
    else if (r.isDrawer) ph = 'あなたは描く番です';
    else if (r.myCorrect != null) ph = '正解！ ほかの人を待とう';
    else if (r.state !== 'drawing' || now() < r.roundStart) ph = 'ラウンドの開始を待っています';
    if (inp.placeholder !== ph) inp.placeholder = ph;
    $('chatHint').textContent = r && r.phase === 'playing' ? '正解 ' + r.correctCount + '人' : '';
  }
  let wasDisabled = true;
  setInterval(() => { const d = $('input').disabled; if (wasDisabled && !d) $('input').focus(); wasDisabled = d; }, 300);
  $('composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canGuess()) return;
    const inp = $('input');
    const text = inp.value.trim();
    if (!text) return;
    inp.value = '';
    const d = await roomApi('guess', { text });
    if (!d.ok) { $('playErr').textContent = d.error; return; }
    $('playErr').textContent = '';
    if (d.result === 'correct') { toast('正解！ +' + d.room.myCorrect); confetti(40); sfx('correct'); }
    else if (d.result === 'close') { toast('おしい！', 'close'); sfx('close'); }
    else sfx('send');
    apply(d);
    inp.focus();
  });

  // ------------------------------------------------------------ キャンバス
  const cv = $('canvas');
  const ctx = cv.getContext('2d');
  let scale = 1;
  function fit() {
    const st = $('stage');
    const aw = st.clientWidth - 20;
    const ah = st.clientHeight - 20;
    if (aw <= 0 || ah <= 0) return;
    const w = Math.min(aw, (ah * W) / H);
    const h = (w * H) / W;
    const dpr = window.devicePixelRatio || 1;
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    scale = cv.width / W;
    redraw();
  }
  new ResizeObserver(fit).observe($('stage'));
  function addSeg(list, op) {
    if (op.t === 'f') { const f = { k: op.k, c: op.c, w: 1, f: 1, p: [op.p[0]] }; list.push(f); return f; }
    let s = list.length && list[list.length - 1].k === op.k ? list[list.length - 1] : list.find((x) => x.k === op.k);
    if (!s) { s = { k: op.k, c: op.c, w: op.w, p: [] }; list.push(s); }
    op.p.forEach((q) => { const l = s.p[s.p.length - 1]; if (!l || l[0] !== q[0] || l[1] !== q[1]) s.p.push(q); });
    return s;
  }
  function rebuildStrokes() {
    S.strokes = [];
    S.ops.forEach((op) => {
      if (op.t === 'clear') S.strokes = [];
      else if (op.t === 'undo') S.strokes = S.strokes.filter((x) => x.k !== op.k);
      else if (op.t === 'l' || op.t === 'f') addSeg(S.strokes, op);
    });
  }
  function drawStroke(s) {
    if (s.f) { if (window.FloodFill) window.FloodFill(ctx, s.p[0][0] * scale, s.p[0][1] * scale, s.c); return; }
    line(s.c, s.w, s.p);
  }
  function line(c, w, pts) {
    ctx.strokeStyle = c;
    ctx.fillStyle = c;
    ctx.lineWidth = w * scale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (pts.length === 1) { ctx.beginPath(); ctx.arc(pts[0][0] * scale, pts[0][1] * scale, (w * scale) / 2, 0, Math.PI * 2); ctx.fill(); return; }
    ctx.beginPath();
    ctx.moveTo(pts[0][0] * scale, pts[0][1] * scale);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * scale, pts[i][1] * scale);
    ctx.stroke();
  }
  function redraw() {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, cv.width, cv.height);
    S.strokes.forEach(drawStroke);
  }
  // 新しく届いた線だけ描く（送るときに前の点をふくめているので、そのままつながる）
  function drawSeg(s, op) { line(s.c, s.w, op.p); }

  // 描く人の入力
  function canDraw() {
    const r = S.room;
    return !!r && r.phase === 'playing' && r.state === 'drawing' && r.isDrawer && now() >= r.roundStart - 300 && now() < r.roundEnd;
  }
  function pos(e) {
    const rect = cv.getBoundingClientRect();
    return [Math.round(((e.clientX - rect.left) / rect.width) * W), Math.round(((e.clientY - rect.top) / rect.height) * H)].map((v, i) => Math.max(0, Math.min(i ? H : W, v)));
  }
  // ペン・消しゴムの太さ（消しゴムはペンの2.5倍、最低16）
  const penWidth = () => (S.eraser ? Math.max(16, Math.round(S.width * 2.5)) : S.width);
  // 描く場所：キャンバスのまわりの余白から描きはじめても、キャンバスのはしに描けるようにする（ステージ全体で受けとる）
  const stage = $('stage');
  const brush = $('brush');
  function showBrush(e) {
    if (!canDraw() || S.fill) { brush.hidden = true; return; }
    const sr = stage.getBoundingClientRect();
    const cr = cv.getBoundingClientRect();
    const size = Math.max(6, (penWidth() * cr.width) / W);
    const x = Math.max(cr.left, Math.min(cr.right, e.clientX));
    const y = Math.max(cr.top, Math.min(cr.bottom, e.clientY));
    brush.hidden = false;
    brush.classList.toggle('erase', S.eraser);
    brush.style.width = brush.style.height = size + 'px';
    brush.style.left = (x - sr.left) + 'px';
    brush.style.top = (y - sr.top) + 'px';
  }
  stage.addEventListener('pointerdown', (e) => {
    if (!canDraw()) return;
    const p = pos(e);
    if (S.fill) {
      // 塗りつぶし：その場で塗って、ほかの人にも同じ点と色を送る
      const f = { k: ++S.k, c: S.color, w: 1, f: 1, p: [p] };
      S.strokes.push(f);
      drawStroke(f);
      S.queue.push({ t: 'f', k: f.k, c: f.c, p: [p] });
      send();
      return;
    }
    stage.setPointerCapture(e.pointerId);
    S.cur = { k: ++S.k, c: S.eraser ? '#ffffff' : S.color, w: penWidth(), p: [p] };
    S.strokes.push(S.cur);
    S.pend = [p];
    S.lastSent = null;
    line(S.cur.c, S.cur.w, [p]);
    showBrush(e);
  });
  stage.addEventListener('pointermove', (e) => {
    showBrush(e);
    if (!S.cur) return;
    if (!canDraw()) { endStroke(); return; }
    const p = pos(e);
    const l = S.cur.p[S.cur.p.length - 1];
    if (Math.abs(p[0] - l[0]) + Math.abs(p[1] - l[1]) < 3) return;
    S.cur.p.push(p);
    S.pend.push(p);
    line(S.cur.c, S.cur.w, [l, p]);
  });
  stage.addEventListener('pointerleave', () => { if (!S.cur) brush.hidden = true; });
  function endStroke() { if (!S.cur) return; flush(); S.cur = null; }
  stage.addEventListener('pointerup', endStroke);
  stage.addEventListener('pointercancel', endStroke);
  function flush() {
    if (S.cur && S.pend.length) {
      const pts = S.lastSent ? [S.lastSent].concat(S.pend) : S.pend.slice();
      // 長い線は分けて送る
      for (let i = 0; i < pts.length; i += 250) S.queue.push({ t: 'l', k: S.cur.k, c: S.cur.c, w: S.cur.w, p: pts.slice(Math.max(0, i - 1), i + 250) });
      S.lastSent = S.pend[S.pend.length - 1];
      S.pend = [];
    }
    send();
  }
  setInterval(flush, 250);
  async function send() {
    if (S.sending || !S.queue.length || !S.room) return;
    S.sending = true;
    const ops = S.queue.splice(0, 60);
    const d = await api('draw', { word: S.word, ops });
    S.sending = false;
    if (!d.ok && !/描けません|番ではありません/.test(d.error || '')) S.queue.unshift(...ops);
    if (S.queue.length) setTimeout(send, 100);
  }

  // 道具
  COLORS.forEach((c, i) => {
    const b = el('button', 'sw' + (i === 0 ? ' on' : ''));
    b.type = 'button';
    b.style.background = c;
    b.title = '色';
    b.addEventListener('click', () => { S.color = c; S.eraser = false; renderTools(); });
    $('colors').appendChild(b);
  });
  WIDTHS.forEach((w) => {
    const b = el('button', 'wd');
    b.type = 'button';
    b.title = '太さ';
    const dot = el('i');
    dot.style.width = dot.style.height = Math.min(24, w + 2) + 'px';
    b.appendChild(dot);
    b.addEventListener('click', () => { S.width = w; renderTools(); });
    $('widths').appendChild(b);
  });
  $('eraser').addEventListener('click', () => { S.eraser = !S.eraser; if (S.eraser) S.fill = false; renderTools(); });
  $('fillBtn').addEventListener('click', () => { S.fill = !S.fill; if (S.fill) S.eraser = false; renderTools(); });
  $('undoBtn').addEventListener('click', () => {
    if (!canDraw() || !S.strokes.length) return;
    endStroke();
    const s = S.strokes.pop();
    S.queue.push({ t: 'undo', k: s.k });
    redraw(); send();
  });
  $('clearBtn').addEventListener('click', () => {
    if (!canDraw() || !S.strokes.length) return;
    endStroke();
    S.strokes = [];
    S.queue.push({ t: 'clear' });
    redraw(); send();
  });
  function renderTools() {
    const r = S.room;
    $('tools').hidden = !(r && r.phase === 'playing' && r.isDrawer);
    [...$('colors').children].forEach((b, i) => b.classList.toggle('on', !S.eraser && COLORS[i] === S.color));
    [...$('widths').children].forEach((b, i) => {
      b.classList.toggle('on', WIDTHS[i] === S.width);
      const sz = S.eraser ? Math.max(16, Math.round(WIDTHS[i] * 2.5)) : WIDTHS[i];
      const dot = b.firstChild;
      dot.style.width = dot.style.height = Math.min(30, sz + 2) + 'px';
      dot.classList.toggle('erase', S.eraser);
    });
    $('eraser').classList.toggle('on', S.eraser);
    $('fillBtn').classList.toggle('on', S.fill);
    $('stage').classList.toggle('fillmode', S.fill);
  }

  // ------------------------------------------------------------ はじめ
  window.Extras.init({ game: 'oekaki', guest: () => (GUEST ? GUEST.token : ''), confetti });
  window.addEventListener('blockai-auth', (e) => onAuth(e.detail && e.detail.user));
  window.BlockAuth.ready.then(() => {
    if (!window.BlockAuth.enabled) { $('bootMsg').textContent = 'ログインのしくみが設定されていないため、使えません（先生に連絡してね）'; return; }
    const u = window.BlockAuth.user();
    if (u && !S.user) onAuth(u);
    else if (!u && GUEST) onGuest();
    else if (!u && INV) showGuest();
  });
})();
