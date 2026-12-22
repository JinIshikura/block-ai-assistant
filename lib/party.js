// アクティビティ共通の部屋のしくみ（サーバー）
//  - ログイン（教室のID）か、招待リンクのゲストだけが使える。部屋は日本語のあいことばで入る
//  - 部屋をつくる・スタート・終わり・もう一度 は先生だけ。「自分も参加する」で先生も遊べる
//  - 部屋の進み具合（state）は JSON で1つの行に入れ、版の番号（ver）で書きこみの重なりを防ぐ
//  - みんなの提出物（ヒント・絵・投票など）は pt_subs に、人ごとに1行ずつ入れる（重ならない）
//  - 時間切れなどの切りかえは、だれかが読みこんだときに進める（advance）
//  - 保存先は D1（バインド名 MON。表 pt_* は自動で作る）
//
// 使い方：export const onRequestPost = party({ game, minPlayers, settings(b), start(ctx), advance(ctx), view(ctx), actions: { 名前: (ctx) => ... } })
import { getSession } from './auth.js';
import { normWord, validWord } from '../functions/api/umigame.js';
import { guestTable, newInvite, cleanName, newGuest, getGuest } from './guest.js';
import { titlesOf } from './records.js';
import { finishRow } from './afterplay.js';

const ROOM_TTL = 6 * 60 * 60 * 1000;
const KEEP = 2 * 24 * 60 * 60 * 1000;

export function json(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
export const fail = (message, status) => json({ ok: false, error: message }, status || 400);
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function hex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); }

// ---------------------------------------------------------------- データベース
let ready = null;
function db(env) {
  if (!env.MON) return null;
  if (!ready) {
    const D = env.MON;
    ready = D.batch([
      D.prepare('CREATE TABLE IF NOT EXISTS pt_rooms (game TEXT, key TEXT, rid TEXT, word TEXT, host_id TEXT, host_name TEXT, phase TEXT, settings TEXT, state TEXT, ver INTEGER, invite TEXT, host_plays INTEGER, created INTEGER, PRIMARY KEY (game, key))'),
      D.prepare('CREATE TABLE IF NOT EXISTS pt_players (rid TEXT, uid TEXT, pid TEXT, name TEXT, role TEXT, joined INTEGER, score INTEGER, PRIMARY KEY (rid, uid))'),
      D.prepare('CREATE TABLE IF NOT EXISTS pt_subs (rid TEXT, round INTEGER, step INTEGER, uid TEXT, kind TEXT, data TEXT, at INTEGER, PRIMARY KEY (rid, round, step, uid, kind))'),
      D.prepare('CREATE TABLE IF NOT EXISTS pt_log (id INTEGER PRIMARY KEY AUTOINCREMENT, rid TEXT, round INTEGER, at INTEGER, uid TEXT, name TEXT, kind TEXT, text TEXT)'),
      D.prepare('CREATE INDEX IF NOT EXISTS pt_log_i ON pt_log (rid, id)')
    ]).then(() => guestTable(D)).catch((e) => { ready = null; throw e; });
  }
  return ready.then(() => env.MON);
}
export const all = async (D, sql, ...a) => (await D.prepare(sql).bind(...a).all()).results || [];
export const one = (D, sql, ...a) => D.prepare(sql).bind(...a).first();
export const run = async (D, sql, ...a) => { const r = await D.prepare(sql).bind(...a).run(); return (r && r.meta && r.meta.changes) || 0; };

async function loadRoom(D, game, key) {
  const r = await one(D, 'SELECT * FROM pt_rooms WHERE game = ? AND key = ?', game, key);
  if (!r || Date.now() - r.created > ROOM_TTL) return null;
  r.settings = JSON.parse(r.settings || '{}');
  r.state = JSON.parse(r.state || '{}');
  return r;
}
async function cleanup(D) {
  const old = Date.now() - KEEP;
  const rids = (await all(D, 'SELECT rid FROM pt_rooms WHERE created < ?', old)).map((x) => x.rid);
  await run(D, 'DELETE FROM pt_rooms WHERE created < ?', old);
  await run(D, 'DELETE FROM pt_players WHERE joined < ?', old);
  await run(D, 'DELETE FROM pt_subs WHERE at < ?', old);
  await run(D, 'DELETE FROM pt_log WHERE at < ?', old);
  return rids.length;
}
const watching = (room, uid) => room.host_id === uid && !room.host_plays;

async function ensurePlayer(D, room, s) {
  const has = await one(D, 'SELECT uid FROM pt_players WHERE rid = ? AND uid = ?', room.rid, s.id);
  if (has) return false;
  await run(D, 'INSERT OR IGNORE INTO pt_players (rid, uid, pid, name, role, joined, score) VALUES (?, ?, ?, ?, ?, ?, 0)', room.rid, s.id, hex(4), String(s.name || s.id).slice(0, 30), s.role, Date.now());
  return true;
}

// ---------------------------------------------------------------- 1回の通信で使う道具（ctx）
function makeCtx(D, env, def, room, s, b) {
  let playersCache = null;
  const ctx = {
    D, env, room, s, b, now: Date.now(),
    isHost: room.host_id === s.id,
    observer: watching(room, s.id),
    async players(fresh) {
      if (!playersCache || fresh) playersCache = await all(D, 'SELECT * FROM pt_players WHERE rid = ? ORDER BY joined', room.rid);
      return playersCache;
    },
    // 遊ぶ人（見守りの先生はのぞく）
    async active() { return (await ctx.players()).filter((p) => !watching(room, p.uid)); },
    async me() { return (await ctx.players()).find((p) => p.uid === s.id) || null; },
    nameOf(uid) { return ((playersCache || []).find((p) => p.uid === uid) || {}).name || ''; },
    pidOf(uid) { return ((playersCache || []).find((p) => p.uid === uid) || {}).pid || ''; },
    async uidOfPid(pid) { return ((await ctx.players()).find((p) => p.pid === pid) || {}).uid || null; },
    // 提出物（人ごとに1つ。出しなおすと上書き）
    async put(round, step, kind, data, uid) {
      await run(D, 'INSERT OR REPLACE INTO pt_subs (rid, round, step, uid, kind, data, at) VALUES (?, ?, ?, ?, ?, ?, ?)', room.rid, round, step, uid || s.id, kind, JSON.stringify(data), Date.now());
    },
    async subs(round, step, kind) {
      return (await all(D, 'SELECT uid, data, at FROM pt_subs WHERE rid = ? AND round = ? AND step = ? AND kind = ? ORDER BY at', room.rid, round, step, kind)).map((x) => ({ uid: x.uid, at: x.at, data: JSON.parse(x.data) }));
    },
    async subsAll(round, kind) {
      return (await all(D, 'SELECT uid, step, data, at FROM pt_subs WHERE rid = ? AND round = ? AND kind = ? ORDER BY step, at', room.rid, round, kind)).map((x) => ({ uid: x.uid, step: x.step, at: x.at, data: JSON.parse(x.data) }));
    },
    async log(round, kind, text, uid, name) {
      await run(D, 'INSERT INTO pt_log (rid, round, at, uid, name, kind, text) VALUES (?, ?, ?, ?, ?, ?, ?)', room.rid, round, Date.now(), uid == null ? s.id : uid, name == null ? ((await ctx.me()) || {}).name || '' : name, kind, text);
    },
    async logs(round, kind) {
      return all(D, 'SELECT id, at, uid, name, kind, text FROM pt_log WHERE rid = ? AND round = ? AND kind = ? ORDER BY id', room.rid, round, kind);
    },
    // 時間切れなどの切りかえを、いますぐ確かめる（提出のあとなど）
    async advance() { if (def.advance && room.phase === 'playing') await def.advance(ctx); },
    async addScore(uid, n) { if (n) await run(D, 'UPDATE pt_players SET score = score + ? WHERE rid = ? AND uid = ?', n, room.rid, uid); },
    // 部屋の進み具合を書きかえる：fn(r, fx) で r.state / r.phase を変える（変えないときは false を返す）
    //  ほかの人と同時に書いたときは、読みなおしてやりなおす。fx に入れた関数は、書けたときだけ1回動く（点数を足すなど）
    async update(fn) {
      for (let i = 0; i < 6; i++) {
        const r = i === 0 ? room : await loadRoom(D, def.game, room.key);
        if (!r) return false;
        const fx = [];
        const res = await fn(r, fx);
        if (res === false) { Object.assign(room, r); return false; }
        const ch = await run(D, 'UPDATE pt_rooms SET phase = ?, state = ?, rid = ?, ver = ver + 1 WHERE game = ? AND key = ? AND ver = ?', r.phase, JSON.stringify(r.state), r.rid, def.game, r.key, r.ver);
        if (ch) {
          r.ver++;
          Object.assign(room, r);
          for (const f of fx) await f();
          return true;
        }
      }
      return false;
    }
  };
  return ctx;
}

async function viewOf(def, ctx, extra) {
  const { room, s } = ctx;
  const players = await ctx.players(true);
  // 終わったら、自己ベスト・クラスの記録・称号をつける（1回のゲームにつき1度だけ）
  if (room.phase === 'ended') await finishRow(ctx.D, def.game, room.key, room.rid);
  const titles = await titlesOf(ctx.D, players.map((p) => p.uid));
  const out = {
    ok: true, now: Date.now(),
    room: {
      game: def.game, word: room.word, rid: room.rid, phase: room.phase, settings: room.settings,
      host: room.host_name, isHost: ctx.isHost, observer: ctx.observer, hostPlays: !!room.host_plays,
      invite: ctx.isHost ? room.invite || null : null,
      me: (players.find((p) => p.uid === s.id) || {}).pid || null,
      players: players.map((p) => ({ pid: p.pid, name: p.name, role: p.role, me: p.uid === s.id, title: titles[p.uid] || '', score: p.score, watching: watching(room, p.uid) })),
      g: room.phase === 'waiting' ? null : await def.view(ctx)
    }
  };
  return json(Object.assign(out, extra || {}));
}

// ---------------------------------------------------------------- 入り口
export function party(def) {
  return async function onRequestPost({ request, env }) {
    const self = new URL(request.url).origin;
    const origin = request.headers.get('origin');
    if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
    const D = await (db(env) || Promise.resolve(null)).catch(() => null);
    if (!D) return fail('サーバーの準備ができていません（先生に連絡してね）', 503);
    let b;
    try { b = await request.json(); } catch (e) { return fail('データの形がおかしいです'); }
    const action = b && b.action;
    const gkey = 'pt:' + def.game;

    // 招待リンクからの参加（ログインなし）
    if (action === 'guestJoin') {
      const gr = await loadRoom(D, def.game, normWord(b.word));
      if (!gr || !gr.invite || b.key !== gr.invite) return fail('招待リンクが正しくないか、部屋の時間が切れています', 404);
      const name = cleanName(b.name);
      if (!name) return fail('ニックネームを入れてね');
      const g = await newGuest(D, gkey, gr.key, name);
      const gs = { id: g.uid, name, role: 'guest' };
      await ensurePlayer(D, gr, gs);
      const ctx = makeCtx(D, env, def, gr, gs, b);
      if (def.advance && gr.phase === 'playing') await def.advance(ctx);
      return viewOf(def, ctx, { guest: g.token });
    }
    const s = (await getSession(env, request)) || (await getGuest(D, request, gkey));
    if (!s) return fail('ログインしてね', 401);
    const n = normWord(b.word);
    if (!validWord(n)) return fail('あいことばは、ひらがな・カタカナ・漢字で2〜12文字にしてね');
    if (s.role === 'guest' && s.guestRoom !== n) return fail('招待された部屋にだけ入れます', 403);

    if (action === 'create') {
      if (s.role !== 'teacher') return fail('部屋をつくれるのは先生だけです', 403);
      const old = await loadRoom(D, def.game, n);
      if (old && old.phase !== 'ended' && old.host_id !== s.id) return fail('そのあいことばは、いま使われています。別のあいことばにしてね', 409);
      await cleanup(D).catch(() => {});
      const room = {
        game: def.game, key: n, rid: hex(8), word: String(b.word).normalize('NFKC').replace(/\s+/g, '').slice(0, 12),
        host_id: s.id, host_name: String(s.name || '先生'), phase: 'waiting', settings: def.settings ? def.settings(b) : {}, state: {}, ver: 0,
        invite: newInvite(), host_plays: b.hostPlays ? 1 : 0, created: Date.now()
      };
      await run(D, 'INSERT OR REPLACE INTO pt_rooms (game, key, rid, word, host_id, host_name, phase, settings, state, ver, invite, host_plays, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
        room.game, room.key, room.rid, room.word, room.host_id, room.host_name, room.phase, JSON.stringify(room.settings), '{}', room.invite, room.host_plays, room.created);
      await ensurePlayer(D, room, s);
      return viewOf(def, makeCtx(D, env, def, room, s, b));
    }

    const room = await loadRoom(D, def.game, n);
    if (!room) return fail('そのあいことばの部屋は見つかりません。あいことばを確かめてね', 404);
    const ctx = makeCtx(D, env, def, room, s, b);
    const host = ctx.isHost;

    if (action === 'join' || action === 'state') {
      if (action === 'join') {
        const added = await ensurePlayer(D, room, s);
        if (added && def.onJoin && room.phase === 'playing') await def.onJoin(ctx);
      }
      if (def.advance && room.phase === 'playing') await def.advance(ctx);
      return viewOf(def, ctx);
    }
    if (action === 'start') {
      if (!host) return fail('スタートできるのは、部屋をつくった先生だけです', 403);
      if (room.phase !== 'waiting') return fail('もう始まっています');
      const act = await ctx.active();
      if (act.length < (def.minPlayers || 2)) return fail((def.minPlayers || 2) + '人以上そろってからスタートしてね');
      const state = await def.start(ctx, act);
      const ok = await ctx.update((r) => { if (r.phase !== 'waiting') return false; r.phase = 'playing'; r.state = state; });
      if (!ok) return fail('もう始まっています');
      return viewOf(def, ctx);
    }
    if (action === 'end') {
      if (!host) return fail('先生だけが使えます', 403);
      await ctx.update((r) => { r.phase = 'ended'; if (def.onEnd) def.onEnd(r); });
      return viewOf(def, ctx);
    }
    if (action === 'again') {
      if (!host) return fail('先生だけが使えます', 403);
      if (room.phase !== 'waiting') await finishRow(D, def.game, room.key, room.rid);
      const rid = hex(8);
      const keep = def.keepScores ? 'score' : '0';
      await run(D, `INSERT OR IGNORE INTO pt_players (rid, uid, pid, name, role, joined, score) SELECT ?, uid, pid, name, role, ?, ${keep} FROM pt_players WHERE rid = ?`, rid, Date.now(), room.rid);
      await ctx.update((r) => { r.rid = rid; r.phase = 'waiting'; r.state = {}; });
      return viewOf(def, makeCtx(D, env, def, room, s, b));
    }
    const fn = def.actions && def.actions[action];
    if (fn) {
      if (room.phase === 'playing' && def.advance) await def.advance(ctx);
      const r = await fn(ctx);
      if (r instanceof Response) return r;
      return viewOf(def, ctx, r || {});
    }
    return fail('知らない操作です');
  };
}
export { watching, normWord };
