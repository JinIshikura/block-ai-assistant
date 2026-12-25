// 今日やること（生徒の画面）：登録 → AIの確認 → 作業中の小さいバー → 途中の質問 → ふり返り
//  /lock/ の中で動く。画面の大きさは、親（/bridge/lock.js）に bai-mode で伝える。しくみは /api/plan（lib/plan.js）
//  サーバーにつながらないときは、授業が止まらないように、Scratch を使えるままにする（登録のとちゅうで切れたときも）
(function () {
  'use strict';
  const L = window.BaiLock;
  const box = document.getElementById('plan');
  const waitEl = document.querySelector('.wait');
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const REASONS = ['時間が足りない', 'むずかしい', '気が変わった'];
  const FORCE = { mid: 3 * 60e3, end: 5 * 60e3 }; // 答えないまま、この時間がたったら画面を止める
  let me = null; // ログイン中の生徒
  let S = null; // 画面のようす
  let D = null; // サーバーの返事
  let off = 0; // サーバーとの時計のずれ
  let pollT = 0;
  let run = 0; // 生徒が変わったときに、前の動きを止めるための番号
  const HERO = ['主人公', '敵', 'アイテム']; // スプライトの名前がわからないときの「だれ」

  const now = () => Date.now() + off;
  const plan = () => D.plan;
  const undone = () => plan().tasks.filter((t) => !t.done);
  const doneT = () => plan().tasks.filter((t) => t.done);
  const approved = () => plan().tasks.length > 0 || plan().pass;
  const fresh = () => ({ scr: '', list: [], text: '', err: '', note: '', open: true, edit: false, busy: '', ask: '', askAt: 0, forced: false, snooze: 0, snoozeTo: 0, re: {}, end: null, pic: '', inited: false, touched: false, fails: 0, free: false, names: [], who: '' });

  // ---------------------------------------------------------------
  // サーバー・親とのやりとり
  // ---------------------------------------------------------------
  async function call(action, extra) {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), action === 'submit' || action === 'redo' ? 22000 : 10000);
    try {
      const r = await fetch('/api/plan', { method: 'POST', credentials: 'same-origin', signal: c.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + window.BlockAuth.token() }, body: JSON.stringify(Object.assign({ action }, extra || {})) });
      const d = await r.json();
      d.status = r.status;
      return d;
    } catch (e) { return { ok: false, down: true, error: 'サーバーにつながらないよ。もう一度おしてね' }; } finally { clearTimeout(t); }
  }
  let asks = 0;
  const waiting = {};
  function askParent(what, ms) {
    return new Promise((ok) => {
      const id = 'q' + (++asks);
      waiting[id] = ok;
      L.tell({ kind: 'bai-ask', id, what });
      setTimeout(() => { if (waiting[id]) { delete waiting[id]; ok(''); } }, ms || 1200);
    });
  }
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || !e.data) return;
    if (e.data.kind === 'bai-ans' && waiting[e.data.id]) { const f = waiting[e.data.id]; delete waiting[e.data.id]; f(e.data.value || ''); }
    if (e.data.kind === 'bai-page') { L.page = e.data.page || L.page; if (S && D) size(); }
  });
  // ほかのタブ（Scratch と学習）にも、すぐ伝える
  let bc = null;
  try { bc = new BroadcastChannel('bai-plan'); bc.onmessage = () => { if (D && S && !S.busy) poll(); }; } catch (e) { bc = null; }
  const tellTabs = () => { try { if (bc) bc.postMessage(1); } catch (e) { /* noop */ } };

  // ---------------------------------------------------------------
  // 始まり・見にいく間隔
  // ---------------------------------------------------------------
  async function start(u) {
    me = u; run++;
    clearTimeout(pollT);
    S = fresh(); D = null;
    await poll();
  }
  function later(ms) { clearTimeout(pollT); const r = run; pollT = setTimeout(() => { if (r === run) poll(); }, ms); }
  async function poll() {
    const r = run;
    const d = await call('get', D && D.active ? { lite: true } : {}); // あらすじの絵などは、はじめの1回だけもらう
    if (r !== run) return;
    if (S.busy) { later(5000); return; }
    if (!d.ok) {
      if (d.status === 401) { box.hidden = true; L.tell('bai-unlock'); return; } // ログインが切れた：止めない
      if (!D || !D.active) { mode('hide'); later(30000); } else { failed(d); later(S.fails > 1 ? 12000 : 6000); }
      return;
    }
    if (!d.active) {
      D = null; box.hidden = true; S = fresh();
      if (d.later) { mode('hide'); later(60000); } else L.tell('bai-unlock');
      return;
    }
    const back = S.free;
    S.fails = 0; S.free = false;
    apply(d, undefined, true);
    if (back) { if (S.scr === 'list' && !S.edit && S.list.some((x) => x.t.trim())) { ACT.submit(); return; } render(); }
    later(S.scr === 'wait' ? 4000 : S.scr === 'list' || S.scr === 'check' ? 6000 : document.hidden ? 90000 : 40000);
  }
  // 登録や許可待ちのとちゅうで、サーバーに2回つづけてつながらない → 授業が止まらないように、Scratch を使えるようにする
  //  つながったら、書いてあったタスクを自分で送り直す
  const stuckScr = () => ['list', 'check', 'wait'].includes(S.scr) && !(S.edit && plan().gate === 'work');
  function failed(d) {
    if (!d.down && !(d.status >= 500)) return;
    S.fails++;
    if (S.fails > 1 && !S.free && D && D.active && stuckScr()) { S.free = true; render(); }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && D && S && !S.busy) later(300); });

  // quiet：見にいっただけのとき。変わっていなければ描き直さない（漢字の変換中に入力がこわれないように）
  function apply(d, note, quiet) {
    const was = S.scr;
    const before = quiet && D ? JSON.stringify([D.plan, S.scr]) : '';
    D = Object.assign({}, D && D.active ? { recap: D.recap, left: D.left, next: D.next, learn: D.learn, max: D.max, acts: D.acts, whole: D.whole } : {}, d);
    off = d.now - Date.now();
    const p = plan();
    if (note !== undefined) S.note = note;
    if (p.gate === 'work' && approved()) {
      if (S.edit) return;
      if (S.scr === 'end' || S.scr === 'card') { if (JSON.stringify([p, S.scr]) !== before) render(); return; }
      if (was !== 'work') {
        // 先生がまとめて許可したとき、まだ送っていなかったタスクも登録する
        const kept = p.pass && !p.tasks.length && (was === 'list' || !was) ? unsent() : [];
        if (kept.length) { const s = S; setTimeout(() => { if (s === S && plan().pass && !plan().tasks.length && !S.busy) send('adopt', { tasks: kept }, '', '先生が通したよ。書いたタスクも登録したよ'); }, 0); }
        clearDraft();
        const back = was === 'list' || was === 'check' || was === 'wait';
        if (back && note === undefined) S.note = p.pass ? '先生が通したよ。タスクはあとで足してね' : p.by === 'teacher' ? '先生がOKしたよ！ できたら□をおしてね' : 'Scratchを使えるよ。できたら□をおしてね';
        S.open = back;
        S.scr = 'work'; S.err = ''; S.touched = false;
        if (back) { const s = S; setTimeout(() => { if (s === S && S.scr === 'work' && !S.touched && !S.ask) { S.open = false; S.note = ''; render(); } }, 12000); }
      }
    } else if (p.gate === 'check' && p.draft) { if (quiet && S.relist) return; S.relist = false; S.edit = false; S.scr = 'check'; } else if (p.gate === 'wait') { S.edit = false; S.scr = 'wait'; } else {
      if (approved()) S.edit = true; // 作業中に変えたタスクを、先生が「もどす」にした
      if (was !== 'list' || !S.inited || (p.msg && p.msg !== S.msg)) initList();
      S.scr = 'list';
      if (was !== 'list') askNames();
    }
    S.msg = p.msg;
    due();
    if (before !== JSON.stringify([p, S.scr])) render();
  }

  // ---------------------------------------------------------------
  // 登録の画面の一覧（送るまでは、このPCに下書きを残す）
  // ---------------------------------------------------------------
  const dkey = () => 'baiplan:' + me.id + ':' + new Date(now() + 9 * 3600e3).toISOString().slice(0, 10);
  function saveDraft() { if (S.edit) return; try { localStorage.setItem(dkey(), JSON.stringify({ list: S.list, text: S.text })); } catch (e) { /* noop */ } }
  function clearDraft() { try { Object.keys(localStorage).filter((k) => k.indexOf('baiplan:') === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* noop */ } }
  function initList() {
    S.inited = true; S.err = '';
    const p = plan();
    if (p.draft && p.draft.length) { S.list = p.draft.map((x) => ({ id: x.id, t: x.t })); return; }
    try { const d = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (d && Array.isArray(d.list)) { S.list = d.list; S.text = d.text || ''; return; } } catch (e) { /* noop */ }
    // 前回えらんだ1つ目（なければ、のこりの1つ目）は、はじめから入れておく
    const first = D.next || (D.left || [])[0];
    S.list = approved() ? undone().map((t) => ({ id: t.id, t: t.t })) : first ? [{ t: first, first: D.next ? 'きみが前回えらんだ1つ目' : '前回ののこり' }] : [];
  }
  // 送る前のタスク（画面にあるもの。開き直したときは、このPCに残した下書き）
  function unsent() {
    let l = S.list, x = S.text;
    if (!l.length && !x) { try { const d = JSON.parse(localStorage.getItem(dkey()) || 'null'); if (d && Array.isArray(d.list)) { l = d.list; x = d.text || ''; } } catch (e) { /* noop */ } }
    return l.map((y) => String(y.t || '')).concat(x || []).map((t) => t.trim()).filter(Boolean).slice(0, 6).map((t) => ({ t }));
  }
  // 「おすだけで足す」の「だれ」：作品のスプライトの名前。Scratch の準備ができるまで、何度か聞く
  async function askNames() {
    const s = S;
    for (let i = 0; i < 20 && s === S && S.scr === 'list'; i++) {
      const v = await askParent('names', 1000);
      if (s !== S) return;
      if (Array.isArray(v) && v.length) { S.names = v.map(String); const el = box.querySelector('.tap'); if (el) el.innerHTML = vTap(); return; }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
  function whoList() {
    const n = [...new Set(S.names.filter((x) => !/^(スプライト|sprite)\s*\d*$/i.test(x)))].slice(0, 6);
    return n.length > 2 ? n : [...new Set(n.concat(HERO))].slice(0, 5);
  }
  function add(t, own) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    if (!t) return false;
    if (S.list.some((x) => x.t.trim() === t)) { S.err = '同じタスクがもう入っているよ'; return false; }
    if (S.list.length >= (D.max || 6)) { S.err = '登録できるのは' + (D.max || 6) + 'つまで。のこりは次回にしよう'; return false; }
    S.list.push(own ? { t, own: true } : { t }); S.err = '';
    return true;
  }

  // ---------------------------------------------------------------
  // 途中の質問・ふり返りの時間
  // ---------------------------------------------------------------
  function due() {
    if (!D || S.scr !== 'work' || S.busy) return;
    const p = plan();
    const t = now();
    let a = '';
    if (D.end && t >= D.end && t < D.close && !p.end && t >= S.snoozeTo) a = 'end';
    else if (D.mid && t >= D.mid && (!D.end || t < D.end - (D.sim ? 60e3 : 5 * 60e3)) && !p.midAt && undone().length) a = 'mid';
    if (S.ask === 'stuck') return;
    if (a !== S.ask) { S.ask = a; S.askAt = a ? Date.now() : 0; S.forced = false; if (a) { S.open = true; S.note = ''; } render(); }
  }
  setInterval(() => {
    if (!D || !S || S.scr !== 'work') return;
    due();
    // 見えていない間は、待ち時間に数えない
    if (S.ask !== 'mid' && S.ask !== 'end') return;
    if (document.hidden || !visible()) { S.askAt += 5000; return; }
    if (S.forced) return;
    if (Date.now() - S.askAt < (D.sim ? 60e3 : FORCE[S.ask])) return;
    if (S.ask === 'end') openEnd(); else { S.forced = true; render(); }
  }, 5000);
  // 作品の絵を、ときどき残す（ふり返りまで行かなかった子にも、次回のあらすじに出せるように）
  setInterval(() => { if (D && S && S.scr === 'work' && !document.hidden && visible()) sendPic(); }, 10 * 60e3);
  async function sendPic() {
    const url = await askParent('pic', 3000);
    if (!/^data:image\/jpeg;base64,/.test(url)) return '';
    const img = url.length < 78000 ? url : await shrink(url);
    if (img) call('pic', { img });
    return img;
  }
  function shrink(url) {
    return new Promise((ok) => {
      const i = new Image();
      i.onload = () => { try { const c = document.createElement('canvas'); c.width = 280; c.height = 210; c.getContext('2d').drawImage(i, 0, 0, 280, 210); const u = c.toDataURL('image/jpeg', 0.6); ok(u.length < 78000 ? u : ''); } catch (e) { ok(''); } };
      i.onerror = () => ok('');
      i.src = url;
    });
  }

  // ---------------------------------------------------------------
  // 画面の大きさ
  // ---------------------------------------------------------------
  const visible = () => (L.page.editor || L.page.learn) && !L.page.app;
  const isFull = () => !S.free && (S.scr !== 'work' || S.forced);
  let last = '';
  function mode(m, o) {
    const x = Object.assign({ kind: 'bai-mode', mode: m }, o || {});
    const k = JSON.stringify(x);
    if (k === last) return;
    last = k;
    L.tell(x);
  }
  function size() {
    if (isFull()) { mode('full', { dim: !!(S.scr === 'work' || S.edit || S.scr === 'end' || S.scr === 'card') }); return; }
    if (!visible()) { mode('hide'); return; }
    const b = box.querySelector('.bar');
    mode('bar', { h: b ? Math.ceil(b.getBoundingClientRect().height) || 44 : 44 });
  }
  if (window.ResizeObserver) new ResizeObserver(() => { if (S && D && !isFull()) size(); }).observe(box);

  // ---------------------------------------------------------------
  // 画面を作る
  // ---------------------------------------------------------------
  const svg = (d, s, c, w) => '<svg width="' + s + '" height="' + s + '" viewBox="0 0 18 18" fill="none" stroke="' + (c || 'currentColor') + '" stroke-width="' + (w || 2.2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const I = { x: '<path d="M4 4l10 10M14 4L4 14"/>', up: '<path d="M9 15V4M4 9l5-5 5 5"/>', ok: '<path d="M3 10l4 4L15 4"/>', plus: '<path d="M9 3v12M3 9h12"/>', q: '<path d="M6 7a3 3 0 1 1 4.5 2.6C9.4 10.3 9 10.8 9 12M9 15v.1"/>', down: '<path d="M4 7l5 5 5-5"/>', fold: '<path d="M4 11l5-5 5 5"/>', grip: '<path d="M6 5v.1M6 9v.1M6 13v.1M11 5v.1M11 9v.1M11 13v.1"/>' };
  const b = (act, label, cls, more) => '<button type="button" data-a="' + act + '"' + (cls ? ' class="' + cls + '"' : '') + (more || '') + '>' + label + '</button>';
  const md = (d) => { const m = /^\d+-(\d+)-(\d+)$/.exec(d || ''); return m ? Number(m[1]) + '月' + Number(m[2]) + '日' : ''; };
  const errP = () => '<p class="err" aria-live="polite">' + esc(S.err) + '</p>';

  // おすだけで足す：「だれ」をえらんで、「どうなる」をおす
  function vTap() {
    const has = (t) => S.list.some((x) => x.t.trim() === t);
    const chip = (t, label) => b('quick', svg(has(t) ? I.ok : I.plus, 14) + '<span>' + esc(label || t) + '</span>', 'sm chip' + (has(t) ? ' on' : ''), ' data-t="' + esc(t) + '" data-k="q' + esc(t) + '" aria-label="' + esc(t) + '" aria-pressed="' + has(t) + '"');
    const w = whoList();
    const who = w.includes(S.who) ? S.who : w[0];
    return '<div class="row who" role="group" aria-label="だれ">' + w.map((t) => b('who', esc(t), 'sm' + (t === who ? ' on' : ''), ' data-t="' + esc(t) + '" data-k="w' + esc(t) + '" aria-pressed="' + (t === who) + '"')).join('') + '</div>' +
      '<div class="chips">' + (D.acts || []).map((a) => chip(who + a, '…' + a)).join('') + '</div><b>ゲームぜんたい</b><div class="chips">' + (D.whole || []).map((t) => chip(t)).join('') + '</div>';
  }
  function vList() {
    const r = D.recap;
    const has = (t) => S.list.some((x) => x.t.trim() === t);
    const quick = (S.edit && plan().tasks.length ? [] : (D.next ? [D.next] : []).concat(D.left || [])).concat(D.learn || []);
    const wait = S.busy === 'submit';
    return '<div class="full"><div class="card wide">' +
      (r && !S.edit ? '<div class="recap">' + (r.pic ? '<img src="' + esc(r.pic) + '" alt="前回の最後の画面">' : '') + '<div><span>前回のあらすじ　' + md(r.date) + '</span><b>' + esc(r.text) + '</b></div></div>' : '') +
      (plan().msg && (!S.edit || plan().gate === 'list') ? '<p class="msg">先生から：' + esc(plan().msg) + '</p>' : '') +
      (S.edit ? '<p class="sub">できたタスクは消えないよ。何回変えても大丈夫。</p>' : '') +
      '<div class="two"><div class="l col"><div class="row"><h1>今日やること' + (S.list.length ? '　' + S.list.length + 'つ' : '') + '</h1><span class="sub">2〜4つがちょうどいいよ</span></div>' +
      (S.list.length ? '' : '<p class="empty">まだ登録していないよ</p>') +
      S.list.map((x, i) => '<div class="item">' + (x.first ? '<small>' + esc(x.first) + '</small>' : '') + '<div class="row"><span class="no" aria-hidden="true">' + (i + 1) + '</span><input data-i="' + i + '" data-k="li' + i + '" value="' + esc(x.t) + '" maxlength="40" autocomplete="off" aria-label="タスク' + (i + 1) + '"' + (wait ? ' disabled' : '') + '>' +
        b('up', svg(I.up, 18, '#555B63'), 'icon', ' data-i="' + i + '" data-k="up' + i + '" aria-label="タスク' + (i + 1) + 'を上へ"') + b('del', svg(I.x, 18, '#555B63'), 'icon', ' data-i="' + i + '" data-k="del' + i + '" aria-label="タスク' + (i + 1) + 'を消す"') + '</div></div>').join('') +
      '<div class="own col"><label for="ptext">右のボタンをおすか、自分の言葉で足す</label><div class="row" style="flex-wrap:nowrap"><input id="ptext" data-k="text" value="' + esc(S.text) + '" maxlength="40" autocomplete="off" placeholder="例：当たると音が鳴る（短くてOK）"' + (wait ? ' disabled' : '') + '>' + b('add', '足す', 'vio', ' data-k="add" style="flex:none"') + '</div></div>' +
      errP() +
      '<div class="row">' + (S.edit ? b('cancel', '変えずにもどる') : '') + b('submit', wait ? 'AIが見ているよ…' : (S.edit ? 'これにする' : 'これで始める') + (S.list.some((x) => x.own) ? '（AIが確認）' : ''), 'pri grow', wait ? ' disabled' : '') + '</div></div>' +
      '<div class="r col"><h2>タスクを足す</h2>' +
      (quick.length ? '<div class="row">' + quick.map((t) => b('quick', svg(has(t) ? I.ok : I.plus, 15) + '　' + esc(t), 'sm' + (has(t) ? ' on' : ''), ' data-t="' + esc(t) + '" data-k="q' + esc(t) + '" aria-pressed="' + has(t) + '"')).join('') + '</div>' : '') +
      (D.acts ? '<b>おすだけで足す（だれが、どうなる？）</b><div class="tap col">' + vTap() + '</div>' : '') +
      '</div></div></div></div>';
  }
  function vCheck() {
    const l = plan().draft || [];
    const ng = l.filter((x) => !x.ok).length;
    return '<div class="full"><div class="card"><h1>' + (ng ? 'あと' + ng + 'つだけ教えてね' : '全部OK！') + '</h1>' +
      l.map((x) => {
        const three = x.tries >= 2;
        return '<div class="chk' + (x.ok ? '' : ' ng') + '"><div class="top">' + svg(x.ok ? I.ok : I.q, 24, null, 2) + '<b>' + esc(x.t) + '</b>' + (x.ok ? '<span>OK</span>' : '') + '</div>' + (x.ok ? '' :
          '<p>' + (three ? 'いっしょに決めよう。3つから1つえらべばOKだよ。' : esc(x.q)) + '</p>' +
          (x.opts || []).map((t, i) => b('pick', esc(t), 'vio', ' data-id="' + x.id + '" data-i="' + i + '" data-k="p' + x.id + '-' + i + '"')).join('') +
          (three ? '' : '<div class="row" style="flex-wrap:nowrap"><input data-re="' + x.id + '" data-k="re' + x.id + '" value="' + esc(S.re[x.id] || '') + '" maxlength="40" autocomplete="off" aria-label="自分の言葉で書き直す" placeholder="自分の言葉で書き直す">' + b('redo', S.busy === 'redo' + x.id ? '見ているよ…' : 'これにする', '', ' data-id="' + x.id + '" style="flex:none"' + (S.busy ? ' disabled' : '')) + '</div>') +
          '<div>' + b('drop', 'このタスクは今日やめる', 'sm', ' data-id="' + x.id + '"') + '</div>') + '</div>';
      }).join('') + errP() +
      '<div class="row">' + (approved() ? b('cancel', '変えずにもどる') : b('tolist', '一覧にもどる')) + (ng ? b('wait', '先生に見てもらう') : b('start', '始める', 'pri grow')) + '</div></div></div>';
  }
  function vWait() {
    const down = S.aiDown || (plan().draft || []).some((x) => !x.ok && !x.q);
    return '<div class="full"><div class="card"><h1>先生に見てもらっているよ</h1>' + (down ? '<p class="msg">いまAIとつながらないので、先生が見てくれるよ。</p>' : '') +
      '<div class="box col" style="gap:4px">' + (plan().draft || []).map((x) => '<span>' + esc(x.t) + '</span>').join('') + '</div><p class="sub">先生がOKすると、自動で始まるよ。先生に声をかけてね。</p>' +
      '<div class="row">' + (approved() ? b('cancel', '変えずにもどる') : '') + b('unwait', down ? '書き直す' : 'AIの案から選ぶ') + '</div></div></div>';
  }
  const midBtns = () => b('mid', 'このまま進める', '', ' data-v="go"') + b('mid', 'タスクを変える', '', ' data-v="change"') + b('mid', 'つまった', '', ' data-v="stuck"');
  function vWork() {
    const p = plan();
    const cur = undone()[0];
    if (S.forced) return '<div class="full"><div class="card" style="max-width:480px;margin-top:6vh"><h1>1つだけ教えてね</h1><p class="sub">作品はそのまま残っているよ。答えると、すぐもどれるよ。</p>' + midBtns().replace(/data-a="mid"/g, 'data-a="mid" class="vio"') + '</div></div>';
    const label = cur ? cur.t : p.tasks.length ? '全部できた！' : '今日やること';
    let h = '<div class="bar"><div class="pill" title="つかんで動かせます"><span style="color:#9AA3B2;line-height:0">' + svg(I.grip, 16) + '</span>' + (cur ? '<span class="now">いま</span>' : '') + '<span class="cur">' + esc(label) + '</span><span class="cnt">' + (p.tasks.length ? doneT().length + ' / ' + p.tasks.length : '') + '</span>' +
      b('fold', svg(S.open ? I.fold : I.down, 18, '#4B23A3'), 'icon', ' data-k="fold" aria-expanded="' + S.open + '" aria-label="' + (S.open ? '小さくする' : '今日やることをひらく') + '"') + '</div>';
    if (!S.open && !S.ask) return h + '</div>';
    h += '<div class="body">';
    if (S.ask === 'mid') h += '<div class="ask"><b>いま、どんな感じ？</b>' + midBtns() + '</div>';
    if (S.ask === 'end') h += '<div class="ask"><b>終わりの時間だよ。ふり返ろう</b>' + b('toend', 'ふり返る', 'vio') + (S.snooze < 2 ? b('snooze', 'あと3分だけ') : '') + '</div>';
    if (S.ask === 'stuck') h += '<div class="ask"><b>どうする？</b>' + b('call', '先生を呼ぶ', 'vio') + (L.page.learn ? '<p>この画面の「ヒント」や「AIにヒントを聞く」も使えるよ</p>' : '<p>上の「AIに聞く」でも、ヒントをもらえるよ</p>') + b('nostuck', 'もう少し自分でやる') + '</div>';
    h += p.tasks.map((t) => '<button type="button" role="checkbox" aria-checked="' + t.done + '" class="tk' + (t.done ? ' dn' : '') + (t === cur ? ' cu' : '') + '" data-a="tick" data-id="' + t.id + '" data-k="t' + t.id + '"><svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true"><rect x="2" y="2" width="22" height="22" rx="6" stroke="' + (t.done ? '#2E7D46' : '#7A828E') + '" stroke-width="2.4" fill="' + (t.done ? '#2E7D46' : '#fff') + '"/>' + (t.done ? '<path d="M8 13.5l4 4 7-9" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' : '') + '</svg><span>' + esc(t.t) + '</span></button>').join('');
    h += '<p class="note" aria-live="polite">' + esc(p.help ? '先生に知らせたよ。待つ間に、ほかのタスクをしてもいいよ' : S.note) + '</p>' + (S.err ? errP() : '');
    h += '<div class="row">' + (p.help ? b('nohelp', 'もう大丈夫', 'sm') : b('stuck', 'つまった', 'sm')) + b('edit', '足す・変える', 'sm') + b(p.end ? 'card' : 'toend', p.end ? 'カードを見る' : 'ふり返る', 'sm') + '</div></div></div>';
    return h;
  }
  function nexts() { return undone().map((t) => t.t).slice(0, 4); }
  function vEnd() {
    const p = plan(), e = S.end, n = nexts();
    return '<div class="full"><div class="card"><h1>今日はどこまでできた？</h1>' +
      p.tasks.map((t) => '<div class="et"><span>' + esc(t.t) + '</span><div class="row" style="gap:6px">' + b('etick', 'できた', 'sm' + (t.done ? ' on' : ''), ' data-id="' + t.id + '" data-v="1" data-k="e1' + t.id + '" aria-pressed="' + t.done + '"') + b('etick', 'つづきは次回', 'sm' + (t.done ? '' : ' on'), ' data-id="' + t.id + '" data-v="" data-k="e0' + t.id + '" aria-pressed="' + !t.done + '"') + '</div></div>').join('') +
      (n.length ? '<div class="gray col"><b>のこった理由は？</b><div class="row">' + REASONS.map((r) => b('reason', r, 'sm' + (e.reason === r ? ' on' : ''), ' data-v="' + r + '" data-k="r' + r + '" aria-pressed="' + (e.reason === r) + '"')).join('') + '</div></div>' : '') +
      '<div class="box col"><b style="color:#4B23A3">次回の1つ目はどれにする？</b>' + (n.length ? '<div class="row">' + n.map((t) => b('next', esc(t), 'sm' + (!e.own && e.next === t ? ' on' : ''), ' data-t="' + esc(t) + '" data-k="n' + esc(t) + '" aria-pressed="' + (!e.own && e.next === t) + '"')).join('') + '</div>' : '') +
      '<input data-k="own" id="pown" value="' + esc(e.own) + '" maxlength="40" autocomplete="off" aria-label="次回の1つ目を自分で書く" placeholder="' + (n.length ? 'ほかのことなら、ここに書く' : '次にやりたいことを書く（なければ空でOK）') + '"><span class="sub">次に来たとき、はじめから入っているよ。のこりも消えないよ</span></div>' +
      errP() + '<div class="row">' + b('backwork', '作品にもどる') + b('finish', S.busy === 'end' ? '記録しているよ…' : 'カードを見る', 'pri grow', S.busy ? ' disabled' : '') + '</div></div></div>';
  }
  function vCard() {
    const p = plan(), d = doneT();
    return '<div class="full"><div class="card done"><div><span>今日できたこと</span><h1>' + (p.tasks.length ? p.tasks.length + 'つのうち' + d.length + 'つできた' : 'おつかれさま！') + '</h1></div>' +
      '<div class="row" style="align-items:flex-start">' + (S.pic ? '<div style="flex:1 1 220px"><img src="' + esc(S.pic) + '" alt="今日の作品の画面"></div>' : '') +
      '<div class="w grow">' + (d.length ? d.map((t) => '<p style="display:flex;gap:8px;align-items:center;margin:4px 0"><span style="color:#2E7D46;line-height:0">' + svg(I.ok, 18) + '</span>' + esc(t.t) + '</p>').join('') : '<p>次につながるところまで進めたよ</p>') + '</div></div>' +
      (p.end && p.end.next ? '<div class="w" style="background:#F3EFFC"><span class="sub" style="color:#4B23A3">次回の1つ目</span><br><b style="font-size:19px">' + esc(p.end.next) + '</b></div>' : '') +
      '<div>' + b('backwork', '作品にもどる') + '</div></div></div>';
  }

  const vFree = () => '<div class="bar"><div class="pill"><span class="cur">今は登録なしで使えるよ</span></div><div class="body"><p class="note">サーバーにつながらないので、このまま作ってね。書いたタスクは残っているよ</p></div></div>';

  function render() {
    if (!D || !S) return;
    if (waitEl) waitEl.hidden = true;
    if (waitEl) waitEl.style.display = 'none';
    box.hidden = false;
    const a = document.activeElement;
    const k = a && box.contains(a) ? a.dataset.k : '';
    const caret = k && a.tagName === 'INPUT' ? [a.selectionStart, a.selectionEnd] : null;
    box.innerHTML = S.free ? vFree() : { list: vList, check: vCheck, wait: vWait, work: vWork, end: vEnd, card: vCard }[S.scr]();
    if (k) { const n = [...box.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k); if (n) { n.focus({ preventScroll: true }); if (caret && n.tagName === 'INPUT') { try { n.setSelectionRange(caret[0], caret[1]); } catch (e) { /* noop */ } } } }
    size();
  }

  // ---------------------------------------------------------------
  // 操作
  // ---------------------------------------------------------------
  async function send(action, extra, busy, note) {
    if (S.busy === 'tick') await tickQ;
    if (S.busy) return null;
    S.busy = busy || action; S.err = '';
    if (busy) render();
    const r = run;
    const slow = setTimeout(() => { const el = r === run && box.querySelector(action === 'submit' ? '[data-a=submit]' : action === 'redo' ? '[data-a=redo]:disabled' : '.none'); if (el) el.textContent = 'もう少しまってね…'; }, 5000);
    const d = await call(action, extra);
    clearTimeout(slow);
    if (r !== run) return null;
    S.busy = '';
    if (!d.ok) { S.err = d.error || 'うまくいかなかったよ。もう一度おしてね'; failed(d); render(); later(S.free ? 12000 : 6000); return null; }
    S.fails = 0; S.free = false;
    if (!d.active) { poll(); return null; }
    S.aiDown = !!d.aiDown;
    apply(d, note);
    tellTabs();
    later(S.scr === 'wait' ? 4000 : S.scr === 'list' || S.scr === 'check' ? 6000 : 40000);
    return d;
  }
  function openEnd() { S.scr = 'end'; S.ask = ''; S.forced = false; S.err = ''; const p = plan(); S.end = { reason: (p.end && p.end.reason) || '', next: (p.end && p.end.next) || nexts()[0] || '', own: '' }; if (S.end.next && !nexts().includes(S.end.next)) { S.end.own = S.end.next; S.end.next = nexts()[0] || ''; } render(); window.scrollTo(0, 0); }
  // チェック：画面はすぐ変え、サーバーへは順番に送る（続けておしても取りこぼさない）
  let tickQ = Promise.resolve();
  let ticks = 0;
  function doTick(id, done, note) {
    const t = plan().tasks.find((x) => x.id === id);
    if (!t || t.done === done || (S.busy && S.busy !== 'tick')) return;
    t.done = done; S.touched = true; S.err = '';
    S.note = note === undefined ? (done ? (undone().length ? 'やったね！' : '全部できた！ タスクを足してもいいよ') : '') : note;
    if (S.scr === 'end' && !nexts().includes(S.end.next)) S.end.next = nexts()[0] || '';
    render();
    S.busy = 'tick'; ticks++;
    const r = run;
    tickQ = tickQ.then(async () => {
      const sig = done ? await askParent('sig') : '';
      const d = await call('tick', { id, done, sig });
      ticks--;
      if (r !== run) return;
      if (!ticks) S.busy = '';
      if (d.ok && d.active) { if (!ticks) { apply(d, S.note); tellTabs(); } if (done) sendPic(); } else { const x = plan().tasks.find((y) => y.id === id); if (x) x.done = !done; S.err = 'うまく記録できなかったよ。もう一度おしてね'; render(); }
    });
  }
  const ACT = {
    up: (e) => { const i = Number(e.dataset.i); if (i) { S.list.splice(i - 1, 0, S.list.splice(i, 1)[0]); saveDraft(); render(); } },
    del: (e) => { S.list.splice(Number(e.dataset.i), 1); S.err = ''; saveDraft(); render(); },
    quick: (e) => { const t = e.dataset.t; const i = S.list.findIndex((x) => x.t.trim() === t); if (i >= 0) { S.list.splice(i, 1); S.err = ''; } else add(t); saveDraft(); render(); },
    who: (e) => { S.who = e.dataset.t; render(); },
    add: () => { if (!S.text.trim()) S.err = 'やることを書いてから「足す」をおしてね'; else if (add(S.text, true)) S.text = ''; saveDraft(); render(); const n = document.getElementById('ptext'); if (n) n.focus(); },
    submit: async () => {
      if (S.text.trim() && !add(S.text, true)) { render(); return; }
      S.text = '';
      const tasks = S.list.filter((x) => x.t.trim()).map((x) => ({ id: x.id, t: x.t }));
      if (!tasks.length) { S.err = 'タスクを1つは登録してね'; render(); return; }
      const sig = await askParent('sig');
      const wasEdit = S.edit;
      S.edit = false;
      const d = await send('submit', { tasks, sig }, 'submit', wasEdit ? 'タスクを変えたよ' : '全部OK！ Scratchを使えるよ');
      if (!d) { S.edit = wasEdit; render(); } else if (d.aiDown && plan().gate === 'work') { S.note = 'AIとつながらないけど、変えておいたよ'; render(); }
    },
    cancel: () => { S.edit = false; if (plan().gate === 'work') { S.scr = 'work'; S.err = ''; render(); } else send('cancel', {}, '', ''); },
    tolist: () => { S.relist = true; initList(); S.scr = 'list'; render(); },
    pick: (e) => send('pick', { id: Number(e.dataset.id), i: Number(e.dataset.i) }),
    drop: (e) => send('drop', { id: Number(e.dataset.id) }),
    redo: (e) => { const id = Number(e.dataset.id); const t = (S.re[id] || '').trim(); if (!t) { S.err = '書き直してから、おしてね'; render(); return; } send('redo', { id, t }, 'redo' + id).then((d) => { if (d) { delete S.re[id]; render(); } }); },
    start: async () => send('start', { sig: await askParent('sig') }, '', 'Scratchを使えるよ。できたら□をおしてね'),
    wait: () => send('wait'),
    unwait: () => { S.aiDown = false; send('unwait'); },
    fold: () => { S.open = !S.open; S.touched = true; S.note = ''; S.err = ''; if (S.ask === 'stuck') S.ask = ''; render(); },
    tick: (e) => { const id = Number(e.dataset.id); const t = plan().tasks.find((x) => x.id === id); doTick(id, !(t && t.done)); },
    etick: (e) => doTick(Number(e.dataset.id), !!e.dataset.v, ''),
    stuck: () => { S.ask = 'stuck'; S.touched = true; render(); },
    nostuck: () => { S.ask = ''; render(); due(); },
    call: () => { S.ask = ''; send('help', { on: true }); },
    nohelp: () => send('help', { on: false }, '', ''),
    edit: () => { S.edit = true; S.ask = ''; S.forced = false; S.err = ''; S.text = ''; S.list = undone().map((t) => ({ id: t.id, t: t.t })); if (!S.list.length && plan().draft) S.list = plan().draft.map((x) => ({ id: x.id, t: x.t })); S.scr = 'list'; S.inited = true; render(); window.scrollTo(0, 0); askNames(); },
    mid: async (e) => { const v = e.dataset.v; S.forced = false; S.ask = ''; await send('mid', { a: v }, '', v === 'go' ? 'OK！ その調子' : ''); if (v === 'go') { S.touched = false; const s = S; setTimeout(() => { if (s === S && S.scr === 'work' && !S.touched && !S.ask) { S.open = false; S.note = ''; render(); } }, 4000); } if (v === 'change') ACT.edit(); if (v === 'stuck') ACT.stuck(); },
    snooze: () => { S.snooze++; S.snoozeTo = now() + 3 * 60e3; S.ask = ''; S.open = false; render(); },
    toend: () => openEnd(),
    reason: (e) => { S.end.reason = e.dataset.v; S.err = ''; render(); },
    next: (e) => { S.end.next = e.dataset.t; S.end.own = ''; render(); },
    finish: async () => {
      if (undone().length && !S.end.reason) { S.err = 'のこった理由を1つおしてね'; render(); return; }
      S.pic = (await sendPic()) || S.pic;
      const d = await send('end', { reason: undone().length ? S.end.reason : '', next: S.end.own.trim() || S.end.next }, 'end', '');
      if (d) { S.scr = 'card'; render(); window.scrollTo(0, 0); }
    },
    card: () => { S.scr = 'card'; render(); },
    backwork: () => { S.scr = 'work'; S.open = false; S.note = ''; S.err = ''; if (!plan().end) { S.snoozeTo = now() + 3 * 60e3; } render(); }
  };
  box.addEventListener('click', (e) => { const t = e.target.closest('button[data-a]'); if (t && !t.disabled && ACT[t.dataset.a]) ACT[t.dataset.a](t); });
  box.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'ptext') { S.text = t.value; saveDraft(); }
    if (t.dataset.i !== undefined && t.tagName === 'INPUT') { const x = S.list[Number(t.dataset.i)]; if (x) { x.t = t.value; x.own = true; delete x.first; saveDraft(); } }
    if (t.dataset.re) S.re[Number(t.dataset.re)] = t.value;
    if (t.id === 'pown' && S.end) S.end.own = t.value;
  });
  box.addEventListener('keydown', (e) => {
    e.stopPropagation();
    // 日本語の変換を決める Enter では動かさない
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
    if (e.target.id === 'ptext') { e.preventDefault(); ACT.add(); }
    if (e.target.dataset && e.target.dataset.re) { e.preventDefault(); ACT.redo({ dataset: { id: e.target.dataset.re } }); }
  });
  // バーをつかんで動かす（画面の座標で動きを測る）
  let drag = null;
  box.addEventListener('pointerdown', (e) => { const p = e.target.closest('.pill'); if (!p || e.button || e.target.closest('button')) return; drag = { x: e.screenX, y: e.screenY, moved: false }; try { p.setPointerCapture(e.pointerId); } catch (err) { /* noop */ } });
  box.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.screenX - drag.x, dy = e.screenY - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 4) return; drag.moved = true; drag.x = e.screenX; drag.y = e.screenY; L.tell({ kind: 'bai-drag', dx, dy }); });
  const endDrag = (e) => { if (!drag) return; const m = drag.moved; drag = null; if (m) L.tell({ kind: 'bai-drag', dx: 0, dy: 0, end: true }); else if (e.type === 'pointerup') ACT.fold(); };
  box.addEventListener('pointerup', endDrag);
  box.addEventListener('pointercancel', endDrag);

  window.BaiPlan = { start };
})();
