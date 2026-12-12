import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ELO_START } from "../game/elo.js";

const g = globalThis;

const blank = () => ({ elo: ELO_START, wins: 0, losses: 0, draws: 0 });
const publicPlayer = (name, p) => ({ name, elo: p.elo, wins: p.wins, losses: p.losses, draws: p.draws });

function createJsonStore() {
  const dataDir = path.resolve(process.cwd(), process.env.KUIZZ_DATA_DIR || "data");
  mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, "players.json");
  let players = {};
  try {
    players = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    players = {};
  }
  const persist = () => writeFileSync(file, JSON.stringify(players, null, 2));
  return {
    kind: "json",
    async get(name) {
      if (!players[name]) {
        players[name] = blank();
        persist();
      }
      return publicPlayer(name, players[name]);
    },
    async credentials(name) {
      const p = players[name];
      if (!p) return null;
      return { salt: p.salt ?? null, hash: p.hash ?? null };
    },
    async setCredentials(name, salt, hash) {
      if (!players[name]) players[name] = blank();
      players[name].salt = salt;
      players[name].hash = hash;
      persist();
    },
    async leaderboard() {
      return Object.entries(players)
        .map(([name, p]) => publicPlayer(name, p))
        .sort((a, b) => b.elo - a.elo);
    },
    async applyResult(a, b, scoreA, delta) {
      await this.get(a);
      await this.get(b);
      players[a].elo += delta.a;
      players[b].elo += delta.b;
      if (scoreA === 1) {
        players[a].wins += 1;
        players[b].losses += 1;
      } else if (scoreA === 0) {
        players[b].wins += 1;
        players[a].losses += 1;
      } else {
        players[a].draws += 1;
        players[b].draws += 1;
      }
      persist();
      return {
        a: { elo: players[a].elo, delta: delta.a },
        b: { elo: players[b].elo, delta: delta.b },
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
    g.__kuizzPlayers = process.env.DATABASE_URL ? createPgStore() : Promise.resolve(createJsonStore());
  }
  return g.__kuizzPlayers;
}
