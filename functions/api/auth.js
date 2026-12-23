// ログイン・生徒の管理（POST /api/auth に { action, ... } を送る）
import {
  authReady, sameText, validId, validPassword, validInitialPassword, getUser, putUser, newStudent, setPassword,
  createSession, getSession, tooManyFails, addFail, clearFails, listStudents, makePassword, hashPassword, SIM_ID, sessionCookie
} from '../../lib/auth.js';
import { logAct, bumpStat, ERR_KINDS, jstDate } from '../../lib/activity.js';
import { getClassCfg, inClass } from '../../lib/classtime.js';
import { forget } from '../../lib/records.js';
import { forgetPlans } from '../../lib/plan.js';

function json(obj, status, cookie) {
  const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };
  if (cookie) headers['set-cookie'] = cookie;
  return new Response(JSON.stringify(obj), { status: status || 200, headers });
}
const fail = (message, status) => json({ ok: false, error: message }, status || 400);
async function getProgress(env, id) {
  const raw = await env.USERS.get('p:' + id);
  const p = raw ? JSON.parse(raw) : {};
  return { cleared: p.cleared || {}, tries: p.tries || {}, last: p.last || 0, rev: p.rev || {} };
}
const pub = (u) => ({ id: u.id, name: u.name, init: u.mustChange ? u.init : null, changed: !u.mustChange, sim: !!u.sim, created: u.created });

export async function onRequestPost({ request, env }) {
  const self = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
  if (!authReady(env)) return fail('ログインのしくみがまだ設定されていません（先生に連絡してね）', 503);
  let b;
  try { b = await request.json(); } catch (e) { return fail('データの形がおかしいです'); }
  const action = b && b.action;
  const teacherId = String(env.TEACHER_ID).trim().toLowerCase();

  if (action === 'login') {
    const id = String(b.id || '').trim().toLowerCase();
    const pw = String(b.password || '');
    if (!id || !pw) return fail('IDとパスワードを入れてね');
    if (await tooManyFails(env, id)) return fail('まちがいが多いので、15分ほど待ってからためしてね', 429);
    if (id === teacherId) {
      if (!sameText(pw, env.TEACHER_PASSWORD)) { await addFail(env, id); return fail('IDかパスワードがちがいます', 401); }
      await clearFails(env, id);
      const user = { id, role: 'teacher', name: '先生' };
      const token = await createSession(env, user);
      return json({ ok: true, token, user }, 200, sessionCookie(token));
    }
    const u = validId(id) ? await getUser(env, id) : null;
    if (!u) { await addFail(env, id); return fail('IDかパスワードがちがいます', 401); }
    const h = await hashPassword(pw, u.salt, u.iter);
    if (!sameText(h, u.hash)) { await addFail(env, id); return fail('IDかパスワードがちがいます', 401); }
    await clearFails(env, id);
    const user = { id: u.id, role: 'student', name: u.name, sim: !!u.sim };
    const token = await createSession(env, user);
    return json({ ok: true, token, user, mustChange: !!u.mustChange }, 200, sessionCookie(token));
  }

  const s = await getSession(env, request);
  if (!s) return json({ ok: false, error: 'ログインしてね' }, 401, action === 'logout' ? sessionCookie('') : null);

  if (action === 'me') {
    const user = { id: s.id, role: s.role, name: s.name, sim: !!s.sim };
    let mustChange = false;
    if (s.role === 'student') { const u = await getUser(env, s.id); if (!u) return fail('ログインしてね', 401); mustChange = !!u.mustChange; }
    // クッキーで入ってきた画面（Scratchの中など）には、合言葉もわたす
    return json(Object.assign({ ok: true, user, mustChange }, s.viaCookie ? { token: s.token } : {}));
  }
  if (action === 'logout') {
    await env.USERS.delete('s:' + s.token);
    return json({ ok: true }, 200, sessionCookie(''));
  }
  if (action === 'password') {
    if (s.role !== 'student') return fail('先生のパスワードは、Cloudflareの設定（TEACHER_PASSWORD）で変えてください');
    const u = await getUser(env, s.id);
    if (!u) return fail('ログインしてね', 401);
    if (!sameText(await hashPassword(String(b.old || ''), u.salt, u.iter), u.hash)) return fail('いまのパスワードがちがいます', 401);
    if (!validPassword(b.password)) return fail('新しいパスワードは、スペースなしの6文字以上にしてね');
    if (b.password === b.old) return fail('いまとちがうパスワードにしてね');
    await setPassword(env, u, b.password, false);
    return json({ ok: true });
  }

  // 学習の記録（生徒）：判定の結果を残す
  if (action === 'record') {
    if (s.role !== 'student') return json({ ok: true, skipped: true });
    const ex = String(b.ex || '');
    if (!/^[a-z0-9]{2,12}$/.test(ex)) return fail('課題の名前がおかしいです');
    const p = await getProgress(env, s.id);
    const start = !p.tries[ex];
    const first = !!b.ok && !p.cleared[ex];
    p.tries[ex] = (p.tries[ex] || 0) + 1;
    if (first) p.cleared[ex] = Date.now();
    // 前の日にクリアした問題を、また解けた（「もう1回」の復習）
    else if (b.ok && p.cleared[ex] && jstDate(p.cleared[ex]) !== jstDate()) p.rev[ex] = Date.now();
    p.last = Date.now();
    await env.USERS.put('p:' + s.id, JSON.stringify(p));
    // 保護者への報告文と、つまずき分析のための記録（どの問題に何回挑戦して、ヒントを何回見たか、まちがいの種類）
    //  教室の時間の外（家での学習など）は残さない（進み具合だけ保存する）。書いたコードは残さない
    if (inClass(await getClassCfg(env))) {
      const hints = Math.max(0, Math.min(9, Number(b.hints) || 0));
      const err = !b.ok && ERR_KINDS.includes(b.err) ? b.err : undefined;
      const pick = Number.isInteger(b.pick) && b.pick >= 0 && b.pick <= 3 ? b.pick : undefined;
      const sec = Math.max(0, Math.min(3600, Math.round(Number(b.sec) || 0)));
      await logAct(env, s.id, 'learn', { ex, ok: !!b.ok, hints, err, pick, sec });
      await bumpStat(env, { ex, ok: !!b.ok, start, first, hints, err, pick, sec });
    }
    return json({ ok: true, progress: p });
  }
  if (action === 'myProgress') {
    return json({ ok: true, progress: s.role === 'student' ? await getProgress(env, s.id) : null });
  }

  // ここから先生だけ
  if (s.role !== 'teacher') return fail('先生だけが使えます', 403);
  if (action === 'progressAll') {
    const list = await listStudents(env);
    const out = [];
    for (const u of list) out.push({ id: u.id, name: u.name, sim: !!u.sim, progress: await getProgress(env, u.id) });
    return json({ ok: true, students: out });
  }
  if (action === 'resetProgress') {
    await env.USERS.delete('p:' + String(b.id || ''));
    return json({ ok: true });
  }
  if (action === 'list') {
    let list = await listStudents(env);
    if (!list.some((u) => u.id === SIM_ID)) { list.push(await newStudent(env, SIM_ID, 'シミュレーション用', null, true)); }
    return json({ ok: true, students: list.map(pub) });
  }
  if (action === 'create') {
    const rows = Array.isArray(b.students) ? b.students : [b];
    if (rows.length > 100) return fail('一度に作れるのは100人までです');
    const made = [];
    const errors = [];
    for (const r of rows) {
      const id = String(r.id || '').trim().toLowerCase();
      if (!validId(id)) { errors.push(id + '：IDは半角の英小文字・数字・ - _ で3〜20文字（はじめは英数字）'); continue; }
      if (id === teacherId) { errors.push(id + '：先生のIDと同じにはできません'); continue; }
      if (await getUser(env, id)) { errors.push(id + '：もうあります'); continue; }
      const pw = r.password ? String(r.password).trim() : '';
      if (pw && !validInitialPassword(pw)) { errors.push(id + '：初期パスワードは64文字までにしてください'); continue; }
      made.push(pub(await newStudent(env, id, r.name || id, pw || null, false)));
    }
    return json({ ok: errors.length === 0, students: made, errors });
  }
  if (action === 'reset') {
    const u = await getUser(env, String(b.id || ''));
    if (!u) return fail('その生徒はいません', 404);
    const pw = b.password && String(b.password).trim() ? String(b.password).trim() : makePassword();
    if (!validInitialPassword(pw)) return fail('初期パスワードは64文字までにしてください');
    await setPassword(env, u, pw, true);
    await clearFails(env, u.id);
    return json({ ok: true, student: pub(u) });
  }
  if (action === 'rename') {
    const u = await getUser(env, String(b.id || ''));
    if (!u) return fail('その生徒はいません', 404);
    u.name = String(b.name || u.id).slice(0, 30);
    await putUser(env, u);
    return json({ ok: true, student: pub(u) });
  }
  if (action === 'delete') {
    const id = String(b.id || '');
    if (!(await getUser(env, id))) return fail('その生徒はいません', 404);
    await env.USERS.delete('u:' + id);
    await env.USERS.delete('p:' + id);
    await forget(env.MON, id); // 称号・自己ベスト・クラスの記録も消す
    await forgetPlans(env, id); // 今日やることの登録も消す
    return json({ ok: true });
  }
  return fail('知らない操作です');
}

export async function onRequest() {
  return fail('POSTで送ってください', 405);
}
