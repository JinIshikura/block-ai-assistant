// 古い拡張機能へのお知らせのテスト：node tests/version-test.js
const fs = require('fs');
const { execSync } = require('child_process');
const { JSDOM } = require('jsdom');
const R = '/home/claude/block-ai-assistant/';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const config = JSON.parse(fs.readFileSync(R + 'public/config.json', 'utf8'));
const manifest = JSON.parse(fs.readFileSync(R + 'extension/manifest.json', 'utf8'));
async function buttonsFor(version) {
  const dom = new JSDOM('<!doctype html><body><div class="menu-bar_main-menu_x"></div></body>', { url: 'https://scratch.mit.edu/projects/9/editor', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.chrome = { runtime: { getManifest: () => ({ version }), sendMessage() {} } };
  w.fetch = async () => ({ ok: true, json: async () => config });
  w.eval(fs.readFileSync(R + 'extension/content.js', 'utf8'));
  await wait(300);
  return [...w.document.querySelectorAll('.block-ai-menu-btn')].map((b) => b.textContent);
}
(async () => {
  const upd = config.menu.buttons.find((b) => b.view === 'update');
  ok(upd && upd.onlyBelow === config.latestExtension && config.latestExtension === manifest.version, '最新版の番号が、拡張機能・お知らせのボタン・config でそろっている（' + manifest.version + '）');
  const zipManifest = JSON.parse(execSync('unzip -p ' + R + 'public/download/block-ai-extension.zip block-ai-extension/manifest.json').toString());
  ok(zipManifest.version === manifest.version, 'サーバーで配るZIPが最新版（tools/pack-extension.sh で作りなおす）');
  const old = await buttonsFor('0.15.0');
  ok(old.some((t) => /新しい拡張機能/.test(t)), '古い拡張機能では「新しい拡張機能があります」が出る');
  const cur = await buttonsFor(manifest.version);
  ok(!cur.some((t) => /新しい拡張機能/.test(t)) && cur.includes('AIに聞く'), '最新版では出ない');
  process.exit();
})();
