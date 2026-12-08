// 拡張機能の見守り（background.js）のテスト：node tests/bg-test.js
const fs = require('fs');
const vm = require('vm');
const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const posts = [];
let active = true; let classTime;
let tab = { id: 1, windowId: 1, url: 'https://scratch.mit.edu/projects/1/editor', title: 'Scratch', active: true };
let focused = true;
const L = {};
const on = (n) => ({ addListener: (f) => { (L[n] = L[n] || []).push(f); } });
const local = {}; const session = {};
const store = (o) => ({ get: async (k) => (k in o ? { [k]: o[k] } : {}), set: async (v) => Object.assign(o, v), remove: async (k) => { delete o[k]; } });
let badge = '';
let startTabs = null; const tabOps = [];
let diskVer = '0.17.0'; let reloaded = 0; let cmdNow = null;
let now = 1000000;
const ctx = {
  Date: Object.assign(function () { return new Date(now); }, { now: () => now }),
  console, URL, Uint8Array, setTimeout, String, btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
  fetch: async (url, opt) => {
    if (String(url).startsWith('chrome-extension://x/manifest.json')) return { json: async () => ({ version: diskVer }) };
    if (String(url).includes('action=config')) return { json: async () => ({ active, classTime, awaySec: 30 }) };
    if (opt && opt.method === 'POST') { const b = JSON.parse(opt.body); posts.push(b); if (b.action === 'cmd') return { json: async () => ({ ok: true, cmd: cmdNow }) }; return { json: async () => ({ ok: true }) }; }
    return { blob: async () => { throw new Error('no'); } };
  },
  chrome: {
    storage: { local: store(local), session: store(session) },
    tabs: { query: async () => (startTabs || [tab]), update: async (id, o) => { tabOps.push(['update', id, o.url]); }, create: async (o) => { tabOps.push(['create', o.url]); }, captureVisibleTab: async () => 'data:image/jpeg;base64,AAAA', onActivated: on('act'), onUpdated: on('upd'), onCreated: on('created') },
    windows: { update: async () => {}, getLastFocused: async () => ({ id: 1, focused }), onFocusChanged: on('focus') },
    alarms: { create() {}, onAlarm: on('alarm') },
    runtime: { getURL: (p) => 'chrome-extension://x/' + p, getManifest: () => ({ version: '0.17.0' }), reload: () => { reloaded++; }, onStartup: on('start'), onInstalled: on('inst'), onMessage: on('msg') },
    action: { setBadgeText: async (o) => { badge = o.text; }, setBadgeBackgroundColor: async () => {}, setTitle: async () => {} }
  }
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('extension/background.js', 'utf8'), ctx);
const tick = async () => { for (const f of L.alarm) await f({ name: 'tick' }); };
const act = async () => { for (const f of L.act) await f({}); await new Promise((r) => setTimeout(r, 30)); };
(async () => {
  await new Promise((r) => L.msg[0]({ type: 'auth', token: 'a'.repeat(64) }, {}, r));
  ok(local.mtoken === 'a'.repeat(64), 'ログインした生徒の合言葉を保存する');
  await tick();
  ok(badge === 'REC' && posts.some((p) => p.action === 'shot' && p.url.includes('scratch')), '教室の時間は REC を出して、スクショを送る');
  posts.length = 0;
  tab = Object.assign({}, tab, { url: 'https://www.youtube.com/', title: 'YouTube' }); await act();
  ok(session.away && session.away.pages[0].title === 'YouTube' && !posts.length, 'Scratch から離れたら記録を始める（まだ送らない）');
  now += 40e3; await act();
  ok(posts.some((p) => p.action === 'away' && p.open && p.pages[0].title === 'YouTube'), '30秒以上離れたら、続いている記録として送る');
  tab = Object.assign({}, tab, { url: 'https://www.google.com/', title: 'Google' }); now += 5e3; await act();
  ok(session.away.pages.length === 2, '見ていたページの変化も記録する');
  posts.length = 0;
  tab = Object.assign({}, tab, { url: 'https://scratch.mit.edu/projects/1/editor', title: 'Scratch' }); now += 5e3; await act();
  const last = posts.filter((p) => p.action === 'away').pop();
  ok(last && !last.open && last.end - last.start === 50e3 && !session.away, 'Scratch にもどったら、終わった記録として送る（50秒）');
  posts.length = 0;
  tab = Object.assign({}, tab, { url: 'https://www.youtube.com/', title: 'YouTube' }); await act();
  now += 10e3; tab = Object.assign({}, tab, { url: 'https://scratch.mit.edu/', title: 'Scratch' }); await act();
  ok(!posts.some((p) => p.action === 'away'), '短い（30秒未満）よそ見は記録しない');
  active = false; now += 10 * 60e3; posts.length = 0; await tick();
  ok(badge === '' && !posts.length, '教室の時間外は何も送らず、REC も消える');
  // フォルダのファイルが新しくなっていたら、自分で読みこみ直す
  ok(reloaded === 0, 'ファイルが同じ版なら、読みこみ直さない');
  diskVer = '0.18.0'; await tick();
  ok(reloaded === 1, 'フォルダのファイルが新しい版になったら、拡張機能を読みこみ直す');
  // 先生が開かせたいページ
  startTabs = [{ id: 1, url: 'https://scratch.mit.edu/projects/1/editor' }]; tabOps.length = 0; local.mtoken = local.mtoken || 'tok';
  cmdNow = { id: 'c1', url: 'https://block-ai-assistant.pages.dev/portal/' };
  active = false; now += 4 * 60e3; posts.length = 0;
  for (const f of L.alarm) await f({ name: 'cmd' }); await new Promise((r) => setTimeout(r, 50));
  ok(!posts.some((p) => p.action === 'cmd') && tabOps.length === 0, '教室の時間外は、先生の指示を聞きにいかない（ページも開かない）');
  active = true; now += 4 * 60e3;
  for (const f of L.alarm) await f({ name: 'cmd' }); await new Promise((r) => setTimeout(r, 50));
  ok(tabOps.some((o) => o[0] === 'create' && o[1] === cmdNow.url) && posts.some((p) => p.action === 'cmdAck' && p.id === 'c1'), '先生の指示のページを新しいタブで開き、開いたことを知らせる');
  tabOps.length = 0;
  for (const f of L.alarm) await f({ name: 'cmd' }); await new Promise((r) => setTimeout(r, 50));
  ok(tabOps.length === 0, '同じ指示では、もう一度は開かない');
  cmdNow = null; startTabs = null;
  // 新しいタブ：Chrome はそのまま
  tabOps.length = 0;
  for (const f of L.created) f({ id: 5, pendingUrl: 'chrome://newtab/' });
  await new Promise((r) => setTimeout(r, 20));
  ok(tabOps.length === 0, 'Chrome では、新しいタブはふつうのまま');
  // Edge で動かしたとき
  { const L0 = {}; Object.keys(L).forEach((k) => { L0[k] = L[k].slice(); }); L.created = [];
    const ctx2 = Object.assign({}, ctx, { navigator: { userAgent: 'Mozilla/5.0 Chrome/142.0 Safari/537.36 Edg/142.0' } });
    ctx2.chrome = Object.assign({}, ctx.chrome, { tabs: Object.assign({}, ctx.chrome.tabs, { update: (id, o) => { tabOps.push(['update', id, o.url]); return Promise.resolve(); } }) });
    vm.createContext(ctx2); vm.runInContext(fs.readFileSync('extension/background.js', 'utf8'), ctx2);
    for (const f of L.created) f({ id: 6, pendingUrl: 'edge://newtab/' });
    await new Promise((r) => setTimeout(r, 20));
    ok(tabOps.some((o) => o[1] === 6 && o[2] === 'https://block-ai-assistant.pages.dev/portal/'), 'Edge では、新しいタブを開くとポータルになる');
    tabOps.length = 0;
    for (const f of L.created) f({ id: 7, pendingUrl: 'https://example.com/' });
    await new Promise((r) => setTimeout(r, 20));
    ok(tabOps.length === 0, 'Edge でも、ふつうのページを開いたタブはそのまま');
    active = false; now += 4 * 60e3;
    for (const f of L.created) f({ id: 9, pendingUrl: 'edge://newtab/' });
    await new Promise((r) => setTimeout(r, 20));
    ok(tabOps.length === 0, 'Edge でも、教室の時間外は新しいタブがふつうのまま');
    active = true; now += 4 * 60e3;
    Object.keys(L).forEach((k) => { L[k] = L0[k] || []; }); }
  // 起動したらポータルを開く
  startTabs = [{ id: 7, url: 'chrome://newtab/' }];
  for (const f of L.start) f();
  await new Promise((r) => setTimeout(r, 1000));
  ok(tabOps.some((o) => o[0] === 'update' && o[1] === 7 && o[2] === 'https://block-ai-assistant.pages.dev/portal/'), 'Chromeを起動したら、空のタブをポータルにする');
  tabOps.length = 0; startTabs = [{ id: 8, url: 'https://block-ai-assistant.pages.dev/portal/' }];
  for (const f of L.start) f();
  await new Promise((r) => setTimeout(r, 1000));
  ok(tabOps.length === 1 && tabOps[0][2] === undefined, 'ポータルがもう開いていれば、増やさない');
  // 教室の時間外は、起動してもポータルを開かない
  tabOps.length = 0; startTabs = [{ id: 10, url: 'chrome://newtab/' }]; active = false; now += 4 * 60e3;
  for (const f of L.start) f();
  await new Promise((r) => setTimeout(r, 1000));
  ok(tabOps.length === 0, '教室の時間外は、起動してもポータルを開かない（ふつうに起動）');
  // 「記録する」を外していても、教室の時間ならポータルは開く
  tabOps.length = 0; active = false; classTime = true; now += 4 * 60e3;
  for (const f of L.start) f();
  await new Promise((r) => setTimeout(r, 1000));
  ok(tabOps.some((o) => o[1] === 10), '記録を止めていても、教室の時間ならポータルを開く');
  process.exit();
})();
