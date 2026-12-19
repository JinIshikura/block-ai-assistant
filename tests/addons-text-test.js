// 「＋ 機能」の文字の表示（public/bridge/addons.js）のテスト
//  拡張機能なしでも動くか：ふつうの scratch-vm（インタプリタ）だけで、作った文字スプライトを動かす
const fs = require('fs');
const VM = require('scratch-vm');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
const w = dom.window;
w.__baiAddonsNoBoot = true;
w.eval(fs.readFileSync(__dirname + '/../public/bridge/addons.js', 'utf8'));
const A = w.__baiAddons;

const vm = new VM();
const ScratchStorage = require('scratch-storage'); vm.attachStorage(new (ScratchStorage.ScratchStorage || ScratchStorage)());
vm.attachRenderer(new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : (...a) => { if (k === 'getSkinSize' || k === 'getNativeSize' || k === 'getCurrentSkinSize') return [20, 32]; if (k === 'getSkinRotationCenter') return [0, 0]; if (k === 'getFencedPositionOfDrawable') return a[1]; if (/^isTouching|^pick/.test(k)) return false; if (/^getBounds/.test(k)) return { left: -10, right: 10, top: 16, bottom: -16 }; if (k === 'createDrawable') return Math.floor(Math.random() * 1e6); return 1; }) }));
// テストでは描画がないので、コスチュームは小さな SVG（本物は PNG）
const PNG = new Uint8Array(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"></svg>'));
const Z = (files) => Uint8Array.from(A.zip(files)).buffer;
vm.runtime.currentStepTime = 1000 / 60;
const step = (n) => { for (let i = 0; i < n; i++) vm.runtime._step(); };

(async () => {
  const stage = { isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: [{ name: 'b', bitmapResolution: 1, dataFormat: 'svg', assetId: A.md5(PNG), md5ext: A.md5(PNG) + '.svg', rotationCenterX: 0, rotationCenterY: 0 }], sounds: [], volume: 100 };
  await vm.loadProject(Z([{ name: 'project.json', data: JSON.stringify({ targets: [stage], monitors: [], extensions: [], meta: { semver: '3.0.0' } }) }, { name: A.md5(PNG) + '.svg', data: PNG }]));
  // 文字スプライト（コスチュームは文字の名前。はばは 10、「W」だけ 20）
  const chars = ['見本'].concat(A.charList('点'));
  const adv = chars.map((c) => (c === '見本' ? 0 : c === 'W' ? 20 : 10));
  const varIds = {}; A.TXT.VARS.forEach((n, i) => { varIds[n] = 'tv' + i; });
  const listIds = { [A.TXT.LIST]: 'tl1' };
  const kid = { [A.TXT.show.args[0].id]: null };
  const blocks = JSON.parse(JSON.stringify(A.textBlocks('文字', varIds, listIds, { align: 'center' }, { example: true })));
  const variables = {}; A.TXT.VARS.forEach((n, i) => { variables['tv' + i] = [n, n === '機能_世代' ? 0 : '']; });
  const id = A.md5(PNG);
  const sprite = { isStage: false, name: '文字', variables, lists: { tl1: [A.TXT.LIST, adv] }, broadcasts: {}, blocks, comments: {}, currentCostume: 0,
    costumes: chars.map((c) => ({ name: c, bitmapResolution: 1, dataFormat: 'svg', assetId: id, md5ext: id + '.svg', rotationCenterX: 0, rotationCenterY: 0 })), sounds: [], volume: 100, visible: true, x: 0, y: 100, size: 100, direction: 90, draggable: false, rotationStyle: "don't rotate" };
  await vm.addSprite(Z([{ name: 'sprite.json', data: JSON.stringify(sprite) }, { name: id + '.svg', data: PNG }]));
  const t = vm.runtime.targets.find((x) => x.isOriginal && x.getName() === '文字');
  ok(!!t && t.getCostumes().length === chars.length, '文字スプライトが入る（コスチューム ' + (t && t.getCostumes().length) + '）');
  ok(A.isTextSprite(t), '文字スプライトとわかる');
  const clones = () => vm.runtime.targets.filter((x) => !x.isOriginal && x.sprite === t.sprite).map((c) => [c.getCostumes()[c.currentCostume].name, Math.round(c.x * 10) / 10, Math.round(c.y), c.visible]);
  // 旗 → れいの「こんにちは！」
  vm.greenFlag(); step(3);
  let c = clones();
  ok(c.map((x) => x[0]).join('') === 'こんにちは！' && c.every((x) => x[3]), '旗で「こんにちは！」が出る（クローン ' + c.length + 'こ）');
  ok(c[0][1] === -25 && c[5][1] === 25 && c.every((x) => x[2] === 100), '中央そろえで、スプライトの場所に並ぶ（' + c.map((x) => x[1]).join(',') + '）');
  ok(!t.visible, 'もとのスプライトはかくれる');
  // 子どものスクリプト：文字を出す (join "点" (x))。ボタンのかわりに、スクリプトを作って動かす
  const runCall = (text, size) => {
    if (size) t.setSize(size);
    const bid = 'kidcall', sid = 'kidtext';
    t.blocks.createBlock({ id: sid, opcode: 'text', inputs: {}, fields: { TEXT: { name: 'TEXT', value: text } }, shadow: true, topLevel: false, parent: bid, next: null });
    t.blocks.createBlock({ id: bid, opcode: 'procedures_call', inputs: { baiTxtArg1: { name: 'baiTxtArg1', block: sid, shadow: sid } }, fields: {}, shadow: false, topLevel: true, next: null, parent: null, mutation: { tagName: 'mutation', children: [], proccode: '文字を出す %s', argumentids: '["baiTxtArg1"]', warp: 'true' } });
    vm.runtime.toggleScript(bid, { target: t });
    step(3);
    t.blocks.deleteBlock(bid);
  };
  runCall('点 12');
  c = clones();
  ok(c.map((x) => x[0]).join('') === '点12', '新しい文字で書きかえ、前のクローンは消える（' + c.map((x) => x[0]).join('') + '）');
  ok(c[1][1] - c[0][1] === 19 && c[2][1] - c[1][1] === 10, '空白は、はばだけあける（' + c.map((x) => x[1]).join(',') + '）');
  runCall('a漢W');
  c = clones();
  ok(c.map((x) => x[0]).join('') === 'a？W', '知らない文字は「？」になる（' + c.map((x) => x[0]).join('') + '）');
  ok(c[2][1] - c[1][1] === 15, 'はばのリストで、文字ごとのはばで並ぶ（W は 20）');
  runCall('ABC', 200);
  c = clones();
  ok(c.length === 3 && c[1][1] - c[0][1] === 20 && clones().every((x) => true), '大きさ200%なら、はばも2倍（' + c.map((x) => x[1]).join(',') + '）');
  const n0 = vm.runtime.targets.length;
  runCall('ABC');
  ok(vm.runtime.targets.length === n0, '同じ文字・同じ大きさなら、作り直さない');
  runCall('abc');
  ok(clones().map((x) => x[0]).join('') === 'abc', '大文字と小文字だけちがっても、書きかえる（' + clones().map((x) => x[0]).join('') + '）');
  // 文字を消す
  const bid = 'kidclear';
  t.blocks.createBlock({ id: bid, opcode: 'procedures_call', inputs: {}, fields: {}, shadow: false, topLevel: true, next: null, parent: null, mutation: { tagName: 'mutation', children: [], proccode: '文字を消す', argumentids: '[]', warp: 'true' } });
  vm.runtime.toggleScript(bid, { target: t }); step(3);
  ok(clones().length === 0 && t.visible, '「文字を消す」で消えて、もとのスプライトがまた見える');
  // 名前を変える・コピーする
  vm.renameSprite(t.id, 'スコア');
  const ofMenu = Object.values(t.blocks._blocks).find((b) => b.opcode === 'sensing_of_object_menu');
  ok(ofMenu.fields.OBJECT.value === 'スコア', '名前を変えると、クローンが見る名前も変わる（Scratch が直す）');
  vm.runtime.stopAll();
  await vm.duplicateSprite(t.id);
  const t2 = vm.runtime.targets.find((x) => x.isOriginal && x.getName() !== 'スコア' && A.isTextSprite(x));
  A.fixTextNames(vm);
  const m2 = Object.values(t2.blocks._blocks).find((b) => b.opcode === 'sensing_of_object_menu');
  ok(m2.fields.OBJECT.value === t2.getName(), 'コピーしたスプライトでも、見る名前を自分の名前に直す（' + t2.getName() + '）');
  // ブロック：中身は「機能_」
  const codes = Object.values(t.blocks._blocks).filter((b) => b.opcode === 'procedures_prototype').map((b) => b.mutation.proccode);
  ok(codes.filter((x) => !/^機能_/.test(x)).sort().join('|') === '文字を出す %s|文字を消す', '子どもが使う定義は「文字を出す」「文字を消す」だけ（' + codes.join('、') + '）');
  ok(A.usedChars(t).indexOf('こんにちは') >= 0, 'ブロックに書いた文字を集められる');
  process.exit();
})().catch((e) => { console.log('NG  ', e); process.exit(1); });
