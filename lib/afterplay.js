// ゲームが終わったあとのこと（6つのアクティビティ共通）
//  - finishRoom：1回のゲームにつき1度だけ、自己ベスト・クラスの記録・称号をつける
//  - 名場面えらび：そのゲームの質問・絵・ヒントなどをカードにして、1人1票で投票＋先生の賞。発表までは、だれのものかをかくす
import { all, one, run, acReady, bump, best, classRecord, giveTitles, addNews, isPupil, GAMES } from './records.js';
import { PROBLEMS } from './umigame-problems.js';

const KEEP = 2 * 24 * 60 * 60 * 1000;
const MAX_CANDS = 12;
const RANK_BONUS = [30, 20, 15, 10]; // おえかきあてっこの順位ボーナス（functions/api/oekaki.js と同じ）
const ROOM_SQL = { umigame: 'SELECT * FROM ug_rooms WHERE key = ?', oekaki: 'SELECT * FROM ok_rooms WHERE key = ?' };
const PLAYER_SQL = { umigame: 'SELECT * FROM ug_players WHERE rid = ? ORDER BY joined', oekaki: 'SELECT * FROM ok_players WHERE rid = ? ORDER BY joined' };
const parse = (t, d) => { try { return JSON.parse(t || ''); } catch (e) { return d; } };
const cut = (t, n) => { const s = String(t || '').trim(); return s.length > n ? s.slice(0, n) + '…' : s; };

// ---------------------------------------------------------------- 部屋を、どのゲームでも同じ形で読む
export async function loadRoom(D, game, key) {
  if (!GAMES[game]) return null;
  const raw = ROOM_SQL[game] ? await one(D, ROOM_SQL[game], key).catch(() => null) : await one(D, 'SELECT * FROM pt_rooms WHERE game = ? AND key = ?', game, key).catch(() => null);
  if (!raw) return null;
  return wrap(D, game, raw);
}
async function wrap(D, game, raw) {
  const players = await all(D, PLAYER_SQL[game] || 'SELECT * FROM pt_players WHERE rid = ? ORDER BY joined', raw.rid);
  const R = { game, key: raw.key, rid: raw.rid, raw, players, hostId: raw.host_id, phase: raw.phase };
  R.watching = (uid) => uid === raw.host_id && !raw.host_plays;
  R.actives = players.filter((p) => !R.watching(p.uid));
  R.nameOf = (uid) => (players.find((p) => p.uid === uid) || {}).name || '';
  R.finished = raw.phase === 'ended';
  // ウミガメ：先生が終わりにする前でも、全員（全チーム）が正解していれば終わりとみなす
  if (game === 'umigame' && raw.phase === 'playing' && R.actives.length) {
    if (raw.mode === 'team') {
      const done = new Set((await all(D, 'SELECT team FROM ug_teams WHERE rid = ? AND done_time IS NOT NULL', raw.rid)).map((t) => t.team));
      const inTeam = R.actives.filter((p) => p.team != null);
      R.finished = inTeam.length > 0 && inTeam.every((p) => done.has(p.team));
    } else R.finished = R.actives.every((p) => p.done_time != null);
    // 名場面えらびが始まったあとに、途中参加の人が来ても続ける
    if (!R.finished) R.finished = !!(await one(D, 'SELECT rid FROM ac_moment WHERE rid = ?', raw.rid));
  }
  return R;
}

// ---------------------------------------------------------------- 記録をつける
const doneHere = new Set(); // このサーバーで、もう記録したゲーム（むだな問い合わせをへらす）
// それぞれのゲームから、終わったとき（次の問題・もう一度の前）に呼ぶ。失敗してもゲームは止めない
export async function finishRow(D, game, key, rid) {
  if (doneHere.has(game + ':' + rid)) return;
  try {
    await acReady(D);
    const R = await loadRoom(D, game, key);
    if (R && R.rid === rid) await finishRoom(D, R);
  } catch (e) { console.log('finish error', game, e.message); }
}
export async function finishRoom(D, R) {
  const k = R.game + ':' + R.rid;
  if (doneHere.has(k) || R.game === 'wolf') { doneHere.add(k); return; } // ワードウルフは1ゲームごとに wolfGame でつける
  if (!(await run(D, 'INSERT OR IGNORE INTO ac_done (k, at) VALUES (?, ?)', k, Date.now()))) { doneHere.add(k); return; }
  doneHere.add(k);
  const news = new Map(R.actives.filter(isPupil).map((p) => [p.uid, []]));
  if (!news.size) return;
  const W = { D, R, news, has: (uid) => news.has(uid), played: new Set() };
  await FINISH[R.game](W);
  await wrapUp(D, R.rid, R, news, W.played);
}
async function wrapUp(D, rid, R, news, played) {
  for (const [uid, list] of news) {
    if (!played.has(uid)) continue;
    await bump(D, uid, 'play', 1);
    await bump(D, uid, 'play:' + R.game, 1);
    await giveTitles(D, uid, R.nameOf(uid), list);
    await addNews(D, rid, uid, list);
  }
}
async function setRecord(W, k, v, uids, note) {
  const who = uids.filter(W.has).map((uid) => ({ uid, name: W.R.nameOf(uid) }));
  if (await classRecord(W.D, k, v, who, note)) who.forEach((x) => W.news.get(x.uid).push({ t: 'record', k, v }));
}
const FINISH = {
  async umigame(W) {
    const { D, R, news } = W;
    const room = R.raw;
    const qs = await all(D, "SELECT uid, COUNT(*) AS c, SUM(important) AS imp FROM ug_log WHERE rid = ? AND kind = 'q' GROUP BY uid", R.rid);
    for (const q of qs) { if (W.has(q.uid)) { W.played.add(q.uid); await bump(D, q.uid, 'ug_imp', q.imp || 0); } }
    (await all(D, "SELECT DISTINCT uid FROM ug_log WHERE rid = ? AND kind = 'g'", R.rid)).forEach((x) => { if (W.has(x.uid)) W.played.add(x.uid); });
    // 前にやったことがある問題は、速さの記録に入れない
    const again = new Set((await all(D, "SELECT pkey FROM ug_played WHERE problem = ? AND rid <> ?", room.problem, R.rid)).map((x) => x.pkey));
    const fresh = (uid) => !again.has('u:' + uid);
    const title = await problemTitle(D, room.problem);
    if (room.mode === 'team') {
      const teams = await all(D, 'SELECT team, done_time FROM ug_teams WHERE rid = ? AND done_time IS NOT NULL ORDER BY done_time', R.rid);
      for (const t of teams) {
        const mem = R.actives.filter((p) => p.team === t.team);
        for (const m of mem) if (W.has(m.uid)) { W.played.add(m.uid); await bump(D, m.uid, 'ug_solve', 1); }
        if (mem.length > 1 && mem.every((m) => m.role !== 'student' || fresh(m.uid))) await setRecord(W, 'ug_team', t.done_time, mem.map((m) => m.uid), title);
      }
      return;
    }
    for (const p of R.actives.filter((x) => x.done_time != null).sort((a, b) => a.done_time - b.done_time)) {
      if (!W.has(p.uid)) continue;
      await bump(D, p.uid, 'ug_solve', 1);
      if (!fresh(p.uid)) continue;
      await best(D, p.uid, 'ug_fast', p.done_time, news.get(p.uid));
      await setRecord(W, 'ug_fast', p.done_time, [p.uid], title);
    }
  },
  async oekaki(W) {
    const { D, R, news } = W;
    const room = R.raw;
    const order = parse(room.order_json, []);
    const topics = parse(room.topics_json, []);
    if (!room.round) return;
    R.actives.forEach((p) => { if (W.has(p.uid)) W.played.add(p.uid); });
    const rows = await all(D, 'SELECT round, uid, at, points FROM ok_correct WHERE rid = ? ORDER BY round, at, uid', R.rid);
    const quick = {};
    for (let r = 1; r <= room.round; r++) {
      const hit = rows.filter((x) => x.round === r);
      const drawer = order[r - 1];
      for (let i = 0; i < hit.length; i++) {
        const h = hit[i];
        if (!W.has(h.uid)) continue;
        await bump(D, h.uid, 'ok_hit', 1);
        // かかった秒数 ＝ 1ラウンドの秒数 −（点数 − 順位ボーナス）
        const sec = Math.max(1, room.seconds - (h.points - (RANK_BONUS[i] || 5)));
        if (quick[h.uid] == null || sec < quick[h.uid].sec) quick[h.uid] = { sec, topic: (topics[r - 1] || {}).word || '' };
      }
      const guessers = R.actives.filter((p) => p.uid !== drawer).length;
      if (guessers >= 2 && hit.length >= guessers && W.has(drawer)) await bump(D, drawer, 'ok_all', 1);
    }
    for (const [uid, q] of Object.entries(quick)) await best(D, uid, 'ok_fast', q.sec, news.get(uid));
    const top = Object.entries(quick).sort((a, b) => a[1].sec - b[1].sec)[0];
    if (top) await setRecord(W, 'ok_fast', top[1].sec, [top[0]], '「' + top[1].topic + '」');
  },
  async kotoba(W) {
    const { D, news } = W;
    const hist = parse(W.R.raw.state, {}).hist || [];
    const draw = {};
    const talk = {};
    for (const h of hist) {
      if (W.has(h.explainer)) W.played.add(h.explainer);
      for (const x of h.results || []) { if (W.has(x.uid)) { W.played.add(x.uid); if (x.score > 0) draw[x.uid] = Math.max(draw[x.uid] || 0, x.score); } }
      // 説明の記録は、描く人が2人以上いた回だけ
      if ((h.results || []).length >= 2 && W.has(h.explainer) && h.avg > 0) talk[h.explainer] = Math.max(talk[h.explainer] || 0, h.avg);
    }
    for (const [k, m] of [['kt_draw', draw], ['kt_talk', talk]]) {
      for (const [uid, v] of Object.entries(m)) await best(D, uid, k, v, news.get(uid));
      const top = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
      if (top) await setRecord(W, k, top[1], [top[0]], '');
    }
  },
  async hint(W) {
    const { D, news } = W;
    const hist = parse(W.R.raw.state, {}).hist || [];
    if (!hist.length) return;
    const keep = {};
    const hit = {};
    for (const h of hist) {
      if (W.has(h.guesser)) { W.played.add(h.guesser); if (h.result === 'correct') hit[h.guesser] = (hit[h.guesser] || 0) + 1; }
      for (const c of h.clues || []) if (W.has(c.uid)) { W.played.add(c.uid); if (c.ok) keep[c.uid] = (keep[c.uid] || 0) + 1; }
    }
    for (const [uid, n] of Object.entries(keep)) await bump(D, uid, 'ht_keep', n);
    for (const [uid, n] of Object.entries(hit)) await bump(D, uid, 'ht_hit', n);
    // 正解率は、8問以上やったときだけ
    if (hist.length >= 8) {
      const ok = hist.filter((h) => h.result === 'correct').length;
      const pct = Math.round((ok / hist.length) * 100);
      if (pct > 0) {
        for (const uid of W.played) await best(D, uid, 'ht_team', pct, news.get(uid));
        await setRecord(W, 'ht_team', pct, [...W.played], hist.length + '問中' + ok + '問');
      }
    }
  },
  async relay(W) {
    (await all(W.D, "SELECT uid, data FROM pt_subs WHERE rid = ? AND kind = 'entry'", W.R.rid)).forEach((x) => { if (W.has(x.uid) && !parse(x.data, {}).empty) W.played.add(x.uid); });
  }
};
// ワードウルフ：1ゲーム決着するごとに呼ぶ（部屋を続けて何回も遊ぶため）
export async function wolfGame(D, room, st, players) {
  try {
    await acReady(D);
    const who = players.filter((p) => isPupil(p) && st.order.includes(p.uid));
    const R = { game: 'wolf', nameOf: (uid) => (players.find((p) => p.uid === uid) || {}).name || '' };
    const news = new Map(who.map((p) => [p.uid, []]));
    for (const p of who) {
      const wolf = st.wolves.includes(p.uid);
      if ((st.winner === 'wolf') === wolf) await bump(D, p.uid, wolf ? 'wf_wolf' : 'wf_village', 1);
    }
    await wrapUp(D, room.rid, R, news, new Set(who.map((p) => p.uid)));
  } catch (e) { console.log('finish error wolf', e.message); }
}
async function problemTitle(D, id) {
  const r = await one(D, 'SELECT data FROM ug_problems WHERE id = ?', id).catch(() => null);
  if (r) return '「' + (parse(r.data, {}).title || '') + '」';
  const p = PROBLEMS.find((x) => x.id === id);
  return p ? '「' + p.title + '」' : '';
}

// ---------------------------------------------------------------- 名場面のカード
// 絵は小さく見せるだけなので、点をへらす
function slim(strokes) {
  const out = [];
  let left = 3000;
  for (const s of strokes || []) {
    if (left <= 0) break;
    const p = [];
    s.p.forEach((q, i) => { const l = p[p.length - 1]; if (!l || i === s.p.length - 1 || Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) >= 7) p.push(q); });
    const o = { c: s.c, w: s.w, p: p.slice(0, left) };
    if (s.f) o.f = 1;
    left -= o.p.length;
    out.push(o);
  }
  return out;
}
function strokesOf(ops) {
  let list = [];
  for (const op of ops) {
    if (op.t === 'clear') list = [];
    else if (op.t === 'undo') list = list.filter((s) => s.k !== op.k);
    else if (op.t === 'f') list.push({ k: op.k, c: op.c, w: 1, f: 1, p: [op.p[0]] });
    else if (op.t === 'l') {
      const s = list.find((x) => x.k === op.k && !x.f);
      if (s) s.p.push(...op.p); else list.push({ k: op.k, c: op.c, w: op.w, p: op.p.slice() });
    }
  }
  return list;
}
// 同じ人のカードばかりにならないように、1人1枚ずつ順番にとる
function spread(cands) {
  const by = new Map();
  cands.forEach((c) => { if (!by.has(c.uid)) by.set(c.uid, []); by.get(c.uid).push(c); });
  const out = [];
  for (let i = 0; out.length < MAX_CANDS && [...by.values()].some((l) => l[i]); i++) for (const l of by.values()) if (l[i] && out.length < MAX_CANDS) out.push(l[i]);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.map((c, i) => Object.assign({ id: 'm' + (i + 1) }, c));
}
const CARDS = {
  async umigame(D, R) {
    const rows = await all(D, "SELECT uid, text, answer, important FROM ug_log WHERE rid = ? AND kind = 'q' AND answer <> '答えられません' ORDER BY important DESC, id LIMIT 200", R.rid);
    const seen = new Set();
    const c = [];
    rows.forEach((x) => {
      const key = x.text.replace(/[\s？?。、]/g, '');
      if (seen.has(key) || x.text.length < 4) return;
      seen.add(key);
      c.push({ kind: 'text', uid: x.uid, text: cut(x.text, 80), sub: '答え：' + x.answer + (x.important ? '（重要な質問）' : '') });
    });
    return c;
  },
  async oekaki(D, R) {
    const order = parse(R.raw.order_json, []);
    const topics = parse(R.raw.topics_json, []);
    const c = [];
    for (let r = 1; r <= Math.min(30, R.raw.round || 0); r++) {
      const ops = (await all(D, 'SELECT op FROM ok_ops WHERE rid = ? AND round = ? ORDER BY id LIMIT 3000', R.rid, r)).map((x) => parse(x.op, {}));
      const s = strokesOf(ops);
      if (s.length) c.push({ kind: 'draw', uid: order[r - 1], strokes: slim(s), sub: 'お題：' + ((topics[r - 1] || {}).word || '') });
    }
    return c;
  },
  async kotoba(D, R) {
    const hist = parse(R.raw.state, {}).hist || [];
    const c = [];
    const bestOf = {};
    for (const h of hist) {
      const lines = (await all(D, "SELECT text FROM pt_log WHERE rid = ? AND round = ? AND kind = 'line' ORDER BY id LIMIT 3", R.rid, h.round)).map((x) => x.text);
      if (lines.length) c.push({ kind: 'text', uid: h.explainer, text: cut(lines.join(' ／ '), 110), sub: '説明（みんなの平均' + h.avg + '点）' });
      for (const x of h.results || []) if (x.score > 0 && (!bestOf[x.uid] || bestOf[x.uid].score < x.score)) bestOf[x.uid] = { score: x.score, round: h.round };
    }
    for (const [uid, b] of Object.entries(bestOf)) {
      const r = await one(D, "SELECT data FROM pt_subs WHERE rid = ? AND round = ? AND step = 0 AND uid = ? AND kind = 'draw'", R.rid, b.round, uid);
      const st = r ? parse(r.data, {}).strokes || [] : [];
      if (st.length) c.push({ kind: 'draw', uid, strokes: slim(st), sub: 'にている度 ' + b.score + '点' });
    }
    return c;
  },
  async hint(D, R) {
    const hist = parse(R.raw.state, {}).hist || [];
    const c = [];
    // 正解につながったヒントを先に
    hist.slice().sort((a, b) => (b.result === 'correct') - (a.result === 'correct')).forEach((h) => (h.clues || []).filter((x) => x.ok).forEach((x) => c.push({ kind: 'text', uid: x.uid, text: x.text, sub: '「' + h.word + '」へのヒント' + (h.result === 'correct' ? '（正解！）' : '') })));
    return c;
  },
  async relay(D, R) {
    const c = [];
    (await all(D, "SELECT uid, step, data FROM pt_subs WHERE rid = ? AND kind = 'entry' ORDER BY step", R.rid)).forEach((x) => {
      const d = parse(x.data, {});
      if (d.empty) return;
      if (d.text) c.push({ kind: 'text', uid: x.uid, text: cut(d.text, 60), sub: x.step === 0 ? '最初の文' : '絵を見て書いた文' });
      else if (d.strokes && d.strokes.length) c.push({ kind: 'draw', uid: x.uid, strokes: slim(d.strokes), sub: '文を見て描いた絵' });
    });
    return c;
  },
  // 声で話すゲームなので、「決め手の発言をした人」をえらぶ
  async wolf(D, R) { return R.actives.map((p) => ({ kind: 'person', uid: p.uid, text: p.name, sub: '' })); }
};
export const QUESTION = {
  umigame: '今日の名質問はどれ？', oekaki: '今日の名場面（絵）はどれ？', kotoba: '今日の名場面はどれ？', hint: '今日の名ヒントはどれ？', relay: '今日の名作はどれ？', wolf: '決め手になる発言をしたのはだれ？'
};

export async function getMoment(D, R) {
  let m = await one(D, 'SELECT * FROM ac_moment WHERE rid = ?', R.rid);
  if (!m) {
    const old = Date.now() - KEEP;
    await D.batch(['ac_moment', 'ac_vote', 'ac_news'].map((t) => D.prepare(`DELETE FROM ${t} WHERE at < ?`).bind(old)));
    const cands = spread(await CARDS[R.game](D, R));
    await run(D, 'INSERT OR IGNORE INTO ac_moment (rid, game, at, cands, opened, revealed, award) VALUES (?, ?, ?, ?, 0, 0, NULL)', R.rid, R.game, Date.now(), JSON.stringify(cands));
    m = await one(D, 'SELECT * FROM ac_moment WHERE rid = ?', R.rid);
  }
  m.cands = parse(m.cands, []);
  return m;
}
export async function momentView(D, R, s, b) {
  const m = await getMoment(D, R);
  const votes = await all(D, 'SELECT uid, pick FROM ac_vote WHERE rid = ?', R.rid);
  const isHost = R.hostId === s.id;
  const out = {
    rid: R.rid, question: QUESTION[R.game], opened: !!m.opened, revealed: !!m.revealed, count: m.cands.length, total: R.actives.length,
    voted: votes.length, pick: (votes.find((v) => v.uid === s.id) || {}).pick || null, canVote: !R.watching(s.id) && R.players.some((p) => p.uid === s.id), isHost,
    award: isHost || m.revealed ? m.award || null : null
  };
  // カードの中身は1回だけ送る（絵が入ると大きいので）
  if (!(b && b.have === R.rid)) out.cards = m.cands.map((c) => ({ id: c.id, kind: c.kind, text: c.text, sub: c.sub, strokes: c.strokes, own: c.uid === s.id }));
  if (m.revealed) {
    const n = {};
    votes.forEach((v) => { n[v.pick] = (n[v.pick] || 0) + 1; });
    const max = Math.max(0, ...Object.values(n));
    // 票の数は、えらばれたカードだけ（ほかの子に「0票」と見せない）
    out.result = m.cands.map((c) => { const win = max > 0 && n[c.id] === max; return { id: c.id, name: R.nameOf(c.uid), win, votes: win ? max : null }; });
  }
  return out;
}
export async function castVote(D, R, uid, id) {
  const m = await getMoment(D, R);
  if (m.revealed) return 'もう発表されました';
  const c = m.cands.find((x) => x.id === id);
  if (!c) return 'カードをえらんでね';
  if (c.uid === uid) return '自分のものには投票できません';
  await run(D, 'INSERT OR REPLACE INTO ac_vote (rid, uid, pick, at) VALUES (?, ?, ?, ?)', R.rid, uid, id, Date.now());
  return '';
}
export async function setAward(D, R, id) {
  const m = await getMoment(D, R);
  if (m.revealed) return 'もう発表されました';
  if (id && !m.cands.some((x) => x.id === id)) return 'カードをえらんでね';
  await run(D, 'UPDATE ac_moment SET award = ? WHERE rid = ? AND revealed = 0', id || null, R.rid);
  return '';
}
// 発表：いちばん票が多いもの（同じ票数なら全部）と、先生の賞。えらばれた生徒の記録に残す
export async function reveal(D, R) {
  const m = await getMoment(D, R);
  if (!(await run(D, 'UPDATE ac_moment SET revealed = 1, opened = 1 WHERE rid = ? AND revealed = 0', R.rid))) return;
  const v = await momentView(D, R, { id: '' }, { have: R.rid });
  const won = new Map();
  const add = (uid, k) => { if (!won.has(uid)) won.set(uid, new Set()); won.get(uid).add(k); };
  v.result.filter((x) => x.win).forEach((x) => add(m.cands.find((c) => c.id === x.id).uid, 'moment'));
  const aw = m.cands.find((c) => c.id === m.award);
  if (aw) { add(aw.uid, 'moment'); add(aw.uid, 'award'); }
  for (const [uid, ks] of won) {
    if (!isPupil(R.players.find((p) => p.uid === uid))) continue;
    const list = [];
    for (const k of ks) await bump(D, uid, k, 1);
    await giveTitles(D, uid, R.nameOf(uid), list);
    await addNews(D, R.rid, uid, list);
  }
}
export async function openMoment(D, R) {
  await getMoment(D, R);
  await run(D, 'UPDATE ac_moment SET opened = 1 WHERE rid = ?', R.rid);
}
