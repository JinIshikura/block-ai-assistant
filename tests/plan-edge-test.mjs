// 今日やること：学習用のタブ・AIの画面・答えないとき・サーバーにつながらないときのテスト
//  PLAYWRIGHT=… node --experimental-sqlite --no-warnings tests/plan-edge-test.mjs （1分半くらいかかる）
const OUT = (process.env.OUT || '/tmp') + '/';
import { boot } from './plan-browser.mjs';
const H = await boot(); let bad = 0;
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) bad++; };
const post = async (n, b, t) => (await H.api[n].onRequestPost({ request: new Request('https://block-ai-assistant.pages.dev/api/' + n, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, t ? { authorization: 'Bearer ' + t } : {}), body: JSON.stringify(b) }), env: H.env })).json();
const T = (await post('auth', { action: 'login', id: 'sensei', password: 'pw-123456' })).token; await post('auth', { action: 'list' }, T);
const u = JSON.parse(H.kv.get('u:sim01')); const pw = u.init; u.mustChange = false; H.kv.set('u:sim01', JSON.stringify(u));
H.setTime('2027-01-20T20:00:00');
const ctx = await H.mk(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('https://scratch.mit.edu/projects/1/editor'); await p.waitForTimeout(700); const fr = (x) => x.frames().find((y) => y.url().includes('/lock/'));
await fr(p).fill('[name=uid]', 'sim01'); await fr(p).fill('.f-login [name=password]', pw); await fr(p).click('.f-login .go'); await fr(p).waitForSelector('.item, .empty');
ok(await fr(p).locator('.empty').count() === 1 && await fr(p).locator('.recap').count() === 0, 'はじめての日は、空の一覧から（シミュレーション用の生徒・教室の時間の外）'); await p.screenshot({ path: OUT + 'p10-first.png' });
await fr(p).click('[data-t^=Python]'); await fr(p).click('[data-a=submit]'); await fr(p).waitForSelector('.bar'); ok(true, '学習だけなら、2回おすだけで始まる');
// 学習用のタブ
const l = await ctx.newPage(); await l.goto('https://scratch.mit.edu/projects/9/editor#blockai=learn'); await fr(l) && 0; await l.waitForTimeout(900); await l.evaluate(() => { const i = document.createElement('iframe'); i.src = 'https://block-ai-assistant.pages.dev/app/'; i.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;border:0;z-index:2147483000'; document.documentElement.appendChild(i); }); await l.waitForTimeout(1500);
const lb = await l.locator('#blockai-lock').boundingBox(); ok(lb && lb.y < 10 && lb.x > 500 && lb.height < 60, '学習用のタブでは、上の帯のまん中'); 
await fr(l).click('[data-a=fold]'); await fr(l).click('.tk'); await p.waitForTimeout(900); ok(/全部できた/.test(await fr(p).textContent('.cur')), 'ほかのタブにもすぐ伝わる');
await fr(l).click('.tk'); await l.waitForTimeout(800); await l.close();
// AI の画面
await p.evaluate(() => { const i = document.createElement('iframe'); i.id = 'appf'; i.src = 'https://block-ai-assistant.pages.dev/app/'; document.documentElement.appendChild(i); }); await p.waitForTimeout(1300); ok(!(await p.locator('#blockai-lock').isVisible()), 'AIの画面を開いているあいだは、バーをしまう');
await p.evaluate(() => document.getElementById('appf').remove()); await p.waitForTimeout(1300); ok(await p.locator('#blockai-lock').isVisible(), '閉じると、またバーが出る');
await p.evaluate(() => history.pushState({}, '', '/projects/1/')); await p.waitForTimeout(1300); ok(!(await p.locator('#blockai-lock').isVisible()), '作品のページ（エディターの外）では、しまう'); await p.evaluate(() => history.pushState({}, '', '/projects/1/editor')); await p.waitForTimeout(1300);
// 答えないとき
H.setTime('2027-01-20T20:04:00'); await fr(p).evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await fr(p).waitForSelector('.ask', { timeout: 9000 }); ok((await p.locator('#blockai-lock').boundingBox()).width === 340, '3分後に質問（止めない）');
await fr(p).waitForSelector('.full h1', { timeout: 80000 }); await p.waitForTimeout(200); await p.screenshot({ path: OUT + 'p11-force.png' }); ok((await p.locator('#blockai-lock').boundingBox()).width > 1000, '答えないと、画面が止まる');
await fr(p).click('[data-v=go]'); await p.waitForTimeout(500); ok((await p.locator('#blockai-lock').boundingBox()).width === 340, '答えるとすぐもどる');
// サーバーにつながらないとき
await ctx.route('**/api/plan', (r) => r.abort()); await p.reload(); await p.waitForTimeout(1500); ok(!(await p.locator('#blockai-lock').isVisible()), 'サーバーの調子が悪いときは、止めない'); await ctx.unroute('**/api/plan');
// 古い lock.js がのこっているとき（10分のあいだ）
await p.route('**/bridge/lock.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `(()=>{const w=document.createElement('div');w.id='blockai-lock';w.style.cssText='position:fixed;inset:0';const f=document.createElement('iframe');f.src='https://block-ai-assistant.pages.dev/lock/';f.style.cssText='width:100%;height:100%';w.appendChild(f);document.documentElement.appendChild(w);addEventListener('message',(e)=>{if(e.data.kind==='bai-unlock')w.remove()})})()` })); await p.reload(); await p.waitForTimeout(3000); ok(await p.locator('#blockai-lock').count() === 0, '古い本体のときは、ログインだけで外れる');
ok(!errs.length, 'エラーなし ' + errs.join(' | '));
await H.b.close(); console.log(bad ? 'NG ' + bad : 'すべてOK'); process.exit(0);
