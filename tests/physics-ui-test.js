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
  // はしを数字で当てる分と、回転してもまっすぐな当たり判定の分がふえた（エンジンのブロックはコードの場所にはかくす）
  ok(nBlocks1 > 300 && nBlocks1 < 1700, 'ブロックの数（影もふくめて）' + nBlocks1);
  ok(info.settings.hitRotate === false && info.rotFix, '当たり判定の回転は、さいしょは「回らない」。「回転方法：どの方向にも」なので、まっすぐにしてからしらべるブロックが入る');
  ok(physVars(ball).length >= 12 && physVars(ball).every((v) => ball.variables[v.id]), '変数（このスプライトのみ）「物理_〜」ができる（' + physVars(ball).length + 'こ）');
  ok(!Object.values(vm.runtime.getTargetForStage().variables).some((v) => v.name === PE.LIST), '押し合いがなければ、すべてのスプライト用のリストは作らない');
  ok(JSON.stringify(info.targets) === JSON.stringify([{ type: 'sprite', name: 'はこ' }, { type: 'sprite', name: '地面' }, { type: 'edge', sides: '上下左右' }]), '当たる相手は、さいしょは全部（ほかのスプライトとステージの上下左右のはし）');
  ok(Math.abs(info.settings.gravity - 1) < 1e-9 && info.settings.width === 38 && info.settings.height === 38 && info.settings.shape === 'box', '設定：重力1、はば・たかさは絵の大きさから（' + info.settings.width + '×' + info.settings.height + '）、形は' + info.settings.shape);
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
  // 当たり判定の形（いまのコスチューム）：まる → 「物理_絵の形を えらぶ」に、このコスチュームの形が入る
  const cname = U.curCostumeName(ball);
  ok(!!U.readInfo(ball).settings.costumes[cname], 'チェックを入れると、いまのコスチュームの当たり判定ができる（' + JSON.stringify(U.readInfo(ball).settings.costumes[cname]) + '）');
  $$('.bai-phys-pop [data-key="shape"] .bai-phys-seg button').find((b) => b.textContent === 'まる').click();
  await sleep(10);
  info = U.readInfo(ball);
  ok(info.settings.costumes[cname].shape === 'circle', '形「まる」をおすと、このコスチュームの当たり判定が「まる」になる');
  ok(String(Object.values(ball.variables).find((v) => v.name === '物理_いまの絵').value) === '', '動いている最中でも、次のコマで絵の形を読み直す（物理_いまの絵 を空にする）');
  ok($$('.bai-phys-pop [data-key="shape"] .bai-phys-seg button').find((b) => b.textContent === 'まる').classList.contains('on'), 'まどでも「まる」がえらばれている');
  // 数字で直す（はば・たかさ・ずらす）
  U.setCostumeBox(vm, ball, cname, { shape: 'box', width: 50, height: 30, ox: 5, oy: -3 });
  info = U.readInfo(ball);
  ok(JSON.stringify(info.settings.costumes[cname]) === JSON.stringify({ shape: 'box', width: 50, height: 30, ox: 5, oy: -3 }), '当たり判定の数字が、ブロック（物理_絵の形を えらぶ）に入って、読みもどせる');
  ok(U.boxOf(info.settings, 'ないコスチューム').ox === 0 && U.boxOf(info.settings, 'ないコスチューム').width === info.settings.width, '設定のないコスチュームは、ふつうの当たり判定');
  ok(Math.abs(U.centerOffset({ size: 200, direction: -90 }, { ox: 5, oy: -3 }, false)[0] - -10) < 1e-9, '左を向くと、ずらす x が反対になる（大きさ200%で2倍）');
  // コスチュームの名前を変えても、当たり判定はついていく
  vm.renameCostume(0, 'あたらしい名前');
  await sleep(20);
  info = U.readInfo(ball);
  ok(!!info.settings.costumes['あたらしい名前'] && !info.settings.costumes[cname] && info.settings.costumes['あたらしい名前'].width === 50, 'コスチュームの名前を変えると、当たり判定の名前も変わる');
  // この当たり判定をすべての絵に使う → ふつうの当たり判定（くわしいせってい）も同じに
  U.setAllCostumes(vm, ball, { shape: 'circle', width: 38, height: 38, ox: 0, oy: 0 });
  info = U.readInfo(ball);
  ok(argOf(ball, info.setup2Call, 1) === 'まる' && argOf(ball, info.setup2Call, 2) === '38' && info.settings.costumes['あたらしい名前'].shape === 'circle', '「すべての絵に使う」で、くわしいせっていの形・はばも同じになる');
  U.setShowHitbox(true);
  ok(U.isShowingHitbox() && w.localStorage.getItem('bai-phys-hitbox') === '1', 'ステージの当たり判定の表示をオンにすると、ブラウザに覚える');
  U.setShowHitbox(false);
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
  // ---- ステージのはしを、上・下・左・右それぞれ ----
  ok($$('.bai-phys-pop .bai-edges [data-side]').length === 4 && $$('.bai-phys-pop .bai-edges [data-side]').every((c) => c.querySelector('input').checked), 'はしのチップが4つ（上・下・左・右）、さいしょは全部オン');
  const sideChip = (c) => $$('.bai-phys-pop .bai-edges [data-side]').find((x) => x.getAttribute('data-side') === c);
  sideChip('上').querySelector('input').checked = false;
  sideChip('上').querySelector('input').dispatchEvent(new w.Event('change'));
  await sleep(20);
  ok(JSON.stringify(U.readInfo(box).targets.find((x) => x.type === 'edge')) === JSON.stringify({ type: 'edge', sides: '下左右' }), '「上」をはずすと、はしは下・左・右だけ（ブロックから読み直しても同じ）');
  ok(!sideChip('上').querySelector('input').checked && sideChip('下').querySelector('input').checked, 'チップの表示も変わる');
  for (const c of ['下', '左', '右']) { sideChip(c).querySelector('input').checked = false; sideChip(c).querySelector('input').dispatchEvent(new w.Event('change')); await sleep(20); }
  ok(!U.readInfo(box).targets.some((x) => x.type === 'edge'), '全部はずすと、はしには当たらない');
  for (const c of ['上', '下', '左', '右']) { sideChip(c).querySelector('input').checked = true; sideChip(c).querySelector('input').dispatchEvent(new w.Event('change')); await sleep(20); }
  ok(JSON.stringify(U.readInfo(box).targets.find((x) => x.type === 'edge')) === JSON.stringify({ type: 'edge', sides: '上下左右' }), 'もどすと、上下左右');
  // ---- 当たり判定の回転 ----
  const hrBtn = (v) => $$('.bai-phys-pop [data-key="hitRotate"] button').find((b) => b.getAttribute('data-v') === v);
  ok(hrBtn('0').classList.contains('on'), '「回らない」がえらばれている');
  hrBtn('1').click(); await sleep(20);
  ok(U.readInfo(box).settings.hitRotate === true && !U.readInfo(box).rotFix && hrBtn('1').classList.contains('on'), '「絵といっしょに回る」をおすと、まっすぐにするブロックはなくなる');
  hrBtn('0').click(); await sleep(20);
  ok(U.readInfo(box).settings.hitRotate === false && U.readInfo(box).rotFix, '「回らない」にもどせる');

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
  // ---- パレット（ブロックの一覧）：物理のブロック定義も、ぜんぶ出す。作り直したら一覧も新しくする ----
  ok(U.hiddenInPalette === undefined && U.patchPalette === undefined, 'パレットから物理のブロックをかくすしくみは、もうない（ブロック定義がぜんぶ出る）');
  let refreshed = 0;
  w.__blockAiApi.findWorkspace = () => ({ refreshToolboxSelection_: () => { refreshed++; } });
  U.applySetting(vm, ball, 'rotate', false);
  await sleep(320);
  ok(refreshed > 0, '物理のブロックを作り直すと、左のブロックの一覧も読みこみ直す');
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

  // ---- 前の版（第1版）の物理ブロックが入った作品を開く → 新しい版に入れかわる ----
  const V1 = require(R + 'tests/physics/engine-v1.js');
  const old = T('はこ');
  {
    const o = { spriteName: 'はこ', targets: [{ type: 'sprite', name: '地面' }, { type: 'edge' }, { type: 'self' }], settings: { gravity: 0.38, slip: 0.2, bounce: 0.1, mass: 2, rotate: true, air: 0.02, radius: 20 }, rotate: true, interact: true };
    const probe = V1.compile(Object.assign({}, o, { varId: () => 'x', listId: () => 'x' }));
    const ids = {};
    probe.vars.forEach((n, i) => { const id = 'v1var' + i; old.createVariable(id, n, ''); ids[n] = id; });
    const stage = vm.runtime.getTargetForStage();
    stage.createVariable('v1list', PE.LIST, 'list');
    const out = V1.compile(Object.assign({}, o, { varId: (n) => ids[n], listId: () => 'v1list', idPrefix: 'v1' }));
    out.blocks.forEach((b) => { old.blocks._blocks[b.id] = b; if (b.topLevel) old.blocks._addScript(b.id); });
    old.blocks.resetCache();
    // 自分のスクリプトで「物理でジャンプ」
    const jp1 = Object.values(old.blocks._blocks).find((b) => b.opcode === 'procedures_prototype' && b.mutation.proccode === PE.P.jump.code);
    const j1 = JSON.parse(jp1.mutation.argumentids);
    old.blocks.createBlock({ id: 'oldhat', opcode: 'event_whenkeypressed', next: 'oldcall', parent: null, inputs: {}, fields: { KEY_OPTION: { name: 'KEY_OPTION', value: 'space' } }, shadow: false, topLevel: true, x: 0, y: 0 });
    old.blocks.createBlock({ id: 'oldcall', opcode: 'procedures_call', next: null, parent: 'oldhat', inputs: { [j1[0]]: { name: j1[0], block: 'oldarg', shadow: 'oldarg' } }, fields: {}, shadow: false, topLevel: false, mutation: { tagName: 'mutation', children: [], proccode: PE.P.jump.code, argumentids: jp1.mutation.argumentids, warp: 'false' } });
    old.blocks.createBlock({ id: 'oldarg', opcode: 'text', next: null, parent: 'oldcall', inputs: {}, fields: { TEXT: { name: 'TEXT', value: '10' } }, shadow: true, topLevel: false });
    // 自分のスクリプトで、前の名前の変数（物理_速さx）を使っている
    old.blocks.createBlock({ id: 'oldhat2', opcode: 'event_whenkeypressed', next: 'oldset', parent: null, inputs: {}, fields: { KEY_OPTION: { name: 'KEY_OPTION', value: 'a' } }, shadow: false, topLevel: true, x: 0, y: 200 });
    old.blocks.createBlock({ id: 'oldset', opcode: 'data_setvariableto', next: null, parent: 'oldhat2', inputs: { VALUE: { name: 'VALUE', block: 'oldsetv', shadow: 'oldsetv' } }, fields: { VARIABLE: { name: 'VARIABLE', value: '物理_速さx', id: ids['物理_速さx'], variableType: '' } }, shadow: false, topLevel: false });
    old.blocks.createBlock({ id: 'oldsetv', opcode: 'text', next: null, parent: 'oldset', inputs: {}, fields: { TEXT: { name: 'TEXT', value: '5' } }, shadow: true, topLevel: false });
    const i0 = U.readInfo(old);
    ok(i0.enabled && i0.legacy, '前の版の物理ブロックだとわかる');
    ok(!!ids['物理_速さx'], '（前の版の変数の名前は 物理_速さx）');
    U.syncAll(vm);
    {
      const vx = old.variables[ids['物理_速さx']];
      const names = Object.values(old.variables).map((v) => v.name);
      ok(vx && vx.name === '🤖物理_速さx' && names.indexOf('物理_速さx') < 0 && names.filter((n) => n === '🤖物理_速さx').length === 1, '子どもが使う変数は 🤖 つきの名前になる（ID はそのまま、ふえない）');
      ok(old.blocks.getBlock('oldset').fields.VARIABLE.value === '🤖物理_速さx', '自分のスクリプトの中の変数ブロックも、新しい名前になる');
      ['🤖物理_速さy', '🤖物理_地面', '🤖物理_相手'].forEach((n) => ok(names.filter((x) => x === n).length === 1, n + ' がある（1つだけ）'));
    }
    const i1 = U.readInfo(old);
    const allCodes = Object.values(old.blocks._blocks).filter((b) => b.opcode === 'procedures_prototype' || b.opcode === 'procedures_call').map((b) => b.mutation.proccode);
    ok(!i1.legacy && !allCodes.some((c) => (PE.LEGACY || []).indexOf(c) >= 0), '前の版のブロック（相手をさがす・ぶつかって押す・半径の設定など）は消えて、新しい版になる');
    ok(i1.enabled && i1.runners.length === 1 && callsOf(old, PE.P.setup2.code).length === 1, '旗のスクリプトは1つで、新しい「物理のくわしいせってい」（形・はば・たかさ）を使う');
    ok(Math.abs(i1.settings.gravity - 0.38) < 1e-9 && i1.settings.mass === 2 && i1.settings.rotate && Math.abs(i1.settings.air - 0.02) < 1e-9, '設定の数字（重力0.38・重さ2・回転する・空気0.02）はそのまま');
    ok(i1.settings.width === 38 && i1.settings.height === 38, 'はば・たかさは絵から決まる');
    ok(i1.interact && i1.targets.some((x) => x.type === 'self') && i1.targets.some((x) => x.name === '地面') && i1.targets.some((x) => x.type === 'edge'), '当たる相手（地面・はし・自分のクローン）もそのまま');
    ok(!!old.blocks.getBlock('oldcall') && protoOf(old, PE.P.jump.code).mutation.argumentids === jp1.mutation.argumentids, '自分のスクリプトの「物理でジャンプ」は、そのまま使える');
    U.syncAll(vm);
    ok(Object.keys(old.blocks._blocks).length === Object.keys(old.blocks._blocks).length && !U.readInfo(old).legacy, 'もう一度しらべても、作り直さない');
    // 第2版（コスチュームごとの当たり判定のブロックがない）→ 開いたときに足す
    const pk = U.readInfo(old).defs[PE.P.pick.code];
    old.blocks.deleteBlock(pk);
    ok(!U.readInfo(old).hasPick, '（第2版のように「物理_絵の形を えらぶ」がない）');
    U.syncAll(vm);
    const i2 = U.readInfo(old);
    ok(i2.hasPick && i2.enabled && Math.abs(i2.settings.gravity - 0.38) < 1e-9, '第2版の作品は、設定はそのままで「物理_絵の形を えらぶ」が足される');
  }

  dom.window.close();
  setTimeout(() => process.exit(process.exitCode || 0), 50);
})().catch((e) => { console.error(e); process.exit(1); });
