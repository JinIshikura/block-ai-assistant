// アクティビティ（lib/party.js を使うゲーム）のテスト用の道具
import { onRequestPost as auth } from '../functions/api/auth.js';
import { makeD1 } from './d1-shim.mjs';

export const ok = (c, l) => { console.log((c ? 'OK  ' : 'NG  ') + l); if (!c) process.exitCode = 1; };
const store = new Map();
const USERS = { async get(k) { return store.has(k) ? store.get(k) : null; }, async put(k, v) { store.set(k, v); }, async delete(k) { store.delete(k); }, async list({ prefix }) { return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
export const MON = makeD1();
export const env = { USERS, MON, TEACHER_ID: 'teacher', TEACHER_PASSWORD: 'secret-pass', ANTHROPIC_API_KEY: 'sk-test' };
export const sql = (q, ...a) => MON._db.prepare(q).run(...a);
export const row = (q, ...a) => MON._db.prepare(q).get(...a);

// AIのまね：ai.handler = (body) => 返す中身（tool の input）。null で失敗（http 500）
export const ai = { handler: null, calls: [] };
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  ai.calls.push(body);
  const out = ai.handler ? await ai.handler(body) : null;
  if (out == null) return new Response('{}', { status: 500 });
  const name = body.tools ? body.tools[0].name : 'x';
  return new Response(JSON.stringify({ content: body.tools ? [{ type: 'tool_use', name, input: out }] : [{ type: 'text', text: JSON.stringify(out) }] }), { status: 200 });
};

export function poster(fn, game) {
  return (body, token) => fn({
    request: new Request('https://x.pages.dev/api/' + game, {
      method: 'POST',
      headers: Object.assign({ 'content-type': 'application/json' }, token && token.length === 48 && /^[0-9a-f]+$/.test(token) ? { 'x-guest': token } : token ? { authorization: 'Bearer ' + token } : {}),
      body: JSON.stringify(body)
    }),
    env
  }).then(async (r) => Object.assign(await r.json(), { status: r.status }));
}
const A = poster(auth, 'auth');
let made = false;
export async function logins(n) {
  const T = (await A({ action: 'login', id: 'teacher', password: 'secret-pass' })).token;
  if (!made) {
    await A({ action: 'create', students: Array.from({ length: 6 }, (_, i) => ({ id: 'kid' + (i + 1), name: ['はると', 'ゆい', 'そうた', 'めい', 'りく', 'あおい'][i], password: 'p' + (i + 1) })) }, T);
    made = true;
  }
  const S = [];
  for (let i = 1; i <= n; i++) S.push((await A({ action: 'login', id: 'kid' + i, password: 'p' + i })).token);
  return { T, S };
}
// 部屋の state を直接書きかえる（時間を進めるため）
export function patchState(game, key, fn) {
  const r = row('SELECT state FROM pt_rooms WHERE game = ? AND key = ?', game, key);
  const st = JSON.parse(r.state);
  fn(st);
  sql('UPDATE pt_rooms SET state = ?, ver = ver + 1 WHERE game = ? AND key = ?', JSON.stringify(st), game, key);
  return st;
}
export const stateOf = (game, key) => JSON.parse(row('SELECT state FROM pt_rooms WHERE game = ? AND key = ?', game, key).state);
export const uidOf = (game, key, pid) => { const r = row('SELECT rid FROM pt_rooms WHERE game = ? AND key = ?', game, key); return row('SELECT uid FROM pt_players WHERE rid = ? AND pid = ?', r.rid, pid).uid; };
