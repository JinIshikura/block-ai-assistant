// アクティビティの共通機能（POST /api/extras）
//  - ping：ログイン中の生徒が「いまいるよ」と知らせる（最後の1回の時刻と、開いているページの種類だけ。上書きするので履歴は残らない）
//  - roster：参加者募集の画面の名簿（部屋をつくった先生だけ）… 入った人・オンラインだけどまだの人・オフラインの人
//  - after / vote / award / open / reveal：ゲームのあとの名場面えらび
//  - mine / equip / board：自分の称号・自己ベスト、クラスの記録
//  - student / gift / ungift / delRecord：先生が称号を贈る・消す、まちがった記録を消す
import { getSession, getUser, listStudents, SIM_ID } from '../../lib/auth.js';
import { getGuest } from '../../lib/guest.js';
import { normWord } from './umigame.js';
import { acReady, all, one, run, GAMES, RECORDS, profile, classBoard, titlesOf, equip, newsOf, dropHolder } from '../../lib/records.js';
import { loadRoom, finishRoom, momentView, castVote, setAward, reveal, openMoment } from '../../lib/afterplay.js';

const ONLINE = 3 * 60 * 1000;      // 最後の合図からこの時間までを「オンライン」とみなす（合図は1分おき）
const FORGET = 10 * 60 * 1000;     // 合図は10分で消す
const LIST_CACHE = 10 * 60 * 1000; // 生徒の名簿（KV）を読みなおす間かく
const PAGES = { portal: 'ポータル', scratch: 'Scratch', titles: '称号のページ', umigame: 'ウミガメ', oekaki: 'おえかき', kotoba: 'ことばでおえかき', hint: '協力ヒント', relay: '伝言ゲーム', wolf: 'ワードウルフ' };

const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (message, status) => json({ ok: false, error: message }, status || 400);
const cleanTitle = (t) => String(t || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);

// 生徒の名簿。KV の一覧は1日に使える回数が少ないので、D1 に写しておく
async function pupils(D, env) {
  const c = await one(D, "SELECT v, at FROM ac_cache WHERE k = 'students'");
  if (c && Date.now() - c.at < LIST_CACHE) return JSON.parse(c.v);
  const list = (await listStudents(env)).map((u) => ({ id: u.id, name: u.name, sim: !!u.sim }));
  await run(D, "INSERT OR REPLACE INTO ac_cache (k, v, at) VALUES ('students', ?, ?)", JSON.stringify(list), Date.now());
  return list;
}

export async function onRequestPost({ request, env }) {
  const self = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  if (origin && origin !== self) return fail('このサーバーのページからだけ使えます', 403);
  const D = env.MON;
  if (!D) return fail('サーバーの準備ができていません（先生に連絡してね）', 503);
  let b;
  try { b = (await request.json()) || {}; } catch (e) { return fail('データの形がおかしいです'); }
  await acReady(D);
  const game = GAMES[b.game] ? b.game : '';
  const s = (await getSession(env, request)) || (game ? await getGuest(D, request, game === 'umigame' || game === 'oekaki' ? game : 'pt:' + game).catch(() => null) : null);
  if (!s) return fail('ログインしてね', 401);
  const teacher = s.role === 'teacher';
  const now = Date.now();

  if (b.action === 'ping') {
    if (s.role !== 'student') return json({ ok: true, skipped: true });
    if (b.bye) { await run(D, 'DELETE FROM ac_here WHERE uid = ?', s.id); return json({ ok: true }); } // ログアウト
    const page = PAGES[b.page] ? b.page : 'portal';
    // うしろにかくれているページの合図では、時刻だけ新しくする（開いているページの種類は、前に出ている方を残す）
    if (b.hidden && await run(D, 'UPDATE ac_here SET at = ? WHERE uid = ? AND at > ?', now, s.id, now - ONLINE)) return json({ ok: true });
    await run(D, 'INSERT OR REPLACE INTO ac_here (uid, name, page, at) VALUES (?, ?, ?, ?)', s.id, String(s.name || s.id).slice(0, 30), page, now);
    await run(D, 'DELETE FROM ac_here WHERE at < ?', now - FORGET);
    return json({ ok: true });
  }

  // ------------------------------------------------------------ 部屋に関係するもの
  if (['roster', 'after', 'vote', 'award', 'open', 'reveal'].includes(b.action)) {
    if (!game) return fail('ゲームの名前がおかしいです');
    const n = normWord(b.word);
    if (s.role === 'guest' && s.guestRoom !== n) return fail('招待された部屋だけ見られます', 403);
    const R = await loadRoom(D, game, n);
    if (!R) return fail('部屋が見つかりません', 404);
    const host = R.hostId === s.id;

    if (b.action === 'roster') {
      if (!host) return fail('部屋をつくった先生だけが見られます', 403);
      await run(D, 'DELETE FROM ac_here WHERE at < ?', now - FORGET);
      const here = new Map((await all(D, 'SELECT * FROM ac_here WHERE at > ?', now - ONLINE)).map((x) => [x.uid, x]));
      const inRoom = new Set(R.players.map((p) => p.uid));
      const list = await pupils(D, env);
      // 名簿の写しより新しい生徒も、オンラインなら出す
      here.forEach((x) => { if (!list.some((u) => u.id === x.uid)) list.push({ id: x.uid, name: x.name, sim: x.uid === SIM_ID }); });
      const joined = R.players.filter((p) => p.role === 'student').map((p) => ({ name: p.name, here: here.has(p.uid) }));
      const rest = list.filter((u) => !inRoom.has(u.id));
      return json({
        ok: true, joined,
        guests: R.players.filter((p) => p.role === 'guest').length,
        waiting: rest.filter((u) => here.has(u.id)).map((u) => ({ name: u.name, page: PAGES[here.get(u.id).page] || '' })),
        offline: rest.filter((u) => !here.has(u.id) && !u.sim).map((u) => u.name)
      });
    }

    if (!R.players.some((p) => p.uid === s.id)) return fail('この部屋には参加していません', 403);
    if (!R.finished) return json({ ok: true, ready: false });
    // 画面を開いているあいだに次の問題へ進んだとき
    if (b.rid && b.rid !== R.rid) return json({ ok: true, ready: false, gone: true });
    await finishRoom(D, R).catch((e) => console.log('finish error', e.message));
    let err = '';
    if (b.action === 'vote') {
      if (R.watching(s.id)) return fail('先生は「先生の賞」をえらんでね');
      err = await castVote(D, R, s.id, String(b.id || ''));
    } else if (b.action !== 'after') {
      if (!host) return fail('先生だけが使えます', 403);
      if (b.action === 'award') err = await setAward(D, R, String(b.id || ''));
      if (b.action === 'open') await openMoment(D, R);
      if (b.action === 'reveal') await reveal(D, R);
    }
    if (err) return fail(err);
    return json({ ok: true, ready: true, moment: await momentView(D, R, s, b), news: s.role === 'student' ? await newsOf(D, R.rid, s.id) : [] });
  }

  // ------------------------------------------------------------ 称号・記録
  if (s.role === 'guest') return fail('教室のIDでログインすると使えます', 403);
  if (b.action === 'board') {
    const people = await all(D, "SELECT uid, name FROM ac_person WHERE title <> '' AND uid <> ?", SIM_ID);
    const t = await titlesOf(D, people.map((p) => p.uid));
    return json({ ok: true, board: await classBoard(D), people: people.filter((p) => t[p.uid]).map((p) => ({ name: p.name, title: t[p.uid], me: p.uid === s.id })) });
  }
  if (b.action === 'mine' || b.action === 'equip') {
    if (s.role !== 'student') return fail('生徒の画面です');
    if (b.action === 'equip' && !(await equip(D, s.id, s.name, String(b.t || '')))) return fail('まだもらっていない称号です');
    return json({ ok: true, me: await profile(D, s.id) });
  }

  // ここから先生だけ
  if (!teacher) return fail('先生だけが使えます', 403);
  if (b.action === 'students') {
    await run(D, "DELETE FROM ac_cache WHERE k = 'students'");
    const list = await pupils(D, env);
    const t = await titlesOf(D, list.map((u) => u.id));
    return json({ ok: true, students: list.map((u) => ({ id: u.id, name: u.name, sim: u.sim, title: t[u.id] || '' })) });
  }
  if (b.action === 'delRecord') {
    if (!RECORDS[b.k]) return fail('その記録はありません');
    const r = await one(D, 'SELECT who FROM ac_record WHERE k = ?', b.k);
    await run(D, 'DELETE FROM ac_record WHERE k = ?', b.k);
    if (r) await dropHolder(D, JSON.parse(r.who || '[]').map((x) => x.uid));
    return json({ ok: true, board: await classBoard(D) });
  }
  if (['student', 'gift', 'ungift'].includes(b.action)) {
    const u = await getUser(env, String(b.id || ''));
    if (!u) return fail('その生徒はいません', 404);
    if (b.action === 'gift') {
      const name = cleanTitle(b.name);
      if (!name) return fail('称号の名前を入れてください（14文字まで）');
      if (await one(D, 'SELECT t FROM ac_title WHERE uid = ? AND name = ?', u.id, name)) return fail('その称号は、もう持っています');
      const id = 'c:' + [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, '0')).join('');
      await run(D, 'INSERT INTO ac_title (uid, t, name, at) VALUES (?, ?, ?, ?)', u.id, id, name, now);
      // まだ何もつけていない生徒には、そのままつける
      await run(D, 'INSERT INTO ac_person (uid, name, title) VALUES (?, ?, ?) ON CONFLICT (uid) DO UPDATE SET title = COALESCE(title, excluded.title)', u.id, u.name, id);
    }
    if (b.action === 'ungift') {
      if (!String(b.t || '').startsWith('c:')) return fail('消せるのは、先生が贈った称号だけです');
      await run(D, 'DELETE FROM ac_title WHERE uid = ? AND t = ?', u.id, b.t);
      await run(D, "UPDATE ac_person SET title = '' WHERE uid = ? AND title = ?", u.id, b.t);
    }
    return json({ ok: true, student: { id: u.id, name: u.name }, me: await profile(D, u.id) });
  }
  return fail('知らない操作です');
}

export async function onRequest() {
  return fail('POSTで送ってください', 405);
}
