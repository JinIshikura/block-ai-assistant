// ウミガメ：時間制限とヒントの自動送信のテスト：node --no-warnings tests/umigame-timer-test.mjs
import { ok, poster, logins, row, sql } from './party-helpers.mjs';
import { onRequestPost, deadlineOf, hintDue } from '../functions/api/umigame.js';

const U = poster(onRequestPost, 'umigame');
const M = 60000;
// しめきり
const base = { start_at: 1000000, limit_sec: 600, after_sec: 180, hints: [], hint_at: 0 };
ok(deadlineOf(base, null) === 1000000 + 10 * M, 'しめきり：だれも正解していなければスタートから10分');
ok(deadlineOf(base, 2 * M) === 1000000 + 5 * M, '最初の正解（2分）から3分で、しめきりが早まる');
ok(deadlineOf(base, 8 * M) === 1000000 + 10 * M, '最初の正解がおそいときは10分のまま');
ok(deadlineOf(Object.assign({}, base, { limit_sec: 0, after_sec: 0 }), 1) === 0, '制限なしにもできる');
// ヒントの自動送信
const u = (n, prog, done) => Array.from({ length: n }, () => ({ progress: prog, done: done == null ? null : done }));
const t0 = base.start_at;
ok(!hintDue(base, u(10, 0), t0 + 1 * M, 3), '1分では、まだ出さない');
ok(hintDue(base, u(10, 0), t0 + 3 * M + 1000, 3), 'だれも進んでいないと、3分くらいで1つめ');
ok(!hintDue(base, u(10, 60), t0 + 2.5 * M, 3), 'みんな進んでいれば早めには出さない');
ok(hintDue(base, u(10, 60), t0 + 3.2 * M, 3), 'おそくとも、9分30秒を3等分した時間（3分10秒）で1つめ');
const two = Object.assign({}, base, { hints: [1, 2], hint_at: t0 + 6 * M });
ok(!hintDue(two, u(10, 90), t0 + 9.4 * M, 3) && hintDue(two, u(10, 90), t0 + 9.5 * M, 3), 'しめきりの30秒前（9分30秒）には3つめ');
const done8 = u(8, 100, 2 * M).concat(u(2, 30));
const one = Object.assign({}, base, { hints: [1], hint_at: t0 + 1.5 * M });
// 2分で最初の正解 → しめきり5分。最後のヒントは4分30秒まで
ok(hintDue(one, done8, t0 + 3.1 * M, 3), '最初の正解でしめきりが早まると、ヒントも早まる');
ok(!hintDue(base, u(8, 100, 1 * M).concat(u(2, 0)), t0 + 1.1 * M, 3) && hintDue(base, u(5, 100, 1 * M).concat(u(5, 0)), t0 + 1.1 * M, 3), '8割が正解ずみなら早めのヒントは出さない（半分なら出す）');

// 部屋で通しのテスト
const { T, S } = await logins(3);
let r = await U({ action: 'create', word: 'じかんのへや', problemId: 'rain' }, T);
ok(r.room.limitSec === 600 && r.room.afterSec === 180 && r.room.autoHint, '初期設定：10分・最初の正解から3分・ヒント自動');
r = await U({ action: 'create', word: 'じかんのへや', problemId: 'rain', limitSec: 300, afterSec: 0, autoHint: false }, T);
ok(r.room.limitSec === 300 && r.room.afterSec === 0 && !r.room.autoHint, '部屋をつくるときに変えられる');
r = await U({ action: 'timing', word: 'じかんのへや', limitSec: 600, afterSec: 180, autoHint: true }, S[0]);
ok(r.status === 403, '生徒は変えられない');
r = await U({ action: 'timing', word: 'じかんのへや', limitSec: 600, afterSec: 180, autoHint: true }, T);
ok(r.room.limitSec === 600 && r.room.autoHint, '待合室でも変えられる');
for (const s of S) await U({ action: 'join', word: 'じかんのへや' }, s);
await U({ action: 'start', word: 'じかんのへや' }, T);
const setStart = (t) => sql('UPDATE ug_rooms SET start_at = ? WHERE key = ?', t, 'じかんのへや');
setStart(Date.now() - 3.3 * M);
r = await U({ action: 'state', word: 'じかんのへや' }, S[0]);
ok(r.room.hints.length === 1 && r.room.hints[0].level === 1 && r.room.deadline > Date.now(), '3分すぎ：ヒント1が自動で出る');
r = await U({ action: 'state', word: 'じかんのへや' }, S[1]);
ok(r.room.hints.length === 1, '同時に2つは出ない');
setStart(Date.now() - 9.6 * M);
await U({ action: 'state', word: 'じかんのへや' }, S[0]);
r = await U({ action: 'state', word: 'じかんのへや' }, S[0]);
ok(r.room.hints.length === 3, '9分30秒すぎ：3つめまで出る');
setStart(Date.now() - 10.1 * M);
r = await U({ action: 'state', word: 'じかんのへや' }, S[0]);
ok(r.room.phase === 'ended' && r.room.truth, '10分で時間切れ：終わって真相が見える');
r = await U({ action: 'ask', word: 'じかんのへや', question: 'それは雨？' }, S[1]);
ok(!r.ok, '時間切れのあとは質問できない');
// 最初の正解から3分
await U({ action: 'next', word: 'じかんのへや', problemId: 'rain' }, T);
await U({ action: 'start', word: 'じかんのへや' }, T);
setStart(Date.now() - 2 * M);
const rid = row('SELECT rid FROM ug_rooms WHERE key = ?', 'じかんのへや').rid;
sql('UPDATE ug_players SET done_time = ? WHERE rid = ? AND uid = ?', 60000, rid, 'kid1');
r = await U({ action: 'state', word: 'じかんのへや' }, S[1]);
ok(Math.abs(r.room.deadline - (r.room.startAt + 4 * M)) < 5, '最初の正解（1分）から3分後がしめきり');
setStart(Date.now() - 4.1 * M);
r = await U({ action: 'state', word: 'じかんのへや' }, S[1]);
ok(r.room.phase === 'ended', '最初の正解から3分で終わる');

// 3つめより後の、追加のヒント
{
  const { ai } = await import('./party-helpers.mjs');
  const { MAX_HINTS } = await import('../functions/api/umigame.js');
  const three = Object.assign({}, base, { hints: [1, 2, 3], hint_at: t0 + 4 * M });
  ok(!hintDue(three, u(10, 20), t0 + 4.2 * M, 3, MAX_HINTS) && hintDue(three, u(10, 20), t0 + 5.5 * M, 3, MAX_HINTS), '3つ出したあとも、進み具合がおくれていれば間をあけて追加のヒント');
  ok(!hintDue(three, u(10, 20), t0 + 9.8 * M, 3, MAX_HINTS), '追加のヒントは、しめきり直前には出さない');
  ok(!hintDue(three, u(9, 100, 1 * M).concat(u(1, 20)), t0 + 2.5 * M, 3, MAX_HINTS), '8割が正解していれば追加しない');
  ok(!hintDue(Object.assign({}, three, { hints: [1, 2, 3, 4, 5, 6, 7, 8] }), u(10, 0), t0 + 6 * M, 3, MAX_HINTS), `ヒントは${MAX_HINTS}つまで`);

  await U({ action: 'next', word: 'じかんのへや', problemId: 'rain' }, T);
  await U({ action: 'timing', word: 'じかんのへや', autoHint: false }, T);
  await U({ action: 'start', word: 'じかんのへや' }, T);
  setStart(Date.now() - 1 * M);
  r = await U({ action: 'hint', word: 'じかんのへや', level: 4 }, T);
  ok(!r.ok && /先に/.test(r.error), '用意したヒントを全部送るまでは、追加のヒントは送れない');
  for (const lv of [1, 2, 3]) r = await U({ action: 'hint', word: 'じかんのへや', level: lv }, T);
  const mk = r.room.hostHints.find((h) => h.make);
  ok(mk && mk.level === 4 && !('text' in mk), '3つ送ると、先生の画面に「ヒント4をAIが作って送る」が出る（中身は見えない）');
  ai.handler = (b) => (b.tools && b.tools[0].name === 'hint' ? { hint: 'その男は、ふつうの人とはちがう特別な仕事をしているよ。' } : null);
  r = await U({ action: 'hint', word: 'じかんのへや', level: 4 }, T);
  ok(r.ok && !JSON.stringify(r.room.hostHints).includes('特別な仕事') && r.room.hostHints.find((h) => h.level === 4).sent && r.room.hostHints.find((h) => h.make).level === 5, '先生：ヒント4を送れる（先生には中身は見えない）');
  r = await U({ action: 'state', word: 'じかんのへや' }, S[0]);
  ok(r.room.hints.length === 4 && r.room.hints[3].text.includes('特別な仕事') && r.room.hints[3].extra, '生徒にはAIが作ったヒント4が届く');
  ai.handler = null;
  r = await U({ action: 'hint', word: 'じかんのへや', level: 5 }, T);
  r = await U({ action: 'state', word: 'じかんのへや' }, S[0]);
  ok(r.room.hints.length === 5 && r.room.hints[4].text.startsWith('「'), 'AIが使えなくても、まだ気づかれていない真相のかけらをヒントにする');
  // 自動でも4つめ以降が出る
  await U({ action: 'timing', word: 'じかんのへや', autoHint: true }, T);
  sql("UPDATE ug_rooms SET hint_at = ? WHERE key = ?", Date.now() - 3 * M, 'じかんのへや');
  setStart(Date.now() - 6 * M);
  r = await U({ action: 'state', word: 'じかんのへや' }, S[1]);
  ok(r.room.hints.length === 6, '自動：進み具合がおくれていると、6つめも自動で出る');
}
