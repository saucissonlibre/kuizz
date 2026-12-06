import { getPlayerStore } from "../../../lib/store/players.js";
import { ok, err } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req) {
  const name = new URL(req.url).searchParams.get("username") || "";
  if (!name) return err("username required");
  const store = await getPlayerStore();
  return ok({ player: await store.get(name) });
}
