/* ウミガメのスープ タイムアタック（画面）
 *  - ログインは /app/login.js（Scratchの拡張機能・ポータルと同じ教室のID）。ログインしていないと使えない
 *  - サーバーは /api/umigame。真相はサーバーだけが持つ
 *  - 部屋の様子は2.5秒ごとに読みなおす。時間はサーバーの時計に合わせる
 *  - 自分の質問の記録は、このタブの保存領域（sessionStorage）に残す（読みこみなおしても消えない）
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const POLL = 2500;
  const WORDS_A = ['ふしぎな', 'しずかな', 'まよなかの', 'ひかる', 'ねむれる', 'なぞの', 'あおい', 'とおくの', 'ちいさな', 'ふるい'];
  const WORDS_B = ['うみがめ', 'とうだい', 'かいがら', 'くじら', 'いかり', 'さんご', 'ふなで', 'しんじゅ', 'ほしぞら', 'らしんばん'];
  const STAMP = { 'はい': 'yes', 'いいえ': 'no', '関係ありません': 'na', '部分的にはい': 'part', '答えられません': 'cant' };

  const S = {
    user: null, word: '', room: null, offset: 0, rid: '', chat: [], questions: 0, guesses: 0,
    mode: 'ask', busy: false, problems: [], pick: '', poll: 0, needJoin: false, needWin: false, hideResult: false, shownCount: false, seenHints: [], hintArmed: 0
  };

  // ------------------------------------------------------------ 共通
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function show(id) { ['lobby', 'waiting', 'play'].forEach((x) => { $(x).hidden = x !== id; }); $('boot').hidden = true; }
  const now = () => Date.now() + S.offset;
  function fmt(ms, tenth) {
    ms = Math.max(0, ms);
    const t = Math.floor(ms / 1000);
    const m = Math.floor(t / 60);
    const s = String(t % 60).padStart(2, '0');
    return tenth ? `${m}:${s}.${Math.floor((ms % 1000) / 100)}` : `${m}:${s}`;
  }
  function levelEl(n) {
    const box = el('span', 'lv');
    box.title = 'むずかしさ ' + n;
    for (let i = 1; i <= 4; i++) box.appendChild(el('i', i <= n ? 'on' : ''));
    return box;
  }
  async function api(action, data) {
    const token = window.BlockAuth && window.BlockAuth.token();
    let r;
    try {
      r = await fetch('/api/umigame', {
        method: 'POST', credentials: 'same-origin',
        headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}),
        body: JSON.stringify(Object.assign({ action }, data || {}))
      });
    } catch (e) { return { ok: false, error: 'サーバーにつながりませんでした。インターネットを確かめてね。', net: true }; }
    let d = {};
    try { d = await r.json(); } catch (e) { d = { ok: false, error: 'サーバーの返事が読めませんでした' }; }
    d.status = r.status;
    if (r.status === 401) { stopPoll(); window.BlockAuth.require('ログインが切れました。もう一度ログインしてね。'); }
    return d;
  }

  // ------------------------------------------------------------ ログイン
  function onAuth(user) {
    S.user = user;
    $('userName').textContent = user ? (user.role === 'teacher' ? user.name : user.name + ' さん') : '';
    $('logoutBtn').hidden = !user;
    if (!user) { stopPoll(); ['lobby', 'waiting', 'play'].forEach((x) => { $(x).hidden = true; }); $('boot').hidden = false; $('bootMsg').textContent = 'ログインしてね'; return; }
    $('createBox').hidden = user.role !== 'teacher';
    if (user.role === 'teacher' && !S.problems.length) loadProblems();
    let w = '';
    try { w = sessionStorage.getItem('ug:word') || ''; } catch (e) { w = ''; }
    if (w) enterRoom(w, 'join'); else toLobby();
  }

  // ------------------------------------------------------------ ロビー
  function toLobby(msg) {
    stopPoll();
    S.room = null; S.word = ''; S.rid = '';
    try { sessionStorage.removeItem('ug:word'); } catch (e) { /* noop */ }
    $('roomTag').hidden = true;
    $('leaveBtn').hidden = true;
    $('count').hidden = true;
    show('lobby');
    $('joinErr').textContent = msg || '';
    setTimeout(() => $('joinWord').focus(), 30);
  }
  async function loadProblems() {
    const d = await api('problems');
    if (!d.ok) return;
    S.problems = d.problems;
    if (!S.pick && S.problems.length) S.pick = S.problems[0].id;
    renderProblems();
    [$('waitSelect'), $('nextSelect')].forEach((sel) => {
      sel.textContent = '';
      const first = el('option', '', '問題をえらぶ'); first.value = ''; sel.appendChild(first);
      S.problems.forEach((p) => { const o = el('option', '', '★'.repeat(p.level) + ' ' + p.title); o.value = p.id; sel.appendChild(o); });
    });
  }
  function renderProblems() {
    const box = $('problemList');
    box.textContent = '';
    S.problems.forEach((p) => {
      const b = el('button', 'pcard' + (p.id === S.pick ? ' on' : ''));
      b.type = 'button';
      b.appendChild(levelEl(p.level));
      b.appendChild(el('span', 't', p.title));
      b.appendChild(el('span', 's', p.story));
      b.addEventListener('click', () => { S.pick = p.id; renderProblems(); });
      box.appendChild(b);
    });
  }
  function dice() {
    const r = (a) => a[Math.floor(Math.random() * a.length)];
    $('createWord').value = r(WORDS_A) + r(WORDS_B);
  }
  $('diceBtn').addEventListener('click', dice);
  $('createForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!$('createWord').value.trim()) dice();
    const btn = e.submitter || $('createForm').querySelector('.primary');
    btn.disabled = true;
    const d = await api('create', { word: $('createWord').value, problemId: S.pick });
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
    enterRoom(w, 'join');
  });

  // ------------------------------------------------------------ 部屋
  async function enterRoom(word, action) {
    const btn = $('joinForm').querySelector('.primary');
    btn.disabled = true;
    const d = await api(action, { word });
    btn.disabled = false;
    if (!d.ok) { if (d.status !== 401) toLobby(d.error); return; }
    applyRoom(d, word);
  }
  function loadChat() {
    S.chat = []; S.questions = 0; S.guesses = 0; S.hideResult = false; S.shownCount = false; S.seenHints = [];
    try {
      const raw = sessionStorage.getItem('ug:chat:' + S.rid);
      if (raw) { const o = JSON.parse(raw); S.chat = o.chat || []; S.questions = o.questions || 0; S.guesses = o.guesses || 0; S.hideResult = !!o.hideResult; S.shownCount = !!o.shownCount; S.seenHints = o.seenHints || []; }
    } catch (e) { /* noop */ }
  }
  function saveChat() {
    try { sessionStorage.setItem('ug:chat:' + S.rid, JSON.stringify({ chat: S.chat.filter((m) => !m.pending), questions: S.questions, guesses: S.guesses, hideResult: S.hideResult, shownCount: S.shownCount, seenHints: S.seenHints })); } catch (e) { /* noop */ }
  }
  function applyRoom(d, word) {
    if (d.now) S.offset = d.now - Date.now();
    const room = d.room;
    if (word) { S.word = word; try { sessionStorage.setItem('ug:word', word); } catch (e) { /* noop */ } }
    if (room.rid !== S.rid) { S.rid = room.rid; loadChat(); setMode('ask'); }
    S.room = room;
    S.needJoin = !room.me.joined;
    S.needWin = !room.me.done && S.chat.some((m) => m.t === 'j' && m.ok);
    $('roomTag').hidden = false;
    $('roomTag').textContent = 'あいことば：' + room.word;
    $('leaveBtn').hidden = false;
    render();
    startPoll();
  }
  function startPoll() {
    if (S.poll) return;
    S.poll = setInterval(async () => {
      if (!S.word) return;
      const d = await api('state', { word: S.word, claimJoin: S.needJoin, claimWin: S.needWin });
      if (d.ok) applyRoom(d);
      else if (d.status === 404) toLobby('部屋が見つからなくなりました（時間が切れたかもしれません）');
    }, POLL);
  }
  function stopPoll() { if (S.poll) clearInterval(S.poll); S.poll = 0; }
  $('leaveBtn').addEventListener('click', () => toLobby());
  $('logoutBtn').addEventListener('click', () => { toLobby(); window.BlockAuth.logout(); });

  // ------------------------------------------------------------ 表示
  function render() {
    const r = S.room;
    if (!r) return;
    if (r.phase === 'waiting') return renderWaiting();
    renderPlay();
  }
  // 先生は名前が「先生」のことが多いので、そのときは（先生）をつけない
  const label = (p) => p.name + (p.role === 'teacher' && p.name !== '先生' ? '（先生）' : '');
  function chipEl(p) {
    const c = el('span', 'chip' + (p.me ? ' me' : '') + (p.role === 'teacher' ? ' teacher' : ''));
    c.appendChild(el('span', 'av', (p.name || '?').slice(0, 1)));
    c.appendChild(el('span', '', label(p)));
    return c;
  }
  function renderWaiting() {
    const r = S.room;
    show('waiting');
    $('count').hidden = true;
    $('waitWord').textContent = r.word;
    $('waitLevel').replaceWith(Object.assign(levelEl(r.problem.level), { id: 'waitLevel' }));
    $('waitTitle').textContent = '問題：' + r.problem.title;
    const box = $('waitPlayers');
    box.textContent = '';
    r.players.forEach((p) => box.appendChild(chipEl(p)));
    $('waitHost').hidden = !r.isHost;
    $('waitMsg').hidden = r.isHost;
    if (r.isHost) $('waitSelect').value = '';
  }
  $('startBtn').addEventListener('click', async () => {
    $('startBtn').disabled = true;
    const d = await api('start', { word: S.word });
    $('startBtn').disabled = false;
    if (!d.ok) { $('waitErr').textContent = d.error; return; }
    $('waitErr').textContent = '';
    applyRoom(d);
  });
  async function changeProblem(sel, errBox) {
    if (!sel.value) { errBox.textContent = '問題をえらんでね'; return; }
    const d = await api('next', { word: S.word, problemId: sel.value });
    if (!d.ok) { errBox.textContent = d.error; return; }
    errBox.textContent = '';
    applyRoom(d);
  }
  $('waitChange').addEventListener('click', () => changeProblem($('waitSelect'), $('waitErr')));
  $('nextBtn').addEventListener('click', () => changeProblem($('nextSelect'), $('playErr')));
  $('endBtn').addEventListener('click', async () => {
    if (!confirmEnd()) return;
    const d = await api('end', { word: S.word });
    if (!d.ok) { $('playErr').textContent = d.error; return; }
    applyRoom(d);
  });
  // 確認は画面の中で行う（ブラウザのダイアログは使わない）：1回目で文字が変わり、3秒以内にもう1回押すと終わる
  let endArmed = 0;
  function confirmEnd() {
    if (Date.now() - endArmed < 3000) { endArmed = 0; $('endBtn').textContent = '終わりにして真相を見せる'; return true; }
    endArmed = Date.now();
    $('endBtn').textContent = 'もう一度押すと終わります';
    setTimeout(() => { if (endArmed && Date.now() - endArmed >= 3000) { endArmed = 0; $('endBtn').textContent = '終わりにして真相を見せる'; } }, 3100);
    return false;
  }

  function renderPlay() {
    const r = S.room;
    show('play');
    $('pLevel').replaceWith(Object.assign(levelEl(r.problem.level), { id: 'pLevel' }));
    $('pTitle').textContent = r.problem.title;
    $('pStory').textContent = r.problem.story || '';
    $('hostBox').hidden = !r.isHost;
    $('endBtn').hidden = r.phase !== 'playing';
    $('nextBox').hidden = r.phase !== 'ended';
    renderRank();
    renderHints();
    renderHostHints();
    renderLog();
    renderResult();
    updateComposer();
    tick();
  }
  function renderRank() {
    const r = S.room;
    const ol = $('rank');
    ol.textContent = '';
    r.players.forEach((p) => {
      const li = el('li', (p.me ? 'me ' : '') + (p.rank ? 'r' + p.rank : ''));
      li.appendChild(el('span', 'no', p.rank ? String(p.rank) : '–'));
      li.appendChild(el('span', 'nm', label(p)));
      if (p.done) {
        const tm = el('span', 'tm', fmt(p.done.time, true));
        tm.appendChild(el('small', '', '質問' + p.done.questions + '回' + (p.done.hints ? ' ・ヒント' + p.done.hints : '')));
        li.appendChild(tm);
      } else li.appendChild(el('span', 'thinking', r.phase === 'ended' ? '–' : '考え中…'));
      ol.appendChild(li);
    });
  }
  // ------------------------------------------------------------ ヒント
  function renderHints() {
    const r = S.room;
    const hints = (r.hints || []).slice().sort((a, b) => a.level - b.level);
    $('hintCard').hidden = !hints.length;
    const ol = $('hintList');
    ol.textContent = '';
    hints.forEach((h) => {
      const li = el('li');
      li.appendChild(el('span', 'hl l' + h.level, 'ヒント' + h.level));
      li.appendChild(el('span', '', h.text));
      ol.appendChild(li);
    });
    const fresh = hints.filter((h) => !S.seenHints.includes(h.level));
    if (!fresh.length) return;
    S.seenHints = S.seenHints.concat(fresh.map((h) => h.level));
    saveChat();
    if (r.isHost || r.phase !== 'playing') return;
    const card = $('hintCard');
    card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
    toast('先生から ヒント' + fresh.map((h) => h.level).join('・') + ' が届いたよ！');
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
  // 先生：送る前のヒントを見て、えらんで送る（まちがい防止に、もう一度押すと送る）
  function renderHostHints() {
    const r = S.room;
    const list = r.hostHints || [];
    $('hintSend').hidden = !r.isHost || r.phase !== 'playing' || !list.length;
    const box = $('hintBtns');
    box.textContent = '';
    list.forEach((h) => {
      const row = el('div', 'hs-row' + (h.sent ? ' sent' : ''));
      const top = el('div', 'hs-top');
      top.appendChild(el('span', 'hl l' + h.level, 'ヒント' + h.level));
      const btn = el('button', h.sent ? 'ghost' : 'primary' + (S.hintArmed === h.level ? ' armed' : ''), h.sent ? '送信済み' : S.hintArmed === h.level ? 'もう一度押して送る' : '送る');
      btn.type = 'button';
      btn.disabled = h.sent;
      btn.addEventListener('click', () => sendHint(h.level));
      top.appendChild(btn);
      row.appendChild(top);
      row.appendChild(el('p', '', h.text));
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
    const d = await api('hint', { word: S.word, level });
    if (!d.ok) { $('playErr').textContent = d.error; renderHostHints(); return; }
    applyRoom(d);
  }

  function renderLog() {
    const log = $('log');
    log.textContent = '';
    if (!S.chat.length) {
      const e = el('div', 'log-empty');
      e.appendChild(el('p', '', 'まずは質問してみよう'));
      e.appendChild(el('span', '', '例：「男は大人ですか？」「それは夜の出来事ですか？」'));
      log.appendChild(e);
    }
    S.chat.forEach((m) => log.appendChild(msgEl(m)));
    if (S.room && S.room.truth && S.hideResult) {
      const t = el('div', 'truth');
      t.appendChild(el('h3', '', '真相'));
      t.appendChild(el('p', '', S.room.truth));
      log.appendChild(t);
    }
    log.scrollTop = log.scrollHeight;
  }
  function msgEl(m) {
    if (m.t === 'q' || m.t === 'g') {
      const w = el('div', 'msg q' + (m.t === 'g' ? ' guess' : ''));
      w.appendChild(el('div', 'bubble', (m.t === 'g' ? '答え：' : '') + m.text));
      w.appendChild(el('div', 'meta', (m.t === 'g' ? '回答' : 'Q') + m.n + ' ・ ' + fmt(m.at)));
      return w;
    }
    const w = el('div', 'msg a' + (m.pending ? ' wait' : ''));
    const row = el('div', 'row');
    if (m.pending) {
      const ty = el('span', 'typing'); ty.appendChild(el('i')); ty.appendChild(el('i')); ty.appendChild(el('i'));
      row.appendChild(ty);
      row.appendChild(el('span', '', m.t === 'j' ? '判定中…' : '考え中…'));
      w.appendChild(row);
      return w;
    }
    if (m.t === 'j') {
      w.appendChild(el('div', 'judge ' + (m.ok ? 'ok' : 'ng'), (m.ok ? '正解！ ' : 'ざんねん… ') + (m.text || '')));
      return w;
    }
    if (m.t === 'e') { w.appendChild(el('div', 'judge ng', m.text)); return w; }
    row.appendChild(el('span', 'stamp ' + (STAMP[m.answer] || 'cant'), m.answer));
    if (m.important) row.appendChild(el('span', 'badge-key', '重要'));
    w.appendChild(row);
    if (m.comment) w.appendChild(el('div', 'cm', m.comment));
    return w;
  }
  function renderResult() {
    const r = S.room;
    const me = r.me.done;
    const showIt = !!r.truth && !S.hideResult;
    $('result').hidden = !showIt;
    if (!showIt) return;
    if (me) {
      const mine = r.players.find((p) => p.me);
      $('resEyebrow').textContent = '正解！';
      $('resTime').textContent = fmt(me.time, true);
      $('resSub').textContent = (mine && mine.rank ? '第' + mine.rank + '位' : '') + ' ・ 質問' + me.questions + '回 ・ 回答' + me.guesses + '回';
    } else {
      $('resEyebrow').textContent = '終了';
      $('resTime').textContent = '時間切れ';
      $('resSub').textContent = '真相はこちら';
    }
    $('resTruth').textContent = r.truth;
  }
  $('resLog').addEventListener('click', () => { S.hideResult = true; saveChat(); renderPlay(); });

  // ------------------------------------------------------------ タイマー・カウントダウン
  function tick() {
    const r = S.room;
    if (!r || r.phase === 'waiting') return;
    const left = r.startAt - now();
    const counting = r.phase === 'playing' && left > 0;
    $('count').hidden = !counting;
    if (counting) {
      const n = String(Math.ceil(left / 1000));
      if ($('countN').textContent !== n) { const c = $('countN'); c.textContent = n; c.style.animation = 'none'; void c.offsetWidth; c.style.animation = ''; }
      $('pStory').style.visibility = 'hidden';
    } else $('pStory').style.visibility = '';
    if (!counting && r.phase === 'playing' && !S.shownCount) { S.shownCount = true; saveChat(); updateComposer(); setTimeout(() => $('input').focus(), 30); }
    let t = 0;
    if (r.me.done) t = r.me.done.time;
    else if (r.phase === 'ended') t = (r.endedAt || now()) - r.startAt;
    else t = now() - r.startAt;
    $('timer').textContent = fmt(t);
    $('timer').classList.toggle('done', !!r.me.done);
    $('statQ').textContent = r.me.done ? r.me.done.questions : S.questions;
    $('statG').textContent = r.me.done ? r.me.done.guesses : S.guesses;
  }
  setInterval(tick, 200);

  // ------------------------------------------------------------ 質問・回答
  function canPlay() {
    const r = S.room;
    return r && r.phase === 'playing' && now() >= r.startAt && !r.me.done;
  }
  function updateComposer() {
    const ok = canPlay();
    $('input').disabled = !ok || S.busy;
    $('sendBtn').disabled = !ok || S.busy;
    $('tabAsk').disabled = !ok;
    $('tabGuess').disabled = !ok;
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
    inp.focus();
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
    const at = now() - S.room.startAt;
    S.busy = true; updateComposer();
    inp.value = ''; grow();
    const mode = S.mode;
    const n = mode === 'ask' ? S.questions + 1 : S.guesses + 1;
    S.chat.push({ t: mode === 'ask' ? 'q' : 'g', text, n, at });
    const wait = { t: mode === 'ask' ? 'a' : 'j', pending: true };
    S.chat.push(wait);
    renderLog();
    let d;
    if (mode === 'ask') {
      const history = [];
      for (let i = 0; i < S.chat.length - 1; i++) if (S.chat[i].t === 'q' && S.chat[i + 1] && S.chat[i + 1].t === 'a' && !S.chat[i + 1].pending) history.push({ q: S.chat[i].text, a: S.chat[i + 1].answer });
      d = await api('ask', { word: S.word, rid: S.rid, question: text, history });
    } else {
      d = await api('guess', { word: S.word, rid: S.rid, guess: text, questions: S.questions, guesses: n });
    }
    S.chat.splice(S.chat.indexOf(wait), 1);
    S.busy = false;
    if (!d.ok) {
      S.chat.pop();
      inp.value = text; grow();
      $('playErr').textContent = d.error || '送れませんでした';
      renderLog(); updateComposer();
      return;
    }
    if (mode === 'ask') {
      S.questions = n;
      S.chat.push({ t: 'a', answer: d.answer, important: d.important, comment: d.comment });
    } else {
      S.guesses = n;
      S.chat.push({ t: 'j', ok: d.correct, text: d.feedback });
    }
    saveChat();
    if (d.correct && d.room) { confetti(); applyRoom(d); return; }
    renderLog(); updateComposer(); tick();
    inp.focus();
  });

  function confetti() {
    const box = $('confetti');
    const colors = ['#0F5C63', '#B7862C', '#15803D', '#0D1B2A', '#0E7490', '#B42318'];
    for (let i = 0; i < 90; i++) {
      const c = el('i');
      c.style.left = Math.random() * 100 + 'vw';
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = Math.random() * 0.6 + 's';
      c.style.animationDuration = 2 + Math.random() * 1.6 + 's';
      box.appendChild(c);
    }
    setTimeout(() => { box.textContent = ''; }, 4500);
  }

  // ------------------------------------------------------------ はじめ
  window.addEventListener('blockai-auth', (e) => onAuth(e.detail && e.detail.user));
  window.BlockAuth.ready.then(() => {
    if (!window.BlockAuth.enabled) { $('bootMsg').textContent = 'ログインのしくみが設定されていないため、使えません（先生に連絡してね）'; return; }
    const u = window.BlockAuth.user();
    if (u && !S.user) onAuth(u);
  });
})();
