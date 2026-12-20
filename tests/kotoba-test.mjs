// ことばでおえかき（/api/kotoba）のテスト：node --no-warnings tests/kotoba-test.mjs
import { ok, ai, poster, logins, patchState, stateOf, row, sql } from './party-helpers.mjs';
import { onRequestPost } from '../functions/api/kotoba.js';
import { makeTarget, similarity, cleanStrokes } from '../lib/sketch.js';

const K = poster(onRequestPost, 'kotoba');
const W = 'ことばのもり';
const key = W;

// にている度
{
  const t = makeTarget(2);
  const strokes = t.map((s) => s.t === 'circle'
    ? { c: s.c, w: 10, p: Array.from({ length: 41 }, (_, i) => [s.x + s.r * Math.cos(i / 40 * 6.283), s.y + s.r * Math.sin(i / 40 * 6.283)]) }
    : s.t === 'rect' ? { c: s.c, w: 10, p: [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h], [s.x, s.y]] }
      : { c: s.c, w: 10, p: s.t === 'tri' ? [...s.p, s.p[0]] : s.p });
  ok(similarity(t, cleanStrokes(strokes)) >= 95 && similarity(t, []) === 0, '見本どおりに描くと高得点、なにも描かないと0点');
  ok(cleanStrokes([{ c: 'red', w: 999, p: [[-5, 9999], [3, 4]] }, { bad: 1 }])[0].p[0][1] === 700, '線は画面の中にそろえ、変なデータはすてる');
{
  const f = cleanStrokes([{ c: '#1D4ED8', w: 30, f: 1, p: [[100, 100], [200, 200]] }]);
  ok(f.length === 1 && f[0].f === 1 && f[0].p.length === 1, '塗りつぶしは1点だけの「線」として残す');
  const t = makeTarget(2);
  ok(similarity(t, f) === 0, '塗りつぶしは、にている度に入れない');
}
}

let r = await K({ action: 'state', word: W });
ok(r.status === 401, 'ログインしていないと使えない');
const { T, S } = await logins(3);
r = await K({ action: 'create', word: W, seconds: 90 }, S[0]);
ok(r.status === 403, '生徒は部屋をつくれない');
r = await K({ action: 'create', word: W, seconds: 90 }, T);
ok(r.ok && r.room.isHost && r.room.observer && r.room.settings.seconds === 90 && r.room.invite, '先生が部屋をつくれる（見守り・招待リンクつき）');
for (const s of S) await K({ action: 'join', word: W }, s);
r = await K({ action: 'start', word: W }, T);
ok(r.ok && r.room.phase === 'playing' && r.room.g.rounds === 3 && r.room.g.round === 1, 'スタートすると人数ぶんのラウンド');
ok(!JSON.stringify(r).includes('kid1') && r.room.players.every((p) => /^[0-9a-f]{8}$/.test(p.pid)), 'ログインIDは画面に送らない');
ok(r.room.g.target && r.room.g.target.length === 2, '先生（見守り）には見本が見える');

const st = stateOf('kotoba', key);
const tok = (uid) => S[Number(uid.slice(3)) - 1];
const ex = tok(st.explainer);
const ds = S.filter((t) => t !== ex);
r = await K({ action: 'state', word: W }, ex);
ok(r.room.g.isExplainer && r.room.g.target, '説明する人には見本が見える');
r = await K({ action: 'state', word: W }, ds[0]);
ok(r.room.g.isDrawer && !r.room.g.target && !JSON.stringify(r).includes('"circle"') && !JSON.stringify(r).includes('"rect"'), '描く人には見本が見えない');
r = await K({ action: 'line', word: W, text: 'まん中に丸' }, ds[0]);
ok(!r.ok, '描く人は説明を送れない');
patchState('kotoba', key, (s) => { s.startAt = Date.now() - 1000; s.endAt = Date.now() + 60000; });
r = await K({ action: 'line', word: W, text: '  左上に   小さな赤い丸  ' }, ex);
ok(r.ok && r.room.g.lines.length === 1 && r.room.g.lines[0].text === '左上に 小さな赤い丸', '説明する人は説明を送れる（空白はつめる）');
r = await K({ action: 'state', word: W }, ds[1]);
ok(r.room.g.lines.length === 1, '説明はみんなに届く');
r = await K({ action: 'draw', word: W, strokes: [{ c: '#0D1B2A', w: 10, p: [[1, 1], [2, 2]] }] }, ex);
ok(!r.ok, '説明する人は描けない');

// 1人目は見本どおり、2人目はなにも描かない
const tgt = st.target;
const good = tgt.map((s) => s.t === 'circle'
  ? { c: s.c, w: 10, p: Array.from({ length: 41 }, (_, i) => [s.x + s.r * Math.cos(i / 40 * 6.283), s.y + s.r * Math.sin(i / 40 * 6.283)]) }
  : s.t === 'rect' ? { c: s.c, w: 10, p: [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h], [s.x, s.y]] }
    : { c: s.c, w: 10, p: s.t === 'tri' ? [...s.p, s.p[0]] : s.p });
r = await K({ action: 'draw', word: W, strokes: good, done: false }, ds[0]);
ok(r.ok && r.saved, 'とちゅうの絵を保存できる');
r = await K({ action: 'state', word: W }, ds[0]);
ok(r.room.g.mine && r.room.g.mine.strokes.length === good.length && !r.room.g.mine.done, '読みこみなおしても自分の絵がもどる');
r = await K({ action: 'draw', word: W, strokes: good, done: true }, ds[0]);
ok(r.room.g.stage === 'play' && r.room.g.drawers.filter((d) => d.done).length === 1, '1人が「できた」でも、ほかの人を待つ');
ai.handler = (b) => (b.tools && b.tools[0].name === 'advice' ? { good: '「左上」と場所から言えていたね', tip: '大きさを数字で言おう' } : null);
r = await K({ action: 'draw', word: W, strokes: [], done: true }, ds[1]);
ok(r.room.g.stage === 'result', '全員が「できた」で結果発表');
const res = r.room.g.results;
ok(res.length === 2 && res[0].score >= 90 && res[1].score === 0 && res[0].strokes.length, '見本どおりの人は高得点、描かない人は0点（絵も見られる）');
ok(r.room.g.target && r.room.g.explainerPts === Math.round((res[0].score + res[1].score) / 2), '結果では見本が見え、説明した人は平均点');
const scores = Object.fromEntries(r.room.players.map((p) => [p.name, p.score]));
ok(Object.values(scores).filter((x) => x > 0).length === 2, '描いた人と説明した人に点が入る');
r = await K({ action: 'feedback', word: W }, ds[1]);
ok(r.room.g.feedback && /左上/.test(r.room.g.feedback.good), 'AIが説明のよかったところとコツを返す');
const calls = ai.calls.length;
await K({ action: 'feedback', word: W }, ex);
ok(ai.calls.length === calls, 'AIのふり返りは1回だけ作る');

// 先生が次へ
r = await K({ action: 'next', word: W }, S[0]);
ok(r.status === 403, '生徒は「次へ」を押せない');
r = await K({ action: 'next', word: W }, T);
ok(r.room.g.round === 2 && r.room.g.stage === 'play' && r.room.g.explainer !== res[0].name || r.room.g.round === 2, '先生の「次へ」で次のラウンド');
// 時間切れ
patchState('kotoba', key, (s) => { s.startAt = Date.now() - 100000; s.endAt = Date.now() - 5000; });
ai.handler = null;
r = await K({ action: 'state', word: W }, S[0]);
ok(r.room.g.stage === 'result' && r.room.g.results.every((x) => x.score === 0), '時間切れでも結果発表になる（描いていない人は0点）');
r = await K({ action: 'feedback', word: W }, S[0]);
ok(r.room.g.feedback && r.room.g.feedback.tip, 'AIが使えなくても、ふり返りの文が出る');
patchState('kotoba', key, (s) => { s.nextAt = Date.now() - 1; });
r = await K({ action: 'state', word: W }, S[0]);
ok(r.room.g.round === 3, '結果発表の時間がすぎると次のラウンド');

// 途中参加の生徒（S4）は最後に説明する
const more = await logins(4);
r = await K({ action: 'join', word: W }, more.S[3]);
ok(r.ok && r.room.g.rounds === 4, 'とちゅうから入った人も説明の順番に入る');

// 終わり → ふり返り
r = await K({ action: 'end', word: W }, T);
ok(r.room.phase === 'ended' && r.room.g.history.length >= 2, '先生が終わらせると、ふり返りの一覧が出る');
r = await K({ action: 'gallery', word: W, round: 1 }, S[2]);
ok(r.gal && r.gal.lines[0] === '左上に 小さな赤い丸' && r.gal.results.length === 2 && r.gal.results[0].strokes.length && r.gal.feedback, 'ふり返りで1回目の見本・説明・絵・アドバイスが見られる');
r = await K({ action: 'again', word: W }, T);
ok(r.room.phase === 'waiting' && r.room.players.every((p) => p.score === 0), 'もう一度：待合室にもどり、点数は0から');

// 招待リンク
const inv = row('SELECT invite FROM pt_rooms WHERE game = ? AND key = ?', 'kotoba', key).invite;
r = await K({ action: 'guestJoin', word: W, key: 'bad', name: 'ともだち' });
ok(r.status === 404, '招待キーがちがうと入れない');
r = await K({ action: 'guestJoin', word: W, key: inv, name: 'ともだち' });
ok(r.ok && r.guest && r.room.players.some((p) => p.me && p.name === 'ともだち'), '招待リンクならニックネームだけで入れる');
const G = r.guest;
r = await K({ action: 'state', word: W }, G);
ok(r.ok && r.room.phase === 'waiting', 'ゲストのまま部屋を見られる');
r = await K({ action: 'create', word: 'べつのへや' }, G);
ok(r.status === 403, 'ゲストは部屋をつくれない');
sql('DELETE FROM pt_rooms');
