import { openDatabase } from "./sqlite.js";

const g = globalThis;

function createSqliteHistoryStore(db) {
  const save = db.prepare(
    "INSERT INTO question_history (key, played_at) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET played_at = excluded.played_at"
  );
  const list = db.prepare("SELECT key, played_at FROM question_history");
  return {
    kind: "sqlite",
    async save(rows) {
      for (const { key, playedAt } of rows) save.run(key, playedAt);
    },
    async list() {
      return list.all().map((r) => ({ key: r.key, playedAt: Number(r.played_at) }));
    },
  };
}

async function createPgHistoryStore() {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query("CREATE TABLE IF NOT EXISTS question_history (key TEXT PRIMARY KEY, played_at BIGINT NOT NULL)");
  return {
    kind: "postgres",
    async save(rows) {
      await pool.query(
        `INSERT INTO question_history (key, played_at) SELECT * FROM unnest($1::text[], $2::bigint[])
         ON CONFLICT (key) DO UPDATE SET played_at = excluded.played_at`,
        [rows.map((r) => r.key), rows.map((r) => r.playedAt)]
      );
    },
    async list() {
      const { rows } = await pool.query("SELECT key, played_at FROM question_history");
      return rows.map((r) => ({ key: r.key, playedAt: Number(r.played_at) }));
    },
  };
}

export function getHistoryStore() {
  if (!g.__kuizzHistoryStore) {
    g.__kuizzHistoryStore = process.env.DATABASE_URL
      ? createPgHistoryStore()
      : Promise.resolve(createSqliteHistoryStore(openDatabase()));
  }
  return g.__kuizzHistoryStore;
}
