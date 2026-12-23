// 今日やること：生徒の登録・AIの確認・作業中のチェック・ふり返りと、先生の許可（しくみは lib/plan.js）
//  POST /api/plan { action, ... }（合言葉つき）
//   生徒：get / submit / pick / redo / drop / start / wait / unwait / cancel / tick / help / mid / end / pic
//   先生：today / ok / back / passAll / unpass / seen / flagok / setOn / history / reset
import { getSession, getUser, listStudents, SIM_ID } from '../../lib/auth.js';
import { getClassCfg, classTime, nextClass, classLabel } from '../../lib/classtime.js';
import { jstDate } from '../../lib/activity.js';
import * as P from '../../lib/plan.js';

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
const fail = (m, s) => json({ ok: false, error: m }, s || 400);
const idOk = (id) => /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id);

export async function onRequestPost({ request, env }) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return fail('このサーバーのページからだけ使えます', 403);
  if (!env.USERS) return fail('まだ設定されていません', 503);
  const s = await getSession(env, request);
  if (!s) return fail('ログインしてね', 401);
  let b;
  try { b = await request.json(); } catch (e) { return fail('データの形がおかしいです'); }
  if (!b || typeof b !== 'object') return fail('データの形がおかしいです');
  const D = await P.planDb(env);
  try {
    if (s.role === 'teacher') return await teacher(env, D, b);
    if (s.role !== 'student') return json({ ok: true, active: false });
    if (!(await getUser(env, s.id))) return fail('ログインしてね', 401);
    return await student(env, D, s, b);
  } catch (e) {
    if (e && e.message === 'busy') return fail('こみあっています。もう一度おしてね', 409);
    throw e;
  }
}

// ---------------------------------------------------------------
// 生徒
// ---------------------------------------------------------------
async function student(env, D, s, b) {
  const now = Date.now();
  const date = jstDate(now);
  const cfg = await getClassCfg(env);
  const sim = s.id === SIM_ID;
  const on = !!D && (await P.planOn(env));
  let p = on ? await P.readPlan(D, s.id, date) : null;
  const win = P.dayWindow(cfg, sim, p, now);
  // 教室の時間ではない・使わない設定・保存先がない → 止めない。今日これから教室なら、あとでもう一度見にくる
  if (!on || !win.active) {
    const n = on ? nextClass(cfg, now) : null;
    return json({ ok: true, active: false, later: !!(n && n.d === date), now });
  }
  const view = async (q, extra) => json(Object.assign({ ok: true, active: true, now, mid: win.mid, end: win.end, close: win.close, sim: !!win.sim, plan: shape(q) }, q && q.tasks.length && q.gate === 'work' ? {} : await intro(env, D, s.id, date), extra || {}));
  const upd = async (fn, extra) => view(await P.updatePlan(D, s.id, date, fn), extra);
  const sig = String(b.sig || '').replace(/[^0-9a-z]/g, '').slice(0, 24);

  switch (b.action) {
    case 'get': return view(p);

    case 'submit': {
      // 登録したタスクをまとめて確認する。前に OK が出たもの・前回ののこり・学習のタスクは、もう一度は聞かない
      const list = [];
      (Array.isArray(b.tasks) ? b.tasks : []).slice(0, 20).forEach((x) => { const t = P.cleanTask(x && x.t); if (t && !list.some((y) => y.t === t)) list.push({ id: Number(x.id) || 0, t }); });
      if (!list.length) return fail('タスクを1つは登録してね');
      if (list.length > P.MAX_TASKS) return fail('登録できるのは' + P.MAX_TASKS + 'つまでだよ');
      const last = await P.lastPlan(D, s.id, date);
      const known = new Set([P.LEARN_TASK].concat(last ? last.plan.tasks.map((t) => t.t) : [], p ? p.tasks.map((t) => t.t) : [], p && p.draft ? p.draft.filter((x) => x.ok).map((x) => x.t) : []));
      const old = (id) => (p && p.draft || []).find((x) => x.id === id);
      let n = p ? p.n : 0;
      const used = new Set(p ? p.tasks.filter((t) => t.done).map((t) => t.id) : []);
      const draft = list.map((x) => { let id = x.id; if (!id || used.has(id) || id > n) id = ++n; used.add(id); return { id, t: x.t, ok: known.has(x.t), tries: (old(id) || {}).tries || 0 }; });
      const ask = draft.filter((x) => !x.ok);
      let ai = true;
      if (ask.length) {
        try {
          const r = await P.checkTasks(env, ask, await workInfo(D, s.id, win, now));
          ask.forEach((x) => grade(x, r[x.id]));
        } catch (e) { ai = false; console.log('plan check', e && e.message); ask.forEach((x) => { x.q = ''; x.opts = []; }); }
      }
      return upd((q) => {
        q.n = Math.max(q.n, n); q.draft = draft; q.msg = '';
        if (sig && !q.sig) q.sig = sig;
        if (draft.every((x) => x.ok)) P.commit(q, 'ai', now);
        else q.gate = ai ? 'check' : 'wait'; // AI とつながらないときは、先生に見てもらう
      }, ai ? {} : { aiDown: true });
    }

    case 'redo': {
      // 1つだけ自分の言葉で書き直す
      const t = P.cleanTask(b.t);
      const x = p && p.draft && p.draft.find((y) => y.id === Number(b.id));
      if (!x || x.ok) return view(p);
      if (!t) return fail('書き直してから、おしてね');
      if (x.tries >= 2) return fail('3つから1つえらんでね');
      let r;
      try { r = (await P.checkTasks(env, [{ id: x.id, t }], await workInfo(D, s.id, win, now)))[x.id]; } catch (e) { return upd((q) => { const y = (q.draft || []).find((z) => z.id === x.id); if (y) { y.t = t; q.gate = 'wait'; } }, { aiDown: true }); }
      return upd((q) => { const y = (q.draft || []).find((z) => z.id === x.id); if (!y) return false; y.t = t; grade(y, r); });
    }
    case 'pick':
      return upd((q) => { const x = (q.draft || []).find((y) => y.id === Number(b.id)); const t = x && (x.opts || [])[Number(b.i)]; if (!t) return false; Object.assign(x, { t, ok: true, q: '', opts: [] }); });
    case 'drop':
      return upd((q) => { if (!q.draft) return false; q.draft = q.draft.filter((y) => y.id !== Number(b.id)); if (!q.draft.length) { q.draft = null; q.gate = P.approved(q) ? 'work' : 'list'; } });
    case 'start':
      return upd((q) => { if (!q.draft || !q.draft.length || !q.draft.every((x) => x.ok)) return false; if (sig && !q.sig) q.sig = sig; P.commit(q, 'ai', now); });
    case 'wait':
      return upd((q) => { if (!q.draft || !q.draft.length) return false; q.gate = 'wait'; });
    case 'unwait':
      return upd((q) => { if (q.gate !== 'wait') return false; q.gate = (q.draft || []).some((x) => !x.ok && !(x.opts || []).length) ? 'list' : 'check'; });
    case 'cancel':
      // 作業中に「足す・変える」をやめる（もともと使ってよい子だけ）
      return upd((q) => { if (!P.approved(q)) return false; q.draft = null; q.gate = 'work'; });

    case 'tick': return upd((q) => P.tick(q, Number(b.id), !!b.done, sig, now));
    case 'help': return upd((q) => { q.help = b.on ? now : 0; });
    case 'mid': return upd((q) => { q.midAt = now; });
    case 'end':
      return upd((q) => {
        if (!P.approved(q)) return false;
        q.help = 0; q.midAt = q.midAt || now;
        q.end = { at: now, reason: P.REASONS.includes(b.reason) ? b.reason : '', next: P.cleanTask(b.next) };
      });
    case 'pic': {
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String(b.img || ''));
      if (!m || m[1].length > 80000) return fail('画像の形がおかしいです');
      if (!p || !P.approved(p)) return json({ ok: true, skipped: true });
      await D.prepare('INSERT OR REPLACE INTO plan_pics (sid, date, img, at) VALUES (?, ?, ?, ?)').bind(s.id, date, b.img, now).run();
      return json({ ok: true });
    }
  }
  return fail('知らない操作です');
}
function grade(x, r) {
  if (!r) { Object.assign(x, { ok: true, q: '', opts: [] }); return; }
  Object.assign(x, { ok: false, q: r.q, opts: r.opts, tries: (x.tries || 0) + 1 });
}
function shape(p) {
  if (!p) return { gate: 'list', tasks: [], draft: null, msg: '', pass: false, help: 0, midAt: 0, startAt: 0, end: null };
  return { gate: p.gate, tasks: p.tasks.map((t) => ({ id: t.id, t: t.t, done: t.done })), draft: p.draft, msg: p.msg, pass: p.pass, by: p.by, help: p.help, midAt: p.midAt, startAt: p.startAt, end: p.end };
}
// AI にわたす、作品のようす（スプライトと変数の名前だけ。作品名はわたさない）と残り時間
async function workInfo(D, sid, win, now) {
  const info = { minutes: win.sim ? 150 : Math.max(0, (win.end - now) / 60e3), names: [], vars: [] };
  try {
    const row = await D.prepare("SELECT data FROM act WHERE sid = ? AND kind = 'project' ORDER BY t DESC LIMIT 1").bind(sid).first();
    if (row) { const d = JSON.parse(row.data); info.names = (d.names || []).slice(0, 8); info.vars = (d.vars || []).slice(0, 8); }
  } catch (e) { /* まだ記録がない */ }
  return info;
}
// 登録の画面に出す、前回のあらすじ・のこり・次回の1つ目
async function intro(env, D, sid, date) {
  const last = await P.lastPlan(D, sid, date);
  const c = P.carryOver(last);
  const out = { next: c.next, left: c.left, learn: P.LEARN_TASK, max: P.MAX_TASKS, recap: null };
  if (last) {
    out.recap = { date: last.date, text: P.recapText(last.plan) };
    const pic = await D.prepare('SELECT img, date FROM plan_pics WHERE sid = ?').bind(sid).first();
    if (pic && pic.date === last.date) out.recap.pic = pic.img;
    return out;
  }
  // はじめて使う日：前の教室の記録（作品・学習）から
  try {
    const row = await D.prepare("SELECT date, kind, data FROM act WHERE sid = ? AND date < ? AND kind IN ('project', 'learn') ORDER BY t DESC LIMIT 1").bind(sid, date).first();
    if (row && row.kind === 'project') { const d = JSON.parse(row.data); if (d.title) out.recap = { date: row.date, text: '「' + String(d.title).slice(0, 30) + '」を作っていたよ' }; }
    else if (row) out.recap = { date: row.date, text: 'Python学習をすすめていたよ' };
  } catch (e) { /* 記録がない */ }
  return out;
}

// ---------------------------------------------------------------
// 先生
// ---------------------------------------------------------------
async function teacher(env, D, b) {
  const now = Date.now();
  const today = jstDate(now);
  if (b.action === 'get') return json({ ok: true, active: false, teacher: true });
  if (!D) return fail('記録の保存先（D1 の MON）がまだ設定されていません', 503);
  if (b.action === 'setOn') { await env.USERS.put('cfg:plan', JSON.stringify({ on: !!b.on })); return json({ ok: true, on: !!b.on }); }
  if (b.action === 'today') {
    const date = /^\d{4}-\d\d-\d\d$/.test(String(b.date || '')) ? b.date : today;
    const cfg = await getClassCfg(env);
    if (date === today && Math.random() < 0.02) await P.cleanupPlans(D);
    const rows = (await D.prepare('SELECT sid, data FROM plans WHERE date = ?').bind(date).all()).results || [];
    const by = {};
    rows.forEach((r) => { try { by[r.sid] = Object.assign(P.emptyPlan(), JSON.parse(r.data)); } catch (e) { /* こわれた行 */ } });
    const st = await listStudents(env);
    const days = ((await D.prepare('SELECT DISTINCT date FROM plans ORDER BY date DESC LIMIT 30').all()).results || []).map((r) => r.date);
    const n = nextClass(cfg, now);
    return json({
      ok: true, now, date, today, days, on: await P.planOn(env), active: classTime(cfg, now), next: n ? classLabel(n) : '',
      students: st.map((u) => {
        const p = by[u.id];
        return Object.assign({ id: u.id, name: u.name, sim: !!u.sim, gate: p ? p.gate : '' }, p ? { tasks: p.tasks, draft: p.draft, pass: p.pass, by: p.by, help: p.help, startAt: p.startAt, curAt: p.curAt, end: p.end } : { tasks: [], draft: null });
      })
    });
  }
  if (b.action === 'passAll') {
    // まだの全員を通す（タスクはあとで登録できる）。元にもどせるように、前の状態を残す
    const ids = [];
    for (const u of await listStudents(env)) {
      if (u.sim) continue;
      let did = false;
      await P.updatePlan(D, u.id, today, (p) => { did = false; if (P.approved(p) && p.gate === 'work') return false; if (P.approved(p)) return false; p.prev = p.gate; p.pass = true; p.gate = 'work'; p.startAt = p.startAt || now; did = true; });
      if (did) ids.push(u.id);
    }
    return json({ ok: true, ids });
  }
  if (b.action === 'unpass') {
    for (const id of (Array.isArray(b.ids) ? b.ids : []).map(String).filter(idOk).slice(0, 60)) await P.updatePlan(D, id, today, (p) => { if (!p.pass || p.tasks.length) return false; p.pass = false; p.gate = p.prev || 'list'; delete p.prev; });
    return json({ ok: true });
  }
  const id = String(b.id || '');
  if (!idOk(id)) return fail('生徒のIDがおかしいです');
  if (b.action === 'ok') {
    await P.updatePlan(D, id, today, (p) => {
      if (p.draft && p.draft.length) { p.draft.forEach((x) => { x.ok = true; }); P.commit(p, 'teacher', now); } else if (!P.approved(p)) { p.pass = true; p.gate = 'work'; p.startAt = p.startAt || now; p.by = 'teacher'; } else return false;
    });
    return json({ ok: true });
  }
  if (b.action === 'back') {
    await P.updatePlan(D, id, today, (p) => { p.msg = String(b.msg || 'もう少しくわしく書いてみよう').slice(0, 60); p.gate = 'list'; });
    return json({ ok: true });
  }
  if (b.action === 'seen') { await P.updatePlan(D, id, today, (p) => { p.help = 0; }); return json({ ok: true }); }
  if (b.action === 'flagok') { await P.updatePlan(D, id, today, (p) => { p.tasks.forEach((t) => { delete t.same; }); }); return json({ ok: true }); }
  if (b.action === 'reset') { await D.prepare('DELETE FROM plans WHERE sid = ? AND date = ?').bind(id, today).run(); return json({ ok: true }); }
  if (b.action === 'history') {
    const rows = (await D.prepare('SELECT date, data FROM plans WHERE sid = ? ORDER BY date DESC LIMIT 30').bind(id).all()).results || [];
    return json({ ok: true, days: rows.map((r) => { let p; try { p = Object.assign(P.emptyPlan(), JSON.parse(r.data)); } catch (e) { p = P.emptyPlan(); } return { date: r.date, tasks: p.tasks.map((t) => ({ t: t.t, done: t.done, at: t.at || 0 })), end: p.end, pass: p.pass, startAt: p.startAt }; }) });
  }
  return fail('知らない操作です');
}
