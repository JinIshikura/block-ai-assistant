// 先生の管理画面のテスト：node tests/teacher-test.js
const fs = require('fs');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('public/teacher/index.html', 'utf8');
const course = JSON.parse(fs.readFileSync('public/learn/course.json', 'utf8'));
const dom = new JSDOM(html.replace(/<script>[\s\S]*<\/script>/, ''), { url: 'https://block-ai-assistant.pages.dev/teacher/', runScripts: 'outside-only' });
const w = dom.window;
const sent = [];
let netDown = false;
const res = (o, s) => ({ status: s || 200, json: async () => o });
w.fetch = async (url, opt) => {
  const b = opt && opt.body ? JSON.parse(opt.body) : {};
  sent.push(b);
  if (url === '/api/monitor' && b.action === 'getConfig') return res({ ok: true, config: { day: 0, start: '10:00', end: '12:00', awaySec: 60, enabled: true }, active: false, shots: true });
  if (url === '/api/monitor' && b.action === 'days') return res({ ok: true, days: ['2026-11-29'] });
  if (url === '/api/monitor' && b.action === 'list') return res({ ok: true, shots: [{ key: 'k01/2026-11-29/100100', time: '10:01:00', title: 'YouTube', url: 'https://www.youtube.com/' }], away: [{ start: 1, end: 91001, sec: 91, pages: [{ title: 'YouTube', url: 'https://www.youtube.com/' }] }] });
  if (url === '/api/monitor' && b.action === 'img') return { ok: true, status: 200, blob: async () => new w.Blob(['x']) };
  if (url === '/api/plan' && b.action === 'today') return res({ ok: true, now: 1800000000000, date: '2027-01-17', today: '2027-01-17', days: ['2027-01-17', '2026-12-20'], on: true, aiDown: 1799999990000, active: true, next: '', students: [
    { id: 'k01', name: 'たろう', gate: 'work', tasks: [{ id: 1, t: '<b>ボス</b>が出る', done: true, at: 1799999000000, same: true }, { id: 2, t: '音が鳴る', done: false }], draft: null, curAt: 1799997000000, help: 0 },
    { id: 'k02', name: 'はなこ', gate: 'wait', waitAt: 1799999800000, tasks: [], draft: [{ id: 1, t: 'おもしろくする', ok: false, q: 'なにが？' }] }, { id: 'k03', name: 'じろう', gate: '', tasks: [], draft: null }] });
  if (url === '/api/plan' && b.action === 'history') return res({ ok: true, days: [{ date: '2026-12-20', tasks: [{ t: '敵が出る', done: true }], end: { reason: '', next: 'ボスが出る' } }] });
  if (url === '/api/plan' && b.action === 'passAll') return res({ ok: true, ids: ['k03'], made: 0 });
  if (url === '/api/plan' && b.action === 'setOn') { if (netDown) throw new Error('net'); return res({ ok: true, on: b.on }); }
  if (url === '/api/health') return res({ ok: true, auth: true });
  if (url === '/api/activity' && b.action === 'stuck') return res({ ok: true, stuck: [{ id: 'k01', name: 'たろう', ex: 'l5e1', fails: 4, hints: 1, err: 'colon', min: 6 }] });
  if (url === '/api/activity' && b.action === 'analysis') return res({ ok: true, days: 30, stats: [{ ex: 'l5e1', starts: 4, tries: 14, firsts: 2, hintfirst: 1, secfirst: 300, e_colon: 6, e_indent: 2 }, { ex: 'l1e1', starts: 4, tries: 5, firsts: 4, hintfirst: 0, secfirst: 120 }, { ex: 'l7q1', starts: 3, tries: 6, firsts: 3, hintfirst: 0, secfirst: 60, p0: 3, p2: 1 }], ai: [{ ex: 'l5e1', q: 'elseってなに？' }, { ex: 'l5e2', q: 'change_x って？' }] });
  if (url.startsWith('/learn/course.json')) return res(course);
  if (b.action === 'login') return res({ ok: true, token: 't'.repeat(64), user: { id: 'sensei', role: 'teacher', name: '先生' } });
  if (b.action === 'list') return res({ ok: true, students: [{ id: 'k01', name: 'たろう', init: 'abcd2345', changed: false }, { id: 'sim01', name: 'シミュレーション用', init: null, changed: true, sim: true }] });
  if (b.action === 'progressAll') return res({ ok: true, students: [{ id: 'k01', name: 'たろう', progress: { cleared: { l1q1: 1, l1e1: 2, l1e2: 1, l1q2: 1, l1e3: 1, l1e4: 1, l1q3: 1, l1e5: 3 }, tries: { l1e1: 2, l2e1: 1 }, last: Date.now() } }] });
  if (b.action === 'create') return res({ ok: true, students: b.students.map((s) => ({ id: s.id, name: s.name, init: 'zzzz2345', changed: false })), errors: [] });
  return res({ ok: true });
};
w.print = () => { w.__printed = true; };
w.URL.createObjectURL = () => 'blob:x';
w.eval(html.match(/<script>([\s\S]*)<\/script>/)[1]);
(async () => {
  await wait(30);
  const $ = (s) => w.document.querySelector(s);
  ok(!$('.login').classList.contains('hidden'), '最初はログイン画面');
  const f = $('.loginf');
  f.elements.uid.value = 'sensei'; f.elements.password.value = 'x';
  f.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await wait(50);
  { const pr = [...w.document.querySelectorAll('.prow')];
    ok(pr.length === 3 && /はなこ/.test(pr[0].textContent) && pr[0].querySelector('[data-p=ok]') && pr[0].querySelector('[data-p=back]'), '今日やること：許可待ちの子がいちばん上（OK・もどす）');
    ok(/作品が変わっていない/.test(pr[1].textContent) && /50分続いています/.test(pr[1].textContent) && !pr[1].querySelector('.tx b'), '今日やること：変わっていない作品・長く続くタスクを知らせる（タスクの文字はそのまま出す）');
    ok(/3分待っています/.test(pr[0].textContent) && /AIが返事をしていません。1人が許可を待っています/.test($('.pbt').textContent) && $('.ppass').classList.contains('pri') && w.document.title.startsWith('(1) '), '今日やること：待っている時間・AIが止まっている知らせ・題名の人数');
    { const sw = $('.pon'); const on = () => sw.getAttribute('aria-checked') === 'true'; const a = on(); netDown = true; sw.click(); const c = on(); await wait(30); ok(sw.getAttribute('role') === 'switch' && a && !c && on() && /OFFにできませんでした/.test($('.psn').textContent), '今日やること：ON/OFF のスイッチ（通信エラーなら元の位置にもどす）'); netDown = false; sw.click(); await wait(30); ok(sent.some((b) => b.action === 'setOn' && b.on === false) && /OFFにしました/.test($('.psn').textContent), '今日やること：OFF を送る'); }
    pr[0].querySelector('[data-p=ok]').click(); await wait(20); ok(sent.some((b) => b.action === 'ok' && b.id === 'k02'), '今日やること：OKを送る');
    $('.ppass').click(); await wait(30); ok(/1人を許可しました/.test($('.pnote').textContent) && !$('.pundo').classList.contains('hidden'), '今日やること：まとめて許可・元にもどす');
    w.document.querySelector('.prow [data-p=hist]').click(); await wait(30); ok(/12月20日/.test($('.phist:not(.hidden)').textContent) && /敵が出る/.test($('.phist:not(.hidden)').textContent), '今日やること：これまでの記録'); }
  const rows = [...w.document.querySelectorAll('.list tr')];
  ok(rows.length === 2 && rows[0].textContent.includes('abcd2345') && rows[1].textContent.includes('変更済み'), '生徒の一覧（初期パスワード・変更済み）');
  const pr = [...w.document.querySelectorAll('.prog tr')];
  ok(pr.length === 3 && pr[2].textContent.includes('8/8') && pr[2].querySelector('td.all'), '進み具合の表（レッスン1 8/8 クリア）');
  const af = $('.addf');
  af.elements.uid.value = 'k02'; af.elements.nick.value = 'はなこ';
  af.dispatchEvent(new w.Event('submit', { cancelable: true }));
  await wait(30);
  ok(sent.some((b) => b.action === 'create' && b.students[0].id === 'k02') && w.document.querySelectorAll('.list tr').length === 3, '生徒を追加できる');
  $('.print').click();
  ok(w.__printed && w.document.querySelectorAll('.slip').length === 2, '配布用カード（変更済みの生徒はのぞく）');
  await wait(30);
  ok($('.monf').elements.start.value === '10:00' && $('.monf').elements.day.value === '0', '見守りの設定（日曜 10:00〜）を表示');
  ok($('.mstu').options.length >= 2 && /sim01/.test($('.mstu').textContent), '見守りの「生徒」に生徒の名前が並ぶ');
  ok($('.rstu').options.length >= 2 && /sim01/.test($('.rstu').textContent), '保護者への報告の「生徒」に生徒の名前が並ぶ');
  $('.mload').click(); await wait(80);
  ok(/YouTube/.test($('.mview').textContent) && $('.mview').querySelectorAll('figure').length === 1 && /1分31秒/.test($('.mview').textContent), '生徒の見守りの記録（離れた時間・スクショ）を表示');
  { const st = $('.stk').textContent; ok(/たろう さん/.test(st) && /L5 もし〜なら/.test(st) && /4回まちがい/.test(st) && /コロン（:）わすれ/.test(st), 'いま困っている子（名前・問題・回数・多いまちがい）'); }
  { const tr = [...w.document.querySelectorAll('.hard tr')]; ok(tr.length === 4 && /L5/.test(tr[1].textContent) && /3\.5回/.test(tr[1].textContent) && /50%/.test(tr[1].textContent) && /コロン（:）わすれ 6/.test(tr[1].textContent), 'むずかしい問題（挑戦回数が多い順・クリアした割合・多いまちがい）');
    ok(tr.some((r) => /「A」をえらぶ子が多い（3回）/.test(r.textContent)), 'クイズは、多くえらばれたまちがいの答えを出す'); }
  ok(/L5 もし〜なら/.test($('.aiqs').textContent) && /2件/.test($('.aiqs').textContent) && /elseってなに/.test($('.aiqs').textContent), 'AIへの質問をレッスンごとに');
  process.exit();
})();
