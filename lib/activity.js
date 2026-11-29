// 生徒の活動の記録（保護者への報告文に使う）。D1（バインド名 MON）の act 表に入れる。30日で消す
//  kind: learn（学習モードの判定）/ project（作品のようす・10分おき）/ ai（AIへの相談の要点）
export const KEEP_DAYS = 30;

export function jstDate(ms) {
  const d = new Date((ms || Date.now()) + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

let ready = null;
export function actDb(env) {
  if (!env || !env.MON) return null;
  if (!ready) {
    ready = env.MON.batch([
      env.MON.prepare('CREATE TABLE IF NOT EXISTS act (sid TEXT, date TEXT, t INTEGER, kind TEXT, data TEXT)'),
      env.MON.prepare('CREATE INDEX IF NOT EXISTS act_sd ON act (sid, date)'),
      env.MON.prepare('CREATE TABLE IF NOT EXISTS reports (sid TEXT, date TEXT, memo TEXT, text TEXT, at INTEGER, PRIMARY KEY (sid, date))')
    ]).catch((e) => { ready = null; throw e; });
  }
  return ready.then(() => env.MON);
}

// 記録する（保存先がないときや、失敗したときは何もしない＝本来の動きを止めない）
export async function logAct(env, sid, kind, data) {
  try {
    const D = await actDb(env);
    if (!D) return;
    const s = JSON.stringify(data || {}).slice(0, 1500);
    await D.prepare('INSERT INTO act (sid, date, t, kind, data) VALUES (?, ?, ?, ?, ?)').bind(String(sid), jstDate(), Date.now(), String(kind), s).run();
  } catch (e) { /* noop */ }
}

export async function cleanupAct(D) {
  const old = jstDate(Date.now() - KEEP_DAYS * 86400e3);
  await D.batch([D.prepare('DELETE FROM act WHERE date < ?').bind(old), D.prepare('DELETE FROM reports WHERE date < ?').bind(old)]);
}
