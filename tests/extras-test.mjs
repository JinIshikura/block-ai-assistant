// 名簿・自己ベスト・クラスの記録・称号・名場面えらび（/api/extras）のテスト：node --no-warnings tests/extras-test.mjs
import { ok, ai, poster, logins, patchState, row, sql, MON, env } from './party-helpers.mjs';
import { onRequestPost as authPost } from '../functions/api/auth.js';
import { onRequestPost as extras } from '../functions/api/extras.js';
import { onRequestPost as umigame } from '../functions/api/umigame.js';
import { onRequestPost as oekaki } from '../functions/api/oekaki.js';
import { onRequestPost as hint } from '../functions/api/hint.js';
import { onRequestPost as wolf } from '../functions/api/wolf.js';
import { TITLES, RECORDS, BESTS } from '../lib/records.js';

const X = poster(extras, 'extras');
const U = poster(umigame, 'umigame');
const O = poster(oekaki, 'oekaki');
const H = poster(hint, 'hint');
const F = poster(wolf, 'wolf');
const rows = (q, ...a) => MON._db.prepare(q).all(...a);
const stat = (uid, k) => (row('SELECT v FROM ac_stat WHERE uid = ? AND k = ?', uid, k) || {}).v;
const { T, S } = await logins(4);
ai.handler = () => null;

// ---------------------------------------------------------------- 名簿
let r = await X({ action: 'ping', page: 'portal' }, S[0]);
ok(r.ok, '生徒の「いまいるよ」を受けとる');
await X({ action: 'ping', page: 'scratch' }, S[1]);
await X({ action: 'ping', page: 'umigame' }, S[2]);
ok((await X({ action: 'ping' }, T)).skipped && !row("SELECT uid FROM ac_here WHERE uid = 'teacher'"), '先生は名簿に入れない');
ok((await X({ action: 'ping' })).status === 401, 'ログインしていないと受けつけない');
const W = 'ひみつのもり';
r = await U({ action: 'create', word: W, problemId: 'rain', mode: 'solo' }, T);
ok(r.ok, 'ウミガメの部屋をつくる');
await U({ action: 'join', word: W }, S[2]);
r = await X({ action: 'roster', game: 'umigame', word: W }, T);
ok(r.ok && r.joined.map((p) => p.name).join() === 'そうた' && r.joined[0].here, '入った生徒');
ok(r.waiting.map((p) => p.name + ':' + p.page).sort().join() === 'はると:ポータル,ゆい:Scratch', 'オンラインだけど、まだ入っていない生徒と、いまいる場所');
ok(r.offline.join() === 'めい,りく,あおい', 'オフラインの生徒');
ok(!JSON.stringify(r).includes('kid'), '名簿に生徒のIDは入れない');
ok((await X({ action: 'roster', game: 'umigame', word: W }, S[2])).status === 403, '生徒は名簿を見られない');
await X({ action: 'ping', page: 'portal', hidden: true }, S[1]);
r = await X({ action: 'roster', game: 'umigame', word: W }, T);
ok(r.waiting.find((p) => p.name === 'ゆい').page === 'Scratch', 'うしろのページの合図では、いまいる場所を変えない');
sql('UPDATE ac_here SET at = ? WHERE uid = ?', Date.now() - 4 * 60 * 1000, 'kid3');
r = await X({ action: 'roster', game: 'umigame', word: W }, T);
ok(r.joined[0].here === false, '入ったあと合図がなくなったら「はなれている」');
sql('UPDATE ac_here SET at = ? WHERE uid = ?', Date.now() - 11 * 60 * 1000, 'kid3');
await X({ action: 'ping', page: 'portal' }, S[0]);
ok(!row("SELECT uid FROM ac_here WHERE uid = 'kid3'"), '合図は10分で消える');
ok(rows('SELECT * FROM ac_here').length === 2, '1人につき1行だけ（履歴は残さない）');
await X({ action: 'ping', bye: true }, S[0]);
ok(!row("SELECT uid FROM ac_here WHERE uid = 'kid1'"), 'ログアウトするとオフラインになる');

// ---------------------------------------------------------------- ウミガメ：自己ベスト・記録・称号
for (const i of [0, 1]) await U({ action: 'join', word: W }, S[i]);
await U({ action: 'start', word: W }, T);
const rid = row('SELECT rid FROM ug_rooms WHERE key = ?', W).rid;
sql('UPDATE ug_rooms SET start_at = ? WHERE rid = ?', Date.now() - 200000, rid);
const q = (uid, name, text, imp, kind) => sql("INSERT INTO ug_log (rid, scope, uid, name, at, kind, text, answer, important) VALUES (?, ?, ?, ?, 1000, ?, ?, 'はい', ?)", rid, 'u:' + uid, uid, name, kind || 'q', text, imp);
q('kid1', 'はると', '男は船に乗っていましたか？', 1);
q('kid1', 'はると', '男はむかし事故にあいましたか？', 1);
q('kid2', 'ゆい', 'スープは本物でしたか？', 0);
r = await X({ action: 'after', game: 'umigame', word: W }, S[0]);
ok(r.ok && !r.ready, '終わる前は、名場面えらびは出ない');
sql('UPDATE ug_players SET done_time = 150000 WHERE rid = ? AND uid = ?', rid, 'kid1');
sql('UPDATE ug_players SET done_time = 190000 WHERE rid = ? AND uid = ?', rid, 'kid2');
r = await U({ action: 'end', word: W }, T);
ok(r.ok && r.room.phase === 'ended', '先生が終わりにする');
ok(stat('kid1', 'ug_solve') === 1 && stat('kid1', 'ug_fast') === 150000 && stat('kid1', 'ug_imp') === 2 && stat('kid1', 'play') === 1, '正解・時間・重要な質問・参加の回数が残る');
ok(stat('kid3', 'play') === undefined, '質問も解答もしていない生徒は、参加に数えない');
r = await X({ action: 'after', game: 'umigame', word: W }, S[0]);
ok(r.ready && r.news.some((n) => n.t === 'title' && n.name === '見習い探偵') && r.news.some((n) => n.t === 'record') && r.news.some((n) => n.t === 'title' && n.name === 'ひらめきの達人'), '本人に「新しい称号・新記録」のお知らせ');
r = await X({ action: 'after', game: 'umigame', word: W }, S[1]);
ok(!r.news.some((n) => n.name === 'ひらめきの達人'), '3分をこえた生徒には「ひらめきの達人」は出ない');
await U({ action: 'state', word: W }, S[0]);
await X({ action: 'after', game: 'umigame', word: W }, T);
ok(stat('kid1', 'play') === 1, '何回見ても、数えるのは1回だけ');
r = await X({ action: 'board' }, S[2]);
let rec = r.board.records.find((x) => x.k === 'ug_fast');
ok(rec.v === 150000 && rec.who.join() === 'はると' && rec.note.length > 2, 'クラスの記録は名前つき（問題の名前も）');
ok(!JSON.stringify(r).includes('kid'), 'クラスの記録に生徒のIDは入れない');

// ---------------------------------------------------------------- 名場面えらび
r = await X({ action: 'after', game: 'umigame', word: W }, S[1]);
const M = r.moment;
ok(M.count === 3 && M.cards.length === 3 && !M.opened && M.canVote, '質問がカードになる');
ok(!JSON.stringify(M).includes('はると') && !JSON.stringify(M).includes('kid'), '発表まで、だれのものかは送らない');
const mine = M.cards.find((c) => c.own);
const hers = M.cards.find((c) => c.text.includes('事故'));
ok(mine.text.includes('本物'), '自分のものには印がつく');
r = await X({ action: 'vote', game: 'umigame', word: W, id: mine.id }, S[1]);
ok(!r.ok && r.error.includes('自分'), '自分のものには投票できない');
r = await X({ action: 'vote', game: 'umigame', word: W, id: hers.id, have: M.rid }, S[1]);
ok(r.ok && r.moment.pick === hers.id && r.moment.voted === 1 && !r.moment.cards, '投票できる（カードは2回送らない）');
r = await X({ action: 'vote', game: 'umigame', word: W, id: hers.id }, T);
ok(!r.ok, '見守りの先生は投票ではなく「先生の賞」');
ok((await X({ action: 'reveal', game: 'umigame', word: W }, S[1])).status === 403, '生徒は発表できない');
r = await X({ action: 'open', game: 'umigame', word: W }, T);
ok(r.moment.opened, '先生が「みんなの画面にひらく」');
r = await X({ action: 'award', game: 'umigame', word: W, id: mine.id }, T);
ok(r.moment.award === mine.id, '先生の賞をえらべる');
r = await X({ action: 'after', game: 'umigame', word: W }, S[0]);
ok(r.moment.award === null && !r.moment.result, '先生の賞も票も、発表までは生徒に送らない');
r = await X({ action: 'reveal', game: 'umigame', word: W }, T);
ok(r.moment.revealed && r.moment.result.find((x) => x.id === hers.id).win && r.moment.result.find((x) => x.id === hers.id).name === 'はると', '発表：いちばん票が多いものと、だれのものか');
ok(r.moment.result.filter((x) => !x.win).every((x) => x.votes === null), '票の数は、えらばれたカードだけ');
ok(stat('kid1', 'moment') === 1 && stat('kid2', 'moment') === 1 && stat('kid2', 'award') === 1 && !stat('kid1', 'award'), 'えらばれた生徒の記録に残る');
await X({ action: 'reveal', game: 'umigame', word: W }, T);
ok(stat('kid1', 'moment') === 1, 'もう一度発表しても、2回は数えない');
r = await X({ action: 'after', game: 'umigame', word: W }, S[1]);
ok(r.news.some((n) => n.name === '先生賞') && r.news.some((n) => n.name === '名場面メーカー'), '「先生賞」「名場面メーカー」の称号がもらえる');
ok(!(await X({ action: 'vote', game: 'umigame', word: W, id: hers.id }, S[1])).ok, '発表のあとは投票できない');

// 同じ問題をもう一度：速さの記録には入れない
await U({ action: 'next', word: W, problemId: 'rain' }, T);
await U({ action: 'start', word: W }, T);
const rid2 = row('SELECT rid FROM ug_rooms WHERE key = ?', W).rid;
ok(rid2 !== rid, '次の問題へ');
sql("INSERT INTO ug_log (rid, scope, uid, name, at, kind, text, answer, important) VALUES (?, 'u:kid1', 'kid1', 'はると', 1000, 'g', '答え', '', 0)", rid2);
sql('UPDATE ug_players SET done_time = 5000 WHERE rid = ? AND uid = ?', rid2, 'kid1');
await U({ action: 'end', word: W }, T);
ok(stat('kid1', 'ug_solve') === 2 && stat('kid1', 'ug_fast') === 150000, '前にやった問題は、正解の数には入るが速さの記録には入れない');

// ---------------------------------------------------------------- おえかき
const W2 = 'あかいふうせん';
await O({ action: 'create', word: W2, seconds: 60, laps: 1 }, T);
for (const s of S.slice(0, 3)) await O({ action: 'join', word: W2 }, s);
r = await O({ action: 'start', word: W2 }, T);
ok(r.ok, 'おえかきをはじめる');
let ok1 = row('SELECT * FROM ok_rooms WHERE key = ?', W2);
const order = JSON.parse(ok1.order_json);
order.forEach((d, i) => {
  const g = order.filter((x) => x !== d);
  sql('INSERT INTO ok_correct (rid, round, uid, at, points) VALUES (?, ?, ?, 1, ?)', ok1.rid, i + 1, g[0], 30 + 52); // 8秒
  sql('INSERT INTO ok_correct (rid, round, uid, at, points) VALUES (?, ?, ?, 2, ?)', ok1.rid, i + 1, g[1], 20 + 40); // 20秒
  sql('INSERT INTO ok_ops (rid, round, op) VALUES (?, ?, ?)', ok1.rid, i + 1, JSON.stringify({ t: 'l', k: 1, c: '#111111', w: 6, p: [[10, 10], [200, 200], [201, 201], [400, 100]] }));
  sql('INSERT INTO ok_ops (rid, round, op) VALUES (?, ?, ?)', ok1.rid, i + 1, JSON.stringify({ t: 'l', k: 2, c: '#111111', w: 6, p: [[50, 50], [60, 90]] }));
  sql('INSERT INTO ok_ops (rid, round, op) VALUES (?, ?, ?)', ok1.rid, i + 1, JSON.stringify({ t: 'undo', k: 2 }));
});
sql('UPDATE ok_rooms SET round = 3 WHERE rid = ?', ok1.rid);
r = await O({ action: 'end', word: W2 }, T);
ok(r.room.phase === 'ended', 'おえかきが終わる');
ok(order.every((u) => stat(u, 'ok_hit') === 2 && stat(u, 'ok_all') === 1 && stat(u, 'ok_fast') >= 8), '当てた数・全員に当ててもらった数・いちばん速い正解');
ok(row("SELECT v FROM ac_record WHERE k = 'ok_fast'").v === 8, 'クラスの記録「いちばん速く当てた」は8秒');
r = await X({ action: 'after', game: 'oekaki', word: W2 }, S[0]);
ok(r.moment.count === 3 && r.moment.cards.every((c) => c.kind === 'draw' && c.strokes.length === 1 && c.strokes[0].p.length === 3), '絵のカード（もどした線は入れない・点をへらす）');

// ---------------------------------------------------------------- 協力ヒント
const W3 = 'みどりのかめ';
await H({ action: 'create', word: W3 }, T);
for (const s of S.slice(0, 3)) await H({ action: 'join', word: W3 }, s);
const hr = row("SELECT rid FROM pt_rooms WHERE game = 'hint' AND key = ?", W3);
const hist = Array.from({ length: 10 }, (_, i) => ({ word: 'りんご' + i, guesser: 'kid' + ((i % 3) + 1), guess: 'x', result: i < 9 ? 'correct' : 'wrong', clues: ['kid1', 'kid2', 'kid3'].filter((u) => u !== 'kid' + ((i % 3) + 1)).map((uid) => ({ uid, text: uid + 'のヒント' + i, ok: true })) }));
await H({ action: 'start', word: W3 }, T);
patchState('hint', W3, (st) => { st.hist = hist; });
r = await H({ action: 'end', word: W3 }, T);
ok(r.ok && r.room.phase === 'ended', '協力ヒントが終わる');
ok(stat('kid1', 'ht_team') === 90 && stat('kid1', 'ht_keep') === 6, 'チームの正解率90%と、残ったヒントの数');
rec = (await X({ action: 'board' }, S[0])).board.records.find((x) => x.k === 'ht_team');
ok(rec.v === 90 && rec.who.length === 3, 'チームの記録は全員の名前');
r = await X({ action: 'after', game: 'hint', word: W3 }, S[0]);
ok(r.moment.count === 12, 'カードは12枚まで');

// ---------------------------------------------------------------- ワードウルフ：1ゲームごと
const W4 = 'よるのうるふ';
await F({ action: 'create', word: W4, wolves: 1 }, T);
for (const s of S) await F({ action: 'join', word: W4 }, s);
await F({ action: 'start', word: W4 }, T);
let st = patchState('wolf', W4, () => {});
const wolfUid = st.wolves[0];
const before = { play: stat('kid4', 'play') || 0 };
await F({ action: 'next', word: W4 }, T);
for (let i = 0; i < 4; i++) {
  const me = 'kid' + (i + 1);
  const target = me === wolfUid ? st.order.find((u) => u !== wolfUid) : wolfUid;
  await F({ action: 'vote', word: W4, pid: row('SELECT pid FROM pt_players WHERE uid = ? AND rid = (SELECT rid FROM pt_rooms WHERE game = ? AND key = ?)', target, 'wolf', W4).pid }, S[i]);
}
st = patchState('wolf', W4, () => {});
if (st.stage === 'vote') { await F({ action: 'next', word: W4 }, T); st = patchState('wolf', W4, () => {}); }
if (st.stage === 'chance') { await F({ action: 'guess', word: W4, text: 'ぜんぜんちがう' }, S[Number(wolfUid.slice(3)) - 1]); st = patchState('wolf', W4, () => {}); }
if (st.stage === 'chance') { await F({ action: 'next', word: W4 }, T); st = patchState('wolf', W4, () => {}); }
ok(st.winner === 'village', '多数派の勝ち');
ok(st.order.filter((u) => u !== wolfUid).every((u) => stat(u, 'wf_village') === 1) && !stat(wolfUid, 'wf_wolf') && stat('kid4', 'play') === before.play + 1, '勝った側の記録がつく（1ゲームごと）');

// ---------------------------------------------------------------- 称号をつける・贈る
r = await X({ action: 'mine' }, S[0]);
ok(r.ok && r.me.title === 'first' && r.me.titles.find((t) => t.id === 'first').on, 'はじめての称号は自動でつく');
ok(r.me.titles.length === TITLES.length && r.me.bests.length === Object.keys(BESTS).length, '全部の称号と進みぐあいが見られる');
ok(!(await X({ action: 'equip', t: 'ug5' }, S[0])).ok, 'まだもらっていない称号はつけられない');
r = await X({ action: 'equip', t: 'ug1' }, S[0]);
ok(r.me.title === 'ug1', '称号をつけかえる');
r = await U({ action: 'state', word: W }, S[1]);
ok(r.room.players.find((p) => p.name === 'はると').title === '見習い探偵' && r.room.ranking.find((p) => p.name === 'はると').title === '見習い探偵', 'ゲームの名前の横に称号が出る');
r = await X({ action: 'students' }, T);
ok(r.students.length === 6 && r.students.find((u) => u.name === 'はると').title === '見習い探偵', '先生は生徒の一覧を見られる');
ok((await X({ action: 'students' }, S[0])).status === 403 && (await X({ action: 'gift', id: 'kid1', name: 'x' }, S[0])).status === 403, '生徒は一覧も贈ることもできない');
r = await X({ action: 'gift', id: 'kid5', name: ' デバッグの<達人> ' }, T);
ok(r.ok && r.me.gifts[0].name === 'デバッグの達人' && r.me.gifts[0].on, '先生が称号を贈る（まだ何もつけていない生徒にはそのままつく）');
ok(!(await X({ action: 'gift', id: 'kid5', name: 'デバッグの達人' }, T)).ok, '同じ称号は2つ贈れない');
r = await X({ action: 'ungift', id: 'kid5', t: r.me.gifts[0].id }, T);
ok(r.ok && !r.me.gifts.length && r.me.title === '', '贈った称号を取り消せる');
await X({ action: 'equip', t: 'holder' }, S[0]);
ok((await X({ action: 'mine' }, S[0])).me.title === 'holder', '記録を持っている間は「クラス記録保持者」をつけられる');
for (const k of Object.keys(RECORDS)) await X({ action: 'delRecord', k }, T);
r = await X({ action: 'mine' }, S[0]);
ok(r.me.title === '' && !r.me.titles.find((t) => t.id === 'holder').got, '記録がなくなると自動で外れる');
ok((await X({ action: 'delRecord', k: 'ug_fast' }, S[0])).status === 403, '生徒は記録を消せない');

// ---------------------------------------------------------------- ゲスト
r = await U({ action: 'create', word: 'げすとのへや', problemId: 'rain', mode: 'solo' }, T);
const g = await U({ action: 'guestJoin', word: 'げすとのへや', key: r.room.invite, name: 'ともだち' });
ok(g.ok, 'ゲストが参加');
r = await X({ action: 'roster', game: 'umigame', word: 'げすとのへや' }, T);
ok(r.guests === 1 && r.joined.length === 0, '名簿ではゲストは人数だけ');
ok((await X({ action: 'mine', game: 'umigame' }, g.guest)).status === 403 && (await X({ action: 'after', game: 'umigame', word: W }, g.guest)).status === 403, 'ゲストは称号・ほかの部屋を見られない');
ok(!rows("SELECT * FROM ac_stat WHERE uid LIKE 'g%' OR uid = 'teacher'").length, 'ゲストと先生の記録は残さない');

// ---------------------------------------------------------------- 生徒を消したとき
r = await poster(authPost, 'auth')({ action: 'delete', id: 'kid3' }, T);
ok(r.ok && !rows("SELECT * FROM ac_stat WHERE uid = 'kid3'").length && !rows("SELECT * FROM ac_title WHERE uid = 'kid3'").length, '生徒を消すと、記録と称号も消える');
