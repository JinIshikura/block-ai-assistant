// ワードウルフ（/api/wolf）のテスト：node --no-warnings tests/wolf-test.mjs
import { ok, ai, poster, logins, patchState, stateOf } from './party-helpers.mjs';
import { onRequestPost, tally, PAIRS, pickPair } from '../functions/api/wolf.js';

const F = poster(onRequestPost, 'wolf');
const W = 'うるふのもり';
ok(PAIRS.length >= 100 && PAIRS.every((p) => p[0].reading && p[1].reading), '予備のことばのペアが100組以上');
{
  const seen = new Set();
  for (let i = 0; i < 20; i++) { const p = await pickPair({}, []); seen.add(p[0].word + p[1].word); }
  ok(seen.size >= 15, 'ことばのペアは毎回ばらばら（20回で' + seen.size + '種類）');
  let used = [];
  for (let i = 0; i < 30; i++) { const p = await pickPair({}, used); if (used.includes(p[0].word)) used = ['x']; used.push(p[0].word, p[1].word); }
  ok(used.length === 60, '使ったことばは、しばらく出さない（30回連続で重ならない）');
}
{
  const t = tally(['a', 'b', 'c', 'd'], { a: 'b', b: 'c', c: 'b', d: 'b' });
  ok(t.top.length === 1 && t.top[0] === 'b' && t.count.b === 3, '票を数える');
  ok(tally(['a', 'b', 'c', 'd'], { a: 'b', b: 'a' }).top.length === 2, '同じ票数は2人とも');
}
const { T, S } = await logins(4);
ai.handler = (b) => (b.tools && b.tools[0].name === 'pairs' ? { pairs: [{ a: { word: 'うどん', reading: 'うどん' }, b: { word: 'そば', reading: 'そば' } }] } : null);
let r = await F({ action: 'create', word: W, talkSec: 120, wolves: 2 }, T);
ok(r.ok && r.room.settings.talkSec === 120 && r.room.settings.wolves === 2, '先生が部屋をつくれる（話し合い120秒）');
for (const s of S) await F({ action: 'join', word: W }, s);
r = await F({ action: 'start', word: W }, T);
ok(r.ok && r.room.g.stage === 'talk' && r.room.g.wolvesN === 1, '4人ならウルフは1人（2人の設定でも、少数派になるように）');
ok(r.room.g.majority && r.room.g.minority && r.room.g.wolves.length === 1, '先生（見守り）には両方のことばとウルフが見える');
let st = stateOf('wolf', W);
const tok = (uid) => S[Number(uid.slice(3)) - 1];
const wolfT = tok(st.wolves[0]);
const vill = S.filter((t) => t !== wolfT);
r = await F({ action: 'state', word: W }, wolfT);
const w1 = r.room.g.myWord;
r = await F({ action: 'state', word: W }, vill[0]);
const w2 = r.room.g.myWord;
ok(w1 && w2 && w1 !== w2 && w1 === stateOf('wolf', W).minority.word && w2 === stateOf('wolf', W).majority.word, 'ウルフと多数派で、ちがうことばが配られる');
ok(!('wolves' in r.room.g) && !('majority' in r.room.g) && !JSON.stringify(r).includes(w1), '自分のことば以外は見えない（ウルフかどうかもわからない）');
r = await F({ action: 'vote', word: W, pid: r.room.g.people[0].pid }, vill[0]);
ok(!r.ok, '話し合い中は投票できない');
r = await F({ action: 'next', word: W }, S[0]);
ok(r.status === 403, '生徒は話し合いを終えられない');
r = await F({ action: 'next', word: W }, T);
ok(r.room.g.stage === 'vote', '先生が話し合いを終えると投票');
const people = r.room.g.people;
const pidOfTok = async (t) => (await F({ action: 'state', word: W }, t)).room.g.people.find((p) => p.me).pid;
const wolfPid = await pidOfTok(wolfT);
const vp = await Promise.all(vill.map(pidOfTok));
r = await F({ action: 'vote', word: W, pid: wolfPid }, wolfT);
ok(!r.ok, '自分には投票できない');
// 2対2で同じ票数 → 決選投票
await F({ action: 'vote', word: W, pid: vp[0] }, wolfT);
await F({ action: 'vote', word: W, pid: wolfPid }, vill[0]);
await F({ action: 'vote', word: W, pid: wolfPid }, vill[1]);
r = await F({ action: 'state', word: W }, vill[2]);
ok(r.room.g.people.filter((p) => p.voted).length === 3 && !JSON.stringify(r.room.g.people).includes('"to"'), 'だれが投票したかは見えるが、だれに入れたかは見えない');
r = await F({ action: 'vote', word: W, pid: vp[0] }, vill[2]);
ok(r.room.g.stage === 'vote' && r.room.g.revote && r.room.g.people.filter((p) => p.candidate).length === 2, '同じ票数なら、その2人で決選投票');
r = await F({ action: 'vote', word: W, pid: vp[1] }, vill[2]);
ok(!r.ok, '決選投票では、同じ票数だった人にしか入れられない');
for (const t of [vill[0], vill[1], vill[2]]) await F({ action: 'vote', word: W, pid: wolfPid }, t);
r = await F({ action: 'vote', word: W, pid: vp[0] }, wolfT);
ok(r.room.g.stage === 'chance' && r.room.g.amOut && r.room.g.outName, 'ウルフが選ばれると、最後のチャンス');
r = await F({ action: 'guess', word: W, text: 'ラーメン' }, vill[0]);
ok(!r.ok, '選ばれたウルフしか答えられない');
const maj = stateOf('wolf', W).majority.word;
r = await F({ action: 'guess', word: W, text: 'ラーメン' }, wolfT);
ok(r.room.g.stage === 'result' && r.room.g.winner === 'village' && r.room.g.majority === maj && r.room.g.votes.length === 4, 'ウルフが外すと多数派の勝ち（ことば・投票先が公開される）');
ok(r.room.players.filter((p) => p.score === 1).length === 3, '勝った人に1点');
r = await F({ action: 'state', word: W }, vill[0]);
ok(r.room.g.iWon === true, '自分が勝ったかわかる');

// 次のゲーム：多数派以外が選ばれる → ウルフの勝ち
const g1 = stateOf('wolf', W);
r = await F({ action: 'nextgame', word: W }, T);
ok(r.room.g.stage === 'talk' && r.room.g.game === 2, '先生が次のゲームへ（点数はそのまま）');
st = stateOf('wolf', W);
ok(![g1.majority.word, g1.minority.word].includes(st.majority.word) && ![g1.majority.word, g1.minority.word].includes(st.minority.word), '同じことばは続けて出ない');
patchState('wolf', W, (s) => { s.endAt = Date.now() - 1; });
r = await F({ action: 'state', word: W }, T);
ok(r.room.g.stage === 'vote', '時間切れで投票へ');
st = stateOf('wolf', W);
const w2T = tok(st.wolves[0]);
const v2 = S.filter((t) => t !== w2T);
const v2p = await pidOfTok(v2[0]);
for (const t of S) if (t !== v2[0]) await F({ action: 'vote', word: W, pid: v2p }, t);
r = await F({ action: 'vote', word: W, pid: await pidOfTok(v2[1]) }, v2[0]);
ok(r.room.g.stage === 'result' && r.room.g.winner === 'wolf' && /ウルフではない/.test(r.room.g.why), 'ウルフではない人が選ばれると、ウルフの勝ち');
r = await F({ action: 'end', word: W }, T);
ok(r.room.phase === 'ended' && r.room.g.winner === 'wolf', '終わっても最後の結果が見える');
