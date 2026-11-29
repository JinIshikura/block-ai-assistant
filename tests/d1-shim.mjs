// テスト用：Cloudflare D1 のまね（node:sqlite を使う）
import { DatabaseSync } from 'node:sqlite';
export function makeD1() {
  const db = new DatabaseSync(':memory:');
  const fix = (a) => a.map((v) => { if (v === undefined) throw new Error('D1_TYPE_ERROR: undefined'); return typeof v === 'boolean' ? (v ? 1 : 0) : v; });
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, fix(a)),
    async first() { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    async all() { return { results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }; },
    async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; }
  });
  return { prepare: (sql) => stmt(sql), async batch(list) { const out = []; for (const s of list) out.push(await s.run()); return out; }, _db: db };
}
