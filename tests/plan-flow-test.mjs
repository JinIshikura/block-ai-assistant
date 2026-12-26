// 今日やること：生徒の画面（登録・聞き返し・バー・途中の質問・ふり返り・カード）と先生の画面の通しテスト
//  PLAYWRIGHT=… node --experimental-sqlite --no-warnings tests/plan-flow-test.mjs （画面の写真は OUT のフォルダに出る）
const OUT = (process.env.OUT || '/tmp') + '/';
import { boot } from './plan-browser.mjs';
const H = await boot(); let bad = 0;
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) bad++; };
const post = async (n, b, t) => (await H.api[n].onRequestPost({ request: new Request('https://block-ai-assistant.pages.dev/api/' + n, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, t ? { authorization: 'Bearer ' + t } : {}), body: JSON.stringify(b) }), env: H.env })).json();
const T = (await post('auth', { action: 'login', id: 'sensei', password: 'pw-123456' })).token;
await post('plan', { action: 'setOn', on: true }, T);
await post('auth', { action: 'create', students: [{ id: 'kid1', name: 'たろう', password: 'abc123' }, { id: 'kid2', name: 'はなこ', password: 'abc123' }, { id: 'kid3', name: 'じろう', password: 'abc123' }] }, T);
// パスワード変更ずみにする
for (const k of ['kid1', 'kid2', 'kid3']) { const u = JSON.parse(H.kv.get('u:' + k)); u.mustChange = false; H.kv.set('u:' + k, JSON.stringify(u)); }
// 前回（12/20）の記録
const { planDb } = await import('../lib/plan.js'); const D = await planDb(H.env);
await D.prepare('INSERT INTO plans (sid, date, data, ver, at) VALUES (?,?,?,1,0)').bind('kid1', '2026-12-20', JSON.stringify({ gate: 'work', tasks: [{ id: 1, t: 'ボスの絵を用意する', done: true }, { id: 2, t: '10点でボスが出る', done: false }, { id: 3, t: '5回当てるとボスが消える', done: false }], n: 3, end: { at: 1, reason: '時間が足りない', next: '10点でボスが出る' } })).run();
await D.prepare('INSERT INTO plan_pics (sid,date,img,at) VALUES (?,?,?,0)').bind('kid1', '2026-12-20', 'data:image/jpeg;base64,' + '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP//Z').run();
const ctx = await H.mk(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('https://scratch.mit.edu/projects/1/editor'); await p.waitForTimeout(700);
const f = () => p.frames().find((x) => x.url().includes('/lock/'));
await f().fill('[name=uid]', 'kid1'); await f().fill('.f-login [name=password]', 'abc123'); await f().click('.f-login .go');
await f().waitForSelector('#plan h1'); await p.waitForTimeout(200);
ok(/今日やること/.test(await f().textContent('#plan')) && /「ボスの絵を用意する」までできたよ/.test(await f().textContent('.recap')), 'ログインすると、あらすじつきの登録画面');
ok(await f().inputValue('[data-k=li0]') === '10点でボスが出る', '前回えらんだ1つ目が入っている');
await p.keyboard.press('a'); ok(await p.evaluate(() => window.__keys) === 0, 'Scratchにキーが伝わらない');
await f().click('[data-t="5回当てるとボスが消える"]');
await f().fill('#ptext', 'ボスをかっこよくする'); await f().press('#ptext', 'Enter');
ok(await f().locator('.item').count() === 3, 'おすだけ・Enterで足せる');
await p.screenshot({ path: OUT + 'p1-list.png' });
await p.reload(); await f().waitForSelector('#plan h1'); ok(await f().locator('.item').count() === 3, '読みこみ直しても、書いたものが残る');
await f().click('[data-a=submit]'); await p.waitForTimeout(80); ok(/AIが見ているよ/.test(await f().textContent('[data-a=submit]')), '確認中の表示');
await f().waitForSelector('.chk.ng'); await p.screenshot({ path: OUT + 'p2-check.png' });
ok(await f().locator('.chk').count() === 3 && await f().locator('.chk.ng').count() === 1, 'だめなものだけ聞き返す');
await f().click('.chk.ng .vio >> nth=1'); await f().waitForSelector('[data-a=start]'); await f().click('[data-a=start]');
await f().waitForSelector('.bar'); await p.waitForTimeout(400); await p.screenshot({ path: OUT + 'p3-work.png' });
let box = await p.locator('#blockai-lock').boundingBox(); console.log('  バー', box);
ok(box.width === 340 && box.height > 150 && box.height < 420, '小さいバーになる');
await p.mouse.click(700, 600); await p.keyboard.press('b'); ok(await p.evaluate(() => window.__keys) >= 1, 'Scratchを使える');
await p.evaluate(() => { window.__sig = 'B'; });
await f().click('.tk >> nth=0'); await f().click('.tk >> nth=1'); await p.waitForTimeout(900);
let t = await post('plan', { action: 'today' }, T); let k = t.students.find((x) => x.id === 'kid1');
ok(k.tasks.filter((x) => x.done).length === 2 && !k.tasks[0].same && k.tasks[1].same, '続けてチェックしても取りこぼさない。変わっていない作品は先生にわかる');
ok((await D.prepare('SELECT date FROM plan_pics WHERE sid=?').bind('kid1').first()).date === '2027-01-17', '作品の絵が残る');
// 小さくする・動かす
await f().click('[data-a=fold]'); await p.waitForTimeout(200); box = await p.locator('#blockai-lock').boundingBox(); ok(box.height < 60, '小さくできる ' + box.height); await p.screenshot({ path: OUT + 'p4-pill.png' });
await p.mouse.move(box.x + 120, box.y + 20); await p.mouse.down(); await p.mouse.move(box.x + 320, box.y + 320, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(200);
const b2 = await p.locator('#blockai-lock').boundingBox(); ok(Math.abs(b2.x - box.x - 200) < 12 && Math.abs(b2.y - box.y - 300) < 12, 'つかんで動かせる ' + [b2.x - box.x, b2.y - box.y]);
await p.reload(); await f().waitForSelector('.bar'); await p.waitForTimeout(400); const b3 = await p.locator('#blockai-lock').boundingBox(); ok(Math.abs(b3.x - b2.x) < 3 && b3.height < 60, '読みこみ直すと、すぐ使えて、場所も覚えている');
// 途中の質問
H.setTime('2027-01-17T14:46:00'); await f().evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await f().waitForSelector('.ask', { timeout: 9000 }); await p.waitForTimeout(300); await p.screenshot({ path: OUT + 'p5-mid.png' });
ok(/いま、どんな感じ/.test(await f().textContent('.ask')), '14:45 をすぎると、バーで聞く（画面は止めない）');
await f().click('[data-a=mid][data-v=stuck]'); await f().waitForSelector('[data-a=call]'); await f().click('[data-a=call]'); await p.waitForTimeout(300);
t = await post('plan', { action: 'today' }, T); ok(t.students.find((x) => x.id === 'kid1').help > 0, 'つまった → 先生を呼ぶ');
await f().click('[data-a=edit]'); await f().waitForSelector('.item'); await f().fill('#ptext', '背景を宇宙にする'); await f().press('#ptext', 'Enter'); await f().click('[data-a=submit]'); await f().waitForSelector('.bar'); await p.waitForTimeout(300);
ok(/2 \/ 4/.test(await f().textContent('.cnt')), '作業中に足せる');
// 終わり
H.setTime('2027-01-17T16:16:00'); await f().evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await f().waitForSelector('[data-a=toend].vio', { timeout: 9000 }); await f().click('[data-a=toend].vio'); await f().waitForSelector('[data-a=finish]'); await p.waitForTimeout(200); await p.screenshot({ path: OUT + 'p6-end.png' });
await f().click('[data-a=finish]'); ok(/理由/.test(await f().textContent('.err')), '理由をえらぶ');
await f().click('[data-v="むずかしい"]'); await f().click('[data-a=next] >> nth=1'); await f().click('[data-a=finish]'); await f().waitForSelector('.done'); await p.waitForTimeout(300); await p.screenshot({ path: OUT + 'p7-card.png' });
ok(/4つのうち2つできた/.test(await f().textContent('.done')) && /背景を宇宙にする/.test(await f().textContent('.done')), 'カード');
await f().click('[data-a=backwork]'); await p.waitForTimeout(300); ok((await p.locator('#blockai-lock').boundingBox()).height < 60, '作品にもどれる');
// 先生の許可（2人目）
H.setTime('2027-01-17T13:20:00');
const c2 = await H.mk(1280, 720); const q = await c2.newPage(); q.on('pageerror', (e) => errs.push(String(e)));
await q.goto('https://scratch.mit.edu/projects/2/editor'); await q.waitForTimeout(600); const g = () => q.frames().find((x) => x.url().includes('/lock/'));
await g().fill('[name=uid]', 'kid2'); await g().fill('.f-login [name=password]', 'abc123'); await g().click('.f-login .go'); await g().waitForSelector('#ptext'); await g().fill('#ptext', 'ゲームをおもしろくする'); await g().click('[data-a=submit]'); await g().waitForSelector('.chk.ng');
await g().fill('.chk.ng input', '全部かっこよくする'); await g().click('[data-a=redo]'); await q.waitForTimeout(900); ok(/いっしょに決めよう/.test(await g().textContent('.chk.ng')) && await g().locator('.chk.ng input').count() === 0, '2回目は3案だけ');
await g().click('[data-a=wait]'); await q.waitForTimeout(300); await q.screenshot({ path: OUT + 'p8-wait.png' });
const c3 = await H.mk(1280, 900); const w = await c3.newPage(); w.on('pageerror', (e) => errs.push('T ' + e)); await w.goto('https://block-ai-assistant.pages.dev/teacher/'); await w.fill('.loginf [name=uid]', 'sensei'); await w.fill('.loginf [name=password]', 'pw-123456'); await w.click('.loginf button'); await w.waitForSelector('.prow'); await w.waitForTimeout(500);
await w.locator('.plans').screenshot({ path: OUT + 'p9-teacher.png' });
await w.click('.prow.wait [data-p=ok]'); await g().waitForSelector('.bar', { timeout: 8000 }); ok(/先生がOKしたよ/.test(await g().textContent('.bar')), '先生がOKすると、生徒の画面が自動で始まる');
await w.click('.prow [data-p=hist] >> nth=0'); await w.waitForTimeout(500); ok(/12月20日|1月17日/.test(await w.textContent('.phist:not(.hidden)')), '先生：これまでの記録');
w.once('dialog', (d) => d.accept()); await w.click('.ppass'); await w.waitForTimeout(500); ok(/1人を許可しました/.test(await w.textContent('.pnote')), '先生：まとめて通す'); await w.click('.pundo'); await w.waitForTimeout(500);
// 先生が開いたとき・教室の時間の外
const c4 = await H.mk(); const v = await c4.newPage(); await v.goto('https://scratch.mit.edu/projects/3/editor'); await v.waitForTimeout(600); const h = v.frames().find((x) => x.url().includes('/lock/')); await h.fill('[name=uid]', 'sensei'); await h.fill('.f-login [name=password]', 'pw-123456'); await h.click('.f-login .go'); await v.waitForTimeout(600); ok(await v.locator('#blockai-lock').count() === 0, '先生には出ない');
H.setTime('2027-01-18T10:00:00'); await q.reload(); await q.waitForTimeout(900); ok(await q.locator('#blockai-lock').count() === 0, '教室の日でなければ、ログインだけで使える');
ok(!errs.length, 'エラーなし ' + errs.join(' | '));
await H.b.close(); console.log(bad ? 'NG ' + bad : 'すべてOK'); process.exit(bad ? 1 : 0);
