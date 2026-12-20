// 教室の時間（先生の管理画面「教室の日程」で設定）。記録・ページを開かせる機能・生徒の AI は、この時間の中だけ動く
//  設定は KV（USERS）の cfg:monitor
//   mode: 'dates'（日付ごと。初期値は先生のカレンダーの「プログラミング教室」）／'weekly'（毎週 day 曜 start〜end）
//   dates: [{ d: 'YYYY-MM-DD', s: 'HH:MM', e: 'HH:MM' }]
//   enabled: false（「記録する」を外した）のときは、記録だけ止まる（AI の時間には関係しない）
//   ai: 'class'（教室の時間だけ）／'always'（いつでも）／'off'（使えない）。先生はいつでも使える
//  ※ 拡張機能は /api/monitor?action=config の active を見るだけなので、ここを変えても拡張機能の入れ直しはいらない

// 先生のカレンダー（2026-12-20 に読みこんだ「プログラミング教室」。日曜 13:00〜16:30）
const CAL_DATES = '2026-12-20 2027-01-17 2027-01-31 2027-02-14 2027-02-28 2027-03-14 2027-03-28 2027-04-11 2027-04-25 2027-05-09 2027-05-23 2027-06-13 2027-06-27 2027-07-11 2027-07-25 2027-08-08 2027-08-22 2027-09-12 2027-09-26 2027-10-17 2027-10-31 2027-11-14 2027-11-28 2027-12-12 2027-12-26 2028-01-09 2028-01-23 2028-02-13 2028-02-27 2028-03-12 2028-03-26 2028-04-09 2028-04-23 2028-05-14 2028-05-28 2028-06-11 2028-06-25 2028-07-09 2028-07-23 2028-08-13 2028-08-27 2028-09-10 2028-09-24 2028-10-08 2028-10-22 2028-11-12 2028-11-26 2028-12-10 2028-12-24 2029-01-14 2029-01-28 2029-02-11 2029-02-25 2029-03-11 2029-03-25 2029-04-08 2029-04-22'.split(' ');
export const CAL_TIME = { s: '13:00', e: '16:30' };
export const DEFAULT_DATES = CAL_DATES.map((d) => ({ d, s: CAL_TIME.s, e: CAL_TIME.e }));
export const DEFAULT_CFG = { mode: 'dates', dates: DEFAULT_DATES, day: 0, start: CAL_TIME.s, end: CAL_TIME.e, awaySec: 60, enabled: true, ai: 'class' };
const DAY_JP = ['日', '月', '火', '水', '木', '金', '土'];

// 日本の時刻
export function jst(ms) {
  const d = new Date((ms || Date.now()) + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return { day: d.getUTCDay(), date: d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()), hm: p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()), hms: p(d.getUTCHours()) + p(d.getUTCMinutes()) + p(d.getUTCSeconds()) };
}
export async function getClassCfg(env) {
  let saved = {};
  try { const raw = await env.USERS.get('cfg:monitor'); saved = raw ? JSON.parse(raw) : {}; } catch (e) { saved = {}; }
  // 前の形（毎週の曜日と時間だけ）で保存されていたら、記録のオン・オフと秒数だけ引きつぎ、日程はカレンダーの初期値にする
  if (saved && !saved.mode) saved = { awaySec: saved.awaySec, enabled: saved.enabled };
  const c = Object.assign({}, DEFAULT_CFG);
  Object.entries(saved || {}).forEach(([k, v]) => { if (v !== undefined && v !== null) c[k] = v; });
  if (!Array.isArray(c.dates)) c.dates = [];
  return c;
}
// 教室の時間か（記録のオン・オフも見る）
export function inClass(cfg, ms) {
  if (!cfg || !cfg.enabled) return false;
  return classTime(cfg, ms);
}
// 教室の時間か（記録のオン・オフは見ない）
export function classTime(cfg, ms) {
  if (!cfg) return false;
  const t = jst(ms);
  if (cfg.mode === 'weekly') return t.day === Number(cfg.day) && t.hm >= cfg.start && t.hm < cfg.end;
  return (cfg.dates || []).some((x) => x.d === t.date && t.hm >= x.s && t.hm < x.e);
}
// 生徒が AI を使えるか
export function aiAllowed(cfg, ms) {
  const mode = (cfg && cfg.ai) || 'class';
  if (mode === 'always') return true;
  if (mode === 'off') return false;
  return classTime(cfg, ms);
}
// 次（またはいま）の教室の時間 { d, s, e }。なければ null
export function nextClass(cfg, ms) {
  const t = jst(ms);
  if (!cfg) return null;
  if (cfg.mode === 'weekly') {
    for (let i = 0; i < 8; i++) {
      const u = jst((ms || Date.now()) + i * 86400e3);
      if (u.day === Number(cfg.day) && (i > 0 || t.hm < cfg.end)) return { d: u.date, s: cfg.start, e: cfg.end };
    }
    return null;
  }
  return (cfg.dates || []).filter((x) => x.d > t.date || (x.d === t.date && t.hm < x.e)).sort((a, b) => (a.d + a.s < b.d + b.s ? -1 : 1))[0] || null;
}
// 「1月17日(日) 13:00〜16:30」
export function classLabel(x) {
  if (!x) return '';
  const [y, m, d] = x.d.split('-').map(Number);
  return m + '月' + d + '日(' + DAY_JP[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] + ') ' + x.s + '〜' + x.e;
}
export function scheduleLabel(cfg, ms) {
  if (cfg && cfg.mode === 'weekly') return '毎週' + DAY_JP[Number(cfg.day)] + '曜 ' + cfg.start + '〜' + cfg.end;
  const n = nextClass(cfg, ms);
  return n ? '次の教室：' + classLabel(n) : '教室の日が決まっていません';
}
