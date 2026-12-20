// 活動の記録と保護者への報告文（/api/activity）のテスト：node --experimental-sqlite tests/activity-test.mjs
import fs from 'fs';
import { onRequestPost as auth } from '/home/claude/block-ai-assistant/functions/api/auth.js';
import { onRequestPost as act, onRequestOptions } from '/home/claude/block-ai-assistant/functions/api/activity.js';
import { DatabaseSync } from 'node:sqlite';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const store = new Map();
const USERS = { async get(k) { return store.has(k) ? store.get(k) : null; }, async put(k, v) { store.set(k, v); }, async delete(k) { store.delete(k); },
  async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
const sql = new DatabaseSync(':memory:');
const stmt = (q, args = []) => ({ bind: (...a) => stmt(q, a), run: async () => { sql.prepare(q).run(...args); return { success: true }; }, all: async () => ({ results: sql.prepare(q).all(...args) }), first: async () => sql.prepare(q).get(...args) || null });
const MON = { prepare: (q) => stmt(q), batch: async (list) => { for (const x of list) await x.run(); return []; } };
// 教室の時間：テストを動かす日の終日にしておく（最後に「時間外」をためす）
const today = new Date(Date.now() + 9 * 3600e3).getUTCDay();
store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: today, start: '00:00', end: '23:59', awaySec: 60, enabled: true }));
const env = { USERS, MON, TEACHER_ID: 'sensei', TEACHER_PASSWORD: 'pw-123456', ANTHROPIC_API_KEY: 'test' };
// course.json と AI をまねる
let aiPrompt = null;
globalThis.fetch = async (url, opt) => {
  const u = String(url);
  if (u.endsWith('/learn/course.json')) return { json: async () => JSON.parse(fs.readFileSync('/home/claude/block-ai-assistant/public/learn/course.json', 'utf8')) };
  if (u.startsWith('https://api.anthropic.com/')) { aiPrompt = JSON.parse(opt.body); return { ok: true, json: async () => ({ content: [{ type: 'text', text: '本日は学習モードでレッスン1に取り組みました。' + 'あ'.repeat(200) }], stop_reason: 'end_turn' }) }; }
  throw new Error('unexpected fetch ' + u);
};
const req = (path, body, opt = {}) => new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': opt.ct || 'application/json' }, opt.token ? { authorization: 'Bearer ' + opt.token } : {}, opt.cookie ? { cookie: 'bai_s=' + opt.cookie } : {}, opt.origin ? { origin: opt.origin } : {}), body: JSON.stringify(body) });
const A = async (b, t) => (await auth({ request: req('/api/auth', b, { token: t }), env })).json();
const C = async (b, opt) => { const r = await act({ request: req('/api/activity', b, opt), env }); return Object.assign(await r.json(), { status: r.status, acao: r.headers.get('access-control-allow-origin') }); };
const T = (await A({ action: 'login', id: 'sensei', password: 'pw-123456' })).token;
await A({ action: 'create', students: [{ id: 'kid1', name: 'たろう', password: 'abc123' }] }, T);
const S = (await A({ action: 'login', id: 'kid1', password: 'abc123' })).token;
// 学習モードの判定
await A({ action: 'record', ex: 'l1e1', ok: false, hints: 1 }, S);
await A({ action: 'record', ex: 'l1e1', ok: false, hints: 2 }, S);
await A({ action: 'record', ex: 'l1e1', ok: true, hints: 2 }, S);
await A({ action: 'record', ex: 'l1q1', ok: true }, S);
// 作品のようす（Scratch のページから、クッキーで）
let r = await C({ action: 'log', kind: 'project', pid: '123', title: 'リンゴキャッチ', blocks: 20, sprites: 2, names: ['ネコ', 'リンゴ'], vars: [], cats: { motion: 10, event: 2 } }, { cookie: S, origin: 'https://scratch.mit.edu', ct: 'text/plain' });
ok(r.ok && r.acao === 'https://scratch.mit.edu', 'Scratch のページから、クッキーのログインで作品のようすを受けとる');
r = await C({ action: 'log', kind: 'project', pid: '123', title: 'リンゴキャッチ', blocks: 25, sprites: 2 }, { cookie: S, origin: 'https://scratch.mit.edu', ct: 'text/plain' });
ok(r.skipped === 'recent', '同じ作品は8分に1回まで');
sql.prepare("UPDATE act SET t = t - 600000 WHERE kind = 'project'").run();
await C({ action: 'log', kind: 'project', pid: '123', title: 'リンゴキャッチ', blocks: 51, sprites: 3, sounds: 2, names: ['ネコ', 'リンゴ', 'ドラゴン'], vars: ['得点'], cats: { motion: 20, event: 4, data: 5, sensing: 3 } }, { cookie: S, origin: 'https://scratch.mit.edu', ct: 'text/plain' });
r = await C({ action: 'log', kind: 'ai', q: '当たり判定のしかたを教えて' }, { cookie: S, origin: 'https://scratch.mit.edu' });
ok(r.status === 403, 'AIの相談の記録は、Scratch のページからは受けとらない');
await C({ action: 'log', kind: 'ai', q: '当たり判定のしかたを教えて' }, { token: S });
r = await C({ action: 'log', kind: 'project', pid: '1', blocks: 1, sprites: 1 }, { origin: 'https://evil.example' });
ok(r.status === 403, 'ほかのサイトからは受けとらない');
r = await C({ action: 'days', id: 'kid1' }, { token: S });
ok(r.status === 403, '生徒は記録を見られない');
r = await C({ action: 'days', id: 'kid1' }, { token: T });
ok(r.ok && r.days.length === 1, '先生は記録のある日がわかる');
const date = r.days[0];
r = await C({ action: 'day', id: 'kid1', date }, { token: T });
const sum = r.summary.join('\n');
ok(/レッスン1/.test(sum) && /クリア 2問/.test(sum) && /ヒント 2回/.test(sum), 'その日の学習（レッスン・クリア数・ヒント）をまとめる');
ok(/リンゴキャッチ/.test(sum) && /20→51/.test(sum) && /2→3/.test(sum), '作品づくり（ブロック・スプライトの増え方）をまとめる');
ok(/当たり判定/.test(sum), 'AIへの相談をまとめる');
ok(/ドラゴン/.test(sum) && /得点/.test(sum), '自由制作で加えたキャラクターや変数をまとめる');
r = await C({ action: 'report', id: 'kid1', date, memo: 'となりの子に教えていた' }, { token: T });
ok(r.ok && /本日は/.test(r.text), '報告文を作る');
const sent = JSON.stringify(aiPrompt);
ok(/となりの子に教えていた/.test(sent) && /200〜300文字/.test(sent) && !/たろう/.test(sent) && !/kid1/.test(sent), 'AIには記録とメモだけをわたし、名前やIDはわたさない');
ok(/文字で指示して動かす練習/.test(sent) && !/move\(|l1e1/.test(JSON.stringify(aiPrompt.messages)), 'AIには、プログラミングを知らない人向けの説明をわたし、コードの言葉はわたさない');
r = await C({ action: 'day', id: 'kid1', date }, { token: T });
ok(r.saved && /本日は/.test(r.saved.text) && r.saved.memo === 'となりの子に教えていた', '作った報告文とメモは保存され、あとで開ける');
await C({ action: 'save', id: 'kid1', date, text: '直した文', memo: 'メモ' }, { token: T });
r = await C({ action: 'day', id: 'kid1', date }, { token: T });
ok(r.saved.text === '直した文', '直した文を保存できる');
const o = await onRequestOptions({ request: new Request('https://x.pages.dev/api/activity', { method: 'OPTIONS', headers: { origin: 'https://scratch.mit.edu' } }) });
ok(o.status === 204 && o.headers.get('access-control-allow-credentials') === 'true', 'Scratch のページからの事前確認に答える');
const msgs = JSON.stringify(aiPrompt.messages) + JSON.stringify(aiPrompt.system);
ok(/ドラゴン/.test(msgs) && /点数などを覚えておく仕組み/.test(msgs) && /ぶつかったかどうか/.test(msgs), 'AIには、自由制作で加えたもの（キャラクター・仕組み）をわかる言葉でわたす');
ok(/自由時間/.test(msgs) && !/集中のようす/.test(msgs), '自由時間の遊びは報告文に入れない（見守りの時間はAIにわたさない）');

// 教室の時間の外では、何も残さない（家で使っているとき）
{
  const cnt = () => sql.prepare('SELECT COUNT(*) AS c FROM act').get().c;
  store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: (today + 3) % 7, start: '00:00', end: '23:59', awaySec: 60, enabled: true }));
  const before = cnt();
  const pr = await A({ action: 'record', ex: 'l2e1', ok: true }, S);
  ok(pr.ok && pr.progress.cleared.l2e1, '時間外でも、進み具合は保存する（続きから学べる）');
  let x = await C({ action: 'log', kind: 'project', pid: '999', title: 'いえ', blocks: 5, sprites: 1 }, { cookie: S, origin: 'https://scratch.mit.edu', ct: 'text/plain' });
  ok(x.skipped === 'not-class-time', '時間外の作品のようすは保存しない');
  x = await C({ action: 'log', kind: 'ai', q: '家での質問' }, { token: S });
  ok(x.skipped === 'not-class-time', '時間外のAIへの質問は保存しない');
  ok(cnt() === before, '時間外は、学習・作品・AIの記録が1件も増えない');
  store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: today, start: '00:00', end: '23:59', awaySec: 60, enabled: false }));
  await A({ action: 'record', ex: 'l2e2', ok: true }, S);
  ok(cnt() === before, '「記録する」を外すと、教室の時間でも残さない');
  store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: (today + 3) % 7, start: '00:00', end: '23:59', awaySec: 60, enabled: true }));
  const day = await C({ action: 'day', id: 'kid1', date: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) }, { token: T });
  ok(!day.facts.learn.some((e) => e.ex === 'l2e1'), '時間外にクリアした問題は、報告に入らない');
}

// つまずき分析：まちがいの種類・選んだ答え・時間を記録し、名前なしの集計と「いま困っている子」を出す
{
  store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: today, start: '00:00', end: '23:59', awaySec: 60, enabled: true }));
  await A({ action: 'create', students: [{ id: 'kid2', name: 'はなこ', password: 'abc123' }] }, T);
  const S2 = (await A({ action: 'login', id: 'kid2', password: 'abc123' })).token;
  for (let k = 0; k < 3; k++) await A({ action: 'record', ex: 'l5e1', ok: false, err: 'colon', hints: k, sec: 30 + k * 20 }, S2);
  await A({ action: 'record', ex: 'l5e1', ok: false, err: 'bogus', sec: 99 }, S2);
  const row = sql.prepare("SELECT data FROM act WHERE sid = 'kid2' ORDER BY t LIMIT 1").get();
  const d0 = JSON.parse(row.data);
  ok(d0.err === 'colon' && d0.sec === 30 && !('code' in d0), '判定の記録に、まちがいの種類と時間が入る（コードは入らない）');
  const st = await C({ action: 'stuck' }, { token: T });
  ok(st.ok && st.stuck.length === 1 && st.stuck[0].name === 'はなこ' && st.stuck[0].ex === 'l5e1' && st.stuck[0].fails === 4 && st.stuck[0].err === 'colon', '同じ問題で3回以上まちがえている子が「いま困っている子」に出る');
  await A({ action: 'record', ex: 'l5e1', ok: true, hints: 2, sec: 120 }, S2);
  ok((await C({ action: 'stuck' }, { token: T })).stuck.length === 0, 'クリアしたら「いま困っている子」から消える');
  await A({ action: 'record', ex: 'l5q1', ok: false, pick: 0, err: 'judge' }, S2);
  await A({ action: 'record', ex: 'l5q1', ok: true, pick: 1 }, S2);
  await A({ action: 'record', ex: 'l5e1', ok: false, err: 'colon' }, S);
  const an = await C({ action: 'analysis', days: 30 }, { token: T });
  const e1 = an.stats.find((x) => x.ex === 'l5e1');
  ok(an.ok && e1 && e1.starts === 2 && e1.tries === 6 && e1.firsts === 1 && e1.hintfirst === 1 && e1.secfirst === 120 && e1.e_colon === 4, '問題ごとの集計（挑戦した人数・回数・クリア・ヒント・時間・まちがいの種類）');
  ok(an.stats.find((x) => x.ex === 'l5q1').p0 === 1, 'クイズで選んだ答えを数える');
  const cols = sql.prepare('PRAGMA table_info(exstat)').all().map((c) => c.name);
  ok(!cols.includes('sid'), '集計には、だれの記録かは入らない');
  r = await C({ action: 'stuck' }, { token: S });
  ok(r.status === 403, '生徒はつまずき分析を見られない');
  await C({ action: 'log', kind: 'ai', from: 'learn', ex: 'l5e1', q: '「スペースで鳴こう」で : はどこ？' }, { token: S2 });
  const an2 = await C({ action: 'analysis', days: 30 }, { token: T });
  ok(an2.ai.some((a) => a.ex === 'l5e1' && /:/.test(a.q)) && !JSON.stringify(an2.ai).includes('kid2'), 'AIへの質問を問題ごとに（名前なし）');
  // 前の日にクリアした問題を、また解いたら「もう1回」済みになる
  const p2 = JSON.parse(store.get('p:kid2'));
  p2.cleared.l5e1 = Date.now() - 3 * 86400e3; store.set('p:kid2', JSON.stringify(p2));
  const pr = await A({ action: 'record', ex: 'l5e1', ok: true }, S2);
  ok(pr.progress.rev && pr.progress.rev.l5e1 > p2.cleared.l5e1, '前の日にクリアした問題をまた解くと「もう1回」済みになる');
  // 時間外は集計もしない
  store.set('cfg:monitor', JSON.stringify({ mode: 'weekly', day: (today + 3) % 7, start: '00:00', end: '23:59', awaySec: 60, enabled: true }));
  const before = sql.prepare("SELECT SUM(tries) AS n FROM exstat").get().n;
  await A({ action: 'record', ex: 'l5e2', ok: false, err: 'indent' }, S2);
  ok(sql.prepare("SELECT SUM(tries) AS n FROM exstat").get().n === before, '教室の時間の外は、集計にも入れない');
}
process.exit();
