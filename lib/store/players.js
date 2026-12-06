import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { ELO_START } from "../game/elo.js";

const g = globalThis;

if (!g.__kuizzPlayers) {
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
  g.__kuizzPlayers = {
    file,
    get(name) {
      if (!players[name]) {
        players[name] = { elo: ELO_START, wins: 0, losses: 0, draws: 0 };
        persist();
      }
      return { name, ...players[name] };
    },
    leaderboard() {
      return Object.entries(players)
        .map(([name, p]) => ({ name, ...p }))
        .sort((a, b) => b.elo - a.elo);
    },
    applyResult(a, b, scoreA, delta) {
      const pa = this.get(a);
      const pb = this.get(b);
      players[a].elo = pa.elo + delta.a;
      players[b].elo = pb.elo + delta.b;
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

export const playerStore = g.__kuizzPlayers;
