// 「＋ 機能」の敵の動きとライフ・HPバー（public/bridge/addons.js）のテスト
//  拡張機能なしのふつうの scratch-vm（インタプリタ）で、入れたブロックを動かす
const fs = require('fs');
const VM = require('scratch-vm');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
const w = dom.window;
w.__baiAddonsNoBoot = true;
w.eval(fs.readFileSync(__dirname + '/../public/bridge/addons.js', 'utf8'));
const A = w.__baiAddons;
let touchingNow = false;
const vm = new VM();
const ScratchStorage = require('scratch-storage'); vm.attachStorage(new (ScratchStorage.ScratchStorage || ScratchStorage)());
let did = 1;
vm.attachRenderer(new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : (...a) => { if (k === 'getSkinSize' || k === 'getNativeSize' || k === 'getCurrentSkinSize') return [20, 20]; if (k === 'getSkinRotationCenter') return [0, 0]; if (k === 'getFencedPositionOfDrawable') return a[1]; if (/^isTouching/.test(k)) return touchingNow; if (/^pick/.test(k)) return false; if (/^getBounds/.test(k)) return { left: -10, right: 10, top: 10, bottom: -10 }; if (k === 'createDrawable') return ++did; return 1; }) }));
vm.runtime.currentStepTime = 1000 / 30;
const SVG = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>'));
const sid = A.md5(SVG);
const cos = (n) => ({ name: n, bitmapResolution: 1, dataFormat: 'svg', assetId: sid, md5ext: sid + '.svg', rotationCenterX: 0, rotationCenterY: 0 });
const Z = (files) => Uint8Array.from(A.zip(files)).buffer;
const spr = (name, x, y, extra) => Object.assign({ isStage: false, name, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: [cos(name)], sounds: [], volume: 100, visible: true, x, y, size: 100, direction: 90, draggable: false, rotationStyle: 'all around', layerOrder: 1 }, extra || {});
// タイマーはコマの数で進める（テストは本当の時間より速く動くので）
let frame = 0;
vm.runtime.ioDevices.clock.projectTimer = () => frame / 30;
const step = (n) => { for (let i = 0; i < n; i++) { frame++; vm.runtime._step(); } };
const T = (n) => vm.runtime.targets.find((x) => x.isOriginal && x.getName() === n);
const gv = (t, n) => { const v = Object.values(t.variables).find((x) => x.name === n); return v && v.value; };

(async () => {
  const stage = { isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: [cos('b')], sounds: [], volume: 100 };
  await vm.loadProject(Z([{ name: 'project.json', data: JSON.stringify({ targets: [stage, spr('主人公', 100, 60), spr('敵', 0, 0)], monitors: [], extensions: [], meta: { semver: '3.0.0' } }) }, { name: sid + '.svg', data: SVG }]));
  const hero = T('主人公'), enemy = T('敵');

  // ---- 敵：追いかける ----
  let st = A.installEnemy(vm, enemy, { type: 'chase', target: '主人公', speed: 4 });
  ok(st.physics === false && A.hasEnemy(enemy), '敵の動きが入る（物理なし）');
  const codes = Object.values(enemy.blocks._blocks).filter((b) => b.opcode === 'procedures_prototype').map((b) => b.mutation.proccode);
  ok(codes.filter((c) => !/^機能_/.test(c)).sort().join('|') === '敵の動きを はじめる|敵の動きを 止める', '子どもが使うのは「敵の動きを 止める／はじめる」（' + codes.join('、') + '）');
  vm.greenFlag(); step(10);
  const d0 = Math.hypot(100, 60), d1 = Math.hypot(hero.x - enemy.x, hero.y - enemy.y);
  ok(Math.abs(d0 - d1 - 4 * 9) < 4.5, '追いかける：主人公のほうへ、速さ4で近づく（きょり ' + Math.round(d0) + ' → ' + Math.round(d1) + '）');
  ok(enemy.direction === 90 && enemy.rotationStyle === 'left-right', '右にいるので右を向く（回転方法は左右のみ）');
  hero.setXY(-150, 0); step(5);
  ok(enemy.direction === -90, '主人公が左に行くと、左を向く');
  // 止める
  const run = (code) => { const id = 'kid' + Math.random(); enemy.blocks.createBlock({ id, opcode: 'procedures_call', inputs: {}, fields: {}, shadow: false, topLevel: true, next: null, parent: null, mutation: { tagName: 'mutation', children: [], proccode: code, argumentids: '[]', warp: 'true' } }); vm.runtime.toggleScript(id, { target: enemy }); step(1); enemy.blocks.deleteBlock(id); };
  run('敵の動きを 止める');
  const sx = enemy.x; step(5);
  ok(enemy.x === sx, '「敵の動きを 止める」で止まる');
  run('敵の動きを はじめる'); step(3);
  ok(enemy.x !== sx, '「敵の動きを はじめる」でまた動く');
  vm.runtime.stopAll();

  // ---- 行ったり来たり ----
  enemy.setXY(0, 0);
  A.installEnemy(vm, enemy, { type: 'patrol', speed: 5, range: 50 });
  vm.greenFlag();
  const xs = [];
  for (let i = 0; i < 50; i++) { step(1); xs.push(enemy.x); }
  ok(Math.max(...xs) <= 56 && Math.max(...xs) >= 50 && Math.min(...xs) <= -50 && Math.min(...xs) >= -56, '行ったり来たり：もとの場所から ±50 の間を動く（' + Math.min(...xs) + '〜' + Math.max(...xs) + '）');
  ok(A.enemySettings(enemy).type === 'patrol' && Object.values(enemy.blocks._blocks).filter((b) => b.opcode === 'event_whenflagclicked').length === 1, '設定を変えても、旗のスクリプトは1つのまま');
  vm.runtime.stopAll();

  // ---- ランダム ----
  enemy.setXY(0, 0);
  A.installEnemy(vm, enemy, { type: 'random', speed: 3 });
  vm.greenFlag(); step(40);
  ok(Math.hypot(enemy.x, enemy.y) > 20, 'ランダムに歩く：動く（' + Math.round(enemy.x) + ',' + Math.round(enemy.y) + '）');
  vm.runtime.stopAll();

  // ---- とびはねる（物理なし） ----
  enemy.setXY(0, -100);
  A.installEnemy(vm, enemy, { type: 'jump', every: 1, power: 10 });
  vm.greenFlag();
  const ys = [];
  for (let i = 0; i < 90; i++) { step(1); ys.push(enemy.y); }
  ok(Math.max(...ys) > -60 && Math.min(...ys) === -100 && ys[ys.length - 1] >= -100, 'とびはねる：とんで、もとの高さにもどる（いちばん上 ' + Math.max(...ys) + '）');
  const jumps = ys.filter((y, i) => i > 0 && ys[i - 1] === -100 && y > -100).length;
  ok(jumps >= 2, '1秒ごとにとぶ（' + jumps + '回）');
  vm.runtime.stopAll();
  A.removeEnemy(vm, enemy);
  ok(!A.hasEnemy(enemy) && !Object.values(enemy.variables).some((v) => /^機能_敵/.test(v.name)) && enemy.blocks.getScripts().length === 0, 'はずすと、ブロックと変数が消える');

  // ---- HP ----
  // HPバーのスプライト（テストでは絵なしで先に作る。本物は絵を作る）
  const stageT = vm.runtime.getTargetForStage();
  const bvars = { '🤖HP': 'gHP', '🤖HPのさいだい': 'gMAX' };
  stageT.createVariable('gHP', '🤖HP', ''); stageT.createVariable('gMAX', '🤖HPのさいだい', '');
  const barSb3 = JSON.parse(JSON.stringify(A.__barBlocks({ bar: 'above' }, { vars: bvars }, '主人公')));
  const costumes = []; for (let k = 0; k <= 20; k++) costumes.push(cos('HP' + k));
  await vm.addSprite(Z([{ name: 'sprite.json', data: JSON.stringify(spr('HPバー', 0, 0, { blocks: barSb3, costumes })) }, { name: sid + '.svg', data: SVG }]));
  hero.setXY(50, 20);
  st = await A.installHP(vm, hero, { max: 5, enemies: ['敵'], muteki: 1, onZero: 'stop', bar: 'above' });
  ok(A.hasHP(hero) && A.findBar(vm), 'ライフが入る（HPバーもある）');
  const hp = () => Number(gv(stageT, '🤖HP'));
  const bar = A.findBar(vm);
  touchingNow = false;
  vm.greenFlag(); step(3);
  ok(hp() === 5 && Number(gv(stageT, '🤖HPのさいだい')) === 5, '旗で HP 5');
  ok(bar.getCostumes()[bar.currentCostume].name === 'HP20' && bar.x === 50 && bar.y === 60, 'バーはまんたん、主人公の上（' + bar.x + ',' + bar.y + '）');
  touchingNow = true; step(2);
  ok(hp() === 4, '敵にふれると 1へる（' + hp() + '）');
  step(20);
  ok(hp() === 4, 'むてきの間（1秒）は へらない');
  ok(hero.effects.ghost === 70 || hero.effects.ghost === 0, 'むてきの間は点めつする');
  step(15);
  ok(hp() === 3, 'むてきが終わると、またへる（' + hp() + '）');
  touchingNow = false; step(2);
  ok(bar.getCostumes()[bar.currentCostume].name === 'HP12', 'バーが短くなる（' + bar.getCostumes()[bar.currentCostume].name + '）');
  // 子どものブロック：HPを 1 ふやす・2 へらす
  const call = (code, argId, val) => { const id = 'k' + Math.random(), s = 's' + Math.random(); hero.blocks.createBlock({ id: s, opcode: 'text', inputs: {}, fields: { TEXT: { name: 'TEXT', value: String(val) } }, shadow: true, topLevel: false, parent: id, next: null }); hero.blocks.createBlock({ id, opcode: 'procedures_call', inputs: { [argId]: { name: argId, block: s, shadow: s } }, fields: {}, shadow: false, topLevel: true, next: null, parent: null, mutation: { tagName: 'mutation', children: [], proccode: code, argumentids: JSON.stringify([argId]), warp: 'true' } }); vm.runtime.toggleScript(id, { target: hero }); step(1); hero.blocks.deleteBlock(id); };
  call('HPを %s ふやす', 'baiHpUp', 10);
  ok(hp() === 5, '「HPを 10 ふやす」でも、さいだいの5まで');
  let got = false;
  vm.runtime.on('PROJECT_RUN_STOP', () => { got = true; });
  call('HPを %s へらす', 'baiHpDown', 5);
  step(10);
  ok(hp() === 0 && vm.runtime.threads.length === 0, 'HPが0になると「ゲームオーバー」を送って、止まる');
  ok(Object.values(stageT.variables).some((v) => v.type === 'broadcast_msg' && v.name === 'ゲームオーバー'), '「ゲームオーバー」の合図がある（子どもが「受け取ったとき」で使える）');
  // はずす
  A.removeHP(vm, hero);
  ok(!A.hasHP(hero) && !A.findBar(vm), 'はずすと、ブロックとHPバーが消える');
  process.exit();
})().catch((e) => { console.log('NG  ', e); process.exit(1); });
