// 教室の日程（lib/classtime.js）と、生徒の AI を使える時間（/api/claude）・管理画面の設定（/api/monitor）のテスト
//  node --experimental-sqlite --no-warnings tests/classtime-test.mjs
import * as C from '../lib/classtime.js';
import { onRequestPost as auth } from '../functions/api/auth.js';
import { onRequestPost as mon, onRequestGet as monGet } from '../functions/api/monitor.js';
import { onRequestPost as claude } from '../functions/api/claude.js';
let bad = 0;
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) bad++; };
const at = (s) => Date.parse(s + '+09:00');

// ---- 日程の計算 ----
const c = Object.assign({}, C.DEFAULT_CFG);
ok(c.mode === 'dates' && c.dates.length === 7 && c.dates[0].d === '2026-12-20' && c.dates[6].d === '2027-03-28' && c.dates.every((x) => x.s === '13:00' && x.e === '16:30'), '初期値はカレンダーの「プログラミング教室」3月分まで（' + c.dates.length + '日・日曜 13:00〜16:30）');
ok(c.dates.every((x) => new Date(x.d + 'T00:00:00Z').getUTCDay() === 0), '初期値の日は、ぜんぶ日曜');
ok(C.inClass(c, at('2026-12-20T13:00:00')) && C.inClass(c, at('2026-12-20T16:29:00')), '12/20 13:00〜16:29 は教室の時間');
ok(!C.inClass(c, at('2026-12-20T12:59:00')) && !C.inClass(c, at('2026-12-20T16:30:00')), '始まる前・終わったあとはちがう');
ok(!C.inClass(c, at('2026-12-27T14:00:00')), '教室のない日曜（12/27）はちがう');
ok(C.inClass(c, at('2027-01-17T14:00:00')) && C.inClass(c, at('2027-01-31T14:00:00')), '1/17・1/31 は教室の時間');
ok(!C.inClass(Object.assign({}, c, { enabled: false }), at('2026-12-20T14:00:00')) && C.classTime(Object.assign({}, c, { enabled: false }), at('2026-12-20T14:00:00')), '「記録する」を外すと記録だけ止まる（教室の時間はそのまま）');
ok(C.aiAllowed(c, at('2026-12-20T14:00:00')) && !C.aiAllowed(c, at('2026-12-21T14:00:00')), 'AI は教室の時間だけ');
ok(C.aiAllowed(Object.assign({}, c, { ai: 'always' }), at('2026-12-21T03:00:00')) && !C.aiAllowed(Object.assign({}, c, { ai: 'off' }), at('2026-12-20T14:00:00')), 'AI は「いつでも」「使えない」にもできる');
ok(C.classLabel(C.nextClass(c, at('2026-12-20T17:00:00'))) === '1月17日(日) 13:00〜16:30', '終わったあとの「次の教室」は 1月17日(日)');
const w = Object.assign({}, c, { mode: 'weekly', day: 6, start: '09:00', end: '10:00' });
ok(C.inClass(w, at('2026-12-26T09:30:00')) && !C.inClass(w, at('2026-12-20T14:00:00')), '毎週（土曜 9:00〜10:00）にもできる');

// ---- サーバー ----
const kv = new Map();
const USERS = { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix } = {}) => ({ keys: [...kv.keys()].filter((k) => !prefix || k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
const env = { USERS, TEACHER_ID: 'sensei', TEACHER_PASSWORD: 'pw-123456', ANTHROPIC_API_KEY: 'test-key' };
const req = (path, body, token) => new Request('https://x.pages.dev' + path, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, token ? { authorization: 'Bearer ' + token } : {}), body: JSON.stringify(body) });
const A = async (b, t) => (await auth({ request: req('/api/auth', b, t), env })).json();
const M = async (b, t) => { const r = await mon({ request: req('/api/monitor', b, t), env }); return Object.assign(await r.json(), { status: r.status }); };
const T = (await A({ action: 'login', id: 'sensei', password: 'pw-123456' })).token;
await A({ action: 'create', students: [{ id: 'kid1', name: 'たろう', password: 'abc123' }] }, T);
const S = (await A({ action: 'login', id: 'kid1', password: 'abc123' })).token;
// 前の形（毎週日曜 10:00〜12:00）で保存されていても、カレンダーの日程になる
kv.set('cfg:monitor', JSON.stringify({ day: 0, start: '10:00', end: '12:00', awaySec: 45, enabled: true }));
let r = await M({ action: 'getConfig' }, T);
ok(r.ok && r.config.mode === 'dates' && r.config.dates[0].d === '2026-12-20' && r.config.awaySec === 45, '前の形の設定は、日程をカレンダーにして、秒数は引きつぐ');
// 日付ごとに保存
r = await M({ action: 'setConfig', mode: 'dates', ai: 'class', awaySec: 60, enabled: true, dates: [{ d: '2027-01-17', s: '13:00', e: '16:30' }, { d: '2027-01-10', s: '10:00', e: '12:00' }] }, T);
ok(r.ok && r.config.dates.length === 2 && r.config.dates[0].d === '2027-01-10', '日付を足して・消して保存できる（日付の順にならぶ）');
r = await M({ action: 'setConfig', mode: 'dates', dates: [{ d: '2027-01-17', s: '16:30', e: '13:00' }] }, T);
ok(!r.ok, 'おかしな時間は保存しない');
r = await M({ action: 'setConfig', mode: 'dates', dates: [{ d: '2027-01-17', s: '13:00', e: '16:30' }, { d: '2027-01-17', s: '13:00', e: '16:30' }] }, T);
ok(!r.ok, '同じ日が2回は保存しない');
r = await M({ action: 'setConfig', mode: 'dates', dates: [] }, S);
ok(r.status === 403, '生徒は日程を変えられない');
r = await M({ action: 'setConfig', mode: 'dates', resetDates: true }, T);
ok(r.ok && r.config.dates.length === C.DEFAULT_DATES.length, '「カレンダーの日程にもどす」');
// ---- AI ----
const realFetch = globalThis.fetch;
let called = 0;
globalThis.fetch = async () => { called++; return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { headers: { 'content-type': 'application/json' } }); };
const ask = async (token) => { const r2 = await claude({ request: new Request('https://x.pages.dev/api/claude', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }) }), env }); return { status: r2.status, body: await r2.json() }; };
const today = C.jst().date;
const now = C.jst().hm;
// いまを教室の時間にする／しない
await M({ action: 'setConfig', mode: 'dates', ai: 'class', dates: [{ d: today, s: '00:00', e: '23:59' }] }, T);
let a = await ask(S);
ok(a.status === 200 && called === 1, '教室の時間は、生徒も AI を使える');
await M({ action: 'setConfig', mode: 'dates', ai: 'class', dates: [{ d: '2099-01-04', s: '13:00', e: '16:30' }] }, T);
a = await ask(S);
ok(a.status === 403 && /教室の時間だけ/.test(a.body.error.message) && /1月4日\(日\) 13:00〜16:30/.test(a.body.error.message) && called === 1, '教室の時間の外は、生徒は使えない（次の日を知らせる）: ' + a.body.error.message);
a = await ask(T);
ok(a.status === 200 && called === 2, '先生はいつでも使える');
await M({ action: 'setConfig', mode: 'dates', ai: 'always' }, T);
a = await ask(S);
ok(a.status === 200, '「いつでも」にすると、生徒も使える');
await M({ action: 'setConfig', mode: 'dates', ai: 'off', dates: [{ d: today, s: '00:00', e: '23:59' }] }, T);
a = await ask(S);
ok(a.status === 403, '「使えない」にすると、教室の時間でも使えない');
// 拡張機能が見る config（active だけ見る。形は前と同じ）
await M({ action: 'setConfig', mode: 'dates', ai: 'class', enabled: true, dates: [{ d: today, s: '00:00', e: '23:59' }] }, T);
r = await (await monGet({ request: new Request('https://x.pages.dev/api/monitor?action=config'), env })).json();
ok(r.ok && r.active === true && r.ai === true && typeof r.awaySec === 'number', '拡張機能が見る設定（active・awaySec）は前と同じ形');
globalThis.fetch = realFetch;
void now;
console.log(bad ? bad + ' こ NG' : 'ぜんぶOK');
process.exitCode = bad ? 1 : 0;
