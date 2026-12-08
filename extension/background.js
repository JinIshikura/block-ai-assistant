/* 見守り（日曜の教室の時間だけ）。ポータルを自動で開くのも教室の時間だけ
 *  - 1分おきに、Chromeでいま見えているタブを撮ってサーバーに送る
 *  - Scratch から離れて別のページを見ていたら、その時間と見ていたページを記録する
 *  - 記録する時間かどうかはサーバーが決める（先生の管理画面で設定）。生徒としてログインしていないときは何もしない
 *  - 記録中はツールバーのアイコンに「REC」を出す
 */
const APP = 'https://block-ai-assistant.pages.dev';
const SCRATCH = /^https:\/\/scratch\.mit\.edu\//;

let cfg = null;
let cfgAt = 0;
async function getCfg() {
  if (cfg && Date.now() - cfgAt < 3 * 60e3) return cfg;
  try { cfg = await fetch(APP + '/api/monitor?action=config', { cache: 'no-store' }).then((r) => r.json()); cfgAt = Date.now(); } catch (e) { cfg = null; }
  return cfg;
}
async function token() { const { mtoken } = await chrome.storage.local.get('mtoken'); return mtoken || ''; }
async function post(body) {
  const t = await token();
  const r = await fetch(APP + '/api/monitor', {
    method: 'POST', credentials: 'include',
    headers: Object.assign({ 'content-type': 'application/json' }, t ? { authorization: 'Bearer ' + t } : {}),
    body: JSON.stringify(body)
  });
  return r.json().catch(() => ({}));
}
async function setBadge(on) {
  try {
    await chrome.action.setBadgeText({ text: on ? 'REC' : '' });
    if (on) await chrome.action.setBadgeBackgroundColor({ color: '#E5484D' });
    await chrome.action.setTitle({ title: on ? 'ブロックAIアシスタント：教室の時間なので、画面を記録しています' : 'ブロックAIアシスタント' });
  } catch (e) { /* noop */ }
}
async function isOn() {
  const c = await getCfg();
  return !!(c && c.active);
}
// 教室の時間か（「記録する」を外していても、時間の中なら true）。サーバーにつながらないときは false
async function isClassTime() {
  const c = await getCfg();
  return !!(c && (c.classTime !== undefined ? c.classTime : c.active));
}

// ---- スクショ ----
async function shot() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || tab.windowId === undefined) return;
  let url;
  try { url = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 60 }); } catch (e) { return; } // chrome:// などは撮れない
  try {
    // 小さくして送る（横 960px）
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob);
    const w = Math.min(960, bmp.width);
    const h = Math.round(bmp.height * w / bmp.width);
    const cv = new OffscreenCanvas(w, h);
    cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const small = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.55 });
    const buf = new Uint8Array(await small.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    url = 'data:image/jpeg;base64,' + btoa(s);
  } catch (e) { /* 小さくできなければそのまま */ }
  await post({ action: 'shot', image: url, url: tab.url || '', title: tab.title || '' });
}

// ---- Scratch から離れた記録 ----
async function current() {
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) return { url: '', title: 'Chrome 以外の画面', other: true };
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return tab ? { url: tab.url || '', title: tab.title || '' } : { url: '', title: '' };
}
async function check() {
  const on = await isOn();
  const { away } = await chrome.storage.session.get('away');
  const now = Date.now();
  if (!on) {
    if (away) { await chrome.storage.session.remove('away'); }
    return;
  }
  const cur = await current();
  const onScratch = SCRATCH.test(cur.url);
  const minSec = (cfg && cfg.awaySec) || 60;
  if (!onScratch) {
    if (!away) { await chrome.storage.session.set({ away: { start: now, pages: [{ at: now, url: cur.url, title: cur.title }] } }); return; }
    const last = away.pages[away.pages.length - 1];
    if (!last || last.url !== cur.url || last.title !== cur.title) away.pages.push({ at: now, url: cur.url, title: cur.title });
    await chrome.storage.session.set({ away });
    if (now - away.start >= minSec * 1000) await post({ action: 'away', start: away.start, end: now, pages: away.pages, open: true });
  } else if (away) {
    await chrome.storage.session.remove('away');
    if (now - away.start >= minSec * 1000) await post({ action: 'away', start: away.start, end: now, pages: away.pages, open: false });
  }
}

chrome.tabs.onActivated.addListener(() => { check(); });
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (tab.active && (info.url || info.title)) check(); });
chrome.windows.onFocusChanged.addListener(() => { check(); });

chrome.alarms.create('tick', { periodInMinutes: 1 });
// 先生が開かせたいページ（教室の時間だけ）：30秒おきにサーバーへ聞きにいき、新しい指示があれば新しいタブで開く（いまのタブは閉じない）
chrome.alarms.create('cmd', { periodInMinutes: 0.5 });
async function checkCmd() {
  try {
    if (!(await token())) return;
    if (!(await isOn())) return; // 教室の時間の外では、サーバーに聞きにいかない
    const d = await post({ action: 'cmd' });
    const c = d && d.cmd;
    if (!c || !/^https?:\/\//.test(c.url)) return;
    const { lastCmd } = await chrome.storage.local.get('lastCmd');
    if (lastCmd === c.id) return;
    await chrome.storage.local.set({ lastCmd: c.id });
    const tabs = await chrome.tabs.query({});
    const same = tabs.find((t) => (t.url || '') === c.url);
    const tab = same ? await chrome.tabs.update(same.id, { active: true }) : await chrome.tabs.create({ url: c.url, active: true });
    if (tab && tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
    await post({ action: 'cmdAck', id: c.id });
  } catch (e) { /* noop */ }
}
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'cmd') checkCmd(); });
// 拡張機能のフォルダのファイルが新しくなっていたら（サーバーの「更新」ページで書きかえたとき）、自分で読みこみ直す
async function selfUpdate() {
  try {
    const disk = await fetch(chrome.runtime.getURL('manifest.json') + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
    if (disk && disk.version && disk.version !== chrome.runtime.getManifest().version) chrome.runtime.reload();
  } catch (e) { /* noop */ }
}
chrome.alarms.onAlarm.addListener(async (a) => {
  if (a.name !== 'tick') return;
  await selfUpdate();
  const on = await isOn();
  await setBadge(on);
  if (!on) return;
  await check();
  await shot();
});
chrome.runtime.onStartup.addListener(async () => setBadge(await isOn()));
chrome.runtime.onInstalled.addListener(async () => setBadge(await isOn()));

// Scratch の画面（content.js）から：ログインした生徒の合言葉と、いまの状態
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'auth') {
    const t = typeof msg.token === 'string' && /^[0-9a-f]{64}$/.test(msg.token) ? msg.token : '';
    chrome.storage.local.set({ mtoken: t }).then(() => reply({ ok: true }));
    return true;
  }
  if (msg.type === 'status') {
    getCfg().then((c) => reply({ active: !!(c && c.active), label: c && c.label }));
    return true;
  }
});

// ---------------------------------------------------------------
// Chrome を起動したら、教室のポータルを開く（教室の時間だけ。それ以外の時間はふつうに起動する）
//  - 起動直後の空の「新しいタブ」があれば、それをポータルにする（タブを増やしすぎない）
//  - すでにポータルが開いていれば、そのタブを前に出すだけ
// ---------------------------------------------------------------
const PORTAL = APP + '/portal/';
async function openPortal() {
  try {
    if (!(await isClassTime())) return;
    const tabs = await chrome.tabs.query({});
    const has = tabs.find((t) => (t.url || t.pendingUrl || '').indexOf(PORTAL) === 0);
    if (has) { await chrome.tabs.update(has.id, { active: true }); return; }
    const blank = tabs.find((t) => /^chrome:\/\/(newtab|new-tab-page)\/?$|^about:blank$/.test(t.url || t.pendingUrl || ''));
    if (blank) await chrome.tabs.update(blank.id, { url: PORTAL, active: true });
    else await chrome.tabs.create({ url: PORTAL, active: true });
  } catch (e) { /* noop */ }
}
chrome.runtime.onStartup.addListener(() => { setTimeout(openPortal, 800); });

// ---------------------------------------------------------------
// Edge のときだけ、新しいタブを開いたら教室のポータルにする（Chrome はふつうの新しいタブのまま）
//  教室の時間だけ。それ以外の時間は、Edge もふつうの新しいタブのまま
// ---------------------------------------------------------------
const IS_EDGE = (() => {
  try {
    const b = (navigator.userAgentData && navigator.userAgentData.brands) || [];
    return b.some((x) => /Edge/i.test(x.brand)) || /\bEdg\//.test(navigator.userAgent);
  } catch (e) { return false; }
})();
const NEWTAB = /^(edge|chrome):\/\/(newtab|new-tab-page)\/?$/;
chrome.tabs.onCreated.addListener((tab) => {
  if (!IS_EDGE) return;
  const u = tab.pendingUrl || tab.url || '';
  if (!NEWTAB.test(u)) return;
  isClassTime().then((on) => { if (on) chrome.tabs.update(tab.id, { url: PORTAL }).catch(() => {}); }).catch(() => {});
});
