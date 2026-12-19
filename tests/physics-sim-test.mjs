// 物理（重力）のブロックの動きのテスト：本物の scratch-vm と scratch-render（ヘッドレスの Chrome）で、
//  落下・はねかえり・まさつ・坂・かべ・押し合い（重さ）・つみかさね・回転・クローンを確かめる
//  node tests/physics-sim-test.mjs [名前のはじめ ...]（例：push rot）
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const NM = '/home/claude/testenv/node_modules';
const D = '/home/claude/block-ai-assistant/tests/physics';
const R = '/home/claude/block-ai-assistant/';
const files = {
  '/lib/scratch-vm.js': NM + '/scratch-vm/dist/web/scratch-vm.js',
  '/lib/scratch-render.js': NM + '/scratch-render/dist/web/scratch-render.js',
  '/lib/scratch-storage.js': NM + '/scratch-storage/dist/web/scratch-storage.js',
  '/physics-engine.js': process.env.ENGINE || (R + 'public/bridge/physics-engine.js'),
  '/page.html': D + '/page.html',
  '/turbo.js': R + 'public/bridge/turbo.js',
  '/perf.js': R + 'public/bridge/perf.js'
};
const SV = JSON.parse(fs.readFileSync(D + '/svgs.json', 'utf8'));
const WANT = process.argv.slice(2);
const want = (k) => !WANT.length || WANT.some((w) => k.startsWith(w));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
await p.route('http://t.local/**', async (r) => {
  const u = new URL(r.request().url());
  if (/\/chunks\//.test(u.pathname)) return r.fulfill({ path: NM + '/scratch-storage/dist/web/chunks/' + u.pathname.split('/').pop(), contentType: 'text/javascript' });
  if (files[u.pathname]) return r.fulfill({ path: files[u.pathname], contentType: u.pathname.endsWith('.html') ? 'text/html' : 'text/javascript' });
  if (u.pathname.startsWith('/asset/')) {
    const md = u.pathname.slice(7).replace(/\.svg$/, '');
    const key = Object.keys(SV.md5).find((k) => SV.md5[k] === md);
    return r.fulfill({ body: key ? SV.svg[key] : '', contentType: 'image/svg+xml' });
  }
  return r.fulfill({ status: 404, body: 'nf' });
});
const qs = [process.env.TURBO ? 'turbo=' + process.env.TURBO : '', process.env.TOUCH ? 'touch=1' : ''].filter(Boolean).join('&');
await p.goto('http://t.local/page.html' + (qs ? '?' + qs : ''));
await p.waitForFunction(() => window.ready);

const results = {};
let fails = 0;
async function run(name, src) {
  if (!want(name)) return null;
  const r = await p.evaluate(src);
  results[name] = r;
  return r;
}
const last = (r, k) => r.trace[r.trace.length - 1][k];
const at = (r, k, f) => r.trace[f][k];
const ser = (r, k) => r.trace.map((row) => row[k]);
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'OK  ' : 'NG  ') + msg); };
const ground = "{ name: '地面', svg: 'ground', x: 0, y: -160 }";
const T = "[{type:'sprite',name:'地面'},{type:'sprite',name:'坂'},{type:'sprite',name:'かべ'},{type:'sprite',name:'台'},{type:'edge'}]";
const TT = (...names) => "[{type:'sprite',name:'地面'},{type:'sprite',name:'かべ'},{type:'sprite',name:'台'},{type:'edge'}" + names.map((n) => ",{type:'sprite',name:'" + n + "'}").join('') + ']';
const mod90 = (d) => { const m = ((d % 90) + 90) % 90; return Math.min(m, 90 - m); };

// ===== 1. 落下と着地 =====
let r = await run('fall', `runScenario({ frames: 60, sprites: [ ${ground}, { name: 'ボール', svg: 'ball', x: 0, y: 100, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'ボール');
  const land = tr.findIndex((s) => +s.g === 1);
  const rest = tr.slice(40).map((s) => s.y);
  ok(land > 15 && land < 28, '落下：約0.7秒で着地（' + land + 'コマ目、計算では約21コマ）');
  ok(Math.abs(last(r, 'ボール').y - -121) <= 2, '着地の高さ：地面(上端 y=-140)の上にのる（y=' + last(r, 'ボール').y + '）');
  ok(Math.max(...rest) - Math.min(...rest) <= 1, '止まったあと、ガタガタしない（ゆれ ' + (Math.max(...rest) - Math.min(...rest)).toFixed(2) + 'px）');
  ok(last(r, 'ボール').hit === '地面', 'ぶつかった相手がわかる（' + last(r, 'ボール').hit + '）');
  console.log('    1コマの最大時間', r.maxStepMs.toFixed(2), 'ms / ブロック数', JSON.stringify(r.blocks), '（影をのぞく', JSON.stringify(r.real), '）');
}
// ===== 2. はねかえり =====
r = await run('bounce', `runScenario({ frames: 320, sprites: [ ${ground}, { name: 'ボール', svg: 'ball', x: 0, y: 100, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0.8 }, targets: ${T} } } ] })`);
if (r) {
  const ys = r.trace.map((row) => row['ボール'].y);
  const peaks = [];
  for (let i = 1; i < ys.length - 1; i++) if (ys[i] > ys[i - 1] && ys[i] >= ys[i + 1] && ys[i] > -115) peaks.push(+ys[i].toFixed(1));
  ok(peaks.length >= 3 && peaks.every((v, i) => i === 0 || v < peaks[i - 1]), 'はねかえり0.8：だんだん低くはねる（山の高さ ' + peaks.join(', ') + '）');
  ok(+last(r, 'ボール').g === 1 && Math.abs(last(r, 'ボール').y - -121) <= 2, 'はねかえり0.8：最後は止まる');
  const h1 = peaks[0] - -121, h0 = 100 - -121;
  ok(Math.abs(h1 / h0 - 0.64) < 0.12, '1回目の高さ ≒ はねかえり² × 落ちた高さ（' + (h1 / h0).toFixed(2) + '、理論 0.64）');
}
// ===== 3. まさつ（すべりやすさ） =====
for (const [slip, label] of [[0, 'ゴム(すべりやすさ0)'], [0.5, '木(0.5)'], [0.95, '氷(0.95)']]) {
  r = await run('fric' + slip, `runScenario({ frames: 120, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: -200, y: -119, physics: { settings: { gravity: 1, slip: ${slip}, bounce: 0 }, targets: ${T} }, kid: (t, ids) => kidSetVelocityAfter(t, ids, 6, 10, 0) } ] })`);
  if (!r) continue;
  const tr = ser(r, 'はこ');
  const dist = tr[tr.length - 1].x - -200;
  const theory = slip >= 0.95 ? 1000 : 100 / (2 * (1 - slip));
  console.log('    ' + label + '：すべった距離 ' + dist.toFixed(1) + 'px（クーロン摩擦の理論 ' + (slip >= 0.95 ? '端まで' : theory.toFixed(0) + 'px') + '）');
  results['fric' + slip].dist = dist;
}
if (results.fric0 && results['fric0.5'] && results['fric0.95']) {
  ok(results.fric0.dist < results['fric0.5'].dist && results['fric0.5'].dist < results['fric0.95'].dist, 'すべりやすいほど遠くまですべる');
  ok(Math.abs(results.fric0.dist - 50) < 15, 'ゴム：理論（約50px）に近い');
}
// ===== 4. 坂 =====
const slope = "{ name: '坂', svg: 'slope26', x: -40, y: -40 }";
r = await run('rollball', `runScenario({ frames: 90, sprites: [ ${ground}, ${slope}, { name: 'ボール', svg: 'ball', x: -180, y: 60, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'ボール');
  ok(tr[tr.length - 1].x > -60, 'ボール（回転する）：坂を右へ転がり落ちる（x ' + tr[25].x + ' → ' + tr[tr.length - 1].x + '）');
  const dirs = new Set(tr.map((s) => Math.round(s.d / 30)));
  ok(dirs.size > 3, 'ボール：転がりながら回る（向き ' + tr[30].d + ' → ' + tr[60].d + '）');
  const rollOk = tr.slice(30).filter((s) => +s.g > 0 && Math.abs(+s.vx) > 1 && Math.abs(+s.w - (+s.vx) * 57.3 / 19) < 0.5).length;
  ok(rollOk > 20, 'ボール（まる）：すべらずに転がる（回る速さ ≒ 速さ÷半径、' + rollOk + 'コマ）');
}
r = await run('boxrubber', `runScenario({ frames: 90, sprites: [ ${ground}, ${slope}, { name: 'はこ', svg: 'box', x: -160, y: 60, physics: { settings: { gravity: 1, slip: 0, bounce: 0 }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  const landed = tr.findIndex((s) => +s.g === 1);
  const moved = Math.abs(tr[tr.length - 1].x - tr[Math.min(landed + 5, tr.length - 1)].x);
  ok(landed > 0 && moved < 4, 'はこ（ゴム）：26°の坂でも止まる（静止摩擦。着地後の移動 ' + moved.toFixed(1) + 'px）');
}
r = await run('boxice', `runScenario({ frames: 90, sprites: [ ${ground}, ${slope}, { name: 'はこ', svg: 'box', x: -160, y: 60, physics: { settings: { gravity: 1, slip: 0.95, bounce: 0 }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  ok(tr[tr.length - 1].x > -40, 'はこ（氷）：坂をすべり落ちる（x → ' + tr[tr.length - 1].x + '）');
}
// ===== 5. かべ（速くてもすり抜けない） =====
r = await run('wall', `runScenario({ frames: 40, sprites: [ ${ground}, { name: 'かべ', svg: 'wall', x: 120, y: 0 }, { name: 'ボール', svg: 'ball', x: -150, y: -121, physics: { settings: { gravity: 1, slip: 0.95, bounce: 0 }, targets: ${T} }, kid: (t, ids) => kidSetVelocityAfter(t, ids, 3, 25, 0) } ] })`);
if (r) {
  const x = last(r, 'ボール').x;
  ok(x < 110 && x > 85, '速さ25でも、かべ(x=110)の手前で止まる（x=' + x + '）');
  ok(last(r, 'ボール').hit === 'かべ', 'かべにぶつかったとわかる');
}
// ===== 6. 当たる相手をえらばないと、すりぬける =====
r = await run('pass', `runScenario({ frames: 60, sprites: [ ${ground}, { name: 'ボール', svg: 'ball', x: 0, y: 100, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: [{type:'edge'}] } } ] })`);
if (r) {
  const y = last(r, 'ボール').y;
  ok(y < -135, '地面をえらばないと、すりぬけてステージのはしで止まる（y=' + y + '）');
}
// ===== 7. 重力の強さ（月） =====
r = await run('moon', `runScenario({ frames: 120, sprites: [ ${ground}, { name: 'ボール', svg: 'ball', x: 0, y: 100, physics: { settings: { gravity: 0.17, slip: 0.5, bounce: 0 }, targets: ${T} } } ] })`);
if (r) {
  const land = r.trace.findIndex((row) => +row['ボール'].g === 1);
  ok(land > 45, '月（重力0.17）：地球よりゆっくり落ちる（' + land + 'コマ、理論 約51コマ）');
}

// ===== 8. 押し合い（重さ） =====
// 8a. 同じ重さ・はねかえり1 → ニュートンのゆりかご（ぶつかった方が止まり、相手が同じ速さで進む）
const ballAt = (name, x, set, targets, kid) => `{ name: '${name}', svg: 'ball', x: ${x}, y: -121, physics: { settings: ${set}, targets: ${targets} }${kid ? ', kid: ' + kid : ''} }`;
r = await run('push-elastic', `runScenario({ frames: 50, sprites: [ ${ground},
  ${ballAt('A', -150, "{ gravity: 1, slip: 1, bounce: 1, mass: 1 }", TT('B'), '(t, ids) => kidSetVelocityAfter(t, ids, 3, 8, 0)')},
  ${ballAt('B', 0, "{ gravity: 1, slip: 1, bounce: 1, mass: 1 }", TT('A'))} ] })`);
if (r) {
  const a = at(r, 'A', 34), bb = at(r, 'B', 34);
  ok(Math.abs(+a.vx) < 1.5 && Math.abs(+bb.vx - 8) < 1.5, '同じ重さ・はねかえり1：ぶつかった方が止まり、相手が同じ速さで進む（A ' + (+a.vx).toFixed(2) + '、B ' + (+bb.vx).toFixed(2) + '）');
  ok(Math.abs(+a.vx + +bb.vx - 8) < 0.6, '運動量が保存される（重さ×速さの合計 ' + (+a.vx + +bb.vx).toFixed(2) + '、はじめ 8）');
}
// 8b. 同じ重さ・はねかえり0 → いっしょに半分の速さ
r = await run('push-inelastic', `runScenario({ frames: 50, sprites: [ ${ground},
  ${ballAt('A', -150, "{ gravity: 1, slip: 1, bounce: 0, mass: 1 }", TT('B'), '(t, ids) => kidSetVelocityAfter(t, ids, 3, 8, 0)')},
  ${ballAt('B', 0, "{ gravity: 1, slip: 1, bounce: 0, mass: 1 }", TT('A'))} ] })`);
if (r) {
  const a = at(r, 'A', 34), bb = at(r, 'B', 34);
  ok(Math.abs(+a.vx - 4) < 1 && Math.abs(+bb.vx - 4) < 1, 'はねかえり0：くっついて半分の速さ4で進む（A ' + (+a.vx).toFixed(2) + '、B ' + (+bb.vx).toFixed(2) + '）');
}
// 8c. 重さ1が重さ4にぶつかる → 1.6（= 8×1÷5）
r = await run('push-heavy', `runScenario({ frames: 50, sprites: [ ${ground},
  ${ballAt('A', -150, "{ gravity: 1, slip: 1, bounce: 0, mass: 1 }", TT('B'), '(t, ids) => kidSetVelocityAfter(t, ids, 3, 8, 0)')},
  ${ballAt('B', 0, "{ gravity: 1, slip: 1, bounce: 0, mass: 4 }", TT('A'))} ] })`);
if (r) {
  const bb = at(r, 'B', 34), a = at(r, 'A', 34);
  ok(Math.abs(+bb.vx - 1.6) < 0.5, '重さ4の相手は、ゆっくり動く（B ' + (+bb.vx).toFixed(2) + '、理論 1.6）');
  ok(Math.abs(+a.vx + 4 * +bb.vx - 8) < 1, '運動量が保存される（' + (+a.vx + 4 * +bb.vx).toFixed(2) + '、はじめ 8）');
}
// 8d. プレイヤーが歩いてはこを押す（重いはこほど、押しにくい）
const walker = (targets) => `{ name: 'プレイヤー', svg: 'player', x: -150, y: -114, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: 1 }, targets: ${targets} }, kid: (t, ids) => kidScript(t, ids, [['repeat', 3, []], ['forever', [['call', 'setV', [3, {v: '🤖物理_速さy'}]]]]]) }`;
for (const m of [1, 4]) {
  r = await run('push-walk' + m, `runScenario({ frames: 90, sprites: [ ${ground}, ${walker(TT('はこ'))},
    { name: 'はこ', svg: 'box', x: -60, y: -119, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: ${m} }, targets: ${TT('プレイヤー')} } } ] })`);
  if (!r) continue;
  results['push-walk' + m].moved = last(r, 'はこ').x - -60;
  console.log('    重さ' + m + 'のはこ：押されて動いた距離 ' + results['push-walk' + m].moved.toFixed(1) + 'px（プレイヤー x=' + last(r, 'プレイヤー').x + '）');
}
if (results['push-walk1'] && results['push-walk4']) {
  ok(results['push-walk1'].moved > 60, '重さ1のはこは、歩いて押せる（' + results['push-walk1'].moved.toFixed(0) + 'px）');
  ok(results['push-walk4'].moved < results['push-walk1'].moved * 0.5, '重さ4のはこは、押しにくい（' + results['push-walk4'].moved.toFixed(0) + 'px）');
  const tr = ser(results['push-walk1'], 'はこ'), pl = ser(results['push-walk1'], 'プレイヤー');
  const gap = tr.map((s, i) => s.x - pl[i].x).slice(40);
  ok(Math.min(...gap) > 30, 'プレイヤーは、はこにめりこまない（中心のきょり 最小 ' + Math.min(...gap).toFixed(1) + 'px）');
}
// 8e. つみかさね：はこの上にはこを落とす → のる。ゆれない
r = await run('stack', `runScenario({ frames: 90, sprites: [ ${ground},
  { name: 'したのはこ', svg: 'box', x: 0, y: -119, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: ${TT('うえのはこ')} } },
  { name: 'うえのはこ', svg: 'box', x: 5, y: 60, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: ${TT('したのはこ')} } } ] })`);
if (r) {
  const top = ser(r, 'うえのはこ'), bot = ser(r, 'したのはこ');
  const dy = top[top.length - 1].y - bot[bot.length - 1].y;
  ok(Math.abs(dy - 40) <= 2, 'つみかさね：上のはこが下のはこにのる（高さの差 ' + dy.toFixed(1) + '、理論 40）');
  ok(Math.abs(bot[bot.length - 1].y - -119) <= 2, '下のはこは、地面にめりこまない（y=' + bot[bot.length - 1].y + '）');
  const ys = top.slice(50).map((s) => s.y);
  ok(Math.max(...ys) - Math.min(...ys) <= 1, 'つみかさね：ガタガタしない（ゆれ ' + (Math.max(...ys) - Math.min(...ys)).toFixed(2) + 'px）');
  ok(+top[top.length - 1].g > 0, '上のはこも「地面」の上にいる（ジャンプできる。地面=' + top[top.length - 1].g + '）');
}
// 8f. のせて運ぶ：はこの上に小さいはこ → 下のはこを押すと、上ものっていっしょに動く
r = await run('carry', `runScenario({ frames: 110, sprites: [ ${ground}, ${walker(TT('はこ'))},
  { name: 'はこ', svg: 'box', x: -60, y: -119, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: 1 }, targets: ${TT('プレイヤー', 'にもつ')} } },
  { name: 'にもつ', svg: 'box', size: 50, x: -60, y: -90, physics: { settings: { gravity: 1, slip: 0.3, bounce: 0, mass: 0.5 }, targets: ${TT('はこ', 'プレイヤー')} } } ] })`);
if (r) {
  const box = ser(r, 'はこ'), load = ser(r, 'にもつ');
  const f0 = 25, f1 = box.length - 1;
  const mb = box[f1].x - box[f0].x, ml = load[f1].x - load[f0].x;
  ok(mb > 40 && Math.abs(ml - mb) < mb * 0.35, 'のせて運ぶ：下のはこが動くと、上のにもつもいっしょに動く（はこ ' + mb.toFixed(0) + 'px、にもつ ' + ml.toFixed(0) + 'px）');
  ok(load[f1].y > box[f1].y + 20, 'にもつは、はこの上にのったまま（にもつ y=' + load[f1].y + '、はこ y=' + box[f1].y + '）');
}

// ===== 9. 回転 =====
// 9a. 平らなはこは、平らな地面で回らない
r = await run('rot-flat', `runScenario({ frames: 60, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: 0, y: 0, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  ok(tr.every((s) => Math.abs(s.d - 90) < 3), '回転する：平らなはこは、平らな地面で回らない（向き ' + Math.min(...tr.map((s) => s.d)) + '〜' + Math.max(...tr.map((s) => s.d)) + '）');
}
// 9b. 台のはしから大きくはみ出したはこは、かたむいて落ちる（回転しないなら、のったまま）
const ledge = "{ name: '台', svg: 'ledge', x: -100, y: -40 }";
for (const rot of [true, false]) {
  r = await run('rot-ledge-' + rot, `runScenario({ frames: 70, sprites: [ ${ground}, ${ledge}, { name: 'はこ', svg: 'box', x: -4, y: 40, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: ${rot} }, targets: ${T} } } ] })`);
  if (!r) continue;
  const tr = ser(r, 'はこ');
  if (rot) {
    ok(tr[tr.length - 1].y < -100, '回転する：台から半分以上はみ出したはこは、かたむいて落ちる（y → ' + tr[tr.length - 1].y + '、向き ' + tr[tr.length - 1].d + '）');
    ok(mod90(tr[tr.length - 1].d) < 8, '落ちたあとは、平らな面を下にして止まる（向き ' + tr[tr.length - 1].d + '）');
  } else {
    ok(tr[tr.length - 1].y > -10, '回転しない：はみ出しても台の上にのったまま（y=' + tr[tr.length - 1].y + '）');
  }
}
// 9c. 少しだけはみ出したはこは、落ちない
r = await run('rot-ledge-small', `runScenario({ frames: 60, sprites: [ ${ground}, ${ledge}, { name: 'はこ', svg: 'box', x: -30, y: 40, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  ok(tr[tr.length - 1].y > -10 && Math.abs(tr[tr.length - 1].d - 90) < 5, '回転する：少しはみ出しただけなら、台の上で止まる（y=' + tr[tr.length - 1].y + '、向き ' + tr[tr.length - 1].d + '）');
}
// 9d. 角を下にして落ちたはこは、たおれて平らになる
r = await run('rot-corner', `runScenario({ frames: 90, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: 0, y: 0, dir: 125, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  ok(mod90(tr[tr.length - 1].d) < 6, '回転する：かたむいて落ちたはこは、たおれて平らになる（向き 125 → ' + tr[tr.length - 1].d + '）');
  ok(Math.abs(tr[tr.length - 1].y - -119) < 4, 'たおれたあと、地面の上にのる（y=' + tr[tr.length - 1].y + '）');
}
// 9e. 坂に落ちたはこは、坂にそってかたむく
r = await run('rot-slope', `runScenario({ frames: 60, sprites: [ ${ground}, ${slope}, { name: 'はこ', svg: 'box', x: -160, y: 60, physics: { settings: { gravity: 1, slip: 0, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  const d = tr[tr.length - 1].d;
  ok(Math.abs(d - 116.6) < 8, '回転する：坂（26.6°）に落ちたはこは、坂にそってかたむく（向き ' + d + '、理論 116.6）');
}

// ===== 10. 重さ（ボール10こ、回転と押し合いあり） =====
r = await run('perf', `runScenario({ frames: 60, sprites: [ ${ground}, ${slope} ].concat(Array.from({length: 10}, (_, i) => ({ name: 'ボール' + i, svg: 'ball', x: -200 + i * 44, y: 60 + (i % 3) * 30, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0.3, rotate: true }, targets: [{type:'sprite',name:'地面'},{type:'sprite',name:'坂'},{type:'edge'}].concat(Array.from({length: 10}, (_, j) => j === i ? null : {type:'sprite', name: 'ボール' + j}).filter(Boolean)) } }))) })`);
if (r) {
  console.log('    ボール10こ（おたがいにぶつかる・回る）：1コマの最大 ' + r.maxStepMs.toFixed(1) + 'ms、平均 ' + (r.totalMs / 60).toFixed(1) + 'ms（1コマは33ms）');
  ok(r.totalMs / 60 < 25, 'ボール10こでも1コマ25ms以内（このPCはGPUなし）');
  const names = Array.from({ length: 10 }, (_, i) => 'ボール' + i);
  let minD = 999;
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
    const a = last(r, names[i]), c = last(r, names[j]);
    minD = Math.min(minD, Math.hypot(a.x - c.x, a.y - c.y));
  }
  ok(minD > 30, 'ボールどうしが重ならない（中心のきょり 最小 ' + minD.toFixed(1) + 'px）');
}
// ===== 10b. ななめの衝突（スイカゲームと同じ：ぶつかった向きにはじかれる。まさつなし＝すべりやすさ1） =====
r = await run('angle', `runScenario({ frames: 40, sprites: [ { name: 'A', svg: 'ball', x: -120, y: 0, physics: { settings: { gravity: 0, slip: 1, bounce: 1 }, targets: [{type:'sprite',name:'B'}] }, kid: (t, ids) => kidScript(t, ids, [['repeat', 2, []], ['call', 'setV', [6, 0]]]) }, { name: 'B', svg: 'ball', x: 0, y: 19, physics: { settings: { gravity: 0, slip: 1, bounce: 1 }, targets: [{type:'sprite',name:'A'}] } } ] })`);
if (r) {
  const a = last(r, 'A'), c = last(r, 'B');
  const ang = Math.atan2(+c.vy, +c.vx) * 180 / Math.PI;
  ok(+c.vy > 1 && +c.vx > 1, 'ななめにぶつかると、相手はななめ上にはじかれる（向き ' + ang.toFixed(0) + '°、理論 約30°）');
  ok(Math.abs(ang - 30) < 12, 'はじかれる向きは、中心どうしを結ぶ向き（' + ang.toFixed(0) + '°）');
  ok(+a.vy < -0.5, 'ぶつけた方は、反対（ななめ下）にそれる（速さy ' + (+a.vy).toFixed(2) + '）');
  const px = +a.vx + +c.vx, py = +a.vy + +c.vy;
  ok(Math.abs(px - 6) < 0.3 && Math.abs(py) < 0.3, '運動量が保存される（x ' + px.toFixed(2) + '、y ' + py.toFixed(2) + '）');
  ok(Math.abs((+a.vx) ** 2 + (+a.vy) ** 2 + (+c.vx) ** 2 + (+c.vy) ** 2 - 36) < 2, 'はねかえり1なら、エネルギーも保存される');
}
// ===== 10b2. 当たり判定をずらす（コスチュームごとの設定） =====
r = await run('offset', `runScenario({ frames: 70, sprites: [ ${ground},
  { name: 'はこA', svg: 'box', x: 0, y: -120, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, costumes: { box: { shape: 'box', width: 40, height: 40, ox: 30, oy: 0 } } }, targets: ${TT('はこB')} } },
  { name: 'はこB', svg: 'box', x: 45, y: 0, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: ${TT('はこA')} } } ] })`);
if (r) {
  const bB = last(r, 'はこB'), bA = last(r, 'はこA');
  ok(Math.abs(bB.y - -80) < 2.5, 'ずらした当たり判定の上にのる（絵のないところでも。y=' + bB.y + '、理論 -80）');
  ok(Math.abs(bA.x) < 3, '下のはこは動かない（x=' + bA.x + '）');
}
// ===== 10b3. ステージの上や横のはしに、はみ出して置いても、上に上がっていかない =====
for (const [nm, x, y] of [['edge-top', 0, 170], ['edge-left', -235, 50], ['edge-corner', 232, 170]]) {
  r = await run(nm, `runScenario({ frames: 90, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: ${x}, y: ${y}, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: [{type:'sprite',name:'地面'},{type:'edge'}] } } ] })`);
  if (r) {
    const ys = r.trace.map((row) => row['はこ'].y);
    ok(Math.max(...ys) <= y + 1 && Math.abs(ys[ys.length - 1] - -120) < 2.5, nm + '：はしにはみ出して置いても、上がらずに地面まで落ちる（いちばん上 ' + Math.max(...ys) + '、さいご ' + ys[ys.length - 1] + '）');
  }
}
// ===== 10b2. ステージのはしを、上・下・左・右それぞれ =====
{
  const box = (sides, vx, vy, extra) => `runScenario({ frames: 75, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: 0, y: 0, physics: { settings: { gravity: ${extra || 1}, slip: 0.5, bounce: 0 }, targets: [{type:'sprite',name:'地面'},{type:'edge', sides: '${sides}'}] }, kid: (t, ids) => kidScript(t, ids, [['repeat', 3, []], ['call', 'setV', [${vx}, ${vy}]]]) } ] })`;
  const last = (r) => r.trace[r.trace.length - 1]['はこ'];
  const maxOf = (r, k) => Math.max(...r.trace.map((row) => row['はこ'][k]));
  const minOf = (r, k) => Math.min(...r.trace.map((row) => row['はこ'][k]));
  r = await run('side-right-on', box('上下左右', 25, 0));
  const ron = r && maxOf(r, 'x');
  r = await run('side-right-off', box('上下左', 25, 0));
  const roff = r && maxOf(r, 'x');
  if (ron !== undefined && roff !== undefined) {
    ok(ron <= 240 - 19, '右のはしがオンなら、当たり判定（はば）がはしで止まる（いちばん右 ' + ron + '）');
    ok(roff > ron + 5, '右のはしをオフにすると、その先へ行ける（いちばん右 ' + roff + '。Scratch のきまりで、外には出きらない）');
  }
  r = await run('side-left-on', box('上下左右', -25, 0));
  if (r) ok(minOf(r, 'x') >= -240 + 19, '左のはしで止まる（いちばん左 ' + minOf(r, 'x') + '）');
  r = await run('side-top-on', box('上下左右', 0, 25));
  const ton = r && maxOf(r, 'y');
  r = await run('side-top-off', box('下左右', 0, 25));
  const toff = r && maxOf(r, 'y');
  if (ton !== undefined && toff !== undefined) {
    ok(ton <= 180 - 19, '上のはしがオンなら、上で止まる（いちばん上 ' + ton + '）');
    ok(toff > ton + 5, '上のはしをオフにすると、上へ行ける（いちばん上 ' + toff + '）');
  }
  // 下のはしだけ（地面なし）：下のはしの上に立つ
  r = await run('side-bottom', `runScenario({ frames: 60, sprites: [ { name: 'はこ', svg: 'box', x: 0, y: 0, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0 }, targets: [{type:'edge', sides: '下'}] } } ] })`);
  if (r) { const L = last(r); ok(Math.abs(L.y - (-180 + 20)) < 1.5 && Number(L.g) === 1, '下のはしだけでも、その上に立って「地面」になる（y ' + L.y + '、地面 ' + L.g + '）'); }
}
// ===== 10b3. 当たり判定の回転：回らないときは、たてにした板も横のまま当たる =====
{
  const plank = (hitRotate) => `runScenario({ frames: 60, sprites: [ ${ground}, { name: '板', svg: 'plank', x: 0, y: 40, dir: 0, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, hitRotate: ${hitRotate} }, targets: [{type:'sprite',name:'地面'},{type:'edge'}] } } ] })`;
  r = await run('hitrot-on', plank(true));
  const yOn = r && r.trace[r.trace.length - 1]['板'].y;
  const dOn = r && r.trace[r.trace.length - 1]['板'].d;
  r = await run('hitrot-off', plank(false));
  const yOff = r && r.trace[r.trace.length - 1]['板'].y;
  const dOff = r && r.trace[r.trace.length - 1]['板'].d;
  if (yOn !== undefined && yOff !== undefined) {
    ok(yOn > yOff + 20, '回るとき：たてにした板は、たてのまま地面に立つ。回らないとき：横の当たり判定で、低いところで止まる（y ' + yOn + ' と ' + yOff + '）');
    ok(dOn === 0 && dOff === 0, '絵の向きはどちらもそのまま（' + dOn + '、' + dOff + '）');
  }
  // 左右のみ（キャラクター）：回らないにしても、左向きの絵は左右反対のまま（ブロックはふえない）
  r = await run('hitrot-lr', `runScenario({ frames: 40, sprites: [ ${ground}, { name: 'キャラ', svg: 'player', style: 'left-right', x: 0, y: 0, dir: -90, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, hitRotate: false }, targets: [{type:'sprite',name:'地面'},{type:'edge'}] } } ] })`);
  if (r) ok(Math.abs(r.trace[r.trace.length - 1]['キャラ'].y - (-140 + 51 / 2)) < 3, '左右のみのキャラクターは、そのまま地面に立つ（y ' + r.trace[r.trace.length - 1]['キャラ'].y + '）');
}
// ===== 10c. はこを3つつむ：くずれず、しずまず、ねむる =====
r = await run('stack3', `runScenario({ frames: 120, sprites: [ ${ground},
  { name: 'はこ1', svg: 'box', x: 0, y: -110, physics: { settings: { gravity: 1, slip: 0.3, bounce: 0 }, targets: ${TT('はこ2', 'はこ3')} } },
  { name: 'はこ2', svg: 'box', x: 3, y: -60, physics: { settings: { gravity: 1, slip: 0.3, bounce: 0 }, targets: ${TT('はこ1', 'はこ3')} } },
  { name: 'はこ3', svg: 'box', x: -3, y: -10, physics: { settings: { gravity: 1, slip: 0.3, bounce: 0 }, targets: ${TT('はこ1', 'はこ2')} } } ] })`);
if (r) {
  const y = ['はこ1', 'はこ2', 'はこ3'].map((k) => last(r, k).y);
  ok(Math.abs(y[1] - y[0] - 40) < 2 && Math.abs(y[2] - y[1] - 40) < 2, '3だんにつめる（高さ ' + y.join(', ') + '）');
  const sl = ['はこ1', 'はこ2', 'はこ3'].map((k) => +last(r, k).sl);
  ok(sl.every((v) => v >= 15), '止まったら、3つともねむる（ねむり ' + sl.join(', ') + '）');
  const ys = r.trace.slice(80).map((row) => row['はこ3'].y);
  ok(Math.max(...ys) - Math.min(...ys) < 0.5, 'いちばん上もガタガタしない（ゆれ ' + (Math.max(...ys) - Math.min(...ys)).toFixed(2) + 'px）');
}
// ===== 10d. 箱の中にボールを10こ落とす：止まったあとは軽い =====
const pile = (n) => `runScenario({ frames: 200, sprites: [ ${ground}, { name: 'かべ', svg: 'wall', x: -110, y: 0 }, { name: 'かべ2', svg: 'wall', x: 110, y: 0 } ].concat(Array.from({length: ${n}}, (_, i) => ({ name: 'ボール' + i, svg: 'ball', x: -70 + (i % 4) * 46 + (i % 2) * 3, y: -80 + Math.floor(i / 4) * 44, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0.2, rotate: true }, targets: [{type:'sprite',name:'地面'},{type:'sprite',name:'かべ'},{type:'sprite',name:'かべ2'},{type:'edge'}].concat(Array.from({length: ${n}}, (_, j) => j === i ? null : {type:'sprite', name: 'ボール' + j}).filter(Boolean)) } }))) })`;
r = await run('pile', pile(10));
if (r) {
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const early = avg(r.stepTimes.slice(3, 30)), late = avg(r.stepTimes.slice(150));
  console.log('    ボール10こを箱に落とす：動いているあいだ 平均 ' + early.toFixed(1) + 'ms／止まったあと 平均 ' + late.toFixed(1) + 'ms');
  const names = Array.from({ length: 10 }, (_, i) => 'ボール' + i);
  const sl = names.filter((k) => +last(r, k).sl >= 15).length;
  ok(sl >= 8, '止まったボールはねむる（' + sl + '/10）');
  let minD = 999;
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) { const a = last(r, names[i]), c = last(r, names[j]); minD = Math.min(minD, Math.hypot(a.x - c.x, a.y - c.y)); }
  ok(minD > 34, 'つみ重なったボールも重ならない（中心のきょり 最小 ' + minD.toFixed(1) + 'px）');
  ok(names.every((k) => Math.abs(last(r, k).x) < 100), 'ボールは箱の中にある');
  ok(late < early * 0.6, '止まったあとは、動いているときより軽い');
}
// ===== 11. クローン（自分のクローンどうしでも当たる・リストの欄を使い回す） =====
r = await run('clones', `runScenario({ frames: 120, sprites: [ ${ground}, { name: 'たま', svg: 'ball', x: -100, y: 120, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0.2, rotate: true }, targets: [{type:'sprite',name:'地面'},{type:'edge'},{type:'self'}] },
  kid: (t, ids) => kidScript(t, ids, [['repeat', 12, []], ['clone'], ['repeat', 12, []], ['clone']]) } ] })`);
if (r) {
  const row = r.trace[r.trace.length - 1];
  const keys = Object.keys(row).filter((k) => k.startsWith('たま'));
  ok(keys.length === 3, 'クローンが2つできる（' + keys.length + 'こ）');
  let minD = 999;
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) minD = Math.min(minD, Math.hypot(row[keys[i]].x - row[keys[j]].x, row[keys[i]].y - row[keys[j]].y));
  ok(minD > 30, 'クローンどうしも重ならない（最小 ' + minD.toFixed(1) + 'px）');
  ok(r.list.length === 1 + 3 * 18, 'みんなのリストは3台分だけ（' + r.list.length + 'こ）');
}

// ===== 12. 作品として保存・読みこみ直し（sb3 の形）をしても、同じように動く =====
r = await run('roundtrip-push', `runScenario({ roundtrip: true, frames: 90, sprites: [ ${ground}, ${walker(TT('はこ'))},
    { name: 'はこ', svg: 'box', x: -60, y: -119, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: 1 }, targets: ${TT('プレイヤー')} } } ] })`);
if (r) {
  const moved = last(r, 'はこ').x - -60;
  ok(Math.abs(moved - (results['push-walk1'] ? results['push-walk1'].moved : moved)) < 2 && moved > 60, '保存して読みこみ直しても、押し合いが同じように動く（' + moved.toFixed(1) + 'px）');
}
r = await run('roundtrip-rot', `runScenario({ roundtrip: true, frames: 90, sprites: [ ${ground}, { name: 'はこ', svg: 'box', x: 0, y: 0, dir: 125, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, rotate: true }, targets: ${T} } } ] })`);
if (r) {
  const tr = ser(r, 'はこ');
  ok(mod90(tr[tr.length - 1].d) < 6 && Math.abs(tr[tr.length - 1].y - -119) < 4, '保存して読みこみ直しても、回転（たおれて平らになる）が同じように動く（向き ' + tr[tr.length - 1].d + '）');
}

// ===== 13. こどもが「x座標を〜ずつ変える」で歩いても、かべをのぼらない・坂はのぼれる =====
const walkerX = (targets, dx) => `{ name: 'プレイヤー', svg: 'player', x: -150, y: -114, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: 1 }, targets: ${targets} }, kid: (t, ids) => kidScript(t, ids, [['repeat', 3, []], ['forever', [['cx', ${dx}]]]]) }`;
r = await run('kidmove-wall', `runScenario({ frames: 120, sprites: [ ${ground}, { name: 'かべ', svg: 'wall', x: -60, y: 0 }, ${walkerX(T, 3)} ] })`);
if (r) {
  const tr = ser(r, 'プレイヤー');
  const maxY = Math.max(...tr.map((s) => s.y));
  ok(maxY < -100, '「x座標を3ずつ変える」でかべに向かって歩いても、かべをのぼらない（いちばん高いy ' + maxY + '）');
  // 物理より後に自分のスクリプトが3動かすので、コマの終わりには少し（3ピクセルまで）かべにかかって見えることがある
  ok(tr.slice(40).every((s) => s.x < -60 - 10 - 15 + 4 && s.x > -95), 'かべ（x=-70〜-50）の手前で止まり、すりぬけない（さいご x=' + tr[tr.length - 1].x + '）');
}
// 坂（14°）は左が高い。右から左へ歩く
r = await run('kidmove-slope', `runScenario({ frames: 120, sprites: [ ${ground}, { name: '坂', svg: 'slope14', x: -40, y: -90 }, { name: 'プレイヤー', svg: 'player', x: 210, y: -114, physics: { settings: { gravity: 1, slip: 0.5, bounce: 0, mass: 1 }, targets: ${T} }, kid: (t, ids) => kidScript(t, ids, [['repeat', 3, []], ['forever', [['cx', -3]]]]) } ] })`);
if (r) {
  const tr = ser(r, 'プレイヤー');
  const f = tr[tr.length - 1];
  ok(f.x < 0 && f.y > -100, '「x座標を-3ずつ変える」で、ゆるい坂（14°）をのぼれる（x=' + f.x + ' y=' + f.y + '）');
  ok(tr.every((s, i) => i < 5 || s.y > -125), '坂の中にしずまない');
}

if (process.env.SAVE) fs.writeFileSync(process.env.SAVE, JSON.stringify(results, null, 1));
console.log(fails ? '失敗 ' + fails : 'ぜんぶOK');
await b.close();
if (fails) process.exitCode = 1;
