// Scratch を使う前に、教室のログインを求める（サーバー側の本体。拡張機能の lock.js がこれを読みこむ）
//  ページの上にサーバーの「ログイン画面」（/lock/）を重ね、ログインできたら外す。
//  ここを直しても、拡張機能の入れ直しはいらない。
//  サーバーにつながらないときは、授業が止まらないよう 12 秒で外す。
(function () {
  'use strict';
  if (window.top !== window || window.__blockAiLock) return;
  window.__blockAiLock = true;
  const ORIGIN = 'https://block-ai-assistant.pages.dev';
  const wrap = document.createElement('div');
  wrap.id = 'blockai-lock';
  wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#E9EDF2;display:block;';
  const f = document.createElement('iframe');
  f.src = ORIGIN + '/lock/';
  f.title = 'ログイン';
  f.style.cssText = 'border:0;width:100%;height:100%;display:block;background:#E9EDF2;';
  wrap.appendChild(f);
  (document.documentElement || document).appendChild(wrap);
  // ロック中は、下のScratchにキーを伝えない
  const stopKeys = (e) => { if (!wrap.isConnected) return; e.stopImmediatePropagation(); };
  ['keydown', 'keyup', 'keypress'].forEach((t) => window.addEventListener(t, stopKeys, true));
  let done = false;
  let mo = null;
  function open() {
    if (done) return;
    done = true;
    if (mo) mo.disconnect();
    wrap.remove();
    ['keydown', 'keyup', 'keypress'].forEach((t) => window.removeEventListener(t, stopKeys, true));
  }
  const fallback = setTimeout(open, 12000);
  window.addEventListener('message', (e) => {
    if (e.origin !== ORIGIN || e.source !== f.contentWindow || !e.data) return;
    if (e.data.kind === 'bai-lock-ready') clearTimeout(fallback);
    if (e.data.kind === 'bai-unlock') open();
  });
  // Scratch がページを作りなおしても、ロックが消えないようにする
  mo = new MutationObserver(() => { if (!done && !wrap.isConnected) (document.documentElement || document).appendChild(wrap); });
  mo.observe(document.documentElement || document, { childList: true });
})();
