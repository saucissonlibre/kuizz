import { createHash } from "node:crypto";
import { openDatabase } from "./sqlite.js";

const g = globalThis;

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const keyOf = (token) => createHash("sha256").update(String(token)).digest("hex");

function createSqliteStore(db) {
  const insert = db.prepare(
    "INSERT INTO sessions (token, name, created_at) VALUES (?, ?, ?) ON CONFLICT(token) DO UPDATE SET name = excluded.name, created_at = excluded.created_at"
  );
  const select = db.prepare("SELECT name, created_at FROM sessions WHERE token = ?");
  const remove = db.prepare("DELETE FROM sessions WHERE token = ?");
  return {
    kind: "sqlite",
    async create(token, name) {
      insert.run(keyOf(token), name, Date.now());
    },
    async nameFor(token) {
      const hit = select.get(keyOf(token));
      if (!hit) return null;
      if (Date.now() - Number(hit.created_at) > SESSION_TTL_MS) {
        remove.run(keyOf(token));
        return null;
      }
      return hit.name;
    },
    async destroy(token) {
      remove.run(keyOf(token));
    },
  };
}

async function createPgStore() {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      created_at BIGINT NOT NULL
    )
  `);
  return {
    kind: "postgres",
    async create(token, name) {
      await pool.query("INSERT INTO sessions (token, name, created_at) VALUES ($1, $2, $3)", [
        keyOf(token),
        name,
        Date.now(),
      ]);
    },
    async nameFor(token) {
      const { rows } = await pool.query("SELECT name, created_at FROM sessions WHERE token = $1", [keyOf(token)]);
      const hit = rows[0];
      if (!hit) return null;
      if (Date.now() - Number(hit.created_at) > SESSION_TTL_MS) {
        await this.destroy(token);
        return null;
      }
      return hit.name;
    },
    async destroy(token) {
      await pool.query("DELETE FROM sessions WHERE token = $1", [keyOf(token)]);
    },
  };
}

export async function getSessionStore() {
  if (!g.__kuizzSessions) {
    g.__kuizzSessions = process.env.DATABASE_URL
      ? createPgStore()
      : Promise.resolve(createSqliteStore(openDatabase()));
  }
  return g.__kuizzSessions;
}
