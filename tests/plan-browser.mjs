
// 今日やること（Scratch の上の画面）を、本物のブラウザで通して動かすための土台。Scratch のページは形だけのまね、サーバーは functions/ をそのまま使う
//  playwright が要る：PLAYWRIGHT=/path/to/playwright/index.mjs
import fs from 'fs';
import { fileURLToPath } from 'url';

const R = fileURLToPath(new URL('../', import.meta.url));
const { makeD1 } = await import(R + 'tests/d1-shim.mjs');
const api = {};
for (const n of ['auth', 'plan', 'activity', 'monitor', 'extras', 'claude', 'health']) { try { api[n] = await import(R + 'functions/api/' + n + '.js'); } catch (e) { console.log('skip', n, e.message); } }
const kv = new Map();
const USERS = { get: async (k) => (kv.has(k) ? kv.get(k) : null), put: async (k, v) => { kv.set(k, v); }, delete: async (k) => { kv.delete(k); }, list: async ({ prefix } = {}) => ({ keys: [...kv.keys()].filter((k) => !prefix || k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
const env = { USERS, MON: makeD1(), TEACHER_ID: 'sensei', TEACHER_PASSWORD: 'pw-123456', ANTHROPIC_API_KEY: 'k' };
let shift = Date.parse('2027-01-17T13:02:00+09:00') - Date.now();
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { super(...(a.length ? a : [RD.now() + shift])); } static now() { return RD.now() + shift; } };
const nf = globalThis.fetch;
globalThis.fetch = async (url, o) => {
  if (!String(url).includes('anthropic')) return new Response('{}', { status: 404 });
  const u = JSON.parse(o.body).messages[0].content; const list = JSON.parse(u.slice(u.indexOf('[{')));
  await new Promise((r) => setTimeout(r, 300));
  return new Response(JSON.stringify({ content: [{ type: 'tool_use', input: { results: list.map((x) => (/おもしろ|かっこ|全部/.test(x.t) ? { i: x.i, ok: false, q: 'いいね！ たとえば画面で何が起きること？', opts: ['ボスが出るときに音が鳴る', 'ボスが左右に動く', 'ボスの色が変わる'] } : { i: x.i, ok: true })) } }] }), { status: 200 });
};
const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png' };
const APP = 'https://block-ai-assistant.pages.dev';
const editor = `<!doctype html><html><head><meta charset=utf-8><title>Scratch</title></head><body style="margin:0;font-family:sans-serif;background:#E5F0FF"><div style="height:48px;background:#855CD6"></div><div style="height:44px;display:flex;gap:4px;padding:0 8px;align-items:end"><div style="background:#fff;padding:8px 20px;border-radius:10px 10px 0 0">コード</div><div style="padding:8px 14px">コスチューム</div><div style="padding:8px 14px">音</div></div><div style="display:flex;height:calc(100vh - 92px)"><div style="width:310px;background:#fff;border:1px solid #ccc"></div><div style="flex:1;background:#F9F9F9;border:1px solid #ccc"></div><div style="width:490px"><div style="margin:6px;height:360px;background:#fff;border:1px solid #ccc"></div></div></div>
<script>window.__keys=0;addEventListener('keydown',()=>window.__keys++);
window.__sig='A';window.__blockAiApi={findVM:()=>({runtime:{targets:[{isOriginal:true,sprite:{name:'ネコ'+window.__sig,costumes:[],sounds:[]},blocks:{_blocks:{}}}]}})};
addEventListener('message',(e)=>{const d=e.data;if(!d||d.source!=='block-ai-cs')return;const c=document.createElement('canvas');c.width=360;c.height=270;const g=c.getContext('2d');g.fillStyle='#20264A';g.fillRect(0,0,360,270);g.fillStyle='#E05A8A';g.fillRect(140,60,80,70);window.postMessage({source:'block-ai-page',id:d.id,result:{url:c.toDataURL('image/jpeg',.8)}},location.origin);});
const s=document.createElement('script');s.src='${APP}/bridge/lock.js';document.head.appendChild(s);</script></body></html>`;
export async function boot(opts = {}) {
  const pw = await import(process.env.PLAYWRIGHT || 'playwright');
  const b = await pw.chromium.launch(opts.launch || {});
  const mk = async (w = 1366, h = 768) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    await ctx.route('**/*', async (route) => {
      const rq = route.request(); const u = new URL(rq.url());
      if (u.origin === 'https://scratch.mit.edu') return route.fulfill({ contentType: 'text/html', body: editor });
      if (u.origin !== APP) return route.abort();
      if (u.pathname.startsWith('/api/')) {
        const m = api[u.pathname.slice(5)]; const fn = m && (rq.method() === 'GET' ? m.onRequestGet || m.onRequest : m.onRequestPost || m.onRequest);
        if (!fn) return route.fulfill({ status: 404, body: '{}' });
        const h2 = await rq.allHeaders(); const hd = {}; for (const k of ['authorization', 'content-type', 'cookie', 'origin']) if (h2[k]) hd[k] = h2[k];
        const res = await fn({ request: new Request(rq.url(), { method: rq.method(), headers: hd, body: rq.method() === 'GET' ? undefined : rq.postData() }), env });
        const out = {}; res.headers.forEach((v, k) => { out[k] = v; });
        return route.fulfill({ status: res.status, headers: out, body: Buffer.from(await res.arrayBuffer()) });
      }
      let f = R + 'public' + decodeURIComponent(u.pathname); if (f.endsWith('/')) f += 'index.html';
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ contentType: (mime[f.split('.').pop()] || 'application/octet-stream') + ';charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(f) });
    });
    return ctx;
  };
  return { b, mk, env, kv, api, setTime: (s) => { shift = RD.parse(s + '+09:00') - RD.now(); }, getShift: () => shift, RD };
}
