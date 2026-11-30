// ゲスト参加（ログインなし）：先生がつくった部屋の「招待リンク」を開いた人だけが、ニックネームで参加できる
//  - 招待リンク：/<ゲーム>/?join=<あいことば>&key=<招待キー>。招待キーは部屋ごとにサーバーが作る
//  - ゲストは招待された部屋の中だけで遊べる（部屋づくりはできない）。ゲストの合いことば（トークン）は12時間で切れる
//  - ブラウザは x-guest ヘッダーでトークンを送る
const GUEST_TTL = 12 * 60 * 60 * 1000;

export async function guestTable(D) {
  await D.prepare('CREATE TABLE IF NOT EXISTS guests (token TEXT PRIMARY KEY, game TEXT, room_key TEXT, uid TEXT, name TEXT, created INTEGER)').run();
}
function hex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map((b) => b.toString(16).padStart(2, '0')).join(''); }
export const newInvite = () => hex(5);
export function cleanName(name) {
  return String(name || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 12);
}
export async function newGuest(D, game, roomKey, name) {
  const g = { token: hex(24), uid: 'g_' + hex(6), name };
  await D.prepare('DELETE FROM guests WHERE created < ?').bind(Date.now() - GUEST_TTL).run();
  await D.prepare('INSERT INTO guests (token, game, room_key, uid, name, created) VALUES (?, ?, ?, ?, ?, ?)').bind(g.token, game, roomKey, g.uid, name, Date.now()).run();
  return g;
}
export async function getGuest(D, request, game) {
  const t = request.headers.get('x-guest') || '';
  if (!/^[0-9a-f]{48}$/.test(t)) return null;
  const row = await D.prepare('SELECT * FROM guests WHERE token = ? AND game = ?').bind(t, game).first();
  if (!row || Date.now() - row.created > GUEST_TTL) return null;
  return { id: row.uid, name: row.name, role: 'guest', guestRoom: row.room_key };
}
