import { getPlayerStore } from "../../../lib/store/players.js";
import { cleanName } from "../../../lib/shared.js";
import { jsonBody, ok, err } from "../_util.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { username } = await jsonBody(req);
  const name = cleanName(username);
  if (!name) return err("username required");
  const store = await getPlayerStore();
  return ok({ player: await store.get(name) });
}
