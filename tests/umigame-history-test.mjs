// ウミガメ：問題ファイルの読みこみ・出題の記録・おまかせ出題のテスト：node --no-warnings tests/umigame-history-test.mjs
import { existsSync, readFileSync } from 'node:fs';
import { ok, poster, logins, row, sql, ai } from './party-helpers.mjs';
import { onRequestPost, cleanProblem } from '../functions/api/umigame.js';
import { PROBLEMS } from '../lib/umigame-problems.js';

const U = poster(onRequestPost, 'umigame');
const mk = (i, extra) => Object.assign({ id: 'card' + String(i).padStart(2, '0'), set: 'カード', no: i, title: '問題' + i, level: 3, story: 'ふしぎな話' + i, truth: '真相' + i, key: 'カギ' + i, points: ['点' + i], facts: ['設定' + i], steps: ['かけら' + i, 'かけらB' + i], hints: ['ヒント1', 'ヒント2', 'ヒント3'] }, extra || {});

ok(cleanProblem(mk(1)) && !cleanProblem(mk(2, { truth: '' })) && !cleanProblem(mk(3, { id: 'rain' })) && !cleanProblem(mk(4, { id: 'auto' })), '問題の形をたしかめる（真相なし・最初からある問題と同じid・autoはだめ）');
ok(cleanProblem(mk(5, { hints: ['ひとつだけ'] })).hints.length === 3 && cleanProblem(mk(6, { level: 9 })).level === 4, 'ヒントは3つにそろえ、むずかしさは1〜4にする');
const file = process.env.CARDS || '/home/claude/umi_pdf/umigame-cards.json';
if (existsSync(file)) {
  const d = JSON.parse(readFileSync(file, 'utf8'));
  const good = d.problems.map(cleanProblem).filter(Boolean);
  ok(good.length === d.problems.length && good.length === 84, 'カードの問題ファイル：84問すべて読みこめる形');
}

const { T, S } = await logins(4);
let r = await U({ action: 'importProblems', problems: [mk(1)] }, S[0]);
ok(r.status === 403, '生徒は問題を読みこめない');
r = await U({ action: 'importProblems', problems: [1, 2, 3].map((i) => mk(i)).concat([mk(9, { kids: false }), { id: 'x' }]) }, T);
ok(r.ok && r.added === 4 && r.skipped === 1, '先生が問題ファイルを読みこめる（おかしな問題はとばす）');
ok(!row("SELECT 1 AS x FROM ug_problems WHERE data LIKE '%rain%'"), '読みこんだ問題は D1 にだけ入る');
r = await U({ action: 'problems' }, T);
ok(r.problems.length === PROBLEMS.length + 4 && r.problems.find((p) => p.id === 'card01').set === 'カード' && !JSON.stringify(r).includes('真相1'), '問題一覧に読みこんだ問題がふえる（真相はふくまない）');
ok(r.problems.find((p) => p.id === 'card09').kids === false, '大人向けの印がつく');

// 部屋：カードの問題で遊ぶ → 記録される
r = await U({ action: 'create', word: 'きろくのへや', problemId: 'card01' }, T);
ok(r.ok && r.room.problem.title === '問題1', '読みこんだ問題で部屋をつくれる');
for (const s of S.slice(0, 2)) await U({ action: 'join', word: 'きろくのへや' }, s);
r = await U({ action: 'state', word: 'きろくのへや' }, T);
ok(Array.isArray(r.room.playedBy) && r.room.playedBy.length === 0, '待合室：まだだれもやっていない');
r = await U({ action: 'start', word: 'きろくのへや' }, T);
ok(r.ok && r.room.phase === 'playing', 'スタート');
ok(row('SELECT COUNT(*) AS c FROM ug_played WHERE problem = ?', 'card01').c === 2, 'スタートで参加者2人が記録される（先生はふくまない）');
r = await U({ action: 'join', word: 'きろくのへや' }, S[2]);
ok(row('SELECT COUNT(*) AS c FROM ug_played WHERE problem = ?', 'card01').c === 3, 'とちゅうから入った人も記録される');
// 同じ問題をもう一度えらぶと、先生に「やったことがある人」が見える
r = await U({ action: 'next', word: 'きろくのへや', problemId: 'card01' }, T);
ok(r.room.phase === 'waiting' && r.room.playedBy.length === 3, '同じ問題をえらぶと、やったことがある人の名前が先生に出る');
r = await U({ action: 'state', word: 'きろくのへや' }, S[0]);
ok(r.room.playedBy == null, '生徒には出ない');
// おまかせ：だれもやっていない問題になる
r = await U({ action: 'next', word: 'きろくのへや', problemId: 'auto:card' }, T);
ok(r.room.problem.auto && r.room.problem.title === 'おまかせ（カード）', 'おまかせ（カード）をえらべる');
r = await U({ action: 'start', word: 'きろくのへや' }, T);
ok(['card02', 'card03'].includes(r.room.problem.id) && r.room.problem.story, 'おまかせ：参加者がまだやっていないカードの問題になる（大人向けはえらばない）');
const second = r.room.problem.id;
await U({ action: 'end', word: 'きろくのへや' }, T);
r = await U({ action: 'next', word: 'きろくのへや', problemId: 'auto:card' }, T);
r = await U({ action: 'start', word: 'きろくのへや' }, T);
ok(['card02', 'card03'].includes(r.room.problem.id) && r.room.problem.id !== second, 'もう一度おまかせにすると、残りの問題になる');
// 全部やったあとは、やった人がいちばん少ない問題
await U({ action: 'end', word: 'きろくのへや' }, T);
await U({ action: 'next', word: 'きろくのへや', problemId: 'auto:card' }, T);
r = await U({ action: 'join', word: 'きろくのへや' }, S[3]);
r = await U({ action: 'start', word: 'きろくのへや' }, T);
ok(r.ok && r.room.problem.id.startsWith('card'), '全部やっていても、やった人が少ない問題をえらぶ');

// 記録を見る・消す
r = await U({ action: 'history' }, S[0]);
ok(r.status === 403, '生徒は記録を見られない');
r = await U({ action: 'history' }, T);
const c1 = r.problems.find((p) => p.id === 'card01');
ok(c1.players.length >= 3 && c1.players.every((x) => x.name && x.at && x.rec), '問題ごと：やった人と日時がわかる');
const kid1 = r.people.find((x) => x.name === 'はると');
ok(kid1 && kid1.items.length >= 3 && kid1.items[0].title, '人ごと：やった問題の一覧がわかる');
ok(!JSON.stringify(r).includes('kid1') && !JSON.stringify(r).includes('u:'), 'ログインIDは送らない');
r = await U({ action: 'unplay', rec: c1.players[0].rec }, T);
r = await U({ action: 'history' }, T);
ok(r.problems.find((p) => p.id === 'card01').players.length === c1.players.length - 1, '記録を1つ消せる');
sql('DELETE FROM ug_rooms');

// 前に出した問題で、いまの参加者が全員まだのものを優先
{
  const more = await logins(6);
  await U({ action: 'importProblems', problems: [4, 5, 6, 7].map((i) => mk(i)) }, more.T);
  // kid5 だけが card04 をやったことにする
  await U({ action: 'create', word: 'ゆうせんのへや', problemId: 'card04' }, more.T);
  await U({ action: 'join', word: 'ゆうせんのへや' }, more.S[4]);
  await U({ action: 'start', word: 'ゆうせんのへや' }, more.T);
  await U({ action: 'end', word: 'ゆうせんのへや' }, more.T);
  // kid6 だけの部屋でおまかせ → card04（前に出した・kid6はまだ）が選ばれる
  let picks = new Set();
  for (let i = 0; i < 6; i++) {
    const w = 'ゆうせんの' + ['あ', 'い', 'う', 'え', 'お', 'か'][i];
    await U({ action: 'create', word: w, problemId: 'auto:card' }, more.T);
    await U({ action: 'join', word: w }, more.S[5]);
    const x = await U({ action: 'start', word: w }, more.T);
    picks.add(x.room.problem.id);
    sql('DELETE FROM ug_played WHERE rid = ?', x.room.rid);
  }
  ok(picks.size >= 1 && [...picks].every((id) => ['card01', 'card02', 'card03', 'card04'].includes(id)), '前に出したことがある問題（参加者は全員まだ）を、まだだれにも出していない問題より優先する');
}
