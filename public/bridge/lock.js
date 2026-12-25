// Scratch を使う前に、教室のログインを求める（サーバー側の本体。拡張機能の lock.js がこれを読みこむ）
//  ページの上にサーバーの画面（/lock/）を重ねる。ログインと、教室の時間の「今日やることの登録」が済んだら、
//  小さいバー（今日やること）に変えるか、外す。
//  ここを直しても、拡張機能の入れ直しはいらない。
//  サーバーにつながらないときは、授業が止まらないよう 12 秒で外す。
//
//  /lock/ とのやりとり（v2）
//   ← bai-lock-ready / bai-unlock（外す）/ bai-mode { mode: 'full'|'bar'|'hide', dim, h } / bai-drag { dx, dy, end } / bai-ask { id, what: 'pic'|'sig'|'names' }
//   → bai-hello { v: 2, page } / bai-page { page } / bai-ans { id, value }
(function () {
  'use strict';
  if (window.top !== window || window.__blockAiLock) return;
  window.__blockAiLock = true;
  const ORIGIN = 'https://block-ai-assistant.pages.dev';
  const FULL = 'position:fixed;inset:0;z-index:2147483647;display:block;color-scheme:light;';
  const BAR_W = 340;
  const POS = 'blockai:barpos';
  const wrap = document.createElement('div');
  wrap.id = 'blockai-lock';
  wrap.style.cssText = FULL + 'background:#E9EDF2;';
  const f = document.createElement('iframe');
  f.src = ORIGIN + '/lock/';
  f.title = 'ログイン';
  f.setAttribute('allowtransparency', 'true');
  f.style.cssText = 'border:0;width:100%;height:100%;display:block;background:transparent;color-scheme:light;';
  wrap.appendChild(f);
  (document.documentElement || document).appendChild(wrap);
  // 画面いっぱいに出しているあいだは、下のScratchにキーを伝えない
  let mode = 'full';
  let barH = 44;
  const stopKeys = (e) => { if (mode !== 'full' || !wrap.isConnected) return; e.stopImmediatePropagation(); };
  ['keydown', 'keyup', 'keypress'].forEach((t) => window.addEventListener(t, stopKeys, true));
  let done = false;
  let mo = null;
  let timer = 0;
  function open() {
    if (done) return;
    done = true;
    if (mo) mo.disconnect();
    clearInterval(timer);
    wrap.remove();
    ['keydown', 'keyup', 'keypress'].forEach((t) => window.removeEventListener(t, stopKeys, true));
  }
  const fallback = setTimeout(open, 12000);
  const tell = (m) => { try { f.contentWindow.postMessage(m, ORIGIN); } catch (e) { /* noop */ } };

  // いまのページ：エディターか、学習用のタブか。AI の画面を開いているあいだは、バーをじゃまにならないようにしまう
  function page() {
    const learn = /(^|[#&])blockai=learn\b/.test(location.hash);
    const app = [...document.querySelectorAll('iframe')].some((x) => x !== f && String(x.src).indexOf(ORIGIN + '/app/') === 0 && x.style.display !== 'none');
    return { learn, editor: /^\/projects\/(\d+\/)?editor/.test(location.pathname), app: app && !learn };
  }
  let lastPage = '';
  function watchPage() { const p = JSON.stringify(page()); if (p !== lastPage) { lastPage = p; tell({ kind: 'bai-page', page: JSON.parse(p) }); layout(); } }

  // バーの場所：はじめは、エディターのタブの右のあいた所（学習用のタブでは、上の帯のまん中）。動かした場所は覚えておく
  let pos = null;
  try { pos = JSON.parse(localStorage.getItem(POS) || 'null'); } catch (e) { pos = null; }
  if (!pos || typeof pos !== 'object') pos = {};
  const posKey = () => (page().learn ? 'learn' : 'editor');
  function place() {
    const W = window.innerWidth || 1280, H = window.innerHeight || 720;
    const d = posKey() === 'learn' ? { x: Math.max(8, Math.round(W / 2 - BAR_W / 2)), y: 5 } : { x: 330, y: 50 };
    const p = pos[posKey()] || d;
    return { x: Math.max(4, Math.min(W - BAR_W - 4, p.x)), y: Math.max(4, Math.min(Math.max(4, H - barH - 6), p.y)), H };
  }
  function layout() {
    if (done) return;
    if (mode === 'full') return;
    if (mode === 'hide') { wrap.style.cssText = 'display:none;'; return; }
    const p = place();
    wrap.style.cssText = 'position:fixed;z-index:2147483647;display:block;color-scheme:light;left:' + p.x + 'px;top:' + p.y + 'px;width:' + BAR_W + 'px;height:' + Math.min(barH, p.H - p.y - 4) + 'px;background:transparent;';
  }
  window.addEventListener('resize', layout);

  // 作品のようす：ステージの絵（あらすじ用）と、作品が変わったかを見るための印。自分の作品のときだけ
  const mine = () => { try { return !document.querySelector('[class*="remix-button"]'); } catch (e) { return true; } };
  let seq = 0;
  function bridge(method) {
    return new Promise((ok) => {
      const id = 'lk_' + (++seq);
      const got = (e) => { const d = e.data; if (e.source !== window || !d || d.source !== 'block-ai-page' || d.id !== id) return; end(d.result || null); };
      const end = (v) => { window.removeEventListener('message', got); clearTimeout(t); ok(v); };
      const t = setTimeout(() => end(null), 2500);
      window.addEventListener('message', got);
      window.postMessage({ source: 'block-ai-cs', id, method, params: {} }, location.origin);
    });
  }
  function sig() {
    const vm = window.__blockAiApi && window.__blockAiApi.findVM();
    if (!vm || !vm.runtime) return '';
    let a = 0x811c9dc5, b = 5381;
    const add = (s) => { for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } };
    vm.runtime.targets.filter((t) => t.isOriginal).forEach((t) => {
      add('|' + (t.sprite && t.sprite.name));
      const bs = (t.blocks && t.blocks._blocks) || {};
      Object.keys(bs).sort().forEach((k) => { const x = bs[k]; add(x.opcode + '>' + x.next + JSON.stringify(Object.values(x.fields || {}).map((y) => y.value)) + JSON.stringify(Object.values(x.inputs || {}).map((y) => y.block))); });
      ((t.sprite && t.sprite.costumes) || []).concat((t.sprite && t.sprite.sounds) || []).forEach((c) => add(String(c.assetId) + c.name));
    });
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  // スプライトの名前（「おすだけで足す」のボタン用。サーバーには送らない）
  function names() {
    const vm = window.__blockAiApi && window.__blockAiApi.findVM();
    if (!vm || !vm.runtime) return '';
    return vm.runtime.targets.filter((t) => t.isOriginal && !t.isStage).map((t) => String((t.sprite && t.sprite.name) || '')).filter((n) => n && [...n].length <= 12 && !/^(機能_|物理_)/.test(n) && n !== 'HPバー' && n !== '文字').slice(0, 30);
  }
  async function answer(what) {
    try {
      const p = page();
      if (p.learn || !p.editor || !mine()) return '';
      if (what === 'sig') return sig();
      if (what === 'names') return names();
      if (what === 'pic') { const r = await bridge('stageFrame'); return (r && r.url) || ''; }
    } catch (e) { /* noop */ }
    return '';
  }

  window.addEventListener('message', async (e) => {
    if (done || e.origin !== ORIGIN || e.source !== f.contentWindow || !e.data) return;
    const d = e.data;
    if (d.kind === 'bai-lock-ready') { clearTimeout(fallback); lastPage = JSON.stringify(page()); tell({ kind: 'bai-hello', v: 2, page: JSON.parse(lastPage) }); if (!timer) timer = setInterval(watchPage, 1000); }
    if (d.kind === 'bai-unlock') open();
    if (d.kind === 'bai-mode') {
      mode = d.mode === 'bar' || d.mode === 'hide' ? d.mode : 'full';
      if (d.h) barH = Math.max(36, Math.min(2000, Number(d.h) || 44));
      if (mode === 'full') { wrap.style.cssText = FULL + 'background:' + (d.dim ? 'rgba(233,237,242,.93)' : '#E9EDF2') + ';'; try { f.focus(); } catch (err) { /* noop */ } } else layout();
    }
    if (d.kind === 'bai-drag') {
      const p = place();
      pos[posKey()] = { x: p.x + (Number(d.dx) || 0), y: p.y + (Number(d.dy) || 0) };
      layout();
      if (d.end) { const q = place(); pos[posKey()] = { x: q.x, y: q.y }; try { localStorage.setItem(POS, JSON.stringify(pos)); } catch (err) { /* noop */ } }
    }
    if (d.kind === 'bai-ask') tell({ kind: 'bai-ans', id: d.id, value: await answer(d.what) });
  });
  // Scratch がページを作りなおしても、画面が消えないようにする
  mo = new MutationObserver(() => { if (!done && !wrap.isConnected) (document.documentElement || document).appendChild(wrap); });
  mo.observe(document.documentElement || document, { childList: true });
})();
