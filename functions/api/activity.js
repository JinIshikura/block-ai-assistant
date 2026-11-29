// 生徒の活動の記録と、保護者への報告文
//  POST /api/activity { action, ... }
//   生徒：log（kind: project … 作品のようす / ai … AIへの相談の要点）
//         ※ project は Scratch のページ（page-bridge）から、クッキーのログインで送られてくる
//   先生：days（記録のある日）/ day（その日の記録と、保存した報告文）/ report（報告文を作る）/ save（直した報告文を保存）
import { getSession, getUser } from '../../lib/auth.js';
import { actDb, cleanupAct, jstDate } from '../../lib/activity.js';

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
    const D = await actDb(env);
    if (!D) return json(request, { ok: true, skipped: 'no-storage' });
    const now = Date.now();
    if (b.kind === 'project') {
      const pid = String(b.pid || '').replace(/[^0-9]/g, '').slice(0, 15);
      const data = { pid, title: String(b.title || '').slice(0, 60), blocks: Math.max(0, Math.min(99999, Number(b.blocks) || 0)), sprites: Math.max(0, Math.min(999, Number(b.sprites) || 0)) };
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
      await D.prepare('INSERT INTO act (sid, date, t, kind, data) VALUES (?, ?, ?, ?, ?)').bind(s.id, jstDate(now), now, 'ai', JSON.stringify({ q, from: b.from === 'learn' ? 'learn' : 'chat' })).run();
      return json(request, { ok: true });
    }
    return fail('知らない記録です');
  }

  // ---- ここから先生だけ ----
  if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
  if (s.role !== 'teacher') return fail('先生だけが使えます', 403);
  const id = String(b.id || '');
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(id)) return fail('生徒のIDがおかしいです');
  const D = await actDb(env);
  if (!D) return fail('記録の保存先（D1 の MON）がまだ設定されていません', 503);

  if (b.action === 'days') {
    await cleanupAct(D);
    const r = await D.prepare('SELECT DISTINCT date FROM act WHERE sid = ? UNION SELECT date FROM reports WHERE sid = ?').bind(id, id).all();
    const set = new Set((r.results || []).map((x) => x.date));
    const p = await progress(env, id);
    Object.values(p.cleared || {}).forEach((t) => { if (Number(t) > 1e12 && Date.now() - t < 30 * 86400e3) set.add(jstDate(Number(t))); });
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
    c.steps.forEach((st) => st.lessons.forEach((l) => l.exercises.forEach((e) => { map[e.id] = { title: e.title, lesson: l.title, parent: l.parent || '', quiz: e.type === 'quiz', dojo: !!l.dojo }; })));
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
  const learnEv = ev.filter((e) => e.kind === 'learn');
  const cleared = Object.entries(p.cleared || {}).filter(([, t]) => Number(t) > 1e12 && jstDate(Number(t)) === date).map(([ex]) => ex);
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
  const projects = Object.values(proj).map((x) => ({ title: x.title || '（名前なし）', blocks: [x.first.blocks, x.last.blocks], sprites: [x.first.sprites, x.last.sprites], minutes: Math.round((x.last.t - x.first.t) / 60e3) }));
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
  return { learn, projects, ai, awaySec };
}

// 先生の画面と、AIにわたす要点（名前は入れない）
function summaryLines(f) {
  const out = [];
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
    out.push('作品づくり：「' + p.title + '」　ブロック ' + p.blocks[0] + '→' + p.blocks[1] + '個、スプライト ' + p.sprites[0] + '→' + p.sprites[1] + '個' + (p.minutes ? '（約' + p.minutes + '分）' : ''));
  });
  if (f.ai.length) out.push('AIへの相談：' + f.ai.slice(0, 6).join('／'));
  if (f.awaySec !== null) {
    const m = Math.round(f.awaySec / 60);
    out.push('集中のようす（目安）：' + (m < 5 ? '最後まで集中できていた' : m < 15 ? 'ときどき別のページを見ていた' : '集中が途切れる時間があった') + '（Scratch以外 約' + m + '分）');
  }
  return out;
}

// AIにわたす要点：プログラミングを知らない保護者向けに、何をしていたかが目に浮かぶ材料にする
//  （問題の名前やコードの言葉は使わず、レッスンの「保護者向けの説明」を使う）
const hasCode = (t) => /[A-Za-z_]+\(|[()=<>\[\]]|\b(if|for|while|def|print|say|move|wait)\b/i.test(String(t));
function factsForAi(f) {
  const out = [];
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
    const d = p.blocks[1] - p.blocks[0], ds = p.sprites[1] - p.sprites[0];
    out.push('自分の作品づくり：作品名「' + p.title + '」。' + (d > 15 ? 'プログラムを大きく作り進めた' : d > 0 ? 'プログラムを少し作り進めた' : d < 0 ? 'プログラムを整理して作りなおしていた' : '作品をためしたり直したりしていた') + (ds > 0 ? '。登場するキャラクターを' + ds + 'つ増やした' : '') + (p.minutes ? '（約' + p.minutes + '分取り組んだ）' : ''));
  });
  if (f.ai.length) out.push('AIの先生に自分から相談した内容（要点）：' + f.ai.slice(0, 5).join('／'));
  if (f.awaySec !== null) { const m = Math.round(f.awaySec / 60); out.push('集中のようす（目安）：' + (m < 5 ? '最後まで集中できていた' : m < 15 ? 'ときどき別のページを見ていた' : '集中が途切れる時間があった')); }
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
    '・集中のようすは、目安として一言だけ。何分離れていたかなどの数字や、見ていたページのことは書かない。',
    '・AIへの相談は、何について自分で調べ考えたか、という書き方にする。質問の文をそのまま引用しない。',
    '・先生のメモがあれば、いちばん大事な情報として必ず入れる。'
  ].join('\n');
  const user = '【その日の記録】\n' + (lines.length ? lines.map((l) => '・' + l).join('\n') : '（記録なし）') + '\n\n【先生のひとことメモ】\n' + (memo || '（なし）') + '\n\n報告文だけを書いてください。';
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: MODEL, max_tokens: 1200, system, messages: [{ role: 'user', content: user }] })
      });
      if (!r.ok) continue;
      const d = await r.json();
      const text = (d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('').trim();
      if (text) return text;
    } catch (e) { /* もう一度 */ }
  }
  return '';
}
