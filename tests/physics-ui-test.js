// 物理（重力）チェックボックスのテスト（node の scratch-vm と jsdom）
//  動き（重力・当たり判定）は、本物の描画が要るので physics-sim-test.mjs（ブラウザ）で確かめる。
//  ここでは、ブロックの入れ方・設定の保存・押し合いの切りかえ・消し方・AIへの見せ方・Pythonの画面を確かめる。
const fs = require('fs');
const VM = require('scratch-vm');
const { JSDOM } = require('jsdom');
const R = '/home/claude/block-ai-assistant/';
const C = require(R + 'public/app/codeconv.js');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Scratch のまね ----
const vm = new VM();
const ScratchStorage = require('scratch-storage'); vm.attachStorage(new (ScratchStorage.ScratchStorage || ScratchStorage)());
vm.attachRenderer(new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : (...a) => { if (k === 'getSkinSize' || k === 'getNativeSize' || k === 'getCurrentSkinSize') return [40, 40]; if (k === 'getSkinRotationCenter') return [0, 0]; if (k === 'getFencedPositionOfDrawable') return a[1]; if (/^isTouching|^pick/.test(k)) return false; if (/^getBounds/.test(k)) return { left: -19, right: 19, top: 19, bottom: -19 }; return 1; }) }));

// ---- page-bridge（AIへの作品の説明・Pythonの画面のため）----
let handler; const replies = {};
const fakeEl = { '__reactFiber$x': { memoizedProps: { vm }, return: null } };
global.window = { addEventListener: (t, fn) => { if (t === 'message') handler = fn; }, postMessage: (m) => { if (m.id) replies[m.id] = m; } };
global.document = { querySelector: (sel) => (sel.includes('stage-wrapper') ? fakeEl : null) };
global.location = { origin: 'x', pathname: '/projects/1/editor', hash: '' }; global.CSS = { escape: (s) => s };
new Function(fs.readFileSync(R + 'extension/page-bridge.js', 'utf8'))();
let qn = 0;
const call = async (method, params) => { const id = 'q' + (++qn); await handler({ source: global.window, data: { source: 'block-ai-cs', id, method, params } }); const r = replies[id]; if (r.error) throw new Error(r.error); return r.result; };
ok(global.window.__blockAiApi && typeof global.window.__blockAiApi.findVM === 'function', 'page-bridge が物理の画面に VM の見つけ方を教える');

// ---- 画面（jsdom）----
const html = `<!doctype html><body>
<div class="sprite-selector_sprite-selector_a">
  <div class="sprite-info_sprite-info_x1"><div class="sprite-info_row_r1 sprite-info_row-primary_p1"><input></div>
    <div class="sprite-info_row_r1 sprite-info_row-secondary_s1"><div class="toggle-buttons_row_t1"></div><input><input></div></div>
  <div class="sprite-selector_scroll-wrapper_w1"><div class="sprite-selector_items-wrapper_i1">
    <div class="sprite-selector_sprite-wrapper_q1"><div class="sprite-selector-item_sprite-selector-item_k1"><div class="sprite-selector-item_sprite-name_n1">ボール</div></div></div>
    <div class="sprite-selector_sprite-wrapper_q1"><div class="sprite-selector-item_sprite-selector-item_k1"><div class="sprite-selector-item_sprite-name_n1">はこ</div></div></div>
    <div class="sprite-selector_sprite-wrapper_q1"><div class="sprite-selector-item_sprite-selector-item_k1"><div class="sprite-selector-item_sprite-name_n1">地面</div></div></div>
  </div></div>
</div></body>`;
const dom = new JSDOM(html, { url: 'https://scratch.mit.edu/projects/1/editor', runScripts: 'outside-only' });
const w = dom.window;
w.__blockAiApi = { findVM: () => vm, findWorkspace: () => null, refresh: (v) => { try { v.emitWorkspaceUpdate(); } catch (e) { /* noop */ } } };
w.eval(fs.readFileSync(R + 'public/bridge/physics-engine.js', 'utf8'));
w.eval(fs.readFileSync(R + 'public/bridge/physics.js', 'utf8'));
const U = w.__baiPhysicsUIApi;
const PE = w.BaiPhysics;
const $ = (s) => w.document.querySelector(s);
const $$ = (s) => Array.from(w.document.querySelectorAll(s));

const COST = [{ name: 'c', assetId: 'fda0b140d32416dde40151e4d4d4fd29', md5ext: 'fda0b140d32416dde40151e4d4d4fd29.svg', dataFormat: 'svg', rotationCenterX: 1, rotationCenterY: 1 }];
const spr = (name, i, x, y) => ({ isStage: false, name, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: COST, sounds: [], volume: 100, layerOrder: i, visible: true, x, y, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' });
const project = { targets: [
  { isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0, costumes: COST, sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null },
  spr('ボール', 1, 0, 100), spr('はこ', 2, 100, 0), spr('地面', 3, 0, -160)
], monitors: [], extensions: [], meta: { semver: '3.0.0', vm: '0.2.0', agent: '' } };

const T = (name) => vm.runtime.targets.find((t) => t.isOriginal && !t.isStage && t.getName() === name);
const codes = () => new Set(Object.values(PE.P).map((p) => p.code));
const protoOf = (t, code) => Object.values(t.blocks._blocks).find((b) => b.opcode === 'procedures_prototype' && b.mutation && b.mutation.proccode === code);
const callsOf = (t, code) => Object.values(t.blocks._blocks).filter((b) => b.opcode === 'procedures_call' && b.mutation.proccode === code);
const physVars = (t) => Object.values(t.variables).filter((v) => /^物理_/.test(v.name));
const select = async (name) => { vm.setEditingTarget(name === 'Stage' ? vm.runtime.getTargetForStage().id : T(name).id); await sleep(30); };
const clickCheck = async (on) => { const cb = $('.bai-phys-row input'); cb.checked = on; cb.dispatchEvent(new w.Event('change')); await sleep(30); };
const setNum = async (key, v) => { const inp = $('.bai-phys-pop [data-key="' + key + '"] .bai-phys-num'); inp.value = String(v); inp.dispatchEvent(new w.Event('change')); await sleep(10); };
const argOf = (t, callId, i) => {
  const B = t.blocks._blocks; const c = B[callId]; const ids = JSON.parse(c.mutation.argumentids);
  const s = B[c.inputs[ids[i]].block]; return (s.fields.TEXT || s.fields.NUM).value;
};

(async () => {
  await vm.loadProject(JSON.stringify(project));
  U.init(vm);
  await select('ボール');
  await sleep(50);

  // ---- 行が出る ----
  const row = $('.bai-phys-row');
  ok(!!row && row.parentElement.className.includes('sprite-info_sprite-info_'), 'スプライトの情報の欄に「物理（重力）」の行が出る');
  ok(row && row.querySelector('input').checked === false, 'さいしょはチェックなし');
  ok(row && row.querySelector('.bai-phys-gear').disabled === true, 'チェックなしのときは「設定」が押せない');

  // ---- チェック → 物理が入る ----
  await clickCheck(true);
  const ball = T('ボール');
  let info = U.readInfo(ball);
  ok(info.enabled && info.hasEngine, 'チェックすると、ボールに物理のブロックが入る');
  ok(info.runners.length === 1 && ball.blocks.getBlock(info.runners[0]).opcode === 'event_whenflagclicked', '緑の旗のスクリプトが1つできる');
  ok(!info.interact && !info.rotateCode, 'ほかに物理スプライトがない・回転しない → 押し合いと回転のブロックは入れない（軽くする）');
  const nBlocks1 = Object.keys(ball.blocks._blocks).length;
  ok(nBlocks1 > 300 && nBlocks1 < 1000, 'ブロックの数（影もふくめて）' + nBlocks1);
  ok(physVars(ball).length >= 12 && physVars(ball).every((v) => ball.variables[v.id]), '変数（このスプライトのみ）「物理_〜」ができる（' + physVars(ball).length + 'こ）');
  ok(!Object.values(vm.runtime.getTargetForStage().variables).some((v) => v.name === PE.LIST), '押し合いがなければ、すべてのスプライト用のリストは作らない');
  ok(JSON.stringify(info.targets) === JSON.stringify([{ type: 'sprite', name: 'はこ' }, { type: 'sprite', name: '地面' }, { type: 'edge' }]), '当たる相手は、さいしょは全部（ほかのスプライトとステージのはし）');
  ok(Math.abs(info.settings.gravity - 1) < 1e-9 && info.settings.radius === 19, '設定：重力1、半径は絵の大きさから（19）');
  ok(!!$('.bai-phys-pop'), '設定のまどがひらく');
  ok(!!$('.bai-phys-toast') && /緑の旗/.test($('.bai-phys-toast').textContent), '「緑の旗をおすと、重力が働きます」と出る');
  ok(row.querySelector('.bai-phys-sum').textContent === '地球・回転しない・当たる相手 3', 'まとめ：' + row.querySelector('.bai-phys-sum').textContent);
  ok($$('.bai-phys-badge').length === 1 && $$('.bai-phys-badge')[0].parentElement.textContent.includes('ボール'), 'スプライトの一覧で、ボールに「物理」のしるし');

  // ---- 設定を変える → ブロックの数字と、動いている変数が変わる ----
  await vm.greenFlag();
  vm.runtime._step();
  await setNum('gravity', 0.17);
  info = U.readInfo(ball);
  ok(argOf(ball, info.setupCall, 0) === '0.17', '重力を0.17にすると、旗のスクリプトの「物理のせってい」の数字が0.17になる');
  const gVar = Object.values(ball.variables).find((v) => v.name === '物理_重力');
  ok(gVar && Number(gVar.value) === 0.17, '動いている最中でも、すぐ変数（物理_重力）に入る');
  ok(row.querySelector('.bai-phys-sum').textContent.startsWith('月'), 'まとめも「月」になる');
  const chip = $$('.bai-phys-pop [data-key="slip"] .bai-phys-chip').find((c) => c.textContent.startsWith('氷'));
  chip.click(); await sleep(10);
  ok(argOf(ball, U.readInfo(ball).setupCall, 1) === '0.95', '「氷」をおすと、すべりやすさ0.95');
  await setNum('mass', 3);
  ok(argOf(ball, U.readInfo(ball).setupCall, 3) === '3', '重さ3');
  // ブロックの数字を直接変えても、まどに出る
  info = U.readInfo(ball);
  const bshadow = (() => { const B = ball.blocks._blocks; const c = B[info.setupCall]; const ids = JSON.parse(c.mutation.argumentids); return B[c.inputs[ids[2]].block]; })();
  ball.blocks.changeBlock({ id: bshadow.id, element: 'field', name: 'TEXT', value: '0.6' });
  vm.runtime.emitProjectChanged();
  await sleep(400);
  ok($('.bai-phys-pop [data-key="bounce"] .bai-phys-num').value === '0.6', 'ブロックの数字（はねかえり0.6）を直接変えると、設定のまどにも出る');

  // ---- こどもが「物理でジャンプ」を使う ----
  const jp = protoOf(ball, PE.P.jump.code);
  const jIds = JSON.parse(jp.mutation.argumentids);
  const kid = { hat: 'kidhat', call: 'kidcall', arg: 'kidarg' };
  ball.blocks.createBlock({ id: kid.hat, opcode: 'event_whenkeypressed', next: kid.call, parent: null, inputs: {}, fields: { KEY_OPTION: { name: 'KEY_OPTION', value: 'space' } }, shadow: false, topLevel: true, x: 0, y: 0 });
  ball.blocks.createBlock({ id: kid.call, opcode: 'procedures_call', next: null, parent: kid.hat, inputs: { [jIds[0]]: { name: jIds[0], block: kid.arg, shadow: kid.arg } }, fields: {}, shadow: false, topLevel: false, mutation: { tagName: 'mutation', children: [], proccode: PE.P.jump.code, argumentids: jp.mutation.argumentids, warp: 'false' } });
  ball.blocks.createBlock({ id: kid.arg, opcode: 'text', next: null, parent: kid.call, inputs: {}, fields: { TEXT: { name: 'TEXT', value: '12' } }, shadow: true, topLevel: false });
  ok(U.usedByKid(ball), '自分のスクリプトで「物理でジャンプ」を使っているとわかる');

  // ---- 回転「する」 → 回転のブロックが入る。ジャンプの呼び出しはそのまま使える ----
  $$('.bai-phys-pop .bai-phys-seg button').find((b) => b.textContent === 'する').click();
  await sleep(20);
  info = U.readInfo(ball);
  ok(info.rotateCode && info.settings.rotate, '回転「する」で、回転のブロックが入り、設定も「する」になる');
  ok(protoOf(ball, PE.P.jump.code).mutation.argumentids === jp.mutation.argumentids, '作り直しても、定義ブロックの入力の番号は同じ（自分のスクリプトの呼び出しがこわれない）');
  ok(Math.abs(info.settings.gravity - 0.17) < 1e-9 && info.settings.mass === 3, '作り直しても、設定の数字はそのまま');
  ok(!!ball.blocks.getBlock(kid.call), '自分のスクリプトは消えない');
  ok(callsOf(ball, PE.P.setup.code).length === 1 && U.readInfo(ball).runners.length === 1, '旗のスクリプトはふえない（1つのまま）');

  // ---- はこにも物理 → おたがいに押し合いのブロックが入る ----
  await select('はこ');
  await clickCheck(true);
  const box = T('はこ');
  const ib = U.readInfo(box);
  info = U.readInfo(ball);
  ok(ib.enabled && ib.interact, 'はこにも物理を入れると、はこは押し合いのブロックが入る（当たる相手にボールがいる）');
  ok(info.interact, 'ボールも、作り直されて押し合いのブロックが入る');
  ok(Object.values(vm.runtime.getTargetForStage().variables).some((v) => v.name === PE.LIST && v.type === 'list'), '押し合い用のリスト「物理_みんな」（すべてのスプライト用）ができる');
  ok(info.targets.map((x) => x.name || x.type).join(',') === '地面,edge,はこ', 'ボールの当たる相手の順番：動かないもの → はし → 物理スプライト（' + info.targets.map((x) => x.name || x.type).join(',') + '）');
  ok($$('.bai-phys-badge').length === 2, '一覧で、ボールとはこに「物理」のしるし');
  ok(protoOf(ball, PE.P.jump.code).mutation.argumentids === jp.mutation.argumentids, 'ボールを作り直しても、入力の番号は同じ');

  // ---- 当たる相手を変える ----
  const tgChip = $$('.bai-phys-pop .bai-phys-tg').find((c) => c.textContent.includes('自分のクローン'));
  tgChip.querySelector('input').checked = true;
  tgChip.querySelector('input').dispatchEvent(new w.Event('change'));
  await sleep(20);
  ok(U.readInfo(box).targets.some((x) => x.type === 'self'), '「自分のクローン」をえらぶと、当たる相手に入る');
  const gChip = $$('.bai-phys-pop .bai-phys-tg').find((c) => c.textContent.trim().startsWith('地面'));
  gChip.querySelector('input').checked = false;
  gChip.querySelector('input').dispatchEvent(new w.Event('change'));
  await sleep(20);
  ok(!U.readInfo(box).targets.some((x) => x.name === '地面'), '「地面」をはずすと、当たる相手から消える');

  // ---- ステージをえらぶと、行が消える ----
  await select('Stage');
  await sleep(30);
  ok($('.bai-phys-row').style.display === 'none', 'ステージをえらんでいるときは、行を出さない');

  // ---- AIに見せる作品の説明では、物理のブロックの中身を出さない ----
  const dump = (await call('getProjectDump', {})).text;
  ok(!/物理_1コマ|物理_よこに/.test(dump), 'AIに見せる説明に、物理のブロックの中身は入らない');
  ok(/物理（重力）: ON/.test(dump) && /物理でジャンプ/.test(dump), 'かわりに「物理（重力）: ON」と、使えるブロックの説明が入る');
  ok(/event_whenkeypressed/.test(dump) && /procedures_call/.test(dump), '自分のスクリプト（スペースでジャンプ）は、ちゃんと入る');
  ok(!/物理_わたしの欄|物理_みんな\[/.test(dump), '物理用の変数・リストは省略');
  ok(dump.length < 12000, '説明が長くなりすぎない（' + dump.length + '文字）');

  // ---- Python の画面 ----
  const sc = await call('getScripts', { sprite: 'ボール' });
  const conv = C.toCode(sc.scripts, 'py', { functions: sc.functions });
  ok(/物理でジャンプ\(12\)/.test(conv.text), 'Python の画面では「物理でジャンプ(12)」と書ける');
  ok(!/物理_/.test(conv.text.split('\n').filter((l) => !/^#/.test(l)).join('\n')), 'Python の画面に、物理の中のブロックは出ない');
  ok(/物理でジャンプ\(強さ\)/.test(conv.text.split('\n')[0]) && !/物理_/.test(conv.text.split('\n')[0]), '「使える関数」に物理でジャンプなどは出るが、中で使うものは出ない');
  ok(conv.skipped.length >= 1 && conv.skipped.every((s) => s.physics), '物理の旗のスクリプトは「ブロックのまま残る」あつかい（' + conv.skipped.length + '）');
  ok(/# 物理（重力）のスクリプトは、ブロックのまま動きます/.test(conv.text) && !/コードにできないブロック/.test(conv.text), 'Python の画面の説明：「物理（重力）のスクリプトは、ブロックのまま動きます」（「コードにできない」とは言わない）');

  // ---- 名前を変える → ブロックの中に書いた名前（文字）も直る ----
  vm.renameSprite(box.id, '木箱');
  await sleep(40);
  ok(U.readInfo(ball).targets.some((x) => x.name === '木箱'), 'はこの名前を「木箱」に変えると、ボールの当たる相手も「木箱」になる');
  ok(U.namesOk(ball) && U.namesOk(box), 'ボールの「当たりを しらべる」と、木箱の「とうろく」の中の名前の文字も直る');
  vm.renameSprite(box.id, 'はこ');
  await sleep(40);
  ok(U.namesOk(ball) && U.namesOk(box) && U.readInfo(ball).targets.some((x) => x.name === 'はこ'), 'もどしても直る');
  // ---- スプライトをコピーする → コピーの中の名前も直る ----
  const before = vm.runtime.targets.length;
  await vm.duplicateSprite(ball.id);
  await sleep(40);
  const dup = vm.runtime.targets.find((x) => x.isOriginal && !x.isStage && /^ボール\d/.test(x.getName()));
  ok(dup && vm.runtime.targets.length === before + 1, 'ボールをコピーすると「' + (dup && dup.getName()) + '」ができる');
  ok(dup && U.readInfo(dup).enabled && U.namesOk(dup), 'コピーにも物理が入っていて、ブロックの中の名前はコピーの名前に直る');
  vm.deleteSprite(dup.id);
  await sleep(40);
  ok(U.readInfo(ball).enabled && U.readInfo(box).enabled, 'コピーを消しても、ほかは動く');
  await select('ボール');
  // ---- パレット（ブロックの一覧）に、物理の中のブロックと変数を出さない ----
  const xb = (s) => new w.DOMParser().parseFromString(s, 'text/xml').documentElement;
  ok(U.hiddenInPalette(xb('<block type="procedures_call"><mutation proccode="物理_1コマ すすめる"/></block>')), 'パレット：「物理_1コマ すすめる」は出さない');
  ok(!U.hiddenInPalette(xb('<block type="procedures_call"><mutation proccode="物理でジャンプ %s"/></block>')), 'パレット：「物理でジャンプ」は出す');
  ok(U.hiddenInPalette(xb('<block type="data_variable"><field name="VARIABLE">物理_一時</field></block>')) && !U.hiddenInPalette(xb('<block type="data_variable"><field name="VARIABLE">物理_速さx</field></block>')), 'パレット：変数は「物理_速さx」などだけ出して、中で使う変数は出さない');
  ok(U.hiddenInPalette({ kind: 'block', type: 'procedures_call', extraState: { proccode: '物理_回して みる %s' } }) && !U.hiddenInPalette({ kind: 'button', text: 'ブロックを作る' }), 'パレット：新しい Scratch の形（JSON）でも同じ');
  const fakeWs = { cb: {}, getToolboxCategoryCallback(k) { return this.cb[k]; }, registerToolboxCategoryCallback(k, f) { this.cb[k] = f; } };
  fakeWs.cb.PROCEDURE = () => [xb('<button text="ブロックを作る"/>'), xb('<block type="procedures_call"><mutation proccode="物理_1コマ すすめる"/></block>'), xb('<block type="procedures_call"><mutation proccode="物理でジャンプ %s"/></block>')];
  w.__blockAiApi.findWorkspace = () => fakeWs;
  U.patchPalette();
  const shown = fakeWs.cb.PROCEDURE(fakeWs);
  ok(shown.length === 2 && shown[1].querySelector('mutation').getAttribute('proccode') === '物理でジャンプ %s', 'パレット：「ブロック定義」の一覧から、中で使うブロックだけがはずれる');
  w.__blockAiApi.findWorkspace = () => null;

  // ---- 作品のブロック数の記録には、物理のブロックを数えない ----
  // （projectLog は10分おきなので、同じ数え方をここで確かめる）
  const physTops = (t) => { const B = t.blocks._blocks; return t.blocks.getScripts().filter((id) => { const b = B[id]; if (b.opcode === 'procedures_definition') return codes().has(B[b.inputs.custom_block.block].mutation.proccode); return false; }); };
  ok(physTops(ball).length > 10, '（物理の定義ブロックが' + physTops(ball).length + 'こ）');

  // ---- チェックをはずす：ジャンプを使っているボール → 物理だけ止める ----
  await select('ボール');
  await clickCheck(false);
  const dlg = $('.bai-phys-dlg');
  ok(dlg && /止めますか/.test(dlg.textContent), '自分で使っているときは「物理を止めますか？」と聞く');
  $$('.bai-phys-dlg button').find((b) => b.textContent === '止める').click();
  await sleep(30);
  info = U.readInfo(ball);
  ok(!info.enabled && info.hasEngine, '止めると、旗のスクリプトだけ消えて、定義ブロックは残る');
  ok(!!ball.blocks.getBlock(kid.call) && !!protoOf(ball, PE.P.jump.code), '「物理でジャンプ」の呼び出しも定義も残る');
  ok($('.bai-phys-row input').checked === false, 'チェックがはずれる');
  // もう一度チェック → また動く
  await clickCheck(true);
  info = U.readInfo(ball);
  ok(info.enabled && info.runners.length === 1, 'もう一度チェックすると、また動く');
  ok(protoOf(ball, PE.P.jump.code).mutation.argumentids === jp.mutation.argumentids, 'ジャンプの入力の番号は、そのまま');

  // ---- 「やめる」では何も変わらない ----
  await select('はこ');
  await clickCheck(false);
  $$('.bai-phys-dlg button').find((b) => b.textContent === 'やめる').click();
  await sleep(20);
  ok(U.readInfo(box).enabled && $('.bai-phys-row input').checked === true, '「やめる」をおすと、何も変わらない（チェックももどる）');

  // ---- チェックをはずす：使っていないはこ → ぜんぶ消す ----
  await clickCheck(false);
  ok(/消しますか/.test($('.bai-phys-dlg').textContent), '使っていないときは「物理のブロックを消しますか？」と聞く');
  $$('.bai-phys-dlg button').find((b) => b.textContent === '消す').click();
  await sleep(30);
  ok(!U.readInfo(box).hasEngine && Object.keys(box.blocks._blocks).length === 0, '消すと、はこの物理のブロックはぜんぶなくなる');
  ok(physVars(box).length === 0, '「物理_」の変数も消える');
  ok(!U.readInfo(ball).interact, 'ボールの押し合いのブロックも、いらなくなったので外れる');

  // ---- ボールもぜんぶ消す → リストも消える ----
  await select('ボール');
  ball.blocks.deleteBlock(kid.hat);
  await clickCheck(false);
  $$('.bai-phys-dlg button').find((b) => b.textContent === '消す').click();
  await sleep(30);
  ok(Object.keys(ball.blocks._blocks).length === 0 && physVars(ball).length === 0, 'ボールも消すと、ブロックも変数もなくなる');
  ok(!Object.values(vm.runtime.getTargetForStage().variables).some((v) => v.name === PE.LIST), '物理のスプライトがなくなったら、リストも消える');
  ok($$('.bai-phys-badge').length === 0, '「物理」のしるしも消える');

  // ---- 旗のスクリプトにこどもがブロックを足していても、止めるときは物理のブロックだけをぬく ----
  await clickCheck(true);
  info = U.readInfo(ball);
  const flag = ball.blocks.getBlock(info.runners[0]);
  ball.blocks.createBlock({ id: 'kidgo', opcode: 'motion_gotoxy', next: flag.next, parent: flag.id, inputs: {}, fields: {}, shadow: false, topLevel: false });
  ball.blocks.getBlock(flag.next).parent = 'kidgo';
  flag.next = 'kidgo';
  info = U.readInfo(ball);
  ok(info.enabled && !!info.setupCall, '旗のスクリプトに自分のブロックを足しても、物理が入っているとわかる');
  U.stopRunners(ball);
  ok(!!ball.blocks.getBlock(flag.id) && ball.blocks.getBlock(flag.id).next === 'kidgo' && ball.blocks.getBlock('kidgo').next === null, '止めると、物理のブロックだけぬけて、自分のブロック（〜へ行く）は残る');
  ok(!U.readInfo(ball).enabled, '物理は止まる');

  dom.window.close();
  setTimeout(() => process.exit(process.exitCode || 0), 50);
})().catch((e) => { console.error(e); process.exit(1); });
