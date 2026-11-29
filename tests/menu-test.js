// ブロックの右クリックメニューのテスト：node tests/menu-test.js
//  いちばん上は「複製」、「AIに聞く」はその下。「削除」は確かめてから
const fs = require('fs');
const { JSDOM } = require('jsdom');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://scratch.mit.edu/projects/1/editor', runScripts: 'outside-only' });
  const w = dom.window;
  let deleted = 0, shown = null, answer = false;
  function BlockSvg() {}
  BlockSvg.prototype.generateContextMenu = function () { return [{ text: '複製', enabled: true, callback() {} }, { text: 'コメントを追加', enabled: true, callback() {} }, { text: 'ブロックを削除', enabled: true, callback() { deleted++; } }]; };
  w.ScratchBlocks = { BlockSvg, ContextMenu: { show(e, options) { shown = options; } } };
  w.confirm = () => answer;
  w.eval(fs.readFileSync('/home/claude/block-ai-assistant/extension/page-bridge.js', 'utf8'));
  await wait(7000); // サーバーの版が読めないので、5秒後に手元の版で動く
  const b = new BlockSvg(); b.id = 'x'; b.type = 'motion_movesteps';
  const opts = b.generateContextMenu();
  ok(opts[0].text === '複製' && opts[1].text === 'AIに聞く', 'いちばん上は「複製」、その下に「AIに聞く」: ' + opts.map((o) => o.text).join(','));
  w.ScratchBlocks.ContextMenu.show({}, opts);
  const del = shown.find((o) => /削除/.test(o.text));
  answer = false; del.callback();
  ok(deleted === 0, '削除の確認で「キャンセル」なら消さない');
  answer = true; del.callback();
  ok(deleted === 1, '削除の確認で「OK」なら消す');
  const ws = [{ text: '12個のブロックを削除', enabled: true, callback() { deleted += 12; } }];
  w.ScratchBlocks.ContextMenu.show({}, ws);
  answer = false; ws[0].callback();
  ok(deleted === 1, '何もないところのメニューの「〇個のブロックを削除」も確かめる');
  process.exit();
})();
