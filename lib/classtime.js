// 教室の時間（先生の管理画面「見守り」で設定）。記録・ページを開かせる機能は、すべてこの時間の中だけ動く
//  設定は KV（USERS）の cfg:monitor。enabled が false（「記録する」を外した）のときは、いつでも「教室の時間ではない」
export const DEFAULT_CFG = { day: 0, start: '10:00', end: '12:00', awaySec: 60, enabled: true };

// 日本の時刻
export function jst(ms) {
  const d = new Date((ms || Date.now()) + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return { day: d.getUTCDay(), date: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()), hm: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()), hms: p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) };
}
export async function getClassCfg(env) {
  try { const raw = await env.USERS.get('cfg:monitor'); return Object.assign({}, DEFAULT_CFG, raw ? JSON.parse(raw) : {}); } catch (e) { return Object.assign({}, DEFAULT_CFG); }
}
export function inClass(cfg, ms) {
  if (!cfg || !cfg.enabled) return false;
  const t = jst(ms);
  return t.day === Number(cfg.day) && t.hm >= cfg.start && t.hm < cfg.end;
}
