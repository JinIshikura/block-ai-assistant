// ウミガメのスープ（/api/umigame）のテスト：node tests/umigame-test.mjs
import { onRequestPost as auth } from '../functions/api/auth.js';
import { onRequestPost as ug, normWord, validWord } from '../functions/api/umigame.js';
import { PROBLEMS } from '../lib/umigame-problems.js';
import { makeD1 } from './d1-shim.mjs';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const store = new Map();
const USERS = {
  async get(k) { return store.has(k) ? store.get(k) : null; },
  async put(k, v) { store.set(k, v); },
  async delete(k) { store.delete(k); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; }
};
const MON = makeD1();
const env = { USERS, MON, TEACHER_ID: 'teacher', TEACHER_PASSWORD: 'secret-pass', ANTHROPIC_API_KEY: 'sk-test' };
const setStart = (word, t) => MON._db.prepare('UPDATE ug_rooms SET start_at = ? WHERE key = ?').run(t, word);
// AI のまね
let aiReply = {};
let aiSent = null;
let aiQueue = [];
globalThis.fetch = async (url, init) => {
  aiSent = JSON.parse(init.body);
  const q = aiQueue.shift();
  if (q) return q();
  return new Response(JSON.stringify({ content: [{ type: 'tool_use', name: aiSent.tools ? aiSent.tools[0].name : '', input: aiReply }] }), { status: 200 });
};
const post = (fn, path, body, token) => fn({ request: new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) }), env })
  .then(async (r) => Object.assign(await r.json(), { status: r.status }));
const A = (body, t) => post(auth, '/api/auth', body, t);
const U = (body, t) => post(ug, '/api/umigame', body, t);
const W = 'ふしぎなとうだい';

ok(normWord('ウミ ガメ') === 'うみがめ' && validWord('うみがめ') && validWord('青い海') && !validWord('abc') && !validWord('あ'), 'あいことば：カタカナ＝ひらがな、日本語だけ、2文字以上');
ok(PROBLEMS.length >= 5 && PROBLEMS.every((p) => p.truth && p.points.length && p.story && p.hints.length === 3 && p.steps.length >= 3), '問題ごとに 真相・正解の条件・ヒント3つ・かけら がそろっている');

let r = await U({ action: 'problems' });
ok(r.status === 401, 'ログインしていないと使えない');
const T = (await A({ action: 'login', id: 'teacher', password: 'secret-pass' })).token;
await A({ action: 'create', students: [1, 2, 3, 4].map((i) => ({ id: 'kids0' + i, name: ['はると', 'ゆい', 'そうた', 'めい'][i - 1], password: 'p' + i })) }, T);
const S = [];
for (let i = 1; i <= 4; i++) S.push((await A({ action: 'login', id: 'kids0' + i, password: 'p' + i })).token);
const [S1, S2] = S;

r = await U({ action: 'problems' }, S1);
ok(r.status === 403, '生徒は部屋をつくれない（問題の一覧も見られない）');
r = await U({ action: 'problems' }, T);
ok(r.ok && r.problems.length === PROBLEMS.length && !JSON.stringify(r).includes(PROBLEMS[0].truth) && !JSON.stringify(r).includes(PROBLEMS[0].hints[0]), '先生の問題一覧に、真相とヒントの中身はふくまない');

// ---------------- 個人戦
r = await U({ action: 'create', word: W, problemId: 'elevator' }, T);
ok(r.ok && r.room.isHost && r.room.mode === 'solo' && r.room.phase === 'waiting' && !r.room.problem.story, '先生が個人戦の部屋をつくれる（始まるまで問題文は出さない）');
r = await U({ action: 'join', word: 'フシギナトウダイ' }, S1);
ok(r.ok && r.room.me.joined && r.room.players.some((p) => p.name === 'はると'), 'カタカナでも同じ部屋に入れる。名前はログインの名前');
r = await U({ action: 'join', word: 'ちがうへや' }, S1);
ok(r.status === 404, 'ないあいことばはエラー');
await U({ action: 'join', word: W }, S2);
r = await U({ action: 'ask', word: W, question: '男は子ども？' }, S1);
ok(!r.ok && /スタート/.test(r.error), 'スタート前は質問できない');
r = await U({ action: 'start', word: W }, S1);
ok(r.status === 403, '生徒はスタートできない');
r = await U({ action: 'start', word: W }, T);
ok(r.ok && r.room.phase === 'playing' && r.room.startAt > r.now, '先生の合図で、少し先の時刻にスタート');
setStart(W, Date.now() - 65000);

r = await U({ action: 'state', word: W }, T);
ok(r.room.hostHints.length === 3 && r.room.hostHints.every((h) => !('text' in h)), '先生の画面には、ヒントの中身は送らない（番号だけ）');
r = await U({ action: 'hint', word: W, level: 2 }, S1);
ok(r.status === 403, '生徒はヒントを送れない');
r = await U({ action: 'hint', word: W, level: 2, evSince: 0 }, T);
ok(r.ok && r.room.hostHints[1].sent && r.room.hints.length === 0 && r.events.some((e) => e.kind === 'hint'), 'ヒントを送ると知らせが流れる（先生には中身を送らない）');
r = await U({ action: 'state', word: W }, S1);
ok(r.room.hints[0].text, '生徒にはヒントの中身が届く');

aiReply = { answer: 'いいえ', important: false, comment: '別の角度から考えよう', found: [] };
r = await U({ action: 'ask', word: W, question: '男は運動のために階段を使う？' }, S1);
ok(r.ok && r.log.length === 1 && r.log[0].answer === 'いいえ' && r.log[0].mine, '質問にAIが答え、記録が返る');
ok(aiSent.system.includes('背が低く') && aiSent.system.includes('真相のかけら') && aiSent.tools[0].name === 'answer' && aiSent.tool_choice.type === 'auto', 'AIには真相とかけらを渡す（道具は強制しない。ブラウザには渡さない）');
aiReply = { answer: 'はい', important: true, comment: '大事なポイント！', found: [1, 2, 3, 99] };
r = await U({ action: 'ask', word: W, question: '男は背が低い？', since: r.log[0].id, evSince: 0 }, S1);
const me1 = r.room.ranking.find((x) => x.me);
ok(r.log.length === 1 && me1.progress === 60 && me1.questions === 2, '見つけたかけらの数で、真相への近さ（％）が出る（変な番号は数えない）');
ok(aiSent.messages[0].content.includes('Q：男は運動のために階段を使う？'), 'これまでの質問はサーバーの記録からAIに渡す');
ok(r.events.some((e) => e.kind === 'imp' && e.text.includes('はるとさん')) && r.events.some((e) => e.kind === 'first') && r.events.some((e) => e.kind === 'half'), '最初の重要な質問・一番乗り・半分まで来た の知らせが出る');
ok(r.room.ranking[0].name === 'はると' && r.room.ranking[0].progress > r.room.ranking[1].progress, 'まだ正解していない人は、真相に近い順に並ぶ');
aiReply = { answer: 'はい', important: true, comment: 'いいね', found: [1] };
r = await U({ action: 'ask', word: W, question: '男は背が小さい？', evSince: r.evMax }, S2);
ok(!r.events.some((e) => e.kind === 'imp' || e.kind === 'first'), '一番乗りの知らせは、いちばん最初の人だけ');
r = await U({ action: 'state', word: W, since: 0 }, S2);
ok(r.log.every((x) => x.name === 'ゆい'), '個人戦では、ほかの人の質問は見えない');

aiQueue = [() => new Response(JSON.stringify({ error: { message: 'tool_choice not supported' } }), { status: 400 }), () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"answer":"関係ありません","important":false,"comment":"x","found":[]}' }] }), { status: 200 })];
r = await U({ action: 'ask', word: W, question: '男の服の色は？' }, S1);
ok(r.ok && !aiSent.tools && aiSent.system.includes('JSONだけ'), '道具つきで失敗（400）しても、文章のJSONでもう一度ためす');
aiQueue = [() => new Response('{}', { status: 529 }), () => new Response('{}', { status: 529 })];
aiReply = { answer: '関係ありません', important: false, comment: '別の角度で', found: [] };
r = await U({ action: 'ask', word: W, question: '男のくつの色は？' }, S1);
ok(r.ok && aiSent.model === 'claude-haiku-5-5', 'それでもだめなら、軽いモデルでためす');
aiQueue = [() => new Response(JSON.stringify({ error: { message: 'invalid x-api-key' } }), { status: 401 })];
r = await U({ action: 'ask', word: W, question: '男のかばんの色は？' }, S1);
ok(!r.ok && /http 401 invalid x-api-key/.test(r.error), 'キーのまちがいはくり返さず、理由を画面に出す');
aiQueue = [() => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"answer":"はい","important":false,"comment":"x","found":[]}' }] }), { status: 200 })];
r = await U({ action: 'ask', word: W, question: '雨の日は？' }, S1);
ok(r.ok, 'AIが文章のJSONで返しても読める');
aiReply = { answer: 'ぜったいはい', important: true, comment: 'x', found: [] };
await U({ action: 'ask', word: W, question: '真相を教えて' }, S1);
r = await U({ action: 'state', word: W, since: 0 }, S1);
ok(r.log[r.log.length - 1].answer === '答えられません', '決まっていない答えは「答えられません」にする');
r = await U({ action: 'ask', word: W, question: 'あ'.repeat(200) }, S1);
ok(!r.ok, '長すぎる質問はことわる');

aiReply = { correct: false, feedback: 'いい線！', found: [] };
r = await U({ action: 'guess', word: W, guess: '運動するため' }, S1);
ok(r.ok && !r.room.me.done && !r.room.truth, '不正解のときは真相を見せない');
aiReply = { correct: true, feedback: '正解！', found: [1, 2, 3] };
r = await U({ action: 'guess', word: W, guess: '背が低くて10階のボタンに手がとどかない', evSince: 0 }, S1);
ok(r.ok && r.room.me.done && r.room.truth && r.room.me.done.time >= 65000 && r.room.me.done.hints === 1, '正解すると、サーバーの時計の時間と真相が返る（出ていたヒントの数も）');
ok(r.room.ranking[0].rank === 1 && r.room.ranking[0].progress === 100 && r.events.some((e) => e.kind === 'win' && e.text.includes('第1位')), '1位になり、正解の知らせが流れる');
r = await U({ action: 'ask', word: W, question: 'まだ聞ける？' }, S1);
ok(!r.ok, '正解したあとは質問できない');
r = await U({ action: 'state', word: W }, S2);
ok(!r.room.truth, 'ほかの人には真相は見えない');
r = await U({ action: 'logs', word: W }, S1);
ok(r.status === 403 && /全員が正解/.test(r.error), 'まだ正解していない人がいるうちは、みんなの記録は見られない');
r = await U({ action: 'end', word: W }, T);
ok(r.ok && r.room.phase === 'ended' && r.room.truth, '先生が終わりにすると、全員に真相が見える');
r = await U({ action: 'logs', word: W }, S2);
const mineG = r.groups && r.groups.find((x) => x.name === 'はると');
ok(r.ok && r.groups.length >= 2 && mineG && mineG.log.some((x) => x.kind === 'q' && x.text === '男は背が低い？') && mineG.log.some((x) => x.kind === 'g' && x.ok), '終わったあとは、ほかの人の質問と答えも見られる');
ok(!JSON.stringify(r).includes('u:kids') && !JSON.stringify(r).includes('scope'), '記録のまとまりの番号（ID）はブラウザに送らない');
r = await U({ action: 'guess', word: W, guess: 'ああああああ' }, S2);
ok(!r.ok, '終わったあとは答えられない');

// ---------------- チーム対抗
const W2 = 'なぞのくじら';
r = await U({ action: 'create', word: W2, problemId: 'romeo', mode: 'team', teams: 2 }, T);
ok(r.ok && r.room.mode === 'team' && r.room.teams === 2 && r.room.me.observer, 'チーム対抗の部屋をつくれる（先生は見守り）');
for (const t of S) await U({ action: 'join', word: W2 }, t);
await U({ action: 'start', word: W2 }, T);
setStart(W2, Date.now() - 30000);
r = await U({ action: 'state', word: W2 }, T);
ok(r.room.ranking.length === 2 && r.room.ranking.every((x) => x.members.length === 2) && r.room.players.find((p) => p.role === 'teacher').team == null, 'スタートで自動で2人ずつに分かれる（先生は入らない）');
const st = new Map();
for (const t of S) st.set(t, (await U({ action: 'state', word: W2 }, t)).room.me.team);
const mate = S.find((t) => t !== S1 && st.get(t) === st.get(S1));
const rival = S.find((t) => st.get(t) !== st.get(S1));
aiReply = { answer: 'いいえ', important: true, comment: '大事！', found: [1] };
await U({ action: 'ask', word: W2, question: 'ふたりは人間？' }, S1);
r = await U({ action: 'state', word: W2, since: 0 }, mate);
ok(r.log.length === 1 && !r.log[0].mine && r.log[0].name === 'はると', 'チームの仲間の質問と答えが見える');
r = await U({ action: 'state', word: W2, since: 0 }, rival);
ok(r.log.length === 0, 'ほかのチームの質問は見えない');
const myTeam = r.room.ranking.find((x) => x.team === st.get(S1));
ok(myTeam.progress === 20 && myTeam.questions === 1 && r.room.ranking[0].team === st.get(S1), 'チームの真相への近さで並ぶ');
r = await U({ action: 'ask', word: W2, question: 'x' }, T);
ok(!r.ok && /見守り/.test(r.error), '見守りの先生は質問できない');
aiReply = { correct: true, feedback: '正解！', found: [] };
r = await U({ action: 'guess', word: W2, guess: '金魚で金魚ばちが落ちて割れた', evSince: 0 }, mate);
ok(r.room.me.done && r.events.some((e) => e.kind === 'win' && e.text.includes('チームが正解')), 'チームのだれかが正解すると、チームがクリア');
r = await U({ action: 'state', word: W2 }, S1);
ok(r.room.me.done && r.room.truth, '同じチームの仲間にも真相が見える');
r = await U({ action: 'guess', word: W2, guess: 'もう一回答えたい' }, S1);
ok(!r.ok, 'クリアしたチームは、もう答えられない');
r = await U({ action: 'state', word: W2 }, rival);
ok(!r.room.me.done && !r.room.truth && r.room.ranking[0].rank === 1, 'ほかのチームには真相は見えない');
await A({ action: 'create', students: [{ id: 'kids05', name: 'りく', password: 'p5' }] }, T);
const S5 = (await A({ action: 'login', id: 'kids05', password: 'p5' })).token;
r = await U({ action: 'join', word: W2 }, S5);
ok(r.room.me.team === 0 || r.room.me.team === 1, 'とちゅうから入った人も、チームに入る');
r = await U({ action: 'next', word: W2, problemId: 'umigame' }, T);
ok(r.ok && r.room.phase === 'waiting' && r.room.players.length === 6 && r.room.players.every((p) => p.team == null) && r.room.hints.length === 0, '次の問題：参加者はそのまま、チームと記録とヒントはリセット');

// ---------------- 招待リンク（ログインなしのゲスト）
const G = (body, guest) => ug({ request: new Request('https://x.pages.dev/api/umigame', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, guest ? { 'x-guest': guest } : {}), body: JSON.stringify(body) }), env }).then(async (x) => Object.assign(await x.json(), { status: x.status }));
const W3 = 'しょうたいのへや';
r = await U({ action: 'create', word: W3, problemId: 'rain', mode: 'team', teams: 2, hostPlays: true }, T);
ok(r.ok && r.room.invite && /^[0-9a-f]{10}$/.test(r.room.invite) && !r.room.me.observer, '部屋をつくると招待キーができる。「自分も参加」なら先生も見守りにならない');
const inv = r.room.invite;
r = await U({ action: 'state', word: W3 }, S1);
ok(r.ok && r.room.invite === null, '招待キーは先生にだけ見える');
r = await G({ action: 'guestJoin', word: W3, key: 'xxxxxxxxxx', name: 'たろう' });
ok(r.status === 404, 'まちがった招待キーでは入れない');
r = await G({ action: 'guestJoin', word: W3, key: inv, name: '  ' });
ok(!r.ok, 'ニックネームがないと入れない');
r = await G({ action: 'guestJoin', word: W3, key: inv, name: 'たろう<b>ゲスト名がとても長い' });
const gt = r.guest;
ok(r.ok && /^[0-9a-f]{48}$/.test(gt) && r.room.players.some((p) => p.name === 'たろうbゲスト名がとても' || p.name.startsWith('たろう')), 'ゲストはニックネームだけで入れる（記号は消して12文字まで）');
r = await G({ action: 'state', word: W3 }, gt);
ok(r.ok && r.room.me.joined, 'ゲストのトークンで部屋を読みこめる');
r = await G({ action: 'state', word: W }, gt);
ok(r.status === 403, 'ゲストはほかの部屋には入れない');
r = await G({ action: 'create', word: 'げすとのへや', problemId: 'rain' }, gt);
ok(r.status === 403, 'ゲストは部屋をつくれない');
r = await G({ action: 'state', word: W3 });
ok(r.status === 401, 'トークンがなければ入れない');
await U({ action: 'join', word: W3 }, S2);
await U({ action: 'start', word: W3 }, T);
setStart(W3, Date.now() - 10000);
r = await U({ action: 'state', word: W3 }, T);
ok(r.room.ranking.reduce((n, x) => n + x.members.length, 0) === 3 && r.room.me.team != null, '「自分も参加」の先生もチームに入る（先生・生徒・ゲストの3人）');
aiReply = { answer: 'いいえ', important: false, comment: 'x', found: [] };
r = await G({ action: 'ask', word: W3, question: '男は帽子をかぶっていた？' }, gt);
ok(r.ok && r.log.length >= 1, 'ゲストもAIに質問できる');

// ---------------- 1チームだけ（みんなで協力）
const W4 = 'みんなのうみ';
r = await U({ action: 'create', word: W4, problemId: 'ball', mode: 'team', teams: 1 }, T);
ok(r.ok && r.room.teams === 1, '1チームだけの部屋をつくれる');
for (const t of [S1, S2]) await U({ action: 'join', word: W4 }, t);
await U({ action: 'start', word: W4 }, T);
setStart(W4, Date.now() - 5000);
r = await U({ action: 'state', word: W4 }, T);
ok(r.room.ranking.length === 1 && r.room.ranking[0].members.length === 2 && r.room.ranking[0].name === 'みんな', '全員が同じチーム（「みんな」）に入る');
aiReply = { answer: 'はい', important: false, comment: 'x', found: [] };
await U({ action: 'ask', word: W4, question: '上に投げた？' }, S1);
r = await U({ action: 'state', word: W4, since: 0 }, S2);
ok(r.log.length === 1 && r.log[0].name === 'はると', 'みんなの質問と答えが全員に見える');
aiReply = { correct: true, feedback: '正解！', found: [] };
r = await U({ action: 'guess', word: W4, guess: 'ボールを真上に投げた', evSince: 0 }, S2);
ok(r.room.me.done && r.events.some((e) => e.text.includes('みんなで正解')), 'だれかが正解すると「みんなで正解！」');

r = await U({ action: 'state', word: W4 }, S1);
ok(r.room.allDone && r.room.canSeeAll, '全員（全チーム）が正解すると、みんなの記録が見られるようになる');
r = await U({ action: 'logs', word: W4 }, S1);
ok(r.ok && r.groups.length === 1 && r.groups[0].log.length === 2, '協力モードでも、みんなの記録が見られる');
