import { DatabaseSync } from "node:sqlite";
import { mkdirSync, existsSync, readFileSync, renameSync } from "node:fs";
import path from "node:path";
import { ELO_START } from "../game/elo.js";

const g = globalThis;

export function dataDir() {
  return path.resolve(process.cwd(), process.env.KUIZZ_DATA_DIR || "data");
}

function migrateLegacyJson(db, dir) {
  const file = path.join(dir, "players.json");
  if (!existsSync(file)) return;
  let legacy;
  try {
    legacy = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return;
  }
  const insert = db.prepare(
    "INSERT INTO players (name, elo, wins, losses, draws, salt, hash) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(name) DO NOTHING"
  );
  for (const [name, p] of Object.entries(legacy)) {
    insert.run(name, p.elo ?? ELO_START, p.wins ?? 0, p.losses ?? 0, p.draws ?? 0, p.salt ?? null, p.hash ?? null);
  }
  renameSync(file, `${file}.migrated`);
}

export function openDatabase() {
  if (!g.__kuizzDb) {
    const dir = dataDir();
    mkdirSync(dir, { recursive: true });
    const db = new DatabaseSync(path.join(dir, "kuizz.db"));
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA busy_timeout = 5000");
    db.exec(`
      CREATE TABLE IF NOT EXISTS players (
        name TEXT PRIMARY KEY,
        elo INTEGER NOT NULL,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        salt TEXT,
        hash TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS rooms (
        code TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        state TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        name TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        subscription TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (name, endpoint)
      );
      CREATE TABLE IF NOT EXISTS question_history (
        key TEXT PRIMARY KEY,
        played_at INTEGER NOT NULL
      );
    `);
    migrateLegacyJson(db, dir);
    g.__kuizzDb = db;
  }
  return g.__kuizzDb;
}
