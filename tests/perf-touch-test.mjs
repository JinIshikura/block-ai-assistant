// 「〜に触れた」を速く調べるしくみ（perf.js の installFastTouching）のテスト
//  本物の scratch-render（ヘッドレスの Chrome）で、いろいろな絵・場所・向き・大きさ・効果のスプライトを置いて、
//  もともとの調べ方と、まったく同じ答えになるかを、たくさんの組み合わせでくらべる。速さもはかる。
//  node tests/perf-touch-test.mjs
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const NM = '/home/claude/testenv/node_modules';
const D = '/home/claude/block-ai-assistant/tests/physics';
const R = '/home/claude/block-ai-assistant/';
const files = {
  '/lib/scratch-vm.js': NM + '/scratch-vm/dist/web/scratch-vm.js',
  '/lib/scratch-render.js': NM + '/scratch-render/dist/web/scratch-render.js',
  '/lib/scratch-storage.js': NM + '/scratch-storage/dist/web/scratch-storage.js',
  '/physics-engine.js': R + 'public/bridge/physics-engine.js',
  '/page.html': D + '/page.html',
  '/perf.js': R + 'public/bridge/perf.js'
};
const SV = JSON.parse(fs.readFileSync(D + '/svgs.json', 'utf8'));
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
const p = await b.newPage();
p.on('pageerror', (e) => console.log('pageerror', e.message));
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
await p.goto('http://t.local/page.html');
await p.waitForFunction(() => window.ready);
await p.addScriptTag({ content: 'window.__baiPerfNoBoot = true;' });
await p.addScriptTag({ url: 'http://t.local/perf.js' });
const res = await p.evaluate(async () => {
  await makeVM();
  const names = ['ball', 'box', 'ground', 'wall', 'slope26', 'slope45', 'ledge', 'plank', 'player', 'bigbox'];
  const targets = [{ isStage: true, name: 'Stage', variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0,
    costumes: [{ name: 'bg', assetId: MD5.empty, md5ext: MD5.empty + '.svg', dataFormat: 'svg', rotationCenterX: 240, rotationCenterY: 180 }], sounds: [], volume: 100, layerOrder: 0, tempo: 60, videoTransparency: 50, videoState: 'on', textToSpeechLanguage: null }];
  for (let i = 0; i < 20; i++) {
    const k = names[i % names.length];
    const [w, h] = SIZE[k];
    targets.push({ isStage: false, name: 'S' + i, variables: {}, lists: {}, broadcasts: {}, blocks: {}, comments: {}, currentCostume: 0,
      costumes: [{ name: k, assetId: MD5[k], md5ext: MD5[k] + '.svg', dataFormat: 'svg', rotationCenterX: w / 2 + (i % 3) * 3, rotationCenterY: h / 2 }],
      sounds: [], volume: 100, layerOrder: i + 1, visible: true, x: 0, y: 0, size: 100, direction: 90, draggable: false, rotationStyle: 'all around' });
  }
  await vm.loadProject(JSON.stringify({ targets, monitors: [], extensions: [], meta: { semver: '3.0.0', vm: '0.2.0', agent: '' } }));
  for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 50)); renderer.draw(); }
  const SR = window.ScratchRender.default || window.ScratchRender;
  const orig = SR.prototype.isTouchingDrawables;
  const state = { settings: { fastTouching: true } };
  window.__baiPerfLib.installFastTouching(renderer, state);
  const fast = renderer.isTouchingDrawables;
  const sprites = vm.runtime.targets.filter((t) => !t.isStage);
  // くり返しても同じになる乱数
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let n = 0, mismatch = 0, trueN = 0, fastN = 0;
  const bad = [];
  let tOrig = 0, tFast = 0;
  for (let it = 0; it < 400; it++) {
    for (const t of sprites) {
      const spread = it % 2 ? 420 : 200;
      t.setXY((rnd() - 0.5) * spread + (rnd() < 0.3 ? 0.5 : 0), (rnd() - 0.5) * spread * 0.75);
      const r = rnd();
      t.setDirection(r < 0.3 ? 90 : r < 0.45 ? 0 : r < 0.6 ? -90 : r < 0.7 ? 180 : rnd() * 360 - 180);
      t.setSize(rnd() < 0.5 ? 100 : 30 + rnd() * 250);
      t.setVisible(rnd() > 0.05);
      t.clearEffects();
      if (it % 4 === 3 && rnd() < 0.08) t.setEffect(['ghost', 'fisheye', 'whirl', 'pixelate', 'mosaic', 'color'][Math.floor(rnd() * 6)], rnd() * 100);
    }
    for (const t of sprites) {
      const others = sprites.filter((o) => o !== t && rnd() < 0.3).map((o) => o.drawableID);
      if (!others.length) continue;
      const a0 = performance.now();
      const A = orig.call(renderer, t.drawableID, others);
      const a1 = performance.now();
      const B = fast.call(renderer, t.drawableID, others);
      const a2 = performance.now();
      tOrig += a1 - a0; tFast += a2 - a1;
      n++;
      if (A) trueN++;
      if (!!A !== !!B) { mismatch++; if (bad.length < 5) bad.push({ it, t: t.getName(), A, B, x: t.x, y: t.y, d: t.direction, s: t.size }); }
    }
  }
  return { n, mismatch, trueN, bad, tOrig, tFast, fast: state.touchFast, slow: state.touchSlow };
});
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log((c ? 'OK  ' : 'NG  ') + msg); };
ok(res.mismatch === 0, '速い調べ方と、もともとの調べ方の答えが同じ（' + res.n + ' 回のうち、ちがい ' + res.mismatch + '、触れていた ' + res.trueN + '）' + (res.bad.length ? ' ' + JSON.stringify(res.bad) : ''));
ok(res.trueN > res.n * 0.2 && res.trueN < res.n * 0.9, '触れている・いないの両方を十分にためした');
ok(res.slow > 0 && res.fast > 0, '効果があるときは、もともとの調べ方にまかせる（速い ' + res.fast + '、もともと ' + res.slow + '）');
console.log('    速さ：もともと ' + res.tOrig.toFixed(0) + 'ms → 速い調べ方 ' + res.tFast.toFixed(0) + 'ms（' + (res.tOrig / res.tFast).toFixed(1) + '倍）');
console.log(fails ? '失敗 ' + fails : 'ぜんぶOK');
await b.close();
if (fails) process.exitCode = 1;
