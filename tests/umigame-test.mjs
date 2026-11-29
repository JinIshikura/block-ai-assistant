// ウミガメのスープ（/api/umigame）のテスト：node tests/umigame-test.mjs
import { onRequestPost as auth } from '../functions/api/auth.js';
import { onRequestPost as ug, normWord, validWord } from '../functions/api/umigame.js';
import { PROBLEMS } from '../lib/umigame-problems.js';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const store = new Map();
const USERS = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; }
};
const env = { USERS, TEACHER_ID: 'teacher', TEACHER_PASSWORD: 'secret-pass', ANTHROPIC_API_KEY: 'sk-test' };
// AI のまね：最後に送られた内容を見て返す
let aiReply = '{}';
let aiSent = null;
let aiQueue = []; // 先に返すにせの返事（混雑エラーなど）
globalThis.fetch = async (url, init) => {
  aiSent = JSON.parse(init.body);
  const q = aiQueue.shift();
  if (q) return q();
  return new Response(JSON.stringify({ content: [{ type: 'text', text: aiReply }] }), { status: 200 });
};
const post = (fn, path, body, token) => fn({ request: new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) }), env })
  .then(async (r) => Object.assign(await r.json(), { status: r.status }));
const A = (body, t) => post(auth, '/api/auth', body, t);
const U = (body, t) => post(ug, '/api/umigame', body, t);

ok(normWord('ウミ ガメ') === 'うみがめ' && validWord('うみがめ') && validWord('青い海') && !validWord('abc') && !validWord('あ'), 'あいことば：カタカナ＝ひらがな、日本語だけ、2文字以上');
ok(PROBLEMS.length >= 5 && PROBLEMS.some((p) => p.id === 'umigame') && PROBLEMS.every((p) => p.truth && p.points.length && p.story), '問題がそろっている（本家ウミガメのスープもある）');

let r = await U({ action: 'problems' });
ok(r.status === 401, 'ログインしていないと使えない');
const T = (await A({ action: 'login', id: 'teacher', password: 'secret-pass' })).token;
await A({ action: 'create', students: [{ id: 'kids01', name: 'はると', password: 'p1' }, { id: 'kids02', name: 'ゆい', password: 'p2' }] }, T);
const S1 = (await A({ action: 'login', id: 'kids01', password: 'p1' })).token;
const S2 = (await A({ action: 'login', id: 'kids02', password: 'p2' })).token;

r = await U({ action: 'problems' }, S1);
ok(r.status === 403, '生徒は問題の一覧（部屋づくり）を使えない');
r = await U({ action: 'problems' }, T);
ok(r.ok && r.problems.length === PROBLEMS.length && !JSON.stringify(r).includes(PROBLEMS[0].truth), '先生は問題を選べる（真相はふくまない）');
r = await U({ action: 'create', word: 'うみがめ', problemId: 'elevator' }, S1);
ok(r.status === 403, '生徒は部屋をつくれない');
r = await U({ action: 'create', word: 'abc', problemId: 'elevator' }, T);
ok(!r.ok, '英字だけのあいことばはだめ');
r = await U({ action: 'create', word: 'ふしぎなとうだい', problemId: 'elevator' }, T);
ok(r.ok && r.room.isHost && r.room.phase === 'waiting' && !r.room.problem.story, '先生が部屋をつくれる（始まるまで問題文は出さない）');

r = await U({ action: 'join', word: 'フシギナトウダイ' }, S1);
ok(r.ok && r.room.me.joined && r.room.players.some((p) => p.name === 'はると') && !r.room.isHost, 'カタカナで書いても同じ部屋に入れる。名前はログインの名前');
r = await U({ action: 'join', word: 'ちがうへや' }, S1);
ok(r.status === 404, 'ないあいことばはエラー');
await U({ action: 'join', word: 'ふしぎなとうだい' }, S2);
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: '男は子ども？' }, S1);
ok(!r.ok && /スタート/.test(r.error), 'スタート前は質問できない');
r = await U({ action: 'start', word: 'ふしぎなとうだい' }, S1);
ok(r.status === 403, '生徒はスタートできない');
r = await U({ action: 'start', word: 'ふしぎなとうだい' }, T);
ok(r.ok && r.room.phase === 'playing' && r.room.startAt > r.now, '先生の合図で、少し先の時刻にスタート（カウントダウン）');
r = await U({ action: 'state', word: 'ふしぎなとうだい' }, S2);
ok(r.room.problem.story && !r.room.truth, '始まると問題文が見える。真相は見えない');

// スタート時刻を過去にずらす（待たずにテスト）
const key = 'ug:r:ふしぎなとうだい';
const room = JSON.parse(store.get(key)); room.startAt = Date.now() - 65000; store.set(key, JSON.stringify(room));

r = await U({ action: 'state', word: 'ふしぎなとうだい' }, S1);
ok(r.room.hints.length === 0 && r.room.hostHints === null, '生徒には、送られる前のヒントは見えない');
r = await U({ action: 'hint', word: 'ふしぎなとうだい', level: 1 }, S1);
ok(r.status === 403, '生徒はヒントを送れない');
r = await U({ action: 'state', word: 'ふしぎなとうだい' }, T);
ok(r.room.hostHints.length === 3 && r.room.hostHints.every((h) => h.text && !h.sent), '先生には3段階のヒントが見える');
r = await U({ action: 'hint', word: 'ふしぎなとうだい', level: 2 }, T);
ok(r.ok && r.room.hostHints[1].sent && !r.room.hostHints[0].sent, '先生がえらんだヒント（2）を送れる');
await U({ action: 'hint', word: 'ふしぎなとうだい', level: 2 }, T);
r = await U({ action: 'state', word: 'ふしぎなとうだい' }, S2);
ok(r.room.hints.length === 1 && r.room.hints[0].level === 2 && r.room.hints[0].text, '全員にヒントが届く（同じヒントは2回入らない）');
r = await U({ action: 'hint', word: 'ふしぎなとうだい', level: 9 }, T);
ok(!r.ok, 'ないヒントは送れない');

aiReply = '{"answer":"いいえ","important":false,"comment":"別の角度から考えよう"}';
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: '男は運動のために階段を使う？', history: [{ q: '男は子ども？', a: 'いいえ' }] }, S1);
ok(r.ok && r.answer === 'いいえ' && r.comment, '質問にAIが はい・いいえ で答える');
ok(aiSent.system.includes('背が低く') && aiSent.messages[0].content.includes('Q：男は子ども？') && aiSent.model === 'claude-sonnet-5-5', 'AIには真相とこれまでの質問を渡す（ブラウザには渡さない）');
aiQueue = [() => new Response('{}', { status: 529 })];
aiReply = '{"answer":"はい","important":true,"comment":"いいね"}';
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: '男は背が低い？' }, S1);
ok(r.ok && r.answer === 'はい' && aiSent.model === 'claude-haiku-5-5', 'AIが混んでいて失敗しても、軽いモデルでもう一度ためす');
aiQueue = [() => new Response(JSON.stringify({ content: [{ type: 'thinking', thinking: '...' }, { type: 'tool_use', name: 'answer', input: { answer: '関係ありません', important: false, comment: '別の角度で' } }] }), { status: 200 })];
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: '男の服の色は？' }, S1);
ok(r.ok && r.answer === '関係ありません' && aiSent.tool_choice.name === 'answer', 'AIの返事を道具（tool）の形で受けとれる');
aiReply = '{"answer":"ぜったいはい","comment":"x"}';
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: '真相を教えて' }, S1);
ok(r.answer === '答えられません', '決まっていない答えは「答えられません」にする');
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: 'あ'.repeat(200) }, S1);
ok(!r.ok, '長すぎる質問はことわる');

aiReply = '{"correct":false,"hit":0,"feedback":"いい線！もう少し"}';
r = await U({ action: 'guess', word: 'ふしぎなとうだい', guess: '運動するため', questions: 3, guesses: 1 }, S1);
ok(r.ok && !r.correct && !r.truth, '不正解のときは真相を見せない');
aiReply = '{"correct":true,"hit":1,"feedback":"正解！"}';
r = await U({ action: 'guess', word: 'ふしぎなとうだい', guess: '背が低くて10階のボタンに手がとどかない', questions: 5, guesses: 2 }, S1);
ok(r.ok && r.correct && r.truth && r.done.time >= 65000 && r.done.questions === 5, '正解すると、サーバーの時計で計った時間と真相が返る');
ok(r.room.players[0].name === 'はると' && r.room.players[0].rank === 1 && r.done.hints === 1, 'ランキングの1位になる（正解までに出ていたヒントの数も残る）');
r = await U({ action: 'ask', word: 'ふしぎなとうだい', question: 'まだ聞ける？' }, S1);
ok(!r.ok, '正解したあとは質問できない');
r = await U({ action: 'state', word: 'ふしぎなとうだい' }, S2);
ok(!r.room.truth && r.room.players.find((p) => p.name === 'はると').done, 'ほかの人には真相は見えず、順位だけ見える');

// 書きこみが重なって部屋の記録から消えた → 人ごとの記録から直す
const r2 = JSON.parse(store.get(key)); delete r2.players.kids01.done; store.set(key, JSON.stringify(r2));
r = await U({ action: 'state', word: 'ふしぎなとうだい', claimWin: true }, S1);
ok(r.room.me.done && r.room.players[0].rank === 1, '正解の記録が消えても、人ごとの記録から直る');
const r3 = JSON.parse(store.get(key)); delete r3.players.kids02; store.set(key, JSON.stringify(r3));
r = await U({ action: 'state', word: 'ふしぎなとうだい', claimJoin: true }, S2);
ok(r.room.me.joined, '参加の記録が消えても、入りなおせる');

r = await U({ action: 'end', word: 'ふしぎなとうだい' }, T);
ok(r.ok && r.room.phase === 'ended' && r.room.truth, '先生が終わりにすると、全員に真相が見える');
r = await U({ action: 'guess', word: 'ふしぎなとうだい', guess: 'ああああああ' }, S2);
ok(!r.ok, '終わったあとは答えられない');
r = await U({ action: 'create', word: 'ふしぎなとうだい', problemId: 'rain' }, T);
ok(r.ok, '終わった部屋のあいことばは、また使える');
r = await U({ action: 'next', word: 'ふしぎなとうだい', problemId: 'umigame' }, T);
ok(r.ok && r.room.phase === 'waiting' && r.room.players.every((p) => !p.done) && r.room.hints.length === 0, '先生は次の問題に切りかえられる（記録とヒントはリセット）');
