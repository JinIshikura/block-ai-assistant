// 生徒の活動の記録と、保護者への報告文
//  POST /api/activity { action, ... }
//   生徒：log（kind: project … 作品のようす / ai … AIへの相談の要点）
//         ※ project は Scratch のページ（page-bridge）から、クッキーのログインで送られてくる
//   先生：days（記録のある日）/ day（その日の記録と、保存した報告文）/ report（報告文を作る）/ save（直した報告文を保存）
import { getSession, getUser } from '../../lib/auth.js';
import { actDb, cleanupAct, jstDate, ERR_KINDS } from '../../lib/activity.js';
import { getClassCfg, inClass } from '../../lib/classtime.js';
import { planDb, readPlan, planFacts } from '../../lib/plan.js';

const SCRATCH = 'https://scratch.mit.edu';
const MODEL = 'claude-sonnet-5-5';

function cors(request) {
  return request.headers.get('origin') === SCRATCH ? { 'access-control-allow-origin': SCRATCH, 'access-control-allow-credentials': 'true', vary: 'origin' } : {};
}
function json(request, obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, cors(request)) });
}

export async function onRequestOptions({ request }) {
  return new Response(null, { status: 204, headers: Object.assign({ 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' }, cors(request)) });
}

export async function onRequestPost({ request, env }) {
  const fail = (m, s) => json(request, { ok: false, error: m }, s || 400);
  const origin = request.headers.get('origin');
  const self = new URL(request.url).origin;
  if (origin && origin !== self && origin !== SCRATCH) return fail('このサーバーのページからだけ使えます', 403);
  if (!env.USERS) return fail('まだ設定されていません', 503);
  const s = await getSession(env, request);
  if (!s) return fail('ログインしてね', 401);
  let b;
  try { b = JSON.parse(await request.text()); } catch (e) { return fail('データの形がおかしいです'); }
  if (!b || typeof b !== 'object') return fail('データの形がおかしいです');

  // ---- 生徒から ----
  if (b.action === 'log') {
    if (s.role !== 'student') return json(request, { ok: true, skipped: 'teacher' });
    if (!(await getUser(env, s.id))) return fail('ログインしてね', 401);
    // 教室の時間の外（家で使っているときなど）は、何も残さない
    if (!inClass(await getClassCfg(env))) return json(request, { ok: true, skipped: 'not-class-time' });
    const D = await actDb(env);
    if (!D) return json(request, { ok: true, skipped: 'no-storage' });
    const now = Date.now();
    if (b.kind === 'project') {
      const pid = String(b.pid || '').replace(/[^0-9]/g, '').slice(0, 15);
      const n = (v, mx) => Math.max(0, Math.min(mx, Number(v) || 0));
      const strs = (a) => (Array.isArray(a) ? a : []).slice(0, 10).map((x) => String(x || '').slice(0, 20)).filter(Boolean);
      const cats = {};
      Object.entries(b.cats && typeof b.cats === 'object' ? b.cats : {}).slice(0, 16).forEach(([k, v]) => { if (/^[a-z0-9]{1,16}$/.test(k)) cats[k] = n(v, 99999); });
      const data = { pid, title: String(b.title || '').slice(0, 60), blocks: n(b.blocks, 99999), sprites: n(b.sprites, 999), sounds: n(b.sounds, 999), costumes: n(b.costumes, 999), names: strs(b.names), vars: strs(b.vars), cats };
      // 同じ作品は8分に1回まで
      const last = await D.prepare("SELECT t FROM act WHERE sid = ? AND date = ? AND kind = 'project' AND data LIKE ? ORDER BY t DESC LIMIT 1").bind(s.id, jstDate(now), '%"pid":"' + pid + '"%').first();
      if (last && now - last.t < 8 * 60e3) return json(request, { ok: true, skipped: 'recent' });
      await D.prepare('INSERT INTO act (sid, date, t, kind, data) VALUES (?, ?, ?, ?, ?)').bind(s.id, jstDate(now), now, 'project', JSON.stringify(data)).run();
      return json(request, { ok: true });
    }
    if (b.kind === 'ai') {
      if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
      const q = String(b.q || '').replace(/```[\s\S]*?```/g, '（コード）').replace(/\s+/g, ' ').trim().slice(0, 120);
      if (!q) return json(request, { ok: true, skipped: 'empty' });
      await D.prepare('INSERT INTO act (sid, date, t, kind, data) VALUES (?, ?, ?, ?, ?)').bind(s.id, jstDate(now), now, 'ai', JSON.stringify(Object.assign({ q, from: b.from === 'learn' ? 'learn' : 'chat' }, b.from === 'learn' && /^[a-z0-9]{2,12}$/.test(String(b.ex || '')) ? { ex: String(b.ex) } : {}))).run();
      return json(request, { ok: true });
    }
    return fail('知らない記録です');
  }

  // ---- ここから先生だけ ----
  if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
  if (s.role !== 'teacher') return fail('先生だけが使えます', 403);
  const id = String(b.id || '');
  if (b.action !== 'stuck' && b.action !== 'analysis' && !/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)) return fail('生徒のIDがおかしいです');
  const D = await actDb(env);
  if (!D) return fail('記録の保存先（D1 の MON）がまだ設定されていません', 503);

  // つまずき分析：いま困っている子（授業中）
  if (b.action === 'stuck') {
    const D = await actDb(env);
    if (!D) return json(request, { ok: true, stuck: [] });
    const now = Date.now();
    const rows = (await D.prepare("SELECT sid, t, data FROM act WHERE kind = 'learn' AND t > ? ORDER BY t").bind(now - 15 * 60e3).all()).results || [];
    const by = {};
    rows.forEach((r) => { let d = {}; try { d = JSON.parse(r.data); } catch (e) { /* noop */ } (by[r.sid] = by[r.sid] || []).push(Object.assign({ t: r.t }, d)); });
    const stuck = [];
    for (const [sid, evs] of Object.entries(by)) {
      const last = evs[evs.length - 1];
      if (!last || last.ok) continue;
      // いまの問題で、最後にクリアしてからのまちがい
      let fails = 0, hints = 0; const errs = {}; let from = last.t;
      for (let k = evs.length - 1; k >= 0 && evs[k].ex === last.ex && !evs[k].ok; k--) { fails++; hints = Math.max(hints, evs[k].hints || 0); if (evs[k].err) errs[evs[k].err] = (errs[evs[k].err] || 0) + 1; from = evs[k].t; }
      if (fails < 3) continue;
      const u = await getUser(env, sid);
      const top = Object.entries(errs).sort((a, c) => c[1] - a[1])[0];
      stuck.push({ id: sid, name: (u && u.name) || sid, ex: last.ex, fails, hints, err: top ? top[0] : null, min: Math.max(1, Math.round((now - from) / 60e3)), at: last.t });
    }
    stuck.sort((a, c) => c.fails - a.fails);
    return json(request, { ok: true, stuck });
  }
  // つまずき分析：むずかしい問題（名前なしの集計）と、AIへの質問（レッスンごと・名前なし）
  if (b.action === 'analysis') {
    const D = await actDb(env);
    if (!D) return json(request, { ok: true, stats: [], ai: [] });
    const days = Math.max(1, Math.min(730, Number(b.days) || 30));
    const from = jstDate(Date.now() - (days - 1) * 86400e3);
    const stats = (await D.prepare('SELECT ex, SUM(starts) AS starts, SUM(tries) AS tries, SUM(firsts) AS firsts, SUM(hintfirst) AS hintfirst, SUM(secfirst) AS secfirst, ' +
      ERR_KINDS.map((k) => 'SUM(e_' + k + ') AS e_' + k).join(', ') + ', SUM(p0) AS p0, SUM(p1) AS p1, SUM(p2) AS p2, SUM(p3) AS p3 FROM exstat WHERE date >= ? GROUP BY ex').bind(from).all()).results || [];
    const ai = ((await D.prepare("SELECT data FROM act WHERE kind = 'ai' AND date >= ? ORDER BY t DESC LIMIT 400").bind(jstDate(Date.now() - 29 * 86400e3)).all()).results || [])
      .map((r) => { try { return JSON.parse(r.data); } catch (e) { return null; } }).filter((d) => d && d.from === 'learn' && d.ex).map((d) => ({ ex: d.ex, q: d.q }));
    return json(request, { ok: true, days, stats, ai });
  }
  if (b.action === 'days') {
    await cleanupAct(D);
    const r = await D.prepare('SELECT DISTINCT date FROM act WHERE sid = ? UNION SELECT date FROM reports WHERE sid = ?').bind(id, id).all();
    const set = new Set((r.results || []).map((x) => x.date));
    const p = await progress(env, id);
    const cfg = Object.assign({}, await getClassCfg(env), { enabled: true });
    Object.values(p.cleared || {}).forEach((t) => { if (Number(t) > 1e12 && Date.now() - t < 30 * 86400e3 && inClass(cfg, Number(t))) set.add(jstDate(Number(t))); });
    return json(request, { ok: true, days: [...set].sort().reverse() });
  }
  const date = String(b.date || '');
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return fail('日付がおかしいです');

  if (b.action === 'day') {
    const facts = await collect(env, D, request, id, date);
    const saved = await D.prepare('SELECT memo, text, at FROM reports WHERE sid = ? AND date = ?').bind(id, date).first();
    return json(request, { ok: true, facts, summary: summaryLines(facts), saved: saved || null });
  }
  if (b.action === 'save') {
    const text = String(b.text || '').slice(0, 1200);
    const memo = String(b.memo || '').slice(0, 400);
    await D.prepare('INSERT OR REPLACE INTO reports (sid, date, memo, text, at) VALUES (?, ?, ?, ?, ?)').bind(id, date, memo, text, Date.now()).run();
    return json(request, { ok: true });
  }
  if (b.action === 'report') {
    if (!env.ANTHROPIC_API_KEY) return fail('AIのキーが設定されていません', 503);
    const memo = String(b.memo || '').slice(0, 400);
    const facts = await collect(env, D, request, id, date);
    const lines = summaryLines(facts);
    if (!lines.length && !memo) return fail('この日の記録がありません。先生のひとことメモを書けば、それをもとに作れます。');
    const text = await writeReport(env, factsForAi(facts), memo);
    if (!text) return fail('報告文を作れませんでした。もう一度ためしてください。', 502);
    await D.prepare('INSERT OR REPLACE INTO reports (sid, date, memo, text, at) VALUES (?, ?, ?, ?, ?)').bind(id, date, memo, text, Date.now()).run();
    return json(request, { ok: true, text, summary: lines });
  }
  return fail('知らない操作です');
}

async function progress(env, id) {
  try { const raw = await env.USERS.get('p:' + id); return raw ? JSON.parse(raw) : { cleared: {}, tries: {} }; } catch (e) { return { cleared: {}, tries: {} }; }
}
async function courseIndex(request) {
  try {
    const c = await fetch(new URL('/learn/course.json', request.url).toString()).then((r) => r.json());
    const map = {};
    c.steps.forEach((st) => st.lessons.forEach((l) => l.exercises.concat(l.extra || []).forEach((e) => { map[e.id] = { title: e.title, lesson: l.title, parent: l.parent || '', quiz: e.type === 'quiz', dojo: !!l.dojo }; })));
    return map;
  } catch (e) { return {}; }
}

// その日の記録を集める
async function collect(env, D, request, id, date) {
  const rows = (await D.prepare('SELECT t, kind, data FROM act WHERE sid = ? AND date = ? ORDER BY t').bind(id, date).all()).results || [];
  const ev = rows.map((r) => { let d = {}; try { d = JSON.parse(r.data); } catch (e) { d = {}; } return Object.assign({ t: r.t, kind: r.kind }, d); });
  // 学習モード
  const idx = await courseIndex(request);
  const p = await progress(env, id);
  const cfg = await getClassCfg(env);
  const learnEv = ev.filter((e) => e.kind === 'learn');
  const cleared = Object.entries(p.cleared || {}).filter(([, t]) => Number(t) > 1e12 && jstDate(Number(t)) === date && inClass(Object.assign({}, cfg, { enabled: true }), Number(t))).map(([ex]) => ex);
  const tried = [...new Set(learnEv.map((e) => e.ex))];
  const exIds = [...new Set(cleared.concat(tried))];
  const learn = exIds.map((ex) => {
    const evs = learnEv.filter((e) => e.ex === ex);
    const info = idx[ex] || { title: ex, lesson: '' };
    return { ex, title: info.title, lesson: info.lesson, parent: info.parent || '', quiz: !!info.quiz, dojo: !!info.dojo, cleared: cleared.includes(ex), tries: evs.length || (p.tries || {})[ex] || 1, hints: Math.max(0, ...evs.map((e) => Number(e.hints) || 0)) };
  });
  // 作品づくり（作品ごとに、最初と最後）
  const proj = {};
  ev.filter((e) => e.kind === 'project').forEach((e) => {
    const k = e.pid || e.title;
    if (!proj[k]) proj[k] = { title: e.title, first: e, last: e };
    proj[k].last = e;
    if (e.title) proj[k].title = e.title;
  });
  const projects = Object.values(proj).map((x) => {
    const f = x.first, l = x.last;
    const newNames = (l.names || []).filter((v) => !(f.names || []).includes(v));
    const newVars = (l.vars || []).filter((v) => !(f.vars || []).includes(v));
    const cats = Object.keys(l.cats || {}).filter((k) => (l.cats[k] || 0) > ((f.cats || {})[k] || 0));
    return { title: x.title || '（名前なし）', blocks: [f.blocks, l.blocks], sprites: [f.sprites, l.sprites], sounds: [f.sounds || 0, l.sounds || 0], costumes: [f.costumes || 0, l.costumes || 0], names: l.names || [], newNames, newVars, grew: cats, minutes: Math.round((l.t - f.t) / 60e3) };
  });
  // AIへの相談
  const ai = ev.filter((e) => e.kind === 'ai').map((e) => e.q).slice(0, 12);
  // 見守り（教室の時間に Scratch から離れていた合計）
  let awaySec = null;
  try {
    const aw = (await D.prepare('SELECT data FROM away WHERE sid = ? AND date = ?').bind(id, date).all()).results || [];
    awaySec = aw.reduce((a, r) => { try { return a + (JSON.parse(r.data).sec || 0); } catch (e) { return a; } }, 0);
    const shots = await D.prepare('SELECT COUNT(*) AS n FROM shots WHERE sid = ? AND date = ?').bind(id, date).first();
    if (!aw.length && !(shots && shots.n)) awaySec = null; // 見守りの記録がない日
  } catch (e) { awaySec = null; }
  // 今日やること（登録したタスクと、ふり返り）
  let plan = null;
  try { plan = planFacts(await readPlan(await planDb(env), id, date)); } catch (e) { plan = null; }
  return { learn, projects, ai, awaySec, plan };
}

const CAT_JP = { motion: '動き', looks: '見た目', sound: '音', event: 'きっかけ（旗・キー・合図）', control: 'くり返し・条件', sensing: '調べる（当たり判定など）', operator: '計算', data: '変数・リスト（点数など）', procedures: '自分で作ったブロック', pen: 'お絵かき', music: '音楽', video: 'カメラ', text2speech: '読み上げ', translate: '翻訳' };
// 自由制作で増えたブロックの種類を、保護者向けの言葉に
const CAT_PARENT = { motion: 'キャラクターの動き', looks: 'セリフや見た目の変化', sound: '効果音や音楽', event: 'キーを押したときなどのきっかけ', control: 'くり返しや「もし〜なら」の判断', sensing: 'ぶつかったかどうかを調べる仕組み', operator: '計算', data: '点数などを覚えておく仕組み', procedures: '自分で作ったオリジナルの命令', pen: '線を引いて絵を描く仕組み', music: '楽器の演奏' };
// 先生の画面と、AIにわたす要点（名前は入れない）
function summaryLines(f) {
  const out = [];
  if (f.plan) out.push('今日やること：できた ' + f.plan.done.length + '／' + (f.plan.done.length + f.plan.left.length) + (f.plan.done.length ? '（' + f.plan.done.join('／') + '）' : '') + (f.plan.left.length ? '　のこり：' + f.plan.left.join('／') + (f.plan.reason ? '（' + f.plan.reason + '）' : '') : '') + (f.plan.next ? '　次回の1つ目：' + f.plan.next : ''));
  if (f.learn.length) {
    const lessons = [...new Set(f.learn.map((x) => x.lesson).filter(Boolean))];
    const ok = f.learn.filter((x) => x.cleared);
    const hard = f.learn.filter((x) => !x.quiz && (x.tries >= 3 || !x.cleared));
    const hints = f.learn.reduce((a, x) => a + x.hints, 0);
    out.push('学習モード：' + lessons.join('、') + '　クリア ' + ok.length + '問' + (ok.length ? '（' + ok.slice(0, 6).map((x) => x.title).join('／') + (ok.length > 6 ? ' ほか' : '') + '）' : '') + (hints ? '　ヒント ' + hints + '回' : ''));
    if (ok.some((x) => x.dojo)) out.push('道場（自力で作る総合課題）をクリア：' + ok.filter((x) => x.dojo).map((x) => x.title).join('／'));
    if (hard.length) out.push('苦労した問題：' + hard.slice(0, 4).map((x) => x.title + '（' + x.tries + '回' + (x.cleared ? 'でクリア' : '・まだクリアしていない') + '）').join('／'));
  }
  f.projects.forEach((p) => {
    out.push('自由制作：「' + p.title + '」　ブロック ' + p.blocks[0] + '→' + p.blocks[1] + '個、スプライト ' + p.sprites[0] + '→' + p.sprites[1] + '個' + (p.minutes ? '（約' + p.minutes + '分）' : '') + (p.newNames.length ? '　新しいキャラクター：' + p.newNames.join('、') : '') + (p.newVars.length ? '　新しい変数：' + p.newVars.join('、') : '') + (p.grew.length ? '　増えたブロック：' + p.grew.map((k) => CAT_JP[k] || k).join('・') : ''));
  });
  if (f.ai.length) out.push('AIへの相談：' + f.ai.slice(0, 6).join('／'));
  if (f.awaySec !== null) {
    const m = Math.round(f.awaySec / 60);
    out.push('見守り（先生の確認用・報告文には入れません）：Scratch以外 約' + m + '分（自由時間をふくむ）');
  }
  return out;
}

// AIにわたす要点：プログラミングを知らない保護者向けに、何をしていたかが目に浮かぶ材料にする
//  （問題の名前やコードの言葉は使わず、レッスンの「保護者向けの説明」を使う）
const hasCode = (t) => /[A-Za-z_]+\(|[()=<>\[\]]|\b(if|for|while|def|print|say|move|wait)\b/i.test(String(t));
function factsForAi(f) {
  const out = [];
  if (f.plan) {
    if (f.plan.done.length) out.push('この日、自分で決めてできたこと：' + f.plan.done.join('／'));
    if (f.plan.left.length) out.push('自分で決めたが、次回につづくこと：' + f.plan.left.join('／') + (f.plan.reason ? '（本人の理由：' + f.plan.reason + '）' : ''));
    if (f.plan.next) out.push('次回、最初にやると本人が決めたこと：' + f.plan.next);
  }
  if (f.learn.length) {
    const byLesson = {};
    f.learn.forEach((x) => { const k = x.lesson || 'その他'; (byLesson[k] = byLesson[k] || { parent: x.parent, ok: 0, all: 0, dojo: x.dojo, hard: [] }); const g = byLesson[k]; g.all++; if (x.cleared) g.ok++; if (!x.quiz && (x.tries >= 3 || !x.cleared)) g.hard.push(x); });
    Object.keys(byLesson).forEach((k) => {
      const g = byLesson[k];
      out.push('学習：' + (g.parent || k) + (g.dojo ? '（ヒントの少ない、自分で組み立てる課題）' : '') + '。この日 ' + g.ok + '問クリア');
      g.hard.slice(0, 2).forEach((x) => out.push('　└ 苦労したところ：' + (hasCode(x.title) ? 'このレッスンの問題の1つ' : '「' + x.title + '」') + 'で' + x.tries + '回挑戦し、' + (x.cleared ? '最後は自分でクリアした' : 'まだクリアできていない')));
    });
    const hints = f.learn.reduce((a, x) => a + x.hints, 0);
    if (hints) out.push('ヒントを見ながら考えた回数：' + hints + '回');
  }
  f.projects.forEach((p) => {
    const d = p.blocks[1] - p.blocks[0];
    const parts = ['自由制作（自分で考えた作品）：作品名「' + p.title + '」'];
    parts.push(d > 15 ? 'プログラムを大きく作り進めた' : d > 0 ? 'プログラムを少し作り進めた' : d < 0 ? 'プログラムを整理して作りなおしていた' : '作品を動かしてためしたり、直したりしていた');
    if (p.names.length) parts.push('登場するキャラクター：' + p.names.slice(0, 6).join('、'));
    if (p.newNames.length) parts.push('この日に加えたキャラクター：' + p.newNames.join('、'));
    if (p.newVars.length) parts.push('この日に作った、数などを覚えておく仕組み：' + p.newVars.join('、'));
    if (p.grew.length) parts.push('この日に加えた仕組み：' + p.grew.map((k) => CAT_PARENT[k]).filter(Boolean).join('・'));
    if (p.sounds[1] > p.sounds[0]) parts.push('音を' + (p.sounds[1] - p.sounds[0]) + 'つ加えた');
    if (p.costumes[1] > p.costumes[0]) parts.push('キャラクターの絵（コスチューム）を' + (p.costumes[1] - p.costumes[0]) + '枚加えた');
    if (p.minutes) parts.push('約' + p.minutes + '分取り組んだ');
    out.push(parts.join('。'));
  });
  if (f.ai.length) out.push('AIの先生に自分から相談した内容（要点）：' + f.ai.slice(0, 5).join('／'));
  // 見守りの記録（Scratch以外を見ていた時間）は、自由時間のゲームなどもふくむので、報告文には使わない
  return out;
}

async function writeReport(env, lines, memo) {
  const system = [
    'あなたは小中学生向けプログラミング教室の先生の助手です。保護者に送る、その日の授業のようすの報告文を書きます。',
    '条件：',
    '・200〜300文字の日本語、です・ます調。1段落。見出しや箇条書き、絵文字は使わない。',
    '・子どもの名前は書かない。「本日は」から書き始める。',
    '・できたことを具体的に書き、まだ難しかったことや次にがんばることも、前向きな言い方ではっきり書く。',
    '・記録とメモにないことは書かない。数字は必要なものだけ（ブロック数などは「大きく作り進めた」のように言いかえてよい）。',
    '・読む保護者はプログラミングを知らない。プログラミング用語・英語の命令名・記号は使わず、子どもが画面の中で何をしていたか、何ができるようになったかが目に浮かぶように書く（例：「ネコのキャラクターが、矢印キーで左右に動くようにしました」「落ちてくるリンゴをキャッチすると点数が増えるゲームを作りました」）。',
    '・必要なら、身近なたとえを1つだけ使ってよい（例：ロボットに順番に指示を出すように）。',
    '・この教室は、ブロックを並べるScratchから、文字で書くPythonへ進む練習をしている。そのことにふれてもよい。',
    '・授業には自由時間があり、ゲームなどで遊ぶこともあるが、それには一切ふれない。',
    '・自由制作は、子どもが自分で考えて作っている作品。どんな作品で、この日に何を加えたかが目に浮かぶように書く（キャラクターの名前や作品名は、子どもらしい表現ならそのまま使ってよい）。',
    '・この教室では、はじめに自分で「今日やること」を決め、おわりにふり返っている。自分で決めてやりとげたことは、そのことがわかるように書く。',
    '・AIへの相談は、何について自分で調べ考えたか、という書き方にする。質問の文をそのまま引用しない。',
    '・先生のメモがあれば、いちばん大事な情報として必ず入れる。'
  ].join('\n');
  const user = '【その日の記録】\n' + (lines.length ? lines.map((l) => '・' + l).join('\n') : '（記録なし）') + '\n\n【先生のひとことメモ】\n' + (memo || '（なし）') + '\n\n報告文だけを書いてください。';
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: 8000, system, messages: [{ role: 'user', content: user }] })
      });
      if (!r.ok) continue;
      const d = await r.json();
      const text = (d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
      // 途中で切れた文（考える量が多くて上限に届いたときなど）は使わず、もう一度作る
      if (text && d.stop_reason !== 'max_tokens' && text.replace(/\s/g, '').length >= 150) return text;
    } catch (e) { /* もう一度 */ }
  }
  return '';
}
