// ならべかえ問題のテスト：問題の中身と、画面の操作（クリック・▶◀・助け舟・自分のコードにもどる）
//  NODE_PATH に jsdom が要る： node tests/learn-puzzle-test.js
const fs = require('fs');
const { JSDOM } = require('jsdom');
const R = __dirname + '/../public/';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const course = JSON.parse(fs.readFileSync(R + 'learn/course.json', 'utf8'));
const answers = JSON.parse(fs.readFileSync(__dirname + '/answers.json', 'utf8'));
const lessons = course.steps.flatMap((s) => s.lessons);
const all = lessons.flatMap((l) => l.exercises.concat(l.extra || []));
const plain = (t) => t.split('\n').filter((l) => l.trim());

// 中身：はじめからある行＋ならべる行＝模範解答
const pz = all.filter((e) => e.puzzle);
const bad = pz.filter((e) => JSON.stringify([...e.puzzle.head, ...e.puzzle.lines, ...e.puzzle.tail].filter((l) => l.trim())) !== JSON.stringify(plain(answers[e.id])));
ok(pz.length > 30 && !bad.length, 'ならべる行を合わせると模範解答になる：' + pz.length + '問 ' + bad.map((e) => e.id));
const orders = pz.filter((e) => e.order);
ok(orders.length === 10 && orders.every((e) => e.bridge && e.puzzle.lines.length >= 3), 'ならべかえの問題は10問（先に進んだ子はやらなくてよい）');
ok(orders.every((e) => { const l = lessons.find((x) => x.exercises.includes(e)); return l && l.exercises.indexOf(e) < l.exercises.length - 1; }), 'ならべかえのあとに、自分で書く問題がある');

const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://block-ai-assistant.pages.dev/app/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const P = new JSDOM('<!doctype html><body></body>', { url: 'https://scratch.mit.edu/projects/77/editor' }).window;
Object.defineProperty(w, 'parent', { get: () => P });
const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data, origin: 'https://scratch.mit.edu', source: P }));
let say = '';
P.postMessage = (msg) => {
  if (msg.kind !== 'rpc') return;
  let result = { ok: true };
  if (msg.method === 'getScripts') result = { sprite: msg.params.sprite, scripts: [{ topId: 'a' }], functions: {} };
  if (msg.method === 'stageFrame') result = { url: 'data:image/jpeg;base64,AA', running: false };
  if (msg.method === 'loadProject') result = { ok: true, sprites: ['リンゴ', 'ネコ'] };
  if (msg.method === 'runTest') result = { samples: [0, 100, 200].map((t) => ({ t, sprites: { リンゴ: { x: 0, y: 0, say: '' }, ネコ: { x: 0, y: -140, say } }, vars: {} })) };
  setTimeout(() => send({ kind: 'rpc-result', id: msg.id, result }), 1);
};
w.fetch = async (url) => (/^\/api\//.test(url) ? new Response('{"ok":true,"progress":null}') : new Response(fs.readFileSync(R + decodeURIComponent(url.replace(/^\//, '').split('?')[0]))));
for (const f of ['shim', 'login', 'codeconv', 'editorassist', 'pycheck', 'blockview', 'learn', 'app']) w.eval(fs.readFileSync(R + 'app/' + f + '.js', 'utf8'));
const root = w.document.getElementById('blockai-learn').shadowRoot;
const q = (s) => root.querySelector(s);
const qa = (s) => [...root.querySelectorAll(s)];
const code = () => q('textarea.code').value;
const btn = (t) => { const b = qa('button').find((x) => x.textContent.includes(t)); if (b) b.click(); return !!b; };
const tray = (t) => { const d = qa('.pz .tray .ln').find((x) => x.textContent === t); d.dispatchEvent(new w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })); w.dispatchEvent(new w.MouseEvent('pointerup', {})); };
const row = (k, t) => [...qa('.pz .area .ln[data-k]')[k].querySelectorAll('button')].find((b) => b.textContent === t).click();
const judge = async () => { btn('判定する'); await wait(150); };
const open = async (title) => { const p = qa('.home .pill').find((b) => b.textContent.includes(title)); p.click(); await wait(200); };

(async () => {
  send({ kind: 'open', view: 'learn', path: '/projects/77/editor' });
  await wait(300);
  await open('ならべかえ：「ずっと」の中の「もし」');
  ok(qa('.pz .tray .ln').length === 3 && qa('.pz .tray .ln')[0].textContent !== 'while True:', 'ばらばらの行が出る（先頭は答えのままではない）');
  await judge();
  ok(/まだ使っていない行が 3 つ/.test(q('.results').textContent), '行がのこっているうちは判定しない');
  ['while True:', 'if key_pressed("スペース"):', 'say_for("ヤッホー", 1)'].forEach(tray);
  await judge();
  ok(/▶ を1回/.test(q('.results').textContent) && !/Tab/.test(q('.results').textContent) && q('.pz .ln.bad'), '字下げのまちがいは、行に色をつけて ▶ で伝える');
  row(1, '▶'); row(2, '▶'); row(2, '▶');
  ok(plain(code()).join('\n') === plain(answers.l5p1).join('\n'), '▶ で字下げすると、模範解答と同じになる');
  row(2, '✕');
  ok(qa('.pz .tray .ln').length === 1, '✕ で箱から出せる');

  btn('一覧'); await wait(50);
  await open('else を使おう');
  const ta = q('textarea.code');
  ta.value += '\n# じぶんのメモ';
  ta.dispatchEvent(new w.Event('input', { bubbles: true }));
  const mine = ta.value;
  for (let i = 0; i < 3; i++) { ok(!qa('.helpnow button').some((b) => /ならべかえ/.test(b.textContent)), (i + 1) + '回目の前は、助け舟は出ない'); await judge(); }
  ok(btn('ならべかえで考える') && q('.pz'), '3回うまくいかないと、助け舟が出る');
  plain(answers.l5e5).slice(2).forEach((l) => tray(l.trim()));
  plain(answers.l5e5).slice(2).forEach((l, k) => { const want = /^ */.exec(l)[0].length / 4; for (let i = 0; i < 6; i++) { const now = parseInt(qa('.pz .area .ln[data-k]')[k].style.marginLeft, 10) / 36; if (now < want) row(k, '▶'); else if (now > want) row(k, '◀'); } });
  say = 'まってる ジャンプ！';
  await judge();
  ok(/こんどは自分で/.test(q('.results').textContent) && q('.clear').classList.contains('hidden'), 'できてもクリアにはせず、自分で書くようにすすめる');
  await wait(700);
  btn('自分で書いてみる');
  ok(code() === mine && !q('.pz'), '自分のコードにもどる');
  const saved = Object.keys(w.localStorage).filter((k) => /l5e5/.test(k)).map((k) => w.localStorage.getItem(k));
  ok(saved.length === 1 && saved[0] === mine, '下書きは、自分のコードのまま（ならべかえの答えで上書きしない）');
  process.exit();
})();
