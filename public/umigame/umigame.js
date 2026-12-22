/* ウミガメのスープ タイムアタック（画面）
 *  - ログインは /app/login.js（Scratchの拡張機能・ポータルと同じ教室のID）。ログインしていないと使えない
 *  - サーバーは /api/umigame。真相・ヒントの中身・かけらはサーバーだけが持つ
 *  - 部屋の様子は2秒ごとに読みなおす（質問の記録・知らせは、前回より新しい分だけもらう）
 *  - 個人戦とチーム対抗。チーム対抗では、チームの仲間の質問と答えも見える。先生は見守り
 *  - 進み具合の知らせは、画面の右から左へ流す
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const POLL = 2000;
  const WORDS_A = ['ふしぎな', 'しずかな', 'まよなかの', 'ひかる', 'ねむれる', 'なぞの', 'あおい', 'とおくの', 'ちいさな', 'ふるい'];
  const WORDS_B = ['うみがめ', 'とうだい', 'かいがら', 'くじら', 'いかり', 'さんご', 'ふなで', 'しんじゅ', 'ほしぞら', 'らしんばん'];
  const STAMP = { 'はい': 'yes', 'いいえ': 'no', '関係ありません': 'na', '部分的にはい': 'part', '答えられません': 'cant' };
  const TEAM_COLORS = ['#0E7490', '#1D4ED8', '#B42318', '#C2410C', '#334155', '#BE185D'];

  const S = {
    user: null, word: '', room: null, offset: 0, rid: '', log: [], since: 0, ev: null, feed: [],
    pending: null, mode: 'ask', busy: false, problems: [], pick: '', createMode: 'solo', poll: 0, polling: false,
    flags: { hideResult: false, shownCount: false, seenHints: [], cheered: false }, hintArmed: 0
  };

  // ------------------------------------------------------------ 招待リンク（ログインなしのゲスト）
  //  ?join=あいことば&key=招待キー で開いた人は、ニックネームだけで参加できる。ゲストのトークンはこのタブにだけ残す
  const GKEY = 'ug:guest';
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
    S.rid = ''; S.ev = null;
    const d = await api('guestJoin', { word: INV.word, key: INV.key, name, since: 0, evSince: -1 });
    btn.disabled = false;
    if (!d.ok) { $('gjErr').textContent = d.error; return; }
    GUEST = { token: d.guest, word: INV.word, key: INV.key, name: d.room.players.find((p) => p.me).name };
    saveGuest(); cleanUrl(); guestHeader();
    applyRoom(d, INV.word);
  });
  $('gjLogin').addEventListener('click', () => window.BlockAuth.require('教室のIDでログインしてね。'));

  // ------------------------------------------------------------ 効果音（/app/sfx.js）
  const sfx = (name) => { if (window.Sfx) window.Sfx.play(name); };
  function answerSound(x, soft) {
    if (soft) { sfx('neutral'); return; }
    sfx(x.answer === 'はい' || x.answer === '部分的にはい' ? 'yes' : x.answer === 'いいえ' ? 'no' : 'neutral');
    if (x.important) setTimeout(() => sfx('important'), 160);
  }
  if (window.Sfx) window.Sfx.bind($('soundBtn'));

  // ------------------------------------------------------------ 共通
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id) { ['lobby', 'waiting', 'play', 'guestjoin'].forEach((x) => { $(x).hidden = x !== id; }); $('boot').hidden = true; }
  const now = () => Date.now() + S.offset;
  function fmt(ms, tenth) {
    ms = Math.max(0, ms);
    const t = Math.floor(ms / 1000);
    const s = String(t % 60).padStart(2, '0');
    return tenth ? `${Math.floor(t / 60)}:${s}.${Math.floor((ms % 1000) / 100)}` : `${Math.floor(t / 60)}:${s}`;
  }
  function levelEl(n) {
    const box = el('span', 'lv');
    box.title = 'むずかしさ ' + n;
    for (let i = 1; i <= 4; i++) box.appendChild(el('i', i <= n ? 'on' : ''));
    return box;
  }
  const label = (p) => p.name + (p.role === 'teacher' && p.name !== '先生' ? '（先生）' : '');
  async function api(action, data) {
    const token = window.BlockAuth && window.BlockAuth.token();
    let r;
    try {
      r = await fetch('/api/umigame', {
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
  // 部屋の操作：新しい記録・知らせのところから受けとる
  function roomApi(action, data) {
    const r = S.room;
    const feedNeeded = r && r.isHost && r.mode === 'team';
    return api(action, Object.assign({ word: S.word, rid: S.rid, since: S.since, evSince: S.ev == null ? (feedNeeded ? 0 : -1) : S.ev }, data || {}));
  }

  // ------------------------------------------------------------ ログイン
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
    if (user.role === 'teacher' && !S.problems.length) loadProblems();
    let w = '';
    try { w = sessionStorage.getItem('ug:word') || ''; } catch (e) { w = ''; }
    if (INV) { w = INV.word; cleanUrl(); }
    if (w) enterRoom(w); else toLobby();
  }

  // ------------------------------------------------------------ ロビー
  function toLobby(msg) {
    if (isGuest()) { guestLeave(msg); return; }
    S.room = null; S.word = ''; S.rid = '';
    stopPoll();
    try { sessionStorage.removeItem('ug:word'); } catch (e) { /* noop */ }
    $('roomTag').hidden = true;
    $('leaveBtn').hidden = true;
    $('count').hidden = true;
    show('lobby');
    $('joinErr').textContent = msg || '';
    setTimeout(() => $('joinWord').focus(), 30);
  }
  // ------------------------------------------------------------ 問題えらび（先生）
  const AUTO_OF = { '': 'auto', 'カード': 'auto:card', '定番': 'auto:classic', new: 'auto' };
  S.pset = '';
  S.pq = '';
  async function loadProblems() {
    const d = await api('problems');
    if (!d.ok) return;
    S.problems = d.problems;
    if (!S.pick) S.pick = 'auto';
    renderProblems();
    const sets = [...new Set(S.problems.map((p) => p.set))];
    [$('waitSelect'), $('nextSelect')].forEach((sel) => {
      sel.textContent = '';
      const first = el('option', '', '問題をえらぶ'); first.value = ''; sel.appendChild(first);
      [['auto', 'おまかせ（まだやっていない問題）']].concat(sets.includes('カード') ? [['auto:card', 'おまかせ（カードから）']] : []).forEach(([v, t]) => { const o = el('option', '', t); o.value = v; sel.appendChild(o); });
      sets.forEach((set) => {
        const g = document.createElement('optgroup');
        g.label = set;
        S.problems.filter((p) => p.set === set).forEach((p) => { const o = el('option', '', (p.no ? p.no + '. ' : '') + p.title + (p.played ? '（済' + p.played + '人）' : '') + (p.kids === false ? '［大人向け］' : '')); o.value = p.id; g.appendChild(o); });
        sel.appendChild(g);
      });
    });
  }
  function pmatch(p) {
    if (S.pset === 'new' && p.played) return false;
    if (S.pset && S.pset !== 'new' && p.set !== S.pset) return false;
    const q = S.pq.trim();
    return !q || p.title.includes(q) || String(p.no || '') === q || (p.story || '').includes(q);
  }
  function renderProblems() {
    const box = $('problemList');
    box.textContent = '';
    // おまかせ
    const av = AUTO_OF[S.pset] || 'auto';
    if (String(S.pick).startsWith('auto')) S.pick = av;
    const a = el('button', 'pcard auto' + (S.pick === av ? ' on' : ''));
    a.type = 'button';
    a.appendChild(el('span', 't', 'おまかせ' + (S.pset === 'カード' ? '（カード）' : S.pset === '定番' ? '（定番）' : '')));
    a.appendChild(el('span', 's', 'スタートのときに、参加している人がまだやっていない問題を自動でえらびます（大人向けの問題はえらびません）。'));
    a.addEventListener('click', () => { S.pick = av; renderProblems(); });
    box.appendChild(a);
    S.problems.filter(pmatch).forEach((p) => {
      const b = el('button', 'pcard' + (p.id === S.pick ? ' on' : ''));
      b.type = 'button';
      const meta = el('span', 'meta');
      meta.appendChild(levelEl(p.level));
      meta.appendChild(el('span', 'b', p.set + (p.no ? ' No.' + p.no : '')));
      if (p.minutes) meta.appendChild(el('span', '', '目安' + p.minutes + '分'));
      meta.appendChild(el('span', 'b ' + (p.played ? 'done' : 'new'), p.played ? '出題済み ' + p.played + '人' : 'まだ出していない'));
      if (p.kids === false) meta.appendChild(el('span', 'b adult', '大人向け'));
      b.appendChild(meta);
      b.appendChild(el('span', 't', p.title));
      b.appendChild(el('span', 's', p.story));
      b.addEventListener('click', () => { S.pick = p.id; renderProblems(); });
      box.appendChild(b);
    });
  }
  $('pFilter').querySelectorAll('.wt').forEach((b) => b.addEventListener('click', () => {
    S.pset = b.dataset.set;
    $('pFilter').querySelectorAll('.wt').forEach((x) => x.classList.toggle('on', x === b));
    renderProblems();
  }));
  $('pSearch').addEventListener('input', () => { S.pq = $('pSearch').value; renderProblems(); });
  // 問題ファイル（JSON）を読みこむ
  $('importBtn').addEventListener('click', () => $('importFile').click());
  $('importFile').addEventListener('change', async () => {
    const f = $('importFile').files[0];
    $('importFile').value = '';
    if (!f) return;
    const msg = $('importMsg');
    msg.hidden = false;
    msg.textContent = '読みこみ中…';
    let list;
    try { const j = JSON.parse(await f.text()); list = Array.isArray(j) ? j : j.problems; } catch (e) { list = null; }
    if (!Array.isArray(list)) { msg.textContent = '問題ファイルの形がちがいます（JSONファイルをえらんでね）'; return; }
    const d = await api('importProblems', { problems: list });
    if (!d.ok) { msg.textContent = d.error; return; }
    msg.textContent = d.added + '問を読みこみました' + (d.skipped ? '（' + d.skipped + '問は形がちがうので、とばしました）' : '') + '。';
    S.problems = [];
    loadProblems();
  });

  // ------------------------------------------------------------ 出題の記録（先生）
  const H = { data: null, view: 'problem' };
  const day = (t) => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); };
  $('histBtn').addEventListener('click', openHist);
  $('histClose').addEventListener('click', () => { $('hist').hidden = true; });
  $('hist').addEventListener('click', (e) => { if (e.target === $('hist')) $('hist').hidden = true; });
  document.querySelectorAll('.hist-tabs .wt').forEach((b) => b.addEventListener('click', () => {
    H.view = b.dataset.view;
    document.querySelectorAll('.hist-tabs .wt').forEach((x) => x.classList.toggle('on', x === b));
    renderHist();
  }));
  $('histSearch').addEventListener('input', renderHist);
  async function openHist() {
    $('hist').hidden = false;
    $('histBody').innerHTML = '<p class="hint">読みこみ中…</p>';
    const d = await api('history');
    if (!d.ok) { $('histBody').textContent = ''; $('histBody').appendChild(el('p', 'err', d.error)); return; }
    H.data = d;
    renderHist();
  }
  function chip(text, sub, rec) {
    const c = el('span', 'hchip');
    c.appendChild(el('span', '', text));
    c.appendChild(el('small', '', sub));
    const x = el('button', '', '×');
    x.type = 'button';
    x.title = 'この記録を消す';
    x.addEventListener('click', async () => {
      if (x.dataset.armed !== '1') { x.dataset.armed = '1'; x.textContent = '消す？'; setTimeout(() => { x.dataset.armed = ''; x.textContent = '×'; }, 3000); return; }
      const d = await api('unplay', { rec });
      if (d.ok) { await openHist(); S.problems = []; loadProblems(); }
    });
    c.appendChild(x);
    return c;
  }
  function renderHist() {
    const d = H.data;
    if (!d) return;
    const q = $('histSearch').value.trim();
    const box = $('histBody');
    box.textContent = '';
    if (H.view === 'problem') {
      const used = d.problems.filter((p) => p.players.length).length;
      $('histSum').textContent = '全' + d.total + '問のうち ' + used + '問を出題';
      const last = (p) => (p.players.length ? Math.max(...p.players.map((x) => x.at)) : 0);
      d.problems.slice().sort((x, y) => last(y) - last(x)).filter((p) => !q || p.title.includes(q) || String(p.no) === q || p.players.some((x) => x.name.includes(q))).forEach((p) => {
        const r = el('div', 'hrow' + (p.players.length ? '' : ' zero'));
        const h = el('div', 'h', (p.no ? p.no + '. ' : '') + p.title);
        h.appendChild(el('small', '', p.set + '・' + (p.players.length ? p.players.length + '人がやった' : 'まだ出していない') + (p.kids ? '' : '・大人向け')));
        r.appendChild(h);
        const cs = el('div', 'hchips');
        p.players.forEach((x) => cs.appendChild(chip(x.name, day(x.at), x.rec)));
        r.appendChild(cs);
        box.appendChild(r);
      });
    } else {
      $('histSum').textContent = d.people.length + '人の記録';
      if (!d.people.length) box.appendChild(el('p', 'hint', 'まだ記録がありません。'));
      d.people.filter((x) => !q || x.name.includes(q) || x.items.some((i) => i.title.includes(q))).forEach((x) => {
        const r = el('div', 'hrow');
        const h = el('div', 'h', x.name + (x.guest ? '（ゲスト）' : ''));
        h.appendChild(el('small', '', x.items.length + '問やった・まだ ' + Math.max(0, d.total - new Set(x.items.map((i) => i.id)).size) + '問'));
        r.appendChild(h);
        const cs = el('div', 'hchips');
        x.items.forEach((i) => cs.appendChild(chip(i.title, day(i.at), i.rec)));
        r.appendChild(cs);
        box.appendChild(r);
      });
    }
  }
  document.querySelectorAll('.seg-b').forEach((b) => b.addEventListener('click', () => {
    S.createMode = b.dataset.mode;
    document.querySelectorAll('.seg-b').forEach((x) => x.classList.toggle('on', x === b));
    $('teamCountBox').hidden = S.createMode !== 'team';
    updateModeNote();
    $('hostPlaysBox').hidden = S.createMode !== 'team';
  }));
  function updateModeNote() {
    const one = $('teamCount').value === '1';
    $('modeNote').textContent = S.createMode !== 'team' ? 'ひとりずつ質問して、正解までのタイムで勝負'
      : one ? '全員で1つのチーム。みんなの質問と答えを共有して、協力して真相を当てる'
        : 'スタートのときに自動でチーム分け。チームで質問と答えを共有して、チームのタイムで勝負';
  }
  $('teamCount').addEventListener('change', updateModeNote);
  function dice() {
    const r = (a) => a[Math.floor(Math.random() * a.length)];
    $('createWord').value = r(WORDS_A) + r(WORDS_B);
  }
  $('diceBtn').addEventListener('click', dice);
  $('createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('createWord').value.trim()) dice();
    const btn = $('createForm').querySelector('.primary');
    btn.disabled = true;
    const tv = timeVals($('createTime'));
    const d = await api('create', Object.assign({ word: $('createWord').value, problemId: S.pick, mode: S.createMode, teams: Number($('teamCount').value), hostPlays: S.createMode === 'team' && $('hostPlays').checked, evSince: 0 }, tv));
    btn.disabled = false;
    if (!d.ok) { $('createErr').textContent = d.error; return; }
    $('createErr').textContent = '';
    applyRoom(d, $('createWord').value);
  });
  $('createWord').addEventListener('input', () => { $('createErr').textContent = ''; });
  $('joinWord').addEventListener('input', () => { $('joinErr').textContent = ''; });
  $('joinForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const w = $('joinWord').value.trim();
    if (!w) { $('joinErr').textContent = 'あいことばを入れてね'; return; }
    enterRoom(w);
  });

  // ------------------------------------------------------------ 時間制限とヒントの自動送信
  function timeVals(box) {
    const o = {};
    box.querySelectorAll('select').forEach((sel) => { o[sel.dataset.k] = sel.dataset.k === 'autoHint' ? sel.value === '1' : Number(sel.value); });
    return o;
  }
  const mins = (sec) => (sec % 60 ? Math.floor(sec / 60) + '分' + (sec % 60) + '秒' : sec / 60 + '分');
  function timeText(r) {
    const a = [];
    a.push(r.limitSec ? 'スタートから' + mins(r.limitSec) : 'スタートからの制限なし');
    if (r.afterSec) a.push('最初の正解から' + mins(r.afterSec));
    return a.join('・') + (r.limitSec && r.afterSec ? '（早い方）' : '') + '　ヒント：' + (r.autoHint ? '自動' : '先生が送る');
  }
  $('waitTime').querySelectorAll('select').forEach((sel) => sel.addEventListener('change', async () => {
    const d = await api('timing', Object.assign({ word: S.room.word }, timeVals($('waitTime'))));
    if (d.ok) applyRoom(d); else $('waitErr').textContent = d.error;
  }));
  $('autoHintChk').addEventListener('change', async () => {
    const d = await api('timing', { word: S.room.word, autoHint: $('autoHintChk').checked });
    if (d.ok) applyRoom(d);
  });

  // ------------------------------------------------------------ 部屋
  async function enterRoom(word) {
    const btn = $('joinForm').querySelector('.primary');
    btn.disabled = true;
    S.rid = ''; S.ev = null;
    const d = await api('join', { word, since: 0, evSince: -1 });
    btn.disabled = false;
    if (!d.ok) { if (d.status !== 401) toLobby(d.error); return; }
    applyRoom(d, word);
  }
  function loadFlags() {
    S.flags = { hideResult: false, shownCount: false, seenHints: [], cheered: false };
    try { const raw = sessionStorage.getItem('ug:f:' + S.rid); if (raw) Object.assign(S.flags, JSON.parse(raw)); } catch (e) { /* noop */ }
  }
  function saveFlags() { try { sessionStorage.setItem('ug:f:' + S.rid, JSON.stringify(S.flags)); } catch (e) { /* noop */ } }
  function applyRoom(d, word) {
    if (d.now) S.offset = d.now - Date.now();
    const room = d.room;
    if (word) { S.word = word; try { sessionStorage.setItem('ug:word', word); } catch (e) { /* noop */ } }
    if (room.rid !== S.rid) {
      // 新しい問題：記録をリセット（部屋の中で問題が変わったときは、知らせも最初から）
      const changed = !!S.rid;
      S.rid = room.rid; S.log = []; S.since = 0; S.feed = []; S.pending = null; S.logReady = false;
      S.ev = changed ? 0 : S.ev;
      loadFlags(); setMode('ask');
      if (changed) { applyLogs(d, true); }
    }
    applyLogs(d);
    if (S.room && S.room.rid === room.rid && !S.room.allDone && room.allDone && room.phase === 'playing') toast('全員正解！ みんなの質問と答えが見られるよ');
    S.room = room;
    $('roomTag').hidden = false;
    $('roomTag').textContent = 'あいことば：' + room.word;
    $('leaveBtn').hidden = isGuest();
    render();
    window.Extras.update({ word: room.word, rid: room.rid, phase: room.phase, finished: room.phase === 'ended' || room.allDone, isHost: room.isHost, rosterAfter: $('waitPlayers') });
    startPoll();
  }
  function applyLogs(d, skip) {
    if (skip) return;
    const added = (d.log || []).filter((x) => !S.log.some((y) => y.id === x.id));
    added.forEach((x) => S.log.push(x));
    if (S.logReady && added.some((x) => !x.mine)) sfx('neutral');
    S.logReady = true;
    S.log.sort((a, b) => a.id - b.id);
    if (S.log.length) S.since = S.log[S.log.length - 1].id;
    const evs = d.events || [];
    const fresh = S.ev == null ? [] : evs.filter((e) => e.id > S.ev);
    fresh.forEach((e) => { S.feed.push(e); flow(e); });
    S.ev = Math.max(S.ev == null ? 0 : S.ev, d.evMax || 0, ...evs.map((e) => e.id));
  }
  function startPoll() {
    if (S.poll) return;
    S.poll = setInterval(async () => {
      if (!S.word || S.polling) return;
      S.polling = true;
      const d = await roomApi('state');
      S.polling = false;
      if (d.ok) applyRoom(d);
      else if (d.status === 404) toLobby('部屋が見つからなくなりました（時間が切れたかもしれません）');
    }, POLL);
  }
  function stopPoll() { if (S.poll) clearInterval(S.poll); S.poll = 0; if (!S.room) window.Extras.leave(); }
  $('leaveBtn').addEventListener('click', () => toLobby());
  $('logoutBtn').addEventListener('click', () => { if (isGuest()) { guestLeave(); return; } toLobby(); window.BlockAuth.logout(); });

  // ------------------------------------------------------------ 表示
  function render() {
    const r = S.room;
    if (!r) return;
    if (r.phase === 'waiting') return renderWaiting();
    renderPlay();
  }
  function chipEl(p) {
    const c = el('span', 'chip' + (p.me ? ' me' : '') + (p.role === 'teacher' ? ' teacher' : ''));
    c.appendChild(el('span', 'av', (p.name || '?').slice(0, 1)));
    c.appendChild(el('span', '', label(p)));
    window.Extras.pill(c, p.title);
    return c;
  }
  function renderWaiting() {
    const r = S.room;
    show('waiting');
    $('count').hidden = true;
    $('waitWord').textContent = r.word;
    $('waitLevel').replaceWith(Object.assign(levelEl(r.problem.level), { id: 'waitLevel' }));
    $('waitTitle').textContent = '問題：' + r.problem.title;
    const pw = $('waitPlayed');
    pw.hidden = !(r.isHost && r.playedBy && r.playedBy.length);
    if (!pw.hidden) pw.textContent = 'この問題をやったことがある人：' + r.playedBy.join('、') + '（「おまかせ」にすると、まだやっていない問題をえらびます）';
    $('waitTimeText').textContent = '時間：' + timeText(r);
    $('waitTimeText').hidden = r.isHost;
    const wt = $('waitTime');
    if (!wt.contains(document.activeElement)) {
      wt.querySelector('[data-k=limitSec]').value = String(r.limitSec);
      wt.querySelector('[data-k=afterSec]').value = String(r.afterSec);
      wt.querySelector('[data-k=autoHint]').value = r.autoHint ? '1' : '0';
    }
    $('waitMode').textContent = r.mode === 'team' ? (r.teams === 1 ? 'みんなで協力' : r.teams + 'チーム対抗') : '個人戦';
    const box = $('waitPlayers');
    box.textContent = '';
    r.players.forEach((p) => box.appendChild(chipEl(p)));
    $('waitHost').hidden = !r.isHost;
    $('waitMsg').hidden = r.isHost;
    $('inviteBox').hidden = !(r.isHost && r.invite);
    if (r.isHost && r.invite) $('inviteUrl').value = inviteUrl(r);
    $('waitMsg').lastChild.textContent = r.mode === 'team' ? '先生の合図を待っています…（スタートのときにチームが決まります）' : '先生の合図を待っています…';
  }
  $('startBtn').addEventListener('click', async () => {
    $('startBtn').disabled = true;
    const d = await roomApi('start');
    $('startBtn').disabled = false;
    if (!d.ok) { $('waitErr').textContent = d.error; return; }
    $('waitErr').textContent = '';
    applyRoom(d);
    loadProblems(); // 出題済みの人数を新しくする
  });
  async function changeProblem(sel, errBox) {
    if (!sel.value) { errBox.textContent = '問題をえらんでね'; return; }
    const d = await roomApi('next', { problemId: sel.value });
    if (!d.ok) { errBox.textContent = d.error; return; }
    errBox.textContent = '';
    applyRoom(d);
  }
  $('waitChange').addEventListener('click', () => changeProblem($('waitSelect'), $('waitErr')));
  $('nextBtn').addEventListener('click', () => changeProblem($('nextSelect'), $('playErr')));
  // 確認は画面の中で行う：1回目で文字が変わり、3秒以内にもう1回押すと実行
  function armed(btn, text, armedText, fn) {
    let t = 0;
    btn.addEventListener('click', () => {
      if (Date.now() - t < 3000) { t = 0; btn.textContent = text; fn(); return; }
      t = Date.now();
      btn.textContent = armedText;
      setTimeout(() => { if (t && Date.now() - t >= 3000) { t = 0; btn.textContent = text; } }, 3100);
    });
  }
  armed($('endBtn'), '終わりにして真相を見せる', 'もう一度押すと終わります', async () => {
    const d = await roomApi('end');
    if (!d.ok) { $('playErr').textContent = d.error; return; }
    applyRoom(d);
  });

  function renderPlay() {
    const r = S.room;
    show('play');
    $('pLevel').replaceWith(Object.assign(levelEl(r.problem.level), { id: 'pLevel' }));
    $('pTitle').textContent = r.problem.title;
    $('pStory').textContent = r.problem.story || '';
    $('hostBox').hidden = !r.isHost;
    $('inviteCopy2').hidden = !r.invite || r.phase === 'ended';
    $('allLogBtn2').hidden = !r.canSeeAll;
    $('endBtn').hidden = r.phase !== 'playing';
    $('nextBox').hidden = r.phase !== 'ended';
    renderTeamBand();
    renderRank();
    renderHints();
    renderHostHints();
    renderLog();
    renderResult();
    updateComposer();
    tick();
  }
  function myTeamEntry() {
    const r = S.room;
    return r.mode === 'team' ? r.ranking.find((x) => x.me) : null;
  }
  function renderTeamBand() {
    const r = S.room;
    const t = myTeamEntry();
    const band = $('teamBand');
    band.hidden = !(r.mode === 'team');
    band.textContent = '';
    if (r.mode !== 'team') return;
    if (r.me.observer) { band.style.background = 'var(--ink)'; band.appendChild(el('span', '', '見守り中（' + (r.teams === 1 ? 'みんなで協力' : r.teams + 'チーム対抗') + '）')); return; }
    if (!t) { band.style.background = 'var(--muted)'; band.appendChild(el('span', '', 'チーム分けを待っています…')); return; }
    band.style.background = t.color;
    band.appendChild(el('span', '', t.name));
    band.appendChild(el('small', '', t.members.map((m) => m.name).join('・')));
  }
  function renderRank() {
    const r = S.room;
    const ol = $('rank');
    ol.textContent = '';
    r.ranking.forEach((p) => {
      const li = el('li', (p.me ? 'me ' : '') + (p.rank ? 'r' + p.rank + ' done' : ''));
      li.appendChild(el('span', 'no', p.rank ? String(p.rank) : '–'));
      const nm = el('span', 'nm');
      if (r.mode === 'team') { const dot = el('span', 'tdot'); dot.style.background = p.color; nm.appendChild(dot); nm.appendChild(document.createTextNode(p.name)); } else { nm.textContent = label(p); window.Extras.pill(nm, p.title); }
      li.appendChild(nm);
      if (p.done) {
        const tm = el('span', 'tm', fmt(p.done.time, true));
        tm.appendChild(el('small', '', '質問' + p.done.questions + '回' + (p.done.hints ? ' ・ヒント' + p.done.hints : '')));
        li.appendChild(tm);
      } else li.appendChild(el('span', 'qn', '質問' + p.questions + '回'));
      if (r.mode === 'team') li.appendChild(el('span', 'mem', p.members.map((m) => m.name).join('・') || '（まだだれもいません）'));
      const bar = el('div', 'pbar');
      const track = el('div', 'track');
      const fill = el('div', 'fill');
      fill.style.width = p.progress + '%';
      track.appendChild(fill);
      bar.appendChild(track);
      bar.appendChild(el('span', 'pct', p.progress + '%'));
      li.appendChild(bar);
      ol.appendChild(li);
    });
  }

  // ------------------------------------------------------------ ヒント
  function renderHints() {
    const r = S.room;
    const hints = (r.hints || []).slice().sort((a, b) => a.level - b.level);
    $('hintCard').hidden = !hints.length || r.me.observer;
    const ol = $('hintList');
    ol.textContent = '';
    hints.forEach((h) => {
      const li = el('li');
      li.appendChild(el('span', 'hl l' + Math.min(3, h.level) + (h.extra ? ' ex' : ''), 'ヒント' + h.level));
      li.appendChild(el('span', '', h.text));
      ol.appendChild(li);
    });
    const fresh = hints.filter((h) => !S.flags.seenHints.includes(h.level));
    if (!fresh.length) return;
    S.flags.seenHints = S.flags.seenHints.concat(fresh.map((h) => h.level));
    saveFlags();
    if (r.isHost || r.phase !== 'playing') return;
    const card = $('hintCard');
    card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
    toast('先生から ヒント' + fresh.map((h) => h.level).join('・') + ' が届いたよ！');
    sfx('hint');
  }
  let toastTimer = 0;
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 4000);
  }
  // 先生：中身は見ずに、番号をえらんで送る（まちがい防止に、もう一度押すと送る）
  function renderHostHints() {
    const r = S.room;
    const list = r.hostHints || [];
    $('hintSend').hidden = !r.isHost || r.phase !== 'playing' || !list.length;
    $('autoHintBox').hidden = $('hintSend').hidden;
    $('autoHintChk').checked = !!r.autoHint;
    const box = $('hintBtns');
    box.textContent = '';
    list.forEach((h) => {
      const row = el('div', 'hs-row' + (h.sent ? ' sent' : ''));
      const top = el('div', 'hs-top');
      top.appendChild(el('span', 'hl l' + Math.min(3, h.level) + (h.extra ? ' ex' : ''), 'ヒント' + h.level + (h.level === 1 ? '（やさしい）' : h.level === 3 ? '（答えに近い）' : h.extra ? '（追加）' : '')));
      const btn = el('button', h.sent ? 'ghost' : 'primary' + (S.hintArmed === h.level ? ' armed' : ''), h.sent ? '送信済み' : S.hintArmed === h.level ? 'もう一度押して送る' : h.make ? 'AIが作って送る' : '送る');
      btn.type = 'button';
      btn.disabled = h.sent || S.hintMaking === h.level;
      if (S.hintMaking === h.level) btn.textContent = 'AIが作っています…';
      btn.addEventListener('click', () => sendHint(h.level));
      top.appendChild(btn);
      row.appendChild(top);
      box.appendChild(row);
    });
  }
  let armTimer = 0;
  async function sendHint(level) {
    if (S.hintArmed !== level) {
      S.hintArmed = level;
      renderHostHints();
      clearTimeout(armTimer);
      armTimer = setTimeout(() => { S.hintArmed = 0; if (S.room) renderHostHints(); }, 3000);
      return;
    }
    S.hintArmed = 0;
    clearTimeout(armTimer);
    S.hintMaking = level;
    renderHostHints();
    const d = await roomApi('hint', { level });
    S.hintMaking = 0;
    if (!d.ok) { $('playErr').textContent = d.error; renderHostHints(); return; }
    applyRoom(d);
  }

  // ------------------------------------------------------------ 流れる知らせ
  const lanes = [];
  function flow(e) {
    // 答えの音とかさならないように、少しおくらせて鳴らす
    if (e.kind === 'win') setTimeout(() => sfx('other'), 300); else if (e.kind !== 'hint') setTimeout(() => sfx('notice'), 450);
    const box = $('danmaku');
    const span = el('span', 'dm ' + (e.kind || ''), e.text);
    const n = 6;
    const t = Date.now();
    let lane = 0;
    for (let i = 0; i < n; i++) { if ((lanes[i] || 0) < (lanes[lane] || 0)) lane = i; if (!lanes[i]) { lane = i; break; } }
    lanes[lane] = t + 3500;
    span.style.top = (96 + lane * 62) + 'px';
    span.addEventListener('animationend', () => span.remove());
    box.appendChild(span);
    if (e.kind === 'win' && S.room && S.room.phase === 'playing') confetti(30);
  }

  // ------------------------------------------------------------ 記録
  // 記録の表示：中身が変わったときだけ作りなおす。上を読んでいるときは、その位置のままにする
  //  （一番下を見ているとき・自分が送ったときだけ、一番下へ動かす）
  let logSig = '';
  let stickBottom = false;
  function renderLog() {
    const r = S.room;
    const log = $('log');
    const sig = [S.rid, r.me.observer ? 'f' + S.feed.length : S.log.length + ':' + (S.log.length ? S.log[S.log.length - 1].id : 0), S.pending ? 'p' : '', r.truth && S.flags.hideResult ? 't' : ''].join('|');
    if (sig === logSig && log.childNodes.length) return;
    logSig = sig;
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    const keepTop = log.scrollTop;
    const toBottom = atBottom || stickBottom;
    stickBottom = false;
    log.textContent = '';
    if (r.me.observer) {
      // 見守りの先生：知らせの一覧
      const f = el('div', 'feed');
      if (!S.feed.length) { const e = el('div', 'log-empty'); e.appendChild(el('p', '', '見守り中')); e.appendChild(el('span', '', 'チームの進み具合の知らせが、ここにたまります')); log.appendChild(e); }
      S.feed.forEach((e) => {
        const it = el('div', 'fi ' + e.kind);
        it.appendChild(el('small', '', r.startAt ? fmt(e.at - r.startAt) : ''));
        it.appendChild(document.createTextNode(e.text));
        f.appendChild(it);
      });
      log.appendChild(f);
      log.scrollTop = toBottom ? log.scrollHeight : keepTop;
      return;
    }
    if (!S.log.length && !S.pending) {
      const e = el('div', 'log-empty');
      e.appendChild(el('p', '', r.mode === 'team' ? 'チームで質問しよう' : 'まずは質問してみよう'));
      e.appendChild(el('span', '', '例：「男は大人ですか？」「それは夜の出来事ですか？」'));
      log.appendChild(e);
    }
    let qn = 0;
    let gn = 0;
    S.log.forEach((m) => {
      if (m.kind === 'q') { qn++; log.appendChild(qEl(m, 'Q' + qn)); log.appendChild(aEl(m)); }
      else { gn++; log.appendChild(qEl(m, '回答' + gn)); log.appendChild(jEl(m)); }
    });
    if (S.pending) {
      log.appendChild(qEl(Object.assign({ mine: true, name: '' }, S.pending), S.pending.kind === 'q' ? 'Q' + (qn + 1) : '回答' + (gn + 1)));
      const w = el('div', 'msg a wait');
      const row = el('div', 'row');
      const ty = el('span', 'typing'); ty.appendChild(el('i')); ty.appendChild(el('i')); ty.appendChild(el('i'));
      row.appendChild(ty);
      row.appendChild(el('span', '', S.pending.kind === 'g' ? '判定中…' : '考え中…'));
      w.appendChild(row);
      log.appendChild(w);
    }
    if (r.truth && S.flags.hideResult) {
      const t = el('div', 'truth');
      t.appendChild(el('h3', '', '真相'));
      t.appendChild(el('p', '', r.truth));
      log.appendChild(t);
    }
    log.scrollTop = toBottom ? log.scrollHeight : keepTop;
  }
  function qEl(m, tag) {
    const team = S.room.mode === 'team';
    const w = el('div', 'msg q' + (m.kind === 'g' ? ' guess' : '') + (!m.mine ? ' mate' : ''));
    if (team && !m.mine) w.appendChild(el('div', 'who-name', m.name));
    w.appendChild(el('div', 'bubble', (m.kind === 'g' ? '答え：' : '') + m.text));
    const at = S.room.startAt ? fmt((m.at || now()) - S.room.startAt) : '';
    w.appendChild(el('div', 'meta', tag + ' ・ ' + at));
    return w;
  }
  function aEl(m) {
    const w = el('div', 'msg a');
    const row = el('div', 'row');
    row.appendChild(el('span', 'stamp ' + (STAMP[m.answer] || 'cant'), m.answer));
    if (m.important) row.appendChild(el('span', 'badge-key', '重要'));
    w.appendChild(row);
    if (m.comment) w.appendChild(el('div', 'cm', m.comment));
    return w;
  }
  function jEl(m) {
    const w = el('div', 'msg a');
    w.appendChild(el('div', 'judge ' + (m.ok ? 'ok' : 'ng'), (m.ok ? '正解！ ' : 'ざんねん… ') + (m.comment || '')));
    return w;
  }
  function renderResult() {
    const r = S.room;
    const me = r.me.done;
    const showIt = !!r.truth && !S.flags.hideResult;
    $('result').hidden = !showIt;
    if (!showIt) return;
    if (me) {
      const mine = r.ranking.find((p) => p.me);
      const team = r.mode === 'team' && mine;
      $('resEyebrow').textContent = team ? mine.name + ' 正解！' : '正解！';
      $('resTime').textContent = fmt(me.time, true);
      $('resSub').textContent = [mine && mine.rank ? '第' + mine.rank + '位' : '', '質問' + me.questions + '回', '回答' + me.guesses + '回', me.hints ? 'ヒント' + me.hints + 'こ' : '', team && me.by ? '答えた人：' + me.by : ''].filter(Boolean).join(' ・ ');
      if (!S.flags.cheered) { S.flags.cheered = true; saveFlags(); confetti(90); sfx('correct'); setTimeout(() => sfx('fanfare'), 650); }
    } else {
      $('resEyebrow').textContent = '終了';
      if (!S.flags.revealed) { S.flags.revealed = true; saveFlags(); sfx('reveal'); }
      $('resTime').textContent = r.me.observer ? '結果発表' : '時間切れ';
      $('resSub').textContent = '真相はこちら';
    }
    $('resTruth').textContent = r.truth;
    $('allLogBtn').hidden = !r.canSeeAll;
  }
  // ------------------------------------------------------------ みんなの質問と答え
  async function openAllLogs() {
    const d = await roomApi('logs');
    if (!d.ok) { $('playErr').textContent = d.error; return; }
    S.allLogs = d;
    const mine = d.groups.findIndex((g) => g.me);
    S.allPick = mine >= 0 ? mine : 0;
    renderAllLogs();
    $('allLogs').hidden = false;
  }
  function renderAllLogs() {
    const d = S.allLogs;
    const tabs = $('allTabs');
    tabs.textContent = '';
    d.groups.forEach((g, i) => {
      const b = el('button', 'wt' + (i === S.allPick ? ' on' : ''));
      b.type = 'button';
      if (g.color) { const dot = el('span', 'tdot'); dot.style.background = g.color; b.appendChild(dot); }
      b.appendChild(document.createTextNode((g.rank ? g.rank + '位 ' : '') + g.name + (g.me ? '（自分）' : '')));
      b.appendChild(el('small', '', g.done ? fmt(g.done.time, true) : g.progress + '%'));
      b.addEventListener('click', () => { S.allPick = i; renderAllLogs(); });
      tabs.appendChild(b);
    });
    const g = d.groups[S.allPick];
    const box = $('allLog');
    box.textContent = '';
    if (!g) return;
    const team = !!g.members;
    box.appendChild(el('div', 'all-sum', (team ? 'メンバー：' + (g.members.join('・') || 'なし') + ' ・ ' : '') + (g.done ? '正解 ' + fmt(g.done.time, true) + ' ・ ' : '') + '質問' + g.log.filter((x) => x.kind === 'q').length + '回'));
    if (!g.log.length) { const e = el('div', 'log-empty'); e.appendChild(el('p', '', 'まだ質問していません')); box.appendChild(e); }
    let qn = 0;
    let gn = 0;
    g.log.forEach((m) => {
      const w = el('div', 'msg q mate' + (m.kind === 'g' ? ' guess' : ''));
      if (team) w.appendChild(el('div', 'who-name', m.name));
      w.appendChild(el('div', 'bubble', (m.kind === 'g' ? '答え：' : '') + m.text));
      w.appendChild(el('div', 'meta', (m.kind === 'q' ? 'Q' + (++qn) : '回答' + (++gn)) + ' ・ ' + (d.startAt ? fmt(m.at - d.startAt) : '')));
      box.appendChild(w);
      if (m.kind === 'q') box.appendChild(aEl(m));
      else box.appendChild(jEl(m));
    });
    box.scrollTop = 0;
  }
  const closeAll = () => { $('allLogs').hidden = true; };
  $('allLogBtn').addEventListener('click', openAllLogs);
  $('allLogBtn2').addEventListener('click', openAllLogs);
  $('allLogsClose').addEventListener('click', closeAll);
  $('allLogs').addEventListener('click', (e) => { if (e.target === $('allLogs')) closeAll(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAll(); });

  $('resLog').addEventListener('click', () => { S.flags.hideResult = true; saveFlags(); renderPlay(); });

  // ------------------------------------------------------------ タイマー・カウントダウン
  function tick() {
    const r = S.room;
    if (!r || r.phase === 'waiting') return;
    const left = r.startAt - now();
    const counting = r.phase === 'playing' && left > 0;
    $('count').hidden = !counting;
    if (counting) {
      const n = String(Math.ceil(left / 1000));
      if ($('countN').textContent !== n) { sfx('tick'); const c = $('countN'); c.textContent = n; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; }
      $('pStory').style.visibility = 'hidden';
    } else $('pStory').style.visibility = '';
    if (!counting && r.phase === 'playing' && !S.flags.shownCount) { if (r.startAt && now() - r.startAt < 3000) sfx('go'); S.flags.shownCount = true; saveFlags(); updateComposer(); setTimeout(() => $('input').focus(), 30); }
    let t;
    if (r.me.done) t = r.me.done.time;
    else if (r.phase === 'ended') t = (r.endedAt || now()) - r.startAt;
    else t = now() - r.startAt;
    $('timer').textContent = fmt(t);
    $('timer').classList.toggle('done', !!r.me.done);
    const tl = $('timeLeft');
    tl.hidden = !(r.deadline && r.phase === 'playing' && !counting);
    if (!tl.hidden) {
      const left = r.deadline - now();
      const byFirst = r.afterSec && (!r.limitSec || r.deadline < r.startAt + r.limitSec * 1000);
      tl.classList.toggle('low', left < 60000);
      tl.innerHTML = 'のこり <b>' + fmt(left) + '</b>' + (byFirst ? '<small>最初の正解から' + mins(r.afterSec) + 'で終わり</small>' : '');
    }
    const mine = r.ranking.find((p) => p.me);
    $('statQ').textContent = r.me.done ? r.me.done.questions : mine ? mine.questions : 0;
    $('statG').textContent = r.me.done ? r.me.done.guesses : S.log.filter((x) => x.kind === 'g').length;
  }
  setInterval(tick, 200);

  // ------------------------------------------------------------ 質問・回答
  function canPlay() {
    const r = S.room;
    if (!r || r.phase !== 'playing' || now() < r.startAt || r.me.done || r.me.observer) return false;
    return r.mode !== 'team' || r.me.team != null;
  }
  function updateComposer() {
    const ok = canPlay();
    $('input').disabled = !ok || S.busy;
    $('sendBtn').disabled = !ok || S.busy;
    $('tabAsk').disabled = !ok;
    $('tabGuess').disabled = !ok;
    $('composer').hidden = !!(S.room && S.room.me.observer);
    document.querySelector('.tabs').hidden = !!(S.room && S.room.me.observer);
  }
  function setMode(m) {
    S.mode = m;
    $('tabAsk').classList.toggle('on', m === 'ask');
    $('tabGuess').classList.toggle('on', m === 'guess');
    $('composer').classList.toggle('guess', m === 'guess');
    const inp = $('input');
    inp.maxLength = m === 'ask' ? 120 : 400;
    inp.placeholder = m === 'ask' ? 'はい・いいえで答えられる質問を書いてね（Enterで送る）' : '真相を文章で書いてね。なぜそうなったのかまで（Enterで送る・Shift+Enterで改行）';
    $('sendBtn').textContent = m === 'ask' ? '質問する' : '答えを出す';
    if (!inp.disabled) inp.focus();
  }
  $('tabAsk').addEventListener('click', () => setMode('ask'));
  $('tabGuess').addEventListener('click', () => setMode('guess'));
  const inp = $('input');
  function grow() { inp.style.height = 'auto'; inp.style.height = Math.min(inp.scrollHeight, 160) + 'px'; }
  inp.addEventListener('input', () => { grow(); $('playErr').textContent = ''; });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); $('composer').requestSubmit(); }
  });
  $('composer').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (S.busy || !canPlay()) return;
    const text = inp.value.trim();
    if (!text) { $('playErr').textContent = S.mode === 'ask' ? '質問を書いてね' : '答えを書いてね'; return; }
    if (S.mode === 'guess' && text.length < 5) { $('playErr').textContent = 'なぜそうなったのか、文章で書いてね'; return; }
    const mode = S.mode;
    S.busy = true;
    S.pending = { kind: mode === 'ask' ? 'q' : 'g', text, at: now() };
    stickBottom = true;
    inp.value = ''; grow();
    updateComposer(); renderLog();
    const d = await roomApi(mode, mode === 'ask' ? { question: text } : { guess: text });
    S.busy = false;
    S.pending = null;
    stickBottom = true;
    if (!d.ok) {
      inp.value = text; grow();
      $('playErr').textContent = d.error || '送れませんでした';
      renderLog(); updateComposer();
      return;
    }
    applyRoom(d);
    if (mode === 'ask') { const mine = S.log.filter((x) => x.mine && x.kind === 'q').pop(); if (mine) answerSound(mine); }
    else if (!d.room.me.done) sfx('wrong');
    if (!inp.disabled) inp.focus();
  });

  function confetti(count) {
    const box = $('confetti');
    const colors = ['#0F5C63', '#B7862C', '#15803D', '#0D1B2A', '#0E7490', '#B42318'];
    for (let i = 0; i < count; i++) {
      const c = el('i');
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.6 + 's';
      c.style.animationDuration = 2 + Math.random() * 1.6 + 's';
      box.appendChild(c);
      setTimeout(() => c.remove(), 4500);
    }
  }

  // ------------------------------------------------------------ はじめ
  window.Extras.init({ game: 'umigame', guest: () => (GUEST ? GUEST.token : ''), confetti });
  window.addEventListener('blockai-auth', (e) => onAuth(e.detail && e.detail.user));
  window.BlockAuth.ready.then(() => {
    if (!window.BlockAuth.enabled) { $('bootMsg').textContent = 'ログインのしくみが設定されていないため、使えません（先生に連絡してね）'; return; }
    const u = window.BlockAuth.user();
    if (u && !S.user) onAuth(u);
    else if (!u && GUEST) onGuest();
    else if (!u && INV) showGuest();
  });
})();
