/* 生徒のログイン（サーバーにログインのしくみが設定されているときだけ使う）
 *  - ログイン画面と、初めてのときのパスワード変更
 *  - 合言葉（トークン）はこのPCのこのブラウザに保存し、12時間で切れる
 *  - ポータル（/portal/）でログインしていれば、クッキーで受けとって自動でログインする
 *  - window.BlockAuth = { ready, enabled, token(), user(), logout(), require() }
 *  - window.BlockAuthOptions = { backLabel, onBack, noBack, lead, skipLogin }：「もどる」ボタンの名前と動き（ポータル用）、ボタンなし、説明文
 *    skipLogin()：true を返すと、ログインしていなくても最初にログイン画面を出さない（招待リンクのゲスト参加用）
 *  - IDとパスワードがブラウザに保存されないよう、パスワード欄は type="password" を使わず、文字を●で隠すだけにしている
 */
(function () {
  'use strict';
  const KEY = 'blockai:session';
  const HOST = window.BlockAIHost || { post() {} };
  const OPT = window.BlockAuthOptions || {};
  let enabled = false;
  let token = '';
  let user = null;
  let lastPw = '';
  try { token = localStorage.getItem(KEY) || ''; } catch (e) { token = ''; }

  const CSS = `
  .lg { position: fixed; inset: 0; z-index: 2147483646; background: #E9EDF2; display: flex; align-items: center; justify-content: center; padding: 20px;
        font: 15px/1.6 system-ui, -apple-system, "Hiragino Sans", "Yu Gothic UI", sans-serif; color: #1F2328; }
  .lg[hidden], .lg [hidden] { display: none !important; }
  .lg .box { width: 100%; max-width: 400px; background: #fff; border-radius: 16px; padding: 26px 28px; display: flex; flex-direction: column; gap: 14px; box-shadow: 0 8px 30px rgba(0,0,0,.12); }
  .lg h1 { margin: 0; font-size: 22px; color: #4B23A3; }
  .lg p { margin: 0; font-size: 14px; color: #555B63; }
  .lg label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: #555B63; }
  .lg input { font: inherit; font-size: 17px; border: 1.5px solid #C5CCD6; border-radius: 10px; padding: 9px 12px; min-height: 46px; }
  .lg input:focus { outline: none; border-color: #7C4FD0; }
  .lg button { font: inherit; border-radius: 10px; min-height: 48px; cursor: pointer; }
  .lg .go { border: none; background: #7C4FD0; color: #fff; font-weight: 700; font-size: 16px; }
  .lg .sub { border: 1.5px solid #C5CCD6; background: #fff; color: #1F2328; }
  .lg .err { background: #FDE7DD; color: #9A330A; border-radius: 8px; padding: 8px 12px; font-size: 14px; }
  .lg .err:empty { display: none; }
  .lg label.show { flex-direction: row; align-items: center; gap: 8px; font-size: 13px; color: #555B63; cursor: pointer; }
  .lg label.show input { min-height: 0; width: 18px; height: 18px; padding: 0; }
  .lg input.pw { -webkit-text-security: disc; text-security: disc; font-family: Verdana, sans-serif; letter-spacing: 1px; }
  .lg input.pw.reveal { -webkit-text-security: none; text-security: none; font-family: inherit; letter-spacing: 0; }
  `;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.appendChild(st);
  const el = document.createElement('div');
  el.className = 'lg';
  el.hidden = true;
  el.innerHTML = `
    <form class="box f-login" autocomplete="off">
      <h1>ログイン</h1>
      <p>先生からもらったIDとパスワードを入れてね。</p>
      <label>ID<input name="uid" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="email" data-lpignore="true" data-1p-ignore></label>
      <label>パスワード<input name="password" type="text" class="pw" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore></label>
      <label class="show"><input type="checkbox" class="showpw"> パスワードを表示する</label>
      <div class="err"></div>
      <button class="go" type="submit">ログイン</button>
      <p style="font-size:12px;margin:0">教室の時間（先生が決めた時間）だけ、学習のようすを知るために、ブラウザの画面・Scratchからはなれた時間・学習や作品づくりのようす・AIへの質問を記録します。それ以外の時間は記録しません。ただし、いまログイン中かどうかは先生に見えます（最後の時刻だけを使い、10分で消えます）。アクティビティの成績と称号、「今日やること」の登録とふり返りは、次につなげるために残ります。</p>
      <button class="sub back" type="button"></button>
    </form>
    <form class="box f-change" hidden autocomplete="off">
      <h1>自分のパスワードを決めよう</h1>
      <p>はじめてのログインです。先生からもらったパスワードを、自分だけのパスワードに変えてね（6文字以上、スペースなし）。名前や誕生日など、わかりやすいものはさけよう。</p>
      <label class="oldw">いまのパスワード（先生からもらったもの）<input name="old" type="text" class="pw" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore></label>
      <label>新しいパスワード<input name="password" type="text" class="pw" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore></label>
      <label>もう一度（確認）<input name="again" type="text" class="pw" autocomplete="off" autocapitalize="off" spellcheck="false" data-lpignore="true" data-1p-ignore></label>
      <div class="err"></div>
      <button class="go" type="submit">これにする</button>
    </form>`;
  (document.body || document.documentElement).appendChild(el);
  const fLogin = el.querySelector('.f-login');
  const fChange = el.querySelector('.f-change');
  fLogin.querySelector('.back').textContent = OPT.backLabel || 'Scratchにもどる';
  if (OPT.noBack) fLogin.querySelector('.back').hidden = true;
  if (OPT.lead) fLogin.querySelector('p').textContent = OPT.lead;
  // 全角で打ってしまった英数字は半角にする（パスワード欄は●で見えないため）
  const hw = (v) => String(v || '').replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/\u3000/g, ' ').trim();
  // Scratch のショートカットにキーを伝えない
  ['keydown', 'keyup', 'keypress'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation()));

  function save() { try { if (token) localStorage.setItem(KEY, token); else localStorage.removeItem(KEY); } catch (e) { /* noop */ } }
  function notify() {
    try { window.dispatchEvent(new CustomEvent('blockai-auth', { detail: { user } })); } catch (e) { /* noop */ }
    // 拡張機能（見守り）に、ログインした生徒の合言葉を渡す（先生・ログアウトのときは空）
    try { HOST.post({ kind: 'auth', token: user && user.role === 'student' ? token : '' }); } catch (e) { /* noop */ }
  }
  async function api(body, cookieOnly) {
    const useToken = token && !cookieOnly;
    const r = await fetch('/api/auth', { method: 'POST', credentials: 'same-origin', headers: Object.assign({ 'content-type': 'application/json' }, useToken ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
    let d = {};
    try { d = await r.json(); } catch (e) { d = { ok: false, error: 'サーバーの返事が読めませんでした' }; }
    d.status = r.status;
    return d;
  }
  function showLogin(text) {
    el.hidden = false;
    fChange.hidden = true;
    fLogin.hidden = false;
    fLogin.querySelector('.err').textContent = text || '';
    setTimeout(() => fLogin.elements.uid.focus(), 30);
  }
  function showChange() {
    el.hidden = false;
    fLogin.hidden = true;
    fChange.hidden = false;
    fChange.querySelector('.oldw').hidden = !!lastPw;
    fChange.querySelector('.err').textContent = '';
    setTimeout(() => (lastPw ? fChange.elements.password : fChange.elements.old).focus(), 30);
  }
  function done() { el.hidden = true; lastPw = ''; notify(); }

  fLogin.querySelector('.showpw').addEventListener('change', (e) => { fLogin.elements.password.classList.toggle('reveal', e.target.checked); });
  fLogin.querySelector('.back').addEventListener('click', () => {
    if (typeof OPT.onBack === 'function') { el.hidden = true; OPT.onBack(); } else HOST.post({ kind: 'close' });
  });
  fLogin.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = fLogin.querySelector('.go');
    btn.disabled = true;
    let d;
    try { d = await api({ action: 'login', id: hw(fLogin.elements.uid.value), password: hw(fLogin.elements.password.value) }); } catch (err) { d = { ok: false, error: 'サーバーにつながりませんでした。インターネットを確かめてね。' }; }
    btn.disabled = false;
    if (!d.ok) { fLogin.querySelector('.err').textContent = d.error || 'ログインできませんでした'; return; }
    token = d.token; user = d.user; save();
    lastPw = hw(fLogin.elements.password.value);
    fLogin.elements.password.value = '';
    fLogin.elements.uid.value = '';
    if (d.mustChange) showChange(); else done();
  });
  fChange.addEventListener('submit', async (e) => {
    e.preventDefault();
    const er = fChange.querySelector('.err');
    if (hw(fChange.elements.password.value) !== hw(fChange.elements.again.value)) { er.textContent = '確認のパスワードが、ちがっているよ'; return; }
    const d = await api({ action: 'password', old: lastPw || hw(fChange.elements.old.value), password: hw(fChange.elements.password.value) });
    if (!d.ok) { er.textContent = d.error || '変えられませんでした'; if (d.status === 401 && !lastPw) fChange.elements.old.value = ''; return; }
    fChange.reset();
    done();
  });

  // オンラインの合図：ログイン中の生徒が「いまいるよ」と1分おきに知らせる（アクティビティの参加者募集で、だれがいるかを先生に見せるため）
  //  - サーバーには最後の1回の時刻とページの種類だけが残り、10分で消える
  const PAGE = (() => { const d = location.pathname.split('/')[1]; return d === 'app' ? 'scratch' : d === 'lock' ? '' : d || 'portal'; })();
  let pinged = 0;
  async function ping(bye) {
    if (!PAGE || !token || !user || user.role !== 'student') return;
    // 教室の時間の外に「新しいタブ」として開いただけのポータルからは送らない
    if (/\b(chk|off)\b/.test(document.documentElement.className)) return;
    if (!bye && Date.now() - pinged < 15000) return;
    pinged = bye ? 0 : Date.now();
    try { await fetch('/api/extras', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ action: 'ping', page: PAGE, hidden: document.hidden, bye: !!bye }) }); } catch (e) { /* noop */ }
  }
  window.addEventListener('blockai-auth', () => ping());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });
  setInterval(() => ping(), 60000);

  async function logout() {
    await ping(true);
    if (token) { try { await api({ action: 'logout' }); } catch (e) { /* noop */ } }
    token = ''; user = null; save(); notify();
    if (enabled) showLogin('ログアウトしました。');
  }
  function require(text) { if (!enabled) return; token = ''; user = null; save(); notify(); showLogin(text || 'ログインが切れました。もう一度ログインしてね。'); }

  const ready = (async () => {
    let h = {};
    try { h = await fetch('/api/health', { cache: 'no-store' }).then((r) => r.json()); } catch (e) { h = {}; }
    enabled = !!h.auth;
    if (!enabled) return;
    // ポータルでいちばん最近ログインした人（クッキー）を優先する
    const c = await api({ action: 'me' }, true).catch(() => ({ ok: false }));
    if (c.ok && c.token) { token = c.token; user = c.user; save(); notify(); if (c.mustChange) showChange(); return; }
    if (token) {
      const d = await api({ action: 'me' }).catch(() => ({ ok: false }));
      if (d.ok) { user = d.user; notify(); if (d.mustChange) showChange(); return; }
      token = ''; save();
    }
    if (OPT.skipLogin && OPT.skipLogin()) return;
    showLogin('');
  })();

  window.BlockAuth = {
    ready,
    get enabled() { return enabled; },
    token: () => token,
    user: () => user,
    logout,
    require
  };
})();
