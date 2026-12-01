// 協力ヒント（/api/hint）のテスト：node --no-warnings tests/hint-test.mjs
import { ok, ai, poster, logins, patchState, stateOf } from './party-helpers.mjs';
import { onRequestPost, localCheck, cleanClue } from '../functions/api/hint.js';

const H = poster(onRequestPost, 'hint');
const W = 'ひんとのもり';
const apple = { word: 'りんご', reading: 'りんご', aliases: ['リンゴ', '林檎'] };

// チェック（AIなし）
{
  const r = localCheck(apple, [{ text: 'あかい' }, { text: 'アカイ' }, { text: '林檎ジュース' }, { text: 'くだもの' }, { text: 'りんご' }]);
  ok(!r[0].ok && !r[1].ok && r[0].why === 'ほかの人と同じ', 'ひらがな・カタカナがちがうだけの同じヒントは両方消える');
  ok(!r[2].ok && !r[4].ok && r[2].why === '答えに近すぎる', '答えそのもの・答えをふくむヒントは消える');
  ok(r[3].ok, 'ふつうのヒントは残る');
  ok(cleanClue(' あか い　') === 'あかい' && cleanClue('あ'.repeat(30)).length === 15, 'ヒントは空白をつめて15文字まで');
}

const { T, S } = await logins(4);
ai.handler = (b) => {
  const n = b.tools ? b.tools[0].name : '';
  if (n === 'words') return { words: [{ word: 'りんご', reading: 'りんご', aliases: ['林檎'] }, { word: 'でんしゃ', reading: 'でんしゃ', aliases: ['電車'] }, { word: 'へん', reading: 'Hen', aliases: [] }] };
  if (n === 'clues') return { same: [[0, 1]], bad: [] };
  if (n === 'guess') return { correct: /アップル/.test(b.messages[0].content) };
  return null;
};
let r = await H({ action: 'create', word: W, total: 8 }, T);
ok(r.ok && r.room.settings.total === 8, '先生が部屋をつくれる（8問）');
for (const s of S.slice(0, 2)) await H({ action: 'join', word: W }, s);
r = await H({ action: 'start', word: W }, T);
ok(!r.ok && /3人/.test(r.error), '3人そろうまではスタートできない');
for (const s of S.slice(2)) await H({ action: 'join', word: W }, s);
r = await H({ action: 'start', word: W }, T);
ok(r.ok && r.room.phase === 'playing' && r.room.g.total === 8 && r.room.g.round === 1, 'スタートで8問');
let st = stateOf('hint', W);
ok(st.words.length === 8 && !st.words.some((w) => w.reading === 'Hen'), 'AIのお題（おかしなものはのぞく）と予備のお題で8問');
// 1問目の答えを「りんご」に決める
st = patchState('hint', W, (s) => { s.words[0] = apple; s.startAt = Date.now() - 100; });
const tok = (uid) => S[Number(uid.slice(3)) - 1];
const G = tok(st.guesser);
const gv = S.filter((t) => t !== G);
r = await H({ action: 'state', word: W }, G);
ok(r.room.g.isGuesser && !r.room.g.word && !JSON.stringify(r).includes('りんご'), '当てる人には答えが見えない');
r = await H({ action: 'state', word: W }, gv[0]);
ok(r.room.g.isGiver && r.room.g.word === 'りんご', 'ヒントを出す人には答えが見える');
r = await H({ action: 'clue', word: W, text: 'くだもの' }, G);
ok(!r.ok, '当てる人はヒントを出せない');
r = await H({ action: 'clue', word: W, text: 'あかい' }, gv[0]);
ok(r.ok && r.room.g.myClue === 'あかい' && r.room.g.stage === 'clue', 'ヒントを出せる（ほかの人を待つ）');
r = await H({ action: 'state', word: W }, gv[1]);
ok(!JSON.stringify(r).includes('あかい') && r.room.g.givers.filter((g) => g.done).length === 1, 'ほかの人のヒントは見えない（出したかどうかだけ）');
await H({ action: 'clue', word: W, text: 'まっか' }, gv[1]);
r = await H({ action: 'clue', word: W, text: 'アップルパイ' }, gv[2]);
ok(r.room.g.stage === 'guess', '全員が出すと、チェックして当てる番になる');
r = await H({ action: 'state', word: W }, G);
ok(r.room.g.clues.length === 1 && r.room.g.clues[0].text === 'アップルパイ' && r.room.g.removed === 2 && !JSON.stringify(r).includes('まっか'), 'AIが同じ意味と判定したヒント（あかい・まっか）は消え、当てる人には消えた数だけ見える');
r = await H({ action: 'state', word: W }, gv[0]);
ok(r.room.g.clues.length === 3 && r.room.g.clues.filter((c) => !c.ok).every((c) => c.why === 'ほかの人と同じ'), 'ヒントを出した人には、消えたヒントと理由も見える');
r = await H({ action: 'guess', word: W, text: 'アップル' }, gv[0]);
ok(!r.ok, '当てる人以外は答えられない');
r = await H({ action: 'guess', word: W, text: 'アップル' }, G);
ok(r.room.g.stage === 'result' && r.room.g.result === 'correct' && r.room.g.score === 1 && r.room.g.word === 'りんご', '言い方のちがう答えもAIの判定で正解（チームに1点）');

// 2問目：時間切れ・AIなし
patchState('hint', W, (s) => { s.nextAt = Date.now() - 1; });
ai.handler = null;
r = await H({ action: 'state', word: W }, T);
ok(r.room.g.round === 2 && r.room.g.stage === 'clue' && r.room.g.guesser !== '', '次の問題へ（当てる人が交代）');
patchState('hint', W, (s) => { s.startAt = Date.now() - 100000; s.endAt = Date.now() - 5000; });
r = await H({ action: 'state', word: W }, T);
ok(r.room.g.stage === 'guess' && r.room.g.clues.length === 0, '時間切れでチェックへ（だれも出さなければヒントなし）');
r = await H({ action: 'next', word: W }, T);
ok(r.room.g.stage === 'result' && r.room.g.result === 'pass' && r.room.g.score === 1, '先生が進めるとパスあつかい');

r = await H({ action: 'end', word: W }, T);
ok(r.room.phase === 'ended' && r.room.g.history.length === 2 && r.room.g.history[0].clues.length === 3 && r.room.g.rating, '終わると、ふり返り（全問のヒント）と評価が見える');
