import { ELO_START } from "../game/elo.js";
import { openDatabase } from "./sqlite.js";

const g = globalThis;

function createSqliteStore(db) {
  const selectPlayer = db.prepare("SELECT name, elo, wins, losses, draws FROM players WHERE name = ?");
  const ensure = db.prepare("INSERT INTO players (name, elo) VALUES (?, ?) ON CONFLICT(name) DO NOTHING");
  const selectCredentials = db.prepare("SELECT salt, hash FROM players WHERE name = ?");
  const setCredentials = db.prepare("UPDATE players SET salt = ?, hash = ? WHERE name = ?");
  const selectAll = db.prepare("SELECT name, elo, wins, losses, draws FROM players ORDER BY elo DESC");
  const addResult = db.prepare(
    "UPDATE players SET elo = elo + ?, wins = wins + ?, losses = losses + ?, draws = draws + ? WHERE name = ?"
  );
  return {
    kind: "sqlite",
    async get(name) {
      ensure.run(name, ELO_START);
      return selectPlayer.get(name);
    },
    async credentials(name) {
      return selectCredentials.get(name) ?? null;
    },
    async setCredentials(name, salt, hash) {
      ensure.run(name, ELO_START);
      setCredentials.run(salt, hash, name);
    },
    async leaderboard() {
      return selectAll.all();
    },
    async applyResult(a, b, scoreA, delta) {
      ensure.run(a, ELO_START);
      ensure.run(b, ELO_START);
      const wins = scoreA === 1 ? 1 : 0;
      const losses = scoreA === 0 ? 1 : 0;
      const draws = scoreA === 0.5 ? 1 : 0;
      addResult.run(delta.a, wins, losses, draws, a);
      addResult.run(delta.b, 1 - wins - draws, 1 - losses - draws, draws, b);
      const pa = selectPlayer.get(a);
      const pb = selectPlayer.get(b);
      return {
        a: { elo: pa.elo, delta: delta.a },
        b: { elo: pb.elo, delta: delta.b },
      };
    },
  };
}

async function createPgStore() {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      name TEXT PRIMARY KEY,
      elo INTEGER NOT NULL DEFAULT ${ELO_START},
      wins INTEGER NOT NULL DEFAULT 0,
      losses INTEGER NOT NULL DEFAULT 0,
      draws INTEGER NOT NULL DEFAULT 0
    )
  `);
  await pool.query("ALTER TABLE players ADD COLUMN IF NOT EXISTS salt TEXT");
  await pool.query("ALTER TABLE players ADD COLUMN IF NOT EXISTS hash TEXT");
  const ensure = async (name) => {
    await pool.query("INSERT INTO players (name) VALUES ($1) ON CONFLICT (name) DO NOTHING", [name]);
  };
  return {
    kind: "postgres",
    async get(name) {
      await ensure(name);
      const { rows } = await pool.query("SELECT name, elo, wins, losses, draws FROM players WHERE name = $1", [name]);
      return rows[0];
    },
    async credentials(name) {
      const { rows } = await pool.query("SELECT salt, hash FROM players WHERE name = $1", [name]);
      return rows[0] ?? null;
    },
    async setCredentials(name, salt, hash) {
      await ensure(name);
      await pool.query("UPDATE players SET salt = $2, hash = $3 WHERE name = $1", [name, salt, hash]);
    },
    async leaderboard() {
      const { rows } = await pool.query("SELECT name, elo, wins, losses, draws FROM players ORDER BY elo DESC");
      return rows;
    },
    async applyResult(a, b, scoreA, delta) {
      await ensure(a);
      await ensure(b);
      const w = scoreA === 1 ? 1 : 0;
      const l = scoreA === 0 ? 1 : 0;
      const d = scoreA === 0.5 ? 1 : 0;
      await pool.query(
        "UPDATE players SET elo = elo + $2, wins = wins + $3, losses = losses + $4, draws = draws + $5 WHERE name = $1",
        [a, delta.a, w, scoreA === 0 ? 1 : 0, d]
      );
      await pool.query(
        "UPDATE players SET elo = elo + $2, wins = wins + $3, losses = losses + $4, draws = draws + $5 WHERE name = $1",
        [b, delta.b, scoreA === 0 ? 1 : 0, scoreA === 1 ? 1 : 0, d]
      );
      const pa = await this.get(a);
      const pb = await this.get(b);
      return {
        a: { elo: pa.elo, delta: delta.a },
        b: { elo: pb.elo, delta: delta.b },
      };
    },
  };
}

export async function getPlayerStore() {
  if (!g.__kuizzPlayers) {
    g.__kuizzPlayers = process.env.DATABASE_URL
      ? createPgStore()
      : Promise.resolve(createSqliteStore(openDatabase()));
  }
  return g.__kuizzPlayers;
}
