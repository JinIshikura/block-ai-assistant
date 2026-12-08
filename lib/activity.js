// 生徒の活動の記録（保護者への報告文に使う）。D1（バインド名 MON）の act 表に入れる。30日で消す
//  kind: learn（学習モードの判定）/ project（作品のようす・10分おき）/ ai（AIへの相談の要点）
export const KEEP_DAYS = 30;

export function jstDate(ms) {
  const d = new Date((ms || Date.now()) + 9 * 3600e3);
  const p = (n) => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

// 問題ごとの集計（名前なし・日ごと）。教材を直すために長く残す（生徒ごとの記録は30日で消す）
//  starts：はじめて挑戦した人数 / tries：挑戦の回数 / firsts：はじめてクリアした人数
//  hintfirst：クリアまでにヒントを見た人数 / secfirst：クリアまでの秒数の合計 / e_*：まちがいの種類 / p0〜p3：クイズで選んだ答え
export const ERR_KINDS = ['colon', 'indent', 'paren', 'eq', 'zen', 'name', 'syntax', 'judge'];
const STAT_COLS = ['starts', 'tries', 'firsts', 'hintfirst', 'secfirst'].concat(ERR_KINDS.map((k) => 'e_' + k), ['p0', 'p1', 'p2', 'p3']);
export async function bumpStat(env, ev) {
  try {
    const D = await actDb(env);
    if (!D) return;
    const add = { starts: ev.start ? 1 : 0, tries: 1, firsts: ev.first ? 1 : 0, hintfirst: ev.first && ev.hints > 0 ? 1 : 0, secfirst: ev.first ? Math.min(1800, ev.sec || 0) : 0 };
    if (!ev.ok && ERR_KINDS.includes(ev.err)) add['e_' + ev.err] = 1;
    if (Number.isInteger(ev.pick) && ev.pick >= 0 && ev.pick <= 3) add['p' + ev.pick] = 1;
    const cols = Object.keys(add).filter((k) => add[k]);
    await D.prepare('INSERT INTO exstat (date, ex, ' + cols.join(', ') + ') VALUES (?, ?' + ', ?'.repeat(cols.length) + ') ON CONFLICT (date, ex) DO UPDATE SET ' + cols.map((c) => c + ' = ' + c + ' + excluded.' + c).join(', '))
      .bind(jstDate(), String(ev.ex), ...cols.map((c) => add[c])).run();
  } catch (e) { /* noop */ }
}

let ready = null;
export function actDb(env) {
  if (!env || !env.MON) return null;
  if (!ready) {
    ready = env.MON.batch([
      env.MON.prepare('CREATE TABLE IF NOT EXISTS act (sid TEXT, date TEXT, t INTEGER, kind TEXT, data TEXT)'),
      env.MON.prepare('CREATE INDEX IF NOT EXISTS act_sd ON act (sid, date)'),
      env.MON.prepare('CREATE TABLE IF NOT EXISTS reports (sid TEXT, date TEXT, memo TEXT, text TEXT, at INTEGER, PRIMARY KEY (sid, date))'),
      env.MON.prepare('CREATE TABLE IF NOT EXISTS exstat (' + STAT_COLS.map((c) => c + ' INTEGER DEFAULT 0').join(', ') + ', date TEXT, ex TEXT, PRIMARY KEY (date, ex))')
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
  await D.batch([D.prepare('DELETE FROM act WHERE date < ?').bind(old), D.prepare('DELETE FROM reports WHERE date < ?').bind(old), D.prepare('DELETE FROM exstat WHERE date < ?').bind(jstDate(Date.now() - 730 * 86400e3))]);
}
