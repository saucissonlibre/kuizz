import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const g = globalThis;

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const keyOf = (token) => createHash("sha256").update(String(token)).digest("hex");

function createJsonStore() {
  const dataDir = path.resolve(process.cwd(), process.env.KUIZZ_DATA_DIR || "data");
  mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "sessions.json");
  let sessions = {};
  try {
    sessions = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    sessions = {};
  }
  const persist = () => writeFileSync(file, JSON.stringify(sessions, null, 2));
  return {
    kind: "json",
    async create(token, name) {
      sessions[keyOf(token)] = { name, createdAt: Date.now() };
      persist();
    },
    async nameFor(token) {
      const hit = sessions[keyOf(token)];
      if (!hit) return null;
      if (Date.now() - hit.createdAt > SESSION_TTL_MS) {
        delete sessions[keyOf(token)];
        persist();
        return null;
      }
      return hit.name;
    },
    async destroy(token) {
      if (!sessions[keyOf(token)]) return;
      delete sessions[keyOf(token)];
      persist();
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
    g.__kuizzSessions = process.env.DATABASE_URL ? createPgStore() : Promise.resolve(createJsonStore());
  }
  return g.__kuizzSessions;
}
