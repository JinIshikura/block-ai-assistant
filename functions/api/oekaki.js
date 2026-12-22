// おえかきあてっこ（POST /api/oekaki に { action, ... } を送る）
//  - 使えるのは、教室のIDでログインしている人だけ。部屋は日本語のあいことばで入る
//  - 先生が部屋をつくってスタート → 生徒が順番に1人ずつ描く（先生は見守り）
//  - お題はスタートのときにAIがまとめて作る（作れないときは予備のお題）。お題は描く人と先生にだけ見える
//  - 描いた線は少しずつサーバーに送り、ほかの人は1秒ごとに新しい線だけ受けとる
//  - 当てた人は早いほど高得点。描いた人は、当ててもらえた人数ぶん得点
//  - ラウンドの切りかえ（時間切れ・全員正解・答え発表のあと）は、だれかが読みこんだときにサーバーが進める
//  - 保存先は D1（バインド名 MON。表 ok_* は自動で作る）
import { getSession } from '../../lib/auth.js';
import { normWord, validWord } from './umigame.js';
import { FALLBACK_TOPICS } from '../../lib/oekaki-topics.js';
import { titlesOf } from '../../lib/records.js';
import { finishRow } from '../../lib/afterplay.js';
import { guestTable, newInvite, cleanName, newGuest, getGuest } from '../../lib/guest.js';

const MODEL = 'claude-sonnet-5-5';
const FALLBACK_MODEL = 'claude-haiku-5-5';
const ROOM_TTL = 6 * 60 * 60 * 1000;
const KEEP = 2 * 24 * 60 * 60 * 1000;
const READY = 3000;
const REVEAL = 6000;
const SECONDS = 90;
const DRAWER_POINTS = 30;
const MAX_GUESS = 30;

function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
const fail = (message, status) => json({ ok: false, error: message }, status || 400);
function newRid() { const a = new Uint8Array(8); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------------------------------------------------------------- 答え合わせ
export function ans(s) {
  return normWord(s).toLowerCase().replace(/[!-/:-@[-`{-~、。！？・「」『』…〜～♪☆★]/g, '');
}
function lev(a, b) {
  a = [...a]; b = [...b];
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function check(topic, guess) {
  const g = ans(guess);
  if (!g) return 'wrong';
  const ts = [topic.reading, topic.word, ...(topic.aliases || [])].map(ans).filter(Boolean);
  if (ts.some((t) => g === t || (t.length >= 2 && g.includes(t)))) return 'correct';
  if (ts.some((t) => ([...t].length >= 3 && lev(g, t) <= 1) || ([...g].length >= 2 && t.startsWith(g) && [...t].length - [...g].length <= 1))) return 'close';
  return 'wrong';
}
// 当てる人に見せるヒント：文字数は見せない。時間の半分をすぎたら、最初の1文字だけ教える
export function firstHint(reading, ratio) {
  return ratio >= 0.5 ? [...reading][0] : null;
}
// 描く順番：1人が laps 回ずつ描く。周ごとに順番をまぜ、同じ人が2回続かないようにする
export function makeOrder(uids, laps) {
  const order = [];
  for (let l = 0; l < laps; l++) {
    const lap = shuffle(uids.slice());
    if (order.length && lap.length > 1 && lap[0] === order[order.length - 1]) [lap[0], lap[1]] = [lap[1], lap[0]];
    order.push(...lap);
  }
  return order;
}
// 正解の点数（1点単位）＝ 順位ボーナス ＋ 残り時間1秒ごとに1点
//  順位ボーナス：1位30・2位20・3位15・4位10・5位から5（経過1秒ごとに1点ずつ減る）
export const RANK_BONUS = [30, 20, 15, 10];
export function points(remainMs, totalMs, rank) {
  const bonus = RANK_BONUS[(rank || 1) - 1] || 5;
  const left = Math.floor(Math.max(0, Math.min(remainMs, totalMs)) / 1000);
  return bonus + left;
}

// ---------------------------------------------------------------- データベース
let ready = null;
function db(env) {
  if (!env.MON) return null;
  if (!ready) {
    const D = env.MON;
    ready = D.batch([
      D.prepare('CREATE TABLE IF NOT EXISTS ok_rooms (key TEXT PRIMARY KEY, rid TEXT, word TEXT, host_id TEXT, host_name TEXT, phase TEXT, seconds INTEGER, round INTEGER, order_json TEXT, topics_json TEXT, drawer_id TEXT, topic_json TEXT, state TEXT, round_start INTEGER, round_end INTEGER, reveal_until INTEGER, created INTEGER)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ok_players (rid TEXT, uid TEXT, name TEXT, role TEXT, joined INTEGER, score INTEGER, PRIMARY KEY (rid, uid))'),
      D.prepare('CREATE TABLE IF NOT EXISTS ok_ops (id INTEGER PRIMARY KEY AUTOINCREMENT, rid TEXT, round INTEGER, at INTEGER, op TEXT)'),
      D.prepare('CREATE INDEX IF NOT EXISTS ok_ops_i ON ok_ops (rid, round, id)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ok_chat (id INTEGER PRIMARY KEY AUTOINCREMENT, rid TEXT, round INTEGER, at INTEGER, uid TEXT, name TEXT, kind TEXT, text TEXT, points INTEGER)'),
      D.prepare('CREATE INDEX IF NOT EXISTS ok_chat_i ON ok_chat (rid, id)'),
      D.prepare('CREATE TABLE IF NOT EXISTS ok_correct (rid TEXT, round INTEGER, uid TEXT, at INTEGER, points INTEGER, PRIMARY KEY (rid, round, uid))')
    ]).then(async () => {
      // あとから足した列（招待キー・先生も参加）。すでにあるときのエラーは気にしない
      await D.prepare('ALTER TABLE ok_rooms ADD COLUMN invite TEXT').run().catch(() => {});
      await D.prepare('ALTER TABLE ok_rooms ADD COLUMN host_plays INTEGER').run().catch(() => {});
      await D.prepare('ALTER TABLE ok_rooms ADD COLUMN laps INTEGER').run().catch(() => {});
      await D.prepare('ALTER TABLE ok_rooms ADD COLUMN used_json TEXT').run().catch(() => {});
      await guestTable(D);
    }).catch((e) => { ready = null; throw e; });
  }
  return ready.then(() => env.MON);
}
const all = async (D, sql, ...a) => (await D.prepare(sql).bind(...a).all()).results || [];
const one = (D, sql, ...a) => D.prepare(sql).bind(...a).first();
const run = async (D, sql, ...a) => { const r = await D.prepare(sql).bind(...a).run(); return (r && r.meta && r.meta.changes) || 0; };
const sys = (D, room, text) => run(D, "INSERT INTO ok_chat (rid, round, at, uid, name, kind, text, points) VALUES (?, ?, ?, '', '', 'sys', ?, 0)", room.rid, room.round || 0, Date.now(), text);

async function getRoom(D, n) {
  const r = await one(D, 'SELECT * FROM ok_rooms WHERE key = ?', n);
  if (!r || Date.now() - r.created > ROOM_TTL) return null;
  r.order = JSON.parse(r.order_json || '[]');
  r.topics = JSON.parse(r.topics_json || '[]');
  r.used = JSON.parse(r.used_json || '[]');
  r.topic = r.topic_json ? JSON.parse(r.topic_json) : null;
  return r;
}
async function cleanup(D) {
  const old = Date.now() - KEEP;
  await D.batch([
    D.prepare('DELETE FROM ok_rooms WHERE created < ?').bind(old),
    D.prepare('DELETE FROM ok_players WHERE joined < ?').bind(old),
    D.prepare('DELETE FROM ok_ops WHERE at < ?').bind(old),
    D.prepare('DELETE FROM ok_chat WHERE at < ?').bind(old),
    D.prepare('DELETE FROM ok_correct WHERE at < ?').bind(old)
  ]);
}
// 先生が見守り（参加しない）かどうか
const watching = (room, uid) => room.host_id === uid && !room.host_plays;
async function ensurePlayer(D, room, s) {
  const has = await one(D, 'SELECT uid FROM ok_players WHERE rid = ? AND uid = ?', room.rid, s.id);
  if (has) return;
  await run(D, 'INSERT OR IGNORE INTO ok_players (rid, uid, name, role, joined, score) VALUES (?, ?, ?, ?, ?, 0)', room.rid, s.id, String(s.name || s.id).slice(0, 30), s.role, Date.now());
  // とちゅうから入った人も、順番の最後に入れる（先生は描かない）
  if (room.phase === 'playing' && !watching(room, s.id) && !room.order.includes(s.id)) {
    room.order.push(s.id);
    await run(D, 'UPDATE ok_rooms SET order_json = ? WHERE key = ?', JSON.stringify(room.order), room.key);
  }
}

// ---------------------------------------------------------------- お題（AI）
// お題を作る：AIのお題と予備のお題をまぜて、ばらばらに並べる。この部屋で一度出たお題（avoid）は使わない
//  （AIは毎回にた並びのお題を作りがちなので、AIだけにたよると、同じお題がくり返し出てしまう）
async function genTopics(env, count, avoid) {
  avoid = new Set((avoid || []).map((x) => normWord(x)));
  const tool = {
    name: 'topics', description: 'お絵かきのお題',
    input_schema: { type: 'object', properties: { topics: { type: 'array', items: { type: 'object', properties: { word: { type: 'string' }, reading: { type: 'string' }, aliases: { type: 'array', items: { type: 'string' } } }, required: ['word', 'reading', 'aliases'] } } }, required: ['topics'] }
  };
  const system = `あなたは小学生向けのお絵かき当てゲームのお題係です。
- 小学生（低学年〜高学年）が90秒で絵に描けて、ほかの子が絵を見て当てられるものにする
- ジャンル（動物・食べ物・乗り物・身のまわりの物・自然・スポーツ・行事・仕事など）をばらばらにする
- 固有名詞・キャラクター・商品名・こわいもの・人をからかうものは入れない
- word：子どもが読める表記（ひらがな・カタカナ中心。むずかしい漢字は使わない）
- reading：ひらがなの読み（カタカナ語も ひらがな にする。のばす音は「ー」）
- aliases：同じものを指す別の言い方（漢字の書き方・別名）。なければ []
答えは topics の道具（tool）で返す。`;
  const ask = Math.min(40, Math.max(20, count * 2));
  const avoidText = avoid.size ? `\n次のお題はもう出たので、使わないでください：${[...avoid].slice(-80).join('、')}` : '';
  const genres = shuffle(['動物', '海の生き物', '虫', '果物', '野菜', '料理', 'おかし', '乗り物', '家の中の物', '文房具', '服', '天気', '自然', '植物', 'スポーツ', '遊び', '楽器', '仕事', '行事', '建物', 'おとぎ話']).slice(0, 6).join('・');
  const user = `お題を${ask}個作ってください。今回は特に「${genres}」から多めに。定番だけでなく、少し意外なものもまぜてください。${avoidText}（乱数：${Math.random().toString(36).slice(2, 8)}）`;
  let list = [];
  // 1回目：道具つき（おまかせ）→ 2回目：文章のJSON → 3回目：軽いモデル
  for (const [model, useTool] of [[MODEL, true], [MODEL, false], [FALLBACK_MODEL, false]]) {
    try {
      const body = { model, max_tokens: 4000, system, messages: [{ role: 'user', content: user }] };
      if (useTool) { body.tools = [tool]; body.tool_choice = { type: 'auto' }; }
      else body.system = system + '\n\n道具は使えません。次の形のJSONだけを書いてください（ほかの文字は書かない）：\n{"topics":[{"word":"きりん","reading":"きりん","aliases":["麒麟"]}]}';
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify(body)
      });
      if (!res.ok) throw new Error('http ' + res.status);
      const d = await res.json();
      const use = (d.content || []).find((c) => c.type === 'tool_use' && c.input);
      let input = use ? use.input : null;
      if (!input) {
        const text = (d.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
        const i = text.indexOf('{');
        const j = text.lastIndexOf('}');
        if (i >= 0 && j > i) { try { input = JSON.parse(text.slice(i, j + 1)); } catch (e) { input = null; } }
      }
      list = input && Array.isArray(input.topics) ? input.topics : [];
      if (list.length) break;
    } catch (e) { console.log('oekaki topics error', model, useTool ? 'tool' : 'text', e.message); }
  }
  const seen = new Set();
  const good = [];
  for (const t of list) {
    const reading = normWord(t && t.reading);
    const word = String((t && t.word) || '').trim().slice(0, 20);
    if (!word || !/^[ぁ-ゖー]{2,10}$/.test(reading) || seen.has(reading) || avoid.has(reading)) continue;
    seen.add(reading);
    good.push({ word, reading, aliases: (Array.isArray(t.aliases) ? t.aliases : []).map((x) => String(x).slice(0, 20)).slice(0, 6) });
  }
  const extra = shuffle(FALLBACK_TOPICS.filter((t) => !seen.has(t.reading) && !avoid.has(t.reading)));
  // AIのお題を6割くらい、予備のお題を4割くらいまぜる（AIが少ないときは予備でうめる）
  const fromAi = shuffle(good).slice(0, Math.ceil(count * 0.6));
  let pool = fromAi.concat(extra.slice(0, count - fromAi.length));
  if (pool.length < count) {
    // それでも足りない（ほとんど出つくした）ときは、出たお題も使う
    const used = new Set(pool.map((t) => t.reading));
    pool = pool.concat(shuffle(FALLBACK_TOPICS.filter((t) => !used.has(t.reading))).slice(0, count - pool.length));
  }
  return shuffle(pool).slice(0, count);
}

// ---------------------------------------------------------------- ラウンドを進める
async function beginRound(D, room, idx, fromRound, fromState) {
  if (idx >= room.order.length) {
    const ch = await run(D, "UPDATE ok_rooms SET phase = 'ended', state = 'done' WHERE key = ? AND round = ? AND state = ?", room.key, fromRound, fromState);
    if (ch) { room.phase = 'ended'; room.state = 'done'; await sys(D, room, 'ゲーム終了！ 結果発表'); }
    return ch;
  }
  const players = new Map((await all(D, 'SELECT uid, name FROM ok_players WHERE rid = ?', room.rid)).map((x) => [x.uid, x.name]));
  const topic = room.topics[idx] || shuffle(FALLBACK_TOPICS.slice())[0];
  const start = Date.now() + READY;
  const ch = await run(D, "UPDATE ok_rooms SET round = ?, drawer_id = ?, topic_json = ?, state = 'drawing', round_start = ?, round_end = ?, reveal_until = 0 WHERE key = ? AND round = ? AND state = ?",
    idx + 1, room.order[idx], JSON.stringify(topic), start, start + room.seconds * 1000, room.key, fromRound, fromState);
  if (ch) {
    Object.assign(room, { round: idx + 1, drawer_id: room.order[idx], topic, state: 'drawing', round_start: start, round_end: start + room.seconds * 1000, reveal_until: 0 });
    await sys(D, room, `第${idx + 1}ラウンド：${players.get(room.order[idx]) || '？'}さんが描く番です`);
  }
  return ch;
}
async function guessers(D, room) {
  return (await all(D, 'SELECT uid FROM ok_players WHERE rid = ?', room.rid)).filter((x) => x.uid !== room.drawer_id && !watching(room, x.uid)).length;
}
async function advance(D, room) {
  for (let i = 0; i < 4 && room.phase === 'playing'; i++) {
    const now = Date.now();
    if (room.state === 'drawing') {
      const c = (await one(D, 'SELECT COUNT(*) AS c FROM ok_correct WHERE rid = ? AND round = ?', room.rid, room.round)).c;
      const g = await guessers(D, room);
      if (now < room.round_end && !(g > 0 && c >= g)) break;
      const ch = await run(D, "UPDATE ok_rooms SET state = 'reveal', reveal_until = ? WHERE key = ? AND round = ? AND state = 'drawing'", now + REVEAL, room.key, room.round);
      if (ch) await sys(D, room, `答えは「${room.topic.word}」でした` + (g > 0 && c >= g ? '（全員正解！）' : ''));
      Object.assign(room, await getRoom(D, room.key));
    } else if (room.state === 'reveal') {
      if (now < room.reveal_until) break;
      await beginRound(D, room, room.round, room.round, 'reveal');
      Object.assign(room, await getRoom(D, room.key));
    } else break;
  }
}

// ---------------------------------------------------------------- みんなの回答
//  ラウンドの答え発表のあと（または終わったあと）だけ、正解・おしいの答えの中身もふくめて見せる
async function roundAnswers(D, room, round, drawerId) {
  const rows = await all(D, "SELECT uid, name, kind, text, points FROM ok_chat WHERE rid = ? AND round = ? AND kind IN ('guess', 'close', 'correct') ORDER BY id", room.rid, round);
  const players = await all(D, 'SELECT uid, name FROM ok_players WHERE rid = ? ORDER BY joined', room.rid);
  return players.filter((p) => p.uid !== drawerId && !watching(room, p.uid)).map((p) => {
    const mine = rows.filter((r) => r.uid === p.uid);
    const ok = mine.find((r) => r.kind === 'correct');
    return { name: p.name, points: ok ? ok.points : 0, guesses: mine.map((r) => ({ kind: r.kind, text: r.text })) };
  }).sort((a, b) => b.points - a.points);
}
const roundOpen = (room, round) => room.phase === 'ended' || round < room.round || (round === room.round && room.state === 'reveal');

// ---------------------------------------------------------------- 画面に渡す形
async function view(D, room, s, b) {
  const players = await all(D, 'SELECT * FROM ok_players WHERE rid = ? ORDER BY joined', room.rid);
  // 終わったら、自己ベスト・クラスの記録・称号をつける（1回のゲームにつき1度だけ）
  if (room.phase === 'ended') await finishRow(D, 'oekaki', room.key, room.rid);
  const titles = await titlesOf(D, players.map((x) => x.uid));
  const correct = new Map((await all(D, 'SELECT uid, points FROM ok_correct WHERE rid = ? AND round = ?', room.rid, room.round || 0)).map((x) => [x.uid, x.points]));
  const isHost = room.host_id === s.id;
  const observer = watching(room, s.id);
  const isDrawer = room.phase === 'playing' && room.drawer_id === s.id;
  const name = (uid) => (players.find((x) => x.uid === uid) || {}).name || '';
  const now = Date.now();
  const total = room.seconds * 1000;
  const ratio = room.state === 'drawing' ? Math.min(1, Math.max(0, (now - room.round_start) / total)) : 1;
  const t = room.topic;
  const showTopic = !!t && (isDrawer || observer || room.state === 'reveal' || room.phase === 'ended' || correct.has(s.id));
  const ranking = players.filter((x) => !watching(room, x.uid)).map((x) => ({
    name: x.name, title: titles[x.uid] || '', score: x.score, me: x.uid === s.id, drawer: room.phase === 'playing' && x.uid === room.drawer_id,
    correct: correct.has(x.uid), gained: correct.get(x.uid) || 0,
    drawn: room.order.indexOf(x.uid) >= 0 && room.order.indexOf(x.uid) < (room.round || 0) - (room.phase === 'ended' ? 0 : 1)
  }));
  ranking.sort((a, c) => c.score - a.score);
  let rank = 0;
  let last = null;
  ranking.forEach((x, i) => { if (x.score !== last) { rank = i + 1; last = x.score; } x.rank = rank; });
  const opsSince = Number(b && b.opsRound) === room.round ? Math.max(0, Number(b.opsSince) || 0) : 0;
  const ops = room.round && !(b && b.noOps && isDrawer) ? await all(D, 'SELECT id, op FROM ok_ops WHERE rid = ? AND round = ? AND id > ? ORDER BY id LIMIT 2000', room.rid, room.round, opsSince) : [];
  const chatSince = Number(b && b.chatSince);
  const chat = Number.isFinite(chatSince) && chatSince >= 0
    ? await all(D, 'SELECT * FROM ok_chat WHERE rid = ? AND id > ? ORDER BY id LIMIT 200', room.rid, chatSince)
    : (await all(D, 'SELECT * FROM ok_chat WHERE rid = ? ORDER BY id DESC LIMIT 30', room.rid)).reverse();
  const next = room.phase === 'playing' ? room.order[room.round] : null;
  return {
    ok: true, now,
    room: {
      word: room.word, rid: room.rid, phase: room.phase, seconds: room.seconds, laps: room.laps || 1, round: room.round || 0, rounds: room.order.length,
      state: room.state, roundStart: room.round_start || 0, roundEnd: room.round_end || 0, revealUntil: room.reveal_until || 0,
      host: room.host_name, isHost, observer, hostPlays: !!room.host_plays, isDrawer, invite: isHost ? room.invite || null : null, drawer: room.phase === 'playing' ? name(room.drawer_id) : '', nextDrawer: next ? name(next) : '',
      topic: showTopic ? t.word : null, reading: showTopic ? t.reading : null,
      hidden: !!t && !showTopic, first: t && !showTopic ? firstHint(t.reading, ratio) : null,
      myCorrect: correct.has(s.id) ? correct.get(s.id) : null,
      correctCount: correct.size, players: players.map((x) => ({ name: x.name, title: titles[x.uid] || '', role: x.role, me: x.uid === s.id }))
    },
    ranking,
    answers: room.round && room.state === 'reveal' ? await roundAnswers(D, room, room.round, room.drawer_id) : null,
    ops: ops.map((x) => ({ id: x.id, op: JSON.parse(x.op) })),
    chat: chat.map((x) => ({ id: x.id, name: x.name, kind: x.kind, text: x.kind === 'guess' || x.kind === 'sys' ? x.text : '', points: x.points, mine: x.uid === s.id }))
  };
}

// 描いた線のチェック：{t:'l', k:線の番号, c:色, w:太さ, p:[[x,y],...]}・{t:'f'（塗りつぶし）, k, c, p:[[x,y]]}・{t:'clear'}・{t:'undo', k}
function cleanOp(o) {
  if (!o || typeof o !== 'object') return null;
  if (o.t === 'clear') return { t: 'clear' };
  if (o.t === 'undo' && Number.isInteger(o.k)) return { t: 'undo', k: o.k };
  // 塗りつぶし：{t:'f', k, c, p:[[x,y]]}
  if (o.t === 'f' && Number.isInteger(o.k) && Array.isArray(o.p) && Array.isArray(o.p[0])) {
    const c = /^#[0-9a-fA-F]{6}$/.test(o.c) ? o.c : '#0d1b2a';
    return { t: 'f', k: o.k, c, p: [[Math.max(0, Math.min(1000, Math.round(Number(o.p[0][0]) || 0))), Math.max(0, Math.min(700, Math.round(Number(o.p[0][1]) || 0)))]] };
  }
  if (o.t === 'l' && Number.isInteger(o.k) && Array.isArray(o.p) && o.p.length && o.p.length <= 300) {
    const c = /^#[0-9a-fA-F]{6}$/.test(o.c) ? o.c : '#0d1b2a';
    const w = Math.max(1, Math.min(60, Math.round(Number(o.w) || 6)));
    const p = o.p.map((q) => [Math.max(0, Math.min(1000, Math.round(Number(q[0]) || 0))), Math.max(0, Math.min(700, Math.round(Number(q[1]) || 0)))]);
    return { t: 'l', k: o.k, c, w, p };
  }
  return null;
}

// ---------------------------------------------------------------- main
export async function onRequestPost({ request, env }) {
  const self = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
  const D = await (db(env) || Promise.resolve(null)).catch(() => null);
  if (!D) return fail('サーバーの準備ができていません（先生に連絡してね）', 503);
  let b;
  try { b = await request.json(); } catch (e) { return fail('データの形がおかしいです'); }
  const action = b && b.action;
  // 招待リンクからの参加（ログインなし）
  if (action === 'guestJoin') {
    const gr = await getRoom(D, normWord(b.word));
    if (!gr || !gr.invite || b.key !== gr.invite) return fail('招待リンクが正しくないか、部屋の時間が切れています', 404);
    const name = cleanName(b.name);
    if (!name) return fail('ニックネームを入れてね');
    const g = await newGuest(D, 'oekaki', gr.key, name);
    const gs = { id: g.uid, name, role: 'guest' };
    await ensurePlayer(D, gr, gs);
    await advance(D, gr);
    return json(Object.assign(await view(D, gr, gs, b), { guest: g.token }));
  }
  const s = (await getSession(env, request)) || (await getGuest(D, request, 'oekaki'));
  if (!s) return fail('ログインしてね', 401);
  const n = normWord(b.word);
  if (!validWord(n)) return fail('あいことばは、ひらがな・カタカナ・漢字で2〜12文字にしてね');
  if (s.role === 'guest' && s.guestRoom !== n) return fail('招待された部屋にだけ入れます', 403);

  if (action === 'create') {
    if (s.role !== 'teacher') return fail('部屋をつくれるのは先生だけです', 403);
    const old = await getRoom(D, n);
    if (old && old.phase !== 'ended' && old.host_id !== s.id) return fail('そのあいことばは、いま使われています。別のあいことばにしてね', 409);
    await cleanup(D).catch(() => {});
    const room = { key: n, rid: newRid(), word: String(b.word).normalize('NFKC').replace(/\s+/g, '').slice(0, 12), host_id: s.id, host_name: String(s.name || '先生'), phase: 'waiting', seconds: [60, 90, 120].includes(Number(b.seconds)) ? Number(b.seconds) : SECONDS, round: 0, order: [], topics: [], topic: null, state: 'waiting', created: Date.now(), invite: newInvite(), host_plays: b.hostPlays ? 1 : 0, laps: Math.max(1, Math.min(3, Number(b.laps) || 2)) };
    await run(D, "INSERT OR REPLACE INTO ok_rooms (key, rid, word, host_id, host_name, phase, seconds, round, order_json, topics_json, drawer_id, topic_json, state, round_start, round_end, reveal_until, created, invite, host_plays, laps) VALUES (?, ?, ?, ?, ?, 'waiting', ?, 0, '[]', '[]', '', NULL, 'waiting', 0, 0, 0, ?, ?, ?, ?)",
      room.key, room.rid, room.word, room.host_id, room.host_name, room.seconds, room.created, room.invite, room.host_plays, room.laps);
    await ensurePlayer(D, room, s);
    return json(await view(D, room, s, b));
  }

  const room = await getRoom(D, n);
  if (!room) return fail('そのあいことばの部屋は見つかりません。あいことばを確かめてね', 404);
  const host = room.host_id === s.id;

  if (action === 'join') { await ensurePlayer(D, room, s); await advance(D, room); return json(await view(D, room, s, b)); }
  if (action === 'state') { await advance(D, room); return json(await view(D, room, s, b)); }

  // 終わったあとに、全ラウンドの絵とみんなの回答を見る
  if (action === 'gallery') {
    if (room.phase !== 'ended') return fail('ゲームが終わったあとに見られます', 403);
    const names = new Map((await all(D, 'SELECT uid, name FROM ok_players WHERE rid = ?', room.rid)).map((x) => [x.uid, x.name]));
    const rounds = [];
    for (let r = 1; r <= (room.round || 0); r++) {
      if (!roundOpen(room, r)) continue;
      const drawerId = room.order[r - 1];
      const topic = r === room.round && room.topic ? room.topic : room.topics[r - 1];
      const ops = await all(D, 'SELECT op FROM ok_ops WHERE rid = ? AND round = ? ORDER BY id LIMIT 3000', room.rid, r);
      rounds.push({ round: r, drawer: names.get(drawerId) || '', topic: topic ? topic.word : '', ops: ops.map((x) => JSON.parse(x.op)), answers: await roundAnswers(D, room, r, drawerId) });
    }
    return json({ ok: true, rounds });
  }

  if (action === 'start') {
    if (!host) return fail('スタートできるのは、部屋をつくった先生だけです', 403);
    if (room.phase !== 'waiting') return fail('もう始まっています');
    const uids = (await all(D, 'SELECT uid FROM ok_players WHERE rid = ? ORDER BY joined', room.rid)).map((x) => x.uid).filter((u) => !watching(room, u));
    if (uids.length < 2) return fail('2人以上そろってからスタートしてね');
    const order = makeOrder(uids, room.laps || 1);
    if (!env.ANTHROPIC_API_KEY) return fail('AIの準備ができていません', 503);
    const topics = await genTopics(env, Math.min(60, order.length + 6), room.used);
    // 出たお題をおぼえておく（「もう一度」でも同じお題が出ないように。新しい順に200こまで）
    const used = room.used.concat(topics.slice(0, order.length).map((t) => t.reading)).slice(-200);
    const ch = await run(D, "UPDATE ok_rooms SET phase = 'playing', order_json = ?, topics_json = ?, used_json = ?, state = 'start' WHERE key = ? AND phase = 'waiting'", JSON.stringify(order), JSON.stringify(topics), JSON.stringify(used), n);
    if (!ch) return fail('もう始まっています');
    Object.assign(room, { phase: 'playing', order, topics, state: 'start', round: 0 });
    await sys(D, room, `ゲームスタート！ 全員が${room.laps || 1}回ずつ、順番に描きます`);
    await beginRound(D, room, 0, 0, 'start');
    return json(await view(D, room, s, b));
  }
  if (action === 'skip') {
    if (!host) return fail('先生だけが使えます', 403);
    if (room.phase === 'playing' && room.state === 'drawing') {
      await run(D, "UPDATE ok_rooms SET round_end = ? WHERE key = ? AND round = ? AND state = 'drawing'", Date.now() - 1, n, room.round);
      room.round_end = Date.now() - 1;
      await advance(D, room);
    }
    return json(await view(D, room, s, b));
  }
  if (action === 'end') {
    if (!host) return fail('先生だけが使えます', 403);
    await run(D, "UPDATE ok_rooms SET phase = 'ended', state = 'done' WHERE key = ?", n);
    if (room.phase !== 'ended') { room.phase = 'ended'; room.state = 'done'; await sys(D, room, 'ゲーム終了！ 結果発表'); }
    return json(await view(D, room, s, b));
  }
  if (action === 'again') {
    if (!host) return fail('先生だけが使えます', 403);
    if (room.phase !== 'waiting') await finishRow(D, 'oekaki', room.key, room.rid);
    const rid = newRid();
    await run(D, 'INSERT OR IGNORE INTO ok_players (rid, uid, name, role, joined, score) SELECT ?, uid, name, role, ?, 0 FROM ok_players WHERE rid = ?', rid, Date.now(), room.rid);
    await run(D, "UPDATE ok_rooms SET rid = ?, phase = 'waiting', round = 0, order_json = '[]', topics_json = '[]', drawer_id = '', topic_json = NULL, state = 'waiting', round_start = 0, round_end = 0, reveal_until = 0 WHERE key = ?", rid, n);
    return json(await view(D, await getRoom(D, n), s, b));
  }

  if (action === 'draw') {
    if (room.phase !== 'playing' || room.state !== 'drawing' || room.drawer_id !== s.id) return fail('いまはあなたの描く番ではありません');
    if (Date.now() < room.round_start - 500 || Date.now() > room.round_end + 2000) return fail('いまは描けません');
    const ops = (Array.isArray(b.ops) ? b.ops : []).slice(0, 60).map(cleanOp).filter(Boolean);
    if (ops.length) {
      const at = Date.now();
      await D.batch(ops.map((o) => D.prepare('INSERT INTO ok_ops (rid, round, at, op) VALUES (?, ?, ?, ?)').bind(room.rid, room.round, at, JSON.stringify(o))));
    }
    return json({ ok: true, now: Date.now() });
  }

  if (action === 'guess') {
    await advance(D, room);
    if (room.phase !== 'playing' || room.state !== 'drawing' || Date.now() < room.round_start) return fail('いまは答えられません');
    if (watching(room, s.id)) return fail('先生は見守り中です');
    if (room.drawer_id === s.id) return fail('描く人は答えられません');
    await ensurePlayer(D, room, s);
    const text = String(b.text || '').trim().slice(0, MAX_GUESS);
    if (!text) return fail('答えを書いてね');
    if (await one(D, 'SELECT uid FROM ok_correct WHERE rid = ? AND round = ? AND uid = ?', room.rid, room.round, s.id)) return fail('もう正解しています');
    const me = await one(D, 'SELECT name FROM ok_players WHERE rid = ? AND uid = ?', room.rid, s.id);
    const result = check(room.topic, text);
    const now = Date.now();
    if (result === 'correct') {
      if (await run(D, 'INSERT OR IGNORE INTO ok_correct (rid, round, uid, at, points) VALUES (?, ?, ?, ?, 0)', room.rid, room.round, s.id, now)) {
        // 順位：自分より前に正解した人の数＋1（同じ時刻ならログイン順で決める）
        const ahead = await one(D, 'SELECT COUNT(*) AS c FROM ok_correct WHERE rid = ? AND round = ? AND uid <> ? AND (at < ? OR (at = ? AND uid < ?))', room.rid, room.round, s.id, now, now, s.id);
        const pt = points(room.round_end - now, room.seconds * 1000, (ahead ? ahead.c : 0) + 1);
        await D.batch([
          D.prepare('UPDATE ok_correct SET points = ? WHERE rid = ? AND round = ? AND uid = ?').bind(pt, room.rid, room.round, s.id),
          D.prepare('UPDATE ok_players SET score = score + ? WHERE rid = ? AND uid = ?').bind(pt, room.rid, s.id),
          D.prepare('UPDATE ok_players SET score = score + ? WHERE rid = ? AND uid = ?').bind(DRAWER_POINTS, room.rid, room.drawer_id),
          D.prepare("INSERT INTO ok_chat (rid, round, at, uid, name, kind, text, points) VALUES (?, ?, ?, ?, ?, 'correct', ?, ?)").bind(room.rid, room.round, now, s.id, me.name, text, pt)
        ]);
      }
      await advance(D, room);
    } else {
      await run(D, 'INSERT INTO ok_chat (rid, round, at, uid, name, kind, text, points) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', room.rid, room.round, now, s.id, me.name, result === 'close' ? 'close' : 'guess', text);
    }
    const v = await view(D, room, s, b);
    v.result = result;
    return json(v);
  }

  return fail('知らない操作です');
}

export async function onRequest() {
  return fail('POSTで送ってください', 405);
}
