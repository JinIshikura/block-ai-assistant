// 今日やること（/api/plan・lib/plan.js）のテスト：登録・AIの確認・先生の許可・チェック・ふり返り・次回へのつなぎ
//  node --experimental-sqlite --no-warnings tests/plan-test.mjs
import * as P from '../lib/plan.js';
import { DEFAULT_CFG } from '../lib/classtime.js';
import { onRequestPost as auth } from '../functions/api/auth.js';
import { onRequestPost as plan } from '../functions/api/plan.js';
import { onRequestPost as act } from '../functions/api/activity.js';
import { makeD1 } from './d1-shim.mjs';
let bad = 0;
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) bad++; };
const kv = new Map();
const USERS = { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix } = {}) => ({ keys: [...kv.keys()].filter((k) => !prefix || k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
const env = { USERS, MON: makeD1(), TEACHER_ID: 'sensei', TEACHER_PASSWORD: 'pw-123456', ANTHROPIC_API_KEY: 'k' };
const req = (path, body, token, h) => new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}, h || {}), body: JSON.stringify(body) });
const A = async (b, t) => (await auth({ request: req('/api/auth', b, t), env })).json();
const X = async (b, t, h) => { const r = await plan({ request: req('/api/plan', b, t, h), env }); return Object.assign(await r.json(), { status: r.status }); };
// 時計
const RealDate = Date; let T0 = 0;
const at = (s) => { T0 = RealDate.parse(s + '+09:00'); };
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [T0])); } static now() { return T0; } static parse(s) { return RealDate.parse(s); } static UTC(...a) { return RealDate.UTC(...a); } };
// AI のまね：「おもしろく」「全部」は聞き返す
let aiMode = 'ok'; const seen = [];
globalThis.fetch = async (url, o) => {
  if (!String(url).includes('anthropic')) return new Response('{}', { status: 404 });
  const b = JSON.parse(o.body); const u = b.messages[0].content; seen.push(u + JSON.stringify(b.system));
  if (aiMode === 'down') return new Response('{}', { status: 401 });
  const list = JSON.parse(u.slice(u.indexOf('['.concat('{')))); // タスクの JSON
  const results = list.map((x) => (/おもしろ|全部/.test(x.t) ? { i: x.i, ok: false, q: 'たとえば画面で何が起きること？', opts: ['ボスが左右に動く', 'ボスが出るとき音が鳴る', 'ボスの色が変わる'] } : { i: x.i, ok: true }));
  return new Response(JSON.stringify({ content: [{ type: 'tool_use', input: { results } }] }), { status: 200 });
};
at('2027-01-17T12:50:00');
const T = (await A({ action: 'login', id: 'sensei', password: 'pw-123456' })).token;
await A({ action: 'create', students: [{ id: 'kid1', name: 'たろう', password: 'abc123' }, { id: 'kid2', name: 'はなこ', password: 'abc123' }] }, T);
const S = (await A({ action: 'login', id: 'kid1', password: 'abc123' })).token;
const S2 = (await A({ action: 'login', id: 'kid2', password: 'abc123' })).token;
let r = await X({ action: 'today' }, T);
ok(r.on === false, 'はじめは OFF');
at('2027-01-17T13:01:00'); r = await X({ action: 'get' }, S);
ok(r.ok && !r.active && r.later, 'OFF のあいだは、教室の時間でも止めない（とちゅうで ON にしたら届くように、また見にくる）');
r = await X({ action: 'submit', tasks: [{ t: '敵が動く' }] }, S); ok(!r.active && !(await X({ action: 'today' }, T)).students.some((x) => x.gate), 'OFF のあいだは、記録しない');
kv.set('cfg:plan', JSON.stringify({ on: true })); r = await X({ action: 'today' }, T); ok(!r.on, '前の版の設定（KV）が残っていても OFF から');
r = await X({ action: 'setOn', on: true }, S); ok(!r.on && !(await X({ action: 'today' }, T)).on, '生徒は ON にできない');
r = await X({ action: 'setOn', on: true }, T); ok(r.on && (await X({ action: 'get' }, S)).active, '先生が ON にすると、すぐ動く');
at('2027-01-17T12:50:00');
r = await X({ action: 'get' }, S);
ok(r.ok && !r.active && r.later, '教室の前（12:50）は止めない。あとでもう一度見にくる');
r = await X({ action: 'get' }, T);
ok(r.ok && !r.active && r.teacher, '先生は止めない');
at('2027-01-17T13:05:00');
r = await X({ action: 'get' }, S);
ok(r.active && r.plan.gate === 'list' && r.learn && r.recap === null, '教室の時間は、登録の画面から');
ok(RealDate.parse('2027-01-17T14:45:00+09:00') === r.mid && RealDate.parse('2027-01-17T16:15:00+09:00') === r.end, '途中の質問は14:45、ふり返りは16:15');
r = await X({ action: 'submit', tasks: [] }, S);
ok(!r.ok, '0個では始められない');
r = await X({ action: 'submit', tasks: Array.from({ length: 7 }, (_, i) => ({ t: '敵を' + i + '体出す' })) }, S);
ok(!r.ok && /6つ/.test(r.error), '7個は登録できない');
r = await X({ action: 'submit', tasks: [{ t: '10点でボスが出る' }, { t: 'ゲームをおもしろくする' }, { t: 'あああ' }, { t: P.LEARN_TASK }], sig: 'aa' }, S);
ok(r.plan.gate === 'check' && r.plan.draft.map((x) => x.ok).join() === 'true,false,false,true' && !r.plan.tasks.length, 'よいタスクはOK、あいまい・意味のない文字は聞き返す（AIがOKと言っても「あああ」は通さない）');
ok(r.plan.draft[2].opts.length === 3, '案はいつも3つ');
ok(!seen.some((x) => /たろう|kid1/.test(x)) && !seen.some((x) => x.includes(P.LEARN_TASK)), 'AIに名前はわたさない。学習のタスクは聞かない');
r = await X({ action: 'start' }, S);
ok(r.plan.gate === 'check', '聞き返しが残っていると始められない');
const [, q1, q2] = r.plan.draft;
r = await X({ action: 'redo', id: q1.id, t: '全部おもしろくする' }, S);
ok(!r.plan.draft[1].ok && r.plan.draft[1].tries === 2, '書き直してもあいまい → 2回目');
r = await X({ action: 'redo', id: q1.id, t: '敵が動く' }, S);
ok(!r.ok, '2回のあとは、3つから選ぶだけ');
r = await X({ action: 'pick', id: q1.id, i: 9 }, S);
ok(!r.plan.draft[1].ok, 'ない番号は選べない');
r = await X({ action: 'pick', id: q1.id, i: 0 }, S);
ok(r.plan.draft[1].ok && r.plan.draft[1].t === 'ボスが左右に動く', '3案から選べばOK');
r = await X({ action: 'drop', id: q2.id }, S);
r = await X({ action: 'start' }, S);
ok(r.plan.gate === 'work' && r.plan.tasks.length === 3 && r.recap === undefined, '始められる');
at('2027-01-17T13:40:00');
r = await X({ action: 'tick', id: r.plan.tasks[0].id, done: true, sig: 'aa' }, S);
ok(r.plan.tasks[0].done, 'チェックできる');
let t = await X({ action: 'today' }, T);
const kid = (id) => t.students.find((x) => x.id === id);
ok(kid('kid1').tasks[0].same && kid('kid1').name === 'たろう' && kid('kid2').gate === '', '作品が変わっていない「できた」は、先生にだけわかる');
ok(!('same' in r.plan.tasks[0]), '生徒には知らせない');
await X({ action: 'flagok', id: 'kid1' }, T);
r = await X({ action: 'help', on: true }, S); t = await X({ action: 'today' }, T);
ok(kid('kid1').help && !kid('kid1').tasks[0].same, '「つまった」が先生に届く・印を消せる');
await X({ action: 'seen', id: 'kid1' }, T); r = await X({ action: 'get' }, S);
ok(!r.plan.help, '先生が見に行くと消える');
// 作業中に変える
r = await X({ action: 'submit', tasks: [{ id: r.plan.tasks[1].id, t: 'ボスが左右に動く' }, { t: 'タイトル画面を作る' }] }, S);
ok(r.plan.gate === 'work' && r.plan.tasks.map((x) => x.t).join() === '10点でボスが出る,ボスが左右に動く,タイトル画面を作る', '足す・変える（できたタスクは残る）');
r = await X({ action: 'submit', tasks: [{ t: 'おもしろくする' }] }, S);
ok(r.plan.gate === 'check' && r.plan.tasks.length === 3, '変えるときも、あいまいなら聞き返す');
r = await X({ action: 'cancel' }, S);
ok(r.plan.gate === 'work' && r.plan.tasks.length === 3, '変えずにもどれる');
r = await X({ action: 'mid', a: 'go' }, S); ok(r.plan.midAt === T0, '途中の質問に答えた');
r = await X({ action: 'pic', img: 'data:image/jpeg;base64,' + 'A'.repeat(100) }, S); ok(r.ok, '作品の絵を残せる');
r = await X({ action: 'pic', img: 'data:image/png;base64,AAAA' }, S); ok(!r.ok, 'ほかの形の画像は残さない');
r = await X({ action: 'end', reason: 'むずかしい', next: 'タイトル画面を作る' }, S);
ok(r.plan.end.reason === 'むずかしい' && r.plan.end.next === 'タイトル画面を作る', 'ふり返り');
// 先生の許可
r = await X({ action: 'submit', tasks: [{ t: 'おもしろくする' }] }, S2); r = await X({ action: 'wait' }, S2);
ok(r.plan.gate === 'wait', '先生に見てもらう');
await X({ action: 'back', id: 'kid2', msg: 'どこをかな？' }, T); r = await X({ action: 'get' }, S2);
ok(r.plan.gate === 'list' && r.plan.msg === 'どこをかな？' && r.plan.draft.length === 1, '先生が「もどす」');
aiMode = 'down';
r = await X({ action: 'submit', tasks: [{ id: r.plan.draft[0].id, t: '迷路のゴールを作る' }] }, S2);
ok(r.plan.gate === 'wait' && r.aiDown, 'AIとつながらないときは、先生の許可待ちになる');
await X({ action: 'ok', id: 'kid2' }, T); r = await X({ action: 'get' }, S2);
ok(r.plan.gate === 'work' && r.plan.by === 'teacher' && r.plan.tasks[0].t === '迷路のゴールを作る', '先生がOKすると始まる');
aiMode = 'ok';
await X({ action: 'reset', id: 'kid2' }, T);
t = await X({ action: 'passAll' }, T); ok(t.ids.join() === 'kid2', 'まだの全員をまとめて通す');
r = await X({ action: 'get' }, S2); ok(r.plan.gate === 'work' && r.plan.pass, '通された子は使える');
await X({ action: 'unpass', ids: t.ids }, T); r = await X({ action: 'get' }, S2); ok(r.plan.gate === 'list', '元にもどせる');
// まとめて許可：書いたタスクも登録・元にもどす・まだ送っていないタスク
aiMode = 'down'; r = await X({ action: 'submit', tasks: [{ t: '迷路のゴールを作る' }, { t: '敵を2体出す' }] }, S2);
t = await X({ action: 'today' }, T); ok(kid('kid2').waitAt === T0 && t.aiDown === T0, 'AIが止まっていることと、待ち始めた時刻が、先生にわかる');
t = await X({ action: 'passAll' }, T); ok(t.made === 1 && t.ids.join() === 'kid2', 'まとめて許可：書いたタスクがある子の人数');
r = await X({ action: 'get' }, S2); ok(r.plan.gate === 'work' && r.plan.tasks.map((x) => x.t).join() === '迷路のゴールを作る,敵を2体出す' && r.plan.by === 'teacher', 'まとめて許可：書いたタスクが、そのまま今日のタスクになる');
t = await X({ action: 'unpass', ids: ['kid2'] }, T); r = await X({ action: 'get' }, S2); ok(t.n === 1 && r.plan.gate === 'wait' && r.plan.draft.length === 2 && !r.plan.tasks.length, '元にもどすと、許可待ちにもどる');
await X({ action: 'passAll' }, T); r = await X({ action: 'get' }, S2); await X({ action: 'tick', id: r.plan.tasks[0].id, done: true }, S2);
t = await X({ action: 'unpass', ids: ['kid2'] }, T); r = await X({ action: 'get' }, S2); ok(t.n === 0 && r.plan.gate === 'work' && r.plan.tasks[0].done, 'もう進めている子は、元にもどさない');
r = await X({ action: 'submit', tasks: [{ id: r.plan.tasks[1].id, t: '敵を2体出す' }, { t: '宝箱を置く' }] }, S2); t = await X({ action: 'today' }, T);
ok(r.plan.gate === 'work' && r.aiDown && r.plan.tasks.length === 3 && kid('kid2').unchecked, 'AIが止まっていても、作業中の変更は止めない（先生には知らせる）');
await X({ action: 'reset', id: 'kid2' }, T); await X({ action: 'passAll' }, T);
r = await X({ action: 'adopt', tasks: [{ t: '迷路の絵をかく' }, { t: 'がんばる' }] }, S2); ok(r.plan.gate === 'work' && r.plan.tasks.length === 2 && !r.plan.pass, '先生が通したとき、まだ送っていなかったタスクも登録される');
await X({ action: 'reset', id: 'kid2' }, T); r = await X({ action: 'adopt', tasks: [{ t: '迷路の絵をかく' }] }, S2); ok(r.plan.gate === 'list' && !r.plan.tasks.length, '先生が通していない子は、確認なしでは登録できない');
aiMode = 'ok';
// AIが確認しているあいだに、先生が通した
{ const f0 = globalThis.fetch; let go; globalThis.fetch = async (...a) => { await new Promise((k) => { go = k; }); return f0(...a); };
  const w = X({ action: 'submit', tasks: [{ t: 'ゲームをおもしろくする' }] }, S2); while (!go) await new Promise((k) => setTimeout(k, 5)); await X({ action: 'passAll' }, T); globalThis.fetch = f0; go(); r = await w;
  ok(r.plan.gate === 'work' && r.plan.tasks.length === 1, '確認のとちゅうで先生が通したら、もう止めない'); }
// あいまいな目標・おすだけのタスク
await X({ action: 'reset', id: 'kid2' }, T); seen.length = 0;
r = await X({ action: 'submit', tasks: [{ t: 'ネコがジャンプする' }, { t: '得点が画面に出る' }] }, S2); ok(r.plan.gate === 'work' && !seen.length, 'おすだけのタスクは、AIに聞かずにすぐ始まる');
await X({ action: 'reset', id: 'kid2' }, T); r = await X({ action: 'submit', tasks: [{ t: 'がんばる' }] }, S2); ok(r.plan.gate === 'check' && r.plan.draft[0].q && r.plan.draft[0].opts.length === 3, 'AIがOKと言っても、「がんばる」は聞き返す');
await X({ action: 'reset', id: 'kid2' }, T);
// 使える人
r = await X({ action: 'today' }, S); ok(!r.ok, '生徒は先生の操作ができない');
r = await X({ action: 'get' }, 'x'.repeat(10)); ok(r.status === 401, 'ログインしていないと使えない');
r = await X({ action: 'get' }, S, { origin: 'https://evil.example' }); ok(r.status === 403, 'ほかのサイトからは使えない');
// 同時に書いても消えない
await X({ action: 'submit', tasks: [{ t: 'あああい1を出す' }, { t: '敵を2体出す' }, { t: '敵を3体出す' }] }, S2);
r = await X({ action: 'get' }, S2);
await Promise.all(r.plan.tasks.map((x) => X({ action: 'tick', id: x.id, done: true }, S2)).concat(X({ action: 'help', on: true }, S2)));
r = await X({ action: 'get' }, S2); ok(r.plan.tasks.every((x) => x.done) && r.plan.help, '同時に押しても、どれも消えない');
// 報告文の材料
{ const d = await (await act({ request: req('/api/activity', { action: 'day', id: 'kid1', date: '2027-01-17' }, T), env })).json(); ok(d.summary.some((x) => /今日やること：できた 1／3/.test(x) && /次回の1つ目：タイトル画面を作る/.test(x)), '保護者への報告に、タスクが入る'); }
// 設定
await X({ action: 'setOn', on: false }, T); r = await X({ action: 'get' }, S2); ok(!r.active, '「使わない」にすると止めない');
await X({ action: 'setOn', on: true }, T);
// 終わったあとと、次回
at('2027-01-17T16:31:00'); r = await X({ action: 'get' }, S); ok(!r.active && !r.later, '16:30 をすぎたら終わり');
at('2027-01-31T13:01:00');
const S3 = (await A({ action: 'login', id: 'kid1', password: 'abc123' })).token;
r = await X({ action: 'get' }, S3);
ok(r.recap && r.recap.date === '2027-01-17' && r.recap.text === '「10点でボスが出る」までできたよ' && r.recap.pic, '次回：あらすじと絵');
ok(r.next === 'タイトル画面を作る' && r.left.join() === 'ボスが左右に動く', '次回：えらんだ1つ目と、のこり');
seen.length = 0; r = await X({ action: 'submit', tasks: [{ t: r.next }] }, S3);
ok(r.plan.gate === 'work' && !seen.length, '前にOKの出たタスクは、AIに聞かずにすぐ始まる');
t = await X({ action: 'today' }, T); ok(t.days.length === 2, '日付を選べる');
t = await X({ action: 'history', id: 'kid1' }, T); ok(t.days.length === 2 && t.days[1].tasks.length === 3 && t.days[1].end.reason === 'むずかしい', '生徒ごとの記録');
// おくれて来た子
at('2027-01-31T14:40:00'); await X({ action: 'reset', id: 'kid1' }, T); r = await X({ action: 'submit', tasks: [{ t: '敵を2体出す' }] }, S3); ok(r.mid === RealDate.parse('2027-01-31T15:25:00+09:00'), 'おくれて始めた子には、45分後に聞く');
at('2027-01-31T15:50:00'); await X({ action: 'reset', id: 'kid1' }, T); r = await X({ action: 'submit', tasks: [{ t: '敵を2体出す' }] }, S3); ok(r.mid === 0 && r.end, '終わりが近いときは、途中の質問をしない');
// シミュレーション用の生徒
at('2027-02-01T20:00:00');
await A({ action: 'list' }, T);
const sim = JSON.parse(kv.get('u:sim01')); const S4 = (await A({ action: 'login', id: 'sim01', password: sim.init })).token;
r = await X({ action: 'get' }, S4); ok(r.active && r.sim && r.plan.gate === 'list', 'シミュレーション用の生徒は、教室の時間の外でも試せる');
r = await X({ action: 'submit', tasks: [{ t: '敵を2体出す' }] }, S4); ok(r.mid === T0 + 3 * 60e3 && r.end === T0 + 8 * 60e3, '3分後に途中の質問、8分後にふり返り');
// 生徒を消す
await A({ action: 'delete', id: 'kid1' }, T); t = await X({ action: 'history', id: 'kid1' }, T); ok(!t.days.length, '生徒を消すと、登録も消える');
// OFF でも、シミュレーション用の生徒だけは動く
await X({ action: 'setOn', on: false }, T); r = await X({ action: 'get' }, S4); ok(r.active && r.sim, 'OFF のあいだも、シミュレーション用の生徒で試せる'); r = await X({ action: 'get' }, S2); ok(!r.active, '（ほかの生徒は止めない）');
await X({ action: 'setOn', on: true }, T); t = await X({ action: 'passAll' }, T); ok(!t.ids.some((x) => /^kid/.test(x)) && !(await X({ action: 'today' }, T)).students.some((x) => !x.sim && x.gate), 'まとめて許可：教室の時間の外では、本物の生徒の記録を作らない'); await X({ action: 'setOn', on: false }, T);
await X({ action: 'reset', id: 'sim01' }, T); t = await X({ action: 'passAll' }, T); ok(!t.ids.includes('sim01'), 'まとめて許可：ためしていないときは、シミュレーション用の生徒をふくめない');
aiMode = 'down'; await X({ action: 'submit', tasks: [{ t: '宝箱を置く' }] }, S4); t = await X({ action: 'passAll' }, T); ok(t.ids.includes('sim01'), 'まとめて許可：ためしているときは、ふくめる'); aiMode = 'ok';
// 部品
{ const V = ['がんばる', '頑張ります！', 'もっとがんばる', 'いろいろする', 'ゲームを作る', 'ゲーム', 'つづきをやる', 'おもしろくする', 'ゲームを完成させる', 'スクラッチをする', 'わからない', 'とくになし', 'なんでも'], N = ['敵が動く', 'ボスを出す', 'ゲームオーバーを作る', 'ジャンプ', 'ゲームのタイトルを作る', 'ネコのアニメを作る', 'スコア', '音をつける', 'バグを直す', '敵をかわいくする', 'つづきの面を作る', P.LEARN_TASK].concat(P.WHOLE, P.ACTS.map((a) => 'ネコ' + a));
  ok(V.every(P.vague) && !N.some(P.vague), 'あいまいな書き方の見分け ' + V.filter((x) => !P.vague(x)) + ' / ' + N.filter(P.vague)); }
ok(P.isTap('ネコがジャンプする') && !P.isTap('がジャンプする') && !P.isTap('がんばる'), 'おすだけのタスクの見分け');
ok(P.junk('あああ') && P.junk('asdf') && P.junk('123') && P.junk('。。') && !P.junk('敵を出す') && !P.junk('BGMをつける') && !P.junk('ジャンプ'), '意味のない文字の見分け');
ok(P.dayWindow(Object.assign({}, DEFAULT_CFG, { mode: 'weekly', day: 1, start: '19:00', end: '21:00' }), false, null, T0).active, '毎週の設定でも動く');
console.log(bad ? 'NG ' + bad : 'すべてOK');
process.exitCode = bad ? 1 : 0;
