import { playerStore } from "../../../lib/store/players.js";
import { ok  } from "../_util.js";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  return ok({ players: playerStore.leaderboard() });
}
