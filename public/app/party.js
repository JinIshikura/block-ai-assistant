/* アクティビティ共通の画面（ログイン・招待リンク・ロビー・待合室・読みこみ）
 *  - 使い方：Party.init({ game, title, sub, icon, eyebrow, h1, lead, steps, createNote, settings, hostPlaysLabel,
 *                         waitingSub(room), playHtml, render(room, data), tick(room, now), onNewRid(room), pollData() })
 *  - サーバーは /api/<game>（lib/party.js）。ログインは /app/login.js、効果音は /app/sfx.js
 *  - 招待リンク（?join=あいことば&key=招待キー）で来た人は、ニックネームだけで参加できる
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const P = (window.Party = {});
  let C = null;
  const S = { user: null, word: '', room: null, data: null, offset: 0, rid: '', poll: 0, pollMs: 0, inflight: false };
  const WORDS_A = ['あおい', 'あかい', 'ふしぎな', 'げんきな', 'ちいさな', 'おおきな', 'ねむい', 'ひかる', 'はやい', 'まるい'];
  const WORDS_B = ['くじら', 'えんぴつ', 'ぱれっと', 'ふうせん', 'ねこ', 'ろけっと', 'にじ', 'たいよう', 'きりん', 'とうだい'];

  // ------------------------------------------------------------ 小さな道具
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => Date.now() + S.offset;
  function fmt(ms, tenth) {
    ms = Math.max(0, ms);
    const t = tenth ? Math.floor(ms / 1000) : Math.ceil(ms / 1000);
    const s = String(t % 60).padStart(2, '0');
    return tenth ? `${Math.floor(t / 60)}:${s}.${Math.floor((ms % 1000) / 100)}` : `${Math.floor(t / 60)}:${s}`;
  }
  const sfx = (name) => { if (window.Sfx) window.Sfx.play(name); };
  let toastTimer = 0;
  function toast(text, cls) {
    const t = $('ptToast');
    t.textContent = text;
    t.className = 'pt-toast ' + (cls || '');
    t.hidden = false;
    t.style.animation = 'none'; void t.offsetWidth; t.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }
  function confetti(count) {
    const box = $('ptConfetti');
    const colors = ['#0F5C63', '#B7862C', '#15803D', '#0D1B2A', '#0E7490', '#B42318', '#7C3AED'];
    for (let i = 0; i < (count || 60); i++) {
      const c = el('i');
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.5 + 's';
      c.style.animationDuration = 2 + Math.random() * 1.5 + 's';
      box.appendChild(c);
      setTimeout(() => c.remove(), 4500);
    }
  }
  // 確認つきボタン：1回目で文字が変わり、3秒以内にもう1回押すと実行
  function armed(btn, armedText, fn) {
    const text = btn.textContent;
    let t = 0;
    btn.addEventListener('click', () => {
      if (Date.now() - t < 3000) { t = 0; btn.textContent = text; fn(); return; }
      t = Date.now();
      btn.textContent = armedText;
      setTimeout(() => { if (t && Date.now() - t >= 3000) { t = 0; btn.textContent = text; } }, 3100);
    });
  }
  // スタート前のカウントダウン（画面全体）
  let lastCount = '';
  function count(startAt, label) {
    const box = $('ptCount');
    const left = startAt - now();
    if (!startAt || left <= 0) { if (!box.hidden) { box.hidden = true; if (lastCount !== 'go') { lastCount = 'go'; sfx('go'); } } return false; }
    const n = String(Math.ceil(left / 1000));
    box.hidden = false;
    $('ptCountLabel').textContent = label || 'まもなくスタート';
    if ($('ptCountN').textContent !== n || lastCount !== n) {
      const c = $('ptCountN');
      c.textContent = n;
      c.style.animation = 'none'; void c.offsetWidth; c.style.animation = '';
      if (lastCount !== n) sfx('tick');
      lastCount = n;
    }
    return true;
  }
  Object.assign(P, { $, el, esc, now, fmt, sfx, toast, confetti, armed, count });

  // ------------------------------------------------------------ 画面のもと
  function build() {
    const steps = (C.steps || []).map((s, i) => `<div class="pt-step"><span class="num">${i + 1}</span><div><b>${esc(s[0])}</b><p>${esc(s[1])}</p></div></div>`).join('');
    const settings = (C.settings || []).map((s) => `<label class="narrow">${esc(s.label)}<select id="pt_${s.id}">${s.options.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(s.value) ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`).join('');
    document.body.insertAdjacentHTML('afterbegin', `
<header class="pt-bar">
  <div class="pt-brand">${C.icon || ''}<div><div class="name">${esc(C.title)}</div><div class="sub">${esc(C.sub || '')}</div></div></div>
  <div class="pt-who">
    <span class="pt-roomtag" id="ptRoomTag" hidden></span>
    <button class="ghost sm" type="button" id="ptSound">🔊 音あり</button>
    <span class="pt-user" id="ptUser"></span>
    <button class="ghost sm" type="button" id="ptLeave" hidden>部屋を出る</button>
    <button class="ghost sm" type="button" id="ptLogout" hidden>ログアウト</button>
  </div>
</header>
<main class="pt-lobby" id="ptLobby" hidden>
  <section class="pt-hero">
    <div><p class="eyebrow">${esc(C.eyebrow || '')}</p><h1>${C.h1 || esc(C.title)}</h1><p class="lead">${esc(C.lead || '')}</p></div>
    <form class="pt-join card" id="ptJoinForm" autocomplete="off">
      <h2>あいことばで入る</h2>
      <p class="hint">先生が教えてくれた、日本語のあいことばを入れてね。</p>
      <input class="word-input" id="ptJoinWord" maxlength="12" placeholder="あおいくじら" spellcheck="false">
      <div class="err" id="ptJoinErr"></div>
      <button class="primary big" type="submit">入る</button>
    </form>
  </section>
  <section class="pt-steps">${steps}</section>
  <section class="pt-create card" id="ptCreate" hidden>
    <div><h2>部屋をつくる <span class="tag">先生</span></h2><p class="hint">${esc(C.createNote || '')}</p></div>
    <form class="create-row" id="ptCreateForm" autocomplete="off">
      <label>あいことば<input class="word-input sm" id="ptCreateWord" maxlength="12" placeholder="ひらがな・漢字で2〜12文字" spellcheck="false"></label>
      ${settings}
      <label class="host-opt"><input type="checkbox" id="ptHostPlays">${esc(C.hostPlaysLabel || '自分も参加する（テストプレイ向け）')}</label>
      <button class="ghost" type="button" id="ptDice">おまかせ</button>
      <button class="primary" type="submit">部屋をつくる</button>
      <div class="err" id="ptCreateErr"></div>
    </form>
  </section>
</main>
<main class="pt-center" id="ptGuest" hidden>
  <form class="card pt-gj" id="ptGuestForm" autocomplete="off">
    <p class="eyebrow">招待されたゲーム</p>
    <h2>部屋に参加する</h2>
    <p class="hint">あいことば：<b id="ptGjWord"></b></p>
    <label class="gj-l">ニックネーム<input class="word-input sm" id="ptGjName" maxlength="12" placeholder="じん" spellcheck="false"></label>
    <div class="err" id="ptGjErr"></div>
    <button class="primary big" type="submit">参加する</button>
    <button class="linkish" type="button" id="ptGjLogin">教室のIDでログインする</button>
  </form>
</main>
<main class="pt-center" id="ptWaiting" hidden>
  <div class="pt-wait card">
    <p class="eyebrow">あいことば</p>
    <div class="big-word" id="ptWaitWord"></div>
    <p class="wait-sub" id="ptWaitSub"></p>
    <div class="players" id="ptWaitPlayers"></div>
    <div class="invite" id="ptInvite" hidden>
      <p class="hint">友だちを招待：このリンクを送ると、ログインなしで参加できます</p>
      <div class="inv-row"><input id="ptInviteUrl" readonly><button class="ghost" type="button" id="ptInviteCopy">コピー</button></div>
    </div>
    <div class="host-only" id="ptWaitHost" hidden>
      <button class="primary huge" type="button" id="ptStart">スタート</button>
    </div>
    <p class="waiting-msg" id="ptWaitMsg"><span class="dot"></span>先生のスタートを待っています…</p>
    <div class="err" id="ptWaitErr"></div>
  </div>
</main>
<main class="pt-play" id="ptPlay" hidden>${C.playHtml || ''}</main>
<div class="pt-count" id="ptCount" hidden><div class="pt-count-n" id="ptCountN">3</div><p id="ptCountLabel"></p></div>
<div class="pt-toast" id="ptToast" hidden></div>
<div class="pt-boot" id="ptBoot"><p id="ptBootMsg">読みこみ中…</p></div>
<div class="pt-confetti" id="ptConfetti" aria-hidden="true"></div>`);
  }
  function show(id) { ['ptLobby', 'ptWaiting', 'ptPlay', 'ptGuest'].forEach((x) => { $(x).hidden = x !== id; }); $('ptBoot').hidden = !!id; }

  // ------------------------------------------------------------ 通信
  const GKEY = () => 'pt:' + C.game + ':guest';
  const WKEY = () => 'pt:' + C.game + ':word';
  const INV = (() => { const q = new URLSearchParams(location.search); return q.get('join') && q.get('key') ? { word: q.get('join'), key: q.get('key') } : null; })();
  let GUEST = null;
  const isGuest = () => !!GUEST && !(window.BlockAuth && window.BlockAuth.token());
  function saveGuest() { try { if (GUEST) sessionStorage.setItem(GKEY(), JSON.stringify(GUEST)); else sessionStorage.removeItem(GKEY()); } catch (e) { /* noop */ } }
  function cleanUrl() { if (location.search) history.replaceState(null, '', location.pathname); }
  async function api(action, data) {
    const token = window.BlockAuth && window.BlockAuth.token();
    let r;
    try {
      r = await fetch('/api/' + C.game, {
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
  // 部屋の操作（あいことばをつけて送り、返事を画面に反映）
  async function act(action, data) {
    const d = await api(action, Object.assign({ word: S.word }, data || {}));
    if (d.ok && d.room) apply(d);
    return d;
  }
  P.api = api;
  P.act = act;
  P.room = () => S.room;
  P.data = () => S.data;
  P.isGuest = isGuest;

  // ------------------------------------------------------------ ログイン・ゲスト
  function onAuth(user) {
    S.user = user;
    $('ptLogout').textContent = 'ログアウト';
    if (!user) {
      if (GUEST) { onGuest(); return; }
      if (INV) { showGuest(); return; }
      stopPoll(); show(''); $('ptBootMsg').textContent = 'ログインしてね'; return;
    }
    if (GUEST) { GUEST = null; saveGuest(); }
    $('ptUser').textContent = user.role === 'teacher' ? user.name : user.name + ' さん';
    $('ptLogout').hidden = false;
    $('ptCreate').hidden = user.role !== 'teacher';
    let w = '';
    try { w = sessionStorage.getItem(WKEY()) || ''; } catch (e) { w = ''; }
    if (INV) { w = INV.word; cleanUrl(); }
    if (w) enterRoom(w); else toLobby();
  }
  function guestHeader() { $('ptUser').textContent = GUEST.name + ' さん（ゲスト）'; $('ptLogout').hidden = false; $('ptLogout').textContent = '退出'; $('ptCreate').hidden = true; }
  function showGuest(msg) {
    S.room = null; stopPoll();
    show('ptGuest');
    $('ptGjWord').textContent = INV ? INV.word : '';
    $('ptGjErr').textContent = msg || '';
    $('ptUser').textContent = ''; $('ptLogout').hidden = true; $('ptLeave').hidden = true; $('ptRoomTag').hidden = true;
    setTimeout(() => $('ptGjName').focus(), 30);
  }
  function onGuest() { guestHeader(); enterRoom(GUEST.word); }
  function guestLeave(msg) {
    GUEST = null; saveGuest();
    if (INV) { showGuest(msg); return; }
    S.room = null; stopPoll(); show('');
    $('ptUser').textContent = ''; $('ptLogout').hidden = true; $('ptLeave').hidden = true; $('ptRoomTag').hidden = true;
    $('ptBootMsg').textContent = msg || 'ゲームから退出しました。また招待リンクから参加できます。';
  }
  function toLobby(msg) {
    if (isGuest()) { guestLeave(msg); return; }
    S.room = null; S.word = ''; S.rid = '';
    stopPoll();
    try { sessionStorage.removeItem(WKEY()); } catch (e) { /* noop */ }
    $('ptRoomTag').hidden = true; $('ptLeave').hidden = true; $('ptCount').hidden = true;
    show('ptLobby');
    $('ptJoinErr').textContent = msg || '';
    setTimeout(() => $('ptJoinWord').focus(), 30);
  }
  async function enterRoom(word) {
    const btn = $('ptJoinForm').querySelector('.primary');
    btn.disabled = true;
    S.rid = '';
    const d = await api('join', { word });
    btn.disabled = false;
    if (!d.ok) { if (d.status !== 401) toLobby(d.error); return; }
    apply(d, word);
  }

  // ------------------------------------------------------------ 反映
  function apply(d, word) {
    if (d.now) S.offset = d.now - Date.now();
    const r = d.room;
    if (word) { S.word = word; try { sessionStorage.setItem(WKEY(), word); } catch (e) { /* noop */ } }
    if (r.rid !== S.rid) { S.rid = r.rid; if (C.onNewRid) C.onNewRid(r); }
    S.room = r;
    S.data = d;
    $('ptRoomTag').hidden = false;
    $('ptRoomTag').textContent = 'あいことば：' + r.word;
    $('ptLeave').hidden = isGuest();
    if (r.phase === 'waiting') renderWaiting(r);
    else { show('ptPlay'); $('ptCount').hidden = true; C.render(r, d); }
    window.Extras.update({ word: r.word, rid: r.rid, phase: r.phase, finished: r.phase === 'ended', isHost: r.isHost, rosterAfter: $('ptWaitPlayers') });
    startPoll();
  }
  function inviteUrl(r) { return location.origin + location.pathname + '?join=' + encodeURIComponent(r.word) + '&key=' + r.invite; }
  P.inviteUrl = () => (S.room && S.room.invite ? inviteUrl(S.room) : '');
  P.copyInvite = async (btn) => {
    if (!S.room || !S.room.invite) return;
    const url = inviteUrl(S.room);
    try { await navigator.clipboard.writeText(url); } catch (e) { const i = $('ptInviteUrl'); i.value = url; i.select(); try { document.execCommand('copy'); } catch (e2) { /* noop */ } }
    const t = btn.textContent; btn.textContent = 'コピーしました'; setTimeout(() => { btn.textContent = t; }, 1800);
  };
  function renderWaiting(r) {
    show('ptWaiting');
    $('ptWaitWord').textContent = r.word;
    const playing = r.players.filter((p) => !p.watching).length;
    $('ptWaitSub').textContent = (C.waitingSub ? C.waitingSub(r) + ' ・ ' : '') + '参加者' + playing + '人';
    const box = $('ptWaitPlayers');
    box.textContent = '';
    r.players.forEach((p) => {
      const c = el('span', 'chip' + (p.me ? ' me' : '') + (p.watching ? ' teacher' : ''));
      c.appendChild(el('span', 'av', (p.name || '?').slice(0, 1)));
      c.appendChild(el('span', '', p.name + (p.watching ? '（見守り）' : '')));
      window.Extras.pill(c, p.title);
      box.appendChild(c);
    });
    $('ptWaitHost').hidden = !r.isHost;
    $('ptWaitMsg').hidden = r.isHost;
    $('ptInvite').hidden = !(r.isHost && r.invite);
    if (r.isHost && r.invite) $('ptInviteUrl').value = inviteUrl(r);
  }
  function startPoll() {
    const want = S.room && S.room.phase === 'playing' ? (C.pollPlay || 1500) : 2500;
    if (S.poll && S.pollMs === want) return;
    stopPoll();
    S.pollMs = want;
    S.poll = setInterval(async () => {
      if (!S.word || S.inflight) return;
      S.inflight = true;
      const d = await api('state', Object.assign({ word: S.word }, C.pollData ? C.pollData() : {}));
      S.inflight = false;
      if (d.ok) apply(d);
      else if (d.status === 404) toLobby('部屋が見つからなくなりました（時間が切れたかもしれません）');
    }, want);
  }
  function stopPoll() { if (S.poll) clearInterval(S.poll); S.poll = 0; if (!S.room) window.Extras.leave(); }

  // ------------------------------------------------------------ ボタン
  function wire() {
    if (window.Sfx) window.Sfx.bind($('ptSound'));
    $('ptLeave').addEventListener('click', () => toLobby());
    $('ptLogout').addEventListener('click', () => { if (isGuest()) { guestLeave(); return; } toLobby(); window.BlockAuth.logout(); });
    $('ptDice').addEventListener('click', () => { const r = (a) => a[Math.floor(Math.random() * a.length)]; $('ptCreateWord').value = r(WORDS_A) + r(WORDS_B); });
    $('ptCreateForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!$('ptCreateWord').value.trim()) $('ptDice').click();
      const btn = $('ptCreateForm').querySelector('.primary');
      btn.disabled = true;
      const data = { word: $('ptCreateWord').value, hostPlays: $('ptHostPlays').checked };
      (C.settings || []).forEach((s) => { data[s.id] = $('pt_' + s.id).value; });
      S.rid = '';
      const d = await api('create', data);
      btn.disabled = false;
      if (!d.ok) { $('ptCreateErr').textContent = d.error; return; }
      $('ptCreateErr').textContent = '';
      apply(d, $('ptCreateWord').value);
    });
    $('ptCreateWord').addEventListener('input', () => { $('ptCreateErr').textContent = ''; });
    $('ptJoinWord').addEventListener('input', () => { $('ptJoinErr').textContent = ''; });
    $('ptJoinForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const w = $('ptJoinWord').value.trim();
      if (!w) { $('ptJoinErr').textContent = 'あいことばを入れてね'; return; }
      enterRoom(w);
    });
    $('ptGuestForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('ptGjName').value.trim();
      if (!name) { $('ptGjErr').textContent = 'ニックネームを入れてね'; return; }
      const btn = $('ptGuestForm').querySelector('.primary');
      btn.disabled = true;
      S.rid = '';
      const d = await api('guestJoin', { word: INV.word, key: INV.key, name });
      btn.disabled = false;
      if (!d.ok) { $('ptGjErr').textContent = d.error; return; }
      GUEST = { token: d.guest, word: INV.word, key: INV.key, name: (d.room.players.find((p) => p.me) || {}).name || name };
      saveGuest(); cleanUrl(); guestHeader();
      apply(d, INV.word);
    });
    $('ptGjLogin').addEventListener('click', () => window.BlockAuth.require('教室のIDでログインしてね。'));
    $('ptInviteCopy').addEventListener('click', () => P.copyInvite($('ptInviteCopy')));
    $('ptInviteUrl').addEventListener('focus', () => $('ptInviteUrl').select());
    $('ptStart').addEventListener('click', async () => {
      const b = $('ptStart');
      b.disabled = true;
      const t = b.textContent;
      b.textContent = C.startingText || '準備しています…';
      const d = await act('start');
      b.disabled = false;
      b.textContent = t;
      $('ptWaitErr').textContent = d.ok ? '' : d.error;
    });
    setInterval(() => { if (S.room && S.room.phase !== 'waiting' && C.tick) C.tick(S.room, now()); }, 250);
  }

  // ------------------------------------------------------------ はじめ
  P.init = function (config) {
    C = config;
    try { GUEST = JSON.parse(sessionStorage.getItem(GKEY()) || 'null'); } catch (e) { GUEST = null; }
    if (INV && GUEST && GUEST.key !== INV.key) GUEST = null;
    build();
    wire();
    window.Extras.init({ game: C.game, guest: () => (GUEST ? GUEST.token : ''), confetti });
    window.addEventListener('blockai-auth', (e) => onAuth(e.detail && e.detail.user));
    window.BlockAuth.ready.then(() => {
      if (!window.BlockAuth.enabled) { $('ptBootMsg').textContent = 'ログインのしくみが設定されていないため、使えません（先生に連絡してね）'; return; }
      const u = window.BlockAuth.user();
      if (u && !S.user) onAuth(u);
      else if (!u && GUEST) onGuest();
      else if (!u && INV) showGuest();
    });
  };
  // 招待リンク・ゲスト参加中は、最初にログイン画面を出さない（login.js より先に読みこむ）
  P.skipLogin = function (game) {
    const q = new URLSearchParams(location.search);
    let g = null;
    try { g = sessionStorage.getItem('pt:' + game + ':guest'); } catch (e) { /* noop */ }
    return !!(q.get('join') && q.get('key')) || !!g;
  };
})();
