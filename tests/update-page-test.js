// 拡張機能の更新ページ（/update/）のテスト：node tests/update-page-test.js
//  フォルダへの書きこみ（File System Access）を、メモリ上のにせのフォルダでためす
const fs = require('fs');
const { JSDOM } = require('jsdom');
const R = '/home/claude/block-ai-assistant/public';
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function fakeDir(name, files) {
  const d = { kind: 'directory', name, files: {}, dirs: {} };
  Object.assign(d, {
    async getFileHandle(n, o) {
      if (!(n in d.files)) { if (!(o && o.create)) throw new Error('NotFound'); d.files[n] = ''; }
      return { async getFile() { return { text: async () => d.files[n] }; }, async createWritable() { let buf = ''; return { write: async (b) => { buf = typeof b === 'string' ? b : await b.text(); }, close: async () => { d.files[n] = buf; } }; } };
    },
    async getDirectoryHandle(n, o) { if (!d.dirs[n]) { if (!(o && o.create)) throw new Error('NotFound'); d.dirs[n] = fakeDir(n, {}); } return d.dirs[n]; },
    async queryPermission() { return 'granted'; }, async requestPermission() { return 'granted'; }
  });
  Object.assign(d.files, files);
  return d;
}
async function run(picked) {
  const html = fs.readFileSync(R + '/update/index.html', 'utf8').replace(/<script>[\s\S]*<\/script>/, '');
  const dom = new JSDOM(html, { url: 'https://block-ai-assistant.pages.dev/update/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.fetch = async (u) => {
    const p = new URL(u, 'https://block-ai-assistant.pages.dev/').pathname;
    const f = R + p;
    if (!fs.existsSync(f)) return { ok: false };
    const buf = fs.readFileSync(f);
    return { ok: true, json: async () => JSON.parse(buf.toString()), blob: async () => ({ text: async () => buf.toString('latin1') }) };
  };
  w.indexedDB = { open() { const q = {}; setTimeout(() => q.onerror && q.onerror(), 0); return q; } };
  w.showDirectoryPicker = async () => picked;
  w.eval(fs.readFileSync(R + '/update/index.html', 'utf8').match(/<script>([\s\S]*)<\/script>/)[1]);
  await wait(50);
  w.document.querySelector('.go').click();
  await wait(400);
  return w;
}
(async () => {
  const oldManifest = JSON.stringify({ name: 'ブロックAIアシスタント', version: '0.13.0' });
  // 1) 拡張機能のフォルダを選ぶ → 上書きされる
  let dir = fakeDir('block-ai-extension', { 'manifest.json': oldManifest, 'content.js': 'old', 'memo.txt': 'keep' });
  let w = await run(dir);
  const latest = JSON.parse(fs.readFileSync(R + '/download/files.json', 'utf8')).version;
  ok(JSON.parse(dir.files['manifest.json']).version === latest && dir.files['content.js'] !== 'old', '同じ名前のファイルを上書きする（' + latest + '）');
  ok(dir.dirs.icons && 'icon16.png' in dir.dirs.icons.files, 'フォルダの中（icons）も書く');
  ok(dir.files['memo.txt'] === 'keep', 'ほかのファイルは消さない');
  ok(/更新しました/.test(w.document.querySelector('.out').textContent) && !w.document.querySelector('.done').hidden, '終わったら、切りかえの手順を出す');
  // 2) ひとつ外側のフォルダを選んでも、中の block-ai-extension を使う
  const outer = fakeDir('外', {});
  outer.dirs['block-ai-extension'] = fakeDir('block-ai-extension', { 'manifest.json': oldManifest });
  await run(outer);
  ok(JSON.parse(outer.dirs['block-ai-extension'].files['manifest.json']).version === latest, 'ひとつ外側のフォルダを選んでも、中の拡張機能のフォルダを書きかえる');
  // 3) ちがうフォルダ → 書かない
  const wrong = fakeDir('写真', { 'a.jpg': 'x' });
  w = await run(wrong);
  ok(!('manifest.json' in wrong.files) && /拡張機能のフォルダではない/.test(w.document.querySelector('.out').textContent), 'ちがうフォルダを選んだら、何も書かずに知らせる');
  process.exit();
})();
