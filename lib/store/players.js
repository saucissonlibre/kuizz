import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ELO_START } from "../game/elo.js";

const g = globalThis;

function createJsonStore() {
  const dataDir = path.resolve(process.cwd(), "data");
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
        players[name] = { elo: ELO_START, wins: 0, losses: 0, draws: 0 };
        persist();
      }
      return { name, ...players[name] };
    },
    async leaderboard() {
      return Object.entries(players)
        .map(([name, p]) => ({ name, ...p }))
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
