// Scratchのロック（ログインしないと使えない）のテスト：node tests/lock-test.js
const fs = require('fs');
const { JSDOM } = require('jsdom');
const R = '/home/claude/block-ai-assistant/';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dom = new JSDOM('<!doctype html><body><div id="app"></div></body>', { url: 'https://scratch.mit.edu/projects/1/editor', runScripts: 'outside-only' });
  const w = dom.window;
  const loader = fs.readFileSync(R + 'extension/lock.js', 'utf8');
  { const d0 = new JSDOM('<!doctype html><head></head>', { url: 'https://scratch.mit.edu/', runScripts: 'outside-only' }); d0.window.eval(loader);
    ok(/^https:\/\/block-ai-assistant\.pages\.dev\/bridge\/lock\.js/.test((d0.window.document.querySelector('script') || {}).src || ''), '拡張機能の lock.js は、サーバーの本体を読みこむだけ'); }
  w.eval(fs.readFileSync(R + 'public/bridge/lock.js', 'utf8'));
  const wrap = w.document.getElementById('blockai-lock');
  const f = wrap && wrap.querySelector('iframe');
  ok(!!wrap && f.src === 'https://block-ai-assistant.pages.dev/lock/', 'Scratchの上にログイン画面を重ねる');
  let got = 0; w.addEventListener('keydown', () => { got++; });
  w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  ok(got === 0, 'ロック中は、Scratchにキーが伝わらない');
  w.dispatchEvent(new w.MessageEvent('message', { origin: 'https://evil.example', source: f.contentWindow, data: { kind: 'bai-unlock' } }));
  ok(w.document.getElementById('blockai-lock'), 'ほかのサイトからの合図では外れない');
  wrap.remove(); await wait(10);
  ok(w.document.getElementById('blockai-lock'), '消されても、もう一度重なる');
  w.dispatchEvent(new w.MessageEvent('message', { origin: 'https://block-ai-assistant.pages.dev', source: f.contentWindow, data: { kind: 'bai-unlock' } }));
  ok(!w.document.getElementById('blockai-lock'), 'ログインできた合図で外れる');
  got = 0; w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'a', bubbles: true }));
  ok(got === 1, '外れたあとは、ふつうにキーが使える');
  // ログイン画面：パスワードがブラウザに保存されない形
  const html = fs.readFileSync(R + 'public/app/login.js', 'utf8') + fs.readFileSync(R + 'public/teacher/index.html', 'utf8');
  ok(!/<input[^>]*type="password"/.test(html) && /-webkit-text-security: disc/.test(html), 'パスワード欄に type="password" を使わない（ブラウザが保存を聞いてこない）');
  process.exit();
})();
