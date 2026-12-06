import { getPlayerStore } from "../../../lib/store/players.js";
import { ok } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const store = await getPlayerStore();
  return ok({ players: await store.leaderboard() });
}
