// 自己ベスト・クラスの記録・称号（アクティビティ6つ共通）
//  - 教室のIDでログインした生徒だけに残す（ゲスト・先生は残さない。シミュレーション用の生徒はクラスの記録に入れない）
//  - 数字は ac_stat（1人・1種類で1行）。足し算（回数）か、いちばんよい値（自己ベスト）
//  - 称号は、条件をみたすと自動でもらえる（TITLES）。先生が自由な名前で贈ることもできる（id は c:〜）
//  - 名前の横につける称号は1つ（ac_person.title）
//  - 保存先は D1（バインド名 MON。表 ac_* は自動で作る）
import { SIM_ID } from './auth.js';

export const all = async (D, sql, ...a) => (await D.prepare(sql).bind(...a).all()).results || [];
export const one = (D, sql, ...a) => D.prepare(sql).bind(...a).first();
export const run = async (D, sql, ...a) => { const r = await D.prepare(sql).bind(...a).run(); return (r && r.meta && r.meta.changes) || 0; };

const readyOf = new WeakMap();
export function acReady(D) {
  if (!readyOf.has(D)) {
    const p = D.batch([
      D.prepare('CREATE TABLE IF NOT EXISTS ac_here (uid TEXT PRIMARY KEY, name TEXT, page TEXT, at INTEGER)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_cache (k TEXT PRIMARY KEY, v TEXT, at INTEGER)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_person (uid TEXT PRIMARY KEY, name TEXT, title TEXT)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_stat (uid TEXT, k TEXT, v INTEGER, at INTEGER, PRIMARY KEY (uid, k))'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_title (uid TEXT, t TEXT, name TEXT, at INTEGER, PRIMARY KEY (uid, t))'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_record (k TEXT PRIMARY KEY, v INTEGER, who TEXT, note TEXT, at INTEGER)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_done (k TEXT PRIMARY KEY, at INTEGER)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_news (rid TEXT, uid TEXT, data TEXT, at INTEGER, PRIMARY KEY (rid, uid))'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_moment (rid TEXT PRIMARY KEY, game TEXT, at INTEGER, cands TEXT, opened INTEGER, revealed INTEGER, award TEXT)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ac_vote (rid TEXT, uid TEXT, pick TEXT, at INTEGER, PRIMARY KEY (rid, uid))')
    ]).catch((e) => { readyOf.delete(D); throw e; });
    readyOf.set(D, p);
  }
  return readyOf.get(D);
}

// ---------------------------------------------------------------- 名前
export const GAMES = { umigame: 'ウミガメのスープ', oekaki: 'おえかきあてっこ', kotoba: 'ことばでおえかき', hint: '協力ヒント', relay: '絵と文の伝言ゲーム', wolf: 'ワードウルフ' };

// 自己ベスト（lower：小さいほどよい）。unit：ms は「分:秒」で見せる
export const BESTS = {
  ug_fast: { game: 'umigame', name: '正解までの時間', lower: true, unit: 'ms' },
  ok_fast: { game: 'oekaki', name: 'いちばん速い正解', lower: true, unit: '秒' },
  kt_draw: { game: 'kotoba', name: '絵のにている度', unit: '点' },
  kt_talk: { game: 'kotoba', name: '説明の伝わり度（みんなの平均）', unit: '点' },
  ht_team: { game: 'hint', name: 'チームの正解率', unit: '%' }
};
// クラスの記録
export const RECORDS = {
  ug_fast: { game: 'umigame', name: 'いちばん速く真相にたどりついた', lower: true, unit: 'ms' },
  ug_team: { game: 'umigame', name: 'チームでいちばん速い正解', lower: true, unit: 'ms' },
  ok_fast: { game: 'oekaki', name: 'いちばん速く当てた', lower: true, unit: '秒' },
  kt_draw: { game: 'kotoba', name: 'いちばん見本ににている絵', unit: '点' },
  kt_talk: { game: 'kotoba', name: 'いちばん伝わった説明', unit: '点' },
  ht_team: { game: 'hint', name: 'いちばん高い正解率', unit: '%' }
};
// みんなでつみあげた数
export const TOTALS = [
  ['ug_solve', '解いた謎', '回'], ['ok_hit', '当てた絵', '枚'], ['ht_hit', 'ヒントで当てたことば', '問'], ['play:relay', '伝言ゲームに参加', '回'], ['moment', 'えらばれた名場面', '回']
];
// 称号：k の数が goal 以上（lower のときは以下）でもらえる
export const TITLES = [
  { id: 'first', name: 'はじめの一歩', how: 'アクティビティに1回参加する', k: 'play', goal: 1 },
  { id: 'regular', name: 'アクティビティ常連', how: 'アクティビティに10回参加する', k: 'play', goal: 10 },
  { id: 'allkinds', name: '全種目制覇', how: '6つのアクティビティ全部に参加する', k: 'kinds', goal: 6 },
  { id: 'pb3', name: 'のびざかり', how: '自己ベストを3回更新する', k: 'pb', goal: 3 },
  { id: 'pb10', name: '限界突破', how: '自己ベストを10回更新する', k: 'pb', goal: 10 },
  { id: 'holder', name: 'クラス記録保持者', how: 'いま、クラスの記録を1つ以上持っている（ぬかれると外れる）', k: 'held', goal: 1 },
  { id: 'moment1', name: '名場面メーカー', how: '名場面に1回えらばれる', k: 'moment', goal: 1 },
  { id: 'moment5', name: '名場面の王者', how: '名場面に5回えらばれる', k: 'moment', goal: 5 },
  { id: 'award', name: '先生賞', how: '名場面えらびで「先生の賞」をもらう', k: 'award', goal: 1 },
  { id: 'ug1', name: '見習い探偵', how: 'ウミガメのスープを1問正解する', k: 'ug_solve', goal: 1, game: 'umigame' },
  { id: 'ug5', name: '名探偵', how: 'ウミガメのスープを5問正解する', k: 'ug_solve', goal: 5, game: 'umigame' },
  { id: 'ug_imp', name: '質問名人', how: '「重要な質問」を10回する', k: 'ug_imp', goal: 10, game: 'umigame' },
  { id: 'ug_quick', name: 'ひらめきの達人', how: '3分以内に真相にたどりつく（個人戦）', k: 'ug_fast', goal: 180000, lower: true, unit: 'ms', game: 'umigame' },
  { id: 'ok10', name: '見ぬく目', how: 'おえかきあてっこで10回正解する', k: 'ok_hit', goal: 10, game: 'oekaki' },
  { id: 'ok_quick', name: '早押し名人', how: '10秒以内に絵を当てる', k: 'ok_fast', goal: 10, lower: true, unit: '秒', game: 'oekaki' },
  { id: 'ok_all', name: '伝わる絵描き', how: '自分の絵を全員に当ててもらう（当てる人が2人以上のとき）', k: 'ok_all', goal: 1, game: 'oekaki' },
  { id: 'kt_draw', name: '写し絵職人', how: 'ことばでおえかきで、にている度85点以上の絵を描く', k: 'kt_draw', goal: 85, unit: '点', game: 'kotoba' },
  { id: 'kt_talk', name: '説明名人', how: '説明して、みんなの平均を70点以上にする', k: 'kt_talk', goal: 70, unit: '点', game: 'kotoba' },
  { id: 'ht10', name: 'ことば選びの名人', how: '協力ヒントで、消えずに残るヒントを10個出す', k: 'ht_keep', goal: 10, game: 'hint' },
  { id: 'ht_team', name: '以心伝心', how: '協力ヒントで、チームの正解率を80%以上にする', k: 'ht_team', goal: 80, unit: '%', game: 'hint' },
  { id: 'rl3', name: '伝言ランナー', how: '絵と文の伝言ゲームに3回参加する', k: 'play:relay', goal: 3, game: 'relay' },
  { id: 'wf3', name: '見やぶる目', how: 'ワードウルフで、多数派として3回勝つ', k: 'wf_village', goal: 3, game: 'wolf' },
  { id: 'wfw', name: '化けの皮', how: 'ワードウルフで、ウルフとして2回勝つ', k: 'wf_wolf', goal: 2, game: 'wolf' }
];
const T = Object.fromEntries(TITLES.map((t) => [t.id, t]));
const better = (a, b, lower) => (lower ? a < b : a > b);
export const isPupil = (p) => !!p && p.role === 'student';
const inClassRecord = (uid) => uid !== SIM_ID;

// ---------------------------------------------------------------- 数字を残す
export async function bump(D, uid, k, n) {
  if (!n) return;
  await run(D, 'INSERT INTO ac_stat (uid, k, v, at) VALUES (?, ?, ?, ?) ON CONFLICT (uid, k) DO UPDATE SET v = v + excluded.v, at = excluded.at', uid, k, n, Date.now());
}
// 自己ベスト。前の記録をこえたら news に入れる（はじめての記録は「更新」には数えない）
export async function best(D, uid, k, v, news) {
  const def = BESTS[k];
  const old = await one(D, 'SELECT v FROM ac_stat WHERE uid = ? AND k = ?', uid, k);
  if (old && !better(v, old.v, def.lower)) return;
  await run(D, 'INSERT OR REPLACE INTO ac_stat (uid, k, v, at) VALUES (?, ?, ?, ?)', uid, k, v, Date.now());
  if (old) await bump(D, uid, 'pb', 1);
  news.push({ t: 'best', k, name: def.name, unit: def.unit, from: old ? old.v : null, to: v });
}
// クラスの記録：who は [{ uid, name }]（チームのときは全員）
export async function classRecord(D, k, v, who, note) {
  who = who.filter((x) => inClassRecord(x.uid));
  if (!who.length) return false;
  const def = RECORDS[k];
  const old = await one(D, 'SELECT * FROM ac_record WHERE k = ?', k);
  if (old && !better(v, old.v, def.lower)) return false;
  await run(D, 'INSERT OR REPLACE INTO ac_record (k, v, who, note, at) VALUES (?, ?, ?, ?, ?)', k, v, JSON.stringify(who), String(note || '').slice(0, 40), Date.now());
  // 記録をぬかれて、もう1つも持っていない人は「クラス記録保持者」を外す
  if (old) await dropHolder(D, JSON.parse(old.who || '[]').map((x) => x.uid));
  return true;
}
export async function heldBy(D) {
  const n = {};
  (await all(D, 'SELECT who FROM ac_record')).forEach((r) => JSON.parse(r.who || '[]').forEach((x) => { n[x.uid] = (n[x.uid] || 0) + 1; }));
  return n;
}
export async function dropHolder(D, uids) {
  const held = await heldBy(D);
  for (const u of uids) if (!held[u]) await run(D, "UPDATE ac_person SET title = '' WHERE uid = ? AND title = 'holder'", u);
}
export async function statsOf(D, uid) {
  const s = {};
  (await all(D, 'SELECT k, v FROM ac_stat WHERE uid = ?', uid)).forEach((r) => { s[r.k] = r.v; });
  s.kinds = Object.keys(GAMES).filter((g) => s['play:' + g] > 0).length;
  s.held = (await heldBy(D))[uid] || 0;
  return s;
}
const reached = (t, s) => (t.lower ? s[t.k] > 0 && s[t.k] <= t.goal : (s[t.k] || 0) >= t.goal);

// ---------------------------------------------------------------- 称号
// 新しく条件をみたした称号をわたす。はじめての称号は、自動で名前につける
export async function giveTitles(D, uid, name, news) {
  await run(D, 'INSERT INTO ac_person (uid, name, title) VALUES (?, ?, NULL) ON CONFLICT (uid) DO UPDATE SET name = excluded.name', uid, name);
  const s = await statsOf(D, uid);
  for (const t of TITLES) {
    if (t.id === 'holder' || !reached(t, s)) continue;
    if (await run(D, 'INSERT OR IGNORE INTO ac_title (uid, t, name, at) VALUES (?, ?, ?, ?)', uid, t.id, t.name, Date.now())) {
      news.push({ t: 'title', id: t.id, name: t.name });
      await run(D, 'UPDATE ac_person SET title = ? WHERE uid = ? AND title IS NULL', t.id, uid);
    }
  }
}
export async function addNews(D, rid, uid, list) {
  if (!list.length) return;
  const old = await one(D, 'SELECT data FROM ac_news WHERE rid = ? AND uid = ?', rid, uid);
  await run(D, 'INSERT OR REPLACE INTO ac_news (rid, uid, data, at) VALUES (?, ?, ?, ?)', rid, uid, JSON.stringify((old ? JSON.parse(old.data) : []).concat(list)), Date.now());
}
export async function newsOf(D, rid, uid) {
  const r = await one(D, 'SELECT data FROM ac_news WHERE rid = ? AND uid = ?', rid, uid);
  return r ? JSON.parse(r.data) : [];
}
// 名前の横に出す称号 { uid: 称号の名前 }（こわれていても、ゲームは止めない）
export async function titlesOf(D, uids) {
  const out = {};
  const ids = [...new Set(uids)].slice(0, 80);
  if (!ids.length) return out;
  try {
    await acReady(D);
    (await all(D, `SELECT p.uid, p.title, t.name FROM ac_person p LEFT JOIN ac_title t ON t.uid = p.uid AND t.t = p.title WHERE p.title <> '' AND p.uid IN (${ids.map(() => '?').join(',')})`, ...ids))
      .forEach((r) => { const n = T[r.title] ? T[r.title].name : r.name; if (n) out[r.uid] = n; });
  } catch (e) { console.log('titles error', e.message); }
  return out;
}
export async function equip(D, uid, name, id) {
  if (id) {
    const ok = id === 'holder' ? (await heldBy(D))[uid] : await one(D, 'SELECT t FROM ac_title WHERE uid = ? AND t = ?', uid, id);
    if (!ok) return false;
  }
  await run(D, 'INSERT INTO ac_person (uid, name, title) VALUES (?, ?, ?) ON CONFLICT (uid) DO UPDATE SET title = excluded.title', uid, name, id || '');
  return true;
}

// ---------------------------------------------------------------- 画面に渡す形
export async function profile(D, uid) {
  const s = await statsOf(D, uid);
  const has = new Map((await all(D, 'SELECT t, name, at FROM ac_title WHERE uid = ? ORDER BY at', uid)).map((r) => [r.t, r]));
  const p = await one(D, 'SELECT title FROM ac_person WHERE uid = ?', uid);
  const now = (p && p.title) || '';
  const titles = TITLES.map((t) => ({
    id: t.id, name: t.name, how: t.how, game: t.game || null, got: t.id === 'holder' ? s.held > 0 : has.has(t.id), on: now === t.id,
    v: s[t.k] || 0, goal: t.goal, lower: !!t.lower, unit: t.unit || ''
  }));
  const gifts = [...has.values()].filter((r) => r.t.startsWith('c:')).map((r) => ({ id: r.t, name: r.name, at: r.at, on: now === r.t }));
  return {
    title: now, titles, gifts,
    bests: Object.entries(BESTS).map(([k, d]) => ({ k, game: d.game, name: d.name, unit: d.unit, v: s[k] == null ? null : s[k] })),
    counts: { play: s.play || 0, pb: s.pb || 0, moment: s.moment || 0, award: s.award || 0 }
  };
}
export async function classBoard(D) {
  const rows = new Map((await all(D, 'SELECT * FROM ac_record')).map((r) => [r.k, r]));
  const sums = new Map((await all(D, 'SELECT k, SUM(v) AS v FROM ac_stat WHERE uid <> ? GROUP BY k', SIM_ID)).map((r) => [r.k, r.v]));
  return {
    records: Object.entries(RECORDS).map(([k, d]) => { const r = rows.get(k); return { k, game: d.game, name: d.name, unit: d.unit, v: r ? r.v : null, who: r ? JSON.parse(r.who || '[]').map((x) => x.name) : [], note: r ? r.note : '', at: r ? r.at : 0 }; }),
    totals: TOTALS.map(([k, name, unit]) => ({ name, unit, v: sums.get(k) || 0 }))
  };
}

// 生徒を消したとき：その生徒の記録・称号も消す
export async function forget(D, uid) {
  if (!D) return;
  try {
    await acReady(D);
    for (const t of ['ac_here', 'ac_person', 'ac_stat', 'ac_title', 'ac_news']) await run(D, `DELETE FROM ${t} WHERE uid = ?`, uid);
    for (const r of await all(D, 'SELECT k, who FROM ac_record')) {
      const who = JSON.parse(r.who || '[]');
      const rest = who.filter((x) => x.uid !== uid);
      if (rest.length === who.length) continue;
      if (rest.length) await run(D, 'UPDATE ac_record SET who = ? WHERE k = ?', JSON.stringify(rest), r.k);
      else await run(D, 'DELETE FROM ac_record WHERE k = ?', r.k);
    }
    await run(D, "DELETE FROM ac_cache WHERE k = 'students'");
  } catch (e) { console.log('forget error', e.message); }
}
