// Scratch を使う前のログイン：しくみの本体はサーバー（/bridge/lock.js）にあり、ここでは読みこむだけ。
// → ログインまわりを直しても、拡張機能の入れ直しはいらない
(function () {
  if (window.top !== window) return;
  const s = document.createElement('script');
  s.src = 'https://block-ai-assistant.pages.dev/bridge/lock.js?h=' + Math.floor(Date.now() / 600000);
  (document.head || document.documentElement).appendChild(s);
})();
