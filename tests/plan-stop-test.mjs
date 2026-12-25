// 今日やること：授業が止まらないためのテスト（OFF→ON・まとめて許可・AI が返事をしない・サーバーが落ちる・閉じて開き直す）
//  PLAYWRIGHT=… node --experimental-sqlite --no-warnings tests/plan-stop-test.mjs （3分くらいかかる。画面の写真は OUT のフォルダに出る）
const OUT = (process.env.OUT || '/tmp') + '/';
import { boot } from './plan-browser.mjs';
const H = await boot(); let bad = 0;
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) bad++; };
const post = async (n, b, t) => (await H.api[n].onRequestPost({ request: new Request('https://block-ai-assistant.pages.dev/api/' + n, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, t ? { authorization: 'Bearer ' + t } : {}), body: JSON.stringify(b) }), env: H.env })).json();
const T = (await post('auth', { action: 'login', id: 'sensei', password: 'pw-123456' })).token;
const ids = ['kid1', 'kid2', 'kid3', 'kid4'];
await post('auth', { action: 'create', students: ids.map((id, i) => ({ id, name: 'せいと' + (i + 1), password: 'abc123' })) }, T);
for (const k of ids) { const u = JSON.parse(H.kv.get('u:' + k)); u.mustChange = false; H.kv.set('u:' + k, JSON.stringify(u)); }
const kid = async (id) => (await post('plan', { action: 'today' }, T)).students.find((x) => x.id === id);
const errs = [];
const open = async (id, w) => {
  const ctx = await H.mk(w || 1366, 650); const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(id + ' ' + e));
  await p.goto('https://scratch.mit.edu/projects/1/editor'); await p.waitForTimeout(600);
  const f = () => p.frames().find((x) => x.url().includes('/lock/'));
  await f().fill('[name=uid]', id); await f().fill('.f-login [name=password]', 'abc123'); await f().click('.f-login .go'); await p.waitForTimeout(700);
  return { ctx, p, f };
};
const shown = (x) => x.p.locator('#blockai-lock').isVisible();
const full = async (x) => { const b = await x.p.locator('#blockai-lock').boundingBox(); return !!b && b.width > 1000; };
const goAi = globalThis.fetch;

// 1. はじめは OFF。教室のとちゅうで ON にする
const A = await open('kid1');
ok(!(await shown(A)), 'OFF のあいだは、教室の時間でも、ログインだけで使える');
await post('plan', { action: 'setOn', on: true }, T);
await A.f().waitForSelector('.item, .empty', { timeout: 70000 }); await A.p.waitForTimeout(300);
ok(await full(A), 'とちゅうで ON にすると、開き直さなくても1分ほどで登録の画面が出る');

// 2. おすだけで登録
await A.f().click('[data-a=who] >> nth=1'); await A.f().click('.tap .chip >> nth=1'); await A.f().click('.tap .chip >> nth=-1');
ok(await A.f().locator('.item').count() === 2 && !/AIが確認/.test(await A.f().textContent('[data-a=submit]')), 'おすだけで2つ登録できる');
await A.f().click('[data-a=submit]'); await A.f().waitForSelector('.bar', { timeout: 3000 }); ok(true, 'おすだけのタスクは、すぐ始まる');

// 3. まだ送っていないタスクがある子も、まとめて許可で登録される
const B = await open('kid2'); await B.f().waitForSelector('#ptext'); await B.f().fill('#ptext', '宝箱を置く'); await B.f().press('#ptext', 'Enter'); await B.f().fill('#ptext', '背景を海にする');
await post('plan', { action: 'passAll' }, T); await B.f().waitForSelector('.bar', { timeout: 9000 }); await B.p.waitForTimeout(1200);
let k = await kid('kid2'); ok(k.tasks.map((x) => x.t).join() === '宝箱を置く,背景を海にする' && k.gate === 'work', 'まとめて許可：書きかけのタスクも登録される（' + k.tasks.map((x) => x.t) + '）');
ok(!(await full(B)), 'そのまま使える');

// 4. AI が返事をしない → 15秒以内に先生の許可待ち → まとめて許可
await post('plan', { action: 'reset', id: 'kid3' }, T);
globalThis.fetch = (url, o) => (String(url).includes('anthropic') ? new Promise((_, no) => { if (o.signal) o.signal.addEventListener('abort', () => no(new Error('timeout'))); }) : goAi(url, o));
const C = await open('kid3'); await C.f().waitForSelector('#ptext'); await C.f().fill('#ptext', '迷路のゴールを作る'); let t0 = Date.now(); await C.f().click('[data-a=submit]');
await C.f().waitForFunction(() => /もう少しまってね/.test((document.querySelector('[data-a=submit]') || {}).textContent || ''), null, { timeout: 8000 }); ok(true, '5秒たつと「もう少しまってね」');
await C.f().waitForSelector('[data-a=unwait]', { timeout: 20000 }); ok(Date.now() - t0 < 17000, 'AI が返事をしないと、先生の許可待ち（' + Math.round((Date.now() - t0) / 1000) + '秒）'); await C.p.screenshot({ path: OUT + 's1-wait.png' });
const today = await post('plan', { action: 'today' }, T); ok(today.aiDown > 0, '先生の画面に、AI が止まっていることが出る');
// 許可待ちのまま、閉じて開き直す
await C.p.close(); C.p = await C.ctx.newPage(); C.f = () => C.p.frames().find((x) => x.url().includes('/lock/')); await C.p.goto('https://scratch.mit.edu/projects/1/editor'); await C.f().waitForSelector('[data-a=unwait]'); ok(/いまAIとつながらない/.test(await C.f().textContent('#plan')), '許可待ちのとちゅうで開き直しても、つづきから');
t0 = Date.now(); const r = await post('plan', { action: 'passAll' }, T); await C.f().waitForSelector('.bar', { timeout: 9000 }); ok(r.made === 1 && /迷路のゴールを作る/.test(await C.f().textContent('.cur')), 'まとめて許可で、書いたタスクつきで始まる（' + Math.round((Date.now() - t0) / 100) / 10 + '秒）');
// 作業中の変更は止めない
if (!(await C.f().locator('[data-a=edit]').count())) await C.f().click('[data-a=fold]');
await C.f().click('[data-a=edit]'); await C.f().fill('#ptext', '敵を2体出す'); await C.f().press('#ptext', 'Enter'); await C.f().click('[data-a=submit]'); await C.f().waitForSelector('.bar', { timeout: 20000 }); await C.p.waitForTimeout(200);
ok(/確認|変えておいたよ/.test(await C.f().textContent('.bar')) && (await kid('kid3')).unchecked && (await kid('kid3')).tasks.length === 2, 'AI が止まっていても、作業中の変更はできる');
globalThis.fetch = goAi;

// 5. 登録のとちゅうで、サーバーが落ちる → 使えるようにする → もどったら自分で送り直す
await post('plan', { action: 'reset', id: 'kid4' }, T);
const E = await open('kid4'); await E.f().waitForSelector('#ptext'); await E.f().click('.tap .chip >> nth=0');
await E.ctx.route('**/api/plan', (x) => x.fulfill({ status: 500, contentType: 'text/html', body: 'error' }));
await E.f().click('[data-a=submit]'); await E.f().waitForSelector('.bar', { timeout: 20000 }); await E.p.waitForTimeout(300); await E.p.screenshot({ path: OUT + 's2-free.png' });
ok(!(await full(E)) && /登録なしで使える/.test(await E.f().textContent('.bar')), 'サーバーが落ちたら、止めずに使えるようにする');
await E.p.mouse.click(700, 600); await E.p.keyboard.press('b'); ok(await E.p.evaluate(() => window.__keys) >= 1, 'Scratch にキーが伝わる');
await E.ctx.unroute('**/api/plan'); await E.f().waitForFunction(() => /1/.test((document.querySelector('.cnt') || {}).textContent || ''), null, { timeout: 20000 });
k = await kid('kid4'); ok(k.tasks.length === 1 && k.gate === 'work', 'つながると、書いてあったタスクを自分で登録する');

// 6. 確認のとちゅう・聞き返しのとちゅうで開き直す（ほかの PC でも）
await post('plan', { action: 'reset', id: 'kid4' }, T); await E.p.reload(); await E.f().waitForSelector('#ptext'); await E.f().fill('#ptext', 'がんばる'); await E.f().click('[data-a=submit]'); await E.f().waitForSelector('.chk.ng'); await E.p.screenshot({ path: OUT + 's3-vague.png' });
ok(await E.f().locator('.chk.ng [data-a=pick]').count() === 3, '「がんばる」は聞き返して、案を3つ出す');
await E.p.reload(); await E.f().waitForSelector('.chk.ng'); ok(true, '聞き返しのとちゅうで開き直しても、つづきから');
const F = await open('kid4', 1280); await F.f().waitForSelector('.chk.ng'); await F.f().click('.chk.ng [data-a=pick] >> nth=0'); await F.f().click('[data-a=start]'); await F.f().waitForSelector('.bar'); await E.f().waitForSelector('.bar', { timeout: 9000 }); ok(true, 'ほかの PC で始めると、もとの画面も始まる');
// 7. OFF にもどす
await post('plan', { action: 'setOn', on: false }, T); await E.p.reload(); await E.p.waitForTimeout(1200); ok(!(await shown(E)), 'OFF にすると、すぐ使わなくなる');
ok(!errs.length, 'エラーなし ' + errs.join(' | '));
await H.b.close(); console.log(bad ? 'NG ' + bad : 'すべてOK'); process.exit(bad ? 1 : 0);
