// おえかきあてっこ（/api/oekaki）のテスト：node --no-warnings tests/oekaki-test.mjs
import { onRequestPost as auth } from '../functions/api/auth.js';
import { onRequestPost as ok_, check, firstHint, points, ans } from '../functions/api/oekaki.js';
import { makeD1 } from './d1-shim.mjs';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const store = new Map();
const USERS = { async get(k) { return store.has(k) ? store.get(k) : null; }, async put(k, v) { store.set(k, v); }, async delete(k) { store.delete(k); }, async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
const MON = makeD1();
const env = { USERS, MON, TEACHER_ID: 'teacher', TEACHER_PASSWORD: 'secret-pass', ANTHROPIC_API_KEY: 'sk-test' };
let aiTopics = [{ word: 'きりん', reading: 'きりん', aliases: ['麒麟'] }, { word: 'しょうぼうしゃ', reading: 'しょうぼうしゃ', aliases: ['消防車'] }, { word: 'へんなおだい', reading: 'Hen', aliases: [] }];
let aiFail = false;
globalThis.fetch = async () => (aiFail ? new Response('{}', { status: 500 }) : new Response(JSON.stringify({ content: [{ type: 'tool_use', name: 'topics', input: { topics: aiTopics } }] }), { status: 200 }));
const post = (fn, path, body, token) => fn({ request: new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) }), env }).then(async (r) => Object.assign(await r.json(), { status: r.status }));
const A = (body, t) => post(auth, '/api/auth', body, t);
const O = (body, t) => post(ok_, '/api/oekaki', body, t);
const W = 'おえかきのもり';
const sql = (q, ...a) => MON._db.prepare(q).run(...a);

// 答え合わせ
const kirin = { word: 'きりん', reading: 'きりん', aliases: ['麒麟', 'ジラフ'] };
ok(check(kirin, 'キリン') === 'correct' && check(kirin, '麒麟') === 'correct' && check(kirin, 'きりんさん') === 'correct' && check(kirin, ' きりん！') === 'correct', 'カタカナ・漢字・別名・「さん」つきでも正解');
ok(check(kirin, 'きりむ') === 'close' && check(kirin, 'きり') === 'close' && check(kirin, 'ぞう') === 'wrong', '1文字ちがいは「おしい」、ちがうものは不正解');
ok(firstHint('きりん', 0.2) === null && firstHint('きりん', 0.6) === 'き', 'ヒントは時間の半分をすぎたら最初の1文字だけ（文字数は出さない）');
ok(points(90000, 90000, 1) === 120 && points(45000, 90000, 1) === 75 && points(44999, 90000, 1) === 74, '1位：30点＋残り1秒ごとに1点（1点単位で差がつく）');
ok(points(60000, 90000, 2) === 80 && points(60000, 90000, 3) === 75 && points(60000, 90000, 4) === 70 && points(60000, 90000, 9) === 65 && points(0, 90000, 7) === 5, '順位ボーナス：2位20・3位15・4位10・5位から5');
ok(ans('ショウボウシャ') === 'しょうぼうしゃ', 'ひらがなにそろえて比べる');

let r = await O({ action: 'state', word: W });
ok(r.status === 401, 'ログインしていないと使えない');
const T = (await A({ action: 'login', id: 'teacher', password: 'secret-pass' })).token;
await A({ action: 'create', students: [1, 2, 3].map((i) => ({ id: 'kid' + i, name: ['はると', 'ゆい', 'そうた'][i - 1], password: 'p' + i })) }, T);
const S = [];
for (let i = 1; i <= 3; i++) S.push((await A({ action: 'login', id: 'kid' + i, password: 'p' + i })).token);

r = await O({ action: 'create', word: W }, S[0]);
ok(r.status === 403, '生徒は部屋をつくれない');
r = await O({ action: 'create', word: W, seconds: 90, laps: 1 }, T);
ok(r.ok && r.room.isHost && r.room.phase === 'waiting' && r.room.seconds === 90, '先生が部屋をつくれる（90秒）');
await O({ action: 'join', word: W }, S[0]);
r = await O({ action: 'start', word: W }, T);
ok(!r.ok && /2人/.test(r.error), '2人そろうまではスタートできない');
await O({ action: 'join', word: 'オエカキノモリ' }, S[1]);
await O({ action: 'join', word: W }, S[2]);
r = await O({ action: 'start', word: W }, S[0]);
ok(r.status === 403, '生徒はスタートできない');
r = await O({ action: 'start', word: W }, T);
ok(r.ok && r.room.phase === 'playing' && r.room.round === 1 && r.room.rounds === 3 && r.room.topic, 'スタートすると、生徒の人数ぶんのラウンドになる（先生にはお題が見える）');
ok(r.ranking.length === 3 && !r.ranking.some((x) => x.name === '先生'), '先生は順位に入らない（見守り）');
const room = MON._db.prepare('SELECT * FROM ok_rooms WHERE key = ?').get(W);
const topics = JSON.parse(room.topics_json);
ok(topics.length === 9 && topics.some((t) => t.word === 'きりん' || t.word === 'しょうぼうしゃ') && !topics.some((t) => t.reading === 'Hen'), 'AIのお題を使い、おかしなお題は使わない（予備のお題とまぜる）');

// お題はばらばらに並ぶので、このテストでは1ラウンド目のお題を「きりん」に決めておく
{
  const kirinT = { word: 'きりん', reading: 'きりん', aliases: ['麒麟', 'ジラフ'] };
  const ts = JSON.parse(MON._db.prepare('SELECT topics_json FROM ok_rooms WHERE key = ?').get(W).topics_json);
  ts[0] = kirinT;
  sql('UPDATE ok_rooms SET topic_json = ?, topics_json = ? WHERE key = ?', JSON.stringify(kirinT), JSON.stringify(ts), W);
}
const order = JSON.parse(room.order_json);
const tok = (uid) => S[Number(uid.slice(3)) - 1];
const drawer = tok(order[0]);
const others = S.filter((t) => t !== drawer);
r = await O({ action: 'state', word: W }, drawer);
const T1 = JSON.parse(MON._db.prepare('SELECT topic_json FROM ok_rooms WHERE key = ?').get(W).topic_json);
ok(r.room.isDrawer && r.room.topic === T1.word, '描く人にはお題が見える');
r = await O({ action: 'state', word: W }, others[0]);
ok(!r.room.topic && r.room.hidden && !('mask' in r.room) && !r.room.reading && !JSON.stringify(r).includes(T1.word), '当てる人にはお題も文字数も見えない');
r = await O({ action: 'guess', word: W, text: 'きりん' }, others[0]);
ok(!r.ok, '準備の3秒は答えられない');
sql('UPDATE ok_rooms SET round_start = ?, round_end = ? WHERE key = ?', Date.now() - 10000, Date.now() + 80000, W);

r = await O({ action: 'draw', word: W, ops: [{ t: 'l', k: 1, c: '#ff0000', w: 8, p: [[10, 10], [20, 30], [5000, -4]] }, { t: 'bad' }] }, others[0]);
ok(!r.ok, '描く人でなければ描けない');
r = await O({ action: 'draw', word: W, ops: [{ t: 'l', k: 1, c: '#ff0000', w: 8, p: [[10, 10], [20, 30], [5000, -4]] }, { t: 'bad' }, { t: 'l', k: 2, c: 'red', w: 3, p: [[1, 1]] }] }, drawer);
ok(r.ok, '描く人は線を送れる');
r = await O({ action: 'state', word: W, opsRound: 1, opsSince: 0 }, others[1]);
ok(r.ops.length === 2 && r.ops[0].op.p[2][0] === 1000 && r.ops[0].op.p[2][1] === 0 && r.ops[1].op.c === '#0d1b2a', 'ほかの人に線が届く（はみ出し・変な色は直す）');
r = await O({ action: 'draw', word: W, ops: [{ t: 'f', k: 3, c: '#E8590C', p: [[500, 9999], [1, 1]] }] }, drawer);
r = await O({ action: 'state', word: W, opsRound: 1, opsSince: 0 }, others[1]);
ok(r.ops.length === 3 && r.ops[2].op.t === 'f' && r.ops[2].op.p.length === 1 && r.ops[2].op.p[0][1] === 700 && r.ops[2].op.c === '#E8590C', '塗りつぶしも、ほかの人に届く（点は1つ・画面の中にそろえる）');
const lastOp = r.ops[2].id;
await O({ action: 'draw', word: W, ops: [{ t: 'undo', k: 2 }] }, drawer);
r = await O({ action: 'state', word: W, opsRound: 1, opsSince: lastOp }, others[1]);
ok(r.ops.length === 1 && r.ops[0].op.t === 'undo', '新しい線だけを受けとれる');

r = await O({ action: 'guess', word: W, text: 'きりむ' }, others[0]);
ok(r.ok && r.result === 'close', 'おしい答え');
r = await O({ action: 'guess', word: W, text: 'ぞう' }, others[0]);
ok(r.result === 'wrong' && r.chat.some((c) => c.kind === 'guess' && c.text === 'ぞう') && r.chat.some((c) => c.kind === 'close' && c.text === ''), 'まちがいはみんなに見える。「おしい」は中身を出さない');
r = await O({ action: 'guess', word: W, text: 'キリン' }, drawer);
ok(!r.ok, '描く人は答えられない');
r = await O({ action: 'guess', word: W, text: 'キリン' }, T);
ok(!r.ok, '先生は答えられない');
r = await O({ action: 'guess', word: W, text: 'キリン' }, others[0]);
const p1 = r.room.myCorrect;
ok(r.result === 'correct' && p1 >= 80 && r.room.topic === 'きりん' && r.chat.some((c) => c.kind === 'correct' && c.text === ''), '正解すると点が入り、お題が見えるようになる（チャットに答えは出ない）');
const keepR = r;
r = await O({ action: 'state', word: W, chatSince: 0 }, others[1]);
ok(!r.answers && !JSON.stringify(r.chat).includes('キリン') && !JSON.stringify(r.chat).includes('きりむ'), 'まだ当てていない人には、正解・おしいの答えは見えない');
r = await O({ action: 'gallery', word: W }, others[1]);
ok(r.status === 403, 'ゲーム中は、全ラウンドのふり返りは見られない');
r = keepR;
ok(r.ranking.find((x) => x.me).score === p1 && r.ranking.find((x) => x.drawer).score === 30, '描いた人にも点が入る');
r = await O({ action: 'guess', word: W, text: 'きりん' }, others[0]);
ok(!r.ok, '2回は正解できない');
r = await O({ action: 'state', word: W }, others[1]);
ok(!r.room.topic && r.room.state === 'drawing', 'まだ当てていない人には見えない');
r = await O({ action: 'guess', word: W, text: '麒麟' }, others[1]);
ok(r.room.state === 'reveal' && r.room.topic === 'きりん', '全員正解で、すぐ答え発表になる');
ok(r.answers && r.answers.length === 2 && r.answers.some((x) => x.guesses.some((g) => g.kind === 'correct' && g.text === '麒麟')) && r.answers.some((x) => x.guesses.some((g) => g.kind === 'close' && g.text === 'きりむ')), '答え発表のときは、みんなの回答（正解・おしいの中身も）が見られる');
ok(r.ranking.find((x) => x.drawer).score === 60, '描いた人は、当ててもらえた人数ぶん点が入る');
ok(r.ranking.find((x) => x.me).score <= p1 - 10 && r.ranking.find((x) => x.me).score % 1 === 0, '2番目に当てた人は、1位より順位ボーナスの差（10点）以上低い');
sql('UPDATE ok_rooms SET reveal_until = ? WHERE key = ?', Date.now() - 1, W);
r = await O({ action: 'state', word: W, opsRound: 1, opsSince: 999 }, others[1]);
ok(r.room.round === 2 && r.room.state === 'drawing' && r.ops.length === 0 && r.room.drawer !== '', '答え発表のあと、次の人の番になる（線はまっさら）');

// 時間切れ
sql('UPDATE ok_rooms SET round_start = ?, round_end = ? WHERE key = ?', Date.now() - 100000, Date.now() - 1, W);
r = await O({ action: 'state', word: W }, others[0]);
ok(r.room.state === 'reveal' && r.chat.some((c) => c.kind === 'sys' && c.text.includes('答えは')), '時間切れで答え発表');
// 先生のスキップ
sql('UPDATE ok_rooms SET reveal_until = ? WHERE key = ?', Date.now() - 1, W);
await O({ action: 'state', word: W }, T);
r = await O({ action: 'skip', word: W }, S[0]);
ok(r.status === 403, '生徒はスキップできない');
r = await O({ action: 'skip', word: W }, T);
ok(r.room.state === 'reveal' && r.room.round === 3, '先生はラウンドをとばせる');
sql('UPDATE ok_rooms SET reveal_until = ? WHERE key = ?', Date.now() - 1, W);
r = await O({ action: 'state', word: W }, T);
ok(r.room.phase === 'ended' && r.ranking[0].rank === 1 && r.ranking.every((x) => x.drawn), '全員が描いたら終わり（結果発表）');
r = await O({ action: 'gallery', word: W }, S[0]);
ok(r.ok && r.rounds.length === 3 && r.rounds[0].topic === 'きりん' && r.rounds[0].ops.length >= 2 && r.rounds[0].answers.length === 2 && r.rounds[0].drawer, '終わったあとは、全ラウンドの絵（線）・お題・みんなの回答が見られる');
r = await O({ action: 'again', word: W }, T);
ok(r.ok && r.room.phase === 'waiting' && r.ranking.every((x) => x.score === 0) && r.room.players.length === 4, 'もう一度：同じメンバーで点数をリセット');

// AIが使えないとき
aiFail = true;
await O({ action: 'start', word: W }, T);
const t2 = JSON.parse(MON._db.prepare('SELECT topics_json FROM ok_rooms WHERE key = ?').get(W).topics_json);
ok(t2.length === 9 && t2.every((t) => t.reading), 'AIが使えなくても、予備のお題で遊べる');
// とちゅう参加
await A({ action: 'create', students: [{ id: 'kid4', name: 'めい', password: 'p4' }] }, T);
const S4 = (await A({ action: 'login', id: 'kid4', password: 'p4' })).token;
r = await O({ action: 'join', word: W }, S4);
ok(r.room.rounds === 4, 'とちゅうから入った人も、描く順番の最後に入る');

// ---------------- 招待リンク（ログインなしのゲスト）＋先生も参加
const G = (body, guest) => ok_({ request: new Request('https://x.pages.dev/api/oekaki', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, guest ? { 'x-guest': guest } : {}), body: JSON.stringify(body) }), env }).then(async (x) => Object.assign(await x.json(), { status: x.status }));
aiFail = false;
const W3 = 'しょうたいのもり';
r = await O({ action: 'create', word: W3, hostPlays: true, laps: 1 }, T);
const inv = r.room.invite;
ok(r.ok && /^[0-9a-f]{10}$/.test(inv) && !r.room.observer, '招待キーができる。「自分も参加」なら先生も遊べる');
r = await G({ action: 'guestJoin', word: W3, key: 'nope', name: 'じろう' });
ok(r.status === 404, 'まちがった招待キーでは入れない');
r = await G({ action: 'guestJoin', word: W3, key: inv, name: 'じろう' });
const gt = r.guest;
ok(r.ok && gt && r.room.players.some((p) => p.name === 'じろう'), 'ゲストはニックネームで入れる');
r = await G({ action: 'start', word: W3 }, gt);
ok(r.status === 403, 'ゲストはスタートできない');
r = await O({ action: 'start', word: W3 }, T);
ok(r.ok && r.room.rounds === 2 && r.ranking.some((x) => x.name === '先生') && !r.room.topic === !r.room.isDrawer, '先生も描く順番と得点に入る（描く番でなければお題は見えない）');
sql('UPDATE ok_rooms SET round_start = ?, round_end = ? WHERE key = ?', Date.now() - 1000, Date.now() + 80000, W3);
const gState = await G({ action: 'state', word: W3 }, gt);
const guesser = gState.room.isDrawer ? null : gt;
if (guesser) {
  const topic = JSON.parse(MON._db.prepare('SELECT topic_json FROM ok_rooms WHERE key = ?').get(W3).topic_json);
  r = await G({ action: 'guess', word: W3, text: topic.reading }, gt);
  ok(r.result === 'correct', 'ゲストも答えて点がもらえる');
} else {
  r = await O({ action: 'guess', word: W3, text: 'てすと' }, T);
  ok(r.ok, '先生も答えられる（ゲストが描く番）');
}

// ---------------- 1人が描く回数（周回）
import { makeOrder } from '../functions/api/oekaki.js';
const ord = makeOrder(['a', 'b', 'c'], 3);
ok(ord.length === 9 && ['a', 'b', 'c'].every((u) => ord.filter((x) => x === u).length === 3) && ord.every((u, i) => i === 0 || ord[i - 1] !== u), '3回ずつなら9ラウンド。同じ人が2回続けて描かない');
const W5 = 'にしゅうのもり';
r = await O({ action: 'create', word: W5, laps: 2 }, T);
await O({ action: 'join', word: W5 }, S[0]);
await O({ action: 'join', word: W5 }, S[1]);
r = await O({ action: 'start', word: W5 }, T);
ok(r.ok && r.room.laps === 2 && r.room.rounds === 4, '2人で2回ずつなら4ラウンド');

// ---------------- 同じお題がくり返し出ない
aiFail = false;
const W6 = 'くりかえしのもり';
await O({ action: 'create', word: W6, laps: 1 }, T);
await O({ action: 'join', word: W6 }, S[0]);
await O({ action: 'join', word: W6 }, S[1]);
const seenAll = [];
for (let g = 0; g < 4; g++) {
  await O({ action: 'start', word: W6 }, T);
  const row = MON._db.prepare('SELECT topics_json, order_json FROM ok_rooms WHERE key = ?').get(W6);
  const n = JSON.parse(row.order_json).length;
  seenAll.push(...JSON.parse(row.topics_json).slice(0, n).map((t) => t.reading));
  await O({ action: 'end', word: W6 }, T);
  await O({ action: 'again', word: W6 }, T);
}
ok(seenAll.length === 8 && new Set(seenAll).size === 8, '「もう一度」を4回しても、同じお題は出ない（AIが毎回同じお題を返しても）');
